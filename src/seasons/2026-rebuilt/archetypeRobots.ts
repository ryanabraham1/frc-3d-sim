import * as THREE from 'three';
import { approach, bar, box, climberHooks, controller, drivebase, dyeRotor, fillBlock, flowAt, hopperStow, mat, pivot, registerRobotModel, spin, tubeMat, type ModelKit, type RobotAnimState } from '@engine/robot/models';
import { hopperNetCeiling, launcherExitOffsets } from '@engine/robot/config';
import type { HopperThroat } from '@engine/robot/fuelKeepouts';
import { FUEL, FUEL_R } from './rebuiltParts';
import { arcSheet, cyl, drum, hardware, line, rack, rackIntake, ring, rivets, roundPlate, sheet, wheelRow, wrapHead, type P2, type P3 } from './photoParts';
import { pocketPlate } from './teamShooterDetail';

/**
 * The stock 2026 robots (no team picked): one builder that assembles a neutral robot from the config, whatever the
 * options. DERIVED from the archetypes in docs/ROBOT-ARCHETYPES.md "2026 REBUILT", not a copy of any team's robot:
 *   - one exit: spindexer floor + fixed feed column under a hooded two-wheel head, on a bearing ring (turret) or bolted
 *     to the same cross rails (chassis-aimed);
 *   - several exits: roller floor + kicker rollers + a drum as wide as the robot;
 *   - ground intake: roller carriage on racks that slides over the bumper and lengthens the hopper;
 *   - OUTPOST only: closed back wall with a chute funnel in its place;
 *   - options drawn when the config has them: lid, net rim, shot blocker, climber.
 * Part sizes that the config doesn't give (tube, wheels, plate shapes) are [EST] from common FRC hardware.
 */
registerRobotModel('archetype-2026', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide;
  const ground = c.intake.enabled && c.intake.ground !== false, chute = c.intake.enabled && !!c.intake.station && !ground;
  const wide = (c.launcher.exits ?? 1) > 1, turreted = !wide && c.launcher.turret, climbs = c.climber.maxLevel > 0;
  const hw = hardware(), { alu, steel, black, rubber, wires } = hw;
  const coat = tubeMat(0x24272c), plateM = mat(0x2a2e34, { metal: 0.45, rough: 0.5 }), accent = mat(0x2a9d8f, { metal: 0.35, rough: 0.45 });
  const clear = mat(0xdfe9f0, { opacity: 0.16, metal: 0, rough: 0.08 }), edge = mat(0xdcecf5, { opacity: 0.6, metal: 0, rough: 0.2 });
  const db = drivebase(k, { tube: coat, motorRing: 0x8d949c });
  const T = 0.0254, hx = L / 2 - T / 2, hz = W / 2 - T / 2, railY = H - T / 2 - 0.002, baseY = bt - 0.03;
  // A climber stands between the posts, so the sheets move in to clear it.
  const wallZ = W / 2 - (climbs ? 0.072 : T + 0.004);

  // ── Where the shot has to leave (Robot.launcherExit), and the flywheel that sends it there ──
  const theta = THREE.MathUtils.clamp(c.launcher.angle, 0.5, 1.28), wheelR = wide ? 0.04 : 0.05, rb = wheelR + FUEL_R - 0.013, hoodR = rb + FUEL_R;
  const ex = c.launcher.exitForward ?? L * (wide ? 0.4 : 0.18), ey = c.launcher.height + FUEL_R + 0.01;
  // Walk back down the shot line from the exit until the wheel fits inside the frame and under the height limit.
  let back = 0.02;
  const wheelAt = (d: number): P2 => [ex - d * Math.cos(theta) + rb * Math.sin(theta), ey - d * Math.sin(theta) - rb * Math.cos(theta)];
  while (back < 0.3 && (wheelAt(back)[0] + wheelR > L / 2 - 0.012 || wheelAt(back)[1] + wheelR > H - (c.shotBlocker ? 0.018 : 0.006))) back += 0.005;
  const [fx, fy] = wheelAt(back);
// Straight lip at the end of the hood, along the shot line. Parked, the hood folds back until arc and lip clear the top.
  const lip = 0.045; let parked = 2.2;
  while (parked < 3.5 && fy + (hoodR + 0.012) * Math.sin(parked) + Math.max(0, -lip * Math.cos(parked)) > H - 0.008) parked += 0.02;

  // ── Superstructure: posts, rails, gussets ──
  const frame = new THREE.Group(); frame.name = 'archetype-frame'; k.visual.add(frame);
  for (const sz of [-1, 1]) {
    const z = sz * hz;
    for (const sx of [-1, 1]) {
      if (!(wide && sx > 0)) box(frame, T, railY - baseY + T, T, coat, sx * hx, (railY + baseY) / 2, z);
      // Triangular gussets: post to frame rail, post to top rail.
      const g = (y: number, up: number) => roundPlate(frame, [[sx * (hx + 0.011), y], [sx * (hx - 0.085), y], [sx * (hx - 0.085), y + up * 0.018], [sx * (hx - 0.022), y + up * 0.085], [sx * (hx + 0.011), y + up * 0.085]], 0.008, 0.004, accent, z + sz * (T / 2 + 0.001), [[[sx * (hx - 0.016), y + up * 0.022], [sx * (hx - 0.05), y + up * 0.022], [sx * (hx - 0.016), y + up * 0.058]]]);
      if (!(wide && sx > 0)) { g(baseY - 0.004, 1); g(railY + T / 2, -1); rivets(frame, [[sx * hx, bt + 0.045, z + sz * 0.017], [sx * (hx - 0.07), baseY + 0.006, z + sz * 0.017], [sx * hx, railY - 0.06, z + sz * 0.017], [sx * (hx - 0.07), railY, z + sz * 0.017]], 'z', steel); }
    }
    const r1 = wide ? fx + 0.034 : hx - T / 2; box(frame, r1 + hx - T / 2, T, T, coat, (r1 - hx + T / 2) / 2, railY, z);
  }
  box(frame, T, T, 2 * hz - T, coat, -side * hx * (wide && side < 0 ? 0 : 1) + (wide && side < 0 ? fx - hoodR - 0.035 : 0), railY, 0);
  box(frame, T, T, 2 * hz - T, coat, side * hx, railY, 0);

  // ── Indexer ──
  const plateY = bt + 0.024, floorTop = wide ? bt + 0.008 : plateY + 0.004;
  // Drum: the back wall of the feed throat closes the hopper; a column stands inside it instead.
  const throat = fx - rb, wallX = throat - FUEL_R - 0.006;
  const lipY = floorTop + 2 * FUEL_R + 0.022;
  // FUEL lies against the throat wall and its lip roller, and goes under them to the kickers (as in the dumpers with public CAD).
  if (wide) k.visual.userData.hopperThroat = { wall: [[wallX, H + 0.3], [wallX, lipY + 0.012], [wallX - 0.013, lipY - 0.004], [wallX - 0.004, lipY - 0.019]], floor: [[-L, floorTop + 0.03], [-L / 2 - 0.02, floorTop + 0.02], [-L / 2 + 0.04, floorTop], [throat + 0.075, floorTop]], to: throat + 0.075 } satisfies HopperThroat;
  const binA = -L / 2 + 0.03, binB = wide ? wallX : L / 2 - 0.03, binX = (binA + binB) / 2, binL = binB - binA;
  const rollersFeed: THREE.Object3D[] = [];
  const headY = Math.min(fy, H - 0.055), ringR = Math.min(0.176, L / 2 - 0.01 - ex), colR = 0.088;
  let dye: ReturnType<typeof dyeRotor> | null = null;
  if (wide) {
    // Belly-to-throat roller floor on a chain, all turning toward the drum.
    const n = Math.max(3, Math.round(binL / 0.078)), len = 2 * wallZ - 0.02;
    for (let i = 0; i < n; i++) {
      const x = binA + 0.02 + (throat - 0.01 - binA - 0.02) * i / (n - 1);
      const r = drum(k.visual, 0.02, len, rubber, x, floorTop - 0.021, 0, { cap: accent, shaft: steel, seams: 6, seam: black }); r.name = 'archetype-floor-feeder'; rollersFeed.push(r);
      if (i) hw.drive(k.visual, [x, floorTop - 0.021], [x - (throat - 0.01 - binA - 0.02) / (n - 1), floorTop - 0.021], wallZ + 0.004, 0.012);
    }
    box(k.visual, binL + 0.09, 0.004, len, clear, binX + 0.045, floorTop - 0.046, 0);
    for (const s of [-1, 1]) box(k.visual, throat - binA + 0.03, 0.04, 0.006, plateM, (binA + throat) / 2, floorTop - 0.026, s * (wallZ - 0.004));
    hw.kraken(k.visual, binA + 0.08, floorTop - 0.085, wallZ - 0.08, 'z', 1);
  } else {
    const R = Math.min(W, L) / 2 - 0.056, x0 = -Math.max(0, (L - W) / 2) * 0.5;
    dye = dyeRotor(k.visual, { x: x0, y0: plateY, R, wallH: 0.026, towerX: ex, towerR: colR, towerTop: headY - 0.078, plate: mat(0xb9c0c7, { metal: 0.65, rough: 0.4 }), accent: plateM, motors: 0, guide: false });
    // Deck round the plate: the hopper floor in the corners.
    const deck = new THREE.Group(); deck.position.y = plateY - 0.004; deck.rotation.x = Math.PI / 2; k.visual.add(deck);
    roundPlate(deck, [[-L / 2 + 0.028, -wallZ], [L / 2 - 0.028, -wallZ], [L / 2 - 0.028, wallZ], [-L / 2 + 0.028, wallZ]], 0.01, 0.004, plateM, 0, [Array.from({ length: 40 }, (_, i) => [x0 + Math.cos(i * Math.PI / 20) * (R + 0.006), Math.sin(i * Math.PI / 20) * (R + 0.006)] as P2)]);
    for (const s of [-1, 1]) for (const x of [-1, 1]) cyl(k.visual, 0.007, plateY - bt + 0.09, alu, x * (L / 2 - 0.045), (plateY + bt - 0.09) / 2, s * (W / 2 - 0.16), 'y', 6);
    hw.kraken(k.visual, x0, plateY - 0.05, 0, 'y', 1); box(k.visual, 0.09, 0.006, 0.4, plateM, x0, plateY - 0.09, 0);
    // Shell round the top of the column, up to the head.
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(colR + 0.003, colR + 0.003, (headY - 0.078 - plateY) * 0.3, 28, 1, true), mat(0x22252a, { rough: 0.45 })); shell.position.set(ex, headY - 0.078 - (headY - 0.078 - plateY) * 0.15, 0); shell.userData.fuelNoContact = true; k.visual.add(shell);
    // Stripper: turns the FUEL riding the plate in to the column's open side.
    const st = new THREE.Group(); st.name = 'archetype-stripper'; st.position.set(ex, plateY, 0); st.userData.fuelNoContact = true; k.visual.add(st);
    const from: P2 = [Math.cos(0.75) * colR, Math.sin(0.75) * colR], reach = Math.sqrt(Math.max(0, R * R - (ex + 0.075 - x0) ** 2)) - 0.012;
    bar(st, [from[0], 0.05, from[1]], [0.075, 0.05, Math.max(from[1] + 0.02, reach)], 0.012, accent); bar(st, [from[0], 0.026, from[1]], [0.075, 0.026, Math.max(from[1] + 0.02, reach)], 0.012, accent);
    // Column foot: three struts under the deck line keep it still while the plate turns.
    for (const a of [0.2, -0.9]) bar(k.visual, [ex + Math.cos(a) * (colR + 0.01), plateY + 0.05, Math.sin(a) * (colR + 0.01)], [L / 2 - 0.02, plateY + 0.05, Math.sin(a) * (colR + 0.01) + Math.sin(a) * 0.06], 0.012, plateM);
    k.visual.userData.fuelKeepouts = [{ x: ex, z: 0, radius: 0.112, radiusTop: ringR + 0.012, bottom: plateY, top: H }];
  }

  // ── Clear hopper ──
  const hop = new THREE.Group(); hop.name = 'archetype-hopper'; hop.userData.fuelStructure = true; k.visual.add(hop);
  const w0 = bt + 0.004, w1 = railY - T / 2, wallEnd = wide ? wallX : L / 2 - T - 0.002, wallStart = -L / 2 + T + 0.002;
  for (const s of [-1, 1]) {
    sheet(hop, [wallEnd - wallStart, w1 - w0, 0.004], [(wallEnd + wallStart) / 2, (w0 + w1) / 2, s * wallZ], clear, edge);
    const n = Math.max(4, Math.round((wallEnd - wallStart) / 0.07));
    for (const y of [w0 + 0.014, w1 - 0.012]) rivets(hop, line([wallStart + 0.03, y, s * (wallZ + 0.003)], [wallEnd - 0.03, y, s * (wallZ + 0.003)], n), 'z', steel, 0.0045, 0.004);
    // Stand-off angles tie the sheet to the rail and the frame.
    for (const y of [w0 + 0.006, w1 - 0.002]) box(hop, wallEnd - wallStart - 0.02, 0.012, W / 2 - wallZ - 0.002, plateM, (wallEnd + wallStart) / 2, y - 0.004, s * (wallZ + W / 2) / 2);
    if (H > 0.62) { box(frame, 2 * hx - T, T * 0.75, T * 0.75, coat, 0, (w0 + w1) / 2 + 0.04, s * hz); }
  }
  const backWall = (sx: 1 | -1, top: number) => {
    sheet(hop, [0.004, top - w0, 2 * wallZ - 0.006], [sx * (L / 2 - 0.03), (w0 + top) / 2, 0], clear, edge);
    rivets(hop, line([sx * (L / 2 - 0.027), w0 + 0.016, -wallZ + 0.04], [sx * (L / 2 - 0.027), w0 + 0.016, wallZ - 0.04], 8), 'x', steel, 0.0045, 0.004);
    box(frame, T, T, 2 * hz - T, coat, sx * hx, w0 + 0.006, 0);
  };
  const chuteSide = k.stationSide === 1 && wide ? -1 : k.stationSide, chuteTop = H - Math.min(0.12, (H - bt) * 0.36);
  for (const sx of [-1, 1] as const) {
    if (ground && sx === side) continue;
    if (sx > 0 && wide) continue;
    backWall(sx, chute && sx === chuteSide ? chuteTop : w1);
  }
  if (chute) {
    // OUTPOST funnel: a smooth tray that starts low at the frame edge and tips FUEL in, between flared cheeks.
    const f = new THREE.Group(); f.name = 'archetype-chute-funnel'; k.visual.add(f);
    const xo = chuteSide * (L / 2 - 0.004), xi = chuteSide * (L / 2 - 0.115), white = mat(0xe9ecef, { metal: 0, rough: 0.4 });
    const tray = box(f, Math.hypot(xo - xi, 0.045), 0.005, 2 * wallZ - 0.07, white, (xo + xi) / 2, chuteTop - 0.018, 0); tray.rotation.z = Math.atan2(0.045, (xo - xi)) * 1; tray.userData.fuelNoContact = true;
    if (chuteSide < 0) tray.rotation.z = -Math.atan2(0.045, xi - xo);
    cyl(f, 0.009, 2 * wallZ - 0.06, accent, xo - chuteSide * 0.006, chuteTop + 0.004, 0);
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(xo, 0, s * (wallZ - 0.046)); g.rotation.y = -chuteSide * s * 0.15; f.add(g);
      roundPlate(g, [[0, chuteTop - 0.05], [0, w1 - 0.004], [-chuteSide * 0.15, w1 - 0.004], [-chuteSide * 0.15, chuteTop - 0.03], [-chuteSide * 0.07, chuteTop - 0.07]], 0.02, 0.005, white, 0).userData.fuelNoContact = true;
      rivets(g, [[-chuteSide * 0.02, w1 - 0.02, s * 0.004], [-chuteSide * 0.12, w1 - 0.02, s * 0.004]], 'z', steel);
      bar(f, [chuteSide * (L / 2 - 0.03), chuteTop - 0.09, s * wallZ * 0.55], [xi, chuteTop - 0.046, s * wallZ * 0.55], 0.01, plateM);
    }
  }
  if (c.hopperCovered && !c.hopperExpansion) {
    const lid = new THREE.Group(); lid.name = 'archetype-lid'; lid.position.y = H - 0.0035; lid.rotation.x = Math.PI / 2; lid.userData.fuelNoContact = true; k.visual.add(lid);
    const x1 = wide ? fx - hoodR - 0.02 : L / 2 - 0.02, r = ringR + 0.02;
    roundPlate(lid, [[-L / 2 + 0.01, -W / 2 + 0.01], [x1, -W / 2 + 0.01], [x1, W / 2 - 0.01], [-L / 2 + 0.01, W / 2 - 0.01]], 0.015, 0.003, clear, 0, wide ? [] : [Array.from({ length: 28 }, (_, i) => [ex + Math.cos(i * Math.PI / 14) * r, Math.sin(i * Math.PI / 14) * r] as P2)]);
    rivets(k.visual, [-1, 1].flatMap(s => line([-L / 2 + 0.05, H - 0.003, s * hz], [x1 - 0.04, H - 0.003, s * hz], 6)), 'y', steel, 0.0045, 0.003);
  }

  // ── Shooter ──
  const headSpin: (() => void)[] = [];
  let core: ReturnType<typeof wrapHead>, head: THREE.Object3D;
  const hoodArc = 0.8;
  if (wide) {
    const h = new THREE.Group(); h.name = 'archetype-drum-shooter'; h.position.set(0, 0, 0); k.visual.add(h); head = h;
    const pz = W / 2 - 0.005, len = 2 * pz - 0.03, x1 = L / 2 - 0.004, xr = wallX - 0.05;
    for (const s of [-1, 1]) {
      // Pocketed side plate from the frame rail to the top: it is the front leg of the superstructure.
      pocketPlate(h, [[xr, baseY], [x1, baseY], [x1, fy + 0.02], [fx + 0.03, H - 0.006], [xr, H - 0.006]], [
        [[xr + 0.015, bt + 0.075], [xr + 0.015, fy - 0.075], [throat - 0.03, fy - 0.075]],
        [[xr + 0.03, bt + 0.06], [throat - 0.012, fy - 0.09], [throat - 0.012, bt + 0.06]],
        [[xr + 0.015, fy - 0.055], [xr + 0.015, H - 0.03], [fx - 0.05, H - 0.03], [fx - 0.055, fy - 0.02], [throat - 0.02, fy - 0.055]],
      ], plateM, s * pz, 0.006);
      hw.bearing(h, fx, fy, s * (pz + 0.002), 0.017);
      rivets(h, [...line([xr + 0.015, baseY + 0.012, s * (pz + 0.003)], [x1 - 0.015, baseY + 0.012, s * (pz + 0.003)], 7), [xr + 0.012, H - 0.018, s * (pz + 0.003)], [fx - 0.02, H - 0.018, s * (pz + 0.003)]], 'z', steel);
    }
    const lanes = 8, fly = wheelRow(h, fx, fy, Array.from({ length: lanes }, (_, i) => (i - (lanes - 1) / 2) * (len - 0.05) / (lanes - 1)), wheelR, 0.05, rubber, accent, len + 0.02, steel); fly.name = 'archetype-flywheel';
    // Kickers on the front of the throat, a back wall behind it, and one roller under the wall's lip.
    const kx = throat + FUEL_R + 0.02;
    for (const y of [floorTop + 0.036, floorTop + 0.098]) { const r = drum(h, 0.021, len, rubber, kx, y, 0, { cap: accent, shaft: steel, seams: 5, seam: black }); r.name = 'archetype-kicker-feeder'; headSpin.push(() => { r.rotation.z -= kick; }); for (const s of [-1, 1]) hw.bearing(h, kx, y, s * (pz + 0.002), 0.012); }
    const wall = box(h, 0.004, Math.max(0.03, fy - 0.03 - lipY), len, plateM, wallX, (fy - 0.03 + lipY) / 2, 0); wall.name = 'archetype-throat-wall'; wall.userData.fuelStructure = true;
    arcSheet(h, hoodR + 0.012, 0.003, Math.PI + 0.02, Math.PI + 0.32, len, plateM, 0, 6).position.set(fx, fy, 0);
    const kr = drum(h, 0.015, len, rubber, wallX, lipY - 0.004, 0, { cap: accent, shaft: steel }); kr.name = 'archetype-lip-feeder'; headSpin.push(() => { kr.rotation.z += kick; });
    for (const s of [-1, 1]) {
      hw.kraken(h, L / 2 - 0.04, fy - 0.075, s * (pz - 0.045), 'z', s); hw.drive(h, [L / 2 - 0.04, fy - 0.075], [fx, fy], s * (pz - 0.009), 0.013, 0.018);
      hw.drive(h, [kx, floorTop + 0.036], [kx, floorTop + 0.098], s * (pz - 0.009), 0.014);
      hw.cable(h, [[L / 2 - 0.04, fy - 0.045, s * (pz - 0.07)], [L / 2 - 0.02, fy - 0.12, s * (pz - 0.11)], [L / 2 - 0.02, bt + 0.02, s * (pz - 0.14)]], s > 0 ? wires.red : wires.black, 0.004);
    }
    box(h, T, T, 2 * pz - 0.008, coat, L / 2 - T / 2 - 0.004, bt - 0.012, 0);
    cyl(h, 0.0065, 2 * pz, alu, xr + 0.02, H - 0.022, 0); // plate spacer behind the hood
    core = wrapHead(h, 'archetype', { F: [fx, fy], wheelR, flywheel: fly, stow: parked,
      hood(g, r) {
        arcSheet(g, r, 0.003, 0.02, hoodArc, len - 0.05, clear, 0, 10); box(g, 0.003, lip, len - 0.05, clear, r + 0.0015, -lip / 2, 0); cyl(g, 0.004, len - 0.05, alu, r + 0.006, -lip + 0.004, 0, 'z', 8);
        for (let i = 0; i < 5; i++) { const z = (i / 4 - 0.5) * (len - 0.05); arcSheet(g, r + 0.003, 0.012, 0.0, hoodArc + 0.02, 0.005, i % 2 ? plateM : accent, z, 10); if (i === 0 || i === 4) for (const a of [0.1, hoodArc - 0.08]) bar(g, [0, 0, z], [Math.cos(a) * r, Math.sin(a) * r, z], 0.01, plateM); }
        for (const a of [0.03, hoodArc]) cyl(g, 0.005, len - 0.04, alu, Math.cos(a) * (r + 0.006), Math.sin(a) * (r + 0.006), 0, 'z', 8);
      } });
  } else {
    const t = k.turret; t.position.set(ex, headY, 0);
    // Cross rails under the bearing (or the fixed head), hung from the side rails on tabs.
    const rx = Math.min(ringR - 0.012, L / 2 - T - ex - 0.002), cy = headY - 0.024;
    for (const s of [-1, 1]) {
      const x = ex + s * rx; box(frame, T, T, 2 * hz - T, coat, x, cy, 0);
      for (const z of [-1, 1]) { roundPlate(frame, [[x - 0.03, cy - 0.014], [x + 0.03, cy - 0.014], [x + 0.03, railY + 0.01], [x - 0.03, railY + 0.01]], 0.006, 0.004, plateM, z * (hz - T / 2 - 0.002)); rivets(frame, [[x - 0.018, railY, z * (hz - T / 2 - 0.005)], [x + 0.018, railY, z * (hz - T / 2 - 0.005)]], 'z', steel); }
    }
    if (turreted) {
      for (const s of [-1, 1]) box(frame, 2 * rx, T * 0.6, T, coat, ex, cy, s * (ringR - 0.004));
      ring(k.visual, ringR - 0.026, ringR + 0.004, 0.008, alu, ex, cy + T / 2, 0, 48);
      ring(t, ringR - 0.022, ringR - 0.004, 0.026, black, 0, 0.0, 0, 48).name = 'archetype-ring-gear';
      const n = 72, teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, 0.022, 0.0065), black, n), d = new THREE.Object3D();
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; d.position.set(Math.cos(a) * (ringR - 0.002), 0.013, -Math.sin(a) * (ringR - 0.002)); d.rotation.y = a; d.updateMatrix(); teeth.setMatrixAt(i, d.matrix); }
      t.add(teeth); ring(t, ringR - 0.022, ringR - 0.008, 0.003, accent, 0, 0.026, 0, 48);
      // Turret drive on the back cross rail.
      const mx = ex - (ringR + 0.02) * 0.72, mz = -(ringR + 0.02) * 0.72; hw.kraken(k.visual, mx, cy - 0.03, mz, 'y', 1); cyl(k.visual, 0.019, 0.02, alu, mx, headY + 0.012, mz, 'y', 18);
      box(k.visual, 0.07, 0.006, 0.075, plateM, mx + 0.01, cy + 0.006, mz + 0.008);
    }
    const h = new THREE.Group(); h.name = 'archetype-shooter-head'; t.add(h); head = h;
    const F: P2 = [fx - ex, fy - headY], gap = 0.084, roof = H - headY - 0.004, tail = -Math.min(0.13, ringR - 0.03), nose = Math.min(F[0] + 0.054, L / 2 - 0.006 - ex);
    for (const s of [-1, 1]) {
      const z = s * gap, top = Math.min(F[1] + 0.045, roof);
      pocketPlate(h, [[tail, -0.052], [tail, top - 0.004], [F[0] - 0.02, top], [nose, F[1] + 0.02], [nose, F[1] - 0.03], [F[0] + 0.01, -0.076], [tail + 0.05, -0.076]], [
        [[tail + 0.012, -0.044], [tail + 0.012, top - 0.016], [tail + 0.06, top - 0.016], [tail + 0.075, -0.05]], [[tail + 0.09, -0.05], [tail + 0.076, top - 0.016], [F[0] - 0.035, top - 0.014], [F[0] - 0.04, -0.03]]], plateM, z, 0.006);
      hw.bearing(h, F[0], F[1], z + s * 0.003, 0.016);
      for (const x of [tail + 0.03, F[0]]) bar(h, [x, turreted ? 0.004 : -0.012, z + s * 0.005], [x * 0.96, turreted ? 0.004 : -0.012, s * (turreted ? Math.sqrt(Math.max(0.001, (ringR - 0.015) ** 2 - x * x)) : gap + 0.03)], 0.012, accent);
      if (!turreted) for (const x of [-rx, rx]) { const zz = s * (gap + 0.012); box(h, 0.034, 0.05, 0.004, accent, THREE.MathUtils.clamp(x, tail + 0.017, nose - 0.017), -0.012, zz); }
      rivets(h, [[tail + 0.02, top - 0.01, z + s * 0.004], [F[0] - 0.03, top - 0.007, z + s * 0.004], [nose - 0.01, F[1] - 0.02, z + s * 0.004]], 'z', steel);
    }
    if (!turreted) for (const s of [-1, 1]) box(h, 2 * rx, T * 0.6, T, coat, 0, -0.024, s * (gap + 0.018));
    for (const [x, y] of [[tail + 0.008, -0.046], [tail + 0.008, 0.02], [nose - 0.01, F[1] - 0.026]] as P2[]) cyl(h, 0.0055, 2 * gap, alu, x, y, 0, 'z', 8);
    const fly = wheelRow(h, F[0], F[1], [-0.045, 0.045], wheelR, 0.05, rubber, accent, 2 * gap + 0.045, steel); fly.name = 'archetype-flywheel';
    // Inertia discs outside the plates, flywheel motors lying over the ring.
    for (const s of [-1, 1]) cyl(fly, 0.034, 0.009, steel, 0, 0, s * (gap + 0.014), 'z', 24);
    const my = Math.min(-0.032, roof - 0.034);
    hw.kraken(h, F[0] - 0.082, my + 0.02, gap + 0.046, 'z', -1); hw.kraken(h, F[0] - 0.082, my + 0.02, -gap - 0.046, 'z', 1);
    for (const s of [-1, 1]) hw.drive(h, [F[0] - 0.082, my + 0.02], [F[0], F[1]], s * (gap - 0.009), 0.014, 0.017);
    const feedWheels = [-0.092, 0.075].map((x, i) => { const g = wheelRow(h, x, -0.066, [-0.036, 0.036], 0.018, 0.026, rubber, alu, 2 * gap, steel); g.name = 'archetype-head-feeder'; headSpin.push(() => { g.rotation.z += (i ? 1 : -1) * kick; }); return g; });
    void feedWheels;
    hw.cable(h, [[F[0] - 0.08, my + 0.05, gap + 0.03], [tail + 0.02, my + 0.045, gap + 0.012], [tail + 0.005, -0.03, 0.05], [tail + 0.03, -0.075, 0.03]], wires.red, 0.0035);
    hw.cable(h, [[F[0] - 0.08, my + 0.05, -gap - 0.03], [tail + 0.02, my + 0.045, -gap - 0.01], [tail + 0.005, -0.03, -0.05], [tail + 0.03, -0.075, -0.03]], wires.black, 0.0045);
    core = wrapHead(h, 'archetype', { F, wheelR, flywheel: fly, stow: parked,
      hood(g, r) {
        arcSheet(g, r, 0.003, 0.02, hoodArc, 2 * gap - 0.024, clear, 0, 12); box(g, 0.003, lip, 2 * gap - 0.024, clear, r + 0.0015, -lip / 2, 0); cyl(g, 0.004, 2 * gap - 0.02, alu, r + 0.006, -lip + 0.004, 0, 'z', 8);
        for (const s of [-1, 1]) box(g, 0.012, lip, 0.005, accent, r + 0.004, -lip / 2, s * (gap - 0.009));
        for (const s of [-1, 1]) { arcSheet(g, r - 0.002, 0.012, 0, hoodArc + 0.02, 0.005, accent, s * (gap - 0.009), 12); for (const a of [0.08, hoodArc - 0.06]) bar(g, [0, 0, s * (gap - 0.009)], [Math.cos(a) * r, Math.sin(a) * r, s * (gap - 0.009)], 0.009, plateM); }
        for (const a of [0.03, hoodArc]) cyl(g, 0.005, 2 * gap - 0.016, alu, Math.cos(a) * (r + 0.005), Math.sin(a) * (r + 0.005), 0, 'z', 8);
      } });
  }

  // ── Electronics on the front panel (under the shooter on a drum robot) ──
  const el = new THREE.Group(); el.name = 'archetype-electronics'; k.visual.add(el);
  if (!wide && L / 2 - 0.035 > ex + colR) {
    const x = L / 2 - 0.018;
    box(el, 0.004, 0.125, W * 0.52, plateM, x, bt + 0.088, 0);
    box(el, 0.016, 0.075, 0.13, black, x + 0.008, bt + 0.09, -W * 0.13); // power distribution
    for (let i = 0; i < 8; i++) box(el, 0.006, 0.012, 0.011, i % 2 ? wires.red : wires.black, x + 0.016, bt + 0.09 + (i < 4 ? 0.024 : -0.024), -W * 0.13 - 0.045 + (i % 4) * 0.03);
    box(el, 0.014, 0.07, 0.085, mat(0xc7ccd2, { metal: 0.3, rough: 0.5 }), x + 0.007, bt + 0.09, W * 0.08); box(el, 0.004, 0.02, 0.05, black, x + 0.0145, bt + 0.1, W * 0.08); // controller
    box(el, 0.012, 0.055, 0.05, black, x + 0.006, bt + 0.09, W * 0.205); box(el, 0.003, 0.006, 0.03, accent, x + 0.0125, bt + 0.105, W * 0.205); // radio
    hw.cable(el, [[x + 0.012, bt + 0.065, W * 0.08], [x + 0.012, bt + 0.035, W * 0.13], [x + 0.012, bt + 0.062, W * 0.205]], wires.blue, 0.003);
    hw.cable(el, [[x + 0.012, bt + 0.05, -W * 0.17], [x + 0.008, bt + 0.015, -W * 0.2], [x - 0.002, bt - 0.03, -W * 0.22]], wires.red, 0.005); hw.cable(el, [[x + 0.012, bt + 0.05, -W * 0.14], [x + 0.008, bt + 0.012, -W * 0.16], [x - 0.002, bt - 0.03, -W * 0.18]], wires.black, 0.005);
  } else { controller(el, L / 2 - 0.05, bt - 0.075, 0.08); controller(el, L / 2 - 0.05, bt - 0.075, -0.08); }
  box(el, 0.18, 0.076, 0.165, black, -side * L * 0.17, 0.09, 0); // battery lying on the belly pan

  // Cameras look past the shooter from the side rails.
  const camX = wide ? wallX - 0.09 : L / 2 - 0.05;
  for (const s of [-1, 1]) hw.camera(frame, camX, railY - 0.04, s * (wide ? hz - 0.004 : hz - 0.03), s > 0 ? -0.2 : 0.2, wide ? 0.45 : 0.72);
  // Robot signal light on a bracket off the back left post.
  const light: P3 = [-L * 0.45, H - 0.06, W * 0.425];
  box(frame, 0.045, 0.004, hz - light[2] + 0.03, plateM, light[0] - 0.006, light[1] - 0.032, (hz + light[2]) / 2 - 0.012);

  // ── FUEL ──
  const binH = H - floorTop - (c.hopperCovered ? 0.012 : 0.004), keepouts = k.visual.userData.fuelKeepouts;
  const fill = fillBlock(k.visual, { x: binX, y0: floorTop, length: binL, width: 2 * wallZ - 0.008, height: binH, color: FUEL, capacity: c.hopperCapacity, exactFloor: true,
    allowAboveRim: !c.hopperCovered && !c.hopperExpansion, keepouts, ceiling: c.hopperExpansion ? hopperNetCeiling(c) : undefined });
  // The net is tied to the side rails, the back rail and the rail ahead of the hopper.
  if (c.hopperExpansion && c.hopperExpansion.mechanism !== 'telescoping') { const n1 = wide ? fx - hoodR - 0.035 : hx; k.visual.userData.hopperNetProfile = { rim: H, area: { cx: (n1 - hx) / 2, sx: (n1 + hx) / 2, sz: hz } }; }

  // ── Ground intake: carriage on racks, over the bumper ──
  const extTop = Math.max(bt + 0.16, H - 0.1), it = ground ? rackIntake(k, { name: 'archetype', travel: 0.2, drop: 0.05, extHeight: extTop - bt - 0.04, extEnd: 0.124 }) : null;
  if (it) {
    const hd = it.head, X = it.x, ez = wallZ - 0.014, bY = Math.min(bt + 0.185, extTop - 0.03), aY = bt + 0.04;
    const ext = new THREE.Group(); ext.userData.fuelStructure = true; hd.add(ext);
    for (const s of [-1, 1]) {
      const z = s * ez;
      sheet(ext, [0.2, extTop - bt - 0.075, 0.004], [X(-0.2), (extTop + bt + 0.075) / 2, z], clear, edge);
      // Cheek plate carrying both rollers and the ramp.
      roundPlate(hd, [[X(-0.015), aY + 0.012], [X(-0.03), aY - 0.034], [X(-0.075), aY - 0.032], [X(-0.12), bt + 0.03], [X(-0.3), bt + 0.05], [X(-0.3), bt + 0.085], [X(-0.17), bt + 0.095], [X(-0.155), extTop], [X(-0.1), extTop], [X(-0.08), bY - 0.005], [X(-0.03), aY + 0.05]], 0.016, 0.006, plateM, s * (ez + 0.005), [[[X(-0.045), aY + 0.03], [X(-0.085), aY + 0.0], [X(-0.12), bt + 0.075], [X(-0.105), bY - 0.045]]]);
      rack(hd, [X(-0.31), bt + 0.095], [X(-0.12), bt + 0.0475], s * (ez + 0.0105), black, { depth: 0.022, t: 0.005, teeth: alu });
      hw.bearing(hd, X(-0.045), aY, s * (ez + 0.007), 0.013); hw.bearing(hd, X(-0.125), bY, s * (ez + 0.007), 0.012);
      hw.drive(hd, [X(-0.045), aY], [X(-0.125), bY], s * (ez - 0.004), 0.015, 0.015);
      rivets(hd, [[X(-0.14), bt + 0.05, s * (ez + 0.009)], [X(-0.18), bt + 0.06, s * (ez + 0.009)], [X(-0.128), extTop - 0.02, s * (ez + 0.009)], [X(-0.128), extTop - 0.055, s * (ez + 0.009)]], 'z', steel);
      // Pinion and motor on the frame drive the rack out.
      cyl(k.visual, 0.014, 0.012, alu, side * (L / 2 - 0.05), bt + 0.012, s * (ez + 0.0105), 'z', 14); hw.kraken(k.visual, side * (L / 2 - 0.05), bt - 0.018, s * (ez - 0.12), 'z', s);
      cyl(k.visual, 0.006, 0.1, steel, side * (L / 2 - 0.05), bt - 0.002, s * (ez - 0.04), 'z', 6);
    }
    // Front roller: compliant wheels on a hex shaft. Second roller over the bumper.
    const rw = Math.min(2 * ez - 0.03, c.intake.width), n = Math.max(5, Math.round(rw / 0.062));
    const front = it.run(wheelRow(hd, X(-0.045), aY, Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * (rw - 0.03) / (n - 1)), 0.03, 0.028, accent, black, 2 * ez, steel)); front.name = 'archetype-intake-front';
    it.run(drum(hd, 0.02, 2 * ez - 0.02, rubber, X(-0.125), bY, 0, { cap: alu, shaft: steel, seams: 6, seam: black })).name = 'archetype-intake-top';
    // Sprung ramp: up the bumper's face, over it, into the hopper.
    const ramp = (a: P2, b: P2) => { const m = box(hd, Math.hypot(b[0] - a[0], b[1] - a[1]), 0.004, 2 * ez - 0.012, clear, X((a[0] + b[0]) / 2), (a[1] + b[1]) / 2, 0); m.rotation.z = Math.atan2(b[1] - a[1], (b[0] - a[0]) * side); m.userData.fuelNoContact = true; };
    ramp([-0.07, aY - 0.055], [-0.1, bt + 0.06]); ramp([-0.1, bt + 0.06], [-0.27, bt + 0.068]);
    for (const [d, y] of [[-0.1, bt + 0.056], [-0.27, bt + 0.062]] as P2[]) cyl(hd, 0.006, 2 * ez, alu, X(d), y, 0, 'z', 8);
    // End panel above the roller, with a stiff top edge that catches FUEL from the CHUTE.
    sheet(ext, [0.004, Math.max(0.02, extTop - bY - 0.028), 2 * ez - 0.02], [X(-0.118), (extTop + bY + 0.028) / 2, 0], clear, edge);
    box(hd, 0.018, 0.018, 2 * ez, coat, X(-0.118), extTop - 0.004, 0);
    hw.kraken(hd, X(-0.21), bt + 0.125, ez - 0.05, 'z', 1); hw.drive(hd, [X(-0.21), bt + 0.125], [X(-0.125), bY], ez - 0.01, 0.012, 0.014);
  }

  // ── Options: net rim, shot blocker, climber ──
  if (c.hopperExpansion) for (const s of [-1, 1]) { cyl(k.visual, 0.005, 2 * hx, accent, 0, H - 0.005, s * (hz - 0.004), 'x', 8); rivets(k.visual, line([-hx + 0.04, H - 0.004, s * (hz + 0.006)], [hx - 0.04, H - 0.004, s * (hz + 0.006)], 9), 'y', steel, 0.004, 0.003); }
  const b = c.shotBlocker, shield = b ? pivot(k.visual, side * L / 2, H - 0.006) : null;
  if (b && shield) {
    shield.name = 'archetype-shot-blocker'; const len = b.mechanism === 'lift' ? b.reach : Math.hypot(b.reach, b.rise), bw = Math.min(b.width, W);
    const pane = sheet(shield, [len, 0.004, bw - 0.03], [side * len / 2, 0, 0], mat(0xdfe9f0, { opacity: 0.3, metal: 0, rough: 0.1 }), edge); pane.userData.fuelNoContact = true;
    for (const s of [-1, 1]) box(shield, len, 0.008, 0.016, coat, side * len / 2, 0, s * (bw / 2 - 0.008)); for (const u of [0.02, 0.5, 0.985]) box(shield, 0.012, 0.007, bw - 0.02, coat, side * len * u, 0, 0);
    for (const s of [-1, 1]) box(k.visual, 0.024, 0.02, 0.03, accent, side * (L / 2 - 0.012), H - 0.018, s * (bw / 2 - 0.05));
  }
  const hooks = climbs ? climberHooks(k.visual, { x: -L * 0.13, y0: 0.095, length: H - 0.13, spread: 2 * (W / 2 - 0.049), m: alu, hook: accent }) : null;

  const pile = hopperStow({ x: wide ? binX : -L * 0.12, y0: floorTop, length: binL * (wide ? 0.85 : 0.5), width: 2 * wallZ - 0.08, height: binH, r: FUEL_R });
  // Where a ball reaches the open side of the feed column.
  const mouth: P2 = [-0.588, 0.809], at = (r: number, y: number) => new THREE.Vector3(ex + mouth[0] * r, y, mouth[1] * r);
  let out = 0, rate = 0, kick = 0, feedRate = 0;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: light,
    floorRotor: dye ? { ...dye.rotor, inward: 0 } : undefined,
    mech: wide ? { rollers: rollersFeed.map(node => ({ node, axis: 'z' as const, radius: 0.02, length: 2 * wallZ - 0.02, run: 'feed' as const })) } : undefined,
    flow: {
      intake: it ? it.intake : undefined,
      stow: pile.stow,
      feed: (shot = 0) => {
        if (!wide) return [at(0.182, floorTop + FUEL_R), at(0.07, floorTop + FUEL_R + 0.004), new THREE.Vector3(ex, floorTop + FUEL_R + 0.03, 0), new THREE.Vector3(ex, headY - 0.13, 0), ...core.path().map(p => flowAt(k, head, p.x, p.y, p.z)), flowAt(k, head, 0, ey - headY, 0)];
        const exits = launcherExitOffsets(c), z = -exits[shot % exits.length], y = floorTop + FUEL_R;
        return [new THREE.Vector3(wallX - FUEL_R, y, z), new THREE.Vector3(throat - 0.02, y + 0.006, z), new THREE.Vector3(throat, y + 0.05, z), ...core.path().map(p => new THREE.Vector3(p.x, p.y, z)), new THREE.Vector3(ex, ey, z)];
      },
    },
    update(s: RobotAnimState) {
      db.update(s); pile.setFill(s.fill); fill.set(s.fill);
      if (it) { out = approach(out, s.enabled || s.deployed ? s.out ?? 1 : 0, 5, s.dt); it.update(s, out); }
      feedRate = approach(feedRate, s.enabled && s.firing > 0 ? 28 : 0, 10, s.dt); kick = feedRate * s.dt;
      for (const r of rollersFeed) spin(r, -feedRate, s.dt);
      for (const f of headSpin) f();
      if (dye) { rate = approach(rate, !s.enabled ? 0 : s.firing > 0 ? 9 : -1.2, 6, s.dt); spin(dye.floor, rate, s.dt, 'y'); for (const r of dye.rollers) spin(r, feedRate, s.dt); }
      core.update(s);
      hooks?.set(s.climb);
      if (b && shield) { const phi = Math.PI - s.blocker * (Math.PI - (b.mechanism === 'lift' ? 0 : Math.atan2(b.rise, b.reach))); shield.rotation.z = side > 0 ? phi : -phi; }
    },
  };
});
