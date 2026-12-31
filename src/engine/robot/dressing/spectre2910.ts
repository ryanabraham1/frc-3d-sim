import * as THREE from 'three';
import { mat } from '../models';
import { ledStrip, sign } from '../signs';
import { onto } from './reefscapeTrim';
import { sheet } from '../../../seasons/2025-reefscape/teamPartKit';

/**
 * 2910 Spectre finish, from the Championship photo cd0 (reveal thread, robot on the CAGE): a black deck plate lies over the
 * electronics on the right (+Z) side, screwed to the module covers, with two windows, an open corner round the front module's
 * encoder and white sponsor prints read from that side; green LED strips run up the back edges of the two arm uprights
 * (the CAD has the bare strips, mesh_15). Prints that can't be made out in the photo are plain marks. [EST]: plate outline
 * between the parts of the CAD, print sizes.
 */
export function dress2910(root: THREE.Object3D): void {
  const plate = mat(0x17181a, { metal: .1, rough: .5 }), screw = mat(0xd5d9dd, { metal: .7, rough: .3 }), w = '#eef0f1';
  onto(root, 'frame', (g) => {
    const deck = new THREE.Group(); deck.position.y = .1545; deck.rotation.x = -Math.PI / 2; g.add(deck); // local x = robot +X, y = robot -Z, z up
    const box = (a: number, b: number, z0: number, z1: number): [number, number][] => [[a, -z1], [b, -z1], [b, -z0], [a, -z0]];
    const spots: [number, number][] = [[-.222, .314], [-.1, .314], [.03, .314], [.15, .314], [.232, .314], [.312, .19], [.312, .222], [-.222, .19]];
    sheet(deck, [[-.235, -.326], [.246, -.326], [.246, -.234], [.326, -.234], [.326, -.176], [-.02, -.176], [-.02, -.226], [-.12, -.226], [-.12, -.176], [-.235, -.176]],
      .003, plate, .0015, [box(-.185, -.095, .25, .298), box(.045, .135, .25, .298)], [[.2, -.262, .011], [-.21, -.28, .011]]);
    for (const [x, z] of spots) { const s = new THREE.Mesh(new THREE.CylinderGeometry(.0055, .0055, .003, 10), screw); s.rotation.x = Math.PI / 2; s.position.set(x, -z, .0042); deck.add(s); }
    sign(deck, .44, .06, { x: .095, y: -.208, z: .0036 }, [
      { t: 'onshape', x: -.085, y: -.014, h: .016, w: .06, color: w, style: '500' }, { shape: 'ring', x: -.108, y: .013, h: .018, color: w }, { t: 'BOEING', x: -.065, y: .014, h: .014, w: .055, color: w, style: 'italic 800' },
      { shape: 'bar', x: -.01, y: .014, h: .014, w: .06, color: w }, { t: 'Microsoft', x: .0, y: -.014, h: .015, w: .06, color: w, style: '600' }, { shape: 'box', x: -.04, y: -.014, h: .013, color: w },
      { shape: 'ring', x: .05, y: .012, h: .022, color: w }, { shape: 'swoosh', x: .08, y: .012, h: .012, w: .035, color: w },
      { shape: 'gear', x: .068, y: -.014, h: .02, color: w }, { shape: 'oval', x: .1, y: -.014, h: .014, w: .03, color: w },
      { shape: 'leaf', x: .13, y: .008, h: .026, color: w }, { t: 'JAMS', x: .175, y: .01, h: .015, w: .045, color: w, style: 'italic 900' },
    ], { name: 'spectre-sponsors' });
    sign(deck, .1, .03, { x: -.175, y: -.232, z: .0036 }, [{ t: '2025 EMERALD &', x: 0, y: .006, h: .01, w: .08, color: w, style: '800' }, { t: 'LEGACY SPONSORS', x: 0, y: -.006, h: .01, w: .085, color: w, style: '800' }], { name: 'spectre-sponsors-title' });
    for (const z of [-.1145, .1145]) ledStrip(g, [[-.3205, .118, z], [-.3205, .288, z]], 0x2bff6a, { r: .0045 });
  });
}
