# Robot archetypes and driver-assist features

The simulator is meant for **kickoff strategy**: which robot archetype scores the most in a given game, and
whether a given mechanism (for example a ground intake) is worth building. That only works if the robots you can
configure are ones teams would really build, with the same trade-offs.

**For a new game there is nothing to research yet:** at kickoff nobody has built a robot. Archetypes have to be
*derived* from two things: how robots were built for similar tasks in past games (the pattern library below), and
the new manual (its tasks, pieces, field constraints and rules). The section "Deriving archetypes for a new game"
is the procedure. The per-season sections after it record what was actually built in 2024–2026, as extra
reference for the pattern library.

## Deriving archetypes for a new game

Do this from the manual alone, before writing `config.ts`, and write the result into a new section of this file.

### Step 1 — task table from the manual

List every way to score (the point table plus the endgame) as a row:

| Task | Game piece | Where it's acquired | Goal: shoot at, place on, or drive to | Points AUTO / TELEOP | Constraints (height, reach, zone, capacity) |
|---|---|---|---|---|---|

Also note: how many pieces a robot may hold (control rules), robot height/perimeter/extension limits, field
obstacles with a clearance height (these create "short" vs "tall" robots), where pieces enter the field (floor
staging, human-player chutes/stations), and protected zones.

### Step 2 — match each task to its past analog

| If the new task is… | Past analogs | Mechanisms teams build | Simulator model |
|---|---|---|---|
| Launch many balls into a high goal | 2017 FUEL, 2020 POWER CELLS, 2022 CARGO, 2026 FUEL | Full-width roller ground intake, hopper/indexer, flywheel shooter with hood; vision auto-aim | launcher + `hopperCapacity` + ballistic solver |
| Launch into a goal you can see from most of the field (central/elevated) | 2020 power port, 2022 hub, 2026 hub | **Turret** on top teams (shoot on the move); fixed shooter + chassis auto-align for most | `launcher.turret` or `autoAlign` option |
| Launch into a wall-mounted or hooded goal | 2024 SPEAKER | Fixed shooter on a pivot, chassis rotates to aim; turrets rare | pivot (`minAngle < maxAngle`) + `autoAlign` default |
| Low / close-range goal | 2020 low port, 2022 low hub, 2024 AMP | Simple dumper/roller: the kitbot and low-resource archetype | fixed shooter with a speed cap, or an assisted deposit |
| Place pieces on posts/pegs/shelves at several heights | 2018 scale, 2019 rocket, 2023 grid, 2025 reef | Elevator and/or arm with an end effector; **height tiers are archetypes** (low-only, mid, top); vision alignment to the scoring spot; never a turret | placement mechanism + physical release + `adjustCommand` auto-align |
| Two different piece types in one game | 2019 hatch/cargo, 2023 cone/cube, 2025 coral/algae, 2024 note (speaker/amp) | One primary piece on every robot; the second piece handled by elite robots or specialists | capacity per piece type, per-piece intake options |
| Pieces come from a human-player chute/station | 2023 substations, 2024 SOURCE, 2025 CORAL STATION, 2026 OUTPOST | Station-fed robots with no ground intake (funnel, hopper opening, shooter-intake) vs ground-intake robots. **This is almost always the season's key trade-off** | `intake.ground` / `intake.station`, physical chute with the H button |
| Endgame hang with tiers | 2019 HAB, 2022 traversal, 2024 chain + TRAP, 2025 shallow/deep, 2026 TOWER levels | Most robots take the lowest reliable tier; elite robots the top tier | climber level option |
| Balance/park on a moving element | 2023 CHARGE STATION | Everyone parks; auto-balance is a software assist | dynamic field element + assist option |
| Field obstacle with a clearance height | 2016 low bar, 2020 trench, 2024 STAGE, 2026 TRENCH | Short robots take the shortcut; tall robots carry more or reach higher | height option (real collider) |
| Passing/feeding pieces across the field | 2022, 2024, 2026 | Shooters that can lob; a feeder specialist on deep alliances | `passTarget` |

### Step 3 — build the presets (4–5)

1. **Common competitive build (the default):** the mechanisms for the highest-value task that a typical good
   team can build in 6 weeks. Usually: ground intake + the main scoring mechanism + the driver assist that task
   needs + the lowest reliable climb tier.
2. **Elite do-everything build:** every task, the top tier, and a turret where the goal type allows one.
3. **No-ground-intake variant:** the default without a ground intake, fed only by the human-player station.
   This preset tests "is a ground intake worth it?".
4. **Kitbot / low-resource build:** the simplest mechanism that scores the easiest goal, station-fed, driver-aimed,
   usually no climb. FIRST's KitBot has followed this pattern every year.
5. **Specialist(s):** the second game piece, the low goal, or the endgame.

Then add `robotOptions` for every decision where the analog table lists more than one real choice: intake type,
aiming, shooter type (fixed or pivot), scoring tiers, capacity (only if the rules don't fix it), height class and
climber.

### Step 4 — sanity checks

- Would a team really build this for this game? No turrets on placement robots, and nothing beyond the extension
  or height rules (`normalizeRobotConfig` enforces the rules).
- Every archetype must be able to score something and collect pieces somewhere (a station-fed robot needs a
  station intake).
- Speeds, cycle times and accuracy are estimates. Mark them `[EST]` and keep them the same across archetypes
  unless the mechanism really differs (a fixed shooter only scores from one spot).
- Use the simulator to compare the archetypes, not to confirm a guess: run matches with each preset and write the
  results down.

### Step 5 — record it

Add a `## <year> <GAME>` section here with the task table, the analog chosen for each task (and why), and each
preset. Say clearly that the archetypes are **derived from past games and the manual, not observed**. If
real-season information becomes available later, add it with sources and adjust the presets.

## Cross-season patterns (observed 2022–2026)

| Feature | What real robots do | Simulator model |
|---|---|---|
| **Ground intake** | Usually the defining trade-off of a season. Full-width "touch it, own it" intakes (often under the bumper) on most competitive robots; simpler robots skip it and depend on the human-player station. | `intake.ground` (engine). Without it, a piece on the carpet can't be picked up. |
| **Station / human-player intake** | Funnels, hopper openings or shooter-intakes that catch pieces as they leave the human-player chute. | `intake.station` + `stationSide`: `Robot.stationContains` catches pieces **in the air** in front of or above that side of the robot. |
| **Human-player feeding** | Human players physically drop or roll pieces down a chute, aimed at the robot. | The season models the real chute geometry and drops a free rigid body down it (H button, or automatic human player). |
| **Turret vs chassis aim** | Turrets were common in 2022 (shoot on the move with vision). In 2024 and 2026 most shooters were fixed to the chassis, and the robot rotated to aim (vision "auto-align" / heading lock). Pick-and-place games (2023, 2025) have no turret. | `launcher.turret` or `autoAlign` (heading servo with a fire gate, `Robot.autoAlign`) or driver aim. Pick-and-place seasons force `turret = false`. |
| **Scoring auto-align** | 2025 robots used vision / pose-estimate alignment to a chosen reef branch (left/right buttons), and 2024 robots auto-aligned to the AMP/TRAP. | Season `adjustCommand` hook drives the robot to the scoring pose, with sensor noise. Without it, the driver lines up and physics decides whether the piece goes on. |
| **Shooter type** | Fixed-angle shooters (e.g. kitbots) only score from one spot. Pivot/hood shooters score from a range. | `launcher.minAngle == maxAngle` + a speed cap for fixed shooters; the ballistic solver decides the rest. |
| **Capacity / hopper** | Fixed by the rules in some games (1 NOTE, 1 CORAL + 1 ALGAE); a key design variable in others (2022 cargo, 2026 FUEL hopper). | `hopperCapacity`, clamped by the season's `normalizeRobotConfig`. |
| **Size vs field obstacles** | Height set by field features (2024 STAGE 27⅞ in, 2026 TRENCH 22¼ in). | Real colliders; the robot's height really blocks it. |

## 2025 REEFSCAPE

- **Funnel-fed L4 elevator cycler**: the most common competitive design. An elevator with a CORAL end effector,
  fed by a funnel at the CORAL STATION instead of a ground intake. Many used vision alignment to the reef branch,
  with driver buttons to pick left or right.
- **Ground-intake all-rounder**: elite robots added a CORAL ground intake (for pieces knocked off or dropped) and
  ALGAE handling for the NET and PROCESSOR.
- **Mid-tier**: single-stage elevators (L2–L3) and L1 trough robots. ALGAE specialists existed on strong
  alliances.
- **Climb**: the deep CAGE was the high-value endgame.
- **No turrets.** A turret doesn't help a pick-and-place game, and in the simulator it made placement unrealistically
  easy.

Presets: *Funnel-fed L4 cycler* (default), *Ground-intake all-rounder*, *L2–L3 elevator*, *L1 trough bot*,
*ALGAE specialist*. See [REEFSCAPE.md](REEFSCAPE.md#robot-archetypes).

### 2025 default robot models (derived)

With no team picked, `src/seasons/2025-reefscape/archetypeRobots.ts` (`bodyModel: 'archetype-2025'`) assembles the robot
from its config. The parts are **derived** from the tasks and the patterns above, not copied from a team. All sizes, gear
ratios and sequences are [EST].

| Config | Drawn | Why (derived) |
| --- | --- | --- |
| `placement.maxLevel` 2-4, NET or reef ALGAE | cascade box-tube elevator; the carriage is the last member and every member rises by an equal share | the number of stages follows from the highest pose the config needs and the robot's height |
| `maxLevel` 1 and no lift needed | low flipper that carries the CORAL lying across and tips it over the bumper | L1 is 0.6 m up: an elevator would only add weight |
| `scoreSide: front` | short arm in the elevator's gap; it swings out before the lift rises | parked, the open-ended roller tool lies on the funnel's 35 deg slope, the angle L2 and L3 need too |
| `scoreSide: sides` / `ends` | arm plane turned across the robot / elevator on the left with the arm swinging over the top | the CORAL leaves on either face without turning the chassis |
| under 0.85 m tall with an elevator | open-topped lift with rear braces, arm pivot further forward | the parked tool fills the gap where the cross tubes would be |
| `intake.station` | sloped clear tray with side walls down to the parked tool | the station drops CORAL from 0.95 m. With `scoreSide: ends` it is two guide wings, because the arm swings through the middle |
| `intake.ground` | over-the-bumper roller intake that folds past upright inside the frame; the wrist tips back to take the CORAL | starts inside the frame perimeter and reaches past the bumper |
| both, under 0.8 m tall | no separate tray: the folded floor intake is the catcher | there is no room for a tray above it |
| `intake.secondary` ALGAE | roller claw in two halves with a free lane between them | the CORAL arm passes through the lane, so both tools share one lift |
| `climber.maxLevel` 2 / 1 | front yoke on parallel swing links / on telescoping rails | the deep CAGE is within a link's reach; the shallow one hangs at 0.87 m |
| `climber.grip` | roller pair or two hooks on the same yoke | the two common ways teams held the CAGE |
| `coralBuffer` | cradle behind the elevator | where the rules keep a CORAL while the claw carries ALGAE |

## 2024 CRESCENDO

- **Under-bumper intake + pivot shooter** was dominant. The robot rotates to aim at the SPEAKER, often with
  vision "auto-aim". The AMP is scored with the shooter or a small amp bar.
- **Turrets** were rare (heavy and complex) but let top teams shoot while moving.
- **SOURCE-fed robots** took NOTES from the human player through the shooter intake. The KitBot was a SOURCE-fed
  fixed shooter that scored from against the SUBWOOFER and in the AMP.
- **Amp/TRAP robots** skipped the SPEAKER shooter. Most competitive robots climbed; fewer scored the TRAP.

Presets: *Under-bumper pivot shooter* (default), *Turret shooter*, *SOURCE-fed shooter*, *KitBot (SUBWOOFER
shooter)*, *AMP + TRAP specialist*. See [CRESCENDO.md](CRESCENDO.md#robot-archetypes).

### 2024 sub-assemblies of the default robots (derived)

With no team picked, `src/seasons/2024-crescendo/archetypeRobots.ts` assembles the robot from its config. The choice of
parts is **derived** from the tasks and the patterns above; it is not a copy of any team. Dimensions are [EST].

| Config | Drawn | Why (derived) |
| --- | --- | --- |
| `intake.ground` | under-bumper roller, belt lift to the shooter; a belly belt run as well when it collects at the front | the NOTE is 2 in thick and flat: it stays flat through the robot |
| `intake.station` | open-topped NOTE tray with flared clear lips; SOURCE-only robots lay the tray back under the CHUTE | the CHUTE drops the NOTE from above the robot |
| `shooter: pivot` | belted tray, feed roller, top and bottom flywheel rows, on a front trunnion between two A-frames | the trunnion sits square to a 35 deg shot from the exit, so the exit barely moves over 8-62 deg, and the shooter folds down behind it |
| ... under about 21 in tall | the same shooter lying flat on two swing arms | there is no room to fold it down |
| `shooter: fixed` | the shooter bolted at 60 deg, two wheels per row | the KitBot shot from the SUBWOOFER |
| `launcher.turret` | the shooter on a bearing plate over the electronics, on the launch point | the exit must not move as it turns |
| `options.amp` | roller pair on telescoping rails on the shooter; a fixed shooter just lobs the NOTE | the AMP opening is 26 to 44 in high at the BUMPER |
| `climber.maxLevel` 2 | the rails extend further and pitch 58 deg, in line with the TRAP | from the hang the TRAP is 14 in ahead of the exit and 22 in above it |
| no shooter | elevator with a flip-over roller arm | reaches the AMP and, hanging, the TRAP |
| `climber.maxLevel` 1+ | two telescoping hooks on the CHAIN line | the match hangs the robot with the CHAIN 2 in ahead of its centre |
| `drive: tank` | six wheels and two gearboxes | drawn only when the config says so |

## 2026 REBUILT

- **Hopper size and fire rate** decide cycle time: "how much FUEL can you carry, and how fast can you empty it".
- **Turret vs fixed shooter**: turrets allow shooting on the move. Fixed double-wide shooters with chassis
  auto-align were more common and simpler.
- **Dumpers**: the shooter spans the whole front of the robot and FUEL leaves in several parallel streams (derived
  from Chief Delphi build threads; e.g. Team 9072 "Sandstorm": a 4-ball-wide shooter, 75-ball hopper, ~19 balls/s,
  and Team 7769's 2.75-ball-wide shooter). Throughput is the total balls/s, so the streams only widen the footprint
  of the shot (easier to hit the HUB opening, no turret). Modelled as `launcher.exits` / `launcher.exitSpan`, with
  `rate` as the total. Never combined with a turret. The stream follows Team 2910's test clip
  (`src/engine/robot/dumperStream.ts`, constants `[EST]`): one rope of touching two- and three-ball clumps in adjacent
  lanes, aim error mostly shared along the rope so it stays tight off the robot and opens near the top of the arc, and
  singles instead of clumps over the last 30 % of the load, at the same `rate`.
- **Trench-capable (≤ 22¼ in)** robots take the short path under the TRENCH. Taller robots with bigger hoppers
  must cross the BUMPs.
- **OUTPOST-fed** robots (no ground intake) depend on the human player's CHUTE.
- Climbers ranged from TOWER LEVEL 1 to LEVEL 3.

Presets: *Turret trench bot* (default), *Dumper + auto-align*, *Big-hopper BUMP bot*, *OUTPOST-fed
shooter*.

### How the stock robots are drawn — derived, not one team's robot

`src/seasons/2026-rebuilt/archetypeRobots.ts` (`bodyModel: 'archetype-2026'`) builds every robot that has no team model,
from the config alone. Each choice is **derived** from the constraints above and from mechanisms several 2026 teams share:

| Config | What is drawn | Why |
| --- | --- | --- |
| one exit | spindexer plate under the whole hopper, fixed feed column under the launcher, hooded two-wheel head | a single stream needs FUEL put in single file; a plate does that at any hopper size |
| `launcher.turret` | the head on a toothed bearing ring with its own motor | the ring sits at rail height, so the parked head stays under the TRENCH limit |
| no turret | the same head bolted to the two cross rails | simpler and lighter; the chassis aims |
| `launcher.exits` > 1 | full-width roller floor, two kicker rollers, one drum and hood as wide as the robot between plates | parallel streams need no single file |
| ground intake | roller carriage on racks: compliant front roller, second roller and ramp over the bumper, end wall that lengthens the hopper | starts inside the frame perimeter, reaches past the bumper |
| OUTPOST only | closed back wall, low tray and cheeks under the CHUTE | nothing has to cross the bumper |
| `hopperCovered` / `hopperExpansion` / `shotBlocker` / `climber.maxLevel` | clear lid / tied net rim / folding panel / telescoping hooks outside the hopper sheets | only when the option is set |

The column stands under the launcher and not at the plate's centre because the stock exit is 0.18 L ahead of the robot's
centre: a plate centred there would leave no room for a ball between column and fence. That is why it does not turn with
the plate as on a dye rotor. The flywheel is placed by walking back down the shot line from `launcherExit()` until it
fits inside the frame and height. Tube, wheel, plate and motor sizes are common FRC sizes `[EST]`.

## WCP CADathon: Hero Heist (standalone game) — derived, not observed

No robots exist for this CADathon, so every preset is **derived** from the manual's tasks plus past FRC robots.

Task table (manual pp. 4-18, heights from the field CAD):

| Task | Acquired from | Goal geometry | Constraint |
| --- | --- | --- | --- |
| SPEECH BUBBLES (7 in foam balls) | Carpet grid, SQUAD WALL chute | 20 in windows: 45° slope (UPTOWN), flat top hole (DOWNTOWN), vertical funnel up to 2.9 m (FOOTHILLS) | Launch only fully inside the LAUNCH ZONE; MYSTIC 6, GADGETEER 3/4 |
| STORY PANELS (24 in, ½ in rings) | Carpet by the SQUAD WALL, slide slots at 0.65 m | Slits ~1 in wider than the panel (DOWNTOWN horizontal, UPTOWN 45°), top-fed baskets with rims at 0.78 / 2.23 m | Never launched; COMMANDER 3, GADGETEER 1/2 |
| TOWER climb | 66 in truss, three pads | Bottom clearance 35 / 45 in | No part above 78 in |

Past analogs: bubbles = 2020/2022 power-cell/cargo shooters (hopper + flywheel, turret or chassis aim); panels = 2019
hatch panels (wide flat piece into a narrow slot, vision alignment, station-fed vs floor rollers) and 2023/2025 lifts for
placement height; mixed robots = 2019 hatch + cargo dual-mechanism robots; climber = 2020/2022 bar climbs under a fixed
ceiling. Class rules (manual p. 18) decide what a robot may hold, and the CAD heights decide which baskets a lift
reaches: low baskets need a 55 in panel lift (GADGETEER and up), high baskets 113 in (COMMANDER only); the 78 in climb
ceiling limits robots taller than 33 in to MEDIUM and taller than 43 in to LOW.

Presets: *Gadgeteer · dual mechanisms* (default), *Gadgeteer · shared tool*, *Commander · panel magazine*, *Commander ·
station gripper*, *Mystic · turret shooter*, *Mystic · chassis shooter*. Options: hero class, floor + station vs
station-only collection, chassis assist / turret / manual aim, MAILBOX reach, panel vision assist, panel preload,
climber level.

## Earlier seasons (patterns only, not yet in the simulator)

- **2022 RAPID REACT**: turret + Limelight auto-aim shooters that shoot on the move; ground intakes universal;
  traversal climbers.
- **2023 CHARGED UP**: the ground-intake vs substation-only trade-off; elevator or arm placers; auto-balance on the
  CHARGE STATION.

## Sources for the observed patterns

Gathered by web search after these seasons were played (page fetches were blocked, so from search-result
summaries). A new game won't have sources like these at kickoff; use the procedure above.


- [Chief Delphi: Share your REEFSCAPE controller layout](https://www.chiefdelphi.com/t/share-your-reefscape-controller-layout/504821): reef auto-align and left/right branch buttons.
- [Chief Delphi: Generating reef alignment poses](https://www.chiefdelphi.com/t/generating-reef-alignment-poses-an-example-showcase/491876): pose-based reef alignment.
- [Team 2910 2025 recap](https://frcteam2910.org/2025/05/07/2025-recap-post/): an elite 2025 design.
- Team 254 robot write-ups: [1](https://www.team254.com/?p=18644), [2](https://www.team254.com/?p=18432).
- [Chief Delphi: Stop overcomplicating REBUILT](https://www.chiefdelphi.com/t/stop-overcomplicating-rebuilt/513157): 2026 archetypes, hopper-first design.
- [DeLaSalle Robotics 2024 repository](https://github.com/DeLaSalle-Robotics/DLS-Robot-2024): a 2024 team repository (also the mirror of the 2024 manual PDF).

## Intake side

Every archetype puts the floor intake on the **back** of the chassis (`intake.groundSide: 'back'`), opposite the
scoring mechanism (shooter, elevator or arm at the front). Real robots do this so the driver collects with their back
to the goal, then turns (or lets auto-align turn) to score. The orange roller, striped bumper and glowing pickup patch
in the 3D model, and the INTAKE/SHOOTER labels on the menu robot, mark the side. [derived]

## Real team robots (playable, `season.teamRobots`)

Past seasons also offer real top robots (at least six per season, including nine for 2026), picked in the menu under "Play as a real robot" (QoL only; not
needed for a new game at kickoff). Each is a normal `RobotConfig` (capabilities the team published; anything not
published is marked `[EST]` in `src/seasons/<season>/teamRobots.ts`) plus `config.model`, a simplified animated 3D
model registered with `registerRobotModel` (`src/engine/robot/models.ts`). Models are built from the team's photos /
CAD renders to match the silhouette and signature features, not internals. They are visual only: capture zones,
launch points and scoring still come from the config, and the floor intake follows each profile’s configured side. Roller colors follow the robot references where available.

| Season | Robot | What the model shows | Sources |
| --- | --- | --- | --- |
| 2024 | 254 Vortex | blue "goalpost" climber uprights + black truss crossbar, NASA sponsor panel, turret with tall D-plates and two pairs of flywheels out the sides, amp arm | 254 2024 Technical Binder; team254.com/first/2024 photos; Chief Delphi "2024 VORTEX" |
| 2024 | 1690 Doppler | 11 in pancake deck with exposed motors, silver ladder arm that swings the shooter box from flat to vertical, thin climb hooks. The arm pivots right above the under-bumper intake (back) and shoots off its nose at the other end; for the AMP it stands just past vertical with the intake end at the wall | Chief Delphi "Orbit 1690 Presents: Doppler"; reveal video |
| 2024 | 4522 AXL | raw silver frame + X brace, braced elevator, carriage with 2×2 flywheels that rises for AMP/TRAP, twin outer climber tubes with bronze hooks and exposed belts | Team SCREAM Open Alliance thread; The Blue Alliance 2024 media |
| 2024 | 2056 LOW-KEY | white triangular sponsor tower that fits under the STAGE, 17 in shoulder arm with a pocketed shooter box and blue 4 in flywheels, under-bumper intake + conveyor, riveted baseplate, pneumatic double hook | OP Robotics 2024 Crescendo Technical Binder (2056.ca) |
| 2025 | 2910 Spectre | lattice-truss telescoping arm on a geared pivot, green LED strips, brass ballast, arm climber carriage | Onshape "Spectre" article; frcteam2910.org 2025 recap; TBA 2025 media |
| 2025 | 1323 MadTown | blue pivoting four-stage elevator with cable chains, black sponsor gussets, CORAL + ALGAE floor intakes | Chief Delphi "1323 MadTown Robot Reveal?"; TBA 2025 media |
| 2025 | 254 Undertow | blue two-stage elevator with zig-zag top, smoked CORAL funnel with NASA logo, ground intake linkage, roller-claw climber | 254 2025 Technical Binder; team254.com/first/2025 photo |
| 2025 | 1778 SubZero | silver belt elevator with an A-frame brace, two cascading stages, carriage arm that swings 290° to either side (scores side-on to the REEF), floor intake that folds up under the hanging arm for the handoff, no climber | Chief Delphi "1778 Chill Out \| REEFSCAPE Robot Reveal" and "1778 2025 CAD & Code Release" |
| 2026 | 4414 RIPCURRENT | smoked bumper walls, teal trusses, flat spoked dye rotor, pancake turret on a column, hopper extension that slides out with the latched intake | 4414 2026 Technical Binder (2026.team4414.com) |
| 2026 | 1323 MadTown | black sponsor-panel hopper box, slatted top cage, dye rotor + turret on a column (a smaller, slower-firing RIPCURRENT), and a slatted SHOT BLOCKER hinged on the intake-side top edge | 2026 Champs match photos/video; Chief Delphi "How does 1323 get away with such a complicated robot?" |
| 2026 | 254 Overload | smoked hopper box with sponsor decals, full-width plate-wall shooter, intake on blue truss rails that retracts while shooting | Chief Delphi "Team 254 Presents: Overload" |
| 2026 | 1690 Kepler | black X-lattice walls, top arch, turret on an 8 in bearing, gear-driven shooter | Chief Delphi "FRC Orbit 1690 2026 Robot CAD Release" |
| 2026 | 4946 Moto Moto (BUMP) | half-circle "roomba" ~30 in tall: D-shaped bumper, round clear hopper, dye rotor, turret on a center column, silver goalpost over the flat-side intake | 4946 2026 Engineering Report; Chief Delphi "4946 The Alpha Dogs 2026 Robot: Moto Moto" |
| 2026 | 3476 Sandspit (BUMP) | tall closed clear hopper, black dotted corner posts, orange rails + A-frame, teal printed lattice, wide multi-lane shooter, retracting intake | Chief Delphi "Team 3476: Code Orange 2026 Sandspit Robot Reveal"; TBA 2026 media |
| 2026 | 9483 Enigma (BUMP) | too tall for the TRENCH: black hopper box with big team numbers, silver corner extrusions, spindexer bowl, turret | Chief Delphi "Team 9483 Presents: Enigma"; TBA 2026 media |


**Shot blocker (1323).** On the real robot the X-braced end plate of the hopper rides up on a riser and tips out flat (GIF in Chief Delphi topic 511632, post 372), which is what the model and its collider do (`mechanism: 'lift'`). `config.shotBlocker` is a full-width panel on the intake side, so it
extends past the same side as the intake (R: 12 in past the FRAME PERIMETER, on one side; 30 in max height). It swings
from folded on top to `atan2(rise, reach)` above horizontal in `seconds`, driven by `RobotCommand.block` (toggle F /
gamepad L3, rebindable). Its collider is a real 4 cm Rapier plate on the robot body that stops game pieces and hits
field structure, so a raised blocker catches the TRENCH arm and the robot can't drive under it; it can't be raised
while under the arm. Other robots don't touch it (it sits above bumper height, and a thin plate would wedge robots),
which is the one approximation. The intake can't run while it is up or moving (it covers the intake side). Against a
front-edge dumper (254) parked bumper to bumper, 0 of 20 shots get past it raised vs 20 of 20 stowed
(`tests/shot-blocker.test.ts`); streams outside its width, or from a turret set back from the edge, can still clear
it. AI-driven 1323s don't raise it yet.

**Stock 2026 weight and chassis-aim tolerance.** Every stock 2026 robot (presets and team robots) weighs 150 lb
(`REBUILT_ROBOT_MASS`, user decision; R408's 135 lb + battery is 148 lb, so the weight slider goes to 150). The presets'
`weight` field now only scales acceleration. Chassis-aimed 2026 shooters fire within 0.15 rad (~9°) of the HUB
(`launcher.alignTolerance`; other seasons keep ~3°), so a shove costs accuracy instead of stopping the stream.

### Additional top-team profiles

The additional profiles live in each season's `additionalTeamRobots.ts`, keeping independently contributed
robots separate. Their sources are linked in each profile's `source`. Geometry is a simplified recreation;
unpublished drive speeds, dimensions, capacity, accuracy and mechanism timings are simulator estimates,
not measured team rankings. 2025 profiles vary the actual lift/release/harvest/climb parameters that rules use.

| Season | Added robots | Distinguishing behavior |
| --- | --- | --- |
| 2024 | 1323 MadTown, 118 Twister, 4414 TIDEPOD | Mid-frame shooter with a folding AMP roller box, turret with diverter, and tipping shooter that hands over to a leaning elevator; drive acceleration and climb timing differ. |
| 2025 | 1690 WHISPER, 2056 LIGHTNING, 118 Firefly | Vacuum end effector, continuous-belt elevator/gripper, and separate roller channels. Lift speeds 2.2/2.5/1.9 m/s; release delays 0.30/0.40/0.25 s; harvest delays 0.35/0.45/0.30 s. All support full scoring; differences are throughput and mechanism design. |
| 2026 | 2910 Re•Blitz, 1678 Limestone, 971 Mixtape | Champs hard-roof drum/roller-floor rebuild, expanding net hopper, and twin turret model. Rates, capacities and their sources are in the table below. Mixtape holds 35 FUEL [packed; previous user tuning 33]. Its heads share the engine's one aim and launch point; independent turret streams are not simulated. |

### Robots added from CAD / reveal research (3 per past season, 6 for 2026)

Each was picked from a Chief Delphi reveal or CAD release with photos or renders, modeled in
`src/seasons/<year>/moreTeamRobots.ts` in the clean flat style of rebuildsim.com (solid colours, clear walls, every
part on a post or plate). Stats the team published are used as stated; everything else is `[EST]`, scaled from the
robot's hardware so the comparison stays fair.

| Season | Robot | What the sources showed | Stats used |
| --- | --- | --- | --- |
| 2026 | 6329 ROMAN | 20.75 in spindexer drum, roller floor, "upkicker", turret, long-armed four-bar intake that folds on impact | now ROMAN II, a drum robot: see the numbers table below |
| 2026 | 1778 HAILSTORM | spindexer with grip-taped "bottle rocket" cone (from 4180), compact turret, slapdown intake | cap 38 [fits under its hard lid], 11/s, intake 11/s |
| 2026 | 5940 Croquembouche | double turret on a floor conveyor, black net roof; later rebuilt because of brownouts | cap 33 [packed; user-reported ~30], 13/s [EST], intake 13/s |
| 2026 | 7769 CHUNK | static-hood wide shooter on 4 in stealth wheels, intake racks that slide out and shuffle | cap 65 with the net, 19/s [EST], intake 12/s |
| 2026 | 9128 Retrial (first version: Triple Threat) | three fixed lanes, fixed hood, flip-down intake whose pin pulls the hopper in, folding "hopper flopper" top | cap 80 (team: "full hopper (~80 fuel)"), about half of it fits under the TRENCH (team: "<~50% full"), 25/s (team interview: 25–30), intake 17/s [EST] |
| 2026 | 604 Toploader | tall 27 in BUMP robot, single-stream turret over a dye rotor (team prototype ~15 BPS), white corrugated walls, hopper slides out with the intake, no climber | cap 85 [user-reported 80-90], 14/s [team prototype ~15], intake 16/s [EST] |
| 2025 | 1678 SubLime, 971 Fiddler, 341 Miss Daisy | tall-tower tipping arm / truss elevator with maroon claw / continuous elevator + lantern shoulder | lift, cycle and speed [EST] |
| 2024 | 1114 Skyfall, 2910 Typhoon, 581 Titan | pivoting shooter arm (code repo: arm + intake only) / TURRET with any-angle feed, slow climb / 25.5 × 28.5 in, long hooks | speed, accel, climb time [EST] |

**Intake rate (2026).** `RobotConfig.intake.rate` caps how many FUEL/s the floor intake swallows (`Robot.tickIntake`; unset
= unlimited). Nobody publishes it, so `INTAKE_RATE` in `src/seasons/2026-rebuilt/teamRobots.ts` scales it from the
intake's width and how uninterrupted the ball path is (4414 fastest, small slapdown intakes slowest). Together with
hopper capacity and fire rate it is shown on each robot's picker card.

### 2026 capacity, fire rate and accuracy: where each number comes from

Researched 2026-12-28 from tech binders, Chief Delphi threads (CD t/...), FUN's Behind the Bumpers interviews (BTB) and
balls counted frame by frame in match video. These replace the earlier packing estimates and user tuning, except where
marked. "Counted" is one second or so of one match, so read it as ±2 FUEL/s. Accuracy is the hit rate from 3 m;
only 2910, 1114 and 1678 have a published or observed figure, the rest are [EST] relative to those.

| Robot | Capacity | FUEL/s | Accuracy % |
|---|---|---|---|
| 4414 RIPCURRENT | 105 (binder: 85+ under the TRENCH, 100+ with the net) | 14 (team: gap-free 12-14, CD t/519602 #103) | 90 [EST] |
| 1323 MadTown | 60 [EST] | 13 (counted, Daly Q87) | 88 [EST] |
| 254 Overload | 80 (binder p14: ~50 to ~80) | 23 (team: ~22-24, CD t/516252 #113) | 86 [EST] |
| 1690 Kepler | 48 (most this model holds without spilling; team: "around 60", BTB) | 13 (viewer's count, CD t/515277) | 88 [EST] |
| 9483 Enigma | 80 [user] | 12 (counted, Johnson Q35) | 90 [EST: "far more accurate" than 1678, CD t/515707] |
| 4946 Moto Moto | 96 (team, most intaken on the field; 110 packed, CD t/516237) | 14 (counted by a viewer; team says ~15) | 88 [EST] |
| 3476 Sandspit | 70 (team slides, CD t/526692) | 18 (counted, Archimedes Q46; team said ~15 before Champs) | 84 [EST] |
| 2910 Re•Blitz | 55 (team average, CD t/521705 #201) | 32 (binder: over 30, sustained max 34) | 90 (same post) |
| 1678 Limestone | 78 raised (team: 75-80, BTB), 50 lowered [user] | 24 [EST: like 254] | 80 (viewer: 20-25% missed in the reveal, CD t/515707 #8) |
| 971 Mixtape | 35 [EST: packed] | 14 both turrets (counted, reveal) | 90 [EST] |
| 1114 Simbot Tim | 80 (team, BTB) | 20 (counted, Archimedes Q48) | 96 (team: 95-98, CD t/522887 #9) |
| 581 Rubble | 65 [EST] | 22 [EST: like 254] | 86 [EST] |
| 6329 ROMAN II | 65 (team: 60-70, BTB) | 23 (team, BTB) | 86 [EST] |
| 1778 HAILSTORM | 38 [EST: fits under its lid] | 11 [EST: like the 9483 and 1706 spindexers] | 86 [EST] |
| 5940 Croquembouche | 40 [EST] | 13 [EST: like 971 and 1706] | 87 [EST: team calls accuracy its strength] |
| 7769 CHUNK | 65 (team: 65-70 full, mostly 50-60 in matches) | 19 [EST: 2.75 FUEL wide] | 87 [EST] |
| 9128 Retrial | 80 (team, CD t/515730) | 25 (team: 25-30, BTB) | 82 [EST] |
| 604 Toploader | 85 [user] | 14 (team prototype ~15, CD t/524289) | 88 [EST] |
| 9470 Ctrl-Alt-Defeat | 62 [EST] | 22 [EST: like 254] | 86 [EST] |
| 6800 Downpour | 75 (team, 15 of them from the net, BTB) | 22 [EST: 4 FUEL wide] | 86 [EST] |
| 1706 Mirage | 40 [EST: rigid box; the real net roof adds an unpublished amount] | 13 (team: 12-13, CD t/522276 #25) | 86 [EST] |
| 1987 Cyclone | 50 (technical book) | 16 (book: 18 feed rate; 8-13 effective early on, CD t/517100) | 85 [EST] |
| 9496 Matterhorn | 62 [EST] | 16 (counted, Galileo Q9) | 84 [EST] |
| 3256 Aimbot | 100 (team) | 9 (team: 8-10) | 84 [EST] |

### Folding hopper top (`hopperFolds`)

9128's top panels are passive: springs hold them up and the TRENCH arm pushes them down. `Robot.updateRoof` lowers the
model's `roofline` only as far as the arm (`Robot.overheadBeams`, set by the season) pushes it, FUEL inside holds it up,
and a load too tall for the arm makes the raised top solid, so the robot stops against it. Nothing folds in advance.

### Flexible hopper nets and loaded clearance

The net robots (581, 6800,
254, 1323, 4414, 9470) carry their rigid-box load under TRENCH height; past it the net stretches over more FUEL, a
taut dome ((1 − u⁴)(1 − v⁴), `hopperNetCeiling`) about 6 in above the rim. 4414's very elastic net stretches to
about 29.5 in for the binder's 100+, compared with the 20–24 additional FUEL estimated for the other nets. The loose FUEL pile's ceiling follows the drawn net (`setStretch`), so a FUEL
entering a slack net lands on the pile rather than up in the dome. Above the threshold, `hopperExpansion`
interpolates the allowed envelope and adds a massless
upper collider. Actual ball surfaces lift the crossed strands locally, with sag between contacts and fixed rim anchors;
two soft reinforcement seams make the deformation easier to see. Emptying lowers both the roof and collider. Robot routing uses `clearanceHeight`, so an
overfilled net robot chooses the BUMP instead of planning through the TRENCH. The fixed shooter exit height
stays unchanged. While a net/telescoping robot is over a TRENCH arm, or within 0.6 m of one, its intake stops taking FUEL once the
envelope would exceed `TRENCH_SAFE_HEIGHT` (22.25 in minus ½ in), via `SeasonRules.overheadClearance` and
`Robot.intakeRoom`; it resumes after it clears the TRENCH. This keeps an intaking driver from swelling the hopper into
the arm and jamming. Multiplayer derives the same net shape from the existing replicated held-piece count.
This is an approximate rigid collision envelope for a flexible net; individual strand elasticity is not simulated.
Use the gallery's “Full hopper (100%)” pose to inspect the bulge and “Stowed” to inspect the relaxed roof.


Limestone’s `hopperExpansion.mechanism = 'telescoping'` uses a rigid raised rectangular rim,
exposed nested lift tubes and slider collars. A crossed net bridges the roof to the intake lip;
it is separate from the elastic domes on 254/4414. F raises this mechanism from 50 to 78 FUEL capacity; lowering waits until the load is at most 50 FUEL, so its visual roof, collision height
and routing agree. Real Citrus uses hybrid driver/automatic controls; this implementation
uses the hopper toggle to approximate that control sequence. The 50-FUEL
threshold is simulator tuning, not a published Citrus measurement. Source:
https://www.chiefdelphi.com/t/1678-citrus-circuits-2026-cad-and-robot-code-release/521535?page=2

Additional visual detail includes pulley flanges, transmission belts, motor cans, shaft hubs,
pocketed plates with fasteners, camera brackets, elevator belts, and vacuum-cup bellows.
2024 layouts distinguish MadTown’s long blue climber arms on both sides of a short pivoting shooter, Twister’s gold
truss turret with eight wheels, TIDEPOD’s eight-flywheel shooter and leaning teal elevator, and
AXL’s silver elevator with two outer hooks. These are procedural reference-based models,
not exact CAD imports. MadTown reference: https://www.thebluealliance.com/team/1323/2024
(pit photo https://i.imgur.com/bdVVTHY.jpeg).

### 2025 cage climbers

Climbs drive the real chassis onto a swinging cage, attach a revolute grip joint, then move the
robot-side anchor to model winching. The cage stays dynamic. Roller claws grip one vertical pipe
and permit limited twist; hooks/bar grabs constrain twist and allow limited rocking. Grabber
reach, stiffness, damping, winch travel and balance are simulation estimates.

- 254 Undertow: roller claw and latch, followed by a winch that pivots the claw under the cage
  ([team page](https://www.team254.com/first/2025/),
  [2025 binder, climber p17](https://media.team254.com/2025/09/985607eb-2025-Tech-Binder-254.pdf)).
  The simulated 0.4 s latch and 0.95 s winch are estimates based on the binder's sub-second targets.
- 2910 Spectre: compliant wheels intake the cage into one-way latches, then the arm pulls down
  and locks; the sliding carriage positions the chain over the center of mass
  ([team's Onshape article](https://www.onshape.com/en/blog/spectre-2025-first-world-championship-robot-built-in-cloud-native-cad)).
  Total latch plus winch time is the reported 1.5 s; the 0.35/1.15 s split is estimated.
- Other roster grip-style assignments are estimates from the existing mechanism representations.
  Custom robots default to rollers for deep cages and hooks for shallow cages; drivers can choose
  either style. Stock winch time remains 3.6 s.
