import * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { defaultSettings } from '../src/app/menu';
import { localSetup } from '../src/engine/core/game';
import { MatchSim } from '../src/engine/core/matchSim';
import { MatchWorld } from '../src/engine/core/matchWorld';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { rebuilt2026 as season } from '../src/seasons/2026-rebuilt';
import { HUB_CENTER } from '../src/seasons/2026-rebuilt/constants';

let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });

function volley(boost: boolean, realHopper: boolean) {
  const config = season.teamRobots!.find(({ id }) => id === 'reblitz-2910')!.config;
  const settings = { ...defaultSettings(season), robot: config, aiOpponents: false, manualAuto: true, seed: 17 };
  const setup = localSetup(settings, season);
  const world = new MatchWorld(R, season, setup, { scene: new THREE.Scene(), playerId: setup.robots[0].id,
    realHopper: () => realHopper, pieceFlow: false, optimize: false, aiSettings: settings },
  { toast() {}, cue() {}, humanPlayerIsAuto: () => false });
  try {
    const sim = new MatchSim(world, season, settings, { periodChange() {}, results() {} });
    const player = world.player!;
    const launcher = player.config.launcher;
    const base = { rate: launcher.rate, spread: launcher.spread, speedError: launcher.speedError };
    player.resetTo({ x: HUB_CENTER.x - 2.45, y: HUB_CENTER.y, yaw: 0 });
    sim.setBoost(player, boost);
    expect(launcher.spread).toBe(base.spread);
    expect(launcher.speedError).toBe(base.speedError);
    for (const i of world.pool.indices('reserve').slice(0, 50 - player.held.length)) {
      world.pool.hold(i, player.id);
      player.held.push(i);
    }
    const step = (shoot = false) => sim.step(sim.dt, { command: () => ({ ...IDLE_COMMAND, shoot }), humanPlayer: [] });
    while (sim.state === 'countdown') step();
    const shots = () => world.score.robotCounter(player.id, 'shots');
    const start = world.clock.elapsed;
    while (shots() < 45 && world.clock.elapsed - start < 3) step(true);
    const elapsed = world.clock.elapsed - start, launched = shots();
    expect(launched).toBeGreaterThanOrEqual(45);
    for (let t = 0; t < 2.5; t += sim.dt) step();
    sim.setBoost(player, false);
    expect(launcher.rate).toBe(base.rate);
    return { bps: launched / elapsed, accuracy: world.score.robotCounter(player.id, 'scored') / shots() }; // balls already past the kicker still leave after the trigger
  } finally { world.free(); }
}

it.each([false, true])('2910 practice boost increases actual BPS at similar accuracy (physical hopper=%s)', (realHopper) => {
  const normal = volley(false, realHopper), boosted = volley(true, realHopper);
  expect(boosted.bps).toBeGreaterThan(normal.bps * 1.2);
  expect(boosted.accuracy).toBeGreaterThanOrEqual(normal.accuracy - 0.12);
});
