/** CORAL sent to a place on the REEF that is already full: it never ends up inside the CORAL there, and falls off. */
import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND, type RobotCommand } from '../src/engine/robot/robot';
import { cloneConfig } from '../src/engine/robot/config';
import { reefscape2025 as season } from '../src/seasons/2025-reefscape';
import * as C from '../src/seasons/2025-reefscape/constants';
import { loadHoldModels } from './helpers/holdOverlap';

beforeAll(loadHoldModels, 120000);

/** `shots` CORAL from one robot at the same face, then it backs away. Returns where each one is and which score. */
function fill(id: string, level: number, shots: number): { z: number; scored: boolean; inside: number }[] {
  const sim = new HeadlessSim(season, RAPIER, { robot: cloneConfig(season.teamRobots!.find((t) => t.id === id)!.config), alliance: 'blue', pose: season.testing!.scoringSpots('blue')[0]!, station: 2 });
  try {
    sim.rules.onPeriodChange(sim.ctx.clock.start()); for (const c of sim.ctx.clock.advance(18)) sim.rules.onPeriodChange(c);
    for (const i of sim.robot.held.splice(0)) sim.pool.reserve(i);
    const rules = sim.rules as any, center = C.reefCenter('blue');
    for (let f = 0; f < 6; f++) sim.pool.reserve(rules.algaeIndex('blue', f), 'spare');
    const tick = (cmd: RobotCommand, secs: number, until = () => false) => { for (let k = 0; k < secs * 90 && !until(); k++) { for (const c of sim.ctx.clock.advance(sim.physics.dt)) sim.rules.onPeriodChange(c); sim.step(cmd); sim.robot.syncVisual(sim.physics.dt); sim.rules.updateVisuals!(sim.physics.dt, 0); } };
    let n = 0;
    for (; n < shots; n++) {
      sim.pool.hold(n, 0); sim.robot.held.push(n);
      tick({ ...IDLE_COMMAND, shoot: true, scoringLevel: level }, 5, () => !sim.robot.held.length);
      // CORAL that fell between the robot and the REEF can keep it from lining up again.
      if (sim.robot.held.length) { sim.pool.reserve(sim.robot.held.pop()!); break; }
      tick(IDLE_COMMAND, 1.2);
    }
    const p = sim.robot.pose, d = Math.hypot(p.x - center.x, p.y - center.y);
    sim.robot.resetTo({ x: p.x + (p.x - center.x) / d, y: p.y + (p.y - center.y) / d, yaw: p.yaw });
    tick(IDLE_COMMAND, 3);
    // How deep this CORAL's walls are in another's (m). Rims may hook into each other's open ends, as real tubes do.
    const walls = (i: number) => { const b = sim.pool.bodies[i]!; return Array.from({ length: b.numColliders() }, (_, k) => b.collider(k)); };
    const depth = (i: number, j: number) => Math.max(0, ...walls(i).flatMap((a) => walls(j).map((b) => -(a.contactCollider(b, 0)?.distance ?? 0))));
    return Array.from({ length: n }, (_, i) => ({ z: sim.ctx.frame.toField(sim.pool.position(i)).z, scored: rules.placements.some((q: { i: number }) => q.i === i),
      inside: Math.max(0, ...Array.from({ length: n }, (_, j) => j === i ? 0 : depth(i, j))) }));
  } finally { sim.dispose(); }
}

describe('a full place on the REEF', () => {
  it.each(['whisper-1690', 'zuma-581', 'sublime-1678'])('%s: the trough holds what fits, the rest falls off', (id) => {
    const coral = fill(id, 1, 9);
    expect(coral.length).toBeGreaterThan(5);
    expect(coral.filter((c) => c.scored).length).toBeGreaterThanOrEqual(4);
    for (const c of coral) { expect(c.inside, 'locked into another CORAL').toBeLessThan(0.015); expect(c.scored || c.z < 0.3, `off the REEF at z ${c.z.toFixed(2)}`).toBe(true); }
  }, 120000);

  it.each([2, 3, 4])('254 on L%i: one CORAL per BRANCH, nothing stacked on it', (level) => {
    const coral = fill(season.teamRobots!.find((t) => t.team === 254)!.id, level, 5);
    expect(coral.length).toBeGreaterThan(2);
    expect(coral.filter((c) => c.scored && c.z > 0.6)).toHaveLength(2);
    for (const c of coral) if (!c.scored) expect(c.z, 'left hanging on the REEF').toBeLessThan(0.3);
  }, 120000);
});
