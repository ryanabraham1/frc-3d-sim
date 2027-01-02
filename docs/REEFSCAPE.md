# 2025 REEFSCAPE implementation

Select **2025 REEFSCAPE** on the home screen. The host's selection also controls the multiplayer room.
Joining peers adopt the room's season and defaults; each driver can configure their own robot and cage.
Rooms support the existing six driver slots and spectators in either season.

## Manual source

The rules come from the supplied **2025GameManual.pdf**, 164 pages: ARENA V4, Game Details V13,
Game Rules V11 and Robot Construction Rules V11. Page numbers below are the printed manual pages.
No later team updates were used. The drawn field and every position the manual doesn't dimension come from the
official field CAD ([below](#field-cad)); AprilTag poses are WPILib's 2025 welded layout.

| Feature | Manual reference | Implementation |
|---|---|---|
| Field and markings | §5.1–5.2, pp19–22 | 57 ft 6⅞ in × 26 ft 5 in; clipped station corners, guardrails, starting lines, reef zones, 46 × 146½ in barge zones running to the guardrail, PROCESSOR AREAS outside the guardrail beside the opponent's processor |
| Reefs | §5.3, pp23–24 | Two hexagonal reefs; L1 troughs; 12 branches per level at L2/L3/L4; 13 in pipe spacing, specified heights/insets and 35° lower branches |
| Barge, cages, nets | §5.4, pp25–27 | Truss with center support; six free-swinging cages (pendulums hung from the 62 in truss, deep ones on chain) at stated lateral offsets with shallow/deep bottoms; 4 ft × 12 ft nets slung as troughs, lowest point 76 in up |
| Processors, stations | §5.5–5.6, pp28–32 | 28 × 20 in processor opening, 7 in bottom; four station mouths at 37½ in |
| Pieces | §5.7, pp33–35 | Hollow CORAL visuals: 4½ in OD, 4 in ID, 11⅞ in length; ALGAE diameter 16¼ in |
| AprilTags | §5.8, pp35–39 | All 22 IDs at WPILib's poses, the BARGE's looking 30° down; visual markers |
| Staging/cages | §6.3.4–6.3.5, pp45–46 | 126 CORAL, 18 ALGAE; one optional preload per robot, six CORAL MARK CORAL with ALGAE atop (48 in from the wall, ±72 in, measured from Fig. 6-2), twelve staged reef ALGAE, remaining CORAL in alliance station reserves; each station's team sets its cage depth, the rest stay deep |
| Match timing | §6.4–6.5, pp46–48 | 15 s AUTO + 3 s scoring delay; 135 s TELEOP (last 20 s endgame) + 3 s final assessment |
| Scoring | §6.5.1–6.5.4, pp48–50 | AUTO CORAL 3/4/6/7, TELEOP 2/3/4/5, processor 6, net 4, leave 3, park 2, shallow 6, deep 12 (by the cage actually climbed; any of the alliance's three cages qualifies) |
| Ranking points | Table 6-2, p50 | AUTO, CORAL, BARGE bonuses; win 3, tie 1; Coopertition needs two processor ALGAE per alliance and relaxes CORAL to three levels |
| Robot size | R104, p78 | 42 in starting height and 120 in frame perimeter; G409 restricts inventory to one CORAL + one ALGAE |

## Field CAD

Everything you see of the field's structure is the official FE-2025 assembly, simplified for the browser:
`public/models/field/2025-field.glb` (1.88 MB, 129,719 triangles), made by `tools/prepare-2025-field-cad.mjs`, loaded by
`fieldCad.ts` when a match is set up. The game draws only what moves or isn't in the file: carpet, tape, AprilTag faces,
the REEFSCAPE lettering, NET cloth, staged pieces and the driver station's clear windows.

| | |
|---|---|
| Source | AdvantageScope "2025 Field (Welded)" V3, a glTF conversion of FIRST's REEFSCAPE FIELD (FE-2025) that keeps the part numbers |
| URL | https://github.com/Mechanical-Advantage/AdvantageScopeAssets/releases/download/default-assets-v2/Field3d_2025FRCFieldWeldedV3.zip |
| Size, sha256 | 3,787,054 bytes, `c78963eb4c04e264b0b11cfe5edc66135939849f270401deefc6789187b45dd2` |
| `model.glb` inside | 14,366,548 bytes, 2,782,972 triangles, `9c4a04a8051bdfe62db38c884382b5b4464173857c4d064cf862b0ddc71b7fe1` |
| Licence | BSD-3-Clause, © Littleton Robotics (`public/models/field/2025-field.LICENSE.txt`); the field design is FIRST's |

FIRST's own STEP file (`Field_STEP.zip`, 297 MB, linked from the season page) was not used: its server accepted the
connection but never delivered the file.

Colliders stay the game's own (`field.ts`) and are the same on the page, in the worker, in Node and for every
multiplayer peer. If the asset can't be loaded, the same primitives are drawn as a stand-in and the match plays the
same. `tests/reefscape-field-cad.test.ts` casts rays through both to keep them together.

- **CAGES** are the CAD cage and chain hung on each swinging body.
- **NET** (`netTrough.ts`): the cloth follows the CAD's hanging profile and sags under the ALGAE in it, worked out from
  where each ALGAE is drawn, so nothing extra is replicated. The collision surface is a fixed trough 2 cm lower.
- **CORAL holders** behind the stations show as many CORAL as the human players have left.
- **Lights** are the truss's white panels; which panels share a segment is [EST].

What the CAD corrected in the earlier, figure-based field:

| Element | Was | CAD |
|---|---|---|
| Truss beam | two beams 0.8 m apart | one 0.306 m square box beam, 1.576–1.881 m up |
| Truss columns | 0.6 m wide, three | 0.306 m square at the middle and ±4.287 m |
| NET | flat floor in a 1.22 m box, 0.48 m walls | trough 1.016 m between rims at 2.224 m, bottom 1.908 m, end and divider plates |
| L1 trough | sloped down toward the REEF, 0.32 m at the back | rises 15° toward the REEF, 0.406 → 0.468 m, behind an 18 in lip |
| REEF deck | flat at 0.48 m | 0.518 m with a clear cone to 0.794 m |
| BRANCH ends | pipe *axis* at the manual's inset and height | pipe *surface* there: axis 1.2–2.1 cm further in, L2/L3 1.7 cm lower |
| CHUTE | 55° ramp, 0.85 m long, 35° lip | straight 35° ramp, 0.43 m |
| CORAL STATION face | (0.850, 0.625), 53.7° | (0.847, 0.650), 54° |
| PROCESSOR | x = 6.000 m | x = 5.9875 m |
| PROCESSOR AREA tape | 43⅜ in along the wall, 90 in deep | 90 in along the wall, 43⅜ in deep |
| Driver wall, guardrail | centred on the field edge (5 and 3 cm inside) | inner faces on the field edge |
| CAGE pivot | 62 in (1.575 m) | 1.512 m, in the eye nut |
| BARGE tags | upright | 30° down |
| Starting line, zones | tape centred on the dimension; white centre line | tape inside/outside it as built; no centre line |

**Known mismatch, not changed:** the CAD stages the low ALGAE (0.910 m) on the faces with tags 21, 19, 17 (blue) and
10, 6, 8 (red), and the high ALGAE (1.313 m) on 18, 20, 22 and 7, 9, 11, each 0.679 m from the REEF's centre. The sim
has high and low the other way round, 8 cm further out and 2 cm lower. That parity is used by `rules.ts`, `bots.ts` and
`hud.ts` as well as the field.

## Playing the mechanisms

### Robot archetypes

The Robot panel offers five **archetype presets** based on what 2025 teams actually built (see
[`ROBOT-ARCHETYPES.md`](ROBOT-ARCHETYPES.md) for the research and sources), plus per-mechanism options so
you can compare trade-offs such as *ground intake vs. funnel only*:

| Preset | CORAL | CORAL intake | ALGAE | Auto-align | Climb |
|---|---|---|---|---|---|
| **Funnel-fed L4 cycler** (default) | L1–L4 elevator | CORAL STATION funnel only | knock off with the elevator | yes | deep |
| **Ground-intake all-rounder** | L1–L4 | ground + funnel | reef + floor → NET + PROCESSOR | yes | deep |
| **L2–L3 elevator** | L1–L3 | funnel | reef → PROCESSOR | yes | shallow |
| **L1 trough bot** | L1 only | ground | reef + floor → PROCESSOR | no | shallow |
| **ALGAE specialist** | none | none | reef + floor → NET + PROCESSOR | yes | deep |

Options: *CORAL scoring* (none / L1 / L1–L3 / L1–L4), *CORAL intake* (funnel / ground / both),
*ALGAE* (knock off / reef only / reef + floor), *ALGAE scoring*, *reef auto-align* and *climb*. There is
no turret: a pick-and-place game has no use for one, and a turret made placement unrealistically easy,
so saved configs with a turret are normalized to a fixed end effector.

Rule-derived limits are 42 in starting height, 120 in frame perimeter (R104), up to 18 in mechanism
reach beyond the frame (R105/G415), one of each piece (G409), and 0–1 CORAL preload (§6.3.4).
Elevator speed, cycle time, reach and drive speed are simulation tuning values (the manual doesn't set them).

### Placing CORAL (physical)

Keys **1–4** select the level. Drive to your REEF and hold **Space**:

- The elevator rises to the level and the end effector extends toward the nearest open BRANCH on the
  face you're approaching (the other BRANCH once one is full; the emptier half of the trough for L1).
- **With reef auto-align** (as most 2025 robots had: vision / pose-estimate alignment with left/right
  branch targets) the robot drives itself onto that BRANCH's scoring pose and releases when lined up.
  A small random vision error (σ ≈ 0.25 in) is added per attempt.
- **Without auto-align**, *you* line up; the HUD shows how far left/right the BRANCH is. Space releases
  as soon as the mechanism is in position — wherever the robot is.
- **L1** is laid in the trough the way each robot does it: nosed in end-on (`placement.trough: 'end'`) or lying across
  (`'across'`). Teams that scored L1 with their floor intake (`placement.troughFrom: 'intake'`: 111, 118, 422, 581, 1323, 1778,
  5940; sources in `config.ts` `L1_INTAKE`) keep a CORAL there when it is collected with L1 selected, and score it from there.
  A CORAL already in the end effector (collected for another level, or from the station) never goes back: it is scored with
  the end effector. Selecting another level hands it over after all. Everyone else uses the end effector. Auto-align picks the emptiest place on the face (`TROUGH_SLOTS`). Lying across, two CORAL fit side by side and
  two rows deep; the first is dropped gently against the lip and the next is pushed over it into the back row. The usual
  method of 971 is not confirmed, and exit speeds are [EST]. `tests/slow/reefscape-l1.test.ts` fills a
  face with every team robot.
- **Mechanisms stay out of the REEF.** With auto-align, a robot whose tool swings through the trough or the BRANCHES on its
  way up waits 0.3 m off the REEF until the tool is in place (`placement.raiseGap`), for CORAL and REEF ALGAE alike. Every
  robot keeps its tool up after scoring until it has backed away, and a floor intake stays folded where it would land in a
  REEF. `tests/slow/reefscape-reef-clearance.test.ts` measures the drawn parts against the REEF. Mechanisms have no collider
  there, so a robot driven without auto-align can still raise into it.
- The released CORAL is a free, hollow rigid body (a tube of collider staves) launched along the
  BRANCH's axis (down onto L4, 35° down onto L2/L3, sideways into the L1 trough). It scores only if the
  real BRANCH pipe ends up inside its bore (§6.5.1) and it stays there 0.3 s. From testing: L2/L3 score
  within about ±0.9 in laterally and miss at ~1.3 in; L4 tolerates ~1.3 in and a few degrees of yaw.
  A missed CORAL bounces off the REEF onto the carpet.
- **A full place stays full.** The CORAL comes out along its path and is let go where it meets one that is already there
  (`releaseStop`), never inside it, so extra CORAL on a taken BRANCH or a full trough falls off. End-on, four CORAL fit side by side
  in the trough, a fifth may settle on top, and the rest drop. `tests/reefscape-full-reef.test.ts`.
- The elevator / arm only rise into scoring position **while Space is held** (the same press that starts
  auto-align); otherwise they stay stowed low for driving. Let go early and they drop back down.
- **Side scorers** (robot option "Scorer faces: Both sides", e.g. 1778 SubZero) have an arm on the elevator
  that swings out to either side: auto-align parks the robot parallel to the REEF face, and the CORAL leaves out
  of whichever side faces it.
- **End scorers** ("Scorer faces: Front and back", e.g. 1690 WHISPER) have an arm that rotates over the top of the
  elevator: auto-align keeps whichever end already faces the REEF, and the CORAL leaves out of that end, including
  the end with the floor intake.
- **Ground-intake handoff:** a CORAL picked off the carpet rides the intake as it folds in and is handed to the
  end effector (`placement.handoffSeconds`, 0.5 s default [EST]). It can't be scored until the handoff is
  done. Funnel CORAL drops straight into the end effector, and end effectors that pick CORAL up themselves
  (2910 Spectre) skip the handoff.

Staged ALGAE physically sits in front of L2 (AprilTags 17, 19, 21 / 6, 8, 10) or L3 (the other faces) and blocks placement there
until it's removed. Hold **J** at the REEF to remove it: robots with an ALGAE intake keep it, others knock
it onto the carpet. ALGAE is neutral and can be harvested from either REEF.

With ALGAE and no CORAL, hold **Space** near your BARGE to score the NET the way 2025 robots did, without a
shooter: auto-align lines the robot up facing the BARGE, the elevator rises to full height, and the rollers
outtake the ALGAE up and over the NET lip at a fixed speed. Physics decides whether it drops in, so standing
too far away falls short. **G**
feeds the PROCESSOR, which transfers that ALGAE to the opponent's human player (thrown at their NET only in
TELEOP, button **B**).

### CORAL STATION

The human player button (**H**) drops a CORAL into the nearest CORAL STATION's CHUTE (35° from horizontal; the manual's 55° is from vertical), aimed at your
robot's side of the opening. It slides out of the 7 in slot and falls:

- a **funnel** robot backed up to the opening (intake running) catches it at the CHUTE exit;
- otherwise it lands and rolls on the carpet, where a **ground intake** can pick it up — a funnel-only
  robot cannot.

With *Human player: Auto* the human player drops one whenever one of your robots is waiting near a station
without CORAL (one every ~1.1 s, none while one is still in the CHUTE).

Scored CORAL stays on the REEF as a physical piece. If it is knocked off, points and occupancy follow it;
original AUTO location credit is restored when that location is re-scored (§6.5.1), including the L1
TELEOP-first removal / AUTO-first restoration order.

Choose your shallow/deep climber in robot settings before the match; per §6.3.5 it also sets the depth of
the cage nearest your driver station, and cages without a team choosing stay deep. Drive near any of
your alliance's cages of that depth and press **C** during TELEOP (§6.5.2 accepts any one of the
alliance's cages). **X** descends. Climbing is assisted; cage occupation is exclusive. Points follow the
cage climbed. Park/cage points are assessed at the end of the final scoring window.

Cages are not locked in place: each one hangs from the truss as a pendulum, so driving into it pushes it
and it swings, then settles. **C** grabs the cage wherever it is within reach; robot and cage then settle
under the pivot through a physical grip joint. The wheels drive the grabber onto a pipe or bar,
then the winch pulls the robot up. A climber whose CAD grip point is inside the bumpers reaches out to catch
the cage just outside them and reels it in over the bumper. If a bumper has shoved the cage away, the assist waits
where it hangs for it to swing back. Roller claws allow some twist around one pipe; hooks constrain
that twist. A side impact swings both robot and cage, and the disabled winch holds its position.
After **X** lowers the robot onto its wheels, the joint releases and the cage swings freely again.
The CAGE grabber option selects rollers or hooks; robot cards show latch plus winch time.

Scripted AUTO options are leave + L4, leave + L1, leave only and do nothing. Manual AUTO remains a
practice option, as in the existing 2026 simulator.

## Automatic rule handling

- G409: inventory capture enforces one CORAL and one ALGAE.
- G410: there is no CORAL retrieval mechanism; knocked-off CORAL is re-collected from the carpet.
- G412: CORAL placement requires reef reach; a gentle reverse-intake ejection follows its exception.
- G403: direct robot contact beyond the opposing barge boundary during AUTO produces a major foul.
- G405/G418: real collider contact with a (possibly swinging) opponent cage produces a major foul; TELEOP also awards the opponent BARGE RP.
- G421: multiple defenders beyond the barge zones produce a minor foul, then a major every three seconds (AUTO and TELEOP).
- G427: direct contact with an opponent in its protected reef/barge zone produces a major foul.
- G428: direct contact with an opponent climbing in the final 20 seconds awards a major and BARGE RP.

- G425: pinning is a 3-count: a robot holding an opponent boxed in (stopped, driven, against a wall, FIELD element or
  robot) for 3 s gets a minor foul, then a major foul for every further 3 s. The pinning driver sees a live
  "PINNING nnnn" countdown (`src/engine/match/pinning.ts`).

Minor and major foul values are two and six points. Intent, herding, transitive contact through pieces,
damage, cards, inspection, human safety rules and tournament administration are not referee
simulations. Climbing/placement controls prevent several illegal actions instead of assessing penalties.

## Simulation approximations

Pieces are always held, driven or in flight. Estimates: rollers take 0.2 s (NET), 0.3 s (PROCESSOR) and 0.25 s (CORAL
spat out in front) to push a piece from its seat to its release point, or 0.5 s when CORAL is reversed back out through a
separate floor intake. The end effector must face the PROCESSOR within about 17° (auto-align robots turn to it on G). ALGAE
in a NET stay real balls lying in it, and one knocked back out loses its 4 points. ALGAE fed to a PROCESSOR rolls 0.4 m
past the wall before the human player has it. ALGAE knocked off the REEF is slid sideways off its pipes over 0.2 s, then
falls. A piece changing hands inside a robot is drawn moving at about 2.5 m/s (visual only).

The driver station windows are plain panes (the CAD export has none), and the guardrails, screens and clear panels
collide as boxes. The 12 ft reef offset is the near face's distance from the alliance wall, which the CAD confirms. Tags are
stylized visual patterns, not camera-decodable 36h11 targets.

CORAL is a hollow tube: its collider is ten thin staves around a 3.7 in bore, so a BRANCH pipe can really pass
through it. The CORAL STATION CHUTE is the CAD's 35° ramp with its roof and back. ALGAE uses a spherical
rigid-body collider. CORAL mass is 0.65 kg within the manual's 0.5–0.8 kg range; ALGAE mass of 0.45 kg,
friction, rebound, damping, elevator speed and human-player launch speed are simulation assumptions.
The end effector is kinematic: it holds CORAL rigidly and releases it at a fixed speed along the BRANCH axis
(the real intake-wheel ejection is not simulated). The NET outtake is a fixed release (80 in, 3.7 m/s up, 1.5 m/s out [EST]) rather than simulated rollers, and the
handoff is a timed transfer animated between the model's intake and end effector. Reef auto-align drives to the ideal pose with a P-controller
plus Gaussian noise rather than simulating a camera. The NET's collision is a rigid trough; only its drawn cloth flexes. Staged
reef ALGAE is retained until harvested. Cages swing as rigid pendulums (the chain is treated as a rigid link,
~8 kg estimated mass). Climbs use a dynamic robot/cage joint with an animated winch anchor; gripper contact,
winch travel, grip compliance and balance are estimated rather than detailed roller/rope simulation.
The approach remains assisted. Anchor contact (G419) is not adjudicated.

Multiplayer is host authoritative. CORAL placements, harvested reef ALGAE, held pieces, piece rotations,
elevator state, swinging cage poses, scores, clock, fouls and results are replicated. Clients predict driving against
the field and the replicated elevator collider; mechanisms and scoring execute on the host.

## Verification

`tests/reefscape-field-cad.test.ts` checks the CAD asset (size, normals, alliance paint sides), that its pipes, trough, truss
and NET rims are where the colliders are, that the CAD cages swing, and that the NET holds ALGAE and sags.

`tests/reefscape.test.ts` exercises physical CORAL placement (auto-aligned on every face and level, manual misalignment misses), the CHUTE feeding funnel and ground-intake robots, archetype options, real Rapier reach, both alliances and all reef faces/levels,
branch occupancy, harvest, intake limits, processor/net flight, human-player transfer, scripted AUTO,
both cage heights, AUTO re-scoring, ranking points, tags and replica state. Shared physics regressions
exercise both registered seasons. Browser checks cover year selection, room year changes, driver and
spectator synchronization, remote scoring/driving, results and restarting a room.

`tests/reefscape-climb.test.ts` checks roller/hook capture, hanging and impact response, shallow/deep
descent for both alliances, disabled ratchet hold, missed/vertically unreachable cages, team climb
timing and recovery-joint reconstruction.
