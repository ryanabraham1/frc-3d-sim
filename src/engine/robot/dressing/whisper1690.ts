import * as THREE from 'three';
import { mat } from '../models';
import { sign, type SignItem } from '../signs';
import { repaint } from './repaint';
import { onto } from './reefscapeTrim';
import { meshes } from './trim';

/**
 * 1690 Whisper finish, from cd0 (reveal thread, the mast side) and G2ptyzC (TBA 2025, the intake side):
 * green compliant stars on the outer intake shaft (both photos; the inner rows are blue in G2ptyzC and in the CAD), the glowing
 * LED ring plate on the mast top, and the black sponsor plate at the foot of the mast between the two side braces.
 * The export's red bumper block (its lower edge showed under the sim's bumper) is hidden.
 * [EST]: the plate's exact outline and lean (it follows the braces). The black energy chain down the mast in cd0 is not drawn:
 * its ends can't be placed from one photo. Call after the intake has been split into its rollers.
 */
export function dress1690(root: THREE.Object3D): void {
  const green = mat(0x4fd62c, { metal: 0, rough: .5 }), black = mat(0x141517, { metal: .1, rough: .5 });
  repaint(root, 'frame', '', (b) => b.max.x - b.min.x > .75 && b.min.y < .01 && b.max.y - b.min.y > .12 && b.max.y < .14 ? 'hide' : undefined);
  const front = root.getObjectByName('intake-front');
  if (front) for (const o of meshes(front)) if (((Array.isArray(o.material) ? o.material[0] : o.material) as THREE.MeshStandardMaterial).color.getHex() === 0x0711ff) o.material = green;
  const glow = new THREE.MeshStandardMaterial({ color: 0xb77cff, emissive: 0x9a45ff, emissiveIntensity: 1.1, roughness: .4 });
  repaint(root, 'frame', '', (b) => b.min.y > 1.045 && b.max.y < 1.065 && b.max.z - b.min.z > .28 ? glow : undefined);
  onto(root, 'frame', (g) => {
    const lean = Math.atan(.1435), plate = new THREE.Group(); g.add(plate);
    plate.matrix.makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(Math.sin(lean), Math.cos(lean), 0), new THREE.Vector3(-Math.cos(lean), Math.sin(lean), 0)).setPosition(-.3685, .132, 0);
    plate.matrix.decompose(plate.position, plate.quaternion, plate.scale);
    const s = new THREE.Shape();
    [[-.372, 0], [.372, 0], [.322, .2], [.11, .2], [.088, .075], [-.088, .075], [-.11, .2], [-.322, .2]].forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .003, bevelEnabled: false }), black); m.castShadow = true; plate.add(m);
    const w = '#e8e9ea', t = (x: number, y: number, text: string, h = .018, width?: number, style?: string): SignItem => ({ t: text, x, y: y - .1, h, w: width, color: w, style });
    sign(plate, .744, .2, { x: 0, y: .1, z: .0042 }, [
      { shape: 'ring', x: -.27, y: .07, h: .034, w: .034, color: w }, t(-.265, .17, 'PTC', .009), t(-.175, .168, 'Markforged', .019, .1),
      t(-.27, .12, 'NVIDIA', .018, .075), t(-.17, .118, 'SOLIDWORKS', .012, .085),
      t(-.305, .066, 'ZW', .024, .045, 'italic 900'), t(-.215, .06, 'zadara', .021, .075, '500'),
      t(0, .033, 'WHISPER', .034, .19, '500'),
      { shape: 'leaf', x: .15, y: .068, h: .03, w: .024, color: w }, t(.215, .168, 'SolidusTech', .014, .075), { shape: 'gear', x: .285, y: .068, h: .038, color: w }, { t: 'WCP', x: .285, y: .068, h: .009, color: '#141517' },
      t(.15, .117, 'IAI', .024, .06, '900'), t(.225, .117, 'orbit', .02, .055, 'italic 700'), t(.297, .115, 'ARAN', .02, .06, '500'),
      t(.2, .055, 'Microsoft', .015, .08), { shape: 'oval', x: .3, y: -.05, h: .034, w: .055, color: w }, { t: 'salesforce', x: .3, y: -.05, h: .008, w: .045, color: '#141517' },
    ], { name: 'mast-sponsors' });
  });
}
