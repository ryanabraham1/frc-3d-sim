import type { FieldPoint } from '../coords';
import { clamp } from '../units';

/** Cells with less penalty than this are only less welcome, not blocked. */
const CLEAR = 0.5;

/**
 * Least-cost paths over a coarse grid of the carpet, for a robot that has to reach one spot past robots standing still
 * (a CAGE beside a parked partner). Steering round one obstacle at a time (`aroundCircles`, repulsion) dithers between two
 * of them or leaves by the wrong side; this sees all of them at once. Cheap enough to redo a few times a second.
 */
export class PathGrid {
  private readonly nx: number;
  private readonly ny: number;
  private readonly enter: Float64Array;
  private readonly total: Float64Array;
  private readonly from: Int32Array;

  constructor(length: number, width: number, private readonly cell = 0.2) {
    this.nx = Math.ceil(length / cell);
    this.ny = Math.ceil(width / cell);
    this.enter = new Float64Array(this.nx * this.ny);
    this.total = new Float64Array(this.nx * this.ny);
    this.from = new Int32Array(this.nx * this.ny);
  }

  private at(p: FieldPoint): number { return clamp(Math.floor(p.y / this.cell), 0, this.ny - 1) * this.nx + clamp(Math.floor(p.x / this.cell), 0, this.nx - 1); }
  private center(i: number): FieldPoint { return { x: (i % this.nx + 0.5) * this.cell, y: (Math.floor(i / this.nx) + 0.5) * this.cell }; }

  /**
   * Find the way from `start` to everywhere. `penalty` is the extra cost (m of detour it is worth) of each cell: 0 = clear
   * carpet, under 0.5 = better avoided. Nothing is impassable, so a robot that starts inside an obstacle's margin still gets a way out.
   */
  solve(start: FieldPoint, penalty: (p: FieldPoint) => number): void {
    const { nx, ny, cell, enter, total, from } = this;
    for (let i = 0; i < enter.length; i++) enter[i] = penalty(this.center(i));
    total.fill(Infinity);
    from.fill(-1);
    const s = this.at(start), heap: [number, number][] = [[0, s]];
    total[s] = 0;
    while (heap.length) {
      const [d, i] = pop(heap);
      if (d > total[i]) continue;
      const x = i % nx, y = (i - x) / nx;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy || x + dx < 0 || x + dx >= nx || y + dy < 0 || y + dy >= ny) continue;
        const j = i + dx + dy * nx, step = dx && dy ? cell * Math.SQRT2 : cell, c = d + step + enter[j];
        if (c < total[j]) { total[j] = c; from[j] = i; push(heap, [c, j]); }
      }
    }
  }

  /** Nobody and nothing in the way at `p`. */
  free(p: FieldPoint): boolean { return this.enter[this.at(p)] < CLEAR; }

  /** Cost (m, penalties included) of the best way to `goal`. */
  cost(goal: FieldPoint): number { return this.total[this.at(goal)]; }

  /** The farthest point of the best way to `goal` that can be driven to in a straight line from `p` (the robot, by now). */
  next(p: FieldPoint, goal: FieldPoint): FieldPoint {
    if (this.clear(p, goal)) return goal;
    const way: number[] = [];
    for (let i = this.at(goal); i >= 0 && way.length < this.from.length; i = this.from[i]) way.push(i);
    for (const i of way) { const q = this.center(i); if (this.clear(p, q)) return q; }
    // Inside an obstacle's margin: follow the way itself, a step ahead.
    return this.center(way[Math.max(0, way.length - 3)]);
  }

  private clear(a: FieldPoint, b: FieldPoint): boolean {
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / (this.cell / 2));
    for (let k = 1; k <= n; k++) if (!this.free({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n })) return false;
    return true;
  }
}

function push(h: [number, number][], v: [number, number]): void {
  let i = h.length;
  h.push(v);
  while (i > 0) { const k = (i - 1) >> 1; if (h[k][0] <= v[0]) break; h[i] = h[k]; i = k; }
  h[i] = v;
}
function pop(h: [number, number][]): [number, number] {
  const top = h[0], v = h.pop()!;
  if (!h.length) return top;
  let i = 0;
  for (;;) {
    let k = 2 * i + 1;
    if (k >= h.length) break;
    if (k + 1 < h.length && h[k + 1][0] < h[k][0]) k++;
    if (h[k][0] >= v[0]) break;
    h[i] = h[k]; i = k;
  }
  h[i] = v;
  return top;
}
