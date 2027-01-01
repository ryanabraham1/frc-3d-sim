import * as THREE from 'three';
import { placeParked, type ModelKit, type PlaceAnim, type RobotModel } from './models';
import { armJoint, liftJoint } from './scoringReadiness';
import { anchor, ease, mount, placeOf, type V3 } from './reefscapeCadRig';
import { dress604 } from './dressing/quixilver604';

// 604 Quixilver (2025). [CODE] github.com/frc604/2025-public FRC-2025 (Constants, SafelyStowAndIntakeCommand, AlgaeGround,
// IntakeOrScoreAlgaeCommand), [C] measured in the supplied CAD export, [V] Behind the Bumpers youtu.be/vNXxb_Tdr4w,
// [P] TBA photos (refs/604-2025/sheet.jpg).
// - Archetype: 27 in elevator + arm + wrist, "scoring mechanism in the front, funnel in the back, climber hidden" [V]. No floor CORAL.
// - Gripper: CORAL lies on top of the plate between four roller posts, pointing out of the front; ALGAE sits in the plate's cut-out
//   against the two front wheel stacks [V 2:20, 4:50; C]. Seats [CODE Viz3d]: CORAL 3 in behind and 3.5 in above the wrist, ALGAE 10.5 in ahead.
//   Drawn 1.7 in further out, or the CORAL's tail stays in the funnel's feed wheels.
// - Station: the funnel's two rollers shove the CORAL straight into the gripper, which waits folded down in front of it
//   (elevator 2 in, arm -82.5°, wrist 72°) [CODE, V 3:10]. It stays there with the CORAL.
// - CORAL [CODE, arm / gripper above level]: L1 -45°/+10°, L2 and L3 -40°/-10°, L4 +40°/-40°.
// - ALGAE [CODE]: carried with the arm and gripper hanging at -75°, the ball resting on the plank over the front bumper [V 4:29, 4:53];
//   floor -49°/-41.5° at elevator 0; REEF level gripper; PROCESSOR +5°. NET over the BACK: elevator up with the ball still low, then the
//   arm swings to vertical with the gripper 60° past it and throws over the funnel [CODE, V 4:29].
// - The sim stands closer at the REEF and holds the ball further out at the PROCESSOR than 604 does, so there the arm angle follows
//   the target [EST]. For L1 the rollers nose the CORAL out over the trough before it drops [EST]. The export has no plank: its size is from the photos [EST].
// - Climber: stows under the funnel, swings out behind and pulls the CAGE up into the funnel's flaps [V 5:30; angles EST].
const SHAFT: V3 = [.1016, 1.208, 0], WRIST: V3 = [.62, 1.08, 0], deg = Math.PI / 180, inch = .0254;
const L = Math.hypot(WRIST[0] - SHAFT[0], WRIST[1] - SHAFT[1]), ARM0 = Math.atan2(WRIST[1] - SHAFT[1], WRIST[0] - SHAFT[0]), GRIP0 = 10 * deg;
/** Seats in the gripper's own frame (ahead, above the plate). */
const TUBE: [number, number] = [-1.3 * inch, 3.5 * inch], BALL: [number, number] = [10.5 * inch, 0];
const ZERO = 31.75 * inch, TOP = ZERO + 27 * inch + .03;
const turned = (v: [number, number], a: number): [number, number] => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
const seat = (v: [number, number]): V3 => { const r = turned(v, GRIP0); return [WRIST[0] + r[0], WRIST[1] + r[1], 0]; };
/** Lowest the ball's centre may be when `x` ahead of the robot's centre: it rides on the plank and rolls over the bumper (a few mm of squash). */
const R = .199, over = (x: number, edge: number, top: number) => x <= edge ? top + R : x < edge + R ? top + Math.sqrt(R * R - (x - edge) ** 2) : 0;
const rest = (x: number) => Math.max(.206, over(x, .333, .198), over(x, .452, .165));
const HINGE: V3 = [-.3429, .4636, 0], CAGE: V3 = [-.37, .564, 0];

export const QUIXILVER = { shaftX: SHAFT[0], arm: L, tube: TUBE, ball: BALL };
/** Elevator, arm, wrist and gripper-roller motion, shared by the CAD rig and the simple model: angles above level. */
export function quixilverJoints(): (p: PlaceAnim, dt: number) => { y: number; phi: number; grip: number; nose: number } {
  let y = ZERO + 2 * inch, phi = -82.5 * deg, grip = -10.5 * deg, nose = 0;
  const lift = liftJoint('quixilver-604-2025'), swing = armJoint('quixilver-604-2025'), twist = armJoint('quixilver-604-2025', 'wrist');
  return (p, dt) => {
    const ball = !!p.ball || p.algae;
    let to = ZERO + 2 * inch, slip = 0, a = -82.5 * deg, g = -10.5 * deg;
    const net = !!p.algae && !p.reach && p.side === 2;
    if (p.reach === 'floor') { to = ZERO; a = -50.5 * deg; g = -41.5 * deg; }
    else if (placeParked(p) || (net && p.height < 1.4)) {
      if (ball) { to = net ? TOP : ZERO; a = g = -75 * deg; }
    } else {
      const low = p.height < 1.05;
      let up = true;
      if (net) g = 150 * deg;
      else if (p.algae) { g = p.reach === 'proc' ? 5 * deg : 0; up = p.reach !== 'proc' && !low; }
      else { g = [10, -10, -10, -40][p.level - 1]! * deg; up = p.level === 4; }
      const o = turned(p.algae ? BALL : TUBE, g), x = p.side === 2 ? -p.forward : p.forward;
      if (!p.algae && p.level === 1) {
        a = Math.asin(THREE.MathUtils.clamp((p.height - ZERO - o[1]) / L, -.9, 0));
        slip = THREE.MathUtils.clamp((x - SHAFT[0] - L * Math.cos(a) - o[0]) / Math.cos(g), 0, .08);
      } else a = Math.acos(THREE.MathUtils.clamp((x - SHAFT[0] - o[0]) / L, -.2, .999)) * (up ? 1 : -1);
      to = p.height - L * Math.sin(a) - o[1];
    }
    y = lift(y, THREE.MathUtils.clamp(to, ZERO, TOP), dt); phi = swing(phi, a, dt); grip = twist(grip, g, dt);
    if (p.ball && !net) y = Math.min(TOP, Math.max(y, rest(SHAFT[0] + L * Math.cos(phi) + BALL[0] * Math.cos(grip)) - L * Math.sin(phi) - BALL[0] * Math.sin(grip)));
    nose = ease(nose, slip, dt, 7);
    return { y, phi, grip, nose };
  };
}

export function buildQuixilverCad(root: THREE.Group, _k: ModelKit, animated: () => boolean): RobotModel {
  dress604(root);
  const carriage = mount(root, 'carriage', [0, 0, 0]), stage = root.getObjectByName('elevator-stage');
  const arm = mount(root, 'arm', SHAFT, carriage), gripper = mount(root, 'effector', WRIST, arm);
  if (stage) carriage.attach(stage); // single stage: the arm's shaft is on it
  const held = anchor(root, gripper, seat(TUBE)), algae = anchor(root, gripper, seat(BALL)), mouth = anchor(root, root, [-.2, .55, 0]);
  root.traverse((o) => { if (/^mesh_7[14]/.test(o.name)) o.userData.spins = true; }); // roller posts and front wheels
  const climb = mount(root, 'climber', HINGE), cage = anchor(root, climb, CAGE);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(.13, .02, .5), new THREE.MeshStandardMaterial({ color: 0xc2a378, roughness: .85 }));
  plank.position.set(.268, .188, 0); root.add(plank);
  const nest = held.position.clone(), out = new THREE.Vector3(Math.cos(GRIP0), Math.sin(GRIP0), 0), joints = quixilverJoints();
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [Math.cos(GRIP0), Math.sin(GRIP0), 0], algaeAnchor: algae, algaeGripScale: [.94, 1, .94], algaeSeated: true,
    intakeAnchor: mouth, climbAnchor: cage, handoffStyle: 'direct', lightAt: [0, 1.065, .15],
    flow: { station: () => [new THREE.Vector3(-.42, .8, 0), new THREE.Vector3(-.25, .7, 0), new THREE.Vector3(-.12, .545, 0), new THREE.Vector3(.03, .466, 0)] },
    update(s) {
      if (!animated()) return;
      const { y, phi, grip, nose } = joints(placeOf(s), s.dt);
      held.position.copy(nest).addScaledVector(out, nose);
      carriage.position.y = y - SHAFT[1]; arm.rotation.z = phi - ARM0; gripper.rotation.z = grip - GRIP0 - (phi - ARM0);
      climb.rotation.z = ease(climb.rotation.z, -(110 + 250 * THREE.MathUtils.clamp(s.climb, 0, 1)) * deg, s.dt);
    },
  };
}
