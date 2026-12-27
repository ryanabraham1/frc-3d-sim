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
