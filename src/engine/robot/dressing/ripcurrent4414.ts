import * as THREE from 'three';
import { sign, type SignItem } from '../signs';
import { meshes } from './trim';

/**
 * 4414 dressing, read off two match photos (TBA 2026 0DqbRg6, side and shooter end; mYDBhBN, shooter end): white cut-vinyl
 * "fabworks." on the shooter-end sheet, the sponsor block on both side walls between the teal corner column and the intake
 * end, a MAIN BREAKER label at the foot of one column, and smoked sheets clear enough to see the FUEL through.
 * [EST] the bear badge and FRCDesign.org icon are simplified; two small names in the third row are unreadable and left out.
 */
const heavy = { style: '800', font: '"Segoe UI", "Arial", sans-serif' } as const, thin = { style: '600' } as const;
const BOARD: SignItem[] = [
  { t: 'HAAS', x: -.012, y: .125, h: .036, w: .1, style: 'italic 900', font: '"Arial Black", "Arial", sans-serif' }, { shape: 'bar', x: -.067, y: .122, h: .007, w: .028 },
  { t: 'Google', x: -.082, y: .055, h: .026, w: .075, style: '500' },
  { shape: 'gear', x: -.008, y: .046, h: .056, w: .056 }, { t: 'WCP', x: -.008, y: .046, h: .011, w: .03 },
  { shape: 'box', x: .078, y: .06, h: .016, w: .022 }, { t: 'FRCDesign.org', x: .078, y: .036, h: .013, w: .072, ...thin },
  { t: 'DoDSTEM', x: -.09, y: -.012, h: .014, w: .056 }, { t: 'Raytheon', x: .09, y: -.018, h: .014, w: .056 },
  { t: 'Steve Bull', x: -.09, y: -.05, h: .012, w: .046, ...thin }, { t: 'WBL Properties', x: -.018, y: -.052, h: .012, w: .07, ...thin }, { t: 'Ralph Martinez', x: .068, y: -.056, h: .012, w: .07, ...thin },
  { shape: 'ring', x: -.092, y: -.118, h: .04, w: .04 }, { shape: 'oval', x: -.092, y: -.122, h: .02, w: .022 }, { shape: 'oval', x: -.1, y: -.11, h: .008, w: .008 }, { shape: 'oval', x: -.084, y: -.11, h: .008, w: .008 },
  { shape: 'bar', x: -.063, y: -.118, h: .034, w: .003 }, { t: 'RIPCURRENT', x: .032, y: -.12, h: .029, w: .165, style: '800' },
];

/** Side wall z = ±.442 and shooter-end wall x = .349 are the CAD's own sheet faces. */
export function dress4414(root: THREE.Object3D): void {
  for (const m of meshes(root)) for (const a of Array.isArray(m.material) ? m.material : [m.material]) {
    if (!(a instanceof THREE.MeshStandardMaterial)) continue;
    if (a.name === '4414-smoked-hopper') { a.color.set(0x2a2620); a.opacity = .3; a.depthWrite = false; }
    if (a.name === '4414-dark-hopper-sides') { a.color.set(0x24211d); a.opacity = .5; a.depthWrite = false; }
  }
  // The simulator's lit signal light (`lightAt`) stands on the CAD light's base in place of its unlit lens.
  const lens = root.getObjectByName('mesh40848_mesh'); if (lens) lens.visible = false;
  sign(root, .34, .1, { x: .3515, y: .395, z: 0, rotY: Math.PI / 2 }, [{ t: 'fabworks.', x: 0, y: 0, h: .056, w: .3, ...heavy }], { name: 'ripcurrent-fabworks' });
  for (const s of [-1, 1]) sign(root, .25, .32, { x: -.06, y: .37, z: s * .4445, rotY: s > 0 ? 0 : Math.PI }, BOARD, { name: 'ripcurrent-sponsors' });
  sign(root, .046, .01, { x: .3545, y: .19, z: -.222, rotY: Math.PI / 2 }, [{ t: 'MAIN BREAKER', x: 0, y: 0, h: .006, w: .042, color: '#15171a' }], { background: '#f1f2ef', name: 'ripcurrent-breaker-label' });
}
