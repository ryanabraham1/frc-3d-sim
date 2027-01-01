import * as THREE from 'three';
import { bar, intakeDeployTarget, mat, placeParked, type ModelKit, type RobotModel } from './models';
import { armJoint, deployJoint, followThrough, liftJoint, troughTip } from './scoringReadiness';
import { anchor, mount, placeOf, type V3 } from './reefscapeCadRig';
import { dress1778 } from './dressing/subzero1778';
import { transferFold } from '../../seasons/2025-reefscape/transferVisual';

// 1778 Chill Out SubZero (2025). [CODE] FIRST1778/2025-Robot-Code-Public (Superstructure.kt, Arm.kt, Elevator.kt, Intake.kt:
// arm angles from straight down, elevator inches), [T] CAD & code release chiefdelphi.com/t/501460 (post numbers), [C] measured
// in that CAD, [P] TBA pit photo (refs/1778-2025/sheet.jpg).
// - Archetype: belt elevator + one rigid arm swinging across the robot (about X), no wrist; scores off both sides [CODE].
// - Claw: four wheels in two pairs with a half-round cup between them [C, P]. CORAL lies in the cup across the arm, pinched by
//   both pairs. ALGAE is too big for the cup and sits on top of the four wheels.
// - The arm hangs straight down only to take CORAL (Rest / Handoff). Holding CORAL it stands straight up (PreScore, 20 in),
//   holding ALGAE too (AlgaeRest, 15 in) [CODE].
// - Scoring: arm 130° (L4 135°), dunks to 105° (100°) as it lets go; ALGAE off the REEF at 100°, PROCESSOR 70°, NET 160° [CODE].
//   The simulator's own placement distances ask for 130° too.
// - Floor intake at the back: it folds up as soon as its line break sees the CORAL and hands it over up there [CODE Intake.kt,
//   T52], so unlike a pass-through it does NOT stay down. Down to Up is 126° [CODE]; the CAD sits 27° above Down, where the lower
//   (taped, fixed) roller would touch the carpet and the plate's notch sits over the bumper [C].
// - Handoff: the claw waits clear above the rollers (Handoff, 33.25 in) and the intake spits the CORAL up into it [CODE, T47].
// - With ALGAE on the arm a CORAL waits in the folded intake until the ball is gone [CODE].
// - L1: with the trough selected the CORAL never leaves the folded intake, which opens 25.6° from Up and rolls it out while the
//   claw waits above it (Trough, 38 in) [CODE]. A CORAL already in the claw goes in from the claw instead of the code's
//   ReverseHandoff (owner's decision). Not modelled: its
//   code can take ALGAE off the carpet with the arm out to the left (AlgaeGroundIntake).
const SHAFT: V3 = [-.05, .222, 0], CORAL: V3 = [-.243, .756, .006], ALGAE: V3 = [-.243, .956, .006];
const TUBE = CORAL[1] - SHAFT[1], BALL = ALGAE[1] - SHAFT[1];
const HINGE: V3 = [-.33, .17, 0], CUP: V3 = [-.56, .214, 0], UP = -99 * Math.PI / 180, DOWN = 27 * Math.PI / 180;
/** Intake opening for the trough: 25.6° of the 126° from Up to Down [CODE]. */
const L1_TIP = 25.64 / 126;
/** Arm-shaft heights: waiting for a CORAL, taking it, holding CORAL and holding ALGAE (elevator inches from the code). */
const REST = SHAFT[1] + .914, HANDOFF = SHAFT[1] + .845, TROUGH = SHAFT[1] + .965, PRESCORE = SHAFT[1] + .508, ALGAE_REST = SHAFT[1] + .381, TOP = SHAFT[1] + 1.397;

export function buildSubzeroCad(root: THREE.Group, _k: ModelKit, animated: () => boolean): RobotModel {
  dress1778(root);
  const carriage = mount(root, 'carriage', [0, 0, 0]), arm = mount(root, 'arm', SHAFT, carriage), head = mount(root, 'effector', CORAL, arm);
  // The export leaves out what holds the two small boards behind the front rail: a post on the belly pan [EST].
  const post = new THREE.Group(); root.add(post); bar(post, [.2325, .018, -.045], [.2325, .066, -.045], .016, mat(0x2a2c30));
  const stage = root.getObjectByName('elevator-stage');
  const held = anchor(root, head, CORAL), algae = anchor(root, arm, ALGAE); // on the arm: its four wheels carry the ball
  root.traverse((o) => { if (/^mesh_(50|69)/.test(o.name)) o.userData.spins = true; }); // the claw's four wheels, the intake's rollers
  const intake = mount(root, 'intake', HINGE), cup = anchor(root, intake, CUP);
  let y = REST, turn = Math.PI, deploy = 0, last = 1;
  const lift = liftJoint('subzero-1778'), swing = armJoint('subzero-1778'), drop = deployJoint('subzero-1778', 8), dunk = followThrough();
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'funnel'],
    heldAnchor: held, coralAxis: [0, 0, 1], algaeAnchor: algae, algaeGripScale: [.96, .94, .96], intakeAnchor: cup,
    handoffStyle: 'fold', lightAt: [.02, 1.06, 0],
    flow: { handoff: () => [] },
    update(s) {
      if (!animated()) return;
      const p = placeOf(s), r = p.algae ? BALL : TUBE;
      // `turn` = the arm's angle from straight up, + toward the robot's right (+z).
      let goal = Math.PI, to = REST;
      if (p.handoff) to = HANDOFF;
      else if (placeParked(p) || (p.algae && p.ball && !p.reach && p.height < 1.4)) { // the ball rides up on the raised arm, then leans out at the NET
        if (p.ball) { goal = 0; to = ALGAE_REST; } else if (p.coral) { goal = 0; to = PRESCORE; } else if (p.trough !== undefined) to = TROUGH;
      } else {
        last = p.side === -1 ? 1 : -1;
        let e = p.reach === 'proc' ? -20 * Math.PI / 180 : Math.acos(THREE.MathUtils.clamp(p.forward / r, .3, .995)); // above level
        // L4 is above the lift's top with the arm that far out: it stands steeper (135°) and dunks out onto the BRANCH.
        if (p.height - r * Math.sin(e) > TOP) e = Math.asin(Math.min(.98, (p.height - TOP) / r));
        goal = last * (Math.PI / 2 - e); to = p.height - r * Math.sin(e);
      }
      while (goal - turn > Math.PI) goal -= 2 * Math.PI; while (turn - goal > Math.PI) goal += 2 * Math.PI;
      // Below level it swings only with the claw above the folded intake, as the code's safety table does.
      const low = Math.cos(turn) < -.35 && Math.abs(goal - turn) > .1 && p.reach !== 'proc';
      if (low && s.dt > 0) to = Math.max(to, HANDOFF);
      y = lift(y, THREE.MathUtils.clamp(to, SHAFT[1], TOP), s.dt); turn = swing(turn, goal, s.dt);
      carriage.position.y = y - SHAFT[1]; if (stage) stage.position.y = carriage.position.y / 2;
      arm.rotation.x = turn + last * .44 * dunk(p.level === 4 && p.coral && (p.eject ?? 0) > .5 ? 1 : p.algae || p.coral || p.level === 1 ? 0 : s.firing, s.dt);
      deploy = p.trough !== undefined ? troughTip(drop(deploy, p.trough * L1_TIP, s.dt), L1_TIP, p.trough) : p.handoff ? Math.min(deploy, 1 - transferFold(p.handoff)) : drop(deploy, p.coral && !p.ball ? 0 : intakeDeployTarget(s), s.dt);
      intake.rotation.z = UP + (DOWN - UP) * deploy;
    },
  };
}
