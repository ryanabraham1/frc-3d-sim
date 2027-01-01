import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import * as THREE from 'three';
import { poseKey, staticInstances } from '../render/mergeStatic';

/**
 * The robot's drawn geometry as collision shapes for the FUEL in its hopper: one triangle mesh per rigid group (the
 * chassis, and every part that moves on its own). Taken from the model's own parts BEFORE they are merged for drawing.
 */
export interface MechanismGroup {
  /** The moving node this group rides on, or null for the chassis. */
  node: THREE.Object3D | null;
  /** Vertices in the node's frame (its rotation and position only: any scale is baked in). */
  vertices: Float32Array;
  indices: Uint32Array;
  /** Largest distance of a vertex from the node's origin (m). */
  reach: number;
}

/** Detail finer than this can't be felt by a 15 cm foam ball: vertices closer together are welded (m). */
const WELD = 0.009;
/** Parts thinner than this in two directions (wires, bolts, decals) are left out (m). */
const FINE = 0.007;

/**
 * How far simplifying may move a surface (m). A CAD robot's parts come to 20 000+ triangles, and every ball in the hopper is
 * tested against all those near it in every step: that was half the time of a 2026 step, for detail far below what a
 * 15 cm foam ball can feel. Checked at 4 mm against the full meshes over 12-24 starts each: net bulge, BUMP crossings and first shots are alike.
 */
const SIMPLIFY = 0.004;
// `mechanismGroups` is called in the middle of a step, so the simplifier's WASM has to be there before this module is.
await MeshoptSimplifier.ready;

/** True for things a ball passes through or that the hopper cavity already handles (nets, FUEL itself, guides). */
function soft(o: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let q: THREE.Object3D | null = o; q && q !== root; q = q.parent) {
    if (q.userData.flowToken || q.userData.fuelNoContact || q.userData.keep || /net|fabric|mesh-roof|fuel-pile/i.test(q.name)) return true;
  }
  return false;
}

/** Bounded store for geometry worked out from a robot model: the same robot is built again for every match, bot and test. */
export class ModelCache<T> {
  private readonly map = new Map<string, T>();
  constructor(private readonly size = 24) {}
  get(key: string): T | undefined { return this.map.get(key); }
  set(key: string, value: T): void {
    if (this.map.size >= this.size) this.map.delete(this.map.keys().next().value!);
    this.map.set(key, value);
  }
}

/** What a model is made of: every node's type and geometry size, plus (`posed`) where each one is and whether it is shown. */
export function modelDigest(nodes: Iterable<THREE.Object3D>, posed: boolean): string {
  const out: (string | number)[] = [];
  for (const o of nodes) {
    const m = o as THREE.InstancedMesh, geo = m.isMesh ? m.geometry : null;
    out.push(geo ? `${o.type}${geo.getAttribute('position')?.count ?? 0}/${geo.index?.count ?? 0}/${m.isInstancedMesh ? m.count : 1}` : o.type);
    if (posed) out.push(poseKey(o));
  }
  return out.join(';');
}

/** `zone` (robot frame) is where FUEL can be; `skip` rejects points inside space that is already solid as a whole. */
export function mechanismGroups(visual: THREE.Object3D, dynamic: ReadonlySet<THREE.Object3D>, zone: THREE.Box3, skip: (p: THREE.Vector3) => boolean): MechanismGroup[] {
  if (visual.userData.fuelNoContact) return []; // a stand-in body: the hopper cavity holds the FUEL
  visual.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(visual.matrixWorld).invert();
  const build = new Map<THREE.Object3D | null, { frame: THREE.Matrix4; ids: Map<number, number>; v: number[]; idx: number[]; seen: Set<number> }>();
  const groupOf = (o: THREE.Object3D) => {
    let node: THREE.Object3D | null = o;
    while (node && node !== visual && !dynamic.has(node)) node = node.parent;
    if (node === visual) node = null;
    let g = build.get(node);
    if (!g) {
      const frame = new THREE.Matrix4();
      if (node) {
        const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
        new THREE.Matrix4().multiplyMatrices(inv, node.matrixWorld).decompose(p, q, s);
        frame.compose(p, q, new THREE.Vector3(1, 1, 1)).invert();
      }
      build.set(node, g = { frame, ids: new Map(), v: [], idx: [], seen: new Set() });
    }
    return g;
  };
  const rel = new THREE.Matrix4(), inst = new THREE.Matrix4(), box = new THREE.Box3(), size = new THREE.Vector3();
  const tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], mid = new THREE.Vector3(), tb = new THREE.Box3();
  visual.traverseVisible(o => { // hidden placeholders (generic parts a team model replaces) are not there to touch
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry.getAttribute('position') || soft(mesh, visual)) return;
    const im = mesh as THREE.InstancedMesh, many = !!im.isInstancedMesh;
    if (many && !staticInstances(im)) return;
    const geo = mesh.geometry, pos = geo.getAttribute('position'), index = geo.index;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const g = groupOf(mesh), count = index ? index.count : pos.count;
    for (let k = 0; k < (many ? im.count : 1); k++) {
      rel.multiplyMatrices(inv, mesh.matrixWorld);
      if (many) { im.getMatrixAt(k, inst); rel.multiply(inst); }
      box.copy(geo.boundingBox!).applyMatrix4(rel);
      if (!box.intersectsBox(zone)) continue;
      box.getSize(size);
      const dims = [size.x, size.y, size.z].sort((a, b) => a - b);
      if (dims[1] < FINE || dims[2] < 0.02) continue;
      for (let t = 0; t + 2 < count; t += 3) {
        for (let c = 0; c < 3; c++) tri[c].fromBufferAttribute(pos, index ? index.getX(t + c) : t + c).applyMatrix4(rel);
        tb.setFromPoints(tri);
        if (!tb.intersectsBox(zone)) continue;
        mid.copy(tri[0]).add(tri[1]).add(tri[2]).divideScalar(3);
        if (skip(mid)) continue;
        const ids: number[] = [];
        for (const p of tri) {
          p.applyMatrix4(g.frame);
          // Numbers, not strings: a CAD robot has ~10^5 of these.
          const key = ((Math.round(p.x / WELD) + 4096) * 8192 + Math.round(p.y / WELD) + 4096) * 8192 + Math.round(p.z / WELD) + 4096;
          let id = g.ids.get(key);
          if (id === undefined) { g.ids.set(key, id = g.v.length / 3); g.v.push(p.x, p.y, p.z); }
          ids.push(id);
        }
        if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) continue;
        const lo = Math.min(ids[0], ids[1], ids[2]), hi = Math.max(ids[0], ids[1], ids[2]);
        const key = (lo * 131072 + ids[0] + ids[1] + ids[2] - lo - hi) * 131072 + hi;
        if (g.seen.has(key)) continue; // the far side of a thin sheet, or a duplicate face
        g.seen.add(key);
        g.idx.push(ids[0], ids[1], ids[2]);
      }
    }
  });
  const out: MechanismGroup[] = [];
  for (const [node, g] of build) {
    if (!g.idx.length) continue;
    const vertices = new Float32Array(g.v);
    const [indices] = MeshoptSimplifier.simplify(new Uint32Array(g.idx), vertices, 3, 0, SIMPLIFY, ['ErrorAbsolute', 'Prune']);
    if (!indices.length) continue; // nothing in it is bigger than the tolerance
    let reach = 0;
    for (let i = 0; i < g.v.length; i += 3) reach = Math.max(reach, Math.hypot(g.v[i], g.v[i + 1], g.v[i + 2]));
    out.push({ node, vertices, indices, reach });
  }
  return out;
}
