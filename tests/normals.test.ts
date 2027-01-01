import * as THREE from 'three';
import { expect, it } from 'vitest';
import { refreshNormals } from '../src/engine/render/normals';

it('gives a bent sheet the normals three would, also where cells are left open', () => {
  const sheet = new THREE.PlaneGeometry(2, 1, 20, 14), p = sheet.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 4) * 0.2 + Math.cos(p.getY(i) * 7) * 0.1);
  const index = sheet.index!.array;
  for (let k = 60; k < 78; k++) index[k] = index[60];
  const expected = sheet.clone();
  expected.computeVertexNormals();
  const version = (sheet.getAttribute('normal') as THREE.BufferAttribute).version;
  refreshNormals(sheet);
  const a = sheet.getAttribute('normal'), b = expected.getAttribute('normal');
  for (let i = 0; i < a.array.length; i++) expect(a.array[i]).toBeCloseTo(b.array[i], 5);
  expect((a as THREE.BufferAttribute).version).toBeGreaterThan(version);
});

it('makes the normals of a surface that has none yet', () => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.deleteAttribute('normal');
  refreshNormals(g);
  expect(g.getAttribute('normal').getZ(0)).toBeCloseTo(1);
});
