import { ARM_SWING_RATE, scoringActuator, scoringSlew } from '@engine/robot/scoringReadiness';
import { buildSkyfall1114 } from './skyfall1114';
import * as THREE from 'three';
import { buildSnoopy6036 } from './snoopy6036';
import { buildPresto6328 } from './presto6328';
import type { TeamRobot } from '@engine/core/season';
import { approach, bar, box, decal, drivebase, mat, overRollers, pivot, plate, registerRobotModel, roller, sidePlates, spin, tube, tubeMat, underBumperEntry, underBumperIntake, wheelShaft, type ModelKit, type RobotAnimState } from '@engine/robot/models';
import { motor } from '@engine/robot/mechanicalDetail';
import { inch, lb } from '@engine/units';
import { build, normalizeCrescendoConfig } from './config';

/**
 * Three more real 2024 CRESCENDO robots, drawn in the clean flat style of the reference (solid colours, only the
 * parts that carry load). All three put the floor intake under the back bumper and the shooter on a pivoting arm at
 * the front, fed by a short conveyor up the tower, so the arm angle follows `s.hood` like the other pivot robots.
 *
 *  - 1114 Simbotics SKYFALL: red anodized frame, black triangular gusset plates (GM / WCP / GoBeyond), three white
 *    rollers on the arm (TBA / CD reveal photo), hooks that rise from the tower.
 *  - 2910 Jack in the Bot TYPHOON: a TURRET robot (CD tech binder thread: any-angle feed into a turret platter), silver
 *    frame with green brackets, climber gearbox on the frame. The other two use a pivoting shooter arm.
 *  - 581 Blazing Bulldogs TITAN: 25.5 × 28.5 in black frame, tall pocketed black tower, rear shooter pivot and long
 *    hook arms (the CD CAD release write-up and the CAD renders).
 */

const flywheel = (s: RobotAnimState): number => (s.enabled ? 40 + 50 * s.firing : 0);
const armAngle = (s: RobotAnimState, rest: number): number => (s.climb > 0.2 ? 0 : (s.amp ?? s.passing) ? 1.75 : s.enabled && (s.aiming || s.firing > 0) ? s.hood : rest);

registerRobotModel('skyfall-1114', buildSkyfall1114);

// ── 2910 TYPHOON (CD tech binder thread + TBA 2024 photos): a TURRET robot. A low silver frame with green corner brackets
//    and a black sponsor deck; the NOTE goes under the bumper, up a belly conveyor and is fed from any angle (two entry
//    points, "teacup" rollers) into a turret platter on a bearing ring. On the platter: pocketed silver side plates, a
//    shooter that pitches on its pivot with banks of black wheels, and big black pulleys with chain/belt drive; climber
//    hooks on posts at the front corners. ──
registerRobotModel('typhoon-2910', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop;
  const silver = mat(0xc6ccd3, { metal: 0.75, rough: 0.3 }), silverTube = tubeMat(0xc6ccd3), black = mat(0x141518, { metal: 0.3, rough: 0.5 }), red = mat(0xc8242b, { rough: 0.5 }), green = mat(0x2e8f4e, { rough: 0.5 });
  const base = drivebase(k, { tube: silverTube, motorRing: 0x2e8f4e });
  const intake = underBumperIntake(k, { n: 3 });
  box(k.visual, L * 0.94, 0.006, W * 0.9, black, 0, bt + 0.004, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(k.visual, 0.07, 0.06, 0.07, green, sx * (L / 2 - 0.06), bt + 0.03, sz * (W / 2 - 0.06));
  // Turret deck: two silver pocketed pods on the frame carry a plate with the bearing ring on top.
  const deckY = bt + 0.15, podX = 0.2, podZ0 = 0.12, podZ1 = W / 2 - 0.04;
  for (const sz of [-1, 1]) {
    for (const x of [-podX, podX]) for (const z of [podZ0, podZ1]) bar(k.visual, [x, bt, sz * z], [x, deckY, sz * z], 0.024, silverTube);
    plate(k.visual, [[-podX, bt], [podX, bt], [podX, deckY], [-podX, deckY]], 0.006, silver, sz * podZ1, [[-0.1, bt + 0.07, 0.02], [0, bt + 0.07, 0.02], [0.1, bt + 0.07, 0.02]]);
  }
  box(k.visual, podX * 2 + 0.03, 0.006, podZ1 * 2, silver, 0, deckY + 0.003, 0);
  for (const sz of [-1, 1]) motor(k.visual, -podX - 0.04, bt + 0.07, sz * 0.1, 0x2a6fe0);
  // Belly conveyor from the back intake up to the turret's feed ("teacup" rollers).
  const conveyor: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) conveyor.push(roller(k.visual, 0.0127, 0.3, black, -L / 2 + 0.07 + i * 0.06, bt + 0.04 + i * 0.03, 0));
  // Turret: everything on the platter yaws with the aim.
  // Spectrum row 250 / 2024 released assembly + TBA pit photo: wide drum, blue hubs, rear goalpost.
  // https://2910.onshape.com/documents/b05af223ad0d2a358074cc0a/v/0769959730f43a1859a1f370/e/9d8b5a55e5c746878f41c2bc
  const shooterHalf = W * .29;
  const t = k.turret;
  t.position.set(0, deckY + 0.006, 0);
  const ringR = inch(6);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.012, 8, 40), green);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.012; t.add(ring);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(ringR - 0.01, ringR - 0.01, 0.012, 36), silver);
  disc.position.y = 0.022; t.add(disc);
  const hh = H - t.position.y - 0.03;
  const holes: [number, number, number][] = [];
  for (let row = 0, y = 0.05; y < hh - 0.03; row++, y += 0.045) for (let x = -0.09 + (row % 2) * 0.022; x < 0.1; x += 0.045) holes.push([x, y, 0.017]);
  sidePlates(t, [[-0.14, 0.02], [0.13, 0.02], [0.15, hh * 0.5], [0.06, hh], [-0.1, hh - 0.01], [-0.16, hh * 0.45]], shooterHalf + .014, silver, holes, 0.008);
  box(t, 0.02, 0.02, 0.26, silver, -0.1, 0.05, 0);
  const feed = [roller(t, 0.015, 0.2, black, -0.02, 0.07), roller(t, 0.02, 0.2, black, 0.04, 0.12)];
  // Shooter: pitches on a pivot between the plates; banks of black wheels, big black pulleys on the sides.
  const shooter = pivot(t, -0.06, hh - 0.07);
  sidePlates(shooter, [[-0.04, -0.06], [0.2, -0.06], [0.24, 0], [0.2, 0.07], [-0.04, 0.07]], shooterHalf, silver, [[0.08, 0, 0.022]], 0.006);
  const wheels = [
    wheelShaft(shooter, 0.15, 0.033, { n: 4, r: inch(2), w: 0.055, span: shooterHalf * 1.7, colors: [0x49a8ce, 0x23262b, 0x23262b, 0x49a8ce] }),
    wheelShaft(shooter, 0.15, -0.033, { n: 4, r: inch(2), w: 0.055, span: shooterHalf * 1.7, colors: [0x49a8ce, 0x23262b, 0x23262b, 0x49a8ce] }),
  ];
  const pulleys: THREE.Mesh[] = [];
  for (const sz of [-1, 1]) {
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 28), black);
    pl.rotation.x = Math.PI / 2; pl.position.set(0.04, 0.0, sz * (shooterHalf + .025)); shooter.add(pl); pulleys.push(pl);
    motor(shooter, 0.12, -0.05, sz * (shooterHalf + .04), 0x2a6fe0);
  }
  box(shooter,.27,.008,shooterHalf*2,silver,.08,.085,0);
  const held = pivot(shooter, 0.06, 0);
  // Climb: two chain hooks on telescoping posts at the front corners.
  const hanger = new THREE.Group();
  k.visual.add(hanger);
  for (const sz of [-1, 1]) {
    const hx = L / 2 - 0.1, hz = sz * (W / 2 - 0.06);
    tube(k.visual, [hx, bt + 0.01, hz], [hx, H - 0.12, hz], 0.024, silver);
    tube(hanger, [hx, H - 0.3, hz], [hx, H - 0.06, hz], 0.01, silver);
    box(hanger, 0.012, 0.07, 0.03, red, hx, H - 0.02, hz);
    box(hanger, 0.05, 0.012, 0.03, red, hx - 0.02, H + 0.015, hz);
  }
  // Joined goalpost above the shooter; its feet remain on the frame and its top follows the climb.
  bar(hanger,[L/2-.1,H+.015,-(W/2-.06)],[L/2-.1,H+.015,W/2-.06],.016,black);
  let tilt = 0;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    lightAt: [podX, deckY + 0.03, -(podZ0 + podZ1) / 2],
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, conveyor, 0.03), ...overRollers(k, feed, 0.025)] },
    update(s) {
      base.update(s); intake.update(s);
      tilt = scoringSlew(tilt, s.enabled && (s.aiming || s.firing > 0) ? s.hood : 0, ARM_SWING_RATE, s.dt, 10);
      shooter.rotation.z = tilt;
      for (const w of wheels) spin(w, flywheel(s) * (w === wheels[0] ? -1 : 1), s.dt);
      for (const pl of pulleys) pl.rotation.z += flywheel(s) * s.dt * 0.3;
      for (const r of [...conveyor, ...feed]) spin(r, s.intaking || s.firing > 0 ? -22 : 0, s.dt);
      hanger.position.y = approach(hanger.position.y, s.climb > 0.5 ? inch(10) : s.climb > 0.1 ? inch(2) : 0, 10, s.dt);
    },
  };
});

// ── 581 TITAN (TBA 2024 photo): black bumpers, a tall SILVER perforated-tube tower with a diagonal brace, a black TITAN
//    nameplate (Google / fabworks / WCP) at its base, a purple LED strip along the top, grey shooter, long chain hooks ──
registerRobotModel('titan-581', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop;
  const black = mat(0x1a1c20, { metal: 0.35, rough: 0.5 }), blackTube = tubeMat(0x24272d), gray = mat(0x8b929b, { metal: 0.6, rough: 0.4 }), red = mat(0xc8242b, { rough: 0.5 });
  const base = drivebase(k, { tube: blackTube, motorRing: 0xc8242b });
  const intake = underBumperIntake(k, { n: 2 });
  box(k.visual, L * 0.94, 0.006, W * 0.9, gray, 0, bt + 0.004, 0);
  // Tall silver tower: two perforated uprights per side with a diagonal brace, nameplate at the base, LED strip on top.
  const px = -L * 0.06, py = H - 0.03, tz = 0.17;
  const silverTube = tubeMat(0xc6ccd3);
  for (const sz of [-1, 1]) {
    bar(k.visual, [px - 0.05, bt, sz * tz], [px - 0.05, py, sz * tz], 0.028, silverTube);
    bar(k.visual, [px + 0.07, bt, sz * tz], [px + 0.07, py, sz * tz], 0.028, silverTube);
    bar(k.visual, [L * 0.22, bt, sz * tz], [px + 0.07, py - 0.08, sz * tz], 0.026, silverTube); // diagonal brace
    bar(k.visual, [px - 0.05, py, sz * tz], [px + 0.07, py, sz * tz], 0.026, silverTube);
    bar(k.visual, [-L / 2 + 0.06, bt + 0.02, sz * tz], [px - 0.05, bt + 0.02, sz * tz], 0.026, silverTube);
    box(k.visual, 0.01, 0.01, 0.01, black, px, py, sz * tz);
  }
  decal(k.visual, 'TITAN', { w: 0.2, h: 0.07, color: '#ffffff', background: '#121315', x: px + 0.04, y: bt + 0.06, z: 0, rotY: 0 });
  decal(k.visual, 'TITAN', { w: 0.2, h: 0.07, color: '#ffffff', background: '#121315', x: px + 0.04, y: bt + 0.06, z: 0, rotY: Math.PI });
  for (const sz of [-1, 1]) {
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.012, 0.012), mat(0xb36bff, { emissive: 0x8a3be0 }));
    led.position.set(px + 0.01, py + 0.02, sz * (tz + 0.01)); k.visual.add(led);
  }
  for (const x of [-L / 2 + 0.08, L * 0.22]) bar(k.visual, [x, bt + 0.02, -tz], [x, bt + 0.02, tz], 0.025, blackTube);
  bar(k.visual, [px, py + 0.02, -tz], [px, py + 0.02, tz], 0.025, blackTube);
  const conveyor: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) conveyor.push(roller(k.visual, 0.0127, 0.3, red, -L / 2 + 0.07 + i * 0.05, bt + 0.06 + i * 0.065, 0));
  const arm = pivot(k.visual, px, py);
  const armLen = inch(16);
  sidePlates(arm, [[-0.04, -0.06], [armLen, -0.07], [armLen + 0.04, 0], [armLen, 0.07], [-0.04, 0.05]], 0.15, gray, [[0.08, 0, 0.025], [0.2, 0, 0.03]]);
  for (const [x, y] of [[0.0, -0.05], [0.0, 0.04], [armLen - 0.02, -0.06]] as const) box(arm, 0.018, 0.018, 0.3, gray, x, y, 0);
  // Queuer rollers centre the NOTE with pulsed voltage, then two compliant flywheel pairs.
  const wheels = [wheelShaft(arm, armLen, 0.042, { n: 3, r: inch(2), w: 0.04, span: 0.24, colors: [0xc8242b] }), wheelShaft(arm, armLen, -0.042, { n: 3, r: inch(2), w: 0.04, span: 0.24, colors: [0xc8242b] })];
  const feed = [roller(arm, 0.02, 0.28, mat(0xe8e8ea, { rough: 0.7 }), 0.08, 0), roller(arm, 0.02, 0.28, mat(0xe8e8ea, { rough: 0.7 }), 0.2, 0)];
  const held = pivot(arm, 0.18, 0);
  // Long climbing hooks: black tube arms pivoting on the tower sides, hooks at the ends, rise to the chain.
  const hookArms: THREE.Group[] = [];
  for (const sz of [-1, 1]) {
    const z = sz * (tz + 0.03);
    const a = pivot(k.visual, -L * 0.2, bt + 0.05, z);
    bar(a, [0, 0, 0], [L * 0.45, 0.0, 0], 0.024, blackTube);
    box(a, 0.012, 0.07, 0.03, red, L * 0.45, 0.03, 0);
    box(a, 0.05, 0.012, 0.03, red, L * 0.45 - 0.02, 0.065, 0);
    hookArms.push(a);
  }
  let ang = 0;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held,
    lightAt: [px, py + 0.06, 0],
    flow: { intake: () => [...underBumperEntry(k, inch(1)), ...overRollers(k, conveyor, 0.03), ...overRollers(k, feed, 0.02)] },
    update(s) {
      base.update(s); intake.update(s);
      ang = scoringSlew(ang, armAngle(s, 0.12), ARM_SWING_RATE, s.dt, 8);
      arm.rotation.z = ang;
      for (const w of wheels) spin(w, flywheel(s) * (w === wheels[0] ? -1 : 1), s.dt);
      for (const r of [...conveyor, ...feed]) spin(r, s.intaking || s.firing > 0 ? -22 : 0, s.dt);
      // Hooks lie along the frame, then swing up to reach the chain.
      for (const a of hookArms) a.rotation.z = approach(a.rotation.z, s.climb > 0.5 ? 1.15 : s.climb > 0.1 ? 0.5 : 0.0, 5, s.dt);
    },
  };
});

registerRobotModel('snoopy-6036', k => buildSnoopy6036(k));

registerRobotModel('presto-6328', k => buildPresto6328(k));

// Roti fallback follows the supplied CAD and BREAD's 2024 page/photo:
// silver two-stage elevator, orange rollers, rear pickup, front pitching shooter.
registerRobotModel('roti-5940', (k: ModelKit) => {
  const silver = tubeMat(0xbfc5cc), black = mat(0x202226), orange = mat(0xe96b1b);
  const base = drivebase(k), intake = underBumperIntake(k, { n: 3 });
  const stage = new THREE.Group(); k.visual.add(stage);
  const carriage = new THREE.Group(); stage.add(carriage);
  for (const z of [-.27,.27]) {
    bar(k.visual,[.09,.16,z],[.09,.78,z],.03,silver);
    bar(stage,[.09,.3,z],[.09,.84,z],.022,silver);
  }
  bar(carriage,[.09,.70,-.27],[.09,.70,.27],.02,silver);
  const head = pivot(carriage,.09,.70);
  sidePlates(head,[[-.12,-.06],[.38,-.06],[.38,.06],[-.12,.06]],.16,black);
  const wheels = [roller(head,.05,.30,orange,.32,.035),roller(head,.04,.30,black,.24,-.035)];
  const held = pivot(head,.1,0);
  return { replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'], heldAnchor:held,
    flow:{intake:()=>[...underBumperEntry(k,inch(1)),...overRollers(k,wheels,.025)]},
    update(s) { base.update(s); intake.update(s);
      const lift=s.climb>.5?.62:(s.amp ?? s.passing)?.4304:.015; stage.position.y=lift/2; carriage.position.y=lift/2;
      head.rotation.z=(s.amp ?? s.passing)?-.419:s.aiming||s.firing>0?s.hood:.471;
      for(const w of wheels)spin(w,-flywheel(s),s.dt);
    } };
});

// Domotron fallback: silver elevator with yellow hubs and a pitching conveyor,
// measured layout from supplied CAD and 604's TBA 2024 photos. Motion is fitted.
registerRobotModel('domotron-604', (k: ModelKit) => {
  const silver=mat(0xaeb5bd,{metal:.65}), yellow=mat(0xe7ba22), black=mat(0x17191c), W=k.config.frameWidth;
  const base=drivebase(k,{tube:silver}), intake=underBumperIntake(k,{n:4});
  for(const z of [-W*.36,W*.36])bar(k.visual,[.12,.15,z],[.12,.65,z],.025,silver);
  const carriage=new THREE.Group();carriage.position.set(.12,.25,0);k.visual.add(carriage);
  for(const z of [-W*.28,W*.28])bar(carriage,[0,-.1,z],[0,.35,z],.025,silver);
  const head=pivot(carriage,0,0);
  sidePlates(head,[[-.16,-.03],[.22,-.03],[.3,.22],[-.16,.22]],W*.25,silver,[],.006);
  const wheels=[roller(head,.045,W*.5,black,.2,.12),roller(head,.045,W*.5,black,.25,.2)];
  for(const z of [-W*.27,W*.27])box(head,.035,.07,.02,yellow,.2,.12,z);
  return {replaces:['chassis','launcher','intakeRollers','climber'],update(s){base.update(s);intake.update(s);carriage.position.y=.25+((s.amp ?? s.passing)?.25:0)+s.climb*.18;head.rotation.z=s.aiming?s.hood-.5:0;for(const w of wheels)spin(w,s.enabled?12:0,s.dt);}};
});

// Gold RUSH fallback: yellow braced pivot shooter, rear floor intake (TBA 2024).
// CAD is preferred in browsers; all speeds and actuator timing are estimates.
registerRobotModel('gold-rush-27', (k: ModelKit) => {
  const gold=mat(0xdcb326,{metal:.4}), black=mat(0x151719), L=k.config.frameLength, W=k.config.frameWidth;
  const base=drivebase(k,{tube:gold}), intake=underBumperIntake(k,{n:3});
  for(const z of [-W*.32,W*.32]) {
    bar(k.visual,[-L*.3,.18,z],[.05,.55,z],.025,gold);
    bar(k.visual,[L*.3,.18,z],[.05,.55,z],.025,gold);
  }
  const head=pivot(k.visual,.05,.55);
  sidePlates(head,[[-.18,-.08],[.24,-.08],[.24,.2],[-.18,.2]],W*.25,gold,[],.006);
  for(const x of [-.08,.15])roller(head,.065,W*.5,black,x,.05);
  const climb=pivot(k.visual,-L*.25,.22);
  for(const z of [-W*.38,W*.38])bar(climb,[0,0,z],[.46,0,z],.025,gold);
  return {replaces:['chassis','launcher','intakeRollers','climber'],update(s){base.update(s);intake.update(s);head.rotation.z=s.aiming?s.hood-.3:0;climb.rotation.z=s.climb*1.7;}};
});

// Nik fallback (1678): silver frame, front pivot shooter with orange wheels, green over-bumper intake
// at the back under a tilted AMP/TRAP elevator (C2024-Public + TBA photos). Motion follows the CAD rig.
registerRobotModel('nik-1678', (k: ModelKit) => {
  const silver = tubeMat(0xc4c9cf), black = mat(0x1d1f22), orange = mat(0xe8742a), green = mat(0x3fae49), W = k.config.frameWidth, L = k.config.frameLength;
  const base = drivebase(k, { tube: silver });
  const head = pivot(k.visual, .02, .19);
  sidePlates(head, [[0, -.03], [.38, .05], [.38, .17], [0, .12]], W * .3, silver);
  const wheels = [roller(head, .04, W * .55, orange, .14, .07), roller(head, .04, W * .55, orange, .34, .13)];
  const arm = pivot(k.visual, -L / 2 + .03, .16);
  sidePlates(arm, [[0, -.03], [-.3, -.09], [-.3, -.02], [0, .03]], W * .4, black);
  const intakeRollers = [roller(arm, .03, W * .8, green, -.28, -.06), roller(arm, .03, W * .8, green, -.15, -.03)];
  const tower = new THREE.Group(); k.visual.add(tower);
  for (const z of [-W * .3, W * .3]) bar(k.visual, [-.12, .2, z], [-.3, .72, z], .025, silver);
  for (const z of [-W * .27, W * .27]) bar(tower, [-.25, .5, z], [-.4, .78, z], .02, silver);
  roller(tower, .03, W * .5, black, -.4, .77);
  let deploy = 0, lift = 0;
  return { replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    update(s) { base.update(s);
      deploy = approach(deploy, s.intaking ? 0 : -1.97, 7, s.dt); arm.rotation.z = deploy;
      lift = approach(lift, s.climb > 0 ? .42 : s.amp ? .303 : 0, 1, s.dt); tower.position.set(-.342 * lift, .94 * lift, 0);
      head.rotation.z = scoringActuator(head.rotation.z, s.aiming || s.firing > 0 ? Math.max(0, s.hood - .26) : 0, ARM_SWING_RATE, s.dt);
      for (const w of wheels) spin(w, -flywheel(s), s.dt); for (const r of intakeRollers) spin(r, s.intaking ? 25 : 0, s.dt);
    } };
});

// Riot fallback (1706): front rack-driven pivot shooter, back-leaning elevator carriage, two-ended under-bumper
// intake and twin telescoping hooks (public CAD + TBA photos). Motion follows the CAD rig.
registerRobotModel('riot-1706', (k: ModelKit) => {
  const silver = tubeMat(0xc0c5cb), blue = mat(0x2c5fd1), orange = mat(0xe56a24), W = k.config.frameWidth, L = k.config.frameLength;
  const base = drivebase(k, { tube: silver });
  const front = underBumperIntake(k, { n: 2 });
  const frontRoller = roller(k.visual, .028, W * .8, orange, L / 2 + .03, .07, 0); // the second mouth
  const head = pivot(k.visual, -.09, .25);
  sidePlates(head, [[0, -.05], [.38, .02], [.38, .16], [0, .14]], W * .3, blue);
  const wheels = [roller(head, .05, W * .55, orange, .36, .04), roller(head, .05, W * .55, orange, .34, .17)];
  for (const z of [-W * .4, W * .4]) bar(k.visual, [-.1, .15, z], [-.24, .66, z], .03, silver);
  const carriage = new THREE.Group(); k.visual.add(carriage); roller(carriage, .03, W * .7, blue, -.22, .6);
  const hooks = new THREE.Group(); k.visual.add(hooks);
  for (const z of [-W * .45, W * .45]) { bar(k.visual, [.12, .03, z], [.12, .38, z], .04, silver); bar(hooks, [.12, .3, z], [.12, .5, z], .025, silver); }
  let lift = 0, reach = 0;
  return { replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    update(s) { base.update(s); front.update(s);
      head.rotation.z = scoringActuator(head.rotation.z, s.aiming || s.firing > 0 ? Math.max(0, s.hood - .14) : 0, ARM_SWING_RATE, s.dt);
      lift = approach(lift, s.climb > 0 && s.climb <= .5 ? .55 : s.amp ? .3 : 0, 1.2, s.dt); carriage.position.set(-.276 * lift, .961 * lift, 0);
      reach = approach(reach, s.climb > 0 ? (s.climb > .5 ? .45 : .08) : 0, .8, s.dt); hooks.position.y = reach;
      for (const w of wheels) spin(w, -flywheel(s), s.dt); spin(frontRoller, s.intaking ? 28 : 0, s.dt);
    } };
});

// Surge fallback (3005): long black launcher pivoting at the back with an AMP diverter on its nose, two-ended
// under-bumper intake and a single telescoping hook (public CAD + reveal). Motion follows the CAD rig.
registerRobotModel('surge-3005', (k: ModelKit) => {
  const grey = tubeMat(0xa9aeb5), black = mat(0x1c1d20), W = k.config.frameWidth, L = k.config.frameLength;
  const frontRoller = roller(k.visual, .028, W * .8, grey, L / 2 + .03, .07, 0); // the second mouth
  const base = drivebase(k, { tube: grey }), intake = underBumperIntake(k, { n: 2 });
  const launcher = pivot(k.visual, -.22, .33);
  sidePlates(launcher, [[0, -.05], [.5, .1], [.52, .22], [0, .08]], W * .3, black);
  const wheels = [roller(launcher, .04, W * .55, grey, .25, .1), roller(launcher, .04, W * .55, grey, .45, .16)];
  const nose = pivot(launcher, .49, .17); box(nose, .1, .08, W * .55, black, .04, .02, 0);
  const hook = new THREE.Group(); k.visual.add(hook);
  bar(k.visual, [0, .03, -.2], [0, .45, -.25], .05, grey); bar(hook, [0, .35, -.24], [0, .75, -.28], .03, grey);
  let reach = 0;
  return { replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    update(s) { base.update(s); intake.update(s);
      launcher.rotation.z = scoringActuator(launcher.rotation.z, s.amp ? .64 : s.aiming || s.firing > 0 ? Math.max(-.15, s.hood - .32) : 0, ARM_SWING_RATE, s.dt);
      nose.rotation.z = scoringActuator(nose.rotation.z, s.amp ? -1.6 : 0, ARM_SWING_RATE, s.dt);
      reach = approach(reach, s.climb > 0 ? (s.climb > .5 ? .45 : .06) : 0, .8, s.dt); hook.position.y = reach;
      for (const w of wheels) spin(w, -flywheel(s), s.dt); spin(frontRoller, s.intaking ? 28 : 0, s.dt);
    } };
});

// Ultraviolet fallback (3847): purple frame, front pivot launcher, AmpTrap roller tower on a back-leaning
// elevator over the back under-bumper intake, slanted climber slides (public CAD + 2024-Ultraviolet code).
registerRobotModel('ultraviolet-3847', (k: ModelKit) => {
  const purple = tubeMat(0x6a2c9e), silver = tubeMat(0xc2c6cc), black = mat(0x1b1c1f), W = k.config.frameWidth;
  const base = drivebase(k, { tube: purple }), intake = underBumperIntake(k, { n: 2 });
  const launcher = pivot(k.visual, 0, .26);
  sidePlates(launcher, [[-.08, -.1], [.34, -.1], [.34, .12], [-.08, .12]], W * .24, purple);
  const wheels = [roller(launcher, .025, W * .45, black, .22, .04), roller(launcher, .025, W * .45, black, .32, .04)];
  for (const z of [-W * .36, W * .36]) bar(k.visual, [-.12, .05, z], [-.29, .68, z], .025, purple);
  const tower = new THREE.Group(); k.visual.add(tower); roller(tower, .03, W * .6, black, -.3, .65); roller(tower, .03, W * .6, black, -.24, .58);
  const slides = new THREE.Group(); k.visual.add(slides);
  for (const z of [-W * .4, W * .4]) bar(slides, [.36, .18, z], [-.17, .66, z], .025, silver);
  let lift = 0, reach = 0;
  return { replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    update(s) { base.update(s); intake.update(s);
      launcher.rotation.z = scoringActuator(launcher.rotation.z, s.aiming || s.firing > 0 ? Math.min(1.26, Math.max(0, s.hood)) : s.amp ? .98 : 0, ARM_SWING_RATE, s.dt);
      lift = approach(lift, s.amp ? .226 : s.climb > 0 && s.climb <= .5 ? .075 : 0, 1.2, s.dt); tower.position.set(-.259 * lift, .966 * lift, 0);
      reach = approach(reach, s.climb > .5 ? .35 : 0, .7, s.dt); slides.position.set(-.748 * reach, .663 * reach, 0);
      for (const w of wheels) spin(w, -flywheel(s), s.dt);
    } };
});

// Nocturne fallback (3467): dark tower at the front carrying an arm with the black shooter head and chain
// hooks; back under-bumper intake below the stowed head (public CAD, Skip-5.14-Nocturne code, TBA photo).
registerRobotModel('nocturne-3467', (k: ModelKit) => {
  const dark = tubeMat(0x3a3d42), black = mat(0x16171a), W = k.config.frameWidth;
  const base = drivebase(k, { tube: dark }), intake = underBumperIntake(k, { n: 2 });
  for (const z of [-W * .2, W * .2]) bar(k.visual, [.17, .08, z], [.17, .52, z], .035, dark);
  const arm = pivot(k.visual, .165, .515);
  for (const z of [-W * .14, W * .14]) bar(arm, [0, 0, z], [-.39, -.13, z], .03, dark);
  const head = new THREE.Group(); head.position.set(-.39, -.13, 0); arm.add(head);
  sidePlates(head, [[-.06, -.08], [.2, -.08], [.2, .12], [-.06, .12]], W * .26, black);
  const wheels = [roller(head, .05, W * .45, black, .16, .06), roller(head, .05, W * .45, black, .05, .1)];
  let angle = 0;
  return { replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    update(s) { base.update(s); intake.update(s);
      const target = s.climb > 0 ? (s.climb > .5 ? 88 : 30) : s.amp ? 93 : s.aiming || s.firing > 0 ? Math.min(60, Math.max(0, 52 - s.hood * 180 / Math.PI)) : 0;
      angle = approach(angle, target, 230, s.dt); arm.rotation.z = -angle * Math.PI / 180;
      for (const w of wheels) spin(w, -flywheel(s), s.dt);
    } };
});

const cfg = (team: number, model: string, o: { turret?: boolean; speed: number; accel: number; climb: number; height: number; frame?: [number, number]; intake?: number; mass?: number }, level: 0 | 1 | 2 = 2) => {
  const c = build({ ground: true, source: true, shooter: 'pivot', aim: o.turret ? 'turret' : 'align', amp: true, climb: level });
  if (model === 'snoopy-6036') { c.intake.groundSide = 'front'; c.intake.stationSide = 'front'; }
  c.teamNumber = team; c.model = model; c.maxSpeed = o.speed; c.maxAccel = o.accel;
  c.height = inch(o.height); c.launcher.height = inch(o.height - 2);
  if (o.intake) c.intake.width = inch(o.intake);
  if (o.frame) { c.frameLength = inch(o.frame[0]); c.frameWidth = inch(o.frame[1]); }
  if (o.mass) c.mass = lb(o.mass);
  c.climber.secondsPerLevel = o.climb;
  return normalizeCrescendoConfig(c);
};

export function moreCrescendoTeamRobots(): TeamRobot[] {
  return [
    { id: 'snoopy-6036', team: 6036, name: 'Snoopy',
      description: '6036 Peninsula Robotics. Turret-mounted pitching shooter with integrated chain hooks and TRAP blower. Published AMP and climb poses; drive speed and actuator timing are simulator estimates.',
      source: 'User-supplied 6036.glb; 6036 2024 technical binder and FRC-2024-Public code',
      config: cfg(6036, 'snoopy-6036', { turret: true, speed: 5, accel: 10, climb: 2.5, height: 27, intake: 28, frame: [28,28] }, 2) }, // 27 in: fits under the STAGE core (27.875 in clearance)
    { id: 'presto-6328', team: 6328, name: 'Presto',
      description: '6328 Mechanical Advantage. Rear floor intake, center-pivot belt shooter, AMP backpack and chain climber. Complete team CAD with the supplied intake; published arm/climb poses. Drive speed and actuator timing are simulator estimates.',
      source: 'User-supplied 6328 intake plus official RobotCode2024Public AdvantageScope CAD; 6328 build thread and TBA photos',
      config: cfg(6328, 'presto-6328', { speed: 4.8, accel: 10, climb: 2.5, height: 24, intake: 26, frame: [26,26] }, 2) },
    { id: 'roti-5940', team: 5940, name: 'Roti',
      description: '5940 BREAD. Under-bumper floor intake, two-stage elevator and pitching pod shooter for SPEAKER, AMP and TRAP. Drive speed and actuator timing are simulator estimates.',
      source: 'User-supplied 2024 5940.glb; team5940.org/2024; BREAD 2024 CAD and Code Release',
      config: cfg(5940, 'roti-5940', { speed: 4.8, accel: 10, climb: 2.5, height: 32, intake: 28, frame: [26,28], mass: 120 }, 2) },
    { id: 'domotron-604', team: 604, name: 'Domotron',
      description: '604 Quixilver. Floor intake, elevator-mounted pitching NOTE launcher and chain climber. Drive speed and mechanism timing are simulator estimates.',
      source: 'User-supplied 2024 FRC604.glb; 604robotics.com 2024 Domotron',
      config: cfg(604, 'domotron-604', { speed: 4.8, accel: 10, climb: 2.2, height: 25, intake: 24, frame: [29.5,29.5] }, 1) },
    { id: 'gold-rush-27', team: 27, name: 'Gold RUSH',
      description: 'Team RUSH. 2024 CRESCENDO robot with a chassis-aimed pivot shooter, floor intake, AMP mechanism and chain climber. Drive performance and timing are simulator estimates.',
      source: 'User-supplied 0000_2024RobotTopLevelAssembly.STEP; Team RUSH 2024 reveal; FIRST 2024 robot name',
      config: cfg(27, 'gold-rush-27', { speed: 4.8, accel: 10, climb: 2.2, height: 25, intake: 24 }, 1) },
    { id: 'nik-1678', team: 1678, name: 'Nik',
      description: '1678 Citrus Circuits. Over-the-bumper deploying intake at the back, front shooter that pivots 15-62 degrees, tilted AMP/TRAP elevator over the intake and gas-spring climber arms. Hood, intake and elevator limits come from the team code; drive speed and climb time are simulator estimates.',
      source: 'Public Onshape 1678 2024 "Epsilon" assembly; 1678 C2024-Public code (Nik); TBA 2024 photos',
      config: cfg(1678, 'nik-1678', { speed: 5.0, accel: 11, climb: 1.8, height: 31, intake: 26, frame: [26,26] }, 2) },
    { id: 'riot-1706', team: 1706, name: 'Riot',
      description: '1706 Ratchet Rockers. Under-bumper intake that takes NOTES at both bumpers, rack-driven pivot shooter at the front, back-leaning elevator carriage for the AMP and TRAP and twin telescoping hooks. Elevator and climber travel, drive speed and timing are simulator estimates.',
      source: 'Public Onshape 1706 2024 "CR-000-00" robot; Chief Delphi 1706 2024 CAD release; TBA 2024 photos',
      config: cfg(1706, 'riot-1706', { speed: 4.9, accel: 10, climb: 2.0, height: 28, intake: 24, frame: [26,28] }, 2) },
    { id: 'surge-3005', team: 3005, name: 'Surge',
      description: '3005 RoboChargers. Two-ended under-bumper intake feeding a long lead-screw pivot launcher with a flip-down AMP diverter on its nose, single telescoping chain hook. Launcher range, diverter swing, drive speed and climb time are simulator estimates.',
      source: 'Public Onshape "3005 2024: FULL ROBOT (PUBLIC)"; Chief Delphi 3005 Surge reveal; TBA 2024 photos',
      config: cfg(3005, 'surge-3005', { speed: 4.9, accel: 10, climb: 2.0, height: 24, intake: 24, frame: [27,27] }, 1) },
    { id: 'ultraviolet-3847', team: 3847, name: 'Ultraviolet',
      description: '3847 Spectrum. Under-bumper intake at the back, front pivoting launcher, AmpTrap roller tower on a back-leaning elevator for the AMP and TRAP, and slanted telescoping climber slides. Pivot, elevator and climber poses come from the team code; travel lengths, drive speed and timing are simulator estimates.',
      source: 'Public Onshape "2024 Ultraviolet"; Spectrum3847/2024-Ultraviolet code',
      config: cfg(3847, 'ultraviolet-3847', { speed: 4.9, accel: 10, climb: 2.0, height: 27, intake: 26, frame: [28,28] }, 2) },
    { id: 'nocturne-3467', team: 3467, name: 'Nocturne',
      description: '3467 Windham Windup. Front tower with one arm carrying the whole shooter head and the chain hooks: the arm aims, scores the AMP and climbs. Back under-bumper intake feeds the stowed head. No TRAP. Arm setpoints come from the team code; drive speed and climb time are simulator estimates.',
      source: 'Public Onshape "Nocturne - 2024"; WHS-FRC-3467 Skip-5.14-Nocturne code; TBA 2024 photo',
      config: cfg(3467, 'nocturne-3467', { speed: 4.9, accel: 10, climb: 2.0, height: 27, intake: 24, frame: [27,27] }, 1) },
    { id: 'skyfall-1114', team: 1114, name: 'Skyfall',
      description: '1114 Simbotics Skyfall 2.0. Red open A-frame carrying a broad pivoting shooter tray, white and purple rollers, exposed pivot gears, and arm-mounted climbing hooks. Quick and consistent; a mid-weight SPEAKER cycler. Drive, accel and climb time are simulator estimates.',
      source: 'Chief Delphi "Team 1114 - Simbot Skyfall" reveal photo; Team 1114 2024 code release',
      config: cfg(1114, 'skyfall-1114', { speed: 5.0, accel: 10, climb: 1.6, height: 22, intake: 24 }) },
    { id: 'typhoon-2910', team: 2910, name: 'Typhoon',
      description: '2910 Jack in the Bot. Turret robot: notes go under the bumper and are fed from any angle into a turret platter with a pitching shooter, so it shoots on the move; dual hooks. The climb gearbox overloaded its motors (burned one at DCMP), so its climb is slow. Speed, accel and shooter timing are estimates.',
      source: 'Chief Delphi "2910 CAD, Code, and Tech Binder Release 2024" (Typhoon; climber stalling note)',
      config: cfg(2910, 'typhoon-2910', { turret: true, speed: 4.6, accel: 10, climb: 2.4, height: 23, intake: 24 }, 1) },
    { id: 'titan-581', team: 581, name: 'Titan',
      description: '581 Blazing Bulldogs. 25.5 × 28.5 in. Rebuilt in 20 days into a simple, fast cycler: under-bumper intake, centring queuer rollers, pivoting shooter, long hook arms for the chain and TRAP. Drive speed and timings are estimates.',
      source: 'Chief Delphi "581 Blazing Bulldogs 2024 CAD and Code Release" (Titan write-up, 25.5 × 28.5 in frame)',
      config: cfg(581, 'titan-581', { speed: 5.1, accel: 10, climb: 1.5, height: 22, intake: 25, frame: [28.5, 25.5] }) },
  ];
}
