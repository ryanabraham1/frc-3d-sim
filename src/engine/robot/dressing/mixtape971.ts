import * as THREE from 'three';
import { box, mat } from '../models';
import { splitPieces } from '../reefscapeCadRig';
import { sign, type SignItem } from '../signs';
import { paint } from './trim';

/**
 * 971 dressing, read off the team's two studio photos (TBA 2026 fzsuZ2I, red bumpers; wRJBb0P, blue): black cut-vinyl logos on
 * the intake-end clear wall (none on the side walls), bare aluminium corner angles, gussets and X-braced slide brackets on the
 * clear box, black hook-and-loop strips down the outer corners, and black tape with yellow bands on each hood's top edges and end rod.
 * [EST] band pitch. Logo places are measured on fzsuZ2I with the perspective taken out.
 */
const INK = '#101113', CUT = '#dfe5ea', thin = { style: '500', font: '"Trebuchet MS", "Century Gothic", sans-serif' } as const, bold = { style: '700' } as const;
const APPLE: [number, number][] = [[0, .03], [.012, .036], [.026, .034], [.036, .024], [.028, .013], [.027, 0], [.033, -.012], [.04, -.017], [.033, -.036], [.022, -.05], [.012, -.052], [0, -.047], [-.012, -.052], [-.022, -.05], [-.034, -.034], [-.042, -.01], [-.041, .012], [-.032, .028], [-.018, .036]];
/** One arm of the three-armed hexagon mark. */
const ARM: [number, number][] = [[-.014, .066], [.03, .066], [.053, .026], [.053, .004], [.037, .004], [.024, .045], [-.004, .045]];
const turn = (p: [number, number][], a: number) => p.map(([x, y]): [number, number] => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
const pill = (x: number, y: number, a: string, b: string): SignItem[] => [{ shape: 'box', x, y, h: .122, w: .168 }, { shape: 'oval', x: x - .055, y, h: .122, w: .08 }, { shape: 'oval', x: x + .055, y, h: .122, w: .08 }, { t: a, x, y: y + .022, h: .026, w: .14, color: CUT, ...thin }, { t: b, x, y: y - .025, h: .026, w: .12, color: CUT, ...thin }];
const LOGOS: SignItem[] = [
  { shape: 'gear', x: -.288, y: .11, h: .125, w: .125 }, { t: 'WCP', x: -.288, y: .11, h: .025, w: .07, ...bold },
  { t: 'Qualcomm', x: -.12, y: .072, h: .05, w: .225, ...thin },
  ...[0, 1, 2].map((i): SignItem => ({ poly: turn(ARM, i * Math.PI * 2 / 3), x: .071, y: .085, h: 0 })), { poly: turn([[0, .026], [.0225, .013], [.0225, -.013], [0, -.026], [-.0225, -.013], [-.0225, .013]], 0), line: .006, x: .071, y: .085, h: 0 },
  { t: 'JaJ', x: .215, y: .07, h: .095, w: .11, style: 'italic 400', font: '"Brush Script MT", "Segoe Script", cursive' },
  { poly: APPLE, x: .33, y: .055, h: 0 }, { shape: 'oval', x: .337, y: .103, h: .013, w: .03, angle: .9 },
  { t: 'INTUITIVE', x: .185, y: -.045, h: .046, w: .205, ...thin }, { shape: 'ring', x: .165, y: -.004, h: .015, w: .015 },
  // PG&E: black panel with a clear slash above the letters.
  { poly: [[-.05, .055], [.05, .055], [.05, -.02], [.028, -.02], [.02, .045], [.006, -.02], [-.05, -.02]].map(([x, y]): [number, number] => [x * 1.25, y]), x: -.3, y: -.05, h: 0 }, { t: 'PG&E', x: -.3, y: -.098, h: .05, w: .1, style: '900' },
  { t: 'Google', x: -.12, y: -.042, h: .07, w: .225, ...thin },
  ...pill(-.196, -.19, 'In Memory of', 'Zach Marks'), ...pill(.235, -.185, 'The Mintz', 'Family'),
  // NASA "worm": the As are bare chevrons.
  { t: 'N', x: -.062, y: -.165, h: .066, w: .056, style: '700' }, { t: 'Λ', x: .003, y: -.165, h: .066, w: .062, style: '500' }, { t: 'S', x: .065, y: -.165, h: .066, w: .052, style: '700' }, { t: 'Λ', x: .125, y: -.165, h: .066, w: .062, style: '500' },
];

/** Heights above were read as fractions of a .5 m wall; the CAD's end sheet is .384 m tall (y .161 to .545). */
const FIT = .768;
const fitted = () => LOGOS.map((i): SignItem => ({ ...i, y: i.y * FIT, h: i.h * FIT, w: i.w && (i.shape === 'gear' || i.shape === 'ring' ? i.w * FIT : i.w), poly: i.poly?.map(([x, y]): [number, number] => [x * .8, y * FIT]), color: i.color ?? INK }));

export function dress971(root: THREE.Object3D, hoods: THREE.Object3D[]): void {
  const alu = mat(0xb9c0c6, { metal: .75, rough: .38 }), black = mat(0x111214, { metal: 0, rough: .85 }), yellow = mat(0xf0c81e, { metal: 0, rough: .6 });
  // Metal the export filed with the clear sheets.
  for (const n of ['mesh_44', 'mesh_45']) {
    const metal = splitPieces(root, n, (b) => { const s = b.getSize(new THREE.Vector3()); return s.x < .13 && s.z < .03 && s.y > .1 ? 'metal' : undefined; })['metal'];
    if (metal) paint(metal, alu);
  }
  sign(root, .75, .37, { x: -.6212, y: .353, z: 0, rotY: -Math.PI / 2 }, fitted(), { name: 'mixtape-logos' });
  for (const s of [-1, 1]) for (const [y, h] of [[.41, .05], [.31, .12], [.205, .06]]) { box(root, .003, h, .011, black, -.6215, y, s * .369).userData.fuelNoContact = true; box(root, .011, h, .003, black, -.612, y, s * .3775).userData.fuelNoContact = true; }

  // Hood tape, in the left hood's frame about its flywheel shaft; the right hood is the same part exported 0.647 rad lower.
  hoods.forEach((hood, i) => {
    const g = new THREE.Group(); g.rotation.z = i ? -.647268 : 0; hood.add(g);
    const O: [number, number, number] = [.205334, .477139, -.209588], v = (x: number, y: number, z: number) => new THREE.Vector3(x - O[0], y - O[1], z - O[2]);
    for (const [a, b, n] of [[v(.02, .534, -.292), v(.2, .4975, -.292), 11], [v(.02, .534, -.1275), v(.2, .4975, -.1275), 11], [v(.017, .5305, -.287), v(.017, .5305, -.133), 9]] as const) {
      const d = b.clone().sub(a), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(.0062, .0062, len, 8), black); sleeve.position.copy(a).add(b).multiplyScalar(.5); sleeve.quaternion.copy(q); sleeve.userData.fuelNoContact = true; g.add(sleeve);
      const bands = new THREE.InstancedMesh(new THREE.CylinderGeometry(.0068, .0068, len / n, 8), yellow, Math.floor(n / 2)), o = new THREE.Object3D(); o.quaternion.copy(q);
      for (let j = 0; j < bands.count; j++) { o.position.copy(a).addScaledVector(d, len * (2 * j + 1.5) / n); o.updateMatrix(); bands.setMatrixAt(j, o.matrix); }
      bands.userData.fuelNoContact = true; g.add(bands);
    }
  });
}
