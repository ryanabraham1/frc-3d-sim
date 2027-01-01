/** Teammates share the carpet: who goes first, who clears out, and the AMP jam where nobody did. */
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSettings } from '../src/app/menu';
import { CycleBot } from '../src/engine/ai/cycleBot';
import { NEED, SpaceBoard } from '../src/engine/ai/space';
import { radioFor } from '../src/engine/ai/team';
import type { FieldPoint, FieldPose } from '../src/engine/coords';
import { collectPieces, driveRobot, stepPhysics } from '../src/engine/core/robotStep';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { IDLE_COMMAND, type Robot } from '../src/engine/robot/robot';
import { HeadlessSim } from '../src/engine/testing/headless';
import { runMatch } from '../src/engine/testing/match';
import { TrafficMeter } from '../src/engine/testing/traffic';
import { SEASONS } from '../src/seasons';

let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });
const crescendo = SEASONS.find((s) => s.id === '2024-crescendo')!;
const config = (id: string) => crescendo.teamRobots!.find((r) => r.id === id)!.config;

describe('who goes first', () => {
  const at = (id: number, x: number, controller = 'bot') => ({ id, controller, pose: { x, y: 0, yaw: 0 }, footprint: { length: 0.9, width: 0.9 } }) as unknown as Robot;
  const spot = { x: 0, y: 0 };

  it('the robot that needs its exact spot, then the nearer one, then the lower id; both always agree', () => {
    const board = new SpaceBoard(), far = at(1, 5), near = at(2, 1), twin = at(3, 1);
    board.claim(far, spot, spot, NEED.exact, 'the AMP', 0);
    board.claim(near, spot, spot, NEED.flexible, '', 0);
    board.claim(twin, spot, spot, NEED.flexible, '', 0);
    expect([board.first(far, near, 0), board.first(near, far, 0)]).toEqual([true, false]);
    expect([board.first(near, twin, 0), board.first(twin, near, 0)]).toEqual([true, false]);
    const human = at(4, 9, 'player');
    expect([board.first(human, far, 0), board.first(far, human, 0)]).toEqual([true, false]);
  });

  it('keeps the answer while the two are still sorting it out', () => {
    const board = new SpaceBoard(), a = at(1, 2), b = at(2, 3);
    const claim = (t: number) => { for (const r of [a, b]) board.claim(r, spot, spot, NEED.normal, '', t); };
    claim(0);
    expect(board.first(a, b, 0)).toBe(true);
    a.pose.x = 4; // nudged back: now the farther one
    claim(0.5);
    expect(board.first(a, b, 0.5)).toBe(true);
    claim(3);
    expect(board.first(a, b, 3)).toBe(false);
  });
});

it('a robot waiting in a partner\'s lane steps out of it', () => {
  const sim = new HeadlessSim(crescendo, R, { robot: config('lowkey-2056'), alliance: 'blue', pose: { x: 5.6, y: 1.4, yaw: 0 },
    extraRobots: [{ config: config('madtown-2024-1323'), alliance: 'blue', station: 2, pose: { x: 7.4, y: 1.4, yaw: 0 }, id: 1 }] });
  try {
    sim.ctx.clock.start();
    const [mover, parked] = sim.ctx.robots, goal = { x: 9.5, y: 1.4 }, wait = { ...parked.pose };
    for (const r of sim.ctx.robots) r.controller = 'bot';
    const bot = (r: Robot, to: FieldPoint, need: number) => {
      const b: CycleBot = new CycleBot(sim.ctx, r, { accepts: () => false, supply: () => r.pose, score: () => ({ ...IDLE_COMMAND }), tactics: () => { b.need = need; b.needs = need ? 'this lane' : ''; return b.driveTo(to, 0); } });
      return b;
    };
    const pilots = [bot(mover, goal, NEED.exact), bot(parked, wait, NEED.flexible)], dt = sim.physics.dt;
    let t = 0;
    for (; t < 6 && Math.hypot(mover.pose.x - goal.x, mover.pose.y - goal.y) > 0.3; t += dt) {
      sim.ctx.clock.advance(dt);
      for (const [i, r] of sim.ctx.robots.entries()) { r.enabled = true; driveRobot(sim.ctx, sim.rules, r, pilots[i].update(dt), dt); }
      stepPhysics(sim.ctx, sim.rules, dt);
    }
    expect(t).toBeLessThan(4);
  } finally { sim.dispose(); }
});

describe('CRESCENDO: three loaded robots bumper to bumper at the AMP', () => {
  const deg = (x: number, y: number, yaw: number): FieldPose => ({ x, y, yaw: yaw * Math.PI / 180 });
  // 254, 1323 and 2056 as in the user's screenshot, and starts where two of them used to keep each other from scoring for good.
  const jams: [FieldPose, FieldPose, FieldPose][] = [
    [deg(2.9, 6.1, 200), deg(3.0, 7.7, 170), deg(2.3, 6.9, 210)],
    [deg(2.8, 6.2, 150), deg(2.6, 7.7, 180), deg(2.0, 6.8, 120)],
    [deg(1.8, 5.9, 90), deg(2.9, 7.7, 180), deg(1.9, 7.0, 150)],
    [deg(3.4, 6.5, 180), deg(3.6, 7.6, 180), deg(2.7, 7.2, 180)],
  ];
  const play = (poses: FieldPose[], human: boolean) => {
    const ids = ['vortex-254', 'madtown-2024-1323', 'lowkey-2056'];
    const sim = new HeadlessSim(crescendo, R, { robot: config(ids[0]), alliance: 'blue', station: 1, pose: poses[0], seed: 1,
      extraRobots: [1, 2].map((i) => ({ config: config(ids[i]), alliance: 'blue' as const, station: i + 1, pose: poses[i], id: i })) });
    try {
      const { ctx, rules } = sim, dt = sim.physics.dt, meter = new TrafficMeter();
      ctx.robots[0].controller = human ? 'player' : 'bot';
      ctx.humanPlayerIsAuto = () => true;
      rules.stage();
      rules.onPeriodChange(ctx.clock.start());
      while (ctx.clock.mode !== 'teleop') for (const change of ctx.clock.advance(0.1)) rules.onPeriodChange(change);
      const pilots = ctx.robots.map((r, i) => human && i === 0 ? null : crescendo.createBotPilot!(ctx, rules, r));
      const waiting = new Set(ctx.robots.filter((_, i) => pilots[i]));
      let t = 0;
      for (; t < 15 && waiting.size; t += dt) {
        for (const change of ctx.clock.advance(dt)) rules.onPeriodChange(change);
        for (const [i, r] of ctx.robots.entries()) { r.enabled = true; driveRobot(ctx, rules, r, pilots[i]?.update(dt) ?? IDLE_COMMAND, dt); if (!r.held.length) waiting.delete(r); }
        collectPieces(ctx, rules, dt);
        stepPhysics(ctx, rules, dt);
        meter.step(ctx.robots, dt);
      }
      return { t, longest: meter.stats.blue.longest, radio: radioFor(ctx).messages.map((m) => m.text) };
    } finally { sim.dispose(); }
  };

  it.each([['all three are bots', false], ['a driver sits still in the middle of it', true]] as const)('%s: every bot gets its NOTE away', (_, human) => {
    const runs = jams.map((poses) => play(poses, human));
    for (const r of runs) { expect(r.t).toBeLessThan(10); expect(r.longest).toBeLessThan(2); }
    expect(runs.some((r) => r.radio.some((m) => m.startsWith('Need the AMP')))).toBe(true);
  });
});

it('CRESCENDO AUTO: partners do not end it leaning on each other', () => {
  const meter = new TrafficMeter();
  // One robot drove into a STAGE leg on its way to the CENTER LINE and the other two stacked up behind it for 4-5 s.
  runMatch(crescendo, R, { ...defaultSettings(crescendo), seed: 2, alliance: 'blue' }, { playerBot: true, seconds: 15, onStep: (sim) => meter.step(sim.ctx.robots, sim.physics.dt) });
  for (const a of ['blue', 'red'] as const) expect(meter.stats[a].longest).toBeLessThan(2);
});
