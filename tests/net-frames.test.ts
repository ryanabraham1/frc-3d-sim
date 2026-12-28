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

function sim(team: number, x: number, y: number): HeadlessSim {
  const s = new HeadlessSim(season, RAPIER, { robot: cloneConfig(season.teamRobots!.find((t) => t.team === team)!.config), alliance: 'blue', pose: { x, y, yaw: 0 } });
  sims.push(s);
  return s;
}
/** Top of the named parts in the robot frame, and the highest held ball. */
function top(s: HeadlessSim, name: string): number {
  s.robot.visual.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(s.robot.visual.getObjectByName(name)!, true);
  return box.max.y - s.robot.visual.getWorldPosition(new THREE.Vector3()).y;
}
function heldLocal(s: HeadlessSim): THREE.Vector3[] {
  const t = s.robot.body.translation(), r = s.robot.body.rotation(), q = new THREE.Quaternion(r.x, r.y, r.z, r.w).invert();
  return s.robot.held.map((i) => { const p = s.pool.bodies[i].translation(); return new THREE.Vector3(p.x - t.x, p.y - t.y, p.z - t.z).applyQuaternion(q); });
}

it('9128: the net frame stands up in the open, lies flat under the TRENCH arm and springs back', () => {
  const s = sim(9128, C.HUB_CENTER.x - 2.4, C.TRENCH_OPENING_CENTER_Y), plate = 'triple-threat-hexagon-plate';
  s.robot.held.length = 0;
  s.run(0.5, { ...IDLE_COMMAND });
  expect(top(s, plate)).toBeGreaterThan(0.7);
  let under = 0, highest = 0;
  for (let i = 0; i < 240; i++) {
    s.run(1 / 60, { ...IDLE_COMMAND, vx: 4.5 });
    const at = new THREE.Box3().setFromObject(s.robot.visual.getObjectByName(plate)!, true);
    const lo = Math.min(...[at.min.x, at.max.x].map((x) => x)), hi = Math.max(at.min.x, at.max.x), arm = s.robot.visual.getWorldPosition(new THREE.Vector3()).x - s.robot.pose.x + C.HUB_CENTER.x;
    if (hi > arm - C.TRENCH_ARM_DEPTH / 2 && lo < arm + C.TRENCH_ARM_DEPTH / 2) { under++; highest = Math.max(highest, top(s, plate)); }
  }
  expect(under).toBeGreaterThan(2);
  expect(highest).toBeLessThan(C.TRENCH_CLEARANCE + 0.01);
  expect(s.robot.pose.x).toBeGreaterThan(C.HUB_CENTER.x + 1);
  expect(top(s, plate)).toBeGreaterThan(0.7);
});

it.each([[9128, 45], [4946, 100]])('%s holds its full load under its net while it drives about', (team, load) => {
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
