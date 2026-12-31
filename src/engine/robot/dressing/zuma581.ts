import * as THREE from 'three';
import { box, mat } from '../models';
import { sign, type SignItem } from '../signs';
import { energyChain } from '../../../seasons/2025-reefscape/teamPartKit';
import { repaint } from './repaint';
import { onto } from './reefscapeTrim';
import { meshes } from './trim';

/**
 * 581 Zuma finish, from the match photos h36soOY (TBA 2025, seen from the intake side) and images 2, 7 and 9 of the CAD thread
 * (chiefdelphi.com/t/501533): bright perforated aluminium arm and elevator tubes; white "ZUMA" down the black cover on the
 * left (-Z) upright with the team's orange badge above and a white emblem below; the shield in front of the elevator is dark
 * smoked polycarbonate with white sponsor prints (images 7 and 9 look through it, image 2 shows the prints by the left upright);
 * and the black energy chain beside the left upright, from the upright's top down in a loop and up to the carriage.
 * [EST]: chain section and end heights; only the prints by the left upright in image 2 are drawn, the unreadable line as a bar.
 * Returns the chain's update for the carriage's drop from the export pose (<= 0).
 */
export function dress581(root: THREE.Object3D): (drop: number) => void {
  const bright = mat(0xdde1e5, { metal: .35, rough: .4 }), alu = mat(0xb9bfc6, { metal: .55, rough: .38 }), black = mat(0x141517, { metal: 0, rough: .8 });
  const smoke = mat(0x23262a, { metal: 0, rough: .2, opacity: .72 }), w = '#e9eaec';
  for (const o of meshes(root)) if (o.name.startsWith('restored-tube')) o.material = alu;
  repaint(root, 'arm', '', (b) => b.max.y - b.min.y > .5 ? bright : undefined);
  repaint(root, 'frame', '', (b) => {
    const x = b.max.x - b.min.x, y = b.max.y - b.min.y, z = b.max.z - b.min.z;
    if (b.min.x > .18 && y > .6 && z > .4 && b.min.y > .1 && b.max.y < .73) return smoke;
    return b.min.x > .12 && b.max.x < .152 && y > .88 && z > .1 && x < .03 ? 'hide' : undefined; // the chain's envelope block
  });
  const FIX = 1.0, END = 1.782;
  let chain: ReturnType<typeof energyChain> | undefined;
  onto(root, 'frame', (g) => {
    chain = energyChain(g, { fixed: [.137, FIX, -.186], len: .96, gap: .082, w: .026, t: .015, along: 'z', fill: .86, m: black });
    box(g, .07, .03, .012, alu, .165, FIX, -.184);
    const letters: SignItem[] = [...'ZUMA'].map((t, i) => ({ t, x: 0, y: .125 - i * .078, h: .054, w: .062, color: w, style: '900' }));
    sign(g, .125, .7, { x: .175, y: .666, z: -.2312, rotY: Math.PI }, [
      { shape: 'oval', x: 0, y: .27, h: .068, w: .062, color: '#f3e9e0' }, { shape: 'oval', x: 0, y: .27, h: .06, w: .054, color: '#e2622b' }, { t: '581', x: 0, y: .27, h: .024, w: .046, color: '#33415f', style: '900' }, ...letters,
      { shape: 'oval', x: -.016, y: -.245, h: .046, w: .036, color: w }, { shape: 'oval', x: .02, y: -.228, h: .03, w: .03, color: w }, { shape: 'oval', x: .004, y: -.268, h: .026, w: .034, color: w },
    ], { name: 'zuma-banner' });
    const face = new THREE.Group(); face.position.set(.3605, .27, -.13); face.rotation.z = .03; g.add(face); // the shield leans back 1.7 degrees
    sign(face, .19, .2, { x: .001, y: 0, z: 0, rotY: Math.PI / 2 }, [
      { t: 'Google', x: .045, y: .075, h: .02, w: .075, color: w, style: '500' }, { shape: 'bar', x: .035, y: .048, h: .0025, w: .1, color: w },
      { shape: 'bar', x: .02, y: .015, h: .009, w: .095, color: w }, { shape: 'ring', x: -.055, y: -.035, h: .036, w: .036, color: w },
      { shape: 'oval', x: -.005, y: -.035, h: .038, w: .04, color: w }, { t: 'U Y', x: .05, y: -.022, h: .014, w: .036, color: w }, { t: 'S T', x: .05, y: -.046, h: .014, w: .036, color: w },
    ], { name: 'shield-sponsors' });
  });
  onto(root, 'carriage', (g) => { box(g, .05, .03, .014, alu, .165, END, -.104); });
  chain!.set(END);
  return (drop) => chain!.set(END + drop);
}
