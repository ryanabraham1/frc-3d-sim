import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { refreshNormals } from '../render/normals';

/**
 * The way a foam ring (2024 NOTE) is pulled through a mechanism whose path is curved or tighter than the ring: it bends
 * along `line`, is narrowed between the side plates and flattened under the rollers. Everything is in the xy plane of
 * `frame` (the part that carries the rollers), z across. Mechanisms the ring lies flat and loose in don't need one.
 */
export interface RingGuide {
  frame: THREE.Object3D;
  /** Centre line of the channel in travel order, from the mouth to past the last wheels. It runs on straight at both ends. */
  line: readonly (readonly [number, number])[];
  /** Clear width between the side plates. */
  width?: number;
  /** Rollers, wheels and round tubes the foam is pressed against: [x, y, radius]. */
  rollers?: readonly (readonly [number, number, number])[];
}

const STEP = 0.005;
/** Foam never presses flatter than this share of its thickness, nor bulges sideways by more than this. [EST] */
const MIN_THICKNESS = 0.4, MAX_BULGE = 1.3;
/** Distance off the channel's centre line at which the ring is fully inside it / still completely free (m). */
const INSIDE = 0.02, FREE = 0.1;
/** Over this length (m) before and after the channel the ring springs back to its free width. */
const RELAX = 0.06;
const smooth = (x: number, a: number, b: number) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** The channel's centre line sampled every few millimetres, with corners rounded as foam rounds them. */
class Channel {
  readonly x: number[] = [];
  readonly y: number[] = [];
  readonly length: number;

  constructor(readonly guide: RingGuide) {
    const pts = guide.line;
    let left = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], l = Math.hypot(bx - ax, by - ay);
      let d = left;
      for (; d < l; d += STEP) { this.x.push(ax + (bx - ax) * d / l); this.y.push(ay + (by - ay) * d / l); }
      left = d - l;
    }
    const n = this.x.length;
    for (let pass = 0; pass < 12; pass++) for (const c of [this.x, this.y]) {
      const was = c.slice();
      for (let i = 1; i < n - 1; i++) c[i] = (was[i - 1] + 2 * was[i] + was[i + 1]) / 4;
    }
    this.length = (n - 1) * STEP;
  }

  /** Point, direction at distance `s` (straight on past either end). */
  at(s: number, out: { x: number; y: number; tx: number; ty: number }): void {
    const n = this.x.length, u = s / STEP, i = THREE.MathUtils.clamp(Math.floor(u), 0, n - 2), f = u - i;
    const dir = (k: number, axis: number[]) => axis[Math.min(n - 1, k + 1)] - axis[Math.max(0, k - 1)];
    const g = THREE.MathUtils.clamp(f, 0, 1), dx = this.x[i + 1] - this.x[i], dy = this.y[i + 1] - this.y[i];
    let tx = dir(i, this.x) * (1 - g) + dir(i + 1, this.x) * g, ty = dir(i, this.y) * (1 - g) + dir(i + 1, this.y) * g;
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    out.x = this.x[i] + dx * g; out.y = this.y[i] + dy * g; out.tx = tx; out.ty = ty;
    const past = (f - g) * STEP;
    out.x += tx * past; out.y += ty * past;
  }

  /** Distance along the line of its point nearest to (x, y). */
  nearest(x: number, y: number): number {
    let best = 0, d2 = Infinity;
    for (let i = 0; i < this.x.length; i++) { const d = (this.x[i] - x) ** 2 + (this.y[i] - y) ** 2; if (d < d2) { d2 = d; best = i; } }
    const p = { x: 0, y: 0, tx: 1, ty: 0 };
    this.at(best * STEP, p);
    return best * STEP + (x - p.x) * p.tx + (y - p.y) * p.ty;
  }

  /** How far the foam reaches to either side of the line at `p` before it meets a roller. */
  room(p: { x: number; y: number; tx: number; ty: number }, half: number): [number, number] {
    let lo = -half, hi = half;
    for (const [cx, cy, r] of this.guide.rollers ?? []) {
      const u = (cx - p.x) * p.tx + (cy - p.y) * p.ty, v = -(cx - p.x) * p.ty + (cy - p.y) * p.tx;
      if (Math.abs(u) >= r) continue;
      const gap = Math.abs(v) - Math.sqrt(r * r - u * u);
      if (v > 0) hi = Math.min(hi, gap); else lo = Math.max(lo, -gap);
    }
    const mid = (hi + lo) / 2, h = Math.max(half * MIN_THICKNESS, (hi - lo) / 2);
    return [mid - h, mid + h];
  }
}

/** `node`'s transform in `root`'s frame, from the local transforms as they are now. */
function matrixIn(root: THREE.Object3D, node: THREE.Object3D): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  for (let o: THREE.Object3D | null = node; o && o !== root; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); }
  return m;
}

/**
 * Shapes a torus mesh (hole along local z) to the channel it is in. The mesh's own transform stays the ring's free pose;
 * only its vertices move, and a worker's copy replicates them (`mirrorGeometry`).
 */
export class SoftRing {
  private readonly rest: Float32Array;
  private readonly channel: Channel | null;
  private readonly last = new THREE.Matrix4();
  private posed = false;
  /** Which way the ring's `n` face pointed last time, while it is in reach of the channel. */
  private face: THREE.Vector3 | null = null;
  /** 0 = free, 1 = fully inside the channel. */
  grip = 0;

  constructor(readonly mesh: THREE.Mesh, private readonly root: THREE.Object3D, guide: RingGuide | undefined, private readonly radius: number, private readonly tube: number, private readonly halfThickness: number) {
    this.channel = guide ? new Channel(guide) : null;
    if (this.channel) {
      mesh.geometry.deleteAttribute('uv');
      mesh.geometry.deleteAttribute('normal'); // the seams' doubled vertices would show as creases
      mesh.geometry = mergeVertices(mesh.geometry, 1e-5);
      mesh.geometry.computeVertexNormals();
      mesh.userData.mirrorGeometry = true;
    }
    this.rest = (mesh.geometry.getAttribute('position').array as Float32Array).slice();
  }

  /** Call after the mesh has been placed. */
  update(): void {
    const ch = this.channel;
    if (!ch) return;
    if (!this.mesh.visible) { this.face = null; return; }
    const toFrame = matrixIn(this.root, ch.guide.frame).invert().multiply(matrixIn(this.root, this.mesh));
    if (this.posed && toFrame.elements.every((v, i) => Math.abs(v - this.last.elements[i]) < 1e-5)) return;
    this.last.copy(toFrame); this.posed = true;
    const c = new THREE.Vector3().setFromMatrixPosition(toFrame), p = { x: 0, y: 0, tx: 1, ty: 0 };
    const s0 = ch.nearest(c.x, c.y);
    ch.at(s0, p);
    const w = (1 - smooth(Math.hypot(p.x - c.x, p.y - c.y), INSIDE, FREE)) * (1 - smooth(Math.abs(c.z), INSIDE, FREE));
    const attr = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, out = attr.array as Float32Array, rest = this.rest;
    if (w <= 0) {
      if (this.grip > 0) { out.set(rest); this.changed(attr); }
      this.grip = 0; this.face = null;
      return;
    }
    this.grip = w;
    // Free pose with its directions named the way the channel runs: along, across (z) and through the ring.
    const guideN = new THREE.Vector3(-p.ty, p.tx, 0), n = new THREE.Vector3(0, 0, 1).transformDirection(toFrame);
    // A ring looks the same from both faces. Square to the channel's mouth neither is nearer, so it keeps the one it came
    // with; coming in, its leading edge is the one toward the channel further on.
    if (Math.abs(n.dot(guideN)) > 0.7) { if (n.dot(guideN) < 0) n.negate(); } else if (this.face) { if (n.dot(this.face) < 0) n.negate(); } else {
      const ahead = { x: 0, y: 0, tx: 1, ty: 0 };
      ch.at(s0 + this.radius, ahead);
      if (n.y * (ahead.x - c.x) - n.x * (ahead.y - c.y) < 0) n.negate();
    }
    this.face = (this.face ?? new THREE.Vector3()).copy(n);
    n.lerp(guideN, w).normalize();
    const across = new THREE.Vector3(0, 0, 1).addScaledVector(n, -n.z).normalize(), along = new THREE.Vector3().crossVectors(n, across).negate();
    if (along.x * n.y - along.y * n.x < 0) along.negate();
    const R = this.radius, core = R - this.tube, limit = (ch.guide.width ?? Infinity) / 2;
    const narrow = Math.min(1, limit / R), back = toFrame.clone().invert(), v = new THREE.Vector3();
    for (let i = 0; i < rest.length; i += 3) {
      const x = rest[i], y = rest[i + 1], z = rest[i + 2], l = Math.hypot(x, y) || 1;
      const near = s0 + x, held = smooth(near, -RELAX, 0) * (1 - smooth(near, ch.length, ch.length + RELAX));
      // Narrowed between the plates it gets as much longer: the foam's circumference stays.
      const across2 = 1 + (narrow - 1) * held, along2 = 2 - across2;
      const cx = x / l * core, cy = y / l * core;
      ch.at(s0 + x * along2, p);
      const [lo, hi] = ch.room(p, this.halfThickness), half = (hi - lo) / 2, bulge = Math.min(MAX_BULGE, Math.sqrt(this.halfThickness / half));
      const s = s0 + (cx + (x - cx) * bulge) * along2, side = THREE.MathUtils.clamp((cy + (y - cy) * bulge) * across2, held ? -limit : -Infinity, held ? limit : Infinity);
      const h = (lo + hi) / 2 + z / this.halfThickness * half;
      ch.at(s, p);
      v.copy(c).addScaledVector(along, x).addScaledVector(across, y).addScaledVector(n, z);
      v.set(v.x + (p.x - p.ty * h - v.x) * w, v.y + (p.y + p.tx * h - v.y) * w, v.z + (side - v.z) * w).applyMatrix4(back);
      out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z;
    }
    this.changed(attr);
  }

  private changed(attr: THREE.BufferAttribute): void {
    attr.needsUpdate = true;
    refreshNormals(this.mesh.geometry);
    this.mesh.geometry.computeBoundingSphere();
  }
}

/** A straight channel through a held ring's anchor (+x = travel, +y = the ring's axis) that is narrower than the ring or a little off its seat. */
export function straightChannel(anchor: THREE.Object3D, width: number, offset = 0, from = -0.2, to = 0.24): RingGuide {
  return { frame: anchor, width, line: [[from, offset], [to, offset]] };
}
