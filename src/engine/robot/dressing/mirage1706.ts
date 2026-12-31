import * as THREE from 'three';
import { mat } from '../models';
import { sign } from '../signs';
import { cyl, hardware, line, rivets, type P3 } from '../../../seasons/2026-rebuilt/photoParts';
import { repaint } from './repaint';

/**
 * 1706 MIRAGE dressing, read off TBA 2026 match photo weh70Ff (left side; the only photo): glossy black hopper side plates
 * with white "MIRAGE" and a row of silver rivets, a five-spoke wheel low at the intake end, clear sheets on the turret box,
 * and thick black sleeved cable looms that run from each turret's top roller down its outer side and coil once round the ring.
 * [EST] the right side is taken to match the left; the coil's length. The team's post (CD 522276) speaks of constant-force
 * spring retractors for the looms; the photo does not show them, so they are not drawn.
 */
export function dress1706(root: THREE.Object3D, turrets: { turret: THREE.Object3D; side: 1 | -1 }[]): void {
  const hw = hardware(), black = mat(0x0f1012, { metal: .1, rough: .3 }), clear = mat(0xb4bec6, { metal: 0, rough: .12, opacity: .28 }), sleeve = mat(0x141517, { metal: 0, rough: .85 });
  repaint(root, 'frame', '0.600000', (b, c) => Math.abs(c.z) < .37 || b.max.z - b.min.z > .01 ? undefined : b.max.y - b.min.y > .4 ? black : c.x > .1 ? clear : undefined);
  for (const s of [-1, 1]) {
    sign(root, .21, .044, { x: -.137, y: .377, z: s * .3852, rotY: s < 0 ? Math.PI : 0 }, [{ t: 'MIRAGE', x: 0, y: 0, h: .034, w: .205, style: '700', font: '"Bahnschrift", Arial, sans-serif' }], { name: 'mirage-name' });
    rivets(root, [...line([.018, .536, s * .386], [-.307, .536, s * .386], 8), ...[.44, .415, .39, .365, .32].map((y): P3 => [.02, y, s * .386])], 'z', hw.steel, .0052, .004);
    cyl(root, .02, .004, hw.steel, -.235, .2, s * .386, 'z', 20);
    rivets(root, Array.from({ length: 5 }, (_, i): P3 => [-.235 + Math.cos(i * 1.2566) * .0115, .2 + Math.sin(i * 1.2566) * .0115, s * .3885]), 'z', hw.black, .0055, .002);
  }
  root.updateMatrixWorld(true);
  for (const { turret, side: s } of turrets) {
    const g = new THREE.Group(); g.name = 'mirage-loom'; root.add(g);
    const p = (x: number, y: number, z: number): P3 => [x, y, s * z];
    hw.cable(g, [p(.062, .503, .3), p(.036, .49, .325), p(.034, .45, .338), p(.05, .41, .342), p(.09, .392, .346), p(.14, .386, .348), p(.19, .372, .336), p(.225, .36, .31)], sleeve, .0075);
    hw.cable(g, [p(.075, .508, .16), p(.04, .5, .14), p(.03, .46, .128), p(.05, .41, .115), p(.09, .385, .1), p(.14, .372, .096), p(.2, .362, .104)], sleeve, .0065);
    turret.attach(g);
    // The coil lies on the deck round the ring and dives through it at the inner front.
    hw.cable(root, Array.from({ length: 12 }, (_, i): P3 => { const a = -.9 + i * .21; return [.165 + Math.cos(a) * .118, i > 10 ? .315 : .3565, s * (.2225 + Math.sin(a) * .118)]; }), sleeve, .0075);
  }
}
