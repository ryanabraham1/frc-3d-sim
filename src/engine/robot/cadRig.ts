import * as THREE from 'three';

/** Finds a CAD scene's named parts, and hangs them on new joints at a measured shaft (robot-frame meters). */
export function cadRig(root: THREE.Group) {
  const get = (name: string) => root.getObjectByName(name);
  const pivot = (name: string, at: readonly [number, number, number], parts: string[], parent: THREE.Object3D = root) => {
    const g = new THREE.Group();
    g.name = `cad-${name}-pivot`;
    g.position.set(...at);
    parent.add(g);
    root.updateMatrixWorld(true);
    for (const part of parts) { const o = get(part); if (o) g.attach(o); }
    return g;
  };
  return { get, pivot };
}

/**
 * Feed lane of a dye rotor under a turret. `ride` points turn with the plate ([x, y, z] as in the CAD at rest: the pocket
 * between the hook and the column, the column's mouth, up the column); `head` points turn with the turret ([forward, y]
 * from its bearing). `spin` is how far the plate has turned about the vertical.
 */
export function rotorLane(axis: readonly [number, number], spin: number, yaw: number, ride: readonly (readonly [number, number, number])[], head: readonly (readonly [number, number])[]): THREE.Vector3[] {
  const up = new THREE.Vector3(0, 1, 0);
  return [
    ...ride.map(([x, y, z]) => new THREE.Vector3(x - axis[0], 0, z - axis[1]).applyAxisAngle(up, spin).add(new THREE.Vector3(axis[0], y, axis[1]))),
    ...head.map(([f, y]) => new THREE.Vector3(axis[0] + f * Math.cos(yaw), y, axis[1] - f * Math.sin(yaw))),
  ];
}
