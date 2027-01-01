import * as THREE from 'three';
import { approach, passThroughTarget, placeParked, type ModelKit, type RobotModel } from './models';
import { armJoint, liftJoint, troughTip } from './scoringReadiness';
import { anchor, ease, mount, placeOf, splitPart, type V3 } from './reefscapeCadRig';
import { dress118 } from './dressing/firefly118';

// 118 Robonauts FIREFLY (2025). CAD: team release https://www.chiefdelphi.com/t/502317. [R] reveal video youtu.be/ndos8iP0w88,
// [I] Behind the Bumpers interview youtu.be/UQoFvZiMdpA, [P] TBA photos (refs/118-2025/sheet.jpg), [C] measured in the CAD.
// - Archetype: elevator + one rigid arm, no wrist, no turret; scores over the front, collects CORAL off the floor at the back.
// - CORAL is gripped from the INSIDE: the two belt wheels on the arm's nose are 0.10 m across together, a CORAL's bore [C],
//   "our internal coral gripper system" [I 5:52]. The tube slides on end-first and hangs off the nose [R 0:14–0:28].
// - ALGAE sits on the other side of the same head, in the curved white horns between the two cone wheels [R 0:42–0:50, P].
// - Floor intake: rollers over the bumper, no staging; the tube turns lengthwise, runs up the gold 45° ramp under three
//   rollers and straight onto the nose, the arm waiting there hanging down with the nose pointing back down the ramp
//   [R 0:03–0:08, 0:20]. A pass-through: it stays out while a CORAL goes through [R]; an L1 CORAL stays in
//   it and it tips up to score [I 3:21].
// - The arm waits, drives and carries ALGAE in that same pose: the horns then face forward and the ball rides out in front
//   [R 0:49–0:51]. PROCESSOR: the carriage drops until the ball is level with the opening [R 0:50].
// - ALGAE off the floor: two padded arms at the front swing down to the bumper, wedge the ball and swing it up into the head
//   [I 7:21–7:55]. REEF ALGAE is scooped from below, the arm coming up under it [R 0:38–0:42].
// - L4: the tube arrives nose-down about 60° and tips over the BRANCH as it goes on [I 5:58, R 0:16].
// - [EST]: carriage travel, padded-arm angles, where between its rollers an L1 CORAL rides, and the intake fully up to score it [I 2:24-3:00].
const SHOULDER: V3 = [.0127, 1.02235, 0], WRIST: V3 = [.283, 1.164, 0];
const CORAL: V3 = [.529, 1.116, 0], NOSE: V3 = [.77, -.638, 0], ALGAE: V3 = [.285, 1.492, 0];
const INTAKE: V3 = [-.29, .22, 0], CLIMB: V3 = [.27, .205, 0], PADS: V3 = [.34, .155, 0];
const LOWEST = .3, STAGE_FROM = 1, STAGE_TRAVEL = .86, HIGHEST = SHOULDER[1] + STAGE_TRAVEL;
/** Arm turn from the exported pose with the nose pointing down the ramp (45°), and the carriage height that puts it on the ramp's line. */
const HOME = -95.4 * Math.PI / 180, RAMP_Y = 1.211, CARRY_Y = 1.03;
const polar = (p: V3) => ({ r: Math.hypot(p[0] - SHOULDER[0], p[1] - SHOULDER[1]), a: Math.atan2(p[1] - SHOULDER[1], p[0] - SHOULDER[0]) });
const TUBE = polar(CORAL), BALL = polar(ALGAE);
/** Arm turn per level: the tube leaves at the BRANCH angle; on L4 the carriage is at its top and the tube tips over as it goes on. */
const TURN: Record<number, number> = { 1: 4.6 * Math.PI / 180, 2: 4.6 * Math.PI / 180, 3: 4.6 * Math.PI / 180, 4: 2 * Math.PI / 180 };

export function buildFireflyCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  dress118(root);
  const pads = splitPart(root, 'algae-intake', (p) => p.x > .39 || (p.x > .345 && p.y > .2));
  // The export files the roller side plates' feet with the chassis: they swing with the intake.
  const feet = splitPart(root, 'frame', (p) => p.x < -.42 && p.y < .3);
  // It also files the arm's two shoulder plates (same slope as the arm) with the frame.
  const cheeks = splitPart(root, 'frame', (p) => Math.abs(Math.abs(p.z) - .0855) < .004 && p.y > .99 && p.x > -.02 && p.x < .13);
  const padPivot = mount(root, pads.name, PADS);
  const carriage = mount(root, 'carriage', [0, 0, 0]), stage = root.getObjectByName('elevator-stage');
  const arm = mount(root, 'arm', SHOULDER), wrist = mount(root, 'effector', WRIST, arm);
  root.updateMatrixWorld(true); arm.attach(cheeks); carriage.attach(arm);
  const held = anchor(root, wrist, CORAL), algae = anchor(root, wrist, ALGAE);
  const intake = mount(root, 'intake', INTAKE), tip = anchor(root, intake, [-.655, .0575, 0]), seat = anchor(root, intake, [-.52, .13, 0]);
  root.updateMatrixWorld(true); intake.attach(feet);
  const climb = mount(root, 'climber', CLIMB), latch = root.getObjectByName('climber-latch');
  if (latch) { root.updateMatrixWorld(true); climb.attach(latch); }
  const grip = k.config.climber.gripOffset, cage = anchor(root, climb, [grip?.[0] ?? CLIMB[0], .31, grip?.[1] ?? 0]);
  let y = RAMP_Y, turn = HOME, deploy = 0, pad = .62, fold = Math.PI / 2;
  const lift = liftJoint('firefly-118'), swing = armJoint('firefly-118');
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: NOSE, coralBore: true, algaeAnchor: algae, algaeGripScale: [.94, .96, .94], algaeSeated: true, intakeAnchor: tip, troughSeat: seat, climbAnchor: cage,
    handoffStyle: 'conveyor', lightAt: [SHOULDER[0], 1.04, .15],
    // Under the front roller, up between the rollers and the backer, over the bumper onto the ramp, up it to the nose.
    flow: {
      handoff: () => [[-.655, .0575], [-.56, .0575], [-.535, .14], [-.50, .205], [-.44, .228], [-.385, .257], [-.04, .59]].map(([x, h]) => new THREE.Vector3(x, h, 0)),
      handoffAxis: [Math.SQRT1_2, Math.SQRT1_2, 0], handoffTurn: [.4, .58],
    },
    update(s) {
      if (!animated()) return;
      const p = placeOf(s), g = p.algae ? BALL : TUBE;
      let goal = HOME, to = RAMP_Y;
      if (p.reach === 'proc') { goal = -85 * Math.PI / 180; to = p.height + .05 - BALL.r * Math.sin(BALL.a + goal); } // over the folded climber
      else if (p.handoff) to = RAMP_Y;
      else if (placeParked(p) || p.reach === 'floor') to = p.algae || p.reach ? CARRY_Y : RAMP_Y;
      else {
        goal = p.algae ? Math.acos(THREE.MathUtils.clamp((p.forward - SHOULDER[0]) / g.r, .3, .985)) - g.a : TURN[p.level] ?? TURN[2];
        to = THREE.MathUtils.clamp(p.height - g.r * Math.sin(g.a + goal), LOWEST, HIGHEST);
        // Low targets: the arm swings up over the front before the carriage comes down.
        if (turn < goal - .35) to = Math.max(to, RAMP_Y);
      }
      if (goal < -1 && turn > HOME + .35 && !p.reach) to = Math.max(to, RAMP_Y);
      y = lift(y, to, s.dt); turn = swing(turn, goal, s.dt);
      carriage.position.y = y - SHOULDER[1]; arm.rotation.z = turn;
      if (stage) stage.position.y = THREE.MathUtils.clamp(y - STAGE_FROM, 0, STAGE_TRAVEL);
      deploy = troughTip(approach(deploy, passThroughTarget(s), 9, s.dt), 0, p.trough); intake.rotation.z = -(1 - deploy) * 1.2;
      pad = approach(pad, p.reach === 'proc' || p.reach && !p.algae ? -.22 : p.reach ? .2 : .62, 8, s.dt); padPivot.rotation.z = pad;
      fold = ease(fold, Math.PI / 2 * (1 - s.climb), s.dt); climb.rotation.z = fold;
    },
  };
}
