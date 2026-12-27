# Skyfall 2.0 and mechanism corrections

The model shows **Skyfall 2.0**, the version that played from McMaster on: a silver sheet-metal arm with orange wheels and black end rollers, a red A-frame, black sponsor panels and climbing hooks on the rotating arm. In the team's own CAD release post (first source below) the silver arm with orange wheels is 2.0; the red sliding tray with three white outer rollers is **1.0**, used at one district event. An earlier version of this page, and the previous model built from six CAD screenshots, labelled the red tray 2.0. That was wrong.

The hook tips, dimensions, encoder-to-CAD angular datum and actuator speeds are visual estimates [EST]. Gameplay tuning is unchanged.

Sources: [Simbotics CAD release and AMP/climb explanation](https://www.chiefdelphi.com/t/team-1114-simbotics-2024-simbot-skyfall-1-0-2-0-cad-release/475819), [public ArmConstants](https://github.com/Simbotics/2024-Simbot-Skyfall/blob/main/src/main/java/frc/subsystems/arm/ArmConstants.java), [2024 TBA photos](https://www.thebluealliance.com/team/1114/2024).

Skyfall's arm carries its hooks through reach and pull-in poses. The feed path uses the opposite tray end for AMP. Gas struts remain attached to fixed and moving mounts throughout the sweep.

2910 Typhoon's previous CAD hinge mistakenly used a flywheel axle. Its paired 64T pivot sprockets and fixed feeder bearings share the actual hinge at source Y=0.19163045, Z=0.28691241 m. The source flywheel outlet faces negative Y. The runtime turret now normalizes that direction toward its commanded scoring heading, and the held NOTE and feed path follow the pitching shooter.

6036 Snoopy's complete turret (including A-frame and pitching shooter) follows gameplay yaw using bounded motion over the shortest angular path. The gallery now exercises yaw with a sweep or fixed front/left/right/back targets; previously it always supplied yaw zero. Intake and climb still use their published fixed turret directions.

604 Domotron's embedded `Note` CAD occurrence is excluded during preparation. The simulator draws its held NOTE separately.

604's 2025 Quixilver floor ALGAE pickup is enabled using the front gripper with a low elevator/arm/wrist pose. CORAL remains station-fed. The [team's published description](https://www.chiefdelphi.com/t/team-604-quixilver-cad-code-release-for-our-2025-robot-the-flush/502824/34) confirms the ground ALGAE sequence. The pose is fitted to the supplied CAD, with a carpet-clearance check; the actuator trajectory is a visual approximation.

Validation: gallery comparisons from both sides, turret direction changes, Roti low speaker/raised AMP poses, Presto climb, and Quixilver floor pickup. Focused tests check moving holders, source bounds, floor clearance, outlet direction, turret response, and Skyfall arm-mounted hooks. Individual wheels in merged CAD assets retain their geometry but are not separately simulated as rigid bodies.

Snoopy outlet correction: the two paired flywheel-bank centers in normalized source coordinates are (-0.09260, 0.61755, -0.06455) and (-0.15185, 0.49795, -0.10590) m. Their downward source centerline replaces the incorrect top/bottom-roller pitch datum. The held NOTE starts inside the inner flywheel bank and exits beyond the outer bank. Tests check the resulting outlet ray against the commanded shooting elevation.

Midfield feeding/passing and AMP now have separate gallery poses. Passing uses the solved low shot elevation and the normal shooter mechanism, while the season's AMP deployment flag controls the team-specific AMP mechanism. Older procedural MadTown, TIDEPOD, and Vortex builders now respect that flag rather than deploying AMP for every pass. A regression check covers all eight imported 2024 robots at equal speaker/pass elevations.
