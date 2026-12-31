import { bumpersTouch } from '@engine/ai/steering';
import type { FieldPose } from '@engine/coords';
import type { Robot } from '@engine/robot/robot';
import * as C from './constants';
import type { ReefscapeRules } from './rules';

/** Air (m) kept between two robots lined up on the REEF: vision error plus a little drift. */
const GAP_M = 0.06;

/**
 * Is there room to stand at `pose` next to our teammates? BRANCHES on neighboring faces are close enough that two
 * robots lined up on them can touch, each holding the other a few centimeters short of scoring. Teammates count where
 * they are going (`rules.plannedTargets`) and, if they are stopped with no plan (a human driver), where they stand.
 */
function roomAt(rules: ReefscapeRules, robot: Robot, pose: FieldPose, teammates: readonly Robot[]): boolean {
  return teammates.every((o) => {
    if (o === robot || o.isClimbing) return true;
    const plan = rules.plannedTargets.get(o.id);
    const at = plan ? rules.alignPose(o, Math.min(4, o.config.placement!.maxLevel), plan) : null;
    if (at) return !bumpersTouch(pose, robot.footprint, at, o.footprint, GAP_M);
    const v = o.fieldVelocity;
    return Math.hypot(v.vx, v.vy) > 0.5 || !bumpersTouch(pose, robot.footprint, o.pose, o.footprint, GAP_M);
  });
}

/** Open BRANCHES of `face` at `level`, nearest line-up first, with whether a teammate leaves room there. */
function openSpots(rules: ReefscapeRules, robot: Robot, level: number, face: number, teammates: readonly Robot[]): { branch: number; pose: FieldPose; room: boolean }[] {
  const spots: { branch: number; pose: FieldPose; room: boolean }[] = [];
  for (const branch of [0, 1]) {
    if (rules.occupied(robot.alliance, level, face, branch) || rules.blocked(robot.alliance, level, face)) continue;
    const pose = rules.alignPose(robot, level, { face, branch });
    if (pose) spots.push({ branch, pose, room: roomAt(rules, robot, pose, teammates) });
  }
  const d = (p: FieldPose) => Math.hypot(p.x - robot.pose.x, p.y - robot.pose.y);
  return spots.sort((a, b) => Number(b.room) - Number(a.room) || d(a.pose) - d(b.pose));
}

/** AUTO: the nearest open BRANCH with room for us, on the faces we can reach without driving round the REEF. */
export function autoSpot(rules: ReefscapeRules, robot: Robot, level: number, teammates: readonly Robot[]): { face: number; branch: number } | null {
  const near = C.nearestFace(robot.alliance, robot.pose);
  let best: { face: number; branch: number } | null = null, cost = Infinity;
  for (const face of [near, (near + 1) % 6, (near + 5) % 6]) {
    for (const s of openSpots(rules, robot, level, face, teammates)) {
      const c = Math.hypot(s.pose.x - robot.pose.x, s.pose.y - robot.pose.y) + (s.room ? 0 : 5) + (face === near ? 0 : 0.5);
      if (c < cost) { cost = c; best = { face, branch: s.branch }; }
    }
  }
  return best;
}
