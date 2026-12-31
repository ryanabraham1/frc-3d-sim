import type * as THREE from 'three';
import * as T from 'three';
import { box, mat } from '../models';
import { ledStrip } from '../signs';
import { energyChain } from '../../../seasons/2025-reefscape/teamPartKit';
import { repaint, repaintFaces } from './repaint';
import { onto, polycarb } from './reefscapeTrim';

/**
 * 1706 Singularity finish, from the pit footage of Behind the Bumpers (youtu.be/SvBYbyf57zo, 720p, the last half minute):
 * clear funnel and electronics covers, silver perforated climber fingers, addressable LED strips up both elevator uprights
 * and round the funnel's edge (they show purple, then blue), and two black energy chains on the front of the left (-Z) upright,
 * each bent over the top in an arch: one runs from the frame to the second stage, one from there to the third.
 * [EST]: chain section and clamp heights, and the rear lower cover being clear (the video never shows the back).
 * Returns the chains' update for the lift height.
 */
export function dress1706(root: THREE.Object3D): (rise: number) => void {
  const clear = polycarb(.26), alu = mat(0xb9bfc5, { metal: .6, rough: .36 }), black = mat(0x141517, { metal: 0, rough: .8 }), LED = 0x9a4dff;
  repaintFaces(root, 'frame', '0.9', (c) => c.x < .03 && c.x > -.34 && c.y > .45 && c.y < .84 && Math.abs(c.z) > .1 ? clear : undefined);
  repaint(root, 'frame', '', (b) => {
    const x = b.max.x - b.min.x, y = b.max.y - b.min.y, z = b.max.z - b.min.z;
    if (b.max.x < -.33 && x < .02 && y > .2 && z > .4) return clear;
    if (x > .25 && y > .24 && b.max.y < .36 && z > .2 && z < .32 && b.max.x < 0) return clear;
    return undefined;
  });
  root.getObjectByName('climber')?.traverse((o) => { if (o.name === 'mesh_33_14') (o as THREE.Mesh).material = alu; });
  const X = .131, len1 = 1.08, len2 = 1.0, y1 = .36, y2 = .4;
  // An arch is the hanging chain turned upside down.
  const arch = (g: THREE.Object3D, fixed: [number, number, number], len: number, gap: number) => {
    const f = new T.Group(); f.rotation.x = Math.PI; g.add(f);
    const c = energyChain(f, { fixed: [fixed[0], -fixed[1], -fixed[2]], len, gap: -gap, w: .026, t: .016, along: 'z', fill: .84, m: black });
    return (y: number) => c.set(-y);
  };
  let a!: (y: number) => void, b!: (y: number) => void;
  onto(root, 'frame', (g) => {
    a = arch(g, [X, y1, -.236], len1, .036);
    box(g, .014, .03, .024, alu, .118, y1, -.236); box(g, .012, .02, .024, alu, .118, .62, -.236);
    for (const s of [1, -1]) ledStrip(g, [[.1205, .3, s * .2475], [.1205, .9, s * .2475]], LED, { r: .0048, tape: 0x7a3fe0 });
  });
  onto(root, 'elevator-stage', (g) => {
    box(g, .03, .03, .02, alu, .116, y1, -.2);
    b = arch(g, [X, y2, -.198], len2, .032); box(g, .03, .03, .012, alu, .112, y2 + .05, -.198);
  });
  onto(root, 'elevator-stage-2', (g) => { box(g, .03, .03, .02, alu, .116, y2, -.166); });
  a(y1); b(y2);
  return (rise) => { a(y1 + rise / 3); b(y2 + rise / 3); };
}
