import * as THREE from 'three';
import type { Alliance } from '../coords';

/**
 * Bumpers as teams really build them: one continuous fabric cover over foam on a plywood backer, with filled, rounded
 * corners, and the team number printed into the cloth so it follows the cover's shape.
 *
 * The rules come from the 2025 Game Manual §8.4:
 * - R402: padding at least 2¼ in deep and 4½ in tall, on a backer.
 * - R406: corners are filled (one wrapped loop here).
 * - R411: a solid red or blue cover. The only contrasting markings allowed are the number, a solid white FIRST logo
 *   4¾–5¼ in wide, fasteners, and cloth exposed at seams and folds.
 * - R412: the number is only white Arabic numerals, at least 3¾ in high with strokes at least ½ in, readable from
 *   every side, and not wrapped around a corner.
 *
 * What varies by team: fabric shade, font, italics, letter spacing, number size, where the numbers sit on each face,
 * an optional logo, a split segment, edge rounding, a faint noodle crease on some, and wear. Each team's style comes from a hash of its team number,
 * so the page and the sim worker build the same scene graph and the same team always looks the same.
 */

const IN = 0.0254;

/** Where the number sits on each face: once per face, as teams print it (never repeated along a side). */
export type BumperPlacement = 'center' | 'offset' | 'rear';
/** Rounded edge radius and mid-height crease depth (metres). */
export interface BumperShape { edge: number; crease: number }

export interface BumperStyle {
  fabric: number;
  font: string;
  italic: boolean;
  /** Printed digit height (inches), 3.75 at minimum (R412-A). */
  digitIn: number;
  /** Extra space between digits as a fraction of the digit height. */
  tracking: number;
  placement: BumperPlacement;
  /** Fraction of the face length the number shifts by, for 'offset'. */
  shift: number;
  logo: boolean;
  shape: BumperShape;
  /** Outer corner radius (metres). */
  corner: number;
  /** Which face (0 front, 1 left, 2 back, 3 right) has a split between segments, or -1 for none. */
  split: number;
  wear: number;
  seed: number;
}

/** Heavy faces with strokes of at least ½ in at 4 in, falling back to a heavy sans when a face is missing. */
const FONTS = [
  '900 S "Arial Black", "Arial Bold", Arial, sans-serif',
  '400 S Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif',
  '700 S Bahnschrift, "DIN Alternate", "Arial", sans-serif',
  '800 S "Segoe UI", "Helvetica Neue", Arial, sans-serif',
  '700 S "Franklin Gothic Medium", "Franklin Gothic", "Arial", sans-serif',
  '700 S "Rockwell Extra Bold", Rockwell, "Courier New", serif',
  '700 S Verdana, Geneva, sans-serif',
  '700 S "Trebuchet MS", "Lucida Grande", sans-serif',
  '900 S "Arial Black", "Arial Bold", Arial, sans-serif',
];
/** Red and blue cordura as it reads on camera: shades differ from team to team and batch to batch. */
const FABRIC: Record<Alliance, number[]> = {
  red: [0xc4161f, 0xd01d25, 0xb21420, 0xd52a2d, 0xa9111b, 0xc81f2a],
  blue: [0x1546a8, 0x0f3c96, 0x1d55c4, 0x173f8a, 0x0b4bb3, 0x1a4fae],
};

/** mulberry32 */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function teamHash(team: number): number {
  let h = 2166136261 ^ team;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function bumperStyle(team: number, alliance: Alliance): BumperStyle {
  const seed = teamHash(team);
  const r = rng(seed);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length) % a.length];
  const fabric = FABRIC[alliance][Math.floor(r() * 6) % 6];
  const font = pick(FONTS);
  const italic = r() < 0.22;
  const digitIn = 3.85 + r() * 0.8;
  const tracking = -0.02 + r() * 0.14;
  const u = r();
  const placement: BumperPlacement = u < 0.6 ? 'center' : u < 0.85 ? 'offset' : 'rear';
  const shift = (r() < 0.5 ? -1 : 1) * (0.12 + r() * 0.14);
  const logo = r() < 0.4;
  const shape: BumperShape = { edge: (0.45 + r() * 0.4) * IN, crease: r() < 0.55 ? 0 : (1 + r() * 2.5) / 1000 };
  const corner = (0.9 + r() * 0.8) * IN;
  const split = r() < 0.35 ? Math.floor(r() * 4) : -1;
  const wear = 0.1 + r() * 0.5;
  return { fabric, font, italic, digitIn, tracking, placement, shift, logo, shape, corner, split, wear, seed };
}

/**
 * Cross-section of the cover, from the inner bottom edge round the outside to the inner top edge (o outward, y up).
 * Most covers are pulled taut: a flat face with rounded top and bottom edges. Over stacked noodles some show a faint
 * crease at mid-height (`crease`, metres; often zero).
 */
export function bumperProfile(thickness: number, height: number, shape: BumperShape): { pts: [number, number][]; outer: [number, number] } {
  const pts: [number, number][] = [];
  const n = 28;
  const e = Math.min(shape.edge, height / 2 - 0.002, thickness - 0.005);
  const outerAt = (y: number): number => {
    const d = Math.max(0, e - Math.min(y, height - y));
    const round = thickness - e + Math.sqrt(Math.max(0, e * e - d * d));
    const m = (y - height / 2) / (height * 0.16);
    return round - shape.crease * Math.exp(-m * m);
  };
  pts.push([0, 0]);
  const o0 = outerAt(0);
  for (const f of [0.35, 0.7, 0.9]) pts.push([o0 * f, 0]);
  const start = pts.length;
  for (let i = 0; i <= n; i++) {
    // Cosine spacing puts more samples where the curve turns (top and bottom edges).
    const y = height * (0.5 - 0.5 * Math.cos(Math.PI * i / n));
    pts.push([outerAt(y), y]);
  }
  const end = pts.length - 1;
  const o1 = outerAt(height);
  for (const f of [0.9, 0.7, 0.35]) pts.push([o1 * f, height]);
  pts.push([0, height]);
  // The backer face against the frame closes the section: the cover is a closed solid, like the old box bumpers, for
  // anything that rasterises the robot's drawn parts (FUEL pile clearance).
  pts.push([0, height * 0.5], [0, 0]);
  return { pts, outer: [start, end] };
}

export interface BumperLoop {
  geometry: THREE.BufferGeometry;
  /** Outer-contour arc length (metres) and the u range of each straight face: front, left, back, right. */
  perimeter: number;
  faces: { u0: number; u1: number; length: number }[];
  /** v range of the outward face, and the profile's total arc length (metres). */
  outerV: [number, number];
  profileLength: number;
}

/**
 * Sweeps the profile round the footprint (length along local x, width along local z), with rounded outer
 * corners and mitred inner corners. u follows the outer contour; v follows the profile. y=0 is the bumper bottom.
 */
export function bumperLoopGeometry(length: number, width: number, thickness: number, height: number, shape: BumperShape, cornerRadius = 1.2 * IN): BumperLoop {
  const { pts, outer } = bumperProfile(thickness, height, shape);
  const k = Math.min(cornerRadius, thickness - 0.005);
  const a = length / 2 - k, b = width / 2 - k;
  // Corner centres and outward normals, counter-clockwise seen from above (+y): front (+x), left (-z), back, right.
  // Local -z is the robot's left.
  const normals: [number, number][] = [[1, 0], [0, -1], [-1, 0], [0, 1]];
  const corners: [number, number][] = [[a, -b], [-a, -b], [-a, b], [a, b]]; // corner after each face
  const faceStart: [number, number][] = [[a, b], [a, -b], [-a, -b], [-a, b]];
  const arcSteps = 7;
  // Profile arc length for v.
  const pl: number[] = [0];
  for (let i = 1; i < pts.length; i++) pl.push(pl[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const profileLength = pl[pl.length - 1];
  type Ring = { base: [number, number]; n: [number, number]; miter: [number, number] | null; u: number };
  const rings: Ring[] = [];
  const faces: BumperLoop['faces'] = [];
  let u = 0;
  for (let f = 0; f < 4; f++) {
    const n = normals[f], s = faceStart[f], e = corners[f];
    const np = normals[(f + 3) % 4], nn = normals[(f + 1) % 4];
    const len = Math.hypot(e[0] - s[0], e[1] - s[1]);
    faces.push({ u0: u, u1: u + len, length: len });
    const steps = Math.max(2, Math.ceil(len / 0.12));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const base: [number, number] = [s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t];
      // Inner points (offset < 0) end at the mitre of the inner rectangle instead of the corner centre.
      const miter: [number, number] = [(np[0] + n[0]) * (1 - t) + (n[0] + nn[0]) * t - n[0], (np[1] + n[1]) * (1 - t) + (n[1] + nn[1]) * t - n[1]];
      if (i > 0 || f === 0) rings.push({ base, n, miter, u: u + len * t });
    }
    u += len;
    const turn = Math.PI / 2;
    const a0 = Math.atan2(n[1], n[0]);
    for (let j = 1; j <= arcSteps; j++) {
      // Counter-clockwise seen from +y is a decreasing atan2(z, x) in this x/z order.
      const th = a0 - turn * j / arcSteps;
      const cn: [number, number] = [Math.cos(th), Math.sin(th)];
      rings.push({ base: e, n: cn, miter: [nn[0] + n[0] - cn[0], nn[1] + n[1] - cn[1]], u: u + k * turn * j / arcSteps });
    }
    u += k * turn;
  }
  const perimeter = u;
  // The loop closes on the first ring; duplicate it with u = perimeter for a clean texture seam.
  rings[rings.length - 1] = { ...rings[0], u: perimeter };
  const P = pts.length;
  const pos = new Float32Array(rings.length * P * 3);
  const uv = new Float32Array(rings.length * P * 2);
  rings.forEach((rg, i) => {
    for (let j = 0; j < P; j++) {
      const [o, y] = pts[j];
      const rho = k - (thickness - o);
      let x: number, z: number;
      if (rho >= 0) { x = rg.base[0] + rg.n[0] * rho; z = rg.base[1] + rg.n[1] * rho; }
      else {
        const m = rg.miter ?? [0, 0];
        x = rg.base[0] + (rg.n[0] + m[0]) * rho; z = rg.base[1] + (rg.n[1] + m[1]) * rho;
      }
      const q = (i * P + j) * 3;
      pos[q] = x; pos[q + 1] = y; pos[q + 2] = z;
      uv[(i * P + j) * 2] = rg.u / perimeter; uv[(i * P + j) * 2 + 1] = pl[j] / profileLength;
    }
  });
  const index: number[] = [];
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < P - 1; j++) {
    const p0 = i * P + j, p1 = (i + 1) * P + j;
    // Winding so the outer face points outward.
    index.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // Inner corner points collapse onto the mitre (zero-area triangles, hidden against the frame): give them a valid
  // normal, as a zero normal turns into NaN in the shader and NaN spreads through bloom.
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < nor.count; i++) {
    if (!(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) > 0.5)) nor.setXYZ(i, 0, 1, 0);
  }
  return { geometry: g, perimeter, faces, outerV: [pl[outer[0]] / profileLength, pl[outer[1]] / profileLength], profileLength };
}

/** The printed number positions along each face (fraction of the face length), per the style's placement. */
export function numberSlots(style: BumperStyle, faces: BumperLoop['faces'], numberWidth: number): number[][] {
  return faces.map((f, i) => {
    const long = f.length >= Math.max(...faces.map((g) => g.length)) - 1e-6;
    const room = f.length - numberWidth;
    if (room <= 0.02) return [0.5];
    const edge = (numberWidth / 2 + 0.04) / f.length;
    const clamp = (t: number) => Math.min(1 - edge, Math.max(edge, t));
    switch (style.placement) {
      case 'offset': return [clamp(0.5 + (long ? style.shift : style.shift * 0.4))];
      // Sides read toward the back (the front of a side often carries the logo); the ends stay centred.
      case 'rear': return long ? [clamp(i === 1 ? 0.7 : 0.3)] : [0.5];
      default: return [0.5];
    }
  });
}

function hex(c: number, mul = 1): string {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * mul)), g = Math.min(255, Math.round(((c >> 8) & 255) * mul)), b = Math.min(255, Math.round((c & 255) * mul));
  return `rgb(${r},${g},${b})`;
}

/** Solid white FIRST mark (R411-C): circle, triangle, square, about 5 in wide. */
function drawLogo(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number): void {
  const s = w / 3.3, gap = s * 0.15;
  ctx.beginPath();
  ctx.arc(cx - s * 1.1 - gap / 2, cy + s * 0.04, s * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - s / 2, cy + s / 2); ctx.lineTo(cx, cy - s * 0.42); ctx.lineTo(cx + s / 2, cy + s / 2); ctx.closePath();
  ctx.fill();
  ctx.fillRect(cx + s * 0.6 + gap / 2, cy - s * 0.42, s * 0.92, s * 0.92);
}

export interface BumperTextures { map: THREE.Texture; roughness: THREE.Texture }

/**
 * Cloth colour with wear, seams and the white numbers, in the loop's UV space (u along the outer contour, v round the
 * profile). Returns blank textures outside the browser: the worker builds the same scene graph but never draws it.
 */
export function bumperCoverTextures(team: number, style: BumperStyle, loop: BumperLoop, bumperHeight: number): BumperTextures | null {
  if (typeof document === 'undefined') return null;
  const pxPerM = 520;
  const W = Math.min(4096, Math.ceil(loop.perimeter * pxPerM));
  const H = Math.ceil(loop.profileLength * pxPerM);
  const sx = W / loop.perimeter, sy = H / loop.profileLength;
  const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const color = make(), rough = make();
  const cc = color.getContext('2d')!, rc = rough.getContext('2d')!;
  const r = rng(style.seed ^ 0x9e3779b9);
  const vy = (v: number) => v * H;
  const [vo0, vo1] = loop.outerV;

  // Base cloth with a soft nap: low-frequency shade drift, fine fibre noise.
  cc.fillStyle = hex(style.fabric);
  cc.fillRect(0, 0, W, H);
  rc.fillStyle = 'rgb(240,240,240)';
  rc.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) {
    const x = r() * W, w = 20 + r() * 160;
    cc.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.01 + r() * 0.015})`;
    cc.fillRect(x, 0, w, H);
  }
  // Fabric pulled round the noodles: tension streaks along the length, and gathers at each corner.
  for (let i = 0; i < 15; i++) {
    const y = vy(vo0 + (vo1 - vo0) * r());
    cc.fillStyle = `rgba(0,0,0,${0.01 + r() * 0.02})`;
    cc.fillRect(r() * W, y, 60 + r() * 400, 1 + r() * 2);
  }
  for (const f of loop.faces) {
    const x0 = f.u1 * sx;
    const cornerW = Math.max(6, (loop.perimeter - loop.faces.reduce((s, g) => s + g.length, 0)) / 4 * sx);
    for (let j = 0; j < 3; j++) {
      const x = x0 + r() * cornerW;
      cc.strokeStyle = `rgba(0,0,0,${0.04 + r() * 0.06})`;
      cc.lineWidth = 1 + r() * 2;
      cc.beginPath(); cc.moveTo(x, vy(vo0) - 4); cc.quadraticCurveTo(x + (r() - 0.5) * 18, H / 2, x + (r() - 0.5) * 10, vy(vo1) + 4); cc.stroke();
    }
  }
  // Fold lines where the cover turns onto the top and bottom, and the stapled hem on the back of the top face.
  cc.fillStyle = 'rgba(0,0,0,0.18)';
  cc.fillRect(0, vy(vo1) + 2, W, Math.max(2, H * 0.015));
  cc.fillRect(0, vy(vo0) - 4, W, Math.max(2, H * 0.015));
  cc.fillStyle = 'rgba(0,0,0,0.35)';
  cc.fillRect(0, H - Math.max(3, H * 0.03), W, Math.max(3, H * 0.03));
  // Seam between two segments (R401 gaps under 1¼ in): dark gap with exposed hem.
  if (style.split >= 0) {
    const f = loop.faces[style.split];
    const x = (f.u0 + f.length * (0.35 + r() * 0.3)) * sx;
    cc.fillStyle = 'rgba(8,8,10,0.85)';
    cc.fillRect(x - 3, 0, 6, H);
    cc.fillStyle = 'rgba(0,0,0,0.25)';
    cc.fillRect(x - 9, 0, 3, H); cc.fillRect(x + 6, 0, 3, H);
  }

  // Numbers: white heat-transfer vinyl, sized to the digit height in metres.
  const digitPx = style.digitIn * IN * sy;
  const maxDigit = (vo1 - vo0) * H * 0.9;
  const target = Math.min(digitPx, maxDigit, (bumperHeight * 0.94) * sy);
  const text = String(team);
  const fontAt = (px: number) => `${style.italic ? 'italic ' : ''}${style.font.replace(' S ', ` ${px.toFixed(1)}px `)}`;
  cc.font = fontAt(200);
  const probe = cc.measureText('0123456789');
  const ascent = probe.actualBoundingBoxAscent || 145;
  const size = 200 * target / ascent;
  const track = style.tracking * target;
  const widthOf = (ctx: CanvasRenderingContext2D) => {
    ctx.font = fontAt(size);
    let w = 0;
    for (const ch of text) w += ctx.measureText(ch).width;
    return w + track * (text.length - 1);
  };
  const textW = widthOf(cc);
  const logoW = 5 * IN * sx;
  const cy = vy((vo0 + vo1) / 2);
  const paint = (ctx: CanvasRenderingContext2D, fill: string, cx: number) => {
    ctx.save();
    ctx.font = fontAt(size);
    ctx.fillStyle = fill;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    // V runs from the bottom of the bumper up to the top, so draw flipped to read upright on the outside.
    ctx.translate(cx, cy);
    ctx.scale(1, -1);
    let x = -textW / 2;
    for (const ch of text) {
      ctx.fillText(ch, x, target / 2);
      x += ctx.measureText(ch).width + track;
    }
    ctx.restore();
  };
  const slots = numberSlots(style, loop.faces, textW / sx);
  loop.faces.forEach((f, i) => {
    for (const t of slots[i]) {
      // The u direction runs clockwise seen from outside on every face, so text reads left-to-right as drawn.
      const cx = (f.u0 + f.length * t) * sx;
      paint(cc, '#f6f6f2', cx);
      paint(rc, 'rgb(150,150,150)', cx);
    }
    const long = f.length >= Math.max(...loop.faces.map((g) => g.length)) - 1e-6;
    if (style.logo && long && slots[i].length === 1) {
      const t = slots[i][0];
      const side = t <= 0.5 ? 1 : -1;
      const lx = (f.u0 + f.length * t) * sx + side * (textW / 2 + logoW * 0.5 + 0.06 * sx);
      if (lx - logoW / 2 > f.u0 * sx + 0.05 * sx && lx + logoW / 2 < f.u1 * sx - 0.05 * sx) {
        for (const [ctx, fill] of [[cc, '#f6f6f2'], [rc, 'rgb(150,150,150)']] as const) {
          ctx.save(); ctx.fillStyle = fill; ctx.translate(lx, cy); ctx.scale(1, -1); drawLogo(ctx, 0, 0, logoW); ctx.restore();
        }
      }
    }
  });

  // Wear: tyre and bumper rubs (dark streaks low on the face and near corners), lighter scuffed cloth, grime on the bottom.
  const marks = Math.round(4 + style.wear * 16);
  for (let i = 0; i < marks; i++) {
    const x = r() * W, y = vy(vo0 + (vo1 - vo0) * Math.pow(r(), 1.6) * 0.8);
    const w = 8 + r() * 70, h = 2 + r() * 10;
    cc.fillStyle = r() < 0.75 ? `rgba(20,20,22,${0.05 + r() * 0.15 * style.wear})` : `rgba(255,255,255,${0.03 + r() * 0.05})`;
    cc.beginPath(); cc.ellipse(x, y, w, h, (r() - 0.5) * 0.25, 0, Math.PI * 2); cc.fill();
  }
  const grime = cc.createLinearGradient(0, 0, 0, vy(vo0 + (vo1 - vo0) * 0.25));
  grime.addColorStop(0, `rgba(30,28,26,${0.2 * style.wear})`);
  grime.addColorStop(1, 'rgba(30,28,26,0)');
  cc.fillStyle = grime;
  cc.fillRect(0, 0, W, vy(vo0 + (vo1 - vo0) * 0.25));

  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    t.wrapS = THREE.RepeatWrapping;
    // Canvas row 0 is v = 0 (the bumper bottom); the numbers are drawn flipped to read upright.
    t.flipY = false;
    return t;
  };
  return { map: tex(color, true), roughness: tex(rough, false) };
}

/** The whole bumper: one mesh, bottom at y=0, local +x forward and -z left. */
export function buildBumperLoop(team: number, alliance: Alliance, length: number, width: number, thickness: number, height: number): THREE.Mesh {
  const style = bumperStyle(team, alliance);
  const loop = bumperLoopGeometry(length, width, thickness, height, style.shape, style.corner);
  const textures = bumperCoverTextures(team, style, loop, height);
  const material = new THREE.MeshStandardMaterial({
    color: textures ? 0xffffff : style.fabric,
    map: textures?.map ?? null,
    roughnessMap: textures?.roughness ?? null,
    roughness: 1,
    metalness: 0,
    // Cordura's sheen at grazing angles.
    envMapIntensity: 0.6,
  });
  const mesh = new THREE.Mesh(loop.geometry, material);
  // Unnamed like the merged box bumpers it replaces: FUEL clearance skips meshes named "bumper", and the hopper piles
  // were tuned with the bumpers counted as solid.
  mesh.userData.bumperCover = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.bumperStyle = style;
  return mesh;
}
