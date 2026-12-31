import * as THREE from 'three';
import { box, mat, type ModelKit } from '../models';
import { gapBumper } from '../signs';
import { paint, screws, spaced } from './trim';

/**
 * 3256 dressing, read off the team's two studio photos (TBA 2026 CCqsYV9, red bumpers; LNUcmur, blue): the bumper is split in
 * the shooter-end face right beside the turret tower, with the number on the tower-side piece; a white LED strip runs up the
 * shooter-end face of the free front corner post; that post, the tower truss and the printed brackets are black (the CAD's
 * blue and pink are part swatches). The CAD's loose bumper board on one side sticks out of the drawn bumper and is hidden.
 * [EST] gap 0.14 m wide, from z = -.105 to +.035: scaled from both photos with the perspective taken out.
 */
export function dress3256(root: THREE.Object3D, k: ModelKit): void {
  gapBumper(k.visual, k.config, k.mats.bumper, 1, .07, -.035);
  const black = mat(0x17181a, { metal: .45, rough: .5 }), print = mat(0x1b1c1e, { metal: 0, rough: .75 });
  paint(root.getObjectByName('mesh_7'), black);
  for (const n of ['mesh_17', 'mesh_45', 'mesh_78']) paint(root.getObjectByName(n), print);
  const board = root.getObjectByName('mesh_39'); if (board) board.visible = false;
  // Unlit in both photos: white tape with tan chips.
  const x = .3435, z = -.3305;
  const tape = box(root, .0016, .34, .012, mat(0xf4f3ee, { metal: 0, rough: .6 }), x + .0006, .325, z); tape.name = 'aimbot-led-strip'; tape.userData.fuelNoContact = true;
  screws(root, spaced([x, .16, z], [x, .49, z], .0165), [1, 0, 0], mat(0xc79a5c, { metal: 0, rough: .6 }), .0028);
}
