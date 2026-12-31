import * as THREE from 'three';
import { box, mat } from '../models';
import { sign, type SignItem } from '../signs';
import { hardware, rivets, type P3 } from '../../../seasons/2026-rebuilt/photoParts';
import { splitPieces } from '../reefscapeCadRig';
import { paint, screws, spaced, strip } from './trim';

/**
 * 2910 REBLITZ dressing, read off TBA 2026 photos qv7dT05 (hopper end, three-quarter) and 2UoIQrs (shooter end):
 * dark steel angle with black button heads round every hopper edge, faintly smoked clear sheets, "REF BLITZ" with its three
 * dots and ball-ended Z on the outer end face, the sponsor block on the sloped panel, a perforated tube seen behind the end
 * face, and a smoked see-through sheet over the shooter end with the drum, shafts and red battery lead behind it.
 * Left out: the purple tube, purple hood arms and side sponsor board of m0gtD6c, which are the team's earlier robot (BLITZ, no clear
 * box). [EST] screw pitch (counted: about 11 along the end, 4 up each corner), tint strength.
 */
const NAME: SignItem[] = [
  { t: 'R', x: -.193, y: .012, h: .032, w: .036, style: '900' }, { t: 'E', x: -.193, y: -.012, h: .001 }, { t: 'F', x: -.195, y: -.03, h: .032, w: .034, style: '900' },
  ...(['B', 'L', 'I', 'T'] as const).map((t, i): SignItem => ({ t, x: [-.13, -.055, .003, .055][i], y: 0, h: .082, w: [.085, .066, .032, .075][i], style: '900', font: '"Arial Black", Impact, sans-serif' })),
  // The Z: a bar with a ball at each end, and one ball for the diagonal.
  { shape: 'bar', x: .118, y: .03, h: .02, w: .055 }, { shape: 'oval', x: .16, y: .03, h: .028, w: .028 }, { shape: 'oval', x: .14, y: 0, h: .028, w: .028 }, { shape: 'oval', x: .118, y: -.03, h: .028, w: .028 }, { shape: 'bar', x: .158, y: -.03, h: .02, w: .044 },
  ...[-.1, -.005, .085].map((x, i): SignItem => ({ shape: 'oval', x, y: [.068, .083, .068][i], h: .028, w: .028 })),
];
const small = { style: '600' } as const;
const SPONSORS: SignItem[] = [
  { t: '2026 EMERALD & LEGACY SPONSORS', x: -.205, y: .064, h: .008, w: .15, ...small },
  { shape: 'ring', x: -.268, y: .032, h: .02, w: .02 }, { t: 'BOEING', x: -.2, y: .034, h: .019, w: .1, style: 'italic 900' },
  { shape: 'box', x: -.262, y: -.006, h: .012, w: .012, line: .002 }, { t: 'FIRST', x: -.232, y: 0, h: .0095, ...small }, { t: 'WASHINGTON', x: -.215, y: -.013, h: .0105, w: .075 },
  { shape: 'ring', x: -.25, y: -.056, h: .018, w: .018 }, { t: 'shape', x: -.195, y: -.052, h: .016, style: '400' },
  { shape: 'ring', x: -.105, y: .05, h: .03, w: .03 }, { t: 'omputer', x: -.055, y: .052, h: .015, w: .07, style: '400' }, { t: 'concepts', x: -.05, y: .037, h: .008, ...small },
  { t: 'HAAS', x: -.075, y: .006, h: .02, w: .065, style: 'italic 900' }, { shape: 'bar', x: -.072, y: -.01, h: .0025, w: .065 },
  { t: 'SPEEA', x: -.05, y: -.045, h: .019, w: .07, style: '900' }, { t: 'IFPTE LOCAL 2001', x: -.05, y: -.062, h: .007, w: .065 },
  { shape: 'triangle', x: .035, y: .062, h: .018, w: .022 }, { t: 'ELECTROIMPACT', x: .035, y: .046, h: .009, w: .07 },
  { t: 'JACKSON', x: .055, y: .006, h: .019, w: .085, style: '900' },
  { shape: 'box', x: .04, y: -.05, h: .024, w: .02, line: .003 }, { t: 'SWERVE DRIVE', x: .1, y: -.043, h: .012, w: .09, style: '900' }, { t: 'SPECIALTIES', x: .1, y: -.058, h: .01, w: .085, style: '400' },
  { shape: 'triangle', x: .13, y: .055, h: .026, w: .02 }, ...['EVERETT', 'PUBLIC', 'SCHOOLS'].map((t, i): SignItem => ({ t, x: .172, y: .064 - i * .0105, h: .0085, ...small })),
  ...[0, 1, 2, 3].map((i): SignItem => ({ shape: 'bar', x: .133 + (i % 2) * .0095, y: .014 - (i >> 1) * .0095, h: .0085, w: .0085 })), { t: 'Microsoft', x: .185, y: .009, h: .015, w: .075, style: '500' },
  { shape: 'bar', x: .155, y: -.034, h: .005, w: .02 }, { shape: 'bar', x: .155, y: -.045, h: .016, w: .005 }, { t: 'Tacoma', x: .192, y: -.036, h: .011, font: 'Georgia, serif' }, { t: 'Screw', x: .19, y: -.05, h: .011, font: 'Georgia, serif' },
  { shape: 'bar', x: .225, y: 0, h: .145, w: .0015 }, { t: '2026 AMETHYST SPONSORS', x: .275, y: .064, h: .007, w: .085, ...small },
  { shape: 'box', x: .255, y: .042, h: .018, w: .042, line: .0022 }, { t: 'BECU', x: .255, y: .042, h: .01, w: .036 }, { t: 'fabworks.', x: .292, y: .02, h: .013, w: .052 },
  { t: 'EnerSys', x: .26, y: -.035, h: .015, w: .048, style: '900' }, { shape: 'gear', x: .296, y: -.022, h: .024, w: .024 },
];

export function dress2910(root: THREE.Object3D, hopper: THREE.Object3D | undefined, intake: THREE.Object3D): void {
  if (!hopper) return;
  const hw = hardware(), steel = mat(0x37352f, { metal: .6, rough: .42 });
  // mesh_0 is the export's angle strip along every edge; mesh_1 the sheets.
  // The export's sloped sheet and its angles are one piece: it stays clear and gets its angles drawn below.
  const clear = mat(0x8f8a78, { metal: 0, rough: .16, opacity: .2 });
  const slope = splitPieces(root, 'hopper', (b) => b.min.x < -.6 && b.max.x < -.4 && b.max.z - b.min.z > .5 ? 'slope' : undefined)['slope'];
  paint(hopper.getObjectByName('mesh_0'), steel); paint(hopper.getObjectByName('mesh_1'), clear);
  if (slope) { paint(slope, clear); hopper.attach(slope); }
  // Hopper outline in side view, measured on the sheets.
  const X = [-.641, -.641, -.5, .044], Y = [.19, .406, .546, .546], Z = .3515, at = (i: number, z: number): P3 => [X[i], Y[i], z], in1 = .012;
  for (const s of [-1, 1]) {
    for (const i of [0, 1, 2]) screws(hopper, spaced(at(i, s * Z), at(i + 1, s * Z), [.062, .055, .055][i], .02).map(([x, y, z]) => [x + (i ? 0 : in1), y - (i ? in1 : 0), z] as P3), [0, 0, s], hw.black);
    screws(hopper, spaced([-.641, .19, s * (Z - in1)], [-.641, .406, s * (Z - in1)], .062, .02), [-1, 0, 0], hw.black);
    screws(hopper, spaced([-.641, .406, s * (Z - in1)], [-.5, .546, s * (Z - in1)], .055, .02), [-1, 1, 0], hw.black);
    screws(hopper, spaced([-.5, .546, s * (Z - in1)], [.044, .546, s * (Z - in1)], .055, .025), [0, 1, 0], hw.black);
  }
  const across = (x: number, y: number, n: P3) => screws(hopper, spaced([x, y, -Z + in1], [x, y, Z - in1], .062, .03), n, hw.black);
  across(-.641, .394, [-1, 0, 0]); across(-.633, .414, [-1, 1, 0]); across(-.508, .538, [-1, 1, 0]); across(-.488, .546, [0, 1, 0]);
  const w = .024, half = w / 2, d = half * Math.SQRT1_2;
  for (const s of [-1, 1]) {
    strip(hopper, [-.641, .406, s * (Z - half)], [-.5, .546, s * (Z - half)], [-1, 1, 0], w, steel);
    strip(hopper, [-.641 + d, .406 - d, s * Z], [-.5 + d, .546 - d, s * Z], [0, 0, s], w, steel);
  }
  strip(hopper, [-.641 + d, .406 + d, -Z], [-.641 + d, .406 + d, Z], [-1, 1, 0], w, steel); strip(hopper, [-.5 - d, .546 - d, -Z], [-.5 - d, .546 - d, Z], [-1, 1, 0], w, steel);
  strip(hopper, [-.641, .406 - half, -Z], [-.641, .406 - half, Z], [-1, 0, 0], w, steel);
  sign(hopper, .44, .21, { x: -.6425, y: .29, z: .01, rotY: -Math.PI / 2 }, NAME, { name: 'reblitz-name' });
  sign(hopper, .64, .15, { x: -.5725, y: .4785, z: 0, rotY: -Math.PI / 2, rotX: -Math.PI / 4 }, SPONSORS, { name: 'reblitz-sponsors' });
  // Hole rows of the intake's tube, seen through the end face.
  const holes = [.2, .2145, .229].flatMap((y) => spaced([-.6375, y, -.3], [-.6375, y, .3], .0155));
  const g = new THREE.Group(); intake.parent!.add(g); rivets(g, holes, 'x', hw.black, .0024, .0012); g.traverse((o) => { o.userData.fuelNoContact = true; }); intake.attach(g);
  // Shooter end: smoked sheet, not a grey slab.
  paint(root.getObjectByName('mesh_42'), mat(0x2a201d, { metal: 0, rough: .2, opacity: .5 }));
  for (const s of [-1, 1]) screws(root, spaced([.352, .16, s * .306], [.352, .52, s * .306], .07), [1, 0, 0], hw.black, .0045);
  hw.cable(root, [[.336, .37, -.17], [.34, .3, -.172], [.336, .2, -.168], [.33, .12, -.175]], hw.wires.red, .005);
  box(root, .012, .02, .03, hw.black, .334, .375, -.17);
}
