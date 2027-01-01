import * as THREE from 'three';
import { armJoint, liftJoint } from './scoringReadiness';
import { placeParked, type ModelKit, type RobotModel } from './models';
import { anchor, ease, mount, placeOf, splitPieces, type V3 } from './reefscapeCadRig';
import { dress190 } from './dressing/redundancy190';

// 190 Gompei and the H.E.R.D. Redundancy (2025 V2). Source: public Onshape "A-25B-0000" (frc190.onshape.com), CAD
// release https://www.chiefdelphi.com/t/503355 (V1 StackUp + V2 Redundancy), reveal https://www.chiefdelphi.com/t/493653;
// TBA 2025 photos (refs/190-2025/sheet.jpg) and the CAD render in the release thread.
// Checklist (CAD + release thread unless marked):
// - Archetype: two-stage elevator (V2: 2 Krakens; Team-190/2k25-Robot-Code) carrying "Gustav", a narrow CORAL end effector (plates 12 cm apart, CORAL
//   lengthwise) whose top star wheels flip CORAL up onto L4 ("the star wheel helped grab the lip of the coral and flip
//   it onto L4"), and "The Claw", an ALGAE arm pivoting on Gustav's claw shaft.
// - Intake end: CORAL only from the "clapping funnel" at the back (source -Y -> robot -X); its flaps close to hold CORAL
//   and fold for the climb [flaps not animated]. Floor ALGAE: front over-the-bumper roller on racks (A-25B-6000) that runs
//   out 0.35 m in front of the bumper (code); its retracted rack is Gustav's CORAL hard stop; the claw holds ALGAE in front of Gustav.
//   Floor ALGAE is the only thing that moves the roller out (V2_RedundancySuperstructure states, Team-190/2k25-Robot-Code: extension
//   .3496 m at FLOOR_ACQUISITION, 0 for every CORAL and station state), and it "allows the algae to come right into the claw"
//   (team interview, youtu.be/QgLcTDN-Lnw). With ALGAE aboard the claw goes to STOW_UP, straight up over the elevator, which is
//   also how it scores in the NET: the hook then opens backward, so the ball leaves over the robot's back (same interview,
//   2:12-2:27, ball falls behind the elevator; TBA photo with the funnel under the ball).
// - Scoring end: front (+X).
// - Climber: gas-spring ("BansBach") arm with a grappling hook at the back, Kraken winch [EST: swing angle and pivot].
// - Colours: CAD finishes (black structure, red plates) match the V2 render and match photos; bumpers drawn by the sim.
// - Rates: weight about 115 lb (reveal thread, V1); lift, cycle and climb are simulator estimates.
// Axes: source (Y, Z, X) -> robot (X, Y, Z), meters, origin at the frame centre on the carpet.
const CORAL: V3 = [.225, .551, 0];       // CORAL on Gustav's lower rollers, its nose on the hard stop (the retracted roller's rack)
const AXIS: V3 = [.905, -.426, 0];
const CLAW: V3 = [.133, .688, 0];        // CLAW PIVOT SHAFT, axis +Z
const ALGAE: V3 = [.435, .21, 0];        // ALGAE in the hook, on the lower wheels and the upper pad, export (STOW_DOWN) pose
const FUNNEL: V3 = [-.01, .6, 0];        // funnel throat above Gustav
const CLIMB: V3 = [-.222, .133, 0];      // climber arm shaft (72T gear), axis +Z [EST]
const CAGE: V3 = [-.18, .55, 0];         // grappling hook
const SLIDE = .35, CLIMB_OUT = 1.2, RISE: [number, number] = [0, 1.443], CARRIAGE_FIRST = .82;
const FLOOR_RISE = .242;                 // ElevatorPositions.ALGAE_INTAKE

export function buildRedundancyCad(root: THREE.Group, _k: ModelKit, animated: () => boolean): RobotModel {
  const chain = dress190(root);
  const stage = mount(root, 'elevator-stage', [0, 0, 0]), carriage = mount(root, 'carriage', [0, 0, 0]);
  const gustav = mount(root, 'effector', [0, 0, 0], carriage), claw = mount(root, 'algae', CLAW, gustav);
  const held = anchor(root, gustav, CORAL), algae = anchor(root, claw, ALGAE), funnel = anchor(root, root, FUNNEL);
  // Only the racks and the roller run out: the pinion shaft, its gears and the guide plates stay on the frame.
  splitPieces(root, 'intake', (b) => b.min.x > -.11 && b.max.x < .3 ? 'intake-drive' : undefined);
  const intake = mount(root, 'intake', [0, 0, 0]);
  const climber = mount(root, 'climber', CLIMB), cage = anchor(root, climber, CAGE);
  const seat = new THREE.Vector2(ALGAE[0] - CLAW[0], ALGAE[1] - CLAW[1]);
  let rise = 0, tilt = 0, slide = 0, out = 0;
  const riseJoint = liftJoint('redundancy-190'), tiltJoint = armJoint('redundancy-190', 'wrist');
  root.traverse((o) => { if (/^mesh_(57_4|62)$/.test(o.name)) o.userData.spins = true; }); // the floor intake's 1 in roller
  // Floor ALGAE rolls in under that roller and is squeezed over the bumper's top edge into the claw: 31 cm between the two for a
  // 41 cm ball, so both press into it.
  const EDGE: [number, number, number] = [.437, .165, 0], way = [[.69, .206], [.62, .222], [.558, .262], [.505, .35]].map(([x, y]) => new THREE.Vector3(x, y, 0));
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [AXIS[0], AXIS[1], AXIS[2]], algaeAnchor: algae, algaeGripScale: [.8, .96, .8], algaeSeated: true,
    intakeAnchor: funnel, flow: { station: () => [new THREE.Vector3(-.36, .86, 0), new THREE.Vector3(-.24, .78, 0), new THREE.Vector3(0, .67, 0)],
      algaeFloor: () => ({ route: way, press: [[.34 + slide * SLIDE, .365, .0125], EDGE] }) }, climbAnchor: cage, handoffStyle: 'direct', lightAt: [.07, 1.07, .2],
    update(s) {
      if (!animated()) return;
      const p = placeOf(s), reach = p.reach === 'floor', stowed = placeParked(p);
      // The claw swings the ball up over the elevator before the lift moves (NET) and after it is aboard.
      const carry = !!p.ball && p.reach !== 'proc' && !reach;
      // Claw from STOW_DOWN (-77°, the export pose), V2_RedundancyManipulatorConstants: floor +3.5°, REEF +30.7°,
      // PROCESSOR +35.7°, STOW_UP +152° (carry and NET).
      const lifting = carry && stowed && slide > .5 && tilt < .3 && rise < FLOOR_RISE + .08; // up off the roller's rail before it swings
      const want = reach || lifting ? .061 : carry ? 2.653 : !p.algae ? 0 : p.reach === 'proc' ? .623 : .536;
      const seatY = CLAW[1] + seat.clone().rotateAround(new THREE.Vector2(), want).y;
      const target = reach ? FLOOR_RISE : carry && stowed && tilt < 1.2 ? FLOOR_RISE + .1 : stowed ? 0 : p.height - (p.algae || p.reach ? seatY : CORAL[1]);
      rise = riseJoint(rise, THREE.MathUtils.clamp(target, RISE[0], RISE[1]), s.dt);
      // Mechanism3d: the carriage climbs its own stage first, then stage 1 carries the rest.
      stage.position.y = Math.max(0, rise - CARRIAGE_FIRST); carriage.position.y = rise; chain(stage.position.y);
      tilt = tiltJoint(tilt, want, s.dt); claw.rotation.z = tilt;
      slide = ease(slide, reach || (p.ball && stowed && tilt < 1.4) ? 1 : 0, s.dt, 6); intake.position.x = slide * SLIDE;
      out = ease(out, CLIMB_OUT * THREE.MathUtils.clamp((s.climb - .25) / .75, 0, 1), s.dt, 6);
      climber.rotation.z = out;
    },
  };
}
