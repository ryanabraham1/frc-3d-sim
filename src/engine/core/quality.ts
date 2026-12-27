/**
 * Device-based quality: a tier picked from what the device reports (cores, memory, GPU, touch), a player override, and
 * a governor that sheds work at runtime when the machine can't keep up. Heuristic thresholds are estimates [EST]; the
 * governor is what actually protects a slow device.
 */
export type QualityTier = 'low' | 'medium' | 'high';
export type QualityPref = 'auto' | QualityTier;

/** Which robots keep held FUEL as real Rapier bodies. Multiplayer uses visual piles on every tier. */
export type HopperPhysics = 'all' | 'player' | 'none';

export interface QualityProfile {
  tier: QualityTier;
  /** Highest render pixel ratio (the dynamic resolution works below it). */
  pixelRatioCap: number;
  /** Floor of the dynamic resolution. */
  minPixelRatio: number;
  shadows: boolean;
  /** Shadow map side (texels) over the whole field: 2048 is about 9 mm a texel. */
  shadowMapSize: number;
  /** Real-body hoppers when solo / when hosting a multiplayer match (remote drivers' hoppers are never simulated on the host). */
  hopperSolo: HopperPhysics;
  hopperHost: HopperPhysics;
  /** Real-body hoppers when single player runs in the simulation worker (off the page's thread, so it can afford more). */
  hopperWorker: HopperPhysics;
  /** Simulated balls per hopper before the lower layers are buried (see StowBay). */
  activeMax: number;
}

export const QUALITY: Record<QualityTier, QualityProfile> = {
  low: { tier: 'low', pixelRatioCap: 1, minPixelRatio: 0.6, shadows: false, shadowMapSize: 1024, hopperSolo: 'player', hopperHost: 'none', hopperWorker: 'player', activeMax: 14 },
  medium: { tier: 'medium', pixelRatioCap: 1.25, minPixelRatio: 0.7, shadows: true, shadowMapSize: 1024, hopperSolo: 'all', hopperHost: 'none', hopperWorker: 'all', activeMax: 20 },
  high: { tier: 'high', pixelRatioCap: 1.5, minPixelRatio: 0.75, shadows: true, shadowMapSize: 2048, hopperSolo: 'all', hopperHost: 'none', hopperWorker: 'all', activeMax: 26 },
};

/**
 * Online: held FUEL is drawn, not simulated, and all but the strongest devices give up shadows and some resolution to
 * leave headroom for input, prediction and snapshots. (A strong one that struggles anyway sheds them: QualityGovernor.)
 */
export function multiplayerQuality(profile: QualityProfile): QualityProfile {
  if (profile.tier === 'high') return { ...profile, hopperHost: 'none' };
  return { ...profile, shadows: false, pixelRatioCap: Math.min(profile.pixelRatioCap, 1.25), hopperHost: 'none' };
}

export interface DeviceInfo {
  cores?: number;
  /** navigator.deviceMemory (GB, Chromium only, capped at 8 by the browser). */
  memoryGb?: number;
  touch?: boolean;
  /** UNMASKED_RENDERER_WEBGL, if the browser exposes it. */
  gpu?: string;
  screenPixels?: number;
}

const SOFTWARE_GPU = /swiftshader|llvmpipe|software|microsoft basic|softpipe/i;
const WEAK_GPU = /mali-[gt]?[1-6]\d\d|adreno \(?tm\)? ?[1-5]\d\d|powervr|videocore|intel\(r\) (hd|uhd|iris\(r\) plus) graphics ?\d*$|intel.*(hd graphics|uhd graphics) ?\d*/i;

/** Pure classification of a device, so it can be tested. */
export function classifyDevice(d: DeviceInfo): QualityTier {
  if (d.gpu && SOFTWARE_GPU.test(d.gpu)) return 'low';
  const cores = d.cores ?? 4;
  const mem = d.memoryGb ?? (cores >= 8 ? 8 : 4);
  let tier: QualityTier = cores >= 8 && mem >= 8 ? 'high' : cores >= 4 && mem >= 4 ? 'medium' : 'low';
  if (cores >= 6 && mem >= 4 && !d.touch) tier = 'high';
  // Phones and tablets run hot and throttle: never above medium.
  if (d.touch && tier === 'high') tier = 'medium';
  if (d.gpu && WEAK_GPU.test(d.gpu)) tier = tier === 'high' ? 'medium' : 'low';
  if (d.screenPixels && d.screenPixels > 3840 * 2160 * 0.9 && tier === 'high') tier = 'medium'; // 4K+ fills slowly
  return tier;
}

const STORAGE_KEY = 'frc-quality';
let detected: QualityTier | null = null;

function gpuName(): string | undefined {
  try {
    const gl = document.createElement('canvas').getContext('webgl') as WebGLRenderingContext | null;
    if (!gl) return undefined;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : undefined;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return undefined;
  }
}

export function detectDevice(): DeviceInfo {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number });
  return {
    cores: nav?.hardwareConcurrency,
    memoryGb: nav?.deviceMemory,
    touch: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    gpu: gpuName(),
    screenPixels: typeof screen === 'undefined' ? undefined : screen.width * screen.height * (window.devicePixelRatio || 1) ** 2,
  };
}

export function detectTier(): QualityTier {
  return (detected ??= classifyDevice(detectDevice()));
}

/** The player's choice: `?quality=` wins over the saved menu setting. */
export function qualityPref(): QualityPref {
  const valid = (v: string | null): v is QualityPref => v === 'auto' || v === 'low' || v === 'medium' || v === 'high';
  try {
    const q = new URLSearchParams(location.search).get('quality');
    if (valid(q)) return q;
    const s = localStorage.getItem(STORAGE_KEY);
    if (valid(s)) return s;
  } catch { /* storage blocked */ }
  return 'auto';
}

export function setQualityPref(pref: QualityPref): void {
  try { localStorage.setItem(STORAGE_KEY, pref); } catch { /* storage blocked */ }
}

export function resolveTier(pref: QualityPref = qualityPref()): QualityTier {
  return pref === 'auto' ? detectTier() : pref;
}

/**
 * Runtime shedding. Feed it the host's sim load (fraction of wall time spent simulating) and the frame rate; it reports
 * when to drop a level of work. One-way within a match: a machine that struggled once will again, and flip-flopping
 * between representations is what players see as glitches.
 */
export class QualityGovernor {
  /** `hotLoad`: share of the time spent simulating that counts as overloaded. The page also has to draw; the simulation
   *  worker has a thread to itself, so it only gives work up when it is about to fall behind real time. */
  constructor(private readonly hotLoad = 0.6) {}
  private simHot = 0;
  private fpsLow = 0;
  private cooldown = 0;

  /** Call every ~0.5 s. `fps` is the real frame rate (0 = unknown). Returns what to shed now, if anything. */
  update(simLoad: number, fps: number, dtSec = 0.5): 'hopper' | 'shadows' | null {
    this.cooldown = Math.max(0, this.cooldown - dtSec);
    this.simHot = simLoad > this.hotLoad ? this.simHot + dtSec : Math.max(0, this.simHot - dtSec);
    this.fpsLow = fps > 0 && fps < 40 ? this.fpsLow + dtSec : Math.max(0, this.fpsLow - dtSec);
    if (this.cooldown > 0) return null;
    if (this.simHot >= 2) {
      this.simHot = 0;
      this.cooldown = 3;
      return 'hopper';
    }
    if (this.fpsLow >= 6) {
      this.fpsLow = 0;
      this.cooldown = 3;
      return 'shadows';
    }
    return null;
  }
}
