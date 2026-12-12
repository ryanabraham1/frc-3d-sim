# Broadcast studio: synthetic FRC stream video

An all-AI match rendered to look like an FRC event webcast, with ground-truth labels for every frame. Its purpose is
to tune and test video scouting (robot detection and tracking, team-number reading, score and clock reading, camera
calibration from field AprilTags). Seasons: 2025 REEFSCAPE (field drawn from CAD). 2026 REBUILT runs too, but its
graphics package (brick divider, FUEL counters) is not done yet.

- Live page: `npm run dev`, then `/tools/broadcast-studio.html?season=2025-reefscape&venue=gym`. It has a control panel for
  the event, cameras, lighting, lens and sensor, and stream; **H** hides the panel.
- Offline video: `tools/broadcast-capture.mjs` (setup in its header). Output is frame-exact with full shutter blur and a
  real two-generation H.264 chain, plus `labels.jsonl`.

## What makes it look like a stream

| Real stream | Here |
|---|---|
| 3-camera composite. The main camera is high behind the scoring table; two small cameras on the BARGE at midfield, each looking back at one alliance (its REEF in front, CORAL STATIONS and driver stations behind) through a strongly barrel-distorted action-camera lens, split screen below | `cameras.ts` `layoutViews` (the `composite` layout; `wide` is the single main camera). Venue sets where the main camera can stand (gym balcony / hall riser / arena bowl) |
| Broadcast zoom lens: barrel distortion, lateral chromatic aberration, vignetting | `lens.ts`, `shaders.ts` `ISP_FRAG` (Brown k1/k2 on sensor coordinates, exact inverse for labels) |
| 1/60 s shutter at 30p: motion blur | Capture: `blurSamples` sub-frames re-simulated across the open shutter. Live: re-posed interpolation sub-frames |
| Camera ISP: white balance against the venue light, exposure, knee, Rec.709, pedestal, sharpening halos, sensor noise | `ISP_FRAG`, `DETAIL_FRAG` (unsharp mask with coring) |
| Soft optics, then edge outlines: a stream camera scaled into its window is softer than a render, and its detail circuit draws thin dark and bright outlines on hard edges | `DETAIL_FRAG`: `softness` blur in front of a luma-only, limited edge boost |
| Veiling glare: stray light lifts the blacks, far more in the small field cameras (small sensor, a dome or polycarbonate in front), which are also noisier and less saturated | `ISP_FRAG` `uGlare`; per-view values in `pipeline.ts` (`glare` scales them) |
| Tone matched to real frames: carpet about sRGB 136, 141, 153, frame median luma about 105–115, mean saturation about 0.23 (2025 Contra Costa and Einstein frames) | `BASE_EXPOSURE` in `pipeline.ts`, carpet colour in `materials.ts`, venue light levels in `venue.ts`, `VENUE_DEFAULTS` in `settings.ts` |
| Surfaces as they film: light worn carpet with tread marks, dull tape, black parts that stay black, saturated glossy REEF pipe, glossy white CORAL, matte ALGAE, netting you can see through | `materials.ts` (`cadFinish`, `makeNetting`, `upgradePieceMaterials`), `textures.ts` (`carpetWear`) |
| Season set dressing and LED-lit surfaces (2025: the game-name fascia on the BARGE ends, glowing REEF tops) | `SeasonDefinition.broadcastDressing` (2025: `seasons/2025-reefscape/broadcast.ts`), `applyLedGlows` |
| Bloom / veiling glare on fixtures and LEDs | `UnrealBloomPass` on the HDR buffer, threshold set in display terms |
| Ambient occlusion in crevices | GTAO per view (transparent polycarbonate excluded) |
| H.264 at about 4–6 Mbps, re-encoded by the platform | `tools/broadcast-capture.mjs`: live CBR encode (veryfast, zerolatency, 6 Mbps), then a VBR re-encode (medium, 4.5 Mbps). The in-page DCT emulation (`codec`) is for the live view; set `codec=0` when capturing with real encoding |
| Score bar, team cells, corner counters, lower third, gradient divider | `overlay.ts` (layout of the 2025 FIRST stream graphics; FIRST and game logos replaced by plain lettering) |
| Venue: gym / expo hall / arena, truss and field lights, crowd, drive teams, refs, FTA, volunteers, scoring table | `venue.ts`, `people.ts` (instanced, animated) |
| Real field | 2025: the welded-field CAD (`tools/prepare-field-cad-2025.mjs` → `public/models/field/2025-field.glb`, notice in `REEFSCAPE-FIELD-CAD-LICENSE.txt`), loaded only by the broadcast view (`broadcast/fieldCad.ts`) |
| Real AprilTags | Every season draws decodable tag36h11 tags (`field/tag36h11.ts`) at the welded poses |
| Real bumpers | `render/bumperCover.ts`: one cloth cover wrapped around filled corners. Team number printed in the team's own font, size and placement, with logo, seams and light wear, per 2025 R401–R412 |

The game's colliders and rules are untouched: the CAD replaces only what is drawn. Moving or rule-driven visuals stay
drawn by the engine: cages (`HangingElement`), staged ALGAE, cage lights, carpet, tape, tags. They carry
`userData.keepWithCad`; any new one a season adds needs that flag too, or the broadcast hides it. Floor tape
(`FieldBuilder.tape`) carries `userData.fieldTape`: the broadcast dulls it and leaves it out of ambient occlusion.

## Knobs (query parameters)

All settings are in `src/engine/broadcast/settings.ts` (parsed with limits; `broadcastQuery` writes the query string back out).
The ones that matter most for domain randomisation:

- Cameras: `camHeight`, `camBack`, `camSide` (m, main camera offset), `zoom`, `tilt`, `pan`, `shake`, `operator=locked|follow`, `split`, `layout=composite|wide`.
- Light: `venue=gym|expo|arena`, `exposure` (EV), `lightTemp`, `whiteBalance` (K), `tint`, `houseLights`, `haze`.
- Lens and sensor: `distortion`, `aberration`, `vignette`, `noise`, `sharpen`, `softness`, `glare`, `bloom`, `ao`, `shutter` (fraction of the frame interval), `blurSamples`.
- Stream: `width`, `height`, `fps`, `codec` (0–2), `overlay`, `event`, `match`.
- `randomize=<seed>` (page and capture script): draws venue, camera placement and zoom, lighting, lens, sensor and stream
  settings from a seed. `seed` alone picks the match (teams, robots, crowd).

## Labels (`labels.jsonl`, one object per frame)

- `frame`, `t` (s), `state`, `clock` (as shown), `score {blue, red}`.
- `robots[]`: `team`, `alliance`, `station`, `field {x, y, yaw}` (WPILib metres). `views[]` gives, per camera that sees it,
  `bbox` clipped to that view's region, `full` (unclipped), `inFrame` (fraction visible) and `center` (footprint centre
  at bumper height). The projection goes through the same lens distortion as the picture.
- `tags[]`: `id`, `view`, `corners` (the 8.125 in black square in OpenCV order: TL, TR, BR, BL) and `facing`.
  Occlusion is not tested. Checked against OpenCV's tag36h11 detector on captured H.264 video: mean corner error 0.3 px.
- `cameras[]`: `region` in the frame, `worldToCamera` (column-major, three.js camera convention), `position`, `zoom`,
  lens parameters and the pinhole `fx, fy, cx, cy` at the image centre. World coordinates are the engine's (y up, origin at
  the field centre); field = (x + L/2, W/2 − z, y).

## Limits

- People are simple instanced figures (enough for a crowd and crew at stream resolution; not detector-grade humans).
- The 2025 CAD processor and coral stations sit where the CAD puts them; the game's colliders for them come from the
  manual's approximate figures (constants.ts), so a robot can stop a few centimetres off a drawn wall.
- No crowd noise or audio track; no replays, cutaways or picture-in-picture.
- Capture speed on an RTX 3060: about 3 output frames per second with 8 blur samples × 3 views at 1080p.

## Capture speed

Measured on an RTX 3060 / i9-11900K, 1080p30, three views, 2025 gym, teleop (20 s captures, `tools/broadcast-capture.mjs`):
about 0.5x real time with full motion blur (was 0.09x), 0.76x with `shutter=0`. The render is limited by three.js
draw-call work on one CPU thread, not by the GPU or the resolution (720p is no faster).

What makes it that fast, and what to keep intact:

- `batching.ts`: the robots' plain parts are drawn through a few `BatchedMesh`es (simplified copies, 3 mm [EST]); the
  source meshes stay in the scene on a hidden layer. Textured, clear, skinned and shader-patched parts draw as before.
- Layered sub-frames (`pipeline.ts`): the static opaque scene (`staticRoots`: venue, field, dressing) is drawn once per
  output frame; each shutter sub-frame starts from its colour and depth and draws only what moves plus the clear
  static parts. Something inside a static root that moves keeps moving, but loses its motion blur.
- `blurStep`: sub-frames per frame follow the fastest robot or piece (one per `blurStep` output pixels, up to
  `blurSamples`). Shadow maps are drawn once per frame.
- Transport: frames are encoded to H.264 in the browser (WebCodecs, GPU encoder) as the live generation and re-encoded
  by ffmpeg while the capture runs. `--transport jpeg` is the old path. `CAPTURE_TIMING=1` prints where the time went.
- Two-sided clear materials use `forceSinglePass` (the two-pass default rebuilds shader parameters per mesh per render).
