import { beforeAll, expect, it } from 'vitest';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { HeadlessSim } from '../src/engine/testing/headless';
import { SEASONS } from '../src/seasons';
import type { RebuiltRules } from '../src/seasons/2026-rebuilt/rules';
import * as C from '../src/seasons/2026-rebuilt/constants';
import { radioFor } from '../src/engine/ai/team';
let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });

it.each([
  ['player', true], ['player', false], ['bot', true],
] as const)('hunts only a human scoring threat during Shift Control (%s, loaded=%s)', (controller, loaded) => {
  const season = SEASONS.find(s => s.id === '2026-rebuilt')!;
  const config = season.botRobotConfig!('hard');
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', station: 2, pose: { x: 2.7, y: C.HUB_CENTER.y, yaw: 0 },
    extraRobots: [
      { config, alliance: 'red', id: 1, station: 2, pose: { x: C.FIELD_LENGTH - 1.9, y: C.HUB_CENTER.y, yaw: Math.PI } },
      { config, alliance: 'red', id: 2, station: 1, pose: { x: 4, y: C.HUB_CENTER.y, yaw: Math.PI } },
    ] });
  try {
    sim.ctx.settings.aiOpponent = { skill: 'einstein' };
    sim.robot.controller = controller;
    sim.rules.stage();
    sim.rules.onPeriodChange(sim.ctx.clock.start());
    for (const change of sim.ctx.clock.advance(33.5)) sim.rules.onPeriodChange(change);
    (sim.rules as RebuiltRules).firstInactive = 'red';
    const hunter = sim.ctx.robots[1], empty = sim.ctx.robots[2];
    if (loaded) sim.load(Math.min(36, sim.robot.capacityLeft));
    else for (const i of sim.robot.held.splice(0)) sim.pool.reserve(i);
    for (const r of [hunter, empty]) for (const i of r.held.splice(0)) sim.pool.reserve(i);
    for (const i of sim.pool.indices('reserve').slice(0, hunter.config.hopperCapacity)) { sim.pool.hold(i, hunter.id); hunter.held.push(i); }
    const pilot = season.createBotPilot!(sim.ctx, sim.rules, hunter);
    const command = pilot.update(sim.physics.dt);
    // The hunter starts crossing toward a loaded driver. A nearby empty teammate stays available for other work.
    const hunting = radioFor(sim.ctx).messages.some((m) => m.text.startsWith('Hunting'));
    if (controller === 'player' && loaded) { expect(Math.abs(command.vy)).toBeGreaterThan(0.5); expect(hunting).toBe(true); }
    else expect(hunting).toBe(false);
  } finally { sim.dispose(); }
});

it('a loaded 1323 hunting the driver raises its shot blocker between them and their HUB', () => {
  const season = SEASONS.find(s => s.id === '2026-rebuilt')!;
  const config = season.botRobotConfig!('hard');
  const madtown = season.teamRobots!.find(r => r.config.model === 'madtown-2026-1323')!.config;
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', station: 2, pose: { x: 2.7, y: C.HUB_CENTER.y, yaw: 0 },
    extraRobots: [{ config: madtown, alliance: 'red', id: 1, station: 2, pose: { x: 3.4, y: C.HUB_CENTER.y + 0.9, yaw: Math.PI } }] });
  try {
    sim.ctx.settings.aiOpponent = { skill: 'einstein' };
    sim.robot.controller = 'player';
    sim.rules.stage();
    sim.rules.onPeriodChange(sim.ctx.clock.start());
    for (const change of sim.ctx.clock.advance(33.5)) sim.rules.onPeriodChange(change);
    (sim.rules as RebuiltRules).firstInactive = 'red';
    const blocker = sim.ctx.robots[1];
    for (const i of blocker.held.splice(0)) sim.pool.reserve(i);
    for (const i of sim.pool.indices('reserve').slice(0, blocker.config.hopperCapacity)) { sim.pool.hold(i, blocker.id); blocker.held.push(i); }
    const pilot = season.createBotPilot!(sim.ctx, sim.rules, blocker);
    const command = pilot.update(sim.physics.dt);
    expect(command.block).toBe(true);
    // It heads for the HUB side of the driver (blue HUB is at larger x than the driver here).
    expect(command.vx).toBeGreaterThan(0);
  } finally { sim.dispose(); }
});
