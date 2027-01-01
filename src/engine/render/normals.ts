import * as THREE from 'three';

/**
 * `geometry.computeVertexNormals()` for surfaces that are bent again every frame (nets, cloth): same result, about ten
 * times faster, as it works on the arrays instead of through an accessor and a vector per corner.
 */
export function refreshNormals(geometry: THREE.BufferGeometry): void {
  const index = geometry.index?.array, position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  if (!index || !normal || !(position.array instanceof Float32Array) || !(normal.array instanceof Float32Array) || normal.count !== position.count
    || position.itemSize !== 3 || (position as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || (normal as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
    geometry.computeVertexNormals();
    return;
  }
  const p = position.array, n = normal.array;
  n.fill(0);
  for (let i = 0; i + 2 < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    if (a === b || b === c || a === c) continue; // a cell left open
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const ux = p[c] - bx, uy = p[c + 1] - by, uz = p[c + 2] - bz, vx = p[a] - bx, vy = p[a + 1] - by, vz = p[a + 2] - bz;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z;
    n[b] += x; n[b + 1] += y; n[b + 2] += z;
    n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  (normal as THREE.BufferAttribute).needsUpdate = true;
}
