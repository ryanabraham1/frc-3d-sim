import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Document } from '@gltf-transform/core';
import { repairCreaseNormals } from './repair-crease-normals.mjs';

/** Two unit squares sharing the edge x = 1, the second tilted by `angle`; every normal starts out wrong. */
function hinge(angle) {
  const doc = new Document(), buffer = doc.createBuffer(), c = Math.cos(angle), s = Math.sin(angle);
  const positions = [0,0,0, 1,0,0, 1,1,0, 0,0,0, 1,1,0, 0,1,0, 1,0,0, 1+c,0,s, 1+c,1,s, 1,0,0, 1+c,1,s, 1,1,0];
  const vec = a => doc.createAccessor().setBuffer(buffer).setType('VEC3').setArray(new Float32Array(a));
  const p = doc.createPrimitive().setAttribute('POSITION', vec(positions)).setAttribute('NORMAL', vec(positions.map((_, i) => i % 3 === 0 ? 1 : 0)))
    .setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(Uint16Array.from({ length: 12 }, (_, i) => i)));
  doc.createScene().addChild(doc.createNode('pivot')).addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(p)));
  return { doc, p, positions, normal: i => p.getAttribute('NORMAL').getElement(p.getIndices().getScalar(i), []) };
}

test('keeps a sharp edge crisp', async () => {
  const { doc, p, positions, normal } = hinge(Math.PI / 2);
  assert.equal(await repairCreaseNormals(doc), 4);
  assert.deepEqual(normal(1), [0, 0, 1]);
  assert.deepEqual(normal(6), [-1, 0, 0]);
  for (let i = 0; i < 12; i++) assert.deepEqual(p.getAttribute('POSITION').getElement(p.getIndices().getScalar(i), []), positions.slice(i * 3, i * 3 + 3));
  assert.equal(await repairCreaseNormals(doc), 0);
  assert.ok(doc.getRoot().listNodes().some(n => n.getName() === 'pivot'));
});

test('smooths across a shallow bend', async () => {
  const { doc, normal } = hinge(Math.PI / 9);
  await repairCreaseNormals(doc);
  assert.deepEqual(normal(1), normal(6));
  assert.ok(normal(1)[0] < -.1);
});
