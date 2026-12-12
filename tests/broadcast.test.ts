import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FieldFrame } from '../src/engine/coords';
import { BroadcastCamera, layoutViews, lensFor } from '../src/engine/broadcast/cameras';
import { labelCameras, labelTags, projectToFrame } from '../src/engine/broadcast/labels';
import { sensorToTangent, tangentToSensor } from '../src/engine/broadcast/lens';
import { formatBroadcastClock } from '../src/engine/broadcast/overlay';
import { broadcastQuery, defaultBroadcastSettings, parseBroadcastSettings, randomizeBroadcast, whiteBalanceGains } from '../src/engine/broadcast/settings';

const L = 17.548, W = 8.052;

describe('broadcast settings', () => {
  it('a query string reproduces randomised settings exactly', () => {
    for (const seed of [1, 7, 42, 9001]) {
      const s = randomizeBroadcast(defaultBroadcastSettings('2025-reefscape'), seed);
      expect(parseBroadcastSettings(broadcastQuery(s))).toEqual(s);
    }
  });
  it('clamps out-of-range values and ignores junk', () => {
    const s = parseBroadcastSettings('zoom=999&exposure=abc&blurSamples=3.6&width=1921');
    const d = defaultBroadcastSettings();
    expect(s.zoom).toBeLessThan(999);
    expect(s.exposure).toBe(d.exposure);
    expect(s.blurSamples).toBe(4);
    expect(s.width % 2).toBe(0);
  });
  it('white balance set to the light temperature is neutral', () => {
    const [r, g, b] = whiteBalanceGains(4200, 4200);
    expect(r / g).toBeCloseTo(1, 5);
    expect(b / g).toBeCloseTo(1, 5);
  });
});

describe('broadcast clock', () => {
  it('counts down whole seconds like the field timer', () => {
    expect(formatBroadcastClock(135)).toBe('2:15');
    expect(formatBroadcastClock(134.2)).toBe('2:15');
    expect(formatBroadcastClock(9.0)).toBe('0:09');
    expect(formatBroadcastClock(-1)).toBe('0:00');
  });
});

describe('broadcast lens', () => {
  it('the inverse undoes the distortion across the frame, for every view up to the strongest lens setting', () => {
    for (const distortion of [1, 3]) {
      for (const spec of layoutViews({ ...defaultBroadcastSettings(), distortion }, L, W)) {
        const lens = lensFor(spec);
        for (const sx of [-1, -0.95, -0.4, 0, 0.3, 0.9, 1]) for (const sy of [-1, -0.5, 0, 0.45, 1]) {
          const t = sensorToTangent(lens, sx, sy);
          const back = tangentToSensor(lens, t.x, t.y);
          expect(back.x).toBeCloseTo(sx, 6);
          expect(back.y).toBeCloseTo(sy, 6);
        }
      }
    }
  });
});

describe('broadcast labels', () => {
  const frame = new FieldFrame(L, W);
  const s = defaultBroadcastSettings();
  const cams = layoutViews(s, L, W).map((spec) => new BroadcastCamera(spec, frame, s.seed));
  for (const c of cams) c.update(0, 0, s, null);

  it('camera intrinsics agree with the projection near the image centre', () => {
    for (const [i, label] of labelCameras(cams).entries()) {
      const cam = cams[i].camera;
      const p = new THREE.Vector3(0.002, -0.001, -1).applyMatrix4(cam.matrixWorld);
      const px = projectToFrame(cams[i], p)!;
      expect(px.x).toBeCloseTo(label.cx + label.fx * 0.002, 0);
      expect(px.y).toBeCloseTo(label.cy + label.fy * 0.001, 0);
    }
  });

  it('labels the corners of a tag facing the main camera, in OpenCV order', () => {
    const root = new THREE.Group();
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(10.5 * 0.0254, 10.5 * 0.0254));
    tag.name = 'apriltag-3';
    // On the far side wall at mid-field, facing the scoring-table side (field −y = world +z).
    tag.position.copy(frame.toWorld(L / 2 - 2, W, 1.3));
    root.add(tag);
    const main = labelTags(root, cams).find((t) => t.view === 'main')!;
    expect(main.facing).toBe(true);
    const [tl, tr, br, bl] = main.corners;
    expect(tr[0]).toBeGreaterThan(tl[0]);
    expect(br[1]).toBeGreaterThan(tr[1]);
    expect(bl[0]).toBeLessThan(br[0]);
  });
});
