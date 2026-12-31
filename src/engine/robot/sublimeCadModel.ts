import * as THREE from 'three';
import { approach, passThroughTarget, placeParked, spin, type ModelKit, type RobotModel } from './models';
import { armJoint, deployJoint, freeJoint, liftJoint } from './scoringReadiness';
import { anchor, ease, fourBar, mount, placeOf, splitPieces, type V2, type V3 } from './reefscapeCadRig';
import { dress1678 } from './dressing/sublime1678';

// 1678 Citrus Circuits SUBLIME (2025). [I] Behind the Bumpers interview youtu.be/gUJUAoHRq8I, [S] team code
// github.com/frc1678/C2025-Public (PivotConstants, ElevatorConstants, Superstructure), [C] measured in the CAD release.
// - Archetype: elevator + one pivot carrying a rigid clear end effector, no wrist, no turret; scores over the front, collects
//   CORAL off the floor at the back. One motor drives both ends of the effector: CORAL nose one side, ALGAE horns the other [I 4:50].
// - CORAL is gripped from the INSIDE by two pairs of small wheels on the nose, 0.095 m across: a CORAL's bore [C].
// - ALGAE is pinched between two orange wheels and the rod across the tips of the curved horns; the ball squashes a lot
//   [I 11:52–12:03].
// - Pivot angle a in the code ↔ nose direction 90° - a. Intake / tuck -90° (nose level, pointing back into the indexer),
//   CORAL hold 60°, L1 102°, L2/L3 100.75°, L4 140°, ALGAE hold -120°, PROCESSOR and floor ALGAE -90°, NET -218° [S]. With
//   the code's elevator heights that puts the CORAL at 0.69 / 0.86 / 1.26 / 2.02 m: the BRANCHES.
// - Floor intake: four-bar over the bumper [I 2:18, C], a pass-through: ramp, side wheels and indexer tray bring the CORAL
//   lengthwise to the nose; it stays down until the effector has it (and 1 s more), then lifts to 55° [S].
// - Floor ALGAE: two flexible plates with a roller fold down at the front and pull the ball back into the horns [I 6:08].
// - [EST]: the angle of those plates; the CORAL's path under the intake rollers.
/** The climber folds inward about its long axle, stopping clear of the CORAL's way out of the indexer. [EST] */
const FOLDED = -115 * Math.PI / 180;
const DEG = Math.PI / 180, SHOULDER: V3 = [.1778, .52025, 0], WRIST: V3 = [.16, .82, -.06];
const NOSE: V3 = [.96, .28, 0], CORAL: V3 = [.300, .831, 0], ALGAE: V3 = [-.083, .598, -.137];
const PADS: V3 = [.303, .179, 0], CLIMB: V3 = [.03, .32, -.305];
/** Shoulder height with the elevator down, its stage, and the code's elevator heights for what isn't aimed at a target. */
const STOW = .481, STAGE_FROM = .90, HOLD_CORAL = STOW + .3355, HOLD_ALGAE = STOW + .493;
const BIND = Math.atan2(NOSE[1], NOSE[0]);
/** Turn of the effector from the exported pose for a pivot angle in the team's code. */
const turnFor = (code: number) => (90 - code) * DEG - BIND;
/** The code tips the ball further back (-218°); the sim's fixed NET arc leaves up and forward, so the horns open that way. [EST] */
const NET = -153;
const LEVEL: Record<number, number> = { 1: 102, 2: 100.75, 3: 100.75, 4: 140 };
const above = (p: V3, turn: number) => (p[0] - SHOULDER[0]) * Math.sin(turn) + (p[1] - SHOULDER[1]) * Math.cos(turn);
// Four-bar pivots (out from the robot, up).
const A: V2 = [.14, .235], B: V2 = [.247, .183], P: V2 = [.444, .266], Q: V2 = [.526, .195], bank = fourBar(A, B, P, Q), FOLD = 52 * DEG;

export function buildSublimeCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  splitPieces(root, 'intake', (b, c, color) => {
    if (color === 0x65a149) return c.x < -.45 ? 'front' : 'back';
    if (Math.abs(c.x + .444) < .004 && Math.abs(c.y - .266) < .004 && b.max.x - b.min.x < .075) return 'mid';
    if (b.min.x > -.29) return undefined; // gearboxes and brackets on the chassis
    if (b.max.x > -.2 || (c.y > .31 && c.x < -.45)) return 'upper';
    return b.max.x > -.26 ? 'lower' : 'head';
  });
  const pin = (name: string, at: V2, parent?: THREE.Object3D) => { const g = mount(root, `intake-${name}`, [-at[0], at[1], 0]); if (parent) { root.updateMatrixWorld(true); parent.attach(g); } return g; };
  const upper = pin('upper', A), lower = pin('lower', B), head = pin('head', P), rollers = [pin('front', [.5355, .163], head), pin('back', [.331, .2865], head), pin('mid', P, head)];
  // The pads' gearbox stays on the frame; plates and roller swing.
  splitPieces(root, 'algae-intake', (b, c) => c.y > .24 || (b.max.y > .3) ? 'pads' : undefined);
  dress1678(root);
  const pads = mount(root, 'algae-intake-pads', PADS);
  const carriage = mount(root, 'carriage', [0, 0, 0]), stage = root.getObjectByName('elevator-stage');
  const arm = mount(root, 'arm', SHOULDER), wrist = mount(root, 'effector', WRIST);
  root.updateMatrixWorld(true); carriage.attach(arm);
  const pivot = new THREE.Group(); pivot.name = 'cad-pivot'; pivot.position.fromArray(SHOULDER); root.add(pivot); root.updateMatrixWorld(true);
  pivot.attach(wrist); carriage.attach(pivot);
  const held = anchor(root, wrist, CORAL), algae = anchor(root, wrist, ALGAE), tip = anchor(root, head, [-.66, .0575, 0]);
  splitPieces(root, 'climber', (b) => b.max.y < .1 ? 'winch' : undefined); // the winch motor stays bolted to the chassis
  const climb = mount(root, 'climber', CLIMB), latch = root.getObjectByName('climber-latch');
  if (latch) { root.updateMatrixWorld(true); climb.attach(latch); }
  const grip = k.config.climber.gripOffset, cage = anchor(root, climb, [grip?.[0] ?? CLIMB[0], CLIMB[1] + .1, grip?.[1] ?? CLIMB[2]]);
  let y = STOW, code = -90, deploy = 0, pad = 0, fold = FOLDED;
  const lift = liftJoint('sublime-1678'), swing = armJoint('sublime-1678'), drop = deployJoint('sublime-1678', 7), padLow = freeJoint('sublime-1678', 'algaeIntake', (from, to, dt) => approach(from, to, 10, dt));
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: NOSE, coralBore: true, algaeAnchor: algae, algaeGripScale: [1.02, 1.02, .76], intakeAnchor: tip, climbAnchor: cage,
    handoffStyle: 'conveyor', lightAt: [SHOULDER[0], 1.03, .15],
    // Under the front stars, over the bottom roller, up the ramp and the bumper, lengthwise along the tray (y .165) to the nose.
    flow: {
      handoff: () => [[-.66, .0575], [-.56, .06], [-.50, .11], [-.46, .18], [-.42, .218], [-.33, .225], [-.026, .222]].map(([x, h]) => new THREE.Vector3(x, h, 0)),
      handoffAxis: [1, 0, 0], handoffTurn: [.34, .6],
    },
    update(s) {
      if (!animated()) return;
      const p = placeOf(s), seat = p.algae ? ALGAE : CORAL;
      let goal = -90, to = STOW;
      if (p.reach === 'proc') to = p.height - above(ALGAE, turnFor(-90));
      else if (p.reach === 'floor') to = STOW + .05;
      else if (p.handoff) to = STOW;
      else if (placeParked(p)) { if (p.algae) { goal = s.dt > 0 && code > -100 && y < HOLD_ALGAE - .06 ? -90 : -120; to = HOLD_ALGAE; } /* lifts the ball off the pads before it tucks in */ else if (p.coral) { goal = 60; to = HOLD_CORAL; } }
      else {
        goal = p.algae ? (p.algaeMode ? -100 : NET) : LEVEL[p.level] ?? 100.75;
        to = Math.max(p.algae && !p.algaeMode ? HOLD_ALGAE : STOW, p.height - above(seat, turnFor(goal)));
      }
      // Straight up out of the indexer before the pivot turns over the top.
      const inTray = s.dt > 0 && code < -60 && goal > 0;
      if (inTray) to = Math.max(to, HOLD_CORAL);
      y = lift(y, to, s.dt); code = swing(code * DEG, (inTray && y < HOLD_CORAL - .06 ? code : goal) * DEG, s.dt) / DEG;
      carriage.position.y = y - SHOULDER[1]; pivot.rotation.z = turnFor(code);
      if (stage) stage.position.y = Math.max(0, y - STAGE_FROM);
      deploy = drop(deploy, passThroughTarget(s, .95), s.dt);
      const t = (1 - deploy) * FOLD, link = bank(t);
      upper.rotation.z = -t; lower.rotation.z = -link.lower; head.rotation.z = -link.head; head.position.set(-link.p[0], link.p[1], 0);
      for (const w of rollers) { w.userData.spins = true; if (deploy > .5 && s.enabled) spin(w, 30, s.dt); }
      // Down for a floor ALGAE, and out of the ball's way whenever it is low. For L1 the code drops them to 55° (Superstructure.java
      // L1_SCORE), so the CORAL rolls out over them; upright (90°) in the export [EST: that zero, so set where the CORAL clears them].
      const low = p.reach === 'proc' ? -86 : p.reach === 'floor' ? (p.algae ? -22 : -52) : p.carry && y < HOLD_ALGAE - .02 ? -60 : p.level === 1 && !p.algae && !placeParked(p) ? -48 : 0;
      // They rise only as fast as the ball clears them [EST].
      pad = low && low * DEG < pad ? padLow(pad, low * DEG, s.dt) : approach(pad, low * DEG, low ? 10 : 5, s.dt); pads.rotation.z = pad;
      fold = ease(fold, FOLDED * (1 - s.climb), s.dt); climb.rotation.x = fold;
    },
  };
}
