import type * as THREE from 'three';
import { mat } from '../models';
import { sign, type SignItem } from '../signs';
import { repaint } from './repaint';
import { onto, polycarb } from './reefscapeTrim';

/**
 * 111 finish, from the TBA 2025 photos IwCTZX5 (the version with the floor intake, which this CAD is) and 1fRSSxW (studio, before
 * it): tie-dye sponsor boards on the elevator's side panels, bright green 4 in wheels at the root of the ALGAE hook, a smoked
 * clear CORAL hood and electronics cover, silver elevator. The small wheels at the hook's tip are black on the floor-intake
 * version (green 4 in ones only before it), so they stay. [EST]: the board on the right (+Z) side; no photo shows it.
 */
const tieDye: [number, number, number, number, string, number][] = [ // x, y, w, h, colour, angle on a 0.13 x 0.83 m board
  [0, .33, .07, .05, '#e2503c', .4], [-.035, .3, .05, .1, '#f0b24a', -.3], [.03, .27, .06, .1, '#dc4a34', .5], [-.03, .2, .06, .08, '#e8843a', .7], [.035, .17, .055, .06, '#2f7fd0', -.5],
  [-.02, .12, .08, .06, '#d8402f', .3], [.03, .09, .06, .07, '#8a3f8e', .9], [-.035, .05, .05, .07, '#4fae5c', -.6], [.025, .02, .07, .06, '#d9662e', .4], [-.02, -.04, .08, .08, '#2ea564', .2],
  [.035, -.06, .05, .08, '#2a86d8', .8], [-.03, -.12, .06, .08, '#2f6fdb', -.4], [.02, -.13, .08, .06, '#b8284a', .3], [0, -.2, .1, .08, '#b42062', -.5], [.035, -.24, .05, .08, '#d22c4c', .5],
  [-.035, -.26, .05, .09, '#7a2a96', .3], [.01, -.31, .09, .07, '#2758c8', -.6], [-.02, -.36, .06, .06, '#2a49b4', .2], [.03, -.34, .05, .06, '#5a35b0', .7],
];
function board(chamfer: 1 | -1): SignItem[] {
  const c = chamfer, w = '#f6f7f9', out: SignItem[] = [
    { poly: [[-.065 * c, .412], [.007 * c, .414], [.065 * c, .355], [.065 * c, -.412], [.063 * c, -.414], [-.065 * c, -.345]], x: 0, y: 0, h: 0, color: '#c94a5a' },
  ];
  for (const [x, y, bw, h, color, angle] of tieDye) out.push({ shape: 'leaf', x: x * c * .8, y, h: h * 1.5, w: bw * 1.25, color, angle: angle + Math.PI / 2 }, { shape: 'oval', x: x * c * .8, y, h: h * .75, w: bw * .75, color, angle });
  const hex = (x: number, y: number, r: number): SignItem[] => [{ poly: Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3) * r, Math.sin(i * Math.PI / 3) * r] as [number, number]), x, y, h: 0, color: w, line: .003 }, { t: 'W', x, y, h: r * .9, w: r * 1.3, color: w, style: '900' }];
  out.push({ t: '3', x: -.03, y: .31, h: .052, color: w, style: '700' }, ...hex(.02, .31, .03), { t: '1996-2025', x: -.003, y: .268, h: .011, w: .08, color: w },
    { shape: 'ring', x: -.045, y: .235, h: .022, w: .022, color: w }, { t: 'FOUNDATION', x: .014, y: .234, h: .013, w: .078, color: w }, ...hex(-.04, .185, .018), { t: 'WildStang', x: .02, y: .197, h: .011, w: .06, color: w, style: '500' }, { t: 'Robotics', x: .02, y: .184, h: .011, w: .055, color: w, style: '500' }, { t: 'Support', x: .02, y: .17, h: .011, w: .05, color: w, style: '500' },
    { t: 'REV', x: 0, y: .125, h: .034, w: .11, color: w, style: 'italic 900' }, { t: 'ROBOTICS', x: .003, y: .099, h: .009, w: .1, color: w }, { t: '///ATS', x: 0, y: .066, h: .026, w: .112, color: w, style: '900' }, { t: 'LIFE SCIENCES SYSTEMS', x: 0, y: .045, h: .008, w: .1, color: w },
    { t: 'H', x: -.035, y: .008, h: .032, color: w, style: 'italic 900' }, { t: 'MARCRES', x: .022, y: -.002, h: .014, w: .065, color: w, style: '900' }, { t: 'METALWERKS', x: .022, y: -.014, h: .007, w: .055, color: w },
    { shape: 'swoosh', x: 0, y: -.035, h: .012, w: .08, color: w }, { t: 'Nordson', x: .003, y: -.056, h: .023, w: .11, color: w, style: 'italic 700' }, { t: 'Peterson', x: -.008, y: -.098, h: .021, w: .09, color: w, angle: .35, font: 'cursive', style: '700' }, { shape: 'triangle', x: .015, y: -.125, h: .016, w: .07, color: w, line: .002 },
    { t: 'slack', x: .012, y: -.165, h: .026, w: .08, color: w, style: '800' }, { shape: 'gear', x: -.045, y: -.165, h: .024, w: .024, color: w }, { t: 'AUTOMATIC', x: .01, y: -.2, h: .011, w: .085, color: w }, { t: 'PRECISION', x: .01, y: -.214, h: .011, w: .085, color: w }, { t: 'AMT', x: .014, y: -.25, h: .028, w: .075, color: w, style: '900' }, { shape: 'ring', x: -.042, y: -.25, h: .022, w: .022, color: w },
    { t: 'WOODWARD', x: .004, y: -.288, h: .012, w: .1, color: w }, { t: '214', x: .015, y: -.322, h: .024, w: .06, color: w, style: '900' });
  return out;
}

export function dress111(root: THREE.Object3D): void {
  const green = mat(0x3fd02a, { metal: 0, rough: .5 }), smoke = polycarb(.42, 0x6f716c);
  repaint(root, 'algae-head', '', (b) => Math.abs(b.max.y - b.min.y - .1015) < .003 && b.max.x - b.min.x < .03 ? green : undefined);
  repaint(root, 'coral-head', '', (b) => b.max.y - b.min.y > .3 ? smoke : undefined);
  onto(root, 'frame', (g) => {
    sign(g, .13, .828, { x: -.294, y: .587, z: -.1425, rotY: Math.PI }, board(1), { name: 'sponsor-board-left' });
    sign(g, .13, .828, { x: -.294, y: .587, z: .1425 }, board(-1), { name: 'sponsor-board-right' });
  });
}
