import * as THREE from 'three';
import { bumperNumber } from '@engine/render/bumper';
import { approach, bar, box, bumperRing, drivebase, fillBlock, flowAt, mat, overBumperIntake, pivot, registerRobotModel, spin, tubeMat, type ModelKit } from '@engine/robot/models';
import { NET_STYLES, fabricHandle } from '@engine/robot/fabricNet';
import { FUEL, FUEL_R, latchDeploy } from './rebuiltParts';
import { arcSheet, cyl, hardware, line, ring, rivets, roundPlate, wheelRow, wrapHead, type P2, type P3 } from './photoParts';
import { pocketPlate } from './teamShooterDetail';

// ── 4946 The Alpha Dogs MOTO MOTO. Verification checklist (CLAUDE.md "Never model a robot from a guess").
//    Sources: TBA 2026 refs/4946-2026: q2GHkqr (3/4 view from above the intake corner, practice field, black bumpers),
//    bFXYefw (match photo, blue bumpers, full hopper, shooting); 4946 2026 Engineering Report / Chief Delphi release for
//    the dimensions (16.375 in half circle, 30 in flat edge, 11 in turret, dye rotor).
//    - Archetype: TURRET on a centre column over a dye rotor ("roomba" half-circle frame). Over the BUMP, about 30 in tall.
//    - Intake end: the flat edge (back). Pivoting intake with clear quarter-round wings, silver perforated front tube,
//      silver rods and a row of green wheels under the tube (q2GHkqr).
//    - Net: gray fine mesh from the top of the goalpost down over the FUEL in the intake to its front (bFXYefw: it leaves the
//      post's top corner and lies on the load), so the flat side is closed
//      and a big load stretches it outward instead of piling over the rim. Mesh size, hem rod and how it folds [EST].
//    - Scoring: any direction; very low head that sits down inside a black ring gear with red inserts.
//    - Shape and colours (q2GHkqr): silver perforated goalpost with triangular corner braces over the flat edge, amber RSL
//      in one top corner, black radio with blue plugs behind it, dark triangular top plate back to the turret; black
//      column in sections joined by brass rings; gray low fence and gray spiral guide on a clear spoked rotor; one tall
//      clear curved wall that stands higher than the goalpost; blue printed bracket and small blue block.
//    - [EST]: how far the wings fold when stowed, the hood inside the ring (hidden in both photos), rotor motor places,
//      14 FUEL/s (config). Capacity 100 is the user's figure.
registerRobotModel('motomoto-4946', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, R = W / 2, side = k.groundSide, f = -side;
  const flatX = side * L / 2, centerX = flatX + f * (L - R), hw = hardware(), { alu, steel, black, rubber, wires } = hw;
  const silver = mat(0xc4c9ce, { metal: 0.7, rough: 0.3 }), gray = mat(0x7b8086, { metal: 0.1, rough: 0.65 }), grayDark = mat(0x5b6066, { metal: 0.1, rough: 0.7 });
  const clear = mat(0xdfe8ee, { opacity: 0.2, metal: 0, rough: 0.1 }), edge = mat(0xe4f0f6, { opacity: 0.75, metal: 0, rough: 0.15 }), hole = mat(0x2b2e32, { rough: 0.8 });
  const brass = mat(0xc9a75a, { metal: 0.8, rough: 0.3 }), blue = mat(0x2f7fd0, { metal: 0, rough: 0.6 }), green = mat(0x3f9c3c, { metal: 0, rough: 0.75 }), column = mat(0x17191c, { metal: 0.1, rough: 0.55 });
  const topY = H - 0.055, wallTop = H - 0.004;

  // ── D-shaped frame, drive and bumper ──
  const outline: [number, number][] = [[flatX, -R], [flatX, R]];
  for (let i = 0; i <= 24; i++) { const a = Math.PI / 2 - i / 24 * Math.PI; outline.push([centerX + f * R * Math.cos(a), R * Math.sin(a)]); }
  const db = drivebase(k, { tube: tubeMat(0xb8bdc3), motorRing: 0x24272b, outline, modulePositions: [
    [flatX + f * 0.09, -R * 0.72], [flatX + f * 0.09, R * 0.72], [centerX + f * R * 0.52, -R * 0.48], [centerX + f * R * 0.52, R * 0.48]] });
  bumperRing(k, outline, c.bumperThickness);
  for (const s of [-1, 1]) {
    const radial = R + c.bumperThickness + 0.008, n = bumperNumber(c.teamNumber, bt - c.bumperBottom, R * 0.8);
    n.position.set(centerX + f * radial * Math.SQRT1_2, (bt + c.bumperBottom) / 2, s * radial * Math.SQRT1_2); n.rotation.y = Math.atan2(f, s); k.visual.add(n);
  }

  // ── Clear hopper wall: one bent sheet round the half circle and along both straight sides ──
  const wallR = R - 0.004, y0 = bt - 0.03, wallH = wallTop - y0;
  const wallGeo = (r: number, h: number, t: number) => {
    const s = new THREE.Shape();
    s.moveTo(flatX, -r); s.lineTo(centerX, -r); s.absarc(centerX, 0, r, f > 0 ? -Math.PI / 2 : 3 * Math.PI / 2, Math.PI / 2, f < 0); s.lineTo(flatX, r);
    s.lineTo(flatX, r - t); s.lineTo(centerX, r - t); s.absarc(centerX, 0, r - t, Math.PI / 2, f > 0 ? -Math.PI / 2 : 3 * Math.PI / 2, f > 0); s.lineTo(flatX, -r + t); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 40 }); g.rotateX(-Math.PI / 2); return g;
  };
  const band = (h: number, t: number, m: THREE.Material, y: number, r = wallR) => { const b = new THREE.Mesh(wallGeo(r, h, t), m); b.position.y = y; k.visual.add(b); return b; };
  const wall = band(wallH, 0.003, clear, y0); wall.name = 'motomoto-clear-wall'; wall.userData.fuelStructure = true;
  band(0.004, 0.0045, edge, wallTop - 0.004, wallR + 0.0007).userData.noShadow = true;
  band(0.03, 0.012, alu, y0, wallR - 0.003);
  // Bolts along the foot of the sheet.
  rivets(k.visual, Array.from({ length: 19 }, (_, i) => { const a = -Math.PI / 2 + (i + 0.5) / 19 * Math.PI; return [centerX + f * Math.cos(a) * wallR, bt + 0.012, Math.sin(a) * wallR] as P3; }), 'y', steel, 0.006, 0.006);
  // What holds the FUEL: inside the clear sheet, and as wide as the intake's wings at the flat side.
  k.visual.userData.fuelOutline = outline.map(([x, z], i) => i < 2 ? [x, Math.sign(z) * (R - 0.066)] : [centerX + (x - centerX) * (1 - 0.01 / R), z * (1 - 0.01 / R)]);

  // ── Dye rotor: gray fence, clear spoked plate, gray spiral guide winding in to the column's mouth ──
  const fenceR = R * 0.85, rotorY = bt - 0.018, colR = 0.112;
  const fence = new THREE.Group(); fence.name = 'motomoto-rotor-fence'; fence.position.set(centerX, rotorY, 0); k.visual.add(fence);
  const up = (r: number, t: number, h: number, a0: number, a1: number, m: THREE.Material, y = 0, seg = 40) => { const a = arcSheet(fence, r, t, a0, a1, h, m, 0, seg); a.rotation.x = -Math.PI / 2; a.position.y = y + h / 2; return a; };
  // The fence opens toward the intake.
  const mouth = f > 0 ? Math.PI : 0, gap = 0.62;
  up(fenceR, 0.008, 0.075, mouth + gap, mouth + Math.PI * 2 - gap, gray); up(fenceR - 0.004, 0.034, 0.007, mouth + gap, mouth + Math.PI * 2 - gap, grayDark, 0.072);
  for (let i = 0; i < 9; i++) { const a = mouth + gap + 0.1 + i / 8 * (Math.PI * 2 - gap * 2 - 0.2), b = box(fence, 0.03, 0.07, 0.01, gray, Math.cos(a) * (fenceR + 0.02), 0.036, -Math.sin(a) * (fenceR + 0.02)); b.rotation.y = a; }
  const floor = new THREE.Group(); floor.name = 'motomoto-dye-rotor'; floor.position.set(centerX, rotorY, 0); k.visual.add(floor);
  ring(floor, 0.05, fenceR - 0.006, 0.006, mat(0xdfe6ea, { opacity: 0.42, metal: 0, rough: 0.2 }), 0, -0.003, 0, 56);
  for (const [a, b, m] of [[fenceR - 0.022, fenceR - 0.008, silver], [0.2, 0.208, silver], [0.05, 0.075, grayDark]] as [number, number, THREE.Material][]) ring(floor, a, b, 0.004, m, 0, 0.003, 0, 56);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2, b = a + Math.PI / 10, p = (r: number, t: number): P3 => [Math.cos(t) * r, 0.005, -Math.sin(t) * r];
    bar(floor, p(0.07, a), p(0.204, a), 0.007, silver); bar(floor, p(0.204, a), p(fenceR - 0.015, b), 0.006, silver); bar(floor, p(0.204, a), p(fenceR - 0.015, a - Math.PI / 10), 0.006, silver);
  }
  rivets(floor, Array.from({ length: 20 }, (_, i) => [Math.cos(i * Math.PI / 10) * (fenceR - 0.015), 0.009, Math.sin(i * Math.PI / 10) * (fenceR - 0.015)] as P3), 'y', black, 0.0045);
  // It is part of the rotor (q2GHkqr: on the spoked plate), so it sweeps the load in as the plate turns.
  // Spiral guide: thick printed wall with a pocketed top flange, tangent to the column and opening toward the fence.
  const spiral = (r0: number, r1: number, t: number, a0: number, a1: number, h: number, y: number, m: THREE.Material, holes = false) => {
    const N = 26, pts: THREE.Vector2[] = [], at = (u: number, o: number) => { const a = a0 + (a1 - a0) * u, r = r0 + (r1 - r0) * u + o; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); };
    for (let i = 0; i <= N; i++) pts.push(at(i / N, 0)); for (let i = N; i >= 0; i--) pts.push(at(i / N, t));
    const s = new THREE.Shape(pts);
    if (holes) for (let i = 0; i < 11; i++) { const u = (i + 0.2) / 11, v = (i + 0.8) / 11; s.holes.push(new THREE.Path([at(u, t * 0.28), at(v, t * 0.28), at(v, t * 0.72), at(u, t * 0.72)])); }
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); const o = new THREE.Mesh(g, m); o.position.y = y; o.userData.fuelNoContact = holes; floor.add(o); return o;
  };
  const sa = mouth - 0.5, se = sa + Math.PI * 1.25;
  // q2GHkqr: seen from the intake the hook leaves the column in front, swings round the left and ends open behind it, so the
  // plate turns clockwise from above: the open tip leads and every ball it meets slides in behind it, into the column's mouth.
  const am = sa + 0.1;
  const guide = spiral(0.2, colR + 0.012, 0.012, sa, se, 0.085, 0.01, gray); guide.name = 'motomoto-spiral-guide';
  spiral(0.196, colR + 0.008, 0.036, sa, se, 0.006, 0.093, silver, true); spiral(0.222, colR + 0.036, 0.006, sa, se, 0.08, 0.012, grayDark);
  hw.kraken(k.visual, centerX + f * 0.12, bt - 0.075, 0.12, 'y'); hw.kraken(k.visual, centerX + f * 0.12, bt - 0.075, -0.12, 'y');

  // ── Feed column: black printed sections joined by brass rings, flaring under the turret ──
  const colBase = rotorY + 0.095, colTop = topY - 0.03, col = new THREE.Group(); col.name = 'motomoto-feed-column'; col.position.set(centerX, 0, 0); k.visual.add(col);
  const section = (r0: number, r1: number, a: number, b: number, m: THREE.Material, open = 0, on: THREE.Object3D = col) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, b - a, 36, 1, true, am + Math.PI / 2 + open, Math.PI * 2 - open * 2), m); (m as THREE.Material & { side: THREE.Side }).side = THREE.DoubleSide; g.position.y = (a + b) / 2 - (on === col ? 0 : rotorY); on.add(g); };
  const y1 = colBase + 0.15, y2 = y1 + 0.085, cam = colTop;
  section(colR + 0.004, colR + 0.002, rotorY + 0.012, rotorY + 0.172, column, 0.95, floor); section(colR, colR, rotorY + 0.17, y1, column); section(colR + 0.003, colR + 0.003, y1 + 0.007, y2, column);
  for (const y of [y1, y2]) { ring(col, colR - 0.004, colR + 0.009, 0.005, brass, 0, y, 0); ring(col, colR - 0.004, colR + 0.006, 0.004, black, 0, y + 0.007, 0); }
  // Windows, screws and latch tabs on the sections.
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.3, r = colR + 0.004; for (const [y, w, h, m] of [[(y1 + y2) / 2 + 0.014, 0.03, 0.022, hole], [(y1 + y2) / 2 - 0.022, 0.012, 0.012, silver], [colBase + 0.1, 0.01, 0.01, grayDark]] as [number, number, number, THREE.Material][]) box(col, 0.004, h, w, m, Math.cos(a) * r, y, Math.sin(a) * r).rotation.y = -a; }
  // Open top section: curved posts carrying the turret ring, with the feeder wheels and wiring visible between them.
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, C = Math.cos(a), S = Math.sin(a);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.147, colR + 0.002, cam - y2 - 0.01, 8, 1, true, a, 0.5), column); post.position.y = (cam + y2 + 0.01) / 2; col.add(post);
    bar(col, [S * (colR + 0.004), y2 + 0.01, C * (colR + 0.004)], [S * 0.15, cam, C * 0.15], 0.008, black);
  }
  const feeders = [-1, 1].map(s => { const w = wheelRow(col, s * 0.093, y2 + 0.045, [-0.034, 0, 0.034], 0.02, 0.022, rubber, silver, 0.15, steel); return w; });
  hw.kraken(col, 0.09, y2 + 0.05, 0.095, 'z', -1);
  hw.cable(col, [[-0.06, y2 + 0.02, 0.105], [-0.09, y2 + 0.06, 0.115], [-0.06, cam - 0.02, 0.13]], wires.red, 0.004); hw.cable(col, [[-0.04, y2 + 0.02, 0.112], [-0.07, y2 + 0.05, 0.125], [-0.03, cam - 0.02, 0.137]], wires.black, 0.005);
  k.visual.userData.fuelKeepouts = [{ x: centerX, z: 0, radius: 0.1, radiusTop: 0.15, bottom: rotorY + 0.1, top: topY + 0.06 }, { x: centerX, z: 0, radius: 0.15, bottom: topY + 0.05, top: topY + 3 }, // nothing settles on the turning turret
    // FUEL that lands on the top plate rolls back off: the plate, the radio and the rails behind the goalpost.
    ...[-0.21, 0, 0.21].map(z => ({ x: flatX + f * 0.07, z, radius: 0.1, flat: true, bottom: topY - 0.02, top: topY }))];
  const depth = Math.abs(flatX - centerX) + R;
  const fill = fillBlock(k.visual, { x: (flatX + centerX + f * R) / 2, y0: bt + 0.0, length: depth, width: W * 0.97, height: wallTop - bt - 0.02, color: FUEL, capacity: c.hopperCapacity, allowAboveRim: true, heap: 0.24, outline: (k.visual.userData.fuelOutline as [number, number][]).map(([x, z]) => [x, z] as [number, number]), keepouts: k.visual.userData.fuelKeepouts,
    inside: (x, z) => (side * (x - centerX) > 0 || Math.hypot(x - centerX, z) < R - 0.078) && side * (flatX - x) > 0.078 });

  // ── Silver perforated goalpost over the flat edge ──
  const gx = flatX + f * 0.018, pz = R - 0.026, gt = topY + 0.012, tw = 0.0254, post = new THREE.Group(); post.name = 'motomoto-goalpost'; k.visual.add(post);
  const holes: P3[] = [], small: P3[] = [], hz: P3[] = [];
  for (const s of [-1, 1]) {
    box(post, tw, gt - y0, tw, silver, gx, (gt + y0) / 2, s * pz);
    for (let y = y0 + 0.05; y < gt - 0.03; y += 0.0254) { holes.push([gx + side * tw / 2, y, s * pz]); hz.push([gx, y, s * (pz + tw / 2)], [gx, y, s * (pz - tw / 2)]); for (const e of [-0.009, 0.009]) small.push([gx + side * tw / 2, y + 0.0127, s * pz + e]); }
    // Triangular braces: goalpost corner and post foot.
    pocketPlate(post, [[gx, y0 + 0.02], [gx, bt + 0.13], [gx + f * 0.018, bt + 0.13], [gx + f * 0.1, bt + 0.004], [gx + f * 0.1, y0 + 0.02]], [[[gx + f * 0.014, bt + 0.02], [gx + f * 0.014, bt + 0.09], [gx + f * 0.066, bt + 0.02]]], silver, s * (pz + tw / 2 + 0.002), 0.004);
    const br = new THREE.Group(); br.position.set(gx - f * 0.0, gt, s * pz); br.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; post.add(br);
    pocketPlate(br, [[0.0, -0.012], [0.075, -0.012], [0.012, -0.075], [0, -0.075]], [[[0.014, -0.022], [0.05, -0.022], [0.014, -0.058]]], brass, (side * s > 0 ? 1 : -1) * -0.006, 0.004);
  }
  box(post, tw, tw, 2 * pz + tw, silver, gx, gt, 0);
  for (let z = -pz + 0.03; z < pz - 0.02; z += 0.0254) { holes.push([gx + side * tw / 2, gt, z]); for (const e of [-0.009, 0.009]) small.push([gx + side * tw / 2, gt + e, z + 0.0127]); }
  rivets(post, holes, 'x', hole, 0.0062, 0.0015); rivets(post, small, 'x', hole, 0.0024, 0.0015); rivets(post, hz, 'z', hole, 0.0062, 0.0015);
  // Dark triangular top plate from the crossbar back to the turret, clear in the middle.
  const lid = new THREE.Group(); lid.name = 'motomoto-top-plate'; lid.position.y = topY - 0.004; lid.rotation.x = Math.PI / 2; k.visual.add(lid);
  const px = (d: number) => gx + f * d, cr = 0.176, tri: P2[] = [[px(0.0), -pz], [px(0.0), pz], [centerX + side * 0.05, cr], [centerX + f * 0.09, cr - 0.02], [centerX + f * 0.16, 0.08], [centerX + f * 0.16, -0.08], [centerX + f * 0.09, -cr + 0.02], [centerX + side * 0.05, -cr]];
  const cut = Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2; return [centerX + Math.cos(a) * 0.142, Math.sin(a) * 0.142] as P2; });
  roundPlate(lid, tri, 0.02, 0.005, black, 0, [cut, [[px(0.03), -pz + 0.07], [px(0.03), -0.05], [px(0.075), -0.1], [px(0.1), -0.17]], [[px(0.03), pz - 0.07], [px(0.03), 0.05], [px(0.075), 0.1], [px(0.1), 0.17]]]).userData.fuelNoContact = true;
  for (const s of [-1, 1]) roundPlate(lid, [[px(0.025), s * (pz - 0.06)], [px(0.025), s * 0.045], [px(0.08), s * 0.095], [px(0.11), s * 0.18]], 0.006, 0.002, clear, 0).userData.fuelNoContact = true;
  for (const s of [-1, 1]) bar(k.visual, [px(0.005), topY - 0.014, s * (pz - 0.02)], [centerX + side * 0.06, topY - 0.014, s * (cr - 0.01)], 0.014, silver);
  hw.rsl(post, gx + side * 0.012, gt - 0.04, side * (pz - 0.035), 'x', side);
  box(post, 0.012, 0.05, 0.045, black, gx - side * 0.004, gt - 0.035, side * (pz - 0.035));
  // Radio on the plate with blue plugs, power connectors at the far corner.
  const rz = side * 0.205; box(k.visual, 0.045, 0.036, 0.1, black, px(0.055), topY + 0.02, rz); box(k.visual, 0.047, 0.004, 0.09, rubber, px(0.055), topY + 0.04, rz);
  for (const s of [-1, 1]) { box(k.visual, 0.016, 0.014, 0.03, blue, px(0.055), topY + 0.018, rz + s * 0.062); hw.cable(k.visual, [[px(0.055), topY + 0.018, rz + s * 0.075], [px(0.04), topY + 0.015, rz + s * 0.1], [px(0.012), topY + 0.022, rz + s * 0.12]], wires.blue, 0.003); }
  for (let i = 0; i < 3; i++) { box(k.visual, 0.016, 0.014, 0.02, i % 2 ? wires.black : wires.red, px(0.085 + i * 0.02), topY + 0.008, -side * (0.19 - i * 0.012)); hw.cable(k.visual, [[px(0.085 + i * 0.02), topY + 0.01, -side * (0.2 - i * 0.012)], [px(0.05), topY + 0.022, -side * (0.225 + i * 0.01)], [px(0.02), topY + 0.012, -side * (0.26 + i * 0.012)]], i % 2 ? wires.black : wires.red, 0.0035); }
  // Blue block on the post and blue bracket at the rotor's mouth.
  box(post, 0.04, 0.045, 0.022, blue, gx + f * 0.022, H - 0.22, -side * (pz + 0.0)); rivets(post, [[gx + f * 0.014, H - 0.22, -side * (pz + 0.012)], [gx + f * 0.03, H - 0.22, -side * (pz + 0.012)]], 'z', hole);
  const bz = side * (R - 0.13), bracket = roundPlate(k.visual, [[px(0.0), bt - 0.02], [px(0.0), bt + 0.1], [px(0.085), bt + 0.1], [px(0.085), bt + 0.075], [px(0.03), bt + 0.05], [px(0.03), bt - 0.02]], 0.005, 0.05, blue, bz); bracket.name = 'motomoto-blue-bracket';
  // Clear ramp from the flat edge onto the rotor.
  const ramp = box(k.visual, 0.09, 0.003, W * 0.8, clear, px(0.045), bt + 0.004, 0); ramp.rotation.z = -f * 0.18;
  box(k.visual, 0.022, 0.022, W - 0.06, silver, px(0.0), bt - 0.012, 0);

  // ── Turret: black ring gear with red inserts, low head down inside it ──
  const t = k.turret; t.position.set(centerX, topY, 0);
  ring(t, 0.139, 0.158, 0.03, black, 0, 0.0, 0, 48).name = 'motomoto-ring-gear'; ring(t, 0.132, 0.141, 0.012, silver, 0, 0.024, 0, 48);
  const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.009, 0.026, 0.0062), black, 84), reds = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.008, 0.018), wires.red, 28), d = new THREE.Object3D();
  for (let i = 0; i < 84; i++) { const a = i / 84 * Math.PI * 2; d.position.set(Math.cos(a) * 0.16, 0.015, -Math.sin(a) * 0.16); d.rotation.y = a; d.updateMatrix(); teeth.setMatrixAt(i, d.matrix); }
  for (let i = 0; i < 28; i++) { const a = (i + 0.25) / 28 * Math.PI * 2; d.position.set(Math.cos(a) * 0.1625, 0.012, -Math.sin(a) * 0.1625); d.rotation.y = a; d.updateMatrix(); reds.setMatrixAt(i, d.matrix); }
  t.add(teeth, reds);
  const head = new THREE.Group(); head.name = 'motomoto-low-head'; t.add(head);
  const F: P2 = [0.048, -0.088], hzH = 0.08;
  for (const s of [-1, 1]) {
    const z = s * hzH;
    roundPlate(head, [[-0.106, -0.05], [-0.106, 0.03], [-0.06, 0.046], [0.03, 0.03], [0.104, 0.026], [0.104, -0.02], [0.07, -0.13], [-0.01, -0.13]], 0.012, 0.005, black, z, [[[-0.1, -0.03], [-0.1, 0.016], [-0.06, 0.028], [-0.035, -0.03]], [[-0.015, -0.03], [-0.035, 0.026], [0.02, 0.016], [0.03, -0.03]], [[0.05, -0.02], [0.045, 0.012], [0.09, 0.01], [0.09, -0.018]]]);
    hw.bearing(head, F[0], F[1], z + s * 0.004, 0.014); box(head, 0.2, 0.012, 0.012, silver, 0, 0.018, s * (hzH + 0.012));
    bar(head, [-0.05, 0.02, z], [-0.03, 0.02, s * 0.134], 0.012, silver); bar(head, [0.05, 0.02, z], [0.03, 0.02, s * 0.134], 0.012, silver);
    rivets(head, [[-0.09, 0.027, z + s * 0.004], [-0.04, 0.034, z + s * 0.004], [0.04, 0.024, z + s * 0.004], [0.1, 0.018, z + s * 0.004]], 'z', steel);
  }
  for (const [x, y] of [[-0.108, 0.02], [0.098, 0.016]] as P2[]) cyl(head, 0.006, 2 * hzH, silver, x, y, 0, 'z', 10);
  const fly = wheelRow(head, F[0], F[1], [-0.036, 0, 0.036], 0.042, 0.03, rubber, silver, 2 * hzH + 0.03, steel); fly.name = 'motomoto-flywheel';
  hw.kraken(head, -0.05, 0.02, hzH + 0.036, 'z', -1); hw.kraken(head, 0.0, -0.06, -hzH - 0.04, 'z', 1);
  box(head, 0.06, 0.036, 0.05, mat(0x4c5157, { rough: 0.6 }), -0.03, 0.036, -hzH - 0.03); rivets(head, [[-0.045, 0.055, -hzH - 0.02], [-0.015, 0.055, -hzH - 0.04]], 'y', steel);
  hw.cable(head, [[-0.04, 0.05, hzH + 0.02], [-0.1, 0.045, hzH - 0.01], [-0.115, 0.01, hzH - 0.04], [-0.1, -0.05, 0.05]], wires.red, 0.004); hw.cable(head, [[-0.03, 0.045, -hzH - 0.02], [-0.09, 0.05, -hzH + 0.02], [-0.118, 0.0, -0.03]], wires.black, 0.0055);
  const core = wrapHead(head, 'motomoto', { F, wheelR: 0.042, flywheel: fly, stow: 2.5,
    hood(g, r) {
      arcSheet(g, r, 0.003, 0.02, 0.72, 2 * hzH - 0.03, clear, 0, 16);
      for (const s of [-1, 1]) { arcSheet(g, r - 0.004, 0.01, 0.0, 0.74, 0.005, silver, s * (hzH - 0.012), 16); for (const a of [0.08, 0.66]) bar(g, [0, 0, s * (hzH - 0.012)], [Math.cos(a) * r, Math.sin(a) * r, s * (hzH - 0.012)], 0.008, silver); }
      for (const a of [0.02, 0.38, 0.72]) cyl(g, 0.005, 2 * hzH - 0.02, steel, Math.cos(a) * (r + 0.005), Math.sin(a) * (r + 0.005), 0, 'z', 8);
    } });

  // ── Pivoting intake: clear quarter-round wings, silver tube and rods, green wheels ──
  const slide = new THREE.Group(); slide.name = 'sliding-hopper'; k.visual.add(slide);
  const carried = fillBlock(slide, { x: flatX + f * 0.095, y0: bt + 0.03, length: 0.28, width: W * 0.86, height: 0.34, color: FUEL, capacity: 24 });
  const pv: P2 = [px(0.052), bt + 0.05], arm = pivot(k.visual, pv[0], pv[1]); arm.name = 'motomoto-intake'; const X = (v: number) => side * v, iw = W - 0.09;
  const wing: P2[] = [[X(0.0), -0.02], [X(0.045), 0.3], [X(0.1), 0.292]];
  for (let i = 0; i <= 8; i++) { const a = Math.PI / 2 * (1 - i / 8); wing.push([X(0.12 + 0.2 * Math.cos(a)), 0.09 + 0.195 * Math.sin(a)]); }
  wing.push([X(0.322), -0.03], [X(0.286), -0.105], [X(0.19), -0.085], [X(0.13), -0.012]);
  const springs = mat(0xaab4bd, { metal: 0.5, rough: 0.35, opacity: 0.8 });
  for (const s of [-1, 1]) {
    const z = s * iw / 2;
    pocketPlate(arm, wing, [], clear, z, 0.005).userData.fuelStructure = true;
    wing.forEach((p, i) => { const q = wing[(i + 1) % wing.length]; bar(arm, [p[0], p[1], z], [q[0], q[1], z], 0.004, edge).userData.noShadow = true; });
    // Small rivets along both edges, bearing stack at the nose, fan of light links behind it.
    rivets(arm, [...line([X(0.045), 0.02, z + s * 0.004], [X(0.3), 0.045, z + s * 0.004], 11), ...line([X(0.05), 0.055, z + s * 0.004], [X(0.3), 0.075, z + s * 0.004], 9)], 'z', steel, 0.0032);
    for (const [x, y] of [[0.3, 0.012], [0.272, -0.03], [0.284, -0.075], [0.235, 0.008], [0.2, -0.03]] as P2[]) hw.bearing(arm, X(x), y, z + s * 0.006, 0.0125);
    for (let i = 0; i < 7; i++) bar(arm, [X(0.055 + i * 0.008), 0.03 - i * 0.004, z + s * 0.009], [X(0.215 + (i % 3) * 0.022), 0.02 - i * 0.012, z + s * 0.009], 0.0045, springs).userData.noShadow = true;
    roundPlate(arm, [[X(-0.022), -0.022], [X(-0.022), 0.022], [X(0.03), 0.03], [X(0.09), 0.018], [X(0.09), -0.008], [X(0.03), -0.024]], 0.012, 0.007, black, z - s * 0.007);
    hw.bearing(k.visual, pv[0], pv[1], z + s * 0.014, 0.02); hw.drive(k.visual, pv, [pv[0] + f * 0.055, pv[1] - 0.02], z + s * 0.021, 0.024, 0.012);
    roundPlate(k.visual, [[px(0.0), bt - 0.02], [px(0.02), pv[1] + 0.035], [px(0.085), pv[1] + 0.035], [px(0.125), bt - 0.02]], 0.014, 0.006, black, z + s * 0.027);
  }
  hw.kraken(k.visual, pv[0] + f * 0.055, pv[1] - 0.02, side * (iw / 2 - 0.05), 'z', side);
  box(arm, 0.0254, 0.0254, iw - 0.008, silver, X(0.304), 0.006, 0);
  const fh: P3[] = [], fs: P3[] = []; for (let z = -iw / 2 + 0.03; z < iw / 2 - 0.02; z += 0.0254) { fh.push([X(0.3172), 0.006, z]); for (const e of [-0.009, 0.009]) fs.push([X(0.3172), 0.006 + e, z + 0.0127]); }
  rivets(arm, fh, 'x', hole, 0.0062, 0.0015); rivets(arm, fs, 'x', hole, 0.0024, 0.0015);
  for (const [x, y, r] of [[0.283, 0.034, 0.0075], [0.262, 0.03, 0.0065], [0.13, 0.03, 0.0095]] as P3[]) cyl(arm, r, iw - 0.008, steel, X(x), y, 0, 'z', 14);
  // Clear belly pan between the tube and the frame, dotted with rivets.
  const pan = box(arm, 0.17, 0.003, iw - 0.02, clear, X(0.2), 0.012, 0); pan.userData.fuelNoContact = true; rivets(arm, [0.14, 0.2, 0.25].flatMap(x => line([X(x), 0.015, -iw * 0.44], [X(x), 0.015, iw * 0.44], 11)), 'y', steel, 0.003, 0.003);
  const front = wheelRow(arm, X(0.284), -0.062, Array.from({ length: 12 }, (_, i) => (i - 5.5) * (iw - 0.07) / 11), 0.034, 0.024, green, mat(0x276b2a, { rough: 0.7 }), iw, steel); front.name = 'motomoto-green-wheels';
  const back = wheelRow(arm, X(0.205), -0.03, Array.from({ length: 11 }, (_, i) => (i - 5) * (iw - 0.09) / 10), 0.024, 0.022, rubber, black, iw, steel);
  const tip = pivot(arm, X(0.25), -0.02);

  // ── Net from the top of the goalpost down to the front of the intake, tied over the wings ──
  // Tie line at u = 0 (crossbar) to 1 (nose of the wings): straight, except where the wings stand higher.
  const nose: P2 = [X(0.31), 0.15], netW = 2 * pz - 0.02, SPAN = 0.4, bar0: P2 = [gx + side * 0.012, gt - 0.006], end: P2 = [0, 0]; let over = 0;
  const wingTop = (d: number) => pv[1] + (d < 0.1 ? 0.3 : 0.09 + 0.195 * Math.sqrt(Math.max(0, 1 - ((d - 0.12) / 0.2) ** 2))); // d from the pivot, intake down
  const full = Math.abs(pv[0] + nose[0] - bar0[0]);
  const tieY = (x: number) => {
    const u = THREE.MathUtils.clamp((x - bar0[0]) / (end[0] - bar0[0] || 1e-6), 0, 1), y = bar0[1] + (end[1] - bar0[1]) * u, d = u * full - side * (pv[0] - bar0[0]);
    const flat = bar0[1] + (pv[1] + nose[1] - bar0[1]) * u;
    return y + over * (d > 0.045 ? Math.max(0, wingTop(d) + 0.004 - flat) : 0);
  };
  const net = fabricHandle(k.visual, { name: 'motomoto-intake-net', style: NET_STYLES['motomoto-4946'], x0: 0, x1: side * SPAN, y: tieY, width: netW, holds: 0.15 });
  bar(arm, [nose[0], nose[1], -iw / 2], [nose[0], nose[1], iw / 2], 0.006, steel); // hem rod across the nose of the wings [EST]
  const hang = (dv: number) => { // the net rides the intake as it folds
    const a = arm.rotation.z, c = Math.cos(a), sn = Math.sin(a); end[0] = pv[0] + nose[0] * c - nose[1] * sn; end[1] = pv[1] + nose[0] * sn + nose[1] * c; over = dv * dv * dv;
    net.position.x = bar0[0]; net.scale.x = Math.abs(end[0] - bar0[0]) < 0.02 ? 0.05 : side * (end[0] - bar0[0]) / SPAN;
  };
  const deploy = { v: 0 }; let rate = 0, load = 0, inSpeed = 0;
  // Handed over at the column's mouth (which turns with the plate) by the guide, up the middle of the column, into the head.
  const lane = (r: number, a: number, y: number) => new THREE.Vector3(centerX + Math.cos(a + floor.rotation.y) * r, y, -Math.sin(a + floor.rotation.y) * r), ly = rotorY + 0.01 + FUEL_R;
  const fromIntake = overBumperIntake(k, tip, FUEL_R);
  return {
    replaces: ['bumpers', 'chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [gx + side * 0.03, gt - 0.04, side * (pz - 0.035)],
    floorRotor: { node: floor, radius: fenceR, inward: -0.06, deck: 0.005 },
    flow: {
      // Dropped short of the feed column, which stands close behind the intake.
      intake: () => { const p = fromIntake(); p[p.length - 1].x = side * L * 0.4; return p; },
      stow: () => { const a = Math.random() * Math.PI * 2, q = 0.19 + Math.random() * (R - 0.08 - 0.19); return new THREE.Vector3(centerX + Math.cos(a) * q, bt + 0.03 + FUEL_R + (wallTop - bt) * Math.min(0.92, load) * 0.9, Math.sin(a) * q); },
      feed: () => [lane(0.2, sa - 0.52, ly), lane(0.145, sa - 0.3, ly), lane(0.108, sa + 0.05, ly), lane(0.055, sa + 0.3, ly + 0.01), new THREE.Vector3(centerX, ly + 0.03, 0), new THREE.Vector3(centerX, y2 + 0.045, 0), ...core.throat().map(p => flowAt(k, head, p.x, p.y, p.z))],
    },
    update(s) {
      db.update(s); load = s.fill;
      const dv = latchDeploy(deploy, s); arm.rotation.z = -side * -1.92 * (1 - dv); slide.position.x = side * 0.2 * dv; hang(dv); carried.set(dv > 0.35 ? Math.min(1, s.fill * 1.4) : 0);
      k.visual.userData.fuelOutline[0][0] = k.visual.userData.fuelOutline[1][0] = flatX + side * dv * 0.245;
      fill.set(s.fill);
      rate = approach(rate, !s.enabled ? 0 : s.firing > 0 ? -10 : 1.2, 6, s.dt); spin(floor, rate, s.dt, 'y');
      spin(feeders[0], Math.min(0, rate) * 4, s.dt); spin(feeders[1], -Math.min(0, rate) * 4, s.dt);
      inSpeed = approach(inSpeed, s.enabled && s.intaking ? 30 : 0, 8, s.dt); spin(front, side * inSpeed, s.dt); spin(back, -side * inSpeed, s.dt);
      core.update(s);
    },
  };
});
