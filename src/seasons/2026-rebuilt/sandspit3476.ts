import { deployJoint } from '@engine/robot/scoringReadiness';
import * as THREE from 'three';
import { bar, box, controller, drivebase, fillBlock, hopperStow, mat, registerRobotModel, spin, type ModelKit } from '@engine/robot/models';
import { adaptedDumper } from '@engine/robot/adaptedCadParts';
import { dumperFeed } from '@engine/robot/dumperLane';
import { FUEL, FUEL_R, flywheelSpeed } from './rebuiltParts';
import { cyl, drum, hardware, line, outline, print, rackIntake, rivets, roundPlate, sheet, type P2, type P3 } from './photoParts';
import { webPlate } from './teamShooterDetail';

// ── 3476 Code Orange SANDSPIT. Verification checklist (CLAUDE.md "Never model a robot from a guess").
//    Sources: TBA 2026 refs/3476-2026: SWq1lkY (studio, clean, intake out), 5Hxp1KN (studio, competition-worn);
//    Chief Delphi "Team 3476: Code Orange 2026 Sandspit Robot Reveal".
//    - Archetype: FIXED full-width drum shooter (no turret), chassis-aimed, tall BUMP robot, closed lid.
//    - Intake end: back. A clear box with riveted black corner angles telescopes out of the main clear hopper; two orange
//      bars and the white SANDSPIT logo on its end panel; teal bar + black drum at bumper level; black cheeks and links;
//      a second black drum on curved swing arms near the carpet.
//    - Scoring end: front. Black drum with a big solid steel flywheel disc on each end, three stacked black feed rollers
//      on orange lattice uprights, orange legs that lean in from the bumper and kink out to an orange crossbar, teal
//      gussets, a black camera under each end of the crossbar, amber RSL on the leg (+z side in both photos).
//    - Colours: orange tube, teal printed lattice, black angles, clear sheet, frosted twin-wall lids, blue bumpers.
//    - Ball path: swing drum, black drum, spiky floor, then up the face of the three stacked rollers (they face the
//      hopper; no sheet in between, SWq1lkY), under the hood and over the drum. No lane dividers: the team says early
//      versions with them jammed (Chief Delphi 516875). Floor slope and roller heights are [EST] from SWq1lkY.
//    - While shooting the intake squeezes the load toward the rollers (see shootIntake).
//    - Rate 18 FUEL/s counted from match video (2026 Archimedes Q46; the reveal says 20); capacity ~70 from the team slides (CD t/526692).
//    - The hood and drum are Rubble's CAD, recoloured black and set at the photo's height: the hood shape is [EST],
//      hidden behind the legs in both photos.
registerRobotModel('sandspit-3476', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide, f = -side;
  const hw = hardware(), { alu, steel, black, rubber, wires } = hw;
  const orange = mat(0xe8541a, { metal: 0.15, rough: 0.5 }), teal = mat(0x149a8a, { metal: 0.05, rough: 0.6 }), brass = mat(0xa58748, { metal: 0.7, rough: 0.35 }), white = mat(0xe8eaec, { metal: 0, rough: 0.6 });
  const clear = mat(0xdde8f2, { opacity: 0.13, metal: 0, rough: 0.08 }), edge = mat(0xcfe0ee, { opacity: 0.55, metal: 0, rough: 0.2 }), frost = mat(0xe9f1f7, { opacity: 0.62, metal: 0, rough: 0.35 });
  const db = drivebase(k, { motorRing: 0xd15a24 });
  const xb = (x: number) => f * x; // x measured toward the scoring end
  const sx = L / 2 - 0.1, plateZ = W / 2 - 0.012, topY = H - 0.012;

  // ── Fixed hopper: clear side plates with big rounded lobes carrying the guide rollers ──
  const main = new THREE.Group(); main.name = 'sandspit-main-hopper'; main.userData.fuelStructure = true; k.visual.add(main);
  for (const s of [-1, 1]) {
    const z = s * plateZ;
    roundPlate(main, [[xb(-0.13), H - 0.045], [xb(-0.13), H - 0.15], [xb(-0.09), H - 0.17], [xb(-0.075), bt + 0.2], [xb(-0.13), bt + 0.16], [xb(-0.13), bt + 0.03], [xb(0.21), bt + 0.03], [xb(0.21), H - 0.045]], 0.02, 0.004, clear, z);
    outline(main, [[xb(-0.13), H - 0.05], [xb(-0.13), H - 0.145], [xb(-0.092), H - 0.172], [xb(-0.077), bt + 0.2], [xb(-0.128), bt + 0.155], [xb(-0.13), bt + 0.035], [xb(0.21), bt + 0.03], [xb(0.21), H - 0.045]], z, edge, 0.0045);
    for (const [x, y] of [[-0.112, H - 0.065], [-0.02, H - 0.065], [-0.112, bt + 0.05], [-0.02, bt + 0.05]] as P2[]) {
      cyl(main, 0.015, 0.01, white, xb(x), y, z - s * 0.002, 'z', 18); cyl(main, 0.0125, 0.006, brass, xb(x), y, z + s * 0.007, 'z', 18); cyl(main, 0.005, 0.004, black, xb(x), y, z + s * 0.011, 'z', 6);
    }
    bar(main, [xb(-0.12), topY - 0.012, z - s * 0.008], [xb(0.2), topY - 0.012, z - s * 0.008], 0.014, clear);
    for (const x of [-0.11, 0.0, 0.13]) { box(main, 0.045, 0.018, 0.014, black, xb(x), topY - 0.014, z - s * 0.01); rivets(main, [[xb(x - 0.012), topY - 0.014, z], [xb(x + 0.012), topY - 0.014, z]], 'z', steel); }
    // Teal printed lattice gearbox arch with its chain sprocket at bumper level, and a small one ahead of it.
    const arch: P2[] = [[-0.225, -0.012], [-0.05, -0.012], [-0.0, 0.004], [-0.02, 0.03], [-0.09, 0.078], [-0.15, 0.088], [-0.2, 0.05]].map(([x, y]) => [xb(x), bt + y] as P2);
    webPlate(k.visual, arch, [xb(-0.165), bt + 0.025], teal, z + s * 0.004, { t: 0.008, ring: 0.36, web: 0.1, maxEdge: 0.042 }).name = 'sandspit-teal-gearbox';
    webPlate(k.visual, [[xb(0.01), bt - 0.01], [xb(0.11), bt - 0.01], [xb(0.115), bt + 0.03], [xb(0.05), bt + 0.034]], [xb(0.06), bt + 0.01], teal, z + s * 0.004, { t: 0.008, ring: 0.3, web: 0.12, maxEdge: 0.04 });
    hw.bearing(k.visual, xb(-0.165), bt + 0.025, z + s * 0.009, 0.018);
    cyl(k.visual, 0.036, 0.005, steel, xb(-0.185), bt + 0.03, z - s * 0.012, 'z', 24); hw.drive(k.visual, [xb(-0.185), bt + 0.03], [xb(-0.085), bt + 0.02], z - s * 0.012, 0.037, 0.02);
    hw.kraken(k.visual, xb(-0.085), bt + 0.02, z - s * 0.06, 'z', s); hw.kraken(k.visual, xb(0.03), bt + 0.005, z - s * 0.045, 'z', s);
  }
  const lid = sheet(main, [0.25, 0.006, W * 0.95], [xb(-0.005), topY, 0], frost, edge); lid.userData.fuelNoContact = true;
  for (let i = 1; i < 9; i++) box(lid, 0.25, 0.0065, 0.002, edge, 0, 0, -W * 0.475 + i * W * 0.95 / 9).userData.noShadow = true;
  bar(main, [xb(-0.1), H - 0.17, -plateZ], [xb(-0.1), H - 0.17, plateZ], 0.009, black);

  // ── Orange superstructure at the scoring end ──
  const frame = new THREE.Group(); frame.name = 'sandspit-orange-frame'; k.visual.add(frame);
  const foot: P2 = [xb(L / 2 - 0.012), bt - 0.03], knee: P2 = [xb(L / 2 - 0.085), bt + 0.33], peak: P2 = [xb(L / 2 - 0.02), topY - 0.004];
  for (const s of [-1, 1]) {
    const z = s * (W / 2 - 0.014);
    for (const [a, b] of [[foot, knee], [knee, peak]] as [P2, P2][]) {
      bar(frame, [a[0], a[1], z], [b[0], b[1], z], 0.026, orange);
      rivets(frame, line([a[0] + (b[0] - a[0]) * 0.1, a[1] + (b[1] - a[1]) * 0.1, z + s * 0.0115], [a[0] + (b[0] - a[0]) * 0.72, a[1] + (b[1] - a[1]) * 0.72, z + s * 0.0115], a === foot ? 11 : 5), 'z', black, 0.0055, 0.005);
    }
    // Teal knee splice, lower clip and top corner gusset.
    webPlate(frame, [[knee[0] + xb(0.024), knee[1] - 0.1], [knee[0] - xb(0.004), knee[1] - 0.09], [knee[0] - xb(0.022), knee[1] + 0.01], [knee[0] - xb(0.008), knee[1] + 0.085], [knee[0] + xb(0.02), knee[1] + 0.07], [knee[0] + xb(0.012), knee[1] - 0.01]], [knee[0], knee[1]], teal, z + s * 0.017, { t: 0.006, ring: 0.5, web: 0.12, maxEdge: 0.045 });
    webPlate(frame, [[knee[0] + xb(0.005), bt + 0.13], [knee[0] + xb(0.045), bt + 0.13], [knee[0] + xb(0.03), bt + 0.19], [knee[0] - xb(0.005), bt + 0.19]], [knee[0] + xb(0.02), bt + 0.16], teal, z + s * 0.017, { t: 0.006, ring: 0.4, web: 0.14, maxEdge: 0.05 });
    roundPlate(frame, [[peak[0] + xb(0.014), peak[1] + 0.012], [peak[0] - xb(0.03), peak[1] + 0.012], [peak[0] - xb(0.034), peak[1] - 0.075], [peak[0] - xb(0.012), peak[1] - 0.075]], 0.006, 0.006, teal, z + s * 0.017, [[[peak[0] + xb(0.002), peak[1]], [peak[0] - xb(0.02), peak[1]], [peak[0] - xb(0.017), peak[1] - 0.03]]]);
    rivets(frame, [[peak[0], peak[1] + 0.005, z + s * 0.021], [peak[0] - xb(0.022), peak[1] - 0.045, z + s * 0.021], [peak[0] - xb(0.022), peak[1] - 0.065, z + s * 0.021], [knee[0], knee[1] - 0.075, z + s * 0.021], [knee[0], knee[1] + 0.06, z + s * 0.021]], 'z', black);
    // Teal struts tie the leg to the shooter, black camera under the crossbar.
    const [q0, q1]: [P3, P3] = [[knee[0], knee[1] + 0.03, z - s * 0.02], [xb(sx - 0.06), H - 0.06, z - s * 0.03]];
    bar(frame, q0, q1, 0.012, teal); bar(frame, [q0[0], q0[1] + 0.045, q0[2]], [q1[0] + xb(0.03), q1[1], q1[2]], 0.01, teal);
    for (let i = 1; i < 6; i++) { const u = i / 6, v = (i - 0.5) / 6; bar(frame, [q0[0] + (q1[0] - q0[0]) * u, q0[1] + (q1[1] - q0[1]) * u, q0[2] + (q1[2] - q0[2]) * u], [q0[0] + (q1[0] + xb(0.03) - q0[0]) * v, q0[1] + 0.045 + (q1[1] - q0[1] - 0.045) * v, q0[2] + (q1[2] - q0[2]) * v], 0.006, teal); }
    hw.camera(frame, peak[0] - xb(0.032), topY - 0.032, s * (W / 2 - 0.085), f > 0 ? Math.PI : 0);
    // Orange lattice upright carrying the feed rollers, doubled by a solid tube.
    webPlate(frame, [[xb(sx - 0.05), bt - 0.02], [xb(sx + 0.035), bt - 0.02], [xb(sx + 0.035), H - 0.235], [xb(sx - 0.05), H - 0.235]], [xb(sx - 0.005), bt + 0.17], orange, s * (W / 2 - 0.04), { t: 0.006, ring: 0.3, web: 0.09, maxEdge: 0.055 }).name = 'sandspit-orange-upright';
    bar(frame, [xb(sx + 0.045), bt - 0.03, s * (W / 2 - 0.045)], [xb(sx + 0.045), H - 0.24, s * (W / 2 - 0.045)], 0.026, orange);
    rivets(frame, line([xb(sx + 0.045), bt + 0.08, s * (W / 2 - 0.03)], [xb(sx + 0.045), H - 0.22, s * (W / 2 - 0.03)], 8), 'z', black);
  }
  bar(frame, [peak[0], topY - 0.004, -W / 2 + 0.002], [peak[0], topY - 0.004, W / 2 - 0.002], 0.027, orange);
  rivets(frame, line([peak[0], topY + 0.009, -W * 0.42], [peak[0], topY + 0.009, W * 0.42], 17), 'y', black, 0.005, 0.004);
  bar(frame, [xb(sx + 0.045), H - 0.25, -W / 2 + 0.03], [xb(sx + 0.045), H - 0.25, W / 2 - 0.03], 0.024, orange);
  bar(frame, [xb(sx + 0.045), bt - 0.02, 0], [xb(sx + 0.045), H - 0.25, 0], 0.026, orange);

  // ── Shooter: black drum + hood between the uprights, solid steel discs outside, stacked feed rollers below ──
  const donor = adaptedDumper(k.visual, { model: 'sandspit-3476', x: xb(sx), y: H - 0.165, width: W * 0.9, color: 0x17181b, scale: 1, frame: false });
  // The real feed wall is black; the donor's sheets are bright aluminium.
  donor?.root.traverse(o => { if (o instanceof THREE.Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof THREE.MeshStandardMaterial && (m.userData.cadSheet || m.color.getHSL({ h: 0, s: 0, l: 0 }).l > 0.35)) { m.color.setHex(0x1b1d20); m.metalness = 0.2; m.roughness = 0.6; } });
  const discs = [-1, 1].map(s => {
    const g = new THREE.Group(); g.position.set(xb(sx), H - 0.165, s * (W / 2 - 0.036)); g.name = 'sandspit-flywheel-disc'; g.userData.flowSpinAxis = 'z'; k.visual.add(g);
    cyl(g, 0.062, 0.014, steel, 0, 0, 0, 'z', 40); cyl(g, 0.052, 0.0155, alu, 0, 0, 0, 'z', 36); cyl(g, 0.02, 0.022, steel, 0, 0, 0, 'z', 20); cyl(g, 0.009, 0.026, black, 0, 0, 0, 'z', 6);
    rivets(g, Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3) * 0.034, Math.sin(i * Math.PI / 3) * 0.034, s * 0.008] as P3), 'z', black, 0.0035);
    return g;
  });
  const feedYs = [bt + 0.13, bt + 0.225, bt + 0.32], stack = feedYs.map(y => drum(k.visual, 0.031, W * 0.84, rubber, xb(sx - 0.035), y, 0, { cap: alu, shaft: steel }));
  for (const y of feedYs.slice(1)) bar(k.visual, [xb(sx - 0.02), y - 0.047, -W * 0.44], [xb(sx - 0.02), y - 0.047, W * 0.44], 0.01, steel);
  for (const s of [-1, 1]) {
    hw.drive(k.visual, [xb(sx - 0.035), feedYs[0]], [xb(sx - 0.035), feedYs[2]], s * (W / 2 - 0.031), 0.018, 0.018);
    hw.kraken(k.visual, xb(sx - 0.035), bt + 0.03, s * (W / 2 - 0.09), 'z', s);
    hw.drive(k.visual, [xb(sx - 0.035), bt + 0.03], [xb(sx - 0.035), feedYs[0]], s * (W / 2 - 0.047), 0.013, 0.018);
    for (const y of feedYs) hw.bearing(k.visual, xb(sx - 0.035), y, s * (W / 2 - 0.022), 0.014);
  }
  // Floor of spiky black rollers across the frame.
  const floorY = bt - 0.055, floor: THREE.Object3D[] = [];
  for (let i = 0; i < 6; i++) {
    const r = drum(k.visual, 0.015, W * 0.86, rubber, xb(-0.27 + i * 0.075), floorY, 0, { cap: black, shaft: steel }); floor.push(r);
    for (let j = 0; j < 8; j++) for (const a of [0, 1]) box(r, 0.052, 0.009, 0.022, rubber, 0, 0, (j - 3.5) * W * 0.103).rotation.z = a * Math.PI / 2 + (j % 2) * Math.PI / 4;
  }
  box(k.visual, L * 0.86, 0.005, W * 0.9, black, 0, floorY - 0.034, 0);
  controller(k.visual, xb(L / 2 - 0.05), bt - 0.045, -W * 0.2, 0xff8a1e); controller(k.visual, xb(L / 2 - 0.05), bt - 0.045, W * 0.2);
  hw.cable(k.visual, [[xb(0.2), bt + 0.03, W * 0.3], [xb(0.27), bt + 0.1, W * 0.18], [xb(0.28), bt + 0.2, W * 0.1], [xb(0.275), H - 0.2, W * 0.04]], wires.black, 0.007);
  hw.cable(k.visual, [[xb(0.21), bt + 0.02, -W * 0.3], [xb(0.28), bt + 0.09, -W * 0.2], [xb(0.275), H - 0.22, -W * 0.05]], wires.red, 0.004);

  // ── Telescoping intake box ──
  const it = rackIntake(k, { name: 'sandspit', travel: 0.215, drop: 0.045 }), hd = it.head, X = it.x, extZ = W / 2 - 0.03, y0 = bt + 0.055, y1 = H - 0.05, h = y1 - y0, ex = -0.012;
  sheet(hd, [0.004, h, 2 * extZ], [X(ex), (y0 + y1) / 2, 0], clear, edge);
  for (const s of [-1, 1]) {
    sheet(hd, [0.29, h, 0.004], [X(ex - 0.145), (y0 + y1) / 2, s * extZ], clear, edge);
    // Black corner angle: wide leaf with two rivet columns on the end, narrow leaf on the side.
    box(hd, 0.005, h + 0.014, 0.078, black, X(ex + 0.005), (y0 + y1) / 2, s * (extZ - 0.036)); box(hd, 0.044, h + 0.014, 0.005, black, X(ex - 0.018), (y0 + y1) / 2, s * (extZ + 0.0045));
    for (const dz of [0.018, 0.056]) rivets(hd, line([X(ex + 0.009), y0 + 0.02, s * (extZ - dz)], [X(ex + 0.009), y1 - 0.02, s * (extZ - dz)], 9), 'x', steel, 0.0055, 0.004);
    rivets(hd, line([X(ex - 0.024), y0 + 0.03, s * (extZ + 0.0085)], [X(ex - 0.024), y1 - 0.03, s * (extZ + 0.0085)], 8), 'z', steel, 0.005, 0.004);
    // Clear folding strut with its white washer, foot block, cheek plate, deploy link.
    bar(hd, [X(-0.085), y0 + 0.01, s * (extZ + 0.007)], [X(-0.115), y0 + 0.21, s * (extZ + 0.007)], 0.012, edge); cyl(hd, 0.014, 0.004, white, X(-0.085), y0 + 0.012, s * (extZ + 0.013), 'z', 20); cyl(hd, 0.005, 0.007, steel, X(-0.085), y0 + 0.012, s * (extZ + 0.013), 'z', 6);
    box(hd, 0.052, 0.06, 0.09, black, X(ex - 0.026), bt + 0.028, s * (extZ - 0.052));
    roundPlate(hd, [[X(0.004), bt + 0.06], [X(-0.06), bt + 0.066], [X(-0.24), bt + 0.082], [X(-0.24), bt + 0.03], [X(-0.12), bt + 0.022], [X(-0.075), bt - 0.05], [X(-0.02), bt - 0.066], [X(0.004), bt - 0.03]], 0.016, 0.007, black, s * (extZ + 0.0015), [[[X(-0.05), bt + 0.0], [X(-0.036), bt + 0.012], [X(-0.022), bt + 0.0], [X(-0.036), bt - 0.012]]]);
    hw.bearing(hd, X(-0.022), bt + 0.036, s * (extZ + 0.006), 0.014); hw.bearing(hd, X(-0.036), bt - 0.044, s * (extZ + 0.006), 0.013);
    for (const [d, y] of [[-0.195, 0.044], [-0.225, 0.044], [-0.195, 0.068], [-0.225, 0.068]] as P2[]) { cyl(hd, 0.0095, 0.005, brass, X(d), bt + y, s * (extZ + 0.007), 'z', 16); cyl(hd, 0.004, 0.008, black, X(d), bt + y, s * (extZ + 0.007), 'z', 6); }
    roundPlate(hd, [[X(-0.022), bt - 0.056], [X(-0.05), bt - 0.056], [X(-0.2), bt + 0.0], [X(-0.2), bt + 0.028], [X(-0.17), bt + 0.03], [X(-0.022), bt - 0.03]], 0.012, 0.006, black, s * (extZ + 0.012));
    cyl(hd, 0.013, 0.004, alu, X(-0.036), bt - 0.044, s * (extZ + 0.017), 'z', 18); cyl(hd, 0.009, 0.004, brass, X(-0.186), bt + 0.014, s * (extZ + 0.017), 'z', 16);
  }
  for (const y of [y1 - 0.018, y0 + h * 0.33]) { box(hd, 0.006, 0.03, 2 * extZ - 0.15, orange, X(ex + 0.005), y, 0); rivets(hd, [-0.2, -0.155, -0.05, 0.0, 0.11, 0.17].map(z => [X(ex + 0.01), y, z] as P3), 'x', steel, 0.0055, 0.004); }
  const back = side > 0 ? Math.PI / 2 : -Math.PI / 2, lx = X(ex + 0.0045);
  print(hd, 'SANDSPIT', { w: 0.21, h: 0.043, x: lx, y: y0 + 0.108, z: -0.075, rotY: back, style: 'italic 900' });
  for (let i = 0; i < 4; i++) box(hd, 0.0015, 0.0045, 0.29 - i * 0.012, white, lx, y0 + 0.078 - i * 0.0095, -0.045).userData.noShadow = true;
  const logo = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.004, 6, 36), white); logo.rotation.y = Math.PI / 2; logo.scale.z = 0.4; logo.position.set(lx, y0 + 0.077, 0.11); logo.userData.noShadow = true; hd.add(logo);
  const peakShape = new THREE.Shape([[-0.048, -0.012], [-0.02, 0.012], [-0.004, 0.028], [0.012, 0.012], [0.046, -0.008], [0.03, -0.03], [-0.03, -0.03]].map(p => new THREE.Vector2(...(p as P2))));
  const mountain = new THREE.Mesh(new THREE.ShapeGeometry(peakShape), new THREE.MeshBasicMaterial({ color: 0xf4f6fa, side: THREE.DoubleSide })); mountain.rotation.y = back; mountain.position.set(lx, y0 + 0.077, 0.11); mountain.userData.noShadow = true; hd.add(mountain);
  const near = extZ + 0.0035;
  print(hd, 'LASERGRAPHICS', { w: 0.185, h: 0.032, x: X(-0.165), y: y1 - 0.11, z: near, style: '900' });
  print(hd, 'Applied', { w: 0.085, h: 0.026, x: X(-0.15), y: y1 - 0.165, z: near }); print(hd, 'Medical', { w: 0.05, h: 0.014, x: X(-0.133), y: y1 - 0.184, z: near });
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.016, -0.022), new THREE.Vector2(0.004, 0.028), new THREE.Vector2(0.018, -0.022)])), mountain.material); sail.position.set(X(-0.215), y1 - 0.168, near); sail.userData.noShadow = true; hd.add(sail);
  ([['Qualcomm', -0.09, 0.035, 0.07], ['JOHN DEERE', -0.11, 0.075, 0.085], ['BAL SEAL ENGINEERING', -0.11, 0.12, 0.11], ['Western Digital', -0.2, 0.15, 0.085], ['BOEING', -0.11, 0.2, 0.08], ['Parker MEGGITT', -0.2, 0.235, 0.09], ['THRIFTYBOT', -0.2, 0.3, 0.075], ['CODE ORANGE', -0.11, 0.36, 0.1]] as [string, number, number, number][])
    .forEach(([t, d, y, w]) => print(hd, t, { w, h: 0.018, x: X(d), y: y1 - y, z: -near, rotY: Math.PI }));
  const extLid = sheet(hd, [0.27, 0.006, 2 * extZ + 0.02], [X(-0.135), y1 + 0.004, 0], frost, edge); extLid.userData.fuelNoContact = true;
  for (let i = 1; i < 9; i++) box(extLid, 0.27, 0.0065, 0.002, edge, 0, 0, -extZ + i * extZ / 4.5).userData.noShadow = true;
  box(hd, 0.018, 0.03, 2 * extZ + 0.006, teal, X(-0.004), bt + 0.0, 0); rivets(hd, line([X(0.006), bt, -extZ * 0.95], [X(0.006), bt, extZ * 0.95], 7), 'x', black, 0.004, 0.003);
  hw.cable(hd, [[X(-0.02), bt + 0.02, -extZ + 0.1], [X(-0.012), bt + 0.019, -0.08], [X(-0.012), bt + 0.02, 0.08], [X(-0.03), bt + 0.03, extZ - 0.1]], wires.black, 0.005);
  hw.kraken(hd, X(-0.075), bt + 0.05, -extZ + 0.07, 'z', -1); hw.kraken(hd, X(-0.075), bt + 0.05, extZ - 0.07, 'z', 1);
  it.run(drum(hd, 0.0235, 2 * extZ - 0.014, rubber, X(-0.036), bt - 0.034, 0, { cap: alu, shaft: steel, collar: 0.03 }));
  const upper = it.run(drum(hd, 0.017, 2 * extZ - 0.02, rubber, X(-0.105), bt + 0.03, 0, { cap: black, shaft: steel })); for (const z of [-0.1, -0.03, 0.04, 0.11]) cyl(upper, 0.0195, 0.024, z === 0.04 ? white : black, 0, 0, z, 'z', 18);
  const sw = it.swing(X(-0.06), bt - 0.03, 2.6, -1.15), sl = 0.128;
  for (const s of [-1, 1]) {
    roundPlate(sw, [[side * -0.014, -0.014], [side * 0.05, -0.03], [side * (sl - 0.02), -0.022], [side * (sl + 0.016), -0.012], [side * (sl + 0.016), 0.014], [side * (sl - 0.03), 0.004], [side * 0.05, 0.006], [side * -0.014, 0.016]], 0.012, 0.007, black, s * (extZ - 0.03));
    cyl(sw, 0.0115, 0.004, alu, side * sl, 0, s * (extZ - 0.0245), 'z', 18); cyl(sw, 0.005, 0.007, black, side * sl, 0, s * (extZ - 0.0245), 'z', 6);
  }
  it.run(drum(sw, 0.0155, 2 * extZ - 0.075, rubber, side * sl, 0, 0, { cap: alu, shaft: steel, collar: 0.02 }), 1.4);

  const hl = L * 0.78, hx = xb(-0.055), hopH = H - bt - 0.05;
  const fill = fillBlock(k.visual, { x: hx, y0: bt + 0.03, length: hl * 0.97, width: W * 0.93, height: hopH * 0.95, color: FUEL, capacity: c.hopperCapacity });
  const pile = hopperStow({ x: hx, y0: bt + 0.03, length: hl * 0.88, width: W * 0.86, height: hopH, r: FUEL_R });
  let out = 0;
  const drop = deployJoint('sandspit-3476', 5);
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [xb(L / 2 - 0.045), bt + 0.1, W / 2 - 0.02],
    // Robot code, IntakeManager PUSHING_UP: squeezes the intake in on the load until it stalls, backs off, squeezes again.
    // The team calls it a compactor (Chief Delphi 516875). How far and how fast [EST].
    shootIntake: { kind: 'retract', to: 0, after: .9, time: 2.6 },
    flow: {
      intake: it.intake, stow: pile.stow,
      // Lanes across the width: along the spiky floor, up the face of the stacked rollers, over the drum.
      feed: dumperFeed(k.visual, 'sandspit-3476'),
    },
    update(s) {
      db.update(s); pile.setFill(s.fill); fill.set(s.fill);
      out = drop(out, s.enabled || s.deployed ? s.out ?? 1 : 0, s.dt); it.update(s, out);
      const fs = flywheelSpeed(s), feed = s.firing > 0 || s.intaking ? 25 : 0;
      for (const d of discs) spin(d, -fs, s.dt);
      for (const r of [...stack, ...floor]) spin(r, -f * feed, s.dt);
      donor?.update(s);
    },
  };
});
