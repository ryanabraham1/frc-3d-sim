import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { HeadlessSim } from '../../src/engine/testing/headless';
import { IDLE_COMMAND, type RobotCommand } from '../../src/engine/robot/robot';
import { cloneConfig } from '../../src/engine/robot/config';
import { reefscape2025 as season } from '../../src/seasons/2025-reefscape';
import * as REEF from '../../src/seasons/2025-reefscape/constants';
import { loadHoldModels } from '../helpers/holdOverlap';

beforeAll(loadHoldModels, 240000);

/** Every 2025 team robot, as players see it (imported CAD where there is one), fills a REEF trough by physics. */
describe('2025 team robots score L1', () => {
  const run = (team: number, auto: boolean, face: number, shots: number, intake = false): number => {
    const robot = season.teamRobots!.find((t) => t.team === team)!, config = cloneConfig(robot.config); config.autoAlign = auto;
    const sim = new HeadlessSim(season, RAPIER, { robot: config, alliance: 'blue', pose: season.testing!.scoringSpots('blue')[face], station: 2, optimize: true });
    sim.rules.onPeriodChange(sim.ctx.clock.start()); for (const c of sim.ctx.clock.advance(18)) sim.rules.onPeriodChange(c);
    for (const i of sim.robot.held.splice(0)) sim.pool.reserve(i);
    const rules = sim.rules as unknown as { alignPose(r: typeof sim.robot, level: number): { x: number; y: number; yaw: number } };
    const tick = (cmd: RobotCommand) => { for (const c of sim.ctx.clock.advance(sim.physics.dt)) sim.rules.onPeriodChange(c); sim.step(cmd); sim.robot.syncVisual(sim.physics.dt); sim.rules.updateVisuals!(sim.physics.dt, 0); };
    for (let n = 0; n < shots; n++) {
      // A driver without auto-align lines up a few degrees off.
      if (!auto && !intake) { const p = rules.alignPose(sim.robot, 1); sim.robot.resetTo({ x: p.x, y: p.y, yaw: p.yaw + (n % 3 - 1) * 0.05 }); }
      sim.pool.hold(n, 0); sim.robot.held.push(n);
      if (intake) { const m = (sim.rules as any).mechanisms.get(0); m.inIntake = true; } // collected with L1 selected
      for (let k = 0; k < 90 * 5 && sim.robot.held.length; k++) tick({ ...IDLE_COMMAND, shoot: true, scoringLevel: 1 });
      expect(sim.robot.held, `${team} releases CORAL ${n + 1}`).toHaveLength(0);
      for (let k = 0; k < 108; k++) tick(IDLE_COMMAND);
    }
    // Back off (CORAL touching a robot doesn't count, §6.5.1) and let the last one stop rolling.
    const c = REEF.reefCenter('blue'), p = sim.robot.pose, d = Math.hypot(p.x - c.x, p.y - c.y);
    sim.robot.resetTo({ x: p.x + (p.x - c.x) / d * 0.8, y: p.y + (p.y - c.y) / d * 0.8, yaw: p.yaw });
    for (let k = 0; k < 270; k++) tick(IDLE_COMMAND);
    const scored = sim.ctx.score.counter('blue', 'coralL1'); sim.dispose();
    return scored;
  };
  it.each(season.teamRobots!.map((t) => t.team))('%i', (team) => {
    // Nosed in end-on four fit side by side; a fifth has to settle on top of them and may roll off.
    const end = season.teamRobots!.find((t) => t.team === team)!.config.placement!.trough === 'end', fill = end ? 5 : 6;
    // Kept in the floor intake it goes in lying across the face.
    if (season.teamRobots!.find((t) => t.team === team)!.config.placement!.troughFrom === 'intake') expect(run(team, true, 2, 6, true), 'out of the floor intake, face 2').toBe(6);
    expect(run(team, true, 0, fill), 'auto-align, face 0').toBeGreaterThanOrEqual(end ? 4 : fill);
    expect(run(team, true, 4, 4), 'auto-align, face 4').toBe(4);
    // A few degrees off, one nosed in against its neighbor can fall off.
    expect(run(team, false, 1, 4), 'lined up by hand, face 1').toBeGreaterThanOrEqual(end ? 3 : 4);
  }, 300000);
});
