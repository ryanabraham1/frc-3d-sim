/** 2025 bots finish the match hanging: every climber mounting, and with the human driver standing next to or on a CAGE. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { AutoPilot } from '../src/engine/core/season';
import { collectPieces, driveRobot, stepPhysics } from '../src/engine/core/robotStep';
import { PathGrid } from '../src/engine/ai/pathGrid';
import type { Alliance, FieldPose } from '../src/engine/coords';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { IDLE_COMMAND, type Robot } from '../src/engine/robot/robot';
import { HeadlessSim } from '../src/engine/testing/headless';
import { reefscape2025 as season } from '../src/seasons/2025-reefscape';
import * as C from '../src/seasons/2025-reefscape/constants';

let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });
const team = (id: string) => season.teamRobots!.find((t) => t.id === id)!.config;
/** A pose given for blue, for either alliance. */
const on = (a: Alliance, x: number, y: number, yaw = 0): FieldPose => ({ ...C.side(a, x, y), yaw: a === 'blue' ? yaw : yaw + Math.PI });

/** The last `seconds` of TELEOP with these robots; the first is the human driver, who stands still, unless it is a bot. */
function finish(a: Alliance, robots: { id: string; at: FieldPose; human?: boolean }[], seconds = 14): { sim: HeadlessSim; bots: Robot[] } {
  const sim = new HeadlessSim(season, R, { robot: team(robots[0].id), alliance: a, station: 1, pose: robots[0].at,
    extraRobots: robots.slice(1).map((r, i) => ({ config: team(r.id), alliance: a, station: i + 2, pose: r.at, id: i + 1 })) });
  const { ctx, rules } = sim, dt = sim.physics.dt;
  sim.robot.controller = robots[0].human ? 'player' : 'bot';
  rules.stage();
  rules.onPeriodChange(ctx.clock.start());
  while (ctx.clock.driveRemaining > seconds) for (const c of ctx.clock.advance(0.1)) rules.onPeriodChange(c);
  const bots = ctx.robots.filter((r) => r.controller === 'bot');
  const pilots = new Map<Robot, AutoPilot>(bots.map((r) => [r, season.createBotPilot!(ctx, rules, r)]));
  while (ctx.clock.driveRemaining > 0) {
    for (const c of ctx.clock.advance(dt)) rules.onPeriodChange(c);
    for (const r of ctx.robots) { r.enabled = ctx.clock.mode === 'teleop'; driveRobot(ctx, rules, r, r.enabled && pilots.get(r)?.update(dt) || IDLE_COMMAND, dt); }
    collectPieces(ctx, rules, dt);
    stepPhysics(ctx, rules, dt);
  }
  return { sim, bots };
}
function expectAllHang(a: Alliance, robots: Parameters<typeof finish>[1]): void {
  const { sim, bots } = finish(a, robots);
  try { expect(bots.map((r) => `${r.config.model} ${r.climbPhase}`)).toEqual(bots.map((r) => `${r.config.model} hanging`)); } finally { sim.dispose(); }
}

describe('REEFSCAPE bots end the match on a CAGE', () => {
  // Climbers on the back or a side lined up on the far side of the CAGE, and a CAGE stopped by the bumper never reached
  // a gripper whose CAD position is inside it: 190 and 604 never once climbed.
  for (const [a, ids] of [['blue', ['redundancy-190', 'quixilver-604-2025', 'whisper-1690']], ['red', ['relay-3005', 'wisp-422', 'spectre-2910']]] as const) {
    it(`${a}: ${ids.join(', ')}`, () => expectAllHang(a, ids.map((id, i) => ({ id, at: on(a, [2, 3, 6.5][i], [1.5, 6.5, 2][i], 1) }))));
  }

  // Keeping a wide berth of a driver standing at the next CAGE held the bots off their own, or sent them under the BARGE.
  it('with the driver parked beside the middle CAGE', () => {
    const c = C.cage('blue', 2);
    expectAllHang('blue', [{ id: 'spectre-2910', human: true, at: { x: c.x - 0.75, y: c.y + 0.1, yaw: 0.4 } }, { id: 'undertow-254', at: on('blue', 2, 1.5) }, { id: 'firefly-118', at: on('blue', 3, 6.5) }]);
  });
});

describe('PathGrid', () => {
  const wall = (p: { x: number; y: number }) => p.x > 4 && p.x < 5 && p.y < 6 ? 10 : 0;
  it('leads round a wall, in straight lines where the way is clear', () => {
    const g = new PathGrid(10, 8);
    g.solve({ x: 1, y: 1 }, wall);
    const first = g.next({ x: 1, y: 1 }, { x: 9, y: 1 });
    expect(first.y).toBeGreaterThan(5);
    expect(first.x).toBeLessThan(5.2);
    expect(g.cost({ x: 9, y: 1 })).toBeGreaterThan(12);
    expect(g.cost({ x: 9, y: 1 })).toBeLessThan(16);
    expect(g.next({ x: 1, y: 1 }, { x: 1, y: 7 })).toEqual({ x: 1, y: 7 });
  });
  it('still gives a way out from inside an obstacle', () => {
    const g = new PathGrid(10, 8);
    g.solve({ x: 4.5, y: 3 }, wall);
    const out = g.next({ x: 4.5, y: 3 }, { x: 1, y: 3 });
    expect(out.x).toBeLessThan(4.5);
  });
});
