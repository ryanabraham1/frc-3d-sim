import * as THREE from 'three';
import { mat } from '../models';
import { sign, type SignAt, type SignItem } from '../signs';
import { meshes } from './trim';

/** Helpers for dressing the 2025 CAD robots at load time. Call them in the exported pose, before the parts are mounted on joints. */

/** Builds drawn parts in the robot frame (exported pose), then hands them to a CAD node so they ride whatever that node is mounted on. */
export function onto(root: THREE.Object3D, node: string | THREE.Object3D | undefined, build: (g: THREE.Group) => void): THREE.Group {
  const g = new THREE.Group(); g.name = 'dressing'; root.add(g); build(g);
  const to = typeof node === 'string' ? root.getObjectByName(node) : node;
  if (to && to !== root) { root.updateMatrixWorld(true); to.attach(g); }
  return g;
}

/** The swatch a mesh had in the export (the loader darkens every colour once more). */
export function swatch(mesh: THREE.Mesh): number {
  return ((Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial).color.clone().convertLinearToSRGB().getHex();
}
const near = (a: number, b: number) => [16, 8, 0].every((s) => Math.abs((a >> s & 255) - (b >> s & 255)) <= 3);

/** Gives every mesh under `node` whose exported swatch is listed a new finish. Returns the meshes it changed. */
export function refinish(root: THREE.Object3D, node: string | undefined, table: [swatch: number, m: THREE.Material][]): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  for (const o of meshes(node ? root.getObjectByName(node) : root)) {
    const c = swatch(o), hit = table.find(([s]) => near(s, c));
    if (hit) { o.material = hit[1]; if (hit[1].transparent) o.castShadow = false; out.push(o); }
  }
  return out;
}

/** Clear polycarbonate. */
export const polycarb = (opacity = .22, color = 0xdfe8ec) => mat(color, { metal: 0, rough: .14, opacity });

/** US flag sticker; `canton` = which side of the reader carries the stars. */
export function flag(parent: THREE.Object3D, w: number, at: SignAt, canton: 'left' | 'right'): THREE.Mesh {
  const h = w * .62, s = h / 13, side = canton === 'left' ? -1 : 1, cw = w * .42, ch = s * 7, items: SignItem[] = [];
  for (let i = 0; i < 13; i += 2) items.push({ shape: 'bar', x: 0, y: h / 2 - (i + .5) * s, h: s, w, color: '#b22334' });
  items.push({ shape: 'bar', x: side * (w - cw) / 2, y: (h - ch) / 2, h: ch, w: cw, color: '#2f3a78' });
  for (let r = 0; r < 5; r++) for (let q = 0; q < 6; q++) items.push({ shape: 'oval', x: side * (w - cw) / 2 + (q - 2.5) * cw / 6.4, y: (h - ch) / 2 + (r - 2) * ch / 5.4, h: s * .5, w: s * .5, color: '#ffffff' });
  return sign(parent, w, h, at, items, { background: '#f3f3f1', name: 'flag' });
}
