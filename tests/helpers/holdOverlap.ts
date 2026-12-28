import { readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { HeadlessSim } from '../../src/engine/testing/headless';
import { CAD_2025_MODEL_IDS, decodeCadModel, setCadModelsEnabled } from '../../src/engine/robot/cadModels';
import { reefscape2025 as season } from '../../src/seasons/2025-reefscape';
import * as C from '../../src/seasons/2025-reefscape/constants';
import { playHoldStates } from './holdStates';
import { drawnParts, reaches, skinGap, type PieceShape } from './pieceOverlap';

export interface HoldReport { /** Deepest part of the robot in the piece, leaving out its gripper and rollers (m). */ through: number; by: string; /** Furthest the piece was from both the robot and the floor (m). */ air: number; frames: number }
const CORAL: PieceShape = { kind: 'tube', radius: C.CORAL_RADIUS, half: C.CORAL_LENGTH / 2 }, BALL: PieceShape = { kind: 'ball', radius: C.ALGAE_RADIUS };

export async function loadHoldModels(): Promise<void> {
  await RAPIER.init(); setCadModelsEnabled(true);
  for (const id of CAD_2025_MODEL_IDS) { const b = readFileSync(`public/models/robots/2025/${id}.glb`); await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
}

/**
 * Plays a REEFSCAPE team robot through `states` and measures each piece it holds against the drawn triangles, per
 * `state:piece`. The model is not welded (`optimizeVisual`), which would hide which parts belong to the gripper; the geometry
 * is the same.
 */
export function measureHold(id: string, states: readonly string[]): { report: Record<string, HoldReport>; problems: string[] } {
  const config = season.teamRobots!.find((t) => t.id === id)!.config, report: Record<string, HoldReport> = {}, problems: string[] = [], parts = new WeakMap<HeadlessSim, THREE.Mesh[]>();
  playHoldStates(RAPIER, config, states, (sim, tag, deep) => {
    if (!deep) return;
    const held = (sim.rules as unknown as { heldVisuals: Map<number, Record<'coral' | 'algae', THREE.Mesh>> }).heldVisuals.get(0)!, v = sim.robot.visual; v.updateMatrixWorld(true);
    let ps = parts.get(sim); if (!ps) parts.set(sim, ps = drawnParts(v));
    for (const kind of ['coral', 'algae'] as const) {
      const mesh = held[kind]; if (!mesh.visible) continue;
      const at = mesh.matrixWorld.clone(), shape = kind === 'algae' ? BALL : CORAL, o = report[`${tag}:${kind}`] ??= { through: 0, by: '', air: 0, frames: 0 }; o.frames++;
      if (kind === 'algae' && mesh.userData.gripShift && mesh.userData.gripDents) at.multiply(new THREE.Matrix4().makeTranslation((mesh.userData.gripShift as THREE.Vector3).clone().multiplyScalar(mesh.userData.gripBlend ?? 0)));
      const tool = (kind === 'algae' ? sim.robot.modelAlgaeAnchor ?? sim.robot.modelHeldAnchor : sim.robot.modelHeldAnchor)?.parent;
      const grips = (m: THREE.Object3D) => { for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p === tool || p.userData.spins) return true; return false; };
      for (const r of reaches(ps.filter((m) => !grips(m)), at, shape, 0.004)) if (r.depth > o.through) { o.through = r.depth; o.by = r.mesh.name || r.mesh.parent?.name || r.mesh.geometry.type; }
      const p = new THREE.Vector3().setFromMatrixPosition(at), a = new THREE.Vector3(0, 1, 0).transformDirection(at);
      const low = p.y - (kind === 'algae' ? C.ALGAE_RADIUS : Math.abs(a.y) * C.CORAL_LENGTH / 2 + Math.sqrt(Math.max(0, 1 - a.y * a.y)) * C.CORAL_RADIUS);
      if (tag !== 'station' && low > 0.03) o.air = Math.max(o.air, Math.min(low, skinGap(ps, at, shape)));
    }
  }, () => undefined, (s) => { if (s.startsWith('!!')) problems.push(s); }, false);
  return { report, problems };
}
