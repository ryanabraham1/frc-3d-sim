import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { SEASONS } from '../src/seasons';
import { cloneConfig } from '../src/engine/robot/config';
import { CAD_MODEL_IDS, decodeCadModel, setCadModelsEnabled } from '../src/engine/robot/cadModels';
import { HUB_CENTER } from '../src/seasons/2026-rebuilt/constants';

// Robots whose intake shakes or pulls in while shooting. Auto-intake holds the intake command all match, so the robot
// itself decides: in while there is nothing to pick up, out for FUEL.
const season = SEASONS.find((s) => s.year === 2026)!;
const IDS = ['ripcurrent-4414', 'overload-254', 'reblitz-2910', 'limestone-1678', 'simbot-tim-1114', 'rubble-581', 'enigma-9483', 'hailstorm-1778', 'kepler-1690', 'sandspit-3476', 'mirage-1706'];
const both = { ...IDLE_COMMAND, shoot: true, intake: true };

beforeAll(async () => {
  await RAPIER.init();
  for (const id of [...CAD_MODEL_IDS, 'intake-581-donor', 'shooter-581-donor', 'rotor-604-donor']) {
    const b = readFileSync(`public/models/robots/2026/${id}.glb`);
    await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  }
  setCadModelsEnabled(true);
}, 120_000);
afterAll(() => setCadModelsEnabled(false));

/** Aimed at the HUB from beside the TOWER, with open carpet behind. */
const AT = { x: HUB_CENTER.x - 1.9, y: HUB_CENTER.y - 1.9, yaw: Math.PI / 4 };
function start(id: string, load: number) {
  const team = season.teamRobots!.find((r) => r.id === id);
  if (!team) throw new Error(`no robot ${id}`);
  const sim = new HeadlessSim(season, RAPIER, { robot: cloneConfig(team.config), alliance: 'blue', pose: { ...AT } });
  sim.robot.held.length = 0;
  for (let i = 0; i < sim.pool.count; i++) sim.pool.reserve(i, 'spare');
  sim.load(load);
  sim.run(1, IDLE_COMMAND);
  return sim;
}
const out = (sim: HeadlessSim) => (sim.robot as unknown as { anim: { out?: number } }).anim.out ?? 1;

describe.each(IDS)('%s', (id) => {
  it('works the intake while it shoots with the intake command held, and runs it out for FUEL', () => {
    const sim = start(id, 34);
    try {
      expect((sim.robot as unknown as { model?: { shootIntake?: unknown } }).model?.shootIntake, 'has a shooting intake').toBeDefined();
      let min = 1;
      const dt = sim.physics.dt;
      for (let t = 0; t < 3.2 && sim.robot.held.length > 4; t += dt) { sim.step(both); min = Math.min(min, out(sim)); }
      expect(min).toBeLessThan(0.85);
    } finally { sim.dispose(); }

    const next = start(id, 30);
    try {
      next.run(1, both);
      const p = { ...next.robot.pose }, a = p.yaw + next.robot.intakeYawOffset, ux = Math.cos(a), uy = Math.sin(a), d = next.robot.config.frameLength / 2 + 0.75;
      const row = [-0.16, 0, 0.16].map((s, k) => { const i = next.pool.count - 5 - k; next.pool.placeField(i, p.x + ux * d - uy * s, p.y + uy * d + ux * s, 0.08); return i; });
      let most = 0;
      const caught = new Set<number>();
      for (let t = 0; t < 1.5; t += next.physics.dt) {
        next.step({ ...both, vx: ux * 0.9, vy: uy * 0.9 });
        most = Math.max(most, out(next));
        for (const i of row) if (next.robot.held.includes(i)) caught.add(i);
      }
      expect(most).toBeGreaterThan(0.95);
      expect(caught.size).toBeGreaterThan(1);
    } finally { next.dispose(); }
  }, 60_000);
});

it('an intake does not stay out for FUEL lying still where it cannot be caught', () => {
  const sim = start('ripcurrent-4414', 50);
  try {
    const p = { ...sim.robot.pose }, i = sim.pool.count - 3, c = sim.robot.config;
    let low = 1;
    for (let t = 0; t < 3; t += sim.physics.dt) {
      // Held where the mouth ends but the rollers don't reach.
      const f = -(c.frameLength / 2 + c.bumperThickness + c.intake.reach + 0.07), l = c.intake.width / 2 - 0.01;
      sim.pool.placeField(i, p.x + Math.cos(p.yaw) * f - Math.sin(p.yaw) * l, p.y + Math.sin(p.yaw) * f + Math.cos(p.yaw) * l, 0.075);
      sim.step(both);
      if (sim.pool.state[i] !== 'field') return; // caught after all
      if (t > 1.8) low = Math.min(low, out(sim));
    }
    expect(low).toBeLessThan(0.9);
  } finally { sim.dispose(); }
});

it('2910: the clear hopper stays out while the intake folds up inside it', () => {
  const sim = start('reblitz-2910', 45);
  try {
    const hopper = sim.robot.visual.getObjectByName('hopper')!, x = hopper.position.x;
    let folded = 1;
    for (let t = 0; t < 2; t += sim.physics.dt) { sim.step({ ...IDLE_COMMAND, shoot: true }); folded = Math.min(folded, out(sim)); expect(hopper.position.x).toBeCloseTo(x, 2); }
    expect(folded).toBeLessThan(0.3);
  } finally { sim.dispose(); }
});

it('254: the kicker bar hangs just off the carpet between the bumper and the main roller, and folds clear when stowed', () => {
  const sim = start('overload-254', 60);
  try {
    const at = (n: string) => { sim.robot.visual.updateMatrixWorld(true); return sim.robot.visual.worldToLocal(sim.robot.visual.getObjectByName(n)!.getWorldPosition(new THREE.Vector3())); };
    const c = sim.robot.config, bumper = -(c.frameLength / 2 + c.bumperThickness), bar = at('overload-kicker-bar'), roll = at('overload-main-roller');
    expect(bar.x).toBeLessThan(bumper - 0.02);
    expect(bar.x).toBeGreaterThan(roll.x + 0.04);
    expect(bar.y).toBeGreaterThan(0.015); expect(bar.y).toBeLessThan(0.06);
    sim.run(2.6, { ...IDLE_COMMAND, shoot: true });
    expect(sim.robot.held.length).toBeLessThan(4);
  } finally { sim.dispose(); }
});
