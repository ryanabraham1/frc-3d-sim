import type * as THREE from 'three';
import { poseKey } from '../render/mergeStatic';
import type { PlaceAnim, RobotAnimState, RobotModel } from './models';

/**
 * Every state a team model can be asked to show, for finding the parts that move before the rest is baked together.
 * A part that only moves in a state missing here is welded to the frame in matches (and nowhere else), so a new field of
 * `RobotAnimState` or `PlaceAnim` needs an entry. `tests/model-probe.test.ts` drives every robot's CAD through random
 * states and fails when one moves a part these didn't.
 */
const stow: PlaceAnim = { height: 0.45, forward: 0.3, level: 1 };
export const MODEL_PROBES: readonly Partial<RobotAnimState>[] = [
  { enabled: false }, { enabled: true }, { intaking: true }, { firing: 1, aiming: true, hood: 0.45 }, { aiming: true, hood: 1.35 },
  { passing: true }, { climb: 1 }, { climb: 0.25 }, { blocker: 1 }, { fill: 0.5 }, { fill: 1 },
  { vx: 2, omega: 1.5 }, { vz: 2, omega: -1.5 },
  // Season AMP deployment, a held piece while collecting, feeding from a full hopper, a robot switched off with its intake out.
  { amp: true }, { amp: true, passing: true, fill: 1 }, { amp: false, aiming: true, fill: 1 }, { intaking: true, fill: 1 }, { intaking: true, firing: 1, aiming: true, fill: 1 },
  // Scoring or collecting while hanging (6328's TRAP backpack).
  { climb: 0.25, aiming: true, firing: 1, fill: 1 }, { climb: 0.25, passing: true, amp: true, fill: 1 }, { climb: 1, intaking: true },
  { enabled: false, deployed: true, fill: 1 }, { upx: 0.5, upy: 0.8, upz: 0.3 },
  { roofUp: 0, fill: 1 }, { roofUp: 0.5, intaking: true },
  { place: { height: 1.7, forward: 0.6, level: 4, side: 0 } }, { place: { height: 1.2, forward: 0.5, level: 3, side: 1 } },
  { place: { height: 1.2, forward: 0.5, level: 3, side: -1 } }, { place: { height: 1.0, forward: 0.5, level: 2, side: 2 } },
  { place: { height: 0.45, forward: 0.3, level: 1, handoff: 0.5 } },
  // CORAL: taken in, passed up, held, driven out.
  { intaking: true, place: { ...stow, handoff: 0.2 } }, { place: { ...stow, handoff: 0.9, coral: true } }, { fill: 1, place: { ...stow, coral: true } },
  ...[1, 2, 3, 4].map((level) => ({ firing: 1, fill: 1, place: { height: 0.4 + level * 0.35, forward: 0.6, level, coral: true, eject: 0.5 } })),
  // ALGAE: off the carpet, off the REEF, carried (with and without a CORAL), to the PROCESSOR and the NET.
  { intaking: true, place: { ...stow, algaeMode: true } }, { intaking: true, place: { ...stow, algaeMode: true, reach: 'floor' } },
  { intaking: true, fill: 1, place: { ...stow, algaeMode: true, reach: 'floor', algae: true } }, { intaking: true, fill: 0.5, place: { ...stow, algaeMode: true, reach: 'floor', coral: true } },
  { intaking: true, place: { height: 0.9, forward: 0.6, level: 2, algaeMode: true } }, { intaking: true, fill: 1, place: { height: 1.3, forward: 0.6, level: 3, algaeMode: true, algae: true } },
  { fill: 1, place: { ...stow, algae: true, carry: true } }, { fill: 1, place: { ...stow, algae: true, carry: true, coral: true } },
  { passing: true, fill: 1, place: { height: 0.6, forward: 0.5, level: 1, algae: true, reach: 'proc' } }, { firing: 1, passing: true, place: { height: 0.6, forward: 0.5, level: 1, algae: true, reach: 'proc', eject: 0.5 } },
  { fill: 1, place: { height: 1.9, forward: 0.4, level: 4, algae: true } }, { firing: 1, place: { height: 1.9, forward: 0.4, level: 4, algae: true, eject: 0.5 } },
  { aiming: true }, { enabled: false },
];

/** A full state from what a probe names; everything else is an enabled robot standing still. */
export function probeState(p: Partial<RobotAnimState>, hood: number, time: number, dt = 0.1): RobotAnimState {
  return { enabled: true, intaking: false, firing: 0, passing: false, aiming: false, hood, fill: 0, climb: 0, blocker: 0, place: null, vx: 0, vz: 0, omega: 0, ...p, time, dt };
}

/** Nodes of `base` (their poses as built) that move or switch on or off in any state, part-way through a motion included. */
export function movedNodes(model: RobotModel, base: ReadonlyMap<THREE.Object3D, string>, hood: number): Set<THREE.Object3D> {
  const moved = new Set<THREE.Object3D>();
  // The pose each node had at the last check, as plain numbers: most nodes never change, and comparing those is cheap.
  const still = new Map([...base].map(([o, key]) => [o, { key, last: new Float64Array(11).fill(NaN) }]));
  let time = 0;
  for (const p of MODEL_PROBES) for (let i = 1; i <= 12; i++) {
    model.update(probeState(p, hood, time += 0.1));
    if (i % 4 && i !== 1) continue;
    for (const [o, s] of still) {
      const { position: p, quaternion: q, scale: c } = o, l = s.last, v = o.visible ? 1 : 0;
      if (l[0] === p.x && l[1] === p.y && l[2] === p.z && l[3] === q.x && l[4] === q.y && l[5] === q.z && l[6] === q.w && l[7] === c.x && l[8] === c.y && l[9] === c.z && l[10] === v) continue;
      if (poseKey(o) !== s.key) { moved.add(o); still.delete(o); continue; }
      l[0] = p.x; l[1] = p.y; l[2] = p.z; l[3] = q.x; l[4] = q.y; l[5] = q.z; l[6] = q.w; l[7] = c.x; l[8] = c.y; l[9] = c.z; l[10] = v;
    }
  }
  return moved;
}
