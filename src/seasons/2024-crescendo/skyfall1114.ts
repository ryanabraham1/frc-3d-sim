import * as THREE from 'three';
import { straightChannel } from '@engine/gamepiece/softRing';
import { box, drivebase, flowAt, ledStrip, mat, pivot, registerRobotModel, spin, tubeMat, underBumperEntry, wire, type ModelKit } from '@engine/robot/models';
import { armJoint } from '@engine/robot/scoringReadiness';
import { arcRib, beam, bearing, bellyElectronics, beltRun, BLACK, chainRun, cogBadge, cutPlate, disc, floorIntake, flywheels, gear, gripTube, harness, kraken, limelight, NYLON, prepareParts, RUBBER, sideText, sign, STEEL, trussPlate, type P2 } from './crescendoParts';

/**
 * 1114 Simbotics SIMBOT SKYFALL 2.0 (2024).
 *
 * Sources: Chief Delphi 475819, the team's own CAD release of both versions: 1.0 = red sliding shooter tray with three white
 * rollers (one district event only); 2.0 = rebuilt shooter and climber in Barlow sheet metal, the silver arm with orange wheels
 * modelled here. TBA photos ch5X9or (exact side view), eSCaaVN (front, hanging). Post 3's side sketch gives the arm's wheel and
 * roller positions (scaled on the frame length, ~5 % error). Public ArmConstants: intake -45.27, AMP 23.5, climb 90, pull -39 deg.
 *  - Archetype: PIVOTING ARM on a tall A-frame, no turret. The hinge is forward of centre and the arm lies back over the intake.
 *  - Intake end: under the bumper below the arm's low end (back). Scoring end: over the hinge (front), four orange wheels.
 *  - AMP: out of the REAR of the arm, turned round by the black end rollers ("amping out the rear of the shooter"), so the
 *    robot backs its intake end to the AMP. At the public 23.5 deg the NOTE goes under the end roller and leaves level [EST path].
 *  - Colours: raw aluminium arm, big chain sprockets and hub plates; red perforated A-frame; black sponsor panels; orange
 *    wheels; black end rollers; white LED strip and amber light on the front crossbar.
 *  - Panels: gm, WCP, Viking, Go Beyond Group (one side); Rotary, Hall of Fame, DSBN, Ontario Power Generation, The Sticks,
 *    E.S. Fox Constructors (other side); SIMBOT SKYFALL (front); BARLOW (arm).
 *  - Height ~26.75 in, scaled from the side photo [EST]. Climb: the arm swings onto the chain; the hook tips at the arm's low end
 *    are [EST] (the photos hide them). No source shows a TRAP mechanism: the simulator's TRAP leaves over the flywheels [EST]. Capacity 1 NOTE (G409).
 */
registerRobotModel('skyfall-1114', (k: ModelKit) => {
  prepareParts();
  const { frameLength: L, frameWidth: W, bumperTop: bt } = k.config, f = -k.groundSide;
  const red = mat(0xd01a1e, { metal: 0.4, rough: 0.4 }), redTube = tubeMat(0xd01a1e), raw = mat(0xc0c5ca, { metal: 0.7, rough: 0.36 }), skin = mat(0x0b0c0d, { metal: 0, rough: 0.5 }), orange = mat(0xe8641b, { metal: 0, rough: 0.6 }), white = mat(0xf2f3f4, { metal: 0, rough: 0.7 });
  const base = drivebase(k, { tube: red, motorRing: 0xd01a1e }), intake = floorIntake(k, { plate: red });
  const r = pivot(k.visual, 0, 0); if (f < 0) r.rotation.y = Math.PI; // drawn with the scoring end at +x
  bellyElectronics(k, { x: f * 0.1, flip: f < 0 });

  // ── A-frame ──
  const px = 0.07, py = bt + 0.365, tz = W / 2 - 0.075, fx = L / 2 - 0.012, bx = -L / 2 + 0.045;
  for (const s of [-1, 1]) {
    const z = s * tz;
    beam(r, [bx, bt - 0.02, z], [px - 0.03, py - 0.03, z], 0.0254, 0.0254, redTube); beam(r, [fx, bt - 0.02, z], [px + 0.032, py - 0.02, z], 0.0254, 0.0254, redTube);
    // Rivets down both legs, hinge plate with its gussets.
    for (let i = 0; i < 11; i++) for (const [x0, x1] of [[bx, px - 0.03], [fx, px + 0.032]]) disc(r, x0 + (x1 - x0) * (i + 0.8) / 12, bt - 0.02 + (py - bt - 0.01) * (i + 0.8) / 12, s * (tz + 0.0135), 0.0028, 0.002, STEEL, 6);
    cutPlate(r, [[px - 0.075, py - 0.075], [px + 0.075, py - 0.075], [px + 0.05, py + 0.035], [px + 0.03, py + 0.048], [px - 0.03, py + 0.04], [px - 0.05, py]], 0.006, red, z + s * 0.016, [], [[px + 0.052, py + 0.012, 0.004], [px - 0.045, py - 0.05, 0.012]]);
    trussPlate(r, [[fx + 0.004, bt - 0.03], [fx - 0.008, bt + 0.045], [px + 0.14, bt + 0.13], [px + 0.1, bt + 0.13], [px + 0.1, bt - 0.03]], [[[px + 0.1, bt + 0.04], [fx - 0.03, bt + 0.02]], [[px + 0.13, bt + 0.12], [px + 0.16, bt - 0.03]], [[px + 0.1, bt + 0.09], [px + 0.2, bt - 0.02]]], { w: 0.01, t: 0.005, m: red, z: z + s * 0.0155 });
    trussPlate(r, [[bx - 0.01, bt - 0.03], [bx + 0.12, bt - 0.03], [bx + 0.15, bt + 0.14], [bx + 0.125, bt + 0.14]], [[[bx + 0.04, bt - 0.02], [bx + 0.12, bt + 0.03]], [[bx + 0.08, bt + 0.05], [bx + 0.13, bt + 0.06]]], { w: 0.01, t: 0.005, m: red, z: z - s * 0.0155 });
    // Hub: silver bolt-circle flange on the dead axle.
    disc(r, px, py, z + s * 0.024, 0.036, 0.012, raw, 36); disc(r, px, py, z + s * 0.031, 0.013, 0.006, STEEL, 24); disc(r, px, py, z + s * 0.034, 0.006, 0.005, BLACK, 6); for (let i = 0; i < 6; i++) disc(r, px + Math.cos(i * Math.PI / 3) * 0.026, py + Math.sin(i * Math.PI / 3) * 0.026, z + s * 0.031, 0.0036, 0.004, BLACK, 8);
    // Black sponsor skin, and the small one with the bolt row over the intake gearing.
    const pz = tz + 0.02, zo = s * (pz + 0.0026);
    cutPlate(r, [[px - 0.24, bt + 0.006], [px + 0.155, bt + 0.006], [px + 0.155, bt + 0.175], [px + 0.075, py - 0.05], [px - 0.07, py - 0.05]], 0.004, skin, s * pz);
    cutPlate(r, [[bx - 0.01, bt], [bx + 0.16, bt], [bx + 0.085, bt + 0.075], [bx + 0.055, bt + 0.075]], 0.004, skin, s * (pz + 0.006)); for (let i = 0; i < 6; i++) disc(r, bx + 0.065 + i * 0.0085, bt + 0.02 + i * 0.0085, s * (pz + 0.009), 0.0028, 0.002, white, 8);
    const t = (n: string, x: number, y: number, w: number, h: number, font = '900 $px sans-serif') => sideText(r, n, px + x, bt + y, zo, w, h, { font });
    if (s > 0) {
      for (const [w, m, d] of [[0.092, white, 0.0018], [0.084, skin, 0.0021]] as const) box(r, w, w, 0.0008, m, px + 0.004, bt + 0.23, s * (pz + d)); t('gm', 0.004, 0.232, 0.066, 0.052, '700 $px sans-serif'); box(r, 0.022, 0.004, 0.001, white, px + 0.018, bt + 0.203, zo);
      cogBadge(r, 'WCP', px - 0.1, bt + 0.085, zo, 0.041);
      cutPlate(r, [[px - 0.045, bt + 0.068], [px + 0.025, bt + 0.068], [px + 0.036, bt + 0.09], [px + 0.02, bt + 0.08], [px - 0.036, bt + 0.08], [px - 0.047, bt + 0.095]], 0.001, white, zo); cutPlate(r, [[px - 0.026, bt + 0.09], [px + 0.014, bt + 0.09], [px + 0.019, bt + 0.116], [px - 0.022, bt + 0.12]], 0.001, white, zo); box(r, 0.002, 0.045, 0.001, white, px - 0.004, bt + 0.105, zo);
      arcRib(r, px + 0.1, bt + 0.115, 0.0195, 0.008, 0.3, 5.4, 0.001, white, zo); box(r, 0.018, 0.007, 0.001, white, px + 0.108, bt + 0.113, zo); t('GO BEYOND', 0.099, 0.077, 0.088, 0.017); t('GROUP', 0.099, 0.058, 0.03, 0.008);
    } else {
      t('Rotary', 0.03, 0.27, 0.058, 0.02, '700 $px sans-serif'); gear(r, px - 0.022, bt + 0.275, zo, 0.017, 24, 0.0012, white, 6); arcRib(r, px - 0.035, bt + 0.2, 0.025, 0.004, 0, 6.28, 0.001, white, zo); t('HALL OF FAME', -0.035, 0.2, 0.044, 0.008);
      t('DSBN', 0.055, 0.19, 0.034, 0.012); for (let i = 0; i < 3; i++) arcRib(r, px + 0.02, bt + 0.182, 0.008 + i * 0.006, 0.0035, 0, Math.PI, 0.001, white, zo);
      t('ONTARIO POWER', -0.04, 0.125, 0.115, 0.021); t('GENERATION', -0.06, 0.106, 0.075, 0.014); t('THE', 0.115, 0.075, 0.018, 0.009); t('STICKS', 0.1, 0.055, 0.062, 0.02, '500 $px sans-serif'); t('E.S. FOX', -0.03, 0.055, 0.066, 0.024); t('CONSTRUCTORS', -0.03, 0.036, 0.05, 0.007);
    }
    // Arm drive: Kraken gearbox low on the A-frame, chain up to the large sprocket on the arm.
    const cz = s * (tz - 0.034); kraken(r, 0.18, bt + 0.055, s * (tz - 0.075), 'z', s > 0 ? 1 : -1); gear(r, 0.18, bt + 0.055, cz, 0.018, 14, 0.008, STEEL, 0);
    chainRun(r, [0.197, bt + 0.057, cz], [px + 0.108, py - 0.02, cz], BLACK); chainRun(r, [0.165, bt + 0.065, cz], [px - 0.075, py - 0.076, cz], BLACK);
  }
  disc(r, px, py, 0, 0.0127, 2 * tz + 0.03, BLACK, 20);
  for (const [x, y] of [[bx + 0.02, bt + 0.012], [fx - 0.015, bt + 0.0]]) beam(r, [x, y, -tz], [x, y, tz], 0.0254, 0.0254, redTube);

  // Front face: red bow-tie crossbar with LEDs, camera and amber light, black SIMBOT SKYFALL panel (square to the legs).
  const slope = new THREE.Vector3(px + 0.032 - fx, py - bt, 0).normalize(), face = pivot(r, fx + 0.012, bt - 0.005);
  face.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), slope, new THREE.Vector3(slope.y, -slope.x, 0)));
  box(face, 2 * tz + 0.045, 0.095, 0.004, skin, 0, 0.075, 0.004); sign(face, 'SIMBOT', -0.125, 0.077, 0.0075, 0.16, 0.05, { font: 'italic 900 $px sans-serif' }); sign(face, 'SKYFALL', 0.125, 0.077, 0.0075, 0.17, 0.05, { font: 'italic 900 $px sans-serif' });
  const badge = pivot(face, 0, 0.077, 0.0068); cutPlate(badge, [[-0.024, 0.027], [-0.02, -0.014], [0, -0.03], [0.02, -0.014], [0.024, 0.027], [0.011, 0.021], [0, 0.028], [-0.011, 0.021]], 0.0008, white, 0, [[[-0.018, 0.005], [-0.005, 0.0], [-0.005, 0.004], [-0.018, 0.011]], [[0.005, 0.0], [0.018, 0.005], [0.018, 0.011], [0.005, 0.004]], [[-0.007, -0.021], [0.007, -0.021], [0.007, -0.008], [-0.007, -0.008]]]); // faction-style face mark
  cutPlate(face, [[-tz, 0.155], [-0.12, 0.175], [0.12, 0.175], [tz, 0.155], [tz, 0.225], [0.1, 0.205], [-0.1, 0.205], [-tz, 0.225]], 0.004, red, 0.0, [], Array.from({ length: 16 }, (_, i) => [(i < 8 ? -1 : 1) * (tz - 0.02 - (i % 8) * 0.013), 0.175 + (i % 2) * 0.012, 0.003] as [number, number, number]));
  for (let i = 0; i < 17; i++) { const x = -tz + 0.012 + i * (2 * tz - 0.024) / 16; if (Math.abs(x) > 0.03) box(face, 0.011, 0.009, 0.003, mat(0xe9f3ff, { emissive: 0xbcd8ff }), x, 0.2 + 0.018 * Math.max(0, (Math.abs(x) - 0.1) / (tz - 0.1)), 0.004); }
  for (const s of [-1, 1]) ledStrip(face, [s * (tz + 0.004), 0.1, 0.006], [s * (tz + 0.004), 0.215, 0.006], 0xdcebff);
  box(face, 0.05, 0.045, 0.022, BLACK, 0, 0.187, 0.012); wire(face, [[0, 0.165, 0.01], [0.02, 0.13, -0.02], [0.08, 0.09, -0.05]], 0x141517, 0.003);

  // ── Arm, drawn in the launch frame: +x = where the NOTE leaves, from the team's side sketch (inches from the hinge) ──
  const arm = pivot(r, px, py); arm.name = 'skyfall-shooter-arm';
  const az = 0.172, path = 0.108, fxA = -0.071, sprZ = tz - 0.034;
  for (const s of [-1, 1]) {
    const z = s * (tz - 0.055);
    // Main beam: plated 2x1 through the hinge, with the wrap-around sprocket guard.
    cutPlate(arm, [[-0.32, 0.028], [-0.085, -0.012], [-0.03, -0.045], [0.03, -0.04], [0.05, 0.0], [0.03, 0.04], [-0.05, 0.05], [-0.31, 0.082]], 0.014, raw, z, [], [[0, 0, 0.0135]]);
    for (let i = 0; i < 15; i++) disc(arm, -0.3 + (i % 8) * 0.031, (i < 8 ? 0.036 : 0.066) - (i % 8) * 0.0035, z, 0.0028, 0.0165, i % 3 ? BLACK : STEEL, 6);
    gear(arm, 0, 0, s * sprZ, 0.108, 64, 0.005, raw, 0); arcRib(arm, 0, 0, 0.111, 0.007, -0.9, 3.3, 0.009, BLACK, s * sprZ); disc(arm, 0, 0, s * (sprZ + 0.004), 0.03, 0.006, BLACK, 24);
    arcRib(arm, 0, 0, 0.075, 0.034, -0.35, 2.6, 0.004, raw, s * (sprZ + 0.012)); cutPlate(arm, [[-0.31, 0.046], [-0.06, 0.012], [-0.075, 0.058], [-0.31, 0.078]], 0.004, raw, s * (sprZ + 0.012));
    // Slotted "feather" side plates carrying the wheels and rollers.
    const slots: [P2, P2][] = [[[-0.35, 0.06], [-0.2, 0.185]], [[-0.29, 0.05], [-0.13, 0.17]], [[-0.23, 0.045], [-0.1, 0.13]], [[-0.17, 0.035], [-0.09, 0.085]], [[-0.385, 0.1], [-0.3, 0.19]], [[-0.1, 0.17], [-0.045, 0.1]], [[-0.13, 0.13], [-0.045, 0.1]], [[-0.1, 0.03], [-0.045, 0.1]]];
    trussPlate(arm, [[-0.408, 0.095], [-0.37, 0.045], [-0.31, 0.028], [-0.1, 0.018], [-0.045, 0.022], [-0.03, 0.055], [-0.034, 0.17], [-0.055, 0.195], [-0.1, 0.19], [-0.2, 0.188], [-0.33, 0.196], [-0.405, 0.15]], slots, { w: 0.0095, t: 0.0055, m: raw, z: s * az, bosses: [[fxA, 0.165, 0.02], [fxA, 0.051, 0.02], [-0.168, 0.051, 0.015], [-0.27, 0.165, 0.015], [-0.34, 0.155, 0.015], [-0.34, 0.066, 0.015], [-0.39, 0.115, 0.015]] });
    for (const [x, y] of [[fxA, 0.165], [fxA, 0.051], [-0.168, 0.051], [-0.27, 0.165], [-0.34, 0.155], [-0.34, 0.066], [-0.39, 0.115]]) bearing(arm, x, y, s * (az + 0.0045), 0.0125);
    for (const [x, y] of [[-0.25, 0.03], [-0.13, 0.02]]) disc(arm, x, y, s * (az + (tz - 0.055 - az) / 2), 0.007, tz - 0.055 - az, STEEL, 8);
    beltRun(arm, [-0.34, 0.155], [-0.39, 0.115], s * (az + 0.012), 0.017, 0.013, 0.009); beltRun(arm, [-0.34, 0.066], [-0.39, 0.115], s * (az + 0.021), 0.012, 0.015, 0.007); beltRun(arm, [-0.168, 0.051], [-0.34, 0.066], s * (az - 0.009), 0.012, 0.012, 0.008);
    kraken(arm, -0.132, 0.165, s * 0.1, 'z', s > 0 ? 1 : -1); beltRun(arm, [-0.132, 0.165], [fxA, 0.165], s * (az - 0.011), 0.013, 0.013, 0.01); kraken(arm, -0.125, 0.022, s * 0.1, 'z', s > 0 ? 1 : -1); beltRun(arm, [-0.125, 0.022], [fxA, 0.051], s * (az - 0.011), 0.013, 0.013, 0.01);
    cutPlate(arm, [[-0.115, 0.075], [-0.06, 0.1], [-0.085, 0.125], [-0.135, 0.1]], 0.004, red, s * (az - 0.018));
    // Hook tip that lands on the chain when the arm swings up over the back [EST].
    const h = cutPlate(arm, [[-0.31, 0.05], [-0.43, 0.012], [-0.497, 0.0], [-0.503, -0.045], [-0.49, -0.05], [-0.478, -0.018], [-0.43, -0.012], [-0.32, 0.024]], 0.007, raw, s * (tz - 0.075)); h.name = `skyfall-climb-hook-${s}`;
  }
  // Front crossbar with triangle pockets (behind the hinge in the hanging photo) and the tail / lid cross pieces.
  const cross = pivot(arm, 0.066, 0.03); cross.rotation.y = Math.PI / 2; trussPlate(cross, [[-tz + 0.06, -0.022], [tz - 0.06, -0.022], [tz - 0.06, 0.022], [-tz + 0.06, 0.022]], Array.from({ length: 12 }, (_, i): [P2, P2] => [[-0.17 + i * 0.0283, i % 2 ? 0.018 : -0.018], [-0.1417 + i * 0.0283, i % 2 ? -0.018 : 0.018]]), { w: 0.006, t: 0.004, m: raw });
  for (const s of [-1, 1]) { beam(arm, [0.066, 0.03, s * (tz - 0.06)], [0.012, 0.03, s * (tz - 0.057)], 0.044, 0.006, raw); box(arm, 0.01, 0.046, 0.035, BLACK, 0.066, 0.03, s * 0.13); }
  for (const [x, y] of [[-0.2, 0.18], [-0.32, 0.03], [-0.05, 0.028]]) disc(arm, x, y, 0, 0.0065, 2 * az, STEEL, 6);
  box(arm, 0.17, 0.003, 2 * az - 0.012, mat(0xd6dade, { metal: 0, rough: 0.15, opacity: 0.4 }), -0.235, 0.076, 0); box(arm, 0.15, 0.003, 2 * az - 0.012, raw, -0.2, 0.142, 0);
  const lid = pivot(arm, -0.215, 0.186); lid.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)));
  cutPlate(lid, [[-az, -0.03], [-0.1, 0.0], [0.1, 0.0], [az, -0.03], [az, 0.02], [0.12, 0.05], [-0.12, 0.05], [-az, 0.02]], 0.003, raw); sign(lid, 'BARLOW', 0, 0.024, 0.0045, 0.15, 0.036, { color: '#111315', background: '#f4f5f6', font: '900 $px sans-serif' });
  limelight(arm, -0.27, 0.215, -0.04, -0.25, Math.PI); box(arm, 0.05, 0.02, 0.05, BLACK, -0.262, 0.193, -0.04);
  const fly = [0.165, 0.051].map(y => flywheels(arm, fxA, y, { zs: [-0.09, 0.09], r: 0.0508, w: 0.05, half: az, tread: orange, hub: BLACK, grooves: 1 }));
  const rol = ([[-0.168, 0.051, 0.0165], [-0.27, 0.165, 0.0165], [-0.34, 0.066, 0.0185], [-0.34, 0.158, 0.014], [-0.39, 0.115, 0.021]] as const).map(([x, y, q]) => gripTube(arm, x, y, q, 2 * az - 0.012, RUBBER, { ends: NYLON }));
  // Split loom from the A-frame over the arm; red spiral wrap at the front. The two halves meet on the hinge, so it stays whole
  // at every arm angle.
  wire(r, [[px + 0.03, bt + 0.12, -tz + 0.085], [px + 0.045, py - 0.07, -tz + 0.085], [px, py, -tz + 0.085]], 0x111214, 0.009);
  wire(arm, [[0, 0, -tz + 0.085], [0.028, 0.06, -tz + 0.085], [0.02, 0.13, -az + 0.005], [-0.02, 0.2, -az + 0.03], [-0.14, 0.205, -0.12], [-0.25, 0.2, -0.05]], 0x111214, 0.0085);
  wire(arm, [[0.07, 0.03, 0.1], [0.095, -0.03, 0.13], [0.05, -0.07, 0.17], [0.01, -0.03, tz - 0.07]], 0xd8261f, 0.0065); harness(arm, [[-0.08, 0.12, 0.155], [-0.18, 0.1, 0.16], [-0.3, 0.115, 0.155]], 0.005);

  const held = pivot(arm, -0.225, path); held.name = 'skyfall-note-throat'; // front edge just short of the wheels, tail on the end roller
  const muzzle = pivot(arm, 0.02, path), ampExit = pivot(arm, -0.5, 0.02), stow = 0.58;
  const climbAnchor = pivot(arm, -0.497, -0.03);
  ampExit.name = 'skyfall-amp-exit'; ampExit.rotation.z = Math.PI + 0.45; // back under the end roller at (-.39, .115)
  const turn = armJoint('skyfall-1114');
  let ang = stow, amping = false; arm.rotation.z = ang;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, noteGuide: straightChannel(held, 0.304), // clear width between the arm's plates
    climbAnchor,
    amp: { exit: ampExit, yaw: Math.PI, trapYaw: 0, path: () => [flowAt(k, arm, -0.26, path, 0), flowAt(k, arm, -0.4, 0.065, 0)] },
    lightAt: [f * (fx - 0.028), bt + 0.135, f * -0.13],
    // Under the bumper, up round the black end rollers and along the arm; the AMP goes back out of that end.
    flow: {
      intake: () => [...underBumperEntry(k, 0.025), flowAt(k, arm, -0.385, 0.075, 0), flowAt(k, arm, -0.31, path, 0)],
      feed: () => [flowAt(k, held), flowAt(k, muzzle)],
    },
    update(s) {
      base.update(s); intake.update(s); amping = !!s.amp;
      const want = s.climb > 0.5 ? -Math.PI / 2 : s.climb > 0.05 ? stow + 0.1 : amping ? -0.41 : s.enabled && (s.aiming || s.firing > 0) ? s.hood : stow;
      ang = turn(ang, want, s.dt); arm.rotation.z = ang;
      const fs = s.enabled ? 40 + 50 * s.firing : 0, run = s.enabled && (s.intaking || s.firing > 0) ? (amping ? -28 : 28) : 0;
      spin(fly[0], fs, s.dt); spin(fly[1], -fs, s.dt);
      rol.forEach((x, i) => spin(x, i % 2 ? run : -run, s.dt));
    },
  };
});
