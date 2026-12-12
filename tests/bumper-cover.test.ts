import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bumperLoopGeometry, bumperStyle, numberSlots } from '../src/engine/render/bumperCover';

const IN = 0.0254;

describe('bumper cover', () => {
  const L = 0.9, W = 0.8, t = 3.5 * IN, h = 5 * IN;
  const loop = bumperLoopGeometry(L, W, t, h, { edge: 0.6 * IN, crease: 0.003 });

  it('wraps the footprint exactly, with outward-facing cloth', () => {
    const box = new THREE.Box3().setFromBufferAttribute(loop.geometry.getAttribute('position') as THREE.BufferAttribute);
    expect(box.max.x).toBeCloseTo(L / 2, 3);
    expect(box.min.z).toBeCloseTo(-W / 2, 3);
    expect(box.max.y).toBeCloseTo(h, 5);
    expect(box.min.y).toBeCloseTo(0, 5);
    const pos = loop.geometry.getAttribute('position'), nor = loop.geometry.getAttribute('normal');
    // Every vertex on the outermost part of each face points away from the robot's centre.
    let checked = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
      if (y < h * 0.3 || y > h * 0.7) continue;
      if (Math.abs(x) > L / 2 - 0.003 && Math.abs(z) < W / 2 - t) { expect(Math.sign(nor.getX(i))).toBe(Math.sign(x)); checked++; }
      if (Math.abs(z) > W / 2 - 0.003 && Math.abs(x) < L / 2 - t) { expect(Math.sign(nor.getZ(i))).toBe(Math.sign(z)); checked++; }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('a taut cover is flat, with at most a faint crease mid-height', () => {
    const outerAt = (g: THREE.BufferGeometry, y: number) => {
      const pos = g.getAttribute('position');
      let best = 0, dy = Infinity;
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getZ(i)) < 0.08 && pos.getX(i) > 0) {
        const d = Math.abs(pos.getY(i) - y);
        if (d < dy - 1e-6 || (Math.abs(d - dy) < 1e-6 && pos.getX(i) > best)) { dy = d; best = pos.getX(i); }
      }
      return best;
    };
    const crease = L / 2 - outerAt(loop.geometry, h / 2);
    expect(crease).toBeGreaterThan(0.002);
    expect(crease).toBeLessThan(0.004);
    const block = bumperLoopGeometry(L, W, t, h, { edge: 0.6 * IN, crease: 0 });
    expect(L / 2 - outerAt(block.geometry, h / 2)).toBeLessThan(0.001);
  });

  it('team styles follow R412 and are stable per team', () => {
    for (let team = 1; team < 10000; team += 37) {
      const s = bumperStyle(team, team % 2 ? 'red' : 'blue');
      expect(s).toEqual(bumperStyle(team, team % 2 ? 'red' : 'blue'));
      expect(s.digitIn).toBeGreaterThanOrEqual(3.75);
      // Numbers never sit on a corner: each slot keeps the whole number on its straight face.
      const width = 0.3;
      for (const [i, slots] of numberSlots(s, loop.faces, width).entries()) for (const u of slots) {
        const f = loop.faces[i];
        if (f.length > width + 0.02) {
          expect(f.length * u - width / 2).toBeGreaterThanOrEqual(-1e-9);
          expect(f.length * u + width / 2).toBeLessThanOrEqual(f.length + 1e-9);
        }
      }
    }
    const fonts = new Set(Array.from({ length: 200 }, (_, i) => bumperStyle(1000 + i, 'red').font));
    expect(fonts.size).toBeGreaterThan(5);
  });
});

describe('bumper cover normals', () => {
  it('has no zero or NaN normals (they turn into NaN pixels that bloom spreads)', () => {
    const g = bumperLoopGeometry(0.85, 0.85, 3.5 * IN, 5 * IN, { edge: 0.8 * IN, crease: 0 }).geometry;
    const n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeGreaterThan(0.5);
  });
});
