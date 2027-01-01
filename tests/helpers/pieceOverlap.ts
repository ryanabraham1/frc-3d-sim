import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

/**
 * How deep drawn robot parts reach into a drawn game piece, against the triangles themselves (not bounding boxes).
 * `depth` (m) is how far the deepest point of a part lies under the piece's skin; `gap` is how far a part is from touching it.
 */
export type PieceShape = { kind: 'ball'; radius: number; /** A squeezed ball: its skin's distance from the centre toward `p` (never over `radius`). */ skin?: (p: THREE.Vector3) => number } | { kind: 'tube'; radius: number; half: number; /** Inner radius: parts inside the bore are fine, ones cutting the wall count by how far from the tube's end. */ bore?: number } | { kind: 'ring'; radius: number; tube: number };
export interface Reach { mesh: THREE.Mesh; depth: number; at: THREE.Vector3 }

const bvhs = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, MeshBVH>();
function bvhOf(g: THREE.BufferGeometry): MeshBVH {
  const key = g.getAttribute('position') as THREE.BufferAttribute;
  let b = bvhs.get(key);
  if (!b) {
    const copy = new THREE.BufferGeometry(); copy.setAttribute('position', key.clone()); if (g.index) copy.setIndex(g.index.clone());
    bvhs.set(key, b = new MeshBVH(copy));
  }
  return b;
}
const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };

/** Signed depth of a point (piece frame, tube / ring axis +Y / +Z) under the piece's skin. */
function under(s: PieceShape, p: THREE.Vector3): number {
  if (s.kind === 'ball') return s.skin && p.length() < s.radius ? s.skin(p) - p.length() : s.radius - p.length();
  if (s.kind === 'tube' && s.bore) { const r = Math.hypot(p.x, p.z); return r < s.bore + 0.0055 ? 0 : s.half - Math.abs(p.y); }
  if (s.kind === 'tube') return Math.min(s.radius - Math.hypot(p.x, p.z), s.half - Math.abs(p.y));
  return s.tube - Math.hypot(Math.hypot(p.x, p.y) - s.radius, p.z);
}
const extent = (s: PieceShape): THREE.Vector3 => s.kind === 'ball' ? new THREE.Vector3(s.radius, s.radius, s.radius)
  : s.kind === 'tube' ? new THREE.Vector3(s.radius, s.half, s.radius) : new THREE.Vector3(s.radius + s.tube, s.radius + s.tube, s.tube);

/** Meshes of `root` worth testing: real drawn parts, not game pieces, labels or helpers. */
export function drawnParts(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.heldGamePiece || m.userData.flowToken || m.geometry.getAttribute('position') === undefined) return;
    let skip = false;
    for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p.userData.heldGamePiece || p.userData.flowToken) skip = true;
    if (!skip) out.push(m);
  });
  return out;
}

const box = new THREE.Box3(), tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
function clip(poly: THREE.Vector3[], axis: 'x' | 'y' | 'z', lim: number): THREE.Vector3[] {
  for (const s of [1, -1]) {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = lim - s * a[axis], db = lim - s * b[axis];
      if (da >= 0) out.push(a);
      if (da * db < 0) out.push(a.clone().lerp(b, da / (da - db)));
    }
    poly = out;
    if (!poly.length) return poly;
  }
  return poly;
}

/** Every part reaching more than `min` under the skin of a piece drawn with `matrix` (world), deepest first. */
export function reaches(parts: THREE.Mesh[], matrix: THREE.Matrix4, shape: PieceShape, min = 0.002): Reach[] {
  const out: Reach[] = [], inv = matrix.clone().invert(), e = extent(shape), step = 0.005;
  const p = new THREE.Vector3(), best = new THREE.Vector3();
  for (const mesh of parts) {
    if (!shown(mesh)) continue;
    const mats: THREE.Matrix4[] = [];
    const inst = mesh as unknown as THREE.InstancedMesh;
    if (inst.isInstancedMesh) for (let i = 0; i < inst.count; i++) { const m = new THREE.Matrix4(); inst.getMatrixAt(i, m); mats.push(m.premultiply(mesh.matrixWorld)); }
    else mats.push(mesh.matrixWorld);
    let depth = 0;
    for (const m of mats) {
      const toPiece = inv.clone().multiply(m);
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (!box.copy(mesh.geometry.boundingBox!).applyMatrix4(toPiece).intersectsBox(new THREE.Box3(e.clone().negate(), e))) continue;
      const bounds = new THREE.Box3();
      bvhOf(mesh.geometry).shapecast({
        intersectsBounds: (b) => { bounds.copy(b).applyMatrix4(toPiece); return bounds.min.x < e.x && bounds.max.x > -e.x && bounds.min.y < e.y && bounds.max.y > -e.y && bounds.min.z < e.z && bounds.max.z > -e.z; },
        intersectsTriangle: (t) => {
          tri[0].copy(t.a).applyMatrix4(toPiece); tri[1].copy(t.b).applyMatrix4(toPiece); tri[2].copy(t.c).applyMatrix4(toPiece);
          if (shape.kind === 'ball' && !shape.skin) { new THREE.Triangle(...tri).closestPointToPoint(p.set(0, 0, 0), p); const d = under(shape, p); if (d > depth) { depth = d; best.copy(p); } return false; }
          const poly = clip(clip(clip(tri.map((v) => v.clone()), 'x', e.x), 'y', e.y), 'z', e.z);
          for (let i = 1; i + 1 < poly.length; i++) {
            const a = poly[0], b = poly[i], c = poly[i + 1], n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / step));
            for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
              p.copy(a).multiplyScalar(1 - (u + v) / n).addScaledVector(b, u / n).addScaledVector(c, v / n);
              const d = under(shape, p); if (d > depth) { depth = d; best.copy(p); }
            }
          }
          return false;
        },
      });
    }
    if (depth > min) out.push({ mesh, depth, at: best.clone().applyMatrix4(matrix) });
  }
  return out.sort((a, b) => b.depth - a.depth);
}

/** Distance from the piece's skin to the nearest of `parts` (0 = touching or inside). */
export function skinGap(parts: THREE.Mesh[], matrix: THREE.Matrix4, shape: PieceShape): number {
  const local = new THREE.Vector3(), inv = new THREE.Matrix4(), hit = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
  let gap = Infinity;
  const pts = shape.kind === 'ball' ? [new THREE.Vector3()] : shape.kind === 'tube' ? [-0.9, -0.45, 0, 0.45, 0.9].map((k) => new THREE.Vector3(0, k * (shape.half - shape.radius * 0.5), 0))
    : Array.from({ length: 24 }, (_, i) => new THREE.Vector3(Math.cos(i * Math.PI / 12) * shape.radius, Math.sin(i * Math.PI / 12) * shape.radius, 0));
  const r = shape.kind === 'ring' ? shape.tube : shape.radius;
  for (const mesh of parts) {
    if (!shown(mesh) || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) continue;
    inv.copy(mesh.matrixWorld).invert();
    const scale = mesh.matrixWorld.getMaxScaleOnAxis(); // quantized CAD meshes carry their size in the matrix
    for (const q of pts) if (bvhOf(mesh.geometry).closestPointToPoint(local.copy(q).applyMatrix4(matrix).applyMatrix4(inv), hit, 0, 3 / scale)) gap = Math.min(gap, hit.distance * scale - r);
  }
  return Math.max(0, gap);
}
