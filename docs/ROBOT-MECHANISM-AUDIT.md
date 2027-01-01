# CAD model animation and piece-path follow-up (2024–2026)

Uses the same robot variants and references recorded in [ROBOT-CAD-AUDIT.md](ROBOT-CAD-AUDIT.md). Dimensions and actuator timings remain simplified estimates, rather than exported CAD mates or measured motion profiles.

| Season | Corrections |
| --- | --- |
| 2024 | Doppler's fixed shooter head follows its pitching arm; AXL's carriage pitches to the solved elevation; Skyfall, Typhoon and Titan track aim when commanded. Typhoon's pulleys spin around their shaft axis. |
| 2025 | WHISPER, SubLime, Miss Daisy and Zuma return conveyor/cradle routes for floor CORAL transfers. SubLime, Miss Daisy and Zuma lower their grippers to the handoff cradle instead of transferring through their driving poses. Zuma's wrist changes pitch for the scoring level. Spectre solves to the piece center and lowers its direct-collection arm to the front capture zone; Fiddler's claw clears the carpet. |
| 2026 | ROMAN uses a parallelogram intake, keeping its roller bank level and both links pinned. Mixtape and Croquembouche alternate feed paths and physical launch origins between their two turret mounts. Simbot Tim routes FUEL past its floor belt and active wall rollers; passive side rollers follow collection/feed motion. Rubble follows its rising roller floor and drum throat. CHUNK's duplicate overlapping drum was removed, its feed exits above the wheel, and its documented static hood stays fixed. Its solver adjusts speed at the fixed launch angle. |
| Shared | Roller-relative feed offsets ignore tread rotation, while still following parent pitch/yaw. This fixes wandering path points throughout the existing 2024/2026 model roster. |

Floor intake and scoring faces were checked against the earlier CAD audit. Existing REEFSCAPE front/side/both-end scoring rules remain in use; all team end effectors still reach their tested L4 poses. Separate-turret origins are config-driven, so physical shots work independently of rendered animation. The existing conservative spawn height above the robot's collision envelope is retained to prevent shots colliding with their own robot; the twin turret horizontal positions now match their separate mounts. Both heads share simulated aim and total firing rate.

The model workshop now draws CORAL and loops collection → handoff → L4 → retract. Its conveyor sampling uses the same helper as the match. It also offers an aiming pose and low/mid/high elevation controls for checking shooter pitch.

Validation: focused path tests cover roller spin versus parent motion, four-bar pin closure, low handoff endpoints, direct floor-claw poses, pitch tracking, fixed hood behavior, conveyor bends, and physical alternating turret shots. Team-robot, Reefscape mechanism and hood-aim checks cover registration, stable legal configs, finite animation, multiplayer mechanism state, L4 reach and scoring trials. Typecheck/build and browser gallery checks were run. The broader shared-tree run recorded 480 passes, 3 failures and 3 skips; failures were the existing Crescendo TRAP AI, Reefscape empty station wait and Crescendo Hard-versus-Normal AI checks. This follow-up does not claim those AI checks are fixed.

## 2025 storage and scoring correction

Fiddler and Spectre now prioritize the requested scoring/harvesting pose over a still-active intake command. Fiddler has a direct floor claw (no conveyor handoff), compensates the arm/wrist offsets when solving to the piece center, and uses overlapping elevator stages at full extension.

Piece handling and storage are separate settings:

- 971, 2910, 254, 1323, 1678, 341 and 581 use a single shared holder in these profiles: one CORAL **or** one ALGAE.
- 1690 buffers CORAL in its indexer; 2056 uses its printed CORAL cradle. 1778 buffers it on the intake, per the user's correction (replacing the earlier knock-off-only profile). ALGAE must leave before CORAL can transfer to the arm. Holding G after the ALGAE release does not accidentally eject the waiting CORAL.
- 118 uses an intake buffer: the team's [intake explanation](https://www.chiefdelphi.com/t/2025-robonauts-cad-and-code-release/502317/22) and [reveal Q&A](https://www.chiefdelphi.com/t/the-robonauts-118-2025-video/493588/43) describe retaining CORAL in the floor intake or delivering it to the end effector. The buffer model infers ALGAE-first sequencing from its shared head and separate CORAL holding zone.
- New 111 WildStang has independently driven CORAL and ALGAE heads on opposite ends of one rotating elevator arm. 111 has station-fed CORAL and no ground intake, following the user’s specified variant. Both pieces have distinct visual anchors; either head can score while the other retains its piece. The model follows the [team reveal portrait](https://www.chiefdelphi.com/t/wildstang-and-plus-one-2025-robot-reveals/492790) and published [CoralPath](https://github.com/wildstang/2025_111_robot_software/blob/main/src/main/java/org/wildstang/sample/subsystems/CoralPath.java) and [superstructure positions](https://github.com/wildstang/2025_111_robot_software/blob/main/src/main/java/org/wildstang/sample/subsystems/Superstructure/SuperstructurePosition.java). Geometry and timings are simplified estimates; NET ball flight retains the season's existing outtake simulation.

Generic custom robots retain their previous separate storage by default and offer a shared holder, buffered CORAL, or separate storage setting. Named profiles set their storage explicitly. Tests exercise intake with an occupied holder, actual collection into a buffer, ALGAE-first release/handoff/scoring, sustained G safety, 111's independent holders and CORAL-first scoring, and intake/scoring animation conflicts. The workshop also exposes an ALGAE scoring pose for inspecting the opposite arm end.

Held ALGAE now eases into a visual compression shape in the gripper’s local axes. 111’s roller spacing and squash profile match one another; vacuum-held WHISPER stays nearly spherical. Released/field balls retain their normal geometry and collision radius.

111’s shared arm pivots about a fore/aft axle and swings sideways, with its sweep offset in front of the elevator rails. Both independent holders reach either side of the robot; match alignment uses side scoring. Clearance checks cover the full arm sweep and the compressed held ALGAE envelope, along with both holders' scoring targets and stowed carpet clearance.

## 2026 hood travel and indexer staging

**Shot map.** The HUB aim target used to prefer one 60 degree launch at every range, so past about 3 m every hooded robot launched at 63-64 degrees and its hood sat still. REBUILT shooters run a distance table instead: a steep lob close in and a flatter, faster shot from deep, with the hood moving monotonically between them (2412's [REBUILT2026 launcher table](https://mintlify.wiki/robototes/REBUILT2026/configuration/launcher-constants): hood 1.5 to 6.6 rot from 1 to 5.8 m; 581's hood has 35 degrees of travel, [CD 521762](https://www.chiefdelphi.com/t/521762)). `hubShotAngle` (2026 `config.ts`) prefers 60 degrees at the 3 m accuracy-calibration range, 7 degrees per metre steeper closer in and 3 degrees per metre flatter farther out [EST slopes], clamped to 45-80 degrees. The solver still steepens any shot that would clip the rim. Settled launch angles now run from about 82 degrees at 1.2 m through 64 degrees at 3 m to about 58 degrees at 5.5 m, so the hoods sweep about 25 degrees across the ALLIANCE ZONE. A steeper far slope (7 degrees per metre) dropped the default robot's hit rate at 4 m from 83% to 67%, because shallow entries clip the HUB rim, so the far side stays gentle. Fixed-hood robots (`minAngle = maxAngle`: ROMAN, CHUNK, Matterhorn and now Triple Threat, whose documented hood is static) ignore the map and vary wheel speed. Because the 3 m angle is unchanged, the accuracy table keeps its calibration.

Hoods that only used part of that sweep now use their full travel: Simbot Tim (procedural and CAD), Rubble (581's 35 degrees) and Cyclone's floating hood. Simbot Tim's travel is unpublished [EST].

**No staging queue.** FUEL is no longer parked at the exits of a wide drum, nor backed down when the trigger is let go. See
"FUEL in the hopper and the indexer" below. Only the particle piles of multiplayer clients still use `PieceFlow` lanes, and
those stage nothing for wide drums.

**Intake motion while shooting** follows the teams' own robot code where it is public (`shootIntake`): 581, 1114, 2910 and 3476 pull the intake in, 1678 pumps it in and out. 254 pulls its box in to 3 in from stowed. With the intake command held (Auto-intake), `Robot.watchForFuel` decides: in while there is nothing to pick up, fully out for FUEL at the mouth or arriving within half a second (`tests/shoot-intake.test.ts`). Making it follow the load down was tried: the moving hopper extension is part of the real hopper cavity, and it spilled FUEL out of 971's open hopper in AI matches (hit rate about 0.41 to about 0.30 over three matches each), so it was left out.

Tests: `tests/rebuilt-shot-animation.test.ts` (shot-map sweep for 4414 / 254 / 581, fixed hoods, dumper FUEL through the drum) and `tests/pieceFlow.test.ts` (lane staging, per-exit lanes, never staging more than held).

### Intaken FUEL lands on the pile

A ball the intake hands to the particle pile (other robots, multiplayer replicas) now ends its intake path on the pile
surface beside the intake (`FuelPile.entry`), instead of at the height of the intake lane: an empty hopper used to show
each new ball one ball-height up, then drop. Hand-over points expire after 0.5 s so a stale one (from a full hopper) never
places a later ball, and FUEL the indexer backs down out of its lanes rejoins the pile at the lane's start.
`tests/rebuilt-shot-animation.test.ts` checks the empty-hopper case.

### Imported CAD hoods cover the whole shot map

The imported and adapted CAD hoods (2910, 254, 581, 971, 1323, 1678, 1690, 3476, 4414, 5940, 6800, 9470 and
604) clamped the requested launch angle at 1.25 rad (72 deg), so close lobs (up to ~82 deg) all drew the same hood
pose and only ~16 deg of the ~26 deg sweep showed. They now clamp at `HOOD_SHOT_MAX` (1.45 rad), as does `hoodFor` for
the procedural turret shooters, and 1987's floating hood turns one degree per degree of launch angle. Hood travel per
team is still [EST] where no team figure exists; the mappings are 1:1 with launch angle about each CAD's measured
reference pose. The robot gallery's shot selector now drives the hood (it set the solved angle but not the shooter
pitch the animation follows) and has HUB deep-shot and close-lob options.


## Held ALGAE, CORAL axes and 2026 launch points (2026-11-18)

- **Held ALGAE deforms against its holder** (`2025-reefscape/algaeVisual.ts`, reworked 2027-01-01). The ball is an inflated
  skin: a claw that only grazes it pulls it in (up to 4 cm), one drawn too deep lets it out (up to 9 cm), and the skin then
  lies against the holder's triangles, flattens along the squeeze and bulges where it is free. It squeezes in as it reaches
  its seat and springs back as it leaves. Stiffness and bulge are `[EST]`. Every mesh under the anchor's parent counts; until
  then parts on plain `Object3D` nodes (most CAD) were skipped and seven robots held a perfectly round ball.
  Set `algaeSeated` where frame or bumper is close round the ball (118, 190, 604, 3005): it then gets smaller instead of bulging.
  The shape is measured once per robot, at its first grab; parts outside the gripper do not press on it.
- **Taiyaki (5940) and Wisp (422) CAD rigs** drew CORAL across the robot (`coralAxis [0,0,1]`), so their wrist setpoints
  could never aim it at a BRANCH. It now runs lengthwise through the tool (`[1,0,0]`): about 45 / 30 degrees off vertical
  at L4 and 31-45 degrees nose-down at L2/L3, as their published setpoints describe.
- **2026 launch points**: Hailstorm (1778) and Moto Moto (4946) declare `launcher.mounts` at their drawn turrets (they
  launched from the generic spot, 6 and 18 cm away). Wide drums slide each feed lane across to the exit its shot leaves
  from (`Robot.enablePieceFlow`).
- Not changed, flagged for research: 111 holds CORAL along its arm's axle at every level; WHISPER (1690), SubZero (1778)
  and Zuma (581) keep one CORAL angle for L1 to L4 because their arm angle depends only on reach.
- `tools/robot-gallery.ts` accepts `window.galleryOverride = robot => ({ place, held, intake, algae })` so scripts can
  pose any level (L2 / L3, REEF ALGAE, an eject fraction) the menu has no entry for.

## Continuous motion pass (all seasons except the CADathon game)

- **Joints ran twice.** In the worker every mechanism advanced once per physics step and again for each drawn frame, so
  arms and rollers moved at double speed and snapped to their target on a frame with no time in it. `Robot.animateModel`
  now only draws time the physics did not already cover.
- **Motor-like joints.** 2025 lifts, arms and wrists use `scoringJoint` (`armJoint`, `liftJoint` in `scoringReadiness.ts`):
  they accelerate, cruise and brake (3 m/s, 18 m/s²; 6 rad/s, 45 rad/s² [EST]). Dunk follow-through uses `followThrough`.
  2024 arms and hoods have a top speed. New builders should use these rather than setting a pose directly.
- **2026 shots.** The physics can launch before the drawn indexer has its ball at the wheels; the ball is now drawn
  accelerating out of its lane and merging with the real one within 0.1 s (`PieceFlow.startExit`). FUEL lies in the CORRAL
  for 1 s before it is back in the CHUTE's stock [EST].
- `tests/piece-continuity.test.ts` runs pickups, handoffs, shots and scoring and fails on any piece that jumps between two
  frames. Add new scoring actions there.

## FUEL in the hopper and the indexer (2026)

- **The drawn mechanism is what FUEL touches.** `mechanism.ts` turns the drawn meshes inside the hopper into triangle-mesh
  colliders: one group for the chassis, one per part that moves on its own. Moving groups are kinematic bodies that carry the
  part's real speed (`StowBay.syncCad`), so a rotor fin or roller pushes the balls it reaches. It runs before the static
  meshes are merged, and skips hidden placeholders, nets and anything tagged `fuelNoContact`.
- **Fed balls stay real bodies.** Turret feeders carry them in single file (`runLines`); between bursts they wait where they
  are. A wide drum has no queue: each planned shot (`Robot.planRope`) claims the ball lying nearest its spot on the kicker
  and takes it through without stopping, and it leaves from where it came through, anywhere across the drum. Balls past the
  kicker still leave after the trigger is let go.
- **Floor and throat follow the CAD.** A dumper declares its side profile in `dumperLane.ts` (`HopperThroat`: floor over the
  roller tops, front wall, lip). A box floor below the drawn rollers wedges balls under them and the hopper never empties.
  Turret robots with conveyors declare `floorBelts`; rotor lanes that ride on the plate use `rotorLane`.
- **Check every robot** for its rate over a whole load, not only the first half: jams show in the last 20 %.
- **Solid mechanisms.** Turret columns (`fuelKeepouts`), curved walls (`fuelOutline`) and cut corners (`hopperChamfer`) are
  real colliders in `StowBay.syncSolids`. Before, balls were only moved back out of them, so they stood in stacks and sank
  into each other. The solids replace the hulls of the parts inside them, which also made a full hopper cheaper to simulate.
- **Drawn rotors drive the balls.** `floorRotor` / `mech.rotor` names the plate. `Robot.trackRotors` measures how fast it is
  drawn turning and `StowBay.driveFloor` carries FUEL at that speed and direction. Always give `deck` (plate top above the
  node): without it the hopper floor can lie inside the plate. Spiral guides and infeed columns that ride on the plate are
  children of it (604, 1987, 1323, 4946), and `flow.feed` starts at their opening, wherever the plate has carried it.
- **Feeders never use `scoringEase`.** It holds fire until its value settles, and a feeder only spins once a shot is fired.
- **Two turrets** (971, 1706, 5940) track the point midway between the heads; each shot adds its own toe-in. They used to
  swing back and forth between shots and fired at half rate.
- **Capacity.** A load has to fit: `tests/hopper-load.test.ts` fills every robot and checks for balls in walls, in the turret
  column, sunk into each other or stacked high. FUEL that heaps over an open rim rolls off and falls out.
- **Clear panels.** `StowBay.liveCavity` moves the walls in by up to 9 mm, the part of a drawn ball that sticks out of its
  squashed collider. Without it each ball against a smoked panel showed as a bright disc on the outside. The sliding
  extensions of 1987 and 9483 are narrower than the main hopper, and FUEL there still cuts 2-5 cm into their side sheets.
- **Draw calls.** `mergeStatic` writes bolts, belt teeth, roller rings and chain links (`InstancedMesh`es placed once) into the
  merged robot meshes and joins clear panels of one material. Live instances need `DynamicDrawUsage` to be left alone.
