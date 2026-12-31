import type * as THREE from 'three';
import { bar, box, drivebase, flowAt, mat, overRollers, pivot, registerRobotModel, spin, tubeMat, underBumperEntry, wire, type ModelKit } from '@engine/robot/models';
import { ARM_SWING_RATE, scoringSlew } from '@engine/robot/scoringReadiness';
import { inch } from '@engine/units';
import { beam, bearing, bellyElectronics, beltRun, BLACK, cutPlate, disc, dragChain, floorIntake, flywheels, gear, gripTube, kraken, limelight, moduleCovers, NYLON, prepareParts, RUBBER, STEEL, trussPlate, zigzag, type P2 } from './crescendoParts';

/**
 * 4414 HighTide TIDEPOD (2024), the robot rebuilt mid-season (Las Vegas, Championship).
 *
 * Sources: Behind the Bumpers interview bmybbP0aJqo (their own words + close-ups, seconds below), Las Vegas qualification 46
 * (zNtcmuOj8XQ, AMP at 46-48 s and 104-107 s), The Blue Alliance match photo xfW6W4I. The low teal-bumper turret robot (TBA photo
 * sf7gtGi) is the first version of the season and is not modelled ("having a turret did not outweigh the benefits of being lighter").
 *  - Archetype: PITCHING SHOOTER on the frame plus a separate leaning AMP / TRAP ELEVATOR, no turret. "Our intake rollers feed
 *    straight into our shooter" (2:11). Eight big flywheels, two stages, left and right driven separately (2:55-3:12, 194-250 s).
 *  - Intake end: back, under the bumper. Scoring end: front for the SPEAKER, back for AMP and TRAP.
 *  - AMP (3:21-3:34): "we actually just pass through our shooter: the shooter goes fully up and a little kicker passes it off into
 *    our amp elevator". In qual 46 it backs up to the wall with the shooter up, the NOTE rises through the flywheels and stands on
 *    the carriage, the shooter drops back while the elevator shoots up in ~0.3 s, then the rollers reverse and the NOTE goes down
 *    into the opening behind the robot. The TRAP is the same with the back to the core (258-259.5 s).
 *  - Elevator (4:16-4:36): one stage, "rack is encapsulated in this tube", black truss runners in teal truss rails that lean back;
 *    polycarbonate rollers in cat tongue in a black plated carriage. The teal crossbar with two Limelights and the LED stays put.
 *    Lean 20 deg and travel 19 in are [EST] from the frames.
 *  - Climber: a black upright tube each side with a slotted brace to the back corner; constant-force springs, hooks inside.
 *  - Colours: teal rails and crossbar, black shooter, carriage and uprights; one flywheel of each pair black, the other pale + black.
 *  - Height ~25 in: measured on the photo against the 5 in bumper [EST]. Shooter pivot, where the NOTE waits between the feeder
 *    rollers and the hook stroke are [EST]. Capacity 1 NOTE (G409).
 */
const LEAN = 20 * Math.PI / 180, SHOOTER_UP = Math.PI / 2 + LEAN, SHOOTER_REST = 0.42, LIFT = 0.48, LIFT_SPEED = 2;

registerRobotModel('tidepod-4414', (k: ModelKit) => {
  prepareParts();
  const { frameLength: L, frameWidth: W, bumperTop: bt, height: H } = k.config, f = -k.groundSide;
  const teal = mat(0x0c8f92, { metal: 0.45, rough: 0.42 }), tealTube = tubeMat(0x0c8f92), raw = mat(0xaeb3b8, { metal: 0.75, rough: 0.38 }), lime = mat(0x35d05a, { metal: 0, rough: 0.5 });
  const base = drivebase(k, { tube: tealTube, motorRing: 0x0c8f92 }), intake = floorIntake(k, { plate: BLACK });
  const r = pivot(k.visual, 0, 0); if (f < 0) r.rotation.y = Math.PI; // drawn with the shooting end at +x
  moduleCovers(k, NYLON, bt + 0.002, 0.008); bellyElectronics(k, { x: f * 0.19, flip: f < 0 });

  const ux = -0.12, uz = W / 2 - 0.075, top = H - 0.012, oz = W / 2 - 0.018; // uprights; corner braces
  for (const s of [-1, 1]) {
    const m = BLACK;
    box(r, 0.0508, top - bt + 0.05, 0.0254, m, ux, (top + bt - 0.05) / 2, s * uz);
    for (const d of [-1, 1]) box(r, 0.004, top - bt, 0.008, NYLON, ux + d * 0.0265, (top + bt) / 2, s * uz); // bearing rails
    box(r, 0.056, 0.012, 0.031, BLACK, ux, top + 0.004, s * uz);
    trussPlate(r, [[ux - 0.085, bt - 0.03], [ux + 0.07, bt - 0.03], [ux + 0.032, bt + 0.12], [ux - 0.03, bt + 0.12]], [[[ux - 0.06, bt], [ux + 0.03, bt + 0.05]], [[ux + 0.045, bt + 0.04], [ux - 0.03, bt + 0.1]]], { w: 0.011, t: 0.005, m: BLACK, z: s * (uz + 0.016) });
    // Slotted brace, outboard: frame corner up to the upright's top (silver at the event filmed).
    const a: P2 = [-L / 2 + 0.02, bt - 0.02], b: P2 = [ux - 0.02, top - 0.004];
    beam(r, [a[0], a[1], s * oz], [b[0], b[1], s * oz], 0.0254, 0.0254, raw);
    const white = mat(0xe8ebee, { metal: 0.3, rough: 0.4 });
    for (let i = 0; i < 12; i++) { const u = (i + 0.7) / 12.4; disc(r, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, s * (oz + 0.0135), i % 3 ? 0.0026 : 0.0048, 0.002, i % 3 ? BLACK : white, 8); }
    box(r, 0.03, 0.03, 0.05, BLACK, b[0] + 0.008, b[1] - 0.02, s * (oz - 0.028));
    cutPlate(r, [[a[0] - 0.012, bt - 0.03], [a[0] + 0.1, bt - 0.03], [a[0] + 0.03, bt + 0.09], [a[0] + 0.008, bt + 0.09]], 0.005, BLACK, s * (oz - 0.016), [[[a[0] + 0.012, bt], [a[0] + 0.06, bt], [a[0] + 0.025, bt + 0.055]]]);
    // Winch: two upright Krakens on a gearbox at the foot of the upright.
    for (const d of [0, 1]) kraken(r, ux - 0.075 - d * 0.063, bt + 0.085, s * (uz - 0.028), 'y', -1);
    box(r, 0.15, 0.034, 0.066, raw, ux - 0.105, bt + 0.005, s * (uz - 0.028)); for (let i = 0; i < 4; i++) disc(r, ux - 0.165 + i * 0.04, bt + 0.008, s * (uz + 0.007), 0.004, 0.003, BLACK, 6);
    wire(r, [[ux - 0.105, bt + 0.14, s * (uz - 0.03)], [ux - 0.107, bt + 0.09, s * (uz + 0.006)], [ux - 0.1, bt + 0.02, s * (uz + 0.01)], [ux - 0.06, bt - 0.02, s * (uz - 0.02)]], 0x101113, 0.0075);
    wire(r, [[ux + 0.034, bt, s * (uz - 0.01)], [ux + 0.036, bt + 0.2, s * (uz - 0.014)], [ux + 0.034, top - 0.06, s * (uz - 0.01)]], 0xb8bcc2, 0.0016); // rigging
  }

  // ── Floor rollers from the intake to the back of the shooter ──
  const rz = 0.188, rp: P2[] = [[-L / 2 + 0.075, bt + 0.0], [-0.205, bt + 0.012]];
  const path = rp.map(([x, y]) => gripTube(r, x, y, 0.0185, 2 * rz - 0.012, RUBBER, { ends: BLACK }));
  for (const s of [-1, 1]) {
    trussPlate(r, [[-L / 2 + 0.04, bt - 0.045], [-0.18, bt - 0.03], [-0.18, bt + 0.034], [-L / 2 + 0.05, bt + 0.026]], [[rp[0], rp[1]]], { w: 0.009, t: 0.005, m: BLACK, z: s * rz, bosses: rp.map(([x, y]) => [x, y, 0.017]) });
    for (const [x, y] of rp) bearing(r, x, y, s * (rz + 0.004), 0.012);
    bar(r, [-L / 2 + 0.06, bt - 0.02, s * rz], [-L / 2 + 0.06, bt - 0.04, s * (rz + 0.04)], 0.016, BLACK);
    beltRun(r, rp[0], rp[1], s * (rz + 0.012), 0.013, 0.013, 0.008);
  }
  kraken(r, -L / 2 + 0.1, bt - 0.034, -rz + 0.07, 'z', -1);
  // RSL and corner electronics plates.
  box(r, 0.05, 0.05, 0.05, BLACK, -L / 2 + 0.07, bt - 0.004, -uz + 0.02);
  const ex = L / 2 - 0.075; cutPlate(r, [[ex - 0.075, bt - 0.03], [ex + 0.065, bt - 0.03], [ex + 0.065, bt + 0.075], [ex - 0.075, bt + 0.075]], 0.004, raw, -oz, [], Array.from({ length: 16 }, (_, i) => [ex - 0.062 + (i % 8) * 0.0163, bt + (i < 8 ? 0.064 : 0.03), 0.0025] as [number, number, number]));
  box(r, 0.12, 0.05, 0.03, NYLON, ex, bt + 0.03, -oz + 0.02); for (let i = 0; i < 4; i++) box(r, 0.008, 0.004, 0.01, lime, ex - 0.03 + i * 0.02, bt + 0.057, -oz + 0.02);

  // ── Hooks on the inner stage of each upright ──
  const hooks = [-1, 1].map(s => {
    const g = pivot(r, 0, 0); box(g, 0.042, top - bt - 0.01, 0.018, raw, ux, (top + bt) / 2, s * uz); // inner stage tube inside the upright
    for (const d of [0, 1]) cutPlate(g, [[ux - 0.035, bt + 0.04], [ux - 0.03, bt + 0.13], [ux - 0.045, bt + 0.168], [ux - 0.075, bt + 0.175], [ux - 0.105, bt + 0.16], [ux - 0.115, bt + 0.12], [ux - 0.1, bt + 0.118], [ux - 0.088, bt + 0.142], [ux - 0.065, bt + 0.142], [ux - 0.056, bt + 0.12], [ux - 0.062, bt + 0.04]], 0.005, STEEL, s * (uz - 0.034 + d * 0.052), [], [[ux - 0.046, bt + 0.08, 0.006], [ux - 0.046, bt + 0.06, 0.004]]);
    box(g, 0.02, 0.02, 0.056, BLACK, ux - 0.046, bt + 0.07, s * (uz - 0.008));
    return g;
  });

  // ── Leaning elevator: fixed teal truss rails, crossbar with the cameras, black runners and roller carriage ──
  const footY = bt - 0.03, footX = 0.07, topY = H - 0.065, rail = (topY - footY) / Math.cos(LEAN), zr = 0.212;
  const lean = pivot(r, footX, footY); lean.rotation.z = LEAN; lean.name = 'tidepod-elevator'; // local +y runs up the rails
  for (const s of [-1, 1]) {
    trussPlate(lean, [[-0.021, 0], [0.021, 0], [0.021, rail], [-0.021, rail]], zigzag([-0.017, 0.01], [-0.017, rail - 0.01], [0.017, 0.01], [0.017, rail - 0.01], 13), { w: 0.006, t: 0.004, m: teal, z: s * (zr + 0.0115) });
    box(lean, 0.036, rail, 0.003, teal, 0, rail / 2, s * (zr - 0.0085)); box(lean, 0.008, rail - 0.03, 0.002, raw, 0.012, rail / 2, s * (zr - 0.011));
    for (const d of [-1, 1]) box(lean, 0.003, rail, 0.02, teal, d * 0.0195, rail / 2, s * zr);
    cutPlate(r, [[footX - 0.075, bt - 0.045], [footX + 0.06, bt - 0.045], [footX + 0.012, bt + 0.075], [footX - 0.042, bt + 0.075]], 0.005, BLACK, s * (zr + 0.0165), [[[footX - 0.045, bt - 0.025], [footX + 0.03, bt - 0.025], [footX - 0.012, bt + 0.05]]]);
    bar(r, [footX, bt - 0.034, s * zr], [footX, bt - 0.034, s * (W / 2 - 0.02)], 0.02, BLACK);
    bar(r, [ux + 0.02, bt + 0.2, s * uz], [footX - (bt + 0.23 - footY) * Math.tan(LEAN), bt + 0.2, s * (zr + 0.012)], 0.012, BLACK); // tie to the climber upright
    gear(lean, 0.034, 0.05, s * (zr + 0.004), 0.017, 16, 0.012, STEEL, 0); // rack pinion
  }
  const cb = pivot(lean, 0.036, rail - 0.05); cb.rotation.y = Math.PI / 2; // teal crossbar in front of the rails
  trussPlate(cb, [[-zr - 0.012, -0.021], [zr + 0.012, -0.021], [zr + 0.012, 0.021], [-zr - 0.012, 0.021]], zigzag([-zr, -0.018], [zr, -0.018], [-zr, 0.018], [zr, 0.018], 13), { w: 0.007, t: 0.005, m: teal });
  for (const s of [-1, 1]) box(lean, 0.018, 0.036, 0.02, BLACK, 0.026, rail - 0.05, s * zr);
  for (const z of [-0.02, 0.09]) { const c = limelight(lean, 0.056, rail - 0.045, z); c.rotation.z = -LEAN + 0.35; }
  box(lean, 0.006, 0.02, 0.05, mat(0xe8e6da, { rough: 0.4 }), 0.042, rail - 0.05, -0.1); // LED board
  box(lean, 0.003, 0.085, 0.085, NYLON, 0.045, rail - 0.105, 0.04);
  // The kicker roller that hands the NOTE up to the carriage.
  const kick = gripTube(lean, -0.05, rail - 0.075, 0.0145, 2 * zr - 0.03);
  for (const s of [-1, 1]) cutPlate(lean, [[-0.062, rail - 0.09], [-0.045, rail - 0.095], [-0.018, rail - 0.1], [-0.018, rail - 0.05], [-0.045, rail - 0.055], [-0.062, rail - 0.062]], 0.004, BLACK, s * (zr - 0.013));

  const car = pivot(lean, 0, 0); car.name = 'tidepod-carriage';
  const runner = rail + 0.055; // reaches the belly when stowed, so it still holds the rail at full height
  for (const s of [-1, 1]) {
    box(car, 0.02, runner, 0.006, BLACK, 0, rail + 0.02 - runner / 2, s * zr);
    box(car, 0.004, runner, 0.013, NYLON, 0.009, rail + 0.02 - runner / 2, s * zr); // rack
  }
  const cab = pivot(car, 0, rail + 0.02); cab.rotation.z = -LEAN; // level, its origin where the NOTE's path crosses the rollers
  for (const s of [-1, 1]) {
    trussPlate(cab, [[0.062, 0.05], [0.066, -0.005], [0.03, -0.03], [-0.05, -0.03], [-0.125, 0.03], [-0.125, 0.056], [-0.05, 0.056]], [[[0.026, 0.026], [-0.04, 0.002]], [[-0.04, 0.0], [-0.1, 0.045]], [[-0.04, 0], [-0.04, 0.052]], [[0.026, 0.026], [0.03, -0.026]]], { w: 0.0085, t: 0.006, m: BLACK, z: s * zr, bosses: [[0.027, 0.028, 0.017], [-0.041, 0.003, 0.017], [-0.103, 0.043, 0.0145]] });
    for (const [x, y] of [[0.027, 0.028], [-0.041, 0.003], [-0.103, 0.043]] as const) bearing(cab, x, y, s * (zr + 0.004), 0.011);
    beltRun(cab, [0.027, 0.028], [-0.041, 0.003], s * (zr - 0.008), 0.011, 0.011, 0.007);
  }
  const amp = [gripTube(cab, 0.027, 0.028, 0.0135, 2 * zr - 0.03), gripTube(cab, -0.041, 0.003, 0.0135, 2 * zr - 0.03), gripTube(cab, -0.103, 0.043, 0.0135, 2 * zr - 0.03)];
  disc(cab, 0.056, 0.0, 0, 0.0055, 2 * zr, raw, 10); kraken(cab, 0.062, -0.008, 0.1, 'z');
  // Drag chain up the outside of the right-hand rail: the bend rolls up at half the carriage's speed. Each run is drawn at its
  // longest and squeezed, so its links never come apart.
  const dz = -zr - 0.03, low = 0.07, pin = rail * 0.92, runs = [pin - low, rail + LIFT / 2 - low];
  const chain = runs.map((len, i) => { const g = pivot(lean, 0.036 + i * 0.05, i ? rail : pin); dragChain(g, [[0, -len, dz], [0, -len / 2, dz], [0, 0, dz]], 0.03, 0.022); return g; });
  const bend = pivot(lean, 0.061, low); dragChain(bend, [[-0.025, 0.004, dz], [-0.018, -0.02, dz], [0, -0.028, dz], [0.018, -0.02, dz], [0.025, 0.004, dz]], 0.03, 0.022);
  box(lean, 0.03, 0.02, 0.03, BLACK, 0.028, pin, dz + 0.008); bar(car, [0.086, rail, dz], [0.03, rail + 0.025, -zr + 0.002], 0.014, BLACK);

  // ── Shooter: two stages of flywheel pairs and feeder rollers between black plates, pivoting on the frame ──
  const px = footX - (bt + 0.09 - footY) * Math.tan(LEAN), py = bt + 0.09, sz = 0.19; // upright, its NOTE path runs up the rails
  const shooter = pivot(r, px, py); shooter.name = 'tidepod-shooter';
  const stages = [0.088, 0.203], off = 0.074;
  for (const s of [-1, 1]) {
    trussPlate(shooter, [[-0.165, -0.042], [0.05, -0.05], [0.09, -0.1], [0.215, -0.1], [0.235, -0.07], [0.235, 0.07], [0.215, 0.1], [0.09, 0.1], [0.05, 0.05], [-0.165, 0.042]], [[[-0.09, -0.045], [-0.03, 0.045]], [[-0.03, 0.045], [0.05, -0.045]], [[0.05, 0.05], [0.12, -0.095]], [[0.12, 0.095], [0.05, -0.05]], [[0.145, -0.095], [0.145, 0.095]], [[0.15, 0.0], [0.23, 0.05]], [[0.15, 0], [0.23, -0.05]]], { w: 0.008, t: 0.005, m: BLACK, z: s * sz, bosses: [[0, 0, 0.022], ...stages.flatMap((d): [number, number, number][] => [[d, off, 0.016], [d, -off, 0.016]]), [-0.03, 0.036, 0.013], [-0.03, -0.036, 0.013], [-0.145, -0.036, 0.013], [-0.145, 0.036, 0.013]] });
    disc(shooter, 0, 0, s * (sz + 0.012), 0.012, 0.024, STEEL, 16); // pivot stub in the frame plate
    cutPlate(r, [[px - 0.03, bt - 0.04], [px + 0.05, bt - 0.04], [px + 0.016, py + 0.016], [px - 0.016, py + 0.016]], 0.005, BLACK, s * (sz + 0.0085));
    for (const d of stages) for (const q of [-1, 1]) bearing(shooter, d, q * off, s * (sz + 0.0035), 0.012);
    for (const q of [-1, 1]) beltRun(shooter, [stages[0], q * off], [stages[1], q * off], s * (sz - 0.007), 0.012, 0.012, 0.007);
    kraken(shooter, 0.03, -0.085, s * 0.12, 'z', s > 0 ? 1 : -1); bar(shooter, [0.03, -0.085, s * (sz - 0.004)], [0.06, -0.06, s * (sz - 0.004)], 0.014, BLACK);
    beltRun(shooter, [0.03, -0.085], [stages[0], -off], s * (sz - 0.014), 0.011, 0.012, 0.007);
  }
  const pale = mat(0x96948a, { metal: 0, rough: 0.8 });
  const fly = stages.flatMap(d => [-1, 1].map(q => { // [stage][lower, upper]
    const g = flywheels(shooter, d, q * off, { zs: [0.112], r: 0.052, w: 0.12, half: sz - 0.002, tread: RUBBER, hub: BLACK, grooves: 24 }); // knurled drums (bmybbP0aJqo 190 s)
    flywheels(g, 0, 0, { zs: [-0.092], r: 0.052, w: 0.045, half: 0.01, tread: pale, hub: BLACK, grooves: 9 }); flywheels(g, 0, 0, { zs: [-0.143], r: 0.052, w: 0.055, half: 0.01, tread: RUBBER, hub: BLACK, grooves: 11 }); for (const z of [0.1735, 0.05, -0.172]) disc(g, 0, 0, z, 0.047, 0.004, BLACK, 24); return g;
  }));
  const feed = [[-0.03, 0.036], [-0.145, 0.036], [-0.03, -0.036], [-0.145, -0.036]].map(([x, y]) => gripTube(shooter, x, y, 0.0125, 2 * sz - 0.02));
  for (const q of [-1, 1]) disc(shooter, 0.222, q * 0.088, 0, 0.0055, 2 * sz, BLACK, 8);

  const at = (o: THREE.Object3D, x: number, y: number) => flowAt(k, o, x, y, 0);
  const seat = (a: number) => -0.1 + 0.12 * Math.min(1, Math.max(0, (a - SHOOTER_REST) / 0.75)); // the feeder draws it forward as the shooter tips up, clear of the belly [EST]
  const held = pivot(shooter, seat(SHOOTER_REST), 0); held.name = 'tidepod-note';
  const hold = pivot(cab, -Math.sin(LEAN) * 0.12, Math.cos(LEAN) * 0.12); hold.rotation.z = SHOOTER_UP; hold.name = 'tidepod-amp-note';
  const down = -125 * Math.PI / 180, exit = pivot(cab, -0.072 + Math.cos(down) * 0.06, 0.023 + Math.sin(down) * 0.06); exit.rotation.z = down; exit.name = 'tidepod-amp-exit';
  let ext = 0, ang = SHOOTER_REST, climb = 0;
  shooter.rotation.z = ang;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    climbAnchor: hooks[1],
    amp: { exit, yaw: Math.PI, hold, trap: true, path: () => [at(shooter, 0.12, 0), at(shooter, 0.22, 0)], out: () => [at(cab, -0.072 - Math.cos(down) * 0.09, 0.023 - Math.sin(down) * 0.09)] },
    lightAt: [f * (-L / 2 + 0.07), bt + 0.03, f * (-uz + 0.02)],
    // Under the bumper and straight into the shooter's feeder.
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, path, 0.036)], feed: () => [at(shooter, held.position.x, 0), at(shooter, 0.3, 0)] },
    update(s) {
      base.update(s); intake.update(s);
      const amped = !!(s.amp ?? s.passing), trap = s.climb > 0.05 && s.climb <= 0.5, load = s.ampLoad ?? 1, handing = load < 1 && (load > 0 || amped);
      const target = handing ? SHOOTER_UP : s.enabled && (s.aiming || s.firing > 0) ? s.hood : SHOOTER_REST;
      ang = scoringSlew(ang, target, ARM_SWING_RATE, s.dt, 16); shooter.rotation.z = ang; held.position.x = seat(ang);
      ext = scoringSlew(ext, load < 1 ? 0 : amped || trap && s.fill > 0 ? LIFT : 0, LIFT_SPEED, s.dt, 9); car.position.y = ext;
      bend.position.y = low + ext / 2; chain[0].scale.y = (runs[0] - ext / 2) / runs[0]; chain[1].position.y = rail + ext; chain[1].scale.y = (rail + ext / 2 - low) / runs[1];
      const want = s.climb > 0.5 ? 0.46 : s.climb > 0.05 ? 0.12 : 0; climb += (want - climb) * (1 - Math.exp(-5 * Math.max(s.dt, 0)));
      for (const h of hooks) h.position.y = climb;
      const fs = s.enabled ? 40 + 50 * s.firing : 0, run = s.intaking || s.firing > 0 || handing ? 24 : 0;
      fly.forEach((w, i) => spin(w, i % 2 ? -fs : fs, s.dt));
      feed.forEach((x, i) => spin(x, i < 2 ? -run : run, s.dt)); for (const x of path) spin(x, -run, s.dt); spin(kick, handing ? 30 : 0, s.dt);
      const roll = handing ? 24 : amped || trap ? -24 : 0; spin(amp[0], roll, s.dt); spin(amp[1], -roll, s.dt); spin(amp[2], roll, s.dt);
    },
  };
});
