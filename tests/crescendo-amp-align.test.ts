import RAPIER from '@dimforge/rapier3d-compat';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { cloneConfig } from '../src/engine/robot/config';
import { crescendo2024 as season } from '../src/seasons/2024-crescendo';
import * as C from '../src/seasons/2024-crescendo/constants';
import type { CrescendoRules } from '../src/seasons/2024-crescendo/rules';

/** AMP auto-align: holding G near the AMP drives the robot in front of it, squares it up and only then lets go. */
let sim: HeadlessSim | null = null;
beforeAll(async () => { await RAPIER.init(); });
afterEach(() => { sim?.dispose(); sim = null; });

function at(id: string, dx: number, back: number, yaw: number, align = true): HeadlessSim {
  const robot = cloneConfig(season.teamRobots!.find((r) => r.id === id)!.config), amp = C.ampCenter('blue');
  robot.options = { ...robot.options, ampAlign: align };
  const s = sim = new HeadlessSim(season, RAPIER, { robot, alliance: 'blue', pose: { x: amp.x + dx, y: C.W - back, yaw } });
  s.rules.onPeriodChange(s.ctx.clock.start()); for (const c of s.ctx.clock.advance(18)) s.rules.onPeriodChange(c);
  for (const i of s.robot.held.splice(0)) s.pool.reserve(i);
  s.pool.hold(0, 0); s.robot.held.push(0);
  for (let i = 0; i < 20; i++) s.step(IDLE_COMMAND);
  return s;
}
function amp(s: HeadlessSim): number {
  for (let t = 0; t < 4 && s.robot.held.length; t += 1 / 90) s.step({ ...IDLE_COMMAND, pass: true });
  return s.ctx.score.counter('blue', 'ampNotes');
}

describe('2024 AMP auto-align', () => {
  // dx off the AMP's centre, distance from the wall, heading (254 scores over its back, so PI / 2 is the wrong way round).
  for (const [dx, back, yaw] of [[0.6, 0.6, Math.PI / 2], [-0.7, 0.6, -Math.PI / 2], [0.3, 1.4, -Math.PI / 2 + 0.5], [-0.5, 1.5, 0.2]] as const)
    for (const id of ['vortex-254', 'tidepod-4414', 'lowkey-2056']) it(`${id} scores from ${dx} m off centre, ${back} m out, heading ${yaw.toFixed(1)}`, () => { expect(amp(at(id, dx, back, yaw))).toBe(1); });

  it('the driver can turn it off: the robot then stays where it is', () => {
    const s = at('lowkey-2056', 0.65, 0.6, Math.PI / 2, false), x = s.robot.pose.x;
    expect(amp(s)).toBe(0);
    expect(Math.abs(s.robot.pose.x - x)).toBeLessThan(0.05);
  });

  it('254 turns its chassis to the AMP, not just its turret: the amplifier stands on the frame', () => {
    const s = at('vortex-254', 0.1, 0.55, -Math.PI / 2 + 0.3, false);
    expect((s.rules as CrescendoRules).ampHold(s.robot).chassis).toBeDefined();
    expect(amp(s)).toBe(1);
  });

  it('away from the AMP G still passes, and Space still shoots', () => {
    const s = at('lowkey-2056', 1.5, 3, Math.PI / 2), rules = s.rules as CrescendoRules;
    expect(rules.atAmp(s.robot)).toBe(false);
    const near = at('lowkey-2056', 0.5, 1, Math.PI / 2), cmd = { ...IDLE_COMMAND, pass: true, shoot: true };
    expect((near.rules as CrescendoRules).adjustCommand(near.robot, cmd, 1 / 90)).toBe(cmd);
  });
});
