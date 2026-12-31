import type * as THREE from 'three';
import { box, mat } from '../models';
import { ledStrip } from '../signs';
import { cyl } from '../../../seasons/2026-rebuilt/photoParts';
import { repaint } from './repaint';
import { flag, onto, refinish } from './reefscapeTrim';

/**
 * 118 FIREFLY finish, from TBA photos SAXPusa, kCB53Dr, ymdddyl (matches), xpiCM7w (studio) and the Milstein photo (cd0):
 * gold anodised elevator uprights, brackets, arm truss and ramp; every plate, cover and the ALGAE horns painted white; black
 * swerve motors; a US flag on each intake side plate with the stars toward the front; blue LED strips up the outside of both
 * uprights; the front ALGAE arms are bare white tubes with gold end caps. The CAD gives those arms black side webs and pads, which
 * no photo shows, so they are hidden. [EST]: LED ends, tube length.
 */
export function dress118(root: THREE.Object3D): void {
  const gold = mat(0xc08a26, { metal: .55, rough: .38 }), white = mat(0xf1f2f2, { metal: .05, rough: .5 }), alu = mat(0xb9c0c7, { metal: .6, rough: .36 }), black = mat(0x141517, { metal: .1, rough: .6 });
  for (const name of ['frame', 'elevator-stage']) root.getObjectByName(name)?.traverse((o) => {
    if (/(STAT|SLIDE)_(RAIL|LADDER)/.test(o.name)) (o as THREE.Mesh).material = gold;
  });
  repaint(root, 'frame', '', (b, c) => Math.abs(c.x) > .24 && Math.abs(c.z) > .24 && b.min.y > .12 && b.max.y > .2 && b.max.y < .24 && b.max.x - b.min.x < .07 ? black : undefined);
  refinish(root, undefined, [[0xcc8a00, gold], [0xfffff2, white]]);
  refinish(root, 'frame', [[0xdddfe3, white]]); refinish(root, 'intake', [[0xdddfe3, alu]]); refinish(root, 'carriage', [[0xdddfe3, white]]);
  refinish(root, 'effector', [[0xdddfe3, white]]); refinish(root, 'climber', [[0xdddfe3, white]]); refinish(root, 'climber-latch', [[0xdddfe3, white]]); refinish(root, 'elevator-stage', [[0xdddfe3, alu]]);
  // Front ALGAE arms: tubes only.
  repaint(root, 'algae-intake', '', (b) => (b.max.x > .6 && b.max.z - b.min.z < .003) || (b.max.x > .48 && b.min.x > .34 && Math.abs(b.max.z - b.min.z - .053) < .003) ? 'hide' : undefined);
  onto(root, 'algae-intake', (g) => {
    for (const s of [-1, 1]) {
      const a = Math.atan2(.187, .281), len = .4, x = .388, y = .176, t = cyl(g, .0165, len, white, x + Math.cos(a) * len / 2, y + Math.sin(a) * len / 2, s * .1805, 'x', 18);
      t.rotation.z = a - Math.PI / 2;
      const cap = cyl(g, .0168, .012, gold, x + Math.cos(a) * (len + .005), y + Math.sin(a) * (len + .005), s * .1805, 'x', 18); cap.rotation.z = a - Math.PI / 2;
      const cuff = cyl(g, .0178, .075, alu, x + Math.cos(a) * .03, y + Math.sin(a) * .03, s * .1805, 'x', 18); cuff.rotation.z = a - Math.PI / 2;
    }
  });
  onto(root, 'frame', (g) => {
    flag(g, .106, { x: -.205, y: .255, z: .3762 }, 'right');
    flag(g, .106, { x: -.205, y: .255, z: -.3762, rotY: Math.PI }, 'left');
    for (const s of [-1, 1]) {
      box(g, .014, .34, .004, white, -.05, .8, s * .2052);
      ledStrip(g, [[-.05, .635, s * .2095], [-.05, .965, s * .2095]], 0x3f6bff, { tape: 0x4a78ff, r: .0055, pitch: .012 });
    }
  });
}
