import { deployJoint } from '@engine/robot/scoringReadiness';

import * as THREE from 'three';
import { bar, box, controller, drivebase, fillBlock, flowAt, hopperStow, mat, plate, registerRobotModel, spin, type ModelKit } from '@engine/robot/models';
import { adaptedTurretShooter } from '@engine/robot/adaptedCadParts';
import { hopperNetCeiling } from '@engine/robot/config';
import { turretShooter } from '@engine/robot/turretShooter';
import { FUEL, FUEL_R, latchDeploy } from './rebuiltParts';
import { arcSheet, cyl, drum, hardware, line, print, rackIntake, ring, rivets, roundPlate, sheet, wheelRow, type P2, type P3 } from './photoParts';
import { pocketPlate, webPlate } from './teamShooterDetail';

// ── 5940 BREAD CROQUEMBOUCHE, the DOUBLE-TURRET version. Verification checklist (CLAUDE.md "Never model a robot from a
//    guess"). Source: TBA 2026 refs/5940-2026/F1Axead (match photo, one head torn off and lying beside the robot, so both
//    the turret and the pedestal are visible) + Chief Delphi "5940 BREAD 2026 Double Turret CAD Release". The other TBA
//    photos (cd0, gFpCixp, kiDM0p1) show the later full-width DRUM rebuild and are not used: its black sponsor boards,
//    brown fabric cover and bumper split through the number are absent from F1Axead, whose walls are plain smoked sheets.
//    - Archetype: TWO TURRETS on pedestals at the scoring-end corners; low trench robot.
//    - Intake end: back. Black curved bolted cheek plates that carry the smoked hopper extension out over the bumper.
//    - Hopper: olive-smoked clear sheets with black taped edges on the intake half only; black knotted net over it (drawn
//      by the engine); plain gray triangular braces with black pulleys at the top; small silver lattice racks at the bumper.
//    - Pedestals: silver riveted lattice boxes with cameras, wiring and an inspection sticker, black rings on top.
//    - Heads: silver lattice arms, big gray flywheel disc, green wheels, blue shaft, black belts; black cable chain.
//    - The shooting core in each head (hood + drum) is 971's CAD, close in layout; the lattice around it is 5940's.
//    - FUEL path: floor rollers carry it to the scoring end, where a grooved upright roller on each side (both photos, gray,
//      just behind the pedestal) keeps the outer FUEL moving in; a curved chute inside each pedestal turns it upward
//      through the turret ring, where it rides up the back of the flywheel under the hood arm and leaves past the green
//      lip wheel. The chute is [EST]: the lattice hides it, but FUEL shows inside the far pedestal in F1Axead.
//    - [EST]: capacity 33 + 7 under the net, 13 FUEL/s, turret spacing, everything under the hopper and any lettering on
//      the end panel (hidden in the photo, so left blank).
registerRobotModel('croquembouche-5940', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide, f = -side, xb = (x: number) => f * x;
  const hw = hardware(), { alu, steel, black, rubber, wires } = hw;
  const smoke = mat(0x4d4712, { opacity: 0.42, metal: 0, rough: 0.12 }), smokeEdge = mat(0x2c2a10, { opacity: 0.85, metal: 0, rough: 0.4 }), gray = mat(0xa9acab, { metal: 0.35, rough: 0.5 }), green = mat(0x46a838, { metal: 0, rough: 0.7 }), blue = mat(0x2347b8, { metal: 0.4, rough: 0.4 }), paper = mat(0xf2f3f1, { metal: 0, rough: 0.8 });
  const db = drivebase(k, { motorRing: 0xe0b020 });
  const tx = L * 0.18, tz = W * 0.25, top = H - 0.012, zs = W / 2 - 0.014, pedTop = bt + 0.135, front = xb(-0.035), rear = xb(-L / 2 + 0.02);

  // ── Smoked hopper on the intake half ──
  const shell = new THREE.Group(); shell.name = 'croquembouche-smoked-hopper'; shell.userData.fuelStructure = true; k.visual.add(shell);
  for (const s of [-1, 1]) {
    const z = s * zs;
    sheet(shell, [Math.abs(front - rear), top - bt - 0.05, 0.004], [(front + rear) / 2, (top + bt + 0.05) / 2, z - s * 0.008], smoke, smokeEdge);
    bar(shell, [rear, top, z - s * 0.012], [front, top, z - s * 0.012], 0.016, black);
    // Gray triangular brace: vertical over the pedestal, raked back to the pulleys at the rim.
    roundPlate(shell, [[xb(-0.215), top + 0.004], [xb(-0.085), top + 0.004], [xb(-0.045), top - 0.05], [xb(0.02), pedTop - 0.006], [xb(-0.05), pedTop - 0.09], [xb(-0.075), pedTop - 0.01], [xb(-0.2), top - 0.055]], 0.01, 0.005, gray, z + s * 0.002);
    rivets(shell, [[-0.095, top - 0.01], [-0.075, top - 0.03], [-0.02, pedTop + 0.01], [0.0, pedTop - 0.0], [-0.05, pedTop - 0.06], [-0.035, pedTop - 0.02]].map(([x, y]) => [xb(x), y, z + s * 0.006] as P3), 'z', steel, 0.005);
    for (const x of [-0.212, -0.115]) { cyl(shell, 0.0225, 0.014, rubber, xb(x), top - 0.0115, z + s * 0.01, 'z', 24); cyl(shell, 0.013, 0.016, gray, xb(x), top - 0.0115, z + s * 0.01, 'z', 18); cyl(shell, 0.005, 0.02, black, xb(x), top - 0.0115, z + s * 0.01, 'z', 8); }
    hw.camera(shell, xb(-0.165), bt + 0.17, z - s * 0.012, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0.8);
    bar(shell, [xb(-0.165), bt + 0.15, z - s * 0.005], [xb(-0.06), bt + 0.05, z - s * 0.005], 0.008, alu);
    // Silver lattice rack guide at the bumper, black floor pulley inside.
    webPlate(k.visual, [[xb(-0.27), bt - 0.01], [xb(-0.11), bt - 0.01], [xb(-0.14), bt + 0.04], [xb(-0.19), bt + 0.055], [xb(-0.245), bt + 0.028], [xb(-0.3), bt + 0.075], [xb(-0.31), bt + 0.03]], [xb(-0.215), bt + 0.014], alu, z + s * 0.004, { t: 0.005, ring: 0.3, web: 0.12, maxEdge: 0.04 });
    rivets(k.visual, [[-0.265, 0], [-0.12, -0.002], [-0.185, 0.045], [-0.3, 0.055]].map(([x, y]) => [xb(x), bt + y, z + s * 0.007] as P3), 'z', black);
    cyl(k.visual, 0.029, 0.032, rubber, xb(-0.09), bt + 0.03, s * (W / 2 - 0.075), 'y', 24); cyl(k.visual, 0.0305, 0.004, black, xb(-0.09), bt + 0.03, s * (W / 2 - 0.075), 'y', 24); cyl(k.visual, 0.009, 0.08, black, xb(-0.09), bt - 0.02, s * (W / 2 - 0.075), 'y');
  }
  // Low smoked divider in front of the turrets, slotted for the two feed lanes.
  box(shell, 0.004, 0.09, 2 * zs - 0.03, smoke, front, top - 0.045, 0); bar(shell, [front, top, -zs], [front, top, zs], 0.014, black); bar(shell, [front, bt - 0.02, 0], [front, top, 0], 0.016, black);

  // ── Lattice pedestals ──
  /** Riveted lattice panel in its own XY plane: triangle-cut chords, an open bay and an X bay. */
  const panel = (parent: THREE.Object3D, w: number, h: number, at: P3, rotY: number) => {
    const g = new THREE.Group(); g.position.set(...at); g.rotation.y = rotY; parent.add(g);
    const e = 0.007, b = 0.019, x0 = -w / 2, xi = x0 + w * 0.5, cells: P2[][] = [], n = Math.round(w / 0.021), q = (w - 2 * b) / n;
    for (const y0 of [0, h - b]) for (let i = 0; i < n; i++) { const a = x0 + b + i * q; cells.push(i % 2 ? [[a + 0.002, y0 + b - 0.004], [a + q - 0.002, y0 + b - 0.004], [a + q / 2, y0 + 0.005]] : [[a + 0.002, y0 + 0.004], [a + q - 0.002, y0 + 0.004], [a + q / 2, y0 + b - 0.005]]); }
    cells.push([[x0 + b, b + 0.004], [xi - e, b + 0.004], [xi - e, h - b - 0.004], [x0 + b, h - b - 0.004]]);
    const l = xi + e, r = w / 2 - b, y0 = b + 0.004, y1 = h - b - 0.004, mx = (l + r) / 2, my = (y0 + y1) / 2, d = 0.006;
    cells.push([[l + d, y0], [r - d, y0], [mx, my - d]], [[l + d, y1], [r - d, y1], [mx, my + d]], [[l, y0 + d], [l, y1 - d], [mx - d, my]], [[r, y0 + d], [r, y1 - d], [mx + d, my]]);
    pocketPlate(g, [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]], cells, alu, 0, 0.004);
    rivets(g, [...line([x0 + 0.007, 0.01, 0.003], [x0 + 0.007, h - 0.01, 0.003], 6), ...line([w / 2 - 0.007, 0.01, 0.003], [w / 2 - 0.007, h - 0.01, 0.003], 6)], 'z', steel);
  };
  const p0 = xb(-0.03), p1 = xb(L / 2 - 0.045), pw = Math.abs(p1 - p0), ph = pedTop - bt + 0.025, zi = 0.028;
  const CR = 0.1, CH: P2 = [tx - CR, bt - 0.0225 + FUEL_R + CR], lifts: THREE.Group[] = []; // centre line of the chute
  for (const s of [-1, 1]) {
    const ped = new THREE.Group(); ped.name = 'croquembouche-pedestal'; ped.userData.fuelStructure = true; k.visual.add(ped);
    const zo = s * zs, zn = s * zi, zm = (zo + zn) / 2, zw = Math.abs(zo - zn), base = bt - 0.025;
    panel(ped, pw, ph, [(p0 + p1) / 2, base, zo], s > 0 ? 0 : Math.PI); panel(ped, pw, ph, [(p0 + p1) / 2, base, zn], s > 0 ? Math.PI : 0);
    panel(ped, zw, ph, [p1, base, zm], f > 0 ? Math.PI / 2 : -Math.PI / 2);
    // Deck with the turret bore, black shroud and ring gear.
    const bore = Array.from({ length: 28 }, (_, i) => [tx + Math.cos(-i * Math.PI / 14) * 0.088, zm + Math.sin(-i * Math.PI / 14) * 0.088] as P2);
    const deck = pocketPlate(ped, [[p0, zm - zw / 2], [p1, zm - zw / 2], [p1, zm + zw / 2], [p0, zm + zw / 2]], [bore], alu, 0, 0.005); deck.rotation.x = Math.PI / 2; deck.position.y = pedTop;
    ring(ped, 0.088, 0.135, 0.02, black, tx, pedTop + 0.003, s * tz); ring(ped, 0.09, 0.118, 0.012, steel, tx, pedTop + 0.018, s * tz);
    const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.005, 0.01, 0.006), black, 60), m = new THREE.Object3D(); for (let i = 0; i < 60; i++) { const a = i * Math.PI / 30; m.position.set(tx + Math.cos(a) * 0.12, pedTop + 0.024, s * tz + Math.sin(a) * 0.12); m.rotation.y = -a; m.updateMatrix(); teeth.setMatrixAt(i, m.matrix); } ped.add(teeth);
    rivets(ped, Array.from({ length: 10 }, (_, i) => [tx + Math.cos(i * Math.PI / 5) * 0.128, pedTop + 0.024, s * tz + Math.sin(i * Math.PI / 5) * 0.128] as P3), 'y', steel);
    // Camera, motors and looms inside; inspection sticker outside.
    hw.camera(ped, tx + xb(0.02), bt + 0.045, zo - s * 0.03, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0.9); hw.camera(ped, p1 - xb(0.035), bt + 0.05, zm, f > 0 ? 0 : Math.PI, 0.9);
    hw.kraken(ped, tx + xb(0.125), bt + 0.01, zm - s * 0.04, 'z', s); hw.kraken(ped, tx + xb(0.14), pedTop - 0.035, s * tz + s * 0.06, 'y'); controller(ped, tx + 0.075, bt - 0.02, zm); controller(ped, tx + 0.125, bt - 0.02, zm + s * 0.05, 0xff8a1e);
    // Chute from the floor up to the turret ring, two driven rollers along its back.
    const chute = new THREE.Group(); chute.name = 'croquembouche-chute'; chute.position.set(CH[0], CH[1], s * tz); ped.add(chute);
    arcSheet(chute, CR + FUEL_R + 0.002, 0.004, -Math.PI / 2 + 0.12, -0.04, 0.12, black);
    for (const q of [-1, 1]) arcSheet(chute, CR + FUEL_R - 0.03, 0.032, -Math.PI / 2 + 0.12, -0.04, 0.004, black, q * 0.082);
    for (const a of [-1.05, -0.45]) { const r = wheelRow(ped, CH[0] + Math.cos(a) * (CR + FUEL_R + 0.012), CH[1] + Math.sin(a) * (CR + FUEL_R + 0.012), [s * tz - 0.03, s * tz + 0.03], 0.014, 0.03, rubber, black, 0.13); r.name = 'croquembouche-chute-roller'; lifts.push(r); }
    hw.cable(ped, [[tx + xb(0.03), bt + 0.0, zo - s * 0.02], [tx + xb(0.05), bt + 0.06, zo - s * 0.012], [tx + xb(0.02), pedTop - 0.02, zo - s * 0.03]], wires.yellow, 0.003); hw.cable(ped, [[tx + xb(0.06), bt - 0.01, zo - s * 0.02], [tx + xb(0.075), bt + 0.05, zo - s * 0.015], [tx + xb(0.05), pedTop - 0.015, zo - s * 0.05]], wires.red, 0.0045); hw.cable(ped, [[tx - xb(0.05), bt, zo - s * 0.03], [tx, bt + 0.08, zo - s * 0.02], [tx + xb(0.1), pedTop - 0.02, zo - s * 0.05]], wires.black, 0.005);
    box(ped, 0.075, 0.03, 0.001, paper, tx + xb(0.02), pedTop - 0.022, zo + s * 0.004); cyl(ped, 0.0085, 0.0014, wires.blue, tx + xb(0.02) - s * 0.027, pedTop - 0.017, zo + s * 0.0045, 'z', 16);
    print(ped, 'FIRST  5940  INSPECTED', { w: 0.044, h: 0.007, x: tx + xb(0.02) + s * 0.008, y: pedTop - 0.02, z: zo + s * 0.0052, rotY: s > 0 ? 0 : Math.PI, color: '#22252b' });
    hw.dragChain(ped, [[tx + 0.02, pedTop + 0.03, s * 0.02], [tx + xb(0.12), pedTop + 0.085, s * 0.018], [p1 - xb(0.03), pedTop + 0.06, s * 0.018], [p1 - xb(0.012), pedTop - 0.03, s * 0.018], [p1 - xb(0.012), bt + 0.0, s * 0.018]], 0.024, 0.014);
  }

  // ── Two heads ──
  const turrets: { g: THREE.Group; sh: Omit<ReturnType<typeof turretShooter>, 'path'> & Partial<Pick<ReturnType<typeof turretShooter>, 'path'>>; wheels: THREE.Group[]; disc: THREE.Group }[] = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(tx, H - 0.07, s * tz); k.visual.add(g);
    const sh = adaptedTurretShooter(g, { model: 'croquembouche-5940', width: 0.206, topY: 0.045, color: 0x24272b }) ?? turretShooter(g, { model: 'croquembouche-5940', width: 0.17, wheel: black, plate: black, accent: green, height: 0.15, topY: 0.1 });
    const F: P2 = [0.052, -0.011], hz = 0.108, arms = new THREE.Group(); arms.name = 'croquembouche-lattice-head'; g.add(arms);
    for (const q of [-1, 1]) {
      const z = q * hz;
      webPlate(arms, [[-0.152, 0.03], [-0.145, 0.052], [-0.02, 0.026], [0.03, 0.032], [0.1, -0.0], [0.118, -0.05], [0.1, -0.082], [0.045, -0.09], [-0.03, -0.09], [-0.04, -0.03]], [0.0, -0.022], alu, z, { t: 0.004, ring: 0.2, web: 0.09, maxEdge: 0.05 });
      hw.bearing(arms, -0.045, 0.026, z + q * 0.003, 0.012); hw.bearing(arms, 0.104, -0.026, z + q * 0.003, 0.011); hw.bearing(arms, 0.1, -0.066, z + q * 0.003, 0.012);
      hw.drive(arms, [0.104, -0.026], [0.1, -0.066], z + q * 0.01, 0.012, 0.01);
    }
    for (const [x, y] of [[0.075, -0.086], [0.095, -0.082], [0.112, -0.045]] as P2[]) cyl(arms, 0.004, 2 * hz, steel, x, y, 0, 'z', 8);
    // Big plain disc on the outboard side, belt pulley on the other.
    const disc = new THREE.Group(); disc.position.set(F[0], F[1], s * (hz + 0.012)); disc.name = 'croquembouche-flywheel-disc'; disc.userData.flowSpinAxis = 'z'; g.add(disc);
    cyl(disc, 0.056, 0.01, gray, 0, 0, 0, 'z', 40); cyl(disc, 0.018, 0.018, black, 0, 0, 0, 'z', 20); rivets(disc, [0, 1, 2, 3, 4].map(i => [Math.cos(i * 1.257) * 0.027, Math.sin(i * 1.257) * 0.027, s * 0.006] as P3), 'z', black, 0.0035);
    hw.drive(arms, [F[0], F[1]], [-0.045, 0.026], -s * (hz + 0.01), 0.018, 0.012);
    const wheels = [wheelRow(g, -0.145, 0.045, [-0.028, 0.028], 0.019, 0.034, green, black, 2 * hz), wheelRow(g, 0.1, -0.066, [0], 0.017, 0.024, green, blue, 2 * hz, blue)];
    for (const q of [-0.028, 0.028]) cyl(wheels[0], 0.0194, 0.006, black, 0, 0, q, 'z', 18);
    hw.kraken(g, -0.05, -0.05, s * (hz + 0.044), 'z', -s); hw.kraken(g, -0.055, -0.045, -s * (hz + 0.044), 'z', s);
    hw.cable(g, [[-0.05, -0.05, s * (hz + 0.012)], [-0.03, -0.085, s * (hz + 0.02)], [-0.05, -0.115, s * hz * 0.8]], wires.red, 0.004); hw.cable(g, [[-0.055, -0.045, s * (hz + 0.012)], [-0.04, -0.09, s * (hz + 0.026)], [-0.06, -0.115, s * hz * 0.75]], wires.yellow, 0.003); hw.cable(g, [[-0.045, -0.045, s * (hz + 0.014)], [-0.01, -0.09, s * (hz + 0.018)], [-0.03, -0.115, s * hz * 0.8]], wires.black, 0.005);
    turrets.push({ g, sh, wheels, disc });
  }

  // ── Floor conveyor: ribbed black rollers to the two throats ──
  const conv: THREE.Group[] = [], len = Math.abs(front - rear);
  for (let i = 0; i < 6; i++) { const r = drum(k.visual, 0.016, W * 0.88, rubber, rear + xb(0.03 + i * (len + 0.06) / 6), bt - 0.045, 0, { cap: alu, shaft: steel }); conv.push(r); for (let j = 0; j < 7; j++) cyl(r, 0.0225, 0.02, black, 0, 0, (j - 3) * W * 0.125, 'z', 16); r.userData.fuelNoContact = true; }
  plate(k.visual, [[rear, bt - 0.082], [p1, bt - 0.082], [p1, bt - 0.076], [rear, bt - 0.076]], W * 0.9, black, 0);

  // ── Intake: curved black cheeks carrying the smoked extension ──
  const it = rackIntake(k, { name: 'croquembouche', drop: 0.012 }), hd = it.head, X = it.x, iw = W * 0.885, eT = top - 0.004;
  for (const s of [-1, 1]) {
    const z = s * iw / 2;
    roundPlate(hd, [[X(0.004), bt + 0.13], [X(-0.07), bt + 0.115], [X(-0.12), bt + 0.128], [X(-0.155), bt + 0.17], [X(-0.2), bt + 0.165], [X(-0.205), bt + 0.075], [X(-0.15), bt + 0.03], [X(-0.075), bt - 0.03], [X(-0.03), bt - 0.03], [X(0.004), bt + 0.02]], 0.024, 0.007, black, z);
    webPlate(hd, [[X(-0.18), bt + 0.09], [X(-0.205), bt + 0.11], [X(-0.235), bt + 0.055], [X(-0.33), bt + 0.06], [X(-0.4), bt + 0.085], [X(-0.4), bt + 0.045], [X(-0.3), bt + 0.02], [X(-0.19), bt + 0.03]], [X(-0.23), bt + 0.04], alu, z - s * 0.007, { t: 0.005, ring: 0.3, web: 0.13, maxEdge: 0.05 });
    const bolts: P2[] = [[-0.012, 0.11], [-0.03, 0.108], [-0.045, 0.08], [-0.012, 0.045], [-0.03, 0.02], [-0.055, 0.045], [-0.058, 0.0], [-0.09, 0.012], [-0.115, 0.04], [-0.17, 0.12], [-0.182, 0.075], [-0.14, 0.1]];
    for (const [d, y] of bolts) { cyl(hd, 0.0085, 0.003, gray, X(d), bt + y, z + s * 0.005, 'z', 14); cyl(hd, 0.0042, 0.006, black, X(d), bt + y, z + s * 0.006, 'z', 8); }
    sheet(hd, [0.22, eT - bt - 0.12, 0.004], [X(-0.112), (eT + bt + 0.12) / 2, z - s * 0.006], smoke, smokeEdge);
    box(hd, 0.014, eT - bt - 0.12, 0.007, black, X(-0.004), (eT + bt + 0.12) / 2, z - s * 0.003); box(hd, 0.2, 0.006, 0.002, paper, X(-0.115), eT - 0.022, z - s * 0.0025);
  }
  sheet(hd, [0.004, eT - bt - 0.11, iw - 0.012], [X(-0.004), (eT + bt + 0.11) / 2, 0], smoke, smokeEdge); bar(hd, [X(-0.006), eT, -iw / 2], [X(-0.006), eT, iw / 2], 0.014, black);
  for (const [d, y, r] of [[-0.05, 0.075, 0.025], [-0.05, 0.005, 0.0225]]) it.run(drum(hd, r, iw - 0.02, rubber, X(d), bt + y, 0, { cap: alu, shaft: steel }), 1);
  bar(hd, [X(-0.012), bt + 0.04, -iw / 2], [X(-0.012), bt + 0.04, iw / 2], 0.018, alu); hw.kraken(hd, X(-0.115), bt + 0.075, iw / 2 - 0.05, 'z', 1);

  // ── FUEL: only the smoked half stores it ──
  // The grooved upright rollers beside the lanes stand inside the walls.
  k.visual.userData.fuelKeepouts = [-1, 1].map(s => ({ x: xb(-0.09), z: s * (W / 2 - 0.068), radius: 0.036, bottom: bt - 0.05, top: H + 3 }));
  const cx = (front + rear) / 2, h = top - bt;
  const fill = fillBlock(k.visual, { x: cx, y0: bt - 0.0225, exactFloor: true, length: len * 0.98, width: W * 0.92 - 0.025, height: (c.hopperExpansion?.fullHeight ?? H) - bt + 0.0125, color: FUEL, capacity: c.hopperCapacity, ceiling: hopperNetCeiling(c) });
  k.visual.getObjectByName('hopper-fuel-pile')!.userData.fuelFloor = () => bt - 0.0225; // the roller tops
  const pile = hopperStow({ x: cx, y0: bt + 0.03, length: len * 0.9, width: W * 0.85, height: h * 0.9, r: FUEL_R }), d = { v: 0, joint: deployJoint('croquembouche-5940', 4) };
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    mech: { rollers: [], belts: [{ x: [-L, 0], z: [-W, W], v: [2.4, 0] }] },
    lightAt: [p1 - xb(0.03), bt + 0.0, 0],
    flow: {
      intake: it.intake, stow: pile.stow,
      feed: (shot = 0) => {
        const t = turrets[shot % 2], z = t.g.position.z, y0 = CH[1] - CR, arc = [-1.2, -0.8, -0.4, 0].map(a => new THREE.Vector3(CH[0] + Math.cos(a) * CR, CH[1] + Math.sin(a) * CR, z));
        return [new THREE.Vector3(xb(-0.105), y0, Math.sign(z) * 0.158), new THREE.Vector3(CH[0] - 0.01, y0, z), ...arc, ...t.sh.path?.(k) ?? [flowAt(k, t.g, -0.018, -0.085, 0), flowAt(k, t.g, -0.05, -0.04, 0), flowAt(k, t.g, -0.062, -0.012, 0)]];
      },
    },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill); it.update(s, latchDeploy(d, s));
      const fs = !s.enabled ? 0 : s.aiming || s.firing > 0 ? 50 : 0;
      for (const t of turrets) { t.g.rotation.y = k.turret.rotation.y; t.sh.update(s); spin(t.disc, -fs, s.dt); for (const w of t.wheels) spin(w, fs * 0.6, s.dt); }
      for (const r of lifts) spin(r, s.enabled && s.firing > 0 ? 40 : 0, s.dt);
      for (const r of conv) spin(r, -f * (s.enabled && (s.intaking || s.firing > 0) ? 16 : 0), s.dt);
    },
  };
});
