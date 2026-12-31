import * as THREE from 'three';
import { mat } from './models';
import { splitPieces } from './reefscapeCadRig';
import { sign, type SignItem } from './signs';
import type { P2, P3 } from '../../seasons/2026-rebuilt/photoParts';

/** Finishing touches the 2024 CAD robots share: repainting loose pieces of a merged node, lettered boards, hoses. */

type Pick = (box: THREE.Box3, center: THREE.Vector3) => string | undefined;

/**
 * Repaints (or, with `null`, drops) loose pieces of CAD node `name`, picked by where they sit in the exported pose. The
 * pieces stay under their node, so they keep moving with it. Call it before the node is hung on a joint.
 */
export function repaint(root: THREE.Group, name: string, pick: Pick, paint: Record<string, THREE.Material | null>): void {
  const node = root.getObjectByName(name), parts = splitPieces(root, name, pick);
  for (const [key, group] of Object.entries(parts)) {
    const m = paint[key];
    if (m === null) { root.remove(group); group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); continue; }
    if (m) group.traverse((o) => { if (o instanceof THREE.Mesh) o.material = m; });
    node?.attach(group);
  }
}

/** Centre within `d` of (x, y), whatever its place across the robot. */
export const near = (c: THREE.Vector3, x: number, y: number, d = .012): boolean => Math.hypot(c.x - x, c.y - y) < d;
export const wide = (b: THREE.Box3, w: number): boolean => b.max.z - b.min.z > w;

/** Clear or smoked polycarbonate. */
export function poly(color = 0xcfdbe2, opacity = .24): THREE.MeshStandardMaterial {
  const m = mat(color, { metal: 0, rough: .15, opacity }); m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; return m;
}

/** A frame lying on a surface: +x runs the way the reader's text runs, +y is the reader's up, +z points at the reader. */
export function face(parent: THREE.Object3D, at: P3, right: P3, up: P3): THREE.Group {
  const x = new THREE.Vector3(...right).normalize(), y = new THREE.Vector3(...up).normalize(), g = new THREE.Group();
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))); g.position.set(...at); parent.add(g);
  return g;
}

/**
 * Flat side panel (x / y outline, `t` thick, centred on `z`) lettered on its outer face, `out` = +1 on the +z side. `items`
 * are placed in robot x / y, so both sides carry them at the same spot and each reads left to right from outside.
 */
export function sidePanel(parent: THREE.Object3D, pts: P2[], z: number, out: 1 | -1, items: SignItem[], board: THREE.Material | null, o: { t?: number; color?: string } = {}): void {
  const t = o.t ?? .004;
  if (board) {
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))), { depth: t, bevelEnabled: false }); geo.translate(0, 0, -t / 2);
    const m = new THREE.Mesh(geo, board); m.name = 'sponsor-panel'; m.position.z = z; m.castShadow = true; parent.add(m);
  }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  sign(parent, x1 - x0, y1 - y0, { x: cx, y: cy, z: z + out * (t / 2 + .0012), rotY: out > 0 ? 0 : Math.PI }, items.map((i) => ({ ...i, x: out * (i.x - cx), y: i.y - cy, angle: i.angle })), { color: o.color });
}

/** Ribbed (corrugated) hose or split loom through `pts`. */
export function hose(parent: THREE.Object3D, pts: P3[], r: number, m: THREE.Material, pitch = .005): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n = Math.max(8, Math.round(curve.getLength() / pitch) * 2), seg = 10;
  const geo = new THREE.TubeGeometry(curve, n, r, seg, false), pos = geo.getAttribute('position'), v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    c.set(0, 0, 0); for (let j = 0; j < seg; j++) c.add(v.fromBufferAttribute(pos, i * (seg + 1) + j)); c.divideScalar(seg);
    if (i % 2) for (let j = 0; j <= seg; j++) { const q = i * (seg + 1) + j; v.fromBufferAttribute(pos, q).sub(c).multiplyScalar(.86).add(c); pos.setXYZ(q, v.x, v.y, v.z); }
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.userData.fuelNoContact = true; parent.add(mesh);
  return mesh;
}
