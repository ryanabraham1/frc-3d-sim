## Playing duos against bots

Create a room and share its code with your friend. Choose two driver stations on the same alliance. Leave **Fill with bots** enabled. When both drivers lock in their positions and autos, the host starts a full 3 vs 3 match: you, your friend, and one bot teammate against three bots. Humans can take any bot-marked station before the match starts. Choose **Leave empty** for a match with only human drivers. Bots run on the host and use the same season physics and rules as singleplayer; they do not join the room or count toward network readiness.

# Multiplayer — Implementation Plan & Hand-off Log

> **Hand-off doc.** If you are an agent picking this up: read §1–§4 for the design, then go to
> §6 **Progress** and continue from the first unchecked item. Update §6/§7 as you land work.
> Master project plan: [../PLAN.md](../PLAN.md). Design constraint from the user: **no bot AI** —
> every robot on the field is driven by a human (or by its driver's chosen AUTO routine in AUTO).

---

## 1. Goal

Up to 6 human players (red 1–3, blue 1–3) plus spectators play one match together in the browser.
One player creates a room and shares a 4-letter code; others join with the code, pick a driver
station, bring their own robot config, and the host starts the match.

## 2. Architecture (decided)

```
 ┌────────── host browser ──────────┐        ┌──── relay (Node + ws) ────┐        ┌──── client browser ────┐
 │ Game(role='host')                │  JSON  │ rooms, peer ids, fan-out  │  JSON  │ Game(role='client')    │
 │  full Rapier sim + season rules  │◄──────►│ binary host→all clients   │◄──────►│  no physics stepping;  │
 │  HostSync: remote cmds → robots, │ binary │ JSON client→host          │ binary │  ClientSync applies    │
 │  30 Hz snapshots → relay         │───────►│                           │───────►│  interpolated snapshots│
 └──────────────────────────────────┘        └───────────────────────────┘        └────────────────────────┘
```

| Decision | Choice | Why |
|---|---|---|
| Authority | **Host's browser** runs the one true simulation (existing `Game` + Rapier + season rules). | Zero engine duplication; no headless/Node port of rendering-coupled code; season modules need no net code beyond a tiny state hook. |
| Transport | **WebSocket relay** (`ws` package). Tiny, game-agnostic: rooms + fan-out. | Vercel can't hold sockets; WebRTC still needs signaling + TURN. A relay is ~200 lines and runs anywhere. |
| Where the relay runs | (a) **dev**: Vite plugin mounts it at `/ws` on the dev/preview server → `npm run dev` just works (LAN: `--host`). (b) **prod**: `npm run serve` = one Node process serving `dist/` + `/ws` (any VPS). (c) static site elsewhere (Vercel) + `VITE_RELAY_URL=wss://relay.example.com/ws`. | One code path for all three. |
| Client sim | Clients **don't step physics**. They render snapshots with ~100 ms interpolation. Own robot: optional prediction (stage M8). | Simple + correct first; prediction is an add-on. |
| Commands | Client sends its `RobotCommand` (already field-frame, camera-relative conversion done locally) ~30 Hz + on button change. Host holds last command per robot. | `RobotCommand` was designed as the multiplayer seam. |
| Snapshots | Binary, 30 Hz (every 3rd 90 Hz step): all robots (pose, turret, held, climb) + only **moved** FUEL (int16 mm) + a JSON "meta" tail (clock, game state, piece state changes, score/rules when changed). Keyframe (everything) on start and when a client reports `ready`. | ~1–2 KB/snapshot → ~50 KB/s per client. Relay is reliable+ordered so deltas are safe. |
| Host timing | Host sim runs in the **simulation worker** (`src/engine/sim/worker.ts`, the same one solo uses), so the match keeps running if the host tab is in the background and rendering can't delay a physics step. The page keeps a worker ticker for input and link state; rendering stays on rAF. `?worker=0` runs the match on the page. | rAF stops in hidden tabs → would freeze everyone; sharing the main thread with rendering made snapshot timing jitter for every guest on a slow host. |
| Lobby | Host-authoritative lobby state (players, slots, options) broadcast on change. Robot configs travel with `lobby-set`. | Host already the authority. |
| Season contract | Add optional `SeasonRules.netState()/applyNetState()`, `SeasonContext.humanPlayerIsAuto(a)`, and a `robot` arg to `ctx.toast` (targeted toasts). | Minimal, year-agnostic. Future seasons implement the two state hooks. |
| Singleplayer | Unchanged behaviour: `role='local'`, rAF loop, one robot. | Don't regress. |

### 2.0 Host simulation worker

`RTCPeerConnection` isn't available in Chrome workers, so `NetClient` and `HostSync` (readiness, peers, message handling) stay on the page. The worker runs `MatchSim` on a `lightweight` world and `HostStream` (`src/engine/sim/hostStream.ts`), which holds remote drivers' commands and uses `SnapshotEncoder` (`src/engine/net/snapshotEncoder.ts`).

| Direction | What |
|---|---|
| page → worker | Remote commands (robot id, cmd, seq; stale ones are filtered on the page), dropped drivers, human-player presses, keyframe requests, pause/resume, `allReady`, link state, checkpoint requests, checkpoint restore |
| worker → page | Encoded snapshots (ArrayBuffer, transferred; the page sends them), `SimFrame`s for the host's own view, toasts and cues as events (the page routes them to peers), compressed checkpoints |

- **Back-pressure:** a skipped snapshot keeps its deltas. The worker skips while the socket is backed up (`link`), and while the page hasn't sent 2 snapshots or applied 3 frames, so a busy page never collects stale messages ahead of newer ones.
- **Piece changes:** `pool.takeChanges()` has one reader, so `HostStream` splits it between frames and snapshots.
- **Early messages:** anything the page sends before the world has loaded is held and replayed.
- **Checkpoints** are captured, serialized and gzipped in the worker. The room checkpoint carries `game` already compressed; `recoverHost` unpacks it.
- **If the worker fails:** before the first frame, the match starts on the page. Mid-match, the host rebuilds on the page from its last checkpoint (`Game` → `onSimLost` → `lobby.resumeOnPage`) and guests rebuild through `resume`, as in a host handoff.

The page still sends every snapshot, so a long main-thread task can still delay one by up to that task's length.

### 2.1 Relay protocol (`src/engine/net/relayProtocol.ts`, server `server/relay.ts`)

Text frames are JSON envelopes; binary frames are opaque.

| Dir | Message |
|---|---|
| C→S | `{op:'create', name, meta?}` → `{op:'created', room, peerId, token}` (sender becomes host; `meta.visibility` defaults to private) |
| C→S | `{op:'join', room, name}` → `{op:'joined', room, peerId, hostId, token}` or `{op:'error', message}`; host gets `{op:'peer-joined', peerId, name}` |
| C→S | `{op:'rejoin', room, token}` → `{op:'joined', …, resumed:true}`; resumes a dropped connection (same peer id) within 30 s. Host gets `peer-back`, clients get `host-back`; a returning host's `joined` lists the `peers` now in the room, since joins and leaves it missed are not replayed |
| C→S | `{op:'list'}` → `{op:'rooms', rooms:[{code,title,host,season,players,max,drivers,seats,state,bots}]}` — public rooms only |
| C→S | host: `{op:'meta', meta}` (visibility, title, season, drivers, state, bots) keeps the list accurate; `{op:'kick', peerId}` removes a peer (banned by IP for the room's lifetime) |
| C→S | `{op:'send', data, to?}` — from a client always goes to host; from host goes to `to` or all clients. Receiver gets `{op:'msg', from, data}` |
| C→S | binary — host only → forwarded to all clients |
| S→C | `{op:'peer-left', peerId}` (to host); `{op:'room-closed', reason}` (to clients when host leaves) |
| S→C | `{op:'peer-lost', peerId}` (to host) / `{op:'host-lost'}` (to clients): a socket dropped, the seat is held for the grace period; `peer-left` / `room-closed` follow only if it doesn't come back |

Limits: 12 peers/room, 256 KB max frame, ping/pong keep-alive every 20 s, codes = 4 letters (no I/O).
Where the relay can't ping (Cloudflare), a peer silent for 75 s is dropped: clients send a heartbeat every 2 s.
Per IP: 24 sockets, 8 room creations/min, 20 failed joins/min (stops code guessing). Set `TRUST_PROXY=1` behind a proxy so the
real client IP is used. A deliberate leave closes with code 4000 and frees the seat at once; any other
close (network drop, sleep) is a drop and gets the 30 s grace.

### 2.2 Game protocol (`src/engine/net/protocol.ts`)

Client→host `data`: `lobby-set {name, slot, robot, autoRoutine, manualAuto}` · `ready` · `cmd {c:[vx,vy,omega,flags,climb], s:seq}` · `hp` (human player button) · `resync` (missed more snapshots than repeats cover → host sends a keyframe) · `resume {soft?}` · `seen {s}` (newest snapshot received, every 500 ms on the relay).
Host→client `data`: `lobby {lobby}` · `start {setup}` · `toast {msg,kind,alliance}` · `to-lobby` · `closed`.
Binary snapshot (little-endian):
```
u8 kind=2 | u32 seq | f64 simTime | u8 nRobots | per robot: u8 id f32 x y z yaw turretYaw u8 held u8 flags u8 climbPhase u8 climbLevel i8 climbSlot u8 climbProgress*255 u16 lastCmdSeq
| u16 nPieces | per piece: u16 idx i16 x y z (mm, world) | u32 metaLen | meta JSON (utf-8)
meta = { st: gameState, cd: countdown, clock, pieces?: [[idx,state,owner,tag]...], rotations?: [[idx,x,y,z,w]...],
         score?, rules? (keyframe: full), rulesPatch? (changed top-level keys only),
         rulesEntries? (changed `[id, state]` entries of per-robot lists), rep (how many later snapshots repeat each change), results?, key? }
```

### 2.3 Match setup (`MatchSetup`)
`{ seasonId, seed, autoHumanPlayer, robots: [{ id, slot, alliance, station, config, autoRoutine, manualAuto, peerId, name }] }`
Robot ids = index in `robots` (sorted red1…blue3). Built by the host from the lobby; singleplayer builds a
1-robot setup from `GameSettings`.

## 3. Game flow

1. **Menu → Multiplayer page**: name + *Create room* or *Join* (code). Relay URL is advanced/optional.
2. **Lobby**: 6 station buttons + Spectate; your robot = the robot configured on the Play page; AUTO routine
   choice; host has *Auto human players* toggle + **Start match** (needs ≥1 driver).
3. **Start**: host broadcasts `start{setup}` and builds `Game(role='host')` in state `waiting`; every
   client builds `Game(role='client')` and sends `ready`; host starts the 3 s countdown when all are ready
   (or after 15 s). Keyframe snapshot is sent on each `ready`.
4. **Match**: clients send commands; host steps, applies remote commands, sends snapshots + toasts.
   Host `P` pauses everyone; client `P` opens a local *Leave match* dialog only.
5. **End**: host shows results with *Play again* (same lobby, seed+1) / *Back to lobby* / *Leave room*;
   clients see results + "waiting for host" + *Leave*.
6. **Disconnects**: remote commands expire after one second without a keep-alive. A dropped connection
   resumes its peer id and station with its secret token, including replacement of a half-open socket.
   Casual host leaves → relay elects an online peer → new host restores the checkpoint → clients rebuild
   their snapshot baseline. An unexpected host drop waits the 30-second reconnect window first.
   Ranked rooms and legacy rooms without checkpoints retain room-close behavior.

## 4. File map (new/changed)

| File | Role |
|---|---|
| `server/relay.ts` | Room/peer logic, attaches to any Node `http.Server` (`attachRelay`) |
| `server/index.ts` | Standalone prod server: static `dist/` + `/ws` (`npm run serve`) |
| `server/vitePlugin.ts` | Mounts the relay on Vite dev/preview servers |
| `src/engine/net/relayProtocol.ts` | Envelope types shared by server + client |
| `src/engine/net/protocol.ts` | Game messages, `MatchSetup`, lobby types, snapshot codec, cmd packing |
| `src/engine/net/netClient.ts` | Browser WebSocket wrapper (create/join/send/events) |
| `src/engine/net/hostSync.ts` | Host side: remote commands, snapshot building (dirty tracking), toasts |
| `src/engine/net/clientSync.ts` | Client side: snapshot apply, interpolation, command throttling |
| `src/engine/net/ticker.ts` | Worker-based background-safe ticker |
| `src/engine/net/adapter.ts` | **Removed** (old placeholder seam) |
| `src/engine/core/game.ts` | Roles local/host/client, multi-robot setup, split tick/draw |
| `src/engine/core/season.ts` | `netState/applyNetState`, `humanPlayerIsAuto`, targeted toast |
| `src/engine/match/clock.ts`, `scoreboard.ts` | `snapshot()/restore()` |
| `src/engine/robot/robot.ts` | `netState()/applyNet()` for replicas |
| `src/engine/gamepiece/pool.ts` | change tracking (`dirty`), `applyNet*` for replicas |
| `src/seasons/2026-rebuilt/rules.ts` | state hooks, per-alliance auto HP, targeted climb hint |
| `src/app/lobby.ts` | `LobbyController`: NetClient + host lobby logic + start/return events |
| `src/app/menu.ts` | Multiplayer nav page |
| `src/main.ts` | Owns the LobbyController across menu ↔ game |
| `tests/net*.test.ts` | codec, clock/score roundtrip, relay integration |

## 5. Verification recipe
- `npm test`, `npm run typecheck`, `npm run build`.
- `npm run dev` → tab A: Multiplayer → Create room (take Blue 2) → tab B: Join code (take Red 1) →
  A: Start. Both tabs should show both robots; driving in B moves the red robot in A; scores/clock match.
- In the Claude Browser pane: open two tabs (`tabs_create`), drive via `window.game` in each.
- `npm run build && npm run serve` → same test on http://localhost:8787.

## 6. Progress

Legend: `[x]` done · `[~]` partial · `[ ]` todo

- [x] **M0** Plan written (this file)
- [x] **M1** Relay server: `server/relay.ts`, `server/index.ts`, `server/vitePlugin.ts`, `npm run serve`, tests (`tests/relay.test.ts`, 3 passing)
- [x] **M2** Protocol + serialization: `protocol.ts` codec, clock/scoreboard/pool/robot/rules state hooks, tests (`tests/net.test.ts`)
- [x] **M3** `NetClient` (browser WebSocket wrapper) + `ticker.ts`
- [x] **M4** Game refactor: `MatchSetup`, roles, `HostSync`, `ClientSync`, waiting/ready, pause/results/disconnect handling (typechecks; browser-verify in M7)
- [x] **M5** Season contract changes + REBUILT rules hooks (targeted toasts, per-alliance auto HP)
- [x] **M6** Lobby: `LobbyController` (`src/app/lobby.ts`) + Multiplayer page (`src/app/multiplayer.ts/.css`, hooked into `menu.ts` via `showMenu(..., {lobby, page})` + a *Multiplayer* bottom-bar tab) + main.ts wiring (play again / back to lobby)
- [x] **M7** Browser verification with two tabs (host + client), fix issues
- [x] **M8** Own-robot client prediction with server reconciliation (`src/engine/net/prediction.ts`, `tests/prediction.test.ts`)
- [x] **M9** Docs: README, PLAN.md, FRAMEWORK.md, memory; `render.yaml`; final test/typecheck/build

## 2.5 Lobbies, discovery and reconnect

- **Public vs private.** A room is private (code or invite link only) or public (listed in the *Public lobbies* browser).
  The host can flip it any time in Match options and name the room. The list shows host, game, drivers seated, players and
  whether the room is open, starting or in a match; the page polls it every 4 s over an idle relay socket that Create/Join then
  reuse (no extra connect delay). `LobbyState.visibility/title/chat` are the lobby's copy; the host pushes `meta` to the relay
  whenever they change (`LobbyController.pushMeta`).
- **Quick play** joins the fullest open public lobby, or hosts a new public one when there is none.
- **Invite links.** `?join=CODE` opens the Multiplayer page and joins (once a name is saved; otherwise it prefills the code).
  *Copy invite link* in the lobby builds one.
- **Reconnect.** `NetClient` resumes a dropped socket with its token for ~28 s (backoff 0.4 → 3 s). During the gap the host's robot
  for that driver idles, the relay buffers nothing, and on return the host sends a keyframe and the lobby. A host blip keeps the
  room and the running sim; clients see "host lost connection". A player whose own match kept running resumes softly: the world
  stays, only a keyframe is applied. While a direct link still carries the match, a relay drop changes nothing and shows nothing.
- **Reloading or closing the tab mid-match.** The seat is kept (`sessionStorage`) and the relay holds it for the grace period:
  loading the page again in that tab goes straight back into the running match. Leaving through the menu is a deliberate leave.
- **Lobby chat + moderation.** Host-relayed chat (last 40 lines, 200 chars, 400 ms per-player rate limit) and host *Remove*.
- Tests: `tests/relay.test.ts` (listing, meta, rejoin, kick, rate limits) and `tests/lobby-online.test.ts` (the real
  `LobbyController` + `NetClient` against a real relay).

**Ranked** (queue, Elo, ban/pick draft) is documented in [RANKED.md](RANKED.md).

## 2.4 Performance & lag (4+ players)

Measured on 2026 REBUILT with 4 robots plowing through ~450 FUEL: the host spends ~5 ms per 90 Hz step
(~3.7 ms is Rapier), i.e. about half a core on a fast CPU before it renders anything. What keeps a match
responsive:

| Where | What | Why |
|---|---|---|
| Client | Input, commands and prediction run on the worker `Ticker` (120 Hz), not rAF. | A slow rendered frame used to delay commands and key releases by whole frames ("can't move"). |
| Client | Prediction RTT: samples capped at 1 s; the estimate falls fast, rises slowly. | The first ack arrives while the host is still loading (seconds). The old EMA kept a multi-second RTT for a long time, so prediction compared the host pose with where you were seconds ago and dragged the robot back. |
| Client | Interpolation delay adapts to the measured snapshot spacing and arrival jitter (30–350 ms, eased). Packets overtaken in a burst still count as late. Robots extrapolate ≤ 100 ms past the newest snapshot. | Low delay on good links; no freeze-then-jump on a late packet. |
| Host | Snapshots go out at 45 Hz while every guest has a direct link and the worker is under 80% busy (back up below 65%), else 30 Hz (`FAST_SNAPSHOT_EVERY_STEPS`). | Guests draw other robots about 17 ms closer behind the match. The relay stays at 30 Hz: TCP, and Cloudflare meters messages. |
| Client | Prediction also reconciles **velocity** (`Predictor.matchVelocity`): how far the host's robot moved between two poses against our own history, 40% of the difference per snapshot. | A bump that went differently here and on the host left the robots up to 0.7 m/s apart, and only the position was corrected: the guest's robot was dragged back with every snapshot for seconds. |
| Host | Every change is repeated in the next 4 snapshots (`REPEATS`). A guest that loses up to 4 in a row needs nothing more. | One lost packet used to cost everybody a 12 KB keyframe, itself a dozen packets that could get lost. |
| Client | A longer gap requests a keyframe and retries ≤ 1/s until recovery; piece/rules deltas wait for that keyframe. | A dropped recovery frame no longer leaves replica state incomplete indefinitely. |
| Client | A sharp change of the drive command (≥ 1 m/s or ≥ 2 rad/s) goes out at once instead of on the 33 ms schedule. | Stops and reversals reach the host up to a frame's worth of commands sooner. |
| Host | A relay guest more than 30 snapshots behind in two reports running (`seen`, sent twice a second on the clock) gets none until its queue has drained, then a keyframe. | The relay can't see that queue on Cloudflare: a slow guest stayed further and further behind. |
| Client | Prediction reconciles only the newest pose in a received burst. | Queued poses cannot repeatedly pull the robot backward before local physics advances. |
| Client | Reconciliation compares host simulation timestamps with a timeline anchored by acknowledged commands. | A delayed packet cannot be mistaken for a new position error and drag an accurate moving robot backward. |
| Client | Position/yaw corrections shift both render interpolation endpoints. Tilt differences alone do not reset the chassis. | Corrections arriving between physics steps stay visually continuous; a bump or ball pile cannot zero the robot's velocity just because its current tilt differs from an older snapshot. |
| Client | Game pieces within 0.35 m of the predicted robot's bumpers, and the pieces those run into, are simulated and drawn on the client (`net/localPieces.ts`). Pieces near another robot, airborne, fast or in the running intake's mouth stay on the host's snapshots. | Before, a client's world had no pieces: the predicted robot drove through FUEL that beached it on the host, then got dragged back a round trip later, and balls reacted to the driver's own robot a round trip late (see §7a). |
| Relay | Drops host binary frames for a peer with > `MAX_BINARY_BACKLOG` (16 KiB) queued. | Limits stale snapshot backlog on a slow link. |
| Host | Skips a snapshot while > 16 KiB is queued on its socket. Deltas carry over. | Everything queued there is latency for every client. |
| Host | Bots re-plan at 30 Hz, each on its own step (`MatchSim` `botEvery`), and the worker sends its own page every physics step while its loop is under 70% busy, every second up to 85%, then every third. | Every guest's match runs at the speed of the host's device. Planning every step was ~28% of a 2026 step with six bots (-19% step time); a frame capture cost a third of a step. |
| Host | Every shader the match uses is compiled, and everything drawn once, behind the loading screen (`Renderer.prewarm`). | Snapshots leave through the page. A game piece's first trip through a robot compiled a shader and froze the page 70-120 ms, which every guest saw as a stall (measured between two computers). |
| Host | The worker's loop goes straight on when a step is due; it only waits on a timer with time to spare. | Browsers hold repeated timers to 4 ms or more, so a loop running late could not catch up. |
| Host | A changed score goes out at 10 Hz; keyframes asked for by guests are at most 400 ms apart; recovery checkpoints every 10 s (2026: ~34 KB each on the snapshot socket). | The score was a third of the 2026 stream. |
| Client | A repair keyframe mid-match no longer re-places every piece. | Any guest's lost packet made every FUEL in motion skip ahead by the interpolation delay, for everyone. |
| Multiplayer | The worker allows one outstanding tick; host catch-up steps send one fresh snapshot per tick. | Avoids timer and snapshot bursts after a main-thread stall. |
| Host | Renders less often (30 / 20 fps) when the simulation needs > 30% / 50% of wall time (`netStats().hostSimLoad`). | The host's simulation is everyone's game; its own view comes second. |
| Host | Snapshots skip sleeping pieces once their resting pose went out. Tube orientation is sent only when it changes (1e-4). Rules state is rounded to 4 decimals and diffed per top-level key, and per robot where it lists robots. | 2025 snapshots were 830 B avg (every CORAL rotation + all placements, because the cages swing), now ~190 B. |
| Relay | Clock rounded to ms and sent ~10 Hz (every 3rd snapshot, plus on any period change). | Less traffic through a free-tier relay. |
| All | Intake zone computed once per robot per step; the piece loop is skipped when nobody intakes. `GamePiecePool.syncVisuals` skips resting pieces. | Hundreds of Rapier reads and matrix updates per frame saved. |
| All | Pixel ratio capped at 1.5. Dynamic resolution steps down to 0.75 when fps < 45 and back up when > 57. The FPS meter uses real elapsed time. | GPU headroom on laptops. The clamped meter reported 2 fps as 10. |

Debug: append `?perf&fps` for the CPU/network panel, or inspect `game.netStats()`. See [performance diagnostics](PERFORMANCE.md).

## 7a. Known limitations / next steps
- **Host is a player's browser.** Casual rooms transfer authority to an online peer when the host leaves.
  The relay stores a compressed checkpoint every ten seconds, including score, clock, piece identity and
  velocities, inventory, mechanism/climb progress, AUTO progress, RNG, season queues, and referee timers.
  The promoted host sends the recovered setup to clients so they rebuild their snapshot baselines.
  Held FUEL becomes logical inventory instead of inheriting the previous host's physical hopper bodies;
  bot alliance strategy references are rebuilt in the new world. Handoff briefly reloads the field and can
  roll back up to the most recent uploaded checkpoint (normally up to ten seconds, longer on a poor link).
  Relay restarts lose rooms and checkpoints; this is not a persistent or server-authoritative simulation.
  Ranked rooms keep their existing disconnect adjudication. A future server authority would remove the
  remaining dependence on a player's simulation performance.
- Clients simulate the game pieces around their own predicted robot (`LocalPieces`) **and draw them from that
  simulation**, so FUEL the driver plows into moves with the robot instead of a round trip plus the interpolation
  delay later. Every other piece follows interpolated host snapshots. What keeps the two from disagreeing on screen:
  - *Chain adoption.* A local piece on the move takes over the pieces it is about to touch (up to 240), so a pushed
    ball meets the rest of the pile here as it does on the host instead of rolling through it.
  - *Per-ball reconciliation.* Each snapshot, a local piece is compared with where the host had it at the matching
    moment of our input timeline (`Predictor.localTimeOf`) and 20% of the difference (at most 6 cm) is taken out, never
    toward our own bumpers. Without it two simulations of a plowed pile are 0.4-0.6 m apart at hand-back; with it 4-7 cm.
  - *Hand-back.* A piece goes back to snapshots once it and the host's copy have stopped (or 2.5 s after it left the
    robot), stays drawn in place until the host has had a round trip to see the push, then glides to the host's pose
    (1.5 m/s, 0.2-0.8 s; `GamePiecePool.releaseLocal` / `advanceHandBacks`). It is never teleported. A piece that ends
    up more than 2 m from the host's copy is handed back at once.
  - A piece the host captures leaves local simulation immediately. Once the robot is idle, its support height/tilt
    follows the host and the pieces at its bumpers return to snapshots. When driving, if the host has the robot up on
    pieces and the client doesn't (or the reverse) for longer than a round trip, the client lifts the robot onto them
    (or lets go of the pieces under it).
  An earlier version drew local pieces without the three measures above and was reverted the same day (balls slid back
  after a push); `tests/local-pieces.test.ts` now bounds the hand-back distance and the largest drawn step.
  Contact between two robots and the pieces between them stays fully host-side, so a pushing match in a pile still
  shows the old round-trip lag. Intake captures aren't predicted: they were wrong about a third of the time (intake
  rate, capacity, a different pile). Other robots render ~100 ms in the past.
  Debug: `?nolocalfuel` (or `game.localPieces.enabled = false`) turns it off; `netStats()` shows `localPieces` and its
  corrections. Tests: `tests/local-pieces.test.ts` on a host + client pair with latency (`tests/helpers/netPair.ts`).
- A client away past the 30 s grace period cannot rejoin a running match; it rejoins for the next one. A brief network drop
  or a page reload does resume mid-match.
- Private room codes are 4 letters; the per-IP failed-join limit makes guessing impractical but there is no password. Chat is
  lobby-only (not in the match HUD) and unmoderated beyond host *Remove*.
- Relay protocol has no version field — bump `SNAPSHOT_KIND` / add one if the wire format changes.

## 7. Log
- 2026-09-29: Plan written. Existing seams: `RobotCommand`, `robots[]`, placeholder `net/adapter.ts`.
- 2026-09-29: M1 done. `ws` added as dependency (+ `@types/ws`, `@types/node`). tsconfig now includes `server/`
  and `allowImportingTsExtensions` (server files import with `.ts` so Node 22.18+/25 runs them directly via
  type stripping — keep server code to *erasable* TS only: no enums/namespaces/parameter properties).
  `npm run serve` verified (`/healthz`). NOTE for agents on Windows: use `PYTHONUTF8=1` if editing files via
  Python — default cp1252 silently breaks replacements containing `—`.
- 2026-09-29: M2 done (52 tests pass). Season contract: `SeasonContext.humanPlayerIsAuto(a)`, `toast(msg, kind,
  alliance, robot?)`, optional `SeasonRules.netState/applyNetState` (REBUILT: first-inactive, grace, chute doors).
  Another Claude session concurrently restyled `src/app/menu.ts` (commit 283329c) — keep multiplayer UI in its own
  files and only add a small entry point to the menu.
- 2026-09-29: M3–M5 done. `Game(container, R, season, settings, callbacks, net?)` — `net = {role, client, setup}`.
  Host sim runs from `Ticker` (worker) + rAF draw; client replica robots are kinematic, pieces never enabled.
  `localSetup(settings)` builds the singleplayer MatchSetup. `window.game.netStats()` for bandwidth.
  Removed `src/engine/net/adapter.ts`. NOTE: `tests/passing.test.ts` (2 solver tests) failing at this moment is
  the *other* session's in-progress shot-accuracy fix in robot.ts `solveShot/launch` — not multiplayer.
- User asked (mid-task): when done, tell them which **free service** deployment needs (see §8).
- 2026-09-29: M6 done (typechecks). Next: M7 browser test. Launch config `mp-dev` (port 5180) added to
  `.claude/launch.json` because the other session's dev server uses 5173.
- 2026-09-29: M7 verified in the Browser pane with two tabs on `mp-dev` (5180): create/join, slot pick, start →
  ready handshake → countdown, client W+Space moved its red robot on the host and scored 8 FUEL (score, HUD,
  hub state replicated), host pause/resume → client modal, results → client results, Play again, Back to lobby,
  client leave (host toast "disconnected — robot idle", cmd cleared), host Close room → client "host left" modal.
  Bandwidth ≈ 12 KB/s per client during AUTO. Gotchas: the pane is usually *hidden*, so rAF doesn't run — call
  `game.draw(performance.now())` / `game.tick(...)` manually on the client; host sim keeps running via the worker
  Ticker. The other session's edits trigger Vite full reloads (kills test rooms) — just recreate the room.
  Fixed: joining with a taken station now auto-falls back to a free one (notice explains).
- 2026-09-29: M8 done. `Predictor`: client steps its own (dynamic) robot locally each tick against field colliders,
  records pose history; each snapshot compares the host pose with our pose one RTT ago (RTT measured via the
  `cmdSeq` echo), removes 30% of the error from current pose + history (snap if >1 m / >1 rad). Inactive while
  climbing/disabled/not running (then interpolated like other robots). Dev aid: `?netlag=200` URL param on a
  client adds simulated RTT. Verified at 253 ms RTT: robot responds 44 ms after keypress, 0 extra snaps, final pose
  identical to host. Fixed lobby race: routine `lobby-set` syncs omit `slot` (only explicit picks/initial join move
  a player). Added `robot.projectile` line in Game (requested by the shot-fix session). 67 tests pass.
- 2026-09-29: M9 done. Verified production path (`npm run build` + `npm run serve` on :8787): lobby, spectator
  join (overhead camera, "Spectating" HUD), match streaming. Fixed: stale "WAITING FOR PLAYERS" banner when a
  client's first drawn state is already running; empty player HUD box for spectators (`.hud-player:empty`).
  Singleplayer regression-checked (drive + shoot + G407 still work). Docs updated. `render.yaml` added.

## Season selection

Rooms support both 2026 REBUILT and 2025 REEFSCAPE. The host chooses the season with the menu
dropdown; non-host selectors follow the room and are disabled while joined. Returning to the lobby
allows a host to switch years and start again. Season changes reset incompatible robot/AUTO settings
to that year's defaults while preserving each player's team number.

REEFSCAPE sends the selected reef level with driver commands. The host runs placement, harvesting,
processor/net sensors and climbs; snapshots include CORAL placement records, elevator height, reef
ALGAE availability and tube rotations alongside the existing score, robot and clock data. Spectators
receive the same state. Five-element 2026 driver commands remain supported.

## 8. Deployment

Use **Vercel for the static frontend** and **Cloudflare Workers + a SQLite-backed Durable Object**
for the relay. See [CLOUDFLARE.md](CLOUDFLARE.md) for deployment, existing ranked database secrets and
free-plan limits. Set `VITE_RELAY_URL` to the Worker's `wss://.../ws` URL in Vercel before building.

Direct WebRTC host/client connections carry snapshots and driver commands when available; lobby
management, chat, ranked operations and host recovery stay on the relay. Failed direct connections
fall back automatically, including rooms with a mixture of direct and relay players. Direct links outlive a relay outage,
are set up again if they fail, and refresh their TURN credentials every two hours. The lobby
shows the current connection type. `?relayOnly` forces fallback for testing.

The existing Node server and Render blueprint still work. Vercel's WebSocket Functions also exist,
but this deployment uses Cloudflare to preserve room coordination in a single location.

## Host recovery and connection diagnostics

- `NetClient` sends a transport heartbeat every two seconds. After ten seconds with no relay traffic,
  it detaches the stalled socket and reconnects without waiting for the browser's close handshake. The ten seconds count
  from an unanswered ping, so a page that was itself suspended or busy loading doesn't drop a healthy link.
- Opening a socket and waiting for a relay reply both have deadlines. Socket generation checks stop
  cancelled reconnect attempts or artificial-latency packets from leaking into another connection.
- Snapshots and driver commands respect socket backpressure. Offline host snapshots retain pending
  piece deltas, and clients keep requesting their initial/recovery keyframe until one arrives.
- `?perf&fps` / `window.game.netStats()` include `relayRttMs` and `socketQueuedBytes` alongside input RTT,
  missed snapshots, interpolation jitter, and host simulation load. Relay RTT measures transport latency;
  input RTT also includes host scheduling and snapshot acknowledgement.
- `SeasonRules.recoveryState/restoreRecovery` is separate from visual `netState/applyNetState`: visual
  replication alone does not contain processing queues, violation timers, or exact inventory identities.
- `tests/slow/net-feel.test.ts` measures what a guest sees over LAN, home, Wi-Fi and long-distance links on a simulated clock (a busy
  computer can't skew it): how late and how evenly other robots move, and how far the guest's own robot is from the host's. Run it
  before and after any netcode change: `npx vitest run --project slow tests/slow/net-feel.test.ts`; `EVERY=3` forces 30 Hz.
- Focused regression coverage: `host-recovery`, `net-client-recovery`, `relay`, `lobby-churn`, and `netsync`.


### Multiplayer performance profile

Online matches use visual held-FUEL piles for every robot on the host and guests. Held balls retain their pool identities,
capacity and shot accounting, but do not add hopper bodies or CAD hopper contacts to the host's physics step. Visual
piles use two contact passes, skip CAD voxel-field construction and moving-part contacts, and keep their budget local
to each world so a later solo match restores full detail. Devices in the `high` tier keep shadows and full pixel ratio
online; the others play without shadows at up to 1.25 (or their tier's lower cap). Field balls, robot collisions, 90 Hz physics, scoring and client prediction remain active.

The indexer takes an entry ball first, otherwise draws the nearest ball from the hopper. Shooting and passing do not
retract or pulse intakes, and auto-intake keeps running while shooting. Solo real-ball hoppers retain roller-contact
pickup and driven floors; multiplayer uses the existing count-based held-load path. Use `?perf` to inspect
`realHoppers: 0`, `shadows`, `hostSimLoad`, and guest snapshot/prediction counters during a room test.


## Watching and chatting during a match

Spectators start in a fitted broadcast view. The camera strip offers Broadcast, Overhead, Blue end,
Red end, Follow robot, and Free orbit; V cycles these same views. Follow robot lets the viewer pick
any driver or bot by alliance, station, and team. Whole-field views refit when the viewport changes.
Free orbit supports dragging and wheel/pinch zoom. Spectators do not see driving touch controls.

The bottom-right Match chat panel uses the existing host-relayed lobby chat, including its history,
filtering, and rate limit. Drivers and spectators can keep chatting while the match runs. Enter opens
and focuses chat; Escape releases focus back to the game. Driving controls are suspended while the
panel has keyboard focus, and held inputs are cleared on return. Collapse the panel for more room;
new messages show an unread badge. On touch devices it starts collapsed and stays above the controls.
