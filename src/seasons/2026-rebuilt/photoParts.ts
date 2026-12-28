import * as THREE from 'three';
import { approach, bar, box, decal, fillBlock, flowAt, mat, pivot, roller, spin, type ModelKit, type RobotAnimState } from '@engine/robot/models';
import { hoodLive, scoringEase } from '@engine/robot/scoringReadiness';
import { FUEL, FUEL_R } from './rebuiltParts';
import { pocketPlate } from './teamShooterDetail';

/**
 * Small hardware the photo-built 2026 robots share (motors, bolts, drums, rack rails, clear sheets). Only parts: every
 * robot file owns its layout, colours and proportions, taken from that robot's photos.
 */
export type P3 = [number, number, number];
export type P2 = [number, number];
type Axis = 'x' | 'y' | 'z';

/** Cylinder whose axis runs along `axis` (default across the robot). */
export function cyl(parent: THREE.Object3D, r: number, len: number, m: THREE.Material, x = 0, y = 0, z = 0, axis: Axis = 'z', seg = 16): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
  if (axis === 'z') mesh.rotation.x = Math.PI / 2; else if (axis === 'x') mesh.rotation.z = Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** Bolt / rivet heads (one draw call), heads facing along `axis`. */
export function rivets(parent: THREE.Object3D, pts: P3[], axis: Axis, m: THREE.Material, r = 0.0042, h = 0.005): void {
  if (!pts.length) return;
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(r * 0.75, r, h, 8), m, pts.length), d = new THREE.Object3D();
  if (axis === 'z') d.rotation.x = Math.PI / 2; else if (axis === 'x') d.rotation.z = Math.PI / 2;
  pts.forEach((p, i) => { d.position.set(...p); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix); });
  mesh.userData.noShadow = true;
  parent.add(mesh);
}
/** `n` evenly spaced points from a to b, for rivet lines. */
export const line = (a: P3, b: P3, n: number): P3[] => Array.from({ length: n }, (_, i) => a.map((v, k) => v + (b[k] - v) * (n > 1 ? i / (n - 1) : 0)) as P3);

/** Clear sheet with the bright polished edges that make polycarbonate read in photos. `t` is the thin axis. */
export function sheet(parent: THREE.Object3D, size: P3, at: P3, m: THREE.Material, edge?: THREE.Material): THREE.Group {
  const g = new THREE.Group(); g.position.set(...at); g.userData.fuelStructure = true; parent.add(g);
  box(g, ...size, m);
  if (edge) {
    const thin = size.indexOf(Math.min(...size)), [a, b] = [0, 1, 2].filter(i => i !== thin);
    for (const [run, off] of [[a, b], [b, a]]) for (const s of [-1, 1]) {
      const dim: P3 = [0.005, 0.005, 0.005], pos: P3 = [0, 0, 0];
      dim[run] = size[run]; pos[off] = s * size[off] / 2;
      box(g, ...dim, edge, ...pos).userData.noShadow = true;
    }
  }
  return g;
}

/** Engraved / cut outline on a sheet: thin edge bars along a closed polygon in an XY plane at `z`. */
export function outline(parent: THREE.Object3D, pts: P2[], z: number, m: THREE.Material, w = 0.0035): void {
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; bar(parent, [p[0], p[1], z], [q[0], q[1], z], w, m).userData.noShadow = true; });
}

/** Printed / cut-vinyl text that keeps its letter proportions (canvases are 256 px wide). */
export function print(parent: THREE.Object3D, text: string, o: { w: number; h: number; x: number; y: number; z: number; rotY?: number; color?: string; style?: string; background?: string }): THREE.Mesh {
  const px = Math.floor(256 * o.h / o.w * 0.86);
  const m = decal(parent, text, { ...o, color: o.color ?? '#f4f6fa', font: `${o.style ?? '800'} ${px}px system-ui, sans-serif`, lit: false });
  (m.material as THREE.Material & { side: THREE.Side }).side = THREE.DoubleSide; // vinyl on a clear sheet reads mirrored from inside
  return m;
}

/** Materials and motors, made once per robot so parts of one colour share a material. */
export function hardware() {
  const alu = mat(0xb4bac0, { metal: 0.75, rough: 0.36 }), steel = mat(0xd3d7db, { metal: 0.85, rough: 0.28 }), black = mat(0x191b1e, { metal: 0.3, rough: 0.5 });
  const rubber = mat(0x1c1e21, { metal: 0, rough: 0.92 }), can = mat(0x222529, { rough: 0.42 }), blue = mat(0x2a6fc4, { rough: 0.5 });
  const red = mat(0xb82a22, { metal: 0, rough: 0.6 }), wireBlack = mat(0x121315, { metal: 0, rough: 0.75 }), yellow = mat(0xd9b31c, { metal: 0, rough: 0.6 }), green = mat(0x3f9a45, { metal: 0, rough: 0.6 });
  const wires = { red, black: wireBlack, yellow, green, blue };
  return {
    alu, steel, black, rubber, wires,
    /** Kraken X60: 60 mm can, bright face plate, connector block; shaft toward `dir` along the axis. */
    kraken(parent: THREE.Object3D, x: number, y: number, z: number, axis: Axis = 'z', dir = 1): void {
      const g = new THREE.Group(); g.position.set(x, y, z);
      if (axis === 'y') g.rotation.x = -Math.PI / 2; else if (axis === 'x') g.rotation.y = Math.PI / 2;
      parent.add(g);
      cyl(g, 0.03, 0.062, can, 0, 0, 0, 'z', 20);
      cyl(g, 0.0306, 0.007, black, 0, 0, dir * 0.03, 'z', 20);
      cyl(g, 0.0225, 0.002, blue, 0, 0, -dir * 0.0315, 'z', 16); cyl(g, 0.0195, 0.003, can, 0, 0, -dir * 0.032, 'z', 16);
      cyl(g, 0.006, 0.02, steel, 0, 0, dir * 0.042, 'z', 6);
      box(g, 0.03, 0.012, 0.022, black, 0, 0.032, -dir * 0.012);
    },
    /** Belt or chain run between two shafts on the plate at `z`, with toothed pulleys. */
    drive(parent: THREE.Object3D, a: P2, b: P2, z: number, ra = 0.02, rb = ra, m: THREE.Material = rubber): void {
      for (const [p, r] of [[a, ra], [b, rb]] as const) { cyl(parent, r, 0.011, m, p[0], p[1], z, 'z', 18); cyl(parent, r * 0.45, 0.015, alu, p[0], p[1], z, 'z', 10); }
      const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
      for (const s of [-1, 1]) bar(parent, [a[0] - dy / d * ra * s, a[1] + dx / d * ra * s, z], [b[0] - dy / d * rb * s, b[1] + dx / d * rb * s, z], 0.006, m);
    },
    /** Flanged bearing pair on a plate. */
    bearing(parent: THREE.Object3D, x: number, y: number, z: number, r = 0.0145): void {
      cyl(parent, r, 0.01, steel, x, y, z, 'z', 16); cyl(parent, r * 0.62, 0.0125, black, x, y, z, 'z', 14); cyl(parent, r * 0.36, 0.017, steel, x, y, z, 'z', 6);
    },
    /** Loose cable: smooth tube through points. */
    cable(parent: THREE.Object3D, pts: P3[], m: THREE.Material = wireBlack, r = 0.0035): void {
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), Math.max(8, pts.length * 5), r, 6, false), m);
      mesh.userData.noShadow = true; mesh.userData.fuelNoContact = true; parent.add(mesh);
    },
    /** Plastic drag chain along a curve (instanced links). */
    dragChain(parent: THREE.Object3D, pts: P3[], w = 0.026, h = 0.018, m: THREE.Material = rubber): void {
      const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n = Math.max(4, Math.round(curve.getLength() / 0.017));
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0135, h, w), m, n + 1), d = new THREE.Object3D();
      for (let i = 0; i <= n; i++) {
        d.position.copy(curve.getPointAt(i / n));
        const t = curve.getTangentAt(i / n); d.rotation.set(0, 0, Math.atan2(t.y, t.x)); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix);
      }
      mesh.userData.fuelNoContact = true; parent.add(mesh);
    },
    /** Limelight-style camera facing `yaw` (0 = forward). */
    camera(parent: THREE.Object3D, x: number, y: number, z: number, yaw = 0, s = 1): void {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; g.scale.setScalar(s); parent.add(g);
      box(g, 0.026, 0.042, 0.075, black); box(g, 0.012, 0.03, 0.06, can, -0.016);
      cyl(g, 0.011, 0.01, can, 0.016, 0, 0, 'x', 14); cyl(g, 0.0065, 0.012, blue, 0.017, 0, 0, 'x', 12);
    },
    /** Amber robot signal light on its base. */
    rsl(parent: THREE.Object3D, x: number, y: number, z: number, axis: Axis = 'y', dir = 1): void {
      const amber = mat(0xff8a14, { metal: 0, rough: 0.35, emissive: 0xc65600 });
      const off = axis === 'x' ? [dir, 0, 0] : axis === 'z' ? [0, 0, dir] : [0, dir, 0];
      cyl(parent, 0.021, 0.018, black, x, y, z, axis);
      cyl(parent, 0.02, 0.034, amber, x + off[0] * 0.025, y + off[1] * 0.025, z + off[2] * 0.025, axis, 18);
    },
  };
}
export type Hardware = ReturnType<typeof hardware>;

/** Intake / conveyor / flywheel drum: tread tube, visible wrap seams, end collars and hex shaft. Spin it about z. */
export function drum(parent: THREE.Object3D, r: number, len: number, tread: THREE.Material, x: number, y: number, z = 0, o: { cap?: THREE.Material; seams?: number; seam?: THREE.Material; shaft?: THREE.Material; collar?: number } = {}): THREE.Group {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  g.userData.flowSpinAxis = 'z'; g.userData.fuelDrivenSurface = true;
  cyl(g, r, len, tread, 0, 0, 0, 'z', 22);
  const cap = o.cap ?? tread;
  for (const s of [-1, 1]) {
    cyl(g, r * 1.02, o.collar ?? 0.012, cap, 0, 0, s * (len / 2 - (o.collar ?? 0.012) / 2), 'z', 22);
    // Two flats on each collar show the spin.
    box(g, r * 1.5, r * 0.22, 0.004, o.shaft ?? cap, 0, 0, s * (len / 2 + 0.001));
  }
  cyl(g, Math.min(0.0065, r * 0.5), len + 0.03, o.shaft ?? cap, 0, 0, 0, 'z', 6);
  if (o.seams && o.seam) for (let i = 1; i < o.seams; i++) cyl(g, r + 0.0006, 0.0025, o.seam, 0, 0, -len / 2 + len * i / o.seams, 'z', 22);
  return g;
}

/** Compliant wheels with gaps on a hex shaft (spin about z). */
export function wheelRow(parent: THREE.Object3D, x: number, y: number, zs: number[], r: number, w: number, tread: THREE.Material, hub: THREE.Material, shaftLen: number, shaft: THREE.Material = hub, spokes = 3): THREE.Group {
  const g = new THREE.Group(); g.position.set(x, y, 0); parent.add(g);
  g.userData.flowSpinAxis = 'z'; g.userData.fuelDrivenSurface = true;
  cyl(g, 0.0064, shaftLen, shaft, 0, 0, (Math.min(...zs) + Math.max(...zs)) / 2, 'z', 6);
  for (const z of zs) {
    cyl(g, r, w, tread, 0, 0, z, 'z', 22); cyl(g, r * 0.62, w + 0.003, hub, 0, 0, z, 'z', 16);
    for (let i = 0; i < spokes; i++) box(g, r * 1.5, r * 0.13, w + 0.006, tread, 0, 0, z).rotation.z = i * Math.PI / spokes;
  }
  return g;
}

/** Gear rack rail: a flat bar from a to b (robot x/y) with teeth cut along its lower edge. */
export function rack(parent: THREE.Object3D, a: P2, b: P2, z: number, m: THREE.Material, o: { depth?: number; t?: number; teeth?: THREE.Material } = {}): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), depth = o.depth ?? 0.036, n = Math.max(6, Math.round(len / 0.0085)), g = new THREE.Group();
  g.position.set(a[0], a[1], 0); g.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]); parent.add(g);
  const flip = Math.cos(g.rotation.z) < 0 ? -1 : 1; // teeth stay on the underside whichever way the rail runs
  box(g, len, depth, o.t ?? 0.009, m, len / 2, 0, z);
  const pts: P2[] = [[0, -flip * (depth / 2 - 0.012)]];
  for (let i = 0; i < n; i++) pts.push([len * i / n, -flip * (depth / 2)], [len * (i + 0.45) / n, -flip * (depth / 2 + 0.005)]);
  pts.push([len, -flip * (depth / 2)], [len, -flip * (depth / 2 - 0.012)]);
  pocketPlate(g, pts, [], o.teeth ?? m, z, (o.t ?? 0.009) + 0.003);
}

/** Extrusion with rounded corners from a polygon (plates with a big radius, e.g. intake cheeks). */
export function roundPlate(parent: THREE.Object3D, pts: P2[], radius: number, t: number, m: THREE.Material, z: number, holes: P2[][] = []): THREE.Mesh {
  const shape = new THREE.Shape();
  pts.forEach((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    const toward = (q: P2): P2 => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]), f = Math.min(radius, d * 0.48) / d; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; };
    const s = toward(a), e = toward(b);
    if (i) shape.lineTo(...s); else shape.moveTo(...s);
    shape.quadraticCurveTo(p[0], p[1], e[0], e[1]);
  });
  shape.closePath();
  for (const h of holes) { const path = new THREE.Path(h.map(p => new THREE.Vector2(...p))); path.closePath(); shape.holes.push(path); }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 5 }); geo.translate(0, 0, -t / 2);
  const mesh = new THREE.Mesh(geo, m); mesh.position.z = z; parent.add(mesh);
  return mesh;
}

/** Shrink a polygon toward its centroid, to turn a panel cell into a lightening pocket. */
export const inset = (pts: P2[], by: number): P2[] => {
  const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  return pts.map(p => { const d = Math.hypot(p[0] - c[0], p[1] - c[1]), f = Math.max(0.1, 1 - by / d); return [c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f] as P2; });
};

/**
 * Intake that rides out on racks, as on every robot built here: `head` carries rollers, racks and the hopper extension,
 * sliding `travel` out and `drop` down; the FUEL in the extension rides with it. A swing bar (`bar`) folds down in front.
 */
export function rackIntake(k: ModelKit, o: { name: string; travel?: number; drop?: number; extHeight?: number; /** End wall of the extension, inside the frame edge. */ extEnd?: number; /** Width of the FUEL space between the drawn extension sides. */ extWidth?: number }) {
  const c = k.config, side = k.groundSide, L = c.frameLength, W = c.frameWidth, travel = o.travel ?? 0.2, drop = o.drop ?? 0.07;
  const head = new THREE.Group(); head.name = `${o.name}-intake-carriage`; k.visual.add(head);
  const hop = new THREE.Group(); hop.name = 'sliding-hopper'; k.visual.add(hop);
  const len = 0.24, h = o.extHeight ?? (c.height - c.bumperTop - 0.04) * 0.82;
  const pile = fillBlock(hop, { x: side * (L / 2 - len / 2 - (o.extEnd ?? 0.01)), y0: c.bumperTop + 0.03, length: len * 0.96, width: o.extWidth ?? W * 0.86, height: h * 0.95, color: FUEL, capacity: 12 });
  const spinning: { o: THREE.Object3D; rate: number }[] = [];
  let swing: { g: THREE.Group; stow: number; out: number } | null = null, speed = 0;
  const tip = pivot(head, side * (L / 2 - 0.05), c.bumperTop + 0.03);
  return {
    head, tip, travel, drop,
    /** Point `d` outside (+) / inside (-) the frame edge on the intake end. */
    x: (d: number) => side * (L / 2 + d),
    /** Register a drum turned by the intake (+1 pulls FUEL in over its top). */
    run<T extends THREE.Object3D>(d: T, rate = 1): T { spinning.push({ o: d, rate }); return d; },
    /** Arm pair pivoting on the head at (x, y): build it pointing along +x·side; angles are above horizontal, outward. */
    swing(x: number, y: number, stow: number, out: number): THREE.Group { const g = pivot(head, x, y); g.name = `${o.name}-intake-swing-bar`; swing = { g, stow, out }; return g; },
    intake: () => {
      const z = (Math.random() - 0.5) * c.intake.width * 0.6;
      return [flowAt(k, tip, side * 0.03, -0.02, z), flowAt(k, tip, -side * 0.05, 0.06 + drop * 0.6, z), new THREE.Vector3(side * (L / 2 + 0.01), c.bumperTop + 0.08 + FUEL_R, z * 0.8), new THREE.Vector3(side * L * 0.32, c.bumperTop + 0.05 + FUEL_R, z * 0.6)];
    },
    update(s: RobotAnimState, d: number): void {
      head.position.set(side * travel * d, -drop * d, 0);
      hop.position.x = side * travel * d;
      pile.set(d > 0.35 ? Math.min(1, s.fill * 1.4) : 0);
      if (swing) { const a = swing.stow + (swing.out - swing.stow) * Math.max(0, (d - 0.35) / 0.65); swing.g.rotation.z = side > 0 ? a : -a; }
      speed = approach(speed, s.enabled && s.intaking ? 30 : 0, 8, s.dt);
      for (const r of spinning) spin(r.o, side * speed * r.rate, s.dt);
    },
  };
}

/**
 * Moving core of a wrap-over turret head: FUEL rises behind the flywheel, wraps over it under the hood and leaves at the
 * hood lip. The hood turns about the flywheel axis. Side plates, belts and covers are drawn by each robot.
 */
export function wrapHead(root: THREE.Object3D, name: string, o: { F: P2; wheelR: number; flywheel: THREE.Group; hood(g: THREE.Group, hoodR: number): void; feeders?: THREE.Object3D[]; /** Hood angle when folded away (rad, lip direction). */ stow?: number; lips?(hood: THREE.Group, hoodR: number): THREE.Object3D[]; exitX?: number }) {
  const { F, wheelR } = o, rb = wheelR + FUEL_R - 0.013, hoodR = rb + FUEL_R;
  const hood = new THREE.Group(); hood.name = `${name}-adjustable-hood`; hood.userData.hood = true; hood.userData.hoodRotor = hood; hood.position.set(F[0], F[1], 0); root.add(hood);
  o.hood(hood, hoodR);
  const lips = o.lips?.(hood, hoodR) ?? [];
  const stow = o.stow ?? Math.PI / 2 + 0.5;
  let exit = stow, speed = 0; hood.rotation.z = exit;
  const at = (a: number) => new THREE.Vector3(F[0] + rb * Math.cos(a), F[1] + rb * Math.sin(a), 0);
  return {
    hood, hoodR, rb,
    /** Ball centres in the head's frame: up the throat, round the flywheel, out of the lip. */
    path: (): THREE.Vector3[] => { const p = [at(Math.PI * 1.1), at(Math.PI), at((Math.PI + exit) / 2), at(exit)]; if (o.exitX !== undefined) { const e = p[3]; p.push(new THREE.Vector3(o.exitX, e.y + (o.exitX - e.x) * Math.tan(exit - Math.PI / 2) * 0.4, 0)); } return p; },
    /** Up the throat to where the lead ball waits, touching the back of the flywheel: single-file feeders launch from here. */
    throat: (): THREE.Vector3[] => [at(Math.PI * 1.12), at(Math.PI)],
    update(s: RobotAnimState): void {
      exit = scoringEase(exit, hoodLive(s) ? Math.PI / 2 + THREE.MathUtils.clamp(s.hood, 0.5, 1.28) : stow, s.dt); hood.rotation.z = exit;
      speed = scoringEase(speed, s.enabled ? hoodLive(s) ? 65 : 12 : 0, s.dt);
      spin(o.flywheel, -speed, s.dt);
      for (const f of o.feeders ?? []) spin(f, -speed * 0.5, s.dt);
      for (const l of lips) spin(l, speed * 1.6, s.dt);
    },
  };
}

/** Curved strip concentric with a hood axis, `w` wide, from angle a0 to a1 (rad), radius r..r+t. */
export function arcSheet(parent: THREE.Object3D, r: number, t: number, a0: number, a1: number, w: number, m: THREE.Material, z = 0, seg = 16): THREE.Mesh {
  const s = new THREE.Shape(); s.absarc(0, 0, r + t, a0, a1, false); s.absarc(0, 0, r, a1, a0, true); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: seg }); geo.translate(0, 0, -w / 2);
  const mesh = new THREE.Mesh(geo, m); mesh.position.z = z; parent.add(mesh);
  return mesh;
}

/** Flat ring in the horizontal plane. */
export function ring(parent: THREE.Object3D, r0: number, r1: number, t: number, m: THREE.Material, x: number, y: number, z: number, seg = 40): THREE.Mesh {
  const s = new THREE.Shape(); s.absarc(0, 0, r1, 0, Math.PI * 2, false); const h = new THREE.Path(); h.absarc(0, 0, r0, 0, Math.PI * 2, true); s.holes.push(h);
  const geo = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: seg / 2 }); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); parent.add(mesh);
  return mesh;
}
export { roller };
