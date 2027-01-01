import * as THREE from 'three';
import { approach, bar, placeParked, box, decal, drivebase, intakeDeployTarget, link, mat, pivot, pointIn, registerRobotModel, spin, tube, type ModelKit } from '@engine/robot/models';
import { armJoint, liftJoint, troughTip } from '@engine/robot/scoringReadiness';
import { BLACK, RUBBER, STEEL, bearingBlock, beltLoop, bolts, boxTube, curve, cyl, drum, energyChain, flexWheel, frame, gear, gripRate, kraken, limelight, moduleCover, sensor, sheet, trussBar, type V3 } from './teamPartKit';
import { transferFold } from './transferVisual';

/**
 * 1323 MadTown Robotics — 2025 robot.
 *
 * Sources: [B] 2025 Technical Binder (14 pages); [P1] TBA photo mwbRN8l (field, seen from the front right); [P2] the
 * Championship photo (seen from the back).
 *  - Archetype: four-stage continuous elevator on a pivoting shoulder (A-frame), two-axis differential wrist, one tool
 *    for CORAL and ALGAE. No turret. [B p2, p6, p10–13]
 *  - Collecting end: back. CORAL roller intake and ALGAE roller arm share one shaft at the back corners; the CORAL
 *    intake folds up and hands off straight into the tool. [B p7–9, P2]
 *  - L1: the CORAL stays in the intake, which stands just outside the bumper and rolls it into the trough (youtu.be/Kdzjr_WtiFU
 *    4:00); its angle is [EST]. A CORAL already in the tool goes in from the tool.
 *  - Scoring: front, or back over the intakes (team posts, CD 500435).
 *  - Colours: blue anodized perforated tubes (A-frame, elevator, climber plates); everything else black; tan aluminium
 *    gears; light-gray 2 in flex wheels on the CORAL roller; white sponsor print. [P1, P2]
 *  - Frame 28 × 28 in [B p4]. Rest pose: elevator laid back over the intakes, tool upright, CORAL fore-and-aft. [P1, P2]
 *  - Elevator: stages side by side in width, black billet cross bars and hard-stop links, 18 mm belts, an energy chain
 *    each side; carriage with an X60 and two X44, chain to the differential. [B p10–12]
 *  - Tool: two curved arms with a 3 in flex wheel above and below each, small rollers in the throat. [B p13]
 *  - Climber: two 3/4 in tubes on the elevator's upper face, sprung slider with two 3 in flex wheels, pulled down by
 *    folding the elevator. [B p14]
 *  - Capacity: one piece in the tool.
 *  - ALGAE [V = Behind the Bumpers interview, youtu.be/Kdzjr_WtiFU 2:45-3:20]: off the floor at the back, the roller arm
 *    level over the ball, the elevator laid back and the tool tipped down behind to pinch it ("it gets sucked in through
 *    our algae intake and pinched through our end effector"); carried on the upturned tool; "platypus mode" feeds the
 *    PROCESSOR with the elevator lying over the back and the tool straight out.
 *  - [EST]: pivot height, stage length (scaled from P1 against the 28 in frame), rest lean, intake arm lengths.
 */
registerRobotModel('madtown-1323', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, bt = c.bumperTop, v = k.visual;
  const blue = mat(0x1d63ea, { metal: 0.45, rough: 0.36 }), black = BLACK(), steel = STEEL(), print = mat(0x232427, { rough: 0.7 });
  const tan = mat(0xb9ab7c, { metal: 0.5, rough: 0.4 }), gray = mat(0xb9bcbd, { rough: 0.85 }), grip = mat(0x131416, { rough: 0.97 });
  const smoke = mat(0x15171a, { opacity: 0.36, metal: 0.05, rough: 0.15 }), clear = mat(0xcfd6da, { opacity: 0.4, metal: 0.05, rough: 0.1 });
  const wire = mat(0x101113, { rough: 0.8 }), red = mat(0xb3201f, { rough: 0.7 });
  const db = drivebase(k, { tube: blue, motorRing: 0x26282c }), deck = db.deckY;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { moduleCover(v, sx * (L / 2 - 0.075), deck + 0.075, sz * (W / 2 - 0.075)); gear(v, [sx * (L / 2 - 0.1), deck + 0.045, sz * (W / 2 - 0.1)], 0.05, 0.01, tan, { axis: 'y' }); }
  // 2×1 rails either side of the electronics, holes drilled through them.
  for (const s of [-1, 1]) boxTube(v, [-L / 2 + 0.04, deck, s * 0.13], [L / 2 - 0.04, deck, s * 0.13], [0, 0, 1], 0.0254, 0.05, blue, { holes: 0.007 });
  box(v, 0.13, 0.035, 0.13, mat(0x2c2f34), 0.02, deck + 0.02, 0.02); for (let i = 0; i < 6; i++) box(v, 0.012, 0.014, 0.02, red, -0.03 + i * 0.02, deck + 0.043, 0.02);
  box(v, 0.18, 0.075, 0.17, print, 0.22, deck + 0.02, 0); // battery under the shoulder

  // ── A-frame and shoulder ──
  const PX = 0.15, PY = bt + 0.2, lz = 0.292;
  for (const s of [-1, 1] as const) {
    const z = s * lz;
    boxTube(v, [L / 2 - 0.03, deck - 0.01, z], [PX - 0.012, PY + 0.02, z], [1, 0, 0], 0.0508, 0.0508, blue, { holes: 0.0075 });
    boxTube(v, [-0.15, deck - 0.01, z], [PX - 0.02, PY + 0.01, z], [1, 0, 0], 0.0508, 0.0508, blue, { holes: 0.0075 });
    // Gusset feet: triangular pocketed plates where the legs meet the rail.
    sheet(v, [[0.2, bt - 0.03], [L / 2 - 0.012, bt - 0.03], [L / 2 - 0.012, bt + 0.03], [0.24, bt + 0.13]], 0.004, blue, z + s * 0.0275, [[[0.235, bt - 0.018], [0.285, bt - 0.018], [0.25, bt + 0.06]], [[0.3, bt - 0.018], [L / 2 - 0.022, bt - 0.018], [L / 2 - 0.022, bt + 0.02], [0.275, bt + 0.06]]]);
    // Bearing block for the 2 in pivot tube.
    sheet(v, [[PX - 0.05, PY - 0.06], [PX + 0.05, PY - 0.06], [PX + 0.045, PY + 0.03], [PX + 0.02, PY + 0.045], [PX - 0.03, PY + 0.045], [PX - 0.055, PY + 0.02]], 0.02, black, s * (lz - 0.036), [], [[PX, PY, 0.0262]]);
    cyl(v, 0.033, 0.006, steel, [PX, PY, s * (lz - 0.024)], 'z', 20);
    // Sponsor gusset over the side of the A-frame.
    const pz = s * (lz + 0.032), rotY = s > 0 ? 0 : Math.PI;
    sheet(v, [[-0.225, bt + 0.003], [0.225, bt + 0.003], [0.132, PY - 0.03], [0.115, PY + 0.012], [0.09, PY + 0.012]], 0.004, black, pz);
    for (const [x, y] of [[-0.12, bt + 0.02], [0.18, bt + 0.02], [0.1, PY - 0.01]]) cyl(v, 0.005, 0.03, steel, [x, y, pz - s * 0.014], 'z', 8);
    const f = pz + s * 0.0035;
    gear(v, [0.098, PY - 0.037, f], 0.017, 0.001, mat(0xf3f3f1, { rough: 0.7 }), { teeth: 14, pockets: 0, bore: 0.011 }); decal(v, 'WCP', { w: 0.019, h: 0.009, x: 0.098, y: PY - 0.037, z: f + s * 0.001, rotY });
    const names: [string, number, number, number][] = [['Madera Kiwanis Club', 0.085, 0.063, 0.118], ['Madera Sunrise Rotary', 0.08, 0.08, 0.125], ['Madera Rotary Foundation', 0.07, 0.097, 0.145], ['Greater Madera Kiwanis Club', 0.062, 0.114, 0.165], ['Madera Breakfast Lions', 0.105, 0.131, 0.135], ['Tesei Family', -0.012, 0.131, 0.075], ['Zaka Enterprises', -0.03, 0.148, 0.095], ['Madera Evening Lions', 0.125, 0.148, 0.13]];
    for (const [t, x, dy, w] of names) decal(v, t, { w, h: 0.0165, x, y: PY - dy - 0.008, z: f, rotY });
    // Shoulder gearbox: X44, tan gear and the big chain wrap round the pivot sprocket (sector on the elevator).
    const gz = s * 0.222, gx = PX - 0.075, gy = PY - 0.125;
    beltLoop(v, [PX, PY, gz], [gx, gy, gz], 0.088, 0.02, 0.012, black, 0.006);
    gear(v, [gx, gy, gz - s * 0.018], 0.052, 0.01, tan); gear(v, [gx + 0.045, gy - 0.045, gz - s * 0.018], 0.02, 0.01, tan);
    sheet(v, [[gx - 0.05, gy + 0.03], [gx + 0.02, gy + 0.05], [gx + 0.085, gy - 0.05], [gx + 0.07, deck + 0.02], [gx - 0.03, deck + 0.02]], 0.005, black, gz - s * 0.03, [[[gx - 0.02, gy - 0.02], [gx + 0.02, gy - 0.03], [gx, deck + 0.04]]], [[gx, gy, 0.011]]);
    kraken(v, [gx + 0.045, gy - 0.045, gz - s * 0.07], 'z', s, true);
    sensor(v, [0.26, bt + 0.03, s * 0.2]);
  }
  cyl(v, 0.0254, 2 * lz + 0.01, black, [PX, PY, 0], 'z', 24);
  trussBar(v, [L / 2 - 0.05, deck + 0.05, -0.27], [L / 2 - 0.05, deck + 0.05, 0.27], [0, 1, 0], 0.04, 0.005, blue, { rail: 0.006, web: 0.006, cells: 14 });
  // Limelight tower over the right leg, looking over the intakes [B p6, P1].
  const tz = lz - 0.01, tb = PY + 0.04, tt = PY + 0.2;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tube(v, [PX - 0.03 + x * 0.032, tb - 0.01, tz + z * 0.026], [PX - 0.05 + x * 0.034, tt, tz + z * 0.034], 0.0036, black);
  for (let i = 0; i < 4; i++) for (const z of [-1, 1]) { const y0 = tb + i * 0.04, y1 = y0 + 0.04, e = i % 2 ? -1 : 1, x = PX - 0.035 - i * 0.005; tube(v, [x - e * 0.032, y0, tz + z * 0.028], [x + e * 0.032, y1, tz + z * 0.03], 0.0028, black); tube(v, [x + z * 0.033, y0, tz - e * 0.028], [x + z * 0.033, y1, tz + e * 0.03], 0.0028, black); }
  box(v, 0.1, 0.006, 0.105, black, PX - 0.055, tt, tz); box(v, 0.115, 0.005, 0.115, black, PX - 0.06, tt + 0.07, tz);
  for (const z of [-1, 1]) sheet(v, [[PX - 0.115, tt + 0.07], [PX - 0.002, tt + 0.07], [PX - 0.005, tt], [PX - 0.1, tt]], 0.004, black, tz + z * 0.055, [[[PX - 0.09, tt + 0.012], [PX - 0.05, tt + 0.012], [PX - 0.09, tt + 0.055]], [[PX - 0.04, tt + 0.012], [PX - 0.018, tt + 0.012], [PX - 0.018, tt + 0.058], [PX - 0.075, tt + 0.058]]]);
  limelight(v, [PX - 0.07, tt + 0.036, tz], Math.PI, -0.35);
  curve(v, [[PX - 0.02, tt + 0.02, tz - 0.04], [PX, PY + 0.12, tz - 0.05], [PX - 0.05, PY + 0.02, tz - 0.05], [PX - 0.1, deck + 0.05, tz - 0.06]], 0.0045, wire);

  // ── intake gearboxes: printed lattice in the back corners, transfer tubes between them ──
  const IX = -0.285, IY = bt + 0.105;
  for (const s of [-1, 1] as const) {
    const N: [number, number][] = [[IX - 0.035, deck], [IX - 0.045, IY - 0.03], [IX, IY + 0.03], [IX + 0.09, IY + 0.045], [-0.09, IY + 0.085], [-0.075, IY - 0.01], [-0.09, deck], [IX + 0.06, deck], [IX + 0.05, IY - 0.055], [-0.14, IY - 0.03], [-0.15, deck + 0.02], [IX + 0.1, IY - 0.005]];
    const E = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [1, 8], [0, 8], [8, 7], [2, 8], [8, 11], [3, 11], [11, 9], [9, 4], [9, 5], [9, 10], [10, 5], [10, 7], [11, 7], [10, 8], [9, 7], [2, 11]];
    for (const z of [s * (W / 2 - 0.02), s * (W / 2 - 0.095)]) for (const [a, b] of E) bar(v, [...N[a], z] as V3, [...N[b], z] as V3, 0.006, black);
    for (const n of N) tube(v, [...n, s * (W / 2 - 0.02)] as V3, [...n, s * (W / 2 - 0.095)] as V3, 0.003, black);
    beltLoop(v, [IX, IY, s * (W / 2 - 0.01)], [-0.1, IY + 0.055, s * (W / 2 - 0.01)], 0.034, 0.018, 0.007, black, 0.004);
    beltLoop(v, [IX, IY, s * (W / 2 - 0.108)], [-0.1, IY + 0.0, s * (W / 2 - 0.108)], 0.034, 0.018, 0.007, black, 0.004);
    for (const z of [0.01, 0.108]) gear(v, [IX, IY, s * (W / 2 - z)], 0.035, 0.006, black, { teeth: 22, pockets: 5, bore: 0.016 });
    gear(v, [-0.1, IY + 0.055, s * (W / 2 - 0.06)], 0.034, 0.01, tan); gear(v, [-0.125, IY - 0.0, s * (W / 2 - 0.055)], 0.04, 0.01, tan);
    kraken(v, [-0.17, deck + 0.055, s * (W / 2 - 0.14)], 'z', s, true); cyl(v, 0.013, 0.004, steel, [IX, IY, s * (W / 2 - 0.003)], 'z', 14);
  }
  cyl(v, 0.019, W - 0.05, black, [IX, IY, 0], 'z', 18); cyl(v, 0.016, W - 0.08, black, [-0.1, IY + 0.055, 0], 'z', 16); cyl(v, 0.016, W - 0.08, black, [-0.1, IY, 0], 'z', 16);
  // Black belly cover between the back modules, with the WCP gear printed on it [B p1].
  const cover = frame(v, [-0.21, deck + 0.085, 0], [0, 0, 1], [1, 0, 0]);
  sheet(cover, [[-0.17, -0.13], [0.17, -0.13], [0.24, -0.05], [0.24, 0.08], [0.2, 0.13], [-0.2, 0.13], [-0.24, 0.08], [-0.24, -0.05]], 0.004, mat(0x1b1c1f, { rough: 0.3 }));
  gear(cover, [0, 0.01, 0.003], 0.075, 0.001, mat(0xf0f0ee, { rough: 0.7 }), { teeth: 16, pockets: 0, bore: 0.05 }); decal(cover, 'WCP', { w: 0.085, h: 0.04, y: 0.01, z: 0.004 });
  for (const s of [-1, 1]) box(v, 0.02, 0.09, 0.02, black, -0.13, deck + 0.04, s * 0.18);
  limelight(v, [-L / 2 + 0.03, deck + 0.085, 0], Math.PI, 0.25);

  // ── elevator (group +y up the stages, +x the upper face when laid back) ──
  const tilt = pivot(v, PX, PY), LO = -0.17, HI = 0.42, Z = [0.186, 0.155, 0.124, 0.093];
  const link0: [number, number][] = [[0, 0], [0.01, -0.004], [0.017, 0.012], [0.016, 0.03], [0.008, 0.042], [0, 0.04], [0.006, 0.026], [0.005, 0.012]];
  const stages = Z.map((z, i) => {
    const g = new THREE.Group(); tilt.add(g);
    for (const s of [-1, 1] as const) {
      boxTube(g, [0, LO, s * z], [0, HI, s * z], [1, 0, 0], 0.0508, 0.0245, blue, { holes: i === 0 ? 0.008 : 0 });
      for (const x of [-0.013, 0.013]) box(g, 0.0025, HI - LO - 0.05, 0.0255, black, x, (HI + LO) / 2, s * z); // T-slot grooves of the extrusion
      box(g, 0.056, 0.022, 0.029, black, 0, HI + 0.008 - i * 0.003, s * z); cyl(g, 0.009, 0.031, steel, [0.012, HI + 0.01, s * z], 'z', 12);
      // Interlocking hard-stop link: little curved black hook on both faces near the top.
      for (const f of [-1, 1]) sheet(frame(g, [f * 0.0275, HI - 0.07 - i * 0.012, s * z], [0, 0, 1], [0, 1, 0]), link0, 0.004, black);
      bearingBlock(g, [0, LO + 0.03, s * (z - 0.013)], s === 1 ? -1 : 1);
      if (i < 3) box(g, 0.018, HI - LO - 0.06, 0.002, RUBBER(), 0, (HI + LO) / 2, s * (z - 0.0145)); // 18 mm belt inside
    }
    // Billet cross bars: blue drilled one at the bottom, black trussed one across the back at the top.
    boxTube(g, [0, LO + 0.012 + i * 0.034, -z], [0, LO + 0.012 + i * 0.034, z], [0, 1, 0], 0.028, 0.045 - i * 0.004, blue, { holes: 0.0055 });
    if (i) trussBar(g, [-0.031, HI - 0.02 - i * 0.002, -z], [-0.031, HI - 0.02 - i * 0.002, z], [0, 1, 0], 0.03, 0.005, black, { rail: 0.005, web: 0.005, cells: 8 });
    else boxTube(g, [-0.036, 0.0, -z], [-0.036, 0.0, z], [0, 1, 0], 0.06, 0.012, blue, { holes: 0.009 });
    return g;
  });
  const base = stages[0];
  // Shoulder: clamp plates with the sprocket's spoked sector [B p6], elevator X60 gearbox under the stages.
  for (const s of [-1, 1] as const) {
    const z = s * 0.206;
    sheet(base, [[-0.05, -0.05], [0.05, -0.05], [0.06, 0.03], [0.03, 0.12], [-0.03, 0.12], [-0.06, 0.03]], 0.008, black, z, [[[-0.02, 0.045], [0.02, 0.045], [0.0, 0.1]]], [[0, 0, 0.0262]]);
    const sec: [number, number][] = [], n = 18; for (let i = 0; i <= n; i++) { const a = 0.35 + (i / n) * 2.45; sec.push([Math.cos(a) * 0.086, Math.sin(a) * 0.086]); } for (let i = n; i >= 0; i--) { const a = 0.35 + (i / n) * 2.45; sec.push([Math.cos(a) * 0.074, Math.sin(a) * 0.074]); }
    sheet(base, sec, 0.012, black, s * 0.222);
    for (const a of [0.5, 1.15, 1.95, 2.65]) bar(base, [Math.cos(a) * 0.028, Math.sin(a) * 0.028, s * 0.222], [Math.cos(a) * 0.078, Math.sin(a) * 0.078, s * 0.222], 0.009, black);
    cyl(base, 0.036, 0.02, black, [0, 0, s * 0.216], 'z', 18);
    drum(base, [0.0, LO - 0.018, s * 0.028], 0.024, 0.024, black, steel); cyl(base, 0.012, 0.03, steel, [0, LO - 0.005, s * 0.075], 'z', 12);
  }
  sheet(base, [[-0.035, LO - 0.05], [0.05, LO - 0.05], [0.065, LO + 0.03], [-0.035, LO + 0.03]], 0.006, black, 0.05, [], [[0, LO - 0.018, 0.012]]); sheet(base, [[-0.035, LO - 0.05], [0.05, LO - 0.05], [0.065, LO + 0.03], [-0.035, LO + 0.03]], 0.006, black, -0.05, [], [[0, LO - 0.018, 0.012]]);
  gear(base, [0.02, LO - 0.02, 0.06], 0.03, 0.008, tan); kraken(base, [0.045, LO - 0.012, -0.0], 'z', 1);

  // ── climber on the upper face ──
  const cx = 0.062;
  for (const s of [-1, 1]) { cyl(base, 0.0095, HI - LO - 0.02, black, [cx, (HI + LO) / 2, s * 0.05], 'y', 14); box(base, 0.045, 0.03, 0.03, black, cx - 0.012, LO + 0.03, s * 0.05); box(base, 0.045, 0.045, 0.045, black, cx - 0.008, HI - 0.03, s * 0.05); }
  const hook: [number, number][] = [[-0.2, 0.03], [-0.17, 0.045], [-0.12, 0.012], [0.12, 0.012], [0.17, 0.045], [0.2, 0.03], [0.185, 0.012], [0.125, -0.016], [-0.125, -0.016], [-0.185, 0.012]];
  sheet(frame(base, [cx, HI - 0.004, 0], [0, 0, 1], [1, 0, 0]), hook, 0.014, black, 0, [-0.1, -0.06, -0.02, 0.02, 0.06].map((x) => [[x, -0.009], [x + 0.032, -0.009], [x + 0.016, 0.006]] as [number, number][]));
  trussBar(base, [cx, LO + 0.035, -0.16], [cx, LO + 0.035, 0.16], [0, 1, 0], 0.035, 0.008, blue, { rail: 0.006, web: 0.006, cells: 9 });
  const slider = new THREE.Group(); base.add(slider);
  for (const y of [-0.028, 0.03]) {
    sheet(frame(slider, [cx, y, 0], [0, 0, 1], [1, 0, 0]), [[-0.075, -0.016], [0.075, -0.016], [0.078, 0.016], [0.066, 0.09], [0.034, 0.088], [0.018, 0.035], [-0.018, 0.035], [-0.034, 0.088], [-0.066, 0.09], [-0.078, 0.016]], 0.006, blue, 0,
      [[[-0.035, -0.008], [0.035, -0.008], [0.0, 0.022]], [[0.046, 0.03], [0.062, 0.03], [0.057, 0.06], [0.046, 0.06]], [[-0.046, 0.03], [-0.046, 0.06], [-0.057, 0.06], [-0.062, 0.03]]], [[-0.05, 0, 0.0095], [0.05, 0, 0.0095]]);
  }
  for (const s of [-1, 1]) { cyl(slider, 0.017, 0.075, black, [cx, 0, s * 0.05], 'y', 16); cyl(slider, 0.019, 0.006, mat(0xe9e3cf, { rough: 0.6 }), [cx, 0.04, s * 0.05], 'y', 16); }
  const clawWheels = [-1, 1].map((s) => { const f = frame(slider, [cx + 0.075, 0, s * 0.05], [0, 0, 1], [1, 0, 0]); const g = flexWheel(pivot(f, 0, 0), [0, 0, 0], 0.038, 0.034); cyl(f, 0.0065, 0.1, steel, [0, 0, 0], 'z', 8); gear(f, [0, 0, -0.047], 0.034, 0.007, tan); return { g, s }; });
  kraken(slider, [cx + 0.03, 0.05, 0], 'y', 1, true);

  // ── carriage and differential ──
  const carriage = new THREE.Group(); tilt.add(carriage); // origin on the wrist
  for (const s of [-1, 1] as const) {
    boxTube(carriage, [0, -0.44, s * 0.066], [0, -0.055, s * 0.066], [1, 0, 0], 0.05, 0.012, black, { pocket: true });
    sheet(carriage, [[-0.03, -0.09], [0.03, -0.09], [0.034, -0.02], [0.018, 0.02], [-0.018, 0.02], [-0.034, -0.02]], 0.007, black, s * 0.0665, [], [[0, 0, 0.014]]);
    cyl(carriage, 0.02, 0.005, steel, [0, 0, s * 0.071], 'z', 18);
    bearingBlock(carriage, [0, -0.41, s * 0.072], s); bearingBlock(carriage, [0, -0.13, s * 0.072], s);
    beltLoop(carriage, [0, 0, s * 0.056], [0.004, -0.13, s * 0.056], 0.026, 0.012, 0.006, black, 0.003);
    gear(carriage, [0, -0.13 - (s > 0 ? 0.045 : 0.2), s * 0.05], 0.03, 0.008, tan); gear(carriage, [0.006, -0.36, s * 0.05], 0.024, 0.008, tan);
    bar(carriage, [0.02, -0.07, s * 0.066], [0.056, -0.07, s * 0.152], 0.014, black);
  }
  for (const y of [-0.095, -0.24, -0.43]) boxTube(carriage, [0, y, -0.066], [0, y, 0.066], [0, 1, 0], 0.02, 0.03, black);
  kraken(carriage, [0.01, -0.185, -0.005], 'z', 1); kraken(carriage, [0.008, -0.29, 0], 'z', -1, true); kraken(carriage, [0.008, -0.375, 0], 'z', 1, true);
  sheet(frame(carriage, [0.034, -0.2, 0.02], [0, 0, 1], [0, 1, 0]), [[-0.03, -0.07], [0.02, -0.07], [0.045, -0.045], [0.045, 0.1], [-0.03, 0.1]], 0.003, clear);
  const diff = pivot(carriage, 0, 0); // pitch
  const bevels = [-1, 1].map((s) => { const g = new THREE.Group(); carriage.add(g); cyl(g, 0.03, 0.022, print, [0, 0, s * 0.036], 'z', 24, 0.03); gear(g, [0, 0, s * 0.047], 0.046, 0.01, print, { teeth: 26, pockets: 0 }); return g; });
  gear(diff, [0, 0, -0.012], 0.036, 0.008, tan, { teeth: 24, pockets: 5 }); cyl(diff, 0.012, 0.13, steel, [0, 0, 0], 'z', 14);
  // Billet yoke: cheeks off the pitch axis carrying the 3.5 in output bearing.
  for (const s of [-1, 1]) sheet(diff, [[-0.018, -0.018], [0.018, -0.018], [0.075, -0.046], [0.082, -0.046], [0.082, 0.046], [0.075, 0.046], [0.018, 0.018], [-0.018, 0.018]], 0.007, black, s * 0.078, [[[0.03, -0.014], [0.066, -0.032], [0.066, -0.004]], [[0.03, 0.014], [0.066, 0.004], [0.066, 0.032]]], [[0, 0, 0.012]]);
  for (const s of [-1, 1]) cyl(diff, 0.015, 0.006, steel, [0, 0, s * 0.083], 'z', 16);
  cyl(diff, 0.052, 0.018, black, [0.073, 0, 0], 'x', 28); cyl(diff, 0.049, 0.004, steel, [0.084, 0, 0], 'x', 28); box(diff, 0.014, 0.05, 0.16, black, 0.072, 0, 0);
  cyl(diff, 0.05, 0.018, print, [0.053, 0, 0], 'x', 28, 0.036);

  // ── end effector: rolls about the tool axis; local +y is the axis of a gripped CORAL ──
  const tool = new THREE.Group(); diff.add(tool);
  const SEAT = 0.215, topView = (y: number): THREE.Group => frame(tool, [0, y, 0], [1, 0, 0], [0, 0, -1]);
  for (const y of [-0.03, 0.03]) {
    const f = topView(y);
    sheet(f, [[0.088, -0.05], [0.12, -0.062], [0.14, -0.03], [0.14, 0.03], [0.12, 0.062], [0.088, 0.05]], 0.006, black, 0, [], [[0.108, 0.036, 0.007], [0.108, -0.036, 0.007]]);
    for (const s of [-1, 1]) {
      const arm: [number, number][] = [[0.095, 0.04], [0.12, 0.028], [0.14, 0.048], [0.17, 0.082], [0.205, 0.078], [0.222, 0.086], [0.224, 0.104], [0.208, 0.114], [0.16, 0.112], [0.115, 0.085], [0.094, 0.062]];
      sheet(f, arm.map(([x, y2]) => [x, y2 * s] as [number, number]), 0.007, black, 0, [], [[0.118, 0.056 * s, 0.009], [SEAT - 0.004, 0.096 * s, 0.007]]);
      cyl(tool, 0.013, 0.003, steel, [0.118, y * 1.13, -0.056 * s], 'y', 14);
    }
  }
  const pinch: { g: THREE.Group; s: number }[] = [];
  for (const s of [-1, 1]) {
    // Closed wall down the outside of each arm: the belt to the wheel shaft runs inside it.
    for (const [a, b] of [[[0.094, 0.062], [0.115, 0.085]], [[0.115, 0.085], [0.16, 0.112]], [[0.16, 0.112], [0.208, 0.114]]] as [[number, number], [number, number]][]) bar(tool, [a[0], 0, a[1] * s], [b[0], 0, b[1] * s], 0.004, black);
    trussBar(tool, [0.094, 0, 0.063 * s], [0.16, 0, 0.11 * s], [0, 1, 0], 0.056, 0.004, black, { solid: true }); trussBar(tool, [0.16, 0, 0.11 * s], [0.208, 0, 0.113 * s], [0, 1, 0], 0.056, 0.004, black, { solid: true });
    cyl(tool, 0.011, 0.155, steel, [SEAT - 0.004, 0, 0.096 * s], 'y', 14);
    for (const y of [-0.058, 0.058]) { const w = frame(tool, [SEAT - 0.004, y, 0.096 * s], [1, 0, 0], [0, 0, -1]); const g = pivot(w, 0, 0); flexWheel(g, [0, 0, 0], 0.038, 0.03, RUBBER(), black, 11); cyl(w, 0.018, 0.008, black, [0, 0, y > 0 ? -0.019 : 0.019], 'z', 16); pinch.push({ g, s }); }
  }
  // Throat rollers (axes across the tool): they run the CORAL along its own length.
  const throat = [-0.026, 0.026].map((y) => { const g = pivot(tool, 0.137, y); for (const z of [-0.02, 0.0, 0.02]) flexWheel(g, [0, 0, z], 0.0215, 0.013, RUBBER(), black, 6); cyl(g, 0.005, 0.07, steel, [0, 0, 0], 'z', 8); gear(g, [0, 0, 0.032], 0.017, 0.006, black, { teeth: 18, pockets: 0 }); return g; });
  for (const s of [-1, 1]) sheet(tool, [[0.1, -0.05], [0.142, -0.045], [0.15, 0], [0.142, 0.045], [0.1, 0.05]], 0.004, black, s * 0.038);
  kraken(tool, [0.112, 0.055, -0.005], 'z', 1, true); gear(tool, [0.128, 0.055, 0.045], 0.02, 0.008, black, { teeth: 22, pockets: 0 }); sensor(tool, [0.1, -0.05, 0]);
  // The tool's cable loop, clipped at the carriage and at the roll bearing [P1].
  const cable = Array.from({ length: 11 }, () => link(carriage, 0.0062, wire));
  const held = pivot(tool, SEAT, 0), ALG = 0.4, algaeHeld = pivot(tool, ALG, 0);

  const chains = [-1, 1].map((s) => energyChain(tilt, { fixed: [0.056, HI - 0.02, s * 0.212], len: 1.16, gap: -s * 0.06, w: 0.026, t: 0.017, along: 'z' }));
  for (const s of [-1, 1]) box(base, 0.05, 0.03, 0.014, black, 0.036, HI - 0.03, s * 0.206);

  // ── CORAL intake (arm +x to the piece) ──
  const coral = pivot(v, IX, IY), CL = 0.375, hw = Math.min(c.intake.width, W - 0.23) / 2;
  for (const s of [-1, 1] as const) {
    const z = s * (hw + 0.012);
    sheet(coral, [[-0.04, -0.03], [0.03, -0.045], [0.25, -0.075], [0.4, -0.095], [0.435, -0.06], [0.42, 0.015], [0.455, 0.075], [0.4, 0.092], [0.27, 0.06], [0.14, 0.035], [0.02, 0.045], [-0.035, 0.03]], 0.0065, black, z, [], [[0, 0, 0.019]]);
    sheet(coral, [[-0.03, -0.028], [0.06, -0.034], [0.19, -0.032], [0.19, 0.02], [0.06, 0.034], [-0.03, 0.028]], 0.008, print, z - s * 0.008, [[[0.05, -0.02], [0.1, -0.021], [0.05, 0.018]], [[0.115, -0.021], [0.17, -0.02], [0.17, 0.01], [0.07, 0.022]]], [[0, 0, 0.019]]);
    gear(coral, [0, 0, z + s * 0.012], 0.036, 0.007, black, { teeth: 22, pockets: 5, bore: 0.016 });
    bolts(coral, [[0.05, 0.0], [0.18, -0.03], [0.18, 0.02], [0.3, -0.06], [0.39, 0.06]], z + s * 0.005, 0.005);
    cyl(coral, 0.012, 0.006, steel, [CL - 0.01, -0.062, z + s * 0.005], 'z', 14); cyl(coral, 0.012, 0.006, steel, [CL + 0.0, 0.066, z + s * 0.005], 'z', 14);
    beltLoop(coral, [0, 0, z + s * 0.02], [CL - 0.01, -0.062, z + s * 0.02], 0.016, 0.014, 0.008);
  }
  const top = drum(coral, [CL - 0.01, -0.078, 0], 0.014, 2 * hw, clear, black), bottom = drum(coral, [CL + 0.005, 0.082, 0], 0.024, 2 * hw, grip, black);
  for (let i = 0; i < 11; i++) flexWheel(top, [0, 0, (i - 5) * ((2 * hw - 0.05) / 10)], 0.0254, 0.02, gray, black, 6);
  boxTube(coral, [0.27, 0.052, -hw], [0.27, 0.052, hw], [1, 0, 0], 0.045, 0.02, black); tube(coral, [0.16, -0.02, -hw], [0.16, -0.02, hw], 0.0095, black);
  // Smoked "WE BELIEVE / MADERA UNIFIED" sheet behind the rollers [B p1, P2].
  const sign = frame(coral, [0.19, 0.03, 0], [0, 0, 1], [1, 0.12, 0]);
  sheet(sign, [[-hw + 0.004, -0.09], [hw - 0.004, -0.09], [hw - 0.004, 0.075], [-hw + 0.004, 0.075]], 0.003, smoke);
  decal(sign, 'WE BELIEVE', { w: 0.27, h: 0.06, y: 0.025, z: 0.003, font: 'italic 900 40px Arial Black, Arial, sans-serif' }); decal(sign, 'MADERA UNIFIED', { w: 0.24, h: 0.04, x: 0.03, y: -0.03, z: 0.003 });
  sensor(coral, [0.25, -0.0, 0.1]);
  const tip = pivot(coral, CL, 0);

  // ── ALGAE intake on the same shaft, outside the CORAL plates ──
  const algae = pivot(v, IX, IY), AL = 0.335, ahw = W / 2 - 0.085;
  for (const s of [-1, 1] as const) {
    const z = s * (ahw + 0.022);
    sheet(algae, [[-0.035, -0.03], [0.02, -0.04], [0.12, -0.01], [0.2, 0.012], [0.33, -0.028], [0.355, -0.018], [0.36, 0.015], [0.34, 0.03], [0.2, 0.075], [0.1, 0.045], [-0.02, 0.035]], 0.0085, print, z, [[[0.05, -0.005], [0.11, 0.012], [0.05, 0.022]], [[0.13, 0.016], [0.19, 0.03], [0.19, 0.056], [0.09, 0.028]], [[0.21, 0.028], [0.3, 0.0], [0.3, 0.02], [0.21, 0.055]]], [[0, 0, 0.019]]);
    gear(algae, [0, 0, z - s * 0.01], 0.038, 0.007, black, { teeth: 22, pockets: 5, bore: 0.016 }); cyl(algae, 0.014, 0.006, steel, [AL, 0, z + s * 0.006], 'z', 14);
    beltLoop(algae, [0, 0, z + s * 0.012], [AL, 0, z + s * 0.012], 0.014, 0.014, 0.008);
  }
  const roller = drum(algae, [AL, 0, 0], 0.0254, 2 * ahw, clear, black); cyl(roller, 0.0262, 1.35 * ahw, grip, [0, 0, 0], 'z', 22);

  const REST = 0.8, AMIN = 0.455, AMAX = 1.46, STOW: [number, number] = [PX - Math.sin(REST) * AMIN, PY + Math.cos(REST) * AMIN];
  const L1_TIP = 2.1, HAND = 1.3, handX = IX + CL * Math.cos(HAND), handY = IY + CL * Math.sin(HAND);
  let lean = REST, leanTo = REST, along = AMIN, pitch = Math.PI / 2, roll = 0, leaving = 0, cAng = 0.05, aAng = 1.33, climbS = 0.06, first = true;
  const leanJ = armJoint('madtown-1323'), alongJ = liftJoint(), pitchJ = armJoint();
  const coralAxis: [number, number, number] = [0, -1, 0], b = new THREE.Vector3(), e2 = new THREE.Vector3(), pts = [0, 1, 2, 3, 4].map(() => new THREE.Vector3()), loom = new THREE.CatmullRomCurve3(pts);
  /** Tool direction nearest `want` that leaves the elevator long enough to reach (tx, ty) with the piece `d` out. */
  const solve = (tx: number, ty: number, d: number, want: number): number => {
    let best = want, cost = Infinity;
    for (let i = -30; i <= 30; i++) { const f = want + i * 0.05, x = tx - d * Math.cos(f) - PX, y = ty - d * Math.sin(f) - PY, e = Math.abs(i) * 0.05 + 20 * Math.max(0, AMIN - Math.hypot(x, y)) + 20 * Math.max(0, 0.06 - y); if (e < cost) { cost = e; best = f; } }
    return best;
  };
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis, algaeAnchor: algaeHeld, algaeGripScale: [0.96, 0.96, 0.96], handoffStyle: 'fold',
    intakeAnchor: tip, lightAt: [0.215, bt + 0.12, lz + 0.03],
    update(s) {
      const p = s.place ?? { height: 0.45, forward: 0.3, level: 1 }, handing = (p.handoff ?? 0) > 0;
      // Holding ALGAE, the tool stays up until the lift has passed its carrying height on the way to the NET.
      const riding = !!p.algae && !p.reach && !p.algaeMode && s.fill > 0 && !p.coral && p.height < 1.3;
      // Just handed over: the tool pulls the CORAL straight out of the intake's rollers before it swings round the back.
      // The intake only folds away once the elevator has really leaned clear of it.
      leaving = handing ? 0.22 : p.coral ? (leaving > 0 && s.dt > 0 && Math.abs(lean - leanTo) > 0.05 ? leaving : Math.max(0, leaving - s.dt)) : 0;
      const parked = !handing && (placeParked(p) || riding), back = !parked && !handing && (p.side ?? 0) === 2, dir = back ? -1 : 1;
      let tx = STOW[0], ty = STOW[1], tool0 = Math.PI / 2, rollGoal = 0;
      const out = intakeDeployTarget(s) > 0 && !p.coral, low = back && lean > 0.9;
      let cGoal = p.trough !== undefined ? L1_TIP : out ? Math.PI + 0.45 : leaving > 0 && !handing ? HAND : handing ? HAND + (1 - transferFold(p.handoff!)) * (Math.PI + 0.45 - HAND) : parked || back || s.climb > 0 ? 0.05 : 0.6;
      // The CORAL intake swings through where the laid-back elevator rests: the elevator stands up first, the intake passes, and it lies back down.
      const crossing = !handing && leaving <= 0 && !p.coral && Math.min(cAng, cGoal) < 1.6 && Math.max(cAng, cGoal) > 0.7 && Math.abs(cAng - cGoal) > 0.15;
      if (handing) { tool0 = 2 * Math.PI - 1.75; tx = handX - SEAT * Math.cos(tool0); ty = handY - SEAT * Math.sin(tool0); rollGoal = Math.PI / 2;
      } else if (leaving > 0 || (p.coral && parked && cAng > 0.65 && cAng <= HAND + 0.05)) { // and waits there while the empty intake folds away under it
        tool0 = 2 * Math.PI - 1.75; tx = handX - SEAT * Math.cos(tool0) + 0.17 * Math.cos(HAND); ty = handY - SEAT * Math.sin(tool0) + 0.17 * Math.sin(HAND); rollGoal = Math.PI / 2;
      } else if (p.reach === 'floor') { tool0 = 3.98; tx = -0.66 - ALG * Math.cos(tool0); ty = 0.21 - ALG * Math.sin(tool0); } else if (!parked) {
        const want = p.reach === 'proc' ? 0 : p.algae ? (p.height > 1.9 ? 1.3 : 0) : p.level === 4 ? 0 : p.level === 1 ? -0.25 : Math.PI / 2 - 0.61;
        const d = p.algae ? ALG : SEAT, x = dir * p.forward;
        tool0 = solve(x, p.height, d, back ? Math.PI - want : want);
        tx = x - d * Math.cos(tool0); ty = p.height - d * Math.sin(tool0);
        if (!p.algae && p.level === 1) rollGoal = Math.PI / 2;
      }
      if (p.coral && parked && !handing && Math.abs(lean - leanTo) > 0.15 && roll > 0.8) rollGoal = Math.PI / 2; // turns the CORAL only once the elevator has carried it clear of the intake
      if (crossing && parked) { tx = PX; ty = PY + AMIN; }
      if (crossing && lean > 0.12) cGoal = cAng;
      if (s.climb > 0.02) { const r = s.climb > 0.6 ? -1.05 : -0.6; tx = PX - Math.sin(r) * AMIN; ty = PY + Math.cos(r) * AMIN; tool0 = Math.PI / 2; }
      coralAxis[1] = back ? 1 : -1;
      const leanGoal = Math.atan2(-(tx - PX), ty - PY);
      leanTo = leanGoal;
      lean = leanJ(lean, leanGoal, s.dt);
      along = alongJ(along, THREE.MathUtils.clamp(Math.hypot(tx - PX, ty - PY), AMIN, AMAX), s.dt);
      pitch = pitchJ(pitch, tool0, s.dt);
      roll = first ? rollGoal : approach(roll, rollGoal, 9, s.dt); first = false;
      tilt.rotation.z = lean; const e = along - AMIN;
      for (let i = 1; i < 4; i++) stages[i].position.y = (e * i) / 4;
      carriage.position.y = along; diff.rotation.z = pitch - lean; tool.rotation.x = roll;
      bevels[0].rotation.z = diff.rotation.z + roll; bevels[1].rotation.z = diff.rotation.z - roll;
      for (const q of chains) q.set(along - 0.07);
      pointIn(carriage, tool, 0.1, -0.04, 0.05, b); pts[0].set(-0.02, -0.12, 0.075); pts[4].copy(b);
      pts[1].set(-0.075, -0.1, 0.12); pts[2].set(-0.11, 0.02, 0.135); pts[3].copy(b).lerp(pts[2], 0.45); pts[3].z += 0.035;
      cable.forEach((q, i) => q.set(loom.getPoint(i / 11, b), loom.getPoint((i + 1) / 11, e2)));
      const g = gripRate(s); for (const w of pinch) spin(w.g, w.s * g, s.dt); throat.forEach((t, i) => spin(t, (i ? 1 : -1) * g, s.dt));

      cAng = approach(cAng, cGoal, handing ? 25 : 8, s.dt); coral.rotation.z = troughTip(cAng, L1_TIP, p.trough);
      aAng = approach(aAng, p.reach === 'floor' ? 2.57 : p.reach === 'proc' ? Math.PI + 0.12 : out || handing ? 2.45 : low ? 2.75 : s.climb > 0.02 ? 1.2 : 1.33, p.reach === 'proc' ? 16 : 7, s.dt); algae.rotation.z = aAng;
      const run = s.enabled && (s.intaking || handing || p.reach === 'floor') ? 26 : 0; spin(top, run, s.dt); spin(bottom, -run, s.dt); spin(roller, run, s.dt);
      climbS = approach(climbS, s.climb <= 0.02 ? 0.02 : s.climb > 0.6 ? 0.33 : 0.12, 4, s.dt); slider.position.y = climbS;
      for (const w of clawWheels) spin(w.g, s.climb > 0.5 ? w.s * 14 : 0, s.dt);
      db.update(s);
    },
  };
});
