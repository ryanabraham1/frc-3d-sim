import * as THREE from 'three';
import { mat } from '../models';
import { sign } from '../signs';
import { meshes } from './trim';
import { onto } from './reefscapeTrim';

/**
 * 1778 SubZero finish, from the pit photo yfEWDaU (TBA 2025): the claw's four wheels are black (blue in the CAD), and the belly
 * pan is covered by a dark see-through sheet with the white prints "SubZero" (ice cube in front) and "CHILL OUT 1778", read from
 * the intake end, between smaller sponsor names. [EST]: tint of the sheet, exact print sizes.
 */
export function dress1778(root: THREE.Object3D): void {
  const tyre = mat(0x1d1e20, { metal: 0, rough: .85 }), smoke = mat(0x23262a, { metal: 0, rough: .12, opacity: .72 }), w = '#f1f2f2';
  for (const o of meshes(root)) {
    if (o.name === 'mesh_50') o.material = tyre;
    if (o.name === 'mesh_32') { o.material = smoke; o.castShadow = false; }
  }
  onto(root, 'frame', (g) => {
    const top = new THREE.Group(); g.add(top); // the reader stands behind the robot: right = +Z, up = +X
    top.matrix.makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)).setPosition(-.19, .1582, 0);
    top.matrix.decompose(top.position, top.quaternion, top.scale);
    sign(top, .5, .23, { x: 0, y: 0, z: 0 }, [
      { t: 'SubZero', x: .02, y: .005, h: .05, w: .19, color: w, style: 'italic 900' },
      { poly: [[-.5, .28], [0, .5], [.5, .28], [.5, -.28], [0, -.5], [-.5, -.28], [-.5, .28], [0, .05], [.5, .28]].map(([x, y]) => [x * .05, y * .056] as [number, number]), x: -.12, y: .005, h: .056, color: w, line: .006 },
      { poly: [[0, .0028], [0, -.028]], x: -.12, y: .005, h: .056, color: w, line: .006 },
      { t: 'CHILL OUT 1778', x: 0, y: -.055, h: .034, w: .25, color: w, style: '900' },
      { shape: 'bar', x: .045, y: -.082, h: .011, w: .13, color: w }, { t: 'FIRST ROBOTICS COMPETITION', x: .045, y: -.082, h: .007, w: .12, color: '#202226' },
      { shape: 'bar', x: -.05, y: -.098, h: .011, w: .15, color: w }, { t: 'MOUNTLAKE TERRACE HIGH SCHOOL', x: -.05, y: -.098, h: .007, w: .14, color: '#202226' },
      { t: 'ALDERWOOD TERRACE', x: .15, y: .07, h: .012, w: .12, color: w, style: '500' }, { t: 'Rotary', x: .17, y: .05, h: .018, w: .06, color: w, style: '700' },
      { t: 'Edmonds', x: -.15, y: .085, h: .015, w: .07, color: w }, { t: 'School District', x: -.15, y: .067, h: .013, w: .08, color: w },
    ], { name: 'subzero-print' });
  });
}
