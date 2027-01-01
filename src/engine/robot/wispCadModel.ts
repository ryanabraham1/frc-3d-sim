import * as THREE from 'three';
import { armJoint, deployJoint, liftJoint, troughTip } from './scoringReadiness';
import { transferFold } from '../../seasons/2025-reefscape/transferVisual';
import { intakeDeployTarget, placeParked, type ModelKit, type PlaceAnim, type RobotModel } from './models';
import { anchor, ease, mount, placeOf, point, splitPieces, type V2, type V3 } from './reefscapeCadRig';
import { dress422 } from './dressing/wisp422';

// 422 Mech Tech Dragons Wisp (2025). [C] measured in public Onshape "Wisp Public" / Main Assembly, CAD release
// https://www.chiefdelphi.com/t/501340; [CODE] github.com/team422/FRC-25 (Constants, SetpointGenerator, Intake, RobotState
// updateComponent); [V] reveal youtu.be/vVE-Cu8ELMs, https://www.chiefdelphi.com/t/497928; [P] TBA pit photos (refs/422-2025/sheet.jpg).
// - Archetype: continuous-belt elevator (fixed 1st stage, 2nd and 3rd stages, carriage). The carriage moves first, then takes the 3rd
//   stage along from 18 in and the 2nd from 45 in [CODE]. On it a wrist turns about the lower wheels' shaft (x .285, y .203) [CODE, C].
// - Manipulator: two rows of green 3 in wheels 155 mm apart grip the CORAL between them, tube pointing out of the front [V 0:14, 0:20].
//   The code's wrist angle is the direction from the lower row to the upper one; the tube points 90° below it. Checked: 27 in, 55° puts
//   the tube 35° nose-down through the L2 release, 71 in, 40° through L4's.
//   Stow and station 100°; L1 95° at 11.5 in; L2/L3 55°; L4 40° [CODE]. The gearbox, its plates and the ALGAE bars do not turn [C, V].
// - ALGAE: clamped between the upper wheels and the foam crossbar of the two curved bars on the carriage [V 0:23, 0:31; C]: wrist 35°, carried
//   with the elevator up 14.5 in, NET at the same angle, PROCESSOR rolled out over the wheels at 0° [CODE]. No floor ALGAE.
// - Intake end: back (source -Y -> robot -X). Station funnel, a V that turns the CORAL lengthwise, a star wheel at its mouth. The floor intake
//   (star rollers and a scoop) picks up CORAL lying across, folds up over the funnel and only then runs it in (kCoralRunThrough at the
//   stow angle) [CODE], so it is a fold handoff; over which side of its roller the CORAL drops is [EST]. For the station it tips 34° back.
// - L1: the intake keeps the CORAL at its hold angle (30°) and rolls it out at 48°, 18° of the 109° down to the carpet (kCoralHold,
//   kOuttaking; the LEDs call this mode L1) [CODE].
// - Climber: right side (+Z). Spring-loaded L plates with hooks; the winch pulls the robot up [EST: unfold angle].
// - Colours: CAD finishes; green printed parts and clear polycarbonate match the pit photos. Rates: simulator estimates.
// Axes: source (Y, Z, X) -> robot (X, Y, Z), meters.
const WRIST: V3 = [.285, .203, 0], UPPER: V2 = [-.092, .13]; // upper wheel row from the wrist in the export
const deg = Math.PI / 180, inch = .0254, ARM = Math.hypot(...UPPER), EXPORT = Math.atan2(UPPER[1], UPPER[0]);
const CORAL: V3 = [WRIST[0] + UPPER[0] / 2, WRIST[1] + UPPER[1] / 2, 0];
/** Ball centre on the carriage: clamped (35°) and rolled out over the wheels (0°). */
const CLAMPED: V2 = [.447, .503], ROLLED: V2 = [.535, .405];
const INTAKE: V3 = [-.1956, .3023, 0], MOUTH: V3 = [-.284, .704, 0]; // CORAL on the scoop against the star rollers, stowed
const CLIMB: V3 = [-.051, .4056, .337], CAGE: V3 = [-.05, .545, .13];
const DEPLOY = 2.0, TIPPED = 34 * deg, L1_TIP = 18 / 109, CLIMB_OUT = 1.5, TOP = 73.5 * inch;

export const WISP = { wrist: WRIST, arm: ARM, clamped: CLAMPED, rolled: ROLLED, intake: INTAKE, mouth: MOUTH,
  station: (): THREE.Vector3[] => [new THREE.Vector3(-.42, .745, 0), new THREE.Vector3(-.3, .67, 0), new THREE.Vector3(-.13, .48, 0), new THREE.Vector3(-.01, .345, 0), new THREE.Vector3(.07, .29, 0)] };
/** Elevator, wrist (the code's angle) and where the ball sits on the carriage, shared by the CAD rig and the simple model. */
export function wispJoints(): (p: PlaceAnim, dt: number) => { rise: number; wrist: number; ball: V2 } {
  let rise = 0, wrist = 100 * deg;
  const lift = liftJoint('wisp-422'), swing = armJoint();
  return (p, dt) => {
    let to = 0, w = 100 * deg;
    if (p.handoff) { /* waits stowed for the CORAL */ }
    else if (placeParked(p)) { if (p.ball) { w = 35 * deg; to = 14.5 * inch; } }
    else if (p.algae) {
      if (p.reach === 'proc') { w = 0; to = p.height - ROLLED[1]; }
      else if (p.ball) { w = 35 * deg; to = Math.max(p.height - CLAMPED[1], 14.5 * inch); }
      else { w = 30 * deg; to = p.height - .138 - WRIST[1] - ARM * Math.sin(w); } // upper wheels just under the ball
    } else {
      w = [95, 55, 55, 40][p.level - 1]! * deg;
      const x = WRIST[0] + ARM / 2 * Math.cos(w), y = WRIST[1] + ARM / 2 * Math.sin(w);
      to = p.height - y - (p.forward - x) * Math.tan(w - Math.PI / 2); // the rollers run the CORAL out along its own line
    }
    rise = lift(rise, THREE.MathUtils.clamp(to, 0, TOP), dt); wrist = swing(wrist, w, dt);
    const k = THREE.MathUtils.clamp(wrist / (35 * deg), 0, 1);
    return { rise, wrist, ball: [ROLLED[0] + (CLAMPED[0] - ROLLED[0]) * k, ROLLED[1] + (CLAMPED[1] - ROLLED[1]) * k] };
  };
}

export function buildWispCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const chains = dress422(root);
  // The export has the whole manipulator in one node: only the wheel plates, their rollers and belts turn.
  const turning = splitPieces(root, 'effector', (b, c) => {
    const upper = c.y > .238 && b.max.y < .4 && c.x > .15, shaft = Math.max(Math.abs(b.min.z), Math.abs(b.max.z)) < .07 && c.x > .24 && c.y > .15 && b.max.y < .4;
    return upper || shaft ? 'wrist' : undefined;
  }).wrist;
  const stage2 = mount(root, 'elevator-stage', [0, 0, 0]), stage3 = mount(root, 'elevator-stage-2', [0, 0, 0]);
  const carriage = mount(root, 'carriage', [0, 0, 0]), fixed = root.getObjectByName('effector');
  if (fixed) carriage.attach(fixed);
  const head = mount(root, turning?.name ?? 'wrist', WRIST, carriage);
  const held = anchor(root, head, CORAL), algae = anchor(root, carriage, [CLAMPED[0], CLAMPED[1], 0]);
  root.traverse((o) => { if (/^mesh_(40|54|81)/.test(o.name)) o.userData.spins = true; }); // green wheels, small rollers, intake stars
  const intake = mount(root, 'intake', INTAKE), tip = anchor(root, intake, MOUTH);
  const climber = mount(root, 'climber', CLIMB), cage = anchor(root, climber, CAGE), joints = wispJoints();
  let deploy = 0, out = 0;
  const drop = deployJoint('wisp-422', 7);
  const nose: V3 = [Math.sin(EXPORT), -Math.cos(EXPORT), 0];
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: nose, algaeAnchor: algae, algaeGripScale: [.96, .96, 1],
    intakeAnchor: tip, climbAnchor: cage, handoffStyle: 'fold', lightAt: [.02, .96, 0],
    flow: { handoff: () => [point(k, tip), new THREE.Vector3(-.26, .775, 0), new THREE.Vector3(-.17, .785, 0), new THREE.Vector3(-.09, .7, 0), new THREE.Vector3(-.075, .5, 0), ...WISP.station().slice(3), point(k, held)], station: WISP.station, handoffTurn: [.04, .4] },
    update(s) {
      if (!animated()) return;
      const p = placeOf(s), { rise, wrist, ball } = joints(p, s.dt);
      head.rotation.z = wrist - EXPORT; algae.position.set(ball[0], ball[1], 0);
      carriage.position.y = rise; stage3.position.y = Math.max(0, rise - 18 * inch); stage2.position.y = Math.max(0, rise - 45 * inch); chains(stage2.position.y);
      const goal = p.handoff ? 1 - transferFold(p.handoff) : p.station && s.intaking ? TIPPED / DEPLOY : p.coral || p.ball ? 0 : intakeDeployTarget(s);
      deploy = p.trough !== undefined ? troughTip(drop(deploy, p.trough * L1_TIP, s.dt), L1_TIP, p.trough) : p.handoff ? Math.min(deploy, goal) : drop(deploy, goal, s.dt);
      intake.rotation.z = deploy * DEPLOY;
      out = ease(out, CLIMB_OUT * THREE.MathUtils.clamp((s.climb - .25) / .75, 0, 1), s.dt, 6);
      climber.rotation.x = out;
    },
  };
}
