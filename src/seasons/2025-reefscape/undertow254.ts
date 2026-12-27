import * as THREE from 'three';
import { approach, bar, box, decal, drivebase, flowAt, intakeDeployTarget, ledStrip, link, mat, pivot, pointIn, registerRobotModel, spin, tube, type ModelKit } from '@engine/robot/models';
import { armJoint, liftJoint } from '@engine/robot/scoringReadiness';
import { BLACK, RUBBER, STEEL, bearingBlock, beltLoop, bolts, boxTube, curve, cyl, drum, energyChain, flexWheel, frame, gear, gripRate, kraken, limelight, moduleCover, panel, sensor, sheet, starWheel, trussBar, warren, type V3 } from './teamPartKit';

/**
 * 254 The Cheesy Poofs — UNDERTOW (2025).
 *
 * Sources: [B] 2025 Technical Binder (media.team254.com, CD 506115) pages 11–19; [H] the studio photo on its cover;
 * [M] two TBA match photos (V1YH8Ex, MZ3lWM4); [C] FRC-2025-Public Constants / RobotViz.
 *  - Archetype: two-stage continuous elevator + one powered wrist with a rigid CORAL chute / ALGAE wheel tool. No turret. [B p16, p18]
 *  - Scoring end: front. Floor intake AND the CORAL STATION funnel: back, passing CORAL through under the elevator. [B p11, H]
 *  - Colours: royal-blue anodized 2×1 tubes, black everything else, olive-gray smoked polycarbonate funnel, clear
 *    polycarbonate tool, black smoked sponsor panels with white logos, NASA meatball on the funnel's side. [H]
 *  - Elevator: uprights / stage / carriage of 2×1 tube with triangular pockets, black zig-zag cross plates, 52 in of
 *    travel, welded A-frame legs behind that also hold the funnel's carbon rods and the climber; energy chain on the
 *    robot's right, climber on its left. [B p16, H]
 *  - Intake: 3 in front, 2 in kicker and 2.125 in top rollers in smoked side plates, rubber bands between them. [B p13]
 *  - Indexer: eight 4 in flex / star wheels on vertical axles over a triangulated plate; printed yoke + wheel. [B p14]
 *  - Tool: 4 in flex wheel over a clear hood, "Flying V", 3 in ALGAE wheel on carbon arms, white retaining cords. [B p18–19, H]
 *  - Climber: roller claw, two 4 in wheels between black plates, winched. [B p17]
 *  - Capacity: one piece in the tool. Wrist pivot 0.18 m ahead of centre, 0.69 m up when down. [C]
 *  - [EST]: funnel, panel and tool outlines (scaled from [H] against the 30 in bumper), intake linkage motion, chain route.
 */
registerRobotModel('undertow-254', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, v = k.visual;
  const blue = mat(0x1c5fe6, { metal: 0.45, rough: 0.36 }), black = BLACK(), steel = STEEL();
  const smoke = mat(0x34363a, { opacity: 0.58, metal: 0.05, rough: 0.16 }), smokeDark = mat(0x101114, { opacity: 0.86, metal: 0.05, rough: 0.14 });
  const clear = mat(0xdfe6ea, { opacity: 0.3, metal: 0.05, rough: 0.1 }), carbon = mat(0x202226, { rough: 0.35 }), foam = mat(0x141517, { rough: 0.95 }), cord = mat(0xf2f2ee, { rough: 0.8 });
  const db = drivebase(k, { tube: blue, motorRing: 0x26282c }), deck = db.deckY;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) moduleCover(v, sx * (L / 2 - 0.075), deck + 0.078, sz * (W / 2 - 0.075));

  // ── elevator ──
  const ex = 0.17, ez = 0.205, fixTop = H - 0.09;
  for (const s of [-1, 1] as const) {
    boxTube(v, [ex, deck - 0.03, s * ez], [ex, fixTop, s * ez], [1, 0, 0], 0.0508, 0.0254, blue, { pocket: s < 0 });
    if (s > 0) box(v, 0.004, fixTop - bt - 0.02, 0.0262, black, ex + 0.004, (fixTop + bt) / 2, ez); // T-slot shadow line [H]
    // Welded A-frame: a short arm off the upright, then the leg down to the frame rail.
    const az = s * (ez + 0.032);
    boxTube(v, [ex + 0.02, 0.5, az], [-0.09, 0.5, az], [0, 1, 0], 0.0508, 0.0254, blue);
    boxTube(v, [-0.085, 0.515, az], [-0.19, deck - 0.02, az], [1, 0, 0], 0.0508, 0.0254, blue, { pocket: true });
    sheet(v, [[-0.115, 0.44], [-0.045, 0.47], [-0.045, 0.545], [-0.1, 0.55]], 0.006, blue, az + s * 0.016, [], [[-0.08, 0.51, 0.012]]);
    // Foot brackets and clamp block on the upright.
    sheet(v, [[ex - 0.075, deck - 0.01], [ex + 0.09, deck - 0.01], [ex + 0.03, deck + 0.13], [ex - 0.03, deck + 0.13]], 0.005, black, s * (ez + 0.016), [], [[ex + 0.045, deck + 0.02, 0.01], [ex - 0.04, deck + 0.02, 0.01]]);
    for (const y of [0.36, 0.63, 0.87]) box(v, 0.02, 0.034, 0.02, black, ex + 0.03, y, s * (ez + 0.014));
    box(v, 0.07, 0.05, 0.045, black, ex - 0.02, fixTop - 0.012, s * (ez + 0.026)); // belt idler block on top
    cyl(v, 0.013, 0.05, steel, [ex - 0.03, fixTop - 0.012, s * (ez + 0.028)], 'z', 12);
    sensor(v, [ex + 0.06, deck + 0.1, s * (ez + 0.05)]);
    limelight(v, [L / 2 - 0.1, deck + 0.13, s * (W / 2 - 0.1)], s * -0.35, 0.2);
    tube(v, [L / 2 - 0.1, deck, s * (W / 2 - 0.1)], [L / 2 - 0.1, deck + 0.11, s * (W / 2 - 0.1)], 0.008, black);
    const strip = ledStrip(v, [ex - 0.034, 0.52, s * ez], [ex - 0.034, fixTop - 0.05, s * ez], 0xa9c6ff); strip.scale.x = 0.7;
  }
  trussBar(v, [ex + 0.029, fixTop - 0.022, -ez - 0.012], [ex + 0.029, fixTop - 0.022, ez + 0.012], [0, 1, 0], 0.046, 0.006, black, { rail: 0.006, web: 0.006, cells: 12 });
  trussBar(v, [ex + 0.027, deck + 0.03, -ez], [ex + 0.027, deck + 0.03, ez], [0, 1, 0], 0.06, 0.005, blue, { rail: 0.007, web: 0.007, cells: 10 });
  trussBar(v, [ex - 0.027, deck + 0.03, -ez], [ex - 0.027, deck + 0.03, ez], [0, 1, 0], 0.06, 0.005, black, { rail: 0.007, web: 0.007, cells: 10 });
  for (const s of [-1, 1] as const) { kraken(v, [ex + 0.075, deck + 0.045, s * 0.075], 'x', -1); gear(v, [ex + 0.018, deck + 0.05, s * 0.115], 0.035, 0.008, steel, { axis: 'x' }); }
  for (const y of [0.3, 0.5]) tube(v, [-0.12 + (y - 0.3) * 0.2, y, -ez - 0.03], [-0.12 + (y - 0.3) * 0.2, y, ez + 0.03], 0.0048, carbon); // rods between the legs
  // Stage 1 nests inside the uprights; the carriage nests inside stage 1.
  const stage = new THREE.Group(); v.add(stage);
  const z1 = ez - 0.031, z2 = z1 - 0.031;
  for (const s of [-1, 1] as const) {
    boxTube(stage, [ex, deck + 0.05, s * z1], [ex, H - 0.03, s * z1], [1, 0, 0], 0.0508, 0.0254, blue, { pocket: true });
    bearingBlock(stage, [ex, deck + 0.08, s * (z1 + 0.012)], s); bearingBlock(stage, [ex, H - 0.05, s * (z1 - 0.012)], s === 1 ? -1 : 1);
    beltLoop(stage, [ex, deck + 0.12, s * (z1 - 0.016)], [ex, H - 0.09, s * (z1 - 0.016)], 0.012, 0.012, 0.009);
  }
  trussBar(stage, [ex + 0.029, H - 0.025, -z1 - 0.012], [ex + 0.029, H - 0.025, z1 + 0.012], [0, 1, 0], 0.042, 0.006, black, { rail: 0.006, web: 0.006, cells: 10 });
  boxTube(stage, [ex - 0.01, deck + 0.07, -z1], [ex - 0.01, deck + 0.07, z1], [0, 1, 0], 0.0254, 0.0254, blue);
  const PX = 0.18, PY = 0.69, PMAX = PY + 1.32; // wrist pivot [C], 52 in of travel [B]
  const carriage = new THREE.Group(); v.add(carriage); // origin on the pivot
  const cx = ex - PX;
  for (const s of [-1, 1] as const) {
    boxTube(carriage, [cx, -0.42, s * z2], [cx, 0.035, s * z2], [1, 0, 0], 0.0508, 0.0254, blue, { pocket: true });
    bearingBlock(carriage, [cx, -0.39, s * (z2 + 0.012)], s); bearingBlock(carriage, [cx, -0.13, s * (z2 + 0.012)], s);
    sheet(carriage, [[-0.05, -0.045], [0.035, -0.045], [0.04, 0.02], [0.015, 0.045], [-0.03, 0.045]], 0.006, black, s * (z2 - 0.018), [], [[0, 0, 0.027]]);
  }
  boxTube(carriage, [cx, -0.17, -z2], [cx, -0.17, z2], [0, 1, 0], 0.0508, 0.0254, blue);
  boxTube(carriage, [cx, -0.4, -z2], [cx, -0.4, z2], [0, 1, 0], 0.0254, 0.0254, blue);
  // Wrist gearbox on the right of the carriage, hanging below the pivot [B p18].
  sheet(carriage, [[-0.03, 0.02], [0.02, 0.02], [0.025, -0.1], [0, -0.13], [-0.045, -0.13], [-0.05, -0.08]], 0.005, black, 0.086, warrenAt(-0.035, -0.1, 0.045, 0.09), [[-0.01, -0.002, 0.012]]);
  gear(carriage, [-0.012, -0.066, 0.096], 0.03, 0.008, steel); gear(carriage, [-0.03, -0.1, 0.096], 0.022, 0.008, steel);
  kraken(carriage, [-0.022, -0.115, 0.04], 'z', 1, true);
  const chain = energyChain(v, { fixed: [ex - 0.055, 0.93, ez + 0.022], len: 1.3, gap: -0.055, w: 0.03, t: 0.016 });
  bar(v, [ex - 0.02, 0.93, ez + 0.02], [ex - 0.055, 0.93, ez + 0.02], 0.012, black);

  // Chain's moving end: a strap off the back of the carriage, round behind the uprights.
  bar(carriage, [cx - 0.02, -0.2, z2], [cx - 0.11, -0.2, z2 + 0.01], 0.014, black); bar(carriage, [cx - 0.11, -0.2, z2 + 0.005], [cx - 0.11, -0.2, ez + 0.035], 0.014, black);

  // ── end effector (local +x down the CORAL chute, +y toward the ALGAE wheel) ──
  const arm = pivot(carriage, 0, 0), SEAT = 0.39;
  cyl(arm, 0.0254, 2 * z2 - 0.03, black, [0, 0, 0], 'z', 22);
  gear(arm, [0, 0, 0.1], 0.062, 0.009, black, { teeth: 40, pockets: 6 }); cyl(arm, 0.014, 0.012, steel, [0, 0, 0.108], 'z', 12);
  const wall: [number, number][] = [[-0.03, -0.045], [0.06, -0.075], [0.47, -0.07], [0.5, -0.03], [0.49, 0.03], [0.4, 0.035], [0.3, 0.075], [0.14, 0.145], [0.02, 0.06]];
  for (const s of [-1, 1] as const) {
    sheet(arm, wall, 0.004, clear, s * 0.066, [], [[0.36, 0, 0.012]]);
    // Black pocketed frame plate round the wheel and the wrist tube.
    sheet(arm, [[-0.035, -0.03], [0.03, -0.055], [0.12, -0.035], [0.225, 0.075], [0.215, 0.13], [0.13, 0.14], [0.02, 0.065], [-0.03, 0.04]], 0.005, black, s * 0.073, [[[0.055, 0.005], [0.115, 0.0], [0.085, 0.05]], [[0.13, 0.03], [0.185, 0.075], [0.13, 0.085]], [[0.055, 0.045], [0.075, 0.07], [0.11, 0.1], [0.11, 0.075]]], [[0, 0, 0.018]]);
    // "Flying V": flared machined wedges at the mouth.
    sheet(frame(arm, [0.41, -0.066, s * 0.062], [1, 0, s * 0.38], [0, 1, 0]), [[0, 0], [0.125, -0.012], [0.14, 0.03], [0.12, 0.075], [0.03, 0.05]], 0.006, clear, 0, [], [[0.1, 0.05, 0.006]]);
    sheet(frame(arm, [0.42, -0.072, s * 0.06], [1, 0, s * 0.38], [0, 0, s]), [[0, -0.012], [0.12, -0.02], [0.125, 0.018], [0, 0.02]], 0.008, mat(0x2b2d31, { rough: 0.35 }));
    for (const x of [0.455, 0.49, 0.522]) cyl(arm, 0.0055, 0.022, steel, [x, -0.055, s * (0.08 + (x - 0.42) * 0.38)], 'y', 8);
    box(arm, 0.17, 0.012, 0.01, black, 0.31, -0.079, s * 0.05); // hood stiffeners
    // ALGAE arms: carbon tube, clear compliant plate and the wheel's belt.
    tube(arm, [0.0, 0.055, s * 0.105], [0.44, 0.3, s * 0.118], 0.0085, carbon);
    cyl(arm, 0.013, 0.05, black, [0.03, 0.075, s * 0.095], 'z', 12);
    sheet(arm, [[0.02, 0.03], [0.13, 0.095], [0.44, 0.262], [0.455, 0.29], [0.43, 0.312], [0.22, 0.215], [0.02, 0.09]], 0.0035, clear, s * 0.098, [], [[0.44, 0.29, 0.007]]);
    box(arm, 0.05, 0.022, 0.02, black, 0.4, 0.045, s * 0.082); // beam breaks
    tube(arm, [0.44, 0.3, s * 0.125], [0.44, 0.13, s * 0.118], 0.0016, cord); tube(arm, [0.44, 0.13, s * 0.118], [0.5, -0.03, s * 0.092], 0.0016, cord);
    tube(arm, [0.44, 0.13, s * 0.118], [0.16, 0.05, s * 0.078], 0.0028, carbon);
  }
  beltLoop(arm, [0.03, 0.075, 0.088], [0.44, 0.3, 0.088], 0.012, 0.016, 0.009);
  beltLoop(arm, [0.09, 0.02, -0.084], [0.2, 0.107, -0.084], 0.01, 0.022, 0.009);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.36, 18, 1, true, -Math.PI / 2, Math.PI), clear); // bent 0.035 in sheet under the tube
  hood.rotation.z = Math.PI / 2; hood.rotation.x = Math.PI; hood.position.set(0.29, -0.012, 0); arm.add(hood);
  for (const x of [0.16, 0.3, 0.44]) { box(arm, 0.012, 0.006, 0.13, black, x, -0.077, 0); }
  const flex = pivot(arm, 0.2, 0.107), algaeWheel = pivot(arm, 0.44, 0.3);
  flexWheel(flex, [0, 0, 0], 0.0508, 0.028); cyl(flex, 0.0065, 0.17, steel, [0, 0, 0], 'z', 8);
  cyl(algaeWheel, 0.026, 0.22, foam, [0, 0, 0], 'z', 18);
  for (const z of [-0.085, 0.085]) { gear(algaeWheel, [0, 0, z], 0.041, 0.022, RUBBER(), { teeth: 30, pockets: 0 }); }
  for (const s of [-1, 1]) cyl(algaeWheel, 0.03, 0.02, black, [0, 0, s * 0.118], 'z', 18);
  kraken(arm, [0.075, 0.045, -0.02], 'z', 1, true); gear(arm, [0.1, 0.075, 0.08], 0.028, 0.008, steel);
  curve(arm, [[0.02, 0.0, 0.062], [0.03, 0.12, 0.068], [0.06, 0.17, 0.05], [0.06, 0.175, -0.05], [0.03, 0.12, -0.068], [0.02, 0.0, -0.062]], 0.0055, black); // sprung hoop
  curve(arm, [[0, 0.04, -0.03], [0.05, 0.09, -0.045], [0.1, 0.06, -0.05]], 0.004, mat(0x2a2b2f, { rough: 0.8 }));
  // White faction mark on the V's floor [H] (a plain chevron stack).
  for (const [y, w] of [[0.455, 0.05], [0.475, 0.036]] as const) for (const s of [-1, 1]) box(arm, 0.006, 0.0015, w * 0.5, cord, y, -0.066, s * w * 0.27).rotation.y = s * 0.5;
  const held = pivot(arm, SEAT, 0), ALG = new THREE.Vector2(0.62, 0.2), algaeHeld = pivot(arm, ALG.x, ALG.y);

  // ── CORAL STATION funnel: folded smoked polycarbonate on carbon rods off the A-frame ──
  const fz = 0.32, tz = 0.165;
  const top: [number, number] = [-0.36, 1.0], knee: [number, number] = [-0.17, 0.64], lip: [number, number] = [-0.37, 0.59], front: [number, number] = [-0.13, 0.42], throat: [number, number] = [-0.2, 0.34];
  const P = (p: [number, number], z: number): V3 => [p[0], p[1], z];
  panel(v, [P(top, fz), P(top, -fz), P(knee, -fz), P(knee, fz)], smoke);
  panel(v, [P(knee, fz), P(knee, -fz), P(front, -tz), P(front, tz)], smoke);
  panel(v, [P(lip, fz), P(lip, -fz), P(throat, -tz), P(throat, tz)], smoke);
  for (const s of [-1, 1]) {
    panel(v, [P(top, s * fz), P(knee, s * fz), P(lip, s * fz)], smoke);
    panel(v, [P(knee, s * fz), P(front, s * tz), P(throat, s * tz), P(lip, s * fz)], smoke);
    for (const [a, b] of [[P(top, s * fz), P(knee, s * fz)], [P(knee, s * fz), P(lip, s * fz)], [P(top, s * fz), P(lip, s * fz)], [P(knee, s * fz), P(front, s * tz)], [P(lip, s * fz), P(throat, s * tz)]] as [V3, V3][]) tube(v, a, b, 0.0022, black);
    // Carbon stiffeners outside the front wall, clamped to the A-frame.
    tube(v, [-0.317, 0.945, s * 0.215], [-0.082, 0.52, s * 0.235], 0.0065, carbon); cyl(v, 0.009, 0.02, black, [-0.317, 0.945, s * 0.215], 'y', 10);
    box(v, 0.03, 0.03, 0.02, black, -0.085, 0.535, s * 0.235);
    tube(v, [-0.36, 0.6, s * 0.215], [-0.125, 0.335, s * 0.225], 0.0055, carbon);
    // NASA meatball on the side facet.
    const z = s * (fz + 0.003), rotY = s > 0 ? 0 : Math.PI, nx = -0.305;
    decal(v, 'NASA', { w: 0.092, h: 0.092, round: true, background: '#164fb4', font: 'bold 78px Georgia, serif', x: nx, y: 0.695, z, rotY });
    const sw = sheet(v, [[nx - 0.055, 0.672], [nx - 0.005, 0.69], [nx + 0.058, 0.735], [nx + 0.004, 0.703]], 0.001, mat(0xe03a2f, { rough: 0.6 }), z + s * 0.004); sw.userData.noShadow = true;
  }
  tube(v, P(top, -fz), P(top, fz), 0.003, black); tube(v, P(lip, -fz), P(lip, fz), 0.003, black); tube(v, P(knee, -fz), P(knee, fz), 0.0022, black);

  // ── indexer under the funnel ──
  const iy = deck + 0.075;
  sheet(frame(v, [-0.33, iy, 0], [1, 0, 0], [0, 0, -1]), [[0, -0.2], [0.17, -0.17], [0.36, -0.1], [0.36, 0.1], [0.17, 0.17], [0, 0.2]], 0.006, black, 0,
    [[[0.02, -0.17], [0.09, -0.165], [0.02, -0.03]], [[0.105, -0.16], [0.165, -0.15], [0.035, -0.01], [0.03, -0.02]], [[0.02, 0.17], [0.02, 0.03], [0.09, 0.165]], [[0.105, 0.16], [0.03, 0.02], [0.035, 0.01], [0.165, 0.15]], [[0.18, -0.14], [0.18, -0.02], [0.06, -0.005]], [[0.18, 0.14], [0.06, 0.005], [0.18, 0.02]], [[0.195, -0.14], [0.33, -0.09], [0.195, -0.015]], [[0.195, 0.14], [0.195, 0.015], [0.33, 0.09]], [[0.345, -0.08], [0.345, 0.08], [0.21, 0]]]);
  box(v, 0.35, 0.0015, 0.3, smoke, -0.155, iy + 0.005, 0);
  for (const x of [-0.31, -0.02]) for (const s of [-1, 1]) box(v, 0.03, iy - deck + 0.02, 0.03, black, x, (iy + deck) / 2, s * 0.09);
  const indexers: { g: THREE.Group; s: number }[] = [];
  const ip: [number, number][] = [[-0.29, 0.165], [-0.2, 0.15], [-0.11, 0.12], [-0.025, 0.1]];
  for (const s of [-1, 1] as const) ip.forEach(([x, z], i) => {
    const stand = frame(v, [x, iy + 0.045, s * z], [1, 0, 0], [0, 0, -1]), g = pivot(stand, 0, 0);
    if (i % 2) starWheel(g, [0, 0, 0], 0.05, 0.022, RUBBER(), black, 7); else flexWheel(g, [0, 0, 0], 0.05, 0.022, RUBBER(), black, 7);
    cyl(stand, 0.006, 0.07, steel, [0, 0, -0.01], 'z', 8); cyl(stand, 0.017, 0.016, black, [0, 0, 0.022], 'z', 14);
    indexers.push({ g, s });
    if (i) { const [px, pz] = ip[i - 1]; const a = frame(v, [px, iy + 0.068, s * pz], [1, 0, 0], [0, 0, -1]); beltLoop(a, [0, 0, 0], [x - px, -s * (z - pz), 0], 0.015, 0.015, 0.009); }
  });
  kraken(v, [0.04, iy - 0.02, 0.14], 'y', 1, true);
  // Printed yoke with the flattening wheel over the handoff.
  for (const s of [-1, 1]) curve(v, [[-0.09, iy + 0.0, s * 0.105], [-0.1, iy + 0.1, s * 0.12], [-0.115, iy + 0.18, s * 0.085], [-0.12, iy + 0.215, s * 0.025]], 0.017, black, 8);
  flexWheel(v, [-0.12, iy + 0.215, 0], 0.048, 0.024);

  // Smoked sponsor panels hiding the legs, electronics behind them.
  for (const s of [-1, 1] as const) {
    const pz = s * (ez + 0.062);
    sheet(v, [[-0.235, bt + 0.005], [0.15, bt + 0.005], [0.15, 0.49], [-0.095, 0.51], [-0.105, 0.4]], 0.004, smokeDark, pz);
    for (const [x, y] of [[0.14, 0.2], [0.14, 0.46], [-0.08, 0.49]]) tube(v, [x, y, s * (ez + 0.01)], [x, y, pz], 0.005, steel);
    const rotY = s > 0 ? 0 : Math.PI, face = pz + s * 0.0035;
    const names: [string, number, number, number, number][] = s > 0
      ? [['Johnson&Johnson', -0.01, 0.467, 0.155, 0.026], ['MedTech', -0.05, 0.443, 0.075, 0.022], ['Greg and Gloria Shean', 0.0, 0.41, 0.185, 0.022], ['VIVIDHOSTING', -0.025, 0.372, 0.115, 0.022], ['fabworks.', -0.06, 0.333, 0.09, 0.025], ['The Gu Family', -0.07, 0.296, 0.1, 0.02], ['LinkedIn', 0.095, 0.352, 0.095, 0.028], ['WCP', 0.115, 0.448, 0.055, 0.03], ['SDS', 0.057, 0.372, 0.04, 0.03]]
      : [['SOLIDWORKS', 0.03, 0.45, 0.16, 0.027], ['NVIDIA', 0.03, 0.405, 0.11, 0.03], ['BOEING', 0.03, 0.355, 0.12, 0.028], ['Bellarmine College Prep', 0.0, 0.31, 0.18, 0.022]];
    for (const [t, x, y, w, h] of names) decal(v, t, { w, h, x, y, z: face, rotY });
  }
  // Battery sits between elevator and intake [B p12].
  box(v, 0.18, 0.075, 0.17, mat(0x26282c), -0.08, deck + 0.02, 0); box(v, 0.08, 0.03, 0.12, mat(0x9b1f22), 0.27, deck + 0.018, -0.06); box(v, 0.13, 0.035, 0.14, mat(0x2c2f34), 0.27, deck + 0.018, 0.1);

  // ── floor intake: three rollers between smoked side plates; a four-bar folds it in over the indexer ──
  const intake = new THREE.Group(); v.add(intake); // origin = top roller
  const iw = Math.min(c.intake.width, W - 0.1), hw = iw / 2;
  const topRoll = drum(intake, [0, 0, 0], 0.027, iw, RUBBER(), black), kicker = drum(intake, [-0.02, -0.215, 0], 0.0254, iw, foam, black);
  const arms = pivot(intake, -0.02, -0.02), FRONT = new THREE.Vector2(-0.18, -0.1);
  const frontRoll = drum(arms, [FRONT.x, FRONT.y, 0], 0.038, iw, foam, black);
  const rings = [-0.42, -0.25, -0.08, 0.08, 0.25, 0.42];
  for (const f of rings) { cyl(frontRoll, 0.0395, 0.006, RUBBER(), [0, 0, f * iw], 'z', 20); cyl(topRoll, 0.029, 0.006, RUBBER(), [0, 0, f * iw], 'z', 18); }
  for (const s of [-1, 1] as const) {
    const z = s * (hw + 0.018);
    sheet(intake, [[-0.055, -0.245], [0.01, -0.25], [0.045, -0.12], [0.16, -0.085], [0.17, -0.035], [0.06, 0.035], [-0.02, 0.04], [-0.05, 0.01]], 0.0064, smokeDark, z);
    bolts(intake, [[0, 0], [-0.02, -0.215], [0.03, -0.09], [0.14, -0.06], [0.02, -0.05], [-0.03, -0.12], [0.08, -0.03]], z + s * 0.005, 0.006);
    // Aluminium spider and the belt that drives all three rollers.
    trussBar(intake, [0.0, 0, z - s * 0.01], [-0.02, -0.215, z - s * 0.01], [1, 0, 0], 0.045, 0.005, black, { rail: 0.007, web: 0.006, cells: 5 });
    beltLoop(intake, [0, 0, z + s * 0.012], [-0.02, -0.215, z + s * 0.012], 0.016, 0.014, 0.009);
    sheet(arms, [[0.02, 0.02], [0.02, -0.02], [FRONT.x + 0.01, FRONT.y - 0.03], [FRONT.x - 0.03, FRONT.y - 0.005], [FRONT.x - 0.015, FRONT.y + 0.028]], 0.0064, black, z + s * 0.012, [[[-0.01, -0.02], [-0.13, -0.09], [-0.13, -0.06], [-0.01, 0.0]]], [[FRONT.x, FRONT.y, 0.009]]);
    cyl(arms, 0.012, 0.01, steel, [FRONT.x, FRONT.y, z + s * 0.018], 'z', 10);
  }
  for (const f of [-0.36, -0.22, -0.08, 0.08, 0.22, 0.36]) { // rubber bands and ramp ribs
    tube(arms, [0.02, 0.045, f * iw], [FRONT.x, FRONT.y + 0.038, f * iw], 0.003, RUBBER());
    curve(intake, [[-0.02, -0.18, f * iw], [0.03, -0.11, f * iw], [0.09, -0.075, f * iw], [0.16, -0.07, f * iw]], 0.004, black);
  }
  box(intake, 0.1, 0.003, iw, smoke, 0.1, -0.083, 0); tube(intake, [0.15, -0.055, -hw], [0.15, -0.055, hw], 0.008, black);
  kraken(intake, [0.06, -0.01, hw - 0.05], 'z', 1, true);
  const tip = pivot(intake, -0.15, -0.18);
  // Deploy gearbox: jackshaft behind the modules with a big gear each side, crank link re-pinned to the plates.
  const jx = -0.215, jy = deck + 0.095;
  cyl(v, 0.016, W - 0.12, black, [jx, jy, 0], 'z', 14);
  const cranks: { g: THREE.Group; rod: ReturnType<typeof link>; rod2: ReturnType<typeof link>; s: number }[] = [];
  for (const s of [-1, 1]) {
    const z = s * (W / 2 - 0.055), g = pivot(v, jx, jy, z);
    gear(g, [0, 0, 0], 0.045, 0.008, steel, { teeth: 48 });
    trussBar(v, [-L / 2 + 0.04, deck + 0.005, z - s * 0.014], [jx + 0.03, jy + 0.01, z - s * 0.014], [0, 1, 0], 0.045, 0.005, black, { rail: 0.006, web: 0.005, cells: 4 });
    sheet(v, [[jx - 0.06, deck], [jx + 0.06, deck], [jx + 0.02, jy + 0.03], [jx - 0.02, jy + 0.03]], 0.005, black, z - s * 0.014, [], [[jx, jy - 0.04, 0.016]]);
    cranks.push({ g, rod: link(v, 0.007, black), rod2: link(v, 0.006, black), s });
  }

  // ── climber: roller claw on the left A-frame leg, folded upright between funnel and elevator ──
  const cz = -(ez + 0.085), claw = pivot(v, 0.015, 0.45, cz);
  for (const x of [-0.055, 0.055]) { sheet(frame(v, [0.015 + x, 0.45, cz], [0, 0, 1], [0, 1, 0]), [[-0.02, -0.03], [0.055, -0.045], [0.055, 0.06], [-0.018, 0.025]], 0.006, black, 0, [], [[0.03, 0.01, 0.014]]); }
  tube(v, [-0.05, 0.45, cz], [0.08, 0.45, cz], 0.009, steel);
  for (const z of [-0.022, 0.022]) for (const s of [-1, 1]) {
    // Triangular carbon guide plates that steer the CAGE pipe into the wheels.
    sheet(claw, [[s * 0.015, -0.02], [s * 0.055, -0.02], [s * 0.085, 0.13], [s * 0.115, 0.3], [s * 0.045, 0.27], [s * 0.03, 0.12]], 0.0045, black, z, [[[s * 0.06, 0.14], [s * 0.08, 0.15], [s * 0.095, 0.26], [s * 0.062, 0.25]], [[s * 0.032, 0.0], [s * 0.052, 0.0], [s * 0.062, 0.09], [s * 0.04, 0.09]]]);
  }
  const clawWheels = [-1, 1].map((s) => ({ s, g: flexWheel(claw, [s * 0.062, 0.2, 0], 0.0508, 0.026) }));
  kraken(claw, [0, 0.1, 0.035], 'z', -1, true); for (const s of [-1, 1]) gear(claw, [s * 0.032, 0.13, -0.03], 0.026, 0.006, steel);
  const spring = link(v, 0.006, steel), rope = link(v, 0.0028, cord);
  kraken(v, [-0.06, deck + 0.04, -0.29], 'x', 1); cyl(v, 0.02, 0.05, steel, [0.015, deck + 0.05, -0.29], 'x', 14);

  let angle = -1.88, lift = PY, deploy = 0, clawAng = 0;
  const angleJoint = armJoint(), liftAxis = liftJoint();
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const armRotation = (dx: number, r: number): number => Math.acos(Math.max(-0.2, Math.min(1, dx / r)));
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'funnel', 'climber'],
    heldAnchor: held, coralAxis: [1, 0, 0], algaeAnchor: algaeHeld, algaeGripScale: [0.96, 0.96, 0.96], handoffStyle: 'conveyor',
    intakeAnchor: tip,
    flow: { handoff: () => [flowAt(k, tip), new THREE.Vector3(-0.42, bt + 0.12, 0), new THREE.Vector3(-0.2, iy + 0.07, 0), new THREE.Vector3(-0.05, iy + 0.075, 0)] },
    lightAt: [-0.03, 0.52, ez + 0.03],
    update(s) {
      const p = s.place ?? { height: 0.45, forward: 0.3, level: 1 };
      const parked = p.height <= 0.46 || !!p.handoff;
      let goal: number, py = PY;
      if (parked) {
        // Hanging over the indexer to be loaded and to start the match; carried nose-down over the front bumper while
        // driving, as in every photo; ALGAE rides above the elevator (Constants: +55°).
        goal = p.algae && !p.handoff ? 0.96 : p.handoff || !s.enabled || s.intaking ? -1.88 : -0.75;
      } else if (p.algae) {
        const r = ALG.length(), off = Math.atan2(ALG.y, ALG.x), th = armRotation(p.forward - PX, r);
        goal = (p.height > 1.9 ? th : -Math.min(th, 0.7)) - off;
        py = p.height - r * Math.sin(goal + off);
      } else {
        // The chute points along the release direction as far as the reach allows, and the flex wheel shoots the CORAL
        // the last centimetres along its own axis onto the BRANCH.
        const dx = p.forward - PX, want = p.level === 4 ? 1.05 : p.level === 1 ? 0.25 : 0.61;
        const r = THREE.MathUtils.clamp(dx / Math.cos(want), SEAT, SEAT + 0.15);
        goal = -armRotation(dx, r); py = p.height - r * Math.sin(goal);
        if (py > PMAX) { py = PMAX; goal = -Math.atan2(PMAX - p.height, Math.max(0.05, dx)); }
      }
      angle = angleJoint(angle, goal, s.dt);
      lift = liftAxis(lift, THREE.MathUtils.clamp(py, PY - 0.2, PMAX), s.dt);
      stage.position.y = Math.max(0, lift - PY) / 2;
      carriage.position.set(PX, lift, 0);
      chain.set(lift - 0.2);
      arm.rotation.z = angle;
      const g = gripRate(s);
      spin(flex, -g, s.dt); spin(algaeWheel, g, s.dt);
      deploy = approach(deploy, intakeDeployTarget(s), 7, s.dt);
      const u = 1 - deploy;
      intake.position.set(-0.5 + 0.397 * u, 0.27 + 0.01 * u + 0.12 * Math.sin(Math.PI * u), 0);
      intake.rotation.z = -1.05 * u;
      arms.rotation.z = 0.55 * u; // bi-stable front roller collapses inside the frame
      const run = s.enabled && s.intaking && deploy > 0.6 ? 30 : 0;
      spin(topRoll, run, s.dt); spin(frontRoll, run, s.dt); spin(kicker, -run, s.dt);
      const feed = s.enabled && (s.intaking || !!p.handoff) ? 24 : 0;
      for (const w of indexers) spin(w.g, w.s * feed, s.dt);
      for (const q of cranks) {
        const z = q.s * (hw + 0.018);
        q.g.rotation.z = -2.2 * u;
        q.rod.set(pointIn(v, q.g, -0.03, 0.02, 0, a), pointIn(v, intake, 0.14, -0.06, z, b));
        q.rod2.set(a.set(jx, jy, z), pointIn(v, intake, 0.03, -0.09, z, b));
      }
      const out = s.climb <= 0.02 ? 0 : s.climb > 0.6 ? -1.5 : -2.1;
      clawAng = approach(clawAng, out, 5, s.dt); claw.rotation.x = clawAng;
      for (const w of clawWheels) spin(w.g, s.climb > 0.5 ? w.s * 14 : 0, s.dt);
      spring.set(a.set(0.09, 0.3, -ez - 0.03), pointIn(v, claw, 0.05, 0.09, 0, b));
      rope.set(a.set(0.015, deck + 0.06, -0.29), pointIn(v, claw, 0, 0.07, 0, b));
      db.update(s);
    },
  };
});

/** Warren pockets for a small upright web, placed at (x, y). */
function warrenAt(x: number, y: number, w: number, h: number): [number, number][][] {
  return warren(h, w, 0.008, 0.006, 3).map((t) => t.map(([u, t2]) => [x + w / 2 + t2, y + u] as [number, number]));
}
