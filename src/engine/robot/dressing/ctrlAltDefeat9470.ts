import * as THREE from 'three';
import { box, mat } from '../models';
import { repaint } from './repaint';

/**
 * 9470 CTRL+ALT+DEFEAT dressing, read off TBA 2026 studio photos refs/9470-2026 (sheet.jpg, blue and red bumpers): the tall
 * sheet beside each end of the drum is clear polycarbonate with the lattice plate and belts showing through. The export
 * has only the left one, in the frame's swatch; the red-bumper photo shows the same sheet in front of the gold wheel on the
 * right. The studio photos' hopper lid (clear sheet, printed drawing, two black strap handles) is not drawn: this
 * robot's config has a net that FUEL lifts well above it.
 */
export function dress9470(root: THREE.Object3D): void {
  const clear = mat(0xb6c1ca, { metal: 0, rough: .1, opacity: .26 }), black = mat(0x17181a, { rough: .6 });
  repaint(root, 'frame', '0.945098', (b, c) => c.z < -.34 && b.max.z - b.min.z < .006 && b.max.y - b.min.y > .4 ? clear : undefined);
  const g = new THREE.Group(); g.name = 'shooter-side-sheet'; root.add(g);
  const pane = box(g, .241, .496, .003, clear, .1875, .292, .3495); pane.castShadow = false;
  // Standoffs to the lattice plate.
  for (const [x, y] of [[.085, .13], [.29, .13], [.085, .50], [.29, .515]]) { const p = box(g, .012, .012, .042, black, x, y, .33); p.userData.fuelNoContact = true; }
}
