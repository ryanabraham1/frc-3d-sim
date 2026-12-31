import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { FieldFrame } from '../../src/engine/coords';
import { PhysicsWorld } from '../../src/engine/physics/world';
import { cloneConfig } from '../../src/engine/robot/config';
import { Robot } from '../../src/engine/robot/robot';
import { SEASONS } from '../../src/seasons';
import { floatingParts, signalLightGap } from '../helpers/floatingParts';
import { decodeCadModel, setCadModelsEnabled } from '../../src/engine/robot/cadModels';

beforeAll(async () => {
  await RAPIER.init(); setCadModelsEnabled(true); // the robots as players see them, not the fallbacks
  for (const year of ['2024', '2026', 'wcp-hero-heist']) for (const f of readdirSync(`public/models/robots/${year}`)) if (f.endsWith('.glb')) {
    const b = readFileSync(`public/models/robots/${year}/${f}`); await decodeCadModel(f.slice(0, -4), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
}, 240000);

/** 2025 is covered by reefscape-piece-hold. */
describe.each(['2024', '2026', 'wcp-hero-heist'])('%s robots have no parts hanging in the air', (year) => {
  const season = SEASONS.find((s) => s.id.startsWith(year))!;
  it.each(season.teamRobots!.map((t) => t.id))('%s', (id) => {
    const config = cloneConfig(season.teamRobots!.find((t) => t.id === id)!.config);
    const physics = new PhysicsWorld(RAPIER), robot = new Robot(physics, new THREE.Scene(), new FieldFrame(0, 0), season.normalizeRobotConfig?.(config) ?? config, 'blue', 0, 1, { x: 0, y: 0, yaw: 0 });
    season.configureRobot?.(robot); robot.optimizeVisual();
    expect.soft(signalLightGap(robot), 'signal light to the nearest part (m)').toBeLessThan(0.05);
    expect(floatingParts(robot)).toEqual([]); physics.free();
  }, 300000);
});
