import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { cloneConfig } from '../src/engine/robot/config';
import { MECHANISM_SPEEDS, mechanismSpeeds, type AxisSpeed } from '../src/engine/robot/mechanismSpeeds';
import { deployJoint, scoringJoint, type Joint } from '../src/engine/robot/scoringReadiness';
import { wrapAngle } from '../src/engine/units';
import type { ReefscapeRules } from '../src/seasons/2025-reefscape/rules';
import { SEASONS } from '../src/seasons';

/** Full-travel times of real mechanisms, measured in the sim against the published ones (docs/MECHANISM-SPEEDS.md). */
const DEG = Math.PI / 180;
const sims: HeadlessSim[] = [];
beforeAll(async () => { await RAPIER.init(); });
afterEach(() => { for (const sim of sims.splice(0)) sim.dispose(); });

function robotSim(year: number, id: string): HeadlessSim {
  const season = SEASONS.find((s) => s.year === year && s.teamRobots?.some((t) => t.id === id))!;
  const pose = year === 2025 ? season.testing!.scoringSpots('blue')[0] : { x: 4, y: 4, yaw: 0 };
  const sim = new HeadlessSim(season, RAPIER, { robot: cloneConfig(season.teamRobots!.find((t) => t.id === id)!.config), alliance: 'blue', pose, station: 2 });
  sims.push(sim); return sim;
}
/** Seconds the joint takes over `travel`, to within half a percent of it. */
function travelTime(joint: Joint, travel: number, dt = 1 / 90): number {
  joint(0, 0, 0);
  let at = 0, t = 0;
  while (Math.abs(travel - at) > .005 * travel && t < 10) { at = joint(at, travel, dt); t += dt; }
  return t;
}
const jointOf = (s: AxisSpeed) => scoringJoint(s.v, s.a, s.down);

describe('turrets and hoods in the simulation', () => {
  // Team254/FRC-2024-Public: 698°/s, 6980°/s². frc604/2026-public: 10 rad/s, 50 rad/s².
  it.each([[2024, 'vortex-254', .36], [2026, 'toploader-604', .51]] as const)('%s %s turns its turret 180° in %s s', (year, id, seconds) => {
    const sim = robotSim(year, id), r = sim.robot, dt = sim.physics.dt;
    const ahead = { point: sim.frame.toWorld(r.pose.x - 3, r.pose.y, 2) };
    r.lastCommand = { ...IDLE_COMMAND };
    r.turretYaw = 0;
    let t = 0;
    while (Math.abs(wrapAngle(Math.PI - r.turretYaw)) > 2 * DEG && t < 3) { r.aimTurretAt(ahead, dt); t += dt; }
    expect(t).toBeGreaterThan(seconds * .85); expect(t).toBeLessThan(seconds * 1.1);
  });

  it('2024 vortex-254 runs its hood through 42° in 0.25 s', () => {
    const sim = robotSim(2024, 'vortex-254'), r = sim.robot as unknown as { shooterPitch: number; config: { launcher: { angle: number } }; lastCommand: unknown; aimTurretAt(t: null, dt: number): void };
    r.lastCommand = { ...IDLE_COMMAND };
    const goal = r.config.launcher.angle; r.shooterPitch = goal - 42 * DEG;
    let t = 0;
    while (Math.abs(goal - r.shooterPitch) > .3 * DEG && t < 3) { r.aimTurretAt(null, sim.physics.dt); t += sim.physics.dt; }
    expect(t).toBeGreaterThan(.25 * .85); expect(t).toBeLessThan(.25 * 1.12);
  });
});

describe('2025 lifts in the simulation', () => {
  // Stowed to L4: the elevator is the slowest joint of both. FRC-2025-Public and rr1706/konshu.
  it.each([['undertow-254', .64], ['singularity-1706', 1.0]] as const)('%s is ready to release on L4 about %s s after the command', (id, seconds) => {
    const sim = robotSim(2025, id), dt = sim.physics.dt;
    sim.rules.onPeriodChange(sim.ctx.clock.start()); for (const c of sim.ctx.clock.advance(18)) sim.rules.onPeriodChange(c);
    for (const i of sim.robot.held.splice(0)) sim.pool.reserve(i);
    sim.pool.hold(0, sim.robot.id); sim.robot.held.push(0);
    for (let n = 0; n < 180; n++) sim.step(IDLE_COMMAND);
    const m = (sim.rules as ReefscapeRules).mechanisms.get(sim.robot.id)!, low = m.height;
    let t = 0;
    do { sim.step({ ...IDLE_COMMAND, scoringLevel: 4, shoot: true }); t += dt; } while (!(m.height > low + .8 && sim.robot.scoringMechanismReady) && t < 4);
    expect(t).toBeGreaterThan(seconds * .8); expect(t).toBeLessThan(seconds * 1.25);
  });
});

describe('the speed table', () => {
  const s = (id: string) => mechanismSpeeds(id);
  it.each([
    ['254 (2024) elevator', s('vortex-254').elevator!, .42, .29], ['1678 (2024) hood', s('nik-1678').hood!, 47 * DEG, .32],
    ['604 (2024) arm', s('domotron-604').arm!, 160 * DEG, .38], ['3005 (2024) arm', s('surge-3005').arm!, 74 * DEG, .8],
    ['6328 (2024) arm', s('presto-6328').arm!, 104 * DEG, .71], ['254 (2025) elevator', s('undertow-254').elevator!, 1.14, .64],
    ['341 (2025) elevator', s('miss-daisy-341').elevator!, 1.23, .82], ['581 (2025) elevator', s('zuma-581').elevator!, 1.562, 1.01],
    ['604 (2025) arm', s('quixilver-604-2025').arm!, 122.5 * DEG, .72], ['1778 (2025) elevator', s('subzero-1778').elevator!, 1.38, .67],
    ['2910 (2025) shoulder', s('spectre-2910').arm!, 70.5 * DEG, .69], ['2910 (2025) extension', s('spectre-2910').extension!, 1.01, .63],
    ['971 (2026) turret', s('mixtape-971').turret!, 180 * DEG, .45], ['2910 (2026) hood', s('reblitz-2910').hood!, 37 * DEG, .22],
  ] as const)('%s covers its travel in the published time', (_name, axis, travel, seconds) => {
    const t = travelTime(jointOf(axis), travel);
    expect(t).toBeGreaterThan(seconds * .85); expect(t).toBeLessThan(seconds * 1.08);
  });

  it.each([['nik-1678', .36], ['undertow-254', .36], ['toploader-604', .46], ['reblitz-2910', .34], ['triple-threat-9128', .68]] as const)('%s deploys its intake in %s s', (id, seconds) => {
    const t = travelTime(deployJoint(id, 7), 1);
    expect(t).toBeGreaterThan(seconds * .85); expect(t).toBeLessThan(seconds * 1.08);
  });

  it('names only robots that exist', () => {
    const ids = new Set(SEASONS.flatMap((season) => (season.teamRobots ?? []).map((t) => t.id)));
    for (const id of Object.keys(MECHANISM_SPEEDS)) expect(ids, id).toContain(id);
  });
});
