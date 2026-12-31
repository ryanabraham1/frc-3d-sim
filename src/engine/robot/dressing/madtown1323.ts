import * as THREE from 'three';
import { sign, type SignItem } from '../signs';
import { lines, stroke } from './repaint';

/**
 * 1323 MadTown side boards, read off TBA 2026 studio photos refs/1323-2026: R6IoG5z (left side) and afnr2QW (right side).
 * Positions and sizes are the photo's, with the perspective of each panel taken out (± 5 mm on a 0.59 x 0.39 m panel).
 */
const NARROW = '"Arial Narrow", Arial, sans-serif', TECH = '"Bahnschrift", "Trebuchet MS", sans-serif', SERIF = 'Georgia, serif';
const path = (pts: number[][], x: number, y: number, w: number, close = false): SignItem[] => (close ? [...pts, pts[0]] : pts).slice(1).map((q, i) => { const p = pts[i]; return stroke(x + p[0], y + p[1], x + q[0], y + q[1], w); });
const both = (pts: number[][], x: number, y: number, w: number): SignItem[] => [...path(pts, x, y, w), ...path(pts.map(([a, b]) => [-a, b]), x, y, w)];
/** Lynx head: tall ears with tufts, ragged cheeks, slanted eyes, muzzle. */
const lynx = (x: number, y: number): SignItem[] => [
  ...both([[.009, .013], [.018, .019], [.025, .055], [.031, .024], [.033, .008], [.038, -.012], [.032, -.008], [.037, -.03], [.029, -.022], [.03, -.043], [.021, -.03], [.02, -.034]], x, y, .0032),
  ...both([[.021, .024], [.024, .04], [.027, .02]], x, y, .0024), ...both([[0, .013], [.009, .013]], x, y, .003),
  ...both([[.004, -.011], [.018, -.003], [.013, -.012], [.004, -.011]], x, y, .003), ...both([[.0, -.034], [.007, -.033], [.003, -.043], [.0, -.045]], x, y, .0045), ...both([[.012, -.03], [.009, -.043], [.001, -.052]], x, y, .0028),
];
const believe = (x: number, y: number, y2: number): SignItem[] => [
  { t: 'WEBELIEVE', x, y, h: .03, w: .178, style: '900', font: NARROW }, { t: 'MADERAUNIFIED', x: x + .026, y: y2, h: .0145, w: .126, style: '900', font: NARROW },
  { shape: 'bar', x: x - .064, y: y2 + .004, h: .0038, w: .04 }, { shape: 'bar', x: x - .064, y: y2 - .0045, h: .0038, w: .04 },
];
const wcp = (x: number, y: number, d: number): SignItem[] => [{ shape: 'gear', x, y, h: d, w: d }, { t: 'WCP', x, y, h: d * .21, w: d * .54, style: '900' }];
const LEFT: SignItem[] = [
  ...believe(-.165, .119, .09),
  { t: 'form', x: .001, y: .105, h: .022, w: .055, style: '700' }, { t: 'labs', x: .054, y: .105, h: .022, w: .05, style: '400' },
  ...both([[.0, -.004], [.014, .012], [.013, -.001], [.0, -.004], [.008, -.013], [.012, -.002]], .103, .105, .0024),
  // Ferris wheel over the ribbon.
  ...path(Array.from({ length: 13 }, (_, i) => [Math.cos(i * Math.PI / 12) * .032, Math.sin(i * Math.PI / 12) * .037]), -.182, .026, .0026), ...[1, 2, 3, 4, 5].map((i) => stroke(-.182, .028, -.182 + Math.cos(i * Math.PI / 6) * .031, .026 + Math.sin(i * Math.PI / 6) * .036, .0016)),
  ...Array.from({ length: 7 }, (_, i): SignItem => ({ shape: 'oval', x: -.182 + Math.cos(i * Math.PI / 6) * .034, y: .026 + Math.sin(i * Math.PI / 6) * .039, h: .006, w: .006 })),
  { t: 'MADERA', x: -.18, y: .012, h: .027, w: .1, style: '900', font: SERIF, angle: -.03 }, { shape: 'bar', x: -.18, y: -.009, h: .0125, w: .074, line: .0015 }, { t: 'DISTRICT FAIR', x: -.18, y: -.009, h: .0085, w: .068, font: SERIF },
  { shape: 'bar', x: -.071, y: .032, h: .068, w: .058 }, { shape: 'triangle', x: -.0715, y: .045, h: .046, w: .032, angle: Math.PI, color: '#23221a' }, { t: 'PG&E', x: -.071, y: -.012, h: .023, w: .056, style: '900', font: NARROW },
  ...path([[-.04, -.022], [-.012, .033], [.004, .005]], .026, .018, .0085), ...path([[-.022, -.004], [.0, -.004]], .026, .018, .006), { shape: 'bar', x: .045, y: .036, h: .009, w: .056 }, { shape: 'bar', x: .046, y: .007, h: .058, w: .0095 }, { t: 'METAL FINISHING', x: .008, y: -.021, h: .0085, w: .057 },
  // Justice with her scales.
  ...path([[0, .036], [0, .03]], .1, .018, .008), ...path([[0, .026], [.002, -.012], [-.002, -.034]], .1, .018, .011), ...path([[-.008, -.036], [.008, -.036]], .1, .018, .004), ...path([[.002, .02], [.018, .037]], .1, .018, .0034), ...path([[.01, .028], [.028, .03]], .1, .018, .0018),
  ...[.01, .027].flatMap((u) => [...path([[u - .005, .012], [u, .028], [u + .005, .012]], .1, .018, .0012), { shape: 'oval', x: .1 + u, y: .029, h: .004, w: .011 } as SignItem]), ...path([[-.009, .02], [-.011, -.03]], .1, .018, .002),
  { t: 'FAST LEGAL', x: .177, y: .012, h: .0165, w: .094, font: SERIF }, { t: '— GROUP —', x: .177, y: -.009, h: .01, w: .08, font: SERIF },
  ...lynx(.222, .073),
  { t: 'fabworks.', x: -.168, y: -.055, h: .025, w: .146, style: '700' },
  { t: 'Star', x: .042, y: -.054, h: .025, w: .055, style: '400', font: TECH }, ...path([[0, .024], [.0035, .0035], [.014, 0], [.0035, -.0035], [0, -.026], [-.0035, -.0035], [-.012, 0], [-.0035, .0035]], .077, -.054, .0028, true), { t: 'Finishes', x: .135, y: -.054, h: .025, w: .095, style: '400', font: TECH },
  { t: 'Greater Madera Kiwanis Club', x: -.116, y: -.124, h: .014, w: .228, style: '700', font: TECH }, { t: 'Madera Breakfast Lions', x: -.136, y: -.148, h: .014, w: .188, style: '700', font: TECH },
  { t: 'Madera Evening Lions', x: .1, y: -.124, h: .014, w: .165, style: '700', font: TECH }, { t: 'Tesei Family', x: .066, y: -.148, h: .014, w: .094, style: '700', font: TECH },
  ...wcp(.226, -.118, .07),
];
const RIGHT: SignItem[] = [
  ...believe(-.165, .112, .083),
  { shape: 'box', x: -.218, y: .036, h: .026, w: .058 }, { shape: 'bar', x: -.218, y: .029, h: .013, w: .058 }, { t: 'PMMI', x: -.218, y: .009, h: .018, w: .056, style: 'italic 900' }, { shape: 'bar', x: -.218, y: -.011, h: .013, w: .058 }, { shape: 'box', x: -.218, y: -.02, h: .024, w: .054 },
  { t: 'ADCO', x: -.122, y: .02, h: .032, w: .094, style: '700' }, { t: 'where products meet packaging', x: -.122, y: -.006, h: .007, w: .1, style: 'italic 600' },
  // Ring with a slanted stripe triangle cut in.
  ...path(Array.from({ length: 21 }, (_, i) => [Math.cos(-.75 + i * .222) * .03, .002 + Math.sin(-.75 + i * .222) * .034]), -.034, .024, .009), { shape: 'triangle', x: -.03, y: .013, h: .052, w: .034, angle: Math.PI }, ...path([[-.018, -.034], [-.001, .014]], -.034, .024, .006), ...path([[-.026, -.02], [-.006, .02]], -.034, .024, .005),
  ...path([[-.076, .02], [.076, .031], [.074, -.02], [.0, -.038], [-.076, -.026]], .09, .035, .0036, true), ...path([[0, -.005], [0, -.038]], .09, .035, .003), { t: 'evapco', x: .089, y: .041, h: .022, w: .124, style: '900', font: '"Arial Black", Arial, sans-serif' }, { shape: 'leaf', x: .126, y: .008, h: .018, w: .013, angle: -.5 },
  ...lynx(.226, .083),
  { t: 'B-K LIGHTING', x: .045, y: -.066, h: .022, w: .2, style: '900' }, { t: 'fabworks.', x: -.188, y: -.07, h: .024, w: .134, style: '700' },
  ...lines(['Madera Kiwanis Club', 'Madera Sunrise Rotary'], -.176, -.122, .0145, .164, { style: '700', font: TECH }, .0245), { t: 'Madera Rotary Foundation', x: .04, y: -.118, h: .0145, w: .2, style: '700', font: TECH }, { t: 'Zaks Enterprises', x: .001, y: -.1425, h: .0145, w: .126, style: '700', font: TECH },
  ...wcp(.2, -.112, .076),
];

/** Boards on the fixed side walls: centre `x`, foot `y0`, top `y1`, outer face at ±`z`. */
export function dress1323(parent: THREE.Object3D, x: number, y0: number, y1: number, z: number): void {
  const h = y1 - y0, s = h / .392, fit = (list: SignItem[]) => list.map((i) => ({ ...i, y: i.y * s }));
  for (const side of [-1, 1]) {
    const board = sign(parent, .585, h, { x, y: (y0 + y1) / 2, z: side * z, rotY: side < 0 ? Math.PI : 0 }, fit(side < 0 ? LEFT : RIGHT), { name: 'madtown-sponsors' });
    // The far board does not show through two smoked sheets and the rotor (both photos).
    (board.material as THREE.Material).side = THREE.FrontSide;
  }
}
