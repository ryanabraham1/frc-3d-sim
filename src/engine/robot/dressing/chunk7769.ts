import * as THREE from 'three';
import { box, mat, type ModelKit } from '../models';
import { gapBumper, sign, type SignItem } from '../signs';
import { meshes } from './trim';
import { hardware } from '../../../seasons/2026-rebuilt/photoParts';

/**
 * 7769 CHUNK dressing, read off the TBA 2026 match photo pAzO1fI and the team render beside it in refs/7769-2026/sheet.jpg:
 * bumper open across the middle of the shooter end (about a third of the face, with the climb post standing in it and no number
 * there), the sponsor block under ".APTIV." on each fixed side wall, a large hand-cut "CHUNK" on each sliding wall, the little
 * figure in that wall's outer top corner, and the two status lights in the gap (blue on one side, green on the other).
 * [EST] gap width .34 m and light sizes. The two tiny illegible logos at the foot of the block are plain shapes.
 */
const w5 = { style: '500' } as const, w9 = { style: '900' } as const;
/** Robot's left wall as read from outside; the other wall mirrors the columns (team render). */
const BLOCK: SignItem[] = [
  { t: '· APTIV ·', x: 0, y: .191, h: .024, w: .16, ...w9 },
  { t: 'NISSAN', x: .071, y: .162, h: .017, w: .085, ...w9 }, { t: 'BENINGO', x: -.069, y: .157, h: .0135, w: .08 }, { t: 'EMBEDDED GROUP', x: -.069, y: .144, h: .006, w: .078, ...w5 },
  { shape: 'oval', x: 0, y: .143, h: .046, w: .03 }, { shape: 'oval', x: -.006, y: .149, h: .004, w: .008, color: '#111' }, { shape: 'oval', x: .006, y: .149, h: .004, w: .008, color: '#111' }, { shape: 'bar', x: 0, y: .134, h: .003, w: .014, color: '#111' }, { t: 'ANONYMOUS', x: 0, y: .11, h: .0085, w: .058 },
  { t: 'DoDSTEM', x: -.069, y: .122, h: .0125, w: .06, ...w9 }, { shape: 'ring', x: .048, y: .124, h: .02, w: .02 }, { t: 'OAKLAND BNI', x: .087, y: .126, h: .009, w: .056 }, { t: 'MICHIGAN', x: .087, y: .116, h: .005, ...w5 },
  { shape: 'box', x: -.102, y: .063, h: .048, w: .034, line: .003 }, { t: 'F', x: -.102, y: .058, h: .024, ...w9 }, { shape: 'bar', x: -.102, y: .079, h: .007, w: .032 },
  { t: '≡ witzenmann', x: -.012, y: .077, h: .0145, w: .115 }, { shape: 'oval', x: .071, y: .09, h: .026, w: .02 }, { t: 'Oakland', x: .071, y: .067, h: .013, w: .05, ...w5 }, { t: 'Schools', x: .071, y: .053, h: .013, w: .048, ...w5 },
  { shape: 'swoosh', x: -.036, y: .048, h: .02, w: .05 }, { shape: 'box', x: -.036, y: .035, h: .012, w: .03 }, { shape: 'ring', x: .015, y: .043, h: .034, w: .034 }, { shape: 'bar', x: .015, y: .043, h: .03, w: .004 }, { shape: 'bar', x: .015, y: .043, h: .004, w: .03 },
  { t: 'PushCorp', x: .036, y: .003, h: .0145, w: .075, style: 'italic 900' }, { shape: 'bar', x: -.053, y: .002, h: .004, w: .075 }, { t: 'STEEL AUTOMATION', x: -.053, y: -.006, h: .007, w: .074 },
  { shape: 'ring', x: -.158, y: -.008, h: .014, w: .014 }, { t: 'Fire Defense', x: -.124, y: -.004, h: .0095, w: .05 }, { t: 'EQUIPMENT CO.', x: -.124, y: -.0135, h: .005, w: .048, ...w5 },
  { shape: 'triangle', x: -.092, y: -.032, h: .011, w: .012 }, { t: 'AUTODESK', x: -.048, y: -.032, h: .0125, w: .068 }, { shape: 'triangle', x: .005, y: -.028, h: .018, w: .01 }, { t: 'Kalamazoo Tool', x: .036, y: -.025, h: .008, w: .046 }, { t: 'and Gage Co.', x: .034, y: -.0345, h: .007, w: .044 },
  { t: 'H', x: -.17, y: -.038, h: .018, ...w9 }, { t: 'HIROTEC', x: -.138, y: -.033, h: .01, w: .044 }, { t: 'AMERICA', x: -.138, y: -.0445, h: .008, w: .042 },
  { shape: 'oval', x: -.045, y: -.073, h: .024, w: .054, line: .003 }, { t: 'NORCOST', x: -.045, y: -.073, h: .009, w: .042, style: 'italic 900' }, { shape: 'box', x: -.012, y: -.065, h: .028, w: .02 }, { t: 'TOTAL', x: .026, y: -.056, h: .009 }, { t: 'BLUE', x: .026, y: -.067, h: .011, ...w9 },
  { shape: 'oval', x: -.158, y: -.074, h: .02, w: .032, line: .003 }, { shape: 'triangle', x: -.115, y: -.07, h: .028, w: .024 }, { shape: 'leaf', x: -.025, y: -.103, h: .022, w: .022 }, { t: 'FRATCO', x: -.087, y: -.108, h: .009, w: .038 },
  { t: '#WeBuildAsOne', x: -.116, y: -.143, h: .018, w: .118, ...w9 },
  { shape: 'bar', x: -.17, y: -.196, h: .024, w: .052 }, { shape: 'triangle', x: -.182, y: -.196, h: .016, w: .018, color: '#5b4a94' },
];
/** The photo is foreshortened along the wall: 700 px/m across against 840 up. */
const across = (items: SignItem[], dir: 1 | -1): SignItem[] => items.map((i) => ({ ...i, x: i.x * 1.2 * dir, w: i.w && i.w * 1.15 }));
/** Hand-cut capitals: each letter leans its own way. */
const CHUNK: SignItem[] = [...[...'CHUNK'].map((t, i): SignItem => ({ t, x: -.098 + i * .049, y: [-.004, .001, 0, .004, .002][i], h: .078, w: .05, style: '900', font: 'Impact, "Arial Narrow Bold", sans-serif', angle: [.03, -.03, .02, -.04, .04][i] }))];

export function dress7769(root: THREE.Object3D, intake: THREE.Object3D, k: ModelKit): void {
  const c = k.config, hw = hardware();
  gapBumper(k.visual, c, k.mats.bumper, 1, .17);
  // White vinyl on dark sheets: read from outside only, and hidden where the sliding wall runs behind the fixed one.
  const outside = (m: THREE.Mesh) => { (m.material as THREE.Material).side = THREE.FrontSide; };
  for (const n of ['mesh_15', 'mesh_11']) for (const o of meshes(root.getObjectByName(n))) (o.material as THREE.Material).depthWrite = true;
  const slid = new THREE.Group(); root.add(slid);
  for (const s of [-1, 1]) {
    const rotY = s > 0 ? 0 : Math.PI;
    outside(sign(root, .42, .46, { x: -.1375, y: .325, z: s * .3545, rotY }, across(BLOCK, s < 0 ? 1 : -1), { name: 'chunk-sponsors' }));
    // On the sliding wall, inside the fixed one, so it slips behind the sponsor board when the hopper shuts.
    outside(sign(slid, .27, .1, { x: -.465, y: .355, z: s * .3472, rotY }, CHUNK, { name: 'chunk-name' }));
    outside(sign(slid, .03, .045, { x: -.598, y: .458, z: s * .3472, rotY }, [{ shape: 'oval', x: 0, y: .015, h: .012, w: .01 }, { shape: 'box', x: 0, y: -.002, h: .02, w: .018 }, { shape: 'bar', x: -.004, y: -.015, h: .012, w: .005 }, { shape: 'bar', x: .004, y: -.015, h: .012, w: .005 }], { name: 'chunk-figure' }));
    // Status light on a black board, standing on the frame rail at the edge of the gap.
    const z = s * .185, lit = s > 0 ? mat(0x2b6bff, { emissive: 0x2b6bff }) : mat(0x35ff62, { emissive: 0x20e050 }); lit.emissiveIntensity = 1.8;
    const y0 = .1, h = s > 0 ? .1 : .075;
    box(root, .004, h + .03, .03, hw.black, .3215, y0 + (h + .03) / 2, z).userData.fuelNoContact = true;
    box(root, .004, h * .5, .012, lit, .3255, y0 + h * .75 + .015, z).userData.fuelNoContact = true;
  }
  root.updateMatrixWorld(true); intake.attach(slid);
}
