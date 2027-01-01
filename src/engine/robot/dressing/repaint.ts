import * as THREE from 'three';
import { connectedPieces, pickTriangles } from '../../render/vertices';
import type { SignItem } from '../signs';

/**
 * Repaints parts of a merged CAD mesh at load time (the .glb files stay as exported). New meshes are added beside the old
 * one, under the same parent, so a part on a joint keeps moving with it. Needs no DOM. Call in the exported pose.
 */
type Swap = THREE.Material | 'hide' | undefined;
const nameOf = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material[0] : m.material).name;

/** Meshes under the CAD node `node` whose swatch name starts with `swatch` ('' = all). */
function targets(root: THREE.Object3D, node: string, swatch: string): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.getObjectByName(node)?.traverse((o) => { if (o instanceof THREE.Mesh && nameOf(o).startsWith(swatch)) out.push(o); });
  return out;
}

function regroup(mesh: THREE.Mesh, node: string, swapOf: (tri: number) => Swap): void {
  const pos = mesh.geometry.getAttribute('position'), idx = mesh.geometry.index, n = idx ? idx.count : pos.count, at = (i: number) => idx ? idx.getX(i) : i;
  const kept: number[] = [], lists = new Map<THREE.Material, number[]>();
  for (let i = 0; i < n; i += 3) {
    const s = swapOf(i); if (s === 'hide') continue;
    let list = kept; if (s) { list = lists.get(s) ?? []; lists.set(s, list); }
    list.push(at(i), at(i + 1), at(i + 2));
  }
  if (kept.length === n) return;
  const only = [...lists.keys()][0], whole = mesh.name === node; // a node with one swatch is the mesh itself: its parts hang under it
  if (lists.size === 1 && lists.get(only)!.length === n) { mesh.material = only; if (only.transparent) mesh.castShadow = false; return; }
  for (const [m, list] of lists) {
    const part = new THREE.Mesh(pickTriangles(mesh.geometry, list), m); part.name = `${mesh.name}-painted`;
    if (!whole) { part.position.copy(mesh.position); part.quaternion.copy(mesh.quaternion); part.scale.copy(mesh.scale); }
    part.castShadow = mesh.castShadow && !m.transparent; part.receiveShadow = mesh.receiveShadow; Object.assign(part.userData, mesh.userData);
    (whole ? mesh : mesh.parent!).add(part);
  }
  if (kept.length || whole) mesh.geometry = pickTriangles(mesh.geometry, kept); else mesh.visible = false;
}

/** Repaints whole connected pieces, chosen by their bounds and centre in the robot frame. */
export function repaint(root: THREE.Object3D, node: string, swatch: string, choose: (box: THREE.Box3, centre: THREE.Vector3) => Swap): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  for (const mesh of targets(root, node, swatch)) {
    const idx = mesh.geometry.index, at = (i: number) => idx ? idx.getX(i) : i;
    const pieces = connectedPieces(mesh.geometry, inv.clone().multiply(mesh.matrixWorld));
    const chosen = new Map<number, Swap>();
    regroup(mesh, node, (i) => {
      const r = pieces.of(at(i));
      if (!chosen.has(r)) { const box = pieces.box(r); chosen.set(r, choose(box, box.getCenter(new THREE.Vector3()))); }
      return chosen.get(r);
    });
  }
}

/** Repaints single triangles, chosen by their centroid in the robot frame (two-tone wheels). */
export function repaintFaces(root: THREE.Object3D, node: string, swatch: string, choose: (centroid: THREE.Vector3) => Swap): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), v = new THREE.Vector3(), c = new THREE.Vector3();
  for (const mesh of targets(root, node, swatch)) {
    const to = inv.clone().multiply(mesh.matrixWorld), pos = mesh.geometry.getAttribute('position'), idx = mesh.geometry.index;
    regroup(mesh, node, (i) => { c.set(0, 0, 0); for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(to)); return choose(c.divideScalar(3)); });
  }
}

/** A straight printed line from (x0, y0) to (x1, y1) on a sign, `w` metres wide. */
export function stroke(x0: number, y0: number, x1: number, y1: number, w: number, color?: string): SignItem {
  return { shape: 'bar', x: (x0 + x1) / 2, y: (y0 + y1) / 2, h: w, w: Math.hypot(x1 - x0, y1 - y0), angle: Math.atan2(y1 - y0, x1 - x0), color };
}
/** Lines of text, one under the other, `step` metres apart, first line centred on (x, y). */
export function lines(text: string[], x: number, y: number, h: number, w: number, o: Partial<SignItem> = {}, step = h * 1.35): SignItem[] {
  return text.map((t, i) => ({ t, x, y: y - i * step, h, w, ...o }));
}

/** A copy of the first connected piece that `choose` accepts, moved by `place` (robot frame; a mirror keeps its faces outward). */
export function copyPiece(root: THREE.Object3D, node: string, swatch: string, choose: (box: THREE.Box3, centre: THREE.Vector3) => boolean, place: THREE.Matrix4, material?: THREE.Material): THREE.Mesh | undefined {
  root.updateMatrixWorld(true);
  const probe = new THREE.Material(), inv = root.matrixWorld.clone().invert();
  for (const mesh of targets(root, node, swatch)) {
    const to = inv.clone().multiply(mesh.matrixWorld), holder = new THREE.Group(), twin = new THREE.Mesh(mesh.geometry, mesh.material);
    twin.name = mesh.name; twin.applyMatrix4(to); holder.name = node; holder.add(twin);
    const scratch = new THREE.Group(); scratch.add(holder);
    repaint(scratch, node, swatch, (b, c) => choose(b, c) ? probe : undefined);
    const part = holder.children.find((o) => (o as THREE.Mesh).material === probe) as THREE.Mesh | undefined;
    if (!part) continue;
    const m = place.clone().multiply(to), g = part.geometry.clone().applyMatrix4(m), ix = g.index!;
    if (m.determinant() < 0 !== mesh.matrixWorld.determinant() < 0) for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); }
    const out = new THREE.Mesh(g, material ?? mesh.material); out.name = `${node}-copy`; out.castShadow = mesh.castShadow; out.receiveShadow = mesh.receiveShadow;
    root.add(out);
    return out;
  }
  return undefined;
}
