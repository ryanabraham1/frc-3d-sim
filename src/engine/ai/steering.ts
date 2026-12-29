import type { FieldPoint, FieldPose } from '../coords';
import { clamp, wrapAngle } from '../units';

/**
 * A band of the field (spanning x ∈ [xMin, xMax]) that robots can only cross through gaps.
 * Most FRC fields have one of these (barriers, charge stations, stages, hub/bump/trench rows...).
 */
export interface BarrierBand {
  xMin: number;
  xMax: number;
  /** `penalty`: extra route cost (m) of crossing through this gap, e.g. a BUMP that slows a robot down. */
  gaps: { yMin: number; yMax: number; maxRobotHeight?: number; name?: string; penalty?: number }[];
}

export interface Circle extends FieldPoint {
  r: number;
}

/** Arrive steering: velocity toward `to`, slowing inside `slowRadius`. */
export function arrive(from: FieldPoint, to: FieldPoint, maxSpeed: number, slowRadius = 1.2): { vx: number; vy: number; dist: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) return { vx: 0, vy: 0, dist };
  const speed = maxSpeed * clamp(dist / slowRadius, 0.15, 1);
  return { vx: (dx / dist) * speed, vy: (dy / dist) * speed, dist };
}

/** A robot that may be in the way: where it is, how it is moving, and how close our centres can get. */
export interface Mover extends FieldPoint {
  vx: number;
  vy: number;
  r: number;
  /** It dodges too (same code): each takes part of the swerve. */
  shares?: boolean;
}

/** How far ahead (s) a driver sees a collision coming. */
const LOOKAHEAD_S = 1;

/**
 * Swerve round robots we are on course to hit, the way a driver does: look at where both will be, move aside to the side
 * we are already passing on, and shed speed when it is too late to clear them. Repulsion alone (`avoid`) only starts at
 * the bumper, which at full speed is a crash. Returns a new velocity.
 */
export function dodge(from: FieldPoint, want: { vx: number; vy: number }, movers: Mover[], maxSpeed: number, sidestep = 1): { vx: number; vy: number } {
  let { vx, vy } = want;
  for (const o of movers) {
    const dx = o.x - from.x, dy = o.y - from.y, d = Math.hypot(dx, dy);
    if (d < 0.01 || d > 6) continue;
    const rx = want.vx - o.vx, ry = want.vy - o.vy, rr = rx * rx + ry * ry;
    const closing = dx * rx + dy * ry;
    if (rr < 0.25 || closing <= 0) continue;
    // Offset between us at the closest approach if neither turns.
    const t = closing / rr, mx = dx - rx * t, my = dy - ry * t, miss = Math.hypot(mx, my);
    if (miss >= o.r) continue;
    const contact = Math.max(0, t - Math.sqrt(o.r * o.r - miss * miss) / Math.sqrt(rr));
    if (contact > LOOKAHEAD_S) continue;
    const nx = dx / d, ny = dy / d;
    // Left of the line to them; dead ahead, everyone goes left (the same convention both ways round clears a head-on).
    const passing = mx * -ny + my * nx;
    const side = passing > 0.12 ? -1 : 1;
    const urgency = 1 - contact / LOOKAHEAD_S;
    const lateral = Math.min(maxSpeed * 0.75, (o.r - miss) / Math.max(contact, 0.3) * (o.shares ? 0.65 : 1)) * (0.4 + 0.6 * urgency) * sidestep;
    vx += -ny * side * lateral;
    vy += nx * side * lateral;
    // Too late to clear them by steering: brake the part of our speed that goes into them.
    const into = vx * nx + vy * ny;
    if (contact < 0.4 && into > 0.8) {
      const shed = (into - 0.8) * (1 - contact / 0.4) * 0.7;
      vx -= nx * shed;
      vy -= ny * shed;
    }
  }
  return { vx, vy };
}

/** Repulsion from circles within `range` of their edge. */
export function avoid(from: FieldPoint, obstacles: Circle[], range = 0.6, strength = 2.5): { vx: number; vy: number } {
  let vx = 0;
  let vy = 0;
  for (const o of obstacles) {
    const dx = from.x - o.x;
    const dy = from.y - o.y;
    const d = Math.hypot(dx, dy);
    const gap = d - o.r;
    if (d < 1e-4 || gap > range) continue;
    const w = strength * (1 - Math.max(0, gap) / range);
    vx += (dx / d) * w;
    vy += (dy / d) * w;
  }
  return { vx, vy };
}

/** Do the bumpers of two robots at these poses come within `gap` of each other? (Rectangles, separating-axis test.) */
export function bumpersTouch(a: FieldPose, fa: { length: number; width: number }, b: FieldPose, fb: { length: number; width: number }, gap = 0): boolean {
  const dx = b.x - a.x, dy = b.y - a.y;
  const reach = (yaw: number, f: { length: number; width: number }, axis: number) => Math.abs(Math.cos(yaw - axis)) * f.length / 2 + Math.abs(Math.sin(yaw - axis)) * f.width / 2;
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((axis) =>
    Math.abs(dx * Math.cos(axis) + dy * Math.sin(axis)) < reach(a.yaw, fa, axis) + reach(b.yaw, fb, axis) + gap);
}

/** Proportional yaw-rate command to face `targetYaw`. */
export function turnToward(currentYaw: number, targetYaw: number, maxOmega: number, gain = 4): number {
  return clamp(wrapAngle(targetYaw - currentYaw) * gain, -maxOmega, maxOmega);
}

export function dist(a: FieldPoint, b: FieldPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Next waypoint on the way from `from` to `to`, routing through band gaps when a band lies between them.
 * Returns `to` when no band is in the way.
 */
export function routeThroughBands(from: FieldPoint, to: FieldPoint, bands: BarrierBand[], robotHalfWidth: number, robotHeight: number, centerLanes = false): FieldPoint {
  const side = (b: BarrierBand, x: number) => (x < b.xMin ? -1 : x > b.xMax ? 1 : 0);
  // Consider the band nearest to the robot first.
  const ordered = [...bands].sort((a, b) => Math.abs((a.xMin + a.xMax) / 2 - from.x) - Math.abs((b.xMin + b.xMax) / 2 - from.x));
  for (const b of ordered) {
    const sf = side(b, from.x);
    const st = side(b, to.x);
    if (sf === st) continue;
    const margin = 0.08;
    let best: { y: number; cost: number; lo: number; hi: number } | null = null;
    // Already inside the band: leave by the lane we are in. Picking another lane's exit from here drove the robot
    // diagonally across the row into the structure between lanes (a HUB wall beside a BUMP).
    const current = sf === 0 ? b.gaps.find((g) => from.y > g.yMin && from.y < g.yMax &&
      (g.maxRobotHeight === undefined || robotHeight <= g.maxRobotHeight)) : undefined;
    for (const g of current ? [current] : b.gaps) {
      if (g.maxRobotHeight !== undefined && robotHeight > g.maxRobotHeight) continue;
      const lo = g.yMin + robotHalfWidth + margin;
      const hi = g.yMax - robotHalfWidth - margin;
      if (lo > hi) continue;
      const gy = centerLanes ? (lo + hi) / 2 : clamp((from.y + to.y) / 2, lo, hi);
      const cost = Math.abs(from.y - gy) + Math.abs(to.y - gy) + (g.penalty ?? 0);
      if (!best || cost < best.cost) best = { y: gy, cost, lo, hi };
    }
    if (!best) continue;
    if (sf === 0) {
      // Inside the band: continue out toward the target side, staying in the lane.
      return { x: st < 0 ? b.xMin - 0.7 : b.xMax + 0.7, y: best.y };
    }
    const nearEdge = sf < 0 ? b.xMin : b.xMax;
    const entry = { x: nearEdge + sf * 0.55, y: best.y };
    // Lined up once the bumpers fit the lane, not only on its centre line: a robot sweeping in from the side overshot a
    // 0.18 m window, got the entry point back, and dithered at the mouth of the lane for seconds.
    const aligned = Math.abs(from.y - best.y) < 0.18 || from.y > best.lo && from.y < best.hi;
    const close = Math.abs(from.x - nearEdge) < 1.0;
    if (aligned && close) {
      // A target under a trench/on a bump lies INSIDE the band. Drive into its lane instead
      // of repeatedly returning the exit on the same side and never reaching the piece.
      if (st === 0) return Math.abs(to.y - best.y) < 0.18 ? to : { x: to.x, y: best.y };
      return { x: st < 0 ? b.xMin - 0.7 : b.xMax + 0.7, y: best.y };
    }
    return entry;
  }
  return to;
}
