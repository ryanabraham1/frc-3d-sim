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

/** The held ALGAE as it is drawn: pressed in by its gripper, flattened and bulging (`animateAlgaeGrip`), about `centre` in its own frame. */
function drawnBall(mesh: THREE.Mesh, centre: THREE.Vector3): { radius: number; skin: (p: THREE.Vector3) => number } {
  const p = mesh.geometry.getAttribute('position'), dirs = new Float32Array(p.count * 3), r = new Float32Array(p.count), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(centre).multiply(mesh.scale); r[i] = v.length(); v.normalize().toArray(dirs, i * 3); }
  return {
    radius: r.reduce((a, b) => Math.max(a, b), 0),
    skin: (q) => { let best = -Infinity, at = 0; for (let i = 0; i < r.length; i++) { const d = dirs[i * 3] * q.x + dirs[i * 3 + 1] * q.y + dirs[i * 3 + 2] * q.z; if (d > best) { best = d; at = i; } } return r[at]; },
  };
}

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
      const at = mesh.matrixWorld.clone(), centre = new THREE.Vector3(), o = report[`${tag}:${kind}`] ??= { through: 0, by: '', air: 0, frames: 0 }; o.frames++;
      if (kind === 'algae') {
        if (mesh.userData.gripShift && mesh.userData.gripDents) centre.copy(mesh.userData.gripShift as THREE.Vector3).multiplyScalar(mesh.userData.gripBlend ?? 0);
        at.multiply(new THREE.Matrix4().makeTranslation(centre)).scale(new THREE.Vector3(1 / mesh.scale.x, 1 / mesh.scale.y, 1 / mesh.scale.z));
      }
      const ball = kind === 'algae' ? drawnBall(mesh, centre) : null, shape: PieceShape = ball ? BALL : CORAL;
      const tool = (kind === 'algae' ? sim.robot.modelAlgaeAnchor ?? sim.robot.modelHeldAnchor : sim.robot.modelHeldAnchor)?.parent;
      const grips = (m: THREE.Object3D) => { for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p === tool || p.userData.spins) return true; return false; };
      let found = reaches(ps.filter((m) => !grips(m)), at, ball ? { kind: 'ball', radius: ball.radius } : shape, 0.004);
      // Parts that would reach under the widest it is anywhere, against the skin that is really there.
      if (ball) found = reaches(found.filter((r) => r.depth > Math.max(0.01, o.through)).map((r) => r.mesh), at, { kind: 'ball', ...ball }, 0.004);
      for (const r of found) if (r.depth > o.through) { o.through = r.depth; o.by = r.mesh.name || r.mesh.parent?.name || r.mesh.geometry.type; }
      const p = new THREE.Vector3().setFromMatrixPosition(at), a = new THREE.Vector3(0, 1, 0).transformDirection(at);
      const low = p.y - (kind === 'algae' ? C.ALGAE_RADIUS : Math.abs(a.y) * C.CORAL_LENGTH / 2 + Math.sqrt(Math.max(0, 1 - a.y * a.y)) * C.CORAL_RADIUS);
      if (tag !== 'station' && low > 0.03) o.air = Math.max(o.air, Math.min(low, skinGap(ps, at, shape)));
    }
  }, () => undefined, (s) => { if (s.startsWith('!!')) problems.push(s); }, false);
  return { report, problems };
}
