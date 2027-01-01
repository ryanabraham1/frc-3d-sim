import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { GROUPS } from '../physics/world';
import { GamePiecePool } from '../gamepiece/pool';
import type { Robot } from './robot';
import { FUEL_PACK_RADIUS } from './config';
import { spawnClearance } from './spawnClearance';
import { approachRoute, prepareRoutes } from './approachRoute';
import { beyondFuelOutline, clearFuelOutline, clearFuelKeepouts, clearHopperChamfer, throatFloor, throatLip, throatWall, type HopperChamfer, type FuelKeepout, type HopperThroat } from './fuelKeepouts';

/** Box (robot frame: x forward, y up, z right) a FUEL hopper holds its balls in. */
export interface Cavity { min: THREE.Vector3; max: THREE.Vector3; open: boolean; keepouts?: readonly FuelKeepout[]; chamfer?:HopperChamfer; outline?:readonly [number,number][]; throat?:HopperThroat }

/** Tells whether nested plain data changed since it was last looked at, without building a string of it in every step. */
class Signature {
  private readonly seen: unknown[] = [];
  private n = 0;
  private known = -1;
  private differs = false;
  begin(): this { this.n = 0; this.differs = false; return this; }
  /** Numbers count in steps of 1 / `per`. */
  add(v: unknown, per: number): void {
    if (v && typeof v === 'object') {
      for (const k in v) { this.note(k); this.add((v as Record<string, unknown>)[k], per); }
      this.note('end');
    } else this.note(typeof v === 'number' ? Math.round(v * per) : v);
  }
  private note(v: unknown): void {
    if (this.seen[this.n] !== v) { this.seen[this.n] = v; this.differs = true; }
    this.n++;
  }
  changed(): boolean {
    const yes = this.differs || this.n !== this.known;
    this.known = this.n;
    return yes;
  }
  reset(): void { this.known = -1; }
}

const WALL = 0.08; // thickness of each wall slab (outside the cavity): thick, so a sloshing load can't punch through a step
/** Damping (1/s) of a held ball's horizontal motion relative to the chassis. */
const RELATIVE_DAMPING = 0.6;
/** Most a held ball is moved out of a mechanism envelope in one step (m). */
const KEEPOUT_STEP = 0.04;
/** How far a held ball may sink into a hopper face before it is put back on it (m). */
const SKIN = 0.004;
/** Intake roller pull speed (m/s) and the time after which a ball that never made it in is dropped straight inside. */
const PULL = 4.5;
const FEED_TIMEOUT = 1.2;
/** Surface speed of a driven hopper floor (roller floor / indexer belts) carrying FUEL to the indexer (m/s) [EST]. */
const FLOOR_SPEED = 1.2;
/** How fast FUEL lying on a deck over the mechanism rolls off it while the robot feeds (m/s) [EST]. */
const DECK_SPEED = 0.6;
/** Back of the kicker stack: how far above its lower end it reaches (ball radii), how fast it draws FUEL down (m/s), its grip [EST]. */
const STACK_REACH = 4, STACK_SPEED = 1.2, STACK_GRIP = 0.5;
/** Speed of a rotor floor the model doesn't draw (rad/s): 4414's published 120 rpm (DyeRotorConstants). */
const HIDDEN_ROTOR = 4 * Math.PI;
/** How much of the plate's surface speed FUEL riding on it takes on (pockets and fins drag it, it still slips) [EST]. */
const ROTOR_GRIP = 0.8;
/** Height of the live layer's floor over the buried balls' centres (ball radii): how deep it sits between them. */
const BURIED_SEAT = 0.45;
/** Share of a rigid hopper's bins FUEL may fill before it is squashed harder (mechanisms take part of the rest). */
const TIGHT_PACK = 0.48;
/** A ball leaning on an open hopper's wall stays while its centre is no more than this many radii over the rim (it is wedged between the rim and the pile). */
const RIM_HOLD = 0.5;
/** How long after leaving the rollers (s), and at most how fast across the hopper (m/s), a collected ball is still landing [EST]. */
const LANDING_TIME = 0.5, LANDING_SPEED = 1.6;
/** Balls laid in rows on the floor (a team's staged preload) before the rest of a big load is poured on top. */
const POURED_AFTER = 12;
/** FUEL under a stretched net keeps nearly its full size and fills the net [EST]. */
const NET_PACK = 0.965;
/** A feeder this far behind (s) takes the ball nearest the throat from wherever it lies. */
const STARVED = 0.2;
/** How fast a taken ball closes the last gap onto the feed lane (m/s), and how fast one backs out of a stopped shooter. */
const CATCH_SPEED = 6, BACK_SPEED = 1.5;
/** How near the throat (in ball radii) a ball counts as brought there. */
const THROAT_REACH = 2.6;
/** How fast the feeder draws those balls in (m/s) [EST]. */
const THROAT_PULL = 2;
/** How long one "wants to fire" keeps the floor rollers running (s): covers the gaps between shots. */
const FEED_HOLD = 0.25;
/** Compliant intake tread: how far past the rigid roller a ball is still gripped (m). */
const GRIP = 0.015;
/** A ball the intake has let go of that is not in the hopper by then is a field ball again (s). */
const LOOSE_AFTER = 0.25;
/** Fastest a drawn part turns the FUEL it touches (rad/s): wheels faster than this only slip on it. */
const PART_SPIN = 30;

const lengths = (pts: THREE.Vector3[]): number[] => {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  return cum;
};
/** Point at arc length `s` along a polyline. */
const along = (pts: THREE.Vector3[], cum: number[], s: number, out: THREE.Vector3): THREE.Vector3 => {
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  return out.lerpVectors(pts[i - 1], pts[i], Math.min(1, Math.max(0, (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1))));
};

/**
 * Keeps a robot's held FUEL as the very same Rapier bodies that roll on the field (the pool's own pieces, drawn by the
 * pool's own mesh) instead of a separate particle pile.
 *
 * - Walls: a floor, four sides and (for a covered / netted hopper) a roof, attached to the chassis body in a group only
 *   held pieces touch. They follow the hopper's live bounds (deployed extensions, lifted roof), and the chassis' real
 *   acceleration, tilt and impacts move the pile through ordinary contacts.
 * - Intake: a captured ball is not hidden or animated. It keeps its position and is pulled toward the hopper mouth at
 *   roller speed (passing the wall, still bumping the balls already inside) until it is inside, then it is just a ball
 *   in a box. The count is therefore correct the instant a ball is captured.
 * - Overflow: an uncovered hopper has no roof, so a ball that rolls over a wall's top edge simply keeps being the same
 *   body; once past the wall it is released to the field with the velocity it already has. Nothing is spawned.
 * - Mechanisms: the drawn parts are colliders (buildCad); moving ones push FUEL at the speed they are drawn moving.
 * - Shooting: a fed ball stays the same body. Turret feeders carry balls in single file (runLines); a wide drum takes each
 *   one from where it lies on the kicker straight out through the wheels (runChannel).
 */
export class StowBay {
  /** Held pieces that are inside the cavity. */
  readonly stowed = new Set<number>();
  /** Balls held in this hopper: the live (simulated) ones plus the buried lower layers. */
  get count(): number { return this.stowed.size + this.buried.size; }
  /** Any ball in this hopper at all, including ones still on their way in from the intake. */
  get occupied(): boolean { return this.count + this.feeding.size > 0; }
  /** Balls in the buried lower layers (not simulated). */
  get buriedCount(): number { return this.buried.size; }
  /**
   * Balls in the lower layers of a deep pile. They are not simulated: their bodies are switched off and ride the chassis
   * rigidly at the spot they settled in (robot frame), while the floor is raised under the balls that are still live.
   * Ball-to-ball contacts are the whole cost of a full hopper, and nothing below the top layers can move anyway.
   */
  private readonly buried = new Map<number, THREE.Vector3>();
  /** Balls just off the intake's rollers, and how long they are still landing (s). */
  private readonly landing = new Map<number, number>();
  /** How far the floor slab is raised over the cavity floor to stand in for the buried layers (m). */
  private floorLift = 0;
  private lastCheck = 0;
  /** When the chassis was last jolted or turning (see update). */
  private calmSince = 0;
  private lastVel = new THREE.Vector3();
  /** Simulated balls per hopper above which the deepest full layer is buried, and below which a layer is woken. */
  static ACTIVE_MAX = 26;
  static ACTIVE_MIN = 8;
  /** Balls being pulled in: elapsed time, the model's intake lane (robot frame) and the waypoint they are heading for. */
  private readonly feeding = new Map<number, { t: number; pts: THREE.Vector3[]; k: number; loose: number }>();
  /** The drawn mechanisms as colliders (see buildCad). */
  private cad: { node: THREE.Object3D | null; body: RAPIER.RigidBody | null; collider: RAPIER.Collider; last: { pos: THREE.Vector3; quat: THREE.Quaternion } | null }[] | null = null;
  private lastPos = new THREE.Vector3();
  private lastQuat = new THREE.Quaternion();
  private hasLast = false;
  /** Diagnostics: balls released over the rim / out of the cavity, intake pulls that timed out. */
  readonly stats = { released: 0, timeouts: 0, captured: 0 };
  private walls: RAPIER.Collider[] = [];
  private key = '';
  private cavity: Cavity | null = null;
  private readonly q = new THREE.Quaternion();
  private readonly qi = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();

  constructor(private readonly robot: Robot, private readonly pool: GamePiecePool) {}

  private time = 0;
  private feedUntil = -1;
  /** The robot wants to fire: run the floor rollers toward the indexer for a moment. */
  demandFeed(): void { this.feedUntil = this.time + FEED_HOLD; }
  get feedingIndexer(): boolean { return this.time < this.feedUntil; }

  /** Indexer entry (robot frame): the model's feed path start, else just over the floor at the launcher end of the hopper. */
  private entry(cav: Cavity, out: THREE.Vector3): THREE.Vector3 {
    const e = this.robot.feedEntry(0);
    if (e) return out.copy(e);
    const r = this.radius * this.ballScale;
    return out.set(cav.max.x - r, cav.min.y + this.floorLift + r, (cav.min.z + cav.max.z) / 2);
  }

  private get radius(): number { return this.pool.colliderRadius; }
  // Netted hoppers hold their load at the packing their model declares (`mech.packRadius`: 4414's binder capacity needs
  // the foam squashed to FUEL_PACK_RADIUS), otherwise at full size so the load fills the net; the drawn balls stay full size.
  private get ballScale(): number {
    const c = this.robot.config, rigid = c.hopperExpansion?.mechanism === 'telescoping' || !c.hopperExpansion;
    return rigid ? (this.pack ??= this.packing()) : this.robot.packRadius ?? (this.share() > TIGHT_PACK ? NET_PACK : 1);
  }
  private pack: number | undefined;
  /** Share of the bins the load fills decides how far its foam is squashed: a hopper near random packing squeezes it, as a real one does. */
  private packing(): number {
    return this.share() > TIGHT_PACK ? FUEL_PACK_RADIUS : GamePiecePool.STOWED_SCALE;
  }
  private share(): number {
    const volume = this.robot.hopperVolume;
    return volume > 0 ? this.robot.config.hopperCapacity * 4 / 3 * Math.PI * this.radius ** 3 / volume : 0;
  }
  /** Collider radius of the balls in this hopper (m). */
  get ballRadius(): number { return this.radius * this.ballScale; }

  /**
   * The hopper with its walls moved in by what the drawn ball sticks out of its squashed collider, plus the solver's
   * give: without it every ball against a clear panel shows as a bright disc on the outside.
   */
  private liveCavity(): Cavity | null {
    const cav = this.robot.fuelCavity();
    if (!cav) return null;
    const inset = Math.min(0.012, this.pool.spec.radius - this.ballRadius + 0.004);
    cav.min.x += inset; cav.max.x -= inset; cav.min.z += inset; cav.max.z -= inset;
    return cav;
  }

  private frame(): THREE.Vector3 {
    const t = this.robot.body.translation(), r = this.robot.body.rotation();
    this.q.set(r.x, r.y, r.z, r.w);
    this.qi.copy(this.q).invert();
    return this.w.set(t.x, t.y, t.z);
  }

  private toLocal(p: { x: number; y: number; z: number }, out: THREE.Vector3): THREE.Vector3 {
    const t = this.robot.body.translation();
    return out.set(p.x - t.x, p.y - t.y, p.z - t.z).applyQuaternion(this.qi);
  }

  private toWorld(local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const t = this.robot.body.translation();
    return out.copy(local).applyQuaternion(this.q).add(t as unknown as THREE.Vector3);
  }

  /** A piece was handed to this robot (captured by the intake, or loaded as a preload). */
  accept(i: number): void {
    const body = this.pool.bodies[i];
    this.frame();
    if (!this.count && !body.isEnabled()) { this.robot.openBins(); this.cavity = null; }
    if (!this.cavity) this.cavity = this.liveCavity();
    const cav = this.cavity;
    if (!cav) { this.pool.setStowed(i, GROUPS.stowed, this.ballScale); this.stowed.add(i); return; }
    if (body.isEnabled()) {
      // Captured on the field: carry on from there, pulled in by the rollers.
      this.stats.captured++;
      const from = this.toLocal(body.translation(), new THREE.Vector3());
      const pts = [from, ...this.robot.intakePath(from)];
      this.feeding.set(i, { t: 0, pts, k: 1, loose: 0 });
      this.pool.setStowed(i, GROUPS.feeding, this.ballScale);
    } else {
      this.dropIn(i, cav);
    }
  }

  /**
   * Preloads / scripted loads: close-pack the cavity (hexagonal layers, no overlaps) and let gravity settle it.
   * Slots past what fits continue upward, so an over-full load is simply a heap above the rim.
   */
  private dropIn(i: number, cav: Cavity): void {
    const rc = this.radius * this.ballScale, d = rc * 2.01;
    // A big load in an open hopper is poured: every ball in the lowest pocket left, as it settles in a real one (stacked layers
    // leave the gaps round a column and along a curved wall empty and end up over the rim).
    const domed = (cav.keepouts ?? []).map(k => cav.open && !k.flat ? { ...k, radius: Math.max(k.radius, k.radiusTop ?? 0), radiusTop: undefined, top: Infinity } : k);
    if (cav.open && this.stowed.size >= POURED_AFTER && this.insertOnPile(i, cav, domed, 0.7)) return;
    const row = d * Math.sqrt(3) / 2, layerH = d * Math.sqrt(2 / 3);
    const w = cav.max.x - cav.min.x - 2 * rc, l = cav.max.z - cav.min.z - 2 * rc;
    const perRow = Math.max(1, Math.floor(w / d) + 1), rows = Math.max(1, Math.floor(l / row) + 1);
    const perLayer = perRow * rows;
    // Packed from the indexer's end, the way a team stages a preload: the first balls sit at the entry.
    const flip = this.entry(cav, this.w).x > (cav.min.x + cav.max.x) / 2;
    let slot = 0, valid=0;
    const over = (cav.keepouts ?? []).map(k => cav.open && !k.flat ? { ...k, radius: Math.max(k.radius, k.radiusTop ?? 0), radiusTop: undefined, top: Infinity } : k);
    const floorAt = this.floorFn(cav);
    // Skip mechanism space while packing; never preload a ball inside the shooter.
    for (;;) {
    const layer = Math.floor(slot / perLayer), k = slot % perLayer;
    // Across the width first (a whole row at the indexer end), then back along the robot: the first balls a wide drum
    // takes span its width instead of one corner.
    const j = k % rows, c = Math.floor(k / rows);
    // Alternate row/layer offsets (A-B-A stacking); shifts are trimmed so every ball stays inside the walls.
    const shiftX = (((j + layer) % 2) * 0.5) * d, shiftZ = (layer % 2) * row / 3;
    this.v.set(
      Math.min(cav.min.x + rc + c * d + shiftX, cav.max.x - rc),
      cav.min.y + this.floorLift + rc + layer * layerH,
      Math.min(cav.min.z + rc + j * row + shiftZ, cav.max.z - rc),
    );
    if (flip) this.v.x = cav.min.x + cav.max.x - this.v.x;
    const t = cav.throat;
    // Ramps, trays and rims beside the lowest floor: the layers start on what is drawn there, not inside it.
    this.v.y += Math.max(0, floorAt(this.v.x, this.v.z) - cav.min.y - this.floorLift);
    if (t) {
      // Not in the wall over the way out to the feeder.
      if (this.v.y + rc > throatLip(t)[1] && this.v.x + rc > throatWall(t, Math.max(this.v.y, throatLip(t)[1] + 1e-3))) { slot++; continue; }
    }
    // Above an open hopper's rim it is a heap: each ball goes on its lowest spot, near the middle, instead of dropping from a
    // stack that would spill over the walls.
    if (cav.open && this.v.y + rc > cav.max.y && this.insertOnPile(i, cav, over)) return;
    const probe = this.v.clone();
    // Nor on top of it: a load is tipped in beside the turret (it may stand over a flat deck).
    if (!clearFuelKeepouts(probe, rc, this.v.y + rc > cav.max.y ? over : cav.keepouts ?? []) && !clearHopperChamfer(probe,rc,cav.chamfer) && !clearFuelOutline(probe,rc,cav.outline) && !(!cav.open && slot < perLayer * 12 && this.inDrawn(probe, rc * 0.8)) && valid++===this.stowed.size) break;
    slot++;
    }
    // Layers that start on floors of different heights run into each other: such a ball goes on its lowest free spot instead.
    if (!cav.open) {
      const near = (rc * 1.7) ** 2, spot = this.v.clone(), at = new THREE.Vector3();
      for (const j of this.stowed) if (this.toLocal(this.pool.bodies[j].translation(), at).distanceToSquared(spot) < near && this.insertOnPile(i, cav)) return;
      this.v.copy(spot);
    }
    this.place(i, this.v);
    this.stowed.add(i);
    this.pool.setStowed(i, GROUPS.stowed, this.ballScale);
  }

  /** Does a ball there stick into a drawn mechanism (a rotor's hook, a rail)? Seeded in one, it would be thrown out. */
  private inDrawn(local: THREE.Vector3, r: number): boolean {
    if (!this.cad?.length) return false;
    const { R, world } = this.robot.physics, drawn = new Set(this.cad.map(c => c.collider.handle));
    return world.intersectionWithShape(this.toWorld(local, new THREE.Vector3()), { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(r), undefined, GROUPS.stowed, undefined, undefined, c => drawn.has(c.handle)) !== null;
  }

  private place(i: number, local: THREE.Vector3): void {
    const body = this.pool.bodies[i];
    this.frame();
    const world = this.toWorld(local, new THREE.Vector3());
    const lin = this.robot.body.linvel();
    body.setTranslation({ x: world.x, y: world.y, z: world.z }, true);
    body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    body.setLinvel({ x: lin.x, y: lin.y, z: lin.z }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  forget(i: number): void {
    this.staging.delete(i);
    this.landing.delete(i);
    this.fedAt.delete(i);
    this.channel.delete(i);
    for (const line of this.lines) { const k = line.findIndex(b => b.i === i); if (k >= 0) line.splice(k, 1); }
    this.stowed.delete(i);
    this.feeding.delete(i);
    if (this.buried.delete(i) && !this.buried.size) this.floorLift = 0;
  }

  /** Stop simulating the hopper: every ball stays held (just a count again) and its body is switched off. */
  park(): void {
    this.clearStaging();
    for (const i of [...this.stowed, ...this.buried.keys(), ...this.feeding.keys()]) this.pool.parkHeld(i);
    this.stowed.clear();
    this.buried.clear();
    this.feeding.clear();
    this.floorLift = 0;
    for (const w of this.walls) this.robot.physics.world.removeCollider(w, false);
    this.walls = [];
    for (const c of this.solids) this.robot.physics.world.removeCollider(c, false);
    this.solids = [];
    this.key = '';
    this.solidShape.reset();
    if (this.cad) for (const c of this.cad) { if (c.body) this.robot.physics.world.removeRigidBody(c.body); else this.robot.physics.world.removeCollider(c.collider, false); }
    this.cad = null;
  }

  /** Release every held ball back to the reserve (robot reset). */
  clear(): void {
    this.clearStaging();
    for (const i of [...this.stowed, ...this.buried.keys(), ...this.feeding.keys()]) this.pool.reserve(i);
    this.stowed.clear();
    this.buried.clear();
    this.floorLift = 0;
    this.feeding.clear();
  }

  /**
   * Bury the lowest full layer(s) of a deep pile, or wake the top buried layer when the live pile has been used up.
   * Called every few steps, never while the chassis is being thrown around.
   */
  private rebalance(): void {
    const r = this.radius * this.ballScale;
    this.frame();
    if (this.stowed.size > StowBay.ACTIVE_MAX + 6) {
      const rows = [...this.stowed].filter(i => !this.staging.has(i)).map(i => ({ i, y: this.toLocal(this.pool.bodies[i].translation(), this.v).y })).sort((a, b) => a.y - b.y);
      const need = rows.length - StowBay.ACTIVE_MAX;
      if (need <= 0) return;
      // Cut at a layer boundary: everything within half a ball of the n-th lowest goes, so no half-buried layer is left.
      const cut = rows[need - 1].y + r * 0.5;
      const gone = rows.filter(row => row.y <= cut);
      if (this.stowed.size - gone.length < StowBay.ACTIVE_MIN + 4) return;
      // Only a pile that has come to rest: frozen mid-fall, the lower balls would hang in the air with the rest on top.
      const lin = this.robot.body.linvel();
      if (gone.some(({ i }) => { const v = this.pool.bodies[i].linvel(); return Math.hypot(v.x - lin.x, v.y - lin.y, v.z - lin.z) > 0.35; })) return;
      // The flat floor over a buried layer wastes the pockets between its balls. Under a roof or a net with no room to
      // spare, that would squash the live ones into each other.
      const cav = this.cavity;
      if (cav && !cav.open) {
        const room = (cav.max.x - cav.min.x) * (cav.max.z - cav.min.z) * (cav.max.y - gone[gone.length - 1].y - r * BURIED_SEAT);
        if ((rows.length - gone.length) * 4 / 3 * Math.PI * r ** 3 > room * 0.34) return;
      }
      for (const { i } of gone) {
        const body = this.pool.bodies[i];
        this.buried.set(i, this.toLocal(body.translation(), new THREE.Vector3()));
        this.stowed.delete(i);
        body.setLinvel({ x: 0, y: 0, z: 0 }, false);
        body.setEnabled(false);
      }
      this.floorLift = Math.max(this.floorLift, this.buriedTop() + r * BURIED_SEAT - (this.cavity?.min.y ?? 0));
    } else if (this.stowed.size < StowBay.ACTIVE_MIN && this.buried.size) {
      this.wakeLayer();
    }
  }

  /** Local height of the highest buried ball centre. */
  private buriedTop(): number {
    let top = -Infinity;
    for (const l of this.buried.values()) top = Math.max(top, l.y);
    return top;
  }

  /** Switch the top buried layer back on, where it is, and lower the floor under it. */
  private wakeLayer(all = false): void {
    if (!this.buried.size) return;
    const r = this.radius * this.ballScale;
    const top = this.buriedTop(), lin = this.robot.body.linvel();
    this.frame();
    for (const [i, local] of [...this.buried]) {
      if (!all && local.y < top - r * 0.5) continue;
      this.buried.delete(i);
      const world = this.toWorld(local, this.v), body = this.pool.bodies[i];
      body.setEnabled(true);
      body.setTranslation({ x: world.x, y: world.y, z: world.z }, true);
      body.setLinvel({ x: lin.x, y: lin.y, z: lin.z }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.stowed.add(i);
    }
    this.floorLift = this.buried.size ? this.buriedTop() + r * BURIED_SEAT - (this.cavity?.min.y ?? 0) : 0;
  }

  /** The buried layers move with the chassis exactly (their bodies are off, so nothing else moves them). */
  private carryBuried(): void {
    if (!this.buried.size) return;
    this.frame();
    for (const [i, local] of this.buried) {
      const w = this.toWorld(local, this.v);
      this.pool.bodies[i].setTranslation({ x: w.x, y: w.y, z: w.z }, false);
    }
  }

  /** Robot-frame position of hopper ball `i` (null when it isn't one). */
  localOf(i: number): THREE.Vector3 | null {
    if (this.buried.has(i)) return this.buried.get(i)!.clone();
    if (!this.stowed.has(i)) return null;
    this.frame();
    return this.toLocal(this.pool.bodies[i].translation(), new THREE.Vector3());
  }

  /** Robot-frame positions of the balls in the hopper (the net drapes over them). */
  forEachLocal(cb: (x: number, y: number, z: number) => void): void {
    for (const l of this.buried.values()) cb(l.x, l.y, l.z);
    if (!this.stowed.size) return;
    this.frame();
    const p = new THREE.Vector3();
    for (const i of this.stowed) {
      if (this.staging.has(i)) continue;
      this.toLocal(this.pool.bodies[i].translation(), p);
      cb(p.x, p.y, p.z);
    }
  }

  /** Balls the feeder has hold of: still their own bodies, but moved along the feed lane instead of by the pile. */
  private readonly staging = new Set<number>();
  /** Single-file feeders: the balls in each lane, the one nearest the wheels first. `off` is what is left of the gap from
   * where a ball was picked up to the lane, along its `way` round whatever is between (`u` m travelled); `s` how far along
   * the lane it is (m). */
  private readonly lines: { i: number; s: number; off: THREE.Vector3; way: THREE.Vector3[]; cum: number[]; u: number }[][] = [];
  /** Each lane as it was one step ago. */
  private readonly lastLane: THREE.Vector3[][] = [];
  /** Wide drums: balls on their way from the kicker out through the wheels. `u` runs 0 to 1 and gets there in `eta` seconds. */
  private readonly channel = new Map<number, { pts: THREE.Vector3[]; cum: number[]; u: number; eta: number; asked: number; z: number }>();
  /** Where the feeder wants each of its balls at the end of this step (robot frame). */
  private readonly fedAt = new Map<number, THREE.Vector3>();
  /** How far each lane (or the wide kicker, lane 0) is behind its rated pace (s). */
  private readonly starving: number[] = [];
  /** From the kicker out past the wheels of a wide drum (s). */
  static readonly THROUGH_TIME = 0.14;

  private take(i: number): void {
    this.staging.add(i);
    this.pool.setStowed(i, GROUPS.feeding, this.ballScale); // its lane goes through the mechanism, but it still shoves other FUEL
  }
  private giveBack(i: number): void {
    if (!this.staging.delete(i)) return;
    this.fedAt.delete(i);
    if (this.stowed.has(i)) this.pool.setStowed(i, GROUPS.stowed, this.ballScale);
  }
  private clearStaging(): void {
    for (const i of [...this.staging]) this.giveBack(i);
    this.lines.length = this.starving.length = this.lastLane.length = 0;
    this.channel.clear();
    this.fedAt.clear();
  }

  /** The hopper ball the feeder can grab at `entry` right now, or (after waiting in vain) the nearest one anywhere. */
  private grab(entry: THREE.Vector3, lane: number, wideZ?: number): number {
    if (this.stowed.size <= this.staging.size && this.buried.size) this.wakeLayer();
    const r = this.radius, p = new THREE.Vector3(), wait = this.starving[lane] ?? 0, desperate = wait > STARVED;
    // While nothing comes by itself it reaches further: the throat's wheels pull on whatever is nearest.
    const grip = r * (1.7 + 10 * Math.max(0, wait - 0.08));
    const t = this.cavity?.throat, lip = t && throatLip(t);
    let best = -1, near = Infinity;
    for (const i of this.stowed) {
      if (this.staging.has(i)) continue;
      this.toLocal(this.pool.bodies[i].translation(), p);
      const dx = p.x - entry.x, dy = p.y - entry.y, dz = p.z - (wideZ ?? entry.z);
      // A ball leaning on the kicker stack is rolled down its back and under it.
      const leaning = !!t && p.y > lip![1] && p.y < lip![1] + r * STACK_REACH && p.x > throatWall(t, p.y) - r * 1.35;
      const reach = leaning ? r * 1.6 : wideZ === undefined ? Math.hypot(dx, dy, dz) : Math.hypot(dx, dy), d = wideZ === undefined ? reach : reach * 0.5 + Math.abs(dz);
      if (d >= near || (!desperate && reach > grip)) continue;
      // Two balls can't enter a drum through the same spot.
      if (wideZ !== undefined && [...this.channel].some(([k, c]) => c.u < 0.7 && Math.abs(c.z - p.z) < r * 1.7 && this.toLocal(this.pool.bodies[k].translation(), this.w).distanceTo(p) < r * 1.9)) continue;
      best = i; near = d;
    }
    return best;
  }

  /** Load-time work for the finished (merged) model: everything `wayIn` can ask about, from any ball in the hopper to where each lane begins. */
  prepare(): void {
    const cav = this.robot.fuelCavity();
    if (!cav) return;
    const region = new THREE.Box3(cav.min.clone(), cav.max.clone()), c = this.robot.config.launcher;
    for (let l = 0; l < Math.max(1, c?.mounts?.length ?? 1, Math.round(c?.exits ?? 1)); l++) {
      const start = this.robot.feedPath(l)[0];
      if (start) region.expandByPoint(start);
    }
    prepareRoutes(this.robot.visual, region, this.radius * 0.75);
  }

  /** From where a ball lies to the lane, round the robot's parts. */
  private wayIn(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    return approachRoute(this.robot.visual, from, to, this.radius * 0.75);
  }

  /** Single-file feeders: balls ride the drawn lane nose to tail up to the wheels and wait there. */
  private runLines(dt: number): void {
    const r = this.radius, pitch = r * 2.04, feeding = this.feedingIndexer, c = this.robot.config.launcher;
    const lanes = Math.max(1, c.turret && c.mounts?.length ? c.mounts.length : Math.round(c.exits ?? 1));
    const speed = Math.min(6, Math.max(1.2, pitch * c.rate / lanes * 1.6)) * dt;
    const at = new THREE.Vector3();
    for (let l = 0; l < lanes; l++) {
      const line = this.lines[l] ??= [];
      if (!feeding && !line.length) { this.starving[l] = 0; delete this.lastLane[l]; continue; }
      const now = this.robot.feedPath(l), last = this.lastLane[l];
      if (now.length < 2) continue;
      this.lastLane[l] = now;
      // Lanes that ride on a rotor or a turret: the balls go where the lane will be drawn once this step is over.
      const pts = now.map((p, k) => last?.length === now.length && last[k].distanceTo(p) < 0.08 ? p.clone().multiplyScalar(2).sub(last[k]) : p);
      const cum = lengths(pts), len = cum[cum.length - 1], slots = Math.max(1, Math.min(8, Math.floor(len / pitch) + 1)), tail = line[line.length - 1];
      // How far this lane is behind its rated pace: feeding time, less what each ball it took was due. Falling behind, it
      // reaches further for the next one (see grab), so the scattered last FUEL still comes at the robot's rate.
      if (feeding && line.length < slots) this.starving[l] = Math.min(STARVED + 0.1, (this.starving[l] ?? 0) + dt);
      if (feeding && line.length < slots && (!tail || tail.s >= pitch * 0.9)) {
        const i = this.grab(pts[0], l);
        if (i >= 0) {
          this.take(i);
          const way = this.wayIn(this.toLocal(this.pool.bodies[i].translation(), new THREE.Vector3()), pts[0]);
          line.push({ i, s: 0, off: way[0].clone().sub(pts[0]), way, cum: lengths(way), u: 0 });
          this.starving[l] = Math.max(0, this.starving[l] - lanes / c.rate);
        }
      }
      line.forEach((b, k) => {
        const goal = Math.min(len - k * pitch, k ? line[k - 1].s - pitch * 0.96 : Infinity);
        // Once it runs dry or the trigger is let go the feeder stops where it is.
        // It reaches the lane before riding it, so it stays on the way in.
        const length = b.cum[b.cum.length - 1];
        if (feeding && b.s < goal && b.u >= length - this.radius) b.s = Math.min(goal, b.s + speed);
        // Going the long way round takes no longer than the straight run would.
        b.u += CATCH_SPEED * dt * Math.min(2.5, length / Math.max(0.05, b.way[0].distanceTo(b.way[b.way.length - 1])));
        along(b.way, b.cum, Math.min(b.u, length), b.off).sub(b.way[b.way.length - 1]);
        this.moveFed(b.i, along(pts, cum, Math.max(0, b.s), at).add(b.off), dt);
      });
    }
  }

  /** Wide drum: claim the ball lying nearest `z` along the kicker for a shot due in THROUGH_TIME. */
  takeThrough(z: number, slack: number, span: number): { i: number; z: number } | null {
    this.frame();
    const lane = this.robot.feedPath(0), i = this.grab(lane[0], 0, z);
    if (i < 0) return null;
    this.starving[0] = Math.max(0, (this.starving[0] ?? 0) - 1 / this.robot.config.launcher.rate);
    const from = this.toLocal(this.pool.bodies[i].translation(), new THREE.Vector3());
    // It goes straight through from where it met the kicker, nudged only if it lies far from this shot's stretch of drum.
    const end = THREE.MathUtils.clamp(THREE.MathUtils.clamp(from.z, z - slack, z + slack), -span, span), exit = this.robot.launcherExit(-end);
    // From further back in the hopper it first comes to the kicker.
    const rest = Math.hypot(from.x - lane[0].x, from.y - lane[0].y) > this.radius * 0.6 ? lane : lane.slice(1); rest.push(new THREE.Vector3(exit.forward, exit.up, end));
    const t = this.cavity?.throat;
    if (t && from.y > throatLip(t)[1]) { // down past the lower edge of the kicker stack
      const x = Math.min(from.x, throatLip(t)[0] - this.radius);
      rest.unshift(new THREE.Vector3(x, throatFloor(t, x) + this.radius * 1.15, end));
    }
    rest.forEach((p, k) => { p.z = THREE.MathUtils.clamp(THREE.MathUtils.lerp(from.z, end, Math.min(1, (k + 1) / 3)), -span, span); }); // lined up before, and never outside, the column's side plates
    const pts = [...this.wayIn(from, rest[0]), ...rest.slice(1)];
    this.take(i);
    this.channel.set(i, { pts, cum: lengths(pts), u: 0, eta: StowBay.THROUGH_TIME, asked: this.time, z: from.z });
    return { i, z: end };
  }
  inChannel(i: number): boolean { return this.channel.has(i); }
  /** Channel ball `i` is due at the exit in `eta` seconds. */
  moveThrough(i: number, eta: number): void {
    const c = this.channel.get(i);
    if (c) { c.eta = eta; c.asked = this.time; }
  }
  isThrough(i: number): boolean { return (this.channel.get(i)?.u ?? 0) > 0.93; }

  private runChannel(dt: number): void {
    this.starving[0] = this.feedingIndexer ? Math.min(STARVED + 0.1, (this.starving[0] ?? 0) + dt) : 0;
    const at = new THREE.Vector3(), floor = this.channel.size ? this.robot.hopperFloorFn() : null;
    for (const [i, c] of [...this.channel]) {
      const len = c.cum[c.cum.length - 1];
      if (this.time - c.asked > 0.12) {
        // Trigger let go: it falls back onto the pile.
        c.u -= BACK_SPEED * dt / len;
        if (c.u <= 0) { this.channel.delete(i); this.giveBack(i); continue; }
      } else c.u = Math.min(1, c.u + Math.min(1.6 / StowBay.THROUGH_TIME, (1 - c.u) / Math.max(c.eta, dt)) * dt); // always moving, never early
      // Picked up by the kicker, then flung by the wheels: most of the speed comes at the end.
      along(c.pts, c.cum, len * c.u * (0.3 + 0.7 * c.u), at);
      // It rides over the floor the model draws there, which can rise above where it lay (254's hinged belt bed).
      at.y = Math.max(at.y, floor!(at.x, at.z) + this.radius * 0.8);
      this.moveFed(i, at, dt);
    }
  }

  /** Put a fed ball at `local` by the end of this step, as a velocity, so the balls it meets are pushed out of its way. */
  private moveFed(i: number, local: THREE.Vector3, dt: number): void {
    const body = this.pool.bodies[i], b = body.translation(), t = this.robot.body.translation(), lin = this.robot.body.linvel(), w = this.robot.body.angvel();
    const keep = this.fedAt.get(i) ?? new THREE.Vector3();
    this.fedAt.set(i, keep.copy(local));
    this.toWorld(local, this.v);
    const x = this.v.x - t.x, y = this.v.y - t.y, z = this.v.z - t.z;
    body.setLinvel({
      x: lin.x + w.y * z - w.z * y + (this.v.x - b.x) / dt,
      y: lin.y + w.z * x - w.x * z + (this.v.y - b.y) / dt,
      z: lin.z + w.x * y - w.y * x + (this.v.z - b.z) / dt,
    }, true);
  }

  /** The ball at the wheels of feed lane `lane`, or -1 while one is still on its way. */
  pickForLaunch(lane = 0): number {
    const first = this.lines[lane]?.[0];
    if (!first) return -1;
    const pts = this.robot.feedPath(lane), cum = lengths(pts);
    return first.s >= cum[cum.length - 1] - this.radius && first.off.length() < this.radius * 0.5 ? first.i : -1;
  }

  /**
   * The chassis was moved without stepping the world (respawn, scripted placement, kinematic climb jump): carry every held
   * ball with it, at the same spot in the hopper, so none is left behind to be mistaken for a spill.
   */
  private carryTeleport(): void {
    const t = this.robot.body.translation(), r = this.robot.body.rotation();
    const pos = new THREE.Vector3(t.x, t.y, t.z), quat = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    if (this.hasLast && (pos.distanceTo(this.lastPos) > 0.3 || this.lastQuat.angleTo(quat) > 0.6) && (this.stowed.size || this.feeding.size)) {
      const inv = this.lastQuat.clone().invert(), p = new THREE.Vector3(), lin = this.robot.body.linvel();
      for (const i of [...this.stowed, ...this.feeding.keys()]) {
        const body = this.pool.bodies[i], b = body.translation();
        p.set(b.x - this.lastPos.x, b.y - this.lastPos.y, b.z - this.lastPos.z).applyQuaternion(inv).applyQuaternion(quat).add(pos);
        body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
        body.setLinvel({ x: lin.x, y: lin.y, z: lin.z }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    }
    this.lastPos.copy(pos); this.lastQuat.copy(quat); this.hasLast = true;
  }

  /** Once per physics step, before the world steps. */
  update(dt: number): void {
    this.time += dt;
    this.carryTeleport();
    const cav = this.liveCavity();
    if (!cav) return;
    this.cavity = cav;
    this.syncWalls(cav);
    this.syncSolids(cav);
    this.frame();
    this.syncCad(dt);
    this.carryBuried();
    // A hit, a hard start or stop, or a turn sloshes the whole pile: wake the buried layers at once, and don't bury
    // again until the chassis has been calm for a while (burying mid-slosh makes balls pop back in at stale spots).
    {
      const v = this.robot.body.linvel(), w = this.robot.body.angvel();
      const jolt = Math.hypot(v.x - this.lastVel.x, v.z - this.lastVel.z) / Math.max(dt, 1e-3) > 3 || Math.abs(w.y) > 0.8;
      this.lastVel.set(v.x, v.y, v.z);
      if (jolt) { this.calmSince = this.time; if (this.buried.size) this.wakeLayer(true); }
    }
    if (++this.lastCheck >= 10) {
      this.lastCheck = 0;
      // A dye rotor keeps its load moving (agitating or feeding), so nothing in it is ever buried.
      if (this.time - this.calmSince > 1.5 && !this.feedingIndexer && !this.robot.hasFloorRotor) this.rebalance();
    }
    // Feeding moves the bottom of the pile (the balls on the floor rollers and at the indexer): it all has to be live.
    if (this.feedingIndexer && this.buried.size) this.wakeLayer(true);
    if (this.robot.capturesByContact) { this.frame(); this.robot.watchForFuel(this.pool, dt); this.captureByContact(); }
    if (!this.stowed.size && !this.feeding.size) return;
    this.frame();
    const r = this.radius, p = new THREE.Vector3(), target = new THREE.Vector3(), vel = new THREE.Vector3();
    // Balls being pulled in by the intake rollers along the model's own intake lane.
    // Models with roller hooks: the drawn rollers carry the ball. Others: the intake lane does, but only while the ball is
    // still on it (knocked off it, it is on its own).
    this.softenLanding(dt, cav);
    const rollers = this.robot.intakeRollers(), hooks = !!this.robot.hasRollerHooks, byContact = true;
    for (const [i, f] of this.feeding) {
      const body = this.pool.bodies[i];
      this.toLocal(body.translation(), p);
      const within = p.x > cav.min.x + r * 0.6 && p.x < cav.max.x - r * 0.6 && Math.abs(p.z - (cav.min.z + cav.max.z) / 2) < (cav.max.z - cav.min.z) / 2 - r * 0.6
        && p.y > cav.min.y && p.y < cav.max.y + (cav.open ? 3 * r : 0);
      // Rollers carry a ball only while it touches one that is running (models with roller hooks); otherwise the
      // intake lane stands in for them up to the stow point.
      const gripped = hooks ? this.touchesRoller(p, rollers, r) : f.k < f.pts.length - 1 && this.onLane(p, f.pts, f.k, r);
      if (within && (byContact ? !gripped || p.y < cav.max.y : f.k >= f.pts.length - 1)) {
        this.feeding.delete(i);
        this.stowed.add(i);
        this.pool.setStowed(i, GROUPS.stowed, this.ballScale);
        if (cav.open) this.landing.set(i, LANDING_TIME);
        continue;
      }
      if (byContact) {
        // Let go outside the hopper (it fell back off the rollers, or they stopped): an ordinary field ball where it is.
        f.loose = gripped ? 0 : f.loose + dt;
        if (f.loose > LOOSE_AFTER || f.t > FEED_TIMEOUT * 3) { this.feeding.delete(i); this.dropOut(i, p, cav); continue; }
        f.t += dt;
        if (!gripped) continue; // momentum and gravity only
      } else if (f.t > FEED_TIMEOUT) {
        this.stats.timeouts++;
        this.feeding.delete(i);
        this.dropIn(i, cav);
        continue;
      }
      f.t += dt;
      while (f.k < f.pts.length - 1 && p.distanceTo(f.pts[f.k]) < r * 1.3) f.k++;
      target.copy(f.pts[Math.min(f.k, f.pts.length - 1)]);
      if (f.pts.length < 2) this.mouth(cav, p, target);
      vel.copy(target).sub(p);
      const dist = vel.length();
      vel.multiplyScalar(dist > 1e-6 ? Math.min(PULL, dist / Math.max(dt, 1e-3)) / dist : 0).applyQuaternion(this.q);
      const lin = this.robot.body.linvel();
      body.setLinvel({ x: lin.x + vel.x, y: lin.y + vel.y + 9.81 * dt, z: lin.z + vel.z }, true);
    }
    this.dampRelative(dt);
    if (this.robot.wideShooter) this.runChannel(dt); else this.runLines(dt);
    if (this.feedingIndexer) this.driveFloor(cav);
    else if (this.robot.hasFloorRotor) this.driveFloor(cav, true);
    // A ball that is over a wall's top edge (open hopper) is an ordinary field ball again. A ball that is merely outside
    // the walls below the rim was left there by a wall that moved in (retracting extension, lowered roof): it is pushed
    // back inside, never dropped.
    this.contain(cav, p, r);
  }

  /**
   * The driven floor carries the balls lying on it toward the indexer entry at roller surface speed (friction: their
   * horizontal velocity relative to the chassis eases toward it). Balls on the pile above, or on an undriven part of the
   * floor, are left alone.
   */
  private driveFloor(cav: Cavity, agitate = false): void {
    if (!this.stowed.size) return;
    const r = this.radius * this.ballScale, floor = cav.min.y + this.floorLift, t = cav.throat;
    const wide = (this.robot.config.launcher.exits ?? 1) > 1 || !this.robot.feedEntry(0);
    // A single-lane feeder with no declared floor is a spindexer / rotor hopper (the REBUILT single-lane pattern): its
    // floor turns about the hopper centre.
    const entry = this.entry(cav, new THREE.Vector3()), span = this.robot.drivenFloorSpan();
    const rotors = this.robot.floorRotors(), belts = agitate ? [] : this.robot.floorBelts();
    if (!rotors.length && !belts.length && !wide && !span) {
      const radius = Math.max(cav.max.x - cav.min.x, cav.max.z - cav.min.z) / 2;
      rotors.push({ x: (cav.min.x + cav.max.x) / 2, z: (cav.min.z + cav.max.z) / 2, radius, rate: HIDDEN_ROTOR, inward: radius / 4 });
    }
    // One throat per feed lane; a ball heads for the one on its own rotor.
    const throats = rotors.length > 1 || belts.length ? (rotors.length > 1 ? rotors : this.robot.config.launcher.mounts ?? [0]).map((_: unknown, k: number) => this.robot.feedEntry(k) ?? entry) : [entry];
    const lo = span ? span[0] - r : -Infinity, hi = span ? span[1] + r : Infinity;
    const p = new THREE.Vector3(), rel = new THREE.Vector3(), want = new THREE.Vector3();
    const lin = this.robot.body.linvel(), base = new THREE.Vector3(lin.x, lin.y, lin.z).applyQuaternion(this.qi);
    // While feeding, the intake rollers keep turning too: a ball resting on one (on a folded intake) is rolled on in.
    const floorAt = this.floorFn(cav); // trays and ramps beside the main floor carry what lies on them too
    const rollers = agitate || !this.robot.hasRollerHooks ? [] : this.robot.intakeRollers().map(k => ({ ...k, on: true }));
    // FUEL lying on a deck over the mechanism (lane cover, turret plate) doesn't stay there: shaken by the feeding robot
    // it rolls off toward the open side of the hopper.
    const decks = agitate ? [] : (cav.keepouts ?? []).filter(k => k.top < cav.max.y + 1), shed = new THREE.Vector3((cav.min.x + cav.max.x) / 2, 0, (cav.min.z + cav.max.z) / 2);
    for (const k of decks) { shed.x -= k.x / decks.length; shed.z -= k.z / decks.length; }
    if (shed.length() > 0.02) shed.setLength(DECK_SPEED); else decks.length = 0;
    for (const i of this.stowed) {
      if (this.staging.has(i)) continue;
      const body = this.pool.bodies[i];
      this.toLocal(body.translation(), p);
      if (decks.some(k => { const top = k.radiusTop ?? k.radius; return p.y > k.top && p.y < k.top + top * 0.35 + r * 1.5 && Math.hypot(p.x - k.x, p.z - k.z) < top + r * 0.5; })) {
        const v = body.linvel();
        rel.set(v.x, v.y, v.z).applyQuaternion(this.qi).sub(base);
        rel.x += (shed.x - rel.x) * 0.3; rel.z += (shed.z - rel.z) * 0.3;
        rel.add(base).applyQuaternion(this.q);
        body.setLinvel({ x: rel.x, y: rel.y, z: rel.z }, true);
        continue;
      }
      // The kicker stack turns up on the shooter's side, so on the hopper's side it draws what leans on it down to the lip.
      if (t && !agitate && p.y > throatLip(t)[1] && p.y < throatLip(t)[1] + r * STACK_REACH && p.x > throatWall(t, p.y) - r * 1.3) {
        const v = body.linvel(), down = lin.y - STACK_SPEED;
        body.setLinvel({ x: v.x, y: v.y + (Math.min(v.y, down) - v.y) * STACK_GRIP, z: v.z }, true);
        continue;
      }
      if ((p.y > Math.max(floor, floorAt(p.x, p.z)) + r * 1.35 || p.x < lo || p.x > hi) && !(rollers.length && this.touchesRoller(p, rollers, this.radius))) continue;
      // A roller floor drives straight along the robot toward the entry line of a wide feeder, toward the lane of a
      // single one (converging every ball on one point only wedges the floor layer).
      // Real rollers are never perfectly square: a slight skew (alternating per ball) lets a ball pushed head-on into a
      // post slide round it instead of balancing there.
      const ri = rotors.findIndex(q => Math.hypot(p.x - q.x, p.z - q.z) < q.radius + r * 0.5), rotor = rotors[ri];
      const belt = rotor ? undefined : belts.find(b => p.x > b.x[0] && p.x < b.x[1] && p.z > b.z[0] && p.z < b.z[1]);
      if (rotor) {
        // The plate carries what lies on it at its own speed, the way it is drawn turning; the guide or fin walks the
        // ball in toward the throat as it goes round (out again when the plate runs backwards to agitate the load).
        const dx = p.x - rotor.x, dz = p.z - rotor.z, out = Math.hypot(dx, dz) || 1e-6, w = rotor.rate * ROTOR_GRIP;
        const walk = -rotor.inward * w / out;
        want.set(w * dz + walk * dx, 0, -w * dx + walk * dz);
        if (want.lengthSq() < 1e-4) continue;
      } else if (agitate) continue;
      else if (belt) want.set(belt.v[0], 0, belt.v[1]);
      else {
        // Beside the plates of a rotor hopper the tray rolls it onto the nearest plate, which takes it round from there.
        const to = rotors.length ? rotors.reduce((a, b) => Math.hypot(p.x - b.x, p.z - b.z) < Math.hypot(p.x - a.x, p.z - a.z) ? b : a) : entry;
        want.set(to.x - p.x, 0, wide ? Math.abs(to.x - p.x) * (i % 2 ? 0.15 : -0.15) : to.z - p.z);
      }
      if (!rotor && !belt) {
        const d = want.length();
        if (d < r * 0.5) continue;
        want.multiplyScalar(FLOOR_SPEED / d);
      }
      const v = body.linvel();
      rel.set(v.x, v.y, v.z).applyQuaternion(this.qi).sub(base);
      const grip = rotor ? 0.12 : t || belt ? 0.6 : 0.3; // the drawn plate and fins already drag it (see buildCad)
      rel.x += (want.x - rel.x) * grip; rel.z += (want.z - rel.z) * grip;
      rel.add(base).applyQuaternion(this.q);
      body.setLinvel({ x: rel.x, y: rel.y, z: rel.z }, true);
    }
    if (agitate) return;
    // The feeder's own wheels at the throat (or all along a wide kicker) draw in what comes near; while none does, from
    // further off, as the driver of a real one would shake the load down.
    throats.forEach((throat, l) => {
      const reach = r * (THROAT_REACH + 8 * Math.min(1, this.starving[wide ? 0 : l] ?? 0));
      for (const i of this.stowed) {
        if (this.staging.has(i)) continue;
        const body = this.pool.bodies[i];
        this.toLocal(body.translation(), p);
        want.set(throat.x - p.x, throat.y - p.y, wide ? 0 : throat.z - p.z);
        const d = want.length();
        if (d > reach || d < r * 0.3) continue;
        want.multiplyScalar(THROAT_PULL / d);
        const v = body.linvel();
        rel.set(v.x, v.y, v.z).applyQuaternion(this.qi).sub(base);
        rel.lerp(want, 0.25);
        rel.add(base).applyQuaternion(this.q);
        body.setLinvel({ x: rel.x, y: rel.y, z: rel.z }, true);
      }
    });
  }

  /** Still riding the intake lane: within a ball and a bit of the segment it is heading along (robot frame). */
  private onLane(p: THREE.Vector3, pts: THREE.Vector3[], k: number, r: number): boolean {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(k, pts.length - 1)], ab = new THREE.Vector3().subVectors(b, a);
    const t = THREE.MathUtils.clamp(new THREE.Vector3().subVectors(p, a).dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1);
    return p.distanceTo(a.clone().addScaledVector(ab, t)) < r * 1.6;
  }

  /** Rolling resistance of foam FUEL in the hopper: its motion relative to the chassis dies away (not its motion with it). */
  private dampRelative(dt: number): void {
    const lin = this.robot.body.linvel(), k = Math.exp(-RELATIVE_DAMPING * dt);
    for (const i of this.stowed) {
      if (this.staging.has(i)) continue;
      const b = this.pool.bodies[i];
      if (b.isSleeping()) continue;
      const v = b.linvel();
      b.setLinvel({ x: lin.x + (v.x - lin.x) * k, y: v.y, z: lin.z + (v.z - lin.z) * k }, false);
    }
  }

  /** Within grip of a running intake roller (robot frame). */
  private touchesRoller(p: THREE.Vector3, rollers: ReturnType<Robot['intakeRollers']>, r: number): boolean {
    const d = new THREE.Vector3();
    for (const roller of rollers) {
      if (!roller.on) continue;
      d.copy(p).sub(roller.c);
      const along = d.dot(roller.u);
      if (Math.abs(along) > roller.length / 2 + r * 0.3) continue;
      d.addScaledVector(roller.u, -THREE.MathUtils.clamp(along, -roller.length / 2, roller.length / 2));
      if (d.length() < roller.radius + r + GRIP) return true;
    }
    return false;
  }

  /** Field FUEL touching a running capture roller comes in, where it is and moving as it is. */
  /**
   * A team tunes its intake so FUEL drops into the hopper instead of clearing its far wall: a ball that has just come off
   * the rollers of an open hopper rises no higher than the rim and crosses it at a moderate speed.
   */
  private softenLanding(dt: number, cav: Cavity): void {
    if (!this.landing.size) return;
    const lin = this.robot.body.linvel(), p = new THREE.Vector3(), v = new THREE.Vector3();
    for (const [i, left] of this.landing) {
      if (left <= dt || !this.stowed.has(i)) { this.landing.delete(i); continue; }
      this.landing.set(i, left - dt);
      const body = this.pool.bodies[i], b = body.linvel();
      this.toLocal(body.translation(), p);
      v.set(b.x - lin.x, b.y - lin.y, b.z - lin.z);
      const up = Math.sqrt(2 * 9.81 * Math.max(0, cav.max.y - p.y)), flat = Math.hypot(v.x, v.z), k = flat > LANDING_SPEED ? LANDING_SPEED / flat : 1;
      if (v.y <= up && k === 1) continue;
      body.setLinvel({ x: lin.x + v.x * k, y: lin.y + Math.min(v.y, up), z: lin.z + v.z * k }, true);
    }
  }

  private captureByContact(): void {
    const robot = this.robot;
    if (!robot.enabled || !robot.lastCommand.intake || robot.intakeRoom <= 0) return;
    const rollers = robot.intakeRollers().filter(k => k.capture && k.on);
    if (!rollers.length) return;
    const t = robot.body.translation(), r = this.radius, p = new THREE.Vector3();
    const reach = 1.2, field = this.pool.near;
    for (let i = 0; i < this.pool.count; i++) {
      if (this.pool.state[i] !== 'field' || !field(i, t.x, t.z, reach) || robot.justLaunched(i)) continue;
      const b = this.pool.bodies[i].translation();
      if (Math.abs(b.x - t.x) > reach || Math.abs(b.z - t.z) > reach) continue;
      if (!this.touchesRoller(this.toLocal(b, p), rollers, r)) continue;
      robot.noteCapture(b);
      this.pool.hold(i, robot.id);
      robot.held.push(i);
      if (robot.intakeRoom <= 0) return;
    }
  }

  /**
   * A ball the intake let go of. Already past the bumpers it is inside the robot, so it goes into the hopper: released
   * there as a field ball it would sit inside the chassis collider and lift the robot onto it (beached). Out on the
   * intake it drops back to the field, same body, same motion, passing through the robot until it is clear of the frame.
   */
  private dropOut(i: number, p: THREE.Vector3, cav: Cavity): void {
    // The intake only captures while the robot has room for the ball, so a ball it could not seat at the mouth (the pile
    // there is heaped to the net) goes on the lowest free spot of the pile instead of back to the field: otherwise a
    // nearly full hopper sheds balls at the mouth while its far end is still empty, and never reaches its capacity.
    if (this.insertOnPile(i, cav)) return;
    const fp = this.robot.footprint, r = this.radius;
    if (Math.abs(p.x) < fp.length / 2 - r * 0.25 && Math.abs(p.z) < fp.width / 2 - r * 0.25) { this.dropIn(i, cav); return; }
    const k = this.robot.held.lastIndexOf(i);
    if (k >= 0) this.robot.held.splice(k, 1);
    this.pool.releaseToField(i);
    this.pool.releaseGhost(i, () => spawnClearance(this.robot, this.pool.position(i), this.radius, this.pool.colliderHalfHeight) > 0.02, 1);
    this.robot.noteLaunch(i);
  }

  /**
   * Seat a held ball on the lowest free spot of the pile: a grid over the cavity, each spot resting on the balls beneath
   * it and under the roof / net there. False when nothing fits (the hopper is physically full).
   * With `heap` (the mechanisms to keep clear of) the pile may stand over the rim of an open hopper.
   */
  private insertOnPile(i: number, cav: Cavity, heap?: Cavity['keepouts'], grid = 1.6, fine = false): boolean {
    this.frame();
    const rs = this.radius * this.ballScale, step = rs * grid;
    const cx = (cav.min.x + cav.max.x) / 2, cz = (cav.min.z + cav.max.z) / 2;
    const hx = (cav.max.x - cav.min.x) / 2 - rs, hz = (cav.max.z - cav.min.z) / 2 - rs;
    if (hx <= 0 || hz <= 0) return false;
    const ceilingAt = cav.open ? this.robot.tiedRoofFn() : this.robot.hopperCeilingFn(), floorAt = this.floorFn(cav);
    const balls: THREE.Vector3[] = [];
    for (const j of this.stowed) if (j !== i) balls.push(this.toLocal(this.pool.bodies[j].translation(), new THREE.Vector3()));
    const nx = Math.max(1, Math.round(hx * 2 / step)), nz = Math.max(1, Math.round(hz * 2 / step));
    const probe = new THREE.Vector3();
    let best: THREE.Vector3 | null = null, least = Infinity;
    for (let a = 0; a <= nx; a++) for (let b = 0; b <= nz; b++) {
      const x = cx - hx + (a / nx) * 2 * hx, z = cz - hz + (b / nz) * 2 * hz;
      let y = Math.max(cav.min.y + this.floorLift, floorAt(x, z)) + rs + SKIN;
      for (const q of balls) {
        const d2 = (q.x - x) ** 2 + (q.z - z) ** 2, reach = (fine ? 3.5 : 4) * rs * rs; // the last ones squeeze in: foam gives 6 %
        if (d2 < reach) y = Math.max(y, q.y + Math.sqrt(reach - d2) + SKIN);
      }
      if (!heap && y > Math.min(cav.max.y, ceilingAt(x, z)) - rs + (fine ? 0.006 : 0)) continue;
      if (heap && y > cav.max.y && (Math.abs(x - cx) > hx - rs * 0.6 || Math.abs(z - cz) > hz - rs * 0.6 || beyondFuelOutline(x, z, cav.outline) > -rs * 1.6)) continue; // it would roll off there
      if (cav.throat && y + rs > throatLip(cav.throat)[1] && x + rs > throatWall(cav.throat, Math.max(y, throatLip(cav.throat)[1] + 1e-3))) continue;
      const score = heap && y > cav.max.y - rs ? y + rs * Math.max(Math.abs(x - cx) / hx, Math.abs(z - cz) / hz) : y;
      if (score >= least) continue;
      probe.set(x, y, z);
      if (clearFuelKeepouts(probe, rs, heap && y + rs > cav.max.y ? heap : cav.keepouts ?? [], cav) || clearHopperChamfer(probe, rs, cav.chamfer) || clearFuelOutline(probe, rs, cav.outline)) continue;
      best = new THREE.Vector3(x, y, z); least = score;
    }
    // Nearly full, the last gaps lie between the coarse grid's points.
    if (!best) return !fine && this.insertOnPile(i, cav, heap, 0.5, true);
    this.place(i, best);
    this.stowed.add(i);
    this.pool.setStowed(i, GROUPS.stowed, this.ballScale);
    return true;
  }

  /** Called once per rendered frame, after the physics steps: undo any pop through a wall before it is drawn. */
  settle(): void {
    if (!this.stowed.size) return;
    this.cavity = this.liveCavity();
    if (this.fedAt.size) {
      this.frame();
      for (const [i, l] of this.fedAt) { const w = this.toWorld(l, this.v); this.pool.bodies[i].setTranslation({ x: w.x, y: w.y, z: w.z }, true); }
    }
    if (this.cavity) { this.frame(); this.contain(this.cavity, new THREE.Vector3(), this.radius); }
  }

  /** Hopper floor height over (x, z): the bins' own profiles and the sloping floor down to the feeder. */
  private floorFn(cav: Cavity): (x: number, z: number) => number {
    const bins = this.robot.hopperFloorFn(), t = cav.throat;
    return t ? (x, z) => Math.max(bins(x, z), throatFloor(t, x)) : bins;
  }

  private containPass = 0;
  private contain(cav: Cavity, p: THREE.Vector3, r: number): void {
    const cx = (cav.min.x + cav.max.x) / 2, cz = (cav.min.z + cav.max.z) / 2;
    const rs = r * this.ballScale; // the whole ball stays inside the side walls
    const hx = (cav.max.x - cav.min.x) / 2 - rs, hz = (cav.max.z - cav.min.z) / 2 - rs;
    const ceilingAt = cav.open ? this.robot.tiedRoofFn() : this.robot.hopperCeilingFn(), floorAt = this.floorFn(cav);
    // Columns, corners and curved walls are colliders already: look for a ball knocked into one every few passes only.
    const solids = ++this.containPass % 4 === 0;
    for (const i of [...this.stowed]) {
      if (this.staging.has(i)) continue;
      const body = this.pool.bodies[i];
      this.toLocal(body.translation(), p);
      // Above the way out to the feeder the hopper ends at its front wall.
      const t = cav.throat, lip = t && throatLip(t), high = !!lip && p.y > lip[1], front = t && high ? throatWall(t, p.y) : cav.max.x;
      const beyondLip = p.x < cav.min.x-r*.2 || p.x > front+r*.2 || p.z < cav.min.z-r*.2 || p.z > cav.max.z+r*.2 || beyondFuelOutline(p.x, p.z, cav.outline) > r*.2;
      // Over an open hopper's rim there is no wall: a ball up there rolls off unless the ones under it cradle it.
      const overRim = cav.open && p.y > cav.max.y + r * RIM_HOLD;
      // Firm faces (as rebuilt.firstroboticsim does): any ball more than a 4 mm skin into a side wall, the floor or a
      // roof is put back on the face.
      const maxX = Math.min(hx, front - rs - cx), outX = !overRim && (p.x - cx < -hx - SKIN || p.x - cx > maxX + SKIN), outZ = !overRim && Math.abs(p.z - cz) > hz + SKIN;
      // The bins' own roof over this spot (a net's dome tied low at the rim, a sloped or stepped roof) caps a covered hopper.
      const under = lip && !high && p.x > lip[0] ? lip[1] : Infinity;
      const roof = Math.min(under, cav.open ? Infinity : cav.max.y, ceilingAt(p.x, p.z));
      const floor = Math.max(cav.min.y + this.floorLift, floorAt(p.x, p.z)), outY = p.y < floor + rs - SKIN || p.y > (roof === Infinity ? cav.max.y + 0.6 : roof - rs + SKIN); // covered: the whole ball stays under the roof / net
      const clipped=solids && (clearHopperChamfer(p,rs,cav.chamfer)||!overRim&&clearFuelOutline(p,rs,cav.outline));
      // A ball in a mechanism envelope leaves it by the nearest side (the smallest move). Never more than KEEPOUT_STEP
      // at once: a jump to the envelope's far side, with the pile pressing back, showed as a shake.
      const beforeKeepout = this.v.copy(p);
      const kept = solids && clearFuelKeepouts(p, rs, cav.keepouts ?? [], cav);
      if (kept) {
        const dx = p.x - beforeKeepout.x, dz = p.z - beforeKeepout.z, m = Math.hypot(dx, dz);
        if (m > KEEPOUT_STEP) { p.x = beforeKeepout.x + dx * KEEPOUT_STEP / m; p.z = beforeKeepout.z + dz * KEEPOUT_STEP / m; }
      }
      const blocked = kept || clipped;
      const inverted = 1-2*(this.q.x*this.q.x+this.q.z*this.q.z)<.2;
      const escaping = cav.open && ((beyondLip && p.y>cav.max.y-r*.5) || (inverted && p.y>cav.max.y+r*.5));
      if (!outX && !outZ && !outY && !blocked && !escaping) continue;
      if (escaping) {
        this.stats.released++;
        this.stowed.delete(i);
        const held = this.robot.held.lastIndexOf(i);
        if (held >= 0) this.robot.held.splice(held, 1);
        this.pool.releaseToField(i);
        this.robot.noteLaunch(i);
        continue;
      }
      const old = p.clone();
      p.set(cx + THREE.MathUtils.clamp(p.x - cx, -hx, maxX), THREE.MathUtils.clamp(p.y, Math.min(floor + rs, roof - rs), roof - rs), cz + THREE.MathUtils.clamp(p.z - cz, -hz, hz));
      const lin = this.robot.body.linvel();
      this.toWorld(p, this.v);
      body.setTranslation({ x: this.v.x, y: this.v.y, z: this.v.z }, true);
      // Only the motion into the faces it was put back on stops (relative to the chassis); the rest of the slosh stays.
      const v = body.linvel(), rel = this.w.set(v.x - lin.x, v.y - lin.y, v.z - lin.z).applyQuaternion(this.qi);
      const push = old.sub(p); // from the face back to where the ball had got to: the outward direction per axis
      if (blocked && !outX && !outZ) {
        // Round and slanted faces (a rotor's centre column, a chamfer): the ball slides on along them.
        const into = Math.hypot(push.x, push.z);
        if (into > 1e-6) {
          const nx = push.x / into, nz = push.z / into, vn = nx * rel.x + nz * rel.z;
          if (vn > 0) { rel.x -= nx * vn; rel.z -= nz * vn; }
        }
      } else {
        if (push.x * rel.x > 0) rel.x = 0;
        if (push.z * rel.z > 0) rel.z = 0;
      }
      if (push.y * rel.y > 0) rel.y = 0;
      rel.applyQuaternion(this.q);
      body.setLinvel({ x: lin.x + rel.x, y: lin.y + rel.y, z: lin.z + rel.z }, true);
    }
  }

  /** Where the intake delivers a ball: just inside the mouth, resting on top of whatever is already there. */
  private mouth(cav: Cavity, from: THREE.Vector3, out: THREE.Vector3): void {
    const r = this.radius, side = this.robot.fuelIntakeSide();
    const x = side > 0 ? cav.max.x - r * 1.4 : cav.min.x + r * 1.4;
    const zHalf = (cav.max.z - cav.min.z) / 2 - r * 1.2, zc = (cav.min.z + cav.max.z) / 2;
    const z = THREE.MathUtils.clamp(from.z, zc - zHalf, zc + zHalf);
    let y = cav.min.y + this.floorLift + r * 1.2;
    const p = new THREE.Vector3();
    for (const i of this.stowed) {
      this.toLocal(this.pool.bodies[i].translation(), p);
      if (Math.hypot(p.x - x, p.z - z) < r * 2) y = Math.max(y, p.y + r * 1.6);
    }
    out.set(x, Math.min(y, cav.max.y + (cav.open ? r : -r)), z);
  }

  /**
   * The drawn mechanisms as colliders. What is fixed to the chassis rides on the chassis body. Every part that moves on its
   * own (the dye rotor with its fins, rollers, a folding intake) gets a kinematic body that carries the part's real speed,
   * so it pushes and drags the FUEL it touches just as it is drawn doing.
   */
  private buildCad(): void {
    const { R, world } = this.robot.physics;
    this.cad = [];
    const rotors = this.robot.rotorNodes();
    for (const g of this.robot.mechanism()) {
      const shape = R.ColliderDesc.trimesh(g.vertices, g.indices).setMass(0).setRestitution(0.12).setCollisionGroups(GROUPS.stowWall);
      if (!g.node) {
        this.cad.push({ node: null, body: null, collider: world.createCollider(shape.setFriction(0.35), this.robot.body), last: null });
        continue;
      }
      const turning = rotors.some(r => { for (let q: THREE.Object3D | null = g.node; q; q = q.parent) if (q === r) return true; return false; });
      const body = world.createRigidBody(R.RigidBodyDesc.kinematicVelocityBased());
      this.cad.push({ node: g.node, body, collider: world.createCollider(shape.setFriction(turning ? 0.9 : 0.6), body), last: null });
    }
  }

  /** Move the kinematic parts to where they are drawn, at the speed they are moving. */
  private syncCad(dt: number): void {
    if (!this.cad) this.buildCad();
    const base = this.robot.body, t = base.translation(), lin = base.linvel(), w = base.angvel();
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scale = new THREE.Vector3(), turn = new THREE.Quaternion(), arm = new THREE.Vector3(), spin = new THREE.Vector3(), slide = new THREE.Vector3();
    const live = this.stowed.size > 0;
    for (const c of this.cad!) {
      if (!c.node || !c.body) continue;
      const m = live ? this.robot.partPose(c.node) : null;
      if (c.body.isEnabled() !== !!m) c.body.setEnabled(!!m);
      if (!m) { c.last = null; continue; }
      m.decompose(pos, quat, scale);
      spin.set(0, 0, 0); slide.set(0, 0, 0);
      if (c.last) {
        turn.copy(quat).multiply(c.last.quat.invert());
        if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
        const s = Math.hypot(turn.x, turn.y, turn.z), rate = Math.min(PART_SPIN, 2 * Math.atan2(s, turn.w) / dt);
        if (s > 1e-6) spin.set(turn.x, turn.y, turn.z).multiplyScalar(rate / s).applyQuaternion(this.q);
        slide.subVectors(pos, c.last.pos).divideScalar(dt).clampLength(0, 3).applyQuaternion(this.q);
        c.last.pos.copy(pos); c.last.quat.copy(quat);
      } else c.last = { pos: pos.clone(), quat: quat.clone() };
      arm.copy(pos).applyQuaternion(this.q);
      c.body.setTranslation({ x: t.x + arm.x, y: t.y + arm.y, z: t.z + arm.z }, false);
      quat.premultiply(this.q);
      c.body.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }, false);
      c.body.setLinvel({ x: lin.x + w.y * arm.z - w.z * arm.y + slide.x, y: lin.y + w.z * arm.x - w.x * arm.z + slide.y, z: lin.z + w.x * arm.y - w.y * arm.x + slide.z }, true);
      c.body.setAngvel({ x: w.x + spin.x, y: w.y + spin.y, z: w.z + spin.z }, true);
    }
  }

  private solids: RAPIER.Collider[] = [];
  private readonly solidShape = new Signature();
  /**
   * Turret columns, chamfered corners and curved walls as solid colliders: FUEL rests on and rolls off them.
   * (`contain` only catches what a hard hit pushed through.)
   */
  private syncSolids(cav: Cavity): void {
    // To 5 mm, and 1 cm for the bounds: a pose that only trembles doesn't rebuild them.
    const shape = this.solidShape.begin();
    shape.add(cav.keepouts, 200); shape.add(cav.outline, 200); shape.add(cav.chamfer, 200); shape.add(cav.throat, 200);
    shape.add(cav.min.x, 100); shape.add(cav.max.x, 100); shape.add(cav.min.y, 100); shape.add(cav.max.y, 100);
    if (!shape.changed()) return;
    const R = this.robot.physics.R, world = this.robot.physics.world;
    for (const c of this.solids) world.removeCollider(c, false);
    this.solids = [];
    const add = (desc: RAPIER.ColliderDesc | null, friction = 0.3) => {
      if (desc) this.solids.push(world.createCollider(desc.setMass(0).setFriction(friction).setRestitution(0.12).setCollisionGroups(GROUPS.stowWall), this.robot.body));
    };
    for (const k of cav.keepouts ?? []) {
      const pts: number[] = [], top = k.radiusTop ?? k.radius;
      for (let i = 0; i < 20; i++) {
        const c = Math.cos(i * Math.PI / 10), s = Math.sin(i * Math.PI / 10);
        pts.push(k.x + c * k.radius, k.bottom, k.z + s * k.radius, k.x + c * top, k.top, k.z + s * top);
      }
      // Domed, so a ball dropped on a column rolls off it.
      pts.push(k.x, k.top + (k.flat ? 0 : top * 0.35), k.z);
      add(R.ColliderDesc.convexHull(new Float32Array(pts)));
    }
    const wall = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
      const len = Math.hypot(bx - ax, bz - az); if (len < 1e-3) return;
      const half = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(bz - az, bx - ax));
      const h = (cav.max.y - cav.min.y) / 2 + WALL / 2;
      add(R.ColliderDesc.cuboid(len / 2 + 0.01, h, WALL / 2).setRotation({ x: half.x, y: half.y, z: half.z, w: half.w })
        .setTranslation((ax + bx) / 2 + nx * WALL / 2, cav.max.y - h, (az + bz) / 2 + nz * WALL / 2));
    };
    const o = cav.outline ?? [];
    let area = 0;
    for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; area += a[0] * b[1] - b[0] * a[1]; }
    for (let i = 0; i < o.length; i++) {
      const a = o[i], b = o[(i + 1) % o.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, s = Math.sign(area);
      wall(a[0], a[1], b[0], b[1], s * (b[1] - a[1]) / len, -s * (b[0] - a[0]) / len);
    }
    const slope = (pts: HopperThroat['floor'], out: 1 | -1, friction: number) => {
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i], len = Math.hypot(bx - ax, by - ay) || 1, a = Math.atan2(by - ay, bx - ax) / 2;
        const nx = (by - ay) / len * out, ny = -(bx - ax) / len * out;
        add(R.ColliderDesc.cuboid(len / 2 + 0.004, WALL / 4, (cav.max.z - cav.min.z) / 2 + WALL).setRotation({ x: 0, y: 0, z: Math.sin(a), w: Math.cos(a) })
          .setTranslation((ax + bx) / 2 + nx * WALL / 4, (ay + by) / 2 + ny * WALL / 4, (cav.min.z + cav.max.z) / 2), friction);
      }
    };
    if (cav.throat) { slope(cav.throat.floor, 1, 0.1); slope(cav.throat.wall, -1, 0.3); }
    const c = cav.chamfer;
    if (c) for (const s of [-1, 1]) wall(c.fixedSide * c.hx, s * (c.hz - c.cut), c.fixedSide * (c.hx - c.cut), s * c.hz, c.fixedSide * Math.SQRT1_2, s * Math.SQRT1_2);
  }

  /** Floor, sides and roof follow the live hopper bounds. */
  private syncWalls(cav: Cavity): void {
    const key = [cav.min.x, cav.min.y, cav.min.z, cav.max.x, cav.max.y, cav.max.z, cav.open ? 1 : 0, this.floorLift].map(n => n.toFixed(4)).join(',');
    if (key === this.key) return;
    this.key = key;
    const R = this.robot.physics.R, world = this.robot.physics.world;
    const sx = (cav.max.x - cav.min.x) / 2, sy = (cav.max.y - cav.min.y) / 2, sz = (cav.max.z - cav.min.z) / 2;
    const cx = (cav.min.x + cav.max.x) / 2, cy = (cav.min.y + cav.max.y) / 2, cz = (cav.min.z + cav.max.z) / 2;
    // Side slabs span from just under the floor up to the rim, so an open hopper's wall top is exactly cav.max.y.
    const wy = sy + WALL / 2, wcy = cy - WALL / 2;
    const slabs = [
      { h: [sx + WALL, WALL / 2, sz + WALL], at: [cx, cav.min.y + this.floorLift - WALL / 2, cz] },
      { h: [WALL / 2, wy, sz + WALL], at: [cav.min.x - WALL / 2, wcy, cz] },
      { h: [WALL / 2, wy, sz + WALL], at: [cav.max.x + WALL / 2, wcy, cz] },
      { h: [sx + WALL, wy, WALL / 2], at: [cx, wcy, cav.min.z - WALL / 2] },
      { h: [sx + WALL, wy, WALL / 2], at: [cx, wcy, cav.max.z + WALL / 2] },
      { h: [sx + WALL, WALL / 2, sz + WALL], at: [cx, cav.max.y + WALL / 2, cz] },
    ];
    slabs.forEach((s, k) => {
      let collider = this.walls[k];
      if (!collider) {
        collider = world.createCollider(R.ColliderDesc.cuboid(s.h[0], s.h[1], s.h[2]).setMass(0).setFriction(0.5).setRestitution(0.12).setCollisionGroups(GROUPS.stowWall), this.robot.body);
        this.walls[k] = collider;
      }
      collider.setShape(new R.Cuboid(s.h[0], s.h[1], s.h[2]));
      collider.setTranslationWrtParent({ x: s.at[0], y: s.at[1], z: s.at[2] });
      collider.setEnabled(k !== 5 || !cav.open);
    });
  }
}
