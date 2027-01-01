import { refreshNormals } from '../../engine/render/normals';
import * as THREE from 'three';
import { FieldBuilder } from '@engine/field/builder';
import type { GamePiecePool } from '@engine/gamepiece/pool';
import type { Alliance } from '@engine/coords';
import * as C from './constants';

/**
 * A BARGE NET: black knit cloth slung between two rim pipes in the shape the field CAD gives it (C.netSurface), open
 * above. The cloth is drawn by the game rather than from the CAD because it moves: it sags under every ALGAE in it.
 *
 * Collision: slabs along the trough a little below the drawn cloth, so a ball that has settled sits in a dent instead of
 * on a board. The dent is worked out from where the pool draws the ALGAE, so it is the same in a local match, a match
 * running in the worker and a multiplayer replica, and needs no replication of its own.
 */

/** How far the collision surface is below the unloaded cloth: the slack an ALGAE takes up [EST]. */
export const NET_SAG = 0.02;
/** Reach of a dent beyond the ball (m) [EST]. */
const DENT = 0.17;
const NX = 26, NY = 60;
/** Knit repeat (m): the manual's NET is a ¼ in mesh. */
const MESH = 0.0064;

let knit: THREE.DataTexture | null = null;
/** Cloth coverage of one mesh cell: cords along two edges, a hole between. Mipmaps average it to an even grey veil. */
function knitTexture(): THREE.DataTexture {
  if (knit) return knit;
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const cord = Math.min(Math.abs(x - n / 2), Math.abs(y - n / 2)) < n * 0.17;
    const k = (y * n + x) * 4;
    data[k] = data[k + 1] = data[k + 2] = 255;
    data[k + 3] = cord ? 235 : 20;
  }
  knit = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  knit.wrapS = knit.wrapT = THREE.RepeatWrapping;
  knit.magFilter = THREE.LinearFilter;
  knit.minFilter = THREE.LinearMipmapLinearFilter;
  knit.generateMipmaps = true;
  knit.anisotropy = 8;
  knit.needsUpdate = true;
  return knit;
}

/** Height of the cloth at (dx from the centre line, y) with `balls` (field frame centres) in the NET. */
export function sagUnder(dx: number, y: number, balls: readonly { dx: number; y: number; z: number }[]): number {
  const rest = C.netSurface(dx), reach = C.ALGAE_RADIUS + DENT;
  let z = rest;
  for (const b of balls) {
    if (Math.abs(dx - b.dx) > reach || Math.abs(y - b.y) > reach) continue;
    const d = Math.hypot(dx - b.dx, y - b.y);
    if (d > reach) continue;
    const press = C.netSurface(b.dx) - (b.z - C.ALGAE_RADIUS);
    // The cloth stays pinned at the rims and gives most in the middle.
    const give = 1 - (Math.abs(dx) / C.NET_RIM.x) ** 4;
    if (press > 0) z = Math.min(z, rest - press * give * Math.cos((d / (C.ALGAE_RADIUS + DENT)) * Math.PI / 2) ** 2);
    // Never through the ball.
    if (d < C.ALGAE_RADIUS * 0.8) z = Math.min(z, b.z - Math.sqrt(C.ALGAE_RADIUS ** 2 - d * d) - 0.003);
  }
  return z;
}

/** The cloth's colliders and its drawn surface. */
export function buildNet(b: FieldBuilder, a: Alliance, pool: GamePiecePool): THREE.Mesh {
  const c = C.netCenter(a);
  const cloth = { collide: 'pieces', visible: false, friction: 0.8, restitution: 0.05 } as const;
  const edges = [0, 0.1, 0.2, 0.3, 0.4, C.NET_RIM.x];
  const thick = 0.05;
  for (const side of [-1, 1]) for (let i = 1; i < edges.length; i++) {
    const x0 = edges[i - 1], x1 = edges[i], z0 = C.netSurface(x0) - NET_SAG, z1 = C.netSurface(x1) - NET_SAG;
    const slope = Math.atan2(z1 - z0, x1 - x0);
    // The slab's top face runs from (x0, z0) to (x1, z1).
    const mx = (x0 + x1) / 2 + Math.sin(slope) * thick / 2, mz = (z0 + z1) / 2 - Math.cos(slope) * thick / 2;
    b.box([c.x + side * mx, c.y, mz], [Math.hypot(x1 - x0, z1 - z0), C.NET_LENGTH, thick], { ...cloth, pitch: side * slope });
  }

  const w = C.NET_RIM.x, l = C.NET_LENGTH / 2;
  const geo = new THREE.BufferGeometry();
  const count = (NX + 1) * (NY + 1);
  const pos = new Float32Array(count * 3), uv = new Float32Array(count * 2), index: number[] = [];
  const local: [number, number][] = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const k = j * (NX + 1) + i, dx = -w + (2 * w * i) / NX, dy = -l + (2 * l * j) / NY;
    local.push([dx, dy]);
    uv[k * 2] = (dx * 1.2) / MESH; uv[k * 2 + 1] = dy / MESH;
    if (i < NX && j < NY) index.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1);
  }
  const position = new THREE.BufferAttribute(pos, 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', position);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  const shape = (balls: { dx: number; y: number; z: number }[]) => {
    local.forEach(([dx, dy], k) => {
      const p = b.frame.toWorld(c.x + dx, c.y + dy, sagUnder(dx, c.y + dy, balls));
      pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z;
    });
    position.needsUpdate = true;
    refreshNormals(geo);
  };
  shape([]);
  geo.computeBoundingBox();
  geo.boundingBox!.expandByScalar(0.15);
  geo.boundingSphere = geo.boundingBox!.getBoundingSphere(new THREE.Sphere());
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: 0x15171a, roughness: 0.95, metalness: 0, map: knitTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  mesh.name = `net-${a}`;
  mesh.receiveShadow = true;
  b.root.add(mesh);

  const m = new THREE.Matrix4();
  let last = '';
  mesh.onBeforeRender = () => {
    const balls: { dx: number; y: number; z: number }[] = [];
    for (let i = C.CORAL_COUNT; i < pool.count; i++) for (const drawn of pool.meshes) {
      drawn.getMatrixAt(i, m);
      if (m.elements[0] === 0 && m.elements[1] === 0 && m.elements[2] === 0) continue; // hidden here
      const p = b.frame.toField({ x: m.elements[12], y: m.elements[13], z: m.elements[14] });
      const dx = p.x - c.x;
      if (Math.abs(dx) < w && Math.abs(p.y - c.y) < l + 0.1 && p.z - C.ALGAE_RADIUS < C.netSurface(dx) + 0.01 && p.z > C.NET_HEIGHT) balls.push({ dx, y: p.y, z: p.z });
    }
    const key = balls.map((q) => `${q.dx.toFixed(3)},${q.y.toFixed(3)},${q.z.toFixed(3)}`).join(' ');
    if (key === last) return;
    last = key;
    shape(balls);
  };
  return mesh;
}
