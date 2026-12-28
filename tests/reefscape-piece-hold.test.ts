import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { reefscape2025 as season } from '../src/seasons/2025-reefscape';
import { playHoldStates } from './helpers/holdStates';
import { loadHoldModels, measureHold } from './helpers/holdOverlap';

beforeAll(loadHoldModels, 120000);

describe('REEFSCAPE robots hold their pieces', () => {
  // The whole sweep (intake, handoff, every level, REEF, NET, PROCESSOR) is in tests/slow/reefscape-piece-hold.test.ts.
  it.each(season.teamRobots!.map((t) => t.id))('%s carries CORAL and ALGAE in its mechanism, through nothing and touching it', (id) => {
    const { report, problems } = measureHold(id, ['stow', 'algae', 'both']);
    expect(problems).toEqual([]); expect(Object.keys(report)).toContain('stow:coral');
    for (const [state, r] of Object.entries(report)) {
      expect(r.through, `${id} ${state}: ${r.by}`).toBeLessThan(id === 'quixilver-604-2025' ? 0.015 : 0.0105);
      expect(r.air, `${id} ${state} in the air`).toBeLessThan(0.03);
    }
  }, 120000);
});

describe('2056 LIGHTNING', () => {
  const config = season.teamRobots!.find((t) => t.id === 'lightning-2056')!.config;
  /** The floor intake's front roller, from the anchor the CORAL is taken at: how far it reaches past the back of the robot. */
  const reach = (sim: { robot: { visual: THREE.Object3D; modelIntakeAnchor?: THREE.Object3D } }) => -sim.robot.visual.worldToLocal(sim.robot.modelIntakeAnchor!.getWorldPosition(new THREE.Vector3())).x;

  it('keeps its intake down while a CORAL passes through it, then stows it', () => {
    const seen: Record<string, number[]> = {};
    playHoldStates(RAPIER, config, ['floor'], (sim, tag) => { (seen[tag] ??= []).push(reach(sim)); }, () => undefined, (s) => { if (s.startsWith('!!')) throw new Error(s); }, false);
    const down = seen.floor[0];
    expect(seen.handoff.length).toBeGreaterThan(20);
    expect(Math.min(...seen.handoff)).toBeGreaterThan(down - 0.02);
    expect(seen['stow-after'].at(-1)!).toBeLessThan(down - 0.1);
  }, 60000);

  it('carries ALGAE in the claw with a CORAL waiting in the cradle', () => {
    let claw = Infinity, cradle = new THREE.Vector3();
    playHoldStates(RAPIER, config, ['both'], (sim, tag) => {
      if (tag !== 'both') return;
      const held = (sim.rules as unknown as { heldVisuals: Map<number, Record<'coral' | 'algae', THREE.Mesh>> }).heldVisuals.get(0)!; sim.robot.visual.updateMatrixWorld(true);
      claw = held.algae.getWorldPosition(new THREE.Vector3()).distanceTo(sim.robot.modelAlgaeAnchor!.getWorldPosition(new THREE.Vector3()));
      cradle = sim.robot.visual.worldToLocal(held.coral.getWorldPosition(new THREE.Vector3()));
    }, () => undefined, () => undefined, false);
    expect(claw).toBeLessThan(0.05);
    expect(cradle.y).toBeLessThan(0.45); expect(Math.abs(cradle.x)).toBeLessThan(0.3); expect(Math.abs(cradle.z)).toBeLessThan(0.05);
  }, 60000);
});
