import * as THREE from 'three';
import { bumperNumber } from '@engine/render/bumper';
import { bar, battery, box, controller, drivebase, fillBlock, flowAt, hopperStow, mat, pivot, plate, registerRobotModel, spin, tubeMat, type ModelKit } from '@engine/robot/models';
import { FUEL, FUEL_R, latchDeploy } from './rebuiltParts';
import { arcSheet, cyl, drum, hardware, line, outline, print, rack, rackIntake, ring, rivets, roundPlate, sheet, wheelRow, wrapHead, type P2, type P3 } from './photoParts';
import { pocketPlate, webPlate } from './teamShooterDetail';

// ── 1690 Orbit KEPLER. Verification checklist (CLAUDE.md "Never model a robot from a guess"). Photos of the built robot
//    win over CAD where they differ (the CAD's black lattice hopper panels and gray top bridge are clear sheet in photos).
//    Sources: TBA 2026 refs/1690-2026: jJiksKT (3/4 view, intake out), nGnBPZM (side, shooting), cd0 (match photo of the
//    scoring end). Chief Delphi 515277 (reveal) posts #9 (looking in from the intake), #15 (top view), #21 (inside the
//    conveyor lane), #50 (close-up of head + climber); 520673 (CAD release) posts #30 (floor rollers), #42 (CAD side
//    elevation, turret and tower), #45 (front bay, green lift wheels), #46/#59, #65 (floor, lane and tower from above),
//    #66 (carpet arm), #81 (racks and end plates). Post #51 of the reveal is their 2022 robot: not used.
//    - Archetype: TURRET (8 in bearing) on a corner tower at the end opposite the intake. LOW trench robot.
//    - Intake end: back. Black toothed racks at 12 degrees through silver trussed gearboxes (#42, #81), silver
//      triangular end plates, two black drums, clear riveted box with a silver bar along its foot. A bent black arm
//      pivots on the FRAME (rubber wheel on the pivot) and hooks over the bumper with a tube near the carpet (#42, #66).
//    - Floor: big black rollers ACROSS the robot in curved silver side plates (#30, #65), then a covered conveyor lane
//      along the scoring end that carries FUEL sideways to the tower (#15, #21), white funnel sheets either side (#9).
//    - FUEL path: over the friction kicker onto the floor rollers, forward (the last rollers run faster, which breaks up
//      the pile [EST]) between the white funnel sheets, under the black cover into the lane, sideways along its belt past a
//      powered upright roller (#21) to the corner tower, up between the green wheels, through the bearing, behind the
//      flywheel. Five motors drive floor and lane (#65).  The lane's belt and speeds are [EST] from #21.
//    - Tower: silver 1 in posts, X plate at mid height, green lift wheels on fore-and-aft shafts (#42, #45, #59), clear
//      skins, black swerve / motors / wiring; LED arc under a curved clear shield (alliance or status colour; blue here).
//    - Head: black flywheel with a cream gear, silver lattice hood arms with twin black belts to green lip wheels, black
//      vented hood cover on ribbed black racks. The hood folds flat when idle ("canopy closed" on their dashboard).
//    - Front: split bumper; silver centre column with stacked Limelights, amber RSL, and the climber's big black oval ring
//      on a pocketed arm (cd0, #50). Climbing is off in the config, as on every stock 2026 robot, so the ring is static.
//    - Dimensions of racks, gearbox, tower and arm are scaled from #42 (1 in post = 57 px).
//    - [EST]: how the carpet arm stows, width of the bumper gap, wiring runs. 13 FUEL/s is the peak
//      a viewer counted (reveal #63), not a team figure.
registerRobotModel('kepler-1690', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide;
  const hw = hardware(), { alu, steel, black, rubber, wires } = hw;
  const tubeAlu = tubeMat(0xb4bac0), clear = mat(0xdde9f2, { opacity: 0.13, rough: 0.08, metal: 0 }), edge = mat(0xd3e8f7, { opacity: 0.6, rough: 0.2, metal: 0 });
  const green = mat(0x46b52c, { rough: 0.7, metal: 0 }), seamM = mat(0x23262b, { rough: 0.7, metal: 0 }), f = -side;
  const db = drivebase(k, { motorRing: 0x3a8dde, tube: tubeAlu });
  const top = H - 0.07, hx = L * 0.46, hz = W * 0.46;
  const mount = c.launcher.mounts?.[0] ?? { forward: L * 0.27, side: -W * 0.27 };
  const tx = mount.forward, tz = -mount.side, x0 = tx - 0.17, z0 = tz - 0.17, deckY = H - 0.175;

  // ── Tower: posts, X plates, clear skins and the busy black inside ──
  const tower = new THREE.Group(); tower.name = 'kepler-shooter-tower'; tower.userData.fuelStructure = true; k.visual.add(tower);
  for (const [x, z] of [[x0, z0], [hx, z0], [x0, hz], [hx, hz], [x0 + 0.055, hz]] as P2[]) bar(tower, [x, bt - 0.03, z], [x, deckY, z], 0.0254, alu);
  for (const z of [z0, hz]) bar(tower, [x0, deckY - 0.013, z], [hx, deckY - 0.013, z], 0.022, black);
  for (const x of [x0, hx]) bar(tower, [x, deckY - 0.013, z0], [x, deckY - 0.013, hz], 0.022, black);
  // Mid-height pocketed plate: two long X cells between end lugs (jJiksKT, nGnBPZM).
  const xBand = (parent: THREE.Object3D, a: number, b: number, y: number, h: number, z: number) => {
    const m = (a + b) / 2, r = 0.006, cells: P2[][] = [];
    for (const [l, rr] of [[a + 0.028, m - 0.004], [m + 0.004, b - 0.028]]) {
      const q = (l + rr) / 2;
      cells.push([[l + r, y + r], [rr - r, y + r], [q, y + h / 2 - r]], [[l + r, y + h - r], [q, y + h / 2 + r], [rr - r, y + h - r]], [[l, y + 2 * r], [q - 2 * r, y + h / 2], [l, y + h - 2 * r]], [[rr, y + 2 * r], [rr, y + h - 2 * r], [q + 2 * r, y + h / 2]]);
    }
    pocketPlate(parent, [[a, y], [b, y], [b, y + h], [a, y + h]], cells, alu, z, 0.005);
    rivets(parent, [...line([a + 0.012, y + 0.012, z + 0.005], [a + 0.012, y + h - 0.012, z + 0.005], 3), ...line([b - 0.012, y + 0.012, z + 0.005], [b - 0.012, y + h - 0.012, z + 0.005], 3)], 'z', black);
  };
  const bandY = bt + (deckY - bt) * 0.42;
  xBand(tower, x0 + 0.045, hx + 0.008, bandY, 0.062, hz + 0.014);
  const face = new THREE.Group(); face.position.set(hx + 0.014, 0, (z0 + hz) / 2); face.rotation.y = Math.PI / 2; tower.add(face);
  xBand(face, -(hz - z0) / 2, (hz - z0) / 2, bandY, 0.05, 0);
  sheet(tower, [hx - x0, deckY - bt + 0.03, 0.004], [(x0 + hx) / 2, (bt + deckY) / 2 + 0.01, hz + 0.02], clear, edge);
  sheet(tower, [0.004, deckY - bt + 0.03, hz - z0], [hx + 0.02, (bt + deckY) / 2 + 0.01, (z0 + hz) / 2], clear, edge);
  rivets(tower, [...line([hx, bt + 0.02, hz + 0.024], [hx, deckY - 0.02, hz + 0.024], 6), ...line([x0, bt + 0.02, hz + 0.024], [x0, deckY - 0.02, hz + 0.024], 5)], 'z', steel);
  // Inside: feeder gearbox plate, Krakens, controllers, battery and wiring.
  const ix = tx + 0.115;
  plate(tower, [[tx - 0.09, bt - 0.02], [hx - 0.03, bt - 0.02], [hx - 0.03, deckY - 0.04], [tx + 0.03, deckY - 0.03], [tx - 0.09, bt + 0.08]], 0.006, black, hz - 0.035, [[tx + 0.02, bt + 0.05, 0.022], [ix, bt + 0.09, 0.018]]);
  hw.kraken(tower, ix, bt + 0.05, hz - 0.075); hw.kraken(tower, ix, bt + 0.125, hz - 0.075); hw.kraken(tower, tx - 0.12, bt + 0.12, z0 + 0.05);
  hw.drive(tower, [ix, bt + 0.125], [tx + 0.03, deckY - 0.055], hz - 0.028, 0.013, 0.02);
  controller(tower, tx - 0.02, bt + 0.005, hz - 0.075); controller(tower, tx + 0.055, bt + 0.005, hz - 0.06, 0xff8a1e);
  hw.cable(tower, [[tx - 0.12, bt + 0.06, hz - 0.03], [tx - 0.04, bt + 0.02, hz - 0.02], [tx + 0.05, bt + 0.045, hz - 0.018], [hx - 0.04, bt + 0.12, hz - 0.03]], wires.red);
  hw.cable(tower, [[tx - 0.1, bt + 0.02, hz - 0.02], [tx - 0.02, bt + 0.05, hz - 0.016], [tx + 0.03, bt + 0.13, hz - 0.02], [tx + 0.06, deckY - 0.04, hz - 0.04]], wires.yellow, 0.0025);
  hw.cable(tower, [[tx - 0.1, bt + 0.024, hz - 0.024], [tx, bt + 0.06, hz - 0.018], [tx + 0.04, bt + 0.13, hz - 0.024], [tx + 0.05, deckY - 0.04, hz - 0.05]], wires.green, 0.0025);
  // Two green lift stacks on fore-and-aft shafts, belted, in thin silver truss plates.
  const greens = [bt + 0.02, deckY - 0.065].map((y, i) => {
    const g = new THREE.Group(); g.position.set(tx, y, hz - 0.035 - i * 0.004); g.rotation.y = Math.PI / 2; tower.add(g);
    const r = wheelRow(g, 0, 0, [-0.028, -0.014, 0, 0.014, 0.028], 0.03, 0.0128, green, black, 0.24); r.name = 'kepler-lift'; return r;
  });
  for (const x of [tx - 0.075, tx + 0.075]) { const g = new THREE.Group(); g.position.set(x, 0, 0); g.rotation.y = -Math.PI / 2; tower.add(g); webPlate(g, [[z0 + 0.1, bt - 0.01], [hz - 0.012, bt - 0.01], [hz - 0.012, deckY - 0.04], [hz - 0.06, deckY - 0.035], [z0 + 0.12, bt + 0.05]], [hz - 0.04, bt + 0.09], alu, 0, { t: 0.004, ring: 0.25, web: 0.09, maxEdge: 0.06 }); }
  // Black deck round the bearing under clear side shields.
  const deck: P2[] = [[x0, z0], [hx, z0], [hx, hz], [x0, hz]], bore = Array.from({ length: 32 }, (_, i) => [tx + Math.cos(-i * Math.PI / 16) * 0.112, tz + Math.sin(-i * Math.PI / 16) * 0.112] as P2);
  const lid = pocketPlate(tower, deck, [bore], black, 0, 0.005); lid.rotation.x = Math.PI / 2; lid.position.y = deckY;
  for (const [sz, at] of [[[hx - x0, 0.045, 0.004], [(x0 + hx) / 2, deckY + 0.022, hz + 0.02]], [[0.004, 0.045, hz - z0], [hx + 0.02, deckY + 0.022, (z0 + hz) / 2]]] as [P3, P3][]) sheet(tower, sz, at, clear, edge);
  const glow = new THREE.MeshBasicMaterial({ color: 0x2fb6ff, side: THREE.DoubleSide });
  const led = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.158, 0.014, 40, 1, true, -Math.PI / 4 - 1.25, 2.5), glow);
  led.name = 'kepler-blue-led-arc'; led.userData.noShadow = true; led.position.set(tx, deckY + 0.012, tz); tower.add(led);
  arcSheetUp(tower, tx, tz, 0.162, deckY - 0.002, 0.15, clear, -Math.PI / 4 - 1.25, 2.5);
  // Tall flat shield on the near wall beside the turret, its cut window visible only by the bright edge.
  const sx0 = x0 - 0.13, sx1 = tx - 0.02;
  sheet(tower, [sx1 - sx0, deckY + 0.13 - bt, 0.004], [(sx0 + sx1) / 2, (deckY + 0.13 + bt) / 2, hz + 0.026], clear, edge).name = 'kepler-turret-shield';
  sheet(tower, [0.004, 0.13, 0.11], [sx0, deckY + 0.065, hz - 0.03], clear, edge);
  outline(tower, [[sx0 + 0.045, deckY + 0.115], [sx1 - 0.02, deckY + 0.105], [sx1 - 0.03, deckY + 0.045], [sx0 + 0.13, deckY + 0.02]], hz + 0.0285, edge);

  // ── Hopper: clear walls on a silver sill; tall far wall with engraved triangles ──
  const upper = new THREE.Group(); upper.name = 'kepler-upper-hopper'; upper.userData.fuelStructure = true; k.visual.add(upper);
  box(upper, 2 * hx, top - bt, 0.005, clear, 0, (bt + top) / 2, -hz);
  bar(upper, [-hx, top, -hz], [hx, top, -hz], 0.018, clear);
  for (const x of [-hx, hx]) bar(upper, [x, bt, -hz], [x, top, -hz], 0.006, edge);
  bar(upper, [-hx, top + 0.004, -hz], [hx, top + 0.004, -hz], 0.005, edge);
  const wy0 = bt + (top - bt) * 0.5, wy1 = top - 0.03;
  for (const [a, b, up] of [[-0.29, -0.15, 1], [-0.17, 0.0, 0], [-0.01, 0.15, 1], [0.13, 0.28, 0]] as [number, number, number][])
    outline(upper, up ? [[a, wy1], [b, wy1], [b - 0.05, wy0], [a + 0.03, wy0]] : [[a + 0.05, wy1], [b - 0.05, wy1], [b, wy0], [a, wy0]], -hz + 0.004, edge, 0.0028);
  sheet(k.visual, [0.004, deckY - bt, z0 + hz], [hx, (bt + deckY) / 2, (z0 - hz) / 2], clear, edge);
  for (const z of [-hz, hz]) {
    bar(k.visual, [-hx, bt + 0.006, z], [z > 0 ? x0 : hx, bt + 0.006, z], 0.0254, tubeAlu);
    rivets(k.visual, line([-hx + 0.03, bt + 0.006, z + Math.sign(z) * 0.015], [x0 - 0.02, bt + 0.006, z + Math.sign(z) * 0.015], 7), 'z', steel);
  }
  print(k.visual, 'ORBIT  1690', { w: 0.17, h: 0.024, x: -L * 0.1, y: bt + 0.006, z: -hz - 0.0145, rotY: Math.PI, color: '#1d3f86', background: '#eef1f4' });
  for (const [x, z] of [[hx, -hz]] as P2[]) bar(k.visual, [x, bt - 0.03, z], [x, deckY, z], 0.0254, alu);

  // Rack gearboxes, from the CAD side elevation (#42): inboard .05-.27 m of the frame edge, .145 m above the bumper.
  const E = side * L / 2, inb = (d: number) => E - side * d;
  for (const sz of [-1, 1]) {
    const z = sz * (hz - 0.012), hub: P2 = [inb(0.135), bt + 0.02];
    const pts: P2[] = [[0.052, 0.026], [0.112, 0.114], [0.253, 0.145], [0.262, 0.086], [0.27, -0.03], [0.1, -0.03], [0.06, 0.0]].map(([d, y]) => [inb(d), bt + y] as P2);
    // Silver strips from the main nodes, as on the real plate, twice with spacers between.
    const N = (d: number, y: number): P2 => [inb(d), bt + y], node = N(0.187, 0.056), strips: [P2, P2][] = [...pts.map((q, i) => [q, pts[(i + 1) % pts.length]] as [P2, P2]), [hub, N(0.112, 0.112)], [node, N(0.112, 0.112)], [node, N(0.253, 0.142)], [node, N(0.264, 0.074)], [hub, node], [hub, N(0.05, 0.018)], [hub, N(0.16, -0.03)], [hub, N(0.115, -0.03)], [N(0.195, 0.04), N(0.262, 0.04)], [N(0.195, 0.04), N(0.2, -0.03)], [N(0.195, 0.04), N(0.25, -0.03)], [node, N(0.195, 0.04)]];
    for (const dz of [0, -sz * 0.034]) for (const [a, b] of strips) bar(k.visual, [...a, z + dz], [...b, z + dz], 0.0066, alu).name = 'kepler-spider-gusset';
    pocketPlate(k.visual, Array.from({ length: 48 }, (_, i) => [hub[0] + Math.cos(i * Math.PI / 24) * (i % 4 < 2 ? 0.043 : 0.035), hub[1] + Math.sin(i * Math.PI / 24) * (i % 4 < 2 ? 0.043 : 0.035)] as P2), Array.from({ length: 5 }, (_, i) => { const a = i * 1.2566, q = (r: number, d: number): P2 => [hub[0] + Math.cos(a + d) * r, hub[1] + Math.sin(a + d) * r]; return [q(0.014, -0.35), q(0.029, -0.42), q(0.029, 0.42), q(0.014, 0.35)]; }), steel, z - sz * 0.013, 0.007);
    hw.bearing(k.visual, ...hub, z + sz * 0.003, 0.013); hw.bearing(k.visual, ...N(0.195, 0.04), z + sz * 0.003, 0.0085); hw.bearing(k.visual, ...N(0.26, 0.04), z + sz * 0.003, 0.0085);
    pocketPlate(k.visual, [N(0.163, 0.118), N(0.251, 0.139), N(0.26, 0.077), N(0.186, 0.058)], [], mat(0xe9e8df, { rough: 0.65, metal: 0 }), z - sz * 0.006, 0.004);
    box(k.visual, 0.02, 0.084, 0.03, black, inb(0.273), bt + 0.104, z - sz * 0.018).rotation.z = side * 0.13;
    hw.kraken(k.visual, ...N(0.225, 0.0), z - sz * 0.078, 'z', sz);
    rivets(k.visual, [[0.112, 0.112], [0.18, 0.128], [0.253, 0.142], [0.187, 0.056], [0.262, 0.074]].map(([d, y]) => [...N(d, y), z + sz * 0.0045] as P3), 'z', black, 0.0045);
    // White funnel sheet inside, bent toward the tower on the near side (#9, #21), taped with dark tape.
    const sheetM = mat(0xe6e4dc, { rough: 0.8, metal: 0, opacity: 0.9 }), g = new THREE.Group(), zi = sz * (hz - 0.062); g.name = 'kepler-funnel-sheet'; g.userData.fuelNoContact = sz < 0; k.visual.add(g);
    if (sz < 0) { box(g, 0.24, 0.13, 0.003, sheetM, inb(0.2), bt + 0.075, zi); for (const [d, y] of [[0.12, 0.125], [0.2, 0.13], [0.29, 0.12]]) box(g, 0.03, 0.026, 0.004, seamM, inb(d), bt + y, zi).rotation.z = 0.2; }
    else { const a: P2 = [inb(0.12), zi], b: P2 = [x0 - 0.012, z0 + 0.03], w = Math.hypot(b[0] - a[0], b[1] - a[1]); g.position.set((a[0] + b[0]) / 2, bt, (a[1] + b[1]) / 2); g.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      pocketPlate(g, [[-w / 2, -0.03], [w / 2, -0.03], [w / 2, 0.13], [w * 0.36, 0.178], [w * 0.0, 0.178], [-w / 2, 0.1]], [], sheetM, 0, 0.003); for (let i = 0; i < 5; i++) box(g, w * 0.62, 0.008, 0.0045, seamM, w * 0.1, 0.01 + i * 0.024, 0).rotation.z = -0.12; }
  }
  // ── FUEL storage ──
  k.visual.userData.fuelKeepouts = [{ x: tx, z: tz, radius: 0.145, bottom: bt - 0.12, top: H + 3 },
    // Tower deck corners, and the wedge behind the funnel sheet.
    { x: x0 + 0.035, z: hz - 0.03, radius: 0.09, bottom: deckY - 0.02, top: deckY }, { x: -0.01, z: 0.27, radius: 0.145, flat: true, bottom: 0.03, top: deckY }, { x: x0 + 0.045, z: z0 - 0.035, radius: 0.09, bottom: deckY - 0.02, top: deckY },
    // The covered conveyor lane beside it: what lands on its cover rolls back off.
    ...[-0.255, -0.14, -0.03].flatMap(z => [x0 + 0.045, tx + 0.03].map(x => ({ x, z, radius: 0.09, flat: true, bottom: deckY - 0.02, top: x > tx ? H + 0.1 : deckY }))),
    // Nor does a ball ride along over the lane's outer half: it ended up wedged in mid-air over the hood.
    ...[-0.255, -0.14, -0.03].map(z => ({ x: tx + 0.03, z, radius: 0.09, bottom: H + 0.1, top: H + 3 }))];
  const inHopper = (x: number, z: number) => Math.hypot(x - tx, z - tz) > 0.23 && x < tx - 0.04; // short of the turret; a heap may stand over the inner half of the lane cover
  const fill = fillBlock(k.visual, { x: 0, y0: bt - 0.032, exactFloor: true, length: hx * 2, width: hz * 2 - .006, height: top - bt + 0.03, color: FUEL, capacity: c.hopperCapacity, allowAboveRim: true, heap: 0.2, keepouts: k.visual.userData.fuelKeepouts, inside: inHopper });
  // Floor: rollers across the robot in curved silver side plates, rising to the bumper at the intake end (#30, #65).
  const rollerY = bt - 0.052, laneX = tx, floor: THREE.Object3D[] = [], rows: P2[] = Array.from({ length: 7 }, (_, i) => [-L / 2 + 0.034 + i * 0.0475, rollerY + [0.034, 0.02, 0.01, 0.004, 0, 0, 0][i]]);
  // The last two stop at the tower and feed the lane.
  for (const x of [0.0235, 0.071]) floor.push(drum(k.visual, 0.0195, z0 + hz - 0.06, rubber, x, rollerY, (z0 - hz) / 2 + 0.005, { cap: black, shaft: steel }));
  for (const [x, y] of rows) floor.push(drum(k.visual, 0.0195, 2 * hz - 0.07, rubber, x * f, y, 0, { cap: black, shaft: steel }));
  // FUEL lies on the roller tops: the belts below carry it, so the fast little drums themselves don't drag it.
  for (const d of floor) d.userData.fuelNoContact = true;
  k.visual.getObjectByName('hopper-fuel-pile')!.userData.fuelFloor = (x: number) => rollerY + 0.0195 + 0.034 * THREE.MathUtils.clamp((-0.18 - x) / 0.13, 0, 1);
  for (const s of [-1, 1]) {
    const z = s * (hz - 0.024), top0 = rows.map(([x, y]) => [x * f, y + 0.012] as P2), low = [...rows].reverse().map(([x, y]) => [x * f, y - 0.03 - (x < -0.2 ? 0 : 0.012)] as P2);
    pocketPlate(k.visual, [...top0, [0.0, rollerY + 0.012], [0.0, rollerY - 0.04], ...low], rows.slice(0, 6).map(([x, y], i) => [[(x + 0.013) * f, y - 0.004], [(rows[i + 1][0] - 0.013) * f, rows[i + 1][1] - 0.004], [(x + 0.024) * f, y - 0.026]] as P2[]), alu, z, 0.005);
    for (const [x, y] of rows) hw.bearing(k.visual, x * f, y, z + s * 0.003, 0.0095);
    if (s < 0) for (let i = 0; i < 6; i++) hw.drive(k.visual, [rows[i][0] * f, rows[i][1]], [rows[i + 1][0] * f, rows[i + 1][1]], z - s * (0.01 + (i % 2) * 0.008), 0.0165, 0.007);
  }
  box(k.visual, 2 * hx, 0.005, 2 * hz, black, 0, rollerY - 0.045, 0);
  // Conveyor lane across the scoring end: long drums between silver angles, low and high rails, black faceted cover.
  const lane = new THREE.Group(); lane.name = 'kepler-conveyor-lane'; lane.userData.fuelStructure = true; k.visual.add(lane);
  const belt = new THREE.Group(); belt.name = 'kepler-lane-belt'; belt.userData.fuelNoContact = true; lane.add(belt);
  const l0 = -hz + 0.02, l1 = tz - 0.02, lz = (l0 + l1) / 2, ll = l1 - l0, laneDrums = [drum(lane, 0.016, z0 - l0 - 0.02, rubber, x0 + 0.012, deckY - 0.024, (l0 + z0) / 2, { cap: black }), drum(lane, 0.016, z0 - l0 - 0.02, rubber, laneX + 0.095, deckY - 0.024, (l0 + z0) / 2, { cap: black })];
  // #21 looks along it: a flat belt between silver rails under the FUEL, on a pulley at each end, and a powered upright
  // roller where the lane meets the tower.
  box(belt, 0.046, 0.004, ll, seamM, laneX, rollerY + 0.018, lz); box(belt, 0.046, 0.004, ll, seamM, laneX, rollerY - 0.018, lz);
  const pulleys = [l0, l1].map(z => { const p = drum(belt, 0.0175, 0.046, rubber, laneX, rollerY, z, { cap: black, shaft: steel }); p.rotation.y = Math.PI / 2; const g = new THREE.Group(); belt.add(g); g.add(p); return p; });
  const corner = new THREE.Group(); corner.name = 'kepler-corner-roller'; corner.position.set(x0 + 0.052, bt + 0.055, z0 - 0.01); lane.add(corner);
  cyl(corner, 0.027, 0.13, rubber, 0, 0, 0, 'y', 20); for (const y of [-0.04, 0.0, 0.04]) cyl(corner, 0.0285, 0.006, seamM, 0, y, 0, 'y', 20); cyl(corner, 0.006, 0.2, steel, 0, 0.01, 0, 'y', 8);
  for (const s of [-1, 1]) { bar(lane, [laneX + s * 0.034, rollerY + 0.004, l0], [laneX + s * 0.034, rollerY + 0.004, l1], 0.011, alu); bar(lane, [laneX + s * 0.085, rollerY + 0.0, l0], [laneX + s * 0.085, rollerY + 0.0, l1], 0.02, black); for (let i = 0; i < 5; i++) box(lane, 0.016, 0.0165, 0.003, rubber, laneX + s * 0.034, rollerY + 0.004, l0 + ll * (i + 0.5) / 5); }
  box(lane, 0.004, 0.13, z0 - l0, mat(0xe6e4dc, { rough: 0.8, metal: 0 }), laneX + 0.098, bt + 0.045, (l0 + z0) / 2);
  const slats = new THREE.Group(); slats.position.x = laneX + 0.104; slats.rotation.y = -Math.PI / 2; lane.add(slats);
  webPlate(slats, [[l0, bt - 0.03], [z0 - 0.02, bt - 0.03], [z0 - 0.02, bt + 0.055], [l0, bt + 0.055]], [(l0 + z0) / 2, bt + 0.012], alu, 0, { t: 0.004, ring: 0.3, web: 0.14, maxEdge: 0.08 });
  const cover = pocketPlate(lane, [[laneX - 0.115, deckY - 0.004], [laneX + 0.075, deckY - 0.004], [laneX + 0.075, deckY + 0.03], [laneX + 0.05, deckY + 0.046], [laneX - 0.055, deckY + 0.046], [laneX - 0.115, deckY + 0.014]], [], mat(0x15171a, { rough: 0.38, metal: 0.1 }), (l0 + z0) / 2 - 0.004, z0 - l0 - 0.02); cover.name = 'kepler-lane-cover'; cover.userData.fuelNoContact = true;
  for (const x of [x0 + 0.004, laneX + 0.1]) bar(lane, [x, bt - 0.03, l0 + 0.004], [x, deckY - 0.004, l0 + 0.004], 0.02, alu);
  hw.kraken(lane, laneX + 0.02, deckY - 0.05, l0 + 0.012, 'x', 1); hw.kraken(lane, laneX + 0.075, bt + 0.03, l0 + 0.03, 'y'); hw.kraken(lane, x0 - 0.03, bt + 0.06, z0 + 0.075, 'y');
  hw.drive(lane, [laneX, rollerY], [x0 + 0.012, deckY - 0.024], l0 - 0.004, 0.014, 0.01);

  // ── Scoring end: centre column in the bumper gap with Limelights, RSL and the climber ring; open electronics bays ──
  const nose = new THREE.Group(); nose.name = 'kepler-front-column'; k.visual.add(nose);
  const gz = -0.03, cxF = L / 2 - 0.012;
  for (const s of [-1, 1]) { bar(nose, [cxF, c.bumperBottom + 0.025, gz + s * 0.021], [cxF, H - 0.135, gz + s * 0.021], 0.0254, tubeAlu); rivets(nose, line([cxF + 0.013, bt - 0.02, gz + s * 0.021], [cxF + 0.013, H - 0.16, gz + s * 0.021], 9), 'x', black, 0.0042, 0.003); }
  box(nose, 0.004, 0.07, 0.075, alu, cxF + 0.0145, bt - 0.085, gz); rivets(nose, [-0.028, 0.028].flatMap(z => [-0.11, -0.06].map(y => [cxF + 0.0175, bt + y, gz + z] as P3)), 'x', steel);
  for (const y of [H - 0.128, H - 0.18]) { box(nose, 0.032, 0.044, 0.062, black, cxF + 0.004, y, gz); cyl(nose, 0.012, 0.01, rubber, cxF + 0.022, y, gz + 0.004, 'x', 18); cyl(nose, 0.0065, 0.012, steel, cxF + 0.0225, y, gz + 0.004, 'x', 14); box(nose, 0.002, 0.016, 0.004, green, cxF + 0.0208, y, gz + 0.022); }
  box(nose, 0.034, 0.04, 0.05, mat(0xe4e6e8, { rough: 0.6, metal: 0 }), cxF - 0.03, H - 0.15, gz);
  hw.cable(nose, [[cxF - 0.02, bt + 0.0, gz + 0.03], [cxF - 0.024, bt + 0.09, gz + 0.036], [cxF - 0.018, H - 0.17, gz + 0.028]], mat(0xff7a1c, { rough: 0.6, metal: 0 }), 0.0035);
  // Climber: pocketed silver arm and the wide oval ring (black band, bright lining).
  const ringG = new THREE.Group(); ringG.name = 'kepler-climber-ring'; ringG.position.set(cxF - 0.045, H - 0.052, gz - 0.02); ringG.rotation.y = Math.PI / 2 - 0.25; nose.add(ringG);
  const oval = (a: number, b: number) => Array.from({ length: 32 }, (_, i) => [Math.cos(i * Math.PI / 16) * a, Math.sin(i * Math.PI / 16) * b] as P2), rev = (p: P2[]) => [...p].reverse();
  pocketPlate(ringG, oval(0.054, 0.045), [rev(oval(0.049, 0.04))], black, 0, 0.056); pocketPlate(ringG, oval(0.049, 0.04), [rev(oval(0.045, 0.036))], alu, 0, 0.058); rivets(ringG, [0.5, 1.6, 2.7, 3.9, 5.2].map(a => [Math.cos(a) * 0.05, Math.sin(a) * 0.041, 0.029] as P3), 'z', steel, 0.003);
  const armG = new THREE.Group(); armG.position.set(cxF - 0.03, 0, gz - 0.02); armG.rotation.y = Math.PI / 2 - 0.25; nose.add(armG);
  pocketPlate(armG, [[-0.02, bt + 0.16], [0.02, bt + 0.16], [0.016, H - 0.092], [-0.016, H - 0.092]], [[[-0.013, bt + 0.17], [0.011, bt + 0.17], [-0.012, bt + 0.21]], [[0.013, bt + 0.18], [0.011, bt + 0.232], [-0.01, bt + 0.222]], [[-0.011, bt + 0.235], [0.009, bt + 0.245], [-0.01, H - 0.1]]], alu, 0, 0.006);
  hw.rsl(nose, cxF - 0.004, H - 0.17, gz - 0.056, 'x', 1);
  // Bay beside the column: battery under a pocketed strap, controllers, breakers, looms.
  battery(nose, L / 2 - 0.055, bt - 0.125, -0.18, Math.PI / 2); box(nose, 0.088, 0.004, 0.05, alu, L / 2 - 0.055, bt + 0.05, -0.18);
  for (const [y, z] of [[bt + 0.09, -0.15], [bt + 0.09, -0.235], [bt + 0.13, -0.19]]) { const g = new THREE.Group(); g.position.set(laneX + 0.118, y, z); g.rotation.z = -Math.PI / 2; nose.add(g); controller(g, 0, 0, 0, y > bt + 0.1 ? 0xff8a1e : 0x39ff6a); }
  for (let i = 0; i < 6; i++) hw.cable(nose, [[laneX + 0.115, bt + 0.12 - i * 0.012, -0.24 + i * 0.012], [L / 2 - 0.05, bt + 0.1 + i * 0.008, -0.2 + i * 0.018], [L / 2 - 0.045, bt + 0.07 + i * 0.012, -0.1], [laneX + 0.115, bt + 0.02 + i * 0.014, -0.06]], [wires.yellow, wires.green, wires.red, wires.black, wires.yellow, wires.red][i], i > 1 && i < 4 ? 0.0045 : 0.0026);

  // Split bumper: one band wrapped round the frame with the column's gap at the scoring end.
  const T = c.bumperThickness, bh = bt - c.bumperBottom, a = L / 2, b = W / 2, gap = 0.043, cr = 0.045, band = new THREE.Shape();
  const P = (x: number, z: number): [number, number] => [x, z];
  band.moveTo(...P(a, gz + gap)); band.lineTo(...P(a, b)); band.lineTo(...P(-a, b)); band.lineTo(...P(-a, -b)); band.lineTo(...P(a, -b)); band.lineTo(...P(a, gz - gap)); band.lineTo(...P(a + T, gz - gap));
  band.lineTo(...P(a + T, -b - T + cr)); band.quadraticCurveTo(a + T, -b - T, a + T - cr, -b - T); band.lineTo(...P(-a - T + cr, -b - T)); band.quadraticCurveTo(-a - T, -b - T, -a - T, -b - T + cr); band.lineTo(...P(-a - T, b + T - cr)); band.quadraticCurveTo(-a - T, b + T, -a - T + cr, b + T); band.lineTo(...P(a + T - cr, b + T)); band.quadraticCurveTo(a + T, b + T, a + T, b + T - cr); band.lineTo(...P(a + T, gz + gap)); band.closePath();
  const bev = 0.012, bg = new THREE.ExtrudeGeometry(band, { depth: bh - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.8, bevelOffset: -bev * 0.8, bevelSegments: 3, curveSegments: 6 }); bg.rotateX(Math.PI / 2);
  const bumper = new THREE.Mesh(bg, k.mats.bumper); bumper.name = 'kepler-split-bumper'; bumper.position.y = bt - bev; k.visual.add(bumper);
  for (const [x, z, ry, w] of [[0.02, b + T + 0.002, 0, 0.3], [-0.02, -b - T - 0.002, Math.PI, 0.3], [a + T + 0.002, (gz + gap + b) / 2 + 0.02, Math.PI / 2, 0.26], [-a - T - 0.002, 0, -Math.PI / 2, 0.3]]) { const n = bumperNumber(c.teamNumber, bh, w); n.position.set(x, (bt + c.bumperBottom) / 2, z); n.rotation.y = ry; k.visual.add(n); }

  // ── Head on the 8 in bearing ──
  const t = k.turret; t.position.set(tx, top - 0.05, tz);
  const head = new THREE.Group(); head.name = 'kepler-gear-shooter'; head.userData.fuelStructure = true; t.add(head);
  // FUEL rises on the bearing's axis, so the flywheel sits a ball's half width ahead of it and the canopy arches over the axis.
  head.position.x = 0.072;
  ring(t, 0.082, 0.11, 0.012, black, 0, -0.112, 0); ring(t, 0.092, 0.104, 0.014, steel, 0, -0.104, 0);
  const wallRing = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.106, 0.034, 36, 1, true), mat(0x17191c, { rough: 0.55 })); (wallRing.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; wallRing.position.y = -0.085; t.add(wallRing);
  const F: P2 = [0.035, -0.045], pz = 0.084, cream = mat(0xd8c9a0, { rough: 0.5, metal: 0.1 }), blueBlock = mat(0x2a55c8, { rough: 0.45, metal: 0.2 });
  for (const s of [-1, 1]) {
    const z = s * (pz - 0.012);
    // Short silver stand from the turret ring to the flywheel axle, blue bearing block on it (#42, #53).
    webPlate(head, [[-0.03, -0.1], [0.092, -0.1], [0.075, -0.045], [0.05, -0.024], [0.02, -0.024], [0.0, -0.05]], [F[0], F[1]], alu, z, { t: 0.005, ring: 0.36, web: 0.12, maxEdge: 0.05 });
    box(head, 0.03, 0.026, 0.012, blueBlock, F[0] - 0.002, F[1] + 0.004, z + s * 0.022); cyl(head, 0.0085, 0.016, steel, F[0], F[1], z + s * 0.024, 'z', 12);
    // Black printed motor cover hugging the flywheel, and a vertical printed roller guard.
    roundPlate(head, [[0.05, -0.095], [0.098, -0.09], [0.1, -0.05], [0.07, -0.012], [0.045, -0.018]], 0.014, 0.018, black, s * 0.058); rivets(head, [[0.062, -0.034, s * 0.068], [0.084, -0.058, s * 0.068]], 'z', steel, 0.0035);
    cyl(head, 0.013, 0.05, black, -0.045, -0.075, s * 0.093, 'y', 18); for (const y of [-0.054, -0.096]) cyl(head, 0.018, 0.005, black, -0.045, y, s * 0.093, 'y', 20);
  }
  const fly = new THREE.Group(); fly.name = 'kepler-flywheel'; fly.position.set(F[0], F[1], 0); fly.userData.flowSpinAxis = 'z'; fly.userData.fuelDrivenSurface = true; head.add(fly);
  arcSheet(fly, 0.036, 0.009, 0, Math.PI * 2, 0.088, rubber, 0, 30); arcSheet(fly, 0.032, 0.004, 0, Math.PI * 2, 0.092, alu, 0, 30); cyl(fly, 0.0075, 2 * pz + 0.03, steel, 0, 0, 0, 'z', 6); cyl(fly, 0.013, 0.094, alu, 0, 0, 0, 'z', 18);
  for (let i = 0; i < 3; i++) box(fly, 0.066, 0.008, 0.09, alu, 0, 0, 0).rotation.z = i * Math.PI / 3;
  pocketPlate(fly, Array.from({ length: 64 }, (_, i) => [Math.cos(i * Math.PI / 32) * (i % 2 ? 0.029 : 0.0262), Math.sin(i * Math.PI / 32) * (i % 2 ? 0.029 : 0.0262)] as P2), [], cream, 0.05, 0.008);
  const feeder = wheelRow(head, -0.168, -0.142, [-0.04, 0, 0.04], 0.022, 0.024, green, black, 2 * pz); feeder.name = 'kepler-upfeed';
  hw.kraken(head, 0.082, -0.066, -0.0, 'z', 1); hw.kraken(head, F[0] + 0.02, F[1] - 0.03, -pz - 0.044, 'z', 1);
  bar(head, [-0.07, -0.1, -0.115], [-0.078, 0.052, -0.115], 0.012, black); hw.camera(head, -0.08, 0.066, -0.115, 0, 0.9); bar(head, [-0.07, -0.1, -pz + 0.01], [-0.07, -0.1, -0.115], 0.012, black);
  for (let i = 0; i < 6; i++) hw.cable(head, [[0.06 + i * 0.004, -0.045, 0.074], [0.03, -0.072 - i * 0.004, 0.092 + i * 0.002], [-0.01 + i * 0.004, -0.085, 0.09], [-0.03 + i * 0.006, -0.118, 0.092]], [wires.blue, wires.red, wires.yellow, wires.black, wires.green, wires.red][i], 0.0027);
  hw.cable(head, [[-0.02, -0.096, 0.09], [-0.06, -0.075, 0.108], [-0.085, -0.085, 0.098], [-0.08, -0.12, 0.092]], mat(0x1d2c5e, { rough: 0.7, metal: 0 }), 0.0085);
  const core = wrapHead(head, 'kepler', {
    F, wheelR: 0.045, flywheel: fly, feeders: [feeder], stow: 2.62,
    // Canopy: long silver lattice arms from the flywheel axle to the lip, black vented cover, ribbed black racks (#42, #59).
    hood(g, R) {
      const tip: P2 = [R + 0.012, 0], Q = 0.7; // the canopy stops short of the throat behind the flywheel
      for (const s of [-1, 1]) {
        const z = s * pz;
        const p = (r: number, a: number): P2 => [Math.cos(a * Q) * r, Math.sin(a * Q) * r], n: P2[] = [[-0.004, -0.013], [R * 0.55, -0.016], [R + 0.018, -0.017], [R + 0.03, 0.006], p(R + 0.022, 0.32), p(R + 0.018, 0.66), p(R + 0.006, 0.98), p(R * 0.55, 1.05), [-0.012, 0.012]];
        n.forEach((q, i) => bar(g, [...q, z], [...n[(i + 1) % n.length], z], 0.0058, alu));
        const m1 = p(R * 0.52, 0.3), m2 = p(R * 0.8, 0.52), m3 = p(R * 0.82, 0.16);
        for (const [q, r] of [[n[0], m1], [m1, n[1]], [m1, m3], [m3, n[2]], [m3, n[4]], [m1, m2], [m2, n[4]], [m2, n[5]], [m2, n[6]], [m1, n[7]], [n[7], m2], [n[1], m3]] as [P2, P2][]) bar(g, [...q, z], [...r, z], 0.0045, alu);
        for (const q of [m1, m2, m3]) cyl(g, 0.0058, 0.006, alu, q[0], q[1], z, 'z', 12);
        cyl(g, 0.017, 0.006, alu, 0, 0, z, 'z', 20); hw.bearing(g, ...tip, z + s * 0.003, 0.012); hw.bearing(g, R + 0.012, 0.034, z + s * 0.003, 0.009);
        hw.drive(g, [0, 0], tip, z + s * 0.011, 0.0145, 0.01); if (s > 0) hw.drive(g, tip, [R + 0.012, 0.034], z + s * 0.021, 0.012, 0.008);
        // Ribbed hood rack.
        const teeth = Array.from({ length: 53 }, (_, i) => p(R + (i % 2 ? 0.0165 : 0.0115), -0.06 + i * 1.12 / 52)), back = Array.from({ length: 14 }, (_, i) => p(R + 0.002, 1.06 - i * 1.12 / 13));
        pocketPlate(g, [...teeth, ...back], [], black, s * 0.062, 0.016);
      }
      // Vented black cover: rim strips, spokes and a solid boss.
      for (const z of [-0.05, 0.05]) arcSheet(g, R + 0.003, 0.004, 0.1 * Q, 1.04 * Q, 0.01, black, z, 20);
      for (const [a0, a1] of [[0.08, 0.22], [0.94, 1.06]]) arcSheet(g, R + 0.003, 0.004, a0 * Q, a1 * Q, 0.108, black, 0, 5);
      arcSheet(g, R + 0.0035, 0.004, 0.4 * Q, 0.76 * Q, 0.046, black, 0, 8);
      for (const a of [0.45, 0.58, 0.71]) for (const s of [-1, 1]) arcSheet(g, R + 0.003, 0.004, (a - 0.022) * Q, (a + 0.022) * Q, 0.032, black, s * 0.036, 3);
      for (const z of [-0.02, 0, 0.02]) for (const [a0, a1] of [[0.2, 0.42], [0.74, 0.96]]) arcSheet(g, R + 0.003, 0.004, a0 * Q, a1 * Q, 0.006, black, z, 5);
      // Flat printed brow over the lip.
      box(g, 0.004, 0.05, 2 * pz - 0.01, black, R + 0.031, 0.012, 0);
    },
    lips(g, R) { const l = wheelRow(g, R + 0.012, 0, [-0.03, -0.018, -0.006, 0.006, 0.018, 0.03], 0.0215, 0.0112, green, black, 2 * pz, steel); l.name = 'kepler-hood-shaft'; const u = drum(g, 0.009, 2 * pz - 0.02, steel, R + 0.012, 0.034, 0, { cap: black }); return [l, u]; },
  });

  // ── Intake head on its two racks: box face .30 m out in CAD; .26 here so it matches the simulated reach better ──
  const it = rackIntake(k, { name: 'kepler', travel: 0.26, drop: 0.055 }), hd = it.head, iw = W * 0.86, X = it.x, slope = 0.2135;
  const eT = bt + 0.325, eB = bt + 0.112, foot = (d: number) => eB - d * slope; // d is negative inboard: the box foot climbs with the rack
  for (const s of [-1, 1]) {
    const z = s * iw / 2, zo = z + s * 0.004;
    roundPlate(hd, [[X(-0.118), bt + 0.128], [X(-0.004), bt + 0.114], [X(0.0), bt + 0.096], [X(-0.044), bt + 0.034], [X(-0.066), bt + 0.03], [X(-0.08), bt + 0.04]], 0.012, 0.008, alu, zo, [
      [[X(-0.099), bt + 0.114], [X(-0.02), bt + 0.103], [X(-0.03), bt + 0.082], [X(-0.09), bt + 0.09]], [[X(-0.085), bt + 0.079], [X(-0.037), bt + 0.073], [X(-0.053), bt + 0.05], [X(-0.073), bt + 0.052]]]);
    for (const [d, y] of [[-0.106, 0.117], [-0.059, 0.041], [-0.012, 0.104]] as P2[]) { hw.bearing(hd, X(d), bt + y, zo + s * 0.004, 0.0085); }
    rack(hd, [X(-0.075), bt + 0.058], [X(-0.415), bt + 0.058 + 0.34 * slope], z - s * 0.018, black, { depth: 0.05, t: 0.01 });
    box(hd, 0.022, 0.062, 0.022, black, X(-0.415), bt + 0.058 + 0.34 * slope, z - s * 0.018).rotation.z = -side * 0.21;
    // Clear side with a sloped foot, folded and riveted; bright cut edges.
    const zs = zo + s * 0.007, sideP: P2[] = [[X(-0.003), eB], [X(-0.003), eT], [X(-0.33), eT], [X(-0.33), foot(-0.33)]];
    pocketPlate(hd, sideP, [], clear, zs, 0.004); outline(hd, sideP, zs, edge, 0.0045);
    box(hd, 0.024, eT - eB - 0.05, 0.003, alu, X(-0.015), (eT + eB) / 2 + 0.005, zs + s * 0.0035); box(hd, 0.003, eT - eB - 0.05, 0.024, alu, X(0.0005), (eT + eB) / 2 + 0.005, zs - s * 0.012);
    for (const n of [0.009, 0.021]) rivets(hd, line([X(-n), eB + 0.04, zs + s * 0.0055], [X(-n), eT - 0.03, zs + s * 0.0055], 5), 'z', steel);
    rivets(hd, line([X(0.0025), eB + 0.04, zs - s * 0.014], [X(0.0025), eT - 0.03, zs - s * 0.014], 5), 'x', steel);
    rivets(hd, line([X(-0.05), foot(-0.05) + 0.014, zs + s * 0.003], [X(-0.31), foot(-0.31) + 0.014, zs + s * 0.003], 7), 'z', steel); rivets(hd, line([X(-0.03), eT - 0.008, zs + s * 0.003], [X(-0.31), eT - 0.008, zs + s * 0.003], 6), 'z', steel);
    hw.cable(hd, [[X(-0.02), eT - 0.012, z - s * 0.006], [X(-0.16), eT - 0.02, z - s * 0.006], [X(-0.32), eT - 0.012, z - s * 0.006]], mat(0x35b8e8, { rough: 0.5, metal: 0 }), 0.0016);
  }
  sheet(hd, [0.004, eT - eB, iw + 0.02], [X(-0.003), (eT + eB) / 2, 0], clear, edge);
  box(hd, 0.022, 0.05, iw, alu, X(-0.012), bt + 0.128, 0); rivets(hd, line([X(0.0), bt + 0.126, -iw * 0.44], [X(0.0), bt + 0.126, iw * 0.44], 8), 'x', black, 0.0055); rivets(hd, line([X(0.0), bt + 0.168, -iw * 0.4], [X(0.0), bt + 0.168, iw * 0.4], 10), 'x', steel, 0.0045);
  for (const z of [-0.18, 0, 0.18]) roundPlate(hd, [[X(-0.022), bt + 0.15], [X(-0.022), bt + 0.105], [X(-0.075), bt + 0.128], [X(-0.075), bt + 0.14]], 0.004, 0.005, black, z);
  const seam = mat(0x2b2f33, { rough: 0.7 });
  it.run(drum(hd, 0.026, iw - 0.02, rubber, X(-0.076), bt + 0.098, 0, { cap: black, shaft: steel, seams: 3, seam }));
  it.run(drum(hd, 0.024, iw - 0.02, rubber, X(-0.052), bt + 0.046, 0, { cap: black, shaft: steel, seams: 4, seam }), 1.2);
  hw.kraken(hd, X(-0.05), bt + 0.172, -iw / 2 + 0.06, 'z', -1);
  hw.dragChain(hd, [[X(-0.05), bt + 0.19, -iw * 0.4], [X(-0.12), bt + 0.2, -iw * 0.39], [X(-0.24), bt + 0.25, -iw * 0.385], [X(-0.33), bt + 0.27, -iw * 0.385], [X(-0.375), bt + 0.235, -iw * 0.39], [X(-0.372), bt + 0.19, -iw * 0.4]]);
  // Carpet arm: bent black plate pivoting on the frame, rubber wheel on the pivot, tube with black straps. Folds up in
  // front of the box when stowed [EST] and leads the racks down.
  const hook = pivot(k.visual, inb(0.04), bt + 0.008); hook.name = 'kepler-carpet-arm';
  for (const s of [-1, 1]) {
    const z = s * (iw / 2 + 0.031), A = (d: number, y: number): P2 => [side * d, y];
    roundPlate(hook, [A(-0.017, -0.012), A(-0.017, 0.014), A(0.07, 0.016), A(0.142, 0.016), A(0.168, -0.012), A(0.178, -0.108), A(0.172, -0.126), A(0.148, -0.126), A(0.142, -0.108), A(0.146, -0.04), A(0.13, -0.016), A(0.07, -0.014)], 0.012, 0.007, black, z);
    cyl(hook, 0.024, 0.016, rubber, 0, 0, z - s * 0.013, 'z', 26); cyl(hook, 0.018, 0.017, black, 0, 0, z - s * 0.013, 'z', 20); cyl(hook, 0.0095, 0.005, mat(0xa58748, { metal: 0.7, rough: 0.35 }), 0, 0, z + s * 0.004, 'z', 16);
    roundPlate(hook, [A(0.142, -0.13), A(0.18, -0.13), A(0.18, -0.098), A(0.142, -0.098)], 0.006, 0.004, alu, z + s * 0.005); rivets(hook, [[side * 0.16, -0.106, z + s * 0.008], [side * 0.16, -0.121, z + s * 0.008]], 'z', black);
  }
  cyl(hook, 0.0095, iw + 0.06, alu, side * 0.16, -0.114, 0, 'z', 16); for (const z of [-0.16, 0, 0.16]) cyl(hook, 0.0125, 0.026, rubber, side * 0.16, -0.114, z, 'z', 16);
  const kicker = drum(k.visual, 0.0165, 2 * hz - 0.075, rubber, inb(0.012), bt - 0.012, 0, { cap: alu, shaft: steel }); kicker.name = 'kepler-friction-kicker';

  const deploy = { v: 0 }, pile = hopperStow({ x: 0, y0: bt + 0.02, length: L * 0.88, width: W * 0.88, height: deckY - bt, r: FUEL_R }), laneY = rollerY + 0.02 + FUEL_R;
  return {
    replaces: ['bumpers', 'chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [cxF - 0.03, bt + 0.06, gz],
    // The floor drives FUEL as far as the lane's belt, which takes it sideways to the tower.
    shootIntake: { kind: 'retract', after: 2.6, time: 1.6 }, // pushes what lies on the intake onto the roller floor [EST]
    mech: { belts: [{ x: [laneX - 0.075, hx], z: [-hz, tz], v: [0, 3.2] }, { x: [-L, -0.04], z: [-hz, hz], v: [2.5, 0] }, { x: [-L, laneX - 0.075], z: [-hz, hz], v: [4, 0] }], rollers: [...floor.map(node => ({ node, axis: 'z' as const, radius: 0.0195, length: 2 * hz - 0.07, run: 'feed' as const })), { node: lane, at: [laneX + 0.05, rollerY, 0] as [number, number, number], axis: 'z' as const, radius: 0.018, length: ll, run: 'feed' as const }] },
    flow: {
      intake: it.intake,
      stow: () => { const p = pile.stow(); if (!inHopper(p.x, p.z)) p.x = Math.min(p.x, x0 - 0.08, tx - 0.24); return p; },
      // The floor rollers bring FUEL forward into the lane, the lane carries it sideways to the tower, the green wheels lift it.
      // In through the lane's open side, short of the corner roller, so none is drawn across the tower's corner.
      feed: () => [new THREE.Vector3(x0 - 0.07, laneY, -0.14), new THREE.Vector3(laneX, laneY, -0.11), new THREE.Vector3(laneX, laneY, tz - 0.07), new THREE.Vector3(tx, laneY + 0.02, tz - 0.012), new THREE.Vector3(tx, laneY + 0.07, tz), ...core.throat().map(p => flowAt(k, head, p.x, p.y, p.z))],
    },
    update(s) {
      db.update(s); pile.setFill(s.fill); const v = latchDeploy(deploy, s); it.update(s, v); hd.position.x -= side * 0.036 * (1 - v); hook.rotation.z = side * 2.1 * (1 - Math.min(1, v * 2.2)); fill.set(s.fill); core.update(s);
      const rate = s.enabled && (s.intaking || s.aiming || s.firing > 0) ? 22 : 0;
      for (const w of [...floor, ...laneDrums, kicker]) spin(w, -rate, s.dt);
      for (const w of greens) spin(w, rate, s.dt);
      for (const w of pulleys) w.rotation.z -= rate * s.dt; corner.rotation.y -= rate * s.dt;
    },
  };
});

/** Upright curved clear sheet round a vertical axis (the turret shield). */
function arcSheetUp(parent: THREE.Object3D, x: number, z: number, r: number, y0: number, h: number, m: THREE.Material, start: number, length: number): void {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28, 1, true, start, length), m); mesh.position.set(x, y0 + h / 2, z); parent.add(mesh);
}
