import * as THREE from 'three';

/**
 * What a robot under event lighting reflects: rows of bright fixtures on dark trusses overhead, dim stands to the
 * sides and grey carpet below. Used (blurred by PMREM) for every material's reflections, so metal, polycarbonate and
 * vinyl carry the overhead highlights they have on a real field instead of an even studio glow.
 */
export function arenaEnvironment(): THREE.Scene {
  const scene = new THREE.Scene();
  const box = new THREE.BoxGeometry();
  const add = (color: number, power: number, size: [number, number, number], at: [number, number, number]) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(box, material);
    mesh.scale.set(...size);
    mesh.position.set(...at);
    scene.add(mesh);
  };
  // Hall: dark ceiling and walls, a lighter band where the lit stands and field border sit, carpet underneath.
  add(0x9aa4b8, 0.16, [40, 0.2, 40], [0, 12, 0]);
  for (const s of [-1, 1]) {
    add(0x8f9cb5, 0.22, [0.2, 12, 40], [20 * s, 6, 0]);
    add(0x8f9cb5, 0.22, [40, 12, 0.2], [0, 6, 20 * s]);
    add(0xb9c4d8, 0.75, [0.2, 1.6, 40], [18 * s, 1.4, 0]);
    add(0xb9c4d8, 0.75, [40, 1.6, 0.2], [0, 1.4, 18 * s]);
  }
  add(0x6a7078, 0.55, [40, 0.2, 40], [0, -1.5, 0]);
  // Fixtures: three rows of soft boxes, warmer over the middle.
  for (const [z, color, power] of [[-9, 0xdfe9ff, 13], [0, 0xfff3e0, 16], [9, 0xdfe9ff, 13]] as const) {
    for (const x of [-12, -4, 4, 12]) add(color, power, [3.6, 0.2, 1.5], [x, 10.5, z]);
  }
  return scene;
}

/** Free the geometry and materials of `arenaEnvironment` once it has been baked. */
export function disposeEnvironment(scene: THREE.Scene): void {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
}
