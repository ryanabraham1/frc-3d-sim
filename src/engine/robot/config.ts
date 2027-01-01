import { inch, lb } from '../units';
import type { DriveSpec } from './drivetrainSpec';

/** +1 = chassis front, -1 = back, for the floor intake (default back, opposite the scoring mechanism). */
export function groundSideSign(c: RobotConfig): 1 | -1 {
  return c.intake.groundSide === 'front' ? 1 : -1;
}

/** +1 = chassis front, -1 = back, for the human-player station intake (funnel / hopper mouth). */
export function stationSideSign(c: RobotConfig): 1 | -1 {
  return c.intake.stationSide === 'back' ? -1 : 1;
}

/** Yaw (robot frame, + = left) the station intake faces, and half the chassis depth that way. */
export function stationFace(c: RobotConfig): { yaw: number; half: number } {
  const yaw = c.intake.stationYaw ?? (stationSideSign(c) > 0 ? 0 : Math.PI), fp = footprint(c);
  return { yaw, half: (Math.abs(Math.cos(yaw)) * fp.length + Math.abs(Math.sin(yaw)) * fp.width) / 2 };
}

/** Lowest a folding hopper top can be pushed with `count` FUEL under it: 0 = flat on the box, 1 = held right up. */
export function foldedFloor(c: RobotConfig, count: number): number {
  const f = c.hopperFolds;
  return f ? Math.min(1, Math.max(0, (count - f.flatCount) / Math.max(1, c.hopperCapacity - f.flatCount))) : 0;
}

/** Loaded envelope; fixed mechanism/launcher height remains unchanged. */
export function loadedRobotHeight(c: RobotConfig, count: number): number {
  if (c.hopperFolds) return c.height + (c.hopperFolds.fullHeight - c.height) * foldedFloor(c, count);
  const e = c.hopperExpansion;
  if (!e) return c.height;
  const sl = e.slack;
  if (sl && count <= sl.count) return c.height + (sl.height - c.height) * Math.min(1, Math.max(0, (count - e.startCount) / Math.max(1, sl.count - e.startCount)));
  if (sl) return sl.height + (e.fullHeight - sl.height) * Math.min(1, (count - sl.count) / Math.max(1, c.hopperCapacity - sl.count));
  const fill = Math.min(1, Math.max(0, (count - e.startCount) / Math.max(1, c.hopperCapacity - e.startCount)));
  return c.height + (e.fullHeight - c.height) * fill;
}

/** Footprint of a stretching hopper net (robot frame): centered at `cx`, half extents `sx` (along x) and `sz`. */
export function hopperNetArea(c: RobotConfig): { cx: number; sx: number; sz: number } {
  if (c.hopperFolds) return c.hopperFolds.area;
  if (c.hopperExpansion?.area) return c.hopperExpansion.area;
  return { cx: -c.frameLength * 0.1, sx: c.frameLength * 0.38, sz: c.frameWidth * 0.46 };
}

/** Ceiling of a FUEL bin under a stretching net; `setStretch` (0 = slack at the rim, 1 = fully stretched) follows the net. */
export type NetCeiling = ((x: number, z: number) => number) & { setStretch(f: number): void };

/**
 * Foam FUEL packs tighter than hard spheres: a ball in a loaded hopper takes the room of a sphere this fraction of its
 * radius (the drawn pile and the physical hopper both pack at it). [EST: 5.91 in foam ball, ~0.6 in squash under load]
 */
export const FUEL_PACK_RADIUS = 0.9;

/** Robot height limit the dome may not pass (30 in, the REBUILT R104 limit; also a sane cap for other seasons). */
export const NET_HEIGHT_LIMIT = 0.762;

/** Shape of an elastic net over a hopper: m(u, v) = sqrt(sqrt(1 - u²) · sqrt(1 - v²)) on the normalised net area. */
export function netDomeShape(u: number, v: number): number {
  return Math.sqrt(Math.sqrt(Math.max(0, 1 - u * u)) * Math.sqrt(Math.max(0, 1 - v * v)));
}

/**
 * The stretched net's dome: lift above the rim at normalised (u, v) ∈ [-1, 1]². Area-normalised: the scale is chosen
 * so the AVERAGE lift over the net equals `fullHeight - rim` (the net holds that much extra volume), while each point
 * is capped at the robot height limit. So the middle peaks well above the average and the edges stay tied at the rim,
 * as a real elastic net loaded from below does (not a flat lid at fullHeight).
 */
export function netDomeLift(c: RobotConfig, rim = c.height, limit = NET_HEIGHT_LIMIT): (u: number, v: number) => number {
  const e = c.hopperExpansion;
  const target = Math.max(0, (e?.fullHeight ?? rim) - rim), cap = Math.max(0, limit - rim);
  if (target <= 0) return () => 0;
  const N = 24, mean = (scale: number) => {
    let sum = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) sum += Math.min(cap, scale * netDomeShape((i + .5) / N * 2 - 1, (j + .5) / N * 2 - 1));
    return sum / (N * N);
  };
  let lo = target, hi = target * 8;
  if (mean(hi) < target) lo = hi; // the cap can't hold the requested average: as full as the limit allows
  else for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (mean(mid) < target) lo = mid; else hi = mid; }
  const scale = lo;
  return (u, v) => Math.min(cap, scale * netDomeShape(u, v));
}

/**
 * Highest a FUEL top can reach under the net: the rigid `rim` plus the area-normalised dome (netDomeLift), the same
 * shape the drawn net takes when full. `setStretch` scales the dome (1 = full stretch, the default); the net itself is
 * drawn over the balls actually under it, so the pile decides how far it bulges.
 */
export function hopperNetCeiling(c: RobotConfig, rim = c.height): NetCeiling {
  const e = c.hopperExpansion, a = hopperNetArea(c);
  const lift = netDomeLift(c, rim);
  let stretch = 1;
  const ceiling = (x: number, z: number): number => {
    if (!e || e.mechanism === 'telescoping') return rim;
    const u = (x - a.cx) / a.sx, v = z / a.sz;
    if (Math.abs(u) >= 1 || Math.abs(v) >= 1) return rim;
    return rim + lift(u, v) * stretch;
  };
  return Object.assign(ceiling, { setStretch(f: number) { stretch = Math.min(1, Math.max(0, f)); } });
}


export type AimAssist = 'full' | 'speed' | 'off';

/** Everything that defines a simulated robot. All values SI. */
export interface RobotConfig {
  teamNumber: number;
  /** Frame (ROBOT PERIMETER) length along robot forward axis. */
  frameLength: number;
  frameWidth: number;
  bumperThickness: number;
  /** Bumper bottom/top heights above floor. */
  bumperBottom: number;
  bumperTop: number;
  /** Overall robot height (must respect the season's height limit). */
  height: number;
  mass: number;
  maxSpeed: number;
  maxAccel: number;
  maxOmega: number;
  drive: 'swerve' | 'tank';
  /** Real drive hardware `maxSpeed` / `maxAccel` were derived from (drivetrainSpec.ts). Informational. */
  drivetrain?: DriveSpec;
  /**
   * Static friction coefficient of the drive tread on carpet — with `mass` it caps how hard the robot can push or
   * resist a push (μ·m·g). Default DEFAULT_WHEEL_COF. [EST: blue nitrile ≈ 1.1–1.2, Colson ≈ 1.0, worn ≈ 0.9]
   */
  wheelCOF?: number;

  intake: {
    enabled: boolean;
    /** Optional primary/secondary piece pickup capabilities for mixed-piece seasons. */
    primary?: boolean;
    secondary?: boolean;
    /** Width of the intake mouth. */
    width: number;
    /** How far past the front bumper pieces are grabbed. */
    reach: number;
    /** Max piece center height that can be grabbed. */
    maxHeight: number;
    /**
     * Intake throughput in pieces per second (a real robot's roller/conveyor can only swallow so fast). Unset = no
     * limit, which is how the generic presets behave.
     */
    rate?: number;
    /**
     * Floor pickup (e.g. an under-bumper roller). Default true. False = the robot can only take pieces a human
     * player feeds it (see `station`) — one of the main archetype trade-offs every season.
     */
    ground?: boolean;
    /** Floor mouth yaw in robot coordinates; supports side-mounted CAD intakes. */
    groundYaw?: number;
    /** Separate floor mouth for ALGAE (REEFSCAPE) when it is not on the CORAL ground intake's side. Default: same mouth as `groundYaw`/`groundSide`. */
    algaeGroundYaw?: number;
    algaeGroundSide?: 'front' | 'back';
    /**
     * Which face of the chassis the floor intake is on. Default 'back': the scoring mechanism (launcher, elevator,
     * arm) faces front, and real robots put the intake on the opposite face so they can collect with their back to
     * the goal and turn to score.
     */
    groundSide?: 'front' | 'back';
    /**
     * Takes pieces straight from a human-player station while they fall/roll out of it: a funnel, hopper mouth
     * or shooter intake at the top of the robot. Captures airborne pieces entering the zone at `stationSide`.
     */
    station?: boolean;
    stationSide?: 'front' | 'back';
    /** Station mouth yaw in robot coordinates (+ = left), for a robot fed from its side (2025 111). Overrides `stationSide`. */
    stationYaw?: number;
  };
  /** Optional flexible hopper roof: starts bulging above this load, reaches fullHeight at capacity. */
  /** A net / fabric cover over the hopper keeps FUEL in through tips and hits (no spilling). */
  hopperCovered?: boolean;
  /**
   * The hopper's sprung top stands `fullHeight` tall over a box `height` tall (9128's "Hopper Flopper"). Nothing drives it: a
   * low overhead the robot runs into pushes it down (see `RobotModel.roofline`) as far as the FUEL under it lets it. Up to
   * `flatCount` FUEL fit in the box, so it folds flat; more hold it up, and at capacity it can't fold at all.
   */
  hopperFolds?: { flatCount: number; fullHeight: number; area: { cx: number; sx: number; sz: number } };
  hopperExpansion?: { startCount: number; fullHeight: number; /** Net still slack up to `count` FUEL, only `height` tall there; stretches to fullHeight beyond. */ slack?: { count: number; height: number }; mechanism?: 'telescoping'; area?: { cx: number; sx: number; sz: number } };
  /**
   * Optional defensive SHOT BLOCKER: a panel hinged on the top edge of the intake side (so it extends over the same
   * side as the intake) that swings out and up over an adjacent robot's shooter. `reach` = horizontal extension past
   * the frame perimeter, `rise` = how far its outer edge ends above `height`, `seconds` = deploy/stow time.
   * `lift`: the shield is the box's end panel, which rides up on a riser (a solid wall) and tips out flat at `rise`.
   */
  shotBlocker?: { reach: number; rise: number; width: number; seconds: number; mechanism?: 'lift' };
  hopperCapacity: number;
  preload: number;

  launcher: {
    enabled: boolean;
    /** Pieces per second. */
    rate: number;
    /** Launch elevation used when aim assist is off. */
    angle: number;
    /** Adjustable hood range used by aim assist (set min = max for a fixed hood). */
    minAngle: number;
    maxAngle: number;
    minSpeed: number;
    maxSpeed: number;
    /** Exit height above floor. */
    height: number;
    /** Fixed height offset (m) of the drawn hood assembly from where the model draws it (see seasons' HOOD_SEAT). */
    hoodSeat?: number;
    /** True = turret can yaw independently of the drivetrain. */
    turret: boolean;
    /**
     * Number of side-by-side exits across the front of the robot (default 1). A "dumper" has a shooter as wide as the
     * robot with several exits (e.g. 4). With `unevenFeed` it empties as one rope of side-by-side clumps (`DumperStream`).
     * `rate` is the total shots/s across all exits, so throughput is unchanged.
     * Incompatible with a turret.
     */
    exits?: number;
    /** Loose hopper feed: uneven shot spacing and exit order, with the same mean feed interval. */
    unevenFeed?: boolean;
    /** Separate turret centers (meters, chassis frame; side positive left). Share aim, alternate shots. */
    mounts?: { forward: number; side: number }[];
    /** Throat offset ahead of each turret center; rotates with turret yaw. */
    muzzleForward?: number;
    /**
     * The shooter throws FUEL out the BACK of the frame (the intake end), from the same exit spot: the robot lines up
     * with its intake facing the target. Chassis-aimed robots only.
     */
    reversed?: boolean;
    /**
     * Pieces leave from the real launcher height even when that is inside the robot's collision box (a hopper robot
     * throwing loose balls out of its drum), passing through robots until clear of the chassis. Default: pieces spawn
     * above the box.
     */
    exitInside?: boolean;
    /** Chassis-aimed (auto-align) robots hold fire until pointed within this many radians of the target (default 0.05 ≈ 3°). */
    alignTolerance?: number;
    /** Distance between the outermost exits as a fraction of the frame width (default 0.8). */
    exitSpan?: number;
    /**
     * How far ahead of the robot center (m) a chassis-mounted launcher's pieces leave, where the model's shooter really
     * throws them from. Default: 40% of the frame length for a multi-exit dumper, 18% for a single launcher.
     */
    exitForward?: number;
    /** 1-sigma random error (radians) applied to yaw & pitch. */
    spread: number;
    /** 1-sigma random speed error (fraction). */
    speedError: number;
    /** Manual speed when aim assist is off. */
    manualSpeed: number;
  };
  aimAssist: AimAssist;
  /**
   * Chassis auto-align for robots without a turret: while shooting/passing, the drive heading is servoed onto the
   * target (the driver keeps translation) and the robot fires only once aligned — the swerve "aim at speaker" /
   * "heading lock" feature most non-turret shooters had.
   */
  autoAlign?: boolean;
  /** Season-specific archetype options (keys defined by the season module). */
  options?: Record<string, string | number | boolean>;
  /**
   * Visual model of a real team's robot (`registerRobotModel` id, see src/engine/robot/models.ts). Purely visual:
   * everything the robot can do still comes from the rest of this config. Unset = the generic robot.
   */
  model?: string;
  /** Registered model drawn when no team's is picked: the season's own archetype robot, built from this config ('' = bare box). */
  bodyModel?: string;

  /** Optional elevator/placement mechanism; level heights are defined by the season. */
  placement?: {
    enabled: boolean;
    maxLevel: number;
    liftSpeed: number;
    /** Mechanism reach beyond the frame perimeter, in meters. */
    reach: number;
    cycleSeconds: number;
    harvestSeconds: number;
    /**
     * Which chassis faces the scorer places on: 'front' (+x, the usual elevator end effector) or 'sides' (an arm that
     * swings out to either side, e.g. 2025 1778 SubZero, so the robot lines up side-on) or 'ends' (an arm that
     * flips over the top to score off the front or the back, e.g. 2025 1690 WHISPER). Default 'front'.
     */
    scoreSide?: 'front' | 'sides' | 'ends';
    /**
     * Where the end effector holds the piece relative to the robot center, robot frame (m; x forward, y left). Only
     * the part across the scoring direction matters: an arm mounted behind the elevator (2025 1778, 581) or a claw off
     * to one side (2025 1678) releases off-center, so auto-align shifts the robot to put the tool on the BRANCH.
     */
    toolOffset?: [number, number];
    /** The same for the ALGAE holder when it is not in line with the CORAL one (2025 111: 6.5 in apart). Default: `toolOffset`. */
    algaeToolOffset?: [number, number];
    /** For a `sides` scorer that only ever places off one side (2025 111: its floor intake is on the other). */
    onlySide?: 'left' | 'right';
    /** How CORAL lies when this robot's tool sets it in the L1 trough: across the face, or end-on (the tool can't turn it). Unset = across. */
    trough?: 'across' | 'end';
    /** `intake`: with L1 selected, CORAL collected off the carpet stays in the floor intake, which scores it with that side to the REEF. */
    troughFrom?: 'tool' | 'intake';
    /** Auto-align keeps the bumper this far (m) from the REEF until the mechanism is in place: an arm that swings out past the bumper on its way up. */
    raiseGap?: number;
    /** Bumper to REEF (m) while the floor intake scores L1: room for an intake that hangs out over the bumper. */
    troughGap?: number;
    /** Per level (index 0 = L1): how far out from its center the robot holds the CORAL to score, so auto-align stands that far off. Unset = as close as the bumpers allow. */
    standoff?: readonly (number | undefined)[];
    /** The end that feeds the PROCESSOR, for a mechanism that only gets that low on one end (`scoreSide` `ends`). */
    processorSide?: 'back';
    /** The mechanism drops ALGAE into the NET over its own back (2025 190: the claw stands up and opens backward). */
    netSide?: 'back';
    /** Seconds to hand a floor-intaken piece from the ground intake to the end effector (0 = it intakes directly). */
    handoffSeconds?: number;
  };
  /** Processor feeding can be available independently of a projectile launcher. */
  processor?: { enabled: boolean };

  climber: {
    /** Highest level this robot can reach (0 = no climber). */
    maxLevel: number;
    /** Seconds to rise one level. */
    secondsPerLevel: number;
    /** Optional total rise time for cage games, independent of the cage's point value. */
    secondsToClimb?: number;
    /** Deployed cage contact in robot-local visual X/Z meters; omitted uses the generic front climber. */
    gripOffset?: [number,number];
    /** How the climber holds a hanging element (see `GripStyle` in field/climbGrip.ts); omitted picks by game. */
    grip?: 'rollers' | 'hooks';
    /** Seconds from catching the pipe/bar to latched (roller pull-in or hooks seating). */
    latchSeconds?: number;
    /** 0..1: how nearly the climber brings the chain over the robot's CG (1 = hangs level, 0 = hangs off its side; default 0.8). */
    balance?: number;
  };
}

/**
 * The end effector's offset across the scoring direction (m, + = 90° counter-clockwise of it) when it scores `side`
 * quarter turns from the front (`placement.toolOffset`): an arm behind the elevator sits aft of center on either side.
 */
export function toolLateral(c: RobotConfig, side: number, algae = false): number {
  const o = (algae ? c.placement?.algaeToolOffset : undefined) ?? c.placement?.toolOffset;
  if (!o) return 0;
  const a = side * Math.PI / 2;
  return -o[0] * Math.sin(a) + o[1] * Math.cos(a);
}

/** Lateral offsets (m, robot frame; + = robot left) of the launcher's exits: one at the center, or `exits` spread evenly. */
export function launcherExitOffsets(c: RobotConfig): number[] {
  if (c.launcher.turret && c.launcher.mounts?.length) return c.launcher.mounts.map(m => m.side);
  const n = Math.max(1, Math.round(c.launcher.exits ?? 1));
  if (n === 1) return [0];
  const span = c.frameWidth * (c.launcher.exitSpan ?? 0.8);
  return Array.from({ length: n }, (_, i) => -span / 2 + (span * i) / (n - 1));
}

/** Tread friction when a config doesn't set `wheelCOF`. [EST: new blue nitrile on FRC carpet] */
export const DEFAULT_WHEEL_COF = 1.2;

/** Generic defaults; seasons override via their own robotDefaults. */
export const DEFAULT_ROBOT: RobotConfig = {
  teamNumber: 9999,
  frameLength: inch(27),
  frameWidth: inch(27),
  bumperThickness: inch(3.5),
  bumperBottom: inch(1.5),
  bumperTop: inch(6.5),
  height: inch(20),
  mass: lb(125),
  maxSpeed: 4.5,
  maxAccel: 9,
  maxOmega: 2.2 * Math.PI,
  drive: 'swerve',
  intake: { enabled: true, width: inch(24), reach: inch(6), maxHeight: inch(8) },
  hopperCapacity: 40,
  preload: 8,
  launcher: {
    enabled: true,
    rate: 8,
    angle: (62 * Math.PI) / 180,
    minAngle: (45 * Math.PI) / 180,
    maxAngle: (82 * Math.PI) / 180,
    minSpeed: 4,
    maxSpeed: 14,
    height: inch(20),
    turret: true,
    spread: 0.012,
    speedError: 0.015,
    manualSpeed: 8.5,
  },
  aimAssist: 'full',
  climber: { maxLevel: 3, secondsPerLevel: 1.8 },
};

export function cloneConfig(c: RobotConfig): RobotConfig {
  return JSON.parse(JSON.stringify(c)) as RobotConfig;
}

/** Outer footprint (with bumpers). */
export function footprint(c: RobotConfig): { length: number; width: number } {
  return { length: c.frameLength + 2 * c.bumperThickness, width: c.frameWidth + 2 * c.bumperThickness };
}

/** Clamp a user-edited config to sane/legal values given a season height limit. */
export function sanitizeConfig(c: RobotConfig, maxHeight: number, maxPerimeter?: number): RobotConfig {
  const out = cloneConfig(c);
  out.height = Math.min(Math.max(out.height, out.bumperTop + 0.05), maxHeight);
  out.frameLength = Math.min(Math.max(out.frameLength, inch(18)), inch(40));
  out.frameWidth = Math.min(Math.max(out.frameWidth, inch(18)), inch(40));
  if (maxPerimeter) {
    const per = 2 * (out.frameLength + out.frameWidth);
    if (per > maxPerimeter) {
      const k = maxPerimeter / per;
      out.frameLength *= k;
      out.frameWidth *= k;
    }
  }
  out.mass = Math.min(Math.max(out.mass, lb(50)), lb(160));
  if (out.wheelCOF !== undefined) out.wheelCOF = Math.min(Math.max(out.wheelCOF, 0.5), 1.6);
  out.hopperCapacity = Math.max(0, Math.round(out.hopperCapacity));
  if (out.hopperExpansion) {
    const e = out.hopperExpansion;
    e.startCount = Number.isFinite(e.startCount) ? Math.max(0, Math.min(out.hopperCapacity - 1, e.startCount)) : out.hopperCapacity - 1;
    e.fullHeight = Number.isFinite(e.fullHeight) ? Math.max(out.height, Math.min(maxHeight, e.fullHeight)) : out.height;
    if (e.area && (!Number.isFinite(e.area.cx) || !Number.isFinite(e.area.sx) || !Number.isFinite(e.area.sz) || e.area.sx <= 0 || e.area.sz <= 0)) delete e.area;
  }
  if (typeof out.hopperFolds !== 'object') delete out.hopperFolds; // older saves only had a flag
  else {
    const f = out.hopperFolds;
    f.flatCount = Math.max(0, Math.min(out.hopperCapacity - 1, f.flatCount)); f.fullHeight = Math.max(out.height, Math.min(maxHeight, f.fullHeight));
  }
  if (out.shotBlocker) {
    const b = out.shotBlocker;
    b.rise = Math.min(Math.max(0, b.rise), maxHeight - out.height);
    b.reach = Math.max(0.05, b.reach);
    b.width = Math.min(Math.max(0.1, b.width), out.frameWidth);
    b.seconds = Math.max(0.05, b.seconds);
  }
  out.preload = Math.min(Math.max(0, Math.round(out.preload)), out.hopperCapacity);
  if (out.launcher.mounts) {
    out.launcher.mounts = out.launcher.mounts.filter(m => Number.isFinite(m.forward) && Number.isFinite(m.side)).slice(0,4)
      .map(m => ({ forward: Math.max(-out.frameLength/2,Math.min(out.frameLength/2,m.forward)), side: Math.max(-out.frameWidth/2,Math.min(out.frameWidth/2,m.side)) }));
    if (!out.launcher.mounts.length) delete out.launcher.mounts;
  }
  if (out.launcher.exitForward !== undefined) out.launcher.exitForward = Number.isFinite(out.launcher.exitForward) ? Math.max(-out.frameLength/2,Math.min(out.frameLength/2,out.launcher.exitForward)) : undefined;
  if (out.launcher.muzzleForward !== undefined) out.launcher.muzzleForward = Number.isFinite(out.launcher.muzzleForward) ? Math.max(-out.frameLength / 4, Math.min(out.frameLength / 2, out.launcher.muzzleForward)) : 0;
  out.launcher.height = Math.min(out.launcher.height, out.height);
  return out;
}
