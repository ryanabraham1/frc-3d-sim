# Match logs (for imitation / RL training)

With `?log=1`, a solo or hosted match records what the **humans** did plus enough world state to rebuild what they saw.
Code: `src/engine/telemetry/matchLogger.ts` (format), `store.ts` (browser storage), hooks in `Game.step` and
`HeadlessSim.step`. Bots and autopilot rows carry poses only (context), never commands.

## Where logs go
**Off by default since Dec 2026, and no longer collected in production** (they were filling the Supabase storage
quota). Add `?log=1` to the URL to record one: the host or solo machine logs the whole match (clients and spectators
never log), keeps it in this browser's IndexedDB (last 10) and offers **Download match log** on the results screen.
Console: `await matchLogs.list()`, `matchLogs.downloadAll()`.
- The Cloudflare Worker answers `/api/match-logs` with 204 and stores nothing, so older pages with queued logs stop
  retrying. The Node dev server still writes uploads to `data/demos/` (gitignored); nothing in the browser posts them now.
- Old logs already in the Supabase `match-logs` bucket / `match_logs` table (`supabase/match_logs.sql`) stay there
  until you delete them in the Supabase dashboard.
- Training data: put downloaded logs in `data/demos/` and point `tools/demos_to_dataset.py` at the `.jsonl` files.

## How players do against the bots
`python3 tools/analyze_match_logs.py --supabase` (with `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` set) or
`python3 tools/analyze_match_logs.py data/demos/*.jsonl` summarises player-vs-bot matches by season and bot difficulty:
win rate and margin, foul points the bots gave away (by rule), how much players defended bots and how long bots sat
blocked by a player. The header's `extra.aiSkill` (`{ blue, red }`) records the bot difficulty of each alliance
(always `einstein` since 2026-12-28, when the other levels were removed; older logs have `normal` / `hard`).

## Archetype
Each robot's header entry has `archetype`: `label` (the season's preset / team-robot id when its config matches
exactly, `model:<id>` when only the visual model does, else `custom`) and `features` derived from the config (shooter
none/fixed/pivot/turret, auto-align, ground/station intake, intake side and rate, capacity, placement level, climb
level, blocker, speed, mass, season options). The features are the ground truth since the menu lets players tweak a
preset. `tools/demos_to_dataset.py` turns them into a 17-number conditioning vector in every observation, so one
policy can be told which robot it is driving, and saves the label per sample (`*_arch`) for per-archetype evaluation.

## Format (JSON Lines, ~30 Hz)
`header` (self-describing column names, robots + mechanism summary, season, seed) · `period` · `frame`
(`rows: [{r: [id,x,y,yaw,vx,vy,omega,held,climbPhase,climbLevel,tipped,turretYaw,src], c: [vx,vy,omega,intake,shoot,pass,climb,descend,level,block,aim]}]`,
`c` absent for bots; `src` 0 human / 1 autopilot / 2 bot) · `pieces` (2 Hz, loose pieces flat `[x,y,z,…]`)
· `launch` · `score` · `foul` · `end`. Field coordinates (WPILib, metres). `c` is the command actually executed
(after driver-assist layers), field frame.

## Train
```bash
python3 tools/demos_to_dataset.py data/demos/*.jsonl -o data/bc.npz   # human rows only; robot-frame observations
```
Step 1, behaviour cloning: `python3 tools/train_bc.py data/bc.npz -o data/policy.json` (numpy MLP; MSE on drive
axes and scoring level, BCE on the buttons; validates on whole held-out matches; exports weights as JSON). Step 2, RL: initialise the policy from the BC weights, then fine-tune in
`HeadlessSim`, keeping a KL/BC loss term so it doesn't forget human play. Condition on the robot (header `robots[]`)
if you mix archetypes. Collect a few dozen matches per season/robot before expecting good clones.
