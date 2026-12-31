import * as THREE from 'three';
import { bumperNumber } from '../render/bumper';
import type { RobotConfig } from './config';
import { box, mat } from './models';

/**
 * Dressing shared by the team models: printed sponsor boards, LED strips and bumpers with a gap. Each one is a single
 * draw call, and builds the same scene graph with or without a DOM (the match worker has none).
 */

export type SignShape = 'gear' | 'leaf' | 'box' | 'oval' | 'bar' | 'triangle' | 'ring' | 'swoosh';
export interface SignItem {
  /** Printed text, or a simple shape. */
  t?: string; shape?: SignShape;
  /** Or an outline, in metres from this item's centre (`h` is unused). */
  poly?: [number, number][];
  /** Centre on the board (m from the middle; right and up as the reader sees it). */
  x: number; y: number;
  /** Letter / shape height (m), and the widest it may run (text is squeezed to fit; shapes take it as their width). */
  h: number; w?: number;
  color?: string; style?: string; font?: string; angle?: number; /** Outline only. */ line?: number;
}
export interface SignAt { x: number; y: number; z: number; rotY?: number; rotX?: number; rotZ?: number }

/** A printed board: every logo drawn on one canvas. Clear background unless `background` is given. */
export function sign(parent: THREE.Object3D, w: number, h: number, at: SignAt, items: SignItem[], o: { background?: string; color?: string; name?: string } = {}): THREE.Mesh {
  let map = new THREE.Texture();
  if (typeof document !== 'undefined') {
    const k = 1024 / Math.max(w, h), canvas = document.createElement('canvas');
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
    const c = canvas.getContext('2d')!;
    if (o.background) { c.fillStyle = o.background; c.fillRect(0, 0, canvas.width, canvas.height); }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const i of items) {
      c.save(); c.translate((w / 2 + i.x) * k, (h / 2 - i.y) * k); c.rotate(-(i.angle ?? 0));
      c.fillStyle = c.strokeStyle = i.color ?? o.color ?? '#f4f6fa'; c.lineWidth = (i.line ?? 0) * k;
      if (i.shape) { shape(c, i.shape, (i.w ?? i.h) * k / 2, i.h * k / 2); if (i.line) c.stroke(); else c.fill('evenodd'); }
      if (i.poly) { c.beginPath(); i.poly.forEach(([x, y], j) => { if (j) c.lineTo(x * k, -y * k); else c.moveTo(x * k, -y * k); }); c.closePath(); if (i.line) c.stroke(); else c.fill('evenodd'); }
      if (i.t) { c.font = `${i.style ?? '700'} ${i.h * k * 1.35}px ${i.font ?? '"Arial", system-ui, sans-serif'}`; c.fillText(i.t, 0, i.h * k * .05, i.w ? i.w * k : undefined); }
      c.restore();
    }
    map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  }
  // Cut vinyl on a clear sheet stays legible in shade and from behind; a printed board takes the light like any panel.
  const common = { map, polygonOffset: true, polygonOffsetFactor: -2 };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), o.background ? new THREE.MeshStandardMaterial({ ...common, roughness: .8, metalness: 0 })
    : new THREE.MeshBasicMaterial({ ...common, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  m.name = o.name ?? 'sponsor-board'; m.position.set(at.x, at.y, at.z); m.rotation.set(at.rotX ?? 0, at.rotY ?? 0, at.rotZ ?? 0, 'YXZ');
  m.renderOrder = 4; m.userData.noShadow = true; m.userData.fuelNoContact = true; parent.add(m);
  return m;
}

const LEAF = [[0, 1], [.13, .72], [.32, .82], [.24, .36], [.44, .56], [.5, .42], [.76, .47], [.66, .2], [.8, .1], [.36, -.28], [.4, -.42], [.04, -.36], [.05, -1]];
function shape(c: CanvasRenderingContext2D, s: SignShape, a: number, b: number): void {
  c.beginPath();
  if (s === 'box') c.roundRect(-a, -b, 2 * a, 2 * b, Math.min(a, b) * .28);
  else if (s === 'bar') c.rect(-a, -b, 2 * a, 2 * b);
  else if (s === 'oval') c.ellipse(0, 0, a, b, 0, 0, 7);
  else if (s === 'ring') { c.arc(0, 0, a, 0, 7); c.moveTo(a * .74, 0); c.arc(0, 0, a * .74, 0, 7); }
  else if (s === 'triangle') { c.moveTo(-a, -b); c.lineTo(a, -b); c.lineTo(0, b); c.closePath(); }
  else if (s === 'leaf') { [...LEAF, ...LEAF.slice(1).reverse().map(([x, y]) => [-x, y])].forEach(([x, y], i) => { if (i) c.lineTo(x * a, -y * b); else c.moveTo(x * a, -y * b); }); c.closePath(); }
  else if (s === 'swoosh') { c.moveTo(-a, b * .4); c.quadraticCurveTo(0, -b * 1.6, a, -b * .2); c.quadraticCurveTo(0, -b * .7, -a, b * .4); c.closePath(); }
  else { const n = 12; for (let i = 0; i < n * 4; i++) { const r = i % 4 < 2 ? 1 : .82, t = (i + .5) / (n * 4) * Math.PI * 2; if (i) c.lineTo(Math.cos(t) * a * r, Math.sin(t) * b * r); else c.moveTo(Math.cos(t) * a * r, Math.sin(t) * b * r); } c.closePath(); c.moveTo(a * .62, 0); c.arc(0, 0, a * .62, 0, 7); }
}

/** Rows of sponsor names laid out like a team's board: each row shares the width by letter count. */
export function sponsorRows(rows: string[][], w: number, h: number, o: { color?: string; style?: string; fill?: number } = {}): SignItem[] {
  const step = h / rows.length, fill = o.fill ?? .5;
  return rows.flatMap((row, j) => {
    const total = row.reduce((s, t) => s + t.length + 2, 0); let at = -w / 2;
    return row.map((t) => { const share = w * (t.length + 2) / total, x = at + share / 2; at += share; return { t, x, y: h / 2 - (j + .5) * step, h: Math.min(step * fill, share / Math.max(3, t.length) * 1.35), w: share * .9, color: o.color, style: o.style }; });
  });
}

/** Lit LED strip through `points` (robot frame): a thin tape with a bright dot every `pitch` metres. */
export function ledStrip(parent: THREE.Object3D, points: [number, number, number][], color: number, o: { pitch?: number; r?: number; tape?: number } = {}): THREE.InstancedMesh {
  const path = new THREE.CurvePath<THREE.Vector3>(), v = points.map((p) => new THREE.Vector3(...p));
  for (let i = 1; i < v.length; i++) path.add(new THREE.LineCurve3(v[i - 1], v[i]));
  const n = Math.max(2, Math.round(path.getLength() / (o.pitch ?? .0165))), r = o.r ?? .0042;
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 7, 5), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.6, roughness: .4 }), n + 1), d = new THREE.Object3D();
  for (let i = 0; i <= n; i++) { d.position.copy(path.getPointAt(i / n)); d.updateMatrix(); dots.setMatrixAt(i, d.matrix); }
  const tape = mat(o.tape ?? 0xe9e4d2, { metal: 0, rough: .7 });
  for (let i = 1; i < v.length; i++) {
    const len = v[i].distanceTo(v[i - 1]), b = box(parent, .009, len, .009 * .5, tape);
    b.position.copy(v[i]).add(v[i - 1]).multiplyScalar(.5); b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v[i].clone().sub(v[i - 1]).normalize()); b.userData.noShadow = b.userData.fuelNoContact = true;
  }
  dots.name = 'led-strip'; dots.userData.noShadow = dots.userData.fuelNoContact = true; parent.add(dots);
  return dots;
}

/**
 * Bumper with an opening in one end face, `half` metres either side of `z`. List 'bumpers' in the model's `replaces`.
 * Drawing only: the physics body keeps its full bumper.
 */
export function gapBumper(parent: THREE.Object3D, c: RobotConfig, m: THREE.Material, end: 1 | -1, half: number, z = 0): THREE.Mesh {
  const T = c.bumperThickness, h = c.bumperTop - c.bumperBottom, a = c.frameLength / 2, b = c.frameWidth / 2, r = .045, bev = .012, s = new THREE.Shape();
  // Drawn with the gap at +x, turned round for the other end.
  const g0 = end * z - half, g1 = end * z + half, A = a + T, B = b + T;
  s.moveTo(a, g1); s.lineTo(a, b); s.lineTo(-a, b); s.lineTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, g0); s.lineTo(A, g0);
  s.lineTo(A, -B + r); s.quadraticCurveTo(A, -B, A - r, -B); s.lineTo(-A + r, -B); s.quadraticCurveTo(-A, -B, -A, -B + r); s.lineTo(-A, B - r); s.quadraticCurveTo(-A, B, -A + r, B); s.lineTo(A - r, B); s.quadraticCurveTo(A, B, A, B - r); s.lineTo(A, g1); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: h - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * .8, bevelOffset: -bev * .8, bevelSegments: 3, curveSegments: 6 });
  geo.rotateX(Math.PI / 2); if (end < 0) geo.rotateY(Math.PI);
  const mesh = new THREE.Mesh(geo, m); mesh.name = 'gap-bumper'; mesh.position.y = c.bumperTop - bev; mesh.castShadow = true; parent.add(mesh);
  const y = c.bumperBottom + h / 2, face = (x: number, zz: number, ry: number, w: number) => { const n = bumperNumber(c.teamNumber, h, w); n.position.set(x, y, zz); n.rotation.y = ry; parent.add(n); };
  face(0, B + .002, 0, 2 * A * .8); face(0, -B - .002, Math.PI, 2 * A * .8); face(-end * (A + .002), 0, -end * Math.PI / 2, 2 * B * .8);
  // The number sits on the gapped face only where a side is wide enough to carry it.
  const wide = Math.max(b - (z + half), b + (z - half)), right = b - (z + half) >= b + (z - half);
  if (wide > .2) face(end * (A + .002), right ? (z + half + B) / 2 : (z - half - B) / 2, end * Math.PI / 2, wide * .85);
  return mesh;
}
