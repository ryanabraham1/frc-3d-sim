import { bar, box, drivebase, flowAt, ledStrip, mat, overRollers, pivot, registerRobotModel, spin, tubeMat, underBumperEntry, wire, type ModelKit } from '@engine/robot/models';
import { ARM_SWING_RATE, LIFT_RATE, armJoint, scoringSlew } from '@engine/robot/scoringReadiness';
import { inch } from '@engine/units';
import { sign } from '@engine/robot/signs';
import { arcRib, beam, bearing, bellyElectronics, beltRun, BLACK, chainRun, cutPlate, disc, dragChain, flexShaft, floorIntake, flywheels, gear, gripTube, harness, kraken, limelight, NYLON, prepareParts, RUBBER, STEEL, trussPlate, zigzag, type P2 } from './crescendoParts';

/**
 * 581 Blazing Bulldogs TITAN (2024).
 *
 * Sources: Chief Delphi 467409 "581 2024 CAD and Code Release": CAD renders of the drivebase, shooter, intake, tower and climber,
 * shop photo 05 (red bumpers) and match photos; TBA photo YP7MaBn (black bumpers, hanging on the practice chain).
 *  - Archetype: PIVOTING SHOOTER (no turret) in front of a TILTING, EXTENDING TOWER with a roller head for the AMP and TRAP.
 *  - Intake end: under the bumper on the tower's roller-head side (back). Scoring end: the eight black flywheels (front).
 *  - Colours: raw perforated aluminium throughout, black wheels, rollers and chains, purple LEDs under the tower's top beam,
 *    plain aluminium walls outside the flywheels, black TITAN nameplate with the bulldog badge, Google, fabworks and WCP on one side.
 *  - Climber: a triangular claw per side riding a long perforated rail from the front corner to the tower, driven by a chain loop.
 *  - Frame 28.5 x 25.5 in (CD post). Height ~27 in, scaled from shop photo 05 [EST]. Capacity 1 NOTE (G409).
 *  - AMP / TRAP (reveal fC7XaWbbRnM 38-40.8 s; published code ElevatorPositions AMP_OUTTAKE 15 in): the shooter faces AWAY from the
 *    wall. The tower leans back over the intake end and extends into the opening with the NOTE lying on its shooter side; the belts
 *    take the NOTE up over the top beam and the black wheels on the far side push it down into the pocket.
 *  - The NOTE waits on the queuer rollers with its leading edge just short of the flywheels, below the tower.
 *  - [EST]: lean angle (19 deg, measured on the video), hand-off path and speeds.
 */
registerRobotModel('titan-581', (k: ModelKit) => {
  prepareParts();
  const { frameLength: L, frameWidth: W, bumperTop: bt, height: H } = k.config, f = -k.groundSide;
  const raw = mat(0xc4c9ce, { metal: 0.7, rough: 0.36 }), rawTube = tubeMat(0xc4c9ce), purple = mat(0xb24dff, { emissive: 0x9a35ff }), yellow = mat(0xe6bd1f, { metal: 0, rough: 0.5 }), bronze = mat(0xb58a4a, { metal: 0.4, rough: 0.5 });
  const base = drivebase(k, { tube: rawTube, motorRing: 0xc4c9ce }), intake = floorIntake(k, { plate: raw });
  const r = pivot(k.visual, 0, 0); if (f < 0) r.rotation.y = Math.PI; // drawn with the flywheel end at +x
  bellyElectronics(k, { x: f * 0.04, flip: f < 0, pdh: 0x2a2016 });
  const z0 = W / 2 - 0.045;

  // ── Drivebase dress: pocketed triangular module covers, perforated front crossbar, side gussets ──
  for (const s of [-1, 1]) for (const e of [-1, 1]) {
    const g = pivot(r, e * (L / 2 - 0.085), bt + 0.004, s * (W / 2 - 0.085)); g.rotation.x = Math.PI / 2;
    trussPlate(g, ([[-0.07, 0.07], [0.07, 0.07], [0.07, -0.07], [0.03, -0.075], [-0.075, 0.03]] as P2[]).map(([x, y]): P2 => [e * x, s * y]), [[[e * 0.02, s * 0.02], [e * 0.07, s * 0.07]], [[e * 0.02, s * 0.02], [-e * 0.07, s * 0.05]], [[e * 0.02, s * 0.02], [e * 0.05, -s * 0.07]], [[e * 0.02, s * 0.02], [0, s * 0.07]], [[e * 0.02, s * 0.02], [e * 0.07, 0]]], { w: 0.009, t: 0.004, m: raw, bosses: [[e * 0.02, s * 0.02, 0.02]] });
  }
  beam(r, [L / 2 - 0.03, bt + 0.018, -z0], [L / 2 - 0.03, bt + 0.018, z0], 0.0254, 0.0508, rawTube);

  // ── Tower: hinged at the base, perforated double columns and twin top beams; second stage with the roller head ──
  const tx = -0.075, ty = bt + 0.03, th = H - ty - 0.02, tz = z0 - 0.055;
  for (const s of [-1, 1]) {
    trussPlate(r, [[tx - 0.1, bt - 0.03], [tx + 0.13, bt - 0.03], [tx + 0.13, bt + 0.02], [tx + 0.03, bt + 0.075], [tx - 0.03, bt + 0.075], [tx - 0.1, bt + 0.02]], [[[tx - 0.07, bt - 0.02], [tx, bt + 0.06]], [[tx + 0.08, bt - 0.02], [tx, bt + 0.06]]], { w: 0.011, t: 0.006, m: raw, z: s * (tz + 0.04), bosses: [[tx, ty, 0.024], [tx + 0.09, bt + 0.0, 0.02], [tx + 0.09, bt, 0.02]] });
    bearing(r, tx, ty, s * (tz + 0.045), 0.018); bearing(r, tx + 0.09, bt, s * (tz + 0.045), 0.0143);
    kraken(r, tx + 0.085, bt + 0.055, s * (tz - 0.04), 'z', s > 0 ? 1 : -1);
  }
  const tower = pivot(r, tx, ty); tower.name = 'titan-tower'; const stage = pivot(tower, 0, 0);
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) beam(tower, [d * 0.0165, 0, s * tz], [d * 0.0165, th - 0.05, s * tz], 0.0254, 0.0508, rawTube);
    // Big sector gear with radial spokes, on the scoring side of the column.
    arcRib(tower, 0, 0, 0.158, 0.014, 0.35, 1.75, 0.008, raw, s * (tz + 0.031)); arcRib(tower, 0, 0, 0.1, 0.008, 0.35, 1.75, 0.008, raw, s * (tz + 0.031));
    for (let i = 0; i < 7; i++) { const a = 0.37 + i * 0.227; bar(tower, [Math.cos(a) * 0.02, Math.sin(a) * 0.02, s * (tz + 0.031)], [Math.cos(a) * 0.158, Math.sin(a) * 0.158, s * (tz + 0.031)], 0.0075, raw); }
    for (let i = 0; i < 26; i++) { const a = 0.36 + i * 0.0552, t = box(tower, 0.007, 0.006, 0.01, raw, Math.cos(a) * 0.162, Math.sin(a) * 0.162, s * (tz + 0.031)); t.rotation.z = a; }
    disc(tower, 0, 0, s * tz, 0.02, 0.07, BLACK, 20);
    for (const y of [th - 0.09, 0.1]) box(tower, 0.07, 0.035, 0.06, y > 0.2 ? BLACK : raw, 0, y, s * tz);
    chainRun(tower, [-0.036, 0.04, s * (tz - 0.02)], [-0.036, th - 0.08, s * (tz - 0.02)], BLACK);
    beam(stage, [0, 0.04, s * (tz - 0.046)], [0, th - 0.02, s * (tz - 0.046)], 0.0254, 0.036, rawTube); disc(stage, 0, th - 0.03, s * (tz - 0.03), 0.012, 0.03, STEEL, 14);
  }
  beam(tower, [0, 0.055, -tz], [0, 0.055, tz], 0.0254, 0.0254, rawTube); disc(tower, 0, 0, 0, 0.0127, 2 * tz, BLACK, 16); beam(tower, [0.018, th - 0.09, -tz], [0.018, th - 0.09, tz], 0.0254, 0.0254, rawTube);
  for (const d of [-1, 1]) beam(stage, [d * 0.0185, th - 0.012, -tz + 0.03], [d * 0.0185, th - 0.012, tz - 0.03], 0.0254, 0.034, rawTube);
  box(stage, 0.004, 0.012, 2 * tz - 0.12, BLACK, 0.034, th - 0.03, 0); for (let i = 0; i < 22; i++) box(stage, 0.004, 0.006, 0.007, purple, 0.037, th - 0.03, (i - 10.5) * (2 * tz - 0.14) / 22);
  ledStrip(stage, [0.018, th - 0.045, -tz + 0.028], [0.018, th - 0.2, -tz + 0.028], 0xb24dff);
  // Roller head on the intake side of the stage: truss sides, spaced black wheels, big pulleys, limit switches.
  const hz = tz - 0.075, hx = -0.035, rows = [th - 0.045, th - 0.105, th - 0.175, th - 0.24];
  for (const s of [-1, 1]) {
    const pl: P2[] = [[0.0, th - 0.02], [hx - 0.05, th - 0.012], [hx - 0.068, th - 0.05], [hx - 0.06, th - 0.27], [hx - 0.02, th - 0.31], [0.0, th - 0.31]];
    trussPlate(stage, pl, zigzag([0.0, th - 0.03], [0.0, th - 0.3], [hx - 0.06, th - 0.04], [hx - 0.055, th - 0.27], 7), { w: 0.009, t: 0.005, m: raw, z: s * hz, bosses: rows.map((y): [number, number, number] => [hx - 0.022, y, 0.015]) });
    for (const y of rows) bearing(stage, hx - 0.022, y, s * (hz + 0.004), 0.0125);
    beltRun(stage, [hx - 0.022, rows[0]], [hx - 0.022, rows[1]], s * (hz + 0.012), 0.013, 0.013, 0.008); beltRun(stage, [hx - 0.022, rows[1]], [hx - 0.022, rows[2]], s * (hz - 0.01), 0.013, 0.013, 0.008); beltRun(stage, [hx - 0.022, rows[2]], [hx - 0.022, rows[3]], s * (hz + 0.012), 0.013, 0.013, 0.008);
    gear(stage, hx - 0.022, rows[3] - 0.005, s * (hz + 0.026), 0.044, 44, 0.012, NYLON, 6); box(stage, 0.02, 0.028, 0.012, yellow, hx - 0.05, th - 0.14 - (s > 0 ? 0 : 0.12), s * (hz + 0.012));
    disc(stage, -0.012, th - 0.16, s * (hz + 0.02), 0.006, 0.04, STEEL, 8);
  }
  const head = rows.slice(0, 3).map(y => flexShaft(stage, hx - 0.022, y, { n: 6, r: 0.02, w: 0.016, span: 2 * hz - 0.05, m: RUBBER, hub: NYLON }));
  gripTube(stage, hx - 0.022, rows[3], 0.0125, 2 * hz); kraken(stage, hx - 0.035, th - 0.285, 0.05);
  cutPlate(stage, [[-0.006, th - 0.3], [0.0, th - 0.3], [0.0, th - 0.03], [-0.006, th - 0.03]], 0.05, raw, 0); box(stage, 0.003, 0.1, 0.09, mat(0xe9ebed, { metal: 0.1, rough: 0.5 }), hx - 0.03, th - 0.25, -0.05);
  dragChain(tower, [[-0.05, 0.12, -tz + 0.0], [-0.075, 0.2, -tz], [-0.07, 0.3, -tz], [-0.045, th - 0.1, -tz]], 0.024, 0.018);
  for (const [c, d] of [[0xc62828, 0], [0x3a9a46, 0.006], [0xe0c020, 0.012]] as const) wire(tower, [[-0.045 - d, 0.06, -tz + 0.03], [-0.055 - d, 0.2, -tz + 0.035], [-0.05, th - 0.12, -tz + 0.03]], c, 0.0022);

  // ── Shooter: truss side plates, two banks of four double-disc wheels, pitching at the tower end ──
  const sx = 0.005, sy = bt + 0.17, sz = tz - 0.055, gun = pivot(r, sx, sy), wh: [number, number][] = [[0.13, 0.058], [0.235, 0.058], [0.13, -0.058], [0.235, -0.058]];
  for (const s of [-1, 1]) {
    trussPlate(gun, [[-0.022, 0.018], [-0.022, -0.02], [0.02, -0.09], [0.06, -0.085], [0.09, -0.062], [0.255, -0.075], [0.262, 0.075], [0.075, 0.062], [0.03, 0.065]], [[[0.0, 0.0], [0.262, 0.0]], [[0.075, 0.06], [0.13, 0.0]], [[0.075, -0.06], [0.13, 0]], [[0.13, 0], [0.2, 0.068]], [[0.13, 0], [0.2, -0.068]], [[0.2, 0.068], [0.262, 0]], [[0.2, -0.068], [0.262, 0]], [[0.02, 0.05], [0.04, -0.085]]], { w: 0.0085, t: 0.006, m: raw, z: s * sz, bosses: [[0, 0, 0.024], [0.04, 0.034, 0.016], [0.045, -0.03, 0.016], ...wh.map(([x, y]): [number, number, number] => [x, y, 0.017])] });
    bearing(gun, 0, 0, s * (sz + 0.005), 0.018); for (const [x, y] of [...wh, [0.04, 0.034], [0.045, -0.03]]) bearing(gun, x, y, s * (sz + 0.004), 0.0125);
    bar(r, [sx, sy, s * (sz + 0.018)], [sx + 0.05, bt - 0.02, s * (sz + 0.03)], 0.0254, rawTube); bar(r, [sx, sy, s * (sz + 0.018)], [tx + 0.03, bt + 0.06, s * (sz + 0.035)], 0.018, rawTube); disc(r, sx, sy, s * (sz + 0.012), 0.012, 0.03, STEEL, 16);
    for (const d of [-1, 1]) { beltRun(gun, wh[d > 0 ? 0 : 2], wh[d > 0 ? 1 : 3], s * 0.022, 0.015, 0.015, 0.01); kraken(gun, 0.055, d * 0.052, s * (sz - 0.075), 'z', s > 0 ? 1 : -1); beltRun(gun, [0.055, d * 0.052], wh[d > 0 ? 0 : 2], s * (sz - 0.011), 0.013, 0.014, 0.009); }
    gear(gun, 0.036, -0.066, s * (sz - 0.011), 0.027, 30, 0.008, bronze, 0);
  }
  // Plain sheet walls outside the wheels, on spacers over the lattice plates (YP7MaBn).
  for (const s of [-1, 1]) {
    cutPlate(gun, [[0.09, -0.085], [0.272, -0.09], [0.28, -0.075], [0.28, 0.085], [0.262, 0.1], [0.1, 0.092]], 0.0022, raw, s * (sz + 0.0145));
    for (const [x, y] of [[0.115, 0.066], [0.25, 0.07], [0.115, -0.068], [0.25, -0.072]]) disc(gun, x, y, s * (sz + 0.008), 0.0055, 0.016, STEEL, 8);
  }
  const fly = wh.map(([x, y]) => flywheels(gun, x, y, { zs: [-0.078, 0.078], r: 0.0508, w: 0.066, half: sz, tread: RUBBER, hub: NYLON, grooves: 4 }));
  const feed = [flexShaft(gun, 0.04, 0.034, { n: 6, r: 0.02, w: 0.014, span: 2 * sz - 0.05, m: RUBBER }), gripTube(gun, 0.03, -0.036, 0.0165, 2 * sz - 0.02)];
  box(gun, 0.13, 0.003, 2 * sz - 0.02, raw, 0.075, -0.02, 0);
  limelight(r, L / 2 - 0.05, bt + 0.055, 0.0, 0.35); harness(r, [[sx + 0.03, sy - 0.05, 0.05], [0.09, bt + 0.05, 0.08], [0.12, bt - 0.02, 0.06], [0.05, bt - 0.04, 0]], 0.0065);

  // ── Intake module at the back: truss sides, Kraken, wheeled queuer rollers, folded silver cross plate ──
  const iq: P2[] = [[-L / 2 + 0.09, bt + 0.03], [-L / 2 + 0.135, bt + 0.075], [-L / 2 + 0.185, bt + 0.05]], iz = z0 - 0.075;
  for (const s of [-1, 1]) {
    trussPlate(r, [[-L / 2 + 0.03, bt - 0.03], [-L / 2 + 0.215, bt - 0.03], [-L / 2 + 0.21, bt + 0.06], [-L / 2 + 0.145, bt + 0.1], [-L / 2 + 0.115, bt + 0.095], [-L / 2 + 0.035, bt + 0.015]], [[[-L / 2 + 0.09, bt + 0.05], [-L / 2 + 0.12, bt - 0.03]], [[-L / 2 + 0.12, bt - 0.03], [-L / 2 + 0.14, bt + 0.09]], [[-L / 2 + 0.12, bt - 0.03], [-L / 2 + 0.21, bt + 0.04]]], { w: 0.009, t: 0.005, m: raw, z: s * iz, bosses: iq.map(([x, y]) => [x, y, 0.015]) });
    for (const [x, y] of iq) bearing(r, x, y, s * (iz + 0.004), 0.0125); beltRun(r, iq[0], iq[1], s * (iz + 0.012), 0.013, 0.013, 0.008); beltRun(r, iq[1], iq[2], s * (iz - 0.01), 0.013, 0.013, 0.008); bar(r, [-L / 2 + 0.12, bt - 0.025, s * iz], [-L / 2 + 0.12, bt - 0.025, s * z0], 0.02, raw);
  }
  kraken(r, -L / 2 + 0.17, bt + 0.095, iz - 0.075); const queue = [flexShaft(r, iq[1][0], iq[1][1], { n: 6, r: 0.019, w: 0.014, span: 2 * iz - 0.04, m: RUBBER }), gripTube(r, iq[0][0], iq[0][1], 0.0145, 2 * iz - 0.01), gripTube(r, iq[2][0], iq[2][1], 0.0145, 2 * iz - 0.01)];
  box(r, 0.004, 0.05, 2 * z0, raw, -L / 2 + 0.028, bt + 0.012, 0);
  wire(r, [[-L / 2 + 0.17, bt + 0.1, -0.1], [-L / 2 + 0.1, bt + 0.11, -0.17], [tx - 0.02, bt + 0.05, -tz + 0.02]], 0xc62828, 0.0035); wire(r, [[-L / 2 + 0.16, bt + 0.1, -0.12], [-L / 2 + 0.08, bt + 0.09, -0.18], [tx - 0.03, bt + 0.03, -tz + 0.02]], 0xe0c020, 0.0025);

  // ── Climber: rail, chain loop and riding claw per side; TITAN nameplate ──
  const a: P2 = [L / 2 - 0.075, bt + 0.06], b: P2 = [tx + 0.055, H - 0.075], rl = Math.hypot(b[0] - a[0], b[1] - a[1]), ra = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const claws = [-1, 1].map(s => {
    const z = s * z0, rail = pivot(r, a[0], a[1], z); rail.rotation.z = ra; // rail frame: +x up the rail, +y toward the front / floor side
    beam(rail, [-0.015, 0, 0], [rl + 0.015, 0, 0], 0.0254, 0.0254, rawTube); bar(r, [b[0], b[1], z], [b[0] - 0.03, b[1] - 0.0, s * (tz + 0.03)], 0.02, raw);
    for (const [q, e] of [[0.0, 0.03], [0.0, 0.055]] as const) chainRun(rail, [q + 0.02, e, -s * 0.016], [rl * 0.86, e, -s * 0.016], STEEL);
    disc(rail, rl * 0.86, 0.0425, -s * 0.016, 0.0125, 0.008, BLACK, 14); box(rail, 0.03, 0.055, 0.005, raw, rl * 0.86, 0.02, -s * 0.01); gear(rail, 0.02, 0.0425, -s * 0.016, 0.0125, 14, 0.008, STEEL, 0);
    trussPlate(r, [[a[0] - 0.14, bt - 0.02], [L / 2 - 0.02, bt - 0.02], [L / 2 - 0.02, bt + 0.02], [a[0] + 0.02, bt + 0.075], [a[0] - 0.06, bt + 0.075], [a[0] - 0.14, bt + 0.03]], [[[a[0] - 0.1, bt - 0.01], [a[0] - 0.05, bt + 0.065]], [[a[0], bt - 0.01], [a[0] - 0.01, bt + 0.065]]], { w: 0.01, t: 0.005, m: raw, z: s * (z0 - 0.024), bosses: [[a[0] - 0.09, bt + 0.025, 0.021], [a[0] - 0.04, bt + 0.025, 0.021]] });
    for (const d of [0.09, 0.04]) bearing(r, a[0] - d, bt + 0.025, s * (z0 - 0.02), 0.016); kraken(r, a[0] - 0.09, bt + 0.025, s * (z0 - 0.095), 'z', s > 0 ? 1 : -1);
    // Carriage plates round the rail; tall boxed claw with a triangular beak pointing back at the tower.
    const c = pivot(rail, 0.04, 0);
    for (const d of [-1, 1]) cutPlate(c, [[-0.045, -0.035], [0.045, -0.035], [0.045, 0.028], [-0.045, 0.028]], 0.005, raw, d * 0.018, [], [[0, 0, 0.0145], [-0.034, -0.024, 0.004], [0.034, -0.024, 0.004], [0.034, 0.018, 0.004], [-0.034, 0.018, 0.004]]);
    const up = pivot(c, 0, -0.02); up.rotation.z = -ra + 0.1;
    for (const d of [-1, 1]) cutPlate(up, [[-0.03, -0.01], [0.022, -0.01], [0.02, 0.2], [0.028, 0.235], [-0.06, 0.247], [-0.062, 0.24], [-0.012, 0.205], [-0.018, 0.12]], 0.003, raw, d * 0.0145, [[[0.004, 0.212], [0.016, 0.208], [0.02, 0.23], [-0.02, 0.236]]], [[-0.002, 0.05, 0.003], [-0.002, 0.09, 0.003], [0.002, 0.13, 0.003], [0.004, 0.17, 0.003]]);
    box(up, 0.003, 0.2, 0.028, raw, 0.02, 0.1, 0);
    return c;
  });
  const nz = -(z0 + 0.016), nx = tx - 0.035, ny = bt + 0.07;
  cutPlate(r, [[nx - 0.1, ny - 0.075], [nx + 0.1, ny - 0.075], [nx + 0.1, ny + 0.065], [nx - 0.1, ny + 0.065]], 0.004, mat(0x0c0d0e, { metal: 0, rough: 0.25 }), nz); for (const q of [-0.085, 0.085]) bar(r, [nx + q, bt - 0.01, nz + 0.004], [nx + q, bt + 0.0, -z0 + 0.02], 0.014, BLACK);
  sign(r, 0.194, 0.134, { x: nx, y: ny - 0.005, z: nz - 0.0034, rotY: Math.PI }, [
    { shape: 'oval', x: -0.067, y: 0.034, h: 0.05, w: 0.05, color: '#e6bd1f' }, { shape: 'oval', x: -0.063, y: 0.029, h: 0.034, w: 0.033, color: '#6b4a33' }, { shape: 'triangle', x: -0.076, y: 0.046, h: 0.014, w: 0.013, color: '#4a3223' }, { shape: 'triangle', x: -0.051, y: 0.046, h: 0.014, w: 0.013, color: '#4a3223' },
    { shape: 'oval', x: -0.062, y: 0.02, h: 0.017, w: 0.022, color: '#f2ede4' }, { shape: 'oval', x: -0.062, y: 0.025, h: 0.005, w: 0.008, color: '#141414' }, { shape: 'oval', x: -0.069, y: 0.036, h: 0.004, w: 0.004, color: '#141414' }, { shape: 'oval', x: -0.056, y: 0.036, h: 0.004, w: 0.004, color: '#141414' },
    { t: 'TITAN', x: 0.026, y: 0.032, h: 0.036, w: 0.124, style: '900' },
    { shape: 'ring', x: -0.078, y: -0.02, h: 0.024, w: 0.024 }, { shape: 'ring', x: -0.058, y: -0.02, h: 0.024, w: 0.024 }, { shape: 'ring', x: -0.068, y: -0.037, h: 0.024, w: 0.024 },
    { t: 'Google', x: 0.002, y: -0.016, h: 0.024, w: 0.082, style: '500' }, { t: 'fabworks', x: 0.002, y: -0.045, h: 0.016, w: 0.078 }, { shape: 'gear', x: 0.072, y: -0.027, h: 0.042, w: 0.042 }, { t: 'WCP', x: 0.072, y: -0.027, h: 0.009 },
  ], { color: '#ffffff' });

  // The NOTE waits on the queuer rollers behind the flywheels; for the AMP / TRAP it goes up the tower's shooter side and over the top.
  const hold = pivot(stage, 0.045, th - 0.2); hold.rotation.z = Math.PI / 2;
  const exit = pivot(stage, hx - 0.085, th - 0.09); exit.rotation.z = -152 * Math.PI / 180;
  const held = pivot(r, sx - 0.068, sy - 0.034); held.rotation.z = 0.45; held.name = 'titan-note';
  const turn = armJoint('titan-581');
  let aim = 0.45, lean = 0.12, ext = 0, climb = 0;
  tower.rotation.z = lean; gun.rotation.z = aim;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    amp: { exit, hold, yaw: Math.PI, trap: true, feedSeconds: 0.45, path: () => [flowAt(k, r, tx - 0.05, sy - 0.063, 0), flowAt(k, r, tx - 0.028, sy - 0.01, 0)],
      out: () => [flowAt(k, stage, 0.045, th - 0.02, 0), flowAt(k, stage, 0.01, th + 0.1, 0), flowAt(k, stage, -0.07, th + 0.08, 0)] },
    climbAnchor: claws[1],
    lightAt: [f * (tx - 0.09), bt + 0.05, f * 0.17],
    // Under the bumper, over the queuer rollers and through the tower's base into the shooter.
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, queue.slice(0, 1), 0.035), flowAt(k, gun, -0.02, 0, 0)], feed: () => [flowAt(k, held, 0, 0, 0), flowAt(k, gun, 0, 0, 0), flowAt(k, gun, 0.28, 0, 0)] },
    update(s) {
      base.update(s); intake.update(s);
      const amped = !!(s.amp ?? s.passing), hang = s.climb > 0.05;
      aim = turn(aim, !amped && s.enabled && (s.aiming || s.firing > 0) ? s.hood : 0.45, s.dt); gun.rotation.z = aim;
      const up = (s.ampLoad ?? 1) >= 1; // the NOTE is handed over at the bottom
      ext = scoringSlew(ext, up && amped ? 0.381 : up && hang && s.climb <= 0.5 ? 0.4 : 0, LIFT_RATE, s.dt, 5); stage.position.y = ext;
      lean = scoringSlew(lean, up && amped ? 0.33 : 0.12, ARM_SWING_RATE, s.dt, 6); tower.rotation.z = lean;
      climb += ((s.climb > 0.5 ? rl - 0.1 : hang ? 0.06 : 0) - climb) * (1 - Math.exp(-5 * Math.max(s.dt, 0))); for (const c of claws) c.position.x = 0.04 + climb;
      const fs = s.enabled ? 40 + 50 * s.firing : 0, run = s.intaking || s.firing > 0 ? 24 : 0;
      fly.forEach((x, i) => spin(x, i < 2 ? fs : -fs, s.dt));
      spin(feed[0], run, s.dt); spin(feed[1], -run, s.dt); for (const x of queue) spin(x, -run, s.dt); for (const x of head) spin(x, amped ? -24 : 0, s.dt);
    },
  };
});
