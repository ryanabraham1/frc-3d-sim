import { bar, box, drivebase, mat, overRollers, pivot, registerRobotModel, spin, tubeMat, underBumperEntry, wire, type ModelKit } from '@engine/robot/models';
import { ARM_SWING_RATE, LIFT_RATE, scoringSlew } from '@engine/robot/scoringReadiness';
import { inch } from '@engine/units';
import { beam, bearing, bellyElectronics, beltRun, BLACK, cutPlate, disc, dragChain, floorIntake, flywheels, gear, gripTube, harness, kraken, moduleCovers, NYLON, prepareParts, RUBBER, STEEL, trussPlate, zigzag, type P2 } from './crescendoParts';

/**
 * 4414 HighTide TIDEPOD (2024).
 *
 * Sources: The Blue Alliance 4414/2024 match photo xfW6W4I (red bumpers, main reference). TBA photo sf7gtGi (teal bumpers, low
 * resolution) shows a different, lower layout and is not modelled. Chief Delphi 460154 is the reveal video; no CAD or binder.
 *  - Archetype (photo): ELEVATOR + ARM, no turret. Two VERTICAL uprights (raw silver on one side, black on the other), a black
 *    plated carriage between them near the top, and an arm of teal triangle-pocketed plates hanging from it.
 *  - Intake end: the black roller ramp that climbs from the bumper toward the uprights (back). Scoring end: opposite (front)
 *    [EST: the photo doesn't show a shot; the hanging arm, its large wheels and the drag chain are on that side].
 *  - Colours: teal perforated braces from the frame corners to the upright tops, teal arm plates, black frame, plates, ramp
 *    and rollers, silver upright / hook plates / electronics plate, grey foam wheels, orange RSL.
 *  - Climber (photo): two upright Krakens and an arched silver hook plate at the foot of each upright; that the hooks ride an
 *    inner stage up to the chain is [EST].
 *  - Height ~25 in: measured on the photo against the 5 in bumper [EST]. Capacity 1 NOTE (G409).
 */
registerRobotModel('tidepod-4414', (k: ModelKit) => {
  prepareParts();
  const { frameLength: L, frameWidth: W, bumperTop: bt, height: H } = k.config, f = -k.groundSide;
  const teal = mat(0x0c8f92, { metal: 0.45, rough: 0.42 }), tealTube = tubeMat(0x0c8f92), foam = mat(0x9a9da0, { metal: 0, rough: 0.85 }), raw = mat(0xaeb3b8, { metal: 0.75, rough: 0.38 }), lime = mat(0x35d05a, { metal: 0, rough: 0.5 });
  const base = drivebase(k, { tube: BLACK, motorRing: 0x0c8f92 }), intake = floorIntake(k, { plate: BLACK });
  const r = pivot(k.visual, 0, 0); if (f < 0) r.rotation.y = Math.PI; // drawn with the shooting end at +x
  moduleCovers(k, NYLON, bt + 0.002, 0.008); bellyElectronics(k, { x: f * 0.1, flip: f < 0 });

  const ux = -0.12, uz = W / 2 - 0.075, top = H - 0.012, oz = W / 2 - 0.018; // uprights; corner braces
  for (const s of [-1, 1]) {
    const m = s < 0 ? raw : BLACK;
    box(r, 0.0508, top - bt + 0.05, 0.0254, m, ux, (top + bt - 0.05) / 2, s * uz);
    for (const d of [-1, 1]) box(r, 0.004, top - bt, 0.008, s < 0 ? STEEL : raw, ux + d * 0.0265, (top + bt) / 2, s * uz); // bearing rails
    box(r, 0.056, 0.012, 0.031, BLACK, ux, top + 0.004, s * uz);
    trussPlate(r, [[ux - 0.085, bt - 0.03], [ux + 0.07, bt - 0.03], [ux + 0.032, bt + 0.12], [ux - 0.03, bt + 0.12]], [[[ux - 0.06, bt], [ux + 0.03, bt + 0.05]], [[ux + 0.045, bt + 0.04], [ux - 0.03, bt + 0.1]]], { w: 0.011, t: 0.005, m: s < 0 ? STEEL : BLACK, z: s * (uz + 0.016) });
    // Teal perforated brace, outboard: frame corner up to the upright's top, white rivets on its outer face.
    const a: P2 = [-L / 2 + 0.02, bt - 0.02], b: P2 = [ux - 0.02, top - 0.004];
    beam(r, [a[0], a[1], s * oz], [b[0], b[1], s * oz], 0.0254, 0.0254, tealTube);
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
  beam(r, [ux, bt - 0.02, -uz], [ux, bt - 0.02, uz], 0.0254, 0.0508, BLACK);

  // ── Roller ramp from the intake to the uprights ──
  const rp: P2[] = [[-L / 2 + 0.075, bt + 0.0], [-0.225, bt + 0.045], [-0.15, bt + 0.09], [-0.075, bt + 0.135]], rz = uz - 0.075;
  const path = rp.map(([x, y], i) => gripTube(r, x, y, i ? 0.019 : 0.022, 2 * rz - 0.012, RUBBER, { ends: BLACK }));
  for (const s of [-1, 1]) {
    trussPlate(r, [[-L / 2 + 0.04, bt - 0.035], [-0.05, bt + 0.06], [-0.04, bt + 0.165], [-0.09, bt + 0.165], [-L / 2 + 0.05, bt + 0.028]], zigzag([-L / 2 + 0.07, bt - 0.025], [-0.06, bt + 0.06], [-L / 2 + 0.09, bt + 0.045], [-0.09, bt + 0.16], 6), { w: 0.009, t: 0.005, m: BLACK, z: s * rz, bosses: rp.map(([x, y]) => [x, y, 0.017]) });
    for (const [x, y] of rp) bearing(r, x, y, s * (rz + 0.004), 0.012);
    bar(r, [-0.05, bt + 0.075, s * rz], [-0.02, bt - 0.02, s * rz], 0.016, BLACK); bar(r, [-L / 2 + 0.06, bt - 0.02, s * rz], [-L / 2 + 0.06, bt - 0.04, s * (rz + 0.04)], 0.016, BLACK);
    // Struts up to the high transfer roller in front of the big wheels.
    trussPlate(r, [[-0.105, bt + 0.155], [-0.085, bt + 0.155], [-0.062, bt + 0.255], [-0.1, bt + 0.262], [-0.125, bt + 0.25], [-0.21, bt + 0.09], [-0.19, bt + 0.085]], [[[-0.17, bt + 0.12], [-0.1, bt + 0.17]]], { w: 0.008, t: 0.005, m: BLACK, z: s * (rz - 0.008), bosses: [[-0.095, bt + 0.243, 0.017]] });
    beltRun(r, rp[1], rp[2], s * (rz + 0.012), 0.013, 0.013, 0.008); beltRun(r, rp[2], rp[3], s * (rz + 0.021), 0.013, 0.013, 0.008);
  }
  const high = gripTube(r, -0.095, bt + 0.243, 0.0185, 2 * rz - 0.03); path.push(high);
  kraken(r, -0.19, bt - 0.002, 0.07); kraken(r, -L / 2 + 0.1, bt - 0.034, -rz + 0.07, 'z', -1); harness(r, [[-0.19, bt + 0.03, 0.05], [-0.14, bt + 0.055, 0.08], [-0.1, bt + 0.02, 0.13], [-0.02, bt - 0.02, 0.15]], 0.005);
  // RSL and corner electronics plates.
  box(r, 0.05, 0.05, 0.05, BLACK, -L / 2 + 0.07, bt - 0.004, -uz + 0.02);
  const ex = L / 2 - 0.075; cutPlate(r, [[ex - 0.075, bt - 0.03], [ex + 0.065, bt - 0.03], [ex + 0.065, bt + 0.075], [ex - 0.075, bt + 0.075]], 0.004, raw, -oz, [], Array.from({ length: 16 }, (_, i) => [ex - 0.062 + (i % 8) * 0.0163, bt + (i < 8 ? 0.064 : 0.03), 0.0025] as [number, number, number]));
  box(r, 0.12, 0.05, 0.03, NYLON, ex, bt + 0.03, -oz + 0.02); for (let i = 0; i < 4; i++) box(r, 0.008, 0.004, 0.01, lime, ex - 0.03 + i * 0.02, bt + 0.057, -oz + 0.02);
  for (const s of [-1, 1]) gear(r, 0.09, bt + 0.01, s * (uz + 0.01), 0.032, 30, 0.012, raw, 5);

  // ── Hooks on the inner stage of each upright ──
  const hooks = [-1, 1].map(s => {
    const g = pivot(r, 0, 0); box(g, 0.042, top - bt - 0.01, 0.018, raw, ux, (top + bt) / 2, s * uz); // inner stage tube inside the upright
    for (const d of [0, 1]) cutPlate(g, [[ux - 0.035, bt + 0.04], [ux - 0.03, bt + 0.13], [ux - 0.045, bt + 0.168], [ux - 0.075, bt + 0.175], [ux - 0.105, bt + 0.16], [ux - 0.115, bt + 0.12], [ux - 0.1, bt + 0.118], [ux - 0.088, bt + 0.142], [ux - 0.065, bt + 0.142], [ux - 0.056, bt + 0.12], [ux - 0.062, bt + 0.04]], 0.005, STEEL, s * (uz - 0.034 + d * 0.052), [], [[ux - 0.046, bt + 0.08, 0.006], [ux - 0.046, bt + 0.06, 0.004]]);
    box(g, 0.02, 0.02, 0.056, BLACK, ux - 0.046, bt + 0.07, s * (uz - 0.008));
    return g;
  });

  // ── Carriage: black plated roller box between the uprights ──
  const car = pivot(r, 0, 0), cz = uz - 0.022, cy = top - 0.09;
  const outline: P2[] = [[ux - 0.035, cy + 0.02], [ux - 0.03, cy + 0.088], [ux + 0.115, cy + 0.088], [ux + 0.145, cy + 0.06], [ux + 0.125, cy - 0.03], [ux + 0.06, cy - 0.085], [ux + 0.01, cy - 0.07]];
  for (const s of [-1, 1]) {
    trussPlate(car, outline, [[[ux + 0.02, cy + 0.08], [ux + 0.05, cy + 0.0]], [[ux + 0.05, cy], [ux + 0.1, cy + 0.08]], [[ux, cy - 0.02], [ux + 0.05, cy]], [[ux + 0.05, cy], [ux + 0.13, cy + 0.02]], [[ux + 0.05, cy], [ux + 0.05, cy - 0.08]]], { w: 0.012, t: 0.006, m: BLACK, z: s * cz, bosses: [[ux + 0.05, cy, 0.024], [ux - 0.012, cy + 0.066, 0.02], [ux - 0.012, cy + 0.022, 0.016]] });
    for (const [x, y] of [[ux - 0.012, cy + 0.066], [ux + 0.05, cy], [ux + 0.09, cy + 0.066]] as const) bearing(car, x, y, s * (cz + 0.004), 0.014);
    for (const y of [cy + 0.06, cy - 0.04]) { box(car, 0.076, 0.03, 0.012, BLACK, ux, y, s * (uz - 0.021)); for (const d of [-1, 1]) disc(car, ux + d * 0.034, y, s * (uz - 0.013), 0.009, 0.012, STEEL, 12); }
    beltRun(car, [ux + 0.05, cy], [ux + 0.09, cy + 0.066], s * (cz + 0.012), 0.013, 0.014, 0.009);
  }
  const amp = [gripTube(car, ux - 0.012, cy + 0.066, 0.0185, 2 * cz - 0.04), gripTube(car, ux - 0.012, cy + 0.024, 0.014, 2 * cz - 0.03, mat(0x1c1d1f, { metal: 0.1, rough: 0.5 }))];
  disc(car, ux - 0.034, cy + 0.0, 0, 0.0075, 2 * cz, raw, 14); disc(car, ux - 0.024, cy - 0.038, 0, 0.005, 2 * cz - 0.01, raw, 10);
  bar(car, [ux + 0.12, cy + 0.076, -cz], [ux + 0.12, cy + 0.076, cz], 0.018, BLACK); box(car, 0.1, 0.004, 0.16, mat(0xff5a1c, { metal: 0, rough: 0.7 }), ux + 0.05, cy + 0.08, -0.04); // orange tape / tag
  box(car, 0.03, 0.05, 0.09, NYLON, ux - 0.012, cy - 0.052, 0.07); box(car, 0.004, 0.035, 0.05, raw, ux - 0.029, cy - 0.052, 0.07);
  box(car, 0.03, 0.075, 0.085, BLACK, ux - 0.014, cy - 0.05, -0.05); box(car, 0.033, 0.014, 0.088, lime, ux - 0.014, cy - 0.022, -0.05); box(car, 0.033, 0.012, 0.014, lime, ux - 0.014, cy - 0.07, -0.014);
  wire(car, [[ux - 0.02, cy - 0.03, 0.12], [ux - 0.03, cy - 0.055, 0.02], [ux - 0.02, cy - 0.02, -0.12]], 0xc62828, 0.0028); wire(car, [[ux - 0.015, cy - 0.04, 0.13], [ux - 0.032, cy - 0.07, 0.01], [ux, cy - 0.03, -0.14]], 0x15171a, 0.0032);
  for (const s of [-1, 1]) { kraken(car, ux + 0.098, cy + 0.028, s * 0.1, 'z', s > 0 ? 1 : -1); gear(car, ux + 0.05, cy, s * (cz - 0.012), 0.03, 30, 0.009, NYLON, 5); }

  // ── Teal arm hanging from the carriage; the NOTE leaves square to it, between the big wheels ──
  const arm = pivot(car, ux + 0.05, cy); arm.name = 'tidepod-arm';
  const len = 0.35, az = cz - 0.03, mid = 0.215, gap = 0.067; // drawn along the arm's local +x
  for (const s of [-1, 1]) {
    trussPlate(arm, [[-0.02, -0.02], [0.02, -0.027], [len, -0.021], [len, 0.021], [0.02, 0.027], [-0.02, 0.02]], zigzag([0.02, -0.022], [len - 0.01, -0.018], [0.045, 0.022], [len - 0.01, 0.018], 13), { w: 0.0065, t: 0.0065, m: teal, z: s * az, bosses: [[0, 0, 0.024], [mid - gap, 0, 0.017], [mid + gap, 0, 0.017]] });
    trussPlate(arm, [[0.05, 0.0], [0.09, -0.06], [mid + 0.09, -0.075], [mid + 0.105, 0.0], [mid + 0.07, 0.05], [0.12, 0.05]], [[[0.12, 0.045], [0.13, -0.06]], [[mid, 0.045], [mid - 0.02, -0.065]], [[mid + 0.06, 0.04], [mid + 0.03, -0.07]]], { w: 0.01, t: 0.005, m: BLACK, z: s * (az - 0.02), bosses: [[mid - gap, 0, 0.018], [mid + gap, 0, 0.018]] });
    for (const d of [-1, 1]) { bearing(arm, mid + d * gap, 0, s * (az + 0.005), 0.0145); kraken(arm, mid + d * 0.045, -0.052, s * (az - 0.07), 'z', s > 0 ? 1 : -1); beltRun(arm, [mid + d * 0.045, -0.052], [mid + d * gap, 0], s * (az - 0.011), 0.011, 0.014, 0.008); }
    box(arm, 0.03, 0.014, 0.036, BLACK, len - 0.015, 0, s * (az - 0.015));
  }
  for (const x of [len - 0.012, 0.035]) box(arm, 0.02, 0.02, 2 * az, BLACK, x, 0, 0);
  const fly = [-1, 1].map(d => flywheels(arm, mid + d * gap, 0, { zs: [-0.085, 0.085], r: 0.058, w: 0.1, half: az, tread: foam, grooves: 1 }));
  harness(car, [[ux + 0.02, cy + 0.03, -cz + 0.02], [ux + 0.1, cy - 0.04, -cz - 0.006], [ux + 0.075, cy - 0.075, -cz + 0.004], [ux + 0.04, cy - 0.06, -cz + 0.02]], 0.0065);

  // Drag chain: tall loop on the silver-upright side, from the carriage down to the frame and back up to its fixed end.
  const dc = pivot(r, 0, 0), dz = -cz + 0.002, chain = [0, 1].map(() => pivot(dc, 0, 0));
  bar(r, [0.14, bt - 0.02, dz], [0.045, bt + 0.24, dz], 0.018, BLACK); beam(car, [ux + 0.1, cy + 0.06, dz - 0.004], [ux + 0.155, cy + 0.045, dz - 0.004], 0.04, 0.005, BLACK);
  dragChain(chain[0], [[0.06, bt + 0.25, dz], [0.115, bt + 0.12, dz], [0.155, bt + 0.03, dz], [0.185, bt + 0.012, dz], [0.2, bt + 0.045, dz]], 0.034, 0.024);
  dragChain(chain[1], [[0.2, bt + 0.045, dz], [0.155, bt + 0.2, dz], [0.105, cy - 0.02, dz], [ux + 0.15, cy + 0.05, dz]], 0.034, 0.024);
  const span = cy + 0.05 - (bt + 0.045); // the free run stretches with the carriage (links slide over the bend) [visual only]

  const held = pivot(arm, mid, 0.0); held.rotation.z = Math.PI / 2; held.name = 'tidepod-note';
  let ext = 0, ang = 0.6 - Math.PI / 2, climb = 0;
  arm.rotation.z = ang;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    climbAnchor: hooks[1],
    lightAt: [f * (-L / 2 + 0.07), bt + 0.03, f * (-uz + 0.02)],
    // Under the bumper, up the ramp and between the big wheels.
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, path.slice(0, 4), 0.036)] },
    update(s) {
      base.update(s); intake.update(s);
      const amped = !!(s.amp ?? s.passing);
      ext = scoringSlew(ext, amped ? 0.3 : 0, LIFT_RATE, s.dt, 5); car.position.y = ext;
      chain[1].scale.y = 1 + ext / span; chain[1].position.y = -(bt + 0.045) * (ext / span);
      ang = scoringSlew(ang, (amped ? 1.05 : s.enabled && (s.aiming || s.firing > 0) ? s.hood : 0.6) - Math.PI / 2, ARM_SWING_RATE, s.dt, 9); arm.rotation.z = ang;
      const want = s.climb > 0.5 ? 0.46 : s.climb > 0.05 ? 0.12 : 0; climb += (want - climb) * (1 - Math.exp(-5 * Math.max(s.dt, 0)));
      for (const h of hooks) h.position.y = Math.max(climb, ext); // the inner stage carries both the carriage and the hooks
      const fs = s.enabled ? 40 + 50 * s.firing : 0, run = s.intaking || s.firing > 0 ? 24 : 0;
      spin(fly[0], -fs, s.dt); spin(fly[1], fs, s.dt);
      for (const x of path) spin(x, -run, s.dt);
      for (const x of amp) spin(x, amped ? 24 : 0, s.dt);
    },
  };
});
