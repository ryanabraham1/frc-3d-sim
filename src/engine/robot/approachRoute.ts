import * as THREE from 'three';
import { MeshBVH, type HitPointInfo } from 'three-mesh-bvh';

/**
 * The way a stored FUEL takes to its feed lane: straight if nothing drawn is in between, else round it through the
 * hopper's open space (A* over a coarse grid against the robot's meshes). Visual only: it moves where a fed ball is drawn.
 */
const CELL = 0.035, MARGIN = 0.21, MAX_NODES = 1500;
/** Cost of a metre spent inside a part's clearance, so a ball that starts or ends against one still gets out. */
const BLOCKED = 12;
const SOFT = /fuel-pile|belt|\bnet\b|fabric|rotor|spindexer|index-wheel/i;

const trees = new WeakMap<THREE.BufferGeometry, MeshBVH>();
interface Part { geometry: THREE.BufferGeometry; to: THREE.Matrix4; from: THREE.Matrix4; box: THREE.Box3; scale: number }

/** Meshes near `region` (robot frame) that a ball may not pass into: not rollers, belts, nets or game pieces. */
function partsIn(visual: THREE.Object3D, region: THREE.Box3): Part[] {
  visual.updateMatrixWorld(true);
  const back = visual.matrixWorld.clone().invert(), out: Part[] = [];
  const walk = (o: THREE.Object3D) => {
    const u = o.userData, m = o as THREE.Mesh;
    if (!o.visible || u.spins || u.heldGamePiece || u.flowToken || u.fuelDrivenSurface || u.fuelNoContact || SOFT.test(o.name)) return;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && m.geometry.getAttribute('position')?.count) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const to = back.clone().multiply(m.matrixWorld), box = m.geometry.boundingBox!.clone().applyMatrix4(to), e = to.elements;
      const scale = Math.min(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      if (scale > 1e-6 && box.intersectsBox(region)) out.push({ geometry: m.geometry, to, from: to.clone().invert(), box, scale });
    }
    for (const c of o.children) walk(c);
  };
  walk(visual);
  return out;
}

const local = new THREE.Vector3(), hit: HitPointInfo = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
function treeOf(geometry: THREE.BufferGeometry): MeshBVH {
  let tree = trees.get(geometry);
  if (!tree) trees.set(geometry, tree = new MeshBVH(geometry, { indirect: true }));
  return tree;
}

/**
 * Prepare the parts a route inside `region` (robot frame) can pass. Sorting a CAD part's triangles takes up to 60 ms: done
 * for the first ball that came near it, that froze the match as the robot started to shoot.
 */
export function prepareRoutes(visual: THREE.Object3D, region: THREE.Box3, clear: number): void {
  for (const part of partsIn(visual, region.clone().expandByScalar(MARGIN + clear))) treeOf(part.geometry);
}

function blocked(parts: Part[], p: THREE.Vector3, clear: number): boolean {
  for (const part of parts) {
    if (part.box.distanceToPoint(p) >= clear) continue;
    if (treeOf(part.geometry).closestPointToPoint(local.copy(p).applyMatrix4(part.from), hit, 0, clear / part.scale) && hit.point.applyMatrix4(part.to).distanceTo(p) < clear) return true;
  }
  return false;
}

/** Whether the whole segment keeps `clear` from every part (its two ends are where they are, so they don't count). */
function open(parts: Part[], a: THREE.Vector3, b: THREE.Vector3, clear: number, p: THREE.Vector3): boolean {
  const n = Math.ceil(a.distanceTo(b) / (CELL * 0.7));
  for (let k = 1; k < n; k++) if (blocked(parts, p.lerpVectors(a, b, k / n), clear)) return false;
  return true;
}

/** Plans kept per model, by where the ball lay and the lane began (to 3 cm): a full field grabs many balls a second. */
const plans = new WeakMap<THREE.Object3D, Map<string, THREE.Vector3[]>>();

/** Waypoints from `from` to `to` (both in the robot frame, both included). */
export function approachRoute(visual: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, clear: number): THREE.Vector3[] {
  let kept = plans.get(visual);
  if (!kept) plans.set(visual, kept = new Map());
  const key = [...from.toArray(), ...to.toArray()].map((v) => Math.round(v / 0.03)).join();
  let way = kept.get(key);
  if (!way) {
    if (kept.size > 600) kept.clear();
    kept.set(key, way = plan(visual, from, to, clear));
  }
  return [from.clone(), ...way.slice(1, -1).map((p) => p.clone()), to.clone()];
}

function plan(visual: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, clear: number): THREE.Vector3[] {
  const region = new THREE.Box3().setFromPoints([from, to]).expandByScalar(MARGIN);
  const parts = partsIn(visual, region.clone().expandByScalar(clear)), p = new THREE.Vector3();
  if (open(parts, from, to, clear, p)) return [from.clone(), to.clone()];
  const size = region.getSize(new THREE.Vector3()), nx = Math.ceil(size.x / CELL) + 1, ny = Math.ceil(size.y / CELL) + 1, nz = Math.ceil(size.z / CELL) + 1;
  // The grid is anchored on `from`, so the first node is the ball itself.
  const base = from.clone().sub(region.min).divideScalar(CELL).round().multiplyScalar(-CELL).add(from);
  const id = (x: number, y: number, z: number) => x + nx * (y + ny * z);
  const at = (i: number, out: THREE.Vector3) => out.set(base.x + (i % nx) * CELL, base.y + (Math.floor(i / nx) % ny) * CELL, base.z + Math.floor(i / (nx * ny)) * CELL);
  const start = id(...from.clone().sub(base).divideScalar(CELL).round().toArray() as [number, number, number]);
  const cost = new Map([[start, 0]]), prev = new Map<number, number>(), solid = new Map<number, boolean>(), done = new Set<number>();
  const queue: [number, number][] = [[from.distanceTo(to), start]];
  let best = start, near = from.distanceTo(to);
  while (queue.length && done.size < MAX_NODES && near > CELL * 1.5) {
    let top = 0;
    for (let k = 1; k < queue.length; k++) if (queue[k][0] < queue[top][0]) top = k;
    const i = queue[top][1];
    queue[top] = queue[queue.length - 1]; queue.pop();
    if (done.has(i)) continue;
    done.add(i);
    const d = at(i, p).distanceTo(to);
    if (d < near) { near = d; best = i; }
    const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const a = x + dx, b = y + dy, c = z + dz;
      if ((!dx && !dy && !dz) || a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue;
      const j = id(a, b, c);
      if (done.has(j)) continue;
      let wall = solid.get(j);
      if (wall === undefined) solid.set(j, wall = blocked(parts, at(j, p), clear));
      const g = cost.get(i)! + CELL * Math.hypot(dx, dy, dz) * (wall ? BLOCKED : 1);
      if (g >= (cost.get(j) ?? Infinity)) continue;
      cost.set(j, g); prev.set(j, i);
      queue.push([g + at(j, p).distanceTo(to), j]);
    }
  }
  const cells: THREE.Vector3[] = [to.clone()];
  for (let i: number | undefined = best; i !== undefined && i !== start; i = prev.get(i)) cells.push(at(i, new THREE.Vector3()));
  cells.push(from.clone());
  cells.reverse();
  // Cut the grid's corners wherever the straight run is clear.
  const out = [cells[0]];
  for (let i = 0; i < cells.length - 1;) {
    let j = cells.length - 1;
    while (j > i + 1 && !open(parts, cells[i], cells[j], clear, p)) j--;
    out.push(cells[j]); i = j;
  }
  return out;
}
