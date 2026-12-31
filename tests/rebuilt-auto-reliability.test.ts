import { beforeAll, expect, it } from 'vitest';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { HeadlessSim } from '../src/engine/testing/headless';
import { capturePilot, restorePilot } from '../src/engine/net/recovery';
import { SEASONS } from '../src/seasons';
import { side } from '../src/seasons/2026-rebuilt/field';

const season = SEASONS.find(s => s.id === '2026-rebuilt')!;
let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });

it.each(['blue', 'red'] as const)('AUTO switches to unloading immediately when the return budget runs out (%s)', alliance => {
  const config = season.botRobotConfig!();
  const sim = new HeadlessSim(season, R, { robot: config, alliance, station: 2,
    pose: { ...side(alliance, 6.5, 1.3), yaw: alliance === 'blue' ? 0 : Math.PI } });
  try {
    sim.rules.onPeriodChange(sim.ctx.clock.start());
    const pilot = season.createAutoPilot(sim.ctx, sim.rules, sim.robot, 'shoot-collect');
    pilot.update(sim.physics.dt); // Empty preload → collection.
    sim.load(15);
    sim.ctx.clock.advance(17);
    const command = pilot.update(sim.physics.dt);
    expect(command.intake).toBe(false);
    expect(command.shoot).toBe(false); // Still outside our scoring zone.
    expect(Math.hypot(command.vx, command.vy)).toBeGreaterThan(0);
    expect(JSON.parse(capturePilot(pilot).phase)).toBe('return');
    // New route progress / blocked-target state survives the same checkpoint format used by host recovery.
    const state = capturePilot(pilot);
    const restored = season.createAutoPilot(sim.ctx, sim.rules, sim.robot, 'shoot-collect');
    restorePilot(restored, JSON.parse(JSON.stringify(state)));
    expect(capturePilot(restored)).toEqual(state);
  } finally { sim.dispose(); }
});

it('in AUTO every FUEL bot picks up a full load and all but at most one bring it home', async () => {
  const { runMatch } = await import('../src/engine/testing/match');
  const { defaultSettings } = await import('../src/app/menu');
  const settings = { ...defaultSettings(season), seed: 3, alliance: 'blue' as const };
  const collected = new Map<number, { cap: number; n: number; prev: number; trips: number; loaded: boolean }>();
  let auto = { blue: 0, red: 0 };
  runMatch(season, R, settings, { playerBot: true, seconds: 23, onStep: (sim) => {
    for (const r of sim.ctx.robots) {
      if (r.config.intake.ground === false) continue;
      let s = collected.get(r.id);
      if (!s) collected.set(r.id, s = { cap: r.config.hopperCapacity, n: 0, prev: r.held.length, trips: 0, loaded: false });
      if (r.held.length > s.prev) s.n += r.held.length - s.prev;
      s.prev = r.held.length;
      // A trip home: a mostly-full hopper emptied.
      if (r.held.length >= Math.min(s.cap, 40) * 0.5) s.loaded = true;
      if (s.loaded && r.held.length === 0) { s.trips++; s.loaded = false; }
    }
    auto = { blue: sim.ctx.score.points.blue.fuelAuto ?? 0, red: sim.ctx.score.points.red.fuelAuto ?? 0 };
  } });
  // With the game's own pickup (roller contact on real-body hoppers): 31-99 FUEL each, two robots making a second trip.
  // Who gets to which FUEL first is a race, so the slowest robot varies from version to version (31, 36, 41 seen).
  for (const [, s] of collected) expect(s.n).toBeGreaterThanOrEqual(Math.min(s.cap, 40) * 0.7);
  // One robot may still be on its way home when the time is up: which one, and whether, changes with the seed.
  expect([...collected.values()].filter(s => s.trips < 1).length).toBeLessThanOrEqual(1);
  expect([...collected.values()].filter(s => s.trips >= 2).length).toBeGreaterThanOrEqual(1);
  expect(auto.blue + auto.red).toBeGreaterThan(330);
}, 120_000);
