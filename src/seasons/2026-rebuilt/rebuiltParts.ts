import type * as THREE from 'three';
import { approach, flowAt, type ModelKit, type RobotAnimState } from '@engine/robot/models';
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
export function latchDeploy(state: { v: number }, s: RobotAnimState): number {
  state.v = approach(state.v, s.enabled || state.v > 0.95 ? 1 : 0, 4, s.dt);
  return state.v;
}

export function flywheelSpeed(s: RobotAnimState): number {
  return s.enabled ? 45 + 45 * s.firing : 0;
}
