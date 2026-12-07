import type { FieldPoint } from '@engine/coords';
import { routeThroughBands, type BarrierBand } from '@engine/ai/steering';

export interface CrossingTraffic extends FieldPoint {
  halfWidth: number;
  speed: number;
  /** A human driver: parked in front of an entrance they won't move off it for us, unlike a bot waiting its turn. */
  driver?: boolean;
  /** Our own driver's velocity along x (field m/s), where they're heading. Driving into a crossing, they own it. */
  coming?: number;
}

/** How far (m) beyond a crossing our driver, heading into it, already claims it. */
const ONCOMING_REACH = 3;

/** A stopped robot occupies a single-file crossing, not just a repulsion circle at its bumper. */
export function routeRebuiltTraffic(
  from: FieldPoint, goal: FieldPoint, bands: BarrierBand[], halfWidth: number, height: number,
  traffic: CrossingTraffic[], centerLanes = true,
  /**
   * How slow (m/s) and how near the row (m beyond a bumper) a robot must be to count as parked in a crossing. Only a
   * robot actually sitting in the lane closes it: one stopped a metre or so off the BUMP (shooting, waiting) leaves
   * room to drive past, and treating it as a wall sent bots the long way round or had them wait out AUTO.
   */
  parked = { speed: 0.35, reach: 0.3 },
): FieldPoint {
  const heading = Math.sign(goal.x - from.x);
  const occupied = (band: BarrierBand, gap: BarrierBand['gaps'][number]) => {
    const lo = gap.yMin + halfWidth + 0.08, hi = gap.yMax - halfWidth - 0.08;
    // The far side is where we come down off the BUMP (or out of the TRENCH): a robot parked within a robot length of
    // that exit leaves no room to land and turn, so the lane is shut even though nothing sits on the row itself. On
    // our side only a robot in the entrance counts (one waiting its turn there is not in our way for long).
    const reach = (other: CrossingTraffic, far: boolean) => far || other.driver ? other.halfWidth + halfWidth * 2 + 0.25 : halfWidth + parked.reach;
    // Our driver heading into this crossing toward us (or already in it) gets it to themselves: a bot coming the other
    // way meets them head-on in a single-file lane, and the driver can't back out the way a bot waiting its turn does.
    // A bot already on the row finishes its crossing (backing off a BUMP beaches it).
    const oncoming = (other: CrossingTraffic) => other.coming !== undefined && other.coming * heading < -0.5 &&
      (heading > 0 ? from.x < band.xMin && other.x > band.xMin - 0.2 && other.x < band.xMax + ONCOMING_REACH
        : from.x > band.xMax && other.x < band.xMax + 0.2 && other.x > band.xMin - ONCOMING_REACH);
    const parkedIn = (other: CrossingTraffic) => other.speed < parked.speed &&
      other.x > band.xMin - reach(other, heading < 0) && other.x < band.xMax + reach(other, heading > 0);
    return traffic.some(other => (parkedIn(other) || oncoming(other)) &&
      heading * (other.x - from.x) > -0.15 &&
      // Close only when the blocker leaves no bumper-width path on either side.
      other.y - other.halfWidth - halfWidth - 0.15 < lo &&
      other.y + other.halfWidth + halfWidth + 0.15 > hi);
  };
  const usable = (gap: BarrierBand['gaps'][number]) =>
    (gap.maxRobotHeight === undefined || height <= gap.maxRobotHeight) && gap.yMax - gap.yMin >= halfWidth * 2 + 0.16;
  const side = (band: BarrierBand, x: number) => x < band.xMin ? -1 : x > band.xMax ? 1 : 0;
  const ordered = [...bands].sort((a, b) => Math.abs((a.xMin + a.xMax) / 2 - from.x) - Math.abs((b.xMin + b.xMax) / 2 - from.x));
  for (const band of ordered) {
    if (side(band, from.x) === side(band, goal.x)) continue;
    const current = band.gaps.find(gap => from.y > gap.yMin && from.y < gap.yMax);
    if (side(band, from.x) === 0 && current && occupied(band, current)) {
      // Already on a blocked bump: back out in this lane before changing lanes, never cut sideways through the HUB.
      const near = from.x < (band.xMin + band.xMax) / 2 ? band.xMin - halfWidth - 0.8 : band.xMax + halfWidth + 0.8;
      return { x: near, y: from.y };
    }
    if (!band.gaps.some(gap => usable(gap) && !occupied(band, gap))) {
      // All compatible crossings are occupied. Wait clear of the entrances instead of driving through a HUB.
      const waypoint = routeThroughBands(from, goal, [band], halfWidth, height, centerLanes);
      if (side(band, from.x) === 0) return { x: from.x < (band.xMin + band.xMax) / 2 ? band.xMin - halfWidth - 0.8 : band.xMax + halfWidth + 0.8, y: from.y };
      return { x: side(band, from.x) < 0 ? band.xMin - halfWidth - 0.8 : band.xMax + halfWidth + 0.8, y: waypoint.y };
    }
    break; // Plan the nearest crossing first; a distant blocked row must not bypass this one.
  }
  const open = bands.map(band => ({ ...band, gaps: band.gaps.filter(gap => !occupied(band, gap)) }));
  return routeThroughBands(from, goal, open, halfWidth, height, centerLanes);
}
