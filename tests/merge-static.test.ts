import { beforeAll, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SEASONS } from '../src/seasons/index';
import { PhysicsWorld } from '../src/engine/physics/world';
import { FieldFrame } from '../src/engine/coords';
import { cloneConfig } from '../src/engine/robot/config';
import { IDLE_COMMAND, Robot } from '../src/engine/robot/robot';
import { mergeStatic, staticInstances } from '../src/engine/render/mergeStatic';

it('retains shared indexed vertices when batching CAD, including mirrored parts', () => {
  const root = new THREE.Group(), material = new THREE.MeshStandardMaterial();
  for (const scale of [1, -1]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    mesh.scale.x = scale;
    mesh.position.x = scale * 2;
    root.add(mesh);
  }
  const before = geometrySignature(root);
  mergeStatic(root);
  const geometry = (root.children[0] as THREE.Mesh).geometry;
  expect(geometry.index!.count).toBe(72);
  expect(geometry.getAttribute('position').count).toBe(48);
  geometrySignature(root).forEach((value, i) => expect(value).toBeCloseTo(before[i], 5));
});

it('bakes quantized CAD positions without wrapping translated geometry', () => {
  const root = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  for (const x of [-4, 4]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Int16Array([-32767, 0, 0, 32767, 0, 0, 0, 32767, 0]), 3, true));
    geo.setIndex([0, 1, 2]);
    const mesh = new THREE.Mesh(geo, material); mesh.position.set(x, 0, 2); root.add(mesh);
  }
  const before = geometrySignature(root);
  mergeStatic(root);
  const after = geometrySignature(root);
  expect(root.children.length).toBe(1);
  after.forEach((value, i) => expect(value).toBeCloseTo(before[i], 5));
});

beforeAll(async () => { await RAPIER.init(); });

/**
 * Where every visible triangle is, independent of how meshes are split up: the sums of triangle centroids and of
 * their squares in world space. Merging static parts must not change it in any pose; a moving part that got baked
 * in would stay put and change it as soon as the mechanism moves.
 */
function geometrySignature(root: THREE.Object3D): number[] {
  root.updateMatrixWorld(true);
  const sum = [0, 0, 0, 0, 0, 0, 0];
  const v = new THREE.Vector3();
  root.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    // The hopper net is cloth: it sways on its own from step to step, so only its presence is compared.
    if (m.userData.mirrorGeometry) { sum[6]++; return; }
    const inst = m as unknown as THREE.InstancedMesh;
    if (!m.isMesh || (inst.isInstancedMesh && !staticInstances(inst))) return;
    // Bolts and belt teeth are written out by the merge: count every copy.
    if (inst.isInstancedMesh) {
      const at = new THREE.Matrix4(), index = m.geometry.index, p = m.geometry.attributes.position, tri = [0, 1, 2].map(() => new THREE.Vector3());
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, at); at.premultiply(m.matrixWorld);
        for (let t = 0; t + 2 < (index?.count ?? p.count); t += 3) {
          tri.forEach((c, k) => c.fromBufferAttribute(p, index ? index.getX(t + k) : t + k).applyMatrix4(at));
          v.copy(tri[0]).add(tri[1]).add(tri[2]).divideScalar(3);
          sum[0] += v.x; sum[1] += v.y; sum[2] += v.z; sum[3] += v.x * v.x; sum[4] += v.y * v.y; sum[5] += v.z * v.z;
          sum[6]++;
        }
      }
      return;
    }
    const pos = m.geometry.attributes.position;
    const idx = m.geometry.index?.array;
    const world = new Float64Array(pos.count * 3);
    for (let i = 0, j = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); world[j++] = v.x; world[j++] = v.y; world[j++] = v.z; }
    const n = idx ? idx.length : pos.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const a = 3 * (idx ? idx[t] : t), b = 3 * (idx ? idx[t + 1] : t + 1), c = 3 * (idx ? idx[t + 2] : t + 2);
      for (let k = 0; k < 3; k++) {
        const mid = (world[a + k] + world[b + k] + world[c + k]) / 3;
        sum[k] += mid;
        sum[3 + k] += mid * mid;
      }
      sum[6]++;
    }
  });
  return sum;
}

function robotPair(season: typeof SEASONS[number], config: ReturnType<typeof cloneConfig>) {
  const make = (optimize: boolean) => {
    const physics = new PhysicsWorld(RAPIER);
    const robot = new Robot(physics, new THREE.Scene(), new FieldFrame(0, 0), cloneConfig(config), 'blue', 0, 1, { x: 0, y: 0, yaw: 0 });
    robot.projectile = { radius: season.gamePiece.radius, airDamping: season.gamePiece.airDamping ?? 0.02 };
    season.configureRobot?.(robot);
    const stats = optimize ? robot.optimizeVisual() : null;
    return { robot, physics, stats };
  };
  return [make(false), make(true)] as const;
}

/** The animation states a match goes through (same sequence as the probe, plus driving with pieces). */
function poses(r: Robot, step: number): void {
  const k = step % 9;
  r.enabled = k !== 0;
  r.lastCommand = { ...IDLE_COMMAND, intake: k === 1 || k === 7, shoot: k === 2, pass: k === 3 };
  r.climbPhase = k === 4 ? 'align' : k === 5 ? 'hanging' as typeof r.climbPhase : 'none';
  r.blockerDeploy = k === 6 ? 1 : 0;
  r.placeAnim = k === 3 ? { height: 1.7, forward: 0.6, level: 4, side: 0 } : k === 7 ? { height: 0.45, forward: 0.3, level: 1, handoff: 0.5 } : { height: 0.45, forward: 0.3, level: 1 };
  r.held.length = k >= 7 ? Math.max(0, r.config.hopperCapacity - 1) : 0;
  r.body.setLinvel({ x: k === 8 ? 2 : 0, y: 0, z: k === 8 ? 1 : 0 }, true);
  r.body.setAngvel({ x: 0, y: k === 8 ? 1.5 : 0, z: 0 }, true);
}

const TEAM_ROBOTS = SEASONS.flatMap((season) => (season.teamRobots ?? []).map((t) => ({ season, t, label: `${season.id}/${t.id}` })));

it('covers the team robots', () => expect(TEAM_ROBOTS.length).toBeGreaterThan(15));

it.each(TEAM_ROBOTS)('baking static parts keeps $label looking and moving exactly the same, with far fewer meshes', ({ season, t, label }) => {
  const [plain, fast] = robotPair(season, t.config);
  expect(fast.stats!.after, label).toBeLessThan(fast.stats!.before * 0.75);
  for (let step = 0; step < 36; step++) {
    for (const { robot } of [plain, fast]) {
      poses(robot, step);
      robot.syncVisual(0.05);
    }
    const a = geometrySignature(plain.robot.visual), b = geometrySignature(fast.robot.visual);
    expect(b[6], `${label} triangles @${step}`).toBe(a[6]);
    for (let i = 0; i < 6; i++) expect(b[i], `${label} sig[${i}] @${step}`).toBeCloseTo(a[i], 2);
  }
  plain.physics.free();
  fast.physics.free();
});
