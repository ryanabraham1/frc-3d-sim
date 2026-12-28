import { beforeAll, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SEASONS } from '../src/seasons';
import { cloneConfig } from '../src/engine/robot/config';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { loadCad2026 } from './helpers/cad2026';

const season = SEASONS.find((s) => s.id === '2026-rebuilt')!;
beforeAll(async () => { await RAPIER.init(); await loadCad2026(); });

/** A hopper section that slides out with the intake is part of the hopper: the walls that hold the FUEL go out with it and FUEL lies in it. */
it.each(season.teamRobots!.map((t) => [t.id, t] as const))('%s: FUEL fills the hopper as far as it is drawn', (_id, team) => {
  const config = cloneConfig(team.config), s = new HeadlessSim(season, RAPIER, { robot: config, alliance: 'blue', pose: { x: 3, y: 2.2, yaw: 0 } });
  try {
    const r = s.robot, intake = { ...IDLE_COMMAND, intake: true };
    r.held.length = 0;
    s.run(0.2, { ...IDLE_COMMAND });
    s.load(Math.round(config.hopperCapacity * 0.9));
    s.run(3, intake);
    for (const vx of [2, -2]) s.run(0.6, { ...intake, vx });
    s.run(1, intake);
    // Where the open sections really are, from freshly computed world matrices.
    r.visual.updateMatrixWorld(true);
    const inverse = r.visual.matrixWorld.clone().invert(), piles = (r as unknown as { fuelPiles: THREE.Object3D[] }).fuelPiles.filter((p) => p.userData.fuelRequestedFill > 0);
    let drawn = Infinity;
    for (const p of piles) {
      const b = p.userData.fuelBin as { x: number; length: number }, m = inverse.clone().multiply(p.matrixWorld);
      for (const e of [-1, 1]) drawn = Math.min(drawn, new THREE.Vector3(b.x + e * b.length / 2, 0, 0).applyMatrix4(m).x);
    }
    const cavity = r.fuelCavity()!;
    expect(Math.abs(cavity.min.x - drawn)).toBeLessThan(0.03);
    const t = r.body.translation(), q = r.body.rotation(), turn = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert();
    const balls = r.held.map((i) => { const b = s.pool.bodies[i].translation(); return new THREE.Vector3(b.x - t.x, b.y - t.y, b.z - t.z).applyQuaternion(turn); });
    const beyond = -config.frameLength / 2 - drawn; // how far the hopper reaches past the frame
    if (beyond > 0.1) expect(balls.filter((b) => b.x < -config.frameLength / 2).length / balls.length).toBeGreaterThan(0.12);
  } finally { s.dispose(); }
}, 120_000);

/**
 * FUEL stays in an open hopper because the walls (and a net) hold it: a full load lies inside, not stacked over the rim, and driving
 * about shakes hardly any out. There is no wall above the rim, so what is not cradled up there rolls off.
 */
it.each(season.teamRobots!.map((t) => [t.id, t] as const))('%s: an open hopper holds its full load inside its walls', (_id, team) => {
  const config = cloneConfig(team.config), s = new HeadlessSim(season, RAPIER, { robot: config, alliance: 'blue', pose: { x: 3, y: 2.2, yaw: 0 } });
  try {
    const r = s.robot, intake = { ...IDLE_COMMAND, intake: true };
    if (!r.openHopper) return;
    r.held.length = 0;
    s.run(1.2, intake);
    s.load(config.hopperCapacity);
    s.run(2, intake);
    for (const vx of [2, -2, 2, -2]) s.run(0.5, { ...intake, vx });
    s.run(1, intake);
    const rim = r.fuelCavity()!.max.y, over = r.held.filter((i) => (r.bay!.localOf(i)?.y ?? 0) > rim).length;
    expect(r.held.length).toBeGreaterThanOrEqual(config.hopperCapacity * 0.89);
    expect(over / r.held.length).toBeLessThan(0.2);
  } finally { s.dispose(); }
}, 120_000);
