import { refreshNormals } from '../render/normals';
import * as THREE from 'three';

/**
 * A knotted cord net tied round the rim of a hopper, simulated as cloth in the robot's own frame.
 *
 * The net is a grid of points: the outermost ones are tied to the rim, the rest hang in the chassis' apparent gravity
 * and are pulled together by cords that resist stretching but never push. Every ball under it is a sphere the points
 * can't enter, so each top ball raises its own dome, the cords span taut to the next ball, and the net falls slack again
 * where the load drops away. One textured surface draws the cords (their real width, fading correctly with distance).
 */

export interface FabricStyle {
  /** Mesh size: length of one side of a cell (m). */
  cell: number;
  /** Cord diameter (m). */
  cord: number;
  /** Cells hang corner-down (a knotted sports net) instead of square to the hopper. */
  diamond: boolean;
  /** Cord length over the span it is tied across (1 = drum tight). */
  slack: number;
  color?: number;
  /** Woven cloth instead of netting: no holes. */
  solid?: boolean;
}

/** Knotted black sports netting, tied loosely: 581, 1678 (TBA 2026 pit photos). Cell and cord sizes [EST from photos]. */
export const KNOTTED_NET: FabricStyle = { cell: 0.042, cord: 0.003, diamond: true, slack: 1.02 };
/** Fine square mesh, tied taut: 9496 (TBA 2026 photo of the shooter end). Cell and cord sizes [EST from the photo]. */
export const FINE_NET: FabricStyle = { cell: 0.02, cord: 0.0018, diamond: false, slack: 1.008 };

/**
 * Netting per robot model, from each team's TBA 2026 photos where the net is visible; cell and cord sizes are [EST] by
 * eye against 5.91 in FUEL or the frame. Robots not listed use KNOTTED_NET.
 */
export const NET_STYLES: Record<string, FabricStyle> = {
  'matterhorn-9496': FINE_NET,
  'roman-6329': FINE_NET,                                       // dense dark mesh, bunched at the drum end
  'chunk-7769': FINE_NET,                                       // [EST] thin net over the black hopper
  'ripcurrent-4414': { ...FINE_NET, slack: 1.004 },             // [EST] "very elastic net" (binder)
  'madtown-2026-1323': { ...KNOTTED_NET, cell: 0.032, cord: 0.003, slack: 1.035 }, // four or five diamonds across a ball, sagging (2026 Daly Q87 video)
  'triple-threat-9128': { ...KNOTTED_NET, cell: 0.036, cord: 0.0028, slack: 1.03 }, // about four cells across a ball, loose (aQTnR2T)
  'motomoto-4946': { cell: 0.013, cord: 0.0022, diamond: false, slack: 1.16, color: 0x6f7377 }, // gray fine mesh hanging loose from the crossbar (match photo bFXYefw)
  'simbot-tim-1114': { ...FINE_NET, slack: 1.02, color: 0xd6301c, solid: true }, // red-orange plush cloth bulging over the load (UrV2T0c, TBA 2026)
};

export interface FabricFrame {
  /** Rectangle the net is tied round (robot frame): centre and half extents. */
  cx: number; sx: number; sz: number;
  /** Height of the tie line at (x, z). */
  rim: number | ((x: number, z: number) => number);
  /** Ball centres (robot frame, xyz triples) and how many. */
  balls: ArrayLike<number>; count: number; radius: number;
  /** Nothing may be drawn above this (the robot height limit). */
  maxY: number;
  /** Apparent gravity in the robot frame. */
  gravity: THREE.Vector3;
  /** Round openings with a stiff collar tied at rim height (a turret). */
  openings?: { x: number; z: number; radius: number }[];
  /** Cut corners of the hopper: |x| side `fixedSide`, see `hopperChamfer`. */
  chamfer?: { hx: number; hz: number; cut: number; fixedSide: number };
}

/** Is there a page to draw on? (The simulation worker has a stand-in `document`, see sim/workerShim.ts.) */
const ON_SCREEN = typeof document !== 'undefined' && !('importScripts' in globalThis);
const STEP = 1 / 90, ITERATIONS = 5;
const DAMPING = 0.955;       // velocity kept per step: air drag on a light net
const STIFFNESS = 0.75;      // share of a cord's overstretch removed per iteration
const PUSH_SPEED = 2.4;      // fastest a ball drives the cloth up (m/s): a piece that appears under it lifts it, not teleports it
const SKIN = 0.0045;         // cloth points ride this far off the ball, so the flat facets between them clear it too

/** Tileable cord pattern: one cell of netting, white cords in the alpha channel. Built without a canvas (worker safe). */
const textures = new Map<string, THREE.DataTexture>();
function cordTexture(style: FabricStyle): THREE.DataTexture {
  const key = `${style.cell}:${style.cord}:${style.diamond}`, known = textures.get(key);
  if (known) return known;
  const N = 128, data = new Uint8Array(N * N * 4);
  // A diamond tile spans one diagonal of the cell; a square tile spans one side.
  const tile = style.diamond ? style.cell * Math.SQRT2 : style.cell;
  const half = style.cord / 2, soft = tile / N * 0.75;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N * tile, y = (j + 0.5) / N * tile;
    const wrap = (d: number, period: number) => Math.abs(d - Math.round(d / period) * period);
    let d: number, knot: number;
    if (style.diamond) {
      d = Math.min(wrap(x - y, tile), wrap(x + y, tile)) / Math.SQRT2;
      // Cords cross at the tile's corners and its centre.
      knot = Math.min(Math.hypot(wrap(x, tile), wrap(y, tile)), Math.hypot(wrap(x - tile / 2, tile), wrap(y - tile / 2, tile)));
    } else {
      d = Math.min(wrap(x, tile), wrap(y, tile));
      knot = Math.hypot(wrap(x, tile), wrap(y, tile));
    }
    d = Math.min(d, knot - style.cord * 0.55); // knots stand out a little at the crossings
    const k = (j * N + i) * 4;
    data[k] = data[k + 1] = data[k + 2] = 255;
    data[k + 3] = Math.round(255 * THREE.MathUtils.clamp((half + soft - d) / (2 * soft), 0, 1));
  }
  const texture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  textures.set(key, texture);
  return texture;
}

/** Cord material; geometry `uv` must be in metres divided by `fabricTile(style)`. */
export function fabricMaterial(style: FabricStyle): THREE.MeshStandardMaterial {
  if (style.solid) return new THREE.MeshStandardMaterial({ color: style.color ?? 0x1b1d20, roughness: 1, metalness: 0, side: THREE.DoubleSide, name: 'hopper-cloth' });
  return new THREE.MeshStandardMaterial({
    color: style.color ?? 0x1b1d20, roughness: 0.95, metalness: 0, map: cordTexture(style),
    transparent: true, depthWrite: false, side: THREE.DoubleSide, name: 'hopper-net-cord',
  });
}
export const fabricTile = (style: FabricStyle): number => style.diamond ? style.cell * Math.SQRT2 : style.cell;

/** A flat rectangle of the same netting (side skirts), spanning the unit square: corners are set by the caller. */
export function fabricPanel(style: FabricStyle, width: number, height: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(1, 1), uv = geometry.getAttribute('uv'), t = fabricTile(style);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / t, uv.getY(i) * height / t);
  const mesh = new THREE.Mesh(geometry, fabricMaterial(style));
  mesh.renderOrder = 3;
  mesh.userData.fuelNoContact = true;
  return mesh;
}

/** What a robot model leaves for the Robot to string a net on: the object's x position and scale follow the hopper. */
export interface FabricHandle {
  name: string; style: FabricStyle;
  /** Tie rectangle in the handle's own frame. */
  x0: number; x1: number; width: number;
  /** Tie height (handle frame), constant or live. */
  y: number | ((x: number, z: number) => number);
  openings?: { x: number; z: number; radius: number }[];
  /** Over an open hopper: FUEL under this net stays under it, bulging it by up to this much in the middle (m). */
  holds?: number;
}

/** Net tied over an open hopper. Move/scale the returned object along x to follow a sliding wall; hide it to remove the net. */
export function fabricHandle(parent: THREE.Object3D, handle: FabricHandle): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = `${handle.name}-ties`;
  o.userData.fabric = handle;
  parent.add(o);
  return o;
}

export class FabricNet {
  readonly mesh: THREE.Mesh;
  private readonly nx: number;
  private readonly nz: number;
  private readonly pos: Float32Array;
  private readonly old: Float32Array;
  private readonly tied: Uint8Array;
  /** Tie points of the pinned nodes; rest spacing of the free ones. */
  private readonly anchor: Float32Array;
  private readonly attribute: THREE.BufferAttribute;
  private readonly cells: Uint16Array;
  private layout = '';
  private started = false;
  private clock = 0;
  private calm = 0;
  private lastBalls = new Float32Array(0);
  private lastCount = -1;
  private readonly lastG = new THREE.Vector3();

  constructor(name: string, private readonly style: FabricStyle, sx: number, sz: number) {
    // Points every ~2.8 cm: three across a ball's radius, enough to wrap it.
    const nx = this.nx = Math.max(8, Math.round(2 * sx / 0.028)), nz = this.nz = Math.max(8, Math.round(2 * sz / 0.028));
    const count = (nx + 1) * (nz + 1), tile = fabricTile(style);
    this.pos = new Float32Array(count * 3);
    this.old = new Float32Array(count * 3);
    this.anchor = new Float32Array(count * 3);
    this.tied = new Uint8Array(count);
    const uv = new Float32Array(count * 2), grid = new Float32Array(count * 3);
    for (let j = 0, n = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, n++) {
      const u = i / nx * 2 - 1, v = j / nz * 2 - 1;
      grid[n * 3] = u; grid[n * 3 + 2] = v;
      uv[n * 2] = u * sx / tile; uv[n * 2 + 1] = v * sz / tile;
    }
    this.cells = new Uint16Array(nx * nz * 6);
    const geometry = new THREE.BufferGeometry();
    this.attribute = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    geometry.setAttribute('position', this.attribute);
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, k) => k % 3 === 1 ? 1 : 0), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(this.cells, 1));
    this.mesh = new THREE.Mesh(geometry, fabricMaterial(style));
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3; // over the clear hopper panels
    Object.assign(this.mesh.userData, { mirrorGeometry: true, fuelNoContact: true, grid });
  }

  /** Tie points, and the cells left out where a turret's collar opens the net; redone when the hopper slides. */
  private tie(f: FabricFrame): void {
    const { nx, nz, anchor, tied } = this;
    const rimAt = typeof f.rim === 'number' ? () => f.rim as number : f.rim;
    const inside = new Uint8Array(tied.length);
    for (let j = 0, n = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, n++) {
      let x = f.cx + (i / nx * 2 - 1) * f.sx, z = (j / nz * 2 - 1) * f.sz;
      let pin = i === 0 || j === 0 || i === nx || j === nz;
      const c = f.chamfer;
      if (c && c.fixedSide * x + Math.abs(z) > c.hx + c.hz - c.cut) { x = c.fixedSide * (c.hx + c.hz - c.cut - Math.abs(z)); pin = true; }
      for (const o of f.openings ?? []) {
        const d = Math.hypot(x - o.x, z - o.z);
        if (d >= o.radius) continue;
        inside[n] = 1;
        if (pin) continue; // the hopper's own rim passes through the opening
        const k = d > 1e-4 ? o.radius / d : 0;
        x = o.x + (k ? (x - o.x) * k : o.radius); z = o.z + (z - o.z) * k;
        pin = true;
      }
      anchor[n * 3] = x; anchor[n * 3 + 1] = rimAt(x, z); anchor[n * 3 + 2] = z;
      tied[n] = pin ? 1 : 0;
    }
    let k = 0, changed = false;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      const cut = inside[a] && inside[b] && inside[c] && inside[d];
      const quad = cut ? [a, a, a, a, a, a] : [a, c, b, b, c, d];
      for (const v of quad) { if (this.cells[k] !== v) { this.cells[k] = v; changed = true; } k++; }
    }
    if (changed) this.mesh.geometry.index!.needsUpdate = true;
  }

  update(dt: number, f: FabricFrame): void {
    const { pos, old, anchor, tied } = this;
    const probe = typeof f.rim === 'number' ? f.rim : f.rim(f.cx - f.sx, 0) + 31 * f.rim(f.cx, 0) + 97 * f.rim(f.cx + f.sx, 0);
    const layout = `${f.cx.toFixed(4)},${f.sx.toFixed(4)},${f.sz.toFixed(4)},${probe.toFixed(4)}`;
    const moved = layout !== this.layout;
    if (moved) {
      this.layout = layout;
      const before = this.started ? anchor.slice() : null;
      this.tie(f);
      this.ties++;
      if (before) for (let k = 0; k < pos.length; k++) { const d = anchor[k] - before[k]; pos[k] += d; old[k] += d; } // cloth rides its ties
    }
    if (!this.started) { pos.set(anchor); old.set(anchor); this.started = true; this.calm = 0; }
    // Nothing moving under or in the net: leave it (and its GPU / worker copies) alone.
    let stir = moved || f.count !== this.lastCount || f.gravity.distanceToSquared(this.lastG) > 0.25;
    for (let k = 0; !stir && k < f.count * 3; k++) if (Math.abs(f.balls[k] - this.lastBalls[k]) > 4e-4) stir = true;
    if (stir) {
      this.calm = 0;
      this.lastCount = f.count;
      this.lastG.copy(f.gravity);
      if (this.lastBalls.length < f.count * 3) this.lastBalls = new Float32Array(f.count * 3 + 60);
      for (let k = 0; k < f.count * 3; k++) this.lastBalls[k] = f.balls[k];
    } else if (this.calm > 1.2) return;
    this.calm += dt;

    this.clock = Math.min(this.clock + dt, STEP * 5);
    let steps = Math.floor(this.clock / STEP + 1e-6);
    this.clock -= steps * STEP;
    if (dt <= 0) steps = 1;
    for (; steps > 0; steps--) this.step(f);
    for (let n = 0; n < tied.length; n++) if (tied[n]) for (let c = 0; c < 3; c++) pos[n * 3 + c] = old[n * 3 + c] = anchor[n * 3 + c];
    this.attribute.needsUpdate = true;
    // The worker only ships positions: the screen derives normals itself.
    if (ON_SCREEN) refreshNormals(this.mesh.geometry);
  }

  private step(f: FabricFrame): void {
    const { pos, old, tied } = this;
    const gx = f.gravity.x * STEP * STEP, gy = f.gravity.y * STEP * STEP, gz = f.gravity.z * STEP * STEP;
    for (let n = 0, k = 0; n < tied.length; n++, k += 3) {
      if (tied[n]) continue;
      for (let c = 0; c < 3; c++) {
        const p = pos[k + c], v = THREE.MathUtils.clamp((p - old[k + c]) * DAMPING, -0.03, 0.03);
        old[k + c] = p;
        pos[k + c] = p + v + (c === 0 ? gx : c === 1 ? gy : gz);
      }
    }
    this.cutCords(f);
    const { cords, rests } = this, count = rests.length;
    for (let it = 0; it < ITERATIONS; it++) {
      // A cord pulls its two ends together once it is longer than it was cut; slack, it does nothing.
      for (let c = 0; c < count; c++) {
        const i = cords[c * 2], j = cords[c * 2 + 1], rest = rests[c];
        const dx = pos[j] - pos[i], dy = pos[j + 1] - pos[i + 1], dz = pos[j + 2] - pos[i + 2];
        const l2 = dx * dx + dy * dy + dz * dz;
        if (l2 <= rest * rest) continue;
        const wa = tied[i / 3] ? 0 : 1, wb = tied[j / 3] ? 0 : 1;
        const l = Math.sqrt(l2), s = STIFFNESS * (l - rest) / l / (wa + wb);
        if (wa) { pos[i] += dx * s; pos[i + 1] += dy * s; pos[i + 2] += dz * s; }
        if (wb) { pos[j] -= dx * s; pos[j + 1] -= dy * s; pos[j + 2] -= dz * s; }
      }
      this.collide(f, it === ITERATIONS - 1);
    }
  }

  /** Cords with a free end (offsets of their two points in `pos`) and the length each was cut to. */
  private cords = new Uint32Array(0);
  private rests = new Float64Array(0);
  private cutFor = '';
  private ties = 0;
  /** Cut the cords to the shape the net is tied to: longer where the tie line climbs. Only redone when that changes. */
  private cutCords(f: FabricFrame): void {
    const key = `${f.sx},${f.sz},${this.ties}`;
    if (key === this.cutFor) return;
    this.cutFor = key;
    const { nx, nz, anchor, tied } = this, row = nx + 1, lx = 2 * f.sx / nx, lz = 2 * f.sz / nz, slack = this.style.slack;
    const cords: number[] = [], rests: number[] = [];
    const add = (a: number, b: number, flat: number) => {
      if (tied[a] && tied[b]) return;
      const rise = anchor[b * 3 + 1] - anchor[a * 3 + 1];
      cords.push(a * 3, b * 3); rests.push((rise ? Math.hypot(flat, rise) : flat) * slack);
    };
    for (let j = 0, n = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, n++) {
      if (i < nx) add(n, n + 1, lx);
      if (j < nz) add(n, n + row, lz);
    }
    this.cords = new Uint32Array(cords);
    this.rests = new Float64Array(rests);
  }

  /** Points inside a ball come out of its top; the net is always over the load, never through it. */
  private collide(f: FabricFrame, last: boolean): void {
    const { nx, nz, pos, old, tied } = this, R = f.radius + SKIN, lift = PUSH_SPEED * STEP;
    const du = nx / (2 * f.sx), dv = nz / (2 * f.sz);
    for (let b = 0; b < f.count; b++) {
      const bx = f.balls[b * 3], by = f.balls[b * 3 + 1], bz = f.balls[b * 3 + 2];
      const i0 = Math.max(1, Math.floor((bx - R - f.cx + f.sx) * du) - 1), i1 = Math.min(nx - 1, Math.ceil((bx + R - f.cx + f.sx) * du) + 1);
      const j0 = Math.max(1, Math.floor((bz - R + f.sz) * dv) - 1), j1 = Math.min(nz - 1, Math.ceil((bz + R + f.sz) * dv) + 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const n = j * (nx + 1) + i, k = n * 3;
        if (tied[n]) continue;
        const x = pos[k] - bx, y = pos[k + 1] - by, z = pos[k + 2] - bz, h2 = x * x + z * z;
        if (h2 >= R * R) continue;
        if (y > 0) {
          const d2 = h2 + y * y;
          if (d2 >= R * R) continue;
          const s = R / Math.sqrt(Math.max(d2, 1e-8)) - 1;
          pos[k] += x * s; pos[k + 2] += z * s;
          pos[k + 1] = Math.min(pos[k + 1] + y * s, Math.max(pos[k + 1], old[k + 1] + lift));
        } else pos[k + 1] = Math.max(pos[k + 1], Math.min(by + Math.sqrt(R * R - h2), old[k + 1] + lift));
        // Rough cord on foam: the net drags on the ball rather than sliding over it.
        if (last) { old[k] += (pos[k] - old[k]) * 0.5; old[k + 2] += (pos[k + 2] - old[k + 2]) * 0.5; }
      }
    }
    if (last) for (let k = 1; k < pos.length; k += 3) if (pos[k] > f.maxY) pos[k] = f.maxY;
  }
}
