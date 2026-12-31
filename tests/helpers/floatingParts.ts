import * as THREE from 'three';
import type { Robot } from '../../src/engine/robot/robot';
import { MODEL_PROBES, probeState } from '../../src/engine/robot/modelProbe';
import type { RobotModel } from '../../src/engine/robot/models';

const CELL = 0.02;
const size = (m: THREE.Mesh) => Math.max(...m.getWorldScale(new THREE.Vector3()).toArray());
/** Points on a mesh's surface no further than a cell apart, in its own frame. */
function surface(m: THREE.Mesh): Float32Array {
  const p = m.geometry.getAttribute('position'), index = m.geometry.index, count = index ? index.count : p.count, out: number[] = [], seen = new Set<string>();
  const sc = m.getWorldScale(new THREE.Vector3()), k = Math.max(sc.x, sc.y, sc.z), h = CELL * .5 / k, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3();
  const at = (i: number) => index ? index.getX(i) : i;
  for (let i = 0; i + 2 < count; i += 3) {
    a.fromBufferAttribute(p, at(i)); b.fromBufferAttribute(p, at(i + 1)); c.fromBufferAttribute(p, at(i + 2));
    const steps = Math.min(200, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) * k / (CELL * .7))));
    for (let u = 0; u <= steps; u++) for (let w = 0; w <= steps - u; w++) {
      q.copy(a).multiplyScalar(1 - (u + w) / steps).addScaledVector(b, u / steps).addScaledVector(c, w / steps);
      const key = `${Math.round(q.x / h)},${Math.round(q.y / h)},${Math.round(q.z / h)}`; if (!seen.has(key)) { seen.add(key); out.push(q.x, q.y, q.z); }
    }
  }
  return new Float32Array(out);
}

/**
 * Parts of a drawn robot that hang in the air, 2-4 cm or more from everything else, in any probe pose with REEFSCAPE
 * placement. Smaller than `min` cells (2 cm) is left out, and so is the signal light (`lightAt`).
 */
export function floatingParts(robot: Robot, min = 8): string[] {
  const model = (robot as unknown as { model: RobotModel }).model, light = new THREE.Vector3(...(model.lightAt ?? [0, -9, 0]));
  robot.syncVisual(0.05); robot.visual.updateMatrixWorld(true);
  const list: { mesh: THREE.Mesh; points: Float32Array; scale: number }[] = [], found = new Map<string, string>(), v = new THREE.Vector3(), each = new THREE.Matrix4(); let time = 0;
  robot.visual.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh && mesh.geometry.getAttribute('position')?.count) list.push({ mesh, points: surface(mesh), scale: size(mesh) }); });
  // A part that stretches (a reeled climb tube) is sampled again, or the points would open up into gaps.
  const pointsOf = (e: (typeof list)[number]) => { const s = size(e.mesh); if (s > e.scale * 1.3) { e.points = surface(e.mesh); e.scale = s; } return e.points; };
  const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
  MODEL_PROBES.forEach((probe, pose) => {
    if (probe.amp !== undefined) return;
    for (let i = 0; i < 25; i++) model.update(probeState(probe, 0.8, time += 0.1));
    robot.visual.updateMatrixWorld(true);
    const inv = robot.visual.matrixWorld.clone().invert(), cells = new Map<number, number>(), up: number[] = [], who: THREE.Mesh[] = [], at: THREE.Vector3[] = [];
    for (const part of list) {
      const { mesh } = part; if (!shown(mesh)) continue;
      const points = pointsOf(part);
      const inst = (mesh as THREE.InstancedMesh).isInstancedMesh ? mesh as THREE.InstancedMesh : null;
      for (let n = 0; n < (inst ? inst.count : 1); n++) {
      const to = inv.clone().multiply(mesh.matrixWorld);
      if (inst) { inst.getMatrixAt(n, each); if (Math.abs(each.determinant()) < 1e-12) continue; to.multiply(each); }
      for (let i = 0; i < points.length; i += 3) {
        v.set(points[i], points[i + 1], points[i + 2]).applyMatrix4(to);
        const key = ((Math.floor(v.x / CELL) + 512) * 1024 + Math.floor(v.y / CELL) + 512) * 1024 + Math.floor(v.z / CELL) + 512;
        if (!cells.has(key)) { cells.set(key, up.length); up.push(up.length); who.push(mesh); at.push(v.clone()); }
      }
      }
    }
    const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (const [key, i] of cells) for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const j = cells.get(key + (x * 1024 + y) * 1024 + z); if (j !== undefined) { const a = find(i), b = find(j); if (a !== b) up[a] = b; }
    }
    const groups = new Map<number, number[]>(); up.forEach((_, i) => { const r = find(i); const g = groups.get(r); if (g) g.push(i); else groups.set(r, [i]); });
    for (const g of [...groups.values()].sort((a, b) => b.length - a.length).slice(1)) {
      const mid = g.reduce((s, i) => s.add(at[i]), new THREE.Vector3()).divideScalar(g.length);
      if (g.length < min || mid.distanceTo(light) < 0.1) continue;
      const m = who[g[0]], name = m.name || m.geometry.type, box = new THREE.Box3().setFromPoints(g.map((i) => at[i])).getSize(v), key = `${name} ${m.uuid}`;
      const chain: string[] = []; for (let p = m.parent; p && p !== robot.visual; p = p.parent) if (p.name) chain.push(p.name);
      if (!found.has(key)) found.set(key, `${name}${chain.length ? ` < ${chain.join(' < ')}` : ''} at ${mid.toArray().map((x) => x.toFixed(2))}, size ${box.toArray().map((x) => x.toFixed(2))}, in pose ${pose}`);
    }
  });
  return [...found.values()];
}

/** How far the signal light's base is from the nearest part of the robot (m), switched off and as built. */
export function signalLightGap(robot: Robot): number {
  robot.syncVisual(0.05); robot.visual.updateMatrixWorld(true);
  const light = (robot as unknown as { statusLight: THREE.Mesh }).statusLight, base = light.localToWorld(new THREE.Vector3(0, -0.03, 0)), v = new THREE.Vector3(); let gap = Infinity;
  const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
  robot.visual.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || mesh === light || mesh.parent === light || !mesh.geometry.getAttribute('position')?.count || !shown(mesh)) return;
    const box = new THREE.Box3().setFromObject(mesh); if (box.distanceToPoint(base) >= gap) return;
    const points = surface(mesh); for (let i = 0; i < points.length; i += 3) gap = Math.min(gap, v.set(points[i], points[i + 1], points[i + 2]).applyMatrix4(mesh.matrixWorld).distanceTo(base));
  });
  return gap;
}
