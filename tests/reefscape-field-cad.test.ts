import { readFileSync, statSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HeadlessSim } from '../src/engine/testing/headless';
import * as C from '../src/seasons/2025-reefscape/constants';
import { prepareFieldAsset, setFieldAsset } from '../src/seasons/2025-reefscape/fieldCad';
import { NET_SAG, sagUnder } from '../src/seasons/2025-reefscape/netTrough';
import { reefscape2025 } from '../src/seasons/2025-reefscape';
import type { ReefscapeRules } from '../src/seasons/2025-reefscape/rules';

beforeAll(async () => { await RAPIER.init(); });

/** The drawn 2025 field is the official CAD (public/models/field/2025-field.glb); the colliders must agree with it. */
const FILE = 'public/models/field/2025-field.glb';
const parse = async () => {
  const raw = readFileSync(FILE);
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, '');
  return g.scene;
};
/** Asset frame (z up, origin at the field centre) → FIELD frame. */
const field = (v: THREE.Vector3) => ({ x: v.x + C.FIELD_LENGTH / 2, y: v.y + C.FIELD_WIDTH / 2, z: v.z });
const make = () => {
  const sim = new HeadlessSim(reefscape2025, RAPIER, { robot: structuredClone(reefscape2025.robotDefaults), alliance: 'blue', pose: { x: 2, y: 2, yaw: 0 } });
  return { sim, refs: (sim.rules as ReefscapeRules).refs };
};

describe('2025 field CAD asset', () => {
  let root: THREE.Group;
  beforeAll(async () => { root = await parse(); root.updateMatrixWorld(true); });

  it('stays small enough to load before a match', () => {
    expect(statSync(FILE).size).toBeLessThan(2 * 1024 * 1024);
    let tris = 0;
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) tris += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3; });
    expect(tris).toBeGreaterThan(50_000);
    expect(tris).toBeLessThan(200_000);
  });

  it('has outward unit normals and each alliance’s paint on its own side', () => {
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    let blue = 0, red = 0;
    root.getObjectByName('field-static')!.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const pos = m.geometry.getAttribute('position'), nor = m.geometry.getAttribute('normal');
      expect(nor).toBeDefined();
      const paint = (m.material as THREE.Material).name;
      for (let i = 0; i < pos.count; i += 7) {
        expect(n.fromBufferAttribute(nor, i).length()).toBeCloseTo(1, 1);
        if (!paint.startsWith('alliance-')) continue;
        const f = field(p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
        // REEF decks lie at either end; the barge's NET cradles are blue at high y, red at low y.
        const side = Math.abs(f.x - C.FIELD_LENGTH / 2) > 1 ? f.x < C.FIELD_LENGTH / 2 : f.y > C.FIELD_WIDTH / 2;
        expect(side).toBe(paint === 'alliance-blue');
        if (side) blue++; else red++;
      }
    });
    expect(blue).toBeGreaterThan(50);
    expect(red).toBeGreaterThan(50);
  });

  it('has its pipes, truss, rims and trough where the colliders are', () => {
    const { sim, refs } = make();
    // Cast through the drawn field and through the physics from the same places.
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) for (const mat of [m.material].flat()) mat.side = THREE.DoubleSide; });
    const ray = new THREE.Raycaster(), R = sim.physics.R;
    const both = (from: [number, number, number], dir: [number, number, number]) => {
      const d = new THREE.Vector3(...dir).normalize();
      ray.set(new THREE.Vector3(from[0] - C.FIELD_LENGTH / 2, from[1] - C.FIELD_WIDTH / 2, from[2]), d);
      const drawn = ray.intersectObject(root.getObjectByName('field-static')!, true)[0]?.distance;
      const o = sim.frame.toWorld(...from);
      const solid = sim.physics.world.castRay(new R.Ray({ x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.z, z: -d.y }), 5, true)?.timeOfImpact;
      return { drawn, solid };
    };
    sim.run(0.05);
    for (const s of refs.algaeColliders.blue.concat(refs.algaeColliders.red)) s.setEnabled(false);
    sim.physics.world.step();
    const near = (at: ReturnType<typeof both>, tol: number, what: string) => { expect(at.drawn, `${what} drawn`).toBeDefined(); expect(at.solid, `${what} solid`).toBeDefined(); expect(Math.abs(at.drawn! - at.solid!), what).toBeLessThan(tol); };
    for (const a of ['blue', 'red'] as const) for (const f of [0, 2, 4]) for (const branch of [0, 1]) {
      const l4 = C.branchPoint(a, f, branch, 4), l2 = C.branchSegment(a, f, branch, 2);
      near(both([l4.x + Math.cos(l4.yaw) * 0.5, l4.y + Math.sin(l4.yaw) * 0.5, 1.75], [-Math.cos(l4.yaw), -Math.sin(l4.yaw), 0]), 0.008, `${a} L4 ${f}/${branch}`);
      const mid = { x: (l2.tip.x * 3 + l2.base.x) / 4, y: (l2.tip.y * 3 + l2.base.y) / 4 };
      near(both([mid.x, mid.y, 1.05], [0, 0, -1]), 0.01, `${a} L2 ${f}/${branch}`);
      const c = C.reefCenter(a), r = 0.7, t = 0.08; // beside the seam between two trough panels
      near(both([c.x + Math.cos(l4.yaw) * r - Math.sin(l4.yaw) * t, c.y + Math.sin(l4.yaw) * r + Math.cos(l4.yaw) * t, 0.7], [0, 0, -1]), 0.015, `${a} trough ${f}`);
    }
    near(both([C.FIELD_LENGTH / 2 - 2, 3.8, 1.7], [1, 0, 0]), 0.02, 'truss');
    near(both([C.FIELD_LENGTH / 2 - 2, 5, C.NET_RIM.z], [1, 0, 0]), 0.01, 'NET rim');
    sim.dispose();
  });

  describe('in a match', () => {
    afterEach(() => setFieldAsset(null));

    it('replaces the stand-in, hangs the CAD cages on the swinging bodies and keeps the same colliders', async () => {
      const plain = make();
      const colliders = plain.sim.physics.world.colliders.len();
      setFieldAsset(prepareFieldAsset(await parse()));
      const { sim, refs } = make();
      expect(sim.physics.world.colliders.len()).toBe(colliders);
      const fieldRoot = sim.ctx.builder.root;
      expect(fieldRoot.getObjectByName('field-cad')).toBeDefined();
      expect(fieldRoot.getObjectByName('blue-trough-0-slope')).toBeUndefined();
      expect(plain.sim.ctx.builder.root.getObjectByName('blue-trough-0-slope')).toBeDefined();
      for (const a of ['blue', 'red'] as const) {
        expect(refs.lights[a]).toHaveLength(3);
        expect(new Set(refs.lights[a].map((l) => l.material)).size).toBe(3);
        const cage = refs.cages[a][0], bounds = () => { cage.syncVisual(); cage.visual.updateMatrixWorld(true); return new THREE.Box3().setFromObject(cage.visual); };
        const rest = bounds();
        expect(rest.min.y).toBeCloseTo(C.CAGE_BOTTOM.deep, 1);
        expect(rest.max.y).toBeGreaterThan(C.CAGE_PIVOT_HEIGHT - 0.03); // the chain reaches the eye nut
        const names = new Set<string>();
        cage.visual.traverse((o) => { if ((o as THREE.Mesh).isMesh) names.add(((o as THREE.Mesh).material as THREE.Material).name); });
        expect(names).toContain(`alliance-${a}`);
        cage.push(18, 0);
        sim.run(0.3);
        expect(bounds().getCenter(new THREE.Vector3()).x - rest.getCenter(new THREE.Vector3()).x).toBeGreaterThan(0.05);
      }
      const rack = fieldRoot.getObjectByName('coral-rack-blue') as THREE.InstancedMesh;
      (rack.onBeforeRender as () => void)();
      expect(rack.count).toBe(Math.min(60, sim.pool.countIn('reserve', 'station:blue')));
      sim.dispose(); plain.sim.dispose();
    });
  });
});

describe('2025 NET', () => {
  it('holds ALGAE in the bottom of the trough and sags under it', () => {
    const { sim } = make();
    const n = C.netCenter('blue'), i = C.CORAL_COUNT;
    sim.pool.placeWorld(i, sim.frame.toWorld(n.x + 0.22, n.y + 0.5, C.NET_HEIGHT + 0.7));
    sim.run(4);
    const p = sim.frame.toField(sim.pool.position(i));
    expect(Math.abs(p.x - n.x)).toBeLessThan(0.16);
    expect(p.z).toBeGreaterThan(C.netSurface(0) - NET_SAG + C.ALGAE_RADIUS - 0.03);
    expect(p.z).toBeLessThan(C.netSurface(0) + C.ALGAE_RADIUS + 0.03);
    const ball = [{ dx: p.x - n.x, y: p.y, z: p.z }];
    expect(sagUnder(ball[0].dx, p.y, ball)).toBeLessThan(p.z - C.ALGAE_RADIUS + 1e-6);
    expect(sagUnder(ball[0].dx, p.y + 1, ball)).toBeCloseTo(C.netSurface(ball[0].dx), 6);
    expect(sagUnder(C.NET_RIM.x, p.y, ball)).toBeCloseTo(C.netSurface(C.NET_RIM.x), 6);
    sim.dispose();
  });
});
