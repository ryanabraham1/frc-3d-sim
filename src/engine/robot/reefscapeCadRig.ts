import * as THREE from 'three';
import type { ModelKit, PlaceAnim, RobotAnimState } from './models';

/** Small helpers shared by the per-robot REEFSCAPE CAD rigs (taiyaki, wisp, singularity, relay, redundancy). */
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

/** The triangles `index` of a geometry with only the vertices they use, so its bounds are those of what is drawn. */
function pick(from: THREE.BufferGeometry, index: number[]): THREE.BufferGeometry {
  const used = new Map<number, number>(), to = index.map((i) => { let n = used.get(i); if (n === undefined) used.set(i, n = used.size); return n; });
  const g = new THREE.BufferGeometry(); g.setIndex(to);
  for (const [name, a] of Object.entries(from.attributes)) {
    const size = a.itemSize, out = new Float32Array(used.size * size);
    for (const [i, n] of used) for (let c = 0; c < size; c++) out[n * size + c] = a.getComponent(i, c); // denormalised by three
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

/**
 * Moves the triangles of a merged CAD node whose centroid (robot-local, exported pose) passes `take` into a new group, so
 * a part the export merged with its base can turn on its own. Call it before the node is re-parented.
 */
export function splitPart(root: THREE.Object3D, name: string, take: (p: THREE.Vector3) => boolean): THREE.Group {
  const out = new THREE.Group(); out.name = `${name}-moving`; root.add(out); root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = []; root.getObjectByName(name)?.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const toRoot = root.matrixWorld.clone().invert(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position'), idx = m.geometry.index, n = idx ? idx.count : pos.count, at = (i: number) => idx ? idx.getX(i) : i;
    const to = toRoot.clone().multiply(m.matrixWorld), moved: number[] = [], kept: number[] = [];
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(pos, at(i)); b.fromBufferAttribute(pos, at(i + 1)); c.fromBufferAttribute(pos, at(i + 2));
      (take(a.add(b).add(c).divideScalar(3).applyMatrix4(to)) ? moved : kept).push(at(i), at(i + 1), at(i + 2));
    }
    if (!moved.length) continue;
    const part = new THREE.Mesh(pick(m.geometry, moved), m.material); part.name = `${m.name}-moving`; part.castShadow = m.castShadow; part.receiveShadow = m.receiveShadow;
    part.applyMatrix4(to); out.add(part);
    m.geometry = pick(m.geometry, kept);
  }
  return out;
}
