import type * as THREE from 'three';
import { box, mat } from '../models';
import { energyChain } from '../../../seasons/2025-reefscape/teamPartKit';
import { repaint } from './repaint';
import { onto, polycarb, refinish } from './reefscapeTrim';

/**
 * 422 Wisp finish, from the pit photos 3K2rBRa and CobOgYC (TBA 2025): bare silver elevator, clear polycarbonate funnel and
 * intake side plates, green manipulator wheels, and the two black energy chains the CAD release leaves out, on the left (-Z):
 * one climbs the outside of the upright from the deck and bends over the top; the other hangs behind it in a loop from the top
 * down to the funnel and carries the wires to the second stage. [EST]: chain section and exact ends.
 * The red and blue tape on the funnel differs between the two photos, so it is left out; so is the plain carbon intake roller
 * of CobOgYC (the CAD release and 3K2rBRa have the star wheels or show no roller).
 * Returns the chain's update for the second stage's height.
 */
export function dress422(root: THREE.Object3D): (stage: number) => void {
  const clear = polycarb(.24), alu = mat(0xc6ccd2, { metal: .6, rough: .34 }), green = mat(0x62c832, { metal: 0, rough: .55 }), black = mat(0x131416, { metal: 0, rough: .8 });
  repaint(root, 'frame', '', (b) => {
    const x = b.max.x - b.min.x, y = b.max.y - b.min.y, z = b.max.z - b.min.z;
    if (b.max.x < .03 && x > .27 && y > .27 && z > .19) return clear; // the V's sheets and the tape on them
    return undefined;
  });
  repaint(root, 'intake', '', (b) => b.max.z - b.min.z < .007 && b.max.y - b.min.y > .4 ? clear : undefined);
  repaint(root, 'effector', '', (b) => Math.abs(b.max.x - b.min.x - .076) < .002 && Math.abs(b.max.y - b.min.y - .076) < .002 && b.max.z - b.min.z < .03 ? green : undefined);
  for (const n of ['elevator-stage', 'elevator-stage-2', 'carriage', 'frame']) refinish(root, n, [[0xe7e7e7, alu]]);
  const TOP = .925, Z = -.234;
  let chain: ReturnType<typeof energyChain> | undefined;
  onto(root, 'frame', (g) => {
    // Outside strand: deck to top, then over the corner to the loop's fixed end.
    const link = (x: number, y: number, a: number) => { const m = box(g, .021, .017, .034, black, x, y, Z); m.rotation.z = a; };
    for (let y = .1; y < TOP + .02; y += .0205) link(.128, y, 0);
    for (let i = 1; i < 6; i++) { const a = i * Math.PI / 6; link(.1015 + .0265 * Math.cos(a), TOP + .02 + .0265 * Math.sin(a), a); }
    box(g, .055, .012, .03, alu, .115, .105, Z + .012); box(g, .07, .05, .004, alu, .1, TOP - .035, Z + .0195); box(g, .05, .022, .006, alu, .12, .5, Z + .02);
    chain = energyChain(g, { fixed: [.075, TOP + .02, Z], len: 1.0, gap: -.11, w: .034, t: .021, fill: .86, m: black });
  });
  // The moving end is clamped to the second stage's top, passing behind the upright.
  onto(root, 'elevator-stage', (g) => { box(g, .13, .012, .02, alu, .035, .93, -.19); box(g, .03, .03, .045, alu, -.03, .925, -.21); });
  return (stage) => chain!.set(TOP + stage);
}
