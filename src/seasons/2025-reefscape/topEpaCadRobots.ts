import { TAIYAKI, taiyakiJoints } from '@engine/robot/taiyakiCadModel';
import type { TeamRobot } from '@engine/core/season';
import { approach, bar, deployableIntake, drivebase, intakeDeployTarget, mat, pivot, registerRobotModel, sidePlates, spin, tubeMat, wheelShaft, type ModelKit } from '@engine/robot/models';
import { liftSpeed } from '@engine/robot/mechanismSpeeds';
import { armJoint, deployJoint, liftJoint } from '@engine/robot/scoringReadiness';
import * as THREE from 'three';
import { SINGULARITY, singularityJoints } from '@engine/robot/singularityCadModel';
import { WISP, wispJoints } from '@engine/robot/wispCadModel';
import { inch } from '@engine/units';
import { build, normalizeReefscapeConfig } from './config';
import { transferFold } from './transferVisual';
import { place, stowed } from './additionalTeamRobots';

/**
 * Public Onshape releases of the next five 2025 teams by EPA (Spectrum CAD Collection). The imported CAD rigs are in
 * `src/engine/robot/<name>CadModel.ts`; these light procedural builders are the headless / no-asset fallback and
 * follow the same layout (intake end, scoring end, climber side). Unpublished rates are simulator estimates.
 */

// ── 5940 BREAD Taiyaki: left-side cascade elevator, pivoting CORAL+ALGAE effector, rear floor intake, right climber ──
registerRobotModel('taiyaki-5940', (k: ModelKit) => {
  const silver = tubeMat(0xb9bec4), black = mat(0x1a1b1e, { metal: .3, rough: .5 }), tray = mat(0x707980, { metal: .4, rough: .5 }), db = drivebase(k, { tube: silver });
  const bt = k.config.bumperTop, [px, py, pz] = TAIYAKI.pivot, joints = taiyakiJoints(), at = (x: number, y: number) => [x - px, y - py] as const;
  const stage = pivot(k.visual, 0, 0), carriage = pivot(k.visual, 0, 0);
  for (const x of [.03, .35]) { bar(k.visual, [x, bt, -.2], [x, 1.02, -.2], .035, silver); bar(stage, [x, .15, -.165], [x, .98, -.165], .028, silver); }
  bar(k.visual, [.03, 1.02, -.2], [.35, 1.02, -.2], .035, silver); bar(stage, [.03, .98, -.165], [.35, .98, -.165], .028, silver);
  for (const y of [.14, .3]) bar(carriage, [.05, y, -.13], [.33, y, -.13], .03, black);
  bar(carriage, [px, .14, -.13], [px, .3, -.13], .05, black); bar(carriage, [px, py, -.13], [px, py, pz + .02], .06, silver);
  // Head, in the CAD's exported pose: an arm from the pivot to the CORAL fingers, and the ALGAE claw's plates beside it.
  const head = pivot(carriage, px, py), rod = (a: readonly [number, number], b: readonly [number, number], z0: number, z1: number, w: number, m: THREE.Material) => bar(head, [a[0], a[1], z0], [b[0], b[1], z1], w, m);
  rod([0, 0], [0, 0], pz, .19, .04, black);
  rod([0, 0], at(.19, .56), 0, 0, .03, silver); rod(at(.19, .56), at(.306, .655), 0, 0, .025, silver);
  for (const z of [.137, .19]) { rod([0, 0], at(.388, .242), z, z, .014, silver); rod([0, 0], at(.33, .63), z, z, .02, silver); rod(at(.33, .63), at(.477, .598), z, z, .014, silver); }
  const wheels = [[.298, .634, 0, .064, .025], [.315, .676, 0, .064, .025], [.388, .242, .152, .1, .038], [.477, .598, .152, .1, .038]].map(([x, y, z, span, r]) => { const w = wheelShaft(pivot(head, x - px, y - py, z), 0, 0, { n: 2, r, w: .02, span: span * .75, colors: [0x2a2c2f] }); w.traverse((o) => { o.userData.spins = true; }); return w; });
  const held = pivot(head, ...at(TAIYAKI.coral[0], TAIYAKI.coral[1])), algae = pivot(head, ...at(TAIYAKI.algae[0], TAIYAKI.algae[1]), TAIYAKI.algae[2]);
  // Indexer tray and lane.
  for (const [x, l, w] of [[-.26, .22, .5], [.105, .51, .15]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(l, .004, w), tray); m.position.set(x, TAIYAKI.lane - .06, 0); k.visual.add(m); }
  for (const x of [-.3, .3]) bar(k.visual, [x, .08, 0], [x, TAIYAKI.lane - .06, 0], .025, silver);
  for (const z of [-.08, .08]) bar(k.visual, [-.02, .2, z], [.36, .2, z], .012, tray);
  const intake = deployableIntake(k, { reach: k.config.intake.reach, rollers: 2, frame: black, rollerMaterial: mat(0x222326) });
  const climb = pivot(k.visual, .03, .44, .34);
  bar(k.visual, [.03, bt, .34], [.03, .44, .34], .03, silver); bar(climb, [0, 0, 0], [0, .28, 0], .03, mat(0xc0362c));
  let deploy = 0;
  return { replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'], heldAnchor: held, coralAxis: [Math.cos(TAIYAKI.nose), Math.sin(TAIYAKI.nose), 0], coralBore: true, handoffStyle: 'conveyor', algaeAnchor: algae, algaeGripScale: [.94, .98, .96], intakeAnchor: intake.tip, lightAt: [.19, 1.06, -.2],
    flow: { handoff: TAIYAKI.route, handoffAxis: [1, 0, 0], handoffTurn: [.28, .7], bufferAt: .7 },
    update(s) {
      const p = place(s), { rise, turn } = joints(p, s.dt);
      carriage.position.y = rise; stage.position.y = rise / 2; head.rotation.z = turn;
      deploy = p.handoff ? deploy : approach(deploy, intakeDeployTarget(s), 7, s.dt); intake.update(s, deploy);
      for (const w of wheels) spin(w, s.intaking ? 20 : s.firing > 0 ? -30 : 0, s.dt);
      climb.rotation.x = approach(climb.rotation.x, 1.1 * Math.max(0, (s.climb - .25) / .75), 5, s.dt); db.update(s);
    } };
});

// ── 422 Wisp: continuous 3-stage elevator, wheeled manipulator on a wrist under fixed ALGAE bars, rear funnel + fold-up floor arm, right climber ──
registerRobotModel('wisp-422', (k: ModelKit) => {
  const silver = tubeMat(0xc4c8cc), green = mat(0x2f9d4a, { rough: .6 }), black = mat(0x1a1b1e, { metal: .3, rough: .5 }), db = drivebase(k, { tube: silver });
  const bt = k.config.bumperTop, [wx, wy] = WISP.wrist, rail = pivot(k.visual, .02, 0), rail2 = pivot(k.visual, .02, 0), carriage = pivot(k.visual, 0, 0), joints = wispJoints(), drop = deployJoint('wisp-422', 7);
  for (const z of [-.2, .2]) { bar(k.visual, [.02, bt, z], [.02, .95, z], .03, silver); bar(rail2, [0, .18, z * .85], [0, .94, z * .85], .025, silver); bar(rail, [0, .18, z * .7], [0, .94, z * .7], .025, silver); }
  bar(carriage, [.02, .13, -.14], [.02, .13, .14], .03, black); bar(carriage, [.02, .52, -.14], [.02, .52, .14], .03, black);
  for (const z of [-.105, .105]) { bar(carriage, [.02, .13, z], [.02, .52, z], .02, black); bar(carriage, [.02, .2, z], [wx, wy, z], .02, black); bar(carriage, [.02, .4, z], [.12, .41, z], .015, black); bar(carriage, [.12, .41, z], [.24, .52, z], .015, black); bar(carriage, [.24, .52, z], [.27, .64, z], .015, black); }
  bar(carriage, [.27, .64, -.105], [.27, .64, .105], .02, black);
  // The head at the code's angle: +x runs from the lower wheels to the upper ones.
  const head = pivot(carriage, wx, wy), wheels = [0, WISP.arm].flatMap((x) => wheelShaft(head, x, 0, { n: 2, r: .0375, w: .02, span: .1, colors: [0x2f9d4a] }));
  sidePlates(head, [[-.02, -.02], [WISP.arm + .02, -.02], [WISP.arm + .02, .02], [-.02, .02]], .075, black);
  const held = pivot(head, WISP.arm / 2, 0), algae = pivot(carriage, ...WISP.clamped);
  // Station funnel: a slope down to the manipulator between two walls.
  sidePlates(k.visual, [[-.32, .5], [-.02, .19], [-.02, .3], [-.32, .8]], .2, mat(0xd8e6ee, { opacity: .45 }));
  bar(k.visual, [-.17, bt, -.2], [-.17, .36, -.2], .025, silver); bar(k.visual, [-.17, bt, .2], [-.17, .36, .2], .025, silver);
  const intake = deployableIntake(k, { reach: k.config.intake.reach, rollers: 1, frame: green, rollerMaterial: black });
  const climb = pivot(k.visual, -.05, .41, .34);
  bar(k.visual, [-.05, bt, .32], [-.05, .41, .32], .025, silver); bar(climb, [0, 0, 0], [0, .2, -.1], .03, black);
  let deploy = 0;
  return { replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'], heldAnchor: held, coralAxis: [0, -1, 0], handoffStyle: 'fold', algaeAnchor: algae, algaeGripScale: [.96, .96, 1], intakeAnchor: intake.tip,
    flow: { station: WISP.station, handoff: () => [new THREE.Vector3(), new THREE.Vector3(-.09, .62, 0), ...WISP.station().slice(3), new THREE.Vector3()] },
    update(s) {
      const p = place(s), { rise, wrist, ball } = joints(p, s.dt);
      carriage.position.y = rise; rail.position.y = Math.max(0, rise - .457); rail2.position.y = Math.max(0, rise - 1.143);
      head.rotation.z = wrist; algae.position.set(ball[0], ball[1], 0);
      const goal = p.handoff ? 1 - transferFold(p.handoff) : p.coral || p.ball ? 0 : intakeDeployTarget(s);
      deploy = p.handoff ? Math.min(deploy, goal) : drop(deploy, goal, s.dt); intake.update(s, deploy);
      for (const w of wheels) spin(w, s.intaking ? 20 : s.firing > 0 ? -30 : 0, s.dt);
      climb.rotation.x = approach(climb.rotation.x, 1.5 * Math.max(0, (s.climb - .25) / .75), 5, s.dt); db.update(s);
    } };
});

// ── 1706 Singularity: three-stage elevator + pivoting CORAL/ALGAE arm, rear funnel, front floor-ALGAE roller, rear harpoon ──
registerRobotModel('singularity-1706', (k: ModelKit) => {
  const silver = tubeMat(0xc0c4c8), black = mat(0x1b1c1f, { metal: .3, rough: .5 }), db = drivebase(k, { tube: silver });
  const Q = SINGULARITY, [ex, y0] = Q.pivot, bt = k.config.bumperTop, clear = mat(0xd8e6ee, { opacity: .35 });
  for (const z of [-.24, .24]) bar(k.visual, [ex, bt, z], [ex, .91, z], .03, silver);
  const stage1 = pivot(k.visual, 0, 0), stage = pivot(k.visual, 0, 0), carriage = pivot(k.visual, ex, y0), arm = pivot(carriage, 0, 0);
  for (const z of [-.215, .215]) bar(stage1, [ex, .12, z], [ex, .93, z], .025, silver);
  bar(stage1, [ex, .12, -.215], [ex, .12, .215], .025, silver);
  for (const z of [-.19, .19]) bar(stage, [ex, .15, z], [ex, .95, z], .025, silver);
  bar(stage, [ex, .95, -.19], [ex, .95, .19], .025, silver);
  for (const z of [-.14, .14]) bar(carriage, [0, -.22, z], [0, .06, z], .025, silver);
  bar(carriage, [0, 0, -.19], [0, 0, .19], .025, silver);
  // Arm in the export's pose: clear CORAL channel (rollers under it, ALGAE plates over it) and the upper wheel arm.
  const at = (x: number, y: number): [number, number] => [x - ex, y - y0];
  sidePlates(arm, [at(.04, .37), at(.13, .33), at(.32, .17), at(.42, .27), at(.18, .5), at(.12, .5)], .066, clear);
  const wheels = [wheelShaft(arm, ...at(.212, .264), { n: 2, r: .0375, w: .02, span: .05, colors: [0x2a2c2f] }), wheelShaft(arm, ...at(.30, .18), { n: 2, r: .0375, w: .02, span: .05, colors: [0x2a2c2f] })];
  const green = [wheelShaft(arm, ...at(.424, .305), { n: 2, r: .0375, w: .025, span: .08, colors: [0x7ac943] }), wheelShaft(arm, ...at(.28, .69), { n: 2, r: .0375, w: .025, span: .08, colors: [0x7ac943] })];
  for (const z of [-.066, .066]) { bar(arm, [...at(.15, .49), z], [...at(.28, .69), z], .015, silver); bar(arm, [...at(.40, .27), z], [...at(.424, .305), z], .015, silver); bar(arm, [...at(.17, .475), z * .6], [...at(.38, .29), z * .6], .012, black); }
  const held = pivot(arm, ...at(Q.coral[0], Q.coral[1])), algae = pivot(arm, ...at(Q.algae[0], Q.algae[1])), mouth = pivot(k.visual, -.1545, .461);
  for (const z of [-.075, .075]) { bar(k.visual, [-.33, .52, z], [0, .40, z], .02, silver); bar(k.visual, [-.33, bt, z], [-.33, .52, z], .02, silver); bar(k.visual, [-.02, bt, z], [-.02, .41, z], .02, silver); }
  for (const z of [-1, 1]) sidePlates(pivot(k.visual, 0, 0, z * .2), [[-.33, .55], [0, .45], [0, .8], [-.33, .8]], .004, clear);
  // Floor-ALGAE roller on its curved rack (centre of the rack's circle at the pivot).
  const rack = pivot(k.visual, .283, .69);
  for (const z of [-.26, .26]) { bar(rack, [-.13, -.52, z], [.12, -.50, z], .015, silver); bar(rack, [.12, -.50, z], [.33, -.40, z], .015, silver); bar(rack, [.33, -.40, z], [.44, -.31, z], .015, silver); }
  bar(rack, [.44, -.31, -.26], [.44, -.31, .26], .03, black);
  const climb = pivot(k.visual, -.3, .46), joints = singularityJoints();
  bar(climb, [0, 0, 0], [-.14, .06, 0], .03, silver); bar(climb, [0, 0, -.075], [0, 0, .075], .02, silver);
  return { replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'], heldAnchor: held, coralAxis: [Math.cos(Q.slope), Math.sin(Q.slope), 0], handoffStyle: 'direct', algaeAnchor: algae, algaeGripScale: [.8, .96, .8], intakeAnchor: mouth,
    flow: { station: Q.station },
    update(s) {
      const j = joints(place(s), s.dt);
      stage1.position.y = j.rise / 3; stage.position.y = j.rise * 2 / 3; carriage.position.y = y0 + j.rise; arm.rotation.z = j.pitch; rack.rotation.z = -.7 + .82 * j.deploy;
      for (const w of wheels) spin(w, s.intaking ? 20 : s.firing > 0 ? -30 : 0, s.dt);
      for (const w of green) spin(w, s.intaking ? -20 : 0, s.dt);
      climb.rotation.z = approach(climb.rotation.z, .7 * Math.max(0, (s.climb - .25) / .75), 5, s.dt); db.update(s);
    } };
});

// ── 3005 Relay: three-stage chain elevator carrying a laterator with a CORAL ejector and a pivoting ALGAE gripper ──
registerRobotModel('relay-3005', (k: ModelKit) => {
  const black = mat(0x1a1b1e, { metal: .3, rough: .5 }), grey = tubeMat(0x3a3d42), db = drivebase(k, { tube: grey });
  const bt = k.config.bumperTop, ex = -.02, y0 = 0;
  for (const z of [-.3, .3]) bar(k.visual, [ex, bt, z], [ex, 1.04, z], .035, black);
  const carriage = pivot(k.visual, ex, y0);
  sidePlates(carriage, [[0, .15], [.3, .15], [.3, .42], [0, .42]], .085, black);
  const rollers = wheelShaft(carriage, .2, .2, { n: 1, r: .023, w: .04, span: 0, colors: [0x2a2c2f] });
  const held = pivot(carriage, .15, .3);
  const gripper = pivot(carriage, .33, .41);
  for (const z of [-.19, .19]) bar(gripper, [0, 0, z], [-.2, .33, z], .025, grey);
  const algae = pivot(gripper, -.25, .39);
  const climb = pivot(k.visual, .03, .46, .32);
  bar(climb, [0, 0, 0], [0, .12, -.22], .03, black);
  let yc = y0, hx = .15, tilt = 0;
  const ycJoint = liftJoint('relay-3005'), hxJoint = liftJoint(), tiltJoint = armJoint('relay-3005', 'wrist');
  return { replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'], heldAnchor: held, coralAxis: [.908, -.419, 0], handoffStyle: 'direct', algaeAnchor: algae, algaeGripScale: [.8, .96, .8], intakeAnchor: held,
    update(s) {
      const p = place(s), down = stowed(p);
      yc = ycJoint(yc, down ? y0 : THREE.MathUtils.clamp(p.height - (p.algae ? .77 : .3), 0, 1.75), s.dt); carriage.position.y = yc;
      hx = hxJoint(hx, down ? .15 : Math.max(.15, p.forward), s.dt); held.position.x = hx;
      tilt = tiltJoint(tilt, p.algae ? -1.2 : 0, s.dt); gripper.rotation.z = tilt;
      spin(rollers, s.intaking ? 20 : s.firing > 0 ? -30 : 0, s.dt);
      climb.rotation.x = approach(climb.rotation.x, 1.6 * Math.max(0, (s.climb - .25) / .75), 5, s.dt); db.update(s);
    } };
});

// ── 190 Redundancy: two-stage elevator with "Gustav" CORAL effector and ALGAE claw, rear clapping funnel, front ALGAE roller ──
registerRobotModel('redundancy-190', (k: ModelKit) => {
  const black = mat(0x18191b, { metal: .3, rough: .5 }), red = mat(0xc4242b, { rough: .5 }), db = drivebase(k, { tube: black });
  const bt = k.config.bumperTop, ex = .11, y0 = 0;
  for (const z of [-.22, .22]) bar(k.visual, [ex, bt, z], [ex, 1.06, z], .03, black);
  const carriage = pivot(k.visual, ex, y0);
  sidePlates(carriage, [[-.03, .16], [.21, .16], [.21, .71], [-.03, .71]], .06, red);
  const star = wheelShaft(carriage, .14, .66, { n: 2, r: .05, w: .015, span: .04, colors: [0x2f9d4a] });
  const held = pivot(carriage, .09, .52), claw = pivot(carriage, .02, .69);
  for (const z of [-.1, .1]) bar(claw, [0, 0, z], [.15, -.61, z], .025, black);
  const algae = pivot(claw, .31, -.39);
  sidePlates(k.visual, [[-.36, .95], [-.05, .6], [-.05, .7], [-.36, 1.04]], .2, mat(0xd8e6ee, { opacity: .45 }));
  const roller = pivot(k.visual, .35, .46);
  bar(roller, [0, 0, -.3], [0, 0, .3], .02, red);
  const climb = pivot(k.visual, -.22, .13);
  bar(climb, [0, 0, 0], [.04, .45, 0], .03, red);
  let yc = y0, hx = .09, tilt = 0, out = 0;
  const ycJoint = liftJoint('redundancy-190'), hxJoint = liftJoint(), tiltJoint = armJoint('redundancy-190', 'wrist');
  return { replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'], heldAnchor: held, coralAxis: [.905, -.426, 0], handoffStyle: 'direct', algaeAnchor: algae, algaeGripScale: [.8, .96, .8], intakeAnchor: held,
    update(s) {
      const p = place(s), down = stowed(p);
      yc = ycJoint(yc, down ? y0 : THREE.MathUtils.clamp(p.height - (p.algae ? .62 : .52), 0, 1.5), s.dt); carriage.position.y = yc;
      hx = hxJoint(hx, down ? .09 : Math.max(.09, p.forward - ex), s.dt); held.position.x = hx;
      tilt = tiltJoint(tilt, p.algae ? .9 : 0, s.dt); claw.rotation.z = tilt;
      out = approach(out, s.intaking && down ? .25 : 0, 6, s.dt); roller.position.x = .35 + out;
      spin(star, s.firing > 0 ? -30 : 0, s.dt);
      climb.rotation.z = approach(climb.rotation.z, 1.2 * Math.max(0, (s.climb - .25) / .75), 5, s.dt); db.update(s);
    } };
});

function team(teamNumber: number, model: string, o: { frame: [number, number]; height: number; lift: number; release: number; harvest: number; speed: number; climb: number; intake: 'ground' | 'funnel' | 'both'; algae: 'reef' | 'reefGround'; algaeScore: 'processor' | 'net' | 'both'; storage: 'shared' | 'separate' | 'buffered'; floorAlgaeFront?: boolean; netBack?: boolean }) {
  const c = build({ coral: 'l4', intake: o.intake, algae: o.algae, algaeScore: o.algaeScore, climb: 2, align: true, speed: o.speed });
  c.teamNumber = teamNumber; c.model = model;
  c.frameLength = inch(o.frame[0]); c.frameWidth = inch(o.frame[1]); c.height = o.height;
  c.options = { ...c.options, dualPieceStorage: o.storage !== 'shared', coralBuffer: o.storage === 'buffered' };
  c.placement!.liftSpeed = liftSpeed(model, o.lift); c.placement!.cycleSeconds = o.release; c.placement!.harvestSeconds = o.harvest;
  c.climber.secondsToClimb = o.climb;
  if (o.netBack) c.placement!.netSide = 'back';
  if (model === 'wisp-422') c.placement!.handoffSeconds = 1; // folds up over the funnel, then runs the CORAL in [EST from Intake.java's order]
  if (model === 'taiyaki-5940') { c.placement!.handoffSeconds = .7; c.placement!.algaeToolOffset = [0, -.152]; } // stops in the gut, then onto the fingers [EST]; claw 6 in right of the fingers (CAD)
  if (model === 'relay-3005') c.placement!.standoff = [.51, .62, .62, .62]; // the laterator slides .385 m out for L2-L4 (LateratorConstants)
  if (o.floorAlgaeFront) c.intake.groundYaw = 0; // floor ALGAE enters the front roller; CORAL stays station-fed
  return normalizeReefscapeConfig(c);
}

export function topEpaCadRobots(): TeamRobot[] {
  return [
    { id: 'taiyaki-5940', team: 5940, name: 'Taiyaki',
      description: '5940 BREAD. 29.5 in square. Two-stage cascade elevator (full height in 0.5 s) carrying a pivoting single-motor end effector: fingers that go inside the CORAL, beside an ALGAE claw. It holds one or the other; with ALGAE in the claw a CORAL waits in the indexer. Full-width rear floor intake and star-wheel indexer, torsion-spring deep-cage climber (1.5 s lift). 15 ft/s drive. Cycle and harvest times are simulator estimates.',
      source: 'Public Onshape "5940 BREAD 2025 - Taiyaki" https://cad.onshape.com/documents/96a5f9f437337066b2987626; CAD release and technical binder https://www.chiefdelphi.com/t/501347',
      config: team(5940, 'taiyaki-5940', { frame: [29.5, 29.5], height: 1.06, lift: 2.5, release: .3, harvest: .35, speed: 4.57, climb: 1.5, intake: 'ground', algae: 'reef', algaeScore: 'both', storage: 'buffered' }) },
    { id: 'wisp-422', team: 422, name: 'Wisp',
      description: '422 Mech Tech Dragons. 28 in square (CAD). Continuous-belt three-stage elevator carrying a wheeled manipulator on a wrist: CORAL sits end-on between two rows of wheels, ALGAE is clamped between the upper row and fixed bars. Rear station funnel plus a star-wheel floor arm that flips CORAL up into the funnel, right-side hook climber. Rates are simulator estimates (the linked binder was removed).',
      source: 'Public Onshape "Wisp Public" (Main Assembly) https://cad.onshape.com/documents/2bae4024a467119e47dc96b0; CAD release https://www.chiefdelphi.com/t/501340, reveal https://www.chiefdelphi.com/t/497928',
      config: team(422, 'wisp-422', { frame: [28, 28] /* CAD frame rails, 28 in both ways */, height: .952, lift: 2.2, release: .35, harvest: .4, speed: 4.6, climb: 2, intake: 'both', algae: 'reef', algaeScore: 'both', storage: 'shared' }) },
    { id: 'singularity-1706', team: 1706, name: 'Singularity',
      description: '1706 Ratchet Rockers. About 28 in square (CAD). Three-stage elevator carrying a pivoting arm with a narrow CORAL channel and ALGAE wheels on its front face, so it can hold one of each. CORAL comes only from the rear station funnel; a front over-the-bumper roller collects floor ALGAE. Rear "harpoon" cage climber with rollers. Rates are simulator estimates.',
      source: 'Public Onshape "RS-000 Singularity - Public Release" https://cad.onshape.com/documents/4b02abefda59b1f999042049; CAD/code release https://www.chiefdelphi.com/t/510177',
      config: team(1706, 'singularity-1706', { frame: [28.1, 28.1], height: .986, lift: 2.2, release: .35, harvest: .4, speed: 4.6, climb: 2, intake: 'funnel', algae: 'reefGround', algaeScore: 'both', storage: 'separate', floorAlgaeFront: true, netBack: true }) },
    { id: 'relay-3005', team: 3005, name: 'Relay',
      description: '3005 RoboChargers. About 29 in square (CAD). Three-stage continuous-chain elevator carrying a "laterator" (sideways slide) with a CORAL ejector and a pivoting ALGAE gripper, so it holds one of each. CORAL is fed from the rear station chute up through the elevator. Right-side deep-cage hook climber. Rates are simulator estimates.',
      source: 'Public Onshape "3005 2025: FULL ROBOT (PUBLIC)" https://cad.onshape.com/documents/be7ecb57773083221899273d; CAD release https://www.chiefdelphi.com/t/504887, reveal https://www.chiefdelphi.com/t/493529',
      config: team(3005, 'relay-3005', { frame: [29.2, 29.2], height: 1.04, lift: 2.2, release: .3, harvest: .4, speed: 4.6, climb: 2, intake: 'funnel', algae: 'reefGround', algaeScore: 'both', storage: 'separate', floorAlgaeFront: true }) },
    { id: 'redundancy-190', team: 190, name: 'Redundancy',
      description: '190 Gompei and the H.E.R.D. (V2). About 28 in square (CAD). Two-stage elevator with "Gustav", a CORAL end effector whose star wheels flip CORAL onto L4, and an ALGAE claw. Rear "clapping" station funnel, front over-the-bumper roller for floor ALGAE, gas-spring grappling-hook climber at the back. Rates are simulator estimates.',
      source: 'Public Onshape "A-25B-0000" (V2 Redundancy) https://frc190.onshape.com/documents/b6c840749d995b1ac1b29215; CAD release https://www.chiefdelphi.com/t/503355, reveal https://www.chiefdelphi.com/t/493653',
      config: team(190, 'redundancy-190', { frame: [28, 28], height: 1.063, lift: 2.4, release: .3, harvest: .4, speed: 4.6, climb: 2, intake: 'funnel', algae: 'reefGround', algaeScore: 'both', storage: 'separate', floorAlgaeFront: true, netBack: true }) },
  ];
}
