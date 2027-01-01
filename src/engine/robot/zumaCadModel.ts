import * as THREE from 'three';
import { intakeDeployTarget, placeParked, type ModelKit, type RobotModel } from './models';
import { armJoint, deployJoint, followThrough, liftJoint, troughTip } from './scoringReadiness';
import { anchor, ease, mount, placeOf, type V3 } from './reefscapeCadRig';
import { dress581 } from './dressing/zuma581';
import { transferFold } from '../../seasons/2025-reefscape/transferVisual';

// 581 Blazing Bulldogs Zuma (2025, Champs claw). [CODE] team581/2025-beta (ArmState: degrees above level; ElevatorState: inches;
// DeployState; RobotManager), [C] measured in the CAD release chiefdelphi.com/t/501533, [P] TBA match photo
// (refs/581-2025/sheet.jpg), [I] interview youtu.be/9Z4CYKCu0-w.
// - Archetype: elevator + one raked arm that turns without end across the robot (about X), no wrist; scores off both sides [I 1:15].
// - Claw: two pairs of wheels with a wedge between them. The tube lies across the arm against the wedge, pinched by both pairs
//   [C, P]; ALGAE sits on the four wheels, .95 m from the arm's shaft (ArmSubsystem.ARM_LENGTH) [CODE, C].
// - The export is posed at full height: shaft 1.828 m = 61.5 in of lift (NET, L4), so it is .266 m up at zero.
// - The arm hangs straight down over the intake both empty and with a CORAL (CLAW_EMPTY / CLAW_CORAL: 41.25 in, -90°) and stands
//   straight up at zero lift with ALGAE (CLAW_ALGAE) [CODE, P shows the tube in the claw above the folded intake].
// - Scoring: 30° above level for L2/L3, 21° for L4, 35° for L1, then dunks to 5°/0° as it lets go; NET 50° [CODE]. The PROCESSOR
//   pose is -20° there; here the robot stands closer to the wall, so the arm hangs lower [EST].
// - Floor intake at the back: down only while collecting, folds up 147° as soon as it has the CORAL and passes it to the waiting
//   claw (GroundManager, DeployState FLOOR_INTAKE -34° / HANDOFF 113°) [CODE], so it does NOT stay down. 150° here lines the CORAL
//   up with the claw. A CORAL waits in it while the claw has ALGAE.
// - L1: the CORAL stays in the folded intake, which opens from HANDOFF 113° to L1_SCORE 70° and rolls it out (GroundManager
//   L1_WAIT, L1_SCORE) [CODE]; the claw waits higher, clear of it [EST].
// - Floor ALGAE: the arm reaches down over the right side, -43° at 22.5 in (ALGAE_INTAKE_FLOOR) [CODE].
const SHAFT: V3 = [.175, 1.828, 0], BIND = -140 * Math.PI / 180, X = -.1685, TUBE = .694, BALL = .94;
const along = (r: number): V3 => [X, SHAFT[1] + r * Math.cos(BIND), r * Math.sin(BIND)];
const HINGE: V3 = [-.311, .235, 0], CUP: V3 = [-.53, .085, 0], UP = -150 * Math.PI / 180;
const FULL = 1.562, LOW = SHAFT[1] - FULL, STAGE = .7874;
const REST = LOW + 1.048, HANDOFF = LOW + 1.022, FLOOR = LOW + .5715, L1_CLEAR = LOW + 1.15;
/** Intake opening for the trough: 43° of the 147° from HANDOFF to FLOOR_INTAKE [CODE]. */
const L1_TIP = 43 / 147;

export function buildZumaCad(root: THREE.Group, _k: ModelKit, animated: () => boolean): RobotModel {
  const chain = dress581(root);
  const carriage = mount(root, 'carriage', [0, 0, 0]), arm = mount(root, 'arm', SHAFT, carriage), head = mount(root, 'effector', along(.6), arm);
  const stage = root.getObjectByName('elevator-stage');
  const held = anchor(root, head, along(TUBE)), algae = anchor(root, head, along(BALL));
  const intake = mount(root, 'intake', HINGE), cup = anchor(root, intake, CUP);
  const climb = mount(root, 'climber', [0, .444, .343]), cage = anchor(root, climb, [0, .54, .49]);
  let y = REST, turn = Math.PI, deploy = 0, last = 1;
  const lift = liftJoint('zuma-581'), swing = armJoint('zuma-581'), drop = deployJoint('zuma-581', 8), dunk = followThrough();
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [0, Math.sin(-BIND), Math.cos(BIND)], algaeAnchor: algae, algaeGripScale: [.96, .94, .96], intakeAnchor: cup, climbAnchor: cage,
    handoffStyle: 'fold', lightAt: [.21, 1.05, .2],
    flow: { handoff: () => [] },
    update(s) {
      if (!animated()) return;
      const p = placeOf(s), r = p.algae ? BALL : TUBE;
      // `turn` = the arm's angle from straight up, + toward the robot's right (+z).
      let goal = Math.PI, to = REST;
      if (p.handoff) to = HANDOFF;
      else if (p.reach === 'floor') { goal = 133 * Math.PI / 180; to = FLOOR; }
      else if (placeParked(p) || (p.algae && p.ball && !p.reach && p.height < 1.4)) { if (p.ball) { goal = 0; to = LOW; } else if (p.trough !== undefined) to = L1_CLEAR; }
      else {
        last = p.side === -1 ? 1 : -1;
        let e = p.reach === 'proc' ? -Math.acos(Math.max(.68, p.forward) / r) : Math.acos(THREE.MathUtils.clamp(p.forward / r, .3, .995)); // above level
        const top = LOW + FULL;
        if (p.height - r * Math.sin(e) > top) e = Math.asin(Math.min(.98, (p.height - top) / r));
        goal = last * (Math.PI / 2 - e); to = p.height - r * Math.sin(e);
      }
      while (goal - turn > Math.PI) goal -= 2 * Math.PI; while (turn - goal > Math.PI) goal += 2 * Math.PI;
      // Below level it swings only with the claw above the folded intake and the bumpers.
      const low = Math.cos(turn) < -.35 && Math.abs(goal - turn) > .1 && !p.reach;
      if (low && s.dt > 0) to = Math.max(to, HANDOFF);
      y = lift(y, THREE.MathUtils.clamp(to, LOW, LOW + FULL), s.dt); turn = swing(turn, goal, s.dt);
      const down = SHAFT[1] - y;
      carriage.position.y = -down; chain(-down); if (stage) stage.position.y = -down / FULL * STAGE;
      arm.rotation.x = turn - BIND + last * .44 * dunk(p.algae || p.coral || p.level === 1 ? 0 : s.firing, s.dt);
      deploy = p.trough !== undefined ? troughTip(drop(deploy, p.trough * L1_TIP, s.dt), L1_TIP, p.trough) : p.handoff ? Math.min(deploy, 1 - transferFold(p.handoff)) : drop(deploy, p.coral && !p.ball ? 0 : intakeDeployTarget(s), s.dt);
      intake.rotation.z = UP * (1 - deploy);
      climb.rotation.x = ease(climb.rotation.x, -1.1 * (1 - s.climb), s.dt);
    },
  };
}
