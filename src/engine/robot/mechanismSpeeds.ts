/**
 * How fast each real team robot's mechanisms move. One entry per robot, read by both the drawn joints (`scoringJoint`
 * helpers in scoringReadiness.ts) and whatever gates play (turret / hood axes in robot.ts, the 2025 lift in rules.ts), so
 * the two can't disagree. Sources, confidence and what is still estimated: docs/MECHANISM-SPEEDS.md.
 *
 * A mechanism that is missing here has no published speed: it keeps the season's shared estimate. `[EST]` marks numbers
 * that are derived (gearing and motor free speed, an assumed travel) rather than published.
 */
export interface AxisSpeed {
  /** Top speed (rad/s or m/s; share of the travel per second for `intake`). */
  v: number;
  /** Acceleration, same unit per second. */
  a: number;
  /** Slower limits on the way down / back (1706's elevator). */
  down?: { v: number; a: number };
}

export interface RobotSpeeds {
  turret?: AxisSpeed;
  hood?: AxisSpeed;
  /** Elevator carriage, along its rails (m). */
  elevator?: AxisSpeed;
  /** Telescoping arm (m). */
  extension?: AxisSpeed;
  /** Shooter pivot or scoring arm. */
  arm?: AxisSpeed;
  wrist?: AxisSpeed;
  /** Floor intake, stowed to deployed, as a share of its travel. */
  intake?: AxisSpeed;
  /** Second floor intake or ALGAE pads, as a share of its travel. */
  algaeIntake?: AxisSpeed;
  /** Seconds to lift off the carpet onto the chain. */
  climb?: number;
  /** Seconds an intake takes to come all the way in while shooting. */
  compact?: number;
  /** Dye-rotor / spindexer floor while feeding (rad/s). */
  rotor?: number;
}
export type Axis = { [K in keyof RobotSpeeds]-?: NonNullable<RobotSpeeds[K]> extends AxisSpeed ? K : never }[keyof RobotSpeeds];

const DEG = Math.PI / 180, TURN = 2 * Math.PI;
/** Degrees per second, degrees per second². */
const deg = (v: number, a: number): AxisSpeed => ({ v: v * DEG, a: a * DEG });
/** A move of `travel` that takes `time` in all under a top speed of `v`: the acceleration that makes a trapezoid of it. */
const timed = (v: number, travel: number, time: number): AxisSpeed => {
  const cruise = time > travel / v ? v / (time - travel / v) : Infinity;
  return { v, a: v * v / cruise > travel ? 4 * travel / (time * time) : cruise };
};
const timedDeg = (v: number, travel: number, time: number): AxisSpeed => timed(v * DEG, travel * DEG, time);
/** Only the time is known: a third of it speeding up, a third cruising, a third braking. */
const over = (travel: number, time: number): AxisSpeed => ({ v: 1.5 * travel / time, a: 4.5 * travel / (time * time) });
/** An axis speed as a share of `travel`. */
const share = (s: AxisSpeed, travel: number): AxisSpeed => ({ v: s.v / travel, a: s.a / travel });

export const MECHANISM_SPEEDS: Readonly<Record<string, RobotSpeeds>> = {
  // ───────────── 2024 CRESCENDO ─────────────
  'gold-rush-27': { climb: 1.1 }, // reveal video 89.4-90.6 s, carpet to hanging (±0.3 s)
  'twister-118': { wrist: over(103 * DEG, .5), climb: 3.5 }, // reveal video: AMP diverter 47.5-48.0 s (±0.3 s), climb 64.0-67.5 s (±1 s)
  'vortex-254': { // Team254/FRC-2024-Public TurretIOHardware, HoodIOHardware, Constants
    turret: deg(698, 6980), hood: deg(273, 2735), elevator: { v: 2.18, a: 21.8 },
  },
  'titan-581': { arm: timedDeg(480, 60, .3) }, // team581 gamma CompConfig 75:1, unprofiled; 60° in 0.3 s [EST]
  'domotron-604': { // frc604/2024-public Constants
    arm: { v: 12.5, a: 80 }, elevator: { v: 2, a: 30 }, intake: share(timedDeg(688, 129, .45), 129 * DEG),
  },
  'skyfall-1114': { arm: timedDeg(280, 69, .35) }, // 2024-Simbot-Skyfall ArmConstants: 102.4:1 at 0.8 output [EST time]
  'nik-1678': { // frc1678/C2024-Public Constants
    hood: deg(200, 2400), elevator: { v: 1, a: 120 }, intake: share(deg(400, 10000), 128.1 * DEG),
  },
  'lowkey-2056': { arm: deg(335, 335 / .13) }, // 2024 binder: Kraken X60 at ~107:1, free speed; 0.13 s to get there [EST]
  'typhoon-2910': { // 2024CompetitionRobot-Public Typhoon.java: 65.3:1 and 61:1, unprofiled. Times [EST]
    turret: timedDeg(590, 180, .45), arm: timedDeg(620, 65, .3),
  },
  'surge-3005': { arm: { v: 4, a: 8 } }, // Crescendo-2024-Public ArmConstants
  'nocturne-3467': { arm: { v: 4, a: 10 } }, // Skip-5.14-Nocturne Constants
  'ultraviolet-3847': { elevator: { v: .45 * 100 / 29.8, a: .45 * 900 / 29.8 } }, // 2024-Ultraviolet Elevator.java, motor cap ~100 rps [EST]
  'roti-5940': { arm: deg(340, 1080), elevator: { v: 1.12, a: 4.5 } }, // 2024-Onseason, capped at motor free speed
  'doppler-1690': { arm: over(97 * DEG, .4), climb: 1.5 }, // reveal video: 52.2-52.6 s stowed to AMP (±0.1 s), 79.0-80.5 s climb (±0.7 s)
  'axl-4522': { elevator: over(.406, .65) }, // reveal video 38.45-39.10 s, stowed to AMP (±0.1 s)
  'snoopy-6036': { // FRC-2024-Public: cruise is out of the motors' reach. 80% of free speed, 254's turret acceleration [EST]
    turret: deg(660, 6980), arm: timedDeg(310, 122, .59),
  },
  'presto-6328': { arm: { v: TURN, a: 15 } }, // RobotCode2024Public ArmConstants

  // ───────────── 2025 REEFSCAPE ─────────────
  'firefly-118': { // 2025-Firefly RobotControl.lua: setpoint ramps with no acceleration limit; 40 m/s², 100 rad/s² [EST]
    elevator: { v: 2.03, a: 40 }, arm: { v: 480 * DEG, a: 100 },
  },
  'redundancy-190': { // 2k25-Robot-Code
    elevator: { v: 5, a: 11 }, // their V3 robot's numbers on the same two X60 at 4:1; V2's own were left at a 1 m/s placeholder [EST]
    wrist: deg(400, 720), // V2_RedundancyManipulatorConstants: 2 rot/s², cruise 5 rot/s out of reach at 90:1
  },
  'undertow-254': { // FRC-2025-Public Constants; full-travel times include the jerk limits
    elevator: timed(3.57, 1.14, .64), arm: timedDeg(525, 101, .47), intake: share(deg(667, 2500), 80 * DEG),
  },
  'miss-daisy-341': { // FRC2025-Public MissDaisy, RobotPose, CoralIOTalonFX, ClimberIOTalonFX
    elevator: { v: 3.39, a: 7.4 }, arm: deg(720, 3240), intake: share(deg(457, 1370), 90 * DEG),
  },
  'wisp-422': { elevator: timed(4, 1.8, .7), intake: share(timedDeg(1565, 109, .3), 109 * DEG) }, // FRC-25 gearing, unprofiled; times [EST]
  'zuma-581': { // 2025-beta CompConfig
    elevator: { v: 6.1, a: 6.1 }, arm: deg(500, 900), intake: share(timedDeg(520, 142, .4), 142 * DEG), // intake time [EST]
  },
  'quixilver-604-2025': { elevator: { v: 2, a: 12 }, arm: timedDeg(573, 122.5, .72), wrist: { v: 10, a: 70 } }, // 2025-public Constants
  'fiddler-971': { elevator: { v: 3.5, a: 9 }, arm: deg(324, 1656), wrist: deg(1260, 5400), intake: share(deg(252, 7200), 146 * DEG) }, // 971-robot-2025 Constants
  'madtown-1323': { arm: over(Math.PI / 2, 1) }, // 2025 binder: elevator shoulder down to up in about 1 s (design target)
  'sublime-1678': { // C2025-Public; Expo profile with default gains. Pivot and intake times [EST]
    elevator: timed(3.39, 1.53, .64), arm: timedDeg(720, 230, .45), intake: share(timedDeg(900, 80, .25), 80 * DEG),
    algaeIntake: over(67 * DEG, .2),
  },
  'singularity-1706': { elevator: { v: 2.34, a: 10.8, down: { v: 1.8, a: 7.2 } }, arm: deg(360, 1980) }, // konshu ElevatorConstants, ArmConstants
  'subzero-1778': { elevator: { v: 3, a: 14 }, arm: deg(530, 1620), intake: share(deg(475, 72000), 126 * DEG) }, // 2025-Robot-Code-Public Constants.kt
  'spectre-2910': { arm: deg(300, 600), extension: { v: 5.1, a: 10.2 }, wrist: deg(650, 4500) }, // 2025CompetitionRobot-Public ArmConstants
  'relay-3005': { elevator: { v: 2.8, a: 7 }, wrist: { v: 8, a: 35 } }, // Reefscape-2025 ElevatorConstants, AlgaeConstants
  'whisper-1690': { arm: over(120 * DEG, .45) }, // reveal video 70.08-70.51 s, low to raised (±0.1 s); 120° [EST]

  // ───────────── 2026 REBUILT ─────────────
  'overload-254': { hood: deg(319, 2735) }, // 2026 binder: X44 at 141:1, free speed; acceleration of their 2024 hood [EST]
  'rubble-581': { // frc-2026 comp-bot DeployConfig. Intake and hood times [EST]
    intake: over(1, .4), hood: over(32 * DEG, .2), compact: .93 * 11.8 / 10.8,
  },
  'toploader-604': { // 2026-public TurretSubsystem, Constants
    turret: { v: 10, a: 50 }, hood: { v: 2, a: 20 }, intake: share({ v: 4, a: 45 }, 85 * DEG), rotor: 15,
  },
  'mixtape-971': { turret: deg(1245, 3600), hood: deg(128, 3600), intake: share(deg(288, 3600), 140 * DEG) }, // 971-second-robot-2026 superstructure
  'limestone-1678': { // C2026-Public; intake and hood times [EST]
    intake: share(timedDeg(740, 130, .3), 130 * DEG), hood: over(35 * DEG, .15),
  },
  'cyclone-1987': { // Robot2026 Constants; dye rotor 2.5 rev/s from the technical book. Turret 180° time [EST]
    intake: over(1, .37), turret: timedDeg(1380, 180, .25), rotor: 2.5 * TURN,
  },
  'reblitz-2910': { intake: share(deg(825, 4000), 114.3 * DEG), hood: deg(443, 3000) }, // 2026CompetitionRobot-Public Constants
  'sandspit-3476': { intake: share(timedDeg(910, 86, .25), 86 * DEG), hood: deg(230, 2735) }, // FRC-2026-Public gearing, unprofiled; intake time, hood acceleration [EST]
  'croquembouche-5940': { intake: share(deg(720, 1440), 108 * DEG), hood: over(35 * DEG, .2) }, // 2026-Onseason; hood [EST]
  'triple-threat-9128': { intake: { v: 100 / 41.5, a: 375 / 41.5 } }, // RobotCode2026Public Constants: 41.5 rotor turns, motor cap ~100 rps [EST]
  'roman-6329': { intake: over(1, .52) }, // 2026DriveCode IntakePivot, motor cap ~100 rps [EST]
  'matterhorn-9496': { intake: over(1, .6) }, // RobotCode2026Public intakeDeployTime
};

/** Dye-rotor floor speed while feeding (rad/s). */
export const rotorSpeed = (model: string, estimate: number): number => mechanismSpeeds(model).rotor ?? estimate;

export function mechanismSpeeds(model: string | undefined): RobotSpeeds {
  return (model && MECHANISM_SPEEDS[model]) || {};
}

/** The robot's published lift speed (m/s; a telescoping arm's for 2910), or the config's estimate. */
export function liftSpeed(model: string | undefined, estimate: number): number {
  const s = mechanismSpeeds(model);
  return (s.elevator ?? s.extension)?.v ?? estimate;
}

/**
 * Horizontal speed (m/s) at which the 2025 end effector's goal moves out and in. The drawn joints decide when it has
 * arrived, so for a known arm this only has to keep up with it: a telescope's own speed, or an arm's tip at 0.5 m [EST].
 */
export function reachSpeed(model: string | undefined, estimate = 1.2): number {
  const s = mechanismSpeeds(model);
  return s.extension?.v ?? (s.arm ? Math.max(estimate, s.arm.v * .5) : estimate);
}
