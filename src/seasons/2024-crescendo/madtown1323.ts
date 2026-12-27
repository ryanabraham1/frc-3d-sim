import * as THREE from 'three';
import { bar, box, drivebase, mat, overRollers, pivot, pointIn, registerRobotModel, spin, tubeMat, underBumperEntry, wire, type ModelKit } from '@engine/robot/models';
import { ARM_SWING_RATE, scoringSlew } from '@engine/robot/scoringReadiness';
import { inch } from '@engine/units';
import { beam, bearing, bellyElectronics, beltRun, BLACK, cogBadge, cutPlate, disc, dragChain, floorIntake, flywheels, gasStrut, gear, gripTube, harness, kraken, limelight, moduleCovers, NYLON, pocketBeam, prepareParts, RUBBER, sideLines, sideText, sign, STEEL, trussPlate, type P2 } from './crescendoParts';

/**
 * 1323 MadTown Robotics (2024).
 *
 * Source: The Blue Alliance 1323/2024 pit photo bdVVTHY (the only live photo; the other TBA links are dead). No binder, CAD or
 * reveal thread was found, so everything the photo can't show is [EST].
 *  - Archetype (photo): PIVOT, no turret. One robot-length shooter arm: two blue pocketed 2x1 beams hinged high on blue / black
 *    truss towers at one end, lying down over the frame with the flywheels at the other end. Gas struts beside each beam.
 *  - Scoring end: the flywheel end (front). Four wide black wheels on two shafts between the beams; a separate pair of long
 *    black rollers in black plates sits on top of that end [EST: AMP rollers].
 *  - Intake end: under the bumper below the hinge (back) [EST: not visible; the sim's config already had it there].
 *  - Colours: royal blue anodized arm, rails and towers; black gussets, rollers and glossy side panels; dark smoked
 *    polycarbonate over the arm lettered MADTOWN ROBOTICS / WE BELIEVE MADERA UNIFIED.
 *  - Side panels (legible): WE BELIEVE MADERA UNIFIED, ADCO, Star Finishes, B-K Lighting, AT Metal Finishing, PMMI, Madera
 *    District Fair, Chau Family, Madera Elks #1918, Madera Evening Lions, Madera Breakfast Lions, Greater Madera Kiwanis Club,
 *    Soroptimist International of Madera, WCP.
 *  - Capacity 1 NOTE (G409). Climb [EST]: gas-sprung hook arms folded beside the shooter arm. The photo shows a second strut on
 *    the fixed rail and slim blue members under the arm, but not the hooks.
 */
registerRobotModel('madtown-2024-1323', (k: ModelKit) => {
  prepareParts();
  const { frameLength: L, frameWidth: W, bumperTop: bt } = k.config, r = k.visual, side = k.groundSide, f = -side; // f = toward the flywheel end
  const blue = mat(0x1d49dd, { metal: 0.5, rough: 0.38 }), blueTube = tubeMat(0x1d49dd), gloss = mat(0x08090a, { metal: 0.1, rough: 0.2 });
  const smoke = mat(0x101214, { opacity: 0.8, metal: 0, rough: 0.12 });
  const base = drivebase(k, { tube: blue, motorRing: 0x1d49dd });
  const intake = floorIntake(k, { plate: blue, front: NYLON });

  bellyElectronics(k, { x: f * 0.04 }); moduleCovers(k, NYLON, bt + 0.002, 0.008);

  // ── Fixed structure: sloping rail over the sponsor panel, truss tower under the hinge ──
  const px = side * (L / 2 - 0.075), py = bt + 0.275, pz = W / 2 - 0.082, oz = W / 2 - 0.016; // hinge; arm beam plane; panel plane
  const x0 = f * (L / 2 - 0.012), x1 = side * (L / 2 - 0.01), yF = bt + 0.05, yB = bt + 0.235;
  const railY = (x: number): number => yF + ((x - x0) / (x1 - x0)) * (yB - yF);
  for (const s of [-1, 1]) {
    const z = s * oz, zo = s * (W / 2 - 0.0005);
    cutPlate(r, [[x0, bt - 0.03], [x1, bt - 0.03], [x1, yB - 0.008], [x0, yF - 0.008]], 0.004, gloss, s * (W / 2 - 0.003));
    beam(r, [x0, yF, z], [x1, yB, z], 0.0254, 0.0254, blueTube);
    cutPlate(r, [[x0, yF - 0.02], [x0 - f * 0.1, railY(x0 - f * 0.1) - 0.012], [x0 - f * 0.17, railY(x0 - f * 0.17) + 0.016], [x0 - f * 0.05, yF + 0.055], [x0, yF + 0.02]], 0.005, blue, s * (oz - 0.016), [], [[x0 - f * 0.04, yF + 0.012, 0.012], [x0 - f * 0.085, yF + 0.034, 0.01]]);
    for (let i = 0; i < 4; i++) box(r, 0.02, 0.004, 0.0262, BLACK, x0 - f * (0.02 + i * 0.012), yF + 0.0135 + i * 0.0035, z);
    // Tower: twin blue 1x1 posts with black truss gussets, capped by the hinge block.
    for (const d of [0.03, 0.115]) bar(r, [side * (L / 2 - d), bt - 0.03, s * (oz - 0.026)], [px + (d < 0.05 ? side : f) * 0.018, py - 0.02, s * (oz - 0.026)], 0.0254, blueTube);
    trussPlate(r, [[x1, bt + 0.0], [x1, py + 0.02], [px - side * 0.03, py + 0.02], [side * (L / 2 - 0.19), bt + 0.09], [side * (L / 2 - 0.16), bt]], [[[x1, bt + 0.09], [side * (L / 2 - 0.17), bt + 0.05]], [[x1, bt + 0.18], [side * (L / 2 - 0.15), bt + 0.12]], [[side * (L / 2 - 0.13), bt], [x1, bt + 0.12]]], { w: 0.011, t: 0.005, m: BLACK, z: s * (oz - 0.041) });
    cutPlate(r, [[px - 0.038, py - 0.05], [px + 0.038, py - 0.05], [px + 0.038, py + 0.024], [px + 0.02, py + 0.038], [px - 0.02, py + 0.038], [px - 0.038, py + 0.024]], 0.03, blue, s * (oz - 0.026), [], [[px, py, 0.015]]);
    disc(r, px, py, s * (oz - 0.026), 0.0145, 0.034, STEEL, 20); disc(r, px, py, s * (oz - 0.026), 0.009, 0.037, BLACK, 16);
    // Sponsor lettering, laid out as in the photo: the club list toward the low end, companies under the hinge.
    const at = (u: number) => x0 + (x1 - x0) * u;
    const list = ['Madera Elks #1918', 'Madera Evening Lions', 'Madera Breakfast Lions', 'Greater Madera Kiwanis Club', 'Soroptimist International of Madera'];
    const left = s * (x1 - x0) > 0 ? at(0.17) : at(0.17) - s * 0.2; // keep the block over the low end from either side
    sideLines(r, list, left, bt + 0.066, zo, 0.0125, { font: '900 $px sans-serif', k: 0.46 });
    cogBadge(r, 'WCP', at(0.07), bt + 0.018, zo, 0.021);
    sideText(r, 'MADERA', at(0.62), bt + 0.105, zo, 0.085, 0.026, { font: '900 $px serif' }); sideText(r, 'DISTRICT FAIR', at(0.62), bt + 0.087, zo, 0.06, 0.009);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0011, 4, 20, Math.PI), mat(0xffffff, { rough: 0.8 })); wheel.position.set(at(0.62), bt + 0.118, zo); r.add(wheel);
    for (let i = 1; i < 6; i++) box(r, 0.022, 0.001, 0.0008, wheel.material, at(0.62) + Math.cos(i * Math.PI / 6) * 0.011, bt + 0.118 + Math.sin(i * Math.PI / 6) * 0.011, zo).rotation.z = i * Math.PI / 6;
    sideText(r, 'Chau Family', at(0.63), bt + 0.06, zo, 0.095, 0.02, { font: '400 $px sans-serif' });
    sideText(r, 'WE BELIEVE', at(0.87), bt + 0.186, zo, 0.125, 0.026, { font: '900 $px sans-serif' }); sideText(r, 'MADERA UNIFIED', at(0.875), bt + 0.168, zo, 0.095, 0.011);
    sideText(r, 'ADCO', at(0.88), bt + 0.142, zo, 0.066, 0.022, { font: '900 $px sans-serif' }); sideText(r, 'Star Finishes', at(0.86), bt + 0.116, zo, 0.118, 0.018, { font: 'italic 400 $px sans-serif' });
    sideText(r, 'B-K LIGHTING', at(0.865), bt + 0.093, zo, 0.112, 0.016, { font: '900 $px sans-serif' });
    sideText(r, 'AT', at(0.81), bt + 0.056, zo, 0.058, 0.04, { font: 'italic 900 $px sans-serif' }); sideText(r, 'METAL FINISHING', at(0.81), bt + 0.032, zo, 0.062, 0.008);
    sideText(r, 'PMMI', at(0.94), bt + 0.056, zo, 0.055, 0.02, { color: '#0a0a0a', background: '#f2f3f4', font: '900 $px sans-serif' });
  }
  for (const y of [bt + 0.02, bt + 0.12]) beam(r, [x1 - side * 0.02, y, -oz + 0.03], [x1 - side * 0.02, y, oz - 0.03], 0.0254, 0.0254, blueTube);
  // Hinge line: live shaft with the pivot Krakens and their gearboxes, camera pod and a curved smoked guard behind it.
  tubeX(px, py, 0.012);
  function tubeX(x: number, y: number, rad: number): void { disc(r, x, y, 0, rad, 2 * oz - 0.06, STEEL, 16); }
  for (const s of [-1, 1]) {
    kraken(r, px + side * 0.028, py - 0.052, s * 0.17, 'z', s > 0 ? 1 : -1); gear(r, px, py, s * (pz - 0.052), 0.047, 48, 0.009, NYLON, 6); gear(r, px + side * 0.028, py - 0.052, s * (pz - 0.052), 0.015, 14, 0.011, STEEL);
    cutPlate(r, [[px - 0.03, py - 0.09], [px + 0.06, py - 0.09], [px + 0.06, py - 0.02], [px + 0.02, py + 0.025], [px - 0.03, py + 0.025]], 0.006, BLACK, s * (pz - 0.068));
    bar(r, [px, py - 0.085, s * (pz - 0.068)], [px, bt - 0.02, s * (pz - 0.068)], 0.02, blueTube);
  }
  box(r, 0.05, 0.05, 0.12, BLACK, px + side * 0.03, py + 0.0, 0.0); limelight(r, px + f * 0.0, py + 0.045, 0, 0.35, f > 0 ? 0 : Math.PI);
  for (const s of [-1, 1]) beam(r, [px + side * 0.03, py - 0.02, s * 0.05], [px + side * 0.028, bt + 0.12, s * 0.05], 0.02, 0.006, BLACK);
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 18, 1, true, side > 0 ? 0.25 : -Math.PI + 0.05, 2.1), smoke); guard.rotation.x = Math.PI / 2; guard.position.set(px - side * 0.012, py - 0.02, 0.02); r.add(guard);
  harness(r, [[px, py - 0.04, 0.1], [px + side * 0.03, py - 0.1, 0.13], [px, bt + 0.03, 0.1], [0, bt - 0.02, 0.12]], 0.006); wire(r, [[px, py - 0.03, -0.12], [px + side * 0.02, py - 0.12, -0.08], [px + f * 0.05, bt, -0.1]], 0x2b62d9, 0.0035);

  // ── Shooter arm, drawn along +x from the hinge ──
  const arm = pivot(r, px, py); arm.name = 'madtown-shooter-arm';
  const a = f > 0 ? arm : pivot(arm, 0, 0); if (f < 0) a.rotation.y = Math.PI;
  const len = L - 0.115, wx = len - 0.045, stow = Math.asin((py - bt - 0.075) / len);
  for (const s of [-1, 1]) {
    const z = s * pz;
    pocketBeam(a, 0.06, len + 0.02, 0, z, 0.0508, 0.0254, blue, 9);
    // Hinge end: doubled blue plate with three round windows and a black truss gusset to the cross member.
    cutPlate(a, [[-0.03, -0.03], [0.1, -0.03], [0.125, -0.0], [0.1, 0.034], [-0.03, 0.034]], 0.034, blue, z, [], [[0.02, 0.004, 0.0105], [0.048, 0.004, 0.0125], [0.079, 0.004, 0.0125]]);
    disc(a, 0, 0, z, 0.02, 0.038, STEEL, 20);
    for (let i = 0; i < 6; i++) { disc(a, 0.115 + (i % 3) * 0.018, (i < 3 ? 1 : -1) * 0.019, z, 0.0035, 0.029, STEEL, 6); disc(a, len - 0.03 + (i % 3) * 0.018, (i < 3 ? 1 : -1) * 0.019, z, 0.0035, 0.029, STEEL, 6); }
    trussFlat(a, [[0.05, s * (pz - 0.012)], [0.21, s * (pz - 0.012)], [0.05, s * (pz - 0.13)]], 0.028, BLACK);
    // Flywheel end plates: a drop leg to the lower shaft, bearing flange and side belt.
    trussPlate(a, [[len - 0.13, -0.022], [len + 0.022, -0.022], [len + 0.026, -0.085], [wx + 0.02, -0.102], [wx - 0.035, -0.085]], [[[wx - 0.03, -0.024], [wx - 0.005, -0.09]], [[wx + 0.03, -0.024], [wx - 0.02, -0.08]]], { w: 0.01, t: 0.006, m: blue, z: s * (pz - 0.016), bosses: [[wx, -0.06, 0.022]] });
    bearing(a, wx, -0.06, z - s * 0.011, 0.016); bearing(a, wx, 0.055, z - s * 0.011, 0.016); disc(a, wx, 0.0, z + s * 0.016, 0.026, 0.004, BLACK, 24); disc(a, wx, 0, z + s * 0.018, 0.012, 0.006, STEEL, 8);
    cutPlate(a, [[wx - 0.05, 0.024], [wx + 0.04, 0.024], [wx + 0.028, 0.075], [wx - 0.02, 0.08]], 0.006, blue, s * (pz - 0.016), [], [[wx, 0.055, 0.01]]);
    beltRun(a, [wx - 0.13, -0.004], [wx, 0.055], s * (pz - 0.03), 0.012, 0.018); beltRun(a, [wx - 0.13, -0.004], [wx, -0.06], s * (pz - 0.044), 0.012, 0.018);
    gear(a, wx - 0.13, -0.004, s * (pz - 0.024), 0.026, 28, 0.007, NYLON, 5);
    kraken(a, wx - 0.13, -0.004, s * (pz - 0.095), 'z', s > 0 ? 1 : -1);
  }
  for (const [x, y] of [[0.045, -0.01], [0.3, -0.018], [len + 0.008, 0]]) box(a, 0.0254, 0.0254, 2 * pz - 0.02, blue, x, y, 0);
  for (const s of [-1, 1]) trussFlat(a, [[0.31, s * (pz - 0.01)], [0.4, s * (pz - 0.01)], [0.31, s * (pz - 0.1)]], -0.02, blue);
  // Floor and lid of the NOTE path: dark polycarbonate; the lid is the lettered shield.
  box(a, wx - 0.17, 0.003, 2 * pz - 0.05, smoke, (wx - 0.17) / 2 + 0.07, -0.032, 0);
  const lid = new THREE.Shape(); ([[0.1, -0.13], [0.16, -0.205], [0.33, -0.205], [0.41, -0.12], [0.41, 0.12], [0.33, 0.205], [0.16, 0.205], [0.1, 0.13]] as P2[]).forEach(([x, z], i) => { if (i) lid.lineTo(x, z); else lid.moveTo(x, z); });
  const lidGeo = new THREE.ExtrudeGeometry(lid, { depth: 0.003, bevelEnabled: false }); lidGeo.rotateX(-Math.PI / 2);
  const lidMesh = new THREE.Mesh(lidGeo, smoke); lidMesh.position.set(0, 0.034, 0); a.add(lidMesh);
  for (const [x, z] of [[0.13, 0.12], [0.13, -0.12], [0.35, 0.12], [0.35, -0.12]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.066, 8), BLACK); p.position.set(x, 0.002, z); a.add(p); }
  const top = pivot(a, 0, 0.0385); top.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))); // reads across the robot, tops toward the flywheels
  sign(top, 'WE BELIEVE', 0, 0.18, 0, 0.24, 0.05, { font: '900 $px sans-serif' }); sign(top, 'MADERA UNIFIED', 0, 0.145, 0, 0.17, 0.019);
  sign(top, 'MADTOWN', 0, 0.355, 0, 0.13, 0.026); sign(top, 'ROBOTICS', 0, 0.33, 0, 0.11, 0.018);
  const bull = new THREE.Shape(); ([[0, -0.03], [0.012, -0.01], [0.016, 0.01], [0.045, 0.016], [0.055, 0.038], [0.034, 0.03], [0.012, 0.026], [0, 0.034], [-0.012, 0.026], [-0.034, 0.03], [-0.055, 0.038], [-0.045, 0.016], [-0.016, 0.01], [-0.012, -0.01]] as P2[]).forEach(([x, y], i) => { if (i) bull.lineTo(x, y); else bull.moveTo(x, y); });
  const bullMesh = new THREE.Mesh(new THREE.ShapeGeometry(bull), mat(0xf4f5f6, { rough: 0.8, metal: 0 })); bullMesh.position.set(0, 0.255, 0.0005); top.add(bullMesh);
  // Flywheels: wide black wheels on two shafts, and the feed rollers behind them.
  const fly = [flywheels(a, wx, 0.055, { zs: [-0.115, 0.115], r: 0.047, w: 0.105, half: pz - 0.008, tread: RUBBER, grooves: 4 }), flywheels(a, wx, -0.06, { zs: [-0.115, 0.115], r: 0.047, w: 0.105, half: pz - 0.008, tread: RUBBER, grooves: 4 })];
  const feed = [0.05, 0.17, 0.3].map(x => gripTube(a, x, -0.018, 0.013, 2 * pz - 0.05));
  // Black roller box over the flywheel end.
  const ampY = 0.105;
  for (const s of [-1, 1]) {
    cutPlate(a, [[wx - 0.125, 0.02], [wx - 0.09, 0.02], [wx - 0.02, 0.078], [wx + 0.025, 0.09], [wx + 0.028, ampY + 0.022], [wx - 0.115, ampY + 0.03], [wx - 0.13, ampY]], 0.005, BLACK, s * 0.145, [[[wx - 0.108, 0.05], [wx - 0.075, 0.06], [wx - 0.078, 0.078], [wx - 0.108, 0.078]]], [[wx - 0.045, ampY - 0.004, 0.009]]);
    for (const x of [wx, wx - 0.085]) { bearing(a, x, ampY + 0.002, s * 0.149, 0.015); }
    bar(a, [wx - 0.115, 0.02, s * 0.145], [wx - 0.115, -0.005, s * (pz - 0.012)], 0.014, blue);
  }
  const amp = [wx, wx - 0.085].map(x => gripTube(a, x, ampY + 0.002, 0.021, 0.275, RUBBER, { bands: [[0, 0.09]], bandMat: NYLON }));
  disc(a, wx - 0.05, 0.045, 0, 0.0065, 0.29, STEEL, 6); kraken(a, wx - 0.09, 0.055, 0.09);
  beltRun(a, [wx - 0.09, 0.055], [wx - 0.085, ampY + 0.002], 0.136, 0.011, 0.016, 0.01);
  dragChain(a, [[0.0, -0.03, pz - 0.034], [0.14, -0.042, pz - 0.034], [0.28, -0.03, pz - 0.034], [wx - 0.15, -0.012, pz - 0.04]], 0.022, 0.014);
  harness(a, [[0.03, 0.0, -pz + 0.04], [0.2, 0.012, -pz + 0.03], [wx - 0.16, 0.0, -pz + 0.05]], 0.006);

  // ── Struts and folded hook arms beside the beams ──
  const lift = [-1, 1].map(s => ({ s, st: gasStrut(r, 0.17, 0.0085), base: new THREE.Vector3(x0 - f * 0.29, railY(x0 - f * 0.29) + 0.016, s * (oz - 0.012)), tip: new THREE.Vector3() }));
  const hookLen = len - 0.05, hookStow = stow + 0.1, hooks = [-1, 1].map(s => {
    const g = pivot(r, px, py - 0.035, s * (pz + 0.026)), h = f;
    beam(g, [0, 0, 0], [h * (hookLen - 0.05), 0, 0], 0.022, 0.012, blue);
    cutPlate(g, ([[hookLen - 0.08, -0.011], [hookLen - 0.01, -0.011], [hookLen + 0.004, -0.04], [hookLen + 0.014, -0.04], [hookLen + 0.022, 0.0], [hookLen + 0.004, 0.02], [hookLen - 0.08, 0.011]] as P2[]).map(([x, y]): P2 => [h * x, y]), 0.006, blue);
    bearing(g, 0, 0, s * 0.008, 0.012); bar(r, [px, py - 0.035, s * (pz + 0.026)], [px, py - 0.035, s * (oz - 0.03)], 0.016, STEEL);
    return { s, g, st: gasStrut(r, 0.19, 0.0085), base: new THREE.Vector3(x0 - f * 0.07, yF + 0.036, s * (oz - 0.004)), tip: new THREE.Vector3() };
  });
  // Slack loom from the hinge to the strut mounts (braided sleeve in the photo).
  for (const s of [-1, 1]) wire(r, [[px, py + 0.012, s * (oz - 0.004)], [px + f * 0.06, py - 0.05, s * (oz + 0.002)], [px + f * 0.17, railY(px + f * 0.17) + 0.03, s * (oz + 0.0)], [px + f * 0.26, railY(px + f * 0.26) + 0.02, s * oz]], 0xb8bcc2, 0.005);

  function trussFlat(p: THREE.Object3D, tri: P2[], y: number, m: THREE.Material): void { // horizontal corner gusset (x / z triangle)
    const g = pivot(p, 0, y); g.rotation.x = Math.PI / 2;
    const c: P2 = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3], sm = tri.map(([x, z]): P2 => [c[0] + (x - c[0]) * 0.6, c[1] + (z - c[1]) * 0.6]);
    cutPlate(g, tri, 0.005, m, 0, [sm]);
  }
  const held = pivot(a, wx - 0.215, 0.0); held.name = 'madtown-note';
  let ang = -stow, swing = 0;
  arm.rotation.z = f * ang;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    lightAt: [px + side * 0.02, py + 0.045, W * 0.28],
    // Under the bumper, up to the hinge end of the resting arm, then down its feed rollers toward the flywheels.
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, feed, 0.03)] },
    update(s) {
      base.update(s); intake.update(s);
      const amped = !!(s.amp ?? s.passing);
      ang = scoringSlew(ang, amped ? 1.9 : s.enabled && (s.aiming || s.firing > 0) ? Math.max(0.1, s.hood) : -stow, ARM_SWING_RATE, s.dt, 7);
      arm.rotation.z = f * ang;
      const want = s.climb > 0.5 ? 1.45 : s.climb > 0.05 ? 0.35 : -hookStow; swing = swing === 0 && s.dt === 0 ? want : swing + (want - swing) * (1 - Math.exp(-6 * Math.max(s.dt, 0)));
      for (const h of hooks) { h.g.rotation.z = f * swing; h.st.set(h.base, pointIn(r, h.g, f * 0.2, 0.0, h.s * 0.01, h.tip)); }
      for (const h of lift) h.st.set(h.base, pointIn(r, a, 0.2, -0.012, h.s * f * (pz + 0.016), h.tip));
      const fs = s.enabled ? 40 + 50 * s.firing : 0, run = s.intaking || s.firing > 0 ? 24 : 0;
      spin(fly[0], fs, s.dt); spin(fly[1], -fs, s.dt);
      for (const x of feed) spin(x, -run, s.dt);
      for (const x of amp) spin(x, amped ? 24 : 0, s.dt);
    },
  };
});
