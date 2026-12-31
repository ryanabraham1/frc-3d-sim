import { mechanismSpeeds } from '@engine/robot/mechanismSpeeds';
import { ARM_SWING_RATE, armJoint, scoringSlew } from '@engine/robot/scoringReadiness';
import * as THREE from 'three';
import type { TeamRobot } from '@engine/core/season';
import { approach, bar, box, controller, decal, drivebase, lattice, link, mat, pivot, plate, pointIn, registerRobotModel, roller, sidePlates, spin, tubeMat, underBumperIntake, wheelShaft, wire, overRollers, underBumperEntry, type ModelKit, type RobotAnimState } from '@engine/robot/models';
import { belt, camera, motor } from '@engine/robot/mechanicalDetail';
import { inch } from '@engine/units';
import { build, normalizeCrescendoConfig } from './config';
import './madtown1323';
import './tidepod4414';

/** Flywheels spool up when enabled, peak right after a shot. */
const flywheel = (s: RobotAnimState): number => (s.enabled ? 40 + 50 * s.firing : 0);

// ── 118 Robonauts TWISTER (2024 Twister Technical Binder, Chief Delphi CAD release; TBA 2024 photos): 27 × 27 in gold
//    box-tube frame, dual-sided roller dust-pan intake that lifts the NOTE straight up through the open belly into a
//    turret on an 11 in ring centered in the robot. Electronics "pods" (PDH, roboRIO, CANivore) sit on both sides of
//    the turret and carry its mounting plate. On the turret: white pocketed truss side plates, a leadscrew-pitched
//    shooter with eight 2 in wheels, and a gold truss diverter arm for the AMP / TRAP on top. Climb: gold truss "chain
//    arms" with red hooks folded down along both sides, and "skis" (truss towers with wheels) at the back corners. ──
registerRobotModel('twister-118', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop;
  const goldTube = tubeMat(0xc9962b), gold = mat(0xc9962b, { metal: 0.65, rough: 0.35 });
  const white = mat(0xeef0f2, { metal: 0.1, rough: 0.5 }), red = mat(0xc8242b, { rough: 0.5 });
  const black = mat(0x16171a, { metal: 0.3, rough: 0.6 }), gray = mat(0x8d9299, { metal: 0.5 });
  const db = drivebase(k, { tube: goldTube, motorRing: 0xc9962b, crossRails: [] });
  const intake = underBumperIntake(k, { n: 2, width: c.intake.width });
  // The other half of the dual-sided dust pan (front): a 1.25 in silicone roller under the bumper and white guides.
  // [The simulator captures NOTES on the back mouth only.]
  const front = k.groundSide === 1 ? -1 : 1;
  const frontRoller = roller(k.visual, 0.016, c.intake.width, gray, front * (k.fp.length / 2 + 0.015), 0.06);
  for (const sz of [-1, 1]) plate(k.visual, [[front * (L / 2 - 0.12), bt - 0.01], [front * (k.fp.length / 2 + 0.03), 0.03], [front * (k.fp.length / 2 + 0.03), 0.09], [front * (L / 2 - 0.12), bt + 0.03]], 0.006, white, sz * (c.intake.width / 2 + 0.006));

  // Electronics pods: gold 1×1 box frames on both sides of the turret, from the frame rails up to the turret deck.
  const deckY = bt + 0.17;
  const podZ0 = 0.18, podZ1 = W / 2 - 0.035, podX = 0.2;
  for (const sz of [-1, 1]) {
    for (const x of [-podX, podX]) for (const z of [podZ0, podZ1]) bar(k.visual, [x, bt - 0.02, sz * z], [x, deckY, sz * z], 0.025, goldTube);
    for (const z of [podZ0, podZ1]) bar(k.visual, [-podX, deckY, sz * z], [podX, deckY, sz * z], 0.025, goldTube);
    for (const x of [-podX, podX]) bar(k.visual, [x, deckY, sz * podZ0], [x, deckY, sz * podZ1], 0.025, goldTube);
    box(k.visual, podX * 2, 0.004, podZ1 - podZ0, mat(0x2b2d31, { opacity: 0.6 }), 0, bt + 0.02, sz * (podZ0 + podZ1) / 2);
    for (let i = 0; i < 4; i++) controller(k.visual, -0.14 + i * 0.09, bt + 0.025, sz * (podZ0 + podZ1) / 2, [0x39ff6a, 0x3b8bff, 0x39ff6a, 0xff3b3b][i]);
    box(k.visual, 0.15, 0.03, 0.1, mat(0x8b1d1d), 0, bt + 0.09, sz * (podZ0 + podZ1) / 2); // PDH / roboRIO shelf
    wire(k.visual, [[-0.12, bt + 0.05, sz * podZ0], [0, bt + 0.12, sz * (podZ0 + 0.04)], [0.12, bt + 0.05, sz * podZ0]], 0xd23a2a, 0.005);
  }
  // Turret deck: gold plate bridging the pods with the bearing ring on top; energy-chain twist capsule underneath.
  const ringR = inch(5.5);
  box(k.visual, podX * 2 + 0.03, 0.006, podZ0 * 2 + 0.03, gold, 0, deckY + 0.003, 0);
  const capsule = new THREE.Mesh(new THREE.TorusGeometry(ringR - 0.02, 0.025, 8, 36), mat(0xb7bcc3, { metal: 0.3 }));
  capsule.rotation.x = Math.PI / 2; capsule.position.set(0, deckY - 0.035, 0); k.visual.add(capsule);
  // Elevator rollers that turn the NOTE up into the turret (2 in flex wheels) under the deck.
  const lift = [roller(k.visual, 0.025, 0.3, black, -0.05, bt + 0.06), roller(k.visual, 0.025, 0.3, black, 0.05, bt + 0.06)];
  motor(k.visual, podX + 0.04, bt + 0.05, 0.1); // turret Kraken on the chassis, chain to the ring
  belt(k.visual, [podX + 0.04, bt + 0.05], [ringR * 0.9, deckY + 0.01], 0.1, 0.012);

  // Turret: everything above the ring yaws.
  const t = k.turret;
  t.position.set(0, deckY + 0.006, 0);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.012, 8, 40), gold);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.012; t.add(ring);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(ringR - 0.01, ringR - 0.01, 0.01, 36), white);
  disc.position.y = 0.02; t.add(disc);
  const hh = H - t.position.y - 0.02;
  // White pocketed truss side plates rising from the ring to the shooter pivot.
  const spts: [number, number][] = [[-0.13, 0.02], [0.12, 0.02], [0.16, hh * 0.45], [0.07, hh - 0.02], [-0.1, hh], [-0.16, hh * 0.5]];
  const holes: [number, number, number][] = [];
  // Dense pocketing (the CAD's white plates are mostly holes): staggered rows of pockets inside the outline.
  for (let row = 0, y = 0.06; y < hh - 0.04; row++, y += 0.042) for (let x = -0.1 + (row % 2) * 0.021; x < 0.11; x += 0.042) if (Math.abs(x) < 0.12 - Math.abs(y - hh * 0.5) * 0.12) holes.push([x, y, 0.016]);
  sidePlates(t, spts, 0.12, white, holes, 0.008);
  for (const [x, y] of [[-0.11, 0.05], [0.1, 0.05], [-0.08, hh - 0.03], [0.05, hh - 0.04]] as const) box(t, 0.018, 0.018, 0.24, gold, x, y, 0);
  // Passive carbon rollers + active feeder that reorient the NOTE on its way up.
  const feed = [roller(t, 0.015, 0.22, black, -0.02, 0.07), roller(t, 0.02, 0.22, gray, 0.04, 0.13), roller(t, 0.015, 0.22, black, -0.03, 0.18)];
  // Shooter: pivots at the back top of the plates, leadscrew pitch from the turret disc.
  const shooter = pivot(t, -0.06, hh - 0.06);
  sidePlates(shooter, [[-0.04, -0.06], [0.2, -0.06], [0.24, 0], [0.2, 0.07], [-0.04, 0.07]], 0.105, white, [[0.08, 0, 0.022]], 0.006);
  const wheels = [
    wheelShaft(shooter, 0.15, 0.033, { n: 4, r: 0.0254, w: 0.022, span: 0.17, colors: [0x2c2e33] }),
    wheelShaft(shooter, 0.15, -0.033, { n: 4, r: 0.0254, w: 0.022, span: 0.17, colors: [0x2c2e33] }),
  ];
  for (const sz of [-1, 1]) { motor(shooter, 0.05, 0.0, sz * 0.14, 0x57ba6b); belt(shooter, [0.05, 0], [0.15, 0.033], sz * 0.115, 0.012); }
  box(shooter, 0.03, 0.12, 0.21, gold, -0.035, 0.005, 0);
  const held = pivot(shooter, 0.06, 0);
  const screw = link(t, 0.006, mat(0xc0c4ca, { metal: 0.8 }));
  box(t, 0.05, 0.05, 0.05, gray, 0.1, 0.05, 0.0); // Falcon on the leadscrew nut
  const screwBase = new THREE.Vector3(0.1, 0.075, 0), screwTop = new THREE.Vector3();
  // Diverter: gold truss arm with red sprockets on the top of the turret; folds back, swings forward for AMP / TRAP.
  const div = pivot(t, -0.1, hh + 0.005);
  lattice(div, [0, -0.02, -0.07], [0.24, 0, 0], [0, 0.04, 0], { cells: 4, w: 0.012, m: gold, zig: true });
  lattice(div, [0, -0.02, 0.07], [0.24, 0, 0], [0, 0.04, 0], { cells: 4, w: 0.012, m: gold, zig: true });
  for (let i = 1; i < 4; i++) box(div, 0.012, 0.012, 0.14, gold, i * 0.08, 0.02, 0);
  for (const x of [0, 0.24]) {
    for (const sz of [-1, 1]) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 18), red);
      sp.rotation.x = Math.PI / 2; sp.position.set(x, 0, sz * 0.08); div.add(sp);
    }
  }
  sidePlates(div, [[0.22, -0.03], [0.32, -0.05], [0.33, 0.03], [0.22, 0.03]], 0.075, white);
  box(div, 0.1, 0.05, 0.004, white, 0.27, 0.0, 0.08);
  decal(div, 'ROBONAUTS', { w: 0.09, h: 0.022, color: '#c8242b', background: '#ffffff', x: 0.27, y: 0.0, z: 0.0825 });
  const divRollers = [roller(div, 0.02, 0.14, black, 0.29, -0.02), roller(div, 0.012, 0.14, gray, 0.32, 0.01)];
  motor(t, -0.1, hh - 0.04, -0.15);

  // Climb, per side: a chain arm pivoting on a truss tower at the back and folded forward along the frame rail (red
  // hook at the front), and a ski tower with a wheel on top at the back corner.
  const towerX = -L / 2 + 0.06, pvY = bt + 0.2;
  const chainArms: THREE.Group[] = [], skis: THREE.Group[] = [];
  const armLen = L - 0.13, stow = -Math.asin((pvY - bt - 0.035) / armLen);
  for (const sz of [-1, 1]) {
    const z = sz * (W / 2 - 0.02);
    plate(k.visual, [[towerX - 0.05, bt - 0.02], [towerX + 0.07, bt - 0.02], [towerX + 0.02, pvY + 0.03], [towerX - 0.03, pvY + 0.03]], 0.006, gold, z, [[towerX + 0.005, bt + 0.06, 0.018]]);
    const arm = pivot(k.visual, towerX, pvY, z - sz * 0.012);
    lattice(arm, [0, -0.022, 0], [armLen, 0, 0], [0, 0.044, 0], { cells: 9, w: 0.013, m: gold, zig: true });
    plate(arm, [[armLen - 0.02, -0.02], [armLen + 0.04, -0.02], [armLen + 0.07, 0.05], [armLen + 0.04, 0.09], [armLen + 0.01, 0.05], [armLen - 0.02, 0.02]], 0.01, red);
    motor(arm, 0.02, 0, -sz * 0.03, 0x57ba6b);
    chainArms.push(arm);
    const ski = pivot(k.visual, towerX + 0.02, bt + 0.02, sz * (W / 2 - 0.11));
    const skiLen = H - bt - 0.08;
    lattice(ski, [-0.02, 0, 0], [0, skiLen, 0], [0.04, 0, 0], { cells: 7, w: 0.012, m: gold, zig: true });
    const sw = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 18), white);
    sw.rotation.x = Math.PI / 2; sw.position.set(0, skiLen, 0); ski.add(sw);
    ski.rotation.z = -0.12;
    skis.push(ski);
  }
  camera(k.visual, podX, deckY + 0.02, W * 0.32);

  let tilt = 0, divAng = 0.1, arms = stow;
  const swing = armJoint('twister-118', 'wrist');
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    lightAt: [podX, deckY + 0.03, -(podZ0 + podZ1) / 2],
    // Under the bumper, between the flex-wheel lift rollers under the deck, up the turret's feeders into the shooter.
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, k.groundSide > 0 ? [lift[1], lift[0]] : lift, 0.03), ...overRollers(k, feed, 0.025)] },
    update(s) {
      db.update(s); intake.update(s);
      tilt = scoringSlew(tilt, s.hood - 0.6, ARM_SWING_RATE, s.dt, 10); shooter.rotation.z = tilt;
      screw.set(screwBase, pointIn(t, shooter, 0.12, -0.06, 0, screwTop));
      divAng = swing(divAng, (s.amp ?? s.passing) || s.climb > 0.1 ? -0.55 : 0.1, s.dt); div.rotation.z = divAng;
      // Chain arms swing up to reach the chain, then winch down (climb 0.25) to lift the robot.
      arms = approach(arms, s.climb > 0.1 ? stow + (1.5 - stow) * Math.min(1, s.climb * 1.15) : stow, 4, s.dt);
      for (const a of chainArms) a.rotation.z = arms;
      for (const ski of skis) ski.rotation.z = approach(ski.rotation.z, s.climb > 0.1 ? 0.35 : -0.12, 4, s.dt);
      const fs = flywheel(s);
      spin(wheels[0], -fs, s.dt); spin(wheels[1], fs, s.dt);
      const feedRate = s.intaking ? 25 : s.firing > 0 ? 30 : 0;
      for (const r of [...feed, ...lift]) spin(r, feedRate, s.dt);
      spin(frontRoller, s.intaking && s.enabled ? 28 : 0, s.dt);
      for (const r of divRollers) spin(r, (s.amp ?? s.passing) ? -25 : 0, s.dt);
    },
  };
});

export function additionalCrescendoTeamRobots(): TeamRobot[] {
  return [
    { id: 'madtown-2024-1323', team: 1323, name: 'MadTown 2024',
      description: '1323 MadTown Robotics. Low, fast ground-intake SPEAKER cycler: a short blue shooter pivoting at mid-robot between the climber arms; for the AMP it tips up and a folding roller box swings over the top to turn the NOTE into the opening. Two gas-sprung outer beams climb the chain. Simulator estimates: 5.2 m/s drive, 10 m/s² acceleration, 1.5 s per climb level.',
      source: 'https://www.youtube.com/watch?v=chskc15AZ9o — Behind the Bumpers; Newton qualification 101; TBA 2024 pit photo; performance [EST]',
      config: config(1323, 'madtown-2024-1323', false, 5.2, 10, 1.5, 24, 24) },
    { id: 'twister-118', team: 118, name: 'Twister',
      description: '118 Robonauts. 27 in square robot with a dual-sided dust-pan intake feeding up through the belly into a 420° turret: eight-wheel leadscrew-pitched shooter, AMP/TRAP diverter arm, chain arms + skis climb. About 3.5 s to climb (reveal video); 4.8 m/s drive is a simulator estimate; trades sprint speed for aiming freedom.',
      source: 'https://www.chiefdelphi.com/t/2024-robonauts-cad-and-code-release/478131 — 2024 Twister Technical Binder; TBA 2024 photos',
      config: config(118, 'twister-118', true, 4.8, 8.8, 2.1, 25, 25, 27) },
    { id: 'tidepod-4414', team: 4414, name: 'TIDEPOD',
      description: '4414 HighTide. Under-bumper intake feeding straight into a pitching eight-flywheel shooter; for the AMP / TRAP the shooter tips up and passes the NOTE to a roller carriage on a leaning teal elevator, which drops it out over the intake end; spring hooks for the chain. Simulator estimates: 25 in stowed (from the match photo), 5.0 m/s drive, 11 m/s² acceleration and 1.8 s per climb level.',
      source: 'https://www.youtube.com/watch?v=bmybbP0aJqo — Behind the Bumpers; Las Vegas qualification 46; TBA 2024 match photo',
      config: config(4414, 'tidepod-4414', false, 5.0, 11, 1.8, 25, 25) },
  ];
}

// Dimensions / timing / drive tuning [EST] unless noted; capabilities follow the team resources.
function config(team: number, model: string, turret: boolean, speed: number, accel: number, climb: number, height: number, intake: number, frame?: number) {
  const c = build({ ground: true, source: true, shooter: 'pivot', aim: turret ? 'turret' : 'align', amp: true, climb: 2 });
  c.teamNumber = team; c.model = model; c.maxSpeed = speed; c.maxAccel = accel;
  c.height = inch(height); c.launcher.height = inch(height - 2); c.intake.width = inch(intake);
  if (frame) c.frameLength = c.frameWidth = inch(frame); // Twister: 27 × 27 in (binder)
  c.climber.secondsPerLevel = mechanismSpeeds(model).climb ?? climb;
  return normalizeCrescendoConfig(c);
}
