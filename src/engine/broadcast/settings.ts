/**
 * Broadcast studio settings: what the venue, cameras, lighting, sensor and stream look like. Everything a capture can
 * vary is here, so a run is reproducible from its settings (they are written next to every capture).
 *
 * Reference footage (FIRST's own event streams, 2025 REEFSCAPE): 1920×1080 at 29.97 or 60 fps, ~4–4.7 Mbps after
 * YouTube's re-encode (H.264 / VP9 / AV1). The standard FIRST layout is a three-camera composite: an elevated wide shot
 * from behind the scoring table across the whole field on top, and two end cameras (one above each alliance wall)
 * side by side below it, with the score bar across the top. Camera numbers below are fitted to those frames [EST].
 */

export type VenueKind = 'gym' | 'expo' | 'arena';
export type LayoutKind = 'composite' | 'wide';
export type OperatorKind = 'locked' | 'follow';

export interface BroadcastSettings {
  seasonId: string;
  seed: number;
  venue: VenueKind;
  layout: LayoutKind;
  /** Composite: fraction of the frame height given to the main (top) camera. Events vary: 0.59 – 0.68. */
  split: number;
  width: number;
  height: number;
  fps: number;

  /** Main camera offsets from the preset (m): + up, + farther back from the field, + toward the red end. */
  camHeight: number;
  camBack: number;
  camSide: number;
  /** Focal length multiplier (1 = preset; 1.2 = 20% tighter). */
  zoom: number;
  /** Extra tilt (deg, + looks down) and pan (deg, + toward red). */
  tilt: number;
  pan: number;
  /** Tripod micro-shake (0 = locked off, 1 = crowd stomping on the riser). */
  shake: number;
  /** Main camera operator: locked off (FIRST's usual wide) or slow pans after the action. */
  operator: OperatorKind;

  /** Exposure in stops relative to the venue's metered exposure. */
  exposure: number;
  /** Venue light colour temperature (K) and the camera's white balance setting (K): a mismatch tints the picture. */
  lightTemp: number;
  whiteBalance: number;
  /** Green (−) / magenta (+) tint, e.g. fluorescent or mixed LED fixtures. */
  tint: number;
  /** House lights over the stands (0 = dark arena, 1 = gym fully lit). */
  houseLights: number;

  /** Barrel distortion (1 = fitted to FIRST's wide lenses). */
  distortion: number;
  /** Lateral chromatic aberration (1 = typical broadcast zoom lens at the wide end). */
  aberration: number;
  vignette: number;
  /** Sensor noise (1 = typical 1080p camera at +6 dB gain in an event venue). */
  noise: number;
  /** Camera detail / sharpening (1 = typical broadcast "detail" setting, visible halos on tape lines). */
  sharpen: number;
  /** Optical softness in front of the detail circuit (1 = a 1080p stream camera scaled into its window; 0 = pixel sharp). */
  softness: number;
  /** Veiling glare: stray light that lifts the blacks (1 = typical; the small field cameras get four times the main's). */
  glare: number;
  /** Shutter as a fraction of the frame interval (0.5 = 180° shutter, e.g. 1/60 s at 30 fps; 0 = no motion blur). */
  shutter: number;
  /** Most motion-blur sub-frames rendered per output frame (capture; the live preview caps this lower). */
  blurSamples: number;
  /**
   * Capture renders only as many sub-frames as the motion needs: one per `blurStep` output pixels the fastest robot or
   * piece crosses during the shutter, per view, up to `blurSamples` (0 = always render `blurSamples`).
   */
  blurStep: number;
  /**
   * How capture makes motion blur. `vector`: one render per frame, moving parts smeared along their screen velocity
   * (fast). `accumulate`: the match re-simulated and re-rendered at up to `blurSamples` instants of the shutter (the
   * reference: exact for spins, shadows and camera moves). The live preview always accumulates.
   */
  blur: 'vector' | 'accumulate';
  bloom: number;
  ao: boolean;
  /** Atmospheric haze (stage haze, dust): lowers contrast with distance. */
  haze: number;

  /** In-browser codec emulation (0 = off, 1 = 1080p YouTube at ~4.5 Mbps, 2 = starved 720p stream). */
  codec: number;
  /** Score bar, counters and lower third. */
  overlay: boolean;
  eventName: string;
  matchName: string;
  /** AI skill for all six robots. */
  skill: 'normal' | 'hard' | 'einstein';
}

export const VENUE_LABELS: Record<VenueKind, string> = {
  gym: 'High-school gym (district)',
  expo: 'Convention hall (regional)',
  arena: 'Arena (Championship)',
};

export const LAYOUT_LABELS: Record<LayoutKind, string> = {
  composite: 'FIRST 3-camera composite',
  wide: 'Single wide camera',
};

/** Per-venue defaults: light colour, house lights, haze, how hard the camera works (gain → noise). */
export const VENUE_DEFAULTS: Record<VenueKind, Partial<BroadcastSettings>> = {
  gym: { lightTemp: 5000, whiteBalance: 4750, tint: -0.03, houseLights: 1, haze: 0.08, noise: 1.1, exposure: 0, eventName: 'District Event', split: 0.6 },
  expo: { lightTemp: 5000, whiteBalance: 5000, tint: 0.02, houseLights: 0.45, haze: 0.18, noise: 1, exposure: 0.15, eventName: 'Regional', split: 0.62 },
  arena: { lightTemp: 5600, whiteBalance: 5400, tint: 0.04, houseLights: 0.12, haze: 0.35, noise: 0.9, exposure: 0.2, eventName: 'FIRST Championship', split: 0.67 },
};

export function defaultBroadcastSettings(seasonId = '2025-reefscape'): BroadcastSettings {
  return {
    seasonId,
    seed: 1,
    venue: 'gym',
    layout: 'composite',
    split: 0.6,
    width: 1920,
    height: 1080,
    fps: 30,
    camHeight: 0,
    camBack: 0,
    camSide: 0,
    zoom: 1,
    tilt: 0,
    pan: 0,
    shake: 0.25,
    operator: 'locked',
    exposure: 0,
    lightTemp: 5000,
    whiteBalance: 4750,
    tint: -0.03,
    houseLights: 1,
    distortion: 1,
    aberration: 1,
    vignette: 1,
    noise: 1,
    sharpen: 1,
    softness: 1,
    glare: 1,
    shutter: 0.5,
    blurSamples: 8,
    blurStep: 3.5,
    blur: 'vector',
    bloom: 1,
    ao: true,
    haze: 0.1,
    codec: 1,
    overlay: true,
    eventName: 'District Event',
    matchName: 'Qualification 12 of 64',
    skill: 'einstein',
  };
}

/** Switch venue and take its lighting / camera-gain defaults. */
export function withVenue(s: BroadcastSettings, venue: VenueKind): BroadcastSettings {
  return { ...s, venue, ...VENUE_DEFAULTS[venue] };
}

const NUMBER_KEYS = ['seed', 'split', 'width', 'height', 'fps', 'camHeight', 'camBack', 'camSide', 'zoom', 'tilt', 'pan', 'shake', 'exposure', 'lightTemp', 'whiteBalance', 'tint', 'houseLights', 'distortion', 'aberration', 'vignette', 'noise', 'sharpen', 'softness', 'glare', 'shutter', 'blurSamples', 'blurStep', 'bloom', 'haze', 'codec'] as const;

const LIMITS: Partial<Record<(typeof NUMBER_KEYS)[number], [number, number]>> = {
  split: [0.45, 0.8], width: [320, 3840], height: [180, 2160], fps: [10, 60], zoom: [0.5, 3], shake: [0, 3], exposure: [-3, 3],
  lightTemp: [2500, 9000], whiteBalance: [2500, 9000], tint: [-1, 1], houseLights: [0, 1], distortion: [0, 3], aberration: [0, 4],
  vignette: [0, 3], noise: [0, 5], sharpen: [0, 4], softness: [0, 3], glare: [0, 4], shutter: [0, 1], blurSamples: [1, 32], blurStep: [0, 16], bloom: [0, 4], haze: [0, 1], codec: [0, 2],
};

/** Settings from a query string (`?venue=arena&zoom=1.2&…`), on top of the defaults. Unknown or bad values are ignored. */
export function parseBroadcastSettings(query: string, base = defaultBroadcastSettings()): BroadcastSettings {
  const q = new URLSearchParams(query);
  let s = { ...base };
  const venue = q.get('venue');
  if (venue === 'gym' || venue === 'expo' || venue === 'arena') s = withVenue(s, venue);
  const season = q.get('season');
  if (season) s.seasonId = season;
  const layout = q.get('layout');
  if (layout === 'composite' || layout === 'wide') s.layout = layout;
  const op = q.get('operator');
  if (op === 'locked' || op === 'follow') s.operator = op;
  const skill = q.get('skill');
  if (skill === 'normal' || skill === 'hard' || skill === 'einstein') s.skill = skill;
  const blur = q.get('blur');
  if (blur === 'vector' || blur === 'accumulate') s.blur = blur;
  for (const k of NUMBER_KEYS) {
    const raw = q.get(k);
    if (raw === null || raw.trim() === '') continue;
    const v = Number(raw);
    if (!Number.isFinite(v)) continue;
    const lim = LIMITS[k];
    s[k] = lim ? Math.min(lim[1], Math.max(lim[0], v)) : v;
  }
  if (q.has('ao')) s.ao = q.get('ao') !== '0';
  if (q.has('overlay')) s.overlay = q.get('overlay') !== '0';
  if (q.get('event')) s.eventName = q.get('event')!;
  if (q.get('match')) s.matchName = q.get('match')!;
  s.width = Math.round(s.width / 2) * 2;
  s.height = Math.round(s.height / 2) * 2;
  s.blurSamples = Math.round(s.blurSamples);
  return s;
}

/** The query string that reproduces `s` (only what differs from the defaults). */
export function broadcastQuery(s: BroadcastSettings): string {
  const d = withVenue(defaultBroadcastSettings(s.seasonId), s.venue);
  const q = new URLSearchParams();
  q.set('season', s.seasonId);
  q.set('venue', s.venue);
  for (const [k, v] of Object.entries(s) as [keyof BroadcastSettings, unknown][]) {
    if (k === 'seasonId' || k === 'venue' || v === d[k]) continue;
    const key = k === 'eventName' ? 'event' : k === 'matchName' ? 'match' : k;
    q.set(key, typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
  }
  return q.toString();
}

/** Small seeded PRNG (mulberry32) for repeatable randomisation. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Domain randomisation for a capture: venue, camera placement, zoom, lighting and sensor all drawn around what real
 * event streams show, so a scanner tuned on the captures sees the spread it will meet at events.
 */
export function randomizeBroadcast(base: BroadcastSettings, seed: number): BroadcastSettings {
  const r = seeded(seed * 7919 + 13);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const between = (lo: number, hi: number) => lo + (hi - lo) * r();
  const venue = pick(['gym', 'gym', 'expo', 'arena'] as const);
  const s = withVenue({ ...base, seed }, venue);
  const temp = s.lightTemp + between(-500, 500);
  return {
    ...s,
    layout: r() < 0.8 ? 'composite' : 'wide',
    split: s.split + between(-0.04, 0.04),
    camHeight: between(-0.8, 1.2),
    camBack: between(-1.5, 2),
    camSide: between(-0.8, 0.8),
    zoom: between(0.9, 1.15),
    tilt: between(-2, 2),
    pan: between(-1.5, 1.5),
    shake: between(0, 0.6),
    operator: r() < 0.8 ? 'locked' : 'follow',
    exposure: between(-0.5, 0.4),
    lightTemp: temp,
    whiteBalance: temp + between(-700, 500),
    tint: s.tint + between(-0.1, 0.1),
    distortion: between(0.6, 1.4),
    aberration: between(0.5, 1.5),
    vignette: between(0.5, 1.5),
    noise: s.noise * between(0.6, 1.8),
    sharpen: between(0.5, 1.6),
    softness: between(0.7, 1.5),
    glare: between(0.5, 1.8),
    shutter: pick([0.5, 0.5, 0.25, 0.75]),
    bloom: between(0.6, 1.4),
    haze: s.haze * between(0.5, 1.5),
  };
}

/** Black-body colour (linear RGB, max channel 1) of a light at `kelvin`: Tanner Helland's fit, linearised. */
export function kelvinToRgb(kelvin: number): [number, number, number] {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const lin = (v: number) => Math.pow(Math.min(255, Math.max(0, v)) / 255, 2.2);
  const out: [number, number, number] = [lin(r), lin(g), lin(b)];
  const m = Math.max(...out);
  return [out[0] / m, out[1] / m, out[2] / m];
}

/** Camera white-balance gains: light at `lightK` filmed with WB set to `wbK` (luminance kept), plus a tint. */
export function whiteBalanceGains(lightK: number, wbK: number, tint = 0): [number, number, number] {
  const light = kelvinToRgb(lightK);
  const ref = kelvinToRgb(wbK);
  const g = [light[0] / ref[0], light[1] / ref[1], light[2] / ref[2]];
  g[1] *= 1 - tint * 0.12;
  const lum = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
  return [g[0] / lum, g[1] / lum, g[2] / lum];
}
