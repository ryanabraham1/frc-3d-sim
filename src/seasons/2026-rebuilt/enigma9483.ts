import * as THREE from 'three';
import { approach, bar, battery, box, controller, drivebase, fillBlock, flowAt, hopperStow, mat, registerRobotModel, spin, tubeMat, type ModelKit } from '@engine/robot/models';
import { FUEL, FUEL_R, latchDeploy } from './rebuiltParts';
import { arcSheet, cyl, drum, hardware, line, print, rackIntake, ring, rivets, roundPlate, wheelRow, wrapHead, type P2, type P3 } from './photoParts';
import { pocketPlate, webPlate } from './teamShooterDetail';

// ── 9483 Overcharge ENIGMA. Verification checklist (CLAUDE.md "Never model a robot from a guess").
//    Sources: the reveal VIDEO in Chief Delphi "Team 9483 Presents: Enigma" (youtu.be/tOYFbRIJ8CA: from the fixed end at 0-3 s,
//    from above with the intake to the left at 9-12 s), and its studio photo (refs/9483-2026/cd0, brightened).
//    - Archetype: TURRET over a grip-taped spindexer, three Kraken X60s (reveal thread). TALL, over the BUMP.
//    - TURRET IN THE FRONT-LEFT CORNER: the end away from the intake, robot's left. About a quarter of the frame in from both
//      edges (+-3 in, read off the video). Its feed column stands under it with two big spoked feed pulleys on the inner side.
//    - Intake end: back. Big silver tube over a black drum between silver end caps, on curved clear racks that run out of
//      silver bolted plates on the frame.
//    - Walls: dark SMOKED polycarbonate all round, FUEL shows through them. Full height everywhere except a notch round the
//      turret corner, with a curved clear guard between turret and FUEL. No deck over the other half: FUEL fills it to the rim.
//    - Colours: black frame; intake end panel black with white 9483 and sponsors, silver riveted corner angles, silver
//      triangular gusset at the fixed corners, zip ties along the panel's top and foot (bumpers in alliance colour here).
//    - [EST]: spindexer size and centre, motor positions. Capacity 80 is the user's figure; the rate is counted from video.
registerRobotModel('enigma-9483', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide, hw = hardware(), { steel, rubber, wires } = hw;
  const xb = (x: number) => -side * x, silver = mat(0xb7bcc2, { metal: 0.7, rough: 0.34 }), gloss = mat(0x0d0e10, { metal: 0.1, rough: 0.22 }), smoke = mat(0x17120b, { opacity: 0.56, metal: 0.05, rough: 0.12 }), satin = mat(0x18191c, { metal: 0.3, rough: 0.5 });
  const clear = mat(0xcfcbe0, { opacity: 0.38, metal: 0, rough: 0.08 }), edge = mat(0xe3e1f2, { opacity: 0.8, metal: 0, rough: 0.15 }), hole = mat(0x26282b, { rough: 0.8 }), grip = mat(0x25272a, { metal: 0, rough: 1 });
  const db = drivebase(k, { tube: tubeMat(0x24262a), motorRing: 0x24272b });
  const hz = W / 2 - 0.022, mount = c.launcher.mounts?.[0] ?? { forward: L * 0.25, side: W * 0.25 }, tx = mount.forward, tz = -mount.side, wallTop = H - 0.185, fullTop = H - 0.03, deckY = H - 0.215, midX = xb(-0.02), endX = xb(L / 2 - 0.012);

  // ── Fixed end: smoked walls (low only round the turret corner), tall black strip with silver bolts, silver gussets ──
  for (const s of [-1, 1]) {
    const z = s * hz, top = s < 0 ? wallTop : fullTop, railY = s < 0 ? deckY - 0.014 : fullTop - 0.02;
    pocketPlate(k.visual, [[midX, bt - 0.01], [endX, bt - 0.01], [endX, top], [midX, top]], [], smoke, z, 0.004).userData.fuelStructure = true;
    roundPlate(k.visual, [[midX - xb(0.028), bt + 0.1], [midX + xb(0.026), bt + 0.1], [midX + xb(0.026), H - 0.05], [midX + xb(0.008), H - 0.012], [midX - xb(0.028), H - 0.012]], 0.012, 0.006, gloss, z + s * 0.006);
    for (const y of [bt + 0.16, bt + 0.32, H - 0.2]) rivets(k.visual, [[midX - xb(0.016), y, z + s * 0.011], [midX + xb(0.014), y, z + s * 0.011]], 'z', steel, 0.006, 0.006);
    pocketPlate(k.visual, [[endX, bt - 0.02], [endX - xb(0.075), bt - 0.02], [endX, bt + 0.1]], [], silver, z + s * 0.006, 0.004);
    rivets(k.visual, [...line([endX - xb(0.006), bt + 0.12, z + s * 0.003], [endX - xb(0.006), top - 0.015, z + s * 0.003], 13), ...line([midX + xb(0.05), top - 0.008, z + s * 0.003], [endX - xb(0.02), top - 0.008, z + s * 0.003], 5)], 'z', steel, 0.0032);
    // Inner uprights and the top rail; the left one carries the turret deck.
    for (const x of [endX - xb(0.014), xb(0.03)]) box(k.visual, 0.022, railY - bt + 0.03, 0.022, satin, x, (railY + bt - 0.03) / 2, s * (hz - 0.016));
    bar(k.visual, [xb(0.03), railY, s * (hz - 0.016)], [endX, railY, s * (hz - 0.016)], 0.022, satin);
    // Bolted silver frame plate the rack runs through.
    const hx = xb(-0.075), P = (x: number, y: number): P2 => [hx - xb(x), bt + y]; // +x toward the intake
    roundPlate(k.visual, [P(-0.062, -0.035), P(-0.05, 0.05), P(-0.045, 0.125), P(-0.035, 0.137), P(0.03, 0.137), P(0.045, 0.125), P(0.045, 0.05), P(0.072, -0.035)], 0.007, 0.006, silver, z + s * 0.018, [Array.from({ length: 16 }, (_, i) => P(-0.006 + Math.cos(i * Math.PI / 8) * 0.013, 0.028 + Math.sin(i * Math.PI / 8) * 0.013))]);
    rivets(k.visual, ([[-0.036, 0.122], [0.022, 0.122], [0.036, 0.095], [0.036, 0.06], [-0.038, 0.08], [-0.04, 0.03], [-0.046, -0.01], [0.05, -0.01], [0.03, 0.03], [-0.028, 0.012], [0.016, 0.012]] as P2[]).map(p => [...P(...p), z + s * 0.0225] as P3), 'z', steel, 0.0044);
    box(k.visual, 0.13, 0.03, 0.018, silver, hx, bt - 0.025, z + s * 0.008);
    // Pulley and belt behind the smoked side, two curved silver straps.
    const pulley = new THREE.Group(); pulley.position.set(xb(-0.09), bt + 0.21, 0); k.visual.add(pulley); arcSheet(pulley, 0.046, 0.01, 0, Math.PI * 2, 0.012, satin, s * (hz - 0.068), 30); for (let i = 0; i < 4; i++) box(pulley, 0.092, 0.008, 0.008, satin, 0, 0, s * (hz - 0.068)).rotation.z = i * Math.PI / 4; cyl(pulley, 0.013, 0.02, silver, 0, 0, s * (hz - 0.068));
    arcSheet(pulley, 0.036, 0.007, 4.1, 5.4, 0.006, silver, s * (hz - 0.06), 10); bar(k.visual, [xb(-0.09), bt + 0.21, s * (hz - 0.075)], [xb(-0.09), bt - 0.02, s * (hz - 0.075)], 0.014, satin);
    // Fixed smoked side behind the sliding one, so the wall stays closed when the extension is out.
    pocketPlate(k.visual, [[midX, bt + 0.13], [midX, H - 0.03], [xb(-L / 2 + 0.035), H - 0.03], [xb(-L / 2 + 0.035), bt + 0.2], [xb(-0.17), bt + 0.17]], [], smoke, s * (hz - 0.05), 0.004).userData.fuelStructure = true;
    for (const y of [bt + 0.3, H - 0.24]) { const g = new THREE.Group(); g.position.set(midX, y - 0.34, s * (hz - 0.045)); k.visual.add(g); arcSheet(g, 0.34, 0.012, side < 0 ? Math.PI * 0.58 : Math.PI * 0.32, side < 0 ? Math.PI * 0.68 : Math.PI * 0.42, 0.004, silver, 0, 10); box(k.visual, 0.02, 0.02, 0.05, satin, midX, y, s * (hz - 0.024)); }
  }
  // End wall, notched down beside the turret.
  const endWall = new THREE.Group(); endWall.position.x = endX; endWall.rotation.y = -Math.PI / 2; k.visual.add(endWall);
  const notch = tz + 0.195;
  pocketPlate(endWall, [[-hz + 0.01, bt + 0.01], [hz - 0.01, bt + 0.01], [hz - 0.01, fullTop], [notch + 0.03, fullTop], [notch, wallTop], [-hz + 0.01, wallTop]], [], smoke, 0, 0.004).userData.fuelStructure = true;
  for (const s of [-1, 1]) { const top = s < 0 ? wallTop : fullTop; box(k.visual, 0.003, top - bt - 0.02, 0.022, silver, endX + xb(0.003), (top + bt) / 2, s * (hz - 0.014)); rivets(k.visual, line([endX + xb(0.006), bt + 0.04, s * (hz - 0.014)], [endX + xb(0.006), top - 0.03, s * (hz - 0.014)], 10), 'x', steel, 0.004); }

  // ── Turret deck in the front-left corner, feed column and spindexer ──
  const deckR = 0.195, deck = new THREE.Group(); deck.name = 'enigma-turret-deck'; deck.rotation.x = Math.PI / 2; deck.position.y = deckY; k.visual.add(deck);
  const circle = Array.from({ length: 28 }, (_, i) => [tx + Math.cos(i * Math.PI / 14) * 0.098, tz + Math.sin(i * Math.PI / 14) * 0.098] as P2);
  // Square to the two walls, round toward the FUEL.
  pocketPlate(deck, [[tx - deckR, -hz + 0.006], [endX - xb(0.004), -hz + 0.006], [endX - xb(0.004), tz + deckR], ...Array.from({ length: 13 }, (_, i) => { const q = Math.PI / 2 * (1 + i / 12); return [tx + Math.cos(q) * deckR, tz + Math.sin(q) * deckR] as P2; })], [circle], satin, 0, 0.007);
  bar(k.visual, [endX - xb(0.014), deckY - 0.014, -hz + 0.016], [endX - xb(0.014), deckY - 0.014, tz + deckR - 0.012], 0.022, satin);
  box(k.visual, 0.022, deckY - bt + 0.03, 0.022, satin, endX - xb(0.014), (deckY + bt - 0.03) / 2, tz + deckR - 0.012);
  const guardM = mat(0x2a2318, { opacity: 0.4, metal: 0, rough: 0.1 }); guardM.side = THREE.DoubleSide;
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(deckR - 0.004, deckR - 0.004, 0.1, 18, 1, true, Math.PI * 1.5, Math.PI / 2), guardM); guard.name = 'enigma-turret-guard'; guard.position.set(tx, deckY + 0.05, tz); guard.userData.fuelStructure = true; k.visual.add(guard);
  const colM = mat(0x141518, { metal: 0.1, rough: 0.5 }); colM.side = THREE.DoubleSide;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.09, deckY - bt - 0.17, 30, 1, true), colM); col.name = 'enigma-feed-column'; col.position.set(tx, (deckY + bt + 0.17) / 2, tz); k.visual.add(col);
  ring(k.visual, 0.088, 0.1, 0.006, silver, tx, bt + 0.17, tz); ring(k.visual, 0.092, 0.112, 0.006, silver, tx, deckY - 0.02, tz);
  // Lower half of the column is open toward the spindexer; ribs carry it on the two walls.
  const half = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.17, 20, 1, true, Math.PI / 4, Math.PI), colM); half.position.set(tx, bt + 0.09, tz); k.visual.add(half);
  for (const y of [bt + 0.02, bt + 0.175]) { bar(k.visual, [tx + 0.085, y, tz], [endX, y, tz], 0.014, satin); bar(k.visual, [tx, y, tz - 0.085], [tx, y, -hz], 0.014, satin); }
  const lifts = [bt + 0.215, bt + 0.3].map(y => { const g = wheelRow(k.visual, tx + 0.082, y, [-0.028, 0, 0.028], 0.022, 0.02, rubber, satin, 0.12, steel); g.position.z = tz; return g; });
  hw.kraken(k.visual, tx + 0.125, bt + 0.215, tz + 0.075, 'z', -1); hw.drive(k.visual, [tx + 0.125, bt + 0.215], [tx + 0.082, bt + 0.215], tz + 0.036, 0.014, 0.012);
  // Pocketed feed plate on the column's inner side with the two big spoked pulleys the studio photo shows through the wall.
  const px = tx - 0.03, pz0 = tz + 0.102;
  pocketPlate(k.visual, [[px - 0.05, bt + 0.13], [px + 0.05, bt + 0.13], [px + 0.05, deckY - 0.004], [px - 0.05, deckY - 0.004]], [[[px - 0.034, bt + 0.24], [px + 0.034, bt + 0.24], [px, bt + 0.3]]], satin, pz0, 0.006);
  for (const y of [bt + 0.178, deckY - 0.06]) {
    ring(k.visual, 0.038, 0.047, 0.012, satin, px, y, pz0 + 0.012, 30).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) box(k.visual, 0.08, 0.008, 0.006, silver, px, y, pz0 + 0.012).rotation.z = i * Math.PI / 3;
    cyl(k.visual, 0.01, 0.026, steel, px, y, pz0 + 0.008);
  }
  for (const y of [bt + 0.15, deckY - 0.03]) bar(k.visual, [tx, y, tz + 0.09], [tx, y, pz0], 0.012, satin);
  const rx = xb(-0.055), rz = 0.05, R = 0.225, rotorY = bt + 0.0, rotor = new THREE.Group(); rotor.name = 'enigma-spindexer'; rotor.position.set(rx, rotorY, rz); k.visual.add(rotor);
  cyl(rotor, R, 0.01, grip, 0, 0, 0, 'y', 48); ring(rotor, R - 0.012, R, 0.004, silver, 0, 0.005, 0, 56);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.1, 28), grip); cone.position.y = 0.055; rotor.add(cone); cyl(rotor, 0.012, 0.012, steel, 0, 0.1, 0, 'y', 6);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; const rib = box(rotor, 0.12, 0.012, 0.012, rubber, Math.cos(a) * 0.15, 0.01, -Math.sin(a) * 0.15); rib.rotation.y = a; rivets(rotor, [[Math.cos(a) * 0.11, 0.018, -Math.sin(a) * 0.11], [Math.cos(a) * 0.2, 0.018, -Math.sin(a) * 0.2]], 'y', steel, 0.0045); }
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.008, R + 0.008, 0.03, 48, 1, true), colM); bowl.position.set(rx, rotorY - 0.005, rz); k.visual.add(bowl); ring(k.visual, R + 0.004, R + 0.014, 0.004, silver, rx, rotorY + 0.006, rz, 56);
  for (const s of [-1, 1]) box(k.visual, L - 0.05, 0.02, 0.03, satin, 0, bt - 0.018, s * 0.29);
  hw.kraken(k.visual, rx, bt - 0.07, rz, 'y'); battery(k.visual, xb(0.23), bt - 0.09, -0.13); controller(k.visual, xb(0.25), bt - 0.03, 0.12, 0x39ff6a); box(k.visual, 0.05, bt - 0.03 - (c.bumperBottom + 0.03), 0.03, mat(0x191b1e), xb(0.25), (bt - 0.03 + c.bumperBottom + 0.03) / 2, 0.12);

  // ── Turret head: tall hood sectors, wrap-over path, camera ──
  const t = k.turret; t.position.set(tx, deckY + 0.012, tz);
  ring(t, 0.1, 0.128, 0.012, satin, 0, 0, 0, 48); ring(t, 0.094, 0.104, 0.018, silver, 0, 0, 0, 48);
  const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.007, 0.011, 0.005), satin, 72), d = new THREE.Object3D(); for (let i = 0; i < 72; i++) { const a = i / 36 * Math.PI; d.position.set(Math.cos(a) * 0.13, 0.006, -Math.sin(a) * 0.13); d.rotation.y = a; d.updateMatrix(); teeth.setMatrixAt(i, d.matrix); } t.add(teeth);
  const head = new THREE.Group(); head.name = 'enigma-turret-head'; t.add(head);
  // FUEL rises on the turret's axis, so the flywheel sits a ball's half width ahead of it and the hood arches over the axis.
  head.position.x = 0.078;
  const F: P2 = [0.03, 0.012], pz = 0.084;
  const sector = (r: number, a0: number, a1: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [F[0] + Math.cos(a) * r, F[1] + Math.sin(a) * r] as P2; });
  for (const s of [-1, 1]) {
    const z = s * pz;
    webPlate(head, [...sector(0.176, 1.25, 3.3, 9), [-0.1, 0.004], [0.07, 0.004], [0.075, 0.03], [0.055, 0.06]], [F[0], F[1] + 0.03], silver, z, { t: 0.005, ring: 0.17, web: 0.1, maxEdge: 0.06 }).name = 'enigma-hood-sector';
    pocketPlate(head, [...sector(0.18, 1.5, 3.2, 12), ...sector(0.157, 1.5, 3.2, 12).reverse()], [], satin, z + s * 0.006, 0.004);
    rivets(head, sector(0.168, 1.6, 3.1, 7).map(p => [p[0], p[1], z + s * 0.01] as P3), 'z', steel, 0.0045);
    hw.bearing(head, F[0], F[1] + 0.0, z + s * 0.005, 0.017); hw.bearing(head, -0.11, 0.07, z + s * 0.005, 0.012); hw.drive(head, [-0.11, 0.07], [F[0], F[1]], z + s * 0.014, 0.018, 0.014);
    box(head, 0.17, 0.014, 0.012, silver, -0.012, 0.014, z + s * 0.009);
  }
  for (const [x, y] of [[0.07, 0.02], [0.055, 0.05]] as P2[]) cyl(head, 0.006, 2 * pz, silver, x, y, 0, 'z', 10);
  const fly = wheelRow(head, F[0], F[1], [-0.036, 0, 0.036], 0.048, 0.032, rubber, silver, 2 * pz + 0.03, steel); fly.name = 'enigma-flywheel';
  hw.kraken(head, -0.045, 0.045, pz + 0.045, 'z', -1); hw.kraken(head, -0.045, 0.045, -pz - 0.045, 'z', 1); hw.kraken(head, 0.035, 0.04, -pz - 0.045, 'z', 1);
  // Camera on its stalk over the head (video, 11 s).
  bar(head, [0.02, 0.02, pz + 0.018], [0.02, 0.15, pz + 0.018], 0.01, satin); hw.camera(head, 0.026, 0.165, pz + 0.018, 0, 0.7); box(head, 0.03, 0.05, 0.012, silver, 0.06, 0.03, pz + 0.03);
  hw.cable(head, [[-0.05, 0.05, pz + 0.078], [-0.1, 0.04, pz + 0.06], [-0.11, 0.012, pz + 0.03], [-0.095, -0.006, pz + 0.018]], wires.black, 0.0065); hw.cable(head, [[0.075, 0.03, pz + 0.05], [0.02, 0.012, pz + 0.06], [-0.07, 0.015, pz + 0.04]], wires.blue, 0.003);
  const core = wrapHead(head, 'enigma', { F, wheelR: 0.048, flywheel: fly, stow: 2.35, exitX: 0.08,
    hood(g, r) {
      arcSheet(g, r - 0.004, 0.004, 0.02, 0.72, 2 * pz - 0.028, satin, 0, 20);
      for (const s of [-1, 1]) { arcSheet(g, r - 0.014, 0.014, 0.0, 0.75, 0.004, silver, s * (pz - 0.01), 18); for (const a of [0.1, 0.66]) bar(g, [0, 0, s * (pz - 0.01)], [Math.cos(a) * (r - 0.008), Math.sin(a) * (r - 0.008), s * (pz - 0.01)], 0.009, silver); }
      cyl(g, 0.006, 2 * pz - 0.02, steel, r + 0.002, 0.004, 0, 'z', 10);
    } });

  // ── Extension: black end panel, smoked sides, silver corner angles, zip ties ──
  const it = rackIntake(k, { name: 'enigma', travel: 0.24, drop: 0.05, extHeight: H - bt - 0.2, extWidth: 2 * (hz - 0.064) }), hd = it.head, X = it.x, ez = hz - 0.032, foot = bt + 0.19, eT = H - 0.022, inner = 0.31;
  for (const s of [-1, 1]) {
    const z = s * ez;
    pocketPlate(hd, [[X(-0.004), foot - 0.012], [X(-0.004), eT], [X(-inner), eT + 0.006], [X(-inner), foot + 0.05], [X(-inner + 0.06), foot - 0.0]], [], smoke, z, 0.004).userData.fuelStructure = true;
    // Folded corner angle: slotted holes and bolts on both legs.
    box(hd, 0.026, eT - foot - 0.036, 0.003, silver, X(-0.016), (eT + foot) / 2, z + s * 0.0035); box(hd, 0.003, eT - foot - 0.036, 0.026, silver, X(0.0005), (eT + foot) / 2, z - s * 0.012);
    const ys = line([0, foot + 0.035, 0], [0, eT - 0.035, 0], 11).map(p => p[1]);
    rivets(hd, ys.filter((_, i) => i % 2 === 0).map(y => [X(-0.016), y, z + s * 0.006] as P3), 'z', steel, 0.0058); rivets(hd, ys.filter((_, i) => i % 2).map(y => [X(-0.016), y, z + s * 0.0053] as P3), 'z', hole, 0.0035, 0.001);
    rivets(hd, ys.filter((_, i) => i % 2 === 0).map(y => [X(0.003), y, z - s * 0.013] as P3), 'x', steel, 0.0058); rivets(hd, ys.filter((_, i) => i % 2).map(y => [X(0.0023), y, z - s * 0.013] as P3), 'x', hole, 0.0035, 0.001);
    rivets(hd, line([X(-0.06), eT - 0.03, z + s * 0.003], [X(-0.06), foot + 0.03, z + s * 0.003], 6), 'z', satin, 0.004);
    // Bracket between the panel's foot tube and the lower tube.
    roundPlate(hd, [[X(-0.09), bt + 0.165], [X(-0.012), bt + 0.178], [X(0.0), bt + 0.17], [X(0.0), bt + 0.1], [X(-0.012), bt + 0.092], [X(-0.03), bt + 0.1]], 0.008, 0.006, silver, z + s * 0.002, [[[X(-0.05), bt + 0.16], [X(-0.012), bt + 0.164], [X(-0.012), bt + 0.112], [X(-0.022), bt + 0.112]]]);
    pocketPlate(hd, [[X(-0.002), foot], [X(-0.002), bt + 0.06], [X(-0.1), bt + 0.09], [X(-0.12), foot]], [], clear, z - s * 0.003, 0.004);
    // Silver end cap for the lower tube and drum.
    roundPlate(hd, [[X(-0.052), bt + 0.066], [X(-0.012), bt + 0.066], [X(0.012), bt + 0.052], [X(0.0), bt - 0.005], [X(-0.024), bt - 0.018], [X(-0.06), bt + 0.0]], 0.014, 0.009, silver, z + s * 0.013);
    rivets(hd, [[X(-0.018), bt + 0.044, z + s * 0.019], [X(-0.022), bt - 0.0, z + s * 0.019], [X(-0.042), bt + 0.03, z + s * 0.019]], 'z', steel, 0.0075, 0.007);
    // Curved clear rack with teeth on its under edge.
    const n = 14, curve = (u: number, o: number): P2 => { const x = -0.02 - u * 0.36, y = 0.03 + u * 0.125 - (u - 0.5) ** 2 * 0.04 + 0.01; return [X(x), bt + y + o]; }, up = Array.from({ length: n + 1 }, (_, i) => curve(i / n, 0.027)), dn: P2[] = [];
    for (let i = 0; i <= 40; i++) { dn.push(curve(i / 40, -0.027)); if (i < 40) dn.push(curve((i + 0.5) / 40, -0.022)); }
    pocketPlate(hd, [...up, ...dn.reverse()], [], clear, z + s * 0.004, 0.011).name = 'enigma-curved-rack';
    for (let i = 0; i < n; i++) for (const o of [0.027, -0.013]) { const a = curve(i / n, o), b = curve((i + 1) / n, o); bar(hd, [a[0], a[1], z + s * 0.01], [b[0], b[1], z + s * 0.01], 0.003, edge).userData.noShadow = true; }
    rivets(hd, [0.1, 0.32, 0.55, 0.8].map(u => [...curve(u, 0.01), z + s * 0.01] as P3), 'z', steel, 0.0055);
    hw.bearing(hd, X(-0.075), bt + 0.14, z + s * 0.006, 0.013);
  }
  const ew = 2 * ez - 0.004, end = box(hd, 0.004, eT - foot, ew, gloss, X(-0.003), (eT + foot) / 2, 0); end.name = 'enigma-end-panel'; end.userData.fuelStructure = true;
  const ties = (y: number, n: number) => { for (let i = 0; i < n; i++) { const z = (i - (n - 1) / 2) * (ew - 0.1) / (n - 1); box(hd, 0.012, 0.018, 0.0035, satin, X(-0.002), y, z); box(hd, 0.007, 0.006, 0.006, satin, X(0.003), y - 0.004, z); } };
  ties(eT, 10); ties(foot - 0.008, 9);
  const rotY = side > 0 ? Math.PI / 2 : -Math.PI / 2, ph = eT - foot, txt = (s: string, u: number, v: number, w: number, h: number, style?: string) => print(hd, s, { w, h, x: X(0.0004), y: foot + v * ph, z: -side * u * ew, rotY, style });
  txt('9483', 0.02, 0.53, 0.3, 0.115, 'italic 900');
  txt('BOEING', -0.27, 0.83, 0.083, 0.02, 'italic 800'); txt('dijitalpark', -0.07, 0.845, 0.066, 0.017, '600'); txt('teknokent', -0.07, 0.808, 0.062, 0.017, '600');
  txt('FUTURE', 0.125, 0.862, 0.034, 0.011, '600'); txt('BRIGHT', 0.125, 0.832, 0.033, 0.011, '600'); txt('GROUP', 0.125, 0.802, 0.032, 0.011, '600'); txt('Rockwell', 0.31, 0.845, 0.055, 0.015, '700'); txt('Automation', 0.31, 0.812, 0.062, 0.015, '700');
  txt('KOSİ', -0.265, 0.2, 0.032, 0.013, '800'); txt('METAL', -0.265, 0.168, 0.042, 0.013, '800'); txt('RTX', -0.13, 0.185, 0.04, 0.02, '800'); txt('AXA SİGORTA', 0.05, 0.185, 0.082, 0.015, '600'); txt('WCP', 0.2, 0.185, 0.025, 0.011, '800'); txt('ART', 0.32, 0.2, 0.025, 0.012, '700'); txt('CNC', 0.32, 0.168, 0.026, 0.012, '700');
  const vinyl = mat(0xf1f3f6, { metal: 0, rough: 0.6 }), mark = (u: number, v: number, r: number, t: number, a = Math.PI * 2, seg = 20) => { const g = new THREE.Group(); g.position.set(X(0.0002), foot + v * ph, -side * u * ew); g.rotation.y = rotY; hd.add(g); arcSheet(g, r - t, t, 0, a, 0.0012, vinyl, 0, seg); return g; };
  mark(-0.375, 0.83, 0.009, 0.0018, 5.2); mark(-0.158, 0.845, 0.008, 0.002); mark(-0.158, 0.808, 0.008, 0.002); mark(0.065, 0.83, 0.011, 0.0018); mark(0.225, 0.83, 0.012, 0.005); mark(-0.185, 0.185, 0.01, 0.005); mark(0.2, 0.185, 0.0155, 0.0025); mark(0.28, 0.185, 0.0095, 0.002, 4.4);
  { const g = mark(-0.045, 0.185, 0.004, 0.0015); for (const [x, y, w, h] of [[0, 0.011, 0.024, 0.0016], [0, -0.011, 0.024, 0.0016], [0.0115, 0, 0.0016, 0.0235], [-0.0115, 0, 0.0016, 0.0235]]) box(g, w, h, 0.0012, vinyl, x, y, 0); const d2 = box(g, 0.0016, 0.028, 0.0012, vinyl); d2.rotation.z = -0.7; }
  // Panel's foot tube with the black fabric drum behind it; big silver tube over the lower drum.
  cyl(hd, 0.0095, ew, silver, X(-0.006), foot - 0.02, 0, 'z', 16);
  const weave = mat(0x2a2d31, { rough: 0.85 });
  it.run(drum(hd, 0.024, ew - 0.05, rubber, X(-0.04), bt + 0.145, 0, { cap: satin, shaft: steel, seams: 14, seam: weave }), -1);
  cyl(hd, 0.0235, ew + 0.012, silver, X(-0.012), bt + 0.04, 0, 'z', 24);
  it.run(drum(hd, 0.022, ew - 0.012, rubber, X(-0.03), bt - 0.006, 0, { cap: satin, shaft: steel, seams: 16, seam: weave }), 1.2);
  const mz = -side * (ez - 0.09); hw.kraken(hd, X(-0.085), bt + 0.125, mz, 'z', -side); box(hd, 0.012, 0.012, 0.03, mat(0x3fae3a, { rough: 0.5 }), X(-0.056), bt + 0.128, mz);
  [wires.red, wires.green, wires.blue, wires.yellow].forEach((m, i) => hw.cable(hd, [[X(-0.056), bt + 0.118 + i * 0.004, mz + side * 0.02], [X(-0.05 + i * 0.006), bt + 0.095 + i * 0.006, mz - side * 0.03], [X(-0.09), bt + 0.1 + i * 0.006, mz - side * 0.06], [X(-0.2), bt + 0.13 + i * 0.005, mz - side * 0.066]], m, 0.0028));

  // ── Load ──
  k.visual.userData.fuelKeepouts = [{ x: tx, z: tz, radius: 0.12, bottom: bt + 0.13, top: deckY },
    // Turret, its deck and guard: nothing rests on them.
    { x: tx, z: tz, radius: deckR, bottom: deckY - 0.01, top: H + 3 }, { x: tx + 0.09, z: tz - 0.09, radius: 0.1, bottom: deckY - 0.01, top: H + 3 },
    // Swerve modules in the fixed corners.
    ...[-1, 1].map(s => ({ x: xb(0.28), z: s * 0.22, radius: 0.1, flat: true, bottom: bt - 0.1, top: bt + 0.03 }))];
  const fill = fillBlock(k.visual, { x: 0, y0: bt + 0.01, length: L - 0.06, width: 2 * (hz - 0.064), height: H - bt - 0.05, color: FUEL, capacity: c.hopperCapacity, allowAboveRim: true, keepouts: k.visual.userData.fuelKeepouts,
    inside: (x, z) => Math.hypot(x - tx, z - tz) > deckR + 0.02 && !(x > tx && z < tz) });
  // Beside the plate FUEL lies on its flush rim and rolls in over it. [EST] hidden in the photo
  k.visual.getObjectByName('hopper-fuel-pile')!.userData.fuelFloor = (x: number, z: number) => Math.hypot(x - rx, z - rz) > R + 0.02 ? rotorY + 0.01 : rotorY + 0.005;
  const deploy = { v: 0 }, pile = hopperStow({ x: xb(-0.1), y0: bt + 0.02, length: L * 0.6, width: W * 0.8, height: H - bt - 0.1, r: FUEL_R });
  let rate = 0;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [endX - xb(0.03), wallTop + 0.01, -hz + 0.035],
    shootIntake: { kind: 'retract', after: 2, time: 3 }, // brings in what lies in the extension [EST]
    floorRotor: { node: rotor, radius: R, inward: 0.025, deck: 0.005 },
    flow: {
      intake: it.intake, stow: pile.stow,
      // The spindexer carries a ring of about 7 balls, so 14 a second takes 2 turns a second. It sweeps them round into the
      // column's open side; the lift wheels carry them up to the turret. [EST] hidden in the photo
      feed: () => {
        // `a` from the column toward the spindexer, `b` along its rim on the side FUEL arrives from.
        const d = Math.hypot(rx - tx, rz - tz), ux = (rx - tx) / d, uz = (rz - tz) / d, at = (a: number, b: number, y: number) => new THREE.Vector3(tx + a * ux + b * uz, y, tz + a * uz - b * ux);
        return [at(0.12, 0.08, rotorY + 0.012 + FUEL_R), at(0.085, 0.035, rotorY + 0.012 + FUEL_R), at(0.012, 0, rotorY + 0.03 + FUEL_R), at(0.012, 0, deckY - 0.08), ...core.throat().map(p => flowAt(k, head, p.x, p.y, p.z))];
      },
    },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill); it.update(s, latchDeploy(deploy, s));
      rate = approach(rate, !s.enabled ? 0 : s.firing > 0 ? 18 : -1.2, 9, s.dt); spin(rotor, rate, s.dt, 'y');
      for (const l of lifts) spin(l, s.firing > 0 ? side * 25 : 0, s.dt);
      core.update(s);
    },
  };
});
