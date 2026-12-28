import { afterEach, beforeAll, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SEASONS } from '../src/seasons';
import { cloneConfig } from '../src/engine/robot/config';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import * as C from '../src/seasons/2026-rebuilt/constants';

const season = SEASONS.find((s) => s.id === '2026-rebuilt')!;
const sims: HeadlessSim[] = [];
beforeAll(() => RAPIER.init());
afterEach(() => { for (const sim of sims.splice(0)) sim.dispose(); });

function sim(team: number, x: number, y: number, yaw = 0): HeadlessSim {
  const s = new HeadlessSim(season, RAPIER, { robot: cloneConfig(season.teamRobots!.find((t) => t.team === team)!.config), alliance: 'blue', pose: { x, y, yaw } });
  sims.push(s);
  return s;
}
function heldLocal(s: HeadlessSim): THREE.Vector3[] {
  const t = s.robot.body.translation(), r = s.robot.body.rotation(), q = new THREE.Quaternion(r.x, r.y, r.z, r.w).invert();
  return s.robot.held.map((i) => { const p = s.pool.bodies[i].translation(); return new THREE.Vector3(p.x - t.x, p.y - t.y, p.z - t.z).applyQuaternion(q); });
}

/** Drives 9128 at a TRENCH arm; the lowest and highest its net top stood while clear of the arm and while under it. */
function through(load: number, yaw: number) {
  const s = sim(9128, C.HUB_CENTER.x - 2.4, C.TRENCH_OPENING_CENTER_Y, yaw), r = s.robot, half = C.TRENCH_ARM_DEPTH / 2;
  r.held.length = 0; s.load(load); s.run(1, { ...IDLE_COMMAND });
  let clear = 1, under = 0, highest = 0, seen = 0;
  for (let i = 0; i < 300; i++) {
    s.run(1 / 60, { ...IDLE_COMMAND, vx: 3 });
    r.visual.updateMatrixWorld(true);
    const at = new THREE.Box3(), dx = r.pose.x - r.visual.getWorldPosition(new THREE.Vector3()).x;
    for (const n of ['triple-threat-hexagon-plate', 'triple-threat-net-arch']) at.expandByObject(r.visual.getObjectByName(n)!, true);
    if (at.max.x + dx < C.HUB_CENTER.x - half - 0.12) clear = Math.min(clear, r.roofUp);
    for (const n of ['triple-threat-hexagon-plate', 'triple-threat-net-arch']) {
      r.visual.getObjectByName(n)!.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return;
        const p = m.geometry.getAttribute('position'), v = new THREE.Vector3();
        for (let k = 0; k < p.count; k++) {
          v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld);
          if (Math.abs(v.x + dx - C.HUB_CENTER.x) < half - 0.01) { seen++; highest = Math.max(highest, v.y); under = Math.max(under, 1 - r.roofUp); }
        }
      });
    }
  }
  return { clear, under, highest, seen, x: r.pose.x, up: r.roofUp, held: r.held.length };
}

it.each([['shooter end first', 0], ['intake end first', Math.PI]])('9128: the TRENCH arm itself pushes the empty net top down, %s, and it springs back', (_, yaw) => {
  const t = through(0, yaw);
  expect(t.clear).toBeGreaterThan(0.99); // nothing folds it before the arm is there
  expect(t.seen).toBeGreaterThan(5);
  expect(t.under).toBeGreaterThan(0.8);
  expect(t.highest).toBeLessThan(C.TRENCH_CLEARANCE + 0.012);
  expect(t.x).toBeGreaterThan(C.HUB_CENTER.x + 1);
  expect(t.up).toBe(1);
}, 60000);

it('9128: fits under the TRENCH half full, but FUEL under the net top stops it at the arm when it is fuller', () => {
  expect(through(36, 0).x).toBeGreaterThan(C.HUB_CENTER.x + 1);
  for (const [load, yaw] of [[60, 0], [80, 0], [80, Math.PI]]) {
    const t = through(load, yaw);
    expect(t.x, `${load} FUEL`).toBeLessThan(C.HUB_CENTER.x + 0.1);
    expect(t.held).toBeGreaterThan(load * 0.93);
  }
}, 120000);

it('9128: a pick saved before the net top was simulated gets it, with the capacity it has now', () => {
  const old = structuredClone(season.teamRobots!.find((t) => t.team === 9128)!.config) as unknown as { hopperFolds: unknown; hopperCapacity: number };
  old.hopperFolds = true; old.hopperCapacity = 45;
  const c = season.normalizeRobotConfig!(old as never);
  expect([c.hopperCapacity, c.hopperFolds?.flatCount]).toEqual([80, 40]);
});

it.each([[9128, 80], [4946, 100]])('%s holds its full load under its net while it drives about', (team, load) => {
  const s = sim(team, 3, 2.2);
  s.run(1, { ...IDLE_COMMAND, intake: true });
  s.robot.held.length = 0;
  s.load(load);
  s.run(3, { ...IDLE_COMMAND, intake: true });
  const r = s.robot, net = r as unknown as { tiedNets: { ties: THREE.Object3D; net: { mesh: THREE.Mesh } }[] };
  let worst = 0, outside = 0;
  for (const [vx, vy, omega] of [[2, 0, 0], [-2, 0, 0], [0, 2, 1], [0, -2, -1], [0, 0, 0]]) {
    s.run(0.5, { ...IDLE_COMMAND, intake: true, vx, vy, omega });
    const roof = r.config.hopperCovered ? r.hopperCeilingFn() : r.tiedRoofFn();
    for (const p of heldLocal(s)) { const over = p.y + 0.07 - roof(p.x, p.z); worst = Math.max(worst, over); if (over > 0.04) outside++; }
  }
  expect(net.tiedNets.length).toBeGreaterThan(0);
  expect(r.held.length).toBeGreaterThan(load * 0.93);
  expect(worst).toBeLessThan(0.05);
});
