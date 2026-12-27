import * as THREE from 'three';

/** Side of the carpet tile (m) and its resolution: about 2 mm a texel, the scale of the loop pile. */
export const CARPET_TILE = 1;
const N = 512;
let texture: THREE.DataTexture | null = null;

/**
 * Loop-pile event carpet: light and dark flecks over faint mottling, as a tileable brightness map centred on white so
 * the season's carpet colour still sets the tone. The noise is seeded, and built without a canvas.
 */
export function carpetTexture(): THREE.DataTexture {
  if (texture) return texture;
  let seed = 20260110;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const lattice = (cells: number) => {
    const v = Float32Array.from({ length: cells * cells }, random);
    return (x: number, y: number) => {
      const fx = x * cells / N, fy = y * cells / N, i = Math.floor(fx), j = Math.floor(fy);
      const s = (t: number) => t * t * (3 - 2 * t), u = s(fx - i), w = s(fy - j);
      const at = (a: number, b: number) => v[(b % cells) * cells + (a % cells)];
      return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(i, j), at(i + 1, j), u), THREE.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), u), w) - 0.5;
    };
  };
  const broad = lattice(6), mid = lattice(40), pile = lattice(170);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k += 4) {
    const fleck = random();
    let b = 0.86 + broad(x, y) * 0.05 + mid(x, y) * 0.07 + pile(x, y) * 0.22 + (random() - 0.5) * 0.1;
    if (fleck > 0.985) b += 0.16; else if (fleck < 0.03) b -= 0.2;
    data[k] = data[k + 1] = data[k + 2] = Math.round(255 * THREE.MathUtils.clamp(b, 0, 1));
    data[k + 3] = 255;
  }
  texture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Event carpet comes in 12 ft rolls laid side by side: the pile of neighbouring rolls catches the light differently. */
const ROLL = 3.66;

/** Flat carpet geometry (in the XY plane, like PlaneGeometry) with tiled UVs and a faint shade per roll. */
export function carpetGeometry(length: number, width: number): THREE.BufferGeometry {
  const position: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = [];
  for (let x = -length / 2, roll = 0; x < length / 2 - 1e-6; x += ROLL, roll++) {
    const end = Math.min(length / 2, x + ROLL), shade = roll % 2 ? 0.95 : 1, base = position.length / 3;
    for (const [px, py] of [[x, -width / 2], [end, -width / 2], [end, width / 2], [x, width / 2]]) {
      position.push(px, py, 0);
      uv.push(px / CARPET_TILE, py / CARPET_TILE);
      color.push(shade, shade, shade);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => i % 3 === 2 ? 1 : 0), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
}
