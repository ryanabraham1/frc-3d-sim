import type { Alliance } from '@engine/coords';
import { inch } from '@engine/units';

// Manual dimensions: ARENA V4 / Game Details V13. Undimensioned poses are marked below;
// see docs/REEFSCAPE.md for source pages and simulation approximations. [CAD] = measured from the official field CAD
// (tools/prepare-2025-field-cad.mjs; the doc lists every measurement that corrected an earlier estimate).
export const FIELD_LENGTH = inch(690.875);
export const FIELD_WIDTH = inch(317);
export const REEF_APOTHEM = inch(65.5) / 2;
export const REEF_X = inch(144) + REEF_APOTHEM;
export const REEF_Y = FIELD_WIDTH / 2;
export const REEF_ZONE_APOTHEM = inch(93.5) / 2;
export const START_LINE = REEF_X + REEF_APOTHEM + inch(88);
export const LEVEL_HEIGHTS = [0, inch(18), inch(31.875), inch(47.625), inch(72)];
export const CORAL_AUTO = [0, 3, 4, 6, 7];
export const CORAL_TELEOP = [0, 2, 3, 4, 5];
export const CORAL_COUNT = 126;
export const ALGAE_COUNT = 18;
export const ALGAE_RADIUS = inch(16.25) / 2;
export const CORAL_RADIUS = inch(4.5) / 2;
export const CORAL_INNER_RADIUS = inch(4) / 2; // §5.7.1: 4 in ID
export const CORAL_LENGTH = inch(11.875);
/** Collider bore of the hollow CORAL (slightly under the 4 in ID so the thin wall is robust in the physics). */
export const CORAL_COLLIDER_INNER = inch(3.7) / 2;
/** §5.3: pipes are 1¼ in Schedule 40 steel (1.66 in OD). */
export const BRANCH_RADIUS = inch(1.66) / 2;
/** [CAD] Horizontal run of an L2/L3 BRANCH from its vertical pipe's axis to its tip (also the straight top of L4). */
export const BRANCH_SEGMENT = 0.2515;
/** [CAD] Distance of the vertical pipes' axes from the REEF centre, along a face's normal. */
export const STEM_RADIUS = 0.527;
export const BRANCH_ANGLE = (35 * Math.PI) / 180;
export const NET_HEIGHT = inch(76);
/** [CAD] Between the NET's two rim pipes. The cloth is 48 in wide but hangs between them as a trough. */
export const NET_WIDTH = 1.016;
export const NET_LENGTH = inch(144);
export const CAGE_OFFSETS = [inch(127.375), inch(84.375), inch(41.5)];
export const CAGE_BOTTOM = { shallow: inch(30.125), deep: inch(3.125) };
export type CageDepth = keyof typeof CAGE_BOTTOM;
// §5.4.1: 2 ft × 7⅜ in cage of four 1 in Sch 40 pipes (1.315 in OD), hung from the 62 in truss.
// A deep cage hangs on 19 chain links; both swing freely.
export const CAGE_SIZE = inch(7.375);
export const CAGE_HEIGHT = inch(24);
export const CAGE_PIPE_RADIUS = inch(1.315) / 2;
/** [CAD] The chain hangs in the eye nut's ring, 5 cm below the 62 in underside of the truss. */
export const CAGE_PIVOT_HEIGHT = 1.512;
export const CAGE_MASS = 8; // [EST] ~13 lb of pipe plus plates.
export const CAGE_POINTS: Record<CageDepth, number> = { shallow: 6, deep: 12 };
// BARGE ZONE §5.2: 46 in deep × 146.5 in long, running from the guardrail toward the center support (Fig. 5-4).
export const BARGE_ZONE_DEPTH = inch(46);
export const BARGE_ZONE_LENGTH = inch(146.5);
// CORAL MARKS, measured from Fig. 6-2 (not dimensioned in the manual text).
export const CORAL_MARK_X = inch(48);
export const CORAL_MARK_DY = inch(72);
export const STATION_MOUTH_HEIGHT = inch(37.5);
export const STATION_MOUTH_WIDTH = inch(76);
/** §5.6.2: 7 in tall opening. */
export const STATION_MOUTH_TALL = inch(7);
/** [CAD] The CHUTE floor rises 35° from horizontal: §5.6.2's "55°" is measured from vertical. */
export const CHUTE_ANGLE = (35 * Math.PI) / 180;
export const CHUTE_LENGTH = 0.33; // [CAD] with CHUTE_LIP, the 0.43 m floor behind the opening
export const COLORS = { blue: 0x236bea, red: 0xe44353, carpet: 0x41444a, coral: 0xf4f0e4, algae: 0x54cbbb, reef: 0x363b42, branch: 0xa663c5, steel: 0xa5b2bd };
export const side = (a: Alliance, x: number, y: number) => a === 'blue' ? { x, y } : { x: FIELD_LENGTH - x, y: FIELD_WIDTH - y };
export const sideYaw = (a: Alliance, yaw: number) => yaw + (a === 'blue' ? 0 : Math.PI);
export const reefCenter = (a: Alliance) => side(a, REEF_X, REEF_Y);
// [CAD] Centre of the PROCESSOR opening (= AprilTag 16 / 3).
export const processor = (a: Alliance) => side(a, 5.9875, 0);
// [CAD] CORAL STATION walls clip each corner; the 54° normal faces into the FIELD. Mouth points lie on the wall face,
// 7 mm behind AprilTags 12 / 13 (1 / 2).
const STATION_NORMAL = (54 * Math.PI) / 180;
export const STATION_WALL_LENGTH = 2.026;
export const stations = (a: Alliance) => [
  { ...side(a, 0.847, 0.6497), yaw: sideYaw(a, STATION_NORMAL) },
  { ...side(a, 0.847, FIELD_WIDTH - 0.6497), yaw: sideYaw(a, -STATION_NORMAL) },
];
/** [CAD] Half length of the gap between the two NETs' inner ends is 0.165 m: centres 1.994 m from the barge's middle. */
export const netCenter = (a: Alliance) => side(a, FIELD_LENGTH / 2, FIELD_WIDTH / 2 + 1.994);
export const coralMarks = (a: Alliance) => [-1, 0, 1].map((k) => side(a, CORAL_MARK_X, REEF_Y + k * CORAL_MARK_DY));
export const cage = (a: Alliance, station: number) => side(a, FIELD_LENGTH / 2, FIELD_WIDTH / 2 + CAGE_OFFSETS[station - 1]);

export function branchPoint(a: Alliance, face: number, branch: number, level: number) {
  const angle = face * Math.PI / 3;
  // §5.3 insets are to the pipe's outer surface and the heights to its highest point; this is the centre of the pipe's
  // end [CAD: r 0.781 / 0.7785 m, z 0.792 / 1.196 / 1.829 m].
  const r = REEF_APOTHEM - (level === 4 ? inch(1.125) + BRANCH_RADIUS : inch(1.625) + BRANCH_RADIUS * Math.sin(BRANCH_ANGLE));
  const tangent = (branch === 0 ? -1 : 1) * inch(13) / 2; // Pipe center spacing, manual §5.3 p24.
  const p = side(a, REEF_X + Math.cos(angle) * r - Math.sin(angle) * tangent, REEF_Y + Math.sin(angle) * r + Math.cos(angle) * tangent);
  return { ...p, z: LEVEL_HEIGHTS[level] - (level === 4 ? 0 : BRANCH_RADIUS * Math.cos(BRANCH_ANGLE)), yaw: sideYaw(a, angle) };
}

export function nearestFace(a: Alliance, p: { x: number; y: number }): number {
  const c = reefCenter(a);
  const angle = Math.atan2(p.y - c.y, p.x - c.x) - (a === 'red' ? Math.PI : 0);
  return ((Math.round(angle / (Math.PI / 3)) % 6) + 6) % 6;
}

/** Field-frame y range of an alliance's BARGE ZONE (blue: the +y half of the barge). */
export function bargeZoneY(a: Alliance): [number, number] {
  return a === 'blue' ? [FIELD_WIDTH - BARGE_ZONE_LENGTH, FIELD_WIDTH] : [0, BARGE_ZONE_LENGTH];
}

/** Conservative oriented-box/hexagon overlap test, including bumper projection on each face. */
export function inReefZone(a: Alliance, p: { x: number; y: number; yaw: number }, length: number, width: number): boolean {
  const c = reefCenter(a);
  for (let f = 0; f < 6; f++) {
    const t = f * Math.PI / 3;
    const extent = Math.abs(Math.cos(p.yaw - t)) * length / 2 + Math.abs(Math.sin(p.yaw - t)) * width / 2;
    if ((p.x - c.x) * Math.cos(t) + (p.y - c.y) * Math.sin(t) > REEF_ZONE_APOTHEM + extent) return false;
  }
  return true;
}

/** Unit vector for a field yaw/pitch (pitch + = up). */
export function dir3(yaw: number, pitch: number) {
  return { x: Math.cos(yaw) * Math.cos(pitch), y: Math.sin(yaw) * Math.cos(pitch), z: Math.sin(pitch) };
}

/**
 * A BRANCH as a segment along its axis: `tip` (centre of the pipe's end) and `base` (where it meets its vertical pipe).
 * L2/L3 rise at 35° toward the outside; L4 is vertical.
 */
export function branchSegment(a: Alliance, face: number, branch: number, level: number) {
  const tip = branchPoint(a, face, branch, level);
  const out = tip.yaw; // outward normal of the face
  const base = level === 4
    ? { x: tip.x, y: tip.y, z: tip.z - BRANCH_SEGMENT }
    : { x: tip.x - Math.cos(out) * BRANCH_SEGMENT, y: tip.y - Math.sin(out) * BRANCH_SEGMENT, z: tip.z - Math.tan(BRANCH_ANGLE) * BRANCH_SEGMENT };
  return { tip, base };
}

/**
 * Where a CORAL must start to slide onto a BRANCH, and which way it travels. L2/L3: coaxial with the BRANCH,
 * beyond its tip, moving inward-down; L4: straight above the vertical pipe, moving down; L1: over the trough,
 * lying along the face (axis tangent), moving inward.
 */
export function coralApproach(a: Alliance, face: number, branch: number, level: number, along?: number) {
  const angle = sideYaw(a, face * Math.PI / 3);
  if (level === 1) {
    const c = reefCenter(a), r = REEF_APOTHEM - 0.07, t = along ?? (branch === 0 ? -1 : 1) * inch(6.5);
    const pos = { x: c.x + Math.cos(angle) * r - Math.sin(angle) * t, y: c.y + Math.sin(angle) * r + Math.cos(angle) * t, z: LEVEL_HEIGHTS[1] + CORAL_RADIUS + 0.09 };
    return { pos, travel: dir3(angle + Math.PI, 0), axis: dir3(angle + Math.PI / 2, 0), faceYaw: angle };
  }
  const { tip } = branchSegment(a, face, branch, level);
  const travel = level === 4 ? { x: 0, y: 0, z: -1 } : dir3(angle + Math.PI, -BRANCH_ANGLE);
  // The end effector lets go with the CORAL nose just short of the BRANCH tip.
  const back = CORAL_LENGTH / 2 + 0.006;
  const pos = { x: tip.x - travel.x * back, y: tip.y - travel.y * back, z: tip.z - travel.z * back };
  return { pos, travel, axis: travel, faceYaw: angle };
}

/**
 * [CAD] Level of the ALGAE staged on a face: low (L2) on the face toward midfield and every other one from there
 * (AprilTags 17, 19, 21 / 6, 8, 10), high (L3) on the face toward the driver stations and its alternates.
 */
export const stagedAlgaeLevel = (face: number): 2 | 3 => (face % 2 === 0 ? 2 : 3);

/**
 * Places along a face (m from its middle) to set down L1 CORAL. End-on, a tube reaches past the pipes' feet, so it goes
 * between them or outside them (not so far out that it overhangs the corner); lying across, two fit side by side, two rows deep, and more stack on top.
 */
export const TROUGH_SLOTS = { end: [0, -0.265, 0.265, -0.08, 0.08], across: [-0.175, 0.175] } as const;

/**
 * CORAL STATION CHUTE: point on the chute floor `up` meters (along the floor) above the opening's bottom edge,
 * `along` meters across it. The floor is one straight 35° slope [CAD], in two parts only so that callers can tell the
 * exit lip from the rest.
 */
export const CHUTE_LIP = 0.1;
export const CHUTE_LIP_ANGLE = (35 * Math.PI) / 180;
export function chutePoint(station: { x: number; y: number; yaw: number }, along: number, up: number) {
  const nx = Math.cos(station.yaw), ny = Math.sin(station.yaw), tx = -ny, ty = nx;
  const lip = Math.min(up, CHUTE_LIP), slope = Math.max(0, up - CHUTE_LIP);
  const back = lip * Math.cos(CHUTE_LIP_ANGLE) + slope * Math.cos(CHUTE_ANGLE);
  const z = STATION_MOUTH_HEIGHT + lip * Math.sin(CHUTE_LIP_ANGLE) + slope * Math.sin(CHUTE_ANGLE);
  return { x: station.x - nx * back + tx * along, y: station.y - ny * back + ty * along, z };
}

/** [CAD] BARGE truss: one box beam on three square columns (the outer two stand outside the guardrails). */
export const TRUSS = { half: 0.153, bottom: 1.576, top: 1.881, halfLength: 4.448, columns: [-4.287, 0, 4.287] } as const;

/** [CAD] Rim pipes of the NET trough, and the plates closing its ends (y offsets from the barge's middle). */
export const NET_RIM = { x: 0.508, z: 2.224, radius: 0.015 } as const;
export const NET_PLATES = { divider: { y: 0.156, top: 2.567 }, end: { y: 3.824, top: 2.262 }, half: 0.559, bottom: 1.884 } as const;
/** [CAD] Height of the hanging NET against distance from the barge's centre line. */
const NET_PROFILE: readonly [number, number][] = [[0, 1.908], [0.05, 1.910], [0.10, 1.917], [0.15, 1.927], [0.20, 1.943], [0.25, 1.963], [0.30, 1.990], [0.35, 2.023], [0.40, 2.065], [0.45, 2.118], [0.50, 2.189], [0.508, 2.209]];
export function netSurface(dx: number): number {
  const d = Math.abs(dx);
  for (let i = 1; i < NET_PROFILE.length; i++) {
    const [x1, z1] = NET_PROFILE[i], [x0, z0] = NET_PROFILE[i - 1];
    if (d <= x1) return z0 + (z1 - z0) * (d - x0) / (x1 - x0);
  }
  return NET_PROFILE[NET_PROFILE.length - 1][1];
}

/**
 * [CAD] REEF trough section (distance from the centre along a face's normal, height): the 18 in front lip, then a
 * surface that rises 15° toward the REEF, a low inner wall, and the deck the pipes stand on with a clear cone over it.
 */
export const TROUGH = { lipOuter: REEF_APOTHEM, lipInner: REEF_APOTHEM - 0.02, low: 0.406, inner: 0.584, high: 0.468, deck: 0.518, coneRadius: 0.48, coneTop: 0.794 } as const;

/** [CAD] PROCESSOR AREA beside the wall: 90 in along the guardrail, 43 3/8 in deep including tape (§5.2). */
export const PROCESSOR_AREA = { x0: 5.587, x1: 7.873, depth: 1.161 } as const;

/** AprilTag centres and headings (degrees): WPILib's 2025 welded layout, which the CAD matches. BARGE tags look 30° down. */
export const APRIL_TAGS: readonly { id: number; x: number; y: number; z: number; yaw: number; down?: number }[] = [
  { id: 1, x: 16.697198, y: 0.65532, z: 1.4859, yaw: 126 }, { id: 2, x: 16.697198, y: 7.39648, z: 1.4859, yaw: 234 },
  { id: 3, x: 11.56081, y: 8.05561, z: 1.30175, yaw: 270 },
  { id: 4, x: 9.27608, y: 6.137656, z: 1.867916, yaw: 0, down: 30 }, { id: 5, x: 9.27608, y: 1.914906, z: 1.867916, yaw: 0, down: 30 },
  { id: 6, x: 13.474446, y: 3.306318, z: 0.308102, yaw: 300 }, { id: 7, x: 13.890498, y: 4.0259, z: 0.308102, yaw: 0 },
  { id: 8, x: 13.474446, y: 4.745482, z: 0.308102, yaw: 60 }, { id: 9, x: 12.643358, y: 4.745482, z: 0.308102, yaw: 120 },
  { id: 10, x: 12.227306, y: 4.0259, z: 0.308102, yaw: 180 }, { id: 11, x: 12.643358, y: 3.306318, z: 0.308102, yaw: 240 },
  { id: 12, x: 0.851154, y: 0.65532, z: 1.4859, yaw: 54 }, { id: 13, x: 0.851154, y: 7.39648, z: 1.4859, yaw: 306 },
  { id: 14, x: 8.272272, y: 6.137656, z: 1.867916, yaw: 180, down: 30 }, { id: 15, x: 8.272272, y: 1.914906, z: 1.867916, yaw: 180, down: 30 },
  { id: 16, x: 5.987542, y: -0.00381, z: 1.30175, yaw: 90 },
  { id: 17, x: 4.073906, y: 3.306318, z: 0.308102, yaw: 240 }, { id: 18, x: 3.6576, y: 4.0259, z: 0.308102, yaw: 180 },
  { id: 19, x: 4.073906, y: 4.745482, z: 0.308102, yaw: 120 }, { id: 20, x: 4.90474, y: 4.745482, z: 0.308102, yaw: 60 },
  { id: 21, x: 5.321046, y: 4.0259, z: 0.308102, yaw: 0 }, { id: 22, x: 4.90474, y: 3.306318, z: 0.308102, yaw: 300 },
];
