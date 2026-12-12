/**
 * Broadcast lens model: a 16:9 sensor behind a wide zoom lens with radial (barrel) distortion, optionally cropped to a
 * region of a multi-camera composite (FIRST's top camera is a 16:9 camera cropped to a letterbox strip).
 *
 * Coordinates:
 *  - sensor coords (sx, sy): −1…1 across the full sensor width and height (y up).
 *  - tangent coords (tx, ty): the undistorted ray direction, x/−z and y/−z in camera space.
 * A point at sensor coords s images the ray t = s · tan(half-FOV) · d(r), d(r) = 1 + k1 r² + k2 r⁴, r = 1 at the sensor
 * corner. d > 1 off-axis is barrel distortion: the edges squeeze more of the scene into each pixel. The scene is rendered
 * rectilinear over the tangent rectangle that the crop window needs, then resampled through this mapping.
 */

export interface LensParams {
  /** Rectilinear-equivalent horizontal field of view at the image centre, degrees. */
  hFov: number;
  /** Sensor aspect (width / height). */
  sensorAspect: number;
  k1: number;
  k2: number;
  /** Crop window on the sensor, in sensor coords: x0…x1, y0…y1 (full sensor = −1…1). */
  crop: { x0: number; x1: number; y0: number; y1: number };
}

export interface TangentRect {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export function lensTan(p: LensParams): { tx: number; ty: number } {
  const tx = Math.tan((p.hFov * Math.PI) / 360);
  return { tx, ty: tx / p.sensorAspect };
}

/** Radius² at sensor coords (1 at the corner). */
export function radius2(p: LensParams, sx: number, sy: number): number {
  const a = p.sensorAspect;
  return (sx * sx * a * a + sy * sy) / (a * a + 1);
}

export function distortionFactor(p: LensParams, sx: number, sy: number): number {
  const r2 = radius2(p, sx, sy);
  return 1 + p.k1 * r2 + p.k2 * r2 * r2;
}

/** Sensor coords → undistorted tangent coords. */
export function sensorToTangent(p: LensParams, sx: number, sy: number): { x: number; y: number } {
  const { tx, ty } = lensTan(p);
  const d = distortionFactor(p, sx, sy);
  return { x: sx * tx * d, y: sy * ty * d };
}

/**
 * Undistorted tangent coords → sensor coords. The sensor point lies along the same direction as q = (x/tx, y/ty), at
 * s = λq with λ·d(λ²·r²(q)) = 1; that is monotone in λ for k1, k2 ≥ 0, so Newton converges even for strong
 * (action-camera) barrel distortion.
 */
export function tangentToSensor(p: LensParams, x: number, y: number): { x: number; y: number } {
  const { tx, ty } = lensTan(p);
  const qx = x / tx;
  const qy = y / ty;
  const R2 = radius2(p, qx, qy);
  let lam = 1;
  for (let i = 0; i < 30; i++) {
    const l2 = lam * lam * R2;
    const f = lam * (1 + p.k1 * l2 + p.k2 * l2 * l2) - 1;
    const df = 1 + 3 * p.k1 * l2 + 5 * p.k2 * l2 * l2;
    const step = f / df;
    lam -= step;
    if (Math.abs(step) < 1e-12) break;
  }
  return { x: qx * lam, y: qy * lam };
}

/** Tangent rectangle that covers the crop window after distortion (the scene render's frustum), with a small margin. */
export function coverRect(p: LensParams, margin = 0.01): TangentRect {
  const r: TangentRect = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
  const N = 24;
  const { x0, x1, y0, y1 } = p.crop;
  const visit = (sx: number, sy: number) => {
    const t = sensorToTangent(p, sx, sy);
    r.left = Math.min(r.left, t.x);
    r.right = Math.max(r.right, t.x);
    r.bottom = Math.min(r.bottom, t.y);
    r.top = Math.max(r.top, t.y);
  };
  for (let i = 0; i <= N; i++) {
    const f = i / N;
    visit(x0 + (x1 - x0) * f, y0);
    visit(x0 + (x1 - x0) * f, y1);
    visit(x0, y0 + (y1 - y0) * f);
    visit(x1, y0 + (y1 - y0) * f);
  }
  const w = r.right - r.left;
  const h = r.top - r.bottom;
  return { left: r.left - w * margin, right: r.right + w * margin, bottom: r.bottom - h * margin, top: r.top + h * margin };
}

/**
 * Crop window for a region of `regionAspect` on a 16:9 sensor using the full sensor width, shifted vertically by
 * `shift` (−1…1 of the available slack; + keeps the upper part of the sensor).
 */
export function cropForRegion(sensorAspect: number, regionAspect: number, shift = 0): LensParams['crop'] {
  if (regionAspect <= sensorAspect) {
    // Taller than the sensor (portrait-ish region): use the full height, crop the sides.
    const half = regionAspect / sensorAspect;
    return { x0: -half, x1: half, y0: -1, y1: 1 };
  }
  const half = sensorAspect / regionAspect;
  const slack = 1 - half;
  const c = Math.max(-1, Math.min(1, shift)) * slack;
  return { x0: -1, x1: 1, y0: c - half, y1: c + half };
}

/** Render resolution for the scene so the image centre keeps at least one source pixel per output pixel. */
export function sourceSize(p: LensParams, rect: TangentRect, regionW: number, regionH: number, scale = 1): { w: number; h: number } {
  const { tx, ty } = lensTan(p);
  const cw = p.crop.x1 - p.crop.x0;
  const ch = p.crop.y1 - p.crop.y0;
  const pxPerTanX = regionW / (cw * tx);
  const pxPerTanY = regionH / (ch * ty);
  return {
    w: Math.max(16, Math.ceil((rect.right - rect.left) * pxPerTanX * scale)),
    h: Math.max(16, Math.ceil((rect.top - rect.bottom) * pxPerTanY * scale)),
  };
}

/** Sensor coords → pixel in the output region (origin top-left). */
export function sensorToRegionPixel(p: LensParams, sx: number, sy: number, regionW: number, regionH: number): { x: number; y: number } {
  const { x0, x1, y0, y1 } = p.crop;
  return { x: ((sx - x0) / (x1 - x0)) * regionW, y: (1 - (sy - y0) / (y1 - y0)) * regionH };
}
