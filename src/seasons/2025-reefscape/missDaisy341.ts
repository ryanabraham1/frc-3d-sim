import * as THREE from 'three';
import { approach, bar, box, decal, drivebase, flowAt, intakeDeployTarget, ledStrip, link, mat, pivot, pointIn, registerRobotModel, spin, tube, type ModelKit } from '@engine/robot/models';
import { armJoint, deployJoint, followThrough, liftJoint } from '@engine/robot/scoringReadiness';
import { BLACK, RUBBER, STEEL, bearingBlock, beltLoop, bolts, boxTube, curve, cyl, drum, energyChain, flexWheel, frame, gear, gripRate, kraken, limelight, moduleCover, sensor, sheet, type V3 } from './teamPartKit';

/**
 * 341 Miss Daisy XXIII (2025).
 *
 * Sources: [B] "Robot Design Process" binder (CD CAD / code / documentation release) p3–5, p17–48; [CAD] the release
 * render (cd0); [P1] TBA l0f8jcd (hanging on the CAGE), [P2] jkSdaSR (shop photo of the elevator side), [P3] YpPtV9G
 * (match, intake end and banner side), [P4] 8PiuQV0 (scoring L4).
 *  - Archetype: continuous Dyneema elevator standing at the robot's left, a lantern-gear shoulder on its carriage and an
 *    arm on the centreline whose wrist only rolls the claw. No turret, no hopper. [B p5, p36–40]
 *  - Collecting end: back. Over-the-bumper roller bank that tosses the CORAL up into the waiting claw. [B p17, p22]
 *    The CORAL goes in under the green rollers, up the ramps in front of the bumper and out over them past a second, smaller roller
 *    that sits higher and further in; the claw's wheels wait right there [CAD, V 3:08, CD 500739 #36 sketches]. The bank stays
 *    down until the arm has taken the CORAL away and folds up 90° behind it [V 3:11, Superstructure.poseAdjust].
 *  - Poses [CODE github.com/Team341/FRC2025-Public RobotPoseDefinitions]: handoff elevator 0.254 m, arm 126.5° over the back; stow arm up;
 *    ALGAE off the REEF with the arm 10° below level, carried arm up with the elevator 0.40 m up (the ball clears the tower), PROCESSOR
 *    5° above level. The drawn arm is 0.10 m longer, so it dips further to meet
 *    the simulator's REEF distance [EST]. With an ALGAE the elevator holds its height until the arm is within 5° before it comes down.
 *    The real robot also picks ALGAE off the carpet with the arm (ALGAE_GROUND_INTAKE); the simulator doesn't offer it.
 *  - [V] Behind the Bumpers youtu.be/YW43NhN5vIA.
 *  - Scoring: off either end ("Score on both sides of robot"), arm straight up when stowed. [B p9, p38]
 *  - Colours: silver tubes, yellow printed brackets, wheels and strings, green 3 in intake wheels, blue TEAM 341 banner
 *    at the top and blue sponsor panel at the foot, black energy chain. [P2–P4]
 *  - 26.5 × 26.5 × 41.5 in, 113 lb, 52 in of lift; claw with two stacks of three 2.25 in wheels. [B p4–5, p28]
 *  - Climber: levering arm with a sprung harpoon at the front end, folds flat into the frame. [B p45–48, P1]
 *  - Capacity: one piece.
 *  - [EST]: the arm is drawn 0.10 m longer than the 0.43 m scaled from B p38 so the claw meets the simulator's release
 *    points; spool and intake linkage positions are scaled from P2 and B p22.
 */
registerRobotModel('miss-daisy-341', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, v = k.visual;
  const alu = mat(0xc9ced3, { metal: 0.6, rough: 0.34 }), black = BLACK(), steel = STEEL(), rubber = RUBBER(), print = mat(0x232528, { rough: 0.78 });
  const yellow = mat(0xf2c318, { rough: 0.55 }), green = mat(0x35c22b, { rough: 0.6 }), cord = mat(0xe6dc2e, { rough: 0.7 }), sky = mat(0x1682c8, { rough: 0.5 }), white = mat(0xeceef0, { rough: 0.5 });
  const clear = mat(0xdce4e8, { opacity: 0.38, rough: 0.1, metal: 0.05 }), red = mat(0xb8252a, { rough: 0.7 }), wire = mat(0x101113, { rough: 0.8 });
  const db = drivebase(k, { tube: alu, motorRing: 0x26282c }), deck = db.deckY;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { moduleCover(v, sx * (L / 2 - 0.07), deck + 0.07, sz * (W / 2 - 0.07), print); box(v, 0.075, 0.018, 0.028, yellow, sx * (L / 2 - 0.13), deck + 0.082, sz * (W / 2 - 0.045)); }

  // ── elevator on the left side; the stages lie in the fore-and-aft plane ──
  const EZ = -0.212, top = H - 0.041, X = [0.136, 0.103, 0.068];
  for (const s of [-1, 1] as const) {
    const x = s * X[0];
    boxTube(v, [x, deck - 0.02, EZ], [x, top, EZ], [0, 0, 1], 0.0508, 0.0254, alu);
    // End face as in the CAD: oval and round wire ports with yellow grommets, blocks of drilled holes.
    const f = frame(v, [x + s * 0.0132, 0, EZ], [0, 0, s], [0, 1, 0]);
    for (const [y, r] of [[0.86, 0.017], [0.69, 0.013], [0.48, 0.013], [0.24, 0.017]] as const) { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0035, 6, 18), yellow); m.position.set(0, y, 0); if (r > 0.015) m.scale.y = 1.7; f.add(m); cyl(f, r * 0.9, 0.0012, black, [0, y, 0], 'z', 16).scale.z = r > 0.015 ? 1.7 : 1; }
    for (const y0 of [0.755, 0.61, 0.38]) for (let i = 0; i < 4; i++) for (const q of [-0.015, 0, 0.015]) cyl(f, 0.0026, 0.0014, black, [q, y0 + i * 0.016, 0], 'z', 6);
    for (const q of [-1, 1]) box(v, 0.004, top - 0.2, 0.004, yellow, x + s * 0.012, (top + 0.2) / 2, EZ + q * 0.027); // printed edge guides
    ledStrip(v, [x, 0.24, EZ + 0.028], [x, top - 0.06, EZ + 0.028], s > 0 ? 0xc9d4ff : 0xb8f5c8).scale.x = 0.6;
    // 1/4 in mounting plates at the foot.
    for (const q of [-1, 1]) sheet(v, [[x - 0.05, deck - 0.02], [x + 0.05, deck - 0.02], [x + 0.045, deck + 0.05], [x + 0.018, deck + 0.17], [x - 0.018, deck + 0.17], [x - 0.045, deck + 0.05]], 0.0063, alu, EZ + q * 0.0295, [], [[x, deck + 0.135, 0.004], [x, deck + 0.09, 0.012], [x - 0.028, deck + 0.02, 0.008], [x + 0.028, deck + 0.02, 0.008]]);
    // Top gussets, pulley stacks and the cross plate's ears.
    for (const q of [-1, 1]) { sheet(v, [[x - 0.03, top - 0.05], [x + 0.03, top - 0.05], [x + 0.03, top + 0.012], [x - 0.03, top + 0.012]], 0.004, alu, EZ + q * 0.0275, [], [[x - 0.015, top - 0.035, 0.004], [x + 0.015, top - 0.035, 0.004], [x, top - 0.015, 0.008]]); cyl(v, 0.019, 0.013, black, [x - s * 0.02, top + 0.012, EZ + q * 0.045], 'z', 18); cyl(v, 0.019, 0.013, black, [x + s * 0.022, top + 0.008, EZ + q * 0.045], 'z', 18); }
    cyl(v, 0.0055, 0.12, steel, [x - s * 0.02, top + 0.012, EZ], 'z', 8); cyl(v, 0.0055, 0.12, steel, [x + s * 0.022, top + 0.008, EZ], 'z', 8);
    for (const q of [-0.045, 0.045]) tube(v, [x - s * 0.039, top + 0.008, EZ + q], [x - s * 0.039, deck + 0.11, EZ + q - 0.01], 0.0026, cord);
    beltLoop(v, [x * 0.72, deck + 0.105, EZ - 0.045], [x * 0.72, deck + 0.05, EZ - 0.045], 0.02, 0.014, 0.012, black, 0.004);
    kraken(v, [s * 0.05, deck + 0.05, EZ - 0.035], 'x', s === 1 ? -1 : 1);
  }
  // 1.5 in aluminium spool across the outside with yellow wraps [P2].
  cyl(v, 0.019, 0.17, alu, [0, deck + 0.108, EZ - 0.05], 'x', 20); for (const x of [-0.055, 0.0, 0.05]) for (let i = 0; i < 5; i++) cyl(v, 0.0212, 0.0034, cord, [x + i * 0.0045, deck + 0.108, EZ - 0.05], 'x', 16);
  for (const s of [-1, 1]) cyl(v, 0.028, 0.008, black, [s * 0.09, deck + 0.108, EZ - 0.05], 'x', 22);
  // Top plate cut with 341, and the U-shaped truss that stops the masts from splaying [CAD, B p37].
  sheet(frame(v, [0, top + 0.034, EZ], [1, 0, 0], [0, 0, 1]), [[-0.165, -0.03], [0.165, -0.03], [0.165, 0.03], [-0.165, 0.03]], 0.005, alu, 0, [], [...[-0.14, -0.12, 0.12, 0.14].flatMap((x) => [[x, -0.018, 0.005], [x, 0.018, 0.005]] as V3[]), ...[0, 1, 2, 3, 4, 5].map((i) => [-0.088 + Math.cos(i * 1.047) * 0.017, Math.sin(i * 1.047) * 0.017, 0.0055] as V3), ...[0, 1, 2, 3, 4, 5].map((i) => [0.088 + Math.cos(i * 1.047) * 0.017, Math.sin(i * 1.047) * 0.017, 0.0055] as V3)]);
  { const g = frame(v, [0, top + 0.0368, EZ], [1, 0, 0], [0, 0, -1]); decal(g, '341', { w: 0.1, h: 0.05, z: 0.001, color: '#1b1d20', font: 'bold 80px Arial Black, Arial, sans-serif' }); }
  const uo: [number, number][] = [], ui: [number, number][] = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * (i / 12), sx = Math.sign(Math.cos(a)) || 0; uo.push([sx * 0.095 + Math.cos(a) * 0.07, 0.035 + Math.sin(a) * 0.09]); ui.push([sx * 0.095 + Math.cos(a) * 0.046, 0.035 + Math.sin(a) * 0.066]); }
  const ug = frame(v, [0, top + 0.028, EZ], [1, 0, 0], [0, 0, 1]);
  const flip = (p: [number, number][]): [number, number][] => p.map(([x, y]) => [x, -y]);
  for (const p of [uo, ui]) for (let i = 1; i < p.length; i++) { const [a, b] = [flip(p)[i - 1], flip(p)[i]]; bar(ug, [a[0], a[1], 0], [b[0], b[1], 0], 0.006, alu); }
  for (let i = 0; i < uo.length - 1; i++) { const a = flip(i % 2 ? uo : ui)[i], b = flip(i % 2 ? ui : uo)[i + 1]; bar(ug, [a[0], a[1], 0], [b[0], b[1], 0], 0.005, alu); }
  for (const s of [-1, 1]) for (const x of [0.141, 0.165]) bar(ug, [s * x, 0.02, 0], [s * x, -0.036, 0], 0.006, alu);
  // Yellow camera mount looking out over the front end [P2, P3].
  sheet(v, [[0.13, top - 0.02], [0.19, top - 0.03], [0.225, top - 0.005], [0.222, top + 0.03], [0.15, top + 0.04], [0.13, top + 0.04]], 0.075, yellow, EZ - 0.03); limelight(v, [0.234, top + 0.002, EZ - 0.03], 0, -0.3);
  // Side supports: long rigid one toward the front, short one toward the back; both 2×1.
  boxTube(v, [0.145, 0.63, EZ - 0.012], [L / 2 - 0.035, deck + 0.05, EZ - 0.03], [0, 0, 1], 0.03, 0.018, alu, { holes: 0.004 }); boxTube(v, [-0.145, 0.37, EZ + 0.01], [-L / 2 + 0.035, deck + 0.045, EZ + 0.01], [0, 0, 1], 0.03, 0.018, alu, { holes: 0.004 });
  for (const [x, z] of [[L / 2 - 0.04, EZ - 0.03], [-L / 2 + 0.04, EZ + 0.01]]) { box(v, 0.045, 0.05, 0.04, alu, x, deck + 0.025, z); cyl(v, 0.005, 0.055, steel, [x, deck + 0.04, z], 'z', 8); }
  box(v, 0.05, 0.12, 0.05, black, 0.165, 0.42, EZ - 0.02); box(v, 0.006, 0.05, 0.03, mat(0x2a72c4), 0.192, 0.43, EZ - 0.02); // breaker / radio on the front mast [P2]
  sheet(frame(v, [-X[0] - 0.02, 0.6, EZ - 0.0], [0, 0, 1], [0, 1, 0]), [[-0.03, -0.03], [0.03, -0.03], [0.03, 0.02], [-0.03, 0.02]], 0.012, yellow);
  // Loose red and black wiring over the back top corner [P1-P3].
  for (let i = 0; i < 6; i++) { const q = i * 0.008; curve(v, [[-0.1 - q * 0.3, top - 0.09, EZ + 0.035], [-0.115 - q, top - 0.01 + q * 0.3, EZ + 0.052 - q * 0.4], [-0.165 - q * 0.4, top + 0.008 - q * 0.3, EZ + 0.02 - q], [-0.17, top - 0.06 - q, EZ + 0.012 - q * 0.5], [-0.153, top - 0.17, EZ + 0.004 - q * 0.3]], 0.0024, i % 2 ? wire : red, 5); }
  const stages = [1, 2].map((i) => {
    const g = new THREE.Group(); v.add(g);
    for (const s of [-1, 1] as const) {
      const x = s * X[i];
      boxTube(g, [x, deck + 0.02 + i * 0.012, EZ], [x, top - 0.004, EZ], [0, 0, 1], 0.047, 0.0254, alu); for (let j = 0; j < 9; j++) cyl(g, 0.003, 0.0258, black, [x, 0.2 + j * 0.09, EZ + 0.012], 'x', 6);
      const bx = s * (X[i] + 0.0155); for (const z of [-0.0275, 0.0275]) { cyl(g, 0.011, 0.012, black, [bx, deck + 0.08, EZ + z], 'x', 12); cyl(g, 0.011, 0.012, black, [x - s * 0.017, top - 0.04, EZ + z], 'x', 12); }
      box(g, 0.005, 0.05, 0.06, alu, bx + s * 0.003, deck + 0.08, EZ); box(g, 0.005, 0.05, 0.06, alu, x - s * 0.0135, top - 0.04, EZ);
      cyl(g, 0.017, 0.011, black, [x, top + 0.004, EZ + 0.03], 'z', 16); cyl(g, 0.017, 0.011, black, [x, deck + 0.03, EZ - 0.03], 'z', 16);
    }
    boxTube(g, [-X[i], deck + 0.035 + i * 0.028, EZ], [X[i], deck + 0.035 + i * 0.028, EZ], [0, 0, 1], 0.047, 0.0254, alu, { holes: 0.006 });
    boxTube(g, [-X[i], top - 0.014 - i * 0.002, EZ - 0.012], [X[i], top - 0.014 - i * 0.002, EZ - 0.012], [0, 1, 0], 0.0254, 0.02, alu, { holes: 0.004 });
    tube(g, [X[i] - 0.018, deck + 0.06, EZ + 0.018], [X[i] - 0.018, top - 0.03, EZ + 0.018], 0.0026, cord); tube(g, [-X[i] + 0.018, deck + 0.06, EZ + 0.018], [-X[i] + 0.018, top - 0.03, EZ + 0.018], 0.0026, cord);
    return g;
  });

  // ── carriage and shoulder (origin on the shoulder axle) ──
  const carriage = new THREE.Group(); v.add(carriage); const GZ = -0.052;
  for (const s of [-1, 1] as const) {
    boxTube(carriage, [s * 0.033, -0.13, EZ], [s * 0.033, 0.11, EZ], [0, 0, 1], 0.045, 0.02, alu); for (const y of [-0.11, 0.09]) bearingBlock(carriage, [s * 0.036, y, EZ + 0.03], 1, alu);
    // Pocketed side plates reaching from the elevator to the gear.
    const p = frame(carriage, [s * 0.052, 0, EZ + 0.024], [0, 0, 1], [0, 1, 0]);
    sheet(p, [[0, -0.12], [0.05, -0.12], [0.13, -0.06], [0.13, 0.045], [0.06, 0.09], [0, 0.09]], 0.0063, alu, 0, [[[0.01, -0.1], [0.045, -0.1], [0.012, -0.03]], [[0.058, -0.095], [0.115, -0.052], [0.022, -0.02]], [[0.12, -0.035], [0.12, 0.035], [0.035, -0.005]], [[0.012, 0.0], [0.09, 0.05], [0.058, 0.075], [0.012, 0.075]]]);
    const spring = Array.from({ length: 25 }, (_, i) => [s * 0.068 + Math.cos(i * 1.4) * 0.006, -0.02 - i * 0.0038, EZ + 0.055 + Math.sin(i * 1.4) * 0.006] as V3); curve(carriage, spring, 0.0013, steel, 4);
    cyl(carriage, 0.027, 0.013, print, [s * 0.075, -0.13, EZ + 0.036], 'z', 18); cyl(carriage, 0.013, 0.014, print, [s * 0.036, -0.13, EZ + 0.036], 'z', 14);
  }
  for (const [x, y] of [[0.0, -0.12], [0.0, 0.088]]) boxTube(carriage, [x - 0.052, y, EZ + 0.02], [x + 0.052, y, EZ + 0.02], [0, 1, 0], 0.03, 0.02, alu, { holes: 0.004 });
  kraken(carriage, [0, -0.082, EZ + 0.085], 'z', 1); cyl(carriage, 0.03, 0.006, print, [0, -0.082, GZ - 0.004], 'z', 18); box(carriage, 0.08, 0.06, 0.05, print, 0, 0.055, EZ + 0.06);
  // Yellow teardrop guard round the gear train [B p39].
  const guard = (r: number, r2: number): THREE.Vector2[] => { const o: THREE.Vector2[] = [], d = 0.096, phiT = Math.acos((r - r2) / d); for (let i = 0; i <= 18; i++) { const a = -Math.PI / 2 + phiT + ((2 * Math.PI - 2 * phiT) * i) / 18; o.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); } for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 - phiT + (2 * phiT * i) / 8; o.push(new THREE.Vector2(Math.cos(a) * r2, -d + Math.sin(a) * r2)); } return o; };
  const gs = new THREE.Shape(guard(0.092, 0.036)); gs.holes.push(new THREE.Path(guard(0.087, 0.031))); const gg = new THREE.ExtrudeGeometry(gs, { depth: 0.036, bevelEnabled: false }); gg.translate(0, 0, GZ - 0.022); carriage.add(new THREE.Mesh(gg, yellow));
  sheet(carriage, guard(0.088, 0.032).map((q) => [q.x, q.y] as [number, number]), 0.004, alu, GZ - 0.02, [], [[0, 0, 0.012], [0.045, 0.045, 0.012], [-0.045, 0.045, 0.012]]);
  gear(carriage, [0, -0.09, GZ], 0.022, 0.014, steel, { teeth: 14, pockets: 0 });
  cyl(carriage, 0.012, 0.17, steel, [0, 0, -0.035], 'z', 14); tube(carriage, [-0.075, -0.11, EZ + 0.045], [0.075, -0.11, EZ + 0.045], 0.011, yellow);

  // ── arm: 2×2 tube on the lantern gear, roll wrist, claw ──
  const arm = pivot(carriage, 0, 0), SEAT = 0.53, WR = 0.17;
  gear(arm, [0, 0, GZ], 0.082, 0.009, alu, { teeth: 42, pockets: 4, bore: 0.014 }); box(arm, 0.075, 0.075, 0.006, white, 0, 0, GZ + 0.012); bolts(arm, [[0.028, 0.028], [-0.028, 0.028], [0.028, -0.028], [-0.028, -0.028]], GZ + 0.017, 0.005);
  { const r = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.005, 8, 20), yellow); r.position.z = 0.0335; arm.add(r); }
  boxTube(arm, [-0.03, 0, 0], [WR - 0.02, 0, 0], [0, 1, 0], 0.0508, 0.0508, alu, { holes: 0.003 }); box(arm, 0.045, 0.054, 0.062, print, 0.05, 0, -0.004); cyl(arm, 0.009, 0.066, steel, [0, 0, 0.0], 'z', 14);
  for (const s of [-1, 1]) { cyl(arm, 0.018, 0.05, print, [0.055, s * 0.045, 0.002], 'x', 14).rotation.z += s * 0.7; box(arm, 0.03, 0.02, 0.024, yellow, 0.1, s * 0.032, 0); }
  kraken(arm, [0.09, 0.068, 0.012], 'x', 1); // wrist motor alongside the tube
  sheet(frame(arm, [WR - 0.012, 0, 0], [0, 1, 0], [0, 0, 1]), [[-0.035, -0.036], [0.05, -0.036], [0.1, -0.025], [0.1, 0.04], [0.05, 0.036], [-0.035, 0.036]], 0.0075, print, 0, [], [[0.068, 0.012, 0.012]]);
  gear(arm, [WR - 0.002, 0.068, 0.012], 0.016, 0.01, steel, { axis: 'x', teeth: 16, pockets: 0 });
  // Rolling part: +x toward the piece, +y = axis of the gripped CORAL.
  const roll = new THREE.Group(); arm.add(roll);
  gear(roll, [WR + 0.004, 0, 0], 0.046, 0.009, print, { axis: 'x', teeth: 40, pockets: 0 }); cyl(roll, 0.034, 0.016, steel, [WR + 0.016, 0, 0], 'x', 22);
  boxTube(roll, [WR + 0.02, 0, 0], [0.41, 0, 0], [0, 1, 0], 0.0508, 0.0508, alu, { holes: 0.0035 });
  box(roll, 0.075, 0.062, 0.05, yellow, 0.375, 0, 0); box(roll, 0.03, 0.054, 0.068, yellow, 0.36, 0, 0); // printed clamp block
  kraken(roll, [0.27, 0.06, 0], 'y', -1); cyl(roll, 0.022, 0.012, print, [0.27, -0.033, 0], 'y', 18); beltLoop(frame(roll, [0, -0.034, 0], [1, 0, 0], [0, 0, -1]), [0.27, 0, 0], [0.4, 0, 0], 0.012, 0.018, 0.012); // X60 on the tube, belt to the split
  for (const s of [-1, 1]) cyl(roll, 0.016, 0.04, print, [0.225, 0.01, s * 0.038], 'x', 14).rotation.y += s * 0.5; // wire elbows
  // "Y" plates: a U round the CORAL, two shafts of three wheels each [B p28–30].
  const WX = 0.553, WZ = 0.084, uplate: [number, number][] = [[0.375, -0.032], [0.405, -0.05], [0.44, -0.085], [0.48, -0.103], [WX, -0.106], [WX + 0.018, -0.096], [WX + 0.018, -0.074], [WX, -0.066]];
  for (let i = 0; i <= 10; i++) { const a = -1.15 + (2.3 * i) / 10; uplate.push([SEAT - Math.cos(a) * 0.066 + 0.0, Math.sin(a) * 0.066]); }
  uplate.push([WX, 0.066], [WX + 0.018, 0.074], [WX + 0.018, 0.096], [WX, 0.106], [0.48, 0.103], [0.44, 0.085], [0.405, 0.05], [0.375, 0.032]);
  for (const y of [-0.0285, 0.0285]) sheet(frame(roll, [0, y, 0], [1, 0, 0], [0, 0, -1]), uplate, 0.0055, y > 0 ? alu : clear, 0, [], [[0.44, 0, 0.007], [0.42, 0.025, 0.004], [0.42, -0.025, 0.004], [0.455, 0.055, 0.004], [0.455, -0.055, 0.004], [0.5, 0.086, 0.005], [0.5, -0.086, 0.005]]);
  const pinch: { g: THREE.Group; s: number }[] = [];
  for (const s of [-1, 1]) {
    cyl(roll, 0.0065, 0.16, steel, [WX, 0, s * WZ], 'y', 12);
    for (const y of [-0.058, 0, 0.058]) { const g = pivot(frame(roll, [WX, y, s * WZ], [1, 0, 0], [0, 0, -1]), 0, 0); flexWheel(g, [0, 0, 0], 0.0286, 0.036, yellow, yellow, 6); pinch.push({ g, s }); }
    for (const y of [-0.0365, 0.0365]) cyl(roll, 0.018, 0.0025, steel, [WX, y, s * WZ], 'y', 16);
    beltLoop(frame(roll, [0, -0.036, 0], [1, 0, 0], [0, 0, -1]), [0.41, -s * 0.03, -0.004], [WX, -s * WZ, -0.004], 0.013, 0.014, 0.009); cyl(roll, 0.0045, 0.06, steel, [0.455, 0, s * 0.055], 'y', 8); cyl(roll, 0.0045, 0.06, steel, [0.5, 0, s * 0.086], 'y', 8);
    sensor(roll, [0.47, 0.02, s * 0.075]);
  }
  const held = pivot(roll, SEAT, 0), algaeHeld = pivot(roll, SEAT + 0.2, 0);
  const loom = [0, 1].map((j) => ({ j, parts: Array.from({ length: 9 }, () => link(carriage, j ? 0.0055 : 0.013, wire)) }));
  const chain = energyChain(v, { fixed: [0.03, 0.975, EZ - 0.052], len: 0.985, gap: 0.066, w: 0.03, t: 0.018 });
  bar(v, [0.03, 0.985, EZ - 0.02], [0.03, 0.985, EZ - 0.055], 0.02, black); bar(carriage, [0.05, 0.1, EZ - 0.012], [0.096, 0.1, EZ - 0.052], 0.014, black);

  // ── over-the-bumper intake at the back: arm +x = hinge → green roller, +y = the CORAL side ──
  const IX = -0.219, IY = 0.2, GL = 0.385, KX2 = 0.3, KY2 = -0.088, intake = pivot(v, IX, IY), hw = Math.min(c.intake.width, W - 0.1) / 2;
  for (const s of [-1, 1] as const) {
    const z = s * (hw + 0.008);
    // End plates: silver outside, long clear ramps inside.
    sheet(intake, [[0.095, -0.03], [0.19, -0.075], [0.28, -0.112], [0.32, -0.108], [0.4, -0.05], [0.416, 0.0], [0.393, 0.028], [0.3, 0.02], [0.24, 0.05], [0.2, 0.05], [0.105, 0.03]], 0.0048, alu, z, [[[0.15, -0.02], [0.2, -0.05], [0.19, 0.0]], [[0.215, -0.055], [0.28, -0.05], [0.21, 0.005]]], [[GL, 0, 0.0065], [KX2, KY2, 0.0065], [0.393, -0.05, 0.006]]);
    sheet(frame(intake, [0.2, 0.0, s * (hw - 0.05)], [1, 0, s * 0.45], [0, 1, 0]), [[-0.05, -0.02], [0.02, -0.03], [0.05, 0.02], [0.03, 0.045], [-0.04, 0.045]], 0.003, clear);
    // Hinge arms: silver plate arms on an A-shaped stand.
    const az = s * 0.135;
    sheet(intake, [[-0.022, -0.02], [0.03, -0.028], [0.13, -0.022], [0.15, 0.0], [0.13, 0.024], [0.03, 0.022], [-0.022, 0.02]], 0.0063, alu, az, [[[0.03, -0.014], [0.07, -0.014], [0.03, 0.012]], [[0.08, -0.014], [0.12, -0.012], [0.12, 0.012], [0.05, 0.012]]], [[0, 0, 0.0065]]);
    for (const q of [-0.014, 0.014]) sheet(v, [[IX - 0.055, deck - 0.01], [IX + 0.05, deck - 0.01], [IX + 0.022, IY + 0.012], [IX, IY + 0.026], [IX - 0.022, IY + 0.012]], 0.0048, alu, az + q, [[[IX - 0.03, deck + 0.008], [IX + 0.028, deck + 0.008], [IX, IY - 0.03]]], [[IX, IY, 0.0065]]);
    gear(intake, [0, 0, az - s * 0.024], 0.03, 0.006, black, { teeth: 30, pockets: 5 }); beltLoop(v, [IX, IY, az - s * 0.024], [IX + 0.09, deck + 0.05, az - s * 0.024], 0.031, 0.012, 0.006, black, 0.003);
  }
  cyl(v, 0.0065, 0.33, steel, [IX, IY, 0], 'z', 12); cyl(v, 0.0065, 0.3, steel, [IX + 0.09, deck + 0.05, 0], 'z', 10); kraken(v, [IX + 0.09, deck + 0.05, 0.03], 'z', 1);
  boxTube(intake, [0.115, 0, -hw], [0.115, 0, hw], [0, 1, 0], 0.05, 0.0254, alu, { pocket: true });
  tube(intake, [0.393, -0.05, -hw - 0.012], [0.393, -0.05, hw + 0.012], 0.0127, white); // 1 in guard tube [B p23]
  const front = drum(intake, [GL, 0, 0], 0.009, 2 * hw, yellow, black), kick = drum(intake, [KX2, KY2, 0], 0.009, 2 * hw, black, black);
  for (let i = 0; i < 10; i++) flexWheel(front, [0, 0, (i - 4.5) * ((2 * hw - 0.045) / 9)], 0.0381, 0.027, green, green, 8);
  for (let i = 0; i < 7; i++) flexWheel(kick, [0, 0, (i - 3) * ((2 * hw - 0.1) / 6)], 0.02, 0.02, rubber, black, 6);
  for (const z of [-0.1, 0.08]) beltLoop(intake, [KX2, KY2, z], [GL, 0, z], 0.012, 0.012, 0.009);
  for (const z of [-0.133, 0, 0.133]) { cyl(intake, 0.0159, 0.05, rubber, [0.145, 0.0, z], 'y', 14); cyl(intake, 0.005, 0.07, steel, [0.145, 0.0, z], 'y', 8); } // passive rollers the CORAL slides along to the middle
  kraken(intake, [0.225, -0.075, hw - 0.05], 'z', 1); cyl(intake, 0.028, 0.014, yellow, [0.225, -0.075, hw - 0.005], 'z', 18);
  const tip = pivot(intake, GL - 0.015, 0.078);

  // ── blue banner and sponsor panel on the outside of the elevator [P3, P4] ──
  const ban = frame(v, [-0.01, top - 0.055, EZ - 0.098], [-1, 0, 0], [0, 1, 0]);
  sheet(ban, [[-0.155, -0.055], [0.155, -0.055], [0.155, 0.055], [-0.155, 0.055]], 0.004, sky); decal(ban, 'TEAM 341', { w: 0.12, h: 0.026, x: -0.075, y: 0.034, z: 0.003 });
  decal(ban, 'MISS', { w: 0.15, h: 0.046, x: -0.08, y: 0.005, z: 0.003, color: '#c9ecff', font: 'bold 84px Arial Black, Arial, sans-serif' }); decal(ban, 'DAISY', { w: 0.18, h: 0.046, x: -0.04, y: -0.031, z: 0.003, color: '#c9ecff', font: 'bold 74px Arial Black, Arial, sans-serif' });
  cyl(ban, 0.018, 0.001, mat(0x2a57b8), [0.055, 0.012, 0.0028], 'z', 16); cyl(ban, 0.012, 0.001, yellow, [0.11, -0.018, 0.0028], 'z', 14); cyl(ban, 0.007, 0.001, mat(0x1fa35c), [0.11, 0.002, 0.0028], 'z', 10);
  for (const s of [-1, 1]) bar(v, [s * 0.12, top - 0.03, EZ - 0.025], [s * 0.12, top - 0.03, EZ - 0.096], 0.008, alu);
  const pan = frame(v, [0.0, bt + 0.004, -(W / 2 - 0.005)], [-1, 0, 0], [0, 1, 0.2]);
  sheet(pan, [[-0.3, 0], [0.3, 0], [0.265, 0.142], [-0.262, 0.142]], 0.005, sky); sheet(pan, [[-0.298, 0.002], [0.298, 0.002], [0.263, 0.14], [-0.26, 0.14]], 0.002, yellow, -0.004);
  // Only the names legible in P3/P4 are lettered; the logos too small to read stay plain white marks.
  for (const [t, x, y, w, h] of [['COMCAST', -0.2, 0.121, 0.066, 0.015], ['NBCUNIVERSAL', -0.2, 0.111, 0.08, 0.013], ['BOEING', -0.09, 0.118, 0.1, 0.026], ['CLIFFS', 0.073, 0.117, 0.07, 0.02], ['Kiwanis', 0.17, 0.114, 0.085, 0.025], ['CTE', -0.026, 0.087, 0.045, 0.02], ['CRES', -0.13, 0.058, 0.055, 0.021], ['CCC', -0.062, 0.057, 0.055, 0.023]] as const) decal(pan, t, { w, h, x, y, z: 0.0032 });
  for (const [x, y, w, h] of [[-0.168, 0.09, 0.044, 0.007], [-0.095, 0.088, 0.06, 0.004], [0.042, 0.085, 0.06, 0.004], [0.118, 0.084, 0.052, 0.009], [0.012, 0.057, 0.032, 0.004], [0.072, 0.054, 0.048, 0.007], [-0.068, 0.03, 0.03, 0.003], [-0.02, 0.029, 0.02, 0.007], [0.026, 0.028, 0.028, 0.003], [0.06, 0.028, 0.009, 0.01], [0.09, 0.027, 0.017, 0.008], [0.042, 0.118, 0.012, 0.005]] as const) box(pan, w, h, 0.001, white, x, y, 0.003);
  for (const [x, y, r] of [[-0.013, 0.118, 0.013], [-0.221, 0.09, 0.012], [-0.178, 0.059, 0.012], [-0.012, 0.057, 0.007], [0.126, 0.053, 0.014]] as const) { cyl(pan, r, 0.001, white, [x, y, 0.003], 'z', 16); cyl(pan, r * 0.6, 0.0012, sky, [x, y, 0.0033], 'z', 12); }
  gear(pan, [0.207, 0.07, 0.003], 0.038, 0.001, yellow, { teeth: 20, pockets: 6, bore: 0.007 }); box(pan, 0.078, 0.032, 0.0012, yellow, 0.207, 0.07, 0.0032); decal(pan, '2010', { w: 0.05, h: 0.016, x: 0.207, y: 0.022, z: 0.0032, color: '#ffd92e' }); // year [EST], blurred in both photos
  for (const s of [-1, 1]) bar(v, [s * 0.23, bt + 0.05, -(W / 2 - 0.02)], [s * 0.23, deck, -(W / 2 - 0.03)], 0.01, alu);

  // ── climber at the front: folded flat over the belly pan, levers out over the bumper ──
  const KX = L / 2 - 0.085, KY = 0.2, KZ = 0.125, climb = pivot(v, KX, KY, KZ);
  for (const s of [-1, 1]) {
    sheet(v, [[KX - 0.075, deck - 0.01], [KX + 0.06, deck - 0.01], [KX + 0.03, KY + 0.025], [KX - 0.022, KY + 0.03]], 0.0063, alu, KZ + s * 0.095, [[[KX - 0.045, deck + 0.01], [KX - 0.005, deck + 0.01], [KX - 0.018, KY - 0.04]]], [[KX, KY, 0.0065], [KX + 0.03, deck + 0.02, 0.006]]);
    cyl(v, 0.035, 0.009, black, [KX, KY, KZ + s * 0.078], 'z', 24); gear(v, [KX - 0.045, deck + 0.045, KZ + s * 0.107], 0.034, 0.008, black, { teeth: 30, pockets: 0 });
    boxTube(climb, [-0.015, 0, s * 0.06], [0.16, 0, s * 0.05], [0, 1, 0], 0.0508, 0.0254, alu, { holes: 0.005 });
  }
  cyl(v, 0.0095, 0.21, black, [KX, KY, KZ], 'z', 14); for (const s of [-1, 1]) box(climb, 0.045, 0.04, 0.012, yellow, 0, 0, s * 0.042); boxTube(climb, [0.13, 0.0, -0.06], [0.13, 0.0, 0.06], [0, 1, 0], 0.04, 0.02, sky, { holes: 0.004 });
  // Harpoon plates: a mouth between two barbed prongs, with the sprung catches on top [B p48].
  const harp: [number, number][] = [[0.0, -0.07], [0.055, -0.085], [0.11, -0.095], [0.15, -0.085], [0.128, -0.06], [0.145, -0.042], [0.09, -0.035], [0.07, 0.0], [0.09, 0.035], [0.145, 0.042], [0.128, 0.06], [0.15, 0.085], [0.11, 0.095], [0.055, 0.085], [0.0, 0.07]];
  for (const y of [-0.024, 0.024]) sheet(frame(climb, [0.125, y, 0], [1, 0, 0], [0, 0, -1]), harp, 0.0063, alu, 0, [[[0.02, -0.05], [0.06, -0.06], [0.045, -0.02]], [[0.02, 0.05], [0.045, 0.02], [0.06, 0.06]]]);
  for (const s of [-1, 1]) { sheet(frame(climb, [0.21, 0.034, s * 0.055], [1, 0, 0], [0, 0, -1]), [[-0.02, -0.012], [0.05, s * 0.018], [0.045, s * 0.03], [-0.02, 0.012]], 0.006, alu); for (const d of [0, 0.022]) cyl(climb, 0.0085, 0.012, black, [0.205 + d, 0.042, s * 0.055], 'y', 12); cyl(climb, 0.004, 0.048, steel, [0.24, 0, s * 0.08], 'y', 8); }
  sheet(climb, [[0.03, 0.02], [0.13, 0.02], [0.165, 0.105], [0.03, 0.12], [0.015, 0.1]], 0.0045, clear, 0.03, [[[0.045, 0.035], [0.115, 0.035], [0.055, 0.085]], [[0.125, 0.045], [0.145, 0.095], [0.07, 0.1]]]);
  kraken(v, [KX - 0.06, deck + 0.04, KZ + 0.02], 'z', 1);
  // Corner cameras in yellow mounts under clear shields, battery and boards.
  for (const [x, yaw] of [[-L / 2 + 0.12, Math.PI], [L / 2 - 0.17, 0]] as const) { const z = W / 2 - 0.05; box(v, 0.06, 0.035, 0.05, yellow, x, deck + 0.06, z - 0.01); sheet(v, [[x - 0.03, deck + 0.075], [x + 0.03, deck + 0.075], [x + (yaw ? 0.02 : -0.02), deck + 0.135], [x + (yaw ? 0.005 : -0.005), deck + 0.135]], 0.03, yellow, z - 0.01); limelight(v, [x + (yaw ? -0.022 : 0.022), deck + 0.11, z - 0.01], yaw + (yaw ? 0.35 : -0.35), 0.25); box(v, 0.09, 0.0025, 0.1, clear, x, deck + 0.155, z - 0.01); for (const q of [-1, 1]) cyl(v, 0.0035, 0.1, steel, [x + 0.035 * q, deck + 0.105, z - 0.055], 'y', 6); }
  box(v, 0.18, 0.075, 0.17, mat(0x26282c), -0.05, deck + 0.02, 0.03); box(v, 0.11, 0.03, 0.11, print, 0.12, deck + 0.02, -0.04); box(v, 0.03, 0.02, 0.09, red, 0.05, deck + 0.02, -0.1); box(v, 0.26, 0.003, 0.2, clear, 0.03, deck + 0.075, 0.03);
  curve(v, [[-0.05, deck + 0.055, 0.0], [0.03, deck + 0.075, -0.06], [0.1, deck + 0.04, -0.08], [0.12, deck + 0.05, EZ + 0.04]], 0.006, red); curve(v, [[-0.06, deck + 0.055, 0.08], [0.06, deck + 0.075, 0.1], [0.14, deck + 0.045, 0.0]], 0.006, wire);

  const REST = 0.33, YMAX = 1.68, HAND = Math.PI / 2 + 2.208; // shoulder +126.5° at the handoff (team code)
  const RI = 0.14; // folds 90° up from the deployed pose
  let yc = REST, phi = Math.PI / 2, wr = 0, deploy = 0, swing = Math.PI - RI, lastDir = 1, first = true;
  const lift = liftJoint('miss-daisy-341'), joint = armJoint('miss-daisy-341'), drop = deployJoint('miss-daisy-341', 7), dunk = followThrough(), coralAxis: [number, number, number] = [0, -1, 0];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), e2 = new THREE.Vector3(), lp = [0, 1, 2, 3, 4].map(() => new THREE.Vector3()), lc = new THREE.CatmullRomCurve3(lp);
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis, handoffStyle: 'toss', algaeAnchor: algaeHeld, algaeGripScale: [0.94, 1, 0.94], intakeAnchor: tip, lightAt: [-X[0] - 0.045, 0.635, EZ],
    flow: { handoff: () => [flowAt(k, tip), new THREE.Vector3(-0.5, 0.07, 0), new THREE.Vector3(-0.487, 0.165, 0), new THREE.Vector3(-0.45, 0.23, 0), flowAt(k, held)] },
    update(s) {
      const p = s.place ?? { height: 0.45, forward: 0.3, level: 1 }, parked = (p.height <= 0.46 || !!p.carry) && !p.reach;
      const dir = (p.side ?? 0) === 2 ? -1 : 1;
      let goal = Math.PI / 2, py = REST, rg = 0;
      if (p.handoff) { goal = HAND; py = REST + 0.254; rg = Math.PI / 2; } else if (p.ball && (parked || (!p.reach && p.height < 1.4))) py = REST + 0.38;
      else if (!parked) {
        // The claw is rigid in pitch: the shoulder reaches the release point and the wrist only rolls the CORAL.
        const r = p.algae ? SEAT + 0.2 : SEAT, th = Math.acos(THREE.MathUtils.clamp(p.forward / r, 0, 1));
        let g = p.algae ? (p.reach === 'proc' ? 0.087 : p.height > 1.5 ? th : -th) : p.level === 1 ? -th : th; py = p.height - r * Math.sin(g);
        if (py > YMAX || py < REST) { py = THREE.MathUtils.clamp(py, REST, YMAX); g = Math.asin(THREE.MathUtils.clamp((p.height - py) / r, -1, 1)); }
        goal = dir > 0 ? g : Math.PI - g; lastDir = dir; if (!p.algae && p.level === 1) rg = Math.PI / 2;
      }
      coralAxis[1] = lastDir < 0 && !parked ? 1 : -1;
      // Out of the handoff it lifts the CORAL off the rollers before the arm swings up.
      if (p.coral && parked && !p.handoff && phi > 2.6) { py = REST + 0.36; if (yc < REST + 0.32) goal = Math.max(goal, HAND - 0.06); }
      if (p.ball && p.reach !== 'proc' && py < yc && Math.abs(phi - goal) > 0.087) py = yc; // with an ALGAE the arm comes round before the elevator comes down
      if (p.coral && !p.handoff && Math.abs(phi - Math.PI / 2) > 75 * Math.PI / 180) rg = wr; // the wrist keeps still until the arm is well up [CODE]
      yc = lift(yc, py, s.dt); phi = joint(phi, goal, s.dt); wr = first ? rg : approach(wr, rg, 11, s.dt); first = false;
      const e = Math.max(0, yc - REST); stages[0].position.y = e / 3; stages[1].position.y = (2 * e) / 3; carriage.position.y = yc;
      arm.rotation.z = phi - lastDir * 0.5 * dunk(p.algae || p.level === 1 ? 0 : s.firing, s.dt); roll.rotation.x = wr;
      chain.set(yc + 0.1);
      // Black wire loop from the carriage to the arm, the big curl in P1–P3.
      pointIn(carriage, arm, 0.08, -0.045, 0.02, b); lp[0].set(0.05, 0.07, EZ + 0.07); lp[4].copy(b); const side = b.x < -0.05 ? -1 : 1; lp[1].set(0.13 * side, 0.13, -0.1); lp[2].set(0.2 * side, 0.05, -0.05); lp[3].copy(b).lerp(lp[2], 0.5); lp[3].y -= 0.03;
      for (const q of loom) q.parts.forEach((w, i) => { lc.getPoint(i / 9, a); lc.getPoint((i + 1) / 9, e2); a.z -= q.j * 0.012; e2.z -= q.j * 0.012; w.set(a, e2); });
      const g = gripRate(s); for (const w of pinch) spin(w.g, w.s * g, s.dt);
      // Stays down until the arm has carried the CORAL clear of it.
      deploy = drop(deploy, p.handoff || (p.coral && phi > 2.2) ? 1 : p.coral || p.ball ? 0 : intakeDeployTarget(s), s.dt);
      intake.rotation.z = Math.PI / 2 + RI + deploy * Math.PI / 2;
      const run = s.enabled && ((s.intaking && deploy > 0.6) || !!p.handoff) ? 26 : 0; spin(front, run, s.dt); spin(kick, run, s.dt);
      swing = approach(swing, s.climb <= 0.02 ? Math.PI - RI : s.climb > 0.6 ? 0.55 : -0.25, 4, s.dt); climb.rotation.z = swing;
      db.update(s);
    },
  };
});
