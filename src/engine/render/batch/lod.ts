import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

/**
 * Levels of detail for one RenderBatch: the same vertices drawn through shorter index lists. Pure (no Three.js, no
 * DOM), so it runs in the LOD worker and in tests.
 */

/** Largest distance (m) a simplified surface may be from the full CAD, per level. Level 0 is the full mesh. */
export const LOD_ERRORS = [0, 0.002, 0.005, 0.012, 0.03] as const;

export interface LodNode {
  /** Index range of this node in the batch's level-0 index. */
  start: number;
  count: number;
  /** World metres per local unit (quantized CAD is stored in scaled coordinates). */
  scale: number;
  /** Casts a shadow. Casting nodes come first, so the shadow pass draws a prefix of each level. */
  cast: boolean;
}

export interface LodRange {
  start: number;
  count: number;
  /** Length of the shadow-casting prefix. */
  cast: number;
}

/** How much a wrong surface normal counts against a level's error: turning one by a radian costs as much as moving it this far (m). */
const NORMAL_WEIGHT = 0.03;

/** Nodes this small are left alone: a box has nothing to remove. */
const MIN_INDICES = 36 * 3;

/**
 * Simplify every node on its own (they move separately) and append the levels to the full index list. Each level starts
 * from the previous one, with the error already used taken off its budget, so `LOD_ERRORS` bounds the total.
 * `normals`: four int16 per vertex, as RenderBatch packs them (the fourth isn't read).
 */
export async function buildLods(positions: Float32Array, normals: Int16Array, index: Uint32Array, nodes: readonly LodNode[]): Promise<{ index: Uint32Array; levels: LodRange[] }> {
  await MeshoptSimplifier.ready;
  const cast0 = nodes.reduce((n, d) => n + (d.cast ? d.count : 0), 0);
  const levels: LodRange[] = [{ start: 0, count: index.length, cast: cast0 }];
  const parts: Uint32Array[] = [index];
  let length = index.length;
  // Work on each node's own vertices: the simplifier's cost and memory follow the vertex count it is given.
  const state = nodes.map((node) => {
    if (node.count < MIN_INDICES) return { node, base: 0, verts: null, idx: index.subarray(node.start, node.start + node.count), used: 0, normals: null, weight: 0 };
    let lo = Infinity, hi = 0;
    for (let i = node.start; i < node.start + node.count; i++) { const v = index[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const idx = new Uint32Array(node.count);
    for (let i = 0; i < node.count; i++) idx[i] = index[node.start + i] - lo;
    const verts = positions.subarray(lo * 3, (hi + 1) * 3);
    const n = new Float32Array(verts.length);
    for (let v = lo, j = 0; v <= hi; v++) for (let k = 0; k < 3; k++) n[j++] = normals[v * 4 + k] / 32767;
    // Attribute weights are relative to the node's size.
    const weight = NORMAL_WEIGHT / Math.max(MeshoptSimplifier.getScale(verts, 3) * node.scale, 1e-6);
    return { node, base: lo, verts, idx: idx as Uint32Array, used: 0, normals: n, weight };
  });
  for (let level = 1; level < LOD_ERRORS.length; level++) {
    const start = length;
    let count = 0, cast = 0;
    for (const s of state) {
      let out: Uint32Array = s.idx;
      if (s.verts && s.normals && s.idx.length) {
        const budget = LOD_ERRORS[level] / s.node.scale - s.used;
        // Permissive: face-normal seams of the CAD may collapse. Prune: specks smaller than the error disappear.
        const [idx, error] = MeshoptSimplifier.simplifyWithAttributes(s.idx, s.verts, 3, s.normals, 3, [s.weight, s.weight, s.weight], null, 0, Math.max(budget, 1e-7), ['ErrorAbsolute', 'Permissive', 'Prune']);
        s.idx = idx;
        s.used += error;
        out = new Uint32Array(idx.length);
        for (let i = 0; i < idx.length; i++) out[i] = idx[i] + s.base;
      }
      parts.push(out);
      count += out.length;
      if (s.node.cast) cast += out.length;
    }
    length += count;
    levels.push({ start, count, cast });
  }
  const all = new Uint32Array(length);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return { index: all, levels };
}

/**
 * Coarsest level whose error stays under `maxPixels` on screen. `pixelsPerMetre`: size of a metre at the batch's nearest
 * point. Going coarser needs a little margin, so a robot sitting on a boundary doesn't flip between levels.
 */
export function pickLod(pixelsPerMetre: number, levels: number, current: number, maxPixels: number): number {
  let level = 0;
  for (let k = 1; k < levels; k++) {
    if (LOD_ERRORS[k] * pixelsPerMetre <= maxPixels * (k > current ? 0.9 : 1)) level = k;
  }
  return level;
}
