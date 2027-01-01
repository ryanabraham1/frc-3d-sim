import RAPIER from '@dimforge/rapier3d-compat';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HeadlessSim } from '../src/engine/testing/headless';
import { decodeCadModel } from '../src/engine/robot/cadModels';
import { IDLE_COMMAND, type RobotCommand } from '../src/engine/robot/robot';
import { cloneConfig } from '../src/engine/robot/config';
import { RobotMirror } from '../src/engine/sim/robotMirror';
import { crescendo2024 as season } from '../src/seasons/2024-crescendo';
import * as C from '../src/seasons/2024-crescendo/constants';
import type { HeldNote } from '../src/seasons/2024-crescendo/noteVisual';

/** A held NOTE is foam: it bends round 254's back sheet and is squeezed between throats narrower than it is. */
let sim: HeadlessSim | null = null;
beforeAll(async () => { await RAPIER.init(); });
afterEach(() => { sim?.dispose(); sim = null; });

async function start(id: string, pose = { x: 3.2, y: 2.5, yaw: 0.3 }, held = true): Promise<HeadlessSim> {
  const glb = `public/models/robots/2024/${id}.glb`;
  if (existsSync(glb)) { const b = readFileSync(glb); await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); }
  const s = sim = new HeadlessSim(season, RAPIER, { robot: cloneConfig(season.teamRobots!.find((r) => r.id === id)!.config), alliance: 'blue', pose });
  s.rules.onPeriodChange(s.ctx.clock.start()); for (const c of s.ctx.clock.advance(18)) s.rules.onPeriodChange(c);
  for (const i of s.robot.held.splice(0)) s.pool.reserve(i);
  for (let i = 0; i < s.pool.count; i++) if (s.pool.state[i] !== 'reserve') s.pool.reserve(i, 'spare');
  s.robot.enablePieceFlow(() => new THREE.Mesh(s.pool.mesh.geometry, s.pool.mesh.material), false);
  if (held) { s.pool.hold(3, 0); s.robot.held.push(3); }
  for (let n = 0; n < 90; n++) step(s);
  return s;
}
function step(s: HeadlessSim, cmd: RobotCommand = IDLE_COMMAND): void { s.step(cmd); s.robot.syncVisual(1 / 90); s.rules.updateVisuals!(1 / 90, 0); }
const note = (s: HeadlessSim) => (s.rules as unknown as { notes: Map<number, HeldNote> }).notes.get(0)!;
/** The drawn NOTE's vertices in `node`'s frame. */
function points(s: HeadlessSim, node: THREE.Object3D): THREE.Vector3[] {
  s.robot.visual.updateMatrixWorld(true);
  const m = note(s).mesh, p = m.geometry.getAttribute('position'), to = node.matrixWorld.clone().invert().multiply(m.matrixWorld);
  return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(to));
}
const size = (v: THREE.Vector3[]) => new THREE.Box3().setFromPoints(v).getSize(new THREE.Vector3());

describe('2024 NOTES are foam', () => {
  it('254: the held NOTE follows the back sheet and stays between the hood plates', async () => {
    const s = await start('vortex-254'), head = s.robot.visual.getObjectByName('vortex-hood')!, v = points(s, head);
    expect(note(s).grip).toBe(1);
    for (const p of v) {
      if (p.x < -0.036) expect(Math.hypot(p.x, p.y)).toBeLessThan(0.1585); // inside the sheet (it ends there), not out through the back
      expect(Math.abs(p.z)).toBeLessThan(0.1695);
    }
    // Flat it reached 0.19 m behind the pivot at the height of the wheels; bent, its tail hangs down the sheet.
    expect(Math.min(...v.map((p) => p.y))).toBeLessThan(0.03);
  });

  it('254: it stays one smooth ring from the carpet to the shooter', async () => {
    const s = await start('vortex-254', { x: 2.6, y: C.SPEAKER_Y, yaw: Math.PI }, false), o = s.robot.pose, r = s.robot;
    for (let d = 0.3; d < 1; d += 0.02) { // a spot in its floor intake's mouth (at its back)
      const x = o.x + d; if (!r.intakeContains(s.frame.toWorld(x, o.y, 0.03), C.NOTE_OUTER_RADIUS * 0.6)) continue;
      s.pool.placeField(4, x, o.y); break;
    }
    const edge = note(s).mesh.geometry.index!;
    let longest = 0, drawn = 0, bent = 0, jump = 0, prev: THREE.Vector3 | null = null;
    const look = () => {
      if (!note(s).mesh.visible) { prev = null; return; }
      const v = points(s, r.visual), mid = v.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(v.length);
      drawn++; if (note(s).grip > 0) bent++;
      for (let i = 0; i < edge.count; i += 3) longest = Math.max(longest, v[edge.getX(i)].distanceTo(v[edge.getX(i + 1)]));
      if (prev) jump = Math.max(jump, mid.distanceTo(prev));
      prev = mid;
    };
    for (let n = 0; n < 110; n++) { step(s, { ...IDLE_COMMAND, intake: true }); look(); }
    expect(r.held).toEqual([4]);
    for (let n = 0; n < 200 && r.held.length; n++) { step(s, { ...IDLE_COMMAND, shoot: true }); look(); }
    expect(r.held).toEqual([]);
    expect(drawn).toBeGreaterThan(60); expect(bent).toBeGreaterThan(60);
    expect(longest).toBeLessThan(0.04); // no torn or folded-over foam (17 mm between vertices at rest)
    expect(jump).toBeLessThan(0.1);
  });

  it.each([['doppler-1690', 0.268], ['surge-3005', 0.304], ['nik-1678', 0.318]] as const)('%s: squeezed to its %s m throat, and as much longer', async (id, width) => {
    const s = await start(id), d = size(points(s, s.robot.modelHeldAnchor!));
    expect(d.z).toBeLessThan(width + 1e-3);
    expect(d.x + d.z).toBeCloseTo(4 * C.NOTE_OUTER_RADIUS, 1);
  });

  it('a robot with room for it holds a round NOTE', async () => {
    const d = size(points(await start('gold-rush-27'), sim!.robot.modelHeldAnchor!));
    expect(d.x).toBeCloseTo(2 * C.NOTE_OUTER_RADIUS, 3); expect(d.z).toBeCloseTo(2 * C.NOTE_OUTER_RADIUS, 3);
  });

  it('the simulation worker sends the bent shape to the page', async () => {
    const s = await start('vortex-254'), frame = new RobotMirror(s.robot).capture(true), p = note(s).mesh.geometry.getAttribute('position').array as Float32Array;
    expect(frame.geometry.some((g) => g.positions.length === p.length && g.positions.every((x, i) => x === p[i]))).toBe(true);
  });
});
