import * as THREE from 'three';
import { bar, passThroughTarget, placeParked, spin, tubeMat, type ModelKit, type RobotModel } from './models';
import { armJoint, liftJoint } from './scoringReadiness';
import { anchor, ease, mount, placeOf, splitPieces, type V3 } from './reefscapeCadRig';

// 1690 Orbit WHISPER (2025). [R] reveal video youtu.be/Tnl4hQlI1Gc, [I] Behind the Bumpers interview youtu.be/cR4SveW2Rjc,
// [T] team thread chiefdelphi.com/t/492064 (post numbers), [C] measured in the CAD release (same thread).
// - Archetype: differential elevator + one rigid carbon arm that swings across the robot (about X) and over the top; no
//   wrist, no turret; scores off both sides. Floor CORAL intake on one side (+z).
// - One vacuum cup holds everything: a small bellow for CORAL inside a moulded silicone seal for ALGAE [T86, T177, I 5:41–8:29].
//   The tube sits crosswise on the cup's face, the ball on the seal.
// - CORAL is placed from ABOVE: arm raised about 35–50°, tube nose-down off its tip; L4 with the arm level, tube upright
//   [R 0:27–0:28, 0:32].
// - Floor intake: star rollers on a four-bar [C], a pass-through: it stays out while a CORAL goes through and folds up
//   beside the mast to drive and score [R 0:27–0:31]. The tube comes in lying along the robot, turns between the two powered
//   funnel wheels and lies crosswise in the cradle under the elevator, where the cup comes down on it [R 0:30–0:31, T107].
// - The conveyor can keep a CORAL while the arm works with ALGAE [T109].
// - ALGAE comes off the REEF with the arm out sideways, then rides on top of the raised arm and is thrown up from there at
//   the NET [R 0:33–0:39, 1:20–1:35]. Off the carpet it was only taken a few times all year [T197]: with the cup, over the
//   side without the intake [EST].
// - [EST]: how far the bank folds, the driving pose with CORAL, carriage travel.
const SHOULDER: V3 = [-.2147, .8365, 0], WRIST: V3 = [0, .46, 0], CORAL: V3 = [0, .35, 0], ALGAE: V3 = [0, .213, 0];
const TUBE = SHOULDER[1] - CORAL[1], BALL = SHOULDER[1] - ALGAE[1], CLIMB: V3 = [.26, .28, 0];
/** Carriage limits (`OVER_BANK`: the shoulder height at which a swinging CORAL clears the folded roller bank), the cradle under the elevator (CORAL centre), and the shoulder height that rides ALGAE over the mast. */
const LOWEST = .32, OVER_BANK = 1.2, STAGE_FROM = .935, CRADLE_Y = .197, CARRY_Y = .66;
// Four-bar of the roller bank (z, y): upper link A–P, lower link B–Q, roller head on P–Q.
const A = [.145, .165], B = [.228, .051], P = [.513, .26], Q = [.62, .225], FOLD = 60 * Math.PI / 180;
const len = (a: number[], b: number[]) => Math.hypot(b[0] - a[0], b[1] - a[1]), ang = (a: number[], b: number[]) => Math.atan2(b[1] - a[1], b[0] - a[0]);
/** Turn of the lower link and of the roller head, and where P goes, with the upper link raised by `t`. */
function fourBar(t: number): { lower: number; head: number; p: number[] } {
  const u = ang(A, P) + t, p = [A[0] + len(A, P) * Math.cos(u), A[1] + len(A, P) * Math.sin(u)];
  const d = len(B, p), l = len(B, Q), h = len(P, Q), b = ang(B, p) - Math.acos(THREE.MathUtils.clamp((l * l + d * d - h * h) / (2 * l * d), -1, 1));
  const q = [B[0] + l * Math.cos(b), B[1] + l * Math.sin(b)];
  return { lower: b - ang(B, Q), head: ang(p, q) - ang(P, Q), p };
}

export function buildWhisperCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  splitPieces(root, 'intake', (b, c, color) => {
    const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y;
    if (color === 0x0711ff || (sx < .04 && sy < .05 && Math.abs(c.x) < .2 && b.min.z > .32 && b.max.z - b.min.z < .05) || (c.y < .06 && c.z > .5 && sx > .3)) return c.z > .6 ? 'front' : c.y < .06 ? 'bottom' : c.z > .45 ? 'middle' : 'back';
    if (b.max.z < .34) {
      if (sx < .01 && Math.abs(c.x) > .25) return undefined;
      if (Math.abs(c.x) > .186 && c.y > .13) return 'upper';
      return Math.abs(c.x) > .184 && sy > .1 ? 'lower' : undefined; // the rest is bolted to the chassis
    }
    if (b.min.z < .13) return 'upper';
    if (b.min.z < .2) return 'lower';
    return c.z < .34 ? undefined : c.z > .55 || c.y < .2 ? 'head' : 'upper';
  });
  const pin = (name: string, z: number, y: number, parent?: THREE.Object3D) => { const g = mount(root, `intake-${name}`, [0, y, z]); if (parent) { root.updateMatrixWorld(true); parent.attach(g); } return g; };
  const upper = pin('upper', A[0], A[1]), lower = pin('lower', B[0], B[1]), head = pin('head', P[0], P[1]);
  const rollers = [pin('front', .6375, .159, head), pin('bottom', .516, .031, head), pin('middle', .5135, .26, upper), pin('back', .386, .285, upper)];
  const carriage = mount(root, 'carriage', [0, 0, 0]), stage = root.getObjectByName('elevator-stage');
  const arm = mount(root, 'arm', SHOULDER), wrist = mount(root, 'effector', WRIST, arm);
  root.updateMatrixWorld(true); carriage.attach(arm);
  // The post-season export omits its carbon arm: a tube along the measured axis carries the cup; its section is an estimate.
  const tube = new THREE.Group(); root.add(tube); bar(tube, SHOULDER, WRIST, .035, tubeMat(0x242628)); root.updateMatrixWorld(true); arm.attach(tube);
  const held = anchor(root, wrist, CORAL), algae = anchor(root, wrist, ALGAE), tip = anchor(root, head, [0, .0575, .70]);
  const climb = mount(root, 'climber', CLIMB), latch = root.getObjectByName('climber-latch');
  if (latch) { root.updateMatrixWorld(true); climb.attach(latch); }
  const grip = k.config.climber.gripOffset, cage = anchor(root, climb, [grip?.[0] ?? CLIMB[0], CLIMB[1] + .1, grip?.[1] ?? 0]);
  let y = .9, turn = 0, deploy = 0, fold = -1.1;
  const lift = liftJoint(), swing = armJoint();
  return {
    replaces: ['chassis', 'mast', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    heldAnchor: held, coralAxis: [0, 0, 1], algaeAnchor: algae, algaeGripScale: [.96, .94, .96], intakeAnchor: tip, climbAnchor: cage,
    handoffStyle: 'conveyor', lightAt: [SHOULDER[0], 1.065, .15],
    // Under the front roller, over the bottom one and the bumper, along the conveyor floor (y .135) under its clear roof and
    // between the funnel wheels, into the tray under the elevator.
    flow: {
      handoff: () => [[.70, .0575], [.635, .0585], [.565, .12], [.50, .175], [.44, CRADLE_Y], [-.005, CRADLE_Y]].map(([z, h]) => new THREE.Vector3(0, h, z)),
      entryAxis: [1, 0, 0], handoffAxis: [0, 0, 1], handoffTurn: [.3, .58], bufferAt: .7,
    },
    update(s) {
      if (!animated()) return;
      const p = placeOf(s), r = p.algae ? BALL : TUBE;
      // `turn` = the arm's angle from hanging straight down, + toward -z.
      let goal = 0, to = .9;
      const out = p.reach === 'floor' ? 1 : p.side === 1 ? 1 : -1;
      if (s.climb > .01) { goal = Math.PI; to = LOWEST; } // elevator to zero, arm to pi [T109]
      else if (p.handoff) to = CRADLE_Y + TUBE;
      else if (placeParked(p)) { if (p.algae) { goal = Math.PI * (turn < 0 ? -1 : 1); to = CARRY_Y; } else { goal = 20 * Math.PI / 180; to = .93; } }
      else if (p.reach === 'floor') { goal = 86 * Math.PI / 180; to = LOWEST; }
      else {
        const e = Math.acos(THREE.MathUtils.clamp(p.forward / r, .3, .985)); // above level
        goal = out * (Math.PI / 2 + e); to = p.height - r * Math.sin(e);
      }
      // The long way round is never the way: over the top from one side to the other.
      while (goal - turn > Math.PI) goal -= 2 * Math.PI; while (turn - goal > Math.PI) goal += 2 * Math.PI;
      // Hanging inside the robot the cup stays above the conveyor and electronics.
      const clear = LOWEST + (CRADLE_Y + TUBE - LOWEST) * Math.max(0, Math.cos(turn));
      // On the intake side the arm first lifts what it holds over the roller bank, then swings.
      const bank = s.dt > 0 && Math.min(turn, goal) < -.25 && Math.max(turn, goal) > -1.7;
      if (bank) to = Math.max(to, OVER_BANK);
      y = lift(y, Math.max(clear, to), s.dt); turn = swing(turn, bank && y < OVER_BANK - .12 ? turn : goal, s.dt);
      carriage.position.y = y - SHOULDER[1]; arm.rotation.x = turn;
      if (stage) stage.position.y = Math.max(0, y - STAGE_FROM);
      deploy = ease(deploy, passThroughTarget(s), s.dt, 7);
      const t = (1 - deploy) * FOLD, link = fourBar(t);
      upper.rotation.x = -t; lower.rotation.x = -link.lower; head.rotation.x = -link.head; head.position.set(0, link.p[1], link.p[0]);
      if (deploy > .5 && (s.intaking || p.handoff)) for (const [i, w] of rollers.entries()) spin(w, i === 1 ? -30 : 30, s.dt, 'x');
      for (const w of rollers) w.userData.spins = true;
      fold = ease(fold, -1.1 * (1 - s.climb), s.dt); climb.rotation.x = fold;
    },
  };
}
