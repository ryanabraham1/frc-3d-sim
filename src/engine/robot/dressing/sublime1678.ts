import type * as THREE from 'three';
import { mat } from '../models';
import { ledStrip, sign, type SignItem } from '../signs';
import { cyl, flexWheel } from '../../../seasons/2025-reefscape/teamPartKit';
import { repaint } from './repaint';
import { onto, polycarb } from './reefscapeTrim';
import { meshes } from './trim';

/**
 * 1678 Sublime finish, from the shop photo LTjVEkF (TBA 2025; cd0 is the same picture): black ribbed bottom roller, a stack of
 * five green compliant wheels in the middle of the outer shaft, green wheel stacks between black stars on the inner shaft (the
 * CAD has a full row of green stars there), clear intake and ALGAE side plates, the green "SUBLIME" and the white
 * sponsor column on the elevator's black panel, and purple LEDs on the elevator's top bar and down the upright beside the electronics.
 * [EST]: wheel sizes and spacing, LED strip ends. Call after the intake and ALGAE nodes have been split.
 */
export function dress1678(root: THREE.Object3D): void {
  const clear = polycarb(.3), green = mat(0x55d62a, { metal: 0, rough: .5 }), black = mat(0x17181a, { metal: 0, rough: .7 }), rib = mat(0x25272a, { metal: 0, rough: .85 });
  const hex = (o: THREE.Mesh) => ((Array.isArray(o.material) ? o.material[0] : o.material) as THREE.MeshStandardMaterial).color.getHex();
  const part = (n: string) => { const o = root.getObjectByName(n); return o ? meshes(o) : []; };
  for (const o of part('intake-front')) if (hex(o) === 0x65a149) o.visible = false;
  for (const o of part('intake-back')) if (hex(o) === 0x65a149) o.material = black;
  const alu = mat(0xb9bfc6, { metal: .55, rough: .38 }), white = mat(0xe6e8ea, { metal: 0, rough: .5 });
  for (const o of meshes(root)) if (o.name.startsWith('restored-tube')) o.material = alu; // bare elevator tubes (they reflected the dark sky)
  onto(root, 'intake-front', (g) => { cyl(g, .0125, .54, white, [-.5355, .1625, 0], 'z', 14); for (let i = -2; i <= 2; i++) flexWheel(g, [-.5355, .1625, i * .036], .0508, .022, green, green, 6); });
  onto(root, 'intake-back', (g) => { for (const z of [-.105, -.078, -.013, .013, .078, .105]) flexWheel(g, [-.3315, .2865, z], .0445, .02, green, green, 6); });
  onto(root, 'intake-head', (g) => { for (let i = 0; i < 25; i++) cyl(g, .0278, .011, i % 2 ? rib : black, [-.457, .0335, (i - 12) * .0218], 'z', 20); });
  const plate = (b: THREE.Box3) => b.max.z - b.min.z < .0066 && Math.max(b.max.x - b.min.x, b.max.y - b.min.y) > .11;
  for (const n of ['intake', 'intake-upper', 'intake-lower', 'intake-head']) repaint(root, n, '', (b) => plate(b) ? clear : undefined);
  repaint(root, 'algae-intake-pads', '', (b) => b.max.y - b.min.y > .44 && b.max.x - b.min.x > .07 ? clear : undefined);
  const w = '#eef0f0', lime = '#6fe03a', X = .1775, Y = .6575;
  const t = (text: string, x: number, y: number, h: number, width: number, style?: string, color = w): SignItem => ({ t: text, x: x - X, y: y - Y, h, w: width, style, color });
  const wave = (x0: number, n: number, y: number): SignItem[] => Array.from({ length: n * 6 }, (_, i) => {
    const px = (k: number) => x0 + k * .0045, py = (k: number) => y - .008 * Math.abs(Math.sin(k * Math.PI / 6)), a = px(i), b = px(i + 1), c = py(i), d = py(i + 1);
    return { shape: 'bar', x: (a + b) / 2 - X, y: (c + d) / 2 - Y, h: .0028, w: Math.hypot(b - a, d - c) * 1.15, angle: Math.atan2(d - c, b - a), color: lime };
  });
  onto(root, 'elevator-stage', (g) => {
    sign(g, .196, .646, { x: X, y: Y, z: .2252 }, [
      { poly: [[0, .02], [.017, .002], [0, -.016], [-.017, .002]], x: .147 - X, y: .93 - Y, h: .03, color: w, line: .003 }, { poly: [[0, .011], [.009, .001], [0, -.009], [-.009, .001]], x: .147 - X, y: .93 - Y, h: .02, color: w, line: .003 },
      t('DJUSD', .147, .893, .018, .062, '600'), t('Clifford I', .145, .853, .016, .072, '500'), t('Anderson', .145, .832, .016, .072, '500'),
      { shape: 'triangle', x: .094 - X, y: .786 - Y, h: .015, w: .016, color: w }, t('TechnipFMC', .153, .785, .015, .096),
      ...wave(.084, 3, .713), ...wave(.192, 3, .713), { shape: 'bar', x: .17 - X, y: .704 - Y, h: .05, w: .008, color: lime }, { shape: 'bar', x: .163 - X, y: .727 - Y, h: .008, w: .02, color: lime },
      t('SUBLIME', .178, .665, .046, .17, '900', lime),
      { shape: 'box', x: .118 - X, y: .565 - Y, h: .034, w: .042, color: w }, t('KINGS', .118, .565, .011, .038, '900', '#17181a'), t('MMF', .212, .567, .022, .068, '500'),
      t('UCDAVIS', .142, .513, .022, .11, '800'), { shape: 'gear', x: .242 - X, y: .513 - Y, h: .044, color: w }, t('WCP', .242, .513, .01, .024, '800', '#17181a'),
      t('fabworks.', .175, .468, .02, .1), t('LOCKHEED MARTIN', .175, .434, .011, .13, 'italic 700'), t('VIVIDHOSTING', .175, .403, .015, .115, '500'),
      { shape: 'box', x: .128 - X, y: .36 - Y, h: .03, w: .024, color: w }, t('Bambu', .19, .37, .015, .062), t('Lab', .176, .35, .015, .034),
    ], { name: 'sublime-banner' });
  });
  onto(root, 'frame', (g) => {
    ledStrip(g, [[.09, 1.026, .2492], [.265, 1.026, .2492]], 0x8f3dff, { r: .0045, tape: 0x5a24b8 });
    ledStrip(g, [[.0752, .6, .165], [.0752, .97, .165]], 0x8f3dff, { r: .0045, tape: 0x5a24b8 });
  });
}
