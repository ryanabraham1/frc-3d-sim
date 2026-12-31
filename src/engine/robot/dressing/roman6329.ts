import * as THREE from 'three';
import { mat } from '../models';
import { sign, type SignItem } from '../signs';
import { hardware, line } from '../../../seasons/2026-rebuilt/photoParts';
import { screws } from './trim';
import { lines, repaint, repaintFaces, stroke } from './repaint';

/**
 * 6329 ROMAN II dressing, read off the TBA 2026 studio photos refs/6329-2026: Md41EOq (shooter end) and N5xJsTU (intake
 * end). The end wall over the intake is clear polycarbonate with "6329" and two cable-stayed bridge towers milled into it;
 * the shooter end carries the sponsors in white vinyl; the drum and its rollers are plain black tread; the plates round the
 * intake head are black and the outer shooter plates clear, with the bare lattice sector in front of them; every intake
 * wheel is moulded half yellow, half purple. The board spells "FELICTY LODGE #19"; it is copied as it stands.
 * [EST] how each wheel happens to be turned on its shaft; lettering sizes scaled from the panel width (± 5 mm).
 */
const face = { style: 'italic 900', font: '"Arial Black", Arial, sans-serif' } as const;
const FRONT: SignItem[] = [
  { t: 'RSU 25', x: 0, y: .191, h: .023, w: .14, ...face },
  ...lines(['SILVERNAIL', 'FOUNDATION'], .005, .077, .0165, .148, face, .02),
  // FUN: a microphone with a face.
  { shape: 'box', x: -.075, y: 0.0115, h: .056, w: .03, line: .003 }, { shape: 'bar', x: -.075, y: 0.0255, h: .003, w: .026 }, { shape: 'bar', x: -.075, y: 0.0325, h: .003, w: .024 }, { shape: 'bar', x: -.082, y: 0.0135, h: .006, w: .004 }, { shape: 'bar', x: -.068, y: 0.0135, h: .006, w: .004 }, { shape: 'box', x: -.075, y: -0.0005, h: .008, w: .017 },
  ...lines(['F', 'U', 'N'], -.05, .0275, .0125, .013, { style: '900' }, .0165),
  ...lines(['TOWN OF', 'BUCKSPORT'], .006, -.0265, .0165, .15, face, .0195), ...lines(['NORTHEAST', 'CABLE', 'CONSTRUCTION'], .006, -.0585, .0125, .14, face, .0175),
  { shape: 'gear', x: -.262, y: -.011, h: .076, w: .076 }, { t: 'WCP', x: -.262, y: -.011, h: .016, w: .042, style: '900' },
  ...lines(['FELICTY', 'LODGE #19'], -.25, -.066, .0185, .145, face, .026),
  // Antlers over a "10".
  { t: '10', x: .26, y: -.021, h: .022, w: .036, ...face },
  ...[-1, 1].flatMap((s) => [stroke(.26 + s * .006, -.007, .26 + s * .03, -.001, .003), stroke(.26 + s * .03, -.001, .26 + s * .041, .023, .003), stroke(.26 + s * .018, -.004, .26 + s * .017, .017, .0025), stroke(.26 + s * .031, .002, .26 + s * .028, .024, .0025)]),
  ...lines(['COMPASS', 'MINING'], .262, -.061, .0175, .11, face, .0215),
  // Inspection stickers.
  ...[.232, .298].flatMap((x, i): SignItem[] => [{ shape: 'box', x, y: .193, h: .026, w: .06, color: '#eef0f2' }, { shape: 'oval', x: x - .021, y: .194, h: .013, w: .013, color: i ? '#d9626c' : '#58a9b8' }, { t: 'FIRST', x: x + .017, y: .19, h: .006, color: '#333a44' }]),
];
const BRIDGE: SignItem[] = [
  ...[-.14, .14].flatMap((x) => [
    { shape: 'bar', x, y: .055, h: .125, w: .03 } as SignItem, { shape: 'bar', x, y: .124, h: .022, w: .023 } as SignItem,
    ...[-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((i) => stroke(x + s * .012, .118 - i * .012, x + s * (.118 - i * .021), -.012, .0042))),
  ]),
  { t: '6329', x: -.005, y: -.046, h: .098, w: .45, ...face },
];

export function dress6329(root: THREE.Object3D, head: THREE.Object3D): void {
  const hw = hardware(), clear = mat(0xb9c4ce, { metal: 0, rough: .12, opacity: .24 }), black = mat(0x151518, { metal: .2, rough: .55 }), tread = mat(0x141416, { metal: 0, rough: .62 });
  const yellow = mat(0xe3bd1e, { metal: 0, rough: .7 }), purple = mat(0x4b3558, { metal: 0, rough: .75 });
  // Tread and tube share a radius in the export and flickered through each other.
  for (const n of ['flywheel', 'shooter-roller-0', 'shooter-roller-1', 'shooter-roller-2', 'shooter-roller-3']) for (const sw of ['0.301961', '0.800000', '0.098039']) repaint(root, n, sw, () => tread);
  repaint(root, 'intake', '0.917647', (b) => b.max.z - b.min.z < .01 && b.max.y - b.min.y > .3 ? black : undefined);
  repaint(root, 'frame', '0.901961', (b, c) => Math.abs(c.z) > .345 && b.max.z - b.min.z < .01 && b.max.y - b.min.y > .4 && c.x > .1 ? clear : undefined);
  // Three flat patches in front of the cameras are the export's view cones, not parts.
  repaint(root, 'frame', '0.917647', (b, c) => { const d = b.getSize(new THREE.Vector3()); return Math.abs(d.y - .048) < .003 && Math.abs(d.x - .0725) < .017 && Math.abs(d.z - .073) < .017 && (Math.abs(c.z) < .01 ? c.x > .3 : Math.abs(c.z) > .35) ? 'hide' : undefined; });
  const turn = [.4, 1.3, 2.9, 3.5, 2.4, 4.2, .1, 5.4];
  for (const [i, [ax, ay]] of [[-.5335, .165], [-.489, .2685]].entries()) repaintFaces(root, `intake-roller-${i}`, '0.341176', (c) => {
    const a = Math.atan2(c.y - ay, c.x - ax) + turn[THREE.MathUtils.clamp(Math.round((c.z + .279) / .0797), 0, 7)] + i * 2;
    return Math.sin(a) > 0 ? yellow : purple;
  });
  sign(root, .70, .426, { x: .3112, y: .257, z: 0, rotY: Math.PI / 2 }, FRONT, { name: 'roman-sponsors' });
  const wall = sign(root, .69, .31, { x: -.574, y: .364, z: 0, rotY: -Math.PI / 2, rotX: .117 }, BRIDGE, { name: 'roman-bridge', color: '#dfe4ea' });
  head.attach(wall);
  // Screws down both edges of the shooter-end sheet.
  for (const s of [-1, 1]) screws(root, line([.310, .08, s * .343], [.310, .455, s * .343], 9), [1, 0, 0], hw.black, .0045);
}
