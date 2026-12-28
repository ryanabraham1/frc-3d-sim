import * as THREE from 'three';
import type { RobotAnimState } from './models';
import { FUEL_PACK_RADIUS } from './config';
import type { FuelClearance, MovingClearance } from './fuelClearance';
import {clearFuelOutline,clearFuelKeepouts,type FuelKeepout} from './fuelKeepouts';

export interface FuelBin {
  x: number; y0: number; length: number; width: number; height: number;
  inside?: (x: number, z: number) => boolean;
  keepouts?:readonly FuelKeepout[];
  outline?:readonly [number,number][];
  ceiling?: (x: number, z: number) => number;
  /** Open bin: how far (m) the pile may stand above the rim in the middle. Foam FUEL grips itself; this solver has no friction. */
  heap?: number;
}
export interface FuelSeed { x: number; y: number; z: number; s: number; sy?: number }

/** Small sleeping, visual-only particle solver. No Rapier bodies, geometry rebuilds or fixed rest targets. */
/** Seconds a ball's hand-over point stays usable for the pile's next new ball. */
const ARRIVAL_TTL = 0.5;
const JAM_SECONDS = 1.5;

export class FuelPile {
  /**
   * Multiplayer: latency matters more than the look of a held load, so every drawn pile runs light (two contact passes,
   * no moving-part fields) on the host and on clients alike.
   */
  lite = false;
  /** Drawn mechanisms rasterised into a voxel field (see `FuelClearance`); balls are pushed out of them. */
  clearance?: FuelClearance;
  /** Moving assemblies near the bin (intake, sliding hopper, hood, turret), each followed in its own frame. */
  moving: MovingClearance[] = [];
  contacts?: { sync(): boolean; resolve(p: Float32Array, v: Float32Array, j: number, radius: number): void };
  wake(): void { this.awake = this.count > 0; this.quiet = 0; this.calm = 0; }
  readonly positions: Float32Array;
  private readonly velocity: Float32Array;
  private readonly before: Float32Array;
  private readonly contactRadius: Float32Array;
  /**
   * Seconds awake and unprovoked (no wake, kick, tilt or count change). A load the bin can't hold at full ball size (a
   * net-roofed hopper at its binder capacity) is over-constrained: the contact passes and the walls/roof/keepouts keep
   * trading the same few millimetres and the pile never meets the sleep threshold. Past `JAM_SECONDS` it is frozen as it
   * stands (every hard constraint was applied last, so only the foam overlap shows).
   */
  private calm = 0;
  private readonly netted: boolean;
  private readonly confinedPoint=new THREE.Vector3();
  /** Where intaken balls were handed over (robot frame), with the pile clock at the time. */
  private readonly arrivals: { p: THREE.Vector3; t: number }[] = [];
  private clock = 0;
  private count = 0;
  /** Uncovered hopper: no lid, so FUEL that ends up above the rim leaves the pile (see `step`'s escape callback). */
  open = false;
  /** +1 / -1: the bin end the intake feeds (robot-frame x sign); a ball with no hand-over point enters there. */
  intakeSide = 0;
  private lift = 0;
  /** Seconds left in which a hard hit lets heaped FUEL fall over the rim. */
  private spill = 0;
  private upX = 0;
  private upY = 1;
  private upZ = 0;
  get size(): number { return this.count; }
  private pending = 0;
  private quiet = 0;
  private awake = false;
  private sampled = false;
  private previousX = 0;
  private previousZ = 0;
  private previousOmega = 0;
  private kickX = 0;
  private kickZ = 0;
  private kickTurn = 0;

  constructor(private readonly bin: FuelBin, private readonly seeds: FuelSeed[], private readonly radius: number) {
    this.positions = new Float32Array(seeds.length * 3);
    this.velocity = new Float32Array(seeds.length * 3);
    this.before = new Float32Array(seeds.length * 3);
    this.netted = 'setStretch' in (bin.ceiling ?? {});
    // Foam FUEL squishes: balls pack at 0.9 of their drawn radius (drawn full size), so a load fits in less room.
    this.contactRadius = Float32Array.from(seeds, b => radius * FUEL_PACK_RADIUS * b.s);
    for (let i = 0; i < seeds.length; i++) this.reset(i);
  }

  /**
   * The seeds were poured again (around the drawn mechanisms, once those are known): balls already in the bin start over
   * from their new resting spots instead of being shoved out of the parts they were seeded inside.
   */
  reseed(): void {
    for (let i = 0; i < this.seeds.length; i++) this.contactRadius[i] = this.radius * FUEL_PACK_RADIUS * this.seeds[i].s;
    for (let i = 0; i < this.count; i++) this.reset(i);
    this.wake();
  }

  private reset(i: number): void {
    const b = this.seeds[i], j = i * 3;
    this.positions[j] = b.x; this.positions[j + 1] = b.y; this.positions[j + 2] = b.z;
    this.velocity[j] = this.velocity[j + 1] = this.velocity[j + 2] = 0;
  }

  /** Entry is beside the intake, above the actual nearby pile, rather than a random stow spot. */
  entry(hint: THREE.Vector3): THREE.Vector3 {
    const b = this.bin, r = this.radius * 1.025;
    let x = THREE.MathUtils.clamp(hint.x, b.x - b.length / 2 + r, b.x + b.length / 2 - r);
    let z = THREE.MathUtils.clamp(hint.z, -b.width / 2 + r, b.width / 2 - r);
    if (b.inside && !b.inside(x, z)) {
      let best = Infinity;
      const targetX = x, targetZ = z;
      for (const seed of this.seeds) {
        const d = (seed.x - targetX) ** 2 + (seed.z - targetZ) ** 2;
        if (d < best) { best = d; x = seed.x; z = seed.z; }
      }
    }
    let y = b.y0 + r;
    for (let i = 0; i < this.count; i++) {
      const j = i * 3, d2 = (x - this.positions[j]) ** 2 + (z - this.positions[j + 2]) ** 2;
      const diameter = this.radius * 1.8;
      if (d2 < diameter * diameter) y = Math.max(y, this.positions[j + 1] + Math.sqrt(diameter * diameter - d2));
    }
    const roof = Math.min(b.y0 + b.height, b.ceiling?.(x, z) ?? Infinity);
    // Never above where the intake flow ends (or, with no hint height, the floor): a ball handed over high up would drop
    // in from over the load. When the pile is taller than that here, the new ball starts inside it and the contact
    // passes shove its neighbours along. Never above the surface either (a sparse pile is entered from its surface).
    const lane = Math.max(b.y0 + r, hint.y);
    y = Math.min(y, lane);
    return new THREE.Vector3(x, this.open ? y + 0.015 : Math.min(roof - r, y + 0.015), z);
  }

  receive(position: THREE.Vector3): void {
    if (this.arrivals.length < 14) this.arrivals.push({ p: position.clone(), t: this.clock });
  }

  /** Withdraw the ball nearest the conveyor mouth, preserving the rest of the settled pile. */
  take(entry: THREE.Vector3): THREE.Vector3 | null {
    if (!this.count) return null;
    let best = 0, distance = Infinity;
    for (let i = 0; i < this.count; i++) {
      const j = i * 3;
      const d = (this.positions[j] - entry.x) ** 2 + (this.positions[j + 1] - entry.y) ** 2 + (this.positions[j + 2] - entry.z) ** 2;
      if (d < distance) { best = i; distance = d; }
    }
    const j = best * 3, last = (--this.count) * 3;
    const position = new THREE.Vector3().fromArray(this.positions, j);
    for (let k = 0; k < 3; k++) {
      this.positions[j + k] = this.positions[last + k];
      this.velocity[j + k] = this.velocity[last + k];
    }
    this.wake();
    return position;
  }

  setCount(n: number): void {
    if (n === this.count) return;
    for (let i = this.count; i < n; i++) {
      this.reset(i);
      // A hand-over the count never caught up with (the hopper was full, or a preload refilled it) is stale: using it
      // later would drop the ball in from wherever the surface was back then.
      while (this.arrivals.length && this.arrivals[0].t < this.clock - ARRIVAL_TTL) this.arrivals.shift();
      let entry = this.arrivals.shift()?.p;
      // A single new ball with no hand-over point (replicas have no flow tokens; a late hand-over expired) still comes in
      // at the intake end, low, instead of materialising at its seed slot high in the pile.
      if (!entry && n - this.count === 1 && this.intakeSide) {
        const b = this.bin;
        entry = this.entry(new THREE.Vector3(b.x + this.intakeSide * (b.length / 2 - this.radius), b.y0 + this.radius * 1.2, 0));
      }
      if (entry) {
        const j = i * 3;
        this.positions[j] = entry.x; this.positions[j + 1] = entry.y; this.positions[j + 2] = entry.z;
        // Carry a little roller momentum into the bin, then let collisions and gravity do the settling.
        this.velocity[j] = (this.intakeSide ? -this.intakeSide : Math.sign(this.bin.x - entry.x)) * 0.35;
        this.velocity[j + 1] = -0.15;
      }
    }
    this.count = n;
    for (let i = 0; i < n; i++) this.confine(i, this.positions[i * 3], this.positions[i * 3 + 2]);
    this.awake = n > 0; this.quiet = 0; this.calm = 0;
    if (!n) { this.arrivals.length = 0; this.kickX = this.kickZ = this.kickTurn = 0; }
  }

  /**
   * Returns true only when matrices need uploading (zero while sleeping). Steps every drawn frame: a 30 Hz pile riding a
   * 60 Hz chassis visibly stuttered. At most two substeps, so a slow frame can't snowball into a slower one.
   */
  step(s: RobotAnimState, escape?: (x: number, y: number, z: number, vx: number, vy: number, vz: number) => void): boolean {
    const dt = THREE.MathUtils.clamp(s.dt, 0, 0.1);
    this.clock += dt; this.spill = Math.max(0, this.spill - dt);
    if (dt <= 0) return false;
    if (!this.lite && this.count > 0 && this.contacts?.sync()) this.wake();
    // A moving part sweeping through the load (an intake folding in, a hopper sliding shut) shoves the balls it meets.
    if (!this.lite) for (const m of this.moving) if (m.sync() && !this.awake && this.count > 0 && m.touches(this.positions, this.count)) { this.awake = true; this.quiet = 0; }
    // Gravity in the chassis frame: a tilted or overturned robot pours its pile toward the low side.
    const ux = s.upx ?? 0, uy = s.upy ?? 1, uz = s.upz ?? 0;
    if (Math.abs(ux - this.upX) + Math.abs(uy - this.upY) + Math.abs(uz - this.upZ) > 0.01 && this.count > 0) { this.awake = true; this.quiet = 0; this.calm = 0; }
    this.upX = ux; this.upY = uy; this.upZ = uz;
    if (this.sampled && s.enabled && this.count > 0) {
      const dx = this.previousX - s.vx, dz = this.previousZ - s.vz, turn = this.previousOmega - s.omega;
      if (Math.hypot(dx, dz) + Math.abs(turn) * 0.15 > 0.025) {
        this.kickX += dx * 0.65; this.kickZ += dz * 0.65; this.kickTurn += turn * 0.5;
        this.awake = this.count > 0; this.quiet = 0; this.calm = 0;
      }
      // A hard hit jolts the whole robot: the loose FUEL near the top jumps and can clear the rim.
      const impact = Math.hypot(dx, dz);
      if (this.open && impact > 2.5) { this.lift = Math.min(2.2, 0.6 + (impact - 2.5) * 0.45); this.spill = 0.6; }
      if (Math.abs(s.omega) * Math.hypot(s.vx, s.vz) > 0.2) { this.awake = this.count > 0; this.quiet = 0; this.calm = 0; }
    }
    this.previousX = s.vx; this.previousZ = s.vz; this.previousOmega = s.omega; this.sampled = true;
    this.pending += dt;
    if (this.pending < 1 / 150) return false;
    const time = Math.min(this.pending, 0.1); this.pending = 0;
    if (!this.awake) return false;
    const p = this.positions, v = this.velocity;
    for (let i = 0; i < this.count; i++) {
      const j = i * 3;
      v[j] += THREE.MathUtils.clamp(this.kickX + this.kickTurn * p[j + 2], -1.8, 1.8);
      v[j + 2] += THREE.MathUtils.clamp(this.kickZ - this.kickTurn * (p[j] - this.bin.x), -1.8, 1.8);
    }
    this.kickX = this.kickZ = this.kickTurn = 0;
    if (this.lift > 0) { for (let i = 0; i < this.count; i++) v[i * 3 + 1] += this.lift; this.lift = 0; }
    this.before.set(p);
    const steps = Math.min(2, Math.ceil(time * 60)), h = Math.min(time / steps, 1 / 60); // a slow frame runs slow-motion, never with coarse substeps
    for (let sub = 0; sub < steps; sub++) {
      for (let i = 0; i < this.count; i++) {
        const j = i * 3, oldX = p[j], oldZ = p[j + 2];
        v[j] -= 9.81 * h * ux; v[j + 1] -= 9.81 * h * uy; v[j + 2] -= 9.81 * h * uz;
        if (s.enabled) { v[j] += s.omega * s.vz * h * 0.45; v[j + 2] -= s.omega * s.vx * h * 0.45; }
        p[j] += v[j] * h; p[j + 1] += v[j + 1] * h; p[j + 2] += v[j + 2] * h;
        this.confine(i, oldX, oldZ);
      }
      // Bounded pair budget: small hoppers, bounded contact passes, no allocations in the contact loop.
      for (let pass = 0; pass < (this.lite ? 2 : this.netted ? 8 : this.count >= 40 ? 6 : 3); pass++) {
        for (let a = 0; a < this.count; a++) for (let b = a + 1; b < this.count; b++) {
          const j = a * 3, k = b * 3;
          let dx = p[k] - p[j], dy = p[k + 1] - p[j + 1], dz = p[k + 2] - p[j + 2];
          const gap = this.contactRadius[a] + this.contactRadius[b];
          if (Math.abs(dx) >= gap || Math.abs(dy) >= gap || Math.abs(dz) >= gap) continue;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= gap * gap) continue;
          if (d2 < 1e-10) { dx = 0.001 * Math.cos(a * 2.4); dz = 0.001 * Math.sin(a * 2.4); dy = 0.001; }
          const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
          dx /= distance; dy /= distance; dz /= distance;
          const correction = (gap - distance) * 0.5;
          const ax = p[j], az = p[j + 2], bx = p[k], bz = p[k + 2];
          p[j] -= dx * correction; p[j + 1] -= dy * correction; p[j + 2] -= dz * correction;
          p[k] += dx * correction; p[k + 1] += dy * correction; p[k + 2] += dz * correction;
          const closing = (v[k] - v[j]) * dx + (v[k + 1] - v[j + 1]) * dy + (v[k + 2] - v[j + 2]) * dz;
          if (closing < 0) {
            const impulse = -closing * 0.52;
            v[j] -= dx * impulse; v[j + 1] -= dy * impulse; v[j + 2] -= dz * impulse;
            v[k] += dx * impulse; v[k + 1] += dy * impulse; v[k + 2] += dz * impulse;
          }
          this.confine(a, ax, az); this.confine(b, bx, bz);
        }
        if (!this.lite && this.contacts) for (let i = 0; i < this.count; i++) {
          const oldX = p[i * 3], oldZ = p[i * 3 + 2];
          this.contacts.resolve(p, v, i * 3, this.radius * this.seeds[i].s * 0.96);
          this.confine(i, oldX, oldZ);
        }
      }
      const damping = Math.exp(-7 * h);
      for (let j = 0; j < this.count * 3; j++) v[j] *= damping;
    }
    if (this.open) this.releaseOverRim(escape);
    let movement = 0;
    for (let j = 0; j < this.count * 3; j++) movement = Math.max(movement, Math.abs(p[j] - this.before[j]));
    this.quiet = movement < 0.003 ? this.quiet + time : 0;
    if (this.quiet > 0.6) { this.awake = false; v.fill(0); }
    else if ((this.calm += time) > JAM_SECONDS) { this.awake = false; v.fill(0); }
    return true;
  }

  /** Balls whose centre has risen above the rim are no longer in the hopper: hand them to the caller and drop them from the pile. */
  private releaseOverRim(escape?: (x: number, y: number, z: number, vx: number, vy: number, vz: number) => void): void {
    const p = this.positions, v = this.velocity, rim = this.bin.y0 + this.bin.height;
    for (let i = this.count - 1; i >= 0; i--) {
      const j = i * 3;
      const outside = Math.abs(p[j] - this.bin.x) > this.bin.length / 2 + this.radius * 0.2 || Math.abs(p[j + 2]) > this.bin.width / 2 + this.radius * 0.2;
      const overturned = this.upY < 0 && p[j + 1] > rim + this.radius * 2;
      if (!outside && !overturned) continue;
      if (p[j + 1] < rim - this.radius && !outside) continue;
      escape?.(p[j], p[j + 1], p[j + 2], v[j], v[j + 1], v[j + 2]);
      const last = (this.count - 1) * 3;
      for (let k = 0; k < 3; k++) { p[j + k] = p[last + k]; v[j + k] = v[last + k]; }
      this.count--;
    }
  }

  private confine(i: number, oldX: number, oldZ: number): void {
    const b = this.bin, j = i * 3, p = this.positions, v = this.velocity;
    // Mechanisms first, so the bin walls, outline, keepouts and roof (applied below) always have the last word.
    const reach = this.radius * FUEL_PACK_RADIUS * this.seeds[i].s + 0.006;
    if (this.clearance) this.clearance.push(p, j, reach, b.y0 + b.height * 0.5);
    if (!this.lite) for (const m of this.moving) m.push(p, j, reach);
    const r = this.radius * this.seeds[i].s, ry = r * (this.seeds[i].sy ?? 0.94);
    const minX = b.x - b.length / 2 + r, maxX = b.x + b.length / 2 - r, minZ = -b.width / 2 + r, maxZ = b.width / 2 - r;
    // Above the lip there is no side wall. Pair contacts can roll the ball across the rim continuously. A ball beside
    // the wall but still down in the bin is not leaving: the bin shrank under it (an intake-side extension retracting),
    // so the wall sweeps it back in instead of dumping the load on the field.
    const rim = b.y0 + b.height;
    const heaped = this.open && !!b.heap && this.spill <= 0 && this.upY > 0.8, top = heaped ? rim + b.heap! : rim;
    const overLip = this.open && !heaped && (p[j + 1] > rim || (p[j + 1] > rim - r && (Math.abs(p[j] - b.x) > b.length / 2 || Math.abs(p[j + 2]) > b.width / 2)));
    const x = overLip ? p[j] : THREE.MathUtils.clamp(p[j], minX, maxX), z = overLip ? p[j + 2] : THREE.MathUtils.clamp(p[j + 2], minZ, maxZ);
    if (!overLip && ((p[j] < minX && v[j] < 0) || (p[j] > maxX && v[j] > 0))) v[j] *= -0.08;
    if (!overLip && ((p[j + 2] < minZ && v[j + 2] < 0) || (p[j + 2] > maxZ && v[j + 2] > 0))) v[j + 2] *= -0.08;
    p[j] = x; p[j + 2] = z;
    if (!overLip && b.inside && !b.inside(x, z)) { p[j] = oldX; p[j + 2] = oldZ; v[j] *= -0.08; v[j + 2] *= -0.08; }
    // The drawn floor where one is mapped (a plate above the nominal bin floor is stood on, not sunk through).
    const floor = Math.max(b.y0, this.clearance?.floorAt(p[j], p[j + 2]) ?? -Infinity) + ry;
    if (p[j + 1] < floor) { p[j + 1] = floor; v[j + 1] = Math.max(0, -v[j + 1] * 0.06); v[j] *= 0.94; v[j + 2] *= 0.94; }
    if(b.outline) {
      this.confinedPoint.set(p[j],p[j+1],p[j+2]);
      if(clearFuelOutline(this.confinedPoint,r,b.outline)){p[j]=this.confinedPoint.x;p[j+2]=this.confinedPoint.z;v[j]*=-.08;v[j+2]*=-.08;}
    }
    if(b.keepouts) {
      // FUEL over a flat deck lies on it; only what is beside it is pushed out sideways.
      for(const e of b.keepouts)if(e.flat&&p[j+1]>e.top&&p[j+1]-r<e.top&&Math.hypot(p[j]-e.x,p[j+2]-e.z)<e.radius+r){p[j+1]=e.top+r;v[j+1]=Math.max(0,v[j+1]);}
      this.confinedPoint.set(p[j],p[j+1],p[j+2]);
      if(clearFuelKeepouts(this.confinedPoint,r,b.keepouts)) {
        p[j]=this.confinedPoint.x;p[j+2]=this.confinedPoint.z;v[j]*=-.08;v[j+2]*=-.08;
      }
    }
    if (heaped) { p[j] = THREE.MathUtils.clamp(p[j], minX, maxX); p[j + 2] = THREE.MathUtils.clamp(p[j + 2], minZ, maxZ); }
    // Uncovered bins have no lid: only the rim (see releaseOverRim) ends a ball's climb. Uses the final x/z: outline and
    // keepout pushes can move a ball under a lower part of the roof.
    const roof = Math.min(b.y0 + b.height, b.ceiling?.(p[j], p[j + 2]) ?? Infinity) - ry;
    if (heaped) {
      // The heap slopes from ball height at the walls up to its middle.
      const edge = Math.min(p[j] - b.x + b.length / 2, b.x + b.length / 2 - p[j], b.width / 2 - Math.abs(p[j + 2]));
      const slope = Math.min(top, rim + r * 0.5 + Math.max(0, edge - r)) ;
      if (p[j + 1] > slope) { p[j + 1] = slope; v[j + 1] = Math.min(0, v[j + 1]); }
    }
    if (!this.open && p[j + 1] > roof) { p[j + 1] = roof; v[j + 1] = Math.min(0, -v[j + 1] * 0.06); }
  }
}
