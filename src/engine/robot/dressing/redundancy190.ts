import type * as THREE from 'three';
import { box, mat } from '../models';
import { ledStrip, sign } from '../signs';
import { energyChain } from '../../../seasons/2025-reefscape/teamPartKit';
import { repaint } from './repaint';
import { onto, polycarb } from './reefscapeTrim';

/**
 * 190 Redundancy finish, from the WPI match photo wpb6QXC (TBA 2025, front view with the lift up) and the CAD render in the
 * release thread (chiefdelphi.com/t/503355): smoked clear corner wedges over the drivebase, bright green compliant wheels on the
 * claw's tip, on Gustav's lower end and on the funnel arms' ends, the black energy chain in front of the left (-Z) upright, rainbow cable
 * sleeves down both uprights, and the black plate with a red "190" and a camera in the middle of the top crossbar, with an LED
 * strip on its upper edge. The light-blue sheet standing on one funnel arm of the export is in neither picture: hidden.
 * [EST]: chain section, strip length and sleeve width. Returns the chain's update for the first stage's height.
 */
export function dress190(root: THREE.Object3D): (stage: number) => void {
  const smoke = polycarb(.34, 0x6d6a68), green = mat(0x55d62a, { metal: 0, rough: .5 }), black = mat(0x17181a, { metal: .1, rough: .7 }), alu = mat(0xb9bfc5, { metal: .6, rough: .36 });
  root.getObjectByName('frame')?.traverse((o) => { if (o.name === 'mesh_25') o.visible = false; });
  const size = (b: THREE.Box3) => [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
  repaint(root, 'frame', '', (b, c) => {
    const [x, y, z] = size(b);
    if (b.min.y > .09 && b.max.y < .36 && y > .2 && x > .12 && b.min.y < .12 && Math.abs(c.z) > .2) return smoke;
    if (b.min.y > .1 && b.max.y < .34 && z < .025 && x > .2 && y > .2 && Math.abs(c.z) > .33) return smoke;
    if (b.min.y > .77 && b.max.y < .85 && b.max.x < -.25 && Math.max(x, y, z) < .066 && Math.min(x, z) > .04) return green;
    return undefined;
  });
  repaint(root, 'algae', '', (b) => { const [x, y, z] = size(b); return b.min.x > .24 && b.max.y < .115 && Math.abs(x - .076) < .003 && Math.abs(y - .076) < .003 && z < .06 ? green : undefined; });
  repaint(root, 'effector', '', (b) => { const [x, , z] = size(b); return Math.abs(b.min.x - .27) < .003 && Math.abs(x - .057) < .003 && z > .03 && z < .06 ? green : undefined; });
  const Y = .97, Z = -.206;
  let chain: ReturnType<typeof energyChain> | undefined;
  onto(root, 'frame', (g) => {
    chain = energyChain(g, { fixed: [.158, Y, Z - .04], len: .74, gap: .04, w: .024, t: .016, along: 'z', fill: .86, m: black });
    box(g, .03, .05, .03, black, .148, Y, Z - .04);
    for (const s of [1, -1]) {
      const sleeve = [0xd8322b, 0xf08a24, 0xf2d32c, 0x3aa845, 0x2b62c9];
      for (let i = 0; i < 20; i++) box(g, .014, .0175, .012, mat(sleeve[i % 5], { metal: 0, rough: .8 }), .115, .6 + i * .017, s * .2348);
    }
    box(g, .004, .058, .13, black, .041, .965, 0); box(g, .035, .06, .036, black, .06, .92, 0);
    sign(g, .11, .036, { x: .0436, y: .972, z: 0, rotY: Math.PI / 2 }, [{ t: '190', x: 0, y: 0, h: .034, w: .09, color: '#e23a22', style: 'italic 900' }]);
    ledStrip(g, [[.042, 1.0125, .22], [.042, 1.0125, .0]], 0x8a5bff, { r: .0045, tape: 0x6a46e0 });
  });
  onto(root, 'elevator-stage', (g) => { box(g, .034, .05, .024, alu, .146, Y, Z); });
  return (stage) => chain!.set(Y + stage);
}
