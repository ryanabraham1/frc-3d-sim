import * as THREE from 'three';
import { mat } from '../models';
import { sign, type SignItem } from '../signs';
import { repaint } from './repaint';
import { onto } from './reefscapeTrim';

/**
 * 5940 Taiyaki finish, from the match photos 9RXJcPw and I7UkSLJ (TBA 2025) and cd0 (reveal thread): the folded shield on the
 * left (-Z) front corner is dark smoked polycarbonate, with "TAIYAKI" stepping down the outer edge of its front face over the
 * white outline of the fish cake, and white sponsor prints on the lower half of its side face (layout of I7UkSLJ; cd0 has the
 * same names in another order). The two small orange plates of the export beside the intake hinge, and the tubes behind them, touch nothing, swing out in
 * mid-air with the stowed intake and are in no photo: hidden. [EST]: the shield's tint.
 */
export function dress5940(root: THREE.Object3D): void {
  const smoke = mat(0x2a2b2e, { metal: 0, rough: .18, opacity: .74 }), w = '#eceded';
  root.getObjectByName('intake')?.traverse((o) => { if (o.name === 'mesh_91') o.visible = false; });
  repaint(root, 'intake', '', (b, c) => b.min.x > -.36 && b.max.x < -.27 && b.min.y > .14 && b.max.y < .18 && Math.abs(c.z) > .34 ? 'hide' : undefined);
  repaint(root, 'frame', '', (b) => b.min.x > 0 && b.max.y - b.min.y > .7 && b.max.y < .85 && b.max.x - b.min.x > .35 && b.max.z - b.min.z > .26 ? smoke : undefined);
  onto(root, 'frame', (g) => {
    const at = (z: number, y: number) => ({ x: -.225 - z, y: y - .55 }), F = at(-.176, .49);
    const letters: SignItem[] = ([['T', .174, .8], ['A', .19, .747], ['I', .205, .687], ['Y', .222, .634], ['A', .24, .58], ['K', .257, .522], ['I', .267, .466]] as const)
      .map(([t, z, y]) => ({ t, ...at(-z, y), h: .044, w: .034, color: w, style: '900' }));
    sign(g, .23, .6, { x: .3716, y: .55, z: -.225, rotY: Math.PI / 2 }, [...letters,
      { shape: 'oval', x: F.x - .012, y: F.y, h: .066, w: .078, color: w, line: .003 }, { shape: 'oval', x: F.x - .033, y: F.y + .01, h: .016, w: .016, color: w, line: .0025 },
      { poly: [[-.012, 0], [.02, .026], [.012, 0], [.02, -.026]], x: F.x + .038, y: F.y + .004, h: .05, color: w, line: .003 },
      { poly: [[-.022, -.004], [-.004, .012], [.02, .002]], x: F.x - .01, y: F.y + .034, h: .02, color: w, line: .0025 },
      { shape: 'oval', x: F.x - .008, y: F.y - .012, h: .018, w: .02, color: w, line: .0025 }, { shape: 'oval', x: F.x + .008, y: F.y + .008, h: .014, w: .016, color: w, line: .002 },
    ], { name: 'taiyaki-print' });
    const lean = Math.atan(.189), side = new THREE.Group(); g.add(side);
    side.matrix.makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, Math.cos(lean), Math.sin(lean)), new THREE.Vector3(0, Math.sin(lean), -Math.cos(lean))).setPosition(.185, .3, -.3455);
    side.matrix.decompose(side.position, side.quaternion, side.scale);
    sign(side, .34, .22, { x: 0, y: 0, z: 0 }, [
      { shape: 'oval', x: .02, y: .08, h: .042, w: .04, color: w }, { shape: 'leaf', x: .025, y: .104, h: .014, w: .01, color: w }, { t: 'COMCAST', x: .1, y: .078, h: .019, w: .1, color: w, style: '500' },
      { t: 'ERIK’S', x: -.12, y: .022, h: .021, w: .08, color: w, style: '900', font: 'Georgia, serif' }, { t: 'DELICAFE', x: -.12, y: .003, h: .008, w: .05, color: w },
      { shape: 'box', x: -.048, y: .03, h: .04, w: .045, color: w }, { t: 'PG&E', x: -.048, y: -.001, h: .013, w: .045, color: w },
      { t: 'KC', x: .02, y: .032, h: .034, w: .046, color: w, style: '900' }, { t: 'KC TOOL', x: .02, y: .005, h: .009, w: .045, color: w },
      { t: 'LGB', x: .105, y: .028, h: .036, w: .075, color: w, style: 'italic 900' },
      { shape: 'gear', x: -.12, y: -.038, h: .05, color: w }, { t: 'WCP', x: -.12, y: -.038, h: .011, w: .028, color: '#202124' },
      { t: 'CAPRICORN', x: -.035, y: -.026, h: .015, w: .1, color: w, style: '500' }, { t: 'ORACLE', x: .085, y: -.014, h: .018, w: .1, color: w },
      { t: 'INTUITIVE', x: -.005, y: -.082, h: .02, w: .14, color: w, style: '400' },
      { shape: 'ring', x: .05, y: -.055, h: .038, w: .036, color: w }, { shape: 'box', x: .115, y: -.045, h: .032, w: .034, color: w }, { t: 'designtech', x: .115, y: -.075, h: .013, w: .075, color: w },
    ], { name: 'shield-sponsors' });
  });
}
