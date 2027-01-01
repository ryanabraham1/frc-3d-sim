import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { HeadlessSim } from '../../src/engine/testing/headless';
import * as C from '../../src/seasons/2025-reefscape/constants';
import { reefscape2025 as season } from '../../src/seasons/2025-reefscape';
import { playHoldStates } from './holdStates';
import { drawnParts } from './pieceOverlap';

/**
 * How deep a point (distance `r` out along a face's normal from the REEF's centre, `t` along the face, height `z`) lies in the
 * solid REEF: base, trough lip, trough floor, deck and the face's pipes.
 */
export function reefDepth(r: number, t: number, z: number): number {
  const T = C.TROUGH, lip = C.LEVEL_HEIGHTS[1];
  let d = 0;
  if (r < T.lipOuter) {
    const top = r > T.lipInner ? lip : r > T.inner ? T.low + (T.high - T.low) * (T.lipInner - r) / (T.lipInner - T.inner) : T.deck;
    if (z < top) d = Math.min(T.lipOuter - r, top - z);
  }
  for (const s of [-1, 1]) {
    const pipe = (ar: number, az: number, br: number, bz: number) => {
      const dr = br - ar, dz = bz - az, k = THREE.MathUtils.clamp(((r - ar) * dr + (z - az) * dz) / (dr * dr + dz * dz), 0, 1);
      d = Math.max(d, C.BRANCH_RADIUS - Math.hypot(r - ar - dr * k, z - az - dz * k, t - s * 0.1651));
    };
    pipe(C.STEM_RADIUS, 0.42, C.STEM_RADIUS, 1.4);
    for (const level of [2, 3, 4]) { const { tip, base } = C.branchSegment('blue', 0, 1, level), c = C.reefCenter('blue'); pipe(base.x - c.x, base.z, tip.x - c.x, tip.z); if (level === 4) pipe(C.STEM_RADIUS, 1.4, base.x - c.x, base.z); }
  }
  return d;
}

const parts = new WeakMap<THREE.Object3D, { mesh: THREE.Mesh; points: Float32Array; box: THREE.Box3 }[]>();
/** Surface points of a mesh, no further apart than about `step`. */
function surface(m: THREE.Mesh, step: number): Float32Array {
  const pos = m.geometry.getAttribute('position'), idx = m.geometry.index, n = idx ? idx.count : pos.count, out: number[] = [], seen = new Set<number>();
  const s = step / m.matrixWorld.getMaxScaleOnAxis(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  const add = (q: THREE.Vector3) => { const k = Math.round(q.x / s * 2) * 73856093 ^ Math.round(q.y / s * 2) * 19349663 ^ Math.round(q.z / s * 2) * 83492791; if (!seen.has(k)) { seen.add(k); out.push(q.x, q.y, q.z); } };
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, idx ? idx.getX(i) : i); b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1); c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2);
    const k = Math.min(60, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / s)));
    for (let u = 0; u <= k; u++) for (let v = 0; u + v <= k; v++) add(p.copy(a).multiplyScalar(1 - (u + v) / k).addScaledVector(b, u / k).addScaledVector(c, v / k));
  }
  return new Float32Array(out);
}

/** Deepest drawn part of the sim's robot in the blue REEF right now. */
export function reefReach(sim: HeadlessSim, step = 0.008): { depth: number; by: string; r: number; t: number; z: number } {
  const v = sim.robot.visual; v.updateMatrixWorld(true);
  let ps = parts.get(v);
  if (!ps) parts.set(v, ps = drawnParts(v).filter((m) => m.name !== 'contact-shadow' && !(m as unknown as THREE.InstancedMesh).isInstancedMesh).map((mesh) => { mesh.geometry.computeBoundingBox(); return { mesh, points: surface(mesh, step), box: mesh.geometry.boundingBox!.clone() }; }));
  const c = C.reefCenter('blue'), w = sim.frame.toWorld(c.x, c.y, 0), face = C.nearestFace('blue', sim.robot.pose) * Math.PI / 3, cos = Math.cos(face), sin = Math.sin(face);
  const best = { depth: 0, by: '', r: 0, t: 0, z: 0 }, p = new THREE.Vector3(), box = new THREE.Box3(), near = new THREE.Box3(new THREE.Vector3(w.x - 0.96, 0, w.z - 0.96), new THREE.Vector3(w.x + 0.96, 1.9, w.z + 0.96));
  for (const { mesh, points, box: local } of ps) {
    let on = true; for (let o: THREE.Object3D | null = mesh; o; o = o.parent) if (!o.visible) on = false;
    if (!on || !box.copy(local).applyMatrix4(mesh.matrixWorld).intersectsBox(near)) continue;
    for (let i = 0; i < points.length; i += 3) {
      p.set(points[i]!, points[i + 1]!, points[i + 2]!).applyMatrix4(mesh.matrixWorld);
      const x = p.x - w.x, y = -(p.z - w.z), r = x * cos + y * sin, t = y * cos - x * sin;
      if (r > 0.85 || r < 0) continue;
      const d = reefDepth(r, t, p.y); if (d > best.depth) { let name = ''; for (let o: THREE.Object3D | null = mesh; o && o !== v; o = o.parent) name = `${o.name || o.type}/${name}`; Object.assign(best, { depth: d, by: name, r, t, z: p.y }); }
    }
  }
  return best;
}

/** Plays a team robot through hold states and keeps its deepest reach into the REEF per state; `problems` are the states it couldn't finish. */
export function measureReef(id: string, states: readonly string[]): { report: Record<string, ReturnType<typeof reefReach>>; problems: string[] } {
  const report: Record<string, ReturnType<typeof reefReach>> = {}, problems: string[] = [];
  let n = 0;
  playHoldStates(RAPIER, season.teamRobots!.find((t) => t.id === id)!.config, states, (sim, tag) => {
    if (n++ % 4) return;
    const r = reefReach(sim); if (r.depth > (report[tag]?.depth ?? 0)) report[tag] = r;
  }, () => undefined, (s) => { if (s.startsWith('!!')) problems.push(s); }, false);
  return { report, problems };
}
