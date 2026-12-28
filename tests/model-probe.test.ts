import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SEASONS } from '../src/seasons/index';
import { PhysicsWorld } from '../src/engine/physics/world';
import { FieldFrame } from '../src/engine/coords';
import { cloneConfig, type RobotConfig } from '../src/engine/robot/config';
import { Robot } from '../src/engine/robot/robot';
import { decodeCadModel, setCadModelsEnabled } from '../src/engine/robot/cadModels';
import { poseKey, poseSnapshot } from '../src/engine/render/mergeStatic';
import type { PlaceAnim, RobotAnimState, RobotModel } from '../src/engine/robot/models';

/**
 * Matches bake every part of a robot that never moves into the frame. Which parts move is found by posing the model
 * (modelProbe.ts); one that only moves in a state nobody listed is left hanging in the air while the rest of its mechanism
 * swings away (2025 1678's ALGAE plates). So: random states, real CAD and the stand-in model, every team robot and preset.
 */
const YEARS = ['2024', '2025', '2026'];
beforeAll(async () => {
  await RAPIER.init();
  for (const year of YEARS) {
    const dir = `public/models/robots/${year}`;
    if (existsSync(dir)) for (const f of readdirSync(dir)) if (f.endsWith('.glb')) {
      const b = readFileSync(`${dir}/${f}`);
      await decodeCadModel(f.replace(/\.glb$/, ''), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    }
  }
}, 600_000);

const pick = <T>(...a: T[]): T => a[Math.floor(Math.random() * a.length)];
const maybe = (p: number) => Math.random() < p;

/** Any mix of what a match can ask for. A state lasts 1–20 steps, so mechanisms are also caught half way. */
function randomState(year: string): Partial<RobotAnimState> {
  const enabled = maybe(0.9), aiming = maybe(0.4);
  const place: PlaceAnim | null = year !== '2025' ? null : {
    height: 0.4 + Math.random() * 1.7, forward: 0.2 + Math.random() * 0.6, level: pick(1, 2, 3, 4), side: pick(0, 0, 1, -1, 2), lateral: pick(0, 0.1, -0.1),
    handoff: maybe(0.3) ? Math.random() : 0, eject: maybe(0.2) ? Math.random() : 0, reach: pick(undefined, undefined, 'floor', 'proc'),
    algae: maybe(0.4), algaeMode: maybe(0.4), carry: maybe(0.3), coral: maybe(0.5),
  };
  if (place && maybe(0.4)) place.height = 0.45;
  return { enabled, deployed: enabled || maybe(0.7), intaking: maybe(0.4), aiming, firing: aiming ? pick(0, 1, Math.random()) : 0, passing: maybe(0.2), amp: year === '2024' ? maybe(0.3) : undefined,
    hood: 0.3 + Math.random() * 1.1, fill: pick(0, Math.random(), 1), climb: pick(0, 0, 1, 0.25, Math.random()), blocker: pick(0, 0, 1), roofUp: Math.random(), place,
    vx: pick(0, 3, -3), vz: pick(0, 3, -3), omega: pick(0, 4, -4), upx: pick(0, 0.3), upy: 0.95, upz: pick(0, -0.3) };
}

const look = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material : [m.material]).map((x) => { const s = x as THREE.MeshStandardMaterial; return `${s.color?.getHexString()}/${s.emissive?.getHexString()}/${s.emissiveIntensity}/${s.opacity}/${s.visible}`; }).join();

function unlisted(season: typeof SEASONS[number], config: RobotConfig): string[] {
  const physics = new PhysicsWorld(RAPIER);
  const robot = new Robot(physics, new THREE.Scene(), new FieldFrame(0, 0), cloneConfig(config), 'blue', 0, 1, { x: 0, y: 0, yaw: 0 });
  season.configureRobot?.(robot);
  const inner = robot as unknown as { model: RobotModel | null; probeModelDynamics(s: Set<THREE.Object3D>): boolean };
  const listed = new Set<THREE.Object3D>(), bad = new Map<string, string>();
  try {
    if (!inner.model) return [];
    if (!inner.probeModelDynamics(listed)) return ['its moving parts could not be found (the builder gives a different tree each time)'];
    const base = poseSnapshot(robot.visual), meshes = new Map<THREE.Mesh, string>();
    robot.visual.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.mirrorGeometry) meshes.set(m, look(m)); });
    // Something drawn and welded in under it: an empty node may move as it likes.
    const drawn = (o: THREE.Object3D): boolean => (o as THREE.Mesh).isMesh && !!(o as THREE.Mesh).geometry.getAttribute('position')?.count || o.children.some((c) => !listed.has(c) && drawn(c));
    const path = (o: THREE.Object3D) => { const p: string[] = []; for (let q: THREE.Object3D | null = o; q && q !== robot.visual; q = q.parent) p.unshift(q.name || q.type); return p.join('/'); };
    let time = 0;
    for (let k = 0; k < 160; k++) {
      const s = randomState(season.id.slice(0, 4)), dt = pick(1 / 90, 1 / 30, 0.1);
      for (let i = pick(1, 4, 20); i > 0; i--) inner.model.update({ enabled: true, intaking: false, firing: 0, passing: false, aiming: false, hood: 0.8, fill: 0, climb: 0, blocker: 0, place: null, vx: 0, vz: 0, omega: 0, ...s, dt, time: time += dt });
      for (const [o, key] of base) if (!listed.has(o) && poseKey(o) !== key && drawn(o)) { base.delete(o); bad.set(path(o), `moves: ${JSON.stringify(s)}`); }
      for (const [m, key] of meshes) if (look(m) !== key) { meshes.delete(m); let own = false; for (let q: THREE.Object3D | null = m; q; q = q.parent) own ||= listed.has(q); if (!own) bad.set(`${path(m)} (colour)`, `${key} -> ${look(m)}`); }
    }
    return [...bad].map(([p, why]) => (process.env.WHY ? `${p} ${why}` : p));
  } finally { physics.free(); }
}

const ROBOTS = SEASONS.filter((s) => YEARS.includes(s.id.slice(0, 4))).flatMap((season) => [
  ...(season.teamRobots ?? []).map((t) => ({ season, config: t.config, label: `${season.id}/${t.id}` })),
  ...(season.robotPresets ?? []).map((t) => ({ season, config: t.config, label: `${season.id}/preset ${t.id}` })),
]);
it('covers every season', () => expect(ROBOTS.length).toBeGreaterThan(50));
it.each(ROBOTS)('$label: every part that moves is known before the rest is baked', ({ season, config }) => {
  const cad = unlisted(season, config);
  setCadModelsEnabled(false);
  try { expect([...cad.map((s) => `CAD ${s}`), ...unlisted(season, config).map((s) => `stand-in ${s}`)].join('\n')).toBe(''); } finally { setCadModelsEnabled(true); }
});
