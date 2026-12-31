import * as THREE from 'three';
import { bar, box, drivebase, flowAt, mat, overRollers, pivot, pointIn, registerRobotModel, spin, tubeMat, underBumperEntry, wire, type ModelKit } from '@engine/robot/models';
import { ledStrip } from '@engine/robot/signs';
import { ARM_SWING_RATE, scoringSlew } from '@engine/robot/scoringReadiness';
import { inch } from '@engine/units';
import { arcRib, beam, bearing, bellyElectronics, beltRun, BLACK, cogBadge, cutPlate, disc, floorIntake, flywheels, gasStrut, gear, gripTube, harness, kraken, limelight, moduleCovers, NYLON, pocketBeam, prepareParts, RUBBER, sideLines, sideText, sign, STEEL, trussPlate, type P2 } from './crescendoParts';

/**
 * 1323 MadTown Robotics (2024).
 *
 * Sources: Behind the Bumpers interview chskc15AZ9o (close-ups 308-321, 345-366, 397-433 s, chain 388 s), Newton qualification 101
 * (Uvbqu_UpFVQ: AMP 54.3-56 s and 61-62.5 s, SPEAKER shot in side view 58.5-58.8 s), The Blue Alliance pit photo bdVVTHY.
 *  - Archetype: PIVOTING SHOOTER, no turret. A short blue truss shooter pivots at mid-robot between the outer beams, turned by a
 *    toothed sector with its motor below the pivot. Two flywheel shafts, each with two ~100 mm knurled black drums joined by a
 *    thick sleeve (size [EST] against the 1 in rollers next to them); smoked lid behind with the wolf head and lettering.
 *    In the pit photo it rests nearly level, low between the beams (angle [EST]); it tips up to the belly rollers to collect.
 *  - Outer blue beams (hinged on the rear towers, gas struts, rope): the CLIMBER ARMS. They stay down while it shoots and scores.
 *  - AMP: the front (flywheel end) faces the wall. The shooter tips up, a black box of rollers on a central arm swings over the top
 *    in ~0.3 s and stands leaning toward the wall ~0.85-0.9 m up; the NOTE is fed up out of the shooter, meets the box and is
 *    turned forward into the opening (55.3-55.8 s). Stowed, the box lies flat right behind the upper flywheel, over a hub with
 *    two big sprockets and belts.
 *  - Intake end: back, under the bumper, below the towers. Scoring end: front for SPEAKER and AMP.
 *  - Colours: royal blue anodized arms, rails, towers and shooter truss; black rollers, gussets and glossy side panels.
 *  - Black LED strip on top of the lower rail, forward of the tower (chskc15AZ9o 308-321 s). No shield is seen at the front.
 *  - Side panels (legible): WEBELIEVE MADERAUNIFIED, ADCO, Star Finishes, B-K Lighting, AT Metal Finishing, PMMI, Madera
 *    District Fair, Chau Family, Madera Elks #1918, Madera Evening Lions, Madera Breakfast Lions, Greater Madera Kiwanis Club,
 *    Soroptimist International of Madera, WCP.
 *  - [EST]: the arm's length and fold (a 0.2 m link and the box folded back over it: the box is ~0.35 m from the hub at the AMP but
 *    lies next to it when stowed), shooter pivot, feeding angle, where the NOTE waits, AMP pitch, hook shape, arm angle on the chain.
 *    No source shows its TRAP: the simulator lets it use the AMP motion on the chain [EST].
 *  - Capacity 1 NOTE (G409).
 */
const STOW = -0.05, REST = 0.62, AMP_PITCH = 68 * Math.PI / 180, LINK = 0.2, REACH = 0.15; // shooter pitch: travelling, collecting, AMP; AMP arm link and wrist-to-box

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
    sideText(r, 'WEBELIEVE', at(0.87), bt + 0.186, zo, 0.125, 0.026, { font: '900 $px sans-serif' }); sideText(r, 'MADERAUNIFIED', at(0.875), bt + 0.168, zo, 0.095, 0.011);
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

  // ── Climber arms: the outer beams, drawn along +x from the hinge ──
  const arm = pivot(r, px, py); arm.name = 'madtown-climber-arms';
  const a = f > 0 ? arm : pivot(arm, 0, 0); if (f < 0) a.rotation.y = Math.PI;
  const len = L - 0.115, stow = Math.asin((py - bt - 0.075) / len);
  for (const s of [-1, 1]) {
    const z = s * pz;
    pocketBeam(a, 0.06, len + 0.02, 0, z, 0.0508, 0.0254, blue, 9);
    cutPlate(a, [[-0.03, -0.03], [0.1, -0.03], [0.125, -0.0], [0.1, 0.034], [-0.03, 0.034]], 0.034, blue, z, [], [[0.02, 0.004, 0.0105], [0.048, 0.004, 0.0125], [0.079, 0.004, 0.0125]]);
    disc(a, 0, 0, z, 0.02, 0.038, STEEL, 20);
    for (let i = 0; i < 6; i++) { disc(a, 0.115 + (i % 3) * 0.018, (i < 3 ? 1 : -1) * 0.019, z, 0.0035, 0.029, STEEL, 6); disc(a, len - 0.03 + (i % 3) * 0.018, (i < 3 ? 1 : -1) * 0.019, z, 0.0035, 0.029, STEEL, 6); }
    trussFlat(a, [[0.03, s * (pz - 0.012)], [0.12, s * (pz - 0.012)], [0.03, s * (pz - 0.05)]], 0.028, BLACK);
    // Hook at the free end of the beam [EST].
    cutPlate(a, [[len - 0.06, -0.022], [len + 0.012, -0.022], [len + 0.03, 0.004], [len + 0.026, 0.042], [len + 0.01, 0.046], [len + 0.006, 0.018], [len - 0.01, 0.022], [len - 0.06, 0.022]], 0.006, BLACK, z - s * 0.0162);
  }

  // ── Shooter: blue truss frame pivoting at mid-robot, drawn shooting toward +x ──
  const q = pivot(r, 0, 0); if (f < 0) q.rotation.y = Math.PI;
  const cx = -0.03, cy = bt + 0.22, sz = 0.194, wx = 0.19, wy = 0.0745, TEETH = 0.07;
  const shooter = pivot(q, cx, cy); shooter.name = 'madtown-shooter';
  for (const s of [-1, 1]) {
    trussPlate(shooter, [[-0.195, -0.04], [0.02, -0.046], [0.12, -0.088], [0.2, -0.1], [0.222, -0.075], [0.222, 0.075], [0.2, 0.1], [0.13, 0.09], [0.03, 0.052], [-0.195, 0.044]],
      [[[-0.15, -0.042], [-0.09, 0.046]], [[-0.09, 0.046], [-0.03, -0.044]], [[-0.03, 0.05], [0.06, -0.06]], [[0.03, 0.05], [0.13, -0.088]], [[0.13, 0.086], [0.06, -0.06]], [[0.13, 0.086], [0.16, -0.09]], [[0.145, 0.0], [0.22, 0.0]]],
      { w: 0.009, t: 0.005, m: blue, z: s * sz, bosses: [[0, 0, 0.024], [wx, wy, 0.02], [wx, -wy, 0.02], [0.05, 0.035, 0.013], [0.05, -0.035, 0.013], [-0.15, 0.03, 0.013], [-0.15, -0.03, 0.013]] });
    for (const y of [wy, -wy]) { bearing(shooter, wx, y, s * (sz + 0.0035), 0.015); beltRun(shooter, [0.09, y * 0.9], [wx, y], s * (sz + 0.0105), 0.013, 0.018, 0.008); }
    kraken(shooter, 0.09, -wy * 0.9 - 0.012, s * 0.135, 'z', s > 0 ? 1 : -1);
    disc(shooter, 0, 0, s * (sz + 0.01), 0.012, 0.03, STEEL, 16);
    // Trapezoid gusset on the frame rail that carries the pivot.
    trussPlate(q, [[cx - 0.095, bt - 0.03], [cx + 0.095, bt - 0.03], [cx + 0.024, cy + 0.02], [cx - 0.024, cy + 0.02]], [[[cx - 0.07, bt + 0.03], [cx + 0.05, bt + 0.09]], [[cx + 0.055, bt + 0.09], [cx - 0.035, bt + 0.15]]], { w: 0.012, t: 0.006, m: blue, z: s * (sz + 0.021), bosses: [[cx, cy, 0.022], [cx, cy - TEETH - 0.02, 0.016]] });
    // Toothed sector under the pivot and the pinion that turns it.
    arcRib(shooter, 0, 0, TEETH - 0.006, 0.012, -Math.PI * 0.99, -Math.PI * 0.48, 0.006, NYLON, s * (sz + 0.0115));
    for (const t of [-0.98, -0.74, -0.5]) bar(shooter, [0, 0, s * (sz + 0.0115)], [Math.cos(t * Math.PI) * (TEETH - 0.006), Math.sin(t * Math.PI) * (TEETH - 0.006), s * (sz + 0.0115)], 0.007, blue);
    for (let i = 0; i < 23; i++) { const t = -Math.PI * (0.985 - i * 0.0222), c = box(shooter, 0.005, 0.0032, 0.006, NYLON, Math.cos(t) * (TEETH + 0.001), Math.sin(t) * (TEETH + 0.001), s * (sz + 0.0115)); c.rotation.z = t; }
    gear(q, cx, cy - TEETH - 0.0155, s * (sz + 0.0115), 0.0145, 14, 0.008, STEEL);
  }
  kraken(q, cx, cy - TEETH - 0.0155, sz + 0.055, 'z', -1);
  disc(q, cx, cy - TEETH - 0.0155, 0, 0.006, 2 * sz + 0.03, STEEL, 6);
  const fly = [wy, -wy].map(y => flywheels(shooter, wx, y, { zs: [-0.115, 0.115], r: 0.05, w: 0.09, half: sz + 0.002, tread: RUBBER, hub: BLACK, grooves: 16 }));
  for (const g of fly) { disc(g, 0, 0, 0, 0.03, 0.145, BLACK, 24); for (const s of [-1, 1]) disc(g, 0, 0, s * 0.168, 0.034, 0.02, BLACK, 24); }
  const feed = [[0.05, 0.035], [-0.15, 0.03], [0.05, -0.035], [-0.15, -0.03]].map(([x, y]) => gripTube(shooter, x, y, 0.0085, 2 * sz - 0.016));
  for (const [x, y] of [[0.125, 0.082], [0.122, -0.078]]) disc(shooter, x, y, 0, 0.0055, 2 * sz, blue, 8);
  // Smoked, lettered lid behind the roller box.
  const lid = new THREE.Shape(); ([[-0.2, -0.13], [-0.17, -0.185], [0.02, -0.185], [0.02, 0.185], [-0.17, 0.185], [-0.2, 0.13]] as P2[]).forEach(([x, z], i) => { if (i) lid.lineTo(x, z); else lid.moveTo(x, z); });
  const lidGeo = new THREE.ExtrudeGeometry(lid, { depth: 0.003, bevelEnabled: false }); lidGeo.rotateX(-Math.PI / 2);
  const lidMesh = new THREE.Mesh(lidGeo, smoke); lidMesh.position.set(0, 0.053, 0); shooter.add(lidMesh);
  for (const s of [-1, 1]) for (const x of [-0.15, -0.01]) box(shooter, 0.014, 0.012, 0.012, BLACK, x, 0.05, s * (sz - 0.012));
  const top = pivot(shooter, 0, 0.0575); top.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))); // reads across the robot
  sign(top, 'WEBELIEVE', 0, -0.135, 0, 0.27, 0.056, { font: '900 $px sans-serif' }); sign(top, 'MADERAUNIFIED', 0.035, -0.172, 0, 0.19, 0.022, { font: '900 $px sans-serif' });
  sign(top, 'MADTOWN', 0.055, -0.045, 0, 0.15, 0.034, { font: '900 $px sans-serif' }); sign(top, 'ROBOTICS', 0.055, -0.079, 0, 0.15, 0.034, { font: '900 $px sans-serif' });
  wolfHead(top, -0.085, -0.062, 0.05);

  // ── AMP arm: hub behind the upper flywheel, link, and the roller box folded back over it ──
  const hx = 0.142, hy = 0.128, hub = pivot(shooter, hx, hy); hub.name = 'madtown-amp-arm';
  for (const s of [-1, 1]) {
    cutPlate(shooter, [[0.105, 0.07], [0.165, 0.076], [hx + 0.014, hy + 0.014], [hx - 0.014, hy + 0.014]], 0.005, blue, s * 0.06, [], [[hx, hy, 0.007]]);
    gear(hub, 0, 0, s * 0.04, 0.03, 30, 0.007, BLACK, 5);
    beam(hub, [0, 0, s * 0.024], [LINK, 0, s * 0.024], 0.018, 0.008, blue);
    beltRun(hub, [0, 0], [LINK, 0], s * 0.0335, 0.013, 0.013, 0.006);
  }
  disc(shooter, hx, hy, 0, 0.0065, 0.13, STEEL, 6); kraken(shooter, 0.1, 0.1, 0.1, 'z', 1);
  bar(shooter, [0.1, 0.1, 0.06], [0.12, 0.09, 0.06], 0.016, BLACK);
  const wrist = pivot(hub, LINK, 0); disc(wrist, 0, 0, 0, 0.0065, 0.09, STEEL, 6);
  const FOLD = Math.PI - 0.04, LEVEL = 0.24, OUT = 57 * Math.PI / 180 - AMP_PITCH; // link stowed; box direction stowed; both at the AMP (shooter frame)
  const head = pivot(wrist, REACH, 0); head.rotation.z = -LEVEL; head.name = 'madtown-amp-box'; // lies parallel to the lid when stowed
  const rollers: P2[] = [[0.043, 0.022], [-0.043, 0.022], [-0.055, -0.022], [0.022, -0.022]];
  for (const s of [-1, 1]) {
    cutPlate(head, [[-0.078, -0.03], [-0.062, -0.044], [0.03, -0.044], [0.064, 0.0], [0.066, 0.036], [0.05, 0.046], [-0.05, 0.046], [-0.068, 0.034]], 0.005, BLACK, s * 0.148, [[[-0.03, -0.012], [0.004, -0.012], [0.018, 0.01], [-0.02, 0.01]]]);
    for (const [x, y] of rollers) bearing(head, x, y, s * 0.152, 0.013);
    // Fork from the wrist shaft to the box's cross tube.
    bar(wrist, [0, 0, s * 0.04], [REACH - 0.02, 0.0, s * 0.04], 0.012, blue);
    beltRun(head, rollers[0], rollers[1], s * 0.142, 0.011, 0.011, 0.007);
  }
  const amp = rollers.map(([x, y]) => gripTube(head, x, y, 0.0195, 0.285, RUBBER));
  box(head, 0.012, 0.012, 0.296, BLACK, -0.01, 0.002, 0);
  harness(q, [[cx - 0.07, bt + 0.02, 0.16], [cx - 0.04, bt + 0.09, 0.17], [cx - 0.01, cy - 0.05, 0.172]], 0.006);

  // ── Gas struts beside the beams ──
  const lift = [-1, 1].map(s => ({ s, st: gasStrut(r, 0.17, 0.0085), base: new THREE.Vector3(x0 - f * 0.29, railY(x0 - f * 0.29) + 0.016, s * (oz - 0.012)), tip: new THREE.Vector3() }));
  for (const s of [-1, 1]) gasStrut(r, 0.19, 0.0085).set(new THREE.Vector3(x0 - f * 0.07, yF + 0.036, s * oz), new THREE.Vector3(x0 - f * 0.33, railY(x0 - f * 0.33) + 0.024, s * oz)); // the second strut, on the fixed rail
  for (const s of [-1, 1]) { const led = (u: number): [number, number, number] => { const x = x0 + (x1 - x0) * u; return [x, railY(x) + 0.0145, s * oz]; }; ledStrip(r, [led(0.56), led(0.84)], 0xf4f1ea, { pitch: 0.0165, r: 0.0028, tape: 0x0c0c0e }); }

  function trussFlat(p: THREE.Object3D, tri: P2[], y: number, m: THREE.Material): void { // horizontal corner gusset (x / z triangle)
    const g = pivot(p, 0, y); g.rotation.x = Math.PI / 2;
    const c: P2 = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3], sm = tri.map(([x, z]): P2 => [c[0] + (x - c[0]) * 0.6, c[1] + (z - c[1]) * 0.6]);
    cutPlate(g, tri, 0.005, m, 0, [sm]);
  }
  // Rollers in the belly between the floor intake and the shooter's feeder.
  const ramp = ([[-L / 2 + 0.085, bt - 0.052], [-0.2, bt + 0.018]] as P2[]).map(([x, y]) => gripTube(q, x, y, 0.0125, 0.34));
  for (const s of [-1, 1]) cutPlate(q, [[-L / 2 + 0.06, bt - 0.07], [-L / 2 + 0.1, bt - 0.075], [-0.18, bt], [-0.18, bt + 0.034], [-0.21, bt + 0.034], [-L / 2 + 0.06, bt - 0.034]], 0.005, BLACK, s * 0.178);

  const at = (o: THREE.Object3D, x: number, y: number) => flowAt(k, o, x, y, 0);
  const seat = (p: number) => -0.06 + 0.045 * Math.min(1, Math.max(0, (p - REST) / (AMP_PITCH - REST))); // drawn up to the flywheels as it tips up, clear of the belly [EST]
  const held = pivot(shooter, seat(REST), 0); held.name = 'madtown-note';
  // At the AMP the NOTE leaves under the box's rear lower roller, nearly level: robot frame, for the deployed pose.
  const exit = pivot(head, 0, 0); exit.name = 'madtown-amp-exit';
  const boxAngle = AMP_PITCH + OUT - LEVEL, down = 3 * Math.PI / 180 - boxAngle, [ex, ey] = rollers[2]; // the exit direction seen from the box
  exit.position.set(ex + Math.sin(down) * 0.047 + Math.cos(down) * 0.175, ey - Math.cos(down) * 0.047 + Math.sin(down) * 0.175, 0); exit.rotation.z = down;
  let ang = STOW, fold = 0, swing = -stow;
  const pose = () => {
    shooter.rotation.z = ang; held.position.x = seat(ang);
    hub.rotation.z = FOLD + (OUT - FOLD) * fold; wrist.rotation.z = (LEVEL - FOLD) * (1 - fold); // chain-coupled: the box stays pointing forward
  };
  arm.rotation.z = f * swing; pose();
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    amp: { exit, feedSeconds: 0.5, path: () => [at(shooter, 0.12, 0), at(shooter, 0.24, 0), at(shooter, 0.35, 0)] },
    lightAt: [px + side * 0.02, py + 0.045, W * 0.28],
    // Under the bumper, up the belly rollers and into the shooter's feeder from behind.
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, ramp, 0.0385)], feed: () => [at(shooter, held.position.x, 0), at(shooter, 0.3, 0)] },
    update(s) {
      base.update(s); intake.update(s);
      const amped = !!(s.amp ?? s.passing) || (s.climb > 0.05 && s.climb <= 0.5 && s.fill > 0); // hanging with a NOTE: the same way up to the TRAP [EST]
      ang = scoringSlew(ang, amped ? AMP_PITCH : s.enabled && (s.aiming || s.firing > 0) ? s.hood : s.intaking ? REST : STOW, ARM_SWING_RATE, s.dt, 12);
      fold = scoringSlew(fold, amped ? 1 : 0, 3.6, s.dt, 14); pose();
      const want = s.climb > 0.5 ? 1.2 : s.climb > 0.05 ? 0.35 : -stow; swing = swing === -stow && s.dt === 0 ? want : swing + (want - swing) * (1 - Math.exp(-6 * Math.max(s.dt, 0)));
      arm.rotation.z = f * swing;
      for (const h of lift) h.st.set(h.base, pointIn(r, a, 0.2, -0.012, h.s * f * (pz + 0.016), h.tip));
      const fs = s.enabled ? 40 + 50 * s.firing : 0, run = s.intaking || s.firing > 0 || amped ? 24 : 0;
      spin(fly[0], fs, s.dt); spin(fly[1], -fs, s.dt);
      feed.forEach((x, i) => spin(x, i < 2 ? run : -run, s.dt)); for (const x of ramp) spin(x, -run, s.dt);
      for (const x of amp) spin(x, amped ? 24 : 0, s.dt);
    },
  };
});

/** MadTown's wolf head in white: two ears, brow and cheek pieces round dark eyes (simplified from bdVVTHY). */
function wolfHead(p: THREE.Object3D, x: number, y: number, h: number): void {
  const m = mat(0xf4f5f6, { rough: 0.8, metal: 0 }); m.side = THREE.DoubleSide;
  const half: P2[][] = [[[0.12, 0.35], [0.62, 1], [0.86, 0.1], [0.66, 0.3], [0.56, 0.62], [0.3, 0.3]], [[0.86, 0.02], [0.95, -0.35], [0.6, -0.6], [0.72, -0.25]], [[0.14, 0.22], [0.62, 0.14], [0.5, -0.06], [0.2, 0.02]], [[0.0, 0.16], [0.1, 0.0], [0.14, -0.45], [0.3, -0.62], [0.12, -0.95], [0, -1]]];
  for (const s of [-1, 1]) for (const q of half) {
    const g = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(q.map(([a, b]) => new THREE.Vector2(x + s * a * h, y + b * h)))), m);
    g.position.z = 0.0006; g.name = 'wolf-head'; g.userData.noShadow = true; p.add(g);
  }
}
