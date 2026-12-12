/**
 * Broadcast studio page: an all-AI match rendered as an FRC event stream (venue, crowd, field crew, broadcast cameras,
 * camera/lens/codec look, score graphics), with controls for the camera placement, zoom, lighting and sensor, and
 * ground-truth labels for every frame.
 *
 *   npm run dev  →  http://localhost:5173/tools/broadcast-studio.html?season=2025-reefscape&venue=gym
 *
 * `?capture=1` hands the clock to `tools/broadcast-capture.mjs` (frame-exact offline capture with real motion blur and
 * real H.264 encoding). Every setting is a query parameter (see src/engine/broadcast/settings.ts); H hides the panel.
 */
import { loadRapier } from '../src/engine/physics/world';
import { Game, localSetup } from '../src/engine/core/game';
import { getSeason } from '../src/seasons';
import { prepareCadModels } from '../src/engine/robot/cadModels';
import { cloneConfig } from '../src/engine/robot/config';
import type { GameSettings } from '../src/engine/core/season';
import { BroadcastStudio, type FrameRecord } from '../src/engine/broadcast/studio';
import {
  broadcastQuery, LAYOUT_LABELS, parseBroadcastSettings, randomizeBroadcast, seeded, VENUE_LABELS, withVenue,
  type BroadcastSettings,
} from '../src/engine/broadcast/settings';

const query = location.search;
const capture = new URLSearchParams(query).has('capture');
let settings = parseBroadcastSettings(query);
// `?randomize=N`: domain-randomise the look (venue, camera, lighting, lens, sensor, stream) from seed N.
const randomizeSeed = new URLSearchParams(query).get('randomize');
if (randomizeSeed !== null && Number.isFinite(Number(randomizeSeed))) settings = randomizeBroadcast(settings, Number(randomizeSeed));
const status = document.getElementById('status')!;
const stage = document.getElementById('stage')!;
if (capture) document.body.classList.add('clean');

/** Plausible team numbers for the generic robots (real events: mostly 1–10000, skewed to the last decade's teams). */
function teamNumbers(seed: number): number[] {
  const r = seeded(seed * 31 + 5);
  return Array.from({ length: 6 }, () => {
    const u = r();
    return u < 0.15 ? 1 + Math.floor(r() * 2000) : u < 0.45 ? 2000 + Math.floor(r() * 4000) : 6000 + Math.floor(r() * 4600);
  });
}

function gameSettings(s: BroadcastSettings): GameSettings {
  const season = getSeason(s.seasonId);
  return {
    seasonId: season.id,
    alliance: 'blue',
    station: 1,
    robot: cloneConfig(season.robotDefaults),
    autoRoutine: season.autoRoutines[0]?.id ?? 'none',
    manualAuto: false,
    camera: 'overhead',
    autoHumanPlayer: true,
    autoIntake: true,
    seed: s.seed,
    shadows: true,
    lighting: 'arena',
    brightness: 1,
    aiOpponents: true,
    aiDifficulty: s.skill,
    aiAlly: { skill: s.skill },
    aiOpponent: { skill: s.skill },
    aiRadio: 'off',
    spectate: true,
    inPage: true,
    customVenue: true,
    botTeamNumbers: teamNumbers(s.seed),
  };
}

const R = await loadRapier();
const season = getSeason(settings.seasonId);
status.textContent = 'Loading field…';
await (season.prepareAssets?.() ?? Promise.resolve()).catch(() => undefined);
const gs = gameSettings(settings);
status.textContent = 'Loading robots…';
await prepareCadModels(localSetup(gs, season).robots.map((r) => r.config.model), { timeoutMs: 60_000 });
const game = new Game(stage, R, season, gs, { onExit: () => {}, onRestart: () => location.reload() });
const studio = new BroadcastStudio(game, settings);
await studio.attachFieldCad();
game.start();

// ───────────── panel ─────────────

type Field =
  | { k: keyof BroadcastSettings; label: string; kind: 'range'; min: number; max: number; step: number; reload?: boolean }
  | { k: keyof BroadcastSettings; label: string; kind: 'select'; options: Record<string, string>; reload?: boolean }
  | { k: keyof BroadcastSettings; label: string; kind: 'check' }
  | { k: keyof BroadcastSettings; label: string; kind: 'text' };

const SECTIONS: [string, Field[]][] = [
  ['Event', [
    { k: 'seasonId', label: 'Season', kind: 'select', options: { '2025-reefscape': '2025 REEFSCAPE', '2026-rebuilt': '2026 REBUILT' }, reload: true },
    { k: 'venue', label: 'Venue', kind: 'select', options: VENUE_LABELS },
    { k: 'skill', label: 'Robot play', kind: 'select', options: { normal: 'Normal', hard: 'Hard', einstein: 'Einstein' }, reload: true },
    { k: 'eventName', label: 'Event name', kind: 'text' },
    { k: 'matchName', label: 'Match', kind: 'text' },
    { k: 'overlay', label: 'Score graphics', kind: 'check' },
  ]],
  ['Cameras', [
    { k: 'layout', label: 'Layout', kind: 'select', options: LAYOUT_LABELS },
    { k: 'split', label: 'Top/bottom split', kind: 'range', min: 0.45, max: 0.8, step: 0.01 },
    { k: 'operator', label: 'Main operator', kind: 'select', options: { locked: 'Locked off', follow: 'Follows play' } },
    { k: 'camHeight', label: 'Height ±m', kind: 'range', min: -2, max: 4, step: 0.1 },
    { k: 'camBack', label: 'Distance ±m', kind: 'range', min: -3, max: 6, step: 0.1 },
    { k: 'camSide', label: 'Side ±m', kind: 'range', min: -4, max: 4, step: 0.1 },
    { k: 'zoom', label: 'Zoom', kind: 'range', min: 0.7, max: 2, step: 0.01 },
    { k: 'tilt', label: 'Tilt °', kind: 'range', min: -8, max: 8, step: 0.1 },
    { k: 'pan', label: 'Pan °', kind: 'range', min: -10, max: 10, step: 0.1 },
    { k: 'shake', label: 'Tripod shake', kind: 'range', min: 0, max: 3, step: 0.05 },
  ]],
  ['Lighting', [
    { k: 'exposure', label: 'Exposure stops', kind: 'range', min: -2, max: 2, step: 0.05 },
    { k: 'lightTemp', label: 'Light K', kind: 'range', min: 2800, max: 7500, step: 50 },
    { k: 'whiteBalance', label: 'Camera WB K', kind: 'range', min: 2800, max: 7500, step: 50 },
    { k: 'tint', label: 'Tint G/M', kind: 'range', min: -1, max: 1, step: 0.01 },
    { k: 'houseLights', label: 'House lights', kind: 'range', min: 0, max: 1, step: 0.01 },
    { k: 'haze', label: 'Haze', kind: 'range', min: 0, max: 1, step: 0.01 },
  ]],
  ['Lens + sensor', [
    { k: 'distortion', label: 'Distortion', kind: 'range', min: 0, max: 3, step: 0.05 },
    { k: 'aberration', label: 'Chromatic ab.', kind: 'range', min: 0, max: 4, step: 0.05 },
    { k: 'vignette', label: 'Vignette', kind: 'range', min: 0, max: 3, step: 0.05 },
    { k: 'noise', label: 'Noise / gain', kind: 'range', min: 0, max: 5, step: 0.05 },
    { k: 'sharpen', label: 'Detail', kind: 'range', min: 0, max: 4, step: 0.05 },
    { k: 'softness', label: 'Softness', kind: 'range', min: 0, max: 3, step: 0.05 },
    { k: 'glare', label: 'Veiling glare', kind: 'range', min: 0, max: 4, step: 0.05 },
    { k: 'shutter', label: 'Shutter (frac)', kind: 'range', min: 0, max: 1, step: 0.05 },
    { k: 'blurSamples', label: 'Blur samples', kind: 'range', min: 1, max: 32, step: 1 },
    { k: 'bloom', label: 'Bloom', kind: 'range', min: 0, max: 4, step: 0.05 },
    { k: 'ao', label: 'Ambient occlusion', kind: 'check' },
  ]],
  ['Stream', [
    { k: 'codec', label: 'Compression', kind: 'range', min: 0, max: 2, step: 0.05 },
  ]],
];

const panel = document.getElementById('panel')!;

function apply(next: BroadcastSettings, reload: boolean): void {
  history.replaceState(null, '', `?${broadcastQuery(next)}`);
  if (reload) {
    location.reload();
    return;
  }
  settings = next;
  studio.update(next);
  renderPanel();
}

function renderPanel(): void {
  panel.innerHTML = '<h1>Broadcast studio</h1>';
  for (const [title, fields] of SECTIONS) {
    const h = document.createElement('h2');
    h.textContent = title;
    panel.appendChild(h);
    for (const f of fields) {
      const label = document.createElement('label');
      const name = document.createElement('span');
      name.textContent = f.label;
      label.appendChild(name);
      const value = settings[f.k];
      if (f.kind === 'range') {
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(f.min); input.max = String(f.max); input.step = String(f.step); input.value = String(value);
        const out = document.createElement('output');
        out.textContent = String(value);
        input.oninput = () => { out.textContent = input.value; };
        input.onchange = () => apply({ ...settings, [f.k]: Number(input.value) }, !!f.reload);
        label.append(input, out);
      } else if (f.kind === 'select') {
        const sel = document.createElement('select');
        for (const [v, l] of Object.entries(f.options)) sel.add(new Option(l, v, false, v === value));
        sel.onchange = () => apply(f.k === 'venue' ? withVenue(settings, sel.value as BroadcastSettings['venue']) : { ...settings, [f.k]: sel.value }, !!f.reload);
        label.append(sel, document.createElement('span'));
      } else if (f.kind === 'check') {
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = !!value;
        box.onchange = () => apply({ ...settings, [f.k]: box.checked }, false);
        label.append(box, document.createElement('span'));
      } else {
        const t = document.createElement('input');
        t.type = 'text';
        t.value = String(value);
        t.onchange = () => apply({ ...settings, [f.k]: t.value }, false);
        label.append(t, document.createElement('span'));
      }
      panel.appendChild(label);
    }
  }
  const liveLabel = document.createElement('label');
  liveLabel.innerHTML = '<span>Live blur sub-frames</span>';
  const live = document.createElement('input');
  live.type = 'range'; live.min = '1'; live.max = '6'; live.step = '1'; live.value = String(studio.liveSamples);
  const liveOut = document.createElement('output');
  liveOut.textContent = live.value;
  live.oninput = () => { studio.liveSamples = Number(live.value); liveOut.textContent = live.value; };
  liveLabel.append(live, liveOut);
  panel.appendChild(liveLabel);

  const row = document.createElement('div');
  row.className = 'row';
  const button = (text: string, fn: () => void, cls = '') => { const b = document.createElement('button'); b.textContent = text; b.className = cls; b.onclick = fn; row.appendChild(b); return b; };
  button('New match', () => apply({ ...settings, seed: settings.seed + 1 }, true));
  button('Randomize look', () => apply(randomizeBroadcast(settings, Math.floor(Math.random() * 1e6)), false));
  button('Snapshot', () => snapshot());
  button(recorder ? 'Stop recording' : 'Record', () => toggleRecord(), 'rec');
  button('Hide (H)', () => document.body.classList.add('clean'));
  panel.appendChild(row);
  const help = document.createElement('small');
  help.innerHTML = 'Live view renders fewer motion-blur sub-frames; <b>tools/broadcast-capture.mjs</b> renders frame-exact video with full shutter blur, real H.264 and per-frame labels.';
  panel.appendChild(help);
}

// ───────────── recording / snapshots ─────────────

let recorder: MediaRecorder | null = null;
let recordStart = 0;
const recordedLabels: (FrameRecord & { ms: number })[] = [];

function download(name: string, blob: Blob): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function snapshot(): void {
  game.renderer.renderer.domElement.toBlob((b) => b && download(`broadcast-${Date.now()}.png`, b), 'image/png');
}

function toggleRecord(): void {
  if (recorder) {
    recorder.stop();
    return;
  }
  const stream = game.renderer.renderer.domElement.captureStream(settings.fps);
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  recordedLabels.length = 0;
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    const stamp = Date.now();
    download(`broadcast-${stamp}.webm`, new Blob(chunks, { type: 'video/webm' }));
    download(`broadcast-${stamp}.labels.jsonl`, new Blob([JSON.stringify({ settings, query: broadcastQuery(settings) }) + '\n' + recordedLabels.map((l) => JSON.stringify(l)).join('\n')], { type: 'application/x-ndjson' }));
    recorder = null;
    renderPanel();
  };
  rec.start(1000);
  recorder = rec;
  recordStart = performance.now();
  renderPanel();
}

addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('clean');
});
document.getElementById('toggle')!.onclick = () => document.body.classList.remove('clean');

if (!capture) renderPanel();
await game.ready;
// Capture: the match never runs on the wall clock, so every page given the same query plays the identical match
// (tools/broadcast-capture.mjs renders one match on several pages at once).
if (capture) studio.beginCapture(1000);

// Status line + per-frame labels while recording.
let frames = 0, lastFps = performance.now();
const hook = game.viewHook!;
game.viewHook = {
  frame: (dt) => {
    hook.frame(dt);
    frames++;
    if (recorder) recordedLabels.push({ ...studio.record(), ms: Math.round(performance.now() - recordStart) });
    const now = performance.now();
    if (now - lastFps > 500) {
      const o = studio.overlayData();
      status.textContent = `${(frames * 1000 / (now - lastFps)).toFixed(0)} fps · ${game.matchState} · ${o.time} · blue ${o.blue.score} – red ${o.red.score}${recorder ? ' · ● REC' : ''}`;
      frames = 0;
      lastFps = now;
    }
  },
};

let encoder: VideoEncoder | null = null;
let encoded: Uint8Array[] = [];
let encodedFrames = 0;
let encodeError: string | null = null;
/** Where capture time goes (ms totals), for `CAPTURE_TIMING=1 node tools/broadcast-capture.mjs`. */
const grabTiming = { render: 0, encode: 0, wait: 0, frames: 0 };
/** The bitstream collected since the last call, as base64. */
function takeEncoded(): string {
  let out = '';
  const total = encoded.reduce((n, c) => n + c.length, 0);
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of encoded) { all.set(c, at); at += c.length; }
  encoded = [];
  for (let i = 0; i < all.length; i += 0x8000) out += String.fromCharCode(...all.subarray(i, i + 0x8000));
  return btoa(out);
}

/** Capture API for tools/broadcast-capture.mjs. */
(window as unknown as Record<string, unknown>).__broadcast = {
  settings: () => settings,
  /** Debug handle for probes. */
  game,
  studio,
  query: () => broadcastQuery(settings),
  state: () => ({ state: game.matchState, clock: studio.overlayData().time, started: game.clock.started, finished: game.clock.finished }),
  begin: () => { studio.beginCapture(1000); return true; },
  skip: (ms: number) => { studio.skip(ms); return game.matchState; },
  /** Advance `n` frames without drawing, exactly as capturing them would (see `BroadcastStudio.skipFrames`). */
  skipFrames: (n: number) => { studio.skipFrames(n); return game.matchState; },
  frame: () => studio.captureFrame(),
  /**
   * Render the next frame and read it back in the same task. A WebGL canvas without preserveDrawingBuffer is cleared
   * once the browser composites it, so a read in a later call returns a blank (transparent) image.
   */
  grab: (mime = 'image/jpeg', quality = 0.95) => {
    const record = studio.captureFrame();
    return { record, data: game.renderer.renderer.domElement.toDataURL(mime, quality) };
  },
  /**
   * Fast transport: encode the frames to H.264 in the browser (WebCodecs, the GPU's encoder where there is one) and
   * hand back the bitstream, instead of reading every frame off the canvas as a JPEG. Resolves false when the browser
   * cannot encode H.264; use `grab` then.
   */
  encoderStart: async (bitrate: number, constant: boolean) => {
    if (typeof VideoEncoder === 'undefined') return false;
    const base: VideoEncoderConfig = {
      codec: 'avc1.640033', width: settings.width, height: settings.height, bitrate, framerate: settings.fps,
      bitrateMode: constant ? 'constant' : 'variable', latencyMode: 'realtime', avc: { format: 'annexb' },
    };
    let config: VideoEncoderConfig | null = null;
    for (const hardwareAcceleration of ['prefer-hardware', 'prefer-software'] as const) {
      const c = { ...base, hardwareAcceleration };
      if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; }
    }
    if (!config) return false;
    encoded = [];
    encodeError = null;
    encoder = new VideoEncoder({
      output: (chunk) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        encoded.push(bytes);
      },
      error: (e) => { encodeError = e.message; },
    });
    encoder.configure(config);
    encodedFrames = 0;
    return config.hardwareAcceleration;
  },
  /** Render and encode the next `n` frames; returns their labels and the bitstream produced so far (base64 Annex B). */
  grabEncoded: async (n: number) => {
    if (!encoder) throw new Error('encoderStart first');
    const records: FrameRecord[] = [];
    const canvas = game.renderer.renderer.domElement;
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      records.push(studio.captureFrame());
      const t1 = performance.now();
      // The frame is taken in the task that drew it (the drawing buffer is cleared once the browser composites).
      const frame = new VideoFrame(canvas, { timestamp: Math.round((encodedFrames * 1e6) / settings.fps) });
      encoder.encode(frame, { keyFrame: encodedFrames % (2 * settings.fps) === 0 });
      frame.close();
      encodedFrames++;
      // Let the encoder drain when it falls behind (its output arrives between tasks).
      const t2 = performance.now();
      if (encoder.encodeQueueSize > 4) await new Promise((res) => setTimeout(res, 0));
      grabTiming.render += t1 - t0;
      grabTiming.encode += t2 - t1;
      grabTiming.wait += performance.now() - t2;
      grabTiming.frames++;
    }
    await new Promise((res) => setTimeout(res, 0));
    if (encodeError) throw new Error(`H.264 encoder: ${encodeError}`);
    return { records, data: takeEncoded() };
  },
  timing: () => grabTiming,
  encoderEnd: async () => {
    if (!encoder) return '';
    await encoder.flush();
    encoder.close();
    encoder = null;
    return takeEncoded();
  },
};
status.textContent = capture ? 'capture ready' : 'running';
(window as unknown as Record<string, unknown>).__broadcastReady = true;
