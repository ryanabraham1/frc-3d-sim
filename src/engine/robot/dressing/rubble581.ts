import * as THREE from 'three';
import { box, mat } from '../models';
import { sign, type SignItem } from '../signs';
import { hardware, line, rivets, type P3 } from '../../../seasons/2026-rebuilt/photoParts';
import { screws } from './trim';
import { lines, repaint } from './repaint';

/**
 * 581 RUBBLE dressing, read off TBA 2026 photos refs/581-2026: Mz2fMgl (red bumpers, left side) and xS63Y53 (blue, right
 * side). Smoked sponsor boards on both sides of the shooter, about 18 cm tall against the 40 cm hopper posts beside them
 * (the export's are 11 cm); six orange elastic loops pulling the net to the top of the intake-end wall; a silver riveted
 * strip along the foot of that wall; LIMELIGHT on the camera boxes.
 * FKd0wnI (practice robot, a single RUBBLE board) is another build and is not copied.
 * Left out: the flat clear lid over the fixed half. The engine ties the net at the front of that half, so FUEL bulges
 * where the lid would be.
 */
const LEFT: SignItem[] = [
  { t: 'Johnson&Johnson', x: -.052, y: .068, h: .0165, w: .15, style: '400' }, { t: 'MedTech', x: -.088, y: .049, h: .0165, w: .076, style: '400' },
  // Three rounded petals.
  { shape: 'oval', x: .073, y: .04, h: .04, w: .026, angle: .5 }, { shape: 'oval', x: .099, y: .04, h: .04, w: .026, angle: -.5 }, { shape: 'oval', x: .086, y: .021, h: .03, w: .03, line: .005 },
  ...lines(['Johnson', 'Controls'], -.087, .014, .0145, .065, { style: '500' }, .0175), { shape: 'oval', x: -.036, y: .008, h: .032, w: .03 }, ...[-1, 0, 1].map((i): SignItem => ({ shape: 'bar', x: -.036, y: .008 + i * .008, h: .0022, w: .034, angle: .5, color: '#3b3a30' })),
  { t: 'Google', x: .075, y: -.024, h: .029, w: .105, style: '500' },
  // Orange bulldog sticker.
  { shape: 'oval', x: -.012, y: -.056, h: .046, w: .043, color: '#e8792a' }, { shape: 'oval', x: -.012, y: -.057, h: .036, w: .032, color: '#4a3526' }, { shape: 'oval', x: -.012, y: -.063, h: .018, w: .02, color: '#d9a36c' }, { shape: 'bar', x: -.02, y: -.052, h: .005, w: .005, color: '#f4f6fa' }, { shape: 'bar', x: -.004, y: -.052, h: .005, w: .005, color: '#f4f6fa' },
];
const RIGHT: SignItem[] = [
  { t: 'SAN JOSÉ COMMUNITY', x: 0, y: .068, h: .017, w: .22, style: '700', font: '"Arial Narrow", Arial, sans-serif' },
  { t: 'fabworks.', x: -.073, y: .03, h: .021, w: .112, style: '700' }, { t: 'Raytheon', x: .065, y: .033, h: .021, w: .118, style: '900' },
  { shape: 'box', x: -.108, y: -.035, h: .044, w: .038, line: .007, angle: .26 }, { shape: 'triangle', x: -.108, y: -.035, h: .016, w: .018 },
  { t: 'U', x: -.051, y: -.017, h: .021 }, { shape: 'bar', x: -.022, y: -.017, h: .006, w: .006 }, { t: 'S', x: -.051, y: -.049, h: .021 }, { t: 'T', x: -.022, y: -.049, h: .021 },
  { shape: 'ring', x: .032, y: -.029, h: .052, w: .052 }, { t: 'H', x: .032, y: -.029, h: .024, style: 'italic 900' },
  { shape: 'gear', x: .1, y: -.022, h: .05, w: .05 }, { t: 'WCP', x: .1, y: -.022, h: .011, w: .028, style: '900' },
];

export function dress581(root: THREE.Object3D, intake: THREE.Object3D): void {
  const hw = hardware(), smoke = mat(0x34332a, { metal: .05, rough: .12, opacity: .72 }), silver = mat(0xd9dcdd, { metal: .5, rough: .45 }), orange = mat(0xe8562a, { metal: 0, rough: .7 });
  repaint(root, 'frame', 'smoked-hopper-sheet', (_, c) => Math.abs(c.z) > .35 && c.y < .25 ? 'hide' : undefined);
  for (const s of [-1, 1]) {
    const board = box(root, .292, .18, .004, smoke, .196, .25, s * .362); board.name = 'rubble-sponsor-sheet'; board.castShadow = false;
    // Bolted to the frame rail and to the hopper post.
    screws(root, [...line([.075, .175, s * .364], [.325, .175, s * .364], 4), [.062, .325, s * .364] as P3], [0, 0, s], hw.black, .0045);
    for (const x of [.075, .325]) box(root, .02, .02, .028, hw.black, x, .175, s * .347);
    sign(root, .288, .178, { x: .196, y: .25, z: s * .3648, rotY: s < 0 ? Math.PI : 0 }, s < 0 ? LEFT : RIGHT, { name: 'rubble-sponsors' });
    sign(root, .072, .014, { x: .191, y: .404, z: s * .361, rotY: s < 0 ? Math.PI : 0 }, [{ t: 'LIMELIGHT', x: 0, y: 0, h: .0085, w: .066, style: '400' }], { name: 'limelight-mark' });
  }
  const g = new THREE.Group(); root.add(g);
  box(g, .003, .03, .68, silver, -.6475, .262, 0);
  rivets(g, line([-.6495, .262, -.325], [-.6495, .262, .325], 14), 'x', hw.steel, .0048, .004);
  rivets(g, line([-.6465, .292, -.31], [-.6465, .292, .31], 11), 'x', hw.steel, .0052, .004);
  // Doubled elastic from a hole at the wall's top edge up to the net.
  for (let i = 0; i < 6; i++) {
    const z = -.3 + i * .12, d = (i % 2 ? .012 : -.008), pull = .05 + (i % 3) * .008;
    for (const o of [-.0035, .0035]) hw.cable(g, [[-.648, .478, z + o], [-.647, .492, z + o], [-.62, .5, z + d * .4 + o], [-.645 + pull, .508, z + d + o * .4]], orange, .0022);
  }
  g.traverse((o) => { o.userData.fuelNoContact = o.userData.noShadow = true; });
  root.updateMatrixWorld(true); intake.attach(g);
}
