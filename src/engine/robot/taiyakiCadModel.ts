import * as THREE from 'three';
import { armJoint, liftJoint, troughTip } from './scoringReadiness';
import { placeParked, type ModelKit, type PlaceAnim, type RobotModel } from './models';
import { anchor, ease, mount, placeOf, splitPieces, type V2, type V3 } from './reefscapeCadRig';
import { dress5940 } from './dressing/taiyaki5940';

// 5940 BREAD Taiyaki (2025). [C] measured in public Onshape "5940 BREAD 2025 - Taiyaki" (A-0000-Taiyaki), CAD release
// https://www.chiefdelphi.com/t/501347 (#22/#23: the team on what holds what); [B] its technical binder; [CODE]
// github.com/BREAD5940/2025-Public (Superstructure.java, ElevatorPivot.java); [P] TBA 2025 photos (refs/5940-2025/sheet.jpg).
// - Archetype: 2-stage cascade elevator on the robot's left side (full height in 0.5 s) [B]. Its carriage carries the pivot (3.5 in
//   X-contact bearing, 52:1) of a cantilevered end effector: CORAL fingers (z 0) beside an ALGAE squish-wheel claw (z .15) [B, C].
// - CORAL sits over the fingers: two rows of 2 in wheels inside the tube, 95 mm across in its 102 mm bore, "held from the interior"
//   [C, CD]. It points 90° below the line through the two wheel shafts.
// - Setpoints [CODE] (pivot -90° = tube level; the code's inches are the first stage's, the carriage moves twice that): empty and handoff
//   93° at 7.46 in, which puts the fingers level in the middle of the indexer lane, 0.204 m up: that fixes the zero of both.
//   CORAL carry -90° at 10.4 in; L1 -78°; L2/L3 -59° (the code dips to -43° as it scores; here only 5°, the CORAL leaves at the BRANCH's 35°); L4 -45°; REEF ALGAE -47°; ALGAE carry -90° at
//   10.5 in (after L2; 16 in after L3); PROCESSOR -74°; NET -140° whipped to -130°.
// - It can't hold both in the effector: with ALGAE in the claw a CORAL waits in the "gut" (indexer) [CD]. Floor CORAL stops there, then the
//   indexer drives it onto the fingers (INTAKING_CORAL_GUT -> INTAKING_CORAL_HANDOFF) [CODE].
// - Intake end: full-width over-bumper floor intake on the back (source -Y -> robot -X), chain-deployed about the 48T sprocket shaft [B];
//   it stays down while the CORAL goes through. Star wheels turn the CORAL lengthwise into the lane [B]. No station funnel.
// - Climber: torsion-spring arm on the right side (+Z) unfolds outward about bushings at (x .3429, z .437 source); 25:1 winch,
//   1.5 s to lift [B]. Deep cage. 
// - L1: a bar on the intake stops the CORAL there, still lying across; the raised intake spits it back out (L1_INTAKE_HOLD, L1_SPIT,
//   77° from down) [CODE, team5940.org/2025]. The bar isn't in the export. 77° here would rest the side plates on the REEF's lip with the
//   bumpers up to it, so it stands at 90° [EST].
// - Colours: CAD finishes (silver structure, black plates/wheels) match the match photos. Cycle/harvest times [EST].
// Axes: source (Y, Z, X) -> robot (X, Y, Z), meters. Joints measured from concentric CAD hardware (robot-local):
const PIVOT: V3 = [.1905, .2476, -.0953];   // X-contact bearing / 60T sprocket on the carriage
const FINGERS: V2 = [.3063, .6546], LOW: V2 = [.298, .634], HIGH: V2 = [.315, .676]; // middle of the finger wheels; their two shafts
const ALGAE: V3 = [.585, .382, .152];       // ball against the 3 in squish wheels (.388, .242) and (.477, .598)
const INTAKE: V3 = [-.3091, .3112, 0];      // 48T deploy sprocket shaft
const MOUTH: V3 = [-.62, .0575, 0];         // under the front roller, against the bottom one (deployed export pose)
const CLIMB: V3 = [.0254, .437, .3429];     // climber arm bushings, axis +X
const CAGE: V3 = [-.16, .72, .343];         // 1 in tube / fly-swatter contact on the arm
const FLAP: V3 = [-.586, .276, 0];          // star roller shaft: the front roller hangs from it and is free to swing up [B]
const STOW = -1.9, L1_UP = .17, LIFTED = -.95, CLIMB_OUT = 1.15, TOP = 1.62, LANE = .205; // LANE: CORAL on the indexer's tray (.147)
const deg = Math.PI / 180, inch = .0254;
const NOSE = Math.atan2(HIGH[1] - LOW[1], HIGH[0] - LOW[0]) - Math.PI / 2; // tube axis in the export, about -22°
/** Tube centre: pushed on until its end meets the finger plates. */
const ON = .072, CORAL: V3 = [FINGERS[0] + ON * Math.cos(NOSE), FINGERS[1] + ON * Math.sin(NOSE), 0];

export const TAIYAKI = { pivot: PIVOT, coral: CORAL, algae: ALGAE, nose: NOSE, lane: LANE,
  /** Up under the front roller, over the bumper, then along the tray between the star wheels to the lane's drive wheels. */
  route: (): THREE.Vector3[] => ([[MOUTH[0], MOUTH[1]], [-.605, .11], [-.553, .125], [-.51, .187], [-.455, .218], [-.36, .218], [-.27, LANE], [-.12, LANE]] as V2[]).map(([x, y]) => new THREE.Vector3(x, y, 0)) };
/** Carriage height and how far the head is turned from the export, shared by the CAD rig and the simple model. */
export function taiyakiJoints(): (p: PlaceAnim, dt: number) => { rise: number; turn: number } {
  let rise = 0, turn = 0;
  const lift = liftJoint(), swing = armJoint();
  return (p, dt) => {
    const at = (g: V3, a: number): V2 => { const x = g[0] - PIVOT[0], y = g[1] - PIVOT[1]; return [PIVOT[0] + x * Math.cos(a) - y * Math.sin(a), PIVOT[1] + x * Math.sin(a) + y * Math.cos(a)]; };
    const code = (d: number) => -(d + 90) * deg - NOSE; // the code's pivot angle -> turn from the export
    let to = 7.46 * 2 * inch, a = code(93);
    if (p.handoff && !p.ball) { /* waits over the lane */ }
    else if (placeParked(p) || (p.ball && !p.reach && p.height < 1.4)) { if (p.ball || p.coral) { a = code(-90); to = (p.ball ? 10.5 : 10.4) * 2 * inch; } }
    else if (p.algae) {
      const net = p.ball && p.height >= 1.4;
      a = code(net ? -140 : p.reach === 'proc' ? -74 : -47);
      to = p.height - at(ALGAE, a)[1];
      if (net) a = code(-140 + 10 * (p.eject ?? 0));
    } else {
      const aim = [-78, -59, -59, -45][p.level - 1]!, [x, y] = at(CORAL, code(aim));
      to = p.height - y - (p.forward - x) * Math.tan(-(aim + 90) * deg); // the wheels run the CORAL off along its own line
      a = code(p.level === 2 || p.level === 3 ? aim + 5 * (p.eject ?? 0) : aim);
    }
    rise = lift(rise, THREE.MathUtils.clamp(to, 0, TOP), dt); turn = swing(turn, a, dt);
    return { rise, turn };
  };
}

export function buildTaiyakiCad(root: THREE.Group, _k: ModelKit, animated: () => boolean): RobotModel {
  dress5940(root);
  // The export left the spear's cross shaft in the frame node; it turns with the climber arm.
  const spear = splitPieces(root, 'frame', (b, c) => c.y > .66 && b.max.y < .73 && b.min.x > -.04 && b.max.x < .05 && c.z > .3 ? 'spear' : undefined).spear;
  const front = splitPieces(root, 'intake', (b) => b.min.x < -.54 && b.max.x < -.53 && b.min.y > .09 ? 'front' : undefined).front;
  const stage = root.getObjectByName('elevator-stage');
  const carriage = mount(root, 'carriage', [0, 0, 0]);
  const head = mount(root, 'effector', PIVOT, carriage);
  const held = anchor(root, head, CORAL), algae = anchor(root, head, ALGAE);
  const intake = mount(root, 'intake', INTAKE), tip = anchor(root, intake, MOUTH), seat = anchor(root, intake, [-.56, .125, 0]);
  const climber = mount(root, 'climber', CLIMB), cage = anchor(root, climber, CAGE), joints = taiyakiJoints();
  if (spear) climber.attach(spear);
  const flap = mount(root, front?.name ?? 'intake-front', FLAP, intake);
  root.traverse((o) => { if (/^mesh_(15_2|74|18|57|84|87)/.test(o.name)) o.userData.spins = true; }); // indexer stars and flex wheels, intake and claw wheels
  let deploy = 1, out = 0, lifted = 0;
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [Math.cos(NOSE), Math.sin(NOSE), 0], coralBore: true, algaeAnchor: algae, algaeGripScale: [.94, .98, .96],
    intakeAnchor: tip, troughSeat: seat, climbAnchor: cage, handoffStyle: 'conveyor', lightAt: [.19, 1.06, -.18],
    flow: { handoff: TAIYAKI.route, handoffAxis: [1, 0, 0], handoffTurn: [.28, .7], bufferAt: .7 },
    update(s) {
      if (!animated()) return;
      const p = placeOf(s), { rise, turn } = joints(p, s.dt);
      carriage.position.y = rise;
      if (stage) stage.position.y = rise / 2; // cascade: stage 1 moves half the carriage travel
      head.rotation.z = turn;
      // The indexer carries floor CORAL forward, so the intake stays down through the handoff.
      deploy = p.trough !== undefined ? troughTip(ease(deploy, L1_UP, s.dt, 9), L1_UP, p.trough) : p.handoff ? p.handoff < .05 ? ease(deploy, 1, s.dt, 9) : deploy : ease(deploy, s.intaking ? 1 : 0, s.dt, 7);
      intake.rotation.z = (1 - deploy) * STOW;
      // A CORAL lifts the front roller on its way in, then it drops back.
      lifted = ease(lifted, p.handoff && p.handoff < .48 ? 1 : 0, s.dt, 40);
      flap.rotation.z = lifted * LIFTED;
      // Torsion spring unfolds the arm in the endgame; the winch pulls it back upright while lifting.
      out = ease(out, CLIMB_OUT * THREE.MathUtils.clamp((s.climb - .25) / .75, 0, 1), s.dt, 6);
      climber.rotation.x = out;
    },
  };
}
