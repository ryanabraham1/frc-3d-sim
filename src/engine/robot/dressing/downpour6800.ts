import * as THREE from 'three';
import { mat } from '../models';
import { sign, type SignItem } from '../signs';
import { copyPiece, repaint } from './repaint';

/**
 * 6800 DOWNPOUR dressing, read off TBA 2026 photos KGjbFfs (left side and intake end) and WTOU4cG (match) and the team's
 * reveal (refs/cd-520715): gold DOWNPOUR on the black bar across the hood; the black lattice plate with the gold shield on
 * BOTH sides (the export lacks the left one); BAE SYSTEMS strip low on the left plate, at the intake end; Westbrook Metals
 * in the same place on the right.
 * Left out: the sponsor block of wyRILSQ, which is on the team's earlier turret robot.
 */
const NAME: SignItem[] = [...'DOWNPOUR'].map((t, i) => ({ t, x: -.238 + i * .068, y: 0, h: .05, w: .064, style: '900', font: '"Arial Black", Arial, sans-serif', color: '#d2a24e' }));

export function dress6800(root: THREE.Object3D, hood: THREE.Object3D, bumperTop: number): void {
  const gold = mat(0xc9a03c, { metal: .35, rough: .45 });
  repaint(root, 'frame', '0.207843', (b, c) => c.z < -.348 && b.max.y < .2 ? 'hide' : undefined); // stubs of the missing plate
  copyPiece(root, 'frame', '0.207843', (b, c) => c.z > .345 && b.max.x - b.min.x > .6 && b.max.y - b.min.y > .4, new THREE.Matrix4().makeScale(1, 1, -1));
  // Turned round, not mirrored: the shield reads the same way on both sides.
  copyPiece(root, 'frame', '0.960784', (b, c) => c.z > .353 && b.max.x - b.min.x > .2 && b.max.y - b.min.y > .2, new THREE.Matrix4().makeRotationY(Math.PI).setPosition(.413, 0, -.0032), gold);
  const y = bumperTop + .019;
  sign(root, .175, .026, { x: -.245, y, z: -.3575, rotY: Math.PI }, [{ t: 'BAE SYSTEMS', x: 0, y: 0, h: .0155, w: .16, style: '900', color: '#16171a' }], { background: '#eef0f1', name: 'downpour-bae' });
  sign(root, .15, .034, { x: -.235, y: y + .004, z: .3575 }, [
    ...[-1, 0, 1].map((i): SignItem => ({ shape: 'bar', x: -.055 + i * .007, y: 0, h: .026 - Math.abs(i) * .008, w: .0045 })), { shape: 'oval', x: -.055, y: .004, h: .012, w: .024, line: .002 },
    { t: 'Westbrook', x: .012, y: .008, h: .0125, w: .09 }, { t: 'Metals, Inc.', x: .012, y: -.009, h: .0125, w: .09 }], { name: 'downpour-westbrook' });
  root.updateMatrixWorld(true);
  hood.attach(sign(root, .62, .084, { x: .0485, y: .5855, z: 0, rotY: -Math.PI / 2, rotX: -.375 }, NAME, { name: 'downpour-name' }));
}
