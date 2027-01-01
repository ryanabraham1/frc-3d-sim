import * as THREE from 'three';

/**
 * Vertex work on plain arrays. A match's CAD robots have millions of corners: three's accessor and Vector3 for each one took
 * most of the time it took to build them. Every function here gives exactly the numbers three's own way does.
 */
type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

const UNITS = new Map<unknown, number>([[Uint32Array, 4294967295], [Uint16Array, 65535], [Uint8Array, 255], [Int32Array, 2147483647], [Int16Array, 32767], [Int8Array, 127]]);

/** An attribute's values as a new float array, `size` per vertex, with normalized integers written out as -1 to 1. */
export function values(a: Attribute, size = a.itemSize): Float32Array {
  const interleaved = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? a as THREE.InterleavedBufferAttribute : null;
  const from = a.array, n = a.count, stride = interleaved ? interleaved.data.stride : a.itemSize, at = interleaved?.offset ?? 0;
  if (!a.normalized && from instanceof Float32Array && stride === size) return from.slice(at, at + n * size);
  const out = new Float32Array(n * size), unit = a.normalized ? UNITS.get(from.constructor) ?? 1 : 1;
  for (let i = 0, j = at, k = 0; i < n; i++, j += stride) for (let c = 0; c < size; c++, k++) out[k] = a.normalized ? Math.max(from[j + c] / unit, -1) : from[j + c];
  return out;
}

/** Positions ready to read: the attribute's own array where it already is plain x, y, z floats. Don't write to it. */
export function points(a: Attribute): Float32Array {
  return !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !a.normalized && a.itemSize === 3 && a.array instanceof Float32Array ? a.array : values(a, 3);
}

/** `geometry.computeBoundingBox()` and `computeBoundingSphere()`. */
export function computeBounds(g: THREE.BufferGeometry): void {
  const position = g.getAttribute('position');
  if (!position?.count || Object.keys(g.morphAttributes).length) { g.computeBoundingBox(); g.computeBoundingSphere(); return; }
  const p = points(position), n = position.count * 3;
  let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
  for (let i = 0; i < n; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x < ax) ax = x; if (x > bx) bx = x;
    if (y < ay) ay = y; if (y > by) by = y;
    if (z < az) az = z; if (z > bz) bz = z;
  }
  const box = g.boundingBox ??= new THREE.Box3(), sphere = g.boundingSphere ??= new THREE.Sphere(), c = sphere.center;
  box.min.set(ax, ay, az); box.max.set(bx, by, bz);
  box.getCenter(c);
  let far = 0;
  for (let i = 0; i < n; i += 3) {
    const x = c.x - p[i], y = c.y - p[i + 1], z = c.z - p[i + 2], d = x * x + y * y + z * z;
    if (d > far) far = d;
  }
  sphere.radius = Math.sqrt(far);
}

/** The triangles `index` of a geometry with only the vertices they use, so its bounds are those of what is drawn. */
export function pickTriangles(from: THREE.BufferGeometry, index: readonly number[]): THREE.BufferGeometry {
  const total = from.getAttribute('position').count, renamed = new Int32Array(total).fill(-1), used = new Int32Array(total), to = new Uint32Array(index.length);
  let n = 0;
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    let k = renamed[v];
    if (k < 0) { renamed[v] = k = n; used[n++] = v; }
    to[i] = k;
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? to : Uint16Array.from(to), 1));
  for (const [name, a] of Object.entries(from.attributes) as [string, Attribute][]) {
    const size = a.itemSize, out = new Float32Array(n * size);
    const interleaved = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? a as THREE.InterleavedBufferAttribute : null;
    const src = a.array, stride = interleaved ? interleaved.data.stride : size, at = interleaved?.offset ?? 0, unit = a.normalized ? UNITS.get(src.constructor) ?? 1 : 1;
    for (let i = 0, k = 0; i < n; i++) for (let c = 0, j = at + used[i] * stride; c < size; c++) out[k++] = a.normalized ? Math.max(src[j + c] / unit, -1) : src[j + c];
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  computeBounds(g);
  return g;
}

/** A mesh's connected pieces (touching corners within 0.1 mm), with bounds in the frame `to` moves it into. */
export interface Pieces {
  /** The piece a vertex belongs to. */
  of(vertex: number): number;
  /** A piece's bounds (a fresh box). */
  box(piece: number): THREE.Box3;
}

/** Worked out once per CAD part: every robot of a model, and the copy its moving parts are found with, share the vertices. */
const known = new WeakMap<object, Map<string, { index: THREE.BufferAttribute | null; pieces: Pieces }>>();

export function connectedPieces(geometry: THREE.BufferGeometry, to: THREE.Matrix4): Pieces {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute, index = geometry.index, count = pos.count, n = index ? index.count : count;
  const key = `${pos.version}/${index?.version}/${to.elements.join()}`;
  let before = known.get(pos);
  if (!before) known.set(pos, before = new Map());
  const hit = before.get(key);
  if (hit && hit.index === index) return hit.pieces;
  const p = points(pos), e = to.elements, corner = index?.array, seen = new Map<number, number>();
  const id = new Int32Array(count), up = new Int32Array(count), lo = new Float64Array(count * 3), hi = new Float64Array(count * 3);
  let spots = 0;
  for (let i = 0, j = 0; i < count; i++, j += 3) {
    const a = p[j], b = p[j + 1], c = p[j + 2], w = 1 / (e[3] * a + e[7] * b + e[11] * c + e[15]);
    const x = (e[0] * a + e[4] * b + e[8] * c + e[12]) * w, y = (e[1] * a + e[5] * b + e[9] * c + e[13]) * w, z = (e[2] * a + e[6] * b + e[10] * c + e[14]) * w;
    // To 0.1 mm, as one number (good to +-6.5 m).
    const spot = ((Math.round(x * 1e4) + 65536) * 131072 + Math.round(y * 1e4) + 65536) * 131072 + Math.round(z * 1e4) + 65536;
    let k = seen.get(spot);
    if (k === undefined) {
      seen.set(spot, k = spots++);
      up[k] = k;
      const o = k * 3;
      lo[o] = hi[o] = x; lo[o + 1] = hi[o + 1] = y; lo[o + 2] = hi[o + 2] = z;
    }
    id[i] = k;
  }
  const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i + 2 < n; i += 3) for (let c = 1; c < 3; c++) {
    const a = find(id[corner ? corner[i] : i]), b = find(id[corner ? corner[i + c] : i + c]);
    if (a === b) continue;
    up[b] = a;
    for (let k = 0; k < 3; k++) {
      if (lo[b * 3 + k] < lo[a * 3 + k]) lo[a * 3 + k] = lo[b * 3 + k];
      if (hi[b * 3 + k] > hi[a * 3 + k]) hi[a * 3 + k] = hi[b * 3 + k];
    }
  }
  const pieces: Pieces = { of: (v) => find(id[v]), box: (r) => new THREE.Box3(new THREE.Vector3(lo[r * 3], lo[r * 3 + 1], lo[r * 3 + 2]), new THREE.Vector3(hi[r * 3], hi[r * 3 + 1], hi[r * 3 + 2])) };
  before.set(key, { index, pieces });
  return pieces;
}
