import * as THREE from 'three';
import { connectedPieces, pickTriangles, points } from '../render/vertices';
import type { ModelKit, PlaceAnim, RobotAnimState } from './models';

/** Small helpers shared by the per-robot REEFSCAPE CAD rigs (taiyaki, wisp, singularity, relay, redundancy). */
export type V2 = [number, number];
export type V3 = [number, number, number];

/** Reparent a named CAD group under a new pivot at a measured joint, preserving its exported pose. */
export function mount(root: THREE.Object3D, name: string, at: V3, parent: THREE.Object3D = root): THREE.Group {
  const g = new THREE.Group(); g.name = `cad-${name}-pivot`; g.position.fromArray(at);
  root.add(g); root.updateMatrixWorld(true);
  const part = root.getObjectByName(name);
  if (part) g.attach(part);
  if (parent !== root) parent.attach(g);
  return g;
}

/** An empty marker placed at a robot-local point and carried by `parent`. */
export function anchor(root: THREE.Object3D, parent: THREE.Object3D, at: V3): THREE.Object3D {
  const a = new THREE.Object3D(); a.position.fromArray(at); root.add(a); root.updateMatrixWorld(true); parent.attach(a); return a;
}

/** Robot-local position of an object (for piece-flow paths). */
export function point(k: ModelKit, o: THREE.Object3D): THREE.Vector3 {
  k.visual.updateMatrixWorld(true); return k.visual.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
}

export const ease = (a: number, b: number, dt: number, rate = 9) => dt > 0 ? a + (b - a) * (1 - Math.exp(-rate * dt)) : b;
export const placeOf = (s: RobotAnimState): PlaceAnim => s.place ?? { height: .45, forward: .3, level: 1 };
export const parked = (p: PlaceAnim) => p.height <= .46 && !p.handoff;

/**
 * A four-bar intake in its own plane (out from the robot, up), pivots measured in the deployed CAD pose: upper link A–P,
 * lower link B–Q (below P), head on P–Q. For the upper link raised by `t`: the turn of the other two and where P goes.
 */
export function fourBar(A: V2, B: V2, P: V2, Q: V2): (t: number) => { lower: number; head: number; p: V2 } {
  const len = (a: V2, b: V2) => Math.hypot(b[0] - a[0], b[1] - a[1]), ang = (a: V2, b: V2) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const l = len(B, Q), h = len(P, Q), r = len(A, P);
  return (t) => {
    const u = ang(A, P) + t, p: V2 = [A[0] + r * Math.cos(u), A[1] + r * Math.sin(u)], d = len(B, p);
    const b = ang(B, p) - Math.acos(THREE.MathUtils.clamp((l * l + d * d - h * h) / (2 * l * d), -1, 1)), q: V2 = [B[0] + l * Math.cos(b), B[1] + l * Math.sin(b)];
    return { lower: b - ang(B, Q), head: ang(p, q) - ang(P, Q), p };
  };
}

/**
 * Sorts the connected pieces of a merged CAD node into new groups (robot-local, exported pose), so the links of a mechanism
 * the export merged can each turn on their own. `pick` names a piece's group from its bounds and colour; undefined = it stays.
 */
export function splitPieces(root: THREE.Object3D, name: string, sort: (box: THREE.Box3, center: THREE.Vector3, color: number) => string | undefined): Record<string, THREE.Group> {
  const out: Record<string, THREE.Group> = {}; root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = []; root.getObjectByName(name)?.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const toRoot = root.matrixWorld.clone().invert();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position'), idx = m.geometry.index, n = idx ? idx.count : pos.count;
    const to = toRoot.clone().multiply(m.matrixWorld), pieces = connectedPieces(m.geometry, to), at = (i: number) => idx ? idx.getX(i) : i;
    const color = ((Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial).color?.getHex() ?? 0;
    const group = new Map<number, string>(), lists: Record<string, number[]> = {}, kept: number[] = [];
    for (let i = 0; i < n; i += 3) {
      const r = pieces.of(at(i)); let g = group.get(r);
      if (g === undefined) { const box = pieces.box(r); group.set(r, g = sort(box, box.getCenter(new THREE.Vector3()), color) ?? ''); }
      (g ? lists[g] ??= [] : kept).push(at(i), at(i + 1), at(i + 2));
    }
    for (const [g, list] of Object.entries(lists)) {
      if (!out[g]) { out[g] = new THREE.Group(); out[g].name = `${name}-${g}`; root.add(out[g]); }
      const part = new THREE.Mesh(pickTriangles(m.geometry, list), m.material); part.name = `${m.name}-${g}`; part.castShadow = m.castShadow; part.receiveShadow = m.receiveShadow;
      part.applyMatrix4(to); out[g].add(part);
    }
    if (kept.length < n) m.geometry = pickTriangles(m.geometry, kept);
  }
  return out;
}

/**
 * Moves the triangles of a merged CAD node whose centroid (robot-local, exported pose) passes `take` into a new group, so
 * a part the export merged with its base can turn on its own. Call it before the node is re-parented.
 */
export function splitPart(root: THREE.Object3D, name: string, take: (p: THREE.Vector3) => boolean): THREE.Group {
  const out = new THREE.Group(); out.name = `${name}-moving`; root.add(out); root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = []; root.getObjectByName(name)?.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const toRoot = root.matrixWorld.clone().invert(), mid = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position'), idx = m.geometry.index, n = idx ? idx.count : pos.count, at = (i: number) => idx ? idx.getX(i) : i;
    const to = toRoot.clone().multiply(m.matrixWorld), moved: number[] = [], kept: number[] = [], p = points(pos);
    for (let i = 0; i < n; i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2), j = a * 3, k = b * 3, l = c * 3;
      mid.set(p[j] + p[k] + p[l], p[j + 1] + p[k + 1] + p[l + 1], p[j + 2] + p[k + 2] + p[l + 2]).divideScalar(3).applyMatrix4(to);
      (take(mid) ? moved : kept).push(a, b, c);
    }
    if (!moved.length) continue;
    const part = new THREE.Mesh(pickTriangles(m.geometry, moved), m.material); part.name = `${m.name}-moving`; part.castShadow = m.castShadow; part.receiveShadow = m.receiveShadow;
    part.applyMatrix4(to); out.add(part);
    m.geometry = pickTriangles(m.geometry, kept);
  }
  return out;
}
