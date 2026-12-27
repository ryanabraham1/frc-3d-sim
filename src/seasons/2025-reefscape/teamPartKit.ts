import * as THREE from 'three';
import { box, mat, pivot, tube, type RobotAnimState } from '@engine/robot/models';

/**
 * Real FRC parts shared by the detailed 2025 team robots (undertow254, madtown1323, lightning2056, fiddler971,
 * missDaisy341): sized like the catalogue part, no robot layout in here. Everything is deterministic and DOM-free, and
 * static meshes are merged per material by the engine, so a part can be several small meshes.
 */
export type V3 = [number, number, number];
type M = THREE.Material;

const once = <T>(f: () => T): (() => T) => { let v: T | undefined; return () => (v ??= f()); };
export const BLACK = once(() => mat(0x17181b, { rough: 0.5 }));
export const RUBBER = once(() => mat(0x1b1d20, { rough: 0.92, metal: 0 }));
export const STEEL = once(() => mat(0xb9bfc6, { metal: 0.75, rough: 0.3 }));
const KRAKEN = once(() => mat(0x1c1d20, { rough: 0.42 }));
const KRAKEN_FIN = once(() => mat(0x2c2e33, { rough: 0.6 }));
const KRAKEN_INK = once(() => mat(0x2aa4dc, { rough: 0.5 }));
const LED_GREEN = once(() => mat(0x38e060, { emissive: 0x38e060 }));
const LENS = once(() => mat(0x1c3f63, { metal: 0.5, rough: 0.15 }));
const CLEAR_LENS = once(() => mat(0xdfe6ea, { rough: 0.25 }));

/** A group at `o` whose local +x points along `x` and whose local x–y plane contains `y`: lets `plate` be used at any angle. */
export function frame(parent: THREE.Object3D, o: V3, x: V3, y: V3): THREE.Group {
  const ax = new THREE.Vector3(...x).normalize(), az = new THREE.Vector3().crossVectors(ax, new THREE.Vector3(...y)).normalize();
  const g = new THREE.Group();
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax, new THREE.Vector3().crossVectors(az, ax), az));
  g.position.set(...o);
  parent.add(g);
  return g;
}

/** Sheet cut from `pts` (x–y, centred on `z`) with polygon pockets and round holes `[x, y, r]`. */
export function sheet(parent: THREE.Object3D, pts: [number, number][], t: number, m: M, z = 0, pockets: [number, number][][] = [], holes: V3[] = []): THREE.Mesh {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(...p)));
  for (const p of pockets) shape.holes.push(new THREE.Path([...p, p[0]].map((q) => new THREE.Vector2(...q))));
  for (const [x, y, r] of holes) shape.holes.push(new THREE.Path(Array.from({ length: r < 0.0095 ? 6 : r < 0.02 ? 8 : 14 }, (_, i, n = r < 0.0095 ? 6 : r < 0.02 ? 8 : 14) => new THREE.Vector2(x + r * Math.cos((-i / n) * Math.PI * 2), y + r * Math.sin((-i / n) * Math.PI * 2)))));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 6 });
  geo.translate(0, 0, -t / 2);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.z = z;
  parent.add(mesh);
  return mesh;
}

/** Triangular pockets of a Warren truss filling x 0…len, y ±h/2, leaving `rail` chords and `web` diagonals. */
export function warren(len: number, h: number, rail: number, web: number, cells = Math.max(1, Math.round(len / (h * 1.15)))): [number, number][][] {
  const out: [number, number][][] = [], x0 = rail, p = (len - 2 * rail) / cells, a = h / 2 - rail;
  if (a <= 0.001) return out;
  for (let i = 0; i < cells; i++) {
    const l = x0 + i * p, r = l + p, s = i % 2 ? -1 : 1, w = web * 0.75;
    // Each cell has one diagonal: a triangle on each side of it.
    out.push([[l + w * 0.4, -a * s], [r - w * 1.4, -a * s], [l + w * 0.4, (a - web * 1.2) * s]]);
    out.push([[r - w * 0.4, a * s], [l + w * 1.4, a * s], [r - w * 0.4, -(a - web * 1.2) * s]]);
  }
  return out;
}

/** Flat truss bar / pocketed strap from `a` to `b`, `h` tall along `up`. */
export function trussBar(parent: THREE.Object3D, a: V3, b: V3, up: V3, h: number, t: number, m: M, o: { rail?: number; web?: number; cells?: number; solid?: boolean } = {}): THREE.Group {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d), g = frame(parent, a, d, up);
  sheet(g, [[0, -h / 2], [len, -h / 2], [len, h / 2], [0, h / 2]], t, m, 0, o.solid ? [] : warren(len, h, o.rail ?? h * 0.12, o.web ?? h * 0.12, o.cells));
  return g;
}

/**
 * Rectangular extrusion from `a` to `b`: `w` wide along `wide`, `d` deep. `pocket` machines triangular pockets through
 * the wide faces; `holes` drills a row of round lightening holes instead; `all` cuts all four walls.
 */
export function boxTube(parent: THREE.Object3D, a: V3, b: V3, wide: V3, w: number, d: number, m: M, o: { pocket?: boolean; holes?: number; all?: boolean } = {}): THREE.Group {
  const dir: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...dir), g = frame(parent, a, dir, wide), wall = 0.0024;
  if (!o.pocket && !o.holes) { box(g, len, w, d, m, len / 2, 0, 0); return g; }
  const round: V3[] = [];
  if (o.holes) for (let i = 0, n = Math.floor(len / (w * 0.95)); i < n; i++) round.push([(len * (i + 0.5)) / n, 0, o.holes]);
  for (const s of [-1, 1]) {
    sheet(g, [[0, -w / 2], [len, -w / 2], [len, w / 2], [0, w / 2]], wall, m, s * (d / 2 - wall / 2), o.pocket ? warren(len, w, 0.006, 0.006) : [], round);
    if (!o.all) box(g, len, wall, d - 2 * wall, m, len / 2, s * (w / 2 - wall / 2), 0);
    else { const q = new THREE.Group(); q.rotation.x = Math.PI / 2; g.add(q); sheet(q, [[0, -d / 2], [len, -d / 2], [len, d / 2], [0, d / 2]], wall, m, s * (w / 2 - wall / 2), o.pocket ? warren(len, d, 0.006, 0.006) : [], round.map(([x, , r]) => [x, 0, r])); }
  }
  return g;
}

const AXIS: Record<'x' | 'y' | 'z', V3> = { x: [0, 0, -Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };
type Axis = keyof typeof AXIS;
/** Cylinder along a robot axis. */
export function cyl(parent: THREE.Object3D, r: number, len: number, m: M, p: V3, axis: Axis = 'z', seg = 16, r2 = r): THREE.Mesh {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, len, r < 0.0075 ? Math.min(seg, 7) : r < 0.016 ? Math.min(seg, 10) : seg), m);
  c.rotation.set(...AXIS[axis]); c.position.set(...p);
  parent.add(c);
  return c;
}

/** Kraken X60 (`x44` for the small one): finned body, blue label, output pinion on the `dir` side. */
export function kraken(parent: THREE.Object3D, p: V3, axis: Axis = 'z', dir: 1 | -1 = 1, x44 = false): THREE.Group {
  const g = new THREE.Group(), r = x44 ? 0.022 : 0.03, l = x44 ? 0.075 : 0.078;
  g.position.set(...p); g.rotation.set(...AXIS[axis]);
  if (dir < 0) g.rotateX(Math.PI);
  parent.add(g);
  cyl(g, r, l, KRAKEN(), [0, 0, 0], 'y', 18);
  for (const y of [-0.3, -0.2, -0.1]) cyl(g, r * 1.05, l * 0.045, KRAKEN_FIN(), [0, l * y, 0], 'y', 18);
  box(g, r * 1.1, l * 0.3, r * 2.06, KRAKEN(), 0, -l * 0.32, 0);
  box(g, r * 0.9, l * 0.26, r * 2.03, KRAKEN_INK(), 0, l * 0.2, 0);
  box(g, r * 2.06, l * 0.05, r * 0.5, LED_GREEN(), 0, -l * 0.4, 0);
  cyl(g, r * 0.62, 0.006, STEEL(), [0, l / 2 + 0.002, 0], 'y', 14);
  cyl(g, 0.006, 0.02, STEEL(), [0, l / 2 + 0.012, 0], 'y', 8);
  return g;
}

/** Spur gear / sprocket: toothed rim, hub and round or spoked lightening. Spin it about its axis. */
export function gear(parent: THREE.Object3D, p: V3, r: number, w: number, m: M, o: { teeth?: number; axis?: Axis; pockets?: number; bore?: number } = {}): THREE.Group {
  const n = o.teeth ?? Math.max(12, Math.round(r * 400)), pts: [number, number][] = [], h = Math.min(0.005, r * 0.14);
  for (let i = 0; i < n; i++) for (const [f, rr] of [[-0.3, r - h], [-0.14, r], [0.14, r], [0.3, r - h]] as const) {
    const a = ((i + f) / n) * Math.PI * 2; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  const g = new THREE.Group(); g.position.set(...p);
  const inner = new THREE.Group(); inner.rotation.set(...(o.axis === 'x' ? [0, Math.PI / 2, 0] : o.axis === 'y' ? [Math.PI / 2, 0, 0] : [0, 0, 0]) as V3);
  const k = o.pockets ?? (r > 0.03 ? 6 : 0), holes: V3[] = [[0, 0, o.bore ?? 0.006]];
  for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2, d = r * 0.58; holes.push([Math.cos(a) * d, Math.sin(a) * d, Math.min(r * 0.24, d * Math.sin(Math.PI / k) * 0.78)]); }
  sheet(inner, pts, w, m, 0, [], holes);
  if (!o.bore) cyl(inner, Math.max(0.008, r * 0.16), w * 1.5, STEEL(), [0, 0, 0], 'z', 10);
  g.add(inner); parent.add(g);
  return g;
}

/** Closed timing belt or chain round two pulleys (x–y plane, centred on z). */
export function beltLoop(parent: THREE.Object3D, a: V3, b: V3, r1: number, r2: number, w: number, m: M = RUBBER(), t = 0.004): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.max(1e-3, Math.hypot(dx, dy)), g = frame(parent, a, [dx, dy, 0], [-dy, dx, 0]);
  const loop = (o: number): THREE.Vector2[] => {
    const phi = Math.acos(THREE.MathUtils.clamp((r1 - r2) / d, -1, 1)), pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 8; i++) { const q = phi + ((2 * Math.PI - 2 * phi) * i) / 8; pts.push(new THREE.Vector2(Math.cos(q) * (r1 + o), Math.sin(q) * (r1 + o))); }
    for (let i = 0; i <= 8; i++) { const q = -phi + (2 * phi * i) / 8; pts.push(new THREE.Vector2(d + Math.cos(q) * (r2 + o), Math.sin(q) * (r2 + o))); }
    return pts;
  };
  const shape = new THREE.Shape(loop(t)); shape.holes.push(new THREE.Path(loop(0)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }); geo.translate(0, 0, -w / 2);
  g.add(new THREE.Mesh(geo, m));
  // Small pulleys are solid; a big sprocket is drawn by the caller (`gear`).
  if (r1 < 0.03) cyl(g, r1 * 0.96, w * 1.15, BLACK(), [0, 0, 0], 'z', 14);
  if (r2 < 0.03) cyl(g, r2 * 0.96, w * 1.15, BLACK(), [d, 0, 0], 'z', 14);
}

const RINGS = new Map<string, THREE.BufferGeometry>();
function ring(r: number, inner: number, w: number): THREE.BufferGeometry {
  const key = `${r}|${inner}|${w}`; let g = RINGS.get(key);
  if (!g) {
    const hub = r < 0.016, pts = (hub ? [[inner, -w / 2], [r, -w / 2], [r, w / 2], [inner, w / 2]] : [[inner, -w / 2], [r - 0.003, -w / 2], [r, -w / 2 + 0.003], [r, w / 2 - 0.003], [r - 0.003, w / 2], [inner, w / 2], [inner, -w / 2]]).map(([x, y]) => new THREE.Vector2(x, y));
    g = new THREE.LatheGeometry(pts, hub ? 10 : r < 0.03 ? 14 : 20); g.rotateX(Math.PI / 2); RINGS.set(key, g);
  }
  return g;
}
/** Compliant (flex) wheel on z: tread ring, thin spokes with open gaps, hub. */
export function flexWheel(parent: THREE.Object3D, p: V3, r: number, w: number, tread: M = RUBBER(), hub: M = BLACK(), spokes = 9): THREE.Group {
  const g = new THREE.Group(); g.position.set(...p); parent.add(g);
  g.add(new THREE.Mesh(ring(r, r * 0.8, w), tread));
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, s = box(g, r * 0.5, r * 0.1, w * 0.86, tread, Math.cos(a) * r * 0.57, Math.sin(a) * r * 0.57, 0);
    s.rotation.z = a + 0.25;
  }
  g.add(new THREE.Mesh(ring(r * 0.36, 0.005, w * 1.04), hub));
  return g;
}

/** Star intake wheel on z: `n` tapered silicone fingers on a hub. */
export function starWheel(parent: THREE.Object3D, p: V3, r: number, w: number, m: M, hub: M = BLACK(), n = 8): THREE.Group {
  const g = new THREE.Group(); g.position.set(...p); parent.add(g);
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) for (const [f, rr] of [[-0.42, r * 0.34], [-0.1, r], [0.1, r], [0.42, r * 0.34]] as const) {
    const a = ((i + f) / n) * Math.PI * 2; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  sheet(g, pts, w, m); cyl(g, r * 0.24, w * 1.6, hub, [0, 0, 0], 'z', 10);
  return g;
}

/** Roller on z: tube with end hubs and a stub shaft; `m` is the covering. */
export function drum(parent: THREE.Object3D, p: V3, r: number, len: number, m: M, end: M = STEEL()): THREE.Group {
  const g = new THREE.Group(); g.position.set(...p); parent.add(g);
  g.userData.flowSpinAxis = 'z';
  cyl(g, r, len, m, [0, 0, 0], 'z', 20);
  for (const s of [-1, 1]) cyl(g, r * 0.72, 0.004, end, [0, 0, s * (len / 2 + 0.002)], 'z', 14);
  cyl(g, 0.0065, len + 0.05, STEEL(), [0, 0, 0], 'z', 8);
  return g;
}

/** Limelight 4 on a bracket: finned case, lens and two green LED bars looking along `yaw` (0 = robot front). */
export function limelight(parent: THREE.Object3D, p: V3, yaw = 0, pitch = 0): THREE.Group {
  const g = new THREE.Group(); g.position.set(...p); g.rotation.set(0, yaw, pitch, 'YXZ'); parent.add(g);
  box(g, 0.028, 0.05, 0.085, BLACK());
  for (let i = -2; i <= 2; i++) box(g, 0.014, 0.046, 0.005, KRAKEN_FIN(), -0.02, 0, i * 0.016);
  cyl(g, 0.011, 0.01, LENS(), [0.017, 0, 0], 'x', 14);
  for (const s of [-1, 1]) box(g, 0.004, 0.03, 0.014, LED_GREEN(), 0.0145, 0, s * 0.027);
  return g;
}

/** Small distance / beam-break sensor. */
export function sensor(parent: THREE.Object3D, p: V3): void {
  box(parent, 0.026, 0.036, 0.022, CLEAR_LENS(), ...p); box(parent, 0.028, 0.012, 0.024, BLACK(), p[0], p[1] - 0.022, p[2]);
}

/** Stage bearing block with its two track rollers, wrapping an upright at `p`. */
export function bearingBlock(parent: THREE.Object3D, p: V3, s: 1 | -1, m: M = BLACK()): void {
  box(parent, 0.066, 0.042, 0.02, m, p[0], p[1], p[2]);
  for (const x of [-0.029, 0.029]) { cyl(parent, 0.011, 0.012, STEEL(), [p[0] + x, p[1] + 0.012, p[2] + s * 0.014], 'z', 12); cyl(parent, 0.004, 0.028, STEEL(), [p[0] + x, p[1] + 0.012, p[2] + s * 0.004], 'z', 6); }
}

/** Curved tube / cable through points. */
export function curve(parent: THREE.Object3D, pts: V3[], r: number, m: M, radial = 6): THREE.Mesh {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(c, pts.length * 5, r, radial, false), m);
  parent.add(mesh);
  return mesh;
}

/** Flat polycarbonate panel through 3D corner points (fan from the first). */
export function panel(parent: THREE.Object3D, pts: V3[], m: M): THREE.Mesh {
  const geo = new THREE.BufferGeometry(), v: number[] = [], uv: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) { v.push(...pts[0], ...pts[i], ...pts[i + 1]); uv.push(0, 0, 1, 0, 1, 1); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, m); parent.add(mesh);
  return mesh;
}

/** Coil / cluster of bolts at x–y points on a plate face. */
export function bolts(parent: THREE.Object3D, pts: [number, number][], z: number, r = 0.0042): void {
  for (const [x, y] of pts) cyl(parent, r, 0.004, STEEL(), [x, y, z], 'z', 6);
}

/**
 * Energy chain hanging in a U beside an elevator: one strand fixed at `fixedY`, the other end rides at `set(y)`. The
 * chain keeps its length, so the bend travels at half speed like the real one. Links are drawn as a ribbed strand.
 */
export function energyChain(parent: THREE.Object3D, o: { fixed: V3; len: number; gap: number; w?: number; t?: number; along?: 'x' | 'z'; m?: M; fill?: number }): { set(y: number): void } {
  const m = o.m ?? BLACK(), w = o.w ?? 0.026, t = o.t ?? 0.018, link = 0.02, n = Math.max(4, Math.round(o.len / link)), R = Math.abs(o.gap) / 2, sg = Math.sign(o.gap);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(t, link * (o.fill ?? 0.82), w), m, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false;
  const g = new THREE.Group(); g.position.set(...o.fixed); if (o.along === 'z') g.rotation.y = -Math.PI / 2; g.add(mesh); parent.add(g);
  const d = new THREE.Object3D();
  const set = (y: number): void => {
    const rel = y - o.fixed[1], arc = Math.PI * R, down = Math.max(0, (o.len - arc - rel) / 2); // fixed strand length; the moving one is down + rel
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) / n) * o.len;
      if (s < down) { d.position.set(0, -s, 0); d.rotation.set(0, 0, 0); }
      else if (s < down + arc) { const a = (s - down) / R; d.position.set(sg * (R - Math.cos(a) * R), -down - Math.sin(a) * R, 0); d.rotation.set(0, 0, sg * a); }
      else { d.position.set(sg * 2 * R, -down + (s - down - arc), 0); d.rotation.set(0, 0, 0); }
      d.updateMatrix(); mesh.setMatrixAt(i, d.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  set(o.fixed[1]);
  return { set };
}

/** 2 in swerve-corner clutter: module cover, encoder and motor caps on the deck (on top of `drivebase`). */
export function moduleCover(parent: THREE.Object3D, x: number, y: number, z: number, m: M = BLACK()): void {
  sheet(frame(parent, [x, y, z], [1, 0, 0], [0, 0, -1]), [[-0.066, -0.05], [-0.05, -0.066], [0.066, -0.066], [0.066, 0.05], [0.05, 0.066], [-0.066, 0.066]], 0.005, m, 0, [], [[0.03, 0.03, 0.012], [-0.03, -0.03, 0.012]]);
  cyl(parent, 0.016, 0.02, m, [x, y + 0.012, z], 'y', 12);
  for (const [a, b] of [[0.05, -0.05], [-0.05, 0.05], [0.055, 0.04], [-0.055, -0.04]]) cyl(parent, 0.004, 0.012, STEEL(), [x + a, y + 0.006, z + b], 'y', 6);
}

/** Roller speed command for a gripper: in while collecting, out while releasing. */
export const gripRate = (s: RobotAnimState, n = 22): number => (s.enabled && s.intaking ? n : s.firing > 0 || (s.place?.eject ?? 0) > 0 ? -n * 1.3 : 0);
export { pivot, tube };
