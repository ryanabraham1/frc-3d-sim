import * as THREE from 'three';
import { bar, box, drivebase, flowAt, ledStrip, mat, overRollers, pivot, registerRobotModel, spin, tubeMat, underBumperEntry, wire, type ModelKit } from '@engine/robot/models';
import { ARM_SWING_RATE, LIFT_RATE, scoringSlew } from '@engine/robot/scoringReadiness';
import { inch } from '@engine/units';
import { arcRib, beam, bearing, bellyElectronics, beltRun, BLACK, cutPlate, disc, flexShaft, floorIntake, flywheels, gear, gripTube, harness, kraken, limelight, NYLON, prepareParts, RUBBER, STEEL, trussPlate, zigzag, type P2 } from './crescendoParts';

/**
 * 4522 Team SCREAM AXL (2024).
 *
 * Sources: TBA 4522/2024 photos UgkDVef (pit, from above) and qHK7oVS (elevator up at the TRAP); studio photos in the Chief Delphi
 * Open Alliance thread 457550. Written archetype: the same thread and the Onshape "How Team SCREAM Designs Winning Robots".
 *  - Archetype: ELEVATOR carrying a PITCHING SHOOTER HEAD, no turret.
 *  - Scoring end: four big wheels (front, over the battery, Limelight and braces). Intake end: opposite (back), where the pit
 *    photo shows the belted roller plates; a roller tray with a slanted end wing runs back from the head on that side.
 *  - AMP and TRAP: out of that rear wing, wheels away from the wall. Reveal video EDsLU8u4JzQ 38.5-40.7 s: backs its intake
 *    end to the AMP, two-stage lift up, head tipped so the wing slopes down about 15 deg into the opening, NOTE out under the
 *    end roller. TRAP the same with the head level (qHK7oVS, 47-50 s). Lift heights and wing length are [EST] from those frames.
 *  - Colours: raw perforated aluminium everywhere (no dark or gold frame), one grey and one off-white wheel per shaft, yellow
 *    pulley flanges, black carbon tubes beside the uprights, black looms, tan / bronze plates on top of the leaning arms.
 *  - Climber: winch drum by the elevator foot and a leaning arm per side with a bronze hook plate; that the arm tube telescopes
 *    is [EST]. LED strips on the front braces (qHK7oVS).
 *  - Height ~26 in, scaled from the pit photo against the frame [EST]. Capacity 1 NOTE (G409).
 */
const AMP_TILT = 0.26;
registerRobotModel('axl-4522', (k: ModelKit) => {
  prepareParts();
  const { frameLength: L, frameWidth: W, bumperTop: bt, height: H } = k.config, f = -k.groundSide;
  const raw = mat(0xc8cdd2, { metal: 0.72, rough: 0.32 }), rawTube = tubeMat(0xc8cdd2), grey = mat(0x5d6063, { metal: 0, rough: 0.85 }), pale = mat(0xd5d6cb, { metal: 0, rough: 0.7 }), bronze = mat(0xa28c5c, { metal: 0.65, rough: 0.35 }), yellow = mat(0xe8b820, { metal: 0, rough: 0.5 }), wago = mat(0xf07a1e, { metal: 0, rough: 0.5 });
  const base = drivebase(k, { tube: rawTube, motorRing: 0xc8cdd2 }), intake = floorIntake(k, { plate: raw });
  const r = pivot(k.visual, 0, 0); if (f < 0) r.rotation.y = Math.PI; // drawn with the shooter end at +x
  bellyElectronics(k, { x: f * 0.13, flip: f < 0, pdh: 0x7d1c17 });
  const wz = W / 2, uz = wz - 0.045, ux = -0.045, top = H - 0.02;

  // ── Deck: perforated rails, clear module covers with round openings, cross bracing, black strap tubes ──
  for (const s of [-1, 1]) {
    beam(r, [-L / 2 + 0.01, bt + 0.004, s * (wz - 0.0135)], [L / 2 - 0.01, bt + 0.004, s * (wz - 0.0135)], 0.0254, 0.0254, rawTube);
    for (const e of [-1, 1]) {
      const g = pivot(r, e * (L / 2 - 0.09), bt + 0.018, s * (wz - 0.09)); g.rotation.x = Math.PI / 2;
      cutPlate(g, [[-0.075, -0.075], [0.075, -0.075], [0.075, 0.075], [-0.075, 0.075]], 0.004, mat(0xdfe6ea, { opacity: 0.35, metal: 0, rough: 0.08 }), 0, [], [[0, 0, 0.03]]);
      arcRib(g, 0, 0, 0.066, 0.012, 0, Math.PI * 2, 0.006, raw, -0.003); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.2; bar(g, [Math.cos(a) * 0.02, Math.sin(a) * 0.02, -0.003], [Math.cos(a) * 0.066, Math.sin(a) * 0.066, -0.003], 0.006, raw); } disc(g, 0, 0, -0.003, 0.022, 0.008, raw, 20);
      for (const d of [-1, 1]) { const w = box(r, 0.024, 0.009, 0.014, wago, e * (L / 2 - 0.1) + d * 0.026, bt + 0.028, s * (wz - 0.15)); w.rotation.y = d * 0.5; }
      wire(r, [[e * (L / 2 - 0.13), bt + 0.028, s * (wz - 0.15)], [e * (L / 2 - 0.16), bt + 0.05, s * (wz - 0.12)], [e * (L / 2 - 0.1), bt + 0.026, s * (wz - 0.07)]], 0xe0c020, 0.0018); wire(r, [[e * (L / 2 - 0.12), bt + 0.028, s * (wz - 0.155)], [e * (L / 2 - 0.19), bt + 0.04, s * (wz - 0.16)], [e * (L / 2 - 0.24), bt - 0.03, s * (wz - 0.15)]], 0x3a9a46, 0.0018);
    }
    // Black roll with the bumper strap along the outside rail.
    beam(r, [-0.15, bt + 0.024, s * (wz - 0.012)], [0.2, bt + 0.024, s * (wz - 0.012)], 0.014, 0.014, BLACK);
  }
  for (const x of [-L / 2 + 0.0135, L / 2 - 0.0135, 0.06]) beam(r, [x, bt + 0.004, -wz + 0.02], [x, bt + 0.004, wz - 0.02], 0.0254, 0.0254, rawTube);

  // ── Elevator: 2x1 perforated uprights, machined top blocks, carbon tubes behind, cross tube and front braces ──
  const crossY = bt + 0.165, brX = L / 2 - 0.03;
  for (const s of [-1, 1]) {
    const z = s * uz;
    beam(r, [ux, bt - 0.02, z], [ux, top - 0.03, z], 0.0508, 0.0254, rawTube); cutPlate(r, [[ux - 0.03, top - 0.075], [ux + 0.032, top - 0.075], [ux + 0.032, top - 0.012], [ux + 0.022, top], [ux - 0.03, top]], 0.03, raw, z, [], [[ux + 0.012, top - 0.02, 0.005], [ux - 0.012, top - 0.02, 0.005]]);
    for (const d of [-1, 1]) for (let i = 0; i < 3; i++) disc(r, ux + d * 0.018, top - 0.066 + i * 0.011, s * (uz + 0.016), 0.0032, 0.003, BLACK, 6);
    for (const d of [0, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, top - bt - 0.03, 14), BLACK); c.position.set(ux - 0.052 - d * 0.026, (top + bt) / 2 - 0.01, z); r.add(c); }
    box(r, 0.06, 0.042, 0.03, NYLON, ux - 0.066, top - 0.018, z); box(r, 0.058, 0.03, 0.03, NYLON, ux - 0.066, bt + 0.02, z); cutPlate(r, [[ux - 0.05, top - 0.07], [ux + 0.0, top - 0.07], [ux + 0.0, top - 0.035], [ux - 0.07, top + 0.004], [ux - 0.09, top + 0.004]], 0.004, raw, s * (uz + 0.017));
    // Mid-height bracket: cross tube plate, long front brace with LED strip, foot gusset.
    trussPlate(r, [[ux - 0.02, crossY - 0.03], [ux + 0.115, crossY - 0.022], [ux + 0.125, crossY + 0.012], [ux - 0.02, crossY + 0.03]], zigzag([ux, crossY - 0.026], [ux + 0.11, crossY - 0.02], [ux, crossY + 0.026], [ux + 0.11, crossY + 0.012], 5), { w: 0.007, t: 0.005, m: raw, z: s * (uz - 0.016) });
    const bz = s * 0.095; beam(r, [ux + 0.105, crossY, bz], [brX - 0.012, bt + 0.024, bz], 0.0254, 0.0254, rawTube); ledStrip(r, [ux + 0.125, crossY + 0.012, bz], [brX - 0.04, bt + 0.056, bz], k.alliance === 'red' ? 0xff7a6a : 0x7ab8ff);
    cutPlate(r, [[brX - 0.075, bt + 0.012], [brX + 0.02, bt + 0.012], [brX + 0.012, bt + 0.032], [brX - 0.03, bt + 0.062], [brX - 0.062, bt + 0.052]], 0.004, raw, bz + s * 0.015); disc(r, brX - 0.035, bt + 0.04, bz + s * 0.018, 0.004, 0.004, BLACK, 6);
    trussPlate(r, [[ux + 0.03, bt + 0.01], [ux + 0.17, bt + 0.01], [ux + 0.03, bt + 0.09]], [[[ux + 0.03, bt + 0.045], [ux + 0.09, bt + 0.01]]], { w: 0.01, t: 0.005, m: raw, z: s * (uz - 0.016) });
    // Winch drum and shaft at the elevator's foot.
    const dr = s * (uz - 0.06); disc(r, ux + 0.085, bt + 0.04, dr, 0.03, 0.03, raw, 28); for (let i = 0; i < 4; i++) disc(r, ux + 0.085, bt + 0.04, dr + (i - 1.5) * 0.0085, 0.0325, 0.002, STEEL, 28); disc(r, ux + 0.085, bt + 0.04, s * (uz - 0.03), 0.008, 0.045, STEEL, 6); disc(r, ux + 0.085, bt + 0.04, s * (uz - 0.036), 0.016, 0.006, raw, 18);
    kraken(r, ux + 0.085, bt + 0.04, s * (uz - 0.16), 'z', s > 0 ? 1 : -1);
  }
  beam(r, [ux + 0.112, crossY, -uz + 0.012], [ux + 0.112, crossY, uz - 0.012], 0.0254, 0.0254, rawTube); disc(r, ux + 0.06, crossY - 0.05, 0, 0.0095, 2 * uz - 0.03, BLACK, 14); for (const d of [-0.02, 0.02]) disc(r, ux + d, bt + 0.05, 0, 0.007, 2 * uz - 0.02, STEEL, 12);
  limelight(r, L / 2 - 0.1, bt + 0.075, -wz + 0.12, 0.45); box(r, 0.07, 0.004, 0.09, BLACK, L / 2 - 0.12, bt + 0.032, -wz + 0.12); box(r, 0.02, 0.05, 0.03, BLACK, L / 2 - 0.12, bt + 0.055, -wz + 0.12);

  // Leaning arms behind the elevator with bronze hook plates; the inner tube runs out for the climb.
  const armA = new THREE.Vector3(-0.31, 1, 0).normalize(), armLen = (H - bt - 0.02) / armA.y - 0.02;
  const arms = [-1, 1].map(s => {
    const g = pivot(r, ux - 0.115, bt + 0.0, s * uz); g.rotation.z = Math.atan2(armA.y, armA.x) - Math.PI / 2; // local +y runs up the arm
    beam(g, [0, 0, 0], [0, armLen * 0.86, 0], 0.0254, 0.0254, rawTube);
    trussPlate(r, [[ux - 0.155, bt - 0.02], [ux - 0.035, bt - 0.02], [ux - 0.085, bt + 0.07], [ux - 0.15, bt + 0.07]], [[[ux - 0.15, bt], [ux - 0.08, bt + 0.05]]], { w: 0.012, t: 0.005, m: raw, z: s * (uz + 0.017), bosses: [[ux - 0.115, bt + 0.01, 0.017]] });
    cutPlate(g, [[-0.013, 0.13], [-0.065, 0.14], [-0.065, 0.215], [-0.013, 0.235]], 0.003, raw, s * 0.0145, [], [[-0.055, 0.15, 0.003], [-0.055, 0.205, 0.003], [-0.035, 0.18, 0.003]]);
    bar(r, [ux - 0.15, bt + 0.09, s * (uz - 0.02)], [-L / 2 + 0.02, bt + 0.014, s * (uz - 0.02)], 0.014, raw);
    const m = pivot(g, 0, 0); box(m, 0.02, armLen * 0.9, 0.02, raw, 0, armLen * 0.45, 0); box(m, 0.0262, 0.05, 0.0262, raw, 0, armLen - 0.05, 0);
    const tip = pivot(m, 0, armLen - 0.03); tip.rotation.z = -g.rotation.z;
    for (const d of [-1, 1]) cutPlate(tip, [[-0.02, -0.03], [0.012, -0.03], [0.018, 0.0], [0.085, 0.01], [0.085, 0.018], [0.01, 0.03], [-0.02, 0.03]], 0.003, bronze, d * 0.0155, [], [[-0.004, 0.016, 0.003], [-0.004, -0.018, 0.003]]);
    box(tip, 0.004, 0.06, 0.03, bronze, -0.019, 0, 0); box(tip, 0.07, 0.003, 0.03, bronze, 0.045, 0.012, 0); disc(tip, 0.075, 0.006, 0, 0.005, 0.038, STEEL, 12);
    return m;
  });

  // ── Under-belly transfer to the head: belted roller plates at the back ──
  const tr: P2[] = [[-L / 2 + 0.085, bt + 0.035], [-L / 2 + 0.15, bt + 0.075], [-L / 2 + 0.205, bt + 0.11]], iz = uz - 0.085;
  for (const s of [-1, 1]) {
    trussPlate(r, [[-L / 2 + 0.045, bt - 0.02], [-L / 2 + 0.23, bt - 0.02], [-L / 2 + 0.235, bt + 0.125], [-L / 2 + 0.195, bt + 0.14], [-L / 2 + 0.05, bt + 0.055]], zigzag([-L / 2 + 0.06, bt - 0.01], [-L / 2 + 0.225, bt - 0.01], [-L / 2 + 0.07, bt + 0.055], [-L / 2 + 0.22, bt + 0.125], 6), { w: 0.0085, t: 0.005, m: raw, z: s * iz, bosses: tr.map(([x, y]) => [x, y, 0.016]) });
    for (const [x, y] of tr) { bearing(r, x, y, s * (iz + 0.004), 0.0125); disc(r, x, y, s * (iz + 0.009), 0.0165, 0.002, yellow, 18); } beltRun(r, tr[0], tr[1], s * (iz + 0.013), 0.0125, 0.0125, 0.008); beltRun(r, tr[1], tr[2], s * (iz - 0.01), 0.0125, 0.0125, 0.008);
    bar(r, [-L / 2 + 0.14, bt - 0.015, s * iz], [-L / 2 + 0.14, bt - 0.0, s * (wz - 0.03)], 0.018, raw);
  }
  const lift = tr.map(([x, y], i) => gripTube(r, x, y, i ? 0.0165 : 0.0185, 2 * iz - 0.012)); kraken(r, -L / 2 + 0.17, bt + 0.02, iz - 0.075);
  harness(r, [[-0.12, bt + 0.01, 0.12], [-0.02, bt + 0.03, 0.05], [0.07, bt - 0.02, 0.1], [0.14, bt - 0.02, 0.02]], 0.006);

  // ── Middle stage, moving stage and shooter head ──
  const mid = pivot(r, 0, 0); mid.name = 'axl-middle-stage';
  for (const s of [-1, 1]) beam(mid, [ux - 0.027, bt + 0.03, s * (uz - 0.032)], [ux - 0.027, top - 0.03, s * (uz - 0.032)], 0.0254, 0.0254, rawTube);
  for (const y of [bt + 0.045, top - 0.045]) beam(mid, [ux - 0.027, y, -uz + 0.045], [ux - 0.027, y, uz - 0.045], 0.0127, 0.0254, rawTube);
  const stage = pivot(r, 0, 0), sz2 = uz - 0.032;
  for (const s of [-1, 1]) { beam(stage, [ux, bt + 0.03, s * sz2], [ux, top - 0.03, s * sz2], 0.0254, 0.0254, rawTube); for (const y of [bt + 0.05, top - 0.1]) disc(stage, ux + 0.012, y, s * (sz2 + 0.013), 0.011, 0.012, STEEL, 14); }
  const crown = pivot(stage, ux, top - 0.014); crown.rotation.y = Math.PI / 2; trussPlate(crown, [[-sz2 - 0.012, -0.014], [sz2 + 0.012, -0.014], [sz2 + 0.012, 0.014], [-sz2 - 0.012, 0.014]], zigzag([-sz2, -0.012], [sz2, -0.012], [-sz2, 0.012], [sz2, 0.012], 17), { w: 0.005, t: 0.0254, m: raw });
  const hx = ux + 0.03, hy = top - 0.155, head = pivot(stage, hx, hy), hz = sz2 - 0.05; head.name = 'axl-shooter-head';
  const wh: P2[] = [[0.155, 0.056], [0.155, -0.056]];
  for (const s of [-1, 1]) {
    trussPlate(head, [[0.172, 0.082], [0.135, 0.086], [-0.05, 0.05], [-0.072, 0.0], [-0.05, -0.06], [0.03, -0.088], [0.135, -0.086], [0.176, -0.076], [0.18, -0.045], [0.13, 0.0], [0.18, 0.045]], [[[0.13, 0.0], [-0.05, 0.05]], [[0.13, 0], [-0.05, -0.05]], [[0.13, 0], [0.04, -0.085]], [[0.13, 0], [0.05, 0.068]], [[0.0, 0.0], [0.0, 0.06]], [[0, 0], [0.0, -0.075]], [[-0.068, 0.0], [0.13, 0.0]], [[0.04, -0.085], [0.05, 0.068]]], { w: 0.0085, t: 0.006, m: raw, z: s * hz, bosses: [[0, 0, 0.026], [wh[0][0], wh[0][1], 0.019], [wh[1][0], wh[1][1], 0.019], [0.03, -0.066, 0.016], [-0.045, 0.028, 0.014], [-0.045, -0.034, 0.014]] });
    disc(head, 0, 0, s * (hz + (sz2 - hz) / 2 - 0.006), 0.012, sz2 - hz, STEEL, 16);
    // Big black pitch sprocket with its chain guard, flywheel belts with yellow pulley flanges.
    arcRib(head, 0, 0, 0.082, 0.014, 0, Math.PI * 2, 0.01, BLACK, s * (hz + 0.018)); for (let i = 0; i < 40; i++) { const a = i * Math.PI / 20, t = box(head, 0.006, 0.006, 0.008, BLACK, Math.cos(a) * 0.084, Math.sin(a) * 0.084, s * (hz + 0.018)); t.rotation.z = a; } for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.3; bar(head, [0, 0, s * (hz + 0.018)], [Math.cos(a) * 0.072, Math.sin(a) * 0.072, s * (hz + 0.018)], 0.01, NYLON); }
    for (const [x, y] of [...wh, [0.03, -0.066] as P2]) { bearing(head, x, y, s * (hz + 0.004), 0.0135); disc(head, x, y, s * (hz + 0.0085), 0.0175, 0.002, yellow, 20); disc(head, x, y, s * (hz + 0.0195), 0.0175, 0.002, yellow, 20); }
    beltRun(head, [0.03, -0.066], wh[s > 0 ? 0 : 1], s * (hz + 0.014), 0.0135, 0.0135, 0.008); kraken(head, 0.03, s > 0 ? -0.066 : -0.06, s * (hz - 0.078), 'z', s > 0 ? 1 : -1);
    // Roller tray behind the uprights and the slanted wing with the end roller: AMP and TRAP leave between its last two rollers.
    trussPlate(head, [[-0.055, 0.06], [-0.055, -0.062], [-0.2, -0.062], [-0.232, -0.045], [-0.232, 0.03], [-0.2, 0.062]], zigzag([-0.065, -0.055], [-0.215, -0.055], [-0.065, 0.055], [-0.215, 0.055], 5), { w: 0.0085, t: 0.005, m: raw, z: s * (hz - 0.012), bosses: [[-0.12, 0.044, 0.013], [-0.19, 0.044, 0.013], [-0.12, -0.044, 0.013], [-0.215, -0.044, 0.014]] });
    trussPlate(head, [[-0.2, -0.062], [-0.232, -0.06], [-0.315, 0.052], [-0.31, 0.074], [-0.286, 0.074], [-0.2, 0.0]], [[[-0.21, -0.03], [-0.29, 0.06]]], { w: 0.0085, t: 0.005, m: raw, z: s * (hz - 0.004), bosses: [[-0.298, 0.06, 0.014]] });
    beltRun(head, [-0.045, -0.038], [-0.12, -0.044], s * (hz - 0.003), 0.011, 0.011, 0.007); beltRun(head, [-0.12, -0.044], [-0.215, -0.044], s * (hz - 0.021), 0.011, 0.011, 0.007); beltRun(head, [-0.215, -0.044], [-0.298, 0.06], s * (hz + 0.005), 0.011, 0.011, 0.007);
  }
  const fly = wh.map(([x, y]) => { const g = flywheels(head, x, y, { zs: [0.085], r: 0.0508, w: 0.07, half: hz, tread: grey, hub: BLACK, grooves: 2 }); flywheels(g, 0, 0, { zs: [-0.085], r: 0.0508, w: 0.06, half: 0.01, tread: pale, hub: BLACK, grooves: 1 }); return g; });
  const small = [flexShaft(head, -0.045, 0.034, { n: 7, r: 0.0175, w: 0.014, span: 2 * hz - 0.05, m: RUBBER }), flexShaft(head, 0.045, 0.045, { n: 7, r: 0.0175, w: 0.014, span: 2 * hz - 0.05, m: RUBBER }), gripTube(head, -0.045, -0.038, 0.0135, 2 * hz - 0.012), gripTube(head, -0.12, -0.044, 0.0135, 2 * hz - 0.04), gripTube(head, -0.215, -0.044, 0.0135, 2 * hz - 0.04), gripTube(head, -0.298, 0.06, 0.016, 2 * hz - 0.03),
    ...[-0.12, -0.19].map(x => flexShaft(head, x, 0.044, { n: 7, r: 0.0175, w: 0.014, span: 2 * hz - 0.06, m: RUBBER }))];
  box(head, 0.12, 0.003, 2 * hz - 0.012, raw, 0.02, -0.026, 0); for (const [x, y] of [[0.09, 0.078], [-0.062, 0.0], [0.1, -0.078]]) disc(head, x, y, 0, 0.0055, 2 * hz, STEEL, 6);
  gear(head, 0.07, -0.045, 0, 0.02, 24, 0.008, STEEL, 0);
  // Taped harness looping from the head over the cross tube to the deck.
  for (const [c, d] of [[0xc62828, 0], [0xf0a020, 0.02], [0x3a9a46, -0.02], [0xc62828, 0.04]] as const) wire(head, [[0.02 + d, -0.05, d], [0.02 + d / 2, -0.03, 0.03 + d], [0.01, -0.012, 0.045]], c, 0.0022);
  const ly = crossY + 0.045, loom = pivot(r, 0, ly), ltop = hy - ly; // the free run stretches with the lift
  wire(loom, [[hx + 0.005, ltop, 0.05], [hx + 0.07, ltop * 0.72, 0.055], [ux + 0.2, ltop * 0.4, 0.05], [ux + 0.185, ltop * 0.1, 0.03], [ux + 0.15, 0, 0.02]], 0x17181a, 0.0125);
  wire(r, [[ux + 0.15, ly, 0.02], [ux + 0.112, crossY + 0.028, 0.02], [ux + 0.088, crossY - 0.04, 0.02], [ux + 0.12, bt + 0.02, 0.03]], 0x17181a, 0.0125);

  const held = pivot(head, -0.03, 0.004); held.name = 'axl-note'; // between the tray rollers, short of the wheels
  const exit = pivot(head, -0.42, -0.03); exit.name = 'axl-amp-exit'; exit.rotation.z = Math.PI + 0.18; // under the end roller
  const rest = 0.55; let ext = 0, tilt = rest, climb = 0; head.rotation.z = tilt;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    climbAnchor: arms[1],
    amp: { exit, yaw: Math.PI, trapYaw: Math.PI, path: () => [flowAt(k, head, -0.12, 0.0, 0), flowAt(k, head, -0.27, 0.002, 0)] },
    lightAt: [f * (L / 2 - 0.05), bt + 0.05, f * 0.02],
    // Under the bumper, up the belted rollers at the back and into the head's rear wing.
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, lift.slice(1), 0.035), flowAt(k, head, -0.09, 0.0, 0)], feed: () => [flowAt(k, held), flowAt(k, held, 0.3, 0, 0)] },
    update(s) {
      base.update(s); intake.update(s);
      const amped = !!(s.amp ?? s.passing), trap = !amped && s.climb > 0.05 && s.climb <= 0.5 && s.fill > 0; // hanging with a NOTE: up to the TRAP
      const aim = s.enabled && (s.aiming || s.firing > 0); // steep shots lift the head enough for the tray to clear the transfer rollers [EST]
      ext = scoringSlew(ext, amped ? inch(16) : trap ? inch(17) : aim ? Math.max(0, (s.hood - 0.8) * 0.28) : 0, LIFT_RATE, s.dt, 5); stage.position.y = ext; mid.position.y = ext / 2; loom.scale.y = 1 + ext / ltop;
      // At the shot angle for the SPEAKER; up with the rear wing sloping down into the AMP, level at the TRAP.
      tilt = scoringSlew(tilt, amped ? AMP_TILT : trap ? 0 : aim ? s.hood : rest, ARM_SWING_RATE, s.dt, 8); head.rotation.z = tilt;
      climb += ((s.climb > 0.5 ? 0.3 : s.climb > 0.05 ? 0.05 : 0) - climb) * (1 - Math.exp(-5 * Math.max(s.dt, 0))); for (const a of arms) a.position.y = climb;
      const fs = s.enabled ? 40 + 50 * s.firing : 0, run = amped ? -24 : s.intaking || s.firing > 0 ? 24 : 0;
      spin(fly[0], fs, s.dt); spin(fly[1], -fs, s.dt);
      small.forEach((x, i) => spin(x, i < 2 || i > 4 ? run : -run, s.dt)); for (const x of lift) spin(x, -run, s.dt);
    },
  };
});
