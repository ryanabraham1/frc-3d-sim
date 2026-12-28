import * as THREE from 'three';
import { approach, bar, box, decal, drivebase, ledStrip, link, mat, passThroughTarget, pivot, placeParked, pointIn, registerRobotModel, spin, tube, type ModelKit } from '@engine/robot/models';
import { armJoint, liftJoint } from '@engine/robot/scoringReadiness';
import { BLACK, RUBBER, STEEL, bearingBlock, beltLoop, bolts, boxTube, curve, cyl, drum, energyChain, flexWheel, frame, gear, gripRate, kraken, limelight, sensor, sheet, starWheel, trussBar, type V3 } from './teamPartKit';

/**
 * 2056 OP Robotics — LIGHTNING (2025).
 *
 * Sources: [B] OPR25 Technical Binder; [P1] its cover (robot seen from its left); [P2] TBA photo 1K3GIQD (front right,
 * CORAL in the cradle); [P3] binder p4 (scoring L4, seen from the right) and p12 (front).
 *  - Archetype: two-stage continuous elevator ahead of the middle, one rigid swinging gripper arm with no wrist: the
 *    CORAL lies square to the arm, so the arm angle sets the CORAL angle. No turret. [B p2, p13, p15]
 *  - Scoring end: front. Floor intake: back, CORAL runs through the straightenator under the elevator into a printed
 *    cradle where it points fore-and-aft, and the arm hanging straight down takes it. [B p7–11, P2]
 *  - Colours: raw aluminium everywhere, blue compliant / star wheels, black printed parts and star rollers, clear
 *    polycarbonate intake, white sponsor panels on the front corners, blue-white LEDs on the knee braces. [P1–P3]
 *  - 32 × 28 in frame, 20 in intake, 3 in gripper wheels, two X60 on the elevator, X44 on arm, gripper, pivot. [B p5–15]
 *  - ALGAE: pinched between the same four gripper wheels, half its depth past them [B p13, V 0:19]. Off the floor it is
 *    taken over the front bumper with the arm down and forward and the CORAL intake stowed [V 0:19–0:23, 0:33]; it is
 *    carried with the elevator low and the arm close to straight up, and tipped forward only at the NET [V 0:35–0:40].
 *    PROCESSOR pose: arm down over the bumper like the floor pickup [EST].
 *  - The intake is a pass-through: it stays down while a CORAL runs through it, the straightenator turns the CORAL
 *    fore-and-aft and it stops in the cradle [B p7–11, I 1:15–3:20]. It stows once the CORAL has left it and the driver
 *    lets go of the intake button (the real one stows itself on a beam break, B p7).
 *  - While the claw carries ALGAE a CORAL waits in the cradle ("hybrid cycles") [I 10:50].
 *    [V] match video youtu.be/Onfu0zSoAlg (Daly F2), [I] Behind the Bumpers interview youtu.be/qcZ93ukPebg.
 *  - Capacity: one CORAL (one more waits in the cradle while the gripper carries ALGAE).
 *  - Climber: pocketed arm with printed horns on the robot's left, rope winch. [B p17, P1]
 *  - [EST]: positions scaled from P1 against the bumper, intake linkage lengths, climber motion.
 */
registerRobotModel('lightning-2056', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, v = k.visual;
  const alu = mat(0xc9ced4, { metal: 0.6, rough: 0.34 }), black = BLACK(), steel = STEEL(), blue = mat(0x1f45dd, { rough: 0.6 }), white = mat(0xf4f4f2, { rough: 0.6 });
  const poly = mat(0xe3ebf0, { opacity: 0.3, metal: 0.05, rough: 0.1 }), print = mat(0x212326, { rough: 0.8 }), bronze = mat(0xb5813e, { metal: 0.6, rough: 0.35 }), wire = mat(0x101113, { rough: 0.8 });
  const db = drivebase(k, { tube: alu, motorRing: 0x26282c }), deck = db.deckY;

  // ── fixed elevator frame: 2×2 uprights with triangular pockets [B p15] ──
  const ex = 0.08, ez = 0.2, top = H - 0.012, z1 = 0.157, z2 = 0.124;
  for (const s of [-1, 1] as const) {
    boxTube(v, [ex, deck - 0.02, s * ez], [ex, top, s * ez], [1, 0, 0], 0.0508, 0.0508, alu, { pocket: true, all: true });
    box(v, 0.12, 0.05, 0.05, alu, ex - 0.02, deck, s * ez);
    // Knee brace down to the front corner with its LED strip, sheet-metal corner brace at the foot.
    const a: V3 = [ex + 0.034, 0.635, s * (ez + 0.034)], b: V3 = [L / 2 - 0.065, bt + 0.085, s * (W / 2 - 0.085)];
    boxTube(v, a, b, [0, 0, 1], 0.03, 0.018, alu); ledStrip(v, [a[0] + 0.035, a[1] - 0.04, a[2]], [b[0] - 0.015, b[1] + 0.055, b[2]], 0x8fa6ff);
    sheet(v, [[ex - 0.02, 0.58], [ex + 0.07, 0.575], [ex + 0.05, 0.665], [ex - 0.02, 0.665]], 0.005, alu, s * (ez + 0.028)); bolts(v, [[ex, 0.6], [ex, 0.645], [ex + 0.045, 0.6]], s * (ez + 0.032));
    sheet(v, [[L / 2 - 0.02, deck], [L / 2 - 0.13, deck], [L / 2 - 0.085, bt + 0.11], [L / 2 - 0.045, bt + 0.11]], 0.004, alu, s * (W / 2 - 0.07), [[[L / 2 - 0.045, deck + 0.02], [L / 2 - 0.1, deck + 0.02], [L / 2 - 0.067, bt + 0.05]]]);
    sheet(v, [[ex - 0.14, deck], [ex - 0.02, deck], [ex - 0.02, deck + 0.16], [ex - 0.05, deck + 0.16]], 0.004, alu, s * (ez + 0.02), [[[ex - 0.11, deck + 0.015], [ex - 0.035, deck + 0.015], [ex - 0.035, deck + 0.1]]]);
    limelight(v, [ex + 0.055, 0.46, s * (ez + 0.05)], s * -0.12, -0.12); box(v, 0.05, 0.02, 0.05, black, ex + 0.02, 0.46, s * (ez + 0.03));
    for (const y of [0.2, 0.32, 0.8]) box(v, 0.006, 0.016, 0.02, black, ex - 0.028, y, s * ez); // cable clips
    beltLoop(v, [ex - 0.012, deck + 0.05, s * (ez - 0.033)], [ex - 0.012, top - 0.05, s * (ez - 0.033)], 0.013, 0.013, 0.012);
    bolts(v, [[ex - 0.014, top - 0.02], [ex + 0.014, top - 0.02], [ex - 0.014, top - 0.045], [ex + 0.014, top - 0.045]], s * (ez + 0.026));
    kraken(v, [ex - 0.05, deck + 0.045, s * 0.055], 'z', s);
  }
  // Billet U plate across the top, chamfered, with its own pockets [P2, P3].
  const uTop = frame(v, [ex, top + 0.004, 0], [0, 0, 1], [1, 0, 0]);
  sheet(uTop, [[-0.232, -0.028], [0.232, -0.028], [0.232, 0.028], [0.195, 0.034], [0.15, 0.012], [-0.15, 0.012], [-0.195, 0.034], [-0.232, 0.028]], 0.0095, alu, 0, [-0.12, -0.07, -0.02, 0.03, 0.08].map((x) => [[x, -0.02], [x + 0.036, -0.02], [x + 0.018, 0.004]] as [number, number][]));
  trussBar(v, [ex - 0.03, top - 0.026, -ez], [ex - 0.03, top - 0.026, ez], [0, 1, 0], 0.045, 0.006, alu, { rail: 0.007, web: 0.007, cells: 9 });
  boxTube(v, [ex - 0.03, deck + 0.078, -ez], [ex - 0.03, deck + 0.078, ez], [0, 1, 0], 0.03, 0.02, alu, { holes: 0.008 });
  box(v, 0.09, 0.05, 0.075, black, ex + 0.0, top - 0.04, 0.06); // radio under the U plate
  // ── stage 1 and carriage ──
  const stage = new THREE.Group(); v.add(stage);
  for (const s of [-1, 1] as const) {
    boxTube(stage, [ex, deck + 0.04, s * z1], [ex, top - 0.012, s * z1], [1, 0, 0], 0.0508, 0.0254, alu, { pocket: s < 0 });
    if (s > 0) for (const x of [-0.012, 0.012]) box(stage, 0.003, top - deck - 0.1, 0.0262, black, ex + x, (top + deck) / 2, z1);
    bearingBlock(stage, [ex, deck + 0.08, s * (z1 + 0.018)], s); bearingBlock(stage, [ex, top - 0.045, s * (z1 - 0.016)], s === 1 ? -1 : 1);
    beltLoop(stage, [ex + 0.01, deck + 0.1, s * (z1 - 0.017)], [ex + 0.01, top - 0.06, s * (z1 - 0.017)], 0.011, 0.011, 0.009);
    sheet(stage, [[ex - 0.025, top - 0.09], [ex + 0.025, top - 0.09], [ex + 0.025, top - 0.012], [ex - 0.025, top - 0.012]], 0.005, alu, s * (z1 - 0.012), [], [[ex, top - 0.05, 0.012]]);
  }
  boxTube(stage, [ex - 0.012, deck + 0.055, -z1], [ex - 0.012, deck + 0.055, z1], [0, 1, 0], 0.0254, 0.0254, alu, { holes: 0.006 });
  trussBar(stage, [ex - 0.027, top - 0.032, -z1], [ex - 0.027, top - 0.032, z1], [0, 1, 0], 0.036, 0.005, alu, { rail: 0.006, web: 0.006, cells: 8 });
  const AX = 0.19, dx = ex - AX, carriage = new THREE.Group(); v.add(carriage); carriage.position.x = AX; // origin on the arm pivot
  for (const s of [-1, 1] as const) {
    sheet(carriage, [[dx - 0.026, 0.0], [-0.03, 0.05], [0.02, 0.028], [0.026, -0.012], [-0.012, -0.12], [-0.05, -0.23], [dx - 0.026, -0.235]], 0.0095, alu, s * z2,
      [[[dx - 0.012, -0.012], [-0.04, 0.024], [-0.045, -0.03]], [[dx - 0.012, -0.03], [-0.052, -0.045], [dx - 0.012, -0.11]], [[-0.032, -0.03], [-0.008, -0.045], [-0.03, -0.11]], [[-0.045, -0.055], [-0.04, -0.115], [dx, -0.125]], [[dx - 0.012, -0.14], [-0.035, -0.13], [-0.06, -0.215], [dx - 0.012, -0.22]]], [[0, 0, 0.0095]]);
    bearingBlock(carriage, [dx, -0.02, s * (z2 + 0.01)], s); bearingBlock(carriage, [dx, -0.2, s * (z2 + 0.01)], s);
  }
  for (const [x, y] of [[dx, -0.215], [-0.055, -0.19], [dx, -0.05]]) boxTube(carriage, [x, y, -z2], [x, y, z2], [0, 1, 0], 0.025, 0.02, alu);
  cyl(carriage, 0.0095, 0.275, black, [0, 0, 0], 'z', 14); cyl(carriage, 0.008, 0.26, black, [-0.028, -0.13, 0], 'z', 12);
  // Arm gearbox: X44 low in the carriage, chain up to the big pocketed sprocket on the arm.
  kraken(carriage, [-0.05, -0.155, 0.01], 'z', 1, true); gear(carriage, [-0.04, -0.12, 0.066], 0.03, 0.008, steel); gear(carriage, [-0.056, -0.17, 0.066], 0.018, 0.008, steel);
  sheet(carriage, [[-0.09, -0.2], [-0.02, -0.2], [-0.01, -0.1], [-0.05, -0.08], [-0.09, -0.12]], 0.005, alu, 0.056, [], [[-0.04, -0.12, 0.011]]);
  beltLoop(carriage, [0, 0, 0.086], [-0.04, -0.12, 0.086], 0.066, 0.014, 0.007, black, 0.004);
  const chain = energyChain(v, { fixed: [ex - 0.065, top - 0.06, -0.085], len: 0.96, gap: 0.062, w: 0.03, t: 0.017, along: 'z' });
  bar(v, [ex - 0.03, top - 0.05, -0.085], [ex - 0.065, top - 0.05, -0.085], 0.025, black); bar(carriage, [dx - 0.02, -0.05, -0.023], [dx - 0.07, -0.05, -0.023], 0.02, black);

  // ── gripper arm: riveted formed sheet metal, wide at the pivot, tapering to the Y [B p13, P2] ──
  const arm = pivot(carriage, 0, 0), SEAT = 0.48, ALG = 0.665, TE = 0.29;
  const half = (x: number): number => 0.076 - 0.05 * THREE.MathUtils.clamp((x - 0.02) / (TE - 0.02), 0, 1);
  const face: [number, number][] = [[-0.03, -0.05], [0.0, -0.076], [TE, -0.026], [TE + 0.03, -0.02], [TE + 0.03, 0.02], [TE, 0.026], [0.0, 0.076], [-0.03, 0.05]];
  const tri: [number, number][][] = [[[-0.018, -0.042], [0.0, -0.062], [0.045, -0.05], [-0.015, -0.01]], [[-0.018, 0.042], [-0.015, 0.01], [0.045, 0.05], [0.0, 0.062]], [[0.0, 0], [0.05, -0.036], [0.05, 0.036]]];
  for (let i = 0; i < 4; i++) { const x0 = 0.062 + i * 0.057, x1 = x0 + 0.045, h0 = half(x0) - 0.011, h1 = half(x1) - 0.011; tri.push([[x0, -h0], [x1, -h1], [x1, h1 * 0.2], [x0 + 0.006, -h0 * 0.35]], [[x0, h0], [x0 + 0.003, -h0 * 0.1], [x1 - 0.004, h1 * 0.5], [x1, h1]]); }
  for (const y of [-0.024, 0.024]) sheet(frame(arm, [0, y, 0], [1, 0, 0], [0, 0, -1]), face, 0.002, alu, 0, tri);
  for (const s of [-1, 1]) {
    trussBar(arm, [0, 0, s * 0.0755], [TE + 0.02, 0, s * 0.022], [0, 1, 0], 0.048, 0.002, alu, { rail: 0.007, web: 0.006, cells: 9 });
    for (let i = 0; i < 9; i++) for (const y of [-0.0255, 0.0255]) { const x = 0.005 + i * 0.034; cyl(arm, 0.003, 0.002, steel, [x, y, s * (half(x) - 0.006)], 'y', 6); }
  }
  cyl(arm, 0.014, 0.17, bronze, [0, 0, 0], 'z', 16); gear(arm, [0, 0, 0.09], 0.07, 0.006, steel, { teeth: 44, pockets: 6, bore: 0.012 });
  kraken(arm, [0.13, 0.055, 0], 'y', -1, true); beltLoop(frame(arm, [0, 0, 0], [1, 0, 0], [0, 0, -1]), [0.13, 0, 0.0], [TE + 0.03, 0, 0.0], 0.012, 0.018, 0.008);
  // Y: combination gears at the throat, printed arms to the wheel shafts, arched polycarbonate guards.
  for (const y of [-0.028, 0.028]) {
    const f = frame(arm, [0, y, 0], [1, 0, 0], [0, 0, -1]);
    sheet(f, [[TE - 0.005, -0.03], [TE + 0.035, -0.045], [TE + 0.05, -0.03], [TE + 0.05, 0.03], [TE + 0.035, 0.045], [TE - 0.005, 0.03]], 0.004, alu, 0, [], [[TE + 0.02, 0, 0.012]]);
    for (const s of [-1, 1]) sheet(f, ([[TE + 0.015, 0.02], [TE + 0.045, 0.016], [0.385, 0.062], [0.44, 0.088], [0.485, 0.086], [0.492, 0.1], [0.48, 0.112], [0.43, 0.112], [0.36, 0.088], [TE + 0.018, 0.045]] as [number, number][]).map(([x, z]) => [x, z * s] as [number, number]), 0.005, black, 0, [[[0.34, 0.056 * s], [0.38, 0.076 * s], [0.42, 0.092 * s], [0.375, 0.084 * s]]], [[SEAT - 0.005, 0.094 * s, 0.006]]);
    const arc = (o: number): V3[] => [-1, -0.6, 0, 0.6, 1].map((t) => [0.43 - 0.075 * t * t * (1 + o * 4) - o * 0.6 + 0.0, 0, 0]).map(([x], i) => [x - 0.05, y * (1.35 + o * 6), [-0.115, -0.08, 0, 0.08, 0.115][i] * (1 - o * 2)] as V3);
    curve(arm, arc(0), 0.0028, poly); curve(arm, arc(0.05), 0.0028, steel);
    const guard = frame(arm, [0, y * 1.5, 0], [1, 0, 0], [0, 0, -1]);
    for (const s of [-1, 1]) sheet(guard, ([[TE, 0.01], [0.36, 0.02], [0.41, 0.055], [0.45, 0.115], [0.47, 0.135], [0.41, 0.135], [0.34, 0.1], [TE, 0.05]] as [number, number][]).map(([x, z]) => [x, z * s] as [number, number]), 0.0025, poly, 0, [[[0.32, 0.035 * s], [0.36, 0.045 * s], [0.35, 0.085 * s], [0.32, 0.065 * s]], [[0.375, 0.055 * s], [0.4, 0.075 * s], [0.42, 0.118 * s], [0.37, 0.095 * s]]]);
  }
  const pinch: { g: THREE.Group; s: number }[] = [];
  for (const s of [-1, 1]) {
    gear(frame(arm, [TE + 0.065, 0, 0.033 * s], [1, 0, 0], [0, 0, -1]), [0, 0, s * 0.006], 0.032, 0.009, black, { teeth: 34, pockets: 6 });
    beltLoop(frame(arm, [0, 0.0, 0], [1, 0, 0], [0, 0, -1]), [TE + 0.065, -0.033 * s, -s * 0.01], [SEAT - 0.005, -0.094 * s, -s * 0.01], 0.014, 0.014, 0.009);
    cyl(arm, 0.007, 0.15, steel, [SEAT - 0.005, 0, 0.094 * s], 'y', 12); cyl(arm, 0.018, 0.075, black, [SEAT - 0.005, 0, 0.094 * s], 'y', 14);
    for (const y of [-0.058, 0.058]) { const f = frame(arm, [SEAT - 0.005, y, 0.094 * s], [1, 0, 0], [0, 0, -1]), g = pivot(f, 0, 0); flexWheel(g, [0, 0, 0], 0.0381, 0.028, blue, black, 8); pinch.push({ g, s }); }
  }
  sensor(arm, [TE + 0.05, 0.0, 0]); curve(arm, [[-0.02, 0.03, -0.05], [0.05, 0.045, -0.04], [0.11, 0.06, -0.01]], 0.005, wire);
  const held = pivot(arm, SEAT, 0), algaeHeld = pivot(arm, ALG, 0);
  const loom = [0, 1, 2, 3, 4, 5].map(() => link(carriage, 0.0055, wire));

  // ── printed cradle under the hanging gripper [B p11, P2] ──
  const cy = 0.252;
  const trough = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.31, 20, 1, true, Math.PI * 0.05, Math.PI * 0.9), mat(0x212326, { rough: 0.8 })); (trough.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  trough.rotation.set(0, 0, Math.PI / 2); trough.rotation.order = 'XYZ'; const tg = new THREE.Group(); tg.position.set(AX + 0.005, cy, 0); tg.add(trough); v.add(tg); trough.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)));
  for (const s of [-1, 1]) {
    for (const x of [-0.125, 0.12]) sheet(v, [[AX + x - 0.03, cy - 0.045], [AX + x + 0.035, cy - 0.045], [AX + x + 0.035, cy + 0.045], [AX + x + 0.015, cy + 0.065], [AX + x - 0.015, cy + 0.065], [AX + x - 0.03, cy + 0.03]].map(([px, y]) => [px, x < 0 ? Math.min(y, cy + 0.012) : y] as [number, number]), 0.006, print, s * 0.068);
    trussBar(v, [AX - 0.12, deck + 0.045, s * 0.035], [AX + 0.12, deck + 0.045, s * 0.035], [0, 1, 0], 0.085, 0.006, print, { rail: 0.008, web: 0.008, cells: 4 });
    for (const x of [-0.11, 0.0, 0.11]) box(v, 0.045, 0.008, 0.055, print, AX + x, deck + 0.006, s * 0.055);
    sensor(v, [AX + 0.12, cy - 0.01, s * 0.085]);
  }
  sheet(frame(v, [AX + 0.158, cy, 0], [0, 0, 1], [0, 1, 0]), [[-0.05, -0.07], [0.05, -0.07], [0.06, -0.035], [-0.06, -0.035]], 0.006, print);

  // ── straightenator: blue wheels on vertical axles over clear plates [B p9] ──
  const sy = cy - 0.062, wheelsV: { g: THREE.Group; s: number }[] = [];
  sheet(frame(v, [-0.33, sy, 0], [1, 0, 0], [0, 0, -1]), [[0, -0.27], [0.14, -0.25], [0.2, -0.17], [0.37, -0.14], [0.37, 0.14], [0.2, 0.17], [0.14, 0.25], [0, 0.27]], 0.006, poly, 0, [[[0.02, -0.2], [0.1, -0.2], [0.1, -0.12], [0.02, -0.12]], [[0.02, 0.2], [0.02, 0.12], [0.1, 0.12], [0.1, 0.2]]]);
  for (const x of [-0.31, 0.02]) for (const s of [-1, 1]) boxTube(v, [x, deck, s * 0.13], [x, sy, s * 0.13], [1, 0, 0], 0.03, 0.012, alu);
  const vp: [number, number][] = [[-0.265, 0.2], [-0.175, 0.17], [-0.085, 0.125], [0.0, 0.105]];
  for (const s of [-1, 1] as const) {
    vp.forEach(([x, z], i) => {
      const f = frame(v, [x, cy, s * z], [1, 0, 0], [0, 0, -1]), g = pivot(f, 0, 0);
      if (i === 0) for (const h of [-0.03, 0.005, 0.04]) flexWheel(g, [0, 0, h], 0.04, 0.032, blue, blue, 6); else if (i === 1) starWheel(g, [0, 0, 0], 0.06, 0.024, blue, black, 10); else flexWheel(g, [0, 0, 0], 0.042, 0.026, blue, black, 8);
      cyl(f, 0.006, 0.15, steel, [0, 0, 0.012], 'z', 8); cyl(f, 0.014, 0.05, black, [0, 0, -0.038], 'z', 12); cyl(f, 0.02, 0.016, black, [0, 0, 0.066], 'z', 14); cyl(f, 0.012, 0.006, steel, [0, 0, 0.082], 'z', 12);
      wheelsV.push({ g, s });
      if (i) { const [px, pz] = vp[i - 1]; beltLoop(frame(v, [px, cy + 0.066, s * pz], [1, 0, 0], [0, 0, -1]), [0, 0, 0], [x - px, -s * (z - pz), 0], 0.018, 0.018, 0.009); trussBar(v, [px, cy + 0.08, s * pz], [x, cy + 0.08, s * z], [0, 0, 1], 0.03, 0.004, poly, { solid: true }); }
    });
    kraken(v, [-0.2, cy + 0.0, s * 0.255], 'y', 1, true); for (const [x, z] of [[-0.3, 0.24], [-0.13, 0.17], [-0.04, 0.155]]) cyl(v, 0.005, cy + 0.08 - sy, steel, [x, (cy + 0.08 + sy) / 2, s * z], 'y', 6);
  }

  // ── floor intake ──
  const IX = -0.3, IY = 0.33, iz = 0.292, iw = Math.min(c.intake.width, 2 * iz - 0.07);
  for (const s of [-1, 1] as const) for (const o of [0, 0.03]) {
    // Pivot stands: thin pocketed plates 1 in apart carrying the pivot gearbox.
    sheet(v, [[-0.385, deck], [-0.355, 0.28], [-0.33, 0.355], [-0.285, 0.37], [-0.235, 0.345], [-0.17, 0.25], [-0.13, deck + 0.02], [-0.13, deck]], 0.0048, alu, s * (iz + o),
      [[[-0.365, deck + 0.02], [-0.3, deck + 0.02], [-0.345, 0.2]], [[-0.285, deck + 0.02], [-0.225, deck + 0.02], [-0.26, 0.17]], [[-0.21, deck + 0.02], [-0.15, deck + 0.02], [-0.18, 0.2]], [[-0.335, 0.215], [-0.295, deck + 0.04], [-0.27, 0.18], [-0.325, 0.27]], [[-0.245, 0.185], [-0.215, deck + 0.04], [-0.195, 0.215], [-0.23, 0.27]], [[-0.31, 0.285], [-0.262, 0.2], [-0.24, 0.28], [-0.285, 0.305]]], [[IX, IY, 0.0125]]);
  }
  for (const s of [-1, 1] as const) {
    for (const [x, y] of [[-0.35, 0.3], [-0.24, 0.33], [-0.17, 0.24], [-0.14, 0.12], [-0.37, 0.12]]) cyl(v, 0.0055, 0.03, black, [x, y, s * (iz + 0.015)], 'z', 8);
    gear(v, [-0.235, 0.24, s * (iz + 0.015)], 0.034, 0.008, steel); gear(v, [-0.275, 0.2, s * (iz + 0.015)], 0.018, 0.008, steel);
    beltLoop(v, [IX, IY, s * (iz + 0.042)], [-0.235, 0.24, s * (iz + 0.042)], 0.042, 0.014, 0.007, black, 0.004); gear(v, [IX, IY, s * (iz + 0.042)], 0.043, 0.006, steel, { teeth: 36, pockets: 6, bore: 0.012 });
  }
  for (const s of [-1, 1]) cyl(v, 0.008, 0.09, steel, [-0.235, 0.24, s * (iz - 0.02)], 'z', 12); kraken(v, [-0.275, 0.2, iz - 0.045], 'z', 1, true); kraken(v, [-0.21, 0.31, -(iz - 0.05)], 'z', -1);
  const intake = pivot(v, IX, IY), pz = iz - 0.016, hw = iw / 2;
  for (const s of [-1, 1] as const) {
    const z = s * pz;
    sheet(intake, [[-0.045, -0.03], [0.05, -0.1], [0.2, -0.155], [0.3, -0.15], [0.46, -0.115], [0.475, -0.06], [0.44, -0.035], [0.35, 0.02], [0.385, 0.06], [0.38, 0.105], [0.33, 0.11], [0.2, 0.065], [0.05, 0.05], [-0.03, 0.035]], 0.0064, poly, z, [[[0.14, -0.05], [0.24, -0.07], [0.28, -0.02], [0.18, 0.02]]]);
    sheet(intake, [[-0.035, -0.03], [0.05, -0.05], [0.16, -0.02], [0.17, 0.02], [0.05, 0.035], [-0.03, 0.03]], 0.0048, alu, z + s * 0.006, [[[0.035, -0.032], [0.09, -0.03], [0.04, 0.02]], [[0.105, -0.02], [0.145, -0.008], [0.145, 0.012], [0.065, 0.02]]], [[0, 0, 0.0125]]);
    for (const [x, y] of [[0.2, -0.11], [0.43, -0.075], [0.35, 0.075]]) { sheet(intake, [0, 1, 2, 3, 4, 5].map((i) => [x + Math.cos(i * 1.047) * 0.027, y + Math.sin(i * 1.047) * 0.027] as [number, number]), 0.004, alu, z + s * 0.005, [], [[x, y, 0.0095]]); bolts(intake, [0, 1, 2].map((i) => [x + Math.cos(i * 2.094 + 0.52) * 0.019, y + Math.sin(i * 2.094 + 0.52) * 0.019] as [number, number]), z + s * 0.008, 0.0032); }
    beltLoop(intake, [0, 0, z + s * 0.014], [0.2, -0.11, z + s * 0.014], 0.016, 0.016, 0.009); beltLoop(intake, [0.2, -0.11, z + s * 0.024], [0.43, -0.075, z + s * 0.024], 0.014, 0.016, 0.009); beltLoop(intake, [0.2, -0.11, z + s * 0.014], [0.35, 0.075, z + s * 0.014], 0.014, 0.016, 0.009);
  }
  const shaft = drum(intake, [0, 0, 0], 0.014, 2 * pz, blue, black), mid = drum(intake, [0.2, -0.11, 0], 0.019, iw, blue, black), front = drum(intake, [0.43, -0.075, 0], 0.019, iw, RUBBER(), black), kicker = drum(intake, [0.35, 0.075, 0], 0.024, iw, blue, black);
  for (const z of [-0.05, 0, 0.05]) starWheel(shaft, [0, 0, z], 0.048, 0.016, blue, black, 8);
  for (let i = 0; i < 9; i++) { const z = (i - 4) * (iw - 0.04) / 8; starWheel(mid, [0, 0, z], 0.052, 0.018, blue, blue, 8).rotation.z = i * 0.39; starWheel(front, [0, 0, z], 0.052, 0.018, RUBBER(), black, 8).rotation.z = i * 0.39; cyl(kicker, 0.028, 0.034, blue, [0, 0, z], 'z', 18); }
  tube(intake, [0.09, -0.06, -hw], [0.09, -0.06, hw], 0.0065, black); tube(intake, [0.3, -0.135, -hw], [0.3, -0.135, hw], 0.0065, steel);
  box(intake, 0.08, 0.003, iw + 0.02, poly, 0.208, 0.046, 0).rotation.z = -0.643; // ramp: lies over the bumper when deployed
  sensor(intake, [0.27, -0.02, hw - 0.005]);
  const tip = pivot(intake, 0.4995, -0.034); // where a CORAL on the carpet meets the front rollers

  // ── sponsor panels round the front corners [P1–P3] ──
  const logo = (g: THREE.Group, t: string, x: number, y: number, w: number, h: number, color = '#141414', o: { background?: string; round?: boolean; font?: string } = {}): void => { decal(g, t, { w, h, x, y, z: 0.0032, color, ...o }); };
  for (const s of [-1, 1] as const) {
    const f = frame(v, [L / 2 - 0.008, bt + 0.002, s * 0.232], [0, 0, -1], [-0.12, 1, 0]), o = s; // local +x = robot left
    sheet(f, ([[-0.118, 0], [0.118, 0], [0.04, 0.115], [-0.085, 0.115]] as [number, number][]).map(([x, y]) => [x * o, y] as [number, number]), 0.0045, white);
    if (s > 0) { logo(f, 'gm', -0.055, 0.042, 0.05, 0.05, '#1d56d8', { font: 'bold 120px Arial, sans-serif' }); for (const [x, y, w, h] of [[-0.055, 0.069, 0.054, 0.003], [-0.055, 0.015, 0.054, 0.003], [-0.0815, 0.042, 0.003, 0.054], [-0.0285, 0.042, 0.003, 0.054]]) box(f, w, h, 0.0008, mat(0x1d56d8), x, y, 0.003); logo(f, 'M', 0.02, 0.066, 0.046, 0.046, '#ffffff', { background: '#111111', round: true, font: 'bold 150px Arial, sans-serif' }); } else {
      gear(f, [-0.02, 0.07, 0.0028], 0.027, 0.001, mat(0x1d56d8), { teeth: 14, pockets: 0, bore: 0.02 }); logo(f, 'WCP', -0.02, 0.07, 0.032, 0.014, '#1d56d8'); logo(f, 'BIRLA CARBON', 0.055, 0.034, 0.05, 0.038, '#ffe9c8', { background: '#c22a1c' }); }
    const g = frame(v, [0.225, bt + 0.002, s * (W / 2 - 0.006)], [s, 0, 0], [0, 1, -s * 0.12]);
    sheet(g, ([[-0.17, 0], [0.17, 0], [0.13, 0.12], [-0.115, 0.12]] as [number, number][]).map(([x, y]) => [x * s, y] as [number, number]), 0.0045, white);
    if (s > 0) { logo(g, 'SDS', -0.055, 0.072, 0.05, 0.05); logo(g, 'Bartek.', 0.05, 0.088, 0.1, 0.034); logo(g, 'BARLOW', 0.06, 0.046, 0.12, 0.032, '#141414', { font: 'italic 900 60px Arial Black, Arial, sans-serif' }); logo(g, 'LIGHTNING', -0.1, 0.02, 0.07, 0.016, '#7a1f1f'); }
    else { logo(g, 'RR', -0.07, 0.084, 0.04, 0.036, '#141414', { font: 'bold 110px Georgia, serif' }); logo(g, '♛', -0.02, 0.084, 0.034, 0.036, '#c2461d'); logo(g, '✿', 0.028, 0.084, 0.034, 0.036, '#a9bf3a'); logo(g, 'TMA', 0.08, 0.084, 0.05, 0.03, '#5b1a3a'); logo(g, 'Westbrook', -0.062, 0.034, 0.1, 0.028, '#3b5f4a'); logo(g, 'HWDSB', 0.062, 0.034, 0.09, 0.026, '#1c3fae'); }
    boxTube(v, [L / 2 - 0.03, bt + 0.06, s * (W / 2 - 0.04)], [L / 2 - 0.03, bt + 0.06, s * 0.17], [0, 1, 0], 0.012, 0.012, alu); tube(v, [0.12, bt + 0.05, s * (ez + 0.02)], [0.12, bt + 0.05, s * (W / 2 - 0.014)], 0.005, steel);
  }
  box(v, 0.17, 0.075, 0.18, mat(0x26282c), -0.1, deck + 0.02, 0); box(v, 0.12, 0.03, 0.1, mat(0xa3201f), 0.0, deck + 0.02, 0.27); box(v, 0.14, 0.03, 0.12, mat(0x2c2f34), 0.0, deck + 0.02, -0.27);

  // ── climber on the left side: lattice stand off the upright, pocketed arm, printed horns [B p17, P1] ──
  const CZ = -(ez + 0.075), CX = -0.02, CY = 0.46;
  for (const z of [CZ + 0.028, CZ - 0.028]) for (const [a, b] of [[[ex - 0.02, 0.47], [CX, CY]], [[CX, CY], [CX - 0.05, 0.3]], [[CX - 0.05, 0.3], [CX + 0.01, deck]], [[ex - 0.02, 0.3], [CX - 0.05, 0.3]], [[ex - 0.02, 0.47], [CX - 0.05, 0.3]], [[ex - 0.02, 0.3], [CX + 0.01, deck]], [[ex - 0.02, 0.47], [ex - 0.02, deck]]] as [number, number][][]) bar(v, [a[0], a[1], z], [b[0], b[1], z], 0.009, alu);
  for (const y of [0.3, 0.45]) bar(v, [ex - 0.02, y, -ez - 0.02], [ex - 0.02, y, CZ - 0.03], 0.014, alu);
  tube(v, [CX - 0.05, CY, CZ], [CX + 0.05, CY, CZ], 0.0095, steel); kraken(v, [CX + 0.02, 0.2, CZ], 'x', -1, true); cyl(v, 0.0095, 0.04, steel, [CX - 0.04, 0.24, CZ], 'x', 12);
  const climb = pivot(v, CX, CY, CZ);
  for (const z of [-0.02, 0.02]) sheet(climb, [[-0.022, -0.02], [0.026, -0.02], [0.03, 0.12], [0.026, 0.27], [-0.02, 0.27], [-0.026, 0.12]], 0.0032, alu, z, [[[-0.012, 0.0], [0.016, 0.0], [0.0, 0.045]], [[-0.014, 0.06], [0.0, 0.055], [-0.014, 0.105]], [[0.016, 0.02], [0.02, 0.09], [0.004, 0.055]], [[-0.012, 0.13], [0.018, 0.13], [0.0, 0.18]], [[-0.012, 0.2], [0.014, 0.2], [0.0, 0.25]]]);
  box(climb, 0.004, 0.29, 0.038, alu, 0.0275, 0.125, 0);
  sheet(climb, [[-0.02, 0.25], [0.03, 0.25], [0.022, 0.42], [0.004, 0.42]], 0.036, print); // tall printed guide
  for (const [y, len] of [[0.05, 0.13], [0.21, 0.09]]) { cyl(climb, 0.0155, len, y < 0.1 ? steel : print, [-0.02 - len / 2, y, 0], 'x', 14); cyl(climb, 0.021, 0.022, print, [-0.036, y, 0], 'x', 14); curve(climb, [[-0.02 - len, y, 0], [-0.06 - len, y + 0.004, 0], [-0.1 - len, y - 0.022, 0]], 0.0145, print, 8); cyl(climb, 0.0145, 0.03, print, [-0.112 - len, y - 0.032, 0], 'x', 10, 0.004); }
  const rope = link(v, 0.0018, mat(0xeef0ea)), tubing = link(v, 0.005, mat(0xc99a5b, { rough: 0.7 }));

  const REST = SEAT + cy - 0.002, YMAX = 1.83, LOW = 0.61, DIP = 0.5, CLEAR = REST + 0.22;
  let yc = REST, phi = -Math.PI / 2, deploy = 0, swing = 0;
  const lift = liftJoint(), joint = armJoint(), a = new THREE.Vector3(), b = new THREE.Vector3(), e2 = new THREE.Vector3(), lp = [0, 1, 2, 3].map(() => new THREE.Vector3()), loomC = new THREE.CatmullRomCurve3(lp);
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [0, -1, 0], algaeAnchor: algaeHeld, algaeGripScale: [0.96, 0.96, 0.96], handoffStyle: 'conveyor',
    intakeAnchor: tip,
    flow: { handoff: () => [new THREE.Vector3(-0.72, 0.0575, 0), new THREE.Vector3(-0.665, 0.0575, 0), new THREE.Vector3(-0.603, 0.112, 0), new THREE.Vector3(-0.555, 0.18, 0), new THREE.Vector3(-0.49, 0.226, 0), new THREE.Vector3(-0.42, 0.236, 0), new THREE.Vector3(-0.3, cy - 0.006, 0), new THREE.Vector3(AX, cy - 0.002, 0)], handoffAxis: [1, 0, 0], bufferAt: 0.7 },
    lightAt: [ex + 0.01, 0.8, -(ez + 0.045)],
    update(s) {
      const p = s.place ?? { height: 0.45, forward: 0.3, level: 1 }, down = -Math.PI / 2;
      let goal: number, py: number;
      if (p.handoff || (placeParked(p) && !p.algae)) {
        // Home: the arm hangs over the cradle, clear of a CORAL running in, and drops on it at the end of the transfer.
        goal = down;
        const wait = p.handoff ? 1 - Math.min(1, p.handoff / 0.75) : s.enabled && s.intaking && !p.coral ? 1 : 0;
        py = REST + 0.1 * wait;
      } else if (placeParked(p)) { goal = 1.4; py = Math.max(0.74, 0.64 - ALG * Math.sin(phi)); } else if (p.reach === 'floor') {
        goal = Math.asin((0.206 - LOW) / ALG); py = LOW; // wheels round a ball lying against the front bumper
      } else {
        // No wrist: the reach fixes the arm angle, raised for the REEF and NET, dropped for the trough and the PROCESSOR.
        const r = p.algae ? ALG : SEAT, th = Math.acos(THREE.MathUtils.clamp((p.forward - AX) / r, 0, 1));
        goal = p.reach === 'proc' || (p.algae && p.height - r * Math.sin(th) < LOW) ? -th : !p.algae && p.level === 1 ? -Math.max(0.15, th) : th;
        py = p.height - r * Math.sin(goal);
        const low = p.algae ? LOW : DIP; if (py < low) { py = low; goal = Math.asin(THREE.MathUtils.clamp((p.height - py) / r, -1, 1)); }
        if (py > YMAX) { py = YMAX; goal = Math.asin(THREE.MathUtils.clamp((p.height - py) / r, -1, 1)); }
      }
      // In or out of the cradle straight up and down: the arm only swings with the gripper lifted clear of it.
      if (goal > down + 0.05 && phi < -0.95) { py = Math.max(py, CLEAR); if (yc < CLEAR - 0.04) goal = Math.min(phi, down + 0.02); }
      if (goal <= down + 0.05 && phi > down + 0.08) py = Math.max(py, CLEAR);
      yc = lift(yc, py, s.dt); phi = joint(phi, goal, s.dt);
      stage.position.y = THREE.MathUtils.clamp((yc - REST) * 0.62, 0, 0.7);
      carriage.position.y = yc; arm.rotation.z = phi; chain.set(yc - 0.05);
      pointIn(carriage, arm, 0.09, 0.05, -0.02, b); lp[0].set(dx - 0.03, -0.05, -0.03); lp[1].set(dx - 0.03, 0.06, -0.05); lp[2].copy(b).multiplyScalar(0.4); lp[2].y += 0.075; lp[2].z = -0.05; lp[3].copy(b);
      loom.forEach((q, i) => q.set(loomC.getPoint(i / 6, a), loomC.getPoint((i + 1) / 6, e2)));
      const g = gripRate(s); for (const w of pinch) spin(w.g, w.s * g, s.dt);
      deploy = approach(deploy, passThroughTarget(s), 7, s.dt);
      intake.rotation.z = 1.25 + deploy * (Math.PI + 0.643 - 1.25);
      const run = s.enabled && deploy > 0.6 ? 26 : 0;
      spin(front, run, s.dt); spin(mid, run, s.dt); spin(shaft, run, s.dt); spin(kicker, -run, s.dt);
      const feed = s.enabled && ((s.intaking && !p.algaeMode) || !!p.handoff) ? 22 : 0; for (const w of wheelsV) spin(w.g, w.s * feed, s.dt);
      swing = approach(swing, s.climb <= 0.02 ? 0 : s.climb > 0.6 ? -1.35 : -0.75, 4, s.dt); climb.rotation.x = swing;
      rope.set(a.set(CX - 0.04, 0.24, CZ), pointIn(v, climb, -0.02, 0.17, 0, b)); tubing.set(a.set(ex - 0.03, 0.32, CZ), pointIn(v, climb, 0.02, 0.1, 0, b));
      db.update(s);
    },
  };
});
