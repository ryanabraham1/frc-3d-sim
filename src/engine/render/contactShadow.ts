import * as THREE from 'three';

let texture: THREE.DataTexture | null = null;

/** Soft-edged rounded square, opaque in the middle (alpha channel only; built without a canvas). */
function blob(): THREE.DataTexture {
  if (texture) return texture;
  const N = 64, data = new Uint8Array(N * N * 4);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 4) {
    const x = Math.max(0, Math.abs((i + 0.5) / N * 2 - 1) - 0.62), y = Math.max(0, Math.abs((j + 0.5) / N * 2 - 1) - 0.62);
    data[k + 3] = Math.round(255 * THREE.MathUtils.smoothstep(0.38 - Math.hypot(x, y), 0, 0.38));
  }
  texture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The dark patch of carpet under a robot, where the overhead lights can't reach. It seats the robot on the floor even
 * on devices that draw no shadow map.
 */
export function contactShadow(length: number, width: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(length * 1.22, width * 1.22).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, map: blob(), transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }),
  );
  mesh.name = 'contact-shadow';
  mesh.position.y = 0.008;
  mesh.userData.noShadow = true;
  mesh.userData.fuelNoContact = true;
  return mesh;
}
