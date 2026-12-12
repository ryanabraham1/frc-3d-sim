/**
 * GLSL for the broadcast pipeline. Everything after the scene render works the way a real broadcast chain does:
 *  1. ISP (camera head): lens distortion + lateral CA resampling the rectilinear render, vignetting, exposure, white
 *     balance, photon + read noise in linear light, the Rec.709 OETF, a highlight knee and clip, black pedestal,
 *     saturation (matrix), ambient occlusion from the AO pass.
 *  2. Detail: the camera's "detail" (unsharp mask) circuit in display space, with its edge halos.
 *  3. Codec: an H.264-like intra coder on the program feed — YCbCr 4:2:0, 8×8 DCT, quantisation that coarsens on
 *     moving blocks, skipped (frozen) static blocks, a mild deblocking filter.
 */

export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const ACCUM_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform float uWeight;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tSrc, vUv).rgb * uWeight, uWeight);
}
`;

export const COPY_FRAG = /* glsl */ `
uniform sampler2D tSrc;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(tSrc, vUv); }
`;

export const ISP_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform float uAOStrength;
uniform vec4 uCrop;        // sensor crop x0, x1, y0, y1
uniform vec2 uTan;         // tan(half FOV) x, y
uniform vec2 uK;           // k1, k2
uniform float uAspect;     // sensor aspect
uniform vec4 uRect;        // tangent rect of the scene render: left, right, bottom, top
uniform float uCA;         // lateral CA (fraction of radius, R positive / B negative)
uniform float uVignette;
uniform float uExposure;   // linear gain
uniform vec3 uWB;          // white balance gains
uniform float uNoise;
uniform float uSeed;
uniform float uKnee;
uniform float uPedestal;
uniform float uSaturation;
uniform float uContrast;
uniform float uGlare;     // veiling glare: stray light added over the whole frame (linear, after exposure)
uniform vec3 uGlareTint;
uniform vec2 uRes;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float gauss(vec2 p) {
  float u1 = max(1e-4, hash(p));
  float u2 = hash(p + 17.31);
  return sqrt(-2.0 * log(u1)) * cos(6.2831853 * u2);
}

vec2 toSource(vec2 s, float k1scale) {
  float a = uAspect;
  float r2 = (s.x * s.x * a * a + s.y * s.y) / (a * a + 1.0);
  float d = 1.0 + uK.x * k1scale * r2 + uK.y * r2 * r2;
  vec2 t = s * uTan * d;
  return vec2((t.x - uRect.x) / (uRect.y - uRect.x), (t.y - uRect.z) / (uRect.w - uRect.z));
}

// Rec.709 OETF.
vec3 oetf(vec3 l) {
  vec3 lo = 4.5 * l;
  vec3 hi = 1.099 * pow(max(l, vec3(0.018)), vec3(0.45)) - 0.099;
  return mix(lo, hi, step(vec3(0.018), l));
}

void main() {
  vec2 s = vec2(mix(uCrop.x, uCrop.y, vUv.x), mix(uCrop.z, uCrop.w, vUv.y));
  float a = uAspect;
  float r2 = (s.x * s.x * a * a + s.y * s.y) / (a * a + 1.0);
  vec2 uvG = toSource(s, 1.0);
  vec2 uvR = toSource(s, 1.0 + uCA);
  vec2 uvB = toSource(s, 1.0 - uCA);
  vec3 c = vec3(texture2D(tScene, uvR).r, texture2D(tScene, uvG).g, texture2D(tScene, uvB).b);
  float ao = texture2D(tAO, uvG).r;
  c *= mix(1.0, ao, uAOStrength);
  // Natural vignetting (cos^4-like falloff toward the corners) plus lens vignette.
  float v = 1.0 - uVignette * (0.22 * r2 + 0.18 * r2 * r2);
  c *= max(0.0, v);
  c *= uExposure * uWB;
  // Veiling glare: light scattered in the lens (and in any polycarbonate the camera looks through) lifts the blacks.
  c += uGlare * uGlareTint;
  // Sensor noise in linear light: shot noise grows with signal, read noise floor; slight chroma noise.
  vec2 px = floor(vUv * uRes);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float sigma = uNoise * (0.010 * sqrt(max(lum, 0.0)) + 0.0025);
  float nL = gauss(px + uSeed);
  vec3 nC = vec3(gauss(px + uSeed + 3.1), gauss(px + uSeed + 7.7), gauss(px + uSeed + 11.3));
  c += sigma * (nL * 0.8 + nC * 0.35);
  c = max(c, vec3(0.0));
  // Camera knee: compress above the knee point so speculars roll off before the 109% clip.
  vec3 y = oetf(c);
  vec3 over = max(y - uKnee, 0.0);
  y = min(y, vec3(uKnee)) + over / (1.0 + over * 2.6);
  y = min(y, vec3(1.04));
  // Contrast around mid grey, pedestal (crushes the darkest shadows), saturation.
  y = (y - 0.42) * uContrast + 0.42;
  y = max((y - uPedestal) / (1.0 - uPedestal), 0.0);
  float l = dot(y, vec3(0.2126, 0.7152, 0.0722));
  y = l + (y - l) * uSaturation;
  gl_FragColor = vec4(clamp(y, 0.0, 1.0), 1.0);
}
`;

/**
 * Optics + detail circuit + placement into the program frame (viewport = the view's region). `uSoft` is the blur
 * radius (px) of everything in front of the detail circuit: lens MTF, the sensor's low-pass filter and the scaler that
 * fits the camera into its window. The detail circuit then boosts edges against a wider blur, which is what draws the
 * dark and bright outlines stream video has around high-contrast edges.
 */
export const DETAIL_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uAmount;
uniform float uSoft;
varying vec2 vUv;
vec3 blur9(vec2 r) {
  vec3 c = texture2D(tSrc, vUv).rgb;
  vec3 n = texture2D(tSrc, vUv + vec2(r.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(r.x, 0.0)).rgb
         + texture2D(tSrc, vUv + vec2(0.0, r.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, r.y)).rgb;
  vec3 d = texture2D(tSrc, vUv + r).rgb + texture2D(tSrc, vUv - r).rgb
         + texture2D(tSrc, vUv + vec2(r.x, -r.y)).rgb + texture2D(tSrc, vUv + vec2(-r.x, r.y)).rgb;
  return (c * 4.0 + n * 2.0 + d) / 16.0;
}
void main() {
  vec3 c = uSoft > 0.01 ? blur9(uTexel * uSoft) : texture2D(tSrc, vUv).rgb;
  vec3 wide = blur9(uTexel * (uSoft + 1.6));
  vec3 detail = c - wide;
  // Coring: leave noise-level detail alone, boost real edges (broadcast detail correction).
  float m = length(detail);
  detail *= smoothstep(0.004, 0.03, m);
  // Luma-only boost, clipped like a detail circuit's limiter so halos stay a thin outline.
  float dl = clamp(dot(detail, vec3(0.2126, 0.7152, 0.0722)) * uAmount * 1.5, -0.09, 0.07);
  gl_FragColor = vec4(clamp(c + dl, 0.0, 1.0), 1.0);
}
`;

/** Overlay compositing (premultiplied canvas texture). */
export const OVERLAY_FRAG = /* glsl */ `
uniform sampler2D tSrc;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(tSrc, vec2(vUv.x, vUv.y)); }
`;

const DCT_COMMON = /* glsl */ `
uniform vec2 uSize;
varying vec2 vUv;
const float PI = 3.14159265359;
float cf(float k) { return k < 0.5 ? 0.35355339 : 0.5; }
`;

/** Pass A: RGB → YCbCr (4:2:0 chroma from the 2×2 average) and the 8-point DCT along rows. */
export const DCT_ROW_FRAG = DCT_COMMON + /* glsl */ `
uniform sampler2D tSrc;
vec3 ycc(vec3 c) {
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return vec3(y, (c.b - y) / 1.8556, (c.r - y) / 1.5748);
}
void main() {
  vec2 px = floor(vUv * uSize);
  float u = mod(px.x, 8.0);
  float bx = px.x - u;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    vec2 p = vec2(bx + float(i), px.y);
    float yv = ycc(texture2D(tSrc, (p + 0.5) / uSize).rgb).x;
    vec2 cp = floor(p / 2.0) * 2.0 + 1.0;
    vec2 ch = ycc(texture2D(tSrc, cp / uSize).rgb).yz;
    acc += vec3(yv - 0.5, ch) * cos((2.0 * float(i) + 1.0) * u * PI / 16.0);
  }
  gl_FragColor = vec4(acc * cf(u), 1.0);
}
`;

/** Pass B: DCT along columns + quantisation (coarser on moving blocks). */
export const DCT_COL_QUANT_FRAG = DCT_COMMON + /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tMotion;
uniform float uQ[64];
uniform float uQScale;
uniform float uMotionGain;
void main() {
  vec2 px = floor(vUv * uSize);
  float v = mod(px.y, 8.0);
  float by = px.y - v;
  float u = mod(px.x, 8.0);
  vec3 acc = vec3(0.0);
  for (int j = 0; j < 8; j++) {
    vec2 p = vec2(px.x, by + float(j));
    acc += texture2D(tSrc, (p + 0.5) / uSize).rgb * cos((2.0 * float(j) + 1.0) * v * PI / 16.0);
  }
  acc *= cf(v);
  float motion = texture2D(tMotion, (floor(px / 8.0) + 0.5) / (uSize / 8.0)).r;
  float qs = uQScale * (1.0 + uMotionGain * smoothstep(0.004, 0.05, motion));
  int idx = int(v) * 8 + int(u);
  float q = uQ[idx] * qs / 255.0;
  float qc = q * 1.6 + (u + v > 0.5 ? 0.004 : 0.0);
  acc.x = floor(acc.x / q + 0.5) * q;
  acc.yz = floor(acc.yz / qc + 0.5) * qc;
  gl_FragColor = vec4(acc, 1.0);
}
`;

/** Pass C: inverse DCT along columns. */
export const IDCT_COL_FRAG = DCT_COMMON + /* glsl */ `
uniform sampler2D tSrc;
void main() {
  vec2 px = floor(vUv * uSize);
  float j = mod(px.y, 8.0);
  float by = px.y - j;
  vec3 acc = vec3(0.0);
  for (int v = 0; v < 8; v++) {
    vec2 p = vec2(px.x, by + float(v));
    acc += cf(float(v)) * texture2D(tSrc, (p + 0.5) / uSize).rgb * cos((2.0 * j + 1.0) * float(v) * PI / 16.0);
  }
  gl_FragColor = vec4(acc, 1.0);
}
`;

/**
 * Pass D: inverse DCT along rows → RGB; static blocks are skipped (the previous decoded frame is kept, which freezes
 * sensor noise in still areas exactly as a long-GOP encoder does).
 */
export const IDCT_ROW_FRAG = DCT_COMMON + /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tPrev;
uniform sampler2D tMotion;
uniform float uSkip;
vec3 rgb(vec3 c) {
  float y = c.x + 0.5;
  float r = y + 1.5748 * c.z;
  float b = y + 1.8556 * c.y;
  float g = (y - 0.2126 * r - 0.0722 * b) / 0.7152;
  return vec3(r, g, b);
}
void main() {
  vec2 px = floor(vUv * uSize);
  float i = mod(px.x, 8.0);
  float bx = px.x - i;
  vec3 acc = vec3(0.0);
  for (int u = 0; u < 8; u++) {
    vec2 p = vec2(bx + float(u), px.y);
    acc += cf(float(u)) * texture2D(tSrc, (p + 0.5) / uSize).rgb * cos((2.0 * i + 1.0) * float(u) * PI / 16.0);
  }
  vec3 c = clamp(rgb(acc), 0.0, 1.0);
  float motion = texture2D(tMotion, (floor(px / 8.0) + 0.5) / (uSize / 8.0)).r;
  if (motion < uSkip) c = texture2D(tPrev, vUv).rgb;
  gl_FragColor = vec4(c, 1.0);
}
`;

/** Deblocking: smooth small steps across 8-pixel block edges (H.264's in-loop filter keeps blocking subtle). */
export const DEBLOCK_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uSize;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec2 px = floor(vUv * uSize);
  vec2 t = 1.0 / uSize;
  vec3 c = texture2D(tSrc, vUv).rgb;
  vec2 m = mod(px, 8.0);
  vec3 sum = c; float w = 1.0;
  if (m.x < 0.5 || m.x > 6.5) {
    vec3 a = texture2D(tSrc, vUv + vec2(m.x < 0.5 ? -t.x : t.x, 0.0)).rgb;
    float k = uStrength * (1.0 - smoothstep(0.02, 0.12, length(a - c)));
    sum += a * k; w += k;
  }
  if (m.y < 0.5 || m.y > 6.5) {
    vec3 a = texture2D(tSrc, vUv + vec2(0.0, m.y < 0.5 ? -t.y : t.y)).rgb;
    float k = uStrength * (1.0 - smoothstep(0.02, 0.12, length(a - c)));
    sum += a * k; w += k;
  }
  gl_FragColor = vec4(sum / w, 1.0);
}
`;

/** Per-8×8-block motion (mean absolute luma change against the previous decoded frame), at 1/8 resolution. */
export const MOTION_FRAG = /* glsl */ `
uniform sampler2D tCur;
uniform sampler2D tPrev;
uniform vec2 uSize;
varying vec2 vUv;
void main() {
  vec2 block = floor(vUv * uSize / 8.0);
  float acc = 0.0;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec2 p = (block * 8.0 + vec2(float(i) * 2.0 + 1.0, float(j) * 2.0 + 1.0)) / uSize;
    vec3 a = texture2D(tCur, p).rgb, b = texture2D(tPrev, p).rgb;
    acc += abs(dot(a - b, vec3(0.2126, 0.7152, 0.0722)));
  }
  gl_FragColor = vec4(acc / 16.0, 0.0, 0.0, 1.0);
}
`;

/** JPEG Annex K luminance table (row = v, column = u); a stand-in for an H.264 intra quantiser at matched bitrates. */
export const QUANT_TABLE = [
  16, 11, 10, 16, 24, 40, 51, 61,
  12, 12, 14, 19, 26, 58, 60, 55,
  14, 13, 16, 24, 40, 57, 69, 56,
  14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77,
  24, 35, 55, 64, 81, 104, 113, 92,
  49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99,
];

/** Seeds a sub-frame with the frame's static layer: its colour, and its depth so moving things are hidden behind it. */
export const RESTORE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform sampler2D tDepth;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(tSrc, vUv);
  gl_FragDepth = texture2D(tDepth, vUv).r;
}`;

// ───────────── vector motion blur (pipeline.renderVector) ─────────────

/** Writes the static layer's depth only, so the moving layer is drawn hidden behind static parts. */
export const DEPTH_SEED_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDepth;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(0.0);
  gl_FragDepth = texture2D(tDepth, vUv).r;
}`;

/**
 * Screen motion of every moving surface over the last frame interval, in UV units: where the vertex is now minus where
 * the same vertex was one frame ago (its object's previous transform: per batched part, per instance, or per mesh).
 * Drawn with this as the scene's override material; three.js adds the batching / instancing variants.
 */
export const VELOCITY_VERT = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
uniform mat4 uPrevModel;
#ifdef USE_BATCHING
uniform highp sampler2D uPrevBatching;
mat4 prevBatchingMatrix(const in float i) {
  int size = textureSize(uPrevBatching, 0).x;
  int j = int(i) * 4;
  int x = j % size;
  int y = j / size;
  return mat4(texelFetch(uPrevBatching, ivec2(x, y), 0), texelFetch(uPrevBatching, ivec2(x + 1, y), 0),
    texelFetch(uPrevBatching, ivec2(x + 2, y), 0), texelFetch(uPrevBatching, ivec2(x + 3, y), 0));
}
#endif
#ifdef MOVING_INSTANCES
attribute mat4 prevInstanceMatrix;
#endif
varying vec4 vNow;
varying vec4 vBefore;
void main() {
  #include <batching_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  vec4 before = vec4(position, 1.0);
  #ifdef USE_BATCHING
    before = prevBatchingMatrix(getIndirectIndex(gl_DrawID)) * before;
  #else
    #ifdef USE_INSTANCING
      #ifdef MOVING_INSTANCES
        // An instance parked at zero scale last frame (a pooled piece not yet in play) has no previous place.
        before = (dot(prevInstanceMatrix[0].xyz, prevInstanceMatrix[0].xyz) < 1e-12 ? instanceMatrix : prevInstanceMatrix) * before;
      #else
        before = instanceMatrix * before;
      #endif
    #endif
    before = uPrevModel * before;
  #endif
  vNow = gl_Position;
  vBefore = projectionMatrix * viewMatrix * before;
}`;

export const VELOCITY_FRAG = /* glsl */ `
precision highp float;
uniform float uMaxUv;
varying vec4 vNow;
varying vec4 vBefore;
void main() {
  vec2 v = vec2(0.0);
  if (vBefore.w > 0.0001 && vNow.w > 0.0001) v = (vNow.xy / vNow.w - vBefore.xy / vBefore.w) * 0.5;
  // A part that appeared or was moved in one jump (a piece respawned, a robot reset) has no motion to blur.
  if (dot(v, v) > uMaxUv * uMaxUv) v = vec2(0.0);
  gl_FragColor = vec4(v, 0.0, 1.0);
}`;

/** Largest motion vector in each tile of the velocity image. */
export const TILE_MAX_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 best = vec2(0.0);
  float bestLen = 0.0;
  for (int y = 0; y < TILE; y++) {
    for (int x = 0; x < TILE; x++) {
      vec2 v = texture2D(tSrc, vUv + (vec2(float(x), float(y)) - 0.5 * float(TILE) + 0.5) * uTexel).xy;
      float l = dot(v, v);
      if (l > bestLen) { bestLen = l; best = v; }
    }
  }
  gl_FragColor = vec4(best, 0.0, 1.0);
}`;

/** Largest motion vector among the neighbouring tiles: a streak reaches pixels up to half its length away. */
export const TILE_NEIGHBOUR_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 best = vec2(0.0);
  float bestLen = 0.0;
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec2 v = texture2D(tSrc, vUv + vec2(float(x), float(y)) * uTexel).xy;
      float l = dot(v, v);
      if (l > bestLen) { bestLen = l; best = v; }
    }
  }
  gl_FragColor = vec4(best, 0.0, 1.0);
}`;

/**
 * The exposed frame: the moving layer smeared along its motion for the time the shutter was open, over the static
 * layer. For each instant of the shutter (a tap along the local dominant motion), what stood at this pixel is either a
 * moving surface whose streak reaches here, or whatever holds still here; where neither, the static layer shows. Also
 * writes depth (static or moving, whichever is nearer) for the clear static parts drawn after it.
 */
export const COMPOSE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tStatic;
uniform sampler2D tStaticDepth;
uniform sampler2D tMoving;
uniform sampler2D tMovingDepth;
uniform sampler2D tVelocity;
uniform sampler2D tTile;
uniform vec2 uTexel;
uniform float uShutter;
uniform float uMaxPx;
uniform float uSeed;
varying vec2 vUv;
// Interleaved gradient noise: neighbouring pixels take evenly spread offsets, so few taps read as a smooth streak.
float dither(vec2 p) { return fract(52.9829189 * fract(dot(p + uSeed, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 still = texture2D(tStatic, vUv);
  float stillDepth = texture2D(tStaticDepth, vUv).r;
  vec4 here = texture2D(tMoving, vUv);
  float hereDepth = texture2D(tMovingDepth, vUv).r;
  vec2 lead = texture2D(tTile, vUv).xy * uShutter;
  float leadPx = length(lead / uTexel);
  vec4 moving = here;
  if (leadPx > 0.75) {
    if (leadPx > uMaxPx) lead *= uMaxPx / leadPx;
    vec2 own = texture2D(tVelocity, vUv).xy * uShutter;
    float ownPx = length(own / uTexel);
    if (ownPx > uMaxPx) own *= uMaxPx / ownPx;
    // How much of this pixel's own surface stays put while the shutter is open.
    float rests = 1.0 - smoothstep(0.75, 2.5, ownPx);
    float jitter = dither(gl_FragCoord.xy);
    vec4 sum = vec4(0.0);
    for (int i = 0; i < TAPS; i++) {
      float t = (float(i) + jitter) / float(TAPS) - 0.5;
      // The fastest thing nearby: does its streak cross this pixel at this instant?
      vec2 q = vUv + lead * t;
      vec4 there = texture2D(tMoving, q);
      float reachPx = abs(t) * length(texture2D(tVelocity, q).xy * uShutter / uTexel) + 1.0;
      float distPx = length((q - vUv) / uTexel);
      float thereDepth = texture2D(tMovingDepth, q).r;
      bool passes = there.a > 0.003 && distPx <= reachPx
        // not behind a static part at this pixel
        && thereDepth <= stillDepth + 1e-5
        // not behind a surface resting at this pixel
        && !(rests * here.a > 0.5 && thereDepth > hereDepth + 1e-5);
      // Otherwise this pixel's own surface, where its own motion had it at that instant.
      sum += passes ? there : mix(texture2D(tMoving, vUv + own * t), here, rests);
    }
    moving = sum / float(TAPS);
  }
  gl_FragColor = vec4(moving.rgb + (1.0 - moving.a) * still.rgb, 1.0);
  gl_FragDepth = here.a > 0.5 ? min(stillDepth, hereDepth) : stillDepth;
}`;
