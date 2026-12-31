import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { rebuilt2026 as season } from '../src/seasons/2026-rebuilt';
import * as C from '../src/seasons/2026-rebuilt/constants';
import { HeadlessSim } from '../src/engine/testing/headless';
import { cloneConfig } from '../src/engine/robot/config';
import { CAD_MODEL_IDS, decodeCadModel, setCadModelsEnabled } from '../src/engine/robot/cadModels';
import { IDLE_COMMAND } from '../src/engine/robot/robot';

beforeAll(async () => {
  await RAPIER.init();
  for (const id of [...CAD_MODEL_IDS, 'intake-581-donor', 'shooter-581-donor', 'rotor-604-donor']) {
    const b = readFileSync(`public/models/robots/2026/${id}.glb`);
    await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  setCadModelsEnabled(true);
}, 120_000);
afterAll(() => setCadModelsEnabled(false));

const config = (team: number) => cloneConfig(season.teamRobots!.find(t => t.team === team)!.config);
const advance = (sim: HeadlessSim, steps: number, shoot = false) => {
  for (let i = 0; i < steps; i++) { sim.step({ ...IDLE_COMMAND, shoot }); sim.robot.syncVisual(sim.physics.dt); }
};

it.each(season.teamRobots!.map(t => t.team))('%s averages its advertised FUEL/s from a full hopper to the last ball', team => {
  const c = config(team);
  let balls = 0, seconds = 0;
  // One dump varies by several percent with how the FUEL falls, so average two.
  for (const seed of [1, 2]) {
    const sim = new HeadlessSim(season, RAPIER, { robot: c, alliance: 'blue', seed, pose: { x: C.HUB_CENTER.x - 2.6, y: C.HUB_CENTER.y, yaw: 0 } }), r = sim.robot;
    r.shootWhileTracking = true;
    sim.run(1.2, { ...IDLE_COMMAND, intake: true, block: r.manualHopper });
    sim.load(c.hopperCapacity);
    r.enablePieceFlow(() => new THREE.Group(), true);
    advance(sim, 90);
    let first = -1, last = 0;
    for (let f = 0; f < 90 * 25 && r.held.length; f++) {
      const n = r.held.length;
      advance(sim, 1, true);
      if (r.held.length === n) continue;
      if (first < 0) first = f; else balls += n - r.held.length;
      last = f;
    }
    expect(r.held.length).toBe(0);
    seconds += (last - first) * sim.physics.dt;
    sim.dispose();
  }
  expect(balls / seconds / c.launcher.rate).toBeGreaterThan(0.9);
  expect(balls / seconds / c.launcher.rate).toBeLessThan(1.08);
}, 300_000);

// Both used to keep FUEL up there from the moment the hopper was filled until the end of the match.
it.each([
  { team: 1690, deck: (x: number, z: number) => Math.hypot(x - 0.185, z - 0.185) < 0.145, over: 0.4 },
  { team: 604, deck: (x: number) => x > -0.1, over: 0.69 },
])('no FUEL is loaded onto the turret of $team, even with its intake folded in', ({ team, deck, over }) => {
  const c = config(team), sim = new HeadlessSim(season, RAPIER, { robot: c, alliance: 'blue', pose: { x: 2.2, y: 2.2, yaw: 0 } }), r = sim.robot;
  sim.load(c.hopperCapacity);
  r.enablePieceFlow(() => new THREE.Group(), true);
  advance(sim, 180);
  expect(r.held.length).toBeGreaterThan(c.hopperCapacity * 0.8);
  expect(r.held.map(i => r.bay!.localOf(i)!).filter(p => p && p.y > over && deck(p.x, p.z))).toEqual([]);
  sim.dispose();
});
