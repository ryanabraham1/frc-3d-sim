import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import '../src/seasons/2025-reefscape';
import { normalizeReefscapeConfig, reefscapeRobotOptions, reefscapeRobotPresets } from '../src/seasons/2025-reefscape/config';
import { cloneConfig, footprint, groundSideSign, stationSideSign, type RobotConfig } from '../src/engine/robot/config';
import { mat, robotModelBuilder, type ModelKit, type RobotAnimState, type RobotModel } from '../src/engine/robot/models';

/** The default 2025 robots (no team picked): one builder, driven only by the config. */
const presets = Object.fromEntries(reefscapeRobotPresets().map((p) => [p.id, p.config]));
const make = (base: string, options: Record<string, string> = {}, tweak: (c: RobotConfig) => void = () => {}): RobotConfig => {
  const c = cloneConfig(presets[base]);
  for (const [id, value] of Object.entries(options)) reefscapeRobotOptions.find((o) => o.id === id)!.set(c, value);
  tweak(c);
  return normalizeReefscapeConfig(c);
};
const configs: Record<string, RobotConfig> = {
  ...presets,
  sides: make('all-rounder', { scoreSide: 'sides' }),
  ends: make('all-rounder', { scoreSide: 'ends' }),
  'opposite, buffered': make('all-rounder', { algaeFace: 'opposite', pieceStorage: 'buffered' }),
  'shallow, sides, funnel': make('funnel-l4', { scoreSide: 'sides', climb: '1' }),
  'no CORAL, no climber': make('funnel-l4', { coral: 'none', climb: '0' }),
  'short with an elevator': make('funnel-l4', {}, (c) => { c.height = 26 * 0.0254; }),
  'tall': make('all-rounder', {}, (c) => { c.height = 42 * 0.0254; }),
};

function build(c: RobotConfig): { model: RobotModel; visual: THREE.Group } {
  const visual = new THREE.Group();
  const kit: ModelKit = {
    config: c, visual, turret: new THREE.Group(), alliance: 'blue', fp: footprint(c), groundSide: groundSideSign(c), stationSide: stationSideSign(c),
    mats: { dark: mat(0x111111), alu: mat(0xbbbbbb), bumper: mat(0x1111aa) },
  };
  return { model: robotModelBuilder('archetype-2025')!(kit), visual };
}
const rest: RobotAnimState = { dt: 1 / 60, time: 0, enabled: true, intaking: false, firing: 0, passing: false, aiming: false, hood: 1, fill: 0, climb: 0, blocker: 0, vx: 0, vz: 0, omega: 0 } as RobotAnimState;
const run = (m: RobotModel, s: Partial<RobotAnimState>, seconds = 3): void => { for (let i = 0; i < seconds * 60; i++) m.update({ ...rest, ...s, time: i / 60 }); };
const at = (visual: THREE.Group, o: THREE.Object3D): THREE.Vector3 => { visual.updateMatrixWorld(true); return visual.worldToLocal(o.getWorldPosition(new THREE.Vector3())); };
const graph = (root: THREE.Object3D): string => { const out: string[] = []; root.traverse((o) => { const g = (o as THREE.Mesh).geometry; out.push(`${o.type}:${o.children.length}:${g?.attributes.position.count ?? 0}`); }); return out.join('|'); };

describe.each(Object.entries(configs))('default 2025 robot: %s', (_, c) => {
  const half = footprint(c).length / 2, side = c.placement!.scoreSide === 'sides' ? 1 : 0, reach = side ? footprint(c).width / 2 : half;
  const park = { height: 0.45, forward: reach - 0.05, level: c.placement!.maxLevel, side: 0 };

  it('is used when no team model is picked, within the triangle budget, with the same scene graph every time', () => {
    expect(c.bodyModel).toBe('archetype-2025');
    const a = build(c), b = build(c); let tris = 0;
    a.visual.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) tris += ((m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3) * (m.isInstancedMesh ? m.count : 1); });
    expect(tris).toBeLessThan(30_000);
    expect(graph(a.visual)).toBe(graph(b.visual));
  });

  it('starts inside the frame perimeter and the height limit', () => {
    const { model, visual } = build(c); run(model, { enabled: false, place: park });
    visual.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(visual, true);
    expect(box.max.y).toBeLessThanOrEqual(c.height + 0.005);
    for (const v of [box.max.x, -box.min.x]) expect(v).toBeLessThanOrEqual(c.frameLength / 2 + 0.005);
    for (const v of [box.max.z, -box.min.z]) expect(v).toBeLessThanOrEqual(c.frameWidth / 2 + 0.005);
  });

  if (c.placement!.enabled) it('brings the CORAL tool to every level it can score on, and back', () => {
    const { model, visual } = build(c);
    const poses = [[0.604, 0.1], [0.9, -0.057], [1.3, -0.057], [1.986, 0.059]].slice(0, c.placement!.maxLevel);
    const dirs = c.placement!.scoreSide === 'sides' ? [1, -1] : c.placement!.scoreSide === 'ends' ? [0, 2] : [0];
    run(model, { place: park }); const parked = at(visual, model.heldAnchor!);
    for (const dir of dirs) for (const [i, [height, out]] of poses.entries()) {
      run(model, { fill: 0.5, place: { height, forward: reach + out, level: i + 1, side: dir } });
      const p = at(visual, model.heldAnchor!), along = side ? Math.abs(p.z) : Math.abs(p.x);
      expect(p.y, `L${i + 1} height`).toBeCloseTo(height, 1.7);
      expect(along, `L${i + 1} reach`).toBeCloseTo(reach + out, 1.7);
      if (!side) expect(Math.sign(p.x)).toBe(dir === 2 ? -1 : 1);
      run(model, { place: park }); expect(at(visual, model.heldAnchor!).distanceTo(parked)).toBeLessThan(0.01);
    }
  });

  if (c.intake.secondary && c.placement!.maxLevel >= 2) it('takes ALGAE from the REEF and lifts it to the NET', () => {
    const { model, visual } = build(c);
    for (const height of [0.89, 1.29].slice(0, c.placement!.maxLevel - 1)) {
      run(model, { intaking: true, place: { height, forward: half + 0.1, level: 4, side: 0, algae: true } });
      const p = at(visual, model.algaeAnchor!); expect(p.y).toBeCloseTo(height, 1.7); expect(p.x).toBeCloseTo(half + 0.1, 1.7);
      run(model, { fill: 0.5, place: { ...park, algae: true } }); expect(at(visual, model.algaeAnchor!).y).toBeCloseTo(0.41, 1.7);
    }
    if (c.options?.net) { run(model, { fill: 0.5, place: { height: 2.03, forward: half + 0.05, level: 4, side: 0, algae: true } }); expect(at(visual, model.algaeAnchor!).y).toBeCloseTo(2.03, 1.7); }
  });

  if (c.climber.maxLevel > 0) it('puts the grip on the CAGE and pulls it back in', () => {
    const { model, visual } = build(c); run(model, { climb: 1, place: park });
    const grab = at(visual, model.climbAnchor!); expect(grab.y).toBeCloseTo(c.climber.maxLevel === 2 ? 0.4 : 0.865, 1); expect(Math.abs(grab.x - (half + 0.037))).toBeLessThan(0.05);
    run(model, { climb: 0.25, place: park }); expect(at(visual, model.climbAnchor!).x).toBeLessThan(grab.x - 0.05);
  });
});
