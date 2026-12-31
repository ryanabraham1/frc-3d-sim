import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SEASONS } from '../src/seasons';
import { HeadlessSim } from '../src/engine/testing/headless';
import { cloneConfig } from '../src/engine/robot/config';
import { CAD_MODEL_IDS, decodeCadModel, setCadModelsEnabled } from '../src/engine/robot/cadModels';
import { IDLE_COMMAND } from '../src/engine/robot/robot';

/** How FUEL sits in every REBUILT robot, and how its indexer carries it to the shooter. */
const season = SEASONS.find(s => s.year === 2026)!, team = (n: number) => season.teamRobots!.find(t => t.team === n)!;
beforeAll(async () => {
  await RAPIER.init();
  for (const id of [...CAD_MODEL_IDS, 'intake-581-donor', 'shooter-581-donor', 'rotor-604-donor']) {
    const b = readFileSync(`public/models/robots/2026/${id}.glb`);
    await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  setCadModelsEnabled(true);
}, 120_000);
afterAll(() => setCadModelsEnabled(false));

function loaded(n: number) {
  const config = cloneConfig(team(n).config);
  const sim = new HeadlessSim(season, RAPIER, { robot: config, alliance: 'blue', pose: { x: 2, y: 4.02, yaw: 0 } });
  // Capacities count the space the intake adds when it is out, so run it out before loading.
  // 1678's full capacity needs its telescoping roof up (block); it stays up while the load is over the lowered capacity.
  sim.run(1.2, { ...IDLE_COMMAND, intake: true, block: sim.robot.manualHopper });
  sim.load(config.hopperCapacity);
  sim.robot.enablePieceFlow(() => new THREE.Group(), true);
  for (let i = 0; i < 180; i++) { sim.step(); sim.robot.syncVisual(1 / 60); }
  return { sim, r: sim.robot, config };
}

/** Live balls in the hopper, robot frame. */
function balls({ sim, r }: ReturnType<typeof loaded>) {
  return r.held.filter(i => sim.pool.bodies[i].isEnabled()).map(i => ({ i, p: r.bay!.localOf(i)! })).filter(b => b.p);
}

describe('a full hopper', () => {
  it.each(season.teamRobots!.map(t => t.team))('%s holds its load inside its walls, off its turret column and not standing in stacks', n => {
    const s = loaded(n), { r } = s, cavity = r.fuelCavity()!, radius = r.bay!.ballRadius, pile = balls(s);
    // An open hopper tipped full all at once may let the last ball or two roll off its heap.
    expect(r.held.length).toBeGreaterThanOrEqual(s.config.hopperCapacity - (r.openHopper ? 2 : 0));
    let squashed = 0;
    // Chance leaves a ball or two perched on top of a heap; the heap itself stays within two balls of the rim.
    const perched = new Set([...pile].sort((a, b) => b.p.y - a.p.y).slice(0, 2).map(b => b.i));
    for (const { i, p } of pile) {
      // An open hopper's walls end at the rim: a heap ball whose centre is above it leans on the wall's top edge, so it may
      // stand as far out as a ball touching that edge does (1987: about 1 start in 40 leaves one there).
      const over = r.openHopper ? Math.max(0, p.y - cavity.max.y) : 0, reach = Math.sqrt(Math.max(0, radius ** 2 - over ** 2)) - 0.02;
      expect(p.x).toBeGreaterThan(cavity.min.x + reach); expect(p.x).toBeLessThan(cavity.max.x - reach);
      expect(p.z).toBeGreaterThan(cavity.min.z + reach); expect(p.z).toBeLessThan(cavity.max.z - reach);
      expect(p.y + radius, `height over the rim`).toBeLessThan(cavity.max.y + 0.35 + (perched.has(i) ? 2 * radius : 0)); // the peak of the heap: 9483's 80 FUEL top out two balls over the rim
      for (const k of cavity.keepouts ?? []) if (p.y > k.bottom && p.y < k.top) expect(Math.hypot(p.x - k.x, p.z - k.z), 'inside the column').toBeGreaterThan(Math.min(k.radius, k.radiusTop ?? k.radius));
      for (const q of pile) if (q.i < i && q.p.distanceTo(p) < radius * 1.5) squashed++;
    }
    expect(squashed, 'balls sunk into each other').toBeLessThan(pile.length * 0.25);
    s.sim.dispose();
  });
});

describe('the spinning hopper floor', () => {
  it.each([1323, 4414, 4946, 9483, 1778])('%s carries FUEL round with the drawn plate and keeps its fire rate', n => {
    const s = loaded(n), { sim, r, config } = s, n0 = r.held.length, dt = sim.physics.dt;
    let turned = 0, samples = 0, first = -1, done = -1, rate = 0;
    const qi = new THREE.Quaternion(), v = new THREE.Vector3();
    for (let step = 0; step < 14 / dt && done < 0; step++) {
      sim.step({ ...IDLE_COMMAND, shoot: true }); r.syncVisual(dt);
      if (first < 0 && r.held.length < n0) first = step;
      if (r.held.length <= n0 * 0.3) done = step;
      if (first < 0 || step % 15) continue;
      const rotor = r.floorRotors()[0], q = r.body.rotation(), b = r.body.linvel(); rate = rotor.rate;
      qi.set(q.x, q.y, q.z, q.w).invert();
      for (const { i, p } of balls(s)) {
        const dx = p.x - rotor.x, dz = p.z - rotor.z, d = Math.hypot(dx, dz), l = sim.pool.bodies[i].linvel();
        if (d < 0.12 || d > rotor.radius || p.y > r.fuelCavity()!.min.y + 0.12) continue;
        v.set(l.x - b.x, l.y - b.y, l.z - b.z).applyQuaternion(qi);
        turned += (dz * v.x - dx * v.z) / (d * d); samples++;
      }
    }
    expect(Math.abs(rate)).toBeGreaterThan(5);
    expect(turned / samples * Math.sign(rate), 'FUEL turns the way the plate does').toBeGreaterThan(0.15);
    expect(n0 * 0.7 / ((done - first) * dt)).toBeGreaterThan(config.launcher.rate * 0.75);
    sim.dispose();
  });
});

it('two turrets fire at the full rate instead of swinging to and fro between shots', () => {
  // How a pile feeds is chaotic: nudging the start by a few steps moves one run's rate by +-0.7 FUEL/s around 10.2 (40 runs).
  // Judge the average of a few starts, not one lucky or unlucky pile.
  let total = 0, rate = 0;
  const STARTS = [0, 4, 9, 15];
  for (const nudge of STARTS) {
    const { sim, r, config } = loaded(1706), n0 = r.held.length, dt = sim.physics.dt;
    for (let i = 0; i < nudge; i++) { sim.step(IDLE_COMMAND); r.syncVisual(dt); }
    let first = -1, done = -1, swing = 0, yaw = NaN;
    for (let step = 0; step < 8 / dt && done < 0; step++) {
      sim.step({ ...IDLE_COMMAND, shoot: true }); r.syncVisual(dt);
      if (first < 0 && r.held.length < n0) first = step;
      if (r.held.length <= n0 * 0.3) done = step;
      if (first >= 0) { if (!Number.isNaN(yaw)) swing += Math.abs(r.turretYaw - yaw); yaw = r.turretYaw; }
    }
    expect(done).toBeGreaterThan(0);
    total += n0 * 0.7 / ((done - first) * dt);
    rate = config.launcher.rate;
    expect(swing).toBeLessThan(0.3);
    sim.dispose();
  }
  expect(total / STARTS.length).toBeGreaterThan(rate * 0.7);
});
