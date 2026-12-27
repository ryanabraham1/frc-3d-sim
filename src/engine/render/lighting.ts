/** Visual preferences only; shared across every season. */
export type LightingPreset = 'arena' | 'studio' | 'dramatic';

export const LIGHTING = {
  arena: { sky: 0xe6edff, ground: 0x45423e, ambient: 0.95, key: 0xfff6ea, keyPower: 3.1, keyPosition: [-5, 18, 7], fill: 0xc4d6ff, fillPower: 0.7, reflections: 0.75, exposure: 1, background: 0x0b0e14 },
  studio: { sky: 0xeef4ff, ground: 0x5c554c, ambient: 1.15, key: 0xfff0dd, keyPower: 3.2, keyPosition: [-8, 14, 6], fill: 0xc4ddff, fillPower: 1.1, reflections: 0.7, exposure: 1, background: 0x131a26 },
  dramatic: { sky: 0xaac7ff, ground: 0x29202a, ambient: 0.35, key: 0xffd4a0, keyPower: 4.2, keyPosition: [-10, 10, 8], fill: 0x80b4ff, fillPower: 1.2, reflections: 0.4, exposure: 1, background: 0x070a12 },
} as const;

export function normalizeLighting(value: unknown): LightingPreset {
  return value === 'studio' || value === 'dramatic' ? value : 'arena';
}

export function normalizeBrightness(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0.7, Math.min(1.4, value)) : 1;
}
