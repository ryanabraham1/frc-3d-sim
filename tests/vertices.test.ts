import * as THREE from 'three';
import { expect, it } from 'vitest';
import { computeBounds, connectedPieces, pickTriangles, points, values } from '../src/engine/render/vertices';

/** A sphere as CAD files store it: interleaved, positions as normalized 16-bit integers. */
function packed(): THREE.BufferGeometry {
  const s = new THREE.SphereGeometry(0.7, 9, 7), p = s.getAttribute('position'), data = new Int16Array(p.count * 4);
  for (let i = 0; i < p.count; i++) for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(p.getComponent(i, c) * 32767);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(data, 4), 3, 0, true));
  g.setIndex(s.index);
  return g;
}

it.each([['floats', () => new THREE.SphereGeometry(0.7, 9, 7)], ['packed integers', packed]])('reads and bounds %s as three does', (_, make) => {
  const g = make() as THREE.BufferGeometry, p = g.getAttribute('position'), v = values(p), q = points(p);
  for (let i = 0; i < p.count; i++) for (let c = 0; c < 3; c++) {
    expect(v[i * 3 + c]).toBe(Math.fround(p.getComponent(i, c)));
    expect(q[i * 3 + c]).toBe(v[i * 3 + c]);
  }
  const three = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(v, 3));
  three.computeBoundingBox(); three.computeBoundingSphere();
  computeBounds(g);
  expect(g.boundingBox).toEqual(three.boundingBox);
  expect(g.boundingSphere).toEqual(three.boundingSphere);
});

it('picks triangles with only the corners they use', () => {
  const g = packed(), index = [...g.index!.array].slice(30, 60), part = pickTriangles(g, index);
  expect(part.getAttribute('position').count).toBe(new Set(index).size);
  for (let i = 0; i < index.length; i++) for (let c = 0; c < 3; c++) {
    expect(part.getAttribute('position').getComponent(part.index!.getX(i), c)).toBe(Math.fround(g.getAttribute('position').getComponent(index[i], c)));
  }
});

it('finds connected pieces across split corners, where the mesh is drawn', () => {
  // A box has 24 vertices at 8 corners; two boxes apart are two pieces.
  const a = new THREE.BoxGeometry(1, 1, 1), g = new THREE.BufferGeometry();
  const p = a.getAttribute('position').array, both = new Float32Array(p.length * 2);
  both.set(p); for (let i = 0; i < p.length; i++) both[p.length + i] = p[i] + (i % 3 ? 0 : 3);
  g.setAttribute('position', new THREE.BufferAttribute(both, 3));
  g.setIndex([...a.index!.array, ...[...a.index!.array].map((i) => i + 24)]);
  const pieces = connectedPieces(g, new THREE.Matrix4().makeTranslation(0, 2, 0));
  expect(new Set(Array.from({ length: 48 }, (_, i) => pieces.of(i))).size).toBe(2);
  const far = pieces.box(pieces.of(30));
  expect(far.min.toArray()).toEqual([2.5, 1.5, -0.5]);
  expect(far.max.toArray()).toEqual([3.5, 2.5, 0.5]);
});
