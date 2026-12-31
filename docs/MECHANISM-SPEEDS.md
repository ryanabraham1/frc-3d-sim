# Mechanism speeds

How fast each real team robot's turret, hood, elevator, arm, wrist, intake and climb move. The numbers live once, in
`MECHANISM_SPEEDS` (`src/engine/robot/mechanismSpeeds.ts`), as a top speed and an acceleration per joint. The drawn joints
(`teamJoint`, `liftJoint`, `armJoint`, `hoodJoint`, `deployJoint`, `freeJoint` in `scoringReadiness.ts`), the turret and hood
axes in `robot.ts`, and the 2025 lift and reach in `rules.ts` all read that table. `tests/mechanism-speeds.test.ts` times
several moves in the sim against the published time.

## Reading the confidence column

- **CODE**: the team's released code, at the repo's head (may be post-season tuning). These are *commanded* profiles; the
  real mechanism lags a little.
- **BINDER**: team binder or statement. "Design target" is a goal, not a measurement.
- **VIDEO (±s)**: timed from frames of the team's video.
- **EST**: derived, usually from gearing and an assumed motor free speed. The speed is an upper bound and the time is an
  estimate.

A joint that isn't listed has no published speed and keeps the season's shared estimate, which is **[EST]**.

## 2024

| Robot | Mechanism | Value used | Source | Confidence |
|---|---|---|---|---|
| 27 | climb | 1.1 s | [reveal](https://youtu.be/WHL4vE9rUMM) 89.4–90.6 s | VIDEO ±0.3 |
| 118 | AMP diverter / climb | 0.5 s / 3.5 s | [reveal](https://youtu.be/j5TfbD7Em8s) 47.5 s, 64.0 s | VIDEO ±0.3 / ±1 |
| 254 | turret | 698°/s, 6980°/s² (180° in 0.36 s) | [FRC-2024-Public](https://github.com/Team254/FRC-2024-Public) `TurretIOHardware` | CODE |
| 254 | hood | 273°/s, 2735°/s² (42° in 0.25 s) | `HoodIOHardware` | CODE |
| 254 | elevator | 2.18 m/s, 21.8 m/s² | `Constants` | CODE |
| 581 | shooter pivot | ≤480°/s, 60° in 0.3 s | [gamma](https://github.com/team581/frc-2024-crescendo-gamma) `CompConfig`, 75:1 | CODE gearing, time EST |
| 604 | arm / elevator / intake | 12.5 rad/s, 80 rad/s² / 2 m/s, 30 m/s² / 129° in 0.45 s | [2024-public](https://github.com/frc604/2024-public) `Constants` | CODE |
| 1114 | arm | ≤280°/s, 69° in 0.35 s | [Skyfall](https://github.com/Simbotics/2024-Simbot-Skyfall) `ArmConstants` | CODE gearing, time EST |
| 1678 | hood / elevator / intake | 200°/s, 2400°/s² / 1 m/s, 120 m/s² / 400°/s, 10 000°/s² | [C2024-Public](https://github.com/frc1678/C2024-Public) `Constants` | CODE |
| 1690 | arm / climb | 97° in 0.4 s / 1.5 s | [reveal](https://youtu.be/1iyUdlndgBE) 52.2 s, 79.0 s | VIDEO ±0.1 / ±0.7 |
| 2056 | shoulder | 335°/s, reached in 0.13 s | [binder](https://2056.ca/wp-content/uploads/2024/05/OPR24-2056-Technical-Binder.pdf), ~107:1 | EST |
| 2910 | turret / pivot | ≤590°/s, 180° in 0.45 s / ≤620°/s, 65° in 0.3 s | [2024CompetitionRobot-Public](https://github.com/FRCTeam2910/2024CompetitionRobot-Public) | CODE gearing, times EST |
| 3005 | arm | 4 rad/s, 8 rad/s² (74° in 0.80 s) | [Crescendo-2024-Public](https://github.com/FRC3005/Crescendo-2024-Public) `ArmConstants` | CODE |
| 3467 | arm | 4 rad/s, 10 rad/s² | [Nocturne](https://github.com/WHS-FRC-3467/Skip-5.14-Nocturne) `Constants` | CODE |
| 3847 | elevator | full travel in 0.41 s | [2024-Ultraviolet](https://github.com/Spectrum3847/2024-Ultraviolet) `Elevator` | CODE, motor cap EST |
| 4522 | elevator | stow to AMP in 0.65 s | [reveal](https://youtu.be/EDsLU8u4JzQ) 38.45 s | VIDEO ±0.1 |
| 5940 | pivot / elevator | 340°/s, 1080°/s² / 1.12 m/s, 4.5 m/s² | [2024-Onseason](https://github.com/BREAD5940/2024-Onseason) | CODE, capped at free speed |
| 6036 | arm | ≤310°/s, 122° in 0.59 s | [FRC-2024-Public](https://github.com/team6036/FRC-2024-Public) | CODE, motor-limited |
| 6036 | turret | 660°/s, 6980°/s² | 80% of the 825°/s free speed; 254's acceleration | EST |
| 6328 | arm | 360°/s, 859°/s² (104° in 0.71 s) | [RobotCode2024Public](https://github.com/Mechanical-Advantage/RobotCode2024Public) `ArmConstants` | CODE |

## 2025

| Robot | Mechanism | Value used | Source | Confidence |
|---|---|---|---|---|
| 118 | elevator / arm | 2.03 m/s / 480°/s; accelerations EST | [2025-Firefly](https://github.com/ArchdukeTim/2025-Firefly) `RobotControl.lua` | CODE (setpoint ramp, units inferred) |
| 190 | elevator | 5 m/s, 11 m/s² | [2k25-Robot-Code](https://github.com/Team-190/2k25-Robot-Code), their later V3 robot; ours is V2 | EST for V2 |
| 190 | arm | 720°/s², capped at ~400°/s | same, `V2_RedundancyManipulatorConstants` | CODE, cap EST |
| 254 | elevator / wrist / intake | 1.14 m in 0.64 s / 101° in 0.47 s / 667°/s, 2500°/s² | [FRC-2025-Public](https://github.com/Team254/FRC-2025-Public) `Constants` | CODE |
| 341 | elevator / shoulder / intake | 3.39 m/s, 7.4 m/s² / 720°/s, 3240°/s² / 457°/s, 1370°/s² | [FRC2025-Public](https://github.com/Team341/FRC2025-Public) | CODE |
| 422 | elevator / intake | 1.8 m in 0.7 s / 109° in 0.3 s | [FRC-25](https://github.com/team422/FRC-25), unprofiled | CODE gearing, times EST |
| 581 | elevator / arm / intake | 6.1 m/s, 6.1 m/s² / 500°/s, 900°/s² / 142° in 0.4 s | [2025-beta](https://github.com/team581/2025-beta) `CompConfig` | CODE; intake time EST |
| 604 | elevator / arm / wrist | 2 m/s, 12 m/s² / 122.5° in 0.72 s / 10 rad/s, 70 rad/s² | [2025-public](https://github.com/frc604/2025-public) `Constants` | CODE |
| 971 | elevator / arm / wrist / intake | 3.5 m/s, 9 m/s² / 324°/s, 1656°/s² / 1260°/s, 5400°/s² / 146° in 0.61 s | [971-robot-2025](https://github.com/frc971/971-robot-2025) `Constants` | CODE (wrist units assumed) |
| 1323 | elevator lean | 90° in 1 s | [binder](https://drive.google.com/file/d/1Y2ooTZMBNoViMZ6R4wYOkom1mhIIqF-R/view) | BINDER, design target |
| 1678 | elevator | 1.53 m in 0.64 s | [C2025-Public](https://github.com/frc1678/C2025-Public) | CODE, time derived |
| 1678 | pivot / CORAL intake / ALGAE intake | 230° in 0.45 s / 80° in 0.25 s / 67° in 0.2 s | same, gearing | times EST |
| 1690 | arm | low to raised in 0.45 s | [reveal](https://youtu.be/Tnl4hQlI1Gc) 70.08 s | VIDEO ±0.1; the 120° swing is EST |
| 1706 | elevator / arm | up 2.34 m/s, 10.8 m/s²; down 1.8, 7.2 / 360°/s, 1980°/s² | [konshu](https://github.com/rr1706/konshu) | CODE |
| 1778 | elevator / arm / intake | 3 m/s, 14 m/s² / 530°/s, 1620°/s² / 126° in 0.27 s | [2025-Robot-Code-Public](https://github.com/FIRST1778/2025-Robot-Code-Public) | CODE |
| 2910 | shoulder / extension / wrist | 300°/s, 600°/s² / 5.1 m/s, 10.2 m/s² / 650°/s, 4500°/s² | [2025CompetitionRobot-Public](https://github.com/FRCTeam2910/2025CompetitionRobot-Public) `ArmConstants` | CODE, capped at free speed |
| 3005 | elevator / ALGAE pivot | 2.8 m/s, 7 m/s² / 8 rad/s, 35 rad/s² | [Reefscape-2025](https://github.com/FRC3005/Reefscape-2025) | CODE |

2910 also follows its code's order: the arm extends only once the shoulder is nearly there.

## 2026

| Robot | Mechanism | Value used | Source | Confidence |
|---|---|---|---|---|
| 254 | hood | 319°/s; acceleration from their 2024 hood | [binder](https://media.team254.com/2026/12/c0cb3d22-2026-technical-binder.pdf), 141:1 | EST |
| 581 | intake / hood | 0.4 s / 32° in 0.2 s | [frc-2026](https://github.com/team581/frc-2026) comp-bot | times EST |
| 581 | hopper compaction | 0.93 s for 10.8 in | same, `DeployConfig` | CODE |
| 604 | turret | 10 rad/s, 50 rad/s² (180° in 0.51 s) | [2026-public](https://github.com/frc604/2026-public) | CODE |
| 604 | hood / intake / rotor | 2 rad/s, 20 rad/s² / 4 rad/s, 45 rad/s² / 15 rad/s | same | CODE (rotor derived) |
| 971 | turrets / hoods / intake | ≤1245°/s, 3600°/s² / ≤128°/s, 3600°/s² / 288°/s, 3600°/s² | [971-second-robot-2026](https://github.com/frc971/971-second-robot-2026) | CODE, capped at free speed |
| 1678 | intake / hood | 130° in 0.3 s / 35° in 0.15 s | [C2026-Public](https://github.com/frc1678/C2026-Public) | CODE gearing, times EST |
| 1987 | intake / turret | 0.37 s / ≤1380°/s, 180° in 0.25 s | [Robot2026](https://github.com/FRCTeam1987/Robot2026) | CODE; turret time EST |
| 1987 | dye rotor | 2.5 rev/s | [technical book](https://teambroncobots.com/robots/Technical%20Books/Technical%20Book%202026.pdf) | BINDER |
| 2910 | intake / hood | 825°/s, 4000°/s² / 443°/s, 3000°/s² | [2026CompetitionRobot-Public](https://github.com/FRCTeam2910/2026CompetitionRobot-Public) | CODE |
| 3476 | intake / hood | 86° in 0.25 s / ≤230°/s | [FRC-2026-Public](https://github.com/FRC3476/FRC-2026-Public) | CODE gearing; time and hood acceleration EST |
| 5940 | intake | 720°/s, 1440°/s² (0.55 s) | [2026-Onseason](https://github.com/BREAD5940/2026-Onseason) | CODE |
| 5940 | hood | 35° in 0.2 s | same, unprofiled | EST |
| 6329 | intake | 0.52 s | [2026DriveCode](https://github.com/Bucks-Wrath/2026DriveCode) | CODE, motor cap EST |
| 9128 | intake | 0.68 s | [RobotCode2026Public](https://github.com/itkan-robotics/RobotCode2026Public) | CODE, motor cap EST |
| 9496 | intake | 0.6 s | [RobotCode2026Public](https://github.com/LynkRobotics/RobotCode2026Public) `intakeDeployTime` | CODE |

## Nothing found: every joint is still [EST]

- 2024: 1323, 4414. 1706's elevator limits are in unknown encoder units, so it is [EST] too.
- 2025: 111, 5940. For 2056 only motor free speeds are known (arm ≤760°/s, intake ≤880°/s), so its joints keep the estimate.
- 2026: 1706, 1778, 3256, 4414, 7769, and no usable joint speed for 1114, 1323, 1690, 4946, 6800 or 9483.

## Published but not used

- **Flywheel spin-up** (2024 6328 0.67 s; 2026 581 0.75 s, 1678 0.82 s, 5940 0.8 s, 254 "< 3 s" target): the sim keeps the
  wheels at speed while the robot is enabled.
- **Climber joint speeds** (2024 604 2.1 s extension, 2025 341 39°/s): climbers are drawn from the climb's progress.
  Only whole-climb times are used.
- **2024 118 turret**, ≤1180°/s: an upper bound only, so the estimate stays.
- **2025 118 and 2026 254 intake deploy**: no time was derivable.
- **2026 6329 hood** (0.86 s): the sim's model has a fixed hood.
- **2026 9470 turret and dye rotor** (720°/s, 2 rev/s): the sim models their fixed dumper.
- Collecting a piece is not held back until a floor intake has finished deploying. `handoffSeconds`, `cycleSeconds` and
  `harvestSeconds` have no published values and are unchanged.

## Known side effect

With 1323's elevator (2025) leaning at its real ~1 s per 90°, the held CORAL cuts about 16–18 mm into a frame plate for a few
frames after the ground handoff; `tests/slow/reefscape-piece-hold.test.ts` allows 10.5 mm. Changing the order of the lean, lift and
wrist did not clear it. The real robot's sequence isn't published.
