import * as THREE from 'three';
import { approach, bar, box, drivebase, intakeDeployTarget, link, mat, pivot, placeParked, pointIn, registerRobotModel, spin, tube, type ModelKit } from '@engine/robot/models';
import { armJoint, deployJoint, liftJoint } from '@engine/robot/scoringReadiness';
import { BLACK, RUBBER, STEEL, bearingBlock, beltLoop, bolts, boxTube, curve, cyl, energyChain, flexWheel, frame, gear, gripRate, kraken, moduleCover, sheet, trussBar, type V3 } from './teamPartKit';
import { INTAKE_FOLD, fiddlerIntake } from './fiddlerIntake971';

/**
 * 971 Spartan Robotics — THE FIDDLER (2025).
 *
 * Sources: [P1–P3] three studio photos (TBA fkQPLw0 claw up, rXJXBSg claw on the floor, zeLCq2v holding CORAL), all
 * looking at the robot's front; [B] FRC 971 2025 Technical Documentation pages 6–17.
 *  - Archetype: two-stage cascade elevator standing at the robot's right, a carriage that reaches sideways on spacer
 *    tubes to a big polycarbonate gear, a 360° arm on the centreline and a wrist with a V-shaped claw. No turret, no
 *    hopper. [B p6, p8–13]
 *  - Collecting end: the front. The claw took CORAL off the carpet there [P2] until the regionals were over; at the
 *    Championship a slapdown floor intake on that end feeds it into the claw [B p16, match video: fiddlerIntake971.ts].
 *    The arm swings through to score off either end. Capacity: one piece.
 *  - Colours: silver aluminium with rows of holes, orange 3 in compliant wheels stacked in pairs, smoky clear claw
 *    plates, red lift cord, black cable chain with red / yellow wires, two orange printed camera housings. [P1–P3]
 *  - 110T 10DP arm gear, 1 in spacer tubes, 171T wrist belt, two X60 on the elevator with #35 chain. [B p8–10]
 *  - Climber: post at the front left corner, pivoting plates with wheels that latch the CAGE. [B p14–15, P1]
 *  - Frame 29 in [B p7 "29in parallel distance", taken as the frame side].
 *  - ALGAE sits against the outer wheels of the V, over the claw; carry pose straight up like the CORAL one [EST, no photo
 *    with ALGAE]. The clear wedge in the claw goes inside the CORAL.
 *  - [EST]: arm and claw lengths (scaled from P1 against the bumper), pivot heights, folded climber pose (the photos show
 *    it out), where the claw waits behind the floor intake.
 */
registerRobotModel('fiddler-971', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, v = k.visual;
  const alu = mat(0xc4cbd2, { metal: 0.62, rough: 0.33 }), aluB = mat(0xaebfce, { metal: 0.6, rough: 0.32 }), black = BLACK(), steel = STEEL(), rubber = RUBBER();
  const orange = mat(0xff5630, { rough: 0.55 }), cam = mat(0xf39a1f, { rough: 0.6 }), smoke = mat(0xa3abb2, { opacity: 0.5, metal: 0.05, rough: 0.14 }), clear = mat(0xdfe6ea, { opacity: 0.45, rough: 0.12 });
  const red = mat(0xd2202c, { rough: 0.6 }), yellow = mat(0xe8c22c, { rough: 0.6 }), print = mat(0x242629, { rough: 0.75 }), tape = mat(0x1555c0, { rough: 0.8 }), green = mat(0x2f8f52, { rough: 0.7 });
  const db = drivebase(k, { tube: alu, motorRing: 0x26282c }), deck = db.deckY;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) moduleCover(v, sx * (L / 2 - 0.075), deck + 0.07, sz * (W / 2 - 0.075), print);

  // ── elevator at the right: the stages run in the fore-and-aft plane, the carriage reaches toward the middle ──
  const EZ = 0.245, top = H - 0.03, X = [0.142, 0.104, 0.066];
  for (const s of [-1, 1] as const) {
    const x = s * X[0];
    boxTube(v, [x, deck - 0.02, EZ], [x, top, EZ], [1, 0, 0], 0.036, 0.0508, alu, { holes: 0.0118 });
    for (let i = 0; i < 20; i++) for (const z of [-0.013, 0.013]) cyl(v, 0.0028, 0.0368, black, [x, 0.2 + i * 0.04, EZ + z], 'x', 6); // two rows of small holes on the end faces
    // Rolled bracket feet with a second pair of holes, zip-tied looms at the bottom.
    sheet(v, [[x - 0.075, deck - 0.01], [x + 0.075, deck - 0.01], [x + 0.03, deck + 0.17], [x - 0.03, deck + 0.17]], 0.005, alu, EZ + 0.029, [[[x - 0.045, deck + 0.02], [x - 0.012, deck + 0.02], [x - 0.02, deck + 0.09]], [[x + 0.012, deck + 0.02], [x + 0.045, deck + 0.02], [x + 0.02, deck + 0.09]]]);
    trussBar(v, [x + s * 0.02, deck + 0.02, EZ - 0.08], [x + s * 0.02, deck + 0.02, EZ + 0.07], [0, 1, 0], 0.075, 0.005, alu, { rail: 0.01, web: 0.009, cells: 2 });
    // 3/4 in side and end supports [B p8]: the bright tube leaning out to the frame in P1.
    tube(v, [x + s * 0.016, 0.47, EZ + 0.015], [s * (L / 2 - 0.05), deck, EZ + 0.04], 0.0095, alu); cyl(v, 0.013, 0.02, black, [s * (L / 2 - 0.05), deck + 0.008, EZ + 0.04], 'y', 10);
    box(v, 0.05, 0.02, 0.05, alu, x + s * 0.01, 0.475, EZ);
    // Top block: idler wheel for the cord, three holes on the flange.
    box(v, 0.034, 0.03, 0.056, alu, x, top + 0.012, EZ); cyl(v, 0.021, 0.016, black, [x, top + 0.012, EZ + 0.045], 'z', 18); cyl(v, 0.007, 0.05, steel, [x, top + 0.012, EZ + 0.035], 'z', 8);
    for (const z of [-0.014, 0, 0.014]) cyl(v, 0.0042, 0.036, black, [x, top + 0.014, EZ + z], 'x', 8);
    tube(v, [x, top + 0.01, EZ + 0.065], [x, deck + 0.1, EZ + 0.065], 0.0021, red);
    kraken(v, [s * 0.05, deck + 0.045, EZ + 0.045], 'x', s === 1 ? -1 : 1);
  }
  for (const y of [top - 0.02, 0.62]) trussBar(v, [-X[0], y, EZ + 0.03], [X[0], y, EZ + 0.03], [0, 1, 0], 0.05, 0.005, alu, { rail: 0.008, web: 0.008, cells: 5 });
  sheet(v, [[-0.05, deck + 0.02], [0.05, deck + 0.02], [0.06, deck + 0.09], [-0.06, deck + 0.09]], 0.006, alu, EZ - 0.0, [], [[-0.02, deck + 0.055, 0.014], [0.025, deck + 0.055, 0.02]]); gear(v, [0.025, deck + 0.055, EZ + 0.008], 0.04, 0.008, steel); gear(v, [-0.03, deck + 0.055, EZ + 0.008], 0.016, 0.008, steel);
  const stages = [1, 2].map((i) => {
    const g = new THREE.Group(); g.name = i === 1 ? 'fiddler-middle-stage' : 'fiddler-moving-stage'; v.add(g);
    for (const s of [-1, 1] as const) {
      const x = s * X[i];
      // Big round holes in the edge that shows from the front, small ones in the face.
      boxTube(g, [x, deck + 0.02 + i * 0.012, EZ], [x, top - 0.005, EZ], [1, 0, 0], 0.034, 0.046, i === 1 ? aluB : alu, { holes: 0.0125 });
      box(g, 0.03, 0.02, 0.05, alu, x, top + 0.004 + i * 0.004, EZ);
      const bx = s * (X[i] + 0.02); box(g, 0.012, 0.05, 0.052, alu, bx, deck + 0.07, EZ); for (const z of [-0.03, 0.03]) { cyl(g, 0.0115, 0.012, black, [bx, deck + 0.08, EZ + z], 'x', 12); cyl(g, 0.004, 0.03, steel, [bx, deck + 0.08, EZ + z], 'x', 6); }
      if (i === 1) beltLoop(frame(g, [x + s * 0.0, 0, EZ + 0.03], [0, 1, 0], [1, 0, 0]), [deck + 0.1, 0, 0], [top - 0.05, 0, 0], 0.009, 0.009, 0.006, black, 0.003);
    }
    for (const y of [deck + 0.04 + i * 0.03, top - 0.03 - i * 0.02]) trussBar(g, [-X[i], y, EZ + 0.022], [X[i], y, EZ + 0.022], [0, 1, 0], 0.035, 0.005, alu, { rail: 0.007, web: 0.007, cells: 4 });
    return g;
  });
  const moving = stages[1];
  // Standoff bracket on the front upright's top: camera cable guide with two spacer tubes [P1].
  for (const y of [0.0, 0.035]) tube(v, [X[0] + 0.0, top - 0.075 + y, EZ + 0.03], [X[0], top - 0.075 + y, EZ + 0.09], 0.0065, alu);
  box(v, 0.035, 0.065, 0.02, black, X[0], top - 0.058, EZ + 0.098); box(v, 0.05, 0.075, 0.004, alu, X[0], top - 0.058, EZ + 0.028);

  // ── carriage (origin on the arm pivot, moving-stage child) ──
  const carriage = new THREE.Group(); carriage.name = 'fiddler-carriage'; moving.add(carriage);
  const GZ = 0.088, AZ = 0.052;
  for (const s of [-1, 1] as const) { boxTube(carriage, [s * 0.032, -0.08, EZ], [s * 0.032, 0.17, EZ], [0, 0, 1], 0.045, 0.0254, alu, { holes: 0.004 }); for (const y of [-0.06, 0.15]) bearingBlock(carriage, [s * 0.04, y, EZ - 0.03], -1, alu); }
  const cage: [number, number][] = [[-0.068, -0.075], [0.068, -0.075], [0.078, 0.0], [0.05, 0.115], [-0.05, 0.115], [-0.078, 0.0]];
  for (const z of [EZ - 0.04, GZ + 0.022]) sheet(carriage, cage, 0.0063, alu, z, [[[-0.04, 0.055], [0.04, 0.055], [0.03, 0.098], [-0.03, 0.098]], [[0.035, -0.06], [0.058, -0.045], [0.06, 0.0], [0.04, -0.02]], [[-0.035, -0.06], [-0.04, -0.02], [-0.06, 0.0], [-0.058, -0.045]]], [[0, 0, 0.032]]);
  for (const [x, y] of [[-0.052, -0.058], [0.052, -0.058], [0.062, 0.005], [-0.062, 0.005], [-0.04, 0.1], [0.04, 0.1]]) { cyl(carriage, 0.0127, EZ - 0.04 - GZ - 0.022, alu, [x, y, (EZ - 0.04 + GZ + 0.022) / 2], 'z', 16); cyl(carriage, 0.0065, EZ - GZ - 0.045, black, [x, y, (EZ - 0.04 + GZ + 0.022) / 2], 'z', 6); }
  cyl(carriage, 0.031, 0.17, steel, [0, 0, 0.13], 'z', 24); kraken(carriage, [0.0, 0.078, 0.155], 'z', -1); gear(carriage, [0.0, 0.078, GZ + 0.01], 0.013, 0.014, steel, { teeth: 14, pockets: 0 });
  gear(carriage, [-0.045, 0.05, GZ + 0.034], 0.034, 0.008, steel); cyl(carriage, 0.012, 0.03, print, [0.05, -0.02, EZ - 0.055], 'z', 14); // pot / mag encoder drive
  box(carriage, 0.06, 0.004, 0.13, clear, 0.0, -0.085, 0.165);

  // ── arm: 2×1.5 perforated tube bolted to the 110T gear ──
  const arm = pivot(carriage, 0, 0), LA = 0.49, shiftZ = AZ;
  gear(arm, [0, 0, GZ], 0.125, 0.0125, mat(0xb8bfc5, { opacity: 0.8, metal: 0.1, rough: 0.25 }), { teeth: 110, pockets: 6, bore: 0.03 });
  for (const z of [GZ - 0.011, AZ - 0.028]) sheet(arm, [[-0.045, -0.052], [0.03, -0.052], [0.165, -0.022], [0.165, 0.022], [0.03, 0.052], [-0.045, 0.052]], 0.0048, alu, z, [], [[0, 0, 0.022]]);
  bolts(arm, [[-0.03, 0.035], [-0.03, -0.035], [0.02, 0.038], [0.02, -0.038], [0.09, 0.02], [0.09, -0.02], [0.14, 0.012], [0.14, -0.012]], AZ - 0.032, 0.0045);
  boxTube(arm, [-0.02, 0, shiftZ], [LA - 0.035, 0, shiftZ], [0, 1, 0], 0.05, 0.038, alu); for (const y of [-0.013, 0.013]) for (let i = 0; i < 22; i++) { cyl(arm, 0.0032, 0.0395, black, [0.06 + i * 0.0165, y, shiftZ], 'z', 6); }
  for (let i = 0; i < 15; i++) cyl(arm, 0.0045, 0.0512, black, [0.09 + i * 0.022, 0, shiftZ], 'y', 8);
  box(arm, 0.02, 0.0515, 0.0395, tape, LA - 0.05, 0, shiftZ);
  // Wrist drive: X44 on standoffs near the pivot, 15 mm belt outside the tube up to the dead axle.
  const WZ = AZ - 0.045;
  kraken(arm, [0.12, 0.0, AZ + 0.06], 'z', -1, true); sheet(arm, [[0.075, -0.034], [0.175, -0.034], [0.19, 0.0], [0.175, 0.034], [0.075, 0.034]], 0.005, alu, WZ - 0.018, [[[0.09, -0.02], [0.11, -0.02], [0.1, 0.02]]], [[0.14, 0, 0.012]]);
  for (const [x, y] of [[0.085, 0.024], [0.085, -0.024], [0.17, 0.024], [0.17, -0.024]]) cyl(arm, 0.006, 0.045, alu, [x, y, WZ + 0.004], 'z', 10);
  beltLoop(arm, [0.14, 0, WZ], [LA, 0, WZ], 0.017, 0.034, 0.015, rubber, 0.003); cyl(arm, 0.034, 0.016, print, [LA, 0, WZ], 'z', 22); cyl(arm, 0.013, 0.02, black, [0.3, -0.034, WZ], 'z', 14);
  for (const s of [-1, 1]) sheet(arm, [[LA - 0.07, -0.024], [LA, -0.02], [LA + 0.018, 0], [LA, 0.02], [LA - 0.07, 0.024]], 0.0045, alu, AZ + s * 0.0215, [], [[LA, 0, 0.008]]);
  cyl(arm, 0.008, 0.15, steel, [LA, 0, 0.01], 'z', 12);

  // ── claw: +x out of the V, plates in the x–z plane, wheels stacked above and below each other [P3] ──
  const claw = pivot(arm, LA, 0), plate = (y: number): THREE.Group => frame(claw, [0, y, 0], [1, 0, 0], [0, 0, -1]); // local y = robot −z
  const P: [number, number][] = [[0.088, 0.086], [0.172, 0.089], [0.302, 0.145]], pinch: { g: THREE.Group; s: number }[] = [];
  const body: [number, number][] = [[-0.045, 0.045], [-0.045, 0.1], [0.0, 0.112], [0.045, 0.132], [0.085, 0.115], [0.105, 0.095], [0.085, 0.066], [0.055, 0.052], [0.05, -0.052], [0.085, -0.066], [0.105, -0.095], [0.085, -0.115], [0.045, -0.132], [0.0, -0.112], [-0.045, -0.1], [-0.045, -0.045], [0.012, -0.045], [0.012, 0.045]];
  for (const y of [-0.047, 0.047]) {
    const f = plate(y); sheet(f, body, 0.0048, smoke, 0, [], [[0.03, 0.1, 0.012], [0.03, -0.1, 0.012]]);
    for (const s of [-1, 1]) {
      sheet(f, ([[0.07, 0.07], [0.09, 0.066], [0.17, 0.069], [0.205, 0.08], [0.32, 0.131], [0.318, 0.16], [0.29, 0.162], [0.18, 0.11], [0.09, 0.106], [0.068, 0.1]] as [number, number][]).map(([x, z]) => [x, z * s] as [number, number]), 0.0048, smoke, 0, [], [[0.13, 0.087 * s, 0.006]]);
      for (const [x, z] of P) { cyl(claw, 0.0135, 0.004, steel, [x, y + Math.sign(y) * 0.004, -z * s], 'y', 14); for (const d of [-0.018, 0.018]) cyl(claw, 0.0045, 0.006, black, [x + d, y + Math.sign(y) * 0.005, -z * s], 'y', 6); }
      for (const [x, z] of [[-0.03, 0.07], [0.03, 0.1], [0.05, 0.075], [0.235, 0.115]]) cyl(claw, 0.0048, 0.006, black, [x, y + Math.sign(y) * 0.004, -z * s], 'y', 6);
      sheet(f, ([[-0.05, 0.05], [0.005, 0.05], [0.005, 0.085], [-0.05, 0.085]] as [number, number][]).map(([x, z]) => [x, z * s] as [number, number]), 0.004, print, -Math.sign(y) * 0.005, [], [[-0.02, 0.067 * s, 0.009]]);
    }
  }
  for (const s of [-1, 1]) {
    P.forEach(([x, z], i) => {
      cyl(claw, 0.007, 0.105, steel, [x, 0, -z * s], 'y', 10); cyl(claw, 0.017, 0.03, print, [x, 0, -z * s], 'y', 16);
      for (const y of [-0.0275, 0.0275]) { const g = pivot(plate(y), x, z * s); flexWheel(g, [0, 0, 0], 0.0381, 0.026, orange, orange, 9); pinch.push({ g, s }); }
      const [px, pz] = i ? P[i - 1] : [0.03, 0.1]; beltLoop(plate(0), [px, pz * s, 0], [x, z * s, 0], 0.015, 0.015, 0.009);
    });
    for (const [x, z] of [[-0.03, 0.07], [0.05, 0.12], [0.235, 0.115]]) cyl(claw, 0.005, 0.09, alu, [x, 0, -z * s], 'y', 8);
    gear(plate(0.0), [0.03, 0.1 * s, 0], 0.03, 0.012, print, { teeth: 30, pockets: 0 }); cyl(claw, 0.014, 0.1, s > 0 ? red : print, [0.03, 0, -0.1 * s], 'y', 16);
    box(claw, 0.05, 0.085, 0.012, alu, -0.02, 0, s * 0.051);
  }
  kraken(claw, [-0.01, -0.025, 0.098], 'y', 1); beltLoop(plate(0.03), [0.035, -0.09, 0], [0.035, 0.09, 0], 0.012, 0.012, 0.009);
  sheet(claw, [[0.03, -0.022], [0.06, -0.022], [0.165, -0.004], [0.165, 0.004], [0.06, 0.022], [0.03, 0.022]], 0.006, clear); // CORAL spike: goes inside the tube [P1, P3]
  const SEAT = 0.2, ALG = 0.49, /* against the outer wheels of the V */ held = pivot(claw, SEAT, 0), algaeHeld = pivot(claw, ALG, 0);
  curve(claw, [[-0.03, -0.05, 0.1], [-0.075, -0.045, 0.085], [-0.085, 0.0, 0.06], [-0.05, 0.03, 0.07], [-0.02, 0.02, 0.095]], 0.0055, red); curve(claw, [[-0.03, -0.045, 0.09], [-0.09, -0.03, 0.075], [-0.07, 0.03, 0.055], [-0.03, 0.02, 0.085]], 0.0055, black);
  const loom = [red, black].map((m, j) => ({ j, parts: Array.from({ length: 6 }, () => link(arm, 0.005, m)) }));

  // ── cable chain with its red / yellow wires, hanging beside the column ──
  const co = { fixed: [-0.175, 0.985, 0.172] as V3, len: 1.14, gap: 0.066, w: 0.042, t: 0.02 };
  const chains = [energyChain(v, { ...co, fill: 0.5 }), energyChain(v, { ...co, w: 0.03, t: 0.014, fill: 1.25, m: red }), energyChain(v, { ...co, w: 0.012, t: 0.017, fill: 1.25, m: yellow })];
  bar(v, [-X[0], 0.985, EZ - 0.01], [-0.17, 0.985, 0.172], 0.018, black); box(v, 0.003, 0.75, 0.07, clear, -0.19, 0.56, 0.18); bar(v, [-X[0], 0.25, EZ - 0.02], [-0.19, 0.25, 0.18], 0.012, black);
  bar(carriage, [-0.06, 0.09, 0.18], [-0.109, 0.09, 0.172], 0.02, alu);

  // ── cameras: two orange printed housings in a folded silver bracket off the front upright [P1, B p17] ──
  const cx = X[0] + 0.045, cz = EZ + 0.052;
  for (const x of [cx - 0.03, cx + 0.05]) sheet(frame(v, [x, 0.44, cz], [0, 0, 1], [0, 1, 0]), [[-0.06, 0.115], [0.055, 0.115], [0.055, 0.0], [0.07, -0.1], [-0.075, -0.1], [-0.06, 0.0]], 0.0035, alu, 0, [[[-0.048, 0.1], [0.02, 0.1], [-0.048, 0.04]], [[0.042, 0.1], [0.042, 0.02], [-0.035, 0.02]], [[-0.048, 0.005], [0.042, 0.005], [0.055, -0.086], [0.03, -0.088], [0.0, -0.03], [-0.03, -0.088], [-0.058, -0.086]]]);
  for (const [y, z] of [[0.55, 0.048], [0.55, -0.05], [0.345, 0.055], [0.345, -0.06]]) tube(v, [cx - 0.035, y, cz + z], [cx + 0.055, y, cz + z], 0.0045, steel);
  box(v, 0.05, 0.03, 0.05, alu, X[0] + 0.02, 0.45, EZ + 0.02);
  for (const [y, rz, ry] of [[0.505, 0.25, 0.75], [0.405, -0.1, 0]] as const) {
    const g = new THREE.Group(); g.position.set(cx + 0.012, y, cz); g.rotation.set(0, ry, rz, 'YXZ'); v.add(g);
    box(g, 0.05, 0.062, 0.062, cam); box(g, 0.03, 0.05, 0.05, black, -0.035, 0, 0); box(g, 0.012, 0.052, 0.052, black, 0.022, 0, 0); box(g, 0.006, 0.066, 0.066, cam, 0.027, 0, 0); box(g, 0.004, 0.05, 0.05, black, 0.0295, 0, 0); cyl(g, 0.018, 0.02, mat(0x2a2d33, { rough: 0.3 }), [0.034, 0, 0], 'x', 18); cyl(g, 0.011, 0.003, mat(0x3a4c66, { metal: 0.6, rough: 0.1 }), [0.0452, 0, 0], 'x', 16);
    if (ry) box(g, 0.045, 0.028, 0.0635, tape, -0.012, 0, 0);
  }

  // ── climber at the front left corner ──
  const KX = L / 2 - 0.12, KZ = -(W / 2 - 0.04);
  for (const s of [-1, 1]) { boxTube(v, [KX + s * 0.055, deck - 0.01, KZ + 0.012], [KX + s * 0.055, 0.265, KZ + 0.012], [1, 0, 0], 0.05, 0.0254, alu, { holes: 0.008 }); sheet(frame(v, [KX + s * 0.083, deck, KZ + 0.012], [0, 0, 1], [0, 1, 0]), [[-0.025, 0.0], [0.16, 0.0], [0.03, 0.17], [-0.025, 0.2]], 0.004, alu, 0, [[[0.0, 0.02], [0.1, 0.02], [0.0, 0.13]]]); }
  cyl(v, 0.0095, 0.17, black, [KX, 0.25, KZ + 0.012], 'x', 14); for (const s of [-1, 1]) cyl(v, 0.024, 0.09, print, [KX + s * 0.055, deck + 0.035, KZ + 0.11], 'x', 16);
  const post = pivot(v, KX, 0.25, KZ + 0.012); // rotation.x: 0 = leaning out as photographed
  for (const s of [-1, 1]) {
    const f = frame(post, [s * 0.036, 0, 0], [0, 0, -1], [0, 1, 0]); // local +x = outboard
    sheet(f, [[-0.012, -0.012], [0.012, -0.014], [0.075, -0.035], [0.092, -0.02], [0.05, 0.05], [0.032, 0.14], [0.0, 0.15], [-0.018, 0.13]], 0.006, alu, 0, [[[0.018, 0.0], [0.06, -0.016], [0.034, 0.04]], [[0.0, 0.03], [0.022, 0.06], [0.012, 0.115], [-0.004, 0.115]]], [[0, 0, 0.006]]);
    sheet(f, [[-0.022, 0.13], [0.02, 0.1], [0.05, 0.125], [0.2, 0.125], [0.2, 0.15], [0.04, 0.16], [-0.01, 0.16]], 0.005, alu, 0.008);
  }
  cyl(post, 0.013, 0.09, black, [0, 0.14, 0], 'x', 16); cyl(post, 0.012, 0.085, print, [0, -0.02, -0.082], 'x', 14);
  const claws = [-1, 1].map((s) => { const g = pivot(frame(post, [s * 0.043, 0.138, -0.175], [1, 0, 0], [0, 0, -1]), 0, 0); flexWheel(g, [0, 0, 0], 0.0381, 0.022, red, black, 8); return { g, s }; });
  for (const y of [0.121, 0.156]) for (const s of [-1, 1]) sheet(frame(post, [0, y, 0], [1, 0, 0], [0, 0, -1]), ([[0.008, 0.0], [0.05, 0.0], [0.062, 0.12], [0.052, 0.22], [0.02, 0.245], [0.03, 0.19], [0.012, 0.13]] as [number, number][]).map(([x, z]) => [x * s, z] as [number, number]), 0.004, y > 0.13 ? clear : alu, 0, [[[s * 0.02, 0.02], [s * 0.042, 0.02], [s * 0.048, 0.09], [s * 0.025, 0.09]]]);
  const tie = [-1, 1].map((s) => ({ s, l: link(v, 0.0022, black) }));

  const intake = fiddlerIntake(v, deck, L), drop = deployJoint('fiddler-971', 7);

  // Belly pan: battery, boards, looms.
  box(v, 0.18, 0.075, 0.17, mat(0x26282c), -0.17, deck + 0.02, -0.03); box(v, 0.15, 0.012, 0.1, green, 0.1, deck + 0.012, -0.1); box(v, 0.1, 0.03, 0.1, print, 0.25, deck + 0.02, 0.0); box(v, 0.09, 0.03, 0.12, mat(0x2c2f34), -0.05, deck + 0.02, -0.25); box(v, 0.05, 0.022, 0.05, red, 0.12, deck + 0.02, -0.03);
  const wires: [V3[], THREE.Material][] = [
    [[[-0.17, deck + 0.055, 0.03], [-0.05, deck + 0.08, 0.08], [0.06, deck + 0.05, 0.05], [0.12, deck + 0.03, -0.03]], red], [[[-0.17, deck + 0.055, -0.06], [-0.04, deck + 0.075, -0.09], [0.08, deck + 0.04, -0.06]], black],
    [[[X[0] - 0.03, 0.28, EZ - 0.045], [0.2, 0.2, 0.18], [0.24, deck + 0.05, 0.08], [0.25, deck + 0.035, 0.0]], black], [[[X[0] - 0.02, 0.3, EZ - 0.045], [0.23, 0.19, 0.2], [0.29, deck + 0.05, 0.12], [0.2, deck + 0.02, -0.08]], black],
    [[[0.05, deck + 0.04, EZ - 0.02], [0.08, deck + 0.09, 0.15], [0.12, deck + 0.05, 0.06], [0.12, deck + 0.02, -0.06]], yellow], [[[0.25, deck + 0.035, 0.02], [0.3, deck + 0.06, -0.08], [0.24, deck + 0.04, -0.19], [KX, deck + 0.05, KZ + 0.12]], black], [[[0.12, deck + 0.03, -0.12], [0.2, deck + 0.06, -0.17], [0.28, deck + 0.05, -0.21]], red]];
  for (const [p, m] of wires) curve(v, p, 0.0055, m);

  const REST = 0.222, YMAX = 1.86;
  let yc = REST, phi = Math.PI / 2, pitch = Math.PI / 2, swing = 1.42, fold = 1;
  const lift = liftJoint('fiddler-971'), shoulder = armJoint('fiddler-971'), wrist = armJoint('fiddler-971', 'wrist'), a = new THREE.Vector3(), b = new THREE.Vector3(), e2 = new THREE.Vector3(), lp = [0, 1, 2, 3].map(() => new THREE.Vector3()), lc = new THREE.CatmullRomCurve3(lp);
  /** Claw pitch closest to `want` for which arm and elevator reach the piece `r` out of the wrist (front of the robot). */
  const reach = (x: number, y: number, r: number, want: number): { p: number; f: number; y: number } => {
    let out = { p: want, f: 0, y: REST }, cost = Infinity;
    for (let i = -32; i <= 32; i++) for (const e of [-1, 1]) {
      const p = want + i * 0.05, dx = x - r * Math.cos(p), wy = y - r * Math.sin(p), miss = Math.max(0, Math.abs(dx) - LA), h = Math.sqrt(Math.max(0, LA * LA - dx * dx)), py = wy - e * h;
      const q = Math.abs(i) * 0.05 + 30 * miss + 30 * Math.max(0, py - YMAX) + 30 * Math.max(0, REST - py) + (e < 0 ? 0.35 : 0);
      if (q < cost) { cost = q; out = { p, f: Math.atan2(e * h, dx), y: THREE.MathUtils.clamp(py, REST, YMAX) }; }
    }
    return out;
  };
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [1, 0, 0], coralBore: true, handoffStyle: 'direct', algaeAnchor: algaeHeld, algaeGripScale: [0.96, 0.96, 0.96], intakeAnchor: intake.tip,
    lightAt: [-X[0], 0.7, EZ - 0.03],
    update(s) {
      const p = s.place ?? { height: 0.45, forward: 0.3, level: 1 }, parked = placeParked(p);
      const collecting = !!p.handoff || (s.enabled && s.intaking && parked && !p.ball && !p.coral);
      let g = { p: Math.PI / 2, f: Math.PI / 2, y: REST }; // arm and claw straight up, as photographed
      if (collecting) g = reach(0.38, 0.31, SEAT, -0.35); // behind the intake's rollers, which push the CORAL onto it
      else if (!parked) {
        g = p.algae ? reach(p.forward, p.height, ALG, p.height > 1.9 ? 1.15 : 0) : reach(p.forward, p.height, SEAT, p.level === 4 ? -1.35 : p.level === 1 ? -0.2 : -0.61);
        if ((p.side ?? 0) === 2) { g.p = Math.PI - g.p; g.f = Math.PI - g.f; } // over the top to the back
      }
      yc = lift(yc, g.y, s.dt); phi = shoulder(phi, g.f, s.dt);
      // Down to the PROCESSOR with the ball still over the wrist, so the reach stays short of the wall; then the claw turns out.
      pitch = wrist(pitch, p.reach === 'proc' && s.dt > 0 && Math.abs(phi - g.f) > 0.5 ? Math.PI / 2 : g.p, s.dt);
      const e = Math.max(0, yc - REST);
      stages[0].position.y = e / 3; stages[1].position.y = (2 * e) / 3; carriage.position.y = yc - (2 * e) / 3;
      arm.rotation.z = phi; claw.rotation.z = pitch - phi;
      for (const q of chains) q.set(yc + 0.09);
      pointIn(arm, claw, -0.05, -0.02, 0.085, b); lp[0].set(0.2, -0.03, AZ + 0.03); lp[1].set(0.34, -0.035, AZ + 0.035); lp[3].copy(b); lp[2].copy(lp[1]).lerp(b, 0.55); lp[2].z += 0.045;
      for (const q of loom) q.parts.forEach((w, i) => { lc.getPoint(i / 6, a); lc.getPoint((i + 1) / 6, e2); a.y += q.j * 0.011; e2.y += q.j * 0.011; w.set(a, e2); });
      // Out for collecting, until the claw has lifted the CORAL clear; lying over the bumper while the arm is low in front (it does so at the REEF); else folded.
      const wx = LA * Math.cos(phi), wy = yc + LA * Math.sin(phi), out = Math.max(wx, wx + 0.36 * Math.cos(pitch)) > 0.14, low = out && (parked || Math.min(wy, wy + 0.3 * Math.sin(pitch)) < 0.8);
      fold = drop(fold, parked && !p.ball && (p.coral ? low : intakeDeployTarget(s)) ? 0 : low ? 0.45 : 1, s.dt); intake.set(fold * INTAKE_FOLD);
      intake.run(s.enabled && s.intaking && fold < 0.4 ? 24 : 0, s.dt);
      const r = gripRate(s); for (const w of pinch) spin(w.g, w.s * r, s.dt);
      // Folded upright inside the frame until the climb; out over the bumper to latch, then levered down.
      swing = approach(swing, s.climb <= 0.02 ? 1.42 : s.climb > 0.6 ? 0 : 0.5, 4, s.dt); post.rotation.x = swing;
      for (const w of claws) spin(w.g, s.climb > 0.5 ? w.s * 14 : 0, s.dt);
      for (const t of tie) t.l.set(a.set(KX + t.s * 0.045, deck + 0.05, KZ + 0.13), pointIn(v, post, t.s * 0.03, 0.14, 0.0, b));
      db.update(s);
    },
  };
});
