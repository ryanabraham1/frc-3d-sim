import { describe, expect, it } from 'vitest';
import { TAG36H11, tag36h11Cell } from '../src/engine/field/tag36h11';

describe('tag36h11 table', () => {
  it('has 64 distinct 36-bit codes', () => {
    expect(TAG36H11.length).toBe(64);
    expect(new Set(TAG36H11).size).toBe(64);
    for (const c of TAG36H11) expect(c).toBeLessThan(2 ** 36);
  });
  it('codes are at least 11 bits apart (the family\'s minimum Hamming distance)', () => {
    const pop = (x: number) => { let n = 0; for (let b = 0; b < 36; b++) n += Math.floor(x / 2 ** b) % 2; return n; };
    for (let i = 0; i < 64; i++) for (let j = i + 1; j < 64; j++) {
      // XOR of 36-bit numbers without 32-bit truncation.
      const hi = (Math.floor(TAG36H11[i] / 2 ** 18) ^ Math.floor(TAG36H11[j] / 2 ** 18));
      const lo = ((TAG36H11[i] % 2 ** 18) ^ (TAG36H11[j] % 2 ** 18));
      expect(pop(hi) + pop(lo)).toBeGreaterThanOrEqual(11);
    }
  });
  it('reads cells row-major from the top-left', () => {
    // 0x21a146bab: top-left cell is bit 35.
    expect(tag36h11Cell(0, 0, 0)).toBe(Math.floor(TAG36H11[0] / 2 ** 35) % 2 === 1);
    expect(tag36h11Cell(0, 5, 5)).toBe(TAG36H11[0] % 2 === 1);
  });
});
