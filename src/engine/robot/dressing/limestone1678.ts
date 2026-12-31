import * as THREE from 'three';
import { mat } from '../models';
import { sign, type SignItem } from '../signs';
import { hardware, rivets, type P3 } from '../../../seasons/2026-rebuilt/photoParts';
import { lines, repaint, repaintFaces } from './repaint';

/**
 * 1678 LIMESTONE dressing, read off TBA 2026 photos refs/1678-2026: JEanj2h (red) and yaggu7X (blue), both three-quarter
 * views of the shooter end, and aK5v09B (match, roof raised). White vinyl sponsors on the black shooter-end board; the
 * roof is one whitish twin-wall sheet that rides up with the lift; while the hopper is in, the net and its cord lie
 * bunched on that sheet. Only tread shows above the board: the bright slab in the export is a see-through sheet.
 * [EST] how the loose net lies.
 */
const cond = { style: '700', font: 'Impact, "Arial Narrow", sans-serif' } as const, light = { style: '400', font: '"Arial Narrow", Arial, sans-serif' } as const;
const SPONSORS: SignItem[] = [
  { shape: 'box', x: -.247, y: .136, h: .021, w: .021, line: .003, angle: Math.PI / 4 }, { shape: 'box', x: -.252, y: .122, h: .015, w: .015, line: .003, angle: Math.PI / 4 }, { t: 'DJUSD', x: -.25, y: .094, h: .0125, w: .044, style: '900' },
  { t: 'UC', x: -.171, y: .128, h: .019, font: 'Georgia, serif', style: '400' }, { t: 'DAVIS', x: -.12, y: .128, h: .019, w: .065, style: '900' }, { shape: 'bar', x: -.142, y: .112, h: .0015, w: .108 },
  { shape: 'triangle', x: .114, y: .125, h: .026, w: .03 }, { t: 'TechnipFMC', x: .19, y: .127, h: .017, w: .115, style: '400' },
  { t: 'PHILLEO', x: .208, y: .089, h: .0145, w: .088, style: '700', font: '"Trebuchet MS", Arial, sans-serif' }, { t: 'FAMILY FUND', x: .208, y: .0715, h: .0115, w: .088, font: '"Trebuchet MS", Arial, sans-serif' }, { t: 'VANGUARD CHARITABLE', x: .208, y: .059, h: .006, w: .085 },
  { shape: 'bar', x: -.262, y: .047, h: .03, w: .012 }, { shape: 'bar', x: -.262, y: .047, h: .012, w: .03 }, { t: 'Sutter Health', x: -.182, y: .046, h: .019, w: .12, style: '600' },
  { t: 'fabworks.', x: .15, y: .018, h: .014, w: .075, style: '800' },
  ...lines(['Clifford I.', 'Anderson'], -.2, .009, .0155, .062, light, .02),
  { t: 'L', x: -.103, y: -.034, h: .05, w: .02, ...cond }, ...lines(['e', 'h', 't'], -.086, -.018, .0075, .009, { angle: Math.PI / 2, style: '900' }, .008), { t: 'I', x: -.0865, y: -.046, h: .02, w: .008, ...cond },
  { t: 'MEST', x: -.031, y: -.034, h: .046, w: .092, ...cond }, { shape: 'oval', x: .032, y: -.033, h: .053, w: .023 }, { t: 'NE', x: .068, y: -.034, h: .046, w: .042, ...cond },
  { shape: 'gear', x: .246, y: -.033, h: .041, w: .041 }, { t: 'WCP', x: .246, y: -.033, h: .009, w: .024, style: '900' },
  { t: 'Google', x: -.236, y: -.05, h: .021, w: .076, style: '500' },
  { t: 'DAN TOLSON', x: .166, y: -.062, h: .0065, w: .034 }, { shape: 'triangle', x: .163, y: -.077, h: .017, w: .03, angle: Math.PI }, { shape: 'swoosh', x: .17, y: -.078, h: .018, w: .032 }, { t: 'HANDYMAN', x: .166, y: -.094, h: .0065, w: .036 },
  ...lines(['1678 FAMILIES', 'AND ALUMNI'], -.226, -.112, .0145, .082, { ...light, style: '700' }, .0215),
  { shape: 'box', x: .143, y: -.137, h: .02, w: .02, line: .0025 }, { t: 'SDS', x: .143, y: -.137, h: .006, w: .014 }, { t: 'SWERVE DRIVE', x: .203, y: -.132, h: .0115, w: .09, style: '900' }, { t: 'SPECIALTIES', x: .199, y: -.145, h: .0095, w: .08, style: '400' },
];

/** Returns the net bunched on the roof: shown only while the hopper is in (the engine draws the stretched net). */
export function dress1678(root: THREE.Object3D, lift: THREE.Object3D | undefined): THREE.Group {
  const hw = hardware(), loose = new THREE.Group(); loose.name = 'limestone-loose-net';
  sign(root, .69, .37, { x: .3525, y: .31, z: 0, rotY: Math.PI / 2 }, SPONSORS, { name: 'limestone-sponsors' });
  const clear = mat(0xc4ced6, { metal: 0, rough: .15, opacity: .2 }), lid = mat(0xe4e9ec, { metal: 0, rough: .3, opacity: .55 });
  repaint(root, 'frame', '0.811765', (b) => b.min.y > .47 && b.max.x > .34 && b.max.z - b.min.z > .5 ? clear : undefined);
  repaintFaces(root, 'hopper-lift', 'clear-hopper-sheet', (c) => c.y > .544 ? lid : undefined);
  (lift ?? root).add(loose); loose.position.copy(lift?.worldToLocal(root.localToWorld(new THREE.Vector3())) ?? loose.position);
  // The pile: long cords wandering across the back of the sheet, short ones between them, knots where they meet.
  const Y = .5515, knots: P3[] = [], wave = (i: number, j: number) => Math.sin(i * 2.4 + j * 1.7) * .016 + Math.sin(i * 1.1 + j * 3.1) * .01;
  const at = (i: number, j: number): P3 => [-.315 + j * .034 + wave(i, j), Y + .004 + .004 * Math.sin(i * 1.9 + j), -.29 + i * .058 + wave(j, i) * .6];
  for (let j = 0; j < 4; j++) hw.cable(loose, Array.from({ length: 11 }, (_, i) => at(i, j)), hw.wires.black, .0022);
  for (let i = 0; i < 11; i++) { for (let j = 0; j < 4; j++) if ((i + j) % 2) knots.push(at(i, j)); hw.cable(loose, [at(i, 0), at((i + 1) % 11 || 10, 1), at(i, 2), at(Math.min(10, i + 1), 3)], hw.wires.black, .0022); }
  rivets(loose, knots, 'y', hw.wires.black, .0052, .008);
  // Draw cord across the sheet, from the bundle to both front corners.
  hw.cable(loose, [[-.2, Y, -.2], [-.13, Y + .003, -.05], [-.1, Y + .006, .06], [-.05, Y + .002, .2], [-.02, Y, .3], [-.03, Y - .001, .325]], hw.wires.black, .0042);
  hw.cable(loose, [[-.19, Y, .1], [-.12, Y + .004, .0], [-.07, Y + .006, -.12], [-.05, Y + .002, -.26], [-.03, Y, -.32]], hw.wires.black, .0036);
  loose.traverse((o) => { o.userData.fuelNoContact = o.userData.noShadow = true; });
  return loose;
}
