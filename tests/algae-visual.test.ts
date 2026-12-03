import { expect, it } from 'vitest';
import * as THREE from 'three';
import { animateAlgaeGrip } from '../src/seasons/2025-reefscape/algaeVisual';

const R = .206;
const ball = () => new THREE.Mesh(new THREE.SphereGeometry(R, 32, 22), new THREE.MeshBasicMaterial());
function gripped(plateX: number) {
  const mouth = new THREE.Group(), anchor = new THREE.Object3D(); mouth.add(anchor);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(.03, .5, .5), new THREE.MeshBasicMaterial()); plate.position.x = plateX; mouth.add(plate);
  const held = ball(); anchor.add(held);
  return { mouth, anchor, plate, held };
}
const settle = (m: THREE.Mesh) => { for (let i = 0; i < 60; i++) animateAlgaeGrip(m, true, [.7, 1, .7], .03); m.geometry.computeBoundingBox(); return m.geometry.boundingBox!; };

it('held ALGAE is pressed flat against the part reaching into it instead of clipping through it', () => {
  const { mouth, held } = gripped(.15), source = held.geometry, before = Array.from(source.getAttribute('position').array);
  const box = settle(held);
  // The plate's face is at x = .135: the skin stops just short of it, and the free side only swells slightly.
  expect(box.max.x).toBeLessThan(.135);
  expect(box.max.x).toBeGreaterThan(.115);
  // Seated that deep, the ball backs a little out of the holder rather than caving in, and its free side only swells slightly.
  const shift = (held.userData.gripShift as THREE.Vector3).x;
  expect(shift).toBeLessThan(0);
  expect(shift).toBeGreaterThan(-.09);
  expect(box.min.x - shift).toBeLessThan(-R + 1e-4);
  expect(box.min.x - shift).toBeGreaterThan(-R * 1.05);
  expect(held.scale.toArray()).toEqual([1, 1, 1]);
  // The shared sphere every other ball uses is untouched.
  expect(held.geometry).not.toBe(source);
  expect(Array.from(source.getAttribute('position').array)).toEqual(before);
  // The deformation rides with the arm: no re-fit, same shape, as the holder turns.
  mouth.rotation.z = 1.1; mouth.position.y = 1.5;
  animateAlgaeGrip(held, true, [1, 1, 1], .03); held.geometry.computeBoundingBox();
  expect(held.geometry.boundingBox!.max.x).toBeCloseTo(box.max.x, 6);
});

it('the dent is smooth: no notches or spikes between neighbouring vertices', () => {
  const { mouth, held } = gripped(.12);
  // A thin rod as well: it leaves a rounded dimple, not a slot one vertex wide.
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .5), new THREE.MeshBasicMaterial()); rod.position.set(-.15, 0, 0); mouth.add(rod);
  settle(held);
  const p = held.geometry.getAttribute('position'), index = held.geometry.getIndex()!, v = new THREE.Vector3(), w = new THREE.Vector3();
  const c = held.userData.gripShift as THREE.Vector3; // radii are measured about the ball's (eased-out) centre
  let worst = 0, least = Infinity;
  for (let i = 0; i < index.count; i += 3) for (let e = 0; e < 3; e++) {
    const a = index.getX(i + e), b = index.getX(i + (e + 1) % 3);
    worst = Math.max(worst, Math.abs(v.fromBufferAttribute(p, a).distanceTo(c) - w.fromBufferAttribute(p, b).distanceTo(c)));
  }
  for (let i = 0; i < p.count; i++) least = Math.min(least, v.fromBufferAttribute(p, i).distanceTo(c));
  expect(worst).toBeLessThan(.065);         // radius changes gradually across every edge
  expect(least).toBeGreaterThan(R * .55);   // never crushed past what an inflated ball gives
});

it('springs back round when released or handed to a holder that does not touch it', () => {
  const { held } = gripped(.12), round = Array.from(held.geometry.getAttribute('position').array);
  settle(held);
  animateAlgaeGrip(held, false, [1, 1, 1], .03);
  expect(Array.from(held.geometry.getAttribute('position').array)).toEqual(round);
  const { anchor, plate } = gripped(.6); plate.position.x = .6; anchor.add(held);
  const box = settle(held);
  expect(box.max.x).toBeCloseTo(R, 4);
  // Nothing presses on it: only the model's (gentle) squeeze shows.
  expect(held.scale.x).toBeCloseTo(.92, 3);
});
