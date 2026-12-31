import * as THREE from 'three';
import { bar, mat } from '../models';
import { ledStrip, sign, type SignItem } from '../signs';
import type { P2 } from '../../../seasons/2026-rebuilt/photoParts';
import { repaint, stroke } from './repaint';

/**
 * 9496 MATTERHORN dressing, read off TBA 2026 photo refs/9496-2026/8Eh4Uct (shooter end, from the robot's right): two white
 * LED strips in the slots down the hood, orange edging with a white line on both hood edges, four inspection stickers, clear
 * polycarbonate shooter side plates, and the sponsor board on the hopper's right side. The left board is seen from inside
 * only: its LEGENDARY INVESTORS labels and one oval logo are drawn, nothing else.
 * Two more names on the right board, and the script inside the oval, can't be read in the only photo and are left off.
 */
const label = (t: string, x: number, w: number): SignItem[] => [{ shape: 'bar', x, y: .172, h: .021, w, color: '#e9ecef' }, { t, x, y: .172, h: .0125, w: w * .9, style: '900', color: '#17191c' }];
const LABELS = [...label('LEGENDARY', .05, .112), ...label('INVESTORS', .158, .096)];
const RIGHT: SignItem[] = [
  ...LABELS,
  { shape: 'ring', x: -.055, y: .115, h: .03, w: .03 }, { t: 'Quantum', x: .008, y: .123, h: .018, w: .085, font: 'Georgia, serif' }, { t: 'ELECTRIC', x: .008, y: .104, h: .0125, w: .08, font: 'Georgia, serif' },
  { shape: 'ring', x: -.1, y: .015, h: .034, w: .034 },
  { shape: 'box', x: .072, y: .035, h: .058, w: .042, line: .003 }, { t: 'Z', x: .072, y: .035, h: .036, style: '900' },
  { shape: 'oval', x: .132, y: .076, h: .044, w: .072, line: .003 }, { shape: 'swoosh', x: .132, y: .074, h: .016, w: .05 },
  { shape: 'gear', x: .122, y: -.052, h: .05, w: .05 },
  // The team's lynx head.
  ...[[-.035, -.03, -.03, .0], [-.03, .0, -.012, -.022], [-.012, -.022, .012, -.022], [.012, -.022, .03, .0], [.03, .0, .035, -.03], [.035, -.03, .028, -.07], [.028, -.07, .0, -.098], [.0, -.098, -.028, -.07], [-.028, -.07, -.035, -.03],
    [-.022, -.044, -.006, -.053], [.022, -.044, .006, -.053], [-.007, -.074, .007, -.074], [0, -.074, 0, -.084], [-.01, -.028, -.004, -.044], [.01, -.028, .004, -.044], [-.03, -.06, -.014, -.064], [.03, -.06, .014, -.064], [-.026, -.072, -.012, -.072], [.026, -.072, .012, -.072]]
    .map(([a, b, c, d]) => stroke(a + .02, b, c + .02, d, .0032)),
  { t: 'REBUILT', x: .115, y: -.112, h: .026, w: .105, style: '900', font: '"Arial Black", Arial, sans-serif' },
];
const LEFT: SignItem[] = [...LABELS.map((i) => ({ ...i, x: i.x - .13 })), { shape: 'oval', x: .03, y: .118, h: .044, w: .072, line: .003 }, { shape: 'swoosh', x: .03, y: .116, h: .016, w: .05 }];
/** Outer face of the hood in side view, bottom to top (CAD). */
const HOOD: P2[] = [[.297, .163], [.31, .18], [.322, .2], [.333, .24], [.337, .28], [.337, .34], [.337, .40], [.337, .46], [.333, .5], [.326, .525], [.312, .554]];

export function dress9496(root: THREE.Object3D): void {
  const clear = mat(0xb4bfc8, { metal: 0, rough: .1, opacity: .26 }), orange = mat(0xf07418, { metal: 0, rough: .5 }), white = mat(0xeef0ee, { metal: 0, rough: .6 });
  repaint(root, 'frame', '0.647059', (b, c) => Math.abs(c.z) > .335 && b.max.y - b.min.y > .2 && b.max.x - b.min.x > .1 ? clear : undefined);
  const g = new THREE.Group(); g.name = 'matterhorn-hood-trim'; root.add(g);
  for (const s of [-1, 1]) {
    ledStrip(g, HOOD.map(([x, y]) => [x + .001, y, s * .0955]), 0xf3f6ff, { pitch: .0105, r: .0032, tape: 0xdfe2e4 });
    const top = HOOD[HOOD.length - 1];
    bar(g, [top[0] + .002, top[1] + .001, s * .0955], [top[0] - .028, top[1] + .003, s * .0955], .013, orange).scale.z = .3;
    for (let i = 1; i < HOOD.length; i++) {
      const [a, b] = [HOOD[i - 1], HOOD[i]];
      bar(g, [a[0] + .0005, a[1], s * .287], [b[0] + .0005, b[1], s * .287], .006, orange); bar(g, [a[0] + .0005, a[1], s * .2825], [b[0] + .0005, b[1], s * .2825], .003, white);
    }
    sign(root, .43, .375, { x: -.121, y: .344, z: s * .3442, rotY: s < 0 ? Math.PI : 0 }, s < 0 ? LEFT : RIGHT, { name: 'matterhorn-sponsors' });
  }
  // Inspection stickers on the hood panels.
  for (const [y, z] of [[.485, .215], [.445, .215], [.49, .02], [.485, -.17]]) sign(root, .062, .021, { x: .3385, y, z, rotY: Math.PI / 2 }, [
    { shape: 'oval', x: -.022, y: 0, h: .014, w: .014, color: y < .46 ? '#d8c02a' : '#b9a9a6' }, { t: 'INSPECTED', x: .006, y: .003, h: .004, color: '#555' }, { t: 'FIRST', x: .02, y: -.004, h: .005, color: '#333' }], { background: '#d9d4d0', name: 'inspection-sticker' });
  g.traverse((o) => { o.userData.fuelNoContact = o.userData.noShadow = true; });
}
