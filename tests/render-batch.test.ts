import { expect, test } from 'vitest';
import * as THREE from 'three';
import { buildLods, LOD_ERRORS, pickLod } from '../src/engine/render/batch/lod';
import { batchableMesh, BATCHED_LAYER, RenderBatch } from '../src/engine/render/batch/renderBatch';
import { SceneBatcher } from '../src/engine/render/batch/sceneBatcher';

const standard = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial(o);
const box = (material: THREE.Material = standard()) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);

/** What the vertex shader reads for source `i`: its world matrix, as rows. */
function row(batch: RenderBatch, i: number): number[] {
  return Array.from((batch as unknown as { data: Float32Array }).data.subarray(i * 24, i * 24 + 24));
}

function robotScene(...meshes: THREE.Mesh[]) {
  const scene = new THREE.Scene(), robot = new THREE.Group();
  robot.add(...meshes); scene.add(robot); scene.updateMatrixWorld(true);
  return { scene, robot };
}

test('opaque parts are drawn by the batch at their own place, and follow their node', () => {
  const a = box(standard({ color: 0xff0000 })), b = box(standard({ color: 0x00ff00 }));
  b.position.set(3, 0, 0);
  const { scene, robot } = robotScene(a, b);
  const batch = new RenderBatch([a, b], robot);
  batch.sync(scene);
  for (const m of [a, b]) expect(m.layers.mask).toBe(1 << BATCHED_LAYER);
  expect(row(batch, 1)[3]).toBe(3);
  expect(row(batch, 0).slice(12, 15)).toEqual([1, 0, 0]);
  robot.position.x = 2; b.position.y = 1; (b.material as THREE.MeshStandardMaterial).color.set(0x0000ff);
  scene.updateMatrixWorld();
  batch.sync(scene);
  expect([row(batch, 1)[3], row(batch, 1)[7]]).toEqual([5, 1]);
  expect(row(batch, 1).slice(12, 15)).toEqual([0, 0, 1]);
  batch.dispose();
  for (const m of [a, b]) expect(m.layers.mask).toBe(1);
});

test('hidden parts (or parts of a hidden assembly) collapse to nothing', () => {
  const a = box(), b = box();
  const { scene, robot } = robotScene(a, b);
  const batch = new RenderBatch([a, b], robot);
  a.visible = false;
  batch.sync(scene);
  expect(row(batch, 0).slice(0, 12)).toEqual(new Array(12).fill(0));
  expect(row(batch, 1)[0]).toBe(1);
  robot.visible = false;
  batch.sync(scene);
  expect(row(batch, 1).slice(0, 12)).toEqual(new Array(12).fill(0));
  robot.visible = a.visible = true;
  batch.sync(scene);
  expect(row(batch, 0)[0]).toBe(1);
});

test('a part that fades draws itself until it is solid again', () => {
  const a = box(), b = box();
  const { scene, robot } = robotScene(a, b);
  const batch = new RenderBatch([a, b], robot);
  batch.sync(scene);
  const solid = a.material as THREE.MeshStandardMaterial;
  a.material = standard({ transparent: true, opacity: .3 });
  batch.sync(scene);
  expect(a.layers.mask).toBe(1);
  expect(row(batch, 0).slice(0, 12)).toEqual(new Array(12).fill(0));
  a.material = solid;
  batch.sync(scene);
  expect(a.layers.mask).toBe(1 << BATCHED_LAYER);
});

test('see-through, textured-without-UV, instanced and deforming meshes are left alone', () => {
  expect(batchableMesh(box())).toBe(true);
  expect(batchableMesh(box(standard({ transparent: true, opacity: .5 })))).toBe(false);
  const noUv = box(standard({ map: new THREE.Texture() })); noUv.geometry.deleteAttribute('uv');
  expect(batchableMesh(noUv)).toBe(false);
  expect(batchableMesh(new THREE.InstancedMesh(new THREE.BoxGeometry(), standard(), 2))).toBe(false);
  const net = box(); net.userData.mirrorGeometry = true;
  expect(batchableMesh(net)).toBe(false);
});

test('the merged mesh has an attribute called normal: without one three shades it flat', () => {
  const a = box(), b = box();
  const { robot } = robotScene(a, b);
  const g = new RenderBatch([a, b], robot).mesh.geometry;
  expect(g.getAttribute('normal')).toBe(g.getAttribute('batchNormal'));
});

test('mirrored parts keep their front faces', () => {
  const a = box(), b = box();
  b.scale.x = -1;
  const { robot } = robotScene(a, b);
  const g = new RenderBatch([a, b], robot).mesh.geometry, index = g.index!, p = g.getAttribute('position');
  const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, index.getX(36 + k)).applyMatrix4(b.matrixWorld));
  const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
  expect(n.dot(v[0].clone().add(v[1]).add(v[2]))).toBeGreaterThan(0);
});

test('merged vertices leave the page once uploaded, but not while the LOD builder needs them', () => {
  const a = box(), b = box();
  const { robot } = robotScene(a, b);
  const batch = new RenderBatch([a, b], robot);
  const position = batch.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  position.onUploadCallback();
  expect(batch.lodInput().positions.length).toBe(48 * 3);
  batch.releaseArrays();
  expect(position.array.length).toBe(0);
  expect(position.count).toBe(48);
  const index = batch.mesh.geometry.index!;
  expect(index.array.length).toBe(72);
  index.onUploadCallback();
  expect(index.array.length).toBe(0);
});

test('flow tokens stay out, and disposing the batcher gives every mesh back', () => {
  const a = box(), b = box(), token = box();
  token.userData.flowToken = true;
  const { scene, robot } = robotScene(a, b, token);
  const field = new THREE.Group(); scene.add(field);
  const batcher = new SceneBatcher(scene, field, [robot]);
  batcher.sync(new THREE.PerspectiveCamera(), 900);
  expect(batcher.batches.map((x) => x.sourceCount)).toEqual([2]);
  expect(token.layers.mask).toBe(1);
  batcher.dispose();
  expect(a.layers.mask).toBe(1);
  expect(scene.children).toEqual([robot, field]);
});

test('levels of detail shrink, keep casters first and stay within their error', async () => {
  const r = 0.5, g = new THREE.SphereGeometry(r, 96, 64);
  const n = g.getAttribute('normal'), normals = new Int16Array(n.count * 4);
  for (let i = 0; i < n.count; i++) for (let k = 0; k < 3; k++) normals[i * 4 + k] = n.getComponent(i, k) * 32767;
  const positions = g.getAttribute('position').array as Float32Array, index = new Uint32Array(g.index!.array);
  const { index: all, levels } = await buildLods(positions, normals, index, [{ start: 0, count: index.length, scale: 1, cast: true }]);
  expect(levels).toHaveLength(LOD_ERRORS.length);
  expect(Array.from(all.subarray(0, index.length))).toEqual(Array.from(index));
  for (let l = 1; l < levels.length; l++) {
    const { start, count, cast } = levels[l];
    expect(count).toBeLessThan(levels[l - 1].count);
    expect(count % 3).toBe(0);
    expect(cast).toBe(count);
    // The middle of every triangle is where a coarser sphere sags most.
    for (let i = start; i < start + count; i += 3) {
      const c = [0, 1, 2].map((k) => (positions[all[i] * 3 + k] + positions[all[i + 1] * 3 + k] + positions[all[i + 2] * 3 + k]) / 3);
      expect(r - Math.hypot(c[0], c[1], c[2])).toBeLessThan(LOD_ERRORS[l] * 1.5 + 1e-3);
    }
  }
});

test('nearer means finer, without flipping at a boundary', () => {
  expect(pickLod(2000, 5, 0, .6)).toBe(0);
  expect(pickLod(10, 5, 0, .6)).toBe(4);
  const edge = .6 / LOD_ERRORS[2];
  expect(pickLod(edge * .95, 5, 1, .6)).toBe(1);
  expect(pickLod(edge * .95, 5, 2, .6)).toBe(2);
});
