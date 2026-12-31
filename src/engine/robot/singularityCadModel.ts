import * as THREE from 'three';
import { armJoint, liftJoint } from './scoringReadiness';
import { bar, mat, placeParked, type ModelKit, type PlaceAnim, type RobotModel } from './models';
import { anchor, ease, mount, placeOf, type V3 } from './reefscapeCadRig';
import { dress1706 } from './dressing/singularity1706';

// 1706 Ratchet Rockers Singularity (2025). Source: public Onshape "RS-000 Singularity - Public Release", CAD/code
// release https://www.chiefdelphi.com/t/510177 (code: github.com/rr1706/konshu, whose README lists the subsystems),
// teaser https://www.chiefdelphi.com/t/495400. TBA has no 2025 photos for 1706; the teaser video frames
// (refs/cd-495400/sheet.jpg) show the blue bumpers, clear funnel and elevator.
// Checklist (CAD + code README unless marked):
// - Archetype: three-stage belt elevator (RS-200, nested tube pairs at |y| .2413 / .2032 / .1651 source) with a carriage
//   (RS-300) driving a pivoting arm (RS400, "Arm" Kraken through 48T sprockets on a MAXSpline shaft). The arm carries a
//   narrow CORAL channel (plates 13 cm apart, CORAL lengthwise) and stealth wheels that pin ALGAE on its front face
//   ("Algae on Arm" / "Coral on Arm" motors), so it holds one of each ("can hold the coral and the algae at the same time",
//   Behind the Bumpers youtu.be/SvBYbyf57zo 3:05). The CORAL rides ON the lower stealth wheels, under the ALGAE plates [CAD].
// - Intake end: CORAL only from the station funnel at the back (RS-700 belt-roller ramp sloping down to the arm pivot).
//   No floor CORAL intake. Floor ALGAE: front over-the-bumper roller (RS-500, "Algae Intake Deploy" + roller) on a large
//   curved rack (888T, 20 DP: 0.564 m pitch radius) driven by a fixed pinion; the roller retracts along that arc into
//   the frame. It is only out for a floor ALGAE, which it rolls up over the bumper onto the arm, dipped to its PROCESSOR angle;
//   roller and arm then go home and the ball rides high in front of the elevator (AlgaeIntakeCommand; video 1:48-1:53). [EST: arc centre fitted through the pinion and rack ends, travel 0.7 rad, enough to bring the roller inside the bumper].
// - Scoring end: front (+X, source -X), over the bumper by the arm. NET over the back: "it can flip over the top to score in the
//   barge without having to spin all the way around" (video 3:26).
// - Angles: rr1706/konshu ArmConstants, relative to the export (station -44°), + = nose up: REEF ALGAE -20°, PROCESSOR and floor
//   -52°, NET +61° (limit +76°). For CORAL those angles do not carry the tube to the BRANCH, so the channel is aimed at the release
//   point instead; with that the elevator lands within a few cm of the code's heights (L2 22.25 in, L4 72.25 in) [EST: angles].
// - Climber: "Harpoon" (RS-600) at the back, cage rollers on a winch-driven arm pivoting on the 40T sprocket shaft
//   [EST: swing angle].
// - Colours: CAD finishes; blue bumpers omitted (drawn by the sim).
// - Rates: unpublished; lift, cycle and climb are simulator estimates.
// Axes: source (-X, Z, Y) -> robot (X, Y, Z), origin moved to the frame centre (offset .3555 m) and the wheel contact.
const PIVOT: V3 = [.0761, .3745, 0];   // MAXSpline arm shaft / 48T sprockets on the carriage
const CORAL: V3 = [.2624, .3183, 0];   // CORAL on the lower stealth wheels (its radius plus theirs above the middle one, less the squeeze)
const ALGAE: V3 = [.4435, .52, 0];     // reference ALGAE in the export, pinned by the front stealth wheels
const FUNNEL: V3 = [-.1545, .461, 0];  // bottom of the funnel's belt-roller ramp
const CLIMB: V3 = [-.3049, .4641, 0];  // 40T sprocket shaft, axis +Z
const CAGE: V3 = [-.43, .55, 0];       // harpoon fingers and 3 in compliant cage rollers
const AXIS: V3 = [.742, -.671, 0];     // CORAL runs along the channel (export pose)
const RACK: V3 = [.283, .69, 0];        // centre of the 888T curved rack's pitch circle (the pinion sits on it)
const RETRACT = -.7, OUT = .12, CLIMB_OUT = .7, RISE: [number, number] = [0, 1.86], OVER = 1.2, deg = Math.PI / 180;
/** Channel slope for L1-L4; the export's is -42.3°. */
const SLOPE = [-8, -29.6, -29.6, -36], SLOPE0 = -42.3;

export const SINGULARITY = { pivot: PIVOT, coral: CORAL, algae: ALGAE, slope: SLOPE0 * deg, station: (): THREE.Vector3[] => [new THREE.Vector3(-.38, .73, 0), new THREE.Vector3(-.25, .625, 0), new THREE.Vector3(-.06, .54, 0), new THREE.Vector3(.09, .46, 0)] };
/** Elevator, arm and ALGAE roller motion, shared by the CAD rig and the simple model; the arm's angle is from the export's. */
export function singularityJoints(): (p: PlaceAnim, dt: number) => { rise: number; pitch: number; deploy: number } {
  let rise = 0, pitch = 0, deploy = 0;
  const riseJoint = liftJoint('singularity-1706'), pitchJoint = armJoint('singularity-1706');
  return (p, dt) => {
    const floor = p.reach === 'floor', seat = (g: V3, a: number): [number, number] => {
      const x = g[0] - PIVOT[0], y = g[1] - PIVOT[1]; return [PIVOT[0] + x * Math.cos(a) - y * Math.sin(a), PIVOT[1] + x * Math.sin(a) + y * Math.cos(a)];
    };
    let r = 0, a = 0;
    if (floor) { a = -52 * deg; r = .2; } // over the bumper [EST: 3 in above the code's 5.7 in]
    else if (!placeParked(p) && !(p.algae && p.ball && !p.reach && p.side === 2 && p.height < 1.4)) {
      if (p.algae) {
        const net = p.side === 2 && !p.reach;
        // Reaching for a REEF ALGAE the lower wheels touch it first, then roll it up onto the arm.
        a = (net ? 76 : p.reach === 'proc' ? -52 : p.ball ? -20 : -8) * deg;
        r = p.height - (net || p.reach || p.ball ? seat(ALGAE, a)[1] : PIVOT[1]);
      } else {
        const slope = SLOPE[p.level - 1]! * deg; a = slope - SLOPE0 * deg;
        const g = seat(CORAL, a); r = p.height - g[1] - (p.forward - g[0]) * Math.tan(slope); // the channel points at the release
      }
      r = THREE.MathUtils.clamp(r, RISE[0], RISE[1]);
    }
    // The arm only turns over the elevator's top bar once the carriage is high enough, and comes back before it goes down.
    if (a > 1 && dt > 0 && rise < OVER) a = 0;
    if (dt > 0 && pitch > .75) r = Math.max(r, OVER);
    rise = riseJoint(rise, r, dt); pitch = pitchJoint(pitch, a, dt);
    // The roller stays on the ball until the arm has lifted it clear.
    deploy = ease(deploy, floor || (p.ball && deploy > .5 && pitch < -.3) ? 1 : 0, dt, 6);
    return { rise, pitch, deploy };
  };
}

export function buildSingularityCad(root: THREE.Group, _k: ModelKit, animated: () => boolean): RobotModel {
  const chains = dress1706(root);
  const stage2 = mount(root, 'elevator-stage', [0, 0, 0]), stage3 = mount(root, 'elevator-stage-2', [0, 0, 0]);
  const carriage = mount(root, 'carriage', [0, 0, 0]), arm = mount(root, 'effector', PIVOT, carriage);
  const held = anchor(root, arm, CORAL), algae = anchor(root, arm, ALGAE);
  const intake = mount(root, 'intake', RACK);
  const funnel = anchor(root, root, FUNNEL);
  const climber = mount(root, 'climber', CLIMB), cage = anchor(root, climber, CAGE);
  // The export leaves out what holds the small box behind the left corner: a post on the belly pan [EST].
  const post = new THREE.Group(); root.add(post); bar(post, [-.137, .07, .08], [-.137, .125, .08], .016, mat(0x2a2c30));
  const joints = singularityJoints();
  let out = 0;
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [AXIS[0], AXIS[1], AXIS[2]], algaeAnchor: algae, algaeGripScale: [.8, .96, .8],
    intakeAnchor: funnel, climbAnchor: cage, handoffStyle: 'direct', flow: { station: SINGULARITY.station }, lightAt: [.07, .947, .25],
    update(s) {
      if (!animated()) return;
      const { rise, pitch, deploy } = joints(placeOf(s), s.dt);
      // Three-stage elevator: each stage carries an equal share of the carriage travel [EST: cascade rigging].
      stage2.position.y = rise / 3; stage3.position.y = rise * 2 / 3; carriage.position.y = rise; chains(rise);
      arm.rotation.z = pitch;
      // The export has the ALGAE roller run out over the front bumper; the rack carries it back along its arc when idle.
      intake.rotation.z = (1 - deploy) * RETRACT + deploy * OUT;
      out = ease(out, CLIMB_OUT * THREE.MathUtils.clamp((s.climb - .25) / .75, 0, 1), s.dt, 6);
      climber.rotation.z = out;
    },
  };
}
