import * as THREE from 'three';
import { box } from '../models';
import { rivets, type P3 } from '../../../seasons/2026-rebuilt/photoParts';

/** Trim shared by the CAD robots' dressing files: repainting imported meshes, screwed edge strips and tape edging. */

/** Every mesh under `node` (or `node` itself). */
export function meshes(node: THREE.Object3D | undefined): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  node?.traverse((o) => { if (o instanceof THREE.Mesh) out.push(o); });
  return out;
}

/** Gives an imported mesh its own material (the export's swatch is shared with other parts). */
export function paint(mesh: THREE.Object3D | undefined, m: THREE.Material): void {
  for (const o of meshes(mesh)) { o.material = m; if (m.transparent) o.castShadow = false; }
}

/** `n` + 1 evenly spaced points from a to b, inset from both ends. */
export function spaced(a: P3, b: P3, pitch: number, inset = 0): P3[] {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length(), n = Math.max(1, Math.round((len - 2 * inset) / pitch)); d.normalize();
  return Array.from({ length: n + 1 }, (_, i) => A.clone().addScaledVector(d, inset + (len - 2 * inset) * i / n).toArray() as P3);
}

/** Flat strip `w` wide and `t` thick from a to b, lying on the face with outward normal `n`; screwed down every `pitch` metres. */
export function strip(parent: THREE.Object3D, a: P3, b: P3, n: P3, w: number, m: THREE.Material, o: { t?: number; screw?: THREE.Material; pitch?: number; inset?: number; r?: number } = {}): THREE.Mesh {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), N = new THREE.Vector3(...n).normalize(), along = B.clone().sub(A), len = along.length(), t = o.t ?? .002; along.normalize();
  const mesh = box(parent, w, len, t, m);
  mesh.position.copy(A).add(B).multiplyScalar(.5).addScaledVector(N, t / 2);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along.clone().cross(N), along, N));
  mesh.userData.fuelNoContact = true;
  if (o.screw) screws(parent, spaced(a, b, o.pitch ?? .05, o.inset ?? .015), n, o.screw, o.r ?? .0055, t);
  return mesh;
}

/** Button heads standing on a face with outward normal `n` (one draw call). */
export function screws(parent: THREE.Object3D, pts: P3[], n: P3, m: THREE.Material, r = .0055, off = 0): void {
  const g = new THREE.Group(), N = new THREE.Vector3(...n).normalize(), inv = new THREE.Quaternion();
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), N); inv.copy(g.quaternion).invert(); parent.add(g);
  rivets(g, pts.map((p) => new THREE.Vector3(...p).addScaledVector(N, off + .002).applyQuaternion(inv).toArray() as P3), 'z', m, r, .0045);
  g.traverse((o) => { o.userData.fuelNoContact = true; });
}
