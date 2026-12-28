import * as THREE from 'three';
import { approach, bar, battery, box, controller, drivebase, fillBlock, flowAt, hopperStow, mat, plate, registerRobotModel, spin, tubeMat, type ModelKit } from '@engine/robot/models';
import { FUEL, FUEL_R, latchDeploy } from './rebuiltParts';
import { arcSheet, cyl, drum, hardware, line, print, rackIntake, ring, rivets, roundPlate, sheet, wheelRow, wrapHead, type P2, type P3 } from './photoParts';
import { pocketPlate, webPlate } from './teamShooterDetail';

// ── 1778 Chill Out HAILSTORM. Verification checklist (CLAUDE.md "Never model a robot from a guess"). Built robot photos
//    win over the CAD render. Sources: TBA 2026 refs/1778-2026: FUfGkeY (shop, intake out), rE11grt (intake end, stowed),
//    we5DaEU (scoring-end corner), cd0 (CAD release render, Chief Delphi "1778 2026 CAD & Code Release" + Q&A).
//    - Archetype: TURRET on a silver plate at the end opposite the intake, over a spindexer with a stepped cone (Q&A:
//      "bottle rocket" cone; the built one is navy printed steps). Low trench robot.
//    - Intake end: back. Clear racks with black belts teeth, silver trussed triangular end plates, black drum above and
//      below a perforated silver box rail, long silver swing arms with a black bar at the carpet. A fixed hex kicker
//      shaft with blue sleeves and blue collars stays on the frame edge.
//    - Hopper: clear box, white "CHILL OUT 1778" and black penguins on the end panel, "HAILSTORM" on the lid; white bowl
//      fence, blue printed corner covers; tall perforated post with a white cap and the white sleeved cable loop.
//    - Head: silver ladder arms, black rollers, gold-rimmed blue flywheels, cream hood, Krakens.
//    - The rack shakes in and out while shooting and ends shut: [EST], from other rack-intake robots; FUEL in the run-out section has no other way in.
//    - Capacity 38: what fits under the hard lid (rE11grt) with the rack out, measured in the sim [EST]. 11 FUEL/s [EST]. Electronics layout under the turret is [EST].
registerRobotModel('hailstorm-1778', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide, f = -side;
  const hw = hardware(), { alu, steel, black, rubber, wires } = hw, xb = (x: number) => f * x;
  const perf = tubeMat(0xb7bdc3), blue = mat(0x1c46c8, { metal: 0.05, rough: 0.55 }), sleeve = mat(0x2f55b8, { metal: 0, rough: 0.8 }), navy = mat(0x35528f, { metal: 0, rough: 0.7 }), collar = mat(0x1b8fc4, { metal: 0.6, rough: 0.3 });
  const gold = mat(0xd0a13a, { metal: 0.8, rough: 0.3 }), cream = mat(0xe9e4d2, { metal: 0, rough: 0.7 }), white = mat(0xeff0ef, { metal: 0, rough: 0.65 });
  const clear = mat(0xdde9f4, { opacity: 0.12, metal: 0, rough: 0.07 }), edge = mat(0x9fb6dc, { opacity: 0.6, metal: 0, rough: 0.2 });
  const db = drivebase(k, { tube: perf, motorRing: 0x2f62d4 });
  const wallZ = W / 2 - 0.013, tx = c.launcher.mounts?.[0]?.forward ?? L * 0.27, deckY = H - 0.175, split = xb(-0.0);

  // ── Clear box: tall half over the bowl, sponsor half round the turret ──
  const shellG = new THREE.Group(); shellG.name = 'hailstorm-clear-box'; shellG.userData.fuelStructure = true; k.visual.add(shellG);
  for (const s of [-1, 1]) {
    const z = s * wallZ, end = xb(-L / 2 + 0.03), cut = xb(0.1);
    sheet(shellG, [Math.abs(split - end) + 0.1, H - 0.045 - bt - 0.03, 0.004], [(cut + end) / 2, (H - 0.045 + bt + 0.03) / 2, z - s * 0.006], clear, edge);
    // Sponsor panel with its rounded, stepped back edge (FUfGkeY).
    roundPlate(shellG, [[xb(L / 2 - 0.012), bt + 0.045], [xb(0.135), bt + 0.015], [xb(0.125), bt + 0.13], [xb(0.16), bt + 0.19], [xb(0.135), H - 0.045], [xb(L / 2 - 0.012), H - 0.05]], 0.02, 0.004, clear, z + s * 0.004);
    for (const x of [xb(-L / 2 + 0.045), xb(-0.12), xb(0.06)]) { box(shellG, 0.034, 0.016, 0.016, alu, x, H - 0.052, z - s * 0.014); rivets(shellG, [[x - 0.009, H - 0.052, z - s * 0.002], [x + 0.009, H - 0.052, z - s * 0.002]], 'z', black, 0.0055, 0.006); }
  }
  const lid = sheet(shellG, [L / 2 - 0.04, 0.004, 2 * wallZ], [xb(-(L / 2 + 0.02) / 2 + 0.01), H - 0.042, 0], clear, edge); lid.userData.fuelNoContact = true;
  sheet(shellG, [0.004, H - 0.06 - bt - 0.045, 2 * wallZ - 0.03], [xb(L / 2 - 0.01), (H - 0.06 + bt + 0.045) / 2, 0], clear, edge);
  const nearZ = wallZ + 0.0075;
  for (const s of [-1, 1]) {
    const rotY = s > 0 ? 0 : Math.PI, z = s * nearZ, P = (t: string, w: number, h: number, x: number, y: number, style?: string) => print(shellG, t, { w, h, x: xb(x), y, z, rotY, style });
    P('BRPH', 0.075, 0.026, 0.27, H - 0.075); P('BOEING', 0.105, 0.024, 0.25, H - 0.135, 'italic 900'); P('FIRST', 0.05, 0.017, 0.205, bt + 0.165, 'italic 900'); P('WASHINGTON', 0.09, 0.017, 0.205, bt + 0.147, '900'); P('TAP Plastics', 0.065, 0.016, 0.29, bt + 0.13, '700'); P('Edmonds', 0.055, 0.015, 0.2, bt + 0.1, '700'); P('School District', 0.085, 0.015, 0.2, bt + 0.083, '700');
  }
  const front = f > 0 ? Math.PI / 2 : -Math.PI / 2, fx = xb(L / 2 - 0.0065);
  for (const [t, w, h, y, z] of [['WCP', 0.12, 0.05, H - 0.1, 0.21], ['SWERVE DRIVE', 0.12, 0.018, bt + 0.17, 0.2], ['SPECIALTIES', 0.12, 0.016, bt + 0.152, 0.2], ['onshape', 0.13, 0.034, bt + 0.09, 0.21], ['CHILL OUT 1778', 0.2, 0.034, bt + 0.09, -0.17], ['BOEING', 0.15, 0.036, H - 0.1, -0.19]] as [string, number, number, number, number][]) print(shellG, t, { w, h, x: fx, y, z, rotY: front });

  // Perforated corner posts at the scoring end, trussed feet, black cameras on top.
  for (const s of [-1, 1]) {
    const x = xb(L / 2 - 0.028), z = s * (W / 2 - 0.03);
    bar(k.visual, [x, bt - 0.03, z], [x, H - 0.075, z], 0.0254, perf);
    pocketPlate(k.visual, [[x, bt - 0.035], [x + xb(0.012), bt + 0.075], [x - xb(0.012), bt + 0.075], [x - xb(0.12), bt - 0.025], [x - xb(0.12), bt - 0.035]], [[[x - xb(0.016), bt + 0.05], [x - xb(0.016), bt + 0.012], [x - xb(0.055), bt + 0.012]], [[x - xb(0.035), bt - 0.0], [x - xb(0.065), bt - 0.0], [x - xb(0.095), bt - 0.024], [x - xb(0.02), bt - 0.024]]], alu, z + s * 0.016, 0.004);
    box(k.visual, 0.05, 0.062, 0.045, black, x - xb(0.004), H - 0.042, z - s * 0.006); cyl(k.visual, 0.015, 0.012, rubber, x + xb(0.024), H - 0.04, z - s * 0.006, 'x', 20); cyl(k.visual, 0.009, 0.014, steel, x + xb(0.025), H - 0.04, z - s * 0.006, 'x', 16);
    box(k.visual, 0.028, 0.13, 0.022, black, x - xb(0.028), H - 0.15, z - s * 0.012);
    for (const y of [H - 0.1, H - 0.2]) box(k.visual, 0.058, 0.004, 0.05, wires.blue, x - xb(0.013), y, z - s * 0.005);
  }

  // ── Spindexer: white fence, silver pocketed plate, navy stepped cone; blue covers fill the corners ──
  const R = 0.262, cx = xb(-0.062), y0 = bt + 0.012;
  const fence = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.075, 48, 1, true, 0, Math.PI * 2), white.clone()); (fence.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; fence.position.set(cx, y0 + 0.02, 0); fence.userData.fuelStructure = true; k.visual.add(fence);
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + 0.2; box(k.visual, 0.012, 0.09, 0.006, black, cx + Math.cos(a) * (R + 0.004), y0 + 0.01, Math.sin(a) * (R + 0.004)).rotation.y = Math.PI / 2 - a; }
  const pan = plate(k.visual, Array.from({ length: 40 }, (_, i) => [Math.cos(i * Math.PI / 20) * (R + 0.008), Math.sin(i * Math.PI / 20) * (R + 0.008)] as P2), 0.005, alu, 0, Array.from({ length: 24 }, (_, i) => { const r = i < 8 ? 0.11 : 0.2, a = i < 8 ? i * Math.PI / 4 : i * Math.PI / 8; return [Math.cos(a) * r, Math.sin(a) * r, i < 8 ? 0.028 : 0.03]; })); pan.rotation.x = Math.PI / 2; pan.position.set(cx, y0 - 0.02, 0);
  const rotor = new THREE.Group(); rotor.position.set(cx, y0, 0); rotor.name = 'hailstorm-spindexer'; k.visual.add(rotor);
  cyl(rotor, R * 0.965, 0.004, mat(0xdfe7ee, { opacity: 0.35, metal: 0, rough: 0.1 }), 0, 0, 0, 'y', 48);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; box(rotor, R * 0.7, 0.01, 0.012, black, Math.cos(a) * R * 0.58, 0.006, Math.sin(a) * R * 0.58).rotation.y = -a; }
  for (let i = 0; i < 7; i++) {
    const r = 0.078 - i * 0.0085, n = 12, pts = Array.from({ length: n * 2 }, (_, j) => { const a = (j + i) * Math.PI / n, q = j % 2 ? r : r * 0.88; return [Math.cos(a) * q, Math.sin(a) * q] as P2; });
    const step = pocketPlate(rotor, pts, [], navy, 0, 0.0145); step.rotation.x = Math.PI / 2; step.position.y = 0.012 + i * 0.0165;
    cyl(rotor, r * 0.8, 0.005, sleeve, 0, 0.0205 + i * 0.0165, 0, 'y', 14);
  }
  cyl(rotor, 0.019, 0.012, collar, 0, 0.13, 0, 'y', 18); cyl(rotor, 0.007, 0.022, steel, 0, 0.134, 0, 'y', 6);
  for (const s of [-1, 1]) {
    // Sloped blue printed covers over the swerve modules at the intake end.
    const pts: P2[] = [[xb(-L / 2 + 0.035), s * (W / 2 - 0.05)], [xb(-L / 2 + 0.035), s * 0.13], [xb(-0.24), s * 0.185], [xb(-0.17), s * 0.245], [xb(-0.12), s * (W / 2 - 0.05)]];
    const cover = pocketPlate(k.visual, pts, [], blue, 0, 0.02); cover.rotation.x = Math.PI / 2; cover.position.y = bt + 0.07; cover.name = 'hailstorm-corner-cover'; cover.userData.fuelStructure = true;
    rivets(k.visual, pts.map(([x, z]) => [x * 0.96 + cx * 0.04, bt + 0.082, z * 0.94] as P3), 'y', black);
  }
  // Fixed kicker: hex shaft, blue sleeves over black spacers, blue collars.
  const kick = new THREE.Group(); kick.position.set(xb(-L / 2 + 0.028), bt - 0.008, 0); kick.name = 'hailstorm-kicker'; kick.userData.flowSpinAxis = 'z'; kick.userData.fuelDrivenSurface = true; k.visual.add(kick);
  cyl(kick, 0.0075, W * 0.93, steel, 0, 0, 0, 'z', 6); cyl(kick, 0.012, W * 0.62, black, 0, 0, 0, 'z', 14);
  for (let i = 0; i < 8; i++) cyl(kick, 0.0185, 0.03, sleeve, 0, 0, (i - 3.5) * W * 0.083, 'z', 18);
  for (const s of [-1, 1]) for (const z of [0.36, 0.455]) cyl(kick, 0.0175, 0.018, collar, 0, 0, s * W * z, 'z', 18);

  // ── Rack gearboxes: big silver trussed plates, gears, spacers and Krakens ──
  for (const s of [-1, 1]) {
    const pts: P2[] = [[-0.3, -0.015], [-0.12, -0.015], [-0.105, 0.03], [-0.12, 0.13], [-0.13, 0.185], [-0.155, 0.19], [-0.19, 0.165], [-0.285, 0.05]].map(([x, y]) => [xb(x), bt + y] as P2), hub: P2 = [xb(-0.185), bt + 0.075];
    for (const dz of [0, 0.036]) webPlate(k.visual, pts, hub, alu, s * (W / 2 - 0.011 - dz), { t: 0.0055, ring: 0.34, web: 0.11, maxEdge: 0.075 }).name = 'hailstorm-rack-gearbox';
    const z = s * (W / 2 - 0.008);
    for (const [x, y, r] of [[-0.185, 0.075, 0.02], [-0.275, 0.018, 0.017], [-0.14, 0.02, 0.016]]) hw.bearing(k.visual, xb(x), bt + y, z, r);
    pocketPlate(k.visual, Array.from({ length: 60 }, (_, i) => [hub[0] + Math.cos(i * Math.PI / 30) * (i % 2 ? 0.04 : 0.036), hub[1] + Math.sin(i * Math.PI / 30) * (i % 2 ? 0.04 : 0.036)] as P2), [], steel, s * (W / 2 - 0.028), 0.008);
    for (const [x, y] of [[-0.14, 0.175], [-0.18, 0.16], [-0.215, 0.125], [-0.125, 0.12]] as P2[]) { cyl(k.visual, 0.0105, 0.03, steel, xb(x), bt + y, s * (W / 2 - 0.029), 'z', 16); cyl(k.visual, 0.006, 0.05, black, xb(x), bt + y, s * (W / 2 - 0.029), 'z', 8); }
    hw.kraken(k.visual, xb(-0.14), bt + 0.03, s * (W / 2 - 0.088), 'z', s);
  }

  // ── Turret table: silver plate on perforated posts, trussed brackets, wiring below ──
  const table = new THREE.Group(); table.name = 'hailstorm-turret-table'; table.userData.fuelStructure = true; k.visual.add(table);
  for (const x of [tx - 0.095, tx + 0.105]) for (const s of [-1, 1]) {
    // The inner pair stands outside the bowl's fence and carries the table on a cross tube.
    const lz = x < tx ? 0.245 : 0.135, dz = lz - 0.135;
    bar(table, [x, bt - 0.03, s * lz], [x, deckY - 0.004, s * lz], 0.0254, perf);
    if (dz) box(table, 0.0254, 0.006, lz, perf, x, deckY - 0.004, s * lz / 2);
    roundPlate(table, [[x - 0.014, deckY - 0.004], [x + 0.055, deckY - 0.004], [x + 0.05, deckY - 0.03], [x - 0.0, deckY - 0.075], [x - 0.014, deckY - 0.07]], 0.01, 0.004, alu, s * (0.15 + dz), [[[x + 0.0, deckY - 0.014], [x + 0.036, deckY - 0.014], [x + 0.002, deckY - 0.05]]]);
    rivets(table, [[x, deckY - 0.02, s * (0.153 + dz)], [x + 0.042, deckY - 0.012, s * (0.153 + dz)], [x, deckY - 0.062, s * (0.153 + dz)]], 'z', steel);
  }
  const circle = (r: number, n = 32) => Array.from({ length: n }, (_, i) => [tx + Math.cos(-i * 2 * Math.PI / n) * r, Math.sin(-i * 2 * Math.PI / n) * r] as P2);
  const slots = Array.from({ length: 4 }, (_, i) => { const a = Math.PI / 4 + i * Math.PI / 2, p = (r: number, d: number): P2 => [tx + Math.cos(a + d) * r, Math.sin(a + d) * r]; return [p(0.125, -0.2), p(0.165, -0.1), p(0.165, 0.1), p(0.125, 0.2)]; });
  const top = pocketPlate(table, [[tx - 0.13, -0.17], [tx + 0.13, -0.17], [tx + 0.13, 0.17], [tx - 0.13, 0.17]], [circle(0.1), ...slots], alu, 0, 0.005); top.rotation.x = Math.PI / 2; top.position.y = deckY;
  ring(table, 0.098, 0.15, 0.003, mat(0xcfe0ee, { opacity: 0.4, metal: 0, rough: 0.1 }), tx, deckY + 0.004, 0);
  battery(table, tx + 0.055, bt - 0.075, 0, Math.PI / 2); box(table, 0.18, 0.003, 0.24, black, tx + 0.01, bt - 0.02, 0);
  for (const z of [-0.21, 0.21]) { controller(table, tx + 0.03, bt - 0.02, z); controller(table, tx - 0.04, bt - 0.02, z, 0xff8a1e); hw.kraken(table, tx - 0.01, bt + 0.05, z * 0.42, 'z', Math.sign(z)); }
  for (let i = 0; i < 5; i++) hw.cable(table, [[tx + 0.12, bt + 0.03 + i * 0.007, -0.27], [tx + 0.13, bt + 0.06 + i * 0.004, -0.12], [tx + 0.13, bt + 0.05 + i * 0.006, 0.1], [tx + 0.1, bt + 0.02 + i * 0.008, 0.27]], i === 3 ? wires.red : wires.blue, 0.0035);
  hw.cable(table, [[tx + 0.115, bt + 0.05, 0.27], [tx + 0.12, bt + 0.075, 0.2], [tx + 0.12, bt + 0.11, 0.15], [tx + 0.09, deckY + 0.02, 0.125]], wires.black, 0.009);
  // Lift from the bowl's rim into the throat.
  // FUEL climbs out of the bowl over its fence, on two blue rollers behind it.
  const lifts = ([[0.036, 0.085, 1], [0.071, 0.122, 1]] as P3[]).map(([x, y, turn]) => ({ o: wheelRow(table, tx + x, bt + y, [-0.035, 0.035], 0.02, 0.028, sleeve, black, 0.19), turn }));
  for (const s of [-1, 1]) pocketPlate(table, [[tx + 0.02, bt + 0.05], [tx + 0.055, bt + 0.05], [tx + 0.095, bt + 0.125], [tx + 0.095, deckY - 0.004], [tx - 0.0, deckY - 0.004], [tx + 0.02, deckY - 0.05]], [], black, s * 0.09, 0.005);

  // Tall perforated post with the white cap and the white sleeved loop that follows the intake.
  const px = xb(0.045), pz = wallZ - 0.035;
  box(k.visual, 0.044, H - 0.08 - bt + 0.03, 0.044, perf, px, (H - 0.08 + bt - 0.03) / 2, pz); box(k.visual, 0.046, 0.028, 0.046, white, px, H - 0.078, pz);
  const loop = new THREE.Group(), reach = Math.abs(xb(-L / 2 + 0.05) - px); loop.name = 'hailstorm-white-cable'; loop.position.set(px, 0, pz - 0.035); k.visual.add(loop);
  const run = (d: number) => side * reach * d;
  hw.cable(loop, [[0, H - 0.16, 0], [run(0.12), H - 0.1, 0.0], [run(0.35), H - 0.07, -0.01], [run(0.6), H - 0.11, -0.01], [run(0.85), H - 0.1, 0.005], [run(0.99), H - 0.16, 0.012], [run(1), H - 0.23, 0.012]], white, 0.0125);
  for (const d of [0.35, 0.86]) cyl(loop, 0.0135, 0.004, black, run(d), d < 0.5 ? H - 0.07 : H - 0.101, d < 0.5 ? -0.01 : 0.005, 'x', 14);
  for (let i = 0; i < 4; i++) hw.cable(loop, [[run(1), H - 0.225, 0.008 + i * 0.003], [run(1.0), bt + 0.13, -0.01 - i * 0.006], [run(1.02), bt + 0.115, -0.06 - i * 0.012]], [wires.red, wires.yellow, wires.green, wires.black][i], 0.003);

  // ── Head ──
  const t = k.turret; t.position.set(tx, H - 0.12, 0);
  const head = new THREE.Group(); head.name = 'hailstorm-head'; head.userData.fuelStructure = true; t.add(head);
  // The flywheels sit at the outer end of the ladder arms (FUfGkeY, cd0), so FUEL comes up on the turret's axis behind them.
  head.position.x = 0.075;
  ring(t, 0.082, 0.108, 0.01, black, 0, -0.05, 0); ring(t, 0.085, 0.122, 0.005, alu, 0, -0.042, 0);
  const F: P2 = [0.032, -0.0], hz = 0.082;
  for (const s of [-1, 1]) {
    const z = s * hz;
    pocketPlate(head, [[-0.125, -0.036], [0.05, -0.036], [0.082, -0.012], [0.078, 0.018], [0.045, 0.03], [-0.06, 0.05], [-0.09, 0.076], [-0.122, 0.076], [-0.13, 0.03]], [
      [[-0.116, -0.026], [-0.082, -0.026], [-0.082, 0.006], [-0.116, 0.02]], [[-0.074, -0.026], [-0.04, -0.026], [-0.04, 0.0], [-0.074, 0.004]], [[-0.032, -0.026], [0.0, -0.026], [0.0, -0.01], [-0.032, -0.004]],
      [[-0.076, 0.016], [-0.044, 0.01], [-0.044, 0.034], [-0.076, 0.046]], [[-0.034, 0.008], [0.0, 0.016], [0.0, 0.03], [-0.034, 0.03]], [[-0.114, 0.066], [-0.112, 0.036], [-0.088, 0.052], [-0.094, 0.066]]], alu, z, 0.005);
    hw.bearing(head, F[0], F[1], z + s * 0.004, 0.018); hw.bearing(head, -0.1, 0.03, z + s * 0.004, 0.014);
    hw.drive(head, [-0.1, 0.03], [F[0], F[1]], z + s * 0.012, 0.014, 0.012); hw.drive(head, [-0.108, 0.066], [-0.1, 0.03], z + s * 0.02, 0.011, 0.012);
    rivets(head, [[-0.12, -0.03, z + s * 0.004], [0.045, -0.03, z + s * 0.004], [0.072, 0.0, z + s * 0.004], [-0.06, 0.044, z + s * 0.004]], 'z', black);
  }
  for (const [x, y] of [[0.055, 0.022], [0.06, -0.028]] as P2[]) cyl(head, 0.0065, 2 * hz, black, x, y, 0, 'z', 10);
  const fly = new THREE.Group(); fly.name = 'hailstorm-flywheel'; fly.position.set(F[0], F[1], 0); fly.userData.flowSpinAxis = 'z'; fly.userData.fuelDrivenSurface = true; head.add(fly);
  cyl(fly, 0.0075, 2 * hz + 0.03, steel, 0, 0, 0, 'z', 6);
  for (const s of [-1, 1]) { cyl(fly, 0.045, 0.026, sleeve, 0, 0, s * 0.021, 'z', 30); const rim = arcSheet(fly, 0.035, 0.011, 0, Math.PI * 2, 0.02, gold, s * 0.046, 30); rim.name = 'gold-rim'; for (let i = 0; i < 3; i++) box(fly, 0.076, 0.007, 0.014, gold, 0, 0, s * 0.046).rotation.z = i * Math.PI / 3; cyl(fly, 0.012, 0.022, gold, 0, 0, s * 0.046, 'z', 16); }
  hw.kraken(head, -0.045, -0.012, hz + 0.045, 'z', -1); hw.kraken(head, -0.06, -0.012, -hz - 0.045, 'z', 1);
  roundPlate(head, [[-0.085, 0.045], [-0.06, 0.045], [-0.055, 0.1], [-0.072, 0.108], [-0.092, 0.1]], 0.006, 0.006, black, -hz + 0.012, [[[-0.076, 0.06], [-0.068, 0.06], [-0.068, 0.072], [-0.076, 0.072]]]);
  hw.cable(head, [[-0.05, 0.0, hz + 0.078], [-0.1, -0.01, hz + 0.05], [-0.11, -0.045, hz + 0.01], [-0.085, -0.05, hz - 0.01]], wires.black, 0.0075); hw.cable(head, [[-0.04, 0.012, hz + 0.076], [-0.08, 0.02, hz + 0.06], [-0.1, -0.02, hz + 0.02]], wires.red, 0.0035);
  const core = wrapHead(head, 'hailstorm', {
    F, wheelR: 0.045, flywheel: fly, stow: 2.56,
    hood(g, r) {
      arcSheet(g, r, 0.006, 0.02, 0.74, 2 * hz - 0.03, cream, 0, 20); arcSheet(g, r + 0.006, 0.003, 0.06, 0.7, 2 * hz - 0.05, white, 0, 18);
      // Slim link from the flywheel axle to each edge of the hood sheet.
      for (const s of [-1, 1]) { arcSheet(g, r - 0.006, 0.01, 0.02, 0.74, 0.005, alu, s * (hz - 0.011), 18); for (const a of [0.12, 0.66]) bar(g, [0, 0, s * (hz - 0.011)], [Math.cos(a) * r, Math.sin(a) * r, s * (hz - 0.011)], 0.009, alu); cyl(g, 0.014, 0.005, alu, 0, 0, s * (hz - 0.011), 'z', 18); }
      cyl(g, 0.0055, 2 * hz - 0.01, steel, Math.cos(0.03) * r + 0.004, 0.0, 0, 'z', 8);
    },
  });

  // ── Intake head ──
  const it = rackIntake(k, { name: 'hailstorm', drop: 0.08 }), hd = it.head, X = it.x, iw = W * 0.875, eT = H - 0.052;
  sheet(hd, [0.004, eT - bt - 0.075, iw], [X(-0.004), (eT + bt + 0.075) / 2, 0], clear, edge);
  const extLid = sheet(hd, [0.22, 0.004, iw], [X(-0.114), eT, 0], clear, edge); extLid.userData.fuelNoContact = true;
  for (const s of [-1, 1]) {
    const z = s * iw / 2;
    sheet(hd, [0.25, eT - bt - 0.07, 0.004], [X(-0.129), (eT + bt + 0.07) / 2, z], clear, edge);
    for (const y of [eT - 0.018, bt + 0.2]) { box(hd, 0.016, 0.036, 0.016, black, X(-0.014), y, z - s * 0.012); rivets(hd, [[X(-0.014), y + 0.008, z + s * 0.003], [X(-0.014), y - 0.008, z + s * 0.003]], 'z', steel); }
    webPlate(hd, [[X(-0.145), bt + 0.142], [X(-0.128), bt + 0.152], [X(-0.012), bt + 0.142], [X(0.0), bt + 0.13], [X(-0.0), bt + 0.08], [X(-0.048), bt + 0.002], [X(-0.066), bt - 0.004], [X(-0.084), bt + 0.006]], [X(-0.066), bt + 0.09], alu, z + s * 0.007, { t: 0.006, ring: 0.16, web: 0.12, maxEdge: 0.06 }).name = 'hailstorm-intake-end-plate';
    roundPlate(hd, [[X(-0.15), bt + 0.15], [X(0.004), bt + 0.15], [X(0.004), bt + 0.075], [X(-0.05), bt - 0.012], [X(-0.09), bt - 0.012]], 0.015, 0.004, clear, z + s * 0.001);
    for (const [d, y] of [[-0.13, 0.137], [-0.066, 0.01]] as P2[]) hw.bearing(hd, X(d), bt + y, z + s * 0.011, 0.012);
    for (const y of [0.13, 0.088]) { cyl(hd, 0.012, 0.004, steel, X(-0.01), bt + y, z + s * 0.012, 'z', 18); cyl(hd, 0.008, 0.007, black, X(-0.01), bt + y, z + s * 0.012, 'z', 14); }
    // Clear rack with a dark toothed belt along its foot.
    const a: P2 = [X(-0.08), bt + 0.02], b: P2 = [X(-0.46), bt + 0.02 + 0.38 * 0.4], ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const rail = new THREE.Group(); rail.position.set(a[0], a[1], z - s * 0.02); rail.rotation.z = ang; hd.add(rail); const len = Math.hypot(b[0] - a[0], b[1] - a[1]), up = Math.cos(ang) < 0 ? -1 : 1;
    box(rail, len, 0.05, 0.009, mat(0xdde9f4, { opacity: 0.35, metal: 0, rough: 0.08 }), len / 2, 0, 0); box(rail, len, 0.003, 0.012, steel, len / 2, up * 0.025, 0); box(rail, len, 0.004, 0.012, black, len / 2, -up * 0.013, 0);
    const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0045, 0.008, 0.012), black, 44), m = new THREE.Matrix4(); for (let i = 0; i < 44; i++) teeth.setMatrixAt(i, m.makeTranslation(len * (i + 0.5) / 44, -up * 0.018, 0)); rail.add(teeth);
    rivets(rail, [[0.03, 0, s * 0.006], [len * 0.45, up * 0.012, s * 0.006], [len - 0.02, 0, s * 0.006]], 'z', black, 0.007, 0.005);
  }
  // Perforated box rail between the drums.
  box(hd, 0.05, 0.05, iw - 0.02, perf, X(-0.028), bt + 0.1, 0); rivets(hd, [-0.42, -0.4, 0, 0.42].flatMap(z => [0.012, -0.012].map(y => [X(-0.001), bt + 0.1 + y, z * iw] as P3)), 'x', black, 0.006);
  const end = side > 0 ? Math.PI / 2 : -Math.PI / 2, ex = X(-0.0008), row = (n: number, y: number, r: number) => rivets(hd, line([ex - side * 0.0015, bt + 0.1 + y, -iw * 0.46], [ex - side * 0.0015, bt + 0.1 + y, iw * 0.46], n), 'x', black, r, 0.0016);
  for (const y of [-0.014, 0, 0.014]) row(40, y, 0.0026);
  print(hd, 'CHILL OUT', { w: 0.235, h: 0.06, x: ex, y: bt + 0.228, z: 0, rotY: end, style: 'italic 900' }); print(hd, '1778', { w: 0.08, h: 0.036, x: ex, y: bt + 0.18, z: -side * 0.09, rotY: end, style: 'italic 900' });
  for (const [y, z] of [[bt + 0.268, -0.05], [bt + 0.192, 0.055]]) box(hd, 0.001, 0.0035, 0.13, white, ex, y, z * side).userData.noShadow = true;
  const ink = new THREE.MeshBasicMaterial({ color: 0x0b0c0e, side: THREE.DoubleSide });
  const penguin = (z: number, y: number, r: number, tilt = 0) => {
    const g = new THREE.Group(); g.position.set(ex, y, z); g.rotation.set(0, end, 0); g.scale.set(1, 1.25, 1); hd.add(g);
    const add = (geo: THREE.BufferGeometry, x: number, yy: number) => { const q = new THREE.Mesh(geo, ink); q.position.set(x, yy, 0); q.rotation.z = tilt; q.userData.noShadow = true; g.add(q); };
    add(new THREE.RingGeometry(r * 0.93, r, 26), 0, 0); add(new THREE.CircleGeometry(r * 0.55, 20), 0, -r * 0.42); for (const s of [-1, 1]) { add(new THREE.CircleGeometry(r * 0.09, 10), s * r * 0.16, r * 0.55); add(new THREE.CircleGeometry(r * 0.17, 3), s * r * 0.15, r * 0.17); } add(new THREE.CircleGeometry(r * 0.12, 3), 0, r * 0.38);
  };
  penguin(side * 0.25, bt + 0.175, 0.029); penguin(side * 0.2, bt + 0.172, 0.034); penguin(side * 0.155, bt + 0.182, 0.026); penguin(-side * 0.215, bt + 0.25, 0.026, 0.5);
  print(hd, 'HAILSTORM', { w: 0.24, h: 0.036, x: X(-0.12), y: eT + 0.004, z: 0, rotY: end }).rotation.set(-Math.PI / 2, 0, end, 'XYZ');
  it.run(drum(hd, 0.0245, iw - 0.02, rubber, X(-0.125), bt + 0.128, 0, { cap: alu, shaft: steel, collar: 0.024 }));
  it.run(drum(hd, 0.0235, iw - 0.02, rubber, X(-0.06), bt + 0.034, 0, { cap: alu, shaft: steel, collar: 0.024 }), 1.2);
  hw.kraken(hd, X(-0.035), bt + 0.056, -side * (iw / 2 - 0.06), 'z', -side);
  const sw = it.swing(X(-0.205), bt + 0.135, -0.5, -0.86), sl = 0.232;
  for (const s of [-1, 1]) {
    const z = s * (iw / 2 + 0.024);
    roundPlate(sw, [[side * -0.016, -0.016], [side * 0.02, -0.015], [side * sl * 0.6, -0.014], [side * (sl + 0.01), -0.009], [side * (sl + 0.01), 0.009], [side * sl * 0.62, 0.012], [side * 0.02, 0.015], [side * -0.016, 0.016]], 0.008, 0.006, alu, z);
    cyl(sw, 0.0175, 0.016, collar, 0, 0, z - s * 0.012, 'z', 18); cyl(sw, 0.012, 0.004, gold, 0, 0, z + s * 0.004, 'z', 18); cyl(sw, 0.0075, 0.008, black, 0, 0, z + s * 0.004, 'z', 12); cyl(sw, 0.0085, 0.006, black, side * sl, 0, z + s * 0.004, 'z', 14);
  }
  cyl(sw, 0.0085, iw + 0.045, black, side * sl, 0, 0, 'z', 6);

  k.visual.userData.fuelKeepouts = [{ x: tx, z: 0, radius: 0.15, bottom: deckY - 0.01, top: H + 3 },
    // Under the table the bowl runs on to the lift; past the bowl's fence are the electronics, not the hopper.
    { x: tx + 0.16, z: 0, radius: 0.13, bottom: bt - 0.1, top: H + 3 }, ...[-1, 1].map(s => ({ x: tx + 0.09, z: s * 0.215, radius: 0.12, bottom: bt - 0.1, top: H + 3 })), ...[-1, 1].map(s => ({ x: tx - 0.05, z: s * 0.24, radius: 0.1, bottom: deckY - 0.09, top: H + 3 }))];
  // The hopper floor is the spindexer's own level (exactFloor): on the chassis rails, FUEL beside the bowl would sit in a
  // pit under its fence and never reach the turret.
  const h = H - bt - 0.03, fill = fillBlock(k.visual, { x: 0, y0: bt + 0.03, length: L * 0.92, width: W * 0.92 - 0.018, height: h * 0.9, color: FUEL, capacity: c.hopperCapacity, exactFloor: true, keepouts: k.visual.userData.fuelKeepouts });
  // The blue corner covers beside the bowl slope FUEL in over its fence.
  k.visual.getObjectByName('hopper-fuel-pile')!.userData.fuelFloor = (x: number, z: number) => { const d = Math.hypot(x - cx, z) - R; return d < -0.01 ? bt + 0.018 : bt + 0.03 + Math.min(0.055, Math.max(0, d) * 0.6); };
  const pile = hopperStow({ x: xb(-0.06), y0: bt + 0.03, length: L * 0.7, width: W * 0.85, height: h * 0.9, r: FUEL_R }), d = { v: 0 };
  let rate = 0;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [xb(L / 2 - 0.09), bt + 0.0, -W * 0.36],
    floorRotor: { node: rotor, radius: R, deck: 0.005 },
    shootIntake: { kind: 'agitate', to: 0.1, stroke: 0.4 }, // [EST] works the load toward the bowl, like other rack intakes
    flow: {
      intake: it.intake, stow: pile.stow,
      feed: () => [new THREE.Vector3(tx - 0.19, bt + 0.018 + FUEL_R, 0.1), new THREE.Vector3(tx - 0.14, bt + 0.018 + FUEL_R, 0.03), new THREE.Vector3(tx - 0.09, bt + 0.018 + FUEL_R, 0), new THREE.Vector3(tx - 0.035, bt + 0.055 + FUEL_R, 0), new THREE.Vector3(tx, deckY - 0.01, 0), ...core.throat().map(p => flowAt(k, head, p.x, p.y, p.z))],
    },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill);
      const v = latchDeploy(d, s); it.update(s, v); loop.scale.x = 1 + it.travel * v / reach;
      rate = approach(rate, !s.enabled ? 0 : s.firing > 0 ? 12 : -1.2, 9, s.dt); spin(rotor, rate, s.dt, 'y');
      spin(kick, side * (s.enabled && s.intaking ? 22 : 0), s.dt); for (const l of lifts) spin(l.o, s.firing > 0 ? -25 * l.turn : 0, s.dt);
      core.update(s);
    },
  };
});
