import * as THREE from 'three';
import { passThroughTarget, placeParked, type ModelKit, type RobotModel } from './models';
import { armJoint, liftJoint, troughTip } from './scoringReadiness';
import { anchor, ease, mount, placeOf, splitPieces, type V3 } from './reefscapeCadRig';
import { dress111 } from './dressing/wildstang111';

// 111 WildStang (2025, with the ground intake added after Northern Lights). [CODE] wildstang/2025_111_robot_software
// (SuperstructurePosition: arm and lift per pose; SuperstructureSubsystem; GroundIntake; CoralPath), [C] measured in the CAD
// export, [V] Behind the Bumpers youtu.be/LQM4GOc4akg, [P] TBA photos (refs/111-2025/sheet.jpg).
// - Archetype: elevator + one arm that turns about the robot's X, a CORAL gripper on one end and an ALGAE hook on the other, set
//   6.5 in apart along the robot so it can take ALGAE and score CORAL in one move [V 3:20, C].
// - CORAL: the tube goes end-on over rollers INSIDE its bore, "internal rollers that allow the coral to go inside of the
//   gripper" [V 2:50], in a clear flared hood; it lies along the arm [C]. ALGAE: two green wheel pairs across a hook [P].
// - Arm angles: the code's stations (9 and 106 motor turns) mirror each other about straight down (57.5), and the export hangs at
//   41° below level over the intake = GROUND_INTAKE 38.9, so 2.6° per turn. Lift 0.0201 m per unit: L2 and L3 (17.3, 37.3) are one
//   branch apart. With both, the arm's line passes through every BRANCH release point, so the calibration holds [EST from CODE + C].
// - Poses [CODE]: empty = CORAL head straight down, ALGAE head up; with CORAL = lifted and tilted out 20°; L2/L3 nose 17°/15° down,
//   L4 31°; REEF ALGAE 18° above level; PROCESSOR level at lift 0; NET 61° up. All over the side opposite the floor intake.
// - Floor intake on the right (+Z) [C]: two motors, a centring ramp turns the CORAL end-on as it passes through into the waiting
//   gripper [V 1:40]. It does NOT fold as it hands over: the code keeps it DEPLOYED (INTAKING and NEUTRAL) and only raises it for
//   L1, the station and the climb. Here it comes up once the CORAL has gone through, to stay clear of the field.
// - L1 stays in the floor intake and goes out of it, that side to the REEF [V 2:10]: raised as soon as it has the CORAL (L1 = -20 of
//   -21.1 motor turns), dropped a little (-15) as it scores (GroundIntake.java INTAKING_L1, PRE_L1, SCORE_L1) [CODE]. The export's
//   intake hangs out over the bumper even when up, so the robot stands off and it drops only half that far, clear of the REEF [EST].
const SHAFT: V3 = [-.088, .6455, 0], BIND = -41 * Math.PI / 180, REACH = .34, BX = .0915;
const CORAL: V3 = [-.0735, SHAFT[1] + REACH * Math.sin(BIND), REACH * Math.cos(BIND)];
const ALGAE: V3 = [BX, .892, -.405];
const HINGE: V3 = [.0603, .2556, .33435], TIP: V3 = [.0603, .0575, .76], CLIMB: V3 = [.28, .45, 0], CAGE: V3 = [.72, .53, .05];
const deg = Math.PI / 180, LIFT = .0201, BALL = Math.hypot(ALGAE[2], ALGAE[1] - SHAFT[1]);
/** The ball's direction runs this far ahead of the CORAL end's (seen from the front, + = up from +Z). */
const LEAD = Math.atan2(ALGAE[1] - SHAFT[1], ALGAE[2]) - BIND;
const DOWN = -90 * deg, TILT = -110 * deg, CLEAR = -117 * deg, STATION = -216 * deg, INTAKE = BIND;
/** How far down the intake is (1 = on the carpet) with an L1 CORAL in it, and as it scores. */
const L1_HOLD = 1.1 / 21.1, L1_SCORE = .15;

export function buildWildstangCad(root: THREE.Group, _k: ModelKit, animated: () => boolean): RobotModel {
  dress111(root);
  // The export merged the tall carriage that carries the arm up inside the moving stage into the frame.
  const slide = splitPieces(root, 'frame', (b) => b.min.x > -.232 && b.max.x < -.17 && Math.abs(b.min.z) < .082 && Math.abs(b.max.z) < .082 && b.min.y > .06 && b.max.y < .7 ? 'slide' : undefined).slide;
  const carriage = mount(root, 'carriage', [0, 0, 0]), arm = mount(root, 'arm', SHAFT, carriage);
  const gripper = mount(root, 'coral-head', CORAL, arm), hook = mount(root, 'algae-head', ALGAE, arm);
  const stage = root.getObjectByName('elevator-stage');
  const held = anchor(root, gripper, CORAL), algae = anchor(root, hook, ALGAE);
  root.traverse((o) => { if (/^mesh_(88|89|110)$/.test(o.name)) o.userData.spins = true; }); // the hook's wheels and the intake's star rollers
  const intake = mount(root, 'intake', HINGE), tip = anchor(root, intake, TIP), seat = anchor(root, intake, [.05, .12, .645]);
  const climb = mount(root, 'climber', CLIMB), cage = anchor(root, climb, CAGE);
  if (slide) carriage.attach(slide);
  let y = SHAFT[1], turn = DOWN, deploy = 0;
  const lift = liftJoint(), swing = armJoint();
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [0, Math.sin(BIND), Math.cos(BIND)], coralBore: true, algaeAnchor: algae, algaeGripScale: [.94, .94, .9],
    intakeAnchor: tip, troughSeat: seat, climbAnchor: cage, handoffStyle: 'conveyor', lightAt: [-.2, 1.081, .11],
    // Under the star rollers and up the ramp, whose edges swing the tube end-on into the hood.
    flow: {
      handoff: () => ([[.06, .0575, .76], [.05, .1, .67], [.0, .185, .56], [-.05, .285, .435], [-.0735, .345, .35]] as V3[]).map((v) => new THREE.Vector3(...v)),
      handoffAxis: [0, Math.sin(BIND), Math.cos(BIND)], handoffTurn: [.25, .75],
    },
    update(s) {
      if (!animated()) return;
      const p = placeOf(s);
      let goal = DOWN, to = SHAFT[1];
      if (p.handoff) goal = INTAKE;
      else if (placeParked(p) || (p.algae && p.ball && !p.reach && p.height < 1.4)) {
        if (p.coral) { goal = TILT; to += (p.level <= 2 ? 17.3 : 28.3) * LIFT; }
        else if (p.station && s.intaking) goal = STATION;
        else if (s.intaking && !p.algaeMode && !p.ball) goal = INTAKE;
      } else if (p.algae) {
        const up = p.reach === 'proc' ? -Math.asin(THREE.MathUtils.clamp((SHAFT[1] - p.height) / BALL, 0, .37)) : p.height > 1.7 ? 61 * deg : 18.4 * deg;
        goal = -Math.PI - up - LEAD + 2 * Math.PI; while (goal > .7) goal -= 2 * Math.PI;
        to = p.height - BALL * Math.sin(up);
      } else {
        const nose = [4, 17, 15, 31][p.level - 1]! * deg;
        goal = -Math.PI + nose;
        // The release point lies on the arm's own line: the rollers run the CORAL out along it.
        to = p.height + p.forward * Math.tan(nose);
        if (s.dt > 0 && turn > CLEAR - .15 && y < to - .25) goal = CLEAR; // up first, then out (BACK_CLEAR)
      }
      y = lift(y, THREE.MathUtils.clamp(to, SHAFT[1], SHAFT[1] + 1.75), s.dt); turn = swing(turn, goal, s.dt);
      carriage.position.y = y - SHAFT[1]; arm.rotation.x = BIND - turn;
      if (stage) stage.position.y = (y - SHAFT[1]) / 2;
      deploy = troughTip(ease(deploy, p.trough !== undefined ? (p.trough ? L1_SCORE : L1_HOLD) : passThroughTarget(s), s.dt, 8), L1_SCORE, p.trough); intake.rotation.x = -(1 - deploy) * 1.3;
      climb.rotation.z = ease(climb.rotation.z, 1.25 * (1 - s.climb), s.dt);
    },
  };
}
