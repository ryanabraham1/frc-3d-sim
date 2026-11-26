import { beforeAll, expect, it } from 'vitest';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { HeadlessSim } from '../src/engine/testing/headless';
import { rebuilt2026 as season } from '../src/seasons/2026-rebuilt';
import * as C from '../src/seasons/2026-rebuilt/constants';
import type { RebuiltRules } from '../src/seasons/2026-rebuilt/rules';

let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });

function turret(x: number, y: number, yaw: number, blueActive: boolean, blocked = false) {
  const config = season.teamRobots!.find(({ id }) => id === 'ripcurrent-4414')!.config;
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x, y, yaw },
    extraRobots: blocked ? [{ config, alliance: 'red', station: 2, id: 1, pose: { x: 2.4, y: C.HUB_CENTER.y, yaw: Math.PI } }] : [] });
  sim.ctx.settings.aiAlly = { skill: 'einstein' };
  sim.robot.controller = 'bot';
  sim.robot.shootWhileTracking = true;
  sim.rules.stage();
  sim.rules.onPeriodChange(sim.ctx.clock.start());
  for (const change of sim.ctx.clock.advance(33.5)) sim.rules.onPeriodChange(change);
  (sim.rules as RebuiltRules).firstInactive = blueActive ? 'red' : 'blue';
  for (const i of sim.pool.indices('field')) sim.pool.reserve(i);
  return sim;
}

it('4414 scores on an intake run with a loaded hopper', () => {
  const sim = turret(2.4, C.HUB_CENTER.y - 1, Math.PI / 2, true);
  try {
    sim.load(35);
    sim.scatter(Array.from({ length: 6 }, (_, i) => ({ x: 2.4, y: C.HUB_CENTER.y - 0.15 + i * 0.15 })));
    const pilot = season.createBotPilot!(sim.ctx, sim.rules, sim.robot);
    const loaded = sim.robot.held.length;
    let movingShots = 0;
    for (let t = 0; t < 1.5; t += sim.physics.dt) {
      sim.ctx.clock.advance(sim.physics.dt);
      const cmd = pilot.update(sim.physics.dt), before = sim.fired;
      sim.step(cmd);
      if (cmd.intake && sim.robot.speed > 0.9) movingShots += sim.fired - before;
    }
    expect(movingShots).toBeGreaterThan(3);
    expect(sim.fired + sim.robot.held.length).toBeGreaterThan(loaded);
  } finally { sim.dispose(); }
});

it('seeks an open shooting stance when a defender occupies the closest one', () => {
  const sim = turret(1.1, C.HUB_CENTER.y, 0, true, true);
  try {
    sim.load(45);
    const pilot = season.createBotPilot!(sim.ctx, sim.rules, sim.robot);
    const command = pilot.update(sim.physics.dt);
    expect(Math.abs(command.vy)).toBeGreaterThan(0.5);
  } finally { sim.dispose(); }
});

it('a full 4414 feeds home without a pickup target, then returns as its HUB opens', () => {
  const sim = turret(C.CENTER_X, C.HUB_CENTER.y + 1.6, 0, false);
  try {
    sim.load(sim.robot.capacityLeft);
    const pilot = season.createBotPilot!(sim.ctx, sim.rules, sim.robot);
    const feed = pilot.update(sim.physics.dt);
    expect(feed.pass).toBe(true);
    expect(feed.shoot).toBe(false);
    const wait = (sim.rules as RebuiltRules).secondsUntilActive('blue');
    sim.ctx.clock.advance(wait - 1);
    const returning = pilot.update(sim.physics.dt);
    expect(returning.pass).toBe(false);
    expect(returning.vx).toBeLessThan(0);
  } finally { sim.dispose(); }
});
