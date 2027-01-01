# Performance diagnostics

Append `?perf&fps` to the game URL (or `&perf&fps` if it already has a query). The optional panel shows:

- `tickMs`, `drawMs`, `faderMs`, `renderMs`: smoothed CPU time per update/frame, in milliseconds. Render CPU time is not a GPU measurement.
- `rttMs`: command acknowledgement round-trip time for the guest driver.
- `jitterMs`, `interpDelayMs`: arrival jitter and the replica's interpolation buffer.
- `missedSnapshots`: sequence gaps detected by the guest.
- `hostSimLoad`: fraction of host time spent in simulation and snapshot generation (in the worker's loop when the match runs there).
- `workerTickMs`, `workerTickMaxMs`, `workerStepMs`, `workerFrameMs`, `workerCheckpointMs`: the simulation worker's loop (smoothed, and longest of the last 0.5 s), one physics step, one frame, and the last checkpoint's capture.
- `pixelRatio`: current resolution after automatic quality adjustment.

These values are also available through `window.game.netStats()`. Capture both host and guest panels while the slowdown is happening; steady-link results alone do not identify intermittent stalls.

For a local network check, `?perf&fps&netlag=200` on the guest simulates 200 ms round-trip delay. It preserves message order and does not simulate packet loss or bandwidth limits.

## Host simulation worker

The host's match runs in a worker, so rendering no longer competes with physics and snapshot encoding (see docs/MULTIPLAYER.md §2.0). Two Chrome processes on one Mac, through the local relay, host at 4x CPU throttle, 20 s of driving with bots:

| Host | Snapshot gap p95 / p99 (ms) | Page `tick` p99 (ms) | Guest `jitterMs` | Guest `rttMs` |
|---|---|---|---|---|
| Page sim (`?worker=0`) | 40 / 68 | 19 | 16 | 40 |
| Worker | 37 / 40 | 0.7 | 5 | 30 |
| Worker, also slowed 4x | 48 / 54 | 0.8 | 9 | 29 |

`Emulation.setCPUThrottlingRate` only reaches the page's main thread, so the middle row flatters the worker. The last row adds a temporary busy-wait of three times each loop pass (not in the code) to stand in for a slow core: worker load is about 0.55, and its longest gap was 129 ms against 94 ms for the page sim, so a worst-case stall can still be as long.

These runs share one machine and say nothing about real links: there is no real latency, jitter or loss between the browsers. Check two computers before drawing conclusions about how a match feels.

## Stall recovery

On steady links, remote robots use a 50 ms minimum interpolation buffer (previously 75 ms). The buffer still grows with measured jitter, up to 350 ms. The local driver's prediction remains immediate.

The worker ticker allows one outstanding callback, and host catch-up steps produce at most one snapshot per tick. Prediction reconciles only the newest robot pose in a received burst; all snapshots still pass through replica state processing. This avoids correcting the local robot repeatedly against obsolete poses before physics advances.

Host and relay snapshot queues stop accepting additional snapshots above 16 KiB. Host skips retain pending piece changes. Every change is repeated in the next two snapshots, so losing up to two in a row costs nothing. A guest that lost more requests a full snapshot, retries once per second until it arrives, and holds piece/rules deltas until that full state repairs its baseline. Self-contained robot poses, scores, and clock updates continue during recovery.

Validation: `npx vitest run tests/ticker.test.ts tests/netsync.test.ts tests/prediction.test.ts tests/relay.test.ts tests/net.test.ts tests/multiplayer-bots.test.ts` covers worker backlog, dropped initial/recovery keyframes, prediction bursts, interpolation, codecs, transport, and bot station setup.

## Drawing: batches and levels of detail

Robots and field are built as hundreds of meshes (their moving parts and materials), up to two million triangles of CAD. Drawn one by one that is thousands of draw calls, most of the page's CPU time per frame. `src/engine/render/batch/` draws the same scene in a few calls:

- `SceneBatcher` groups the opaque meshes of each robot, and of each 6 m square of field, by the render state a draw call shares (texture, side, received shadows). `RenderBatch` merges a group's geometry into one mesh. Every source keeps its own transform, colour, roughness, glow and visibility, which the shader reads from a small data texture refreshed each frame.
- The source meshes stay in the scene graph and are only moved to layer 30, which no camera shows. Animation, the worker mirror and the season rules keep working on them unchanged. A raycaster that must hit robot parts needs `layers.enableAll()`.
- A source that becomes something the batch can't draw (fading to see-through, another texture, vertices rewritten) draws itself until it is ordinary again. See-through panels, deforming nets, instanced meshes and flow tokens are never batched: see-through surfaces must blend in their original order.
- `lodWorker.ts` simplifies each batch in the background with meshoptimizer, surface normals included. A level is used only while its largest deviation from the CAD stays under 0.6 device pixels, so the picture doesn't change; close up it is always the full CAD. The shadow pass uses the level that is accurate to 5 mm (a shadow-map texel is about 18 mm).
- Merged vertices are dropped from the page's memory once they are on the GPU. A lost WebGL context builds the batches (and the robots' reflections) again.

`?batch=0` turns all of it off, for comparing pictures or timings.

Six real-team CAD robots, solo match, 1600x900 at pixel ratio 1.25 on a Radeon 780M laptop GPU (headless Chrome, driver's view):

| | 2025 before | 2025 after | 2026 before | 2026 after |
|---|---|---|---|---|
| Draw calls | 2067 | 175 | 1569 | 302 |
| Triangles | 4.9 M | 1.6 M | 2.3 M | 0.6 M |
| Page CPU per frame, median (ms) | 11.3 | 4.3 | 8.2 | 4.9 |
| GPU per frame (ms) | 17.2 | 12.5 | 16.3 | 14.5 |
| Renderer memory (MB) | 980 | 852 | 795 | 766 |
| Match load (ms) | 1443 | 1739 | 1885 | 2222 |

What is left of the GPU time is mostly see-through panels and per-pixel lighting, which follow the resolution. Loading takes longer because the merged copies are built then. Comparing the two pictures from 9-11 cameras in each of the four games, at most 0.13% of pixels differ by more than 32/255, all of them on antialiased edges.

## Step cost and match load (December 2026)

Measured on an i9-11900K / RTX 3060 in headless Chrome, 1600x900 at pixel ratio 1.25, six real-team robots, on a machine that was also running other work; compare the columns with each other, not with other tables.

| | Before | After |
|---|---|---|
| Match load 2026 / 2025 / 2024 (s) | 6.2 / 8.7 / 3.0 | 3.8 / 4.7 / 2.5 |
| Match load Hero Heist (s) | 1.5 | 1.6 |
| Rapier per step, 2026, every hopper real (ms, 30 s of AUTO and TELEOP, two seeds) | 5.5-5.7 | 2.8-3.5 |
| Longest step after the first, 2026 (ms, two seeds) | 311 / 298 | 54 / 63 |
| Page CPU per frame, 2026 / 2025 / 2024 (ms) | 7.3 / 8.5 / 6.7 | 6.9 / 7.3 / 5.4 |
| Frame rate | 60 (the cap) | 60 (the cap) |

What changed:

- **Hopper collision meshes are simplified to 4 mm** (`SIMPLIFY` in `mechanism.ts`). Held FUEL was tested against up to 20 000 CAD triangles per robot in every step. Single matches come out differently, so it was checked over 10-30 starts each: BUMP crossings, first shots, net bulge, spills and shooter clearance are like those with the full meshes.
- **The worker builds its world while the page builds its own** (`beginSimulation`), not after it. The worker's canvas is a stand-in that draws nothing: looking up a font for bumper numbers waited 2-4 s for the busy page.
- **Merging and batching work on arrays** (`placedCopy` in `mergeStatic.ts`), a repainted CAD part's connected pieces are found once per part, and the page no longer works out collision meshes only the worker uses.
- **Nothing expensive is left for the middle of a match**: the search trees for feed routes are built with the robot (`StowBay.prepare`), and the see-through shaders the occlusion fader needs are compiled behind the loading screen and kept (`fadedSamples`).
- Cloth nets, squashed FUEL, intake captures, mirrored poses and net normals do the same work with fewer reads and allocations. These leave the simulation bit for bit as it was.

Tried and rejected: **turning off continuous collision detection for slow held FUEL.** The chassis is swept too, and it stops short at every ball that isn't: a loaded robot showed 4.6 m/s and travelled 0.6 m/s. With the chassis not swept either it saves only about 0.4 ms. Culling CAD triangles no ball can reach cost 130-580 ms per model for little.

What is left of a 2026 step is mostly Rapier's narrow phase on 100-170 held balls. Going much further needs fewer real balls or a coarser hopper, which is a choice about realism, not an optimization.

## Match load: built before Start (January 2027)

Click on Start to the first playable frame, same PC as above, in ms (the machine was busy with other work, so compare the columns):

| | Before | Start at once | Menu left alone for ~4 s |
|---|---|---|---|
| 2026 / 2025 | 3300-5700 | 2600-3800 | 50-105 |
| 2024 / Hero Heist | 1800 / 650 | 1300 / 620 | 50-80 |
| First match in a fresh browser (2024, Hero Heist) | often 60 000 | as above | as above |

- **The 60 s loads**: `mechanism.ts` awaits the mesh simplifier's WASM at its top level. While a worker's modules wait on that, the browser already delivers messages, and `warm`/`init` were dropped because worker.ts had not set its handler yet. The page waited out its timeout and then simulated the match itself. `workerShim.ts` (imported first) now keeps early messages and worker.ts takes them over when it is ready. Anything that is posted to a worker needs this as soon as any module in it has a top-level await.
- **`MatchView`** (`src/engine/core/matchView.ts`) holds everything of a match that is slow to make: the page's world, the renderer with its shaders compiled, the batches, and the worker's world. It is built in slices. On the home and Solo pages (and behind a solo match's results, for Play again) `warmMatch` in `main.ts` has the worker build the match the menu is set to, then the page builds its half only while nobody has touched mouse or keyboard for 0.5 s (slices up to ~230 ms). Start takes it over if its settings are exactly the ones started; otherwise it is dropped. Start pressed halfway finishes the rest behind the loading screen. Only the `high` quality tier builds the page's half ahead (it holds a second WebGL context and the world's memory); the others still get the worker's. Rooms build when the match starts, as their lineup isn't known before.
- **Robot building takes half the CPU** (73 team robots headless: 20.6 s to 9.3 s). Vertex loops work on arrays (`src/engine/render/vertices.ts`). Every mesh, index and bounding sphere of all 73 is bit for bit what it was. The page also takes the list of moving parts from the worker instead of measuring it again when the worker is done first.
- **Loading screen** (`src/engine/hud/loadingScreen.ts`): a progress bar. Each stage gets the share of the bar it took last time on this device, and finished slices push it on. It is a CSS transform transition, so it keeps moving while the page is busy.
