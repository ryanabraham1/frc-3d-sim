import type { Alliance } from '@engine/coords';
import type { Circle } from '@engine/ai/steering';
import type { Robot } from '@engine/robot/robot';
import { PREDICTION_DISTANCE } from '@engine/physics/world';
import * as C from './constants';

/** Drive around the legs; only a chassis too tall for the core must avoid the entire stage. */
export function stageObstacles(robot: Robot, alliances: readonly Alliance[] = ['blue', 'red']): Circle[] {
  const half = Math.max(robot.footprint.length, robot.footprint.width) / 2;
  // Turning on the way past swings a corner out: leave room for it, or the robot stops dead on the leg.
  // Never more than leaves the lane between two legs open: robots under the clearance drive straight through it.
  const lane = C.STAGE_LEG_RADIUS / 2 - C.STAGE_LEG_SIZE / Math.SQRT2 - 0.05;
  const reach = Math.max(half, Math.min(Math.hypot(robot.footprint.length, robot.footprint.width) / 2, lane));
  const clears = robot.clearanceHeight + PREDICTION_DISTANCE < C.STAGE_CLEARANCE;
  return alliances.flatMap(a => clears
    ? C.LEG_LOCAL.map(([x, y]) => ({ ...C.stagePoint(a, x, y), r: C.STAGE_LEG_SIZE / Math.SQRT2 + reach + 0.04 }))
    : [{ ...C.stageCenter(a), r: 1.7 + half }]);
}
