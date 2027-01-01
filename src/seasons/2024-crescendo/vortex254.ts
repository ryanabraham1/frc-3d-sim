import * as THREE from 'three';
import { bar, box, drivebase, mat, pivot, pointIn, registerRobotModel, spin, tubeMat, underBumperEntry, wire, type ModelKit } from '@engine/robot/models';
import { hoodJoint, liftJoint } from '@engine/robot/scoringReadiness';
import { inch } from '@engine/units';
import { arcRib, beam, bearing, beltRun, BLACK, chainRun, cogBadge, cutPlate, disc, floorIntake, flywheels, gasStrut, gear, gripTube, harness, kraken, limelight, moduleCovers, NYLON, prepareParts, RUBBER, sideText, sign, STEEL, trussPlate, zigzag, type P2 } from './crescendoParts';

/**
 * 254 Cheesy Poofs VORTEX (2024).
 *
 * Sources: 254 2024 Technical Binder (media.team254.com 2024/10: subsystem renders p.10-16 and their text); TBA / binder
 * studio photo of the finished robot (gSrbgET); Chief Delphi topic 472576.
 *  - Archetype: 360 deg+ TURRET with a pitching quad-flywheel hood (binder: +10 to +50 deg) on a thin 10DP ring gear; NOTES
 *    roll around the turret in a smoked-polycarbonate feeder, so it aims while collecting.
 *  - Intake end: back, under the bumper: 2 in mecanum front roller, kicker + upper tube rollers, 3 in redirect roller.
 *  - AMP / TRAP: the "amplifier", a roller carriage on a 1x1 blue elevator standing on the INTAKE side plates (17 in travel),
 *    with a truss crossbar on the uprights and a curved smoked sheet carrying the NASA logo. It is NOT the climber and NOT on
 *    the turret (the previous model had both wrong). Hand-over (FRC-2024-Public moveNoteFromStage1IntoElevator, binder p.13, 15):
 *    the turret points at the intake (180 deg) with the hood at 15 deg, the carriage waits at the bottom, shooter stage 1 and the
 *    feeder run backwards, and the 3 in redirect roller turns the NOTE up into the carriage. Then the elevator goes to 16 in and the
 *    two upper rollers "redirect them down into the Amp / Trap", out over the intake end (kBlueAmpPose: 90 deg, that end to the wall).
 *    One stage (binder p.15, SVR walk-round D_-aiikeOH8): the carriage's long side plates keep hold of the uprights at full height.
 *    When not scored the NOTE goes back into the shooter the same way. [EST]: the 12 deg down angle and the roller spacing.
 *  - Climber: two blue 1x1 hook arms lying along the sides, raised by 15 lb gas springs and winched down by one Kraken on a
 *    hex jackshaft; hook plates with a long lead-in leg at the front ends.
 *  - Frame 27 x 27 in, 1/4 in blue side plates, printed triangular swerve covers (binder p.10).
 *  - Colours from the photo: black shooter, turret and rollers, blue uprights / arms / side plates, black sponsor corner panels
 *    (WCP, AMEX, Swerve Drive Specialties, J&J MedTech, Greg and Gloria Shean, fabworks). The binder CAD shows the turret's
 *    lower plates in blue; the photographed robot has them black, which is drawn here.
 *  - Capacity 1 NOTE (G409). [EST]: overall height 26 in (scaled off the photo; no published figure), plate outlines traced
 *    from the renders, turret centre 1 in ahead of the frame centre, actuator speeds.
 */
registerRobotModel('vortex-254', (k: ModelKit) => {
  prepareParts();
  const { frameLength: L, frameWidth: W, height: H, bumperTop: bt } = k.config;
  const side = k.groundSide, r = k.visual;
  const blue = mat(0x1a56d6, { metal: 0.55, rough: 0.35 }), blueTube = tubeMat(0x1a56d6);
  const smoke = mat(0x2a3330, { opacity: 0.42, metal: 0, rough: 0.12 }), panelM = mat(0x0b0c0d, { metal: 0.1, rough: 0.28 });
  const base = drivebase(k, { tube: blue, motorRing: 0x1a1b1e, crossRails: [-0.12, 0.16] });
  moduleCovers(k, NYLON, bt + 0.004, 0.01);
  const intake = floorIntake(k, { front: mat(0x84888d, { metal: 0, rough: 0.8 }), mecanum: true, plate: BLACK, width: W - 0.09 });

  // ── Feeder: smoked polycarbonate tray and circular wall around the turret, on black standoffs ──
  const tx = 0.026, floorY = bt + 0.012, deckY = bt + 0.078, R = 0.262, hz = W / 2 - 0.02;
  const tray = new THREE.Shape();
  tray.moveTo(-L / 2 + 0.13, -hz + 0.05); tray.lineTo(0.2, -hz + 0.05); tray.lineTo(L / 2 - 0.03, -0.17); tray.lineTo(L / 2 - 0.03, 0.17); tray.lineTo(0.2, hz - 0.05); tray.lineTo(-L / 2 + 0.13, hz - 0.05); tray.closePath();
  const trayGeo = new THREE.ExtrudeGeometry(tray, { depth: 0.003, bevelEnabled: false }); trayGeo.rotateX(-Math.PI / 2);
  const trayMesh = new THREE.Mesh(trayGeo, smoke); trayMesh.position.y = floorY; r.add(trayMesh);
  const wallGeo = new THREE.CylinderGeometry(R, R, 0.056, 40, 1, true, -Math.PI / 2 + 0.95 - 0.02, Math.PI * 2 - 1.9); // open toward the intake
  const wall = new THREE.Mesh(wallGeo, smoke); wall.position.set(tx, floorY + 0.031, 0); r.add(wall);
  for (let i = 0; i < 15; i++) { // standoffs + white velcro / cap screws round the wall
    const a = -2.2 + (i / 14) * 4.4, x = tx + Math.cos(a) * (R + 0.006), z = Math.sin(a) * (R + 0.006), s = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.07, 8), BLACK);
    s.position.set(x, floorY + 0.032, z); r.add(s);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.006, 6), STEEL); cap.position.set(x, floorY + 0.069, z); r.add(cap);
  }
  // Turret bearing plate on two blue 1.5 in tubes that stand on the frame rails; ring gear, drive Kraken.
  for (const s of [-1, 1]) beam(r, [-L / 2 + 0.05, bt - 0.03, s * 0.13], [L / 2 - 0.02, bt - 0.03, s * 0.13], 0.038, 0.038, blueTube);
  for (const s of [-1, 1]) for (const x of [tx - 0.11, tx + 0.11]) bar(r, [x, bt - 0.02, s * 0.13], [x, floorY, s * 0.13], 0.02, BLACK);
  const ringGear = gear(r, tx, 0, 0, 0.16, 72, 0.008, BLACK, 8); ringGear.rotation.x = Math.PI / 2; ringGear.position.y = floorY + 0.012;
  kraken(r, tx + 0.18, bt - 0.02, -0.06, 'y');
  for (const [x, z] of [[tx - 0.13, 0.2], [tx + 0.03, 0.2], [tx + 0.03, -0.2]] as const) { // stealth feed wheels round the ring
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.0254, 0.0254, 0.045, 18), RUBBER); w.position.set(x, floorY + 0.032, z); r.add(w);
  }
  // Electronics seen through the front of the deck.
  box(r, 0.12, 0.022, 0.13, mat(0xdfe2e5, { rough: 0.6 }), L / 2 - 0.085, bt + 0.0, 0.03); // battery strap plate / roboRIO
  box(r, 0.09, 0.018, 0.14, mat(0x16181b), L / 2 - 0.08, bt + 0.0, -0.14);
  for (let i = 0; i < 8; i++) box(r, 0.012, 0.008, 0.01, mat(0xd6362c), L / 2 - 0.08, bt + 0.012, -0.2 + i * 0.016);
  cutPlate(r, [[0, 0], [0.07, 0], [0.07, 0.03], [0, 0.03]], 0.13, mat(0xeceff1, { rough: 0.5 }), 0.05).position.set(L / 2 - 0.1, floorY + 0.003, 0.09);
  harness(r, [[L / 2 - 0.05, bt + 0.01, 0.1], [L / 2 - 0.03, bt + 0.03, 0.16], [0.16, bt + 0.02, hz - 0.04]], 0.005);

  // ── Turret: disc, fixed sector plates, pitching flywheel head ──
  const t = k.turret;
  t.position.set(tx, deckY, 0);
  // The plate stops behind the shooter: NOTES come up from the feeder there (binder p.13: open sector with the ramp).
  const rim = Math.PI - Math.acos(0.05 / 0.215), plateShape = new THREE.Shape(); plateShape.absarc(0, 0, 0.215, -rim, rim, false); plateShape.closePath();
  const plateGeo = new THREE.ExtrudeGeometry(plateShape, { depth: 0.007, bevelEnabled: false, curveSegments: 40 }); plateGeo.rotateX(-Math.PI / 2); plateGeo.translate(0, -0.0035, 0);
  t.add(new THREE.Mesh(plateGeo, BLACK));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.004, 6, 48, rim * 2), NYLON); lip.rotation.set(Math.PI / 2, 0, -rim); t.add(lip);
  for (let i = -3; i <= 3; i++) { const a = (i / 12) * Math.PI * 2, b = box(t, 0.09, 0.004, 0.007, NYLON, Math.cos(a) * 0.14, 0.0045, Math.sin(a) * 0.14); b.rotation.y = -a; }
  const logo = sign(t, '254', 0.15, 0.0068, 0.05, 0.07, 0.035, { font: 'italic 900 $px sans-serif' }); logo.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  const pv = 0.118, half = 0.185; // hood pivot height over the disc, plate half gap
  for (const s of [-1, 1]) {
    const z = s * half, o: P2[] = [[0.018, 0.003], [-0.165, 0.003], [-0.17, 0.04], [-0.14, pv + 0.105], [-0.118, pv + 0.105], [0.012, pv + 0.018], [0.02, pv]];
    trussPlate(t, o, [[[-0.16, 0.05], [0.01, pv - 0.012]], [[-0.075, 0.004], [-0.055, pv + 0.06]], [[-0.03, 0.004], [0.0, pv]]], { w: 0.0095, t: 0.0064, m: BLACK, z, bosses: [[0, pv, 0.017], [-0.13, pv + 0.098, 0.015], [-0.148, 0.022, 0.014]] });
    arcRib(t, 0, pv, 0.105, 0.008, Math.PI * 0.82, Math.PI * 1.45, 0.0066, BLACK, z);
    arcRib(t, 0, pv, 0.145, 0.008, Math.PI * 0.8, Math.PI * 1.2, 0.0066, BLACK, z);
    bearing(t, 0, pv, z + s * 0.005); bearing(t, -0.13, pv + 0.098, z + s * 0.005, 0.011);
    for (let i = 0; i < 7; i++) disc(t, -0.15 + i * 0.026, 0.012, z + s * 0.004, 0.0035, 0.006, STEEL, 6);
    box(t, 0.19, 0.008, 0.022, BLACK, -0.075, 0.006, z - s * 0.011); // foot angle bolted to the disc
  }
  for (const [x, y] of [[-0.155, 0.03], [0.008, 0.012], [-0.128, pv + 0.098]] as const) disc(t, x, y, 0, 0.0065, half * 2, BLACK, 10);
  // Hood drive on the rear: Kraken, big reduction gear, idler wheel and belt (outside the +z plate as in the photo).
  gear(t, -0.15, 0.052, half + 0.02, 0.03, 30, 0.008, mat(0x9b8a58, { metal: 0.6, rough: 0.4 }), 5);
  beltRun(t, [-0.15, 0.03], [-0.13, pv + 0.098], half + 0.032, 0.011, 0.022, 0.011);
  kraken(t, -0.145, 0.052, half - 0.05); kraken(t, -0.055, 0.045, -half + 0.05, 'z', -1);
  limelight(t, 0.155, 0.045, 0.03, 0.5);
  for (const s of [-1, 1]) beam(t, [0.03, 0.006, 0.03 + s * 0.035], [0.15, 0.04, 0.03 + s * 0.035], 0.012, 0.006, BLACK);

  // Pitching head, drawn with the launch direction along +x (the flywheel pairs sit directly above each other).
  const head = pivot(t, 0, pv); head.name = 'vortex-hood';
  const wx = 0.164, wy = [0.1, 0.215], feedAt: P2[] = [[0.075, 0.098], [0.035, 0.05]];
  for (const s of [-1, 1]) {
    const z = s * (half - 0.012);
    cutPlate(head, [[-0.034, 0.085], [0.07, 0.212], [0.142, 0.246], [0.186, 0.238], [0.194, 0.205], [0.1, 0.13], [0.06, 0.03], [0, -0.02], [-0.02, 0.0]], 0.0064, BLACK, z, [], [[0, 0, 0.008]]);
    // Solid cheek over the feed path down to the hinge, its pockets machined as nested rasters (gSrbgET).
    cutPlate(head, [[-0.03, 0.09], [0.07, 0.2], [0.1, 0.135], [0.095, 0.05], [0.1, -0.03], [0.05, -0.055], [-0.01, -0.03], [-0.034, 0.03]], 0.0074, BLACK, z, [], [[0, 0, 0.008]]);
    for (let i = 0; i < 6; i++) arcRib(head, 0.02, 0.02, 0.026 + i * 0.008, 0.0024, -1.1, 1.0, 0.0016, NYLON, z + s * 0.0044);
    trussPlate(head, [[0.06, 0.02], [0.1, 0.135], [0.19, 0.205], [0.206, 0.1], [0.236, 0.02], [0.19, -0.045], [0.1, -0.035]], [[[0.1, 0.13], [0.204, 0.105]], [[0.1, 0.13], [0.15, -0.035]], [[0.204, 0.1], [0.15, -0.035]], [[0.07, 0.03], [0.225, 0.02]]], { w: 0.0085, t: 0.0064, m: BLACK, z, bosses: [[wx, wy[0], 0.017], [wx, wy[1], 0.017], [0.15, 0.0, 0.016], [0.212, 0.0, 0.013], [0.11, -0.022, 0.013]] });
    for (const y of wy) bearing(head, wx, y, z + s * 0.005);
    for (const [x, y] of feedAt) bearing(head, x, y, z + s * 0.005, 0.012);
    for (const [x, y] of [[-0.02, 0.09], [0.07, 0.2], [0.142, 0.236], [0.18, 0.225]]) disc(head, x, y, z + s * 0.004, 0.0035, 0.006, STEEL, 6);
    // Machined raster ridges on the upper cheek, as in the photo.
    for (let i = 0; i < 9; i++) { const b = box(head, 0.105 - i * 0.004, 0.0026, 0.0018, NYLON, 0.012 + i * 0.0068, 0.137 - i * 0.0056, z + s * 0.0045); b.rotation.z = 0.835; }
  }
  // Curved back sheet and sector gear, both concentric with the hood pivot.
  const sheet = new THREE.Mesh(new THREE.CylinderGeometry(0.161, 0.161, (half - 0.02) * 2, 26, 1, true, Math.PI / 2 + 1.8, 1.15), BLACK.clone());
  (sheet.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; sheet.rotation.x = Math.PI / 2; head.add(sheet);
  for (const s of [-1, 1]) { arcRib(head, 0, 0, 0.158, 0.014, 1.6, 2.95, 0.006, BLACK, s * (half - 0.022)); for (let i = 0; i < 26; i++) { const a = 1.62 + i * 0.05; box(head, 0.006, 0.0035, 0.006, NYLON, Math.cos(a) * 0.167, Math.sin(a) * 0.167, s * (half - 0.022)).rotation.z = a; } }
  for (const [x, y] of [[-0.022, 0.088], [0.142, 0.238], [0.1, -0.03], [0.222, 0.012]] as const) disc(head, x, y, 0, 0.0065, (half - 0.012) * 2, BLACK, 10);
  const wheels = wy.map(y => flywheels(head, wx, y, { zs: [-0.095, 0.095], r: 0.045, w: 0.084, half: half + 0.006, tread: RUBBER, hub: BLACK, grooves: 3 }));
  const feed = feedAt.map(([x, y]) => gripTube(head, x, y, 0.0355, 0.27, RUBBER, { bands: [[-0.07, 0.006], [0.07, 0.006]] }));
  // Flywheel Krakens under the wheels, belts up both sides, feed belt and the spoked pulley.
  kraken(head, 0.15, 0.0, 0.085); kraken(head, 0.212, 0.002, 0.085); kraken(head, 0.15, 0.0, -0.085, 'z', -1);
  beltRun(head, [0.212, 0.002], [wx, wy[0]], half - 0.026, 0.011, 0.0165); beltRun(head, [0.15, 0], [wx, wy[1]], -half + 0.026, 0.011, 0.0165);
  beltRun(head, [0.02, 0.0], feedAt[1], half + 0.006, 0.01, 0.022, 0.01); beltRun(head, feedAt[1], feedAt[0], half + 0.018, 0.017, 0.017, 0.01);
  const spokes = gear(head, feedAt[0][0], feedAt[0][1], -half - 0.004, 0.047, 40, 0.007, BLACK, 4);
  harness(head, [[0.212, 0.03, 0.05], [0.2, 0.075, 0.09], [0.13, 0.07, half + 0.012], [0.05, 0.03, half + 0.016], [-0.02, -0.02, half + 0.014]], 0.0065);
  harness(head, [[0.15, 0.03, 0.05], [0.13, 0.06, 0.02], [0.15, 0.03, -0.05]], 0.004);

  // ── Amplifier: side plates of the intake, blue uprights, truss crossbar (fixed) and the roller carriage (lifts 17 in) ──
  const ax = side * (L / 2 - 0.02), uz = W / 2 - 0.018, topY = H - 0.055, fx = (d: number) => side * (L / 2 - d); // d = metres in from the intake end
  for (const s of [-1, 1]) {
    bar(r, [ax, bt - 0.06, s * uz], [ax, topY, s * uz], 0.0254, blue);
    trussPlate(r, [[fx(0), 0.05], [fx(0), bt + 0.29], [fx(0.025), bt + 0.29], [fx(0.2), bt + 0.01], [fx(0.25), 0.05]], [[[fx(0.004), bt + 0.14], [fx(0.11), bt + 0.14]], [[fx(0.004), bt + 0.0], [fx(0.105), bt + 0.14]], [[fx(0.004), bt + 0.21], [fx(0.07), bt + 0.21]], [[fx(0.004), bt + 0.0], [fx(0.2), bt + 0.0]]], { w: 0.01, t: 0.0064, m: BLACK, z: s * (uz - 0.017) });
    // Glossy sponsor panel over it.
    const zp = s * (W / 2 - 0.003), out = s * (W / 2 - 0.0002);
    cutPlate(r, [[fx(0.002), bt - 0.03], [fx(0.002), bt + 0.285], [fx(0.03), bt + 0.285], [fx(0.195), bt + 0.03], [fx(0.225), bt - 0.03]], 0.004, panelM, zp);
    cogBadge(r, 'WCP', fx(0.03), bt + 0.215, out, 0.018);
    sideText(r, 'AMEX', fx(0.043), bt + 0.175, out, 0.055, 0.02, { font: '900 $px sans-serif' });
    sideText(r, 'SWERVE DRIVE', fx(0.062), bt + 0.142, out, 0.066, 0.01); sideText(r, 'SPECIALTIES', fx(0.058), bt + 0.132, out, 0.056, 0.009);
    box(r, 0.013, 0.017, 0.0006, mat(0xffffff, { rough: 0.8 }), fx(0.02), bt + 0.137, out);
    sideText(r, 'J&J MedTech', fx(0.066), bt + 0.1, out, 0.1, 0.02, { font: '400 $px sans-serif' });
    sideText(r, 'Greg and Gloria Shean', fx(0.083), bt + 0.066, out, 0.13, 0.015); sideText(r, 'fabworks.', fx(0.135), bt + 0.032, out, 0.075, 0.017, { font: '800 $px sans-serif' });
    // Upright caps and lift belts.
    box(r, 0.04, 0.075, 0.034, BLACK, ax - side * 0.004, topY - 0.005, s * uz); box(r, 0.018, 0.02, 0.036, blue, ax, topY - 0.012, s * uz);
    beltRun(r, [fx(0.055), bt + 0.03], [fx(0.055), topY - 0.01], s * (uz - 0.004), 0.013, 0.013, 0.014);
    // Forward end brackets that carry the truss crossbar.
    cutPlate(r, [[fx(0.01), topY + 0.01], [fx(0.05), topY + 0.01], [fx(0.12), topY - 0.045], [fx(0.12), topY - 0.085], [fx(0.09), topY - 0.085], [fx(0.01), topY - 0.055]], 0.007, BLACK, s * (uz - 0.026), [], [[fx(0.06), topY - 0.028, 0.012], [fx(0.093), topY - 0.058, 0.009]]);
    bearing(r, fx(0.06), topY - 0.028, s * (uz - 0.021)); disc(r, fx(0.06), topY - 0.028, s * (uz - 0.036), 0.017, 0.014, NYLON);
  }
  const barZ = uz - 0.028, crossbar = new THREE.Group(); // truss plate facing the shooter
  crossbar.position.set(fx(0.112), topY - 0.066, 0); crossbar.rotation.y = Math.PI / 2; r.add(crossbar);
  trussPlate(crossbar, [[-barZ, -0.021], [barZ, -0.021], [barZ, 0.021], [-barZ, 0.021]], zigzag([-barZ, -0.018], [barZ, -0.018], [-barZ, 0.018], [barZ, 0.018], 18), { w: 0.007, t: 0.0064, m: BLACK });
  // The long printed belt guard on the far upright, reaching over the feeder.
  const guardZ = -(uz - 0.05);
  cutPlate(r, [[fx(0.09), topY - 0.1], [fx(0.275), topY - 0.035], [fx(0.283), topY + 0.0], [fx(0.09), topY - 0.045]], 0.026, NYLON, guardZ, [], [[fx(0.19), topY - 0.042, 0.011]]);
  disc(r, fx(0.19), topY - 0.042, guardZ, 0.009, 0.03, STEEL, 12);
  chainRun(r, [fx(0.105), topY - 0.09, guardZ + 0.004], [fx(0.17), bt + 0.03, guardZ + 0.004]);
  // Two braided lift cords from the guard's elevator end down to the redirect gearbox, black and white-flecked (gSrbgET).
  for (const q of [-1, 1]) wire(r, [[fx(0.098), topY - 0.075, guardZ + q * 0.011], [fx(0.13), (topY + bt) / 2, guardZ + q * 0.012], [fx(0.165), bt + 0.035, guardZ + q * 0.011]], q > 0 ? 0x17181b : 0x85888d, 0.0035); box(r, 0.03, 0.035, 0.026, NYLON, fx(0.17), bt + 0.03, guardZ);
  // Redirect roller, clear chute and cross tubes between the side plates; intake / amplifier Krakens.
  const redirect = gripTube(r, fx(0.1), bt + 0.062, 0.036, W - 0.12, RUBBER);
  const chute = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, W - 0.12, 20, 1, true, -Math.PI / 2 - 0.35, 0.95), smoke); chute.rotation.x = Math.PI / 2; chute.position.set(fx(0.1), bt + 0.062, 0); if (side > 0) chute.rotation.z = Math.PI; r.add(chute);
  kraken(r, fx(0.15), bt + 0.03, uz - 0.075); kraken(r, fx(0.15), bt + 0.03, -(uz - 0.075), 'z', -1);
  beltRun(r, [fx(0.15), bt + 0.03], [fx(0.1), bt + 0.062], uz - 0.028, 0.012, 0.02);

  const carriage = new THREE.Group(); carriage.name = 'amplifier-carriage'; r.add(carriage);
  for (const s of [-1, 1]) {
    cutPlate(carriage, [[fx(0.012), topY - 0.24], [fx(0.012), topY + 0.03], [fx(0.03), topY + 0.05], [fx(0.052), topY + 0.03], [fx(0.052), topY - 0.13], [fx(0.105), topY - 0.17], [fx(0.105), topY - 0.21], [fx(0.052), topY - 0.24], [fx(0.034), topY - 0.27], [fx(0.034), topY - 0.49], [fx(0.012), topY - 0.49]], 0.006, BLACK, s * (uz - 0.04), [], [[fx(0.075), topY - 0.19, 0.009], [fx(0.032), topY - 0.06, 0.008]]);
    disc(carriage, fx(0.03), topY + 0.032, s * (uz - 0.028), 0.021, 0.014, NYLON); bearing(carriage, fx(0.03), topY + 0.032, s * (uz - 0.02));
    for (const y of [-0.48, -0.41]) bearing(carriage, fx(0.023), topY + y, s * (uz - 0.036), 0.009); // still on the upright at full height
  }
  const ampRollers = [gripTube(carriage, fx(0.032), topY + 0.037, 0.014, 2 * uz - 0.09), gripTube(carriage, fx(0.047), topY - 0.036, 0.014, 2 * uz - 0.09)];
  for (const [d, y] of [[0.027, -0.13], [0.025, -0.17], [0.038, -0.235]]) disc(carriage, fx(d), topY + y, 0, 0.0075, 2 * uz - 0.08, BLACK, 10);
  // Curved smoked sheet with the NASA mark behind the NOTE, from the lower of the two top rollers down to the tubes.
  const sheetPts: P2[] = [], sheetH = 0.24, sheetN = 10;
  for (let i = 0; i <= sheetN; i++) { const u = i / sheetN; sheetPts.push([fx(0.05 - 0.012 * Math.sin(u * Math.PI)), topY - 0.045 - (sheetH - 0.045) * u]); }
  const sheetShape: P2[] = [...sheetPts, ...[...sheetPts].reverse().map(([x, y]): P2 => [x - side * 0.0025, y])];
  cutPlate(carriage, sheetShape, 0.4, mat(0x222a2b, { opacity: 0.72, metal: 0, rough: 0.12 }));
  for (const f of [1, -1]) {
    const nasa = pivot(carriage, fx(0.039) - side * f * 0.003, topY - 0.13); nasa.rotation.y = -side * f * Math.PI / 2;
    sign(nasa, 'NASA', 0, 0, 0, 0.092, 0.092, { round: true, background: '#1b47a8', font: '900 26px serif' });
    const swoosh = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.0018, 4, 24, 2.2), mat(0xd9281e, { rough: 0.7, metal: 0 })); swoosh.scale.set(0.42, 1.15, 0.3); swoosh.rotation.z = -0.75; swoosh.position.z = 0.002; nasa.add(swoosh);
  }

  // ── Climber: hook arms on gas springs, jackshaft winch at the front ──
  const armX = side * (L / 2 - 0.165), armY = bt + 0.125, az = W / 2 - 0.043, reach = L - 0.165 - 0.07, tilt = Math.atan2(-0.06, reach);
  const white = mat(0xf0f2f3, { rough: 0.6, metal: 0 });
  const arms = [-1, 1].map(s => {
    const a = pivot(r, armX, armY, s * az), d = -side;
    beam(a, [-d * 0.012, 0, 0], [d * (reach - 0.09), 0, 0], 0.0254, 0.0254, blue);
    box(a, reach - 0.12, 0.003, 0.02, white, d * (reach - 0.12) / 2, 0.0142, 0); // UHMW rub strip
    bearing(a, 0, 0, s * 0.013); bearing(a, d * reach * 0.52, 0, s * 0.013, 0.01);
    // Two 3/16 in hook plates: throat opens downward, long lead-in leg.
    for (const q of [-1, 1]) {
      const h: P2[] = [[reach - 0.15, -0.01], [reach - 0.1, 0.013], [reach - 0.05, 0.022]];
      for (let i = 0; i <= 8; i++) { const u = Math.PI / 2 - (i / 8) * (Math.PI / 2 + 0.25); h.push([reach - 0.03 + Math.cos(u) * 0.042, -0.018 + Math.sin(u) * 0.042]); }
      h.push([reach + 0.004, -0.085], [reach - 0.004, -0.093], [reach - 0.01, -0.085]);
      for (let i = 8; i >= 0; i--) { const u = Math.PI / 2 - (i / 8) * (Math.PI / 2 + 0.25) + (8 - i) * 0.12; h.push([reach - 0.032 + Math.cos(u) * 0.026, -0.018 + Math.sin(u) * 0.026]); }
      h.push([reach - 0.075, -0.014], [reach - 0.1, -0.014]);
      cutPlate(a, h.map(([x, y]): P2 => [d * x, y]), 0.0048, blue, q * 0.0135, [], [[d * (reach - 0.092), 0.0, 0.005]]);
      for (const x of [0.135, 0.115]) disc(a, d * (reach - x), 0, q * 0.0165, 0.0035, 0.004, STEEL, 6);
    }
    // Pivot bracket on the intake side plate.
    box(r, 0.05, 0.06, 0.006, BLACK, armX, armY - 0.012, s * (az - 0.018)); box(r, 0.05, 0.012, 0.03, BLACK, armX, armY - 0.044, s * (az - 0.008));
    bar(r, [armX, armY - 0.045, s * (az - 0.01)], [armX, bt - 0.02, s * (az - 0.01)], 0.018, BLACK);
    return { a, s, spring: gasStrut(r, 0.085, 0.0095, STEEL), foot: new THREE.Vector3(armX - side * 0.075, bt + 0.012, s * (az - 0.022)), tip: new THREE.Vector3() };
  });
  const jx = -side * (L / 2 - 0.16);
  disc(r, jx, bt + 0.004, 0, 0.0065, 2 * az, BLACK, 6); kraken(r, jx - 0.035, bt + 0.012, az - 0.09); gear(r, jx, bt + 0.004, az - 0.035, 0.03, 42, 0.008, BLACK, 5);
  const ropes = arms.map(({ s }) => wire(r, [[jx, bt + 0.004, s * az], [jx, bt + 0.05, s * az], [jx, armY - 0.03, s * az]], 0x69c7d8, 0.0018));

  // The channel a NOTE takes through the head: up inside the curved back sheet, over the feed rollers and between the
  // flywheels. Foam, 14 in long in a channel that turns ~90 deg and 0.7 in narrower than it: it bends round the sheet and is
  // squeezed by the plates and wheels. Held with its front edge just short of the flywheels.
  const hug = 0.158 - inch(1) - 0.001, channel: P2[] = [];
  for (let i = 0; i <= 12; i++) { const a = 3.5 - (i / 12) * 1.75; channel.push([Math.cos(a) * hug, Math.sin(a) * hug]); }
  channel.push([0.035, 0.146], [0.08, 0.1555], [0.13, 0.1575], [0.26, 0.1575]);
  const noteGuide = { frame: head, line: channel, width: 2 * (half - 0.012) - 0.0075, rollers: [[wx, wy[0], 0.045], [wx, wy[1], 0.045], [...feedAt[0], 0.0355], [...feedAt[1], 0.0355]] as [number, number, number][] };
  // The NOTE rides in shooter stage 1; `ampHold` is where the amplifier has it, `ampExit` where its upper rollers let it go.
  const out = side < 0 ? Math.PI : 0, seatA = 1.95, seat = pivot(head, Math.cos(seatA) * hug, Math.sin(seatA) * hug); seat.rotation.z = seatA - Math.PI / 2; seat.name = 'vortex-note';
  const ampHold = pivot(carriage, fx(0.079), topY - 0.13); ampHold.rotation.z = Math.PI / 2;
  const ampExit = pivot(carriage, fx(0.035), topY + 0.0); ampExit.rotation.z = out - side * -0.21;
  const inlet = (): THREE.Vector3[] => [pointIn(r, t, -0.075, floorY + 0.03 - deckY, 0), pointIn(r, head, -0.122, -0.05, 0), pointIn(r, head, -0.126, 0.035, 0), pointIn(r, head, -0.095, 0.09, 0)];
  let pitch = 0.35, lift = 0, swing = 0;
  const turnHood = hoodJoint('vortex-254'), rise = liftJoint('vortex-254');
  head.rotation.z = pitch;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: seat, noteGuide,
    amp: {
      exit: ampExit, yaw: out, hold: ampHold, handoffYaw: out, trap: true,
      path: () => [...inlet().reverse(), new THREE.Vector3(tx + side * 0.075, floorY + 0.03, 0), new THREE.Vector3(fx(0.16), floorY + 0.022, 0), new THREE.Vector3(fx(0.055), bt + 0.03, 0), new THREE.Vector3(fx(0.045), bt + 0.09, 0), new THREE.Vector3(fx(0.07), bt + 0.17, 0)],
    },
    lightAt: [fx(0.05), topY - 0.1, -(uz - 0.06)],
    // Under the bumper, over the kicker onto the feeder deck, round to the turret centre and up the feed rollers.
    flow: { intake: () => [...underBumperEntry(k, inch(1)), new THREE.Vector3(fx(0.2), floorY + 0.03, 0), ...inlet()] },
    update(s) {
      base.update(s); intake.update(s);
      const amp = !!(s.amp ?? s.passing), trap = s.climb > 0.05 && s.climb <= 0.5, load = s.ampLoad ?? 1;
      pitch = turnHood(pitch, amp || trap ? 0.262 : s.enabled && (s.aiming || s.firing > 0) ? THREE.MathUtils.clamp(s.hood, 0.17, 1.08) : 0.35, s.dt);
      head.rotation.z = pitch;
      lift = rise(lift, load < 1 ? 0 : trap ? 0.432 : amp ? 0.406 : 0, s.dt); carriage.position.y = lift;
      // Springs throw the arms up to the chain; the winch pulls them back to the deck.
      const want = s.climb > 0.5 ? 1.5 : s.climb > 0.05 ? 0.42 : 0; swing += (want - swing) * (1 - Math.exp(-5 * s.dt));
      for (const { a, s: sg, spring, foot, tip } of arms) { a.rotation.z = -side * (tilt + swing); spring.set(foot, pointIn(r, a, -side * 0.055, -0.013, -sg * 0.018, tip)); }
      for (const rope of ropes) rope.visible = swing < 0.2;
      const fs = s.enabled ? 40 + 50 * s.firing : 0, run = s.intaking || s.firing > 0 ? 26 : amp && load < 1 ? -26 : 0;
      spin(wheels[1], -fs * 1.2, s.dt); spin(wheels[0], fs, s.dt);
      spin(feed[0], run, s.dt); spin(feed[1], run, s.dt); spin(spokes, run * 0.5, s.dt); spin(redirect, amp ? 26 : -side * run, s.dt);
      for (const x of ampRollers) spin(x, amp || trap ? 24 : 0, s.dt);
    },
  };
});
