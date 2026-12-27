import * as THREE from 'three';
import { makeTextTexture } from '@engine/render/text';
import { box, getRobotEnvironment, INTAKE_RUBBER, mat, pivot, spin, tileBoxUVs, wire, type ModelKit, type RobotAnimState } from '@engine/robot/models';
import { fasteners } from '@engine/robot/mechanicalDetail';

/**
 * Real-size parts shared by the hand-built 2024 robots (Vortex, MadTown, TIDEPOD, LOW-KEY, Skyfall, Titan, AXL): truss
 * plates, Krakens, gears, belts, tread wheels, gas struts, energy chain. Parts only; every robot keeps its own layout.
 */
export type P2 = [number, number];
export type P3 = [number, number, number];
type Parent = THREE.Object3D;

export const STEEL = mat(0xc6cbd1, { metal: 0.75, rough: 0.3 });
export const BLACK = mat(0x17181b, { metal: 0.3, rough: 0.55 });
export const RUBBER = mat(0x121314, { metal: 0, rough: 0.92 });
export const NYLON = mat(0x24262a, { metal: 0, rough: 0.8 }); // printed / delrin parts
const KRAKEN_BODY = mat(0x101113, { metal: 0.1, rough: 0.45 }), KRAKEN_LABEL = mat(0x2f9fd8, { metal: 0, rough: 0.6 });
const LED_GREEN = mat(0x4dff6a, { emissive: 0x35e052 });
const BELT = mat(0x0d0e0f, { metal: 0, rough: 0.95 }), BRONZE = mat(0xb9ab8a, { metal: 0.6, rough: 0.4 });

/** The shared materials exist before the renderer sets the studio environment: pick it up (call first in each builder). */
export function prepareParts(): void {
  const env = getRobotEnvironment();
  for (const [m, metal] of [[STEEL, 0.75], [BRONZE, 0.6]] as const) if (env && m.envMap !== env) { m.metalness = metal; m.needsUpdate = true; }
  for (const m of [STEEL, BLACK, RUBBER, NYLON, KRAKEN_BODY, KRAKEN_LABEL, BELT, BRONZE]) if (m.envMap !== env) { m.envMap = env; m.needsUpdate = true; }
}

/** Flat arc rib (ring sector) in the x/y plane, `w` wide and `t` thick. */
export function arcRib(parent: Parent, x: number, y: number, r: number, w: number, a0: number, a1: number, t: number, m: THREE.Material, z = 0): THREE.Mesh {
  const s = new THREE.Shape();
  s.absarc(0, 0, r + w / 2, a0, a1, false); s.absarc(0, 0, r - w / 2, a1, a0, true); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 18 });
  geo.translate(0, 0, -t / 2);
  const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); parent.add(mesh);
  return mesh;
}

/** Rectangular tube / flat bar between two points: `h` in the vertical plane through it, `w` across it. */
export function beam(parent: Parent, a: P3, b: P3, h: number, w: number, m: THREE.Material): THREE.Mesh {
  const va = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(va), len = d.length();
  const geo = new THREE.BoxGeometry(len, h, w);
  tileBoxUVs(geo, len, h, w);
  const mesh = new THREE.Mesh(geo, m), x = d.clone().normalize();
  const z = Math.abs(x.y) > 0.999 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3().crossVectors(x, new THREE.Vector3(0, 1, 0)).normalize();
  // Across-robot beams keep `w` along x; the rest keep it along z.
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
  mesh.position.copy(va).addScaledVector(d, 0.5);
  parent.add(mesh);
  return mesh;
}

/** Outline offset inward by `w` (mitred; any winding, mild concavity). */
export function inset(pts: P2[], w: number): P2[] {
  const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), sg = Math.sign(area) || 1;
  return pts.map((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    const n = (u: P2, v: P2): P2 => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [-(v[1] - u[1]) / l * sg, (v[0] - u[0]) / l * sg]; };
    const n1 = n(a, p), n2 = n(p, b), k = w / Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}

/** Plate (x/y outline, extruded `t` across the robot) with polygon and round cut-outs. */
export function cutPlate(parent: Parent, pts: P2[], t: number, m: THREE.Material, z = 0, cuts: P2[][] = [], holes: [number, number, number][] = []): THREE.Mesh {
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const c of cuts) shape.holes.push(new THREE.Path(c.map(([x, y]) => new THREE.Vector2(x, y))));
  for (const [x, y, r] of holes) { const h = new THREE.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); shape.holes.push(h); }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 9 });
  geo.translate(0, 0, -t / 2);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.z = z;
  parent.add(mesh);
  return mesh;
}

/**
 * Routed truss plate: a rim `w` wide around the outline plus straight ribs, the way pocketed 1/4 in plates are machined.
 * `bosses` = round bearing / bolt lands [x, y, r].
 */
export function trussPlate(parent: Parent, pts: P2[], ribs: [P2, P2][], o: { w: number; t: number; m: THREE.Material; z?: number; bosses?: [number, number, number][] }): void {
  const z = o.z ?? 0;
  cutPlate(parent, pts, o.t, o.m, z, [inset(pts, o.w)]);
  for (const [a, b] of ribs) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), r = box(parent, l, o.w * 0.85, o.t * 0.98, o.m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z);
    r.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  for (const [x, y, r] of o.bosses ?? []) disc(parent, x, y, z, r, o.t * 1.02, o.m);
}

/** Zig-zag ribs between two edges a0→a1 and b0→b1 (for `trussPlate`). */
export function zigzag(a0: P2, a1: P2, b0: P2, b1: P2, n: number): [P2, P2][] {
  const at = (p: P2, q: P2, u: number): P2 => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u], out: [P2, P2][] = [];
  for (let i = 0; i < n; i++) out.push(i % 2 ? [at(b0, b1, i / n), at(a0, a1, (i + 1) / n)] : [at(a0, a1, i / n), at(b0, b1, (i + 1) / n)]);
  return out;
}

/** Solid disc / drum whose axis runs across the robot. */
export function disc(parent: Parent, x: number, y: number, z: number, r: number, w: number, m: THREE.Material, seg = 20): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, seg), m);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** Flanged bearing in a plate face: steel race, bronze-ish shield, hex shaft end. */
export function bearing(parent: Parent, x: number, y: number, z: number, r = 0.0143): void {
  disc(parent, x, y, z, r, 0.006, STEEL, 16);
  disc(parent, x, y, z, r * 0.72, 0.0075, BRONZE, 14);
  disc(parent, x, y, z, r * 0.45, 0.013, BLACK, 6);
}

/** Kraken X60: 60 mm can, blue label, silver face and pinion, green status light. `axis` = the shaft direction. */
export function kraken(parent: Parent, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'z', dir: 1 | -1 = 1): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (axis === 'z') g.rotation.x = dir * Math.PI / 2; else if (axis === 'x') g.rotation.z = -dir * Math.PI / 2; else if (dir < 0) g.rotation.x = Math.PI;
  const cyl = (r: number, h: number, py: number, m: THREE.Material, seg = 20) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); c.position.y = py; g.add(c); };
  cyl(0.03, 0.062, 0, KRAKEN_BODY); cyl(0.0295, 0.007, 0.034, STEEL); cyl(0.007, 0.02, 0.046, STEEL, 8); cyl(0.0265, 0.01, -0.035, KRAKEN_BODY);
  box(g, 0.026, 0.044, 0.004, KRAKEN_LABEL, 0, 0.002, 0.0285);
  box(g, 0.03, 0.03, 0.02, KRAKEN_BODY, 0, -0.022, -0.026);
  box(g, 0.016, 0.004, 0.005, LED_GREEN, 0, -0.03, 0.028);
  parent.add(g);
  return g;
}

/** Spur gear / sprocket with real teeth and spoke pockets; axis across the robot. */
export function gear(parent: Parent, x: number, y: number, z: number, r: number, teeth: number, w: number, m: THREE.Material, spokes = 5): THREE.Group {
  const g = pivot(parent, x, y, z), n = Math.min(72, teeth), shape = new THREE.Shape(), d = Math.min(0.006, (r * Math.PI) / n);
  for (let i = 0; i < n; i++) for (const [u, k] of [[0, 0], [0.18, 1], [0.45, 1], [0.63, 0]] as const) {
    const a = ((i + u) / n) * Math.PI * 2, q = r - d / 2 + k * d;
    if (i + u === 0) shape.moveTo(Math.cos(a) * q, Math.sin(a) * q); else shape.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  if (r > 0.03) for (let i = 0; i < spokes; i++) {
    const a0 = (i / spokes) * Math.PI * 2 + 0.14, a1 = ((i + 1) / spokes) * Math.PI * 2 - 0.14, p = new THREE.Path();
    p.absarc(0, 0, r * 0.8, a0, a1, false); p.absarc(0, 0, r * 0.36, a1 - 0.12, a0 + 0.12, true); p.closePath(); shape.holes.push(p);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false, curveSegments: 5 });
  geo.translate(0, 0, -w / 2);
  g.add(new THREE.Mesh(geo, m));
  disc(g, 0, 0, 0, Math.max(0.007, r * 0.22), w * 1.7, STEEL, 12);
  return g;
}

/** Timing belt or chain round two pulleys of radius ra / rb (x/y plane at `z`), with the flanged pulleys. */
export function beltRun(parent: Parent, a: P2, b: P2, z: number, ra = 0.018, rb = ra, w = 0.012, pulleys = true): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy), base = Math.atan2(dy, dx), off = Math.acos(Math.max(-1, Math.min(1, (ra - rb) / d)));
  for (const s of [-1, 1]) {
    const t = base + s * off, p: P2 = [a[0] + Math.cos(t) * ra, a[1] + Math.sin(t) * ra], q: P2 = [b[0] + Math.cos(t) * rb, b[1] + Math.sin(t) * rb];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = box(parent, l, 0.005, w, BELT, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z);
    m.rotation.z = Math.atan2(q[1] - p[1], q[0] - p[0]);
  }
  if (pulleys) for (const [p, r] of [[a, ra], [b, rb]] as const) {
    disc(parent, p[0], p[1], z, r + 0.0025, w, BELT, 18);
    for (const s of [-1, 1]) disc(parent, p[0], p[1], z + s * (w / 2 + 0.001), r + 0.005, 0.0022, NYLON, 18);
    disc(parent, p[0], p[1], z, 0.007, w + 0.012, STEEL, 6);
  }
}

/** Roller-chain look between two points: alternating links. */
export function chainRun(parent: Parent, a: P3, b: P3, m: THREE.Material = STEEL): void {
  const va = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(va), n = Math.max(2, Math.round(d.length() / 0.0127));
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0095, 0.007, 0.008), m, n), o = new THREE.Object3D();
  o.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.clone().normalize());
  for (let i = 0; i < n; i++) { o.position.copy(va).addScaledVector(d, (i + 0.5) / n); o.scale.z = i % 2 ? 1 : 0.55; o.updateMatrix(); inst.setMatrixAt(i, o.matrix); }
  parent.add(inst);
}

const spinning = (parent: Parent, x: number, y: number, z: number): THREE.Group => {
  const g = pivot(parent, x, y, z);
  g.userData.flowSpinAxis = 'z';
  g.userData.fuelDrivenSurface = true;
  return g;
};
/** Turned profile (radius, z) as a solid of revolution about the across-robot axis. */
function lathe(parent: Parent, prof: P2[], m: THREE.Material, z = 0, seg = 24): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), seg), m);
  mesh.rotation.x = Math.PI / 2; mesh.position.z = z;
  parent.add(mesh);
  return mesh;
}

/**
 * Shooter shaft: hex shaft with grooved tread wheels of radius r at each `zs`, printed / machined hubs with bolt circles so
 * the spin reads. Spin the returned group about z.
 */
export function flywheels(parent: Parent, x: number, y: number, o: { zs: number[]; r: number; w: number; tread: THREE.Material; hub?: THREE.Material; half: number; grooves?: number }): THREE.Group {
  const g = spinning(parent, x, y, 0), n = o.grooves ?? 3, hub = o.hub ?? NYLON;
  disc(g, 0, 0, 0, 0.0065, o.half * 2, STEEL, 6);
  for (const z of o.zs) {
    const prof: P2[] = [[o.r * 0.6, -o.w / 2]];
    for (let i = 0; i < n; i++) { const a = -o.w / 2 + (o.w * i) / n, b = a + o.w / n; prof.push([o.r - 0.0016, a + 0.0004], [o.r, a + 0.0024], [o.r, b - 0.0024], [o.r - 0.0016, b - 0.0004]); }
    prof.push([o.r * 0.6, o.w / 2]);
    lathe(g, prof, o.tread, z);
    disc(g, 0, 0, z, o.r * 0.63, o.w * 0.94, hub, 18);
    disc(g, 0, 0, z, 0.0125, o.w + 0.008, STEEL, 6);
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; disc(g, Math.cos(a) * o.r * 0.43, Math.sin(a) * o.r * 0.43, z, 0.0035, o.w + 0.002, STEEL, 6); }
  }
  return g;
}

/** Conveyor / intake tube: gripped sleeve, end collars, hex shaft. `bands` = thin contrasting sleeves [z, width]. */
export function gripTube(parent: Parent, x: number, y: number, r: number, len: number, m: THREE.Material = RUBBER, o: { z?: number; bands?: [number, number][]; bandMat?: THREE.Material; ends?: THREE.Material } = {}): THREE.Group {
  const g = spinning(parent, x, y, o.z ?? 0);
  disc(g, 0, 0, 0, r, len, m, 18);
  for (const s of [-1, 1]) { disc(g, 0, 0, s * (len / 2 - 0.004), r + 0.0015, 0.009, o.ends ?? NYLON, 18); disc(g, 0, 0, s * (len / 2 + 0.004), Math.min(0.0065, r * 0.6), 0.02, STEEL, 6); }
  for (const [z, w] of o.bands ?? []) disc(g, 0, 0, z, r + 0.002, w, o.bandMat ?? NYLON, 18);
  box(g, r * 0.4, 0.002, len * 0.98, NYLON, 0, r, 0); // tape seam: the spin reads
  return g;
}

/** Spaced compliant wheels on a shaft (star / flex wheels: gaps between them). */
export function flexShaft(parent: Parent, x: number, y: number, o: { n: number; r: number; w: number; span: number; m: THREE.Material; hub?: THREE.Material }): THREE.Group {
  const g = spinning(parent, x, y, 0);
  disc(g, 0, 0, 0, 0.0065, o.span + o.w + 0.03, STEEL, 6);
  for (let i = 0; i < o.n; i++) {
    const z = o.n === 1 ? 0 : -o.span / 2 + (o.span * i) / (o.n - 1);
    lathe(g, [[o.r * 0.72, -o.w / 2], [o.r, -o.w / 2 + 0.002], [o.r, o.w / 2 - 0.002], [o.r * 0.72, o.w / 2]], o.m, z, 16);
    disc(g, 0, 0, z, o.r * 0.42, o.w * 0.9, o.hub ?? NYLON, 12);
    for (let j = 0; j < 3; j++) box(g, o.r * 1.6, o.r * 0.16, o.w * 0.8, o.m, 0, 0, z).rotation.z = (j * Math.PI) / 3;
  }
  return g;
}

/** Gas strut: black body and steel rod with ball ends, re-pinned with `set(base, tip)` (both in `parent`'s frame). */
export function gasStrut(parent: Parent, bodyLen: number, r = 0.0085, body: THREE.Material = BLACK): { set(a: THREE.Vector3, b: THREE.Vector3): void } {
  const g = new THREE.Group(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3();
  const cyl = (rr: number, h: number, m: THREE.Material) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, h, 12), m); g.add(c); return c; };
  cyl(r, bodyLen, body).position.y = bodyLen / 2 + 0.008;
  const rod = cyl(r * 0.42, 1, STEEL), ends = [0, 1].map(() => { const s = new THREE.Mesh(new THREE.SphereGeometry(r * 0.85, 10, 8), STEEL); g.add(s); return s; });
  parent.add(g);
  return { set(a, b) {
    d.subVectors(b, a); const len = Math.max(0.02, d.length());
    g.position.copy(a); g.quaternion.setFromUnitVectors(up, d.divideScalar(len));
    rod.scale.y = Math.max(0.01, len - bodyLen * 0.5); rod.position.y = len - rod.scale.y / 2; ends[1].position.y = len;
  } };
}

/** Limelight camera: finned black case, lens and two green light bars, looking along the group's +x. */
export function limelight(parent: Parent, x: number, y: number, z: number, pitch = 0, yaw = 0): THREE.Group {
  const g = pivot(parent, x, y, z);
  g.rotation.set(0, yaw, pitch);
  box(g, 0.028, 0.05, 0.09, BLACK, 0, 0, 0);
  for (let i = -2; i <= 2; i++) box(g, 0.006, 0.046, 0.006, NYLON, -0.016, 0, i * 0.017);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.012, 14), RUBBER); lens.rotation.z = -Math.PI / 2; lens.position.x = 0.018; g.add(lens);
  for (const s of [-1, 1]) box(g, 0.003, 0.012, 0.024, LED_GREEN, 0.0145, 0.012, s * 0.028);
  return g;
}

/** Drag chain (cable carrier) along points in the robot's x/y plane at `z`. */
export function dragChain(parent: Parent, pts: P3[], w = 0.034, h = 0.026): void {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'), n = Math.max(3, Math.round(c.getLength() / 0.021));
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0175, h, w), NYLON, n), o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, t = c.getTangentAt(u); o.position.copy(c.getPointAt(u)); o.rotation.set(0, 0, Math.atan2(t.y, t.x)); o.scale.z = i % 2 ? 1 : 0.86; o.updateMatrix(); inst.setMatrixAt(i, o.matrix);
  }
  parent.add(inst);
}

/** Loom + red / black motor leads following one route. */
export function harness(parent: Parent, pts: P3[], r = 0.007, leads = true): void {
  wire(parent, pts, 0x111214, r);
  if (leads) for (const [c, d] of [[0xc62828, 0.006], [0x3a8f46, -0.006]] as const) wire(parent, pts.map(([x, y, z]) => [x + d * 0.4, y + r * 0.8, z + d] as P3), c, 0.0022);
}

/** Crisp lettering facing the parent's +z (or -z for `rotY` = pi): one texture per sign, sized to the text. */
export function sign(parent: Parent, text: string, x: number, y: number, z: number, w: number, h: number, o: { color?: string; background?: string; round?: boolean; font?: string; rotY?: number } = {}): THREE.Mesh {
  const px = 80, map = makeTextTexture(text, { color: o.color ?? '#ffffff', background: o.background, width: Math.min(1024, Math.round((px * w) / h)), height: px, padding: 1, font: o.font ? o.font.replace('$', String(Math.round(px * 0.74))) : `800 ${Math.round(px * 0.74)}px system-ui, sans-serif` });
  const m = new THREE.MeshStandardMaterial({ map, transparent: !o.background, roughness: 0.9, metalness: 0, depthWrite: !!o.background, polygonOffset: true, polygonOffsetFactor: -2 });
  const mesh = new THREE.Mesh(o.round ? new THREE.CircleGeometry(w / 2, 28) : new THREE.PlaneGeometry(w, h), m);
  mesh.position.set(x, y, z); mesh.rotation.y = o.rotY ?? 0; mesh.userData.noShadow = true;
  parent.add(mesh);
  return mesh;
}

/** White-on-panel lettering on a face at +/-z, reading left to right from outside. */
export function sideText(parent: Parent, text: string, x: number, y: number, z: number, w: number, h: number, o: { color?: string; background?: string; round?: boolean; font?: string } = {}): THREE.Mesh {
  return sign(parent, text, x, y, z, w, h, { ...o, rotY: z >= 0 ? 0 : Math.PI });
}
/** A block of lines aligned on the reader's left edge at `x` (whichever side it is read from). */
export function sideLines(parent: Parent, lines: string[], x: number, y: number, z: number, h: number, o: { font?: string; color?: string; k?: number } = {}): void {
  lines.forEach((t, i) => { const w = h * (o.k ?? 0.42) * t.length; sideText(parent, t, x + Math.sign(z) * w / 2, y - i * h * 1.12, z, w, h, o); });
}

/** Rectangular tube along local x with machined trapezoid pockets through both side faces (closed top and bottom). */
export function pocketBeam(parent: Parent, x0: number, x1: number, y: number, z: number, h: number, w: number, m: THREE.Material, n: number): void {
  const l = x1 - x0, c = l / n, cuts: P2[][] = [];
  for (let i = 0; i < n; i++) {
    const a = x0 + c * i + Math.abs(c) * 0.07 * Math.sign(c), b = x0 + c * (i + 1) - Math.abs(c) * 0.07 * Math.sign(c), k = (b - a) * 0.22, t = h * 0.29;
    cuts.push(i % 2 ? [[a, y - t], [b, y - t], [b - k, y + t], [a + k, y + t]] : [[a + k, y - t], [b - k, y - t], [b, y + t], [a, y + t]]);
  }
  for (const s of [-1, 1]) cutPlate(parent, [[x0, y - h / 2], [x1, y - h / 2], [x1, y + h / 2], [x0, y + h / 2]], 0.0032, m, z + s * (w / 2 - 0.0016), cuts);
  for (const s of [-1, 1]) box(parent, Math.abs(l), 0.0032, w - 0.006, m, (x0 + x1) / 2, y + s * (h / 2 - 0.0016), z);
}

/** WCP cog badge / similar gear-shaped sponsor marks. */
export function cogBadge(parent: Parent, text: string, x: number, y: number, z: number, r: number, color = 0xffffff, ink = '#ffffff'): void {
  const s = Math.sign(z) || 1, m = mat(color, { rough: 0.8, metal: 0 }), teeth = 12, ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.72, r * 0.88, 24), m);
  ring.position.set(x, y, z); ring.rotation.y = s > 0 ? 0 : Math.PI; parent.add(ring);
  for (let i = 0; i < teeth; i++) { const a = (i / teeth) * Math.PI * 2; box(parent, r * 0.2, r * 0.2, 0.0006, m, x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92, z).rotation.z = a; }
  sideText(parent, text, x, y, z + s * 0.0006, r * 1.2, r * 0.55, { color: ink });
}

/** Bolt heads on both faces of a pair of side plates. */
export function boltPairs(parent: Parent, pts: P2[], zFace: number): void { for (const s of [-1, 1]) fasteners(parent, pts, s * zFace); }

/**
 * Electronics on the belly pan: battery in its cradle, PDH with a row of breakers, roboRIO, radio, main breaker and the
 * power / CAN runs to the modules. `flip` puts the battery at the back.
 */
export function bellyElectronics(k: ModelKit, o: { flip?: boolean; pdh?: number; x?: number; z?: number } = {}): void {
  const v = k.visual, y = k.config.bumperBottom + 0.012, d = o.flip ? -1 : 1, cx = o.x ?? 0, W = k.config.frameWidth, cz = o.z ?? 0;
  const lead = mat(0xb9bec4, { metal: 0, rough: 0.6 }), rio = mat(0xd9dcdf, { metal: 0.2, rough: 0.5 }), red = mat(0xcf3326, { metal: 0, rough: 0.5 }), yellow = mat(0xe3b51f, { metal: 0, rough: 0.5 });
  box(v, 0.077, 0.1, 0.18, BLACK, cx + d * 0.14, y + 0.05, cz + 0.02); box(v, 0.078, 0.022, 0.181, lead, cx + d * 0.14, y + 0.088, cz + 0.02); // SLA battery on its side
  box(v, 0.088, 0.006, 0.025, NYLON, cx + d * 0.14, y + 0.103, cz + 0.02);
  for (const [q, c] of [[-0.06, red], [0.1, BLACK]] as const) box(v, 0.02, 0.02, 0.022, c, cx + d * 0.09, y + 0.085, cz + q);
  const px = cx - d * 0.02, pz = cz - 0.1;
  box(v, 0.115, 0.03, 0.2, mat(o.pdh ?? 0x1c1e21, { metal: 0, rough: 0.6 }), px, y + 0.018, pz + 0.02);
  for (let i = 0; i < 10; i++) for (const q of [-1, 1]) box(v, 0.02, 0.012, 0.011, i % 3 ? yellow : red, px + q * 0.036, y + 0.038, pz - 0.065 + i * 0.019);
  box(v, 0.14, 0.02, 0.1, rio, px - d * 0.005, y + 0.013, cz + 0.13); box(v, 0.05, 0.004, 0.06, BLACK, px, y + 0.025, cz + 0.13);
  for (let i = 0; i < 4; i++) box(v, 0.012, 0.004, 0.006, LED_GREEN, px - 0.04 + i * 0.012, y + 0.026, cz + 0.09);
  box(v, 0.07, 0.025, 0.045, BLACK, cx - d * 0.13, y + 0.016, cz + 0.05); disc(v, cx - d * 0.13, y + 0.03, cz - 0.05, 0.022, 0.035, BLACK, 14); // radio, main breaker
  const h = y + 0.05;
  wire(v, [[cx + d * 0.09, y + 0.1, cz - 0.06], [cx + d * 0.03, h + 0.03, cz - 0.02], [cx - d * 0.12, y + 0.05, cz - 0.05], [px - d * 0.05, h, pz + 0.05]], 0xc62828, 0.0055);
  wire(v, [[cx + d * 0.09, y + 0.1, cz + 0.12], [cx + d * 0.02, h + 0.02, cz + 0.05], [px + d * 0.03, h - 0.005, pz + 0.1]], 0x121315, 0.0055);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const e: P3 = [cx + sx * (k.config.frameLength / 2 - 0.13), h + 0.015, sz * (W / 2 - 0.12)];
    wire(v, [[px + sx * 0.04, y + 0.045, pz + 0.02 + sz * 0.07], [px + sx * 0.1, h + 0.01, sz * 0.15], e], sx > 0 ? 0xc62828 : 0x141517, 0.003);
    wire(v, [[px + sx * 0.03, y + 0.03, cz + 0.1], [px + sx * 0.11, h, sz * 0.17], [e[0], e[1] - 0.004, e[2] - sz * 0.01]], sz > 0 ? 0xe0c020 : 0x3a9a46, 0.0022);
  }
}

/** Rounded-triangle covers over the four corner swerve modules (printed on most 2024 robots). */
export function moduleCovers(k: ModelKit, m: THREE.Material, y: number, h = 0.02, r = 0.078): void {
  const { frameLength: L, frameWidth: W } = k.config;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const s = new THREE.Shape(), a = r * 1.55, c = 0.025; // right angle at the frame corner
    s.moveTo(c, 0); s.lineTo(a - c, 0); s.quadraticCurveTo(a, 0, a - c * 0.6, c); s.lineTo(c, a - c * 0.6); s.quadraticCurveTo(0, a, 0, a - c); s.lineTo(0, c); s.quadraticCurveTo(0, 0, c, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 }), mesh = new THREE.Mesh(geo, m);
    geo.rotateX(Math.PI / 2); // x stays, shape y → z, extruded down
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, -sx * p.getX(i), p.getY(i), -sz * p.getZ(i));
    if (sx * sz < 0) { const ix = geo.index; if (ix) for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i); ix.setX(i, ix.getX(i + 2)); ix.setX(i + 2, t); } else for (let i = 0; i < p.count; i += 3) { const v = [p.getX(i), p.getY(i), p.getZ(i)]; p.setXYZ(i, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, v[0], v[1], v[2]); } }
    geo.computeVertexNormals();
    mesh.position.set(sx * (L / 2 - 0.012), y + h, sz * (W / 2 - 0.012));
    k.visual.add(mesh);
    for (const [dx, dz] of [[0.03, 0.03], [0.09, 0.025], [0.025, 0.09]]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.005, 6), STEEL); b.position.set(sx * (L / 2 - 0.012 - dx), y + h + 0.002, sz * (W / 2 - 0.012 - dz)); k.visual.add(b); }
  }
}

/**
 * Under-bumper intake drawn where it really sits: a carpet roller just inside the bumper with a kicker roller behind and
 * above it, in side plates bolted to the frame rail. `cover` colours the front roller (mecanum / tube).
 */
export function floorIntake(k: ModelKit, o: { width?: number; front?: THREE.Material; plate?: THREE.Material; mecanum?: boolean } = {}): { rollers: THREE.Group[]; update(s: RobotAnimState): void } {
  const side = k.groundSide, L = k.config.frameLength, w = Math.min(o.width ?? k.config.intake.width, k.config.frameWidth - 0.07), front = o.front ?? INTAKE_RUBBER();
  const x = side * (L / 2 + 0.028), rollers = [gripTube(k.visual, x, 0.04, 0.022, w, front), gripTube(k.visual, side * (L / 2 - 0.045), 0.052, 0.0145, w), gripTube(k.visual, side * (L / 2 - 0.05), 0.11, 0.0145, w)];
  if (o.mecanum) for (let i = 0; i < 14; i++) if (Math.abs(i - 6.5) > 1.6) {
    const z = -w / 2 + (w * (i + 0.5)) / 14; // diagonal barrels funnel the NOTE to the middle
    for (let j = 0; j < 8; j++) { const a = (j / 8) * Math.PI * 2, b = box(rollers[0], 0.009, 0.007, 0.034, front, Math.cos(a) * 0.023, Math.sin(a) * 0.023, z); b.rotation.set(0, 0, a + Math.PI / 2); b.rotateY(z > 0 ? 0.7 : -0.7); }
  }
  for (const s of [-1, 1]) cutPlate(k.visual, [[side * (L / 2 + 0.055), 0.028], [side * (L / 2 - 0.09), 0.03], [side * (L / 2 - 0.09), 0.135], [side * (L / 2 - 0.02), 0.135], [side * (L / 2 + 0.05), 0.066]], 0.006, o.plate ?? STEEL, s * (w / 2 + 0.014), [], [[side * (L / 2 - 0.045), 0.08, 0.012]]);
  let speed = 0;
  return { rollers, update(s) { speed += ((s.intaking && s.enabled ? 30 : 0) - speed) * (1 - Math.exp(-8 * s.dt)); for (const r of rollers) spin(r, -side * speed, s.dt); } };
}
