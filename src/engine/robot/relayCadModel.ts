import * as THREE from 'three';
import { armJoint, liftJoint } from './scoringReadiness';
import { placeParked, type ModelKit, type RobotModel } from './models';
import { anchor, ease, mount, placeOf, splitPieces, type V3 } from './reefscapeCadRig';

// 3005 RoboChargers Relay (2025). Source: public Onshape "3005 2025: FULL ROBOT (PUBLIC)", CAD release
// https://www.chiefdelphi.com/t/504887, reveal https://www.chiefdelphi.com/t/493529; TBA 2025 photo (refs/3005-2025/sheet.jpg).
// Checklist:
// - Archetype (reveal): "a coral ejector and an algae gripper attached to a laterator, mounted on a 3 stage elevator";
//   continuous chain elevator (CAD thread). CORAL goes through the elevator: the station chute and serializer feed it
//   up into the ejector from behind. The laterator is a fore-aft slide (FRC3005/Reefscape-2025 Visualization places
//   the ejector at (lateratorPos, 0, stage3)): it pre-extends 0.076 m while the elevator rises, slides the ejector out
//   over the bumper (0.385 m) to score and retracts (LateratorConstants).
// - Intake end: back (source +Y -> robot -X): Coral Chute with a flap and the Coral Serializer. No floor intake.
// - Scoring end: front (+X); the ejector shoots CORAL forward and down along its roller rows (reference "Coral (Deployed)").
// - ALGAE: gripper (two pairs of 3 in roller wheels) pivoting on the carriage at the 7A12 arm sprocket. The ball sits between
//   the wheel pairs, 16.2 in from the pivot (algaeGripperLengthMeters). It stows AND carries the ball pointing up and back at
//   homeAngle = holdAngle = -119.8°, over the ejector and in front of the mast (reveal 0:09), and swings forward to work:
//   REEF -54° then level, PROCESSOR -10°, NET -80° -> -40° flick, floor 22° (AlgaeConstants; 0° = level forward, + = down).
//   Floor ALGAE comes in over the front bumper with the gripper down (reveal 0:21); the ball's own size sets 29° here.
// - Climber: "Climber V2" arm on the right side (+Z), pivoting on the 8F01 sprocket (axis along the robot) with hooks
//   and a guide wedge; it swings up and out over the right bumper for the deep cage [EST: angle], and
//   leans out a little while a ball is carried, whose seat the exported climber pose crosses [EST].
// - Colours: black structure and clear polycarbonate match the TBA photo; the pink block-CAD wiring harness is omitted.
// - Rates: unpublished; lift, cycle and climb are simulator estimates.
// Axes: source (-Y, Z, -X) -> robot (X, Y, Z), meters, origin at the frame centre on the carpet.
const CORAL: V3 = [.249, .247, 0];      // on the line of reference "Coral (Deployed)", drawn off the chute lip: nose just past the plates (TBA photo)
const AXIS: V3 = [.908, -.419, 0];      // CORAL leaves forward and down along the lower roller row
const GRIP: V3 = [.31, .406, 0];        // algae gripper pivot (7A12 arm sprocket)
const BALL = .4115, HOME = 119.8 * Math.PI / 180; // ball centre from the pivot; home angle above level
const ALGAE: V3 = [GRIP[0] + BALL * Math.cos(HOME), GRIP[1] + BALL * Math.sin(HOME), 0];
const CHUTE: V3 = [-.1, .45, 0];        // serializer outlet below the ejector
const CLIMB: V3 = [.031, .459, .315];   // 8F01 climber sprocket, axis +X
const CAGE: V3 = [0, .6, .097];         // hooks and guide wedge
const CLIMB_OUT = 1.6, LEAN = .55, RISE: [number, number] = [0, 1.75], SLIDE = .385, PRE = .076;

export function buildRelayCad(root: THREE.Group, _k: ModelKit, animated: () => boolean): RobotModel {
  const stage1 = mount(root, 'elevator-stage', [0, 0, 0]), stage2 = mount(root, 'elevator-stage-2', [0, 0, 0]);
  const carriage = mount(root, 'carriage', [0, 0, 0]), ejector = mount(root, 'effector', [0, 0, 0], carriage);
  const gripper = mount(root, 'algae', GRIP, carriage);
  const held = anchor(root, ejector, CORAL), algae = anchor(root, gripper, ALGAE), chute = anchor(root, root, CHUTE);
  const climber = mount(root, 'climber', CLIMB), cage = anchor(root, climber, CAGE);
  root.traverse((o) => { if (/^mesh_103/.test(o.name)) o.userData.spins = true; }); // the gripper's four roller wheels
  // The export draws the sloping clear guard over the electronics as one sheet straight through the ejector: notch it there.
  const guard = splitPieces(root, 'frame', (b) => b.min.x > -.13 && b.min.x < -.1 && b.max.x > .36 && b.min.y > .12 && b.max.y > .37 && b.max.y < .4 ? 'guard' : undefined).guard;
  if (guard) {
    guard.visible = false;
    const clear = new THREE.MeshStandardMaterial({ color: 0xb8c4cc, transparent: true, opacity: .28, roughness: .15, side: THREE.DoubleSide });
    const sheet = (a: [number, number], b: [number, number], z0: number, z1: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]), .003, z1 - z0), clear);
      m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (z0 + z1) / 2); m.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]); root.add(m);
    };
    sheet([-.114, .383], [.09, .287], -.267, .292);
    for (const [z0, z1] of [[-.267, -.115], [.115, .292]]) { sheet([.09, .287], [.3, .196], z0!, z1!); sheet([.3, .196], [.37, .132], z0!, z1!); }
  }
  let rise = 0, tilt = 0, out = 0, slide = 0;
  const riseJoint = liftJoint('relay-3005'), tiltJoint = armJoint('relay-3005', 'wrist'), slideJoint = liftJoint();
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [AXIS[0], AXIS[1], AXIS[2]], algaeAnchor: algae, algaeGripScale: [.96, .96, .76], algaeSeated: true,
    intakeAnchor: chute, flow: { station: () => [new THREE.Vector3(-.3, .54, 0), new THREE.Vector3(-.02, .388, 0), new THREE.Vector3(.1, .34, 0)] }, climbAnchor: cage, handoffStyle: 'direct', lightAt: [-.19, 1.02, .29],
    update(s) {
      if (!animated()) return;
      const p = placeOf(s);
      const ball = p.algae || !!p.ball;
      // Home while driving, and on the way up to the NET until the lift is high.
      const home = placeParked(p) || (p.algae && p.ball && !p.reach && p.height < 1.4);
      let up = HOME, target = 0; // gripper angle above level; carriage lift
      if (p.reach === 'floor') up = -Math.asin((GRIP[1] - .206) / BALL);
      else if (!home && p.algae) {
        up = p.reach === 'proc' ? Math.asin(THREE.MathUtils.clamp((p.height - GRIP[1]) / BALL, -.2, .2)) : Math.acos(THREE.MathUtils.clamp((p.forward - GRIP[0]) / BALL, .2, .999));
        target = p.height - GRIP[1] - BALL * Math.sin(up);
      } else if (!home) target = p.height - CORAL[1];
      rise = riseJoint(rise, THREE.MathUtils.clamp(target, RISE[0], RISE[1]), s.dt);
      stage1.position.y = rise / 3; stage2.position.y = rise * 2 / 3; carriage.position.y = rise;
      tilt = tiltJoint(tilt, up - HOME, s.dt); gripper.rotation.z = tilt;
      // Laterator: pre-extends while rising, then slides the ejector out to put the CORAL on the release point.
      const coral = !home && !p.algae && !p.reach, rising = coral && Math.abs(rise - target) > .05;
      const reach = !coral ? 0 : rising ? PRE : THREE.MathUtils.clamp(p.forward - CORAL[0], PRE, SLIDE);
      slide = slideJoint(slide, reach, s.dt); ejector.position.x = slide;
      out = ease(out, Math.max(ball ? LEAN : 0, CLIMB_OUT * THREE.MathUtils.clamp((s.climb - .25) / .75, 0, 1)), s.dt, 6);
      climber.rotation.x = out;
    },
  };
}
