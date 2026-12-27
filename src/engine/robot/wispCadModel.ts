import * as THREE from 'three';
import { armJoint, liftJoint } from './scoringReadiness';
import { transferFold } from '../../seasons/2025-reefscape/transferVisual';
import type { ModelKit, RobotModel } from './models';
import { anchor, ease, mount, parked, placeOf, point, type V3 } from './reefscapeCadRig';

// 422 Mech Tech Dragons Wisp (2025). Source: public Onshape "Wisp Public" / Main Assembly, CAD + binder release
// https://www.chiefdelphi.com/t/501340, reveal https://www.chiefdelphi.com/t/497928; TBA 2025 pit photos
// (refs/422-2025/sheet.jpg). The linked binder document has since been deleted, so mechanism behaviour below is read
// from the CAD and photos.
// Checklist:
// - Archetype: continuous-belt elevator (fixed 1st stage, 2nd and 3rd stages, carriage; nested side tubes at
//   ±.197/.165/.133/.10 m) carrying the "Manipulator": two rows of 3 in compliant wheels and sushi rollers eject CORAL
//   lying across the robot, ALGAE Directors and an ALGAE crossbar above it [EST: ALGAE seat]. The team's code
//   (team422/FRC-25) shows a wrist after all: a Kraken on a 7.75 in arm, pivot about x .285, y .203 m on the carriage,
//   stow 100°, L4 40°, L2/L3 55°, L1 112°, ALGAE 30–35°, PROCESSOR 0° [EST: export pose taken as stow].
// - Intake end: back (source -Y -> robot -X). A station funnel (Funnel Mk2) feeds the manipulator; the "Ground Coral"
//   star-wheel arm stows upright over the funnel and swings out over the back bumper about its 36T sprocket shaft,
//   then flips CORAL back up into the funnel (fold handoff); 2.0 rad puts the star wheels on the carpet.
// - Scoring end: front (+X), over the elevator's front face.
// - Climber: right side (+Z). Spring-loaded L plates with hooks pivot about bushings at (x .337, z .4056 source); the
//   MAXPlanetary winch pulls the robot up [EST: unfold angle].
// - Colours: CAD finishes; green printed parts and clear polycarbonate match the pit photos.
// - Rates: unpublished; lift, cycle, drive and climb are simulator estimates.
// Axes: source (Y, Z, X) -> robot (X, Y, Z), meters.
const CORAL: V3 = [.20, .24, 0];     // CORAL across the manipulator, resting on its guides under both wheel rows
const ALGAE: V3 = [.40, .50, 0];     // [EST] ALGAE pinned by the upper wheel row, ALGAE Directors and crossbar
const INTAKE: V3 = [-.1956, .3023, 0];
const MOUTH: V3 = [-.2074, .6692, 0]; // star-wheel roller in the stowed export pose
const CLIMB: V3 = [-.051, .4056, .337];
const CAGE: V3 = [-.05, .545, .13];
const WRIST: V3 = [.285, .203, 0];
const DEPLOY = 2.0, CLIMB_OUT = 1.5, RISE: [number, number] = [0, 1.87]; // 73.5 in of carriage travel (Constants)

export function buildWispCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const stage2 = mount(root, 'elevator-stage', [0, 0, 0]), stage3 = mount(root, 'elevator-stage-2', [0, 0, 0]);
  const carriage = mount(root, 'carriage', [0, 0, 0]), head = mount(root, 'effector', WRIST, carriage);
  const held = anchor(root, head, CORAL), algae = anchor(root, head, ALGAE);
  const intake = mount(root, 'intake', INTAKE), tip = anchor(root, intake, MOUTH);
  const climber = mount(root, 'climber', CLIMB), cage = anchor(root, climber, CAGE);
  let rise = 0, deploy = 0, out = 0, wrist = 0;
  const wristJoint = armJoint(), riseJoint = liftJoint();
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    // CORAL runs lengthwise between the wheel rows, in the plane the wrist turns in (their axles run across the robot
    // and drive it along +X), so the wrist setpoints aim it down the BRANCH (L2/L3 45°, L4 60° nose-down). Drawn across
    // the robot, as it was, the wrist could never point it at a BRANCH.
    heldAnchor: held, coralAxis: [1, 0, 0], algaeAnchor: algae, algaeGripScale: [.82, .94, .82],
    intakeAnchor: tip, climbAnchor: cage, handoffStyle: 'fold', lightAt: [.02, .96, 0],
    flow: { handoff: () => [point(k, tip), new THREE.Vector3(-.12, .50, 0), new THREE.Vector3(.08, .32, 0), point(k, held)] },
    update(s) {
      if (!animated()) return;
      const p = placeOf(s);
      // Wrist from stow (100°): L4 60° and L2/L3 45° nose-down, L1 12° up, ALGAE 65° down (NET / hold), PROCESSOR 100°.
      const deg = parked(p) || p.handoff ? 0 : p.algae ? (p.height < .7 ? -100 : -65) : p.level === 4 ? -60 : p.level === 1 ? 12 : -45;
      wrist = wristJoint(wrist, deg * Math.PI / 180, s.dt); head.rotation.z = wrist;
      const g = p.algae ? ALGAE : CORAL, a = deg * Math.PI / 180;
      const seatY = WRIST[1] + (g[0] - WRIST[0]) * Math.sin(a) + (g[1] - WRIST[1]) * Math.cos(a);
      const target = parked(p) || p.handoff ? 0 : p.height - seatY;
      rise = riseJoint(rise, THREE.MathUtils.clamp(target, RISE[0], RISE[1]), s.dt);
      stage2.position.y = rise / 3; stage3.position.y = rise * 2 / 3; carriage.position.y = rise;
      deploy = p.handoff ? 1 - transferFold(p.handoff) : ease(deploy, s.intaking ? 1 : 0, s.dt, 7);
      intake.rotation.z = deploy * DEPLOY;
      out = ease(out, CLIMB_OUT * THREE.MathUtils.clamp((s.climb - .25) / .75, 0, 1), s.dt, 6);
      climber.rotation.x = out;
    },
  };
}
