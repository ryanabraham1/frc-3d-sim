import { expect, it } from 'vitest';
import * as THREE from 'three';
import { animateAlgaeGrip, heldAlgaeGeometry } from '../src/seasons/2025-reefscape/algaeVisual';

const R = .206;
const ball = () => { const m = new THREE.Mesh(heldAlgaeGeometry(R), new THREE.MeshBasicMaterial()); m.userData.heldGamePiece = true; return m; };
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
  // Seated that deep, the ball backs a little out of the holder rather than caving in, and as a whole it only flattens slightly.
  const shift = (held.userData.gripShift as THREE.Vector3).x;
  expect(shift).toBeLessThan(0);
  expect(shift).toBeGreaterThan(-.09);
  expect(box.min.x - shift).toBeLessThan(-R * .94);
  expect(box.min.x - shift).toBeGreaterThan(-R * 1.06);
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
  expect(box.max.x).toBeCloseTo(R, 3);
  // Nothing presses on it: only the model's (gentle) squeeze shows.
  expect(held.scale.x).toBeCloseTo(.92, 3);
});

const volume = (m: THREE.Mesh) => {
  const p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex()!, [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let v = 0;
  for (let i = 0; i < ix.count; i += 3) v += a.fromBufferAttribute(p, ix.getX(i)).dot(b.fromBufferAttribute(p, ix.getX(i + 1)).cross(c.fromBufferAttribute(p, ix.getX(i + 2)))) / 6;
  return v;
};

it('a claw that only grazes the ball pulls it in until it is squeezed', () => {
  const { held } = gripped(R + .013), box = settle(held), shift = (held.userData.gripShift as THREE.Vector3).x; // the plate's face just short of the skin
  expect(shift).toBeGreaterThan(.02);
  expect(shift).toBeLessThan(.0401);
  expect(box.max.x).toBeLessThan(R - .002);
  expect(shift + R - box.max.x).toBeGreaterThan(.025); // flattened by more than an inch
});

it('squeezed between two wheels it narrows there, bulges elsewhere and keeps nearly all its air', () => {
  const { mouth, held, plate } = gripped(R), free = volume(held);
  const other = plate.clone(); other.position.x = -R; mouth.add(other); plate.position.x = R; // 30 mm plates: 191 mm each side
  plate.position.x -= .02; other.position.x += .02;
  const box = settle(held);
  expect(box.max.x - box.min.x).toBeLessThan(2 * R - .06);
  expect(box.max.y).toBeGreaterThan(R * 1.03);
  expect(box.max.y).toBeLessThan(R * 1.12);
  expect(volume(held) / free).toBeGreaterThan(.95);
  expect(volume(held) / free).toBeLessThan(1.01);
});

it('is round on the way in, squeezed on its seat and round again once it has left', () => {
  const { held } = gripped(.15), width = (away: number) => { for (let i = 0; i < 60; i++) animateAlgaeGrip(held, true, [1, 1, 1], .03, away); held.geometry.computeBoundingBox(); const b = held.geometry.boundingBox!; return b.max.x - b.min.x; };
  expect(width(.3)).toBeCloseTo(2 * R, 3);
  const seated = width(0);
  expect(seated).toBeLessThan(2 * R - .03);
  const leaving = width(.09);
  expect(leaving).toBeGreaterThan(seated); expect(leaving).toBeLessThan(2 * R - .003);
  expect(width(.3)).toBeCloseTo(2 * R, 3);
});

it('where the robot leaves no room it is squeezed smaller instead of bulging or moving', () => {
  const { held } = gripped(.17);
  for (let i = 0; i < 60; i++) animateAlgaeGrip(held, true, [1, 1, 1], .03, 0, true);
  const p = held.geometry.getAttribute('position'), v = new THREE.Vector3(); let most = 0;
  for (let i = 0; i < p.count; i++) most = Math.max(most, v.fromBufferAttribute(p, i).length());
  expect(most).toBeLessThan(R * .98);
  expect((held.userData.gripShift as THREE.Vector3).length()).toBe(0);
});

it('sees holders loaded from CAD, whose parts hang on plain Object3D nodes, but not other held pieces', () => {
  const { mouth, held, plate } = gripped(.15), node = new THREE.Object3D(); mouth.add(node); node.add(plate);
  settle(held); expect(held.userData.gripDents).toBeDefined();
  const b = gripped(.15); b.plate.userData.heldGamePiece = true;
  settle(b.held); expect(b.held.userData.gripDents).toBeUndefined();
});
