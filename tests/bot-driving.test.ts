/** How the bots drive: reading traffic, squaring up to pieces, going round barriers, and never parking at a SOURCE. */
import { beforeAll, describe, expect, it } from 'vitest';
import { CycleBot } from '../src/engine/ai/cycleBot';
import { dodge } from '../src/engine/ai/steering';
import { TeamBrain } from '../src/engine/ai/team';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { HeadlessSim } from '../src/engine/testing/headless';
import { SEASONS } from '../src/seasons';
import * as C24 from '../src/seasons/2024-crescendo/constants';
import { COLLECTOR_Y, PROTECTIVE_BARRIER_X, mirrorX } from '../src/seasons/wcp-hero-heist/geometry';
import type { RebuiltRules } from '../src/seasons/2026-rebuilt/rules';

let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });
const season = (id: string) => SEASONS.find((s) => s.id === id)!;

function toTeleop(sim: HeadlessSim): void {
  sim.rules.stage();
  sim.rules.onPeriodChange(sim.ctx.clock.start());
  while (sim.ctx.clock.mode !== 'teleop') for (const change of sim.ctx.clock.advance(0.1)) sim.rules.onPeriodChange(change);
}

describe('dodge', () => {
  const me = { x: 0, y: 0 }, go = { vx: 4, vy: 0 };
  it('leaves the command alone when nobody is on a collision course', () => {
    expect(dodge(me, go, [{ x: 3, y: 2, vx: 0, vy: 0, r: 1 }, { x: -2, y: 0, vx: 0, vy: 0, r: 1 }, { x: 2, y: 0, vx: 4, vy: 0, r: 1 }], 4)).toEqual(go);
  });
  it('steers to the side it is already passing on', () => {
    expect(dodge(me, go, [{ x: 2.5, y: -0.4, vx: 0, vy: 0, r: 1 }], 4).vy).toBeGreaterThan(0.3);
    expect(dodge(me, go, [{ x: 2.5, y: 0.4, vx: 0, vy: 0, r: 1 }], 4).vy).toBeLessThan(-0.3);
  });
  it('sends two robots meeting head-on to opposite sides', () => {
    const a = dodge(me, go, [{ x: 3, y: 0, vx: -4, vy: 0, r: 1, shares: true }], 4);
    const b = dodge({ x: 3, y: 0 }, { vx: -4, vy: 0 }, [{ x: 0, y: 0, vx: 4, vy: 0, r: 1, shares: true }], 4);
    expect(Math.sign(a.vy)).toBe(-Math.sign(b.vy));
    expect(Math.abs(a.vy)).toBeGreaterThan(0.3);
  });
  it('brakes when it is too late to swerve, and only brakes in a single-file lane', () => {
    const v = dodge(me, go, [{ x: 1.1, y: 0, vx: 0, vy: 0, r: 1 }], 4, 0);
    expect(v.vy).toBeCloseTo(0);
    expect(v.vx).toBeLessThan(2.5);
  });
});

it('a bot steers round a robot parked in its way without hitting it', () => {
  const s = season('2024-crescendo');
  const y = 7, sim = new HeadlessSim(s, R, { robot: s.robotDefaults, alliance: 'blue', pose: { x: 6.5, y, yaw: 0 },
    extraRobots: [{ config: s.robotDefaults, alliance: 'red', station: 1, pose: { x: 9, y: y - 0.1, yaw: 0 }, id: 1 }] });
  try {
    sim.rules.stage();
    for (const i of sim.pool.indices('field')) sim.pool.reserve(i);
    sim.ctx.clock.start();
    const goal = { x: 11.5, y };
    const bot: CycleBot = new CycleBot(sim.ctx, sim.robot, { accepts: () => false, supply: () => ({ ...goal, yaw: 0 }), wantsScore: () => true, score: () => bot.driveTo(goal, 0) });
    const parked = sim.ctx.robots[1], from = { ...parked.pose };
    for (let t = 0; t < 5; t += sim.physics.dt) sim.step(bot.update(sim.physics.dt));
    expect(Math.hypot(sim.robot.pose.x - goal.x, sim.robot.pose.y - goal.y)).toBeLessThan(0.3);
    expect(Math.hypot(parked.pose.x - from.x, parked.pose.y - from.y)).toBeLessThan(0.05);
  } finally { sim.dispose(); }
});

describe('CRESCENDO bots do not sit at the SOURCE', () => {
  it('no strategy but Feed & shoot has a feeder', () => {
    const s = season('2024-crescendo');
    for (const strategy of s.aiStrategies!.map((x) => x.id)) {
      const sim = new HeadlessSim(s, R, { robot: s.robotDefaults, alliance: 'blue', station: 1, pose: s.startPose('blue', 1),
        extraRobots: ([2, 3] as const).map((k) => ({ config: s.robotDefaults, alliance: 'blue' as const, station: k, pose: s.startPose('blue', k), id: k - 1 })) });
      try {
        sim.ctx.settings.alliance = 'red';
        sim.ctx.settings.aiOpponent = { strategy };
        toTeleop(sim);
        for (const r of sim.ctx.robots) s.createBotPilot!(sim.ctx, sim.rules, r).update(sim.physics.dt);
        const team = TeamBrain.for(sim.ctx, 'blue');
        expect(sim.ctx.robots.filter((r) => team.role(r) === 'feeder').length, strategy).toBe(strategy === 'feed' ? 1 : 0);
      } finally { sim.dispose(); }
    }
  });

  // Two NOTES resting by the SOURCE stop the human player's next drop, so a bot that waits there instead of taking one
  // waits forever: it used to rank them out of reach by their distance from its SPEAKER.
  it.each([['beside the SOURCE', 0.62], ['along the guardrail', 0.2]])('takes a NOTE lying %s instead of waiting for a drop', (_where, y) => {
    const s = season('2024-crescendo');
    const src = C24.sourcePoint('blue', 0.5, 1.2);
    const sim = new HeadlessSim(s, R, { robot: s.botRobotConfig!(), alliance: 'blue', station: 1, pose: { ...src, yaw: Math.atan2(C24.SOURCE_NORMAL.y, -C24.SOURCE_NORMAL.x) } });
    try {
      toTeleop(sim);
      for (const i of sim.robot.held.splice(0)) sim.pool.reserve(i);
      for (const i of sim.pool.indices('field')) sim.pool.reserve(i);
      sim.scatter([{ x: 14.6, y }, { x: 14.1, y }]);
      const bot = s.createBotPilot!(sim.ctx, sim.rules, sim.robot);
      let t = 0;
      for (; t < 6 && !sim.robot.held.length; t += sim.physics.dt) sim.step(bot.update(sim.physics.dt));
      expect(sim.robot.held.length).toBe(1);
    } finally { sim.dispose(); }
  });
});

it('HERO HEIST bots drive round the low COLLECTOR barrier instead of into it', () => {
  const s = season('wcp-hero-heist'), x = mirrorX('blue', PROTECTIVE_BARRIER_X);
  const y = COLLECTOR_Y / 2;
  const sim = new HeadlessSim(s, R, { robot: s.robotDefaults, alliance: 'blue', station: 1, pose: { x: x + 1.2, y, yaw: 0 } });
  try {
    toTeleop(sim);
    for (const i of sim.pool.indices('field')) sim.pool.reserve(i);
    const bot = s.createBotPilot!(sim.ctx, sim.rules, sim.robot) as CycleBot;
    let crossed = false;
    for (let t = 0; t < 8 && !crossed; t += sim.physics.dt) {
      sim.step(bot.driveTo({ x: x - 1, y }));
      crossed = Math.hypot(sim.robot.pose.x - (x - 1), sim.robot.pose.y - y) < 0.5;
    }
    expect(crossed).toBe(true);
  } finally { sim.dispose(); }
});

it('REBUILT bots keep the intake off near FUEL the HUB just released (G408)', () => {
  const s = season('2026-rebuilt');
  const sim = new HeadlessSim(s, R, { robot: s.botRobotConfig!(), alliance: 'blue', station: 2, pose: { x: 6.3, y: 2, yaw: 0 } });
  try {
    sim.ctx.settings.alliance = 'red';
    sim.rules.stage();
    for (const piece of sim.robot.held.splice(0)) sim.pool.reserve(piece);
    for (const piece of sim.pool.indices('field')) sim.pool.reserve(piece);
    sim.scatter(Array.from({ length: 6 }, (_, i) => ({ x: 7.6 + (i % 3) * 0.15, y: 2 + Math.floor(i / 3) * 0.15 })));
    sim.rules.onPeriodChange(sim.ctx.clock.start());
    while (sim.ctx.clock.mode !== 'teleop') for (const change of sim.ctx.clock.advance(0.1)) sim.rules.onPeriodChange(change);
    const rules = sim.rules as RebuiltRules;
    rules.firstInactive = 'red';
    const ball = sim.pool.indices('reserve')[0];
    sim.pool.placeWorld(ball, sim.frame.toWorld(6.3, 2.6, 0.5), sim.frame.toWorld(0, 0, -1));
    (rules as unknown as { hubDrops: Map<number, { t: number; grounded: boolean }> }).hubDrops.set(ball, { t: sim.ctx.clock.elapsed, grounded: false });
    expect(rules.freshHubFuel()).toContain(ball);
    expect(s.createBotPilot!(sim.ctx, sim.rules, sim.robot).update(sim.physics.dt).intake).toBe(false);
  } finally { sim.dispose(); }
});
