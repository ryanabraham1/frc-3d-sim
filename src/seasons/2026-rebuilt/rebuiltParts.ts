import type { Joint } from '@engine/robot/scoringReadiness';
import * as THREE from 'three';
import { approach, decal, flowAt, roller, type ModelKit, type RobotAnimState } from '@engine/robot/models';
import { inch } from '@engine/units';

/** Small pieces the 2026 team robot models share. */

export const FUEL = 0xf7cd1c;
/** Dye-rotor feed: round the plate, along the spiral, up the tower and into the turret's shooter wheel. */
export function dyeFeed(k: ModelKit, dye: { feed(r: number): THREE.Vector3[] }, wheel: THREE.Object3D): () => THREE.Vector3[] {
  return () => [...dye.feed(FUEL_R), flowAt(k, wheel, -0.06, 0, 0), flowAt(k, wheel, 0.03, 0.03, 0)];
}

/** FUEL radius (5.91 in ball) for piece-flow paths. */
export const FUEL_R = inch(5.91) / 2;


/** Intakes that latch down at the start of the match (and stay down) — 4414 and 1690 both deploy once. */
/** `joint`: a team's published intake speed (`deployJoint`); without one it eases out [EST]. */
export function latchDeploy(state: { v: number; out?: boolean; joint?: Joint }, s: RobotAnimState): number {
  if (state.v > 0.95) state.out = true;
  const goal = s.enabled || state.out ? s.out ?? 1 : 0;
  state.v = state.joint ? state.joint(state.v, goal, s.dt) : approach(state.v, goal, 4, s.dt);
  return state.v;
}

export function flywheelSpeed(s: RobotAnimState): number {
  return s.enabled ? 45 + 45 * s.firing : 0;
}

/** Knurled roller: a dark drum with raised rings, a hex shaft and end caps. */
export function knurled(parent: THREE.Object3D, r: number, length: number, m: THREE.Material, ringM: THREE.Material, x: number, y: number): THREE.Group {
  const g = roller(parent, r, length, m, x, y);
  const ring = new THREE.InstancedMesh(new THREE.TorusGeometry(r, .0012, 5, 20), ringM, Math.floor(length / .018));
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < ring.count; i++) ring.setMatrixAt(i, m4.makeTranslation(0, 0, -length / 2 + .009 + i * .018));
  g.add(ring);
  return g;
}

/** One line of white print on a hopper panel, at (u, v) from the panel's middle and foot, as it is read. */
export interface Print { text: string; u: number; v: number; w: number; h: number; font?: string }
/** Print a panel; `place` maps its (u, v) to the robot frame. */
export function print(parent: THREE.Object3D, list: Print[], place: (u: number, v: number) => [number, number, number], rotY: number): void {
  for (const p of list) {
    const [x, y, z] = place(p.u, p.v), px = Math.round(256 * p.h / p.w * .8);
    const font = p.font === 'black' ? `900 ${px}px Arial, sans-serif` : p.font === 'serif' ? `bold ${px}px Georgia, serif` : `bold ${px}px system-ui, sans-serif`;
    decal(parent, p.text, { w: p.w, h: p.h, x, y, z, rotY, font });
  }
}
