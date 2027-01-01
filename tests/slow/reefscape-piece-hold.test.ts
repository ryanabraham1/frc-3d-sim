import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { FieldFrame } from '../../src/engine/coords';
import { PhysicsWorld } from '../../src/engine/physics/world';
import { cloneConfig } from '../../src/engine/robot/config';
import { Robot } from '../../src/engine/robot/robot';
import { reefscape2025 as season } from '../../src/seasons/2025-reefscape';
import { floatingParts } from '../helpers/floatingParts';
import { loadHoldModels, measureHold } from '../helpers/holdOverlap';
import { HOLD_STATES } from '../helpers/holdStates';

type Limits = Record<string, Record<string, number>>;
/** Where a piece still cuts more than 10 mm into something other than its gripper, almost all on the way in or out (mm, measured + 3). Lower these, never raise them. `L1in` = L1 kept in the floor intake. */
const THROUGH: Limits = {
  'wildstang-111': { 'handoff:coral': 51, 'L1in-rehand:coral': 52 },
  'whisper-1690': { 'handoff:coral': 40 },
  'lightning-2056': { 'handoff:coral': 23 },
  'firefly-118': { 'handoff:coral': 49, 'L1in-pickup:coral': 32, 'L1in-eject:coral': 46, 'L1in-rehand:coral': 39, 'afloor:algae': 35 },
  'zuma-581': { 'handoff:coral': 24, 'L1in-pickup:coral': 38 },
  'sublime-1678': { 'handoff:coral': 37, 'held+intaking:coral': 26, 'proc:algae': 29, 'afloor:algae': 48 },
  'subzero-1778': { 'handoff:coral': 19, 'L1in-pickup:coral': 38 },
  'quixilver-604-2025': { 'station:coral': 28, 'stow:coral': 16, 'L1-raise:coral': 15, 'L2-raise:coral': 15, 'L3-raise:coral': 15, 'L4-raise:coral': 15, 'L4-eject:coral': 32, 'afloor:algae': 14 },
  'taiyaki-5940': { 'floor:coral': 14, 'handoff:coral': 20, 'L1in-pickup:coral': 48, 'L1in-eject:coral': 37, 'L1in-rehand:coral': 31 },
  'wisp-422': { 'L1in-eject:coral': 32 },
  'singularity-1706': { 'station:coral': 19, 'afloor:algae': 17 },
  'relay-3005': { 'station:coral': 38 },
  'redundancy-190': { 'station:coral': 16, 'afloor:algae': 38 },
};
/** Where a piece is more than 30 mm from everything for a few frames: rolling off the tool to the point the game lets go of it (mm, measured + 3). */
const AIR: Limits = {
  // At its real 29.5 in frame it stands further from the REEF than the 26 in one these were first measured with.
  'wildstang-111': { 'L1in-eject:coral': 65, 'harvest0-held:algae': 35, 'harvest1-held:algae': 35 },
  // Rolled up out of the floor intake and over the trough's 18 in lip.
  'firefly-118': { 'L1in-eject:coral': 143 },
  'subzero-1778': { 'L1in-eject:coral': 145 },
  'zuma-581': { 'L1in-eject:coral': 99 },
  'whisper-1690': { 'L4-eject:coral': 35, 'proc:algae': 67, 'afloor:algae': 35 },
  'miss-daisy-341': { 'L2-eject:coral': 41, 'L3-eject:coral': 41 },
  'undertow-254': { 'proc:algae': 40 },
  'taiyaki-5940': { 'L1-eject:coral': 51, 'net:algae': 72, 'proc:algae': 100 },
  'wisp-422': { 'handoff:coral': 34, 'L1-eject:coral': 44, 'L1in-eject:coral': 38, 'proc:algae': 76 },
  'singularity-1706': { 'proc:algae': 85 },
  'redundancy-190': { 'L1-eject:coral': 90, 'L4-eject:coral': 124, 'net:algae': 81 },
};
const ids = season.teamRobots!.map((t) => t.id);
beforeAll(loadHoldModels, 120000);

describe('REEFSCAPE piece handling, every state', () => {
  it.each(ids)('%s', (id) => {
    const { report, problems } = measureHold(id, HOLD_STATES);
expect(problems).toEqual([]);
    for (const [state, r] of Object.entries(report)) {
      expect(r.through * 1000, `${id} ${state}: ${r.by}`).toBeLessThanOrEqual(THROUGH[id]?.[state] ?? 10.5);
      expect(r.air * 1000, `${id} ${state} in the air`).toBeLessThanOrEqual(AIR[id]?.[state] ?? 30.5);
    }
  }, 300000);
  it.each(ids)('%s has no parts hanging in the air', (id) => {
    const physics = new PhysicsWorld(RAPIER), robot = new Robot(physics, new THREE.Scene(), new FieldFrame(0, 0), cloneConfig(season.teamRobots!.find((t) => t.id === id)!.config), 'blue', 0, 1, { x: 0, y: 0, yaw: 0 });
    season.configureRobot?.(robot); robot.optimizeVisual();
    expect(floatingParts(robot)).toEqual([]); physics.free();
  }, 300000);
});
