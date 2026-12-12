import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FieldFrame } from '../src/engine/coords';
import { SceneBatcher, slimStatic } from '../src/engine/broadcast/batching';
import { BroadcastCamera, layoutViews, lensFor } from '../src/engine/broadcast/cameras';
import { labelCameras, labelTags, projectToFrame } from '../src/engine/broadcast/labels';
import { sensorToTangent, tangentToSensor } from '../src/engine/broadcast/lens';
import { MotionTracker } from '../src/engine/broadcast/motion';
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

describe('broadcast capture speed helpers', () => {
  it('parses the motion-blur mode and keeps it in the query', () => {
    expect(defaultBroadcastSettings().blur).toBe('vector');
    const s = parseBroadcastSettings('blur=accumulate');
    expect(s.blur).toBe('accumulate');
    expect(parseBroadcastSettings(broadcastQuery(s)).blur).toBe('accumulate');
    expect(parseBroadcastSettings('blur=nonsense').blur).toBe('vector');
  });

  it('slimStatic thins a dense mesh through its index only, within the error', async () => {
    await SceneBatcher.ready;
    const geometry = new THREE.SphereGeometry(1, 96, 64);
    const before = geometry.index!.count / 3;
    const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.updateMatrixWorld();
    const removed = slimStatic(mesh, 0.01);
    expect(removed).toBeGreaterThan(before * 0.3);
    expect(mesh.geometry).not.toBe(geometry);
    expect(mesh.geometry.index!.count / 3).toBe(before - removed);
    // The vertices and their attributes are the original buffers.
    expect(mesh.geometry.getAttribute('position')).toBe(position);
    expect(mesh.geometry.getAttribute('uv')).toBe(uv);
    // Every remaining triangle still lies near the unit sphere. (`error` is the simplifier's own estimate, not a hard
    // bound: a triangle's centre ends up to about 1.7 times as far off here.)
    const index = mesh.geometry.index!, c = new THREE.Vector3(), v = new THREE.Vector3();
    let worst = 0;
    for (let t = 0; t < index.count; t += 3) {
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(position, index.getX(t + k)));
      worst = Math.max(worst, Math.abs(c.multiplyScalar(1 / 3).length() - 1));
    }
    expect(worst).toBeLessThan(0.02);
    // A second pass leaves it alone, and a small mesh is never touched.
    expect(slimStatic(mesh, 0.01)).toBe(0);
    const small = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    const box = small.geometry;
    expect(slimStatic(small, 0.01)).toBe(0);
    expect(small.geometry).toBe(box);
  });

  it('the motion tracker remembers where each mesh was one frame ago', () => {
    const tracker = new MotionTracker();
    const root = new THREE.Group();
    const plain = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    hidden.layers.set(30);
    const pieces = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial(), 4);
    root.add(plain, hidden, pieces);
    root.updateMatrixWorld();
    tracker.collect([root]);
    const drawn = (tracker as unknown as { draw: { mesh: THREE.Object3D; prevWorld: THREE.Matrix4 }[] }).draw;
    // Only what a camera on layer 0 draws is tracked; a new mesh starts with no motion.
    expect(drawn.map((e) => e.mesh)).toEqual([plain, pieces]);
    expect(drawn[0].prevWorld.equals(plain.matrixWorld)).toBe(true);
    const prev = pieces.geometry.getAttribute('prevInstanceMatrix');
    expect(prev.count).toBe(4);
    // The frame advances: the tracker still holds the old pose until `capture`.
    const was = plain.matrixWorld.clone();
    plain.position.set(1, 2, 3);
    pieces.setMatrixAt(2, new THREE.Matrix4().makeTranslation(5, 0, 0));
    root.updateMatrixWorld();
    tracker.collect([root]);
    expect(drawn[0].prevWorld.equals(was)).toBe(true);
    expect(prev.array[2 * 16 + 12]).toBe(0);
    tracker.capture();
    expect(drawn[0].prevWorld.equals(plain.matrixWorld)).toBe(true);
    expect(prev.array[2 * 16 + 12]).toBe(5);
    // The material that drew a mesh is restored by the velocity pass's own bookkeeping: none is left swapped here.
    expect((plain.material as THREE.Material).type).toBe('MeshStandardMaterial');
    tracker.dispose();
  });
});
