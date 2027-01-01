import type { FieldPoint } from '../coords';
import type { Robot } from '../robot/robot';
import { clamp } from '../units';

/**
 * How much a robot needs the exact spot it is heading for. The higher one gets the room; the other goes round, waits
 * clear or picks another spot.
 */
export const NEED = {
  /** Any of several places will do: a shooter in range, a robot waiting its turn. */
  flexible: 0,
  /** One place, but it can be reached a moment later (a piece on the carpet, a face of the REEF). */
  normal: 1,
  /** One pose and nothing else will do: an AMP, a station's mouth, a BRANCH being lined up. */
  exact: 2,
  /** The clock is running: a climb. */
  urgent: 3,
  /** A human driver. They can't be told to move, so everybody else does. */
  driver: 9,
} as const;

/** What a robot has told its alliance: where it is going and how badly it needs to get there. */
export interface SpaceClaim {
  robot: Robot;
  goal: FieldPoint;
  /** Where it is driving first (a waypoint round something, or the goal itself). */
  via: FieldPoint;
  need: number;
  /** What the spot is called on the radio ("the AMP"); empty = nothing worth calling out. */
  what: string;
  /** Distance left to the goal when it claimed (ties go to whoever is nearer). */
  left: number;
  until: number;
}

/** Half the gap two robots need between their centres to pass: between bumper-to-bumper square on and corner to corner. */
export const passRadius = (r: Robot) => (r.footprint.length + r.footprint.width) / 4 * 1.12;

/** How long a claim stands after it was last repeated (s). */
const CLAIM_S = 0.25;
/** A pair that has settled who goes first keeps it this long after they last met (s). */
const SETTLED_S = 1;

/** Distance from `p` to the segment a-b, and how far along it (m) the nearest point lies. */
export function offLane(p: FieldPoint, a: FieldPoint, b: FieldPoint): { off: number; along: number } {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  if (len < 1e-3) return { off: Math.hypot(p.x - a.x, p.y - a.y), along: 0 };
  const along = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len, 0, len);
  return { off: Math.hypot(a.x + dx / len * along - p.x, a.y + dy / len * along - p.y), along };
}

/**
 * The alliance's shared picture of the carpet. Every bot says where it is going each tick (CycleBot.driveTo does it), and
 * any two that want the same space agree on who goes first: whoever needs its exact spot more, then whoever is nearer to
 * it, then the lower robot id. The answer is the same for both of them and sticks until they have parted, so they never
 * both wait or both push.
 */
export class SpaceBoard {
  private readonly claims = new Map<number, SpaceClaim>();
  private readonly settled = new Map<number, { first: number; until: number }>();

  claim(robot: Robot, goal: FieldPoint, via: FieldPoint, need: number, what: string, now: number): void {
    let c = this.claims.get(robot.id);
    if (!c) this.claims.set(robot.id, (c = { robot, goal: { x: 0, y: 0 }, via: { x: 0, y: 0 }, need, what, left: 0, until: 0 }));
    const p = robot.pose;
    c.goal.x = goal.x; c.goal.y = goal.y;
    c.via.x = via.x; c.via.y = via.y;
    c.need = need;
    c.what = what;
    c.left = Math.hypot(goal.x - p.x, goal.y - p.y);
    c.until = now + CLAIM_S;
  }

  /** What `r` is doing, if it said so recently. */
  of(r: Robot, now: number): SpaceClaim | null {
    const c = this.claims.get(r.id);
    return c && c.until >= now ? c : null;
  }

  /** Does `a` go before its teammate `b`? Both sides get the same answer. */
  first(a: Robot, b: Robot, now: number): boolean {
    const need = (r: Robot) => r.controller === 'player' ? NEED.driver : this.of(r, now)?.need ?? NEED.flexible;
    const na = need(a), nb = need(b);
    if (na !== nb) return na > nb;
    const key = Math.min(a.id, b.id) * 64 + Math.max(a.id, b.id);
    let s = this.settled.get(key);
    if (!s || s.until < now) {
      const la = this.of(a, now)?.left ?? Infinity, lb = this.of(b, now)?.left ?? Infinity;
      const first = Math.abs(la - lb) > 0.05 || (la === Infinity) !== (lb === Infinity) ? (la < lb ? a.id : b.id) : Math.min(a.id, b.id);
      if (!s) this.settled.set(key, (s = { first, until: 0 }));
      s.first = first;
    }
    s.until = now + SETTLED_S;
    return s.first === a.id;
  }

  /**
   * How badly `spot` would get in the way of teammates that go before `r` (0 = clear, 1 = right on their goal or lane).
   * `need` is how much `r` itself needs the spot: only claims above it count, so equals don't chase each other around.
   */
  conflict(r: Robot, spot: FieldPoint, members: readonly Robot[], now: number, need: number = NEED.flexible): number {
    let worst = 0;
    for (const o of members) {
      if (o === r || o.isClimbing) continue;
      const c = this.of(o, now);
      if (!c || c.need <= need) continue;
      const room = passRadius(r) + passRadius(o) + 0.15;
      const off = Math.min(offLane(spot, o.pose, c.via).off, offLane(spot, c.via, c.goal).off);
      if (off < room) worst = Math.max(worst, 1 - off / room * 0.7);
    }
    return worst;
  }
}
