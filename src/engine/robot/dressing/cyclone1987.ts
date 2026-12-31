import * as THREE from 'three';
import { box, mat, type ModelKit } from '../models';
import { ledStrip, sign, type SignItem } from '../signs';
import { cyl, hardware } from '../../../seasons/2026-rebuilt/photoParts';
import { screws, spaced } from './trim';

/**
 * 1987 CYCLONE dressing. The export leaves out the fixed hopper box, so it is drawn from the photos (TBA 2026):
 * - 8qCDTk1: the shooter-end wall with "CYCLONE" (hurricane O) across it, the slotted silver strip along its foot, the
 *   purple-blue lit ring under the turret, and the electronics corner on the robot's right behind the clear sheet;
 * - VKhZw5G: robot's left wall (Garden City Plastics, Jon Smith, Hallmark, Limelight, Charles, Melanie & Scott Hasek, VFW), the
 *   polished top flange, black mount plates at the wall's rear top corner, white nylon posts on the intake's corners;
 * - JIdMEm4: robot's right wall (JE Dunn, Grider Orthodontics, Venture, Talley Family, Levi Madden, US flag, RTX).
 * Three walls stand on the frame's edge and are open to the intake. [EST] wall top .49 m, from the bumper's height in 8qCDTk1.
 * LED colour is the blue-alliance photo's.
 */
const TOP = .49, BACK = -.22, FRONT = .3195, Z = .3875;
const serif = 'Rockwell, "Roboto Slab", Georgia, serif', heavy = '"Arial Black", "Arial", sans-serif';
/** `t` along the wall from its left edge (0 to 1), `v` up it, sizes in metres. */
const place = (w: number, h: number) => (t: number, v: number, i: Omit<SignItem, 'x' | 'y'>): SignItem => ({ ...i, x: (t - .5) * w, y: (v - .5) * h });

function name(w: number, h: number): SignItem[] {
  const at = place(w, h), X = [-.243, -.174, -.106, -.045, .113, .186], arm: [number, number][] = [[-.043, .006], [-.038, .026], [-.018, .043], [.006, .056], [.032, .066], [.016, .049], [.01, .035], [-.006, .034], [-.022, .022], [-.026, .004]];
  return [...[...'CYCLNE'].map((t, i) => ({ ...at(.5, .37, { t, h: .072, w: .068, style: '900', font: heavy }), x: X[i] })),
    { ...at(.5, .37, { shape: 'oval', h: .07, w: .07, line: .017 }), x: .04 }, { ...at(.5, .37, { poly: arm, h: 0 }), x: .04 }, { ...at(.5, .37, { poly: arm.map(([x, y]): [number, number] => [-x, -y]), h: 0 }), x: .04 }];
}
function leftWall(w: number, h: number): SignItem[] {
  const at = place(w, h), s = (t: number, v: number, text: string, hh: number, ww: number, o: Partial<SignItem> = {}) => at(t, v, { t: text, h: hh, w: ww, ...o });
  return [at(.05, .87, { shape: 'ring', h: .034, w: .034 }), s(.05, .87, 'G', .02, .02), s(.245, .87, 'Garden City Plastics', .0145, .14, { style: '500' }), s(.265, .815, 'Equipment & Supply Co., Inc.', .008, .1, { style: '400' }),
    s(.16, .655, 'Jon Smith', .021, .1, { font: serif }), s(.44, .55, 'Hallmark', .036, .15, { style: 'italic 400', font: '"Brush Script MT", "Segoe Script", cursive' }),
    at(.44, .645, { poly: [[-.012, -.008], [-.016, .008], [-.007, 0], [0, .012], [.007, 0], [.016, .008], [.012, -.008]], h: 0 }),
    at(.77, .74, { shape: 'ring', h: .056, w: .056 }), ...[0, 1, 2, 3, 4].map((i) => ({ ...at(.77, .74, { shape: 'swoosh' as const, h: .008, w: .02, angle: i * 1.257 }), x: (.27 * w) + Math.cos(i * 1.257) * .011, y: .24 * h + Math.sin(i * 1.257) * .011 })), s(.77, .57, 'LIMELIGHT', .0155, .112, { style: '400' }),
    s(.44, .36, 'Charles, Melanie,', .0185, .155, { font: serif }), s(.44, .285, '& Scott Hasek', .0185, .125, { font: serif }),
    ...[0, 1, 2].map((i): SignItem => ({ ...at(.655, .37, { poly: [[-.004, .027], [.005, .027], [.016, -.027], [.009, -.027]], h: 0 }), x: .125 * w + i * .0115 - .006, y: -.13 * h })), s(.83, .37, 'VFW', .052, .115, { style: '900', font: heavy }), s(.785, .255, 'VETERANS OF FOREIGN WARS', .0095, .155)];
}
function rightWall(w: number, h: number): SignItem[] {
  const at = place(w, h), s = (t: number, v: number, text: string, hh: number, ww: number, o: Partial<SignItem> = {}) => at(t, v, { t: text, h: hh, w: ww, ...o });
  const stripes = Array.from({ length: 7 }, (_, i): SignItem => ({ ...at(.1, .17, { shape: 'bar', h: .0034, w: .08, color: '#b3202c' }), y: -.33 * h + (3 - i) * .0068 }));
  return [s(.145, .72, 'JE DUNN', .024, .1, { style: '900' }), s(.145, .645, 'CONSTRUCTION', .0095, .09),
    at(.41, .77, { shape: 'ring', h: .042, w: .042 }), s(.41, .77, 'G', .022, .022, { font: serif }), s(.41, .655, 'GRIDER', .0125, .062, { font: serif }), s(.41, .605, 'ORTHODONTICS', .0085, .066, { font: serif }),
    ...[...'VENTURE'].flatMap((t, i): SignItem[] => { const x = .215 * w + (i - 3) * .0218; return [{ shape: 'box', x, y: .285 * h, h: .026, w: .0195, line: .0018 }, { t, x, y: .285 * h, h: .0165, w: .015, style: '600' }]; }), s(.715, .69, 'INDUSTRIAL PRODUCTS, INC', .0095, .14, { style: '500' }),
    s(.225, .43, 'Talley Family', .0225, .155, { font: serif }), s(.745, .56, 'Levi Madden', .0225, .15, { font: serif }),
    at(.1, .17, { shape: 'bar', h: .0476, w: .08, color: '#f2f2f2' }), ...stripes, { ...at(.1, .17, { shape: 'bar', h: .0256, w: .034, color: '#28396e' }), x: -.4 * w - .023, y: -.33 * h + .011 },
    ...Array.from({ length: 14 }, (_, i): SignItem => { const a = i / 14 * Math.PI * 2; return { shape: 'bar', x: Math.cos(a) * .0175, y: -.2 * h + Math.sin(a) * .0175, h: .003, w: .0125, angle: a }; }), s(.67, .29, 'RTX', .04, .085, { style: '900' })];
}

export function dress1987(root: THREE.Object3D, intake: THREE.Object3D, k: ModelKit): void {
  const c = k.config, hw = hardware(), clear = mat(0xe3ebf0, { metal: 0, rough: .12, opacity: .2 }), edge = mat(0xeef4f8, { metal: 0, rough: .2, opacity: .36 }), alu = mat(0xb9bfc5, { metal: .7, rough: .4 }), black = mat(0x141517, { metal: 0, rough: .8 });
  const y0 = c.bumperTop + .004, h = TOP - y0, y = (TOP + y0) / 2, len = FRONT - BACK, x = (FRONT + BACK) / 2;
  const sheet = (sx: number, sy: number, sz: number, px: number, py: number, pz: number, m: THREE.Material = clear) => { const b = box(root, sx, sy, sz, m, px, py, pz); b.castShadow = false; return b; };
  sheet(.003, h, 2 * Z, FRONT, y, 0);
  for (const s of [-1, 1]) sheet(len, h, .003, x, y, s * Z);
  // Folded top flange, polished corner angles, slotted aluminium foot screwed to the frame rail.
  sheet(.02, .003, 2 * Z, FRONT - .01, TOP, 0, edge); sheet(.004, .004, 2 * Z, FRONT, TOP, 0, edge);
  const foot = .02;
  box(root, .003, foot, 2 * Z, alu, FRONT + .003, y0 + foot / 2, 0); box(root, .012, .006, 2 * Z - .02, alu, FRONT - .006, y0 - .002, 0);
  screws(root, spaced([FRONT - .01, TOP + .0015, -Z + .01], [FRONT - .01, TOP + .0015, Z - .01], .05), [0, 1, 0], alu, .003);
  screws(root, spaced([FRONT + .0045, y0 + foot / 2, -Z + .03], [FRONT + .0045, y0 + foot / 2, Z - .03], .055), [1, 0, 0], black, .004);
  for (const s of [-1, 1]) {
    sheet(len, .003, .02, x, TOP, s * (Z - .01), edge); sheet(len, .004, .004, x, TOP, s * Z, edge); sheet(.004, h, .004, BACK, y, s * Z, edge);
    sheet(.018, h, .003, FRONT - .009, y, s * (Z - .003), edge); sheet(.003, h, .018, FRONT - .003, y, s * (Z - .009), edge); sheet(.0045, h, .0045, FRONT, y, s * Z, edge);
    box(root, len, foot, .003, alu, x, y0 + foot / 2, s * (Z + .003)); box(root, len - .02, .006, .012, alu, x, y0 - .002, s * (Z - .006));
    // The strips stand on the frame rail inside the bumper.
    for (const px of [BACK + .03, x, FRONT - .03]) box(root, .024, y0 - .085, .003, alu, px, (y0 + .085) / 2, s * (Z - .0045));
    screws(root, spaced([BACK + .015, y0 + foot / 2, s * (Z + .0045)], [FRONT - .015, y0 + foot / 2, s * (Z + .0045)], .055), [0, 0, s], black, .004);
    screws(root, spaced([BACK + .02, TOP + .0015, s * (Z - .01)], [FRONT - .02, TOP + .0015, s * (Z - .01)], .05), [0, 1, 0], alu, .003);
    screws(root, spaced([FRONT - .009, y0 + .04, s * (Z + .0015)], [FRONT - .009, TOP - .02, s * (Z + .0015)], .06), [0, 0, s], alu, .003);
    // Black mount plate at the rear top corner, where the sliding wall runs past.
    box(root, .026, .07, .008, black, BACK + .02, TOP - .055, s * (Z - .006)); screws(root, [[BACK + .02, TOP - .032, s * (Z + .0015)], [BACK + .02, TOP - .076, s * (Z + .0015)]], [0, 0, s], alu, .004);
    sign(root, len, h, { x, y, z: s * (Z + .0022), rotY: s > 0 ? 0 : Math.PI }, s < 0 ? leftWall(len, h) : rightWall(len, h), { name: 'cyclone-sponsors' });
    // White nylon post on the sliding end wall's corner, on a small bracket.
    const post = new THREE.Group(); root.add(post); cyl(post, .0125, .05, mat(0xf2f3f1, { metal: 0, rough: .6 }), -.592, .345, s * .3885, 'y', 16);
    for (const dy of [-.03, .03]) box(post, .024, .008, .03, alu, -.592, .345 + dy, s * .38);
    root.updateMatrixWorld(true); intake.attach(post);
  }
  sign(root, 2 * Z, h, { x: FRONT + .0025, y, z: 0, rotY: Math.PI / 2 }, name(2 * Z, h), { name: 'cyclone-name' });
  // Edge-lit ring under the turret's fixed bearing plate.
  const R = .124, ring = new THREE.Mesh(new THREE.TorusGeometry(R, .0045, 6, 48), mat(0xcfc6ff, { metal: 0, rough: .5, emissive: 0x4a35d8 })); ring.rotation.x = Math.PI / 2; ring.position.set(.038, .3985, 0); ring.userData.fuelNoContact = true; root.add(ring);
  ledStrip(root, Array.from({ length: 25 }, (_, i): [number, number, number] => { const a = i / 24 * Math.PI * 2; return [.038 + Math.cos(a) * (R + .003), .3985, Math.sin(a) * (R + .003)]; }), 0x4a2cff);
  hw.cable(root, [[.165, .396, .06], [.22, .385, .14], [.26, .33, .21], [.27, .22, .25]], hw.wires.black, .003);
}
