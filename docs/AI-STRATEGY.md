# AI strategy analysis

How the AI alliances decide what to do, and the measurements behind it. Every number here comes from full
six-robot matches run headless through the real physics and rules (`src/engine/testing/match.ts`), with both
alliances on the same Hard robot build so the plan is the only difference.

```bash
# One alliance's strategy against another's, 4 seeds, results as RESULT {json} lines:
AI_BENCH=1 AI_SEASON=2026-rebuilt AI_BLUE=press AI_RED=shift AI_SEEDS=4 \
  npx vitest run tests/ai-bench.test.ts --silent=false --reporter=verbose
# AI_PLAYER_ROLE=defender makes blue's "player" station play a role (simulating how a human plays).
```

**Reading the tables.** *Δ* is blue minus red, averaged over seeds (± one standard error). The same plan on both
sides is not exactly 0 — the fields and starting stations aren't perfectly symmetric — so each table has a
*mirror* row (both alliances on the baseline) and the column that matters is **gain** = Δ − mirror Δ: points per
match the plan is worth against the baseline.

## How the AI chooses

Each alliance has one `TeamBrain` (`src/engine/ai/team.ts`). Every 2 s its season **adapter** picks the alliance
strategy (when the strategy is *Adaptive*), then a **role planner** turns it into one role per robot, fitted to each
robot's build (a SOURCE-only robot feeds, an AMP/TRAP robot without a shooter AMPs...). The adapter reads the
**scout**: score margin, the clock, each side's recent scoring rate, which opponents spend their time defending us,
and which opponent has scored most — usually the human driver, who then gets the pressure. Switches are announced on
the radio ("New plan: PRESS — …").

## 2026 REBUILT

Strategy, blue vs red on Shift control (4 seeds):

| Blue plan | Blue | Red | Δ | Gain |
|---|---:|---:|---:|---:|
| Shift control (mirror) | 1164 | 1294 | −130 ± 22 | 0 |
| **Press** | 1210 | 1124 | +86 ± 36 | **+216** |
| Lockdown (dedicated defender) | 1174 | 1266 | −92 ± 64 | +38 |
| Stockpile (dedicated feeder) | 1001 | 1166 | −166 ± 49 | −36 |

Robots that are already full during their own inactive shift have nothing to do but wait; sending them to contest
the opponents' shooters (and coming home in time for their own shift) is worth about 200 points a match, far more
than a full-time defender or feeder. A conveyor-feeding variant ("pass while full") also lost to simply waiting.
**Adaptive** on Normal/Hard runs Press and aims the pressure at the opponents' top scorer. Einstein uses the scoring-first revision below. Press stops itself
in the last 30 s so every robot dumps and climbs.

(These strategy runs predate the archetype rebalance below, when every Hard bot had an 80-ball hopper firing
16/s; absolute scores are now lower, the ranking of plans is what matters.)

### Hard vs Normal habits (2026-10)

Where Hard bots lost points, from 8 seeds of Hard vs Hard with a per-robot time breakdown of TELEOP:

- **G408 catches.** Each alliance was called for about 9 G408 fouls a match (FUEL the HUB had just released going
  straight into an intake, often several in a row: MAJOR), worth ~60–80 points to the other side, i.e. to a human
  driver for free. The generic "intake off while fresh HUB FUEL is within 2.6 m" check that the stance code uses cost
  ~65 FUEL a match when applied everywhere; at **1.2 m** Hard bots commit ~1 G408 a match and keep their FUEL.
- **Carrying FUEL through a live HUB.** Robots spent 30–60 s of TELEOP holding FUEL outside the ALLIANCE ZONE while
  their own HUB was live (topping up toward a 48-FUEL load), and often still held 10–30 FUEL when the HUB went off.
  Hard now heads home once half full (24 FUEL) and leaves 3.5 s instead of 1 s of slack to empty before the shift ends.

Red with both changes, blue unchanged, 8 seeds (red − blue; the mirror is not 0 because the field isn't symmetric):

| Red | Red FUEL | Red fouls | Margin |
|---|---:|---:|---:|
| Baseline (mirror) | 565 | 9.4 | +88 |
| G408 check at 2.6 m | 500 | 0.4 | +58 |
| Dump at half + wider margin | 586 | 6.5 | +93 |
| **Both, G408 check at 1.2 m** (shipped) | 580 | 1.0 | **+128** |

Both are Hard/Einstein only; Normal keeps its old habits. 2024 and 2025 bots draw almost no fouls, so this is
2026-specific. `tools/analyze_match_logs.py` checks the same things against real player matches once logs reach
Supabase (docs/MATCH-LOGS.md).

### Einstein vs Hard (2026-10)

Red on Einstein or Hard, blue on Hard with its station 1 driven like the player, 8 seeds each (red − blue):

| Red | Red | Blue | Margin |
|---|---:|---:|---:|
| Hard | 593 | 505 | +89 ± 30 |
| Einstein (old: Hard lineup + one hunter on a loaded driver) | 592 | 540 | +52 ± 40 |
| Einstein, hunting change only | 577 | 532 | +45 ± 27 |
| Einstein, lineup change only | 641 | 577 | +64 ± 20 |
| **Einstein, both** (shipped) | 666 | 553 | **+113 ± 24** |

The old Einstein was no harder than Hard: the hunter left the 1690 defender's scoring behind for little effect. Einstein
now fields three high-volume scorers (4414, 1323, 2910) and hunts with whichever robot is best placed, preferring one
that is already full, shadowing the driver even when empty and sending two when the driver carries 20+ FUEL and two
of ours are full.

### Adaptive plans, AUTO rush and stricter G418 (2026-10-26)

Changes, all 2026: Einstein fields 254 Overload in place of 1323; AUTO `shoot-collect` beelines for the NEUTRAL ZONE
with the preload aboard (turrets fire it on the way out) and picks piles by FUEL per second of driving, skipping FUEL
an opponent will reach first and piles a partner claimed; TELEOP pile choice uses the same idea. Turrets intake and
shoot at once in the zone; chassis-aimed robots (2910, 254) fill a real batch before returning to their stance; shot
spots and stances follow where the robot already is (turrets 1.9–4.6 m from the HUB, stances 1.8–3.3 m). One robot
defends at a time, drops defense that isn't slowing its target (6+ FUEL in 6 s), shadows shooters in their own
ALLIANCE ZONE without touching (G418 was called more strictly there until 2026-12-28) and backs off 6 ft as soon as a pin count starts. Full robots with a long
wait feed the zone instead of idling. FUEL under a chassis is crushed and squeezed out, which ended bots wedging in
the TRENCH on FUEL.

**Adaptive** picks the plan from how the opponents play, kept at least 15 s: Einstein Shift control / Normal-Hard Press
by default; Lockdown on the human driver when they score over 55% of their alliance's points and we are 20+ behind;
Press when 30+ behind; back to scoring when our defense isn't working. A first version that also switched to Stockpile
(feeder) against defense and after failed defense cost Einstein ~165 points a match (it benched 4414 as the feeder).

All-AI, red Einstein vs blue Hard + player-bot, seeds 5-7 (both runs with the FUEL squash and the new lineup):

| Bots | Blue | Red |
|---|---:|---:|
| Before | 602 | 753 |
| **After** (shipped) | 670 | 889 |

Fouls stayed at 0-1 a match. Single-change ablations (seeds 5-7) put feed-while-full and turret shoot-on-the-move
within noise; kept because they are how real teams play.

## 2024 CRESCENDO

Strategy, blue vs red on Amplify cycles (6 seeds):

| Blue plan | Blue | Red | Δ | Gain |
|---|---:|---:|---:|---:|
| Amplify cycles (mirror) | 191 | 173 | +18 ± 8 | 0 |
| Amplify + defense | 129 | 140 | −12 ± 15 | −30 |
| Feed & shoot | 143 | 185 | −42 ± 5 | −60 |
| Speaker cycles | 101 | 143 | −42 ± 11 | −60 |

Counter-play: blue's player station plays **defender** against red (6 seeds) — what should the AI do?

| Red plan | Blue | Red | Red margin |
|---|---:|---:|---:|
| **Amplify cycles** | 153 | 192 | **+39** |
| Amplify + defense | 160 | 146 | −14 |
| Speaker cycles | 128 | 130 | +2 |
| Feed & shoot | 177 | 136 | −41 |

AMPLIFIED volleys (5 points a NOTE for 10 s) dominate, and a defender doesn't change that — the plan that answers
defense best is still Amplify cycles. Without a feeder every robot crosses the field to the SOURCE through traffic,
which is why Speaker cycles is so far behind. **Adaptive** runs Amplify cycles, and in the last ~28 s with nothing
banked (no time for another AMPLIFICATION) switches every robot to shooting.

## 2025 REEFSCAPE

| Red plan (blue on Reef race) | Blue | Red | Red margin | Gain |
|---|---:|---:|---:|---:|
| **Reef race** (mirror) | 234 | 244 | +10 ± 9 | 0 |
| Reef race → press | 264 | 249 | −15 ± 15 | −25 |

Pressing the opponents' cyclers once our L2–L4 BRANCHES are full (CORAL is then only worth 2 points in the trough)
looked promising but lost about 25 points: the presser gives up its own trough and ALGAE points and contact is
limited around the protected REEF ZONE. All coral and Coral + algae were within noise of Reef race. **Adaptive** runs
Reef race (which adds an ALGAE robot when the alliance has three bots); Press remains selectable.

## Archetypes (2026)

Before this pass every Hard bot used a maxed-out build (80-ball hopper, 16/s turret, LEVEL 3) plus +20 % speed and
5× accuracy. Now AI robots play the season's real archetypes in a lineup per difficulty (Normal and up: Dumper, Turret,
Big-hopper), skill mostly changes how well they drive (pace, re-planning, ≤ 8 % speed, ≤ 35 % tighter aim), and the
presets trade off against each other: the turret adds weight and fires a single 8/s stream, the big hopper is heavy,
slower and less accurate and can't use the TRENCH, the dumper is light and fast but must turn the chassis to aim.

Alliances of three identical archetypes against the Hard lineup (Turret, Dumper, Big-hopper), 3 seeds, adaptive plan
on both sides — before → after the trade-offs:

| 2026 alliance | First pass | Final |
|---|---:|---:|
| 3 × Turret trench bot | 832 | 730 |
| 3 × Dumper + auto-align | 622 | 665 |
| 3 × Big-hopper BUMP bot | 711 | 634 |
| 3 × OUTPOST-fed shooter | 118 | — |

The three ground-intake builds now land within about ±7 % of each other (seed-to-seed noise is ±50). Three
OUTPOST-only robots share one CHUTE and starve, so that build stays out of AI lineups above Easy — it is the
simple, human-player-dependent option, not a peer.

## Archetypes (2024)

Same method against Turret + Pivot + Pivot (4 seeds; mirror Δ −25):

| 2024 alliance | Blue | Red | Gain vs mirror |
|---|---:|---:|---:|
| 3 × Turret shooter | 204 | 177 | +52 |
| 3 × Under-bumper pivot | 134 | 141 | +18 |

Shooting on the move keeps the turret ahead even after making it the heaviest, slowest build (4.0 m/s vs 4.6) and
equalizing SPEAKER range; it remains the rare "elite" option. The SOURCE-only shooter is clearly weaker in an AI
lineup (it can't pick up passed or loose NOTES), so it is only used on Easy. 2025 archetypes got the same kind of
trade-offs (the all-rounder is heaviest and slowest to drive and place; the short elevator and trough bot are light
and quick) without a separate benchmark.

AI lineups (station 1, 2, 3) per opponent difficulty (history: only the Einstein lineups remain, in each season's `index.ts`):

| Season | Easy | Normal | Hard | Elite |
|---|---|---|---|---|
| 2026 | Outpost, Dumper, Turret | Dumper, Turret, Big-hopper | same as Normal | same as Normal |
| 2024 | KitBot, SOURCE-fed, Pivot | Pivot, Pivot, Turret | Pivot, Turret, Turret | Turret, Turret, Turret |
| 2025 | Trough, L2–L3, Funnel L4 | Funnel L4, L2–L3, All-rounder | Funnel L4, All-rounder, Funnel L4 | same as Hard |

A role you order for a teammate picks a fitting build (e.g. 2024 *Amp* → AMP + TRAP specialist), and the menu lets you
choose each teammate's robot directly.


### Einstein scoring and congested crossings (2026-10-14)

Einstein now prioritizes refill, staging and active scoring windows. It carries a useful load before crossing back,
avoids small cross-field raids, uses closer shooting stances, and can creep through nearby fuel with a fixed shooter
only while aligned and level. Loaded hunters compete for the defense assignment; an empty nearer teammate cannot
claim it and then decline. Only human-controlled opponents qualify for this hunting behavior.

AUTO reserves travel, alignment and unloading time, uses loaded clearance height, and recovers when it stops making
progress. Stationary robots close single-file bump/trench lanes: take another compatible crossing, back out before
changing lanes if already blocked, or wait clear when every compatible lane is occupied. The physical regression
places a stationary teammate at 4414's preferred bump entrance and requires an alternate crossing within 12 seconds.

Friendly driver routing is a per-season opt-in (`yieldToDriver`), enabled for REBUILT only. It predicts the driver's short
motion path and avoids fuel beneath teammates. Rescue shoves require a human who is trying to drive and has stopped
shooting/feeding.

Production-simulator benchmark measured on `3ef713c` (including the concurrent 105-FUEL 4414 change), identical 4414/1323/2910 lineups on both alliances, three seeds,
all robots AI-controlled, ordinary hardware and moving-shot actuator lag:

| Seed | Blue FUEL | Red FUEL | Blue AUTO | Red AUTO |
|---|---:|---:|---:|---:|
| 1 | 580 | 572 | 86 | 120 |
| 2 | 532 | 642 | 118 | 117 |
| 3 | 650 | 586 | 127 | 126 |

This is a small deterministic all-AI benchmark, not a promised score against a human. The production regression
requires more than 3,000 combined FUEL and 450 AUTO FUEL across these seeds, and every robot must score over 50.
Run `tests/slow/rebuilt-einstein-flow.test.ts`; `REBUILT_BENCH_OUT=/tmp/results.json` exports per-seed measurements.
The old headless match harness holds turret fire while tracking, so its totals are not interchangeable with this
production-loop test.

### Fixed shooter recovery comparison (2026-10-14)

Full production simulator traces found fixed shooters holding fuel in an active scoring zone without requesting a shot for 31–52 seconds per match. A planted stance returned zero turning command even after heading displacement; the previous Einstein creep collector could also keep postponing unloading. Fixed shooters now retain an available stance, aim from their actual position, and explicitly turn toward the HUB while planted. They unload before chasing more nearby fuel.

With unchanged hardware and seeds 1–3, combined credited fuel changed from 1,152 / 1,174 / 1,236 to 1,317 / 1,320 / 1,203: 3,562 to 3,840 (+7.8%). These are all-AI matches, not evidence of human-level competition. One seed regressed. A separate collection-target hysteresis experiment halved goal switching but scored only 3,651 total; it was rejected rather than shipping smoother movement as a scoring improvement. Trace launch counts distinguish requests from credited points and must not be called scoring accuracy.

### Closing the gap to a human driver (2026-10-14)

Logs of 18 full Einstein-vs-human matches: the human alliance scored ~725, Einstein ~420. The human's robot launched ~740
FUEL a match against ~265 for the same robot model under AI control. Where the two differ:

- **Wall lanes.** 61% of the human's pickups were within 1.3 m of a side wall (trench lanes, back wall, packed strips), against
  15% for bots. The bots' fuel scan threw out everything within 0.5 m of a wall and treated TRENCH lanes as closed, yet most
  FUEL ends up packed along walls. A sweep down such a strip takes 20-30 FUEL/s.
- **Accuracy.** FUEL, not fire time, is the scarce resource (a bot shoots ~15% of an active shift). Bots fired turrets on the
  move at ~55% hit rate and parked fixed shooters 1.8 m from the HUB. Planted and level, from 2.4-3 m, they hit far more.
- Rate/speed boosts did nothing (supply-limited), lobbing FUEL home cost fouls, a dedicated shadow defender cost more than it took.

All-AI matches, red = variant and blue = unchanged, 4-6 seeds (noise about ±40; red − blue and red FUEL):

| Change | Red − Blue | Red |
|---|---:|---:|
| Baseline | −45 to +7 | ~615 |
| Pile-weighted targeting, no HUB-row penalty, 6 m teammate spacing | +50 | ~630 |
| Fire/intake rate ×1.3-1.6, speed ×1.2, feeding, shadow defender | worse or equal | ≤ 625 |
| Wall fuel + open TRENCH lanes + sweep planner alone | +11 to +35 | ~630 |
| **Plant to shoot** (turret speed < 0.6 m/s, level) + sweep + wall fuel | +108 to +158 | ~780 |
| + shooting spot 2.4 m from the wall, fixed-shooter stance 2.8-3.2 m from the HUB | +170 to +250 | ~850 |
| Planted AUTO shots (no effect on AUTO FUEL), stricter 0.3 m/s, spot 1.6 m | no gain | — |

Shipped (Hard and up unless noted): wall fuel and open TRENCH lanes, planted shooting at 2.4 m / stance 2.9 m, pile targeting.
Einstein adds the **sweep planner**: it picks the line through the densest strip, runs it with the intake leading and
replans only when it is spent. No stat of any robot is changed. `tests/slow/rebuilt-einstein-flow.test.ts` (Einstein mirror):
650 → ~850 FUEL per alliance.

### Einstein rewrite: cycle economics, HUB-exit piles and lobbing home (2026-11-15)

No robot stat changed. Method: whole matches through the production `MatchSim`
with one alliance on the previous Einstein policy, tracing every robot twice a second for where TELEOP time and FUEL
went, plus hit-rate and FEED landing maps (one-off scripts, since removed; `tests/ai-bench.test.ts` compares plans now).

What the traces showed the old Einstein doing, and what replaced it (`decideElite` in `bots.ts`):

- **Carrying FUEL through a live HUB.** Robots kept collecting toward a fixed 64 / 80% load, sweeping scraps for 10+ s
  with 30 aboard, and ended matches holding 15-25 FUEL. Now a marginal-value rule decides: take the next strip only if
  FUEL per second for the whole trip (drive home and dump included) goes up, give up on a strip that stops paying, and
  always be home and empty before the HUB or the match shuts off. Volleys continue through the 3 s grace after a shift.
- **Shooting from bad spots.** Standing still all three robots hit 93-100% from 2.2-2.6 m at any bearing; the turret
  firing while it drove across the zone 4 m out hit ~55%, and matches ran at ~72%. Every robot now has a claimed stance
  on a line 2.4 m off the wall (in front of the HUB and beside it, clear of the BUMP exits) and only fires from the ring.
  Match hit rate: 85-91%.
- **A planted shooter "escaping".** `CycleBot` kept the stall detector's inputs from the last drive, so a robot planted
  at its stance hopped away mid-volley about a second later. Fixed in the engine (all skills, all seasons).
- **Losing its own FUEL.** Scored FUEL rolls out behind the HUB and a pile of a hundred is gone ~4 s later, mostly to the
  alliance that is reloading. Einstein now waits at the exit (ours while we score, theirs while they do), re-plans when
  a new pile appears, keeps its intake running there (G408 is only a ball falling onto the robot) and stays out from
  directly under the slots.
- **Full hoppers idling.** A FEED lob from anywhere in the NEUTRAL ZONE lands against our own wall (40 of 40). With our
  HUB off, a full chassis-aimed robot lobs its load home and goes back to collecting; the turret lobs its overflow.
- **Traffic.** Two partners each read the other as a closed lane and stood at a BUMP for 6 s; a parked teammate's stance
  closed a BUMP exit. Only a robot stopped on the BUMP / under the TRENCH closes a lane for Einstein.
- **AUTO.** The scripted routine idled up to 8 s after its last volley. Einstein bots on a FUEL routine now play AUTO with
  the same brain, kept on their half (the brake that guarantees G403 is in `createRebuiltEliteAuto`).

All-AI, red = new Einstein, blue = previous Einstein, same lineups, 12 seeds (± one standard error):

| Step | Red | Blue | Red − Blue |
|---|---:|---:|---:|
| Previous Einstein on both sides (8 seeds) | 891 | 955 | −64 |
| Marginal-value trips | 919 | 988 | −69 |
| + ring stances, planted shots, escape fix | 968 | 1014 | −46 |
| + stances off the BUMP exits, grace volleys, give-up watchdog | 1083 | 960 | +123 |
| + HUB-exit piles, relaxed lanes | 1116 | 995 | +122 |
| + lobbing home | 1159 | 964 | +195 |
| + AUTO on the TELEOP brain, lane deadlock fix | 1184 ± 11 | 964 ± 15 | +221 ± 13 |
| **+ exit keep-out** (shipped) | **1212 ± 14** | 943 ± 18 | **+269 ± 22** |

(Blue is not a clean mirror: the benchmark gives it two 4414s, which is why the first row is negative.) AUTO FUEL went
from ~168 to ~200. Fouls stayed at about one G408 a match.

Against a stand-in for a good driver (a `player` robot on the previous Einstein brain in a 4414, with the Normal
lineup's 1678 and 3476 as partners; `BENCH_HUMAN=1`, 10 seeds): previous Einstein lost 936-1003, the new one wins
1196-963. Hunting the driver made no measurable difference to that stand-in (358 vs 361 FUEL for the driver); it is
kept unchanged. This is still an all-AI measurement, not evidence against a human.

Tried and dropped: holding the chassis heading until inside the zone (−43), removing the turret's in-zone scrap pickup
(−44), a wider 1.2 m intake cut-off near HUB FUEL (−29, more fouls). Bot thinking costs ~2 s of a 165 s match per
alliance (old policy ~1 s) after the strip count was restricted to FUEL inside the strip.

### One level, better drivers (2026-12-28)

Normal and Hard are gone: every bot plays Einstein. Sections above that mention them are history.

Four seeds unless noted, same lineup on both sides, all six robots driven by bots (blue / red average). "Hits on the
player" counts collisions above 1 m/s where a bot drove into robot 0 (the player's slot).

| Season | Before | After | Hits on the player, before → after |
|---|---|---|---|
| 2024 | 156 / 147 | 162 / 158 (8 seeds, no feeder) | 3.0 → 0.4 |
| 2025 | 212 / 251 | 220 / 254 | 1.2 → 0.2 |
| 2026 | 1208 / 1160 | 1265 / 1219 | 2.2 → 0.0 |
| HERO HEIST | 332 / 375 | 436 / 372 | 4.2 → 0.5 |

With 4 seeds a season's average moves by 10-40 points on luck alone, so read the scores as "no worse", not as a ranking.

- **Reading traffic** (`dodge` in `steering.ts`): each bot looks 1 s ahead, moves to the side it is already passing on and
  sheds speed when it is too late to swerve. Two bots meeting head-on both go left. Seasons switch the sidestep off in
  single-file lanes with `confined()` (2026 HUB rows).
- **Pieces beside the intake** (`besideIntake`): back off and swing the intake round instead of sitting on the piece.
- **HERO HEIST** bots route round the low COLLECTOR barrier; they used to push against it.
- **CRESCENDO, no SOURCE camper.** The default plan kept one robot at the SOURCE lobbing NOTES to midfield (G414 stops it
  passing further), where opponents took them. Now all three robots cycle. Removing the feeder alone was much worse
  (115 / 138): empty robots ignored NOTES next to the SOURCE because the 2.5 m search limit was compared with a cost
  that included the distance to the SPEAKER, while those same NOTES stopped the human player's next drop. With that fixed
  (and a square approach to NOTES along the guardrail) it is 162 / 158 over 8 seeds. A feeder that shuttles to
  midfield instead of camping scored the same (165 / 160), and worse when only one side used it (144 vs 160). It
  remains as *Feed & shoot* for drivers who ask for it.
- Tried and dropped: braking from the robot's real deceleration instead of a fixed slow radius (no clear gain).

### Playing the game better (2026-12-28)

Head to head, the new code on one alliance against the old on the other, each seed played twice with sides swapped.

| Season | New vs old | Wins | What changed |
|---|---|---|---|
| 2024 | 176 vs 160 | 12/12 | whoever holds a NOTE fills the AMP |
| 2025 | 269 vs 238 | 4/4 | AUTO spots with room beside partners; an ALGAE robot next to a player |
| HERO HEIST | 491 vs 404 | 6/6 | fill up at the chute before leaving |

- **CRESCENDO.** One fixed AMP robot had to fetch both NOTES itself while loaded shooters took 2-point shots. Now any
  loaded shooter takes its NOTE to the AMP while the bank plus NOTES on the way is under 2 (`ampTurn`), the second waits
  below the AMP, and AMPLIFY is pressed when the first shot is about to leave. STAGE leg clearance leaves more room for a
  turning corner, up to what keeps the lane under the STAGE open.
- **REEFSCAPE AUTO.** Two robots picked BRANCHES on neighboring faces, touched bumpers and pushed each other from 2 s to
  the end of AUTO. Each now reserves a BRANCH whose line-up pose clears its partners' (`branches.ts`): AUTO CORAL 21 -> 49.
- **REEFSCAPE endgame.** Bots kept their distance from partners already hanging, whose CAGES are only 1.1 m apart, so the
  last one jittered half a meter from its own CAGE until time ran out. Climbing partners are now ignored on the final
  approach: BARGE points about 22 -> 30 per alliance (10 seeds, both alliances). Braking earlier for the CAGE: no gain.
- **HERO HEIST.** Bots left the chute as soon as no loose bubble was near; the next bubble there is 0.5 s away, a round
  trip about 7 s.
- **A robot in the way** (all seasons, `watchBlocked` in `cycleBot.ts`). Bots kept one destination and leaned on whoever
  stood in front. After 0.5 s without headway they now commit to one way round and the season may choose another
  destination (`onBlocked`; REEFSCAPE has other faces, STATIONS, NET slots and CAGES). They slide along a bumper instead
  of pushing through it, ignore an opponent that is only chasing them, and push for 0.6 s only when penned in the same
  place three times. One REEFSCAPE bot against an opponent that
  parks ahead of it, 75 s: 10 -> 14 and 11 -> 12 CORAL placed (15 with nobody there). Against a script that shadows it
  perfectly it still scores next to nothing, and can stand still for up to about 6 s. Effect on ordinary matches just
  before the last tweak: 2024 +2 (4 seeds), 2025 -2, 2026 +54, HERO HEIST +32 (2 seeds each).
- **Rescues.** A teammate no longer "pushes free" a driver who is holding the stick against something; only one whose
  wheels are off the carpet or who is pinned.
- Tried and dropped: holding speed through route waypoints (no gain), REEFSCAPE late defense once our REEF is full (-23, with
  G418/G427 fouls), choosing TELEOP BRANCHES by the room beside partners (no gain over the AUTO part alone).

### REBUILT (2026) tuning that did not help (2026-12-28)

No code changed. Whole matches, one alliance on the variant and the other on the shipped bots, each seed played with the
sides both ways (points for the variant, ± one standard error). A robot makes ~14 trips a match with ~22 FUEL each
and hits ~85%; about 240 FUEL lie within reach when a HUB opens, so FUEL supply is not the limit, trip time is.

| Variant | Gain | Seeds won |
|---|---:|---:|
| Hood up sooner after a TRENCH (0.2 m) | −46 ± 23 | 0/4 |
| Chassis-aimed robots stop up to 2 m from their stance | −8 ± 8 | 1/4 |
| Shooting ring out to 4 m | +13 ± 29 | 2/4 |
| Strips count the FUEL on the way to them | +18 ± 38 | 2/4 |
| Go home with 40 FUEL (chassis-aimed) | −13 ± 11 | 1/4 |
| Go home with 25 FUEL (turret) | −9 ± 9 | 1/4 |
| Faster square-up before a volley | +88 ± 36, then +8 ± 24 on new seeds | 4/4, 3/6 |
| Even faster square-up (on top of the row above) | −4 ± 27 | 3/6 |
| Go home with 15 FUEL (on top of faster square-up) | −5 ± 13 | 1/6 |
| Raid the opponents' zone while our HUB is off (on top of faster square-up) | +44 ± 28 | 3/6 |
| Always press their shooters (on top of faster square-up) | −9 ± 25 | 4/6 |
| Faster square-up + raid, eight new seeds | −14 ± 8 | 2/8 |

Four seeds are not enough here: +88 on four was gone on the next six. Confirm a gain on fresh seeds before shipping it.

### Sharing space (2026-12-31)

A player reported loaded 2024 bots jamming each other at the AMP while one wanted to AMP and another to shoot. Three causes:

- The robot queuing for the AMP waited 1.7 m from it, inside the distance at which bots push away from each other. It kept
  nudging the robot at the AMP out of line, for good.
- Whose turn it was went to whoever was nearer that instant, so two robots swapped turns each time one nudged the other.
- In AUTO a robot drove straight into a STAGE leg and its partners stacked up behind it for 4-5 s in most matches.

**Reservations** (`src/engine/ai/space.ts`, `team.space`). `CycleBot.driveTo` tells the alliance where the bot is going and
how badly it needs that exact spot (`bot.need`: flexible < normal < exact < urgent; a human outranks everyone). Who goes
first: the greater need, then whoever is nearer, then the lower id; the answer sticks until the two have parted. From that:

- `makeRoom`: a bot in the lane of one that goes first slides off to the side with room and stays off until it is through.
  Equals only step aside when parked in front of one that is held up, and a robot that is firing finishes first.
- `space.conflict(robot, spot)`: how much a spot is in the way. Seasons use it to choose where to stand (2024 shooting
  spots and AMP queue, re-planned at 10 Hz).
- 2024: one robot owns the AMP until its NOTE is in; a robot that gets no nearer for 3.5 s, or finds a driver parked there,
  shoots instead; shooters hold fire for the second AMP NOTE for 4 s at most.
- The radio calls ("Need the AMP, Blue 3 slide left" / "Copy, moving") come from the yield itself, at most one per 12 s.

Three loaded robots (254, 1323, 2056) at 40 random starts round the AMP, time until each bot's NOTE is away:

| | Before: mean / p90 / never in 15 s | After |
|---|---|---|
| All three bots | 3.6 s / 9.5 s / 7 of 120 | 2.2 s / 4.0 s / 0 of 120 |
| 254 is a driver sitting still | 8.8 s / 15 s / 34 of 80 | 2.9 s / 6.2 s / 0 of 80 |

Whole all-bot matches, per alliance (`tests/ai-bench.test.ts` prints them; ± one standard error). *Contact* = seconds bumper to
bumper with both driving, *jam* = seconds standing nose to nose:

| Season (seeds) | Score | Contact | Jam | Longest jam |
|---|---|---|---|---|
| 2024 (1-24) | 169.8 ± 1.0 → 170.7 ± 1.1 | 8.5 → 2.8 | 7.7 → 0.0 | 4.6 → 1.1 s |
| 2024 (101-124) | 169.2 ± 2.3 → 170.3 ± 1.4 | 8.4 → 3.1 | 8.0 → 0.1 | 4.6 → 1.4 s |
| 2025 (1-24) | 270.3 ± 1.7 → 272.5 ± 1.1 | 1.0 → 1.0 | 0.3 → 0.3 | 1.2 → 1.5 s |
| 2026 (1-16) | 997 ± 10 → 1007 ± 12 | 2.0 → 1.8 | 0.2 → 0.1 | 1.6 → 1.6 s |
| HERO HEIST (1-24) | 518.1 ± 7.3, unchanged (off) | 3.9 | 1.5 | 10.1 s |

Scores are unchanged within noise; nearly all the jam time in these matches was the AUTO pile-up. In HERO HEIST stepping aside
measured worse (518 → 507, and 508 → 499 on 40 fresh seeds, both near the noise), so it is off there (`makesRoom: false`) and
those bots play exactly as before. Also tried: `yieldToDriver` in 2024 (bots circled a parked driver for seconds) and shooting from
wherever a robot first comes in range (no gain).

### Bots around the driver in REEFSCAPE (2027-01-01)

A player reported that 2025 bots were too scared to cross them and did nothing for long stretches. `yieldToDriver` was on in
2025: it predicts the driver's lane 4 m ahead and pushes bots away from it, which on the narrow REEF-STATION side left a bot
with opposing pushes and nowhere to go. It is now off there; bots still dodge a driver on course to hit them and step out of
the driver's lane (`makeRoom`). Six whole matches per row (freezes and contact counted in TELEOP until the last 20 s), two bot teammates; *worst freeze* = one bot without 0.5 m of travel
or a piece picked up or placed:

| The player... | Teammates' points | Worst freeze | Bumper contact | Separate touches |
|---|---|---|---|---|
| drives straight at REEF and STATION through everyone | 147 ± 15 -> 197 ± 3 | 93 -> 4 s | 39 -> 9 s | 10 -> 17 |
| is parked beside the REEF | 157 ± 7 -> 206 ± 4 | 10 -> 6 s | 0.1 -> 0.7 s | 1 -> 5 |
| cycles like a bot | 162 ± 3 -> 172 ± 1 | 6 -> 5 s | 0.2 -> 0.4 s | 2 -> 4 |

The cost is a few more brief bumps. The players are scripts, not people. REBUILT keeps `yieldToDriver` (not re-measured).

### REEFSCAPE bots finish their climbs (2027-01-01)

"The bots fail to climb sometimes, especially my teammate." Measured on the last 38-50 s of TELEOP with every 2025 robot, both
alliances and six kinds of driver (a bot, idle, parked at the CAGES, climbing early or late, never climbing). Share of bots with
a climber that end hanging:

| Scenarios | Before | After |
|---|---|---|
| Seeds 1-10 (607 climbs) | 62.6% | 99.3% |
| ... bots on the driver's alliance (190) | 48.4% | 97.9% |
| Fresh seeds 101-105 (309) | 66.7% | 98.7% |
| Whole matches, seeds 201-202 (118) | 72.9% | 100% |

Causes, all measured in traces:

- **The line-up point was on the wrong side of the CAGE** for climbers on the robot's back (it was taken from the robot's heading),
  so 2910, 190, 604 and 1706 drove through their CAGES to the far side of the BARGE.
- **The CAGE could not reach the gripper.** Nine robots' CAD grip point is where the CAGE ends up, inside the bumpers, which stop
  it: 190, 604, 1690 and 3005 never once climbed. They now catch it just outside the bumper and reel it in (`ClimbGripSpec.catchAt`).
- **Chasing a shoved CAGE** held it swung up, out of reach, for the rest of the match. The climb assist and the bots line up with
  where it hangs, and it swings back.
- **The driver.** Bots kept so far from them that the next CAGE along was out of reach, or swung wide under the BARGE. Two changes:
  `yieldToDriver` is off for 2025 (user: "stop making the bots so timid to approach the player"), so a driver is a partner like any
  other (bots still dodge them and make room when they move); and the drive to a CAGE is planned round everybody standing still
  (`PathGrid`, `CycleBot.planned`) instead of steering round one robot at a time.
- **CAGES were claimed in AUTO**, from wherever the robot then was. They are now picked when it is time to go, and a CAGE the driver
  gets to first is theirs. The old claim also swallowed `onBlocked`: a bot blocked at a REEF face gave up its CAGE, not the face.

The price of less distance: more bumps of over 1.5 m/s between the driver and a bot, 0.4 -> 1.6 per whole match (20 matches);
alliance score with a player on it 213 -> 233. A bot with ALGAE for the NET takes another of its three
spots when somebody is parked on its own (one leaned on an idle driver for a minute).
Regression test: `tests/reefscape-bot-climb.test.ts`.
