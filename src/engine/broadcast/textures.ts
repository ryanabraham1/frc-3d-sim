import * as THREE from 'three';

/**
 * Procedural textures for the broadcast venue and field surfaces, drawn on canvases at load. Scales are real-world:
 * every texture says how many metres one repeat covers, so callers can set `repeat` from the surface size.
 */

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finish(c: HTMLCanvasElement, srgb: boolean, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Value noise on a w×h grid that tiles. */
function tileNoise(w: number, h: number, cell: number, rand: () => number): (x: number, y: number) => number {
  const gw = Math.max(1, Math.round(w / cell)), gh = Math.max(1, Math.round(h / cell));
  const g = new Float32Array(gw * gh).map(() => rand());
  const at = (i: number, j: number) => g[((j % gh + gh) % gh) * gw + ((i % gw + gw) % gw)];
  return (x, y) => {
    const fx = (x / w) * gw, fy = (y / h) * gh;
    const i = Math.floor(fx), j = Math.floor(fy);
    const u = fx - i, v = fy - j;
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * su;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
    return a + (b - a) * sv;
  };
}

function rng(seed: number): () => number {
  let a = seed >>> 0 || 7;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SurfaceTextures {
  map: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  /** Metres covered by one repeat (x, y). */
  scale: [number, number];
}

/**
 * FRC field carpet (low-pile needle-punch, laid in 12 ft rolls): fine fibre speckle, low-frequency mottling and scuffs
 * from robots, as an albedo modulation around white (multiply with the season's carpet colour) plus a fibre normal map.
 */
export function carpetTextures(seed = 3): SurfaceTextures {
  const S = 512;
  const rand = rng(seed);
  const [c, g] = canvas(S, S);
  const img = g.createImageData(S, S);
  const n1 = tileNoise(S, S, 96, rand), n2 = tileNoise(S, S, 20, rand), n3 = tileNoise(S, S, 6, rand);
  const height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const fibre = rand();
    const h = 0.55 * fibre + 0.3 * n3(x, y) + 0.15 * n2(x, y);
    height[y * S + x] = h;
    const v = 0.86 + 0.1 * (n1(x, y) - 0.5) + 0.08 * (n2(x, y) - 0.5) + 0.1 * (fibre - 0.5) * (0.6 + 0.4 * n3(x, y));
    const k = Math.max(0, Math.min(255, Math.round(v * 255)));
    const i = (y * S + x) * 4;
    img.data[i] = k; img.data[i + 1] = k; img.data[i + 2] = Math.min(255, k + 2); img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const [nc, ng] = canvas(S, S);
  const nimg = ng.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const hx = height[y * S + ((x + 1) % S)] - height[y * S + ((x + S - 1) % S)];
    const hy = height[((y + 1) % S) * S + x] - height[((y + S - 1) % S) * S + x];
    const nx = -hx * 1.6, ny = -hy * 1.6, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    const i = (y * S + x) * 4;
    nimg.data[i] = Math.round((nx / l * 0.5 + 0.5) * 255);
    nimg.data[i + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
    nimg.data[i + 2] = Math.round((nz / l * 0.5 + 0.5) * 255);
    nimg.data[i + 3] = 255;
  }
  ng.putImageData(nimg, 0, 0);
  return { map: finish(c, true), normalMap: finish(nc, false), scale: [1.2, 1.2] };
}

/**
 * Large-scale carpet wear over the whole field (one texture, no repeat): roll seams every 12 ft across the field,
 * darker scuffed lanes where robots drive, slight sheen differences between rolls laid in opposite directions.
 */
export function carpetWear(length: number, width: number, seed = 5): THREE.CanvasTexture {
  const W = 2048, H = Math.round((W * width) / length);
  const rand = rng(seed);
  const [c, g] = canvas(W, H);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  const roll = 3.6576;
  const pxPerM = W / length;
  // Rolls run along the field length; adjacent rolls differ a little in shade (pile direction).
  for (let i = 0, y = 0; y < width; i++, y += roll) {
    g.fillStyle = i % 2 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.0)';
    g.fillRect(0, y * pxPerM, W, roll * pxPerM);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, y * pxPerM - 0.6, W, 1.2);
  }
  // Scuffs: soft dark blotches and arcs where robots turn.
  for (let i = 0; i < 260; i++) {
    const x = rand() * W, y = rand() * H, r = (0.15 + rand() * 0.9) * pxPerM;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(0,0,0,${0.03 + rand() * 0.05})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(0,0,0,${0.02 + rand() * 0.04})`;
    g.lineWidth = (0.2 + rand() * 0.35) * pxPerM;
    g.beginPath();
    const x = rand() * W, y = rand() * H, r = (0.6 + rand() * 2.5) * pxPerM, a = rand() * Math.PI * 2;
    g.arc(x, y, r, a, a + 0.5 + rand() * 1.5);
    g.stroke();
  }
  // Tread marks: short dark rubber streaks where wheels scrubbed (some in pairs a track width apart). Most are faint
  // and short; only a few read clearly on camera.
  for (let i = 0; i < 70; i++) {
    const x = rand() * W, y = rand() * H, r = (0.5 + rand() * 2.2) * pxPerM, a = rand() * Math.PI * 2, sweep = 0.12 + rand() * 0.5;
    const strong = rand() < 0.15;
    g.strokeStyle = `rgba(10,10,12,${strong ? 0.14 + rand() * 0.12 : 0.03 + rand() * 0.06})`;
    g.lineWidth = Math.max(1.5, (0.03 + rand() * 0.04) * pxPerM);
    for (const dr of rand() < 0.4 ? [0, 0.55 * pxPerM] : [0]) {
      g.beginPath();
      g.arc(x, y, r + dr, a, a + sweep);
      g.stroke();
    }
  }
  // Lint, tape residue and scraps: small light flecks.
  for (let i = 0; i < 180; i++) {
    g.fillStyle = `rgba(255,255,255,${0.05 + rand() * 0.12})`;
    g.fillRect(rand() * W, rand() * H, 1 + rand() * 2, 1 + rand() * 2);
  }
  return finish(c, true, false);
}

/** Maple gym floor (2¼ in strips, random butt joints) with a basketball court painted on it; one texture for the hall. */
export function gymFloor(sizeX: number, sizeY: number, accent: string, seed = 11): THREE.CanvasTexture {
  const W = 4096, H = Math.round((W * sizeY) / sizeX);
  const rand = rng(seed);
  const [c, g] = canvas(W, H);
  const pxPerM = W / sizeX;
  const strip = 0.05715 * pxPerM;
  for (let y = 0; y < H; y += strip) {
    let x = -rand() * 1.5 * pxPerM;
    while (x < W) {
      const len = (0.4 + rand() * 1.8) * pxPerM;
      const tone = 0.86 + rand() * 0.18;
      const r = Math.round(204 * tone), gg = Math.round(170 * tone), b = Math.round(128 * tone);
      g.fillStyle = `rgb(${r},${gg},${b})`;
      g.fillRect(x, y, len, strip + 0.5);
      g.fillStyle = 'rgba(60,35,10,0.25)';
      g.fillRect(x, y, 1, strip);
      x += len;
    }
    g.fillStyle = 'rgba(60,35,10,0.12)';
    g.fillRect(0, y, W, 0.6);
  }
  // Court lines (NFHS court 84 × 50 ft) centred, plus a painted key and centre circle.
  const cx = W / 2, cy = H / 2;
  const cw = 25.6 * pxPerM, ch = 15.24 * pxPerM;
  const line = 0.05 * pxPerM;
  g.strokeStyle = accent;
  g.lineWidth = line;
  g.strokeRect(cx - cw / 2, cy - ch / 2, cw, ch);
  g.beginPath(); g.moveTo(cx, cy - ch / 2); g.lineTo(cx, cy + ch / 2); g.stroke();
  g.beginPath(); g.arc(cx, cy, 1.83 * pxPerM, 0, Math.PI * 2); g.stroke();
  g.fillStyle = accent;
  g.globalAlpha = 0.85;
  for (const s of [-1, 1]) {
    const bx = cx + s * cw / 2;
    g.fillRect(Math.min(bx, bx - s * 5.8 * pxPerM), cy - 1.83 * pxPerM, 5.8 * pxPerM, 3.66 * pxPerM);
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(bx - s * 1.6 * pxPerM, cy, 6.02 * pxPerM, s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, s > 0 ? Math.PI * 1.5 : Math.PI * 0.5);
    g.stroke();
    g.globalAlpha = 0.85;
  }
  g.globalAlpha = 1;
  // Outer boundary band.
  g.strokeStyle = 'rgba(30,30,30,0.5)';
  g.lineWidth = 0.6 * pxPerM;
  g.strokeRect(cx - cw / 2 - 1.5 * pxPerM, cy - ch / 2 - 1.5 * pxPerM, cw + 3 * pxPerM, ch + 3 * pxPerM);
  return finish(c, true, false);
}

/** Painted concrete block wall, one repeat = 0.8 × 0.8 m (two courses of 16 × 8 in blocks). */
export function blockWall(base: string, seed = 13): SurfaceTextures {
  const S = 256;
  const rand = rng(seed);
  const [c, g] = canvas(S, S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const n = tileNoise(S, S, 8, rand);
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < S * S; i++) {
    const k = (n(i % S, Math.floor(i / S)) - 0.5) * 18 + (rand() - 0.5) * 10;
    img.data[i * 4] += k; img.data[i * 4 + 1] += k; img.data[i * 4 + 2] += k;
  }
  g.putImageData(img, 0, 0);
  g.fillStyle = 'rgba(0,0,0,0.18)';
  const course = S / 4;
  for (let r = 0; r < 4; r++) {
    g.fillRect(0, r * course, S, 2);
    const off = r % 2 ? S / 4 : 0;
    for (let k = 0; k < 3; k++) g.fillRect((off + (k * S) / 2) % S, r * course, 2, course);
  }
  return { map: finish(c, true), scale: [0.8, 0.8] };
}

/** Polished concrete with saw-cut joints (one repeat = 6 m). */
export function concrete(seed = 17): SurfaceTextures {
  const S = 512;
  const rand = rng(seed);
  const [c, g] = canvas(S, S);
  const n1 = tileNoise(S, S, 128, rand), n2 = tileNoise(S, S, 24, rand);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = 120 + (n1(x, y) - 0.5) * 30 + (n2(x, y) - 0.5) * 14 + (rand() - 0.5) * 8;
    const i = (y * S + x) * 4;
    img.data[i] = v; img.data[i + 1] = v - 2; img.data[i + 2] = v - 5; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(0, 0, S, 2);
  g.fillRect(0, 0, 2, S);
  return { map: finish(c, true), scale: [6, 6] };
}

/** Aluminium diamond (tread) plate, one repeat = 0.2 m. */
export function diamondPlate(): SurfaceTextures {
  const S = 128;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#b9bdc2';
  g.fillRect(0, 0, S, S);
  const [nc, ng] = canvas(S, S);
  ng.fillStyle = 'rgb(128,128,255)';
  ng.fillRect(0, 0, S, S);
  const lug = (x: number, y: number, a: number) => {
    for (const [ctx, fill] of [[g, '#d6dade'], [ng, 'rgb(170,150,255)']] as const) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    lug(i * 32 + (j % 2) * 16 + 8, j * 32 + 8, (j % 2 ? -1 : 1) * Math.PI / 4);
    lug(i * 32 + (j % 2) * 16 + 24, j * 32 + 24, (j % 2 ? 1 : -1) * Math.PI / 4);
  }
  return { map: finish(c, true), normalMap: finish(nc, false), scale: [0.2, 0.2] };
}

/** Team number sign above a driver station: black panel with LED digits in the alliance colour. */
export function teamSign(team: number, colour: string): THREE.CanvasTexture {
  const [c, g] = canvas(512, 160);
  g.fillStyle = '#050505';
  g.fillRect(0, 0, 512, 160);
  g.font = 'bold 128px "Arial Narrow", "Segoe UI", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = colour;
  g.shadowBlur = 16;
  g.fillStyle = colour;
  g.fillText(String(team), 256, 86, 470);
  g.shadowBlur = 0;
  // LED pixel grid.
  g.fillStyle = 'rgba(0,0,0,0.45)';
  for (let x = 0; x < 512; x += 6) g.fillRect(x, 0, 2, 160);
  for (let y = 0; y < 160; y += 6) g.fillRect(0, y, 512, 2);
  return finish(c, true, false);
}

/** Hanging banner: solid colour with a border and a line or two of text. */
export function banner(lines: string[], bg: string, fg: string, w = 512, h = 256): THREE.CanvasTexture {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = fg;
  g.lineWidth = h * 0.04;
  g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = Math.floor((h * 0.62) / Math.max(1, lines.length));
  g.font = `bold ${size}px "Arial Black", "Segoe UI", Arial, sans-serif`;
  lines.forEach((line, i) => g.fillText(line, w / 2, h * 0.5 + (i - (lines.length - 1) / 2) * size * 1.1, w * 0.86));
  return finish(c, true, false);
}

/** LED ribbon board content: repeating sponsor-free colour blocks and chevrons. */
export function ribbonBoard(seed = 23): THREE.CanvasTexture {
  const rand = rng(seed);
  const [c, g] = canvas(1024, 64);
  const colours = ['#1d4ed8', '#be123c', '#f59e0b', '#0ea5e9', '#16a34a', '#7c3aed', '#ffffff'];
  let x = 0;
  while (x < 1024) {
    const w = 60 + rand() * 160;
    g.fillStyle = colours[Math.floor(rand() * colours.length)];
    g.fillRect(x, 0, w, 64);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let k = 0; k < w; k += 18) {
      g.beginPath(); g.moveTo(x + k, 8); g.lineTo(x + k + 10, 32); g.lineTo(x + k, 56); g.lineTo(x + k + 6, 56); g.lineTo(x + k + 16, 32); g.lineTo(x + k + 6, 8); g.fill();
    }
    x += w;
  }
  return finish(c, true);
}
