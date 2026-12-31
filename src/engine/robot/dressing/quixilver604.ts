import * as THREE from 'three';
import { mat } from '../models';
import { sign, type SignItem } from '../signs';
import { meshes } from './trim';
import { onto } from './reefscapeTrim';

/**
 * 604 Quixilver (2025) finish, from the match photo TVqji3Z (TBA 2025): bare aluminium elevator, arm and frame tubes (the
 * restored tubes of the export reflect the dark sky and look black; the blue on the inner stage in the photo is field light),
 * and the gold sponsor prints on the front of the black funnel panel. Only the prints the photo shows are drawn: the panel's
 * other half is hidden behind the lift there. A two-line private dedication under them is left out.
 */
export function dress604(root: THREE.Object3D): void {
  const alu = mat(0xc3c9d0, { metal: .55, rough: .38 }), gold = '#c79a35', serif = 'italic 500';
  for (const o of meshes(root)) if (o.name.startsWith('restored-tube')) o.material = alu;
  const items: SignItem[] = [
    { shape: 'oval', x: .23, y: .118, h: .044, w: .042, color: gold }, { shape: 'leaf', x: .236, y: .147, h: .016, w: .012, color: gold },
    { shape: 'box', x: .012, y: .052, h: .024, w: .03, color: gold }, { t: 'NVIDIA', x: .012, y: .03, h: .012, w: .05, color: gold },
    { t: 'INTUITIVE', x: .115, y: .048, h: .016, w: .12, color: gold, style: '400' },
    { t: 'Almaden Valley', x: .09, y: .008, h: .024, w: .16, color: gold, style: serif, font: 'Georgia, serif' }, { t: "WOMEN'S CLUB", x: .09, y: -.014, h: .009, w: .09, color: gold },
    { t: 'H', x: .222, y: .002, h: .036, w: .04, color: gold, style: '900' },
    { t: '100', x: .1, y: -.108, h: .014, w: .05, color: gold, style: '900' }, { t: 'BLACK', x: .1, y: -.123, h: .014, w: .07, color: gold, style: '900' }, { t: 'MEN', x: .1, y: -.138, h: .014, w: .055, color: gold, style: '900' },
    { shape: 'ring', x: .185, y: -.133, h: .03, w: .034, color: gold }, { t: 'PE', x: .185, y: -.133, h: .014, w: .02, color: gold },
    { shape: 'gear', x: .243, y: -.118, h: .034, color: gold }, { t: 'WCP', x: .243, y: -.118, h: .008, w: .02, color: '#17181a' },
    { t: 'fabworks', x: .235, y: -.158, h: .014, w: .075, color: gold },
  ];
  onto(root, 'frame', (g) => { // the panel leans back 2.7 degrees
    const face = new THREE.Group(); face.position.set(.0085, .86, 0); face.rotation.z = .0472; g.add(face);
    sign(face, .56, .4, { x: 0, y: 0, z: 0, rotY: Math.PI / 2 }, items, { name: 'funnel-sponsors' });
  });
}
