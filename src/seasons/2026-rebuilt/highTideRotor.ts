import * as THREE from 'three';
import { dyeRotor, spin } from '@engine/robot/models';

/**
 * RIPCURRENT's dye rotor while its CAD loads (dimensions [EST], layout from the binder's Dye Rotor render): the plate
 * with its "dolphin fin", and the infeed column riding on it. The tub is only a low lip: the hopper walls are the
 * rotor's fence (photos show FUEL right down to the floor through the clear fixed end).
 * How a ball travels: turning clockwise from above like its CAD's hook, the fin walks it in over the plate to the column's mouth, it goes up the tube between the lift
 * rollers and comes out on the turret axis, against the back of the flywheel.
 */
export function highTideRotor(parent: THREE.Object3D, x: number, y0: number, radius: number, top: number, black: THREE.Material, accent: THREE.Material) {
  const rotor = dyeRotor(parent, { x, y0, R: radius, wallH: .03, towerX: x, towerR: .09, towerTop: top, plate: black, accent, motors: 3, hand: -1 });
  rotor.tower.name = 'hightide-roller-throat';
  return {
    floor: rotor.floor,
    rotor: { ...rotor.rotor, radius: radius + .01 },
    feed: rotor.feed,
    update(rate: number, dt: number) { spin(rotor.floor, rate, dt, 'y'); for (const r of rotor.rollers) spin(r, rate * 4, dt, 'y'); },
  };
}
