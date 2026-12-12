import * as THREE from 'three';
import type { FieldFrame } from '../coords';
import { coverRect, cropForRegion, lensTan, type LensParams, type TangentRect } from './lens';
import type { BroadcastSettings, VenueKind } from './settings';

/**
 * Broadcast camera positions. FIRST's event streams (2025 REEFSCAPE) use:
 *  - main: an elevated camera behind the scoring table at midfield, looking across the whole field; the frame is a
 *    letterboxed crop of a 16:9 wide-angle camera, with the near guardrail along the bottom and the far stands above.
 *  - blue / red: wide cameras on the BARGE at midfield, each looking back toward one alliance wall: that alliance's
 *    REEF in the foreground, its CORAL STATIONS, driver stations and team signs behind (bottom left / bottom right of
 *    the composite; the cages are behind these cameras, not in their view).
 *    2026 REBUILT streams put the two small cameras on the guardrail near the alliance-wall corners instead
 *    (`CORNER_CAM`).
 * Single-camera streams (team or venue AV) are one higher, slightly tighter wide shot.
 * Positions are field metres (WPILib frame, scoring table at y < 0) fitted by eye to reference frames [EST].
 */

/**
 * End-camera mount, field metres. Fitted to 2025 stream frames by projecting known field points (the REEF's
 * midfield-facing AprilTag and base corners, both CORAL STATION tags, the alliance wall) through this lens model and
 * solving for the camera: Contra Costa Regional (residual 2–4 px) and Einstein (rougher landmarks, 9 px). Both put the
 * camera on the BARGE's centre structure just on the viewed alliance's side of midfield, about 1.95 m up (head height on
 * the truss, not above it), with a wide action-camera lens whose barrel distortion bows the side walls. Events differ
 * mainly in tilt: about 20° down in the gym (the REEF mid-frame, the wall along the top) and about 10° in the arena
 * (the REEF at the bottom, driver stations and their signs mid-frame).
 *  - `past`: metres beyond midfield (negative = on the viewed alliance's side; −0.65 is just clear of the NET);
 *  - `tilt`: degrees below level, per venue.
 */
const END_CAM = { past: -0.65, height: 1.95, hFov: 77, k1: 0.3, k2: 0.08, tilt: { gym: 20.5, expo: 15, arena: 10 } as Record<VenueKind, number> };

/**
 * 2026 REBUILT small cameras. Nothing stands at midfield to mount on, and the streams put them somewhere else
 * entirely: one on the scoring-table-side guardrail near each alliance-wall corner, at rail height, looking level and
 * diagonally across the field at that alliance's HUB (the TOWER upright at the frame's outer edge, the far guardrail
 * and stands behind, the other HUB small at the inner edge).
 *
 * Fitted to a 2026 Championship division stream (Curie, qualification 37; one event only, so how much this varies
 * between events is not known): the camera was solved from the pixel positions of eight HUB AprilTags (four on the
 * near HUB, four on the far one) and the near HUB's floor corners in the blue window, with the TOWER upright's foot as
 * a check. Residual 5 px rms, worst 15 px, on a 960 px wide window; the solutions spread over about ±0.3 m in
 * position and ±2° in aim. The red window is the blue one mirrored about midfield (checked by eye, not solved).
 *  - `fromWall`: metres from the alliance wall along the guardrail;
 *  - `inside`: metres inside the guardrail line (the fit puts it on the rail; drawn just inside it, clear of the panel);
 *  - `yaw`: degrees off the field's long axis, toward the far side.
 */
const CORNER_CAM = { fromWall: 0.7, inside: 0.12, height: 0.47, yaw: 53, tilt: 0, hFov: 72, k1: 0.12, k2: 0.02 };
/** Seasons whose small cameras are the guardrail-corner pair instead of the midfield pair. */
const CORNER_CAM_SEASONS = new Set(['2026-rebuilt']);

export type ViewId = 'main' | 'blue' | 'red' | 'wide';

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ViewSpec {
  id: ViewId;
  region: Region;
  /** Field coords. */
  pos: [number, number, number];
  look: [number, number, number];
  hFov: number;
  k1: number;
  k2: number;
  /** Vertical position of the crop on the sensor (−1 … 1). */
  shift: number;
  roll: number;
}

/** Venue changes where the main camera can stand: low balcony in a gym, a riser in a hall, high in an arena bowl. */
const MAIN_BY_VENUE: Record<VenueKind, { back: number; height: number; hFov: number }> = {
  gym: { back: 7.6, height: 4.0, hFov: 74 },
  expo: { back: 8.0, height: 4.3, hFov: 72 },
  arena: { back: 8.4, height: 4.8, hFov: 71 },
};

export function layoutViews(s: BroadcastSettings, L: number, W: number): ViewSpec[] {
  const out: ViewSpec[] = [];
  const v = MAIN_BY_VENUE[s.venue];
  const dist = s.distortion;
  const zoomFov = (fov: number) => (Math.atan(Math.tan((fov * Math.PI) / 360) / s.zoom) * 360) / Math.PI;
  const lookTilt = (pos: [number, number, number], look: [number, number, number]): [number, number, number] => {
    // Pan (+ toward red) and tilt (+ down) by rotating the look point about the camera.
    const dx = look[0] - pos[0], dy = look[1] - pos[1], dz = look[2] - pos[2];
    const yaw = Math.atan2(dy, dx) - (s.pan * Math.PI) / 180;
    const horiz = Math.hypot(dx, dy);
    const pitch = Math.atan2(dz, horiz) - (s.tilt * Math.PI) / 180;
    const r = Math.hypot(horiz, dz);
    return [pos[0] + Math.cos(yaw) * Math.cos(pitch) * r, pos[1] + Math.sin(yaw) * Math.cos(pitch) * r, pos[2] + Math.sin(pitch) * r];
  };
  if (s.layout === 'composite') {
    const topH = Math.round((s.height * s.split) / 2) * 2;
    const botH = s.height - topH;
    const halfW = s.width / 2;
    const pos: [number, number, number] = [L / 2 + s.camSide, -v.back - s.camBack, v.height + s.camHeight];
    out.push({
      id: 'main',
      region: { x: 0, y: 0, w: s.width, h: topH },
      pos,
      // Fitted to stream frames: the far guardrail sits just above the centre row (≈12–13° below level).
      look: lookTilt(pos, [L / 2 + s.camSide * 0.5, W, 0.45]),
      hFov: zoomFov(v.hFov),
      k1: 0.11 * dist,
      k2: 0.03 * dist,
      shift: 0,
      roll: 0,
    });
    const blueRegion = { x: 0, y: topH, w: halfW, h: botH }, redRegion = { x: halfW, y: topH, w: halfW, h: botH };
    if (CORNER_CAM_SEASONS.has(s.seasonId)) {
      // Guardrail-corner cameras (2026): each looks diagonally across its own alliance's end of the field.
      const c = CORNER_CAM;
      const yaw = (c.yaw * Math.PI) / 180, drop = 10 * Math.tan((c.tilt * Math.PI) / 180);
      const lens = { hFov: c.hFov, k1: c.k1 * dist, k2: c.k2 * dist, shift: 0, roll: 0 };
      const dx = 10 * Math.cos(yaw), dy = 10 * Math.sin(yaw);
      out.push({ id: 'blue', region: blueRegion, pos: [c.fromWall, c.inside, c.height], look: [c.fromWall + dx, c.inside + dy, c.height - drop], ...lens });
      out.push({ id: 'red', region: redRegion, pos: [L - c.fromWall, c.inside, c.height], look: [L - c.fromWall - dx, c.inside + dy, c.height - drop], ...lens });
    } else {
      // End cameras (2025): on the BARGE at midfield, looking back at one alliance: its REEF large in the foreground,
      // the alliance wall, CORAL STATIONS and driver stations behind it (blue view looks toward the blue wall).
      // Aim along the field's centre line at the fitted tilt: a point 10 m ahead, lower by 10·tan(tilt).
      const endX = L / 2 + END_CAM.past;
      const drop = 10 * Math.tan((END_CAM.tilt[s.venue] * Math.PI) / 180);
      const end = { hFov: END_CAM.hFov, k1: END_CAM.k1 * dist, k2: END_CAM.k2 * dist, shift: 0, roll: 0 };
      out.push({ id: 'blue', region: blueRegion, pos: [endX, W / 2, END_CAM.height], look: [endX - 10, W / 2, END_CAM.height - drop], ...end });
      out.push({ id: 'red', region: redRegion, pos: [L - endX, W / 2, END_CAM.height], look: [L - endX + 10, W / 2, END_CAM.height - drop], ...end });
    }
  } else {
    const pos: [number, number, number] = [L / 2 + s.camSide, -v.back - 2.4 - s.camBack, v.height + 1.8 + s.camHeight];
    out.push({
      id: 'wide',
      region: { x: 0, y: 0, w: s.width, h: s.height },
      pos,
      look: lookTilt(pos, [L / 2 + s.camSide * 0.5, W * 0.5, 0]),
      hFov: zoomFov(v.hFov - 6),
      k1: 0.07 * dist,
      k2: 0.015 * dist,
      shift: 0,
      roll: 0,
    });
  }
  return out;
}

/** Lens parameters of a view (16:9 sensor cropped to the view's region). */
export function lensFor(spec: ViewSpec): LensParams {
  const sensorAspect = 16 / 9;
  return { hFov: spec.hFov, sensorAspect, k1: spec.k1, k2: spec.k2, crop: cropForRegion(sensorAspect, spec.region.w / spec.region.h, spec.shift) };
}

/** Low-frequency + high-frequency jitter of a camera on a tripod on a riser (degrees). */
export function shakeAngles(t: number, amount: number, seed: number): { yaw: number; pitch: number; roll: number } {
  const s = seed * 1.618;
  const slow = (f: number, p: number) => Math.sin(t * f + p + s) * 0.6 + Math.sin(t * f * 2.31 + p * 1.7 + s) * 0.4;
  const fast = (f: number, p: number) => Math.sin(t * f + p + s * 3) * Math.sin(t * 0.37 + p);
  return {
    yaw: amount * (0.05 * slow(0.31, 0.2) + 0.015 * fast(11.3, 1.1)),
    pitch: amount * (0.04 * slow(0.27, 2.1) + 0.02 * fast(13.7, 0.4)),
    roll: amount * 0.01 * slow(0.19, 4.2),
  };
}

/**
 * One broadcast camera: pose and projection follow the view spec, the lens crop and the per-frame motion (shake,
 * operator pans). The projection is the off-centre frustum over the tangent rectangle the distorted crop needs.
 */
export class BroadcastCamera {
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  lens: LensParams;
  rect: TangentRect;
  /** Operator pan offset (radians, + toward red) and zoom factor, eased. */
  private follow = { yaw: 0, zoom: 1, vYaw: 0 };
  private readonly base = new THREE.Vector3();
  private readonly lookAt = new THREE.Vector3();

  constructor(public spec: ViewSpec, private readonly frame: FieldFrame, private readonly seed: number) {
    this.lens = lensFor(spec);
    this.rect = coverRect(this.lens);
    this.camera.near = 0.1;
    this.camera.far = 400;
  }

  setSpec(spec: ViewSpec): void {
    this.spec = spec;
    this.lens = lensFor(spec);
    this.rect = coverRect(this.lens);
  }

  /**
   * Pose the camera for time `t`. `action` (field coords) is where the play is, for the follow operator; `dt` eases the
   * operator's pan like a fluid head.
   */
  update(t: number, dt: number, s: BroadcastSettings, action: { x: number; y: number } | null): void {
    const sp = this.spec;
    this.frame.toWorld(sp.pos[0], sp.pos[1], sp.pos[2], this.base);
    this.frame.toWorld(sp.look[0], sp.look[1], sp.look[2], this.lookAt);
    this.camera.position.copy(this.base);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.lookAt);
    // Operator: pan toward the action (only the main / wide camera), damped like a fluid head with a dead zone.
    let wantYaw = 0;
    let wantZoom = 1;
    if (s.operator === 'follow' && action && (sp.id === 'main' || sp.id === 'wide')) {
      const dx = action.x - sp.pos[0];
      const dy = action.y - sp.pos[1];
      const centreDx = sp.look[0] - sp.pos[0];
      const centreDy = sp.look[1] - sp.pos[1];
      const ang = Math.atan2(dx, dy) - Math.atan2(centreDx, centreDy);
      const dead = 0.05;
      wantYaw = Math.max(-0.22, Math.min(0.22, Math.abs(ang) < dead ? 0 : ang - Math.sign(ang) * dead));
      wantZoom = 1.18;
    }
    const k = 1 - Math.exp(-dt * 1.4);
    const accel = (wantYaw - this.follow.yaw) * 2.2 - this.follow.vYaw * 2.4;
    this.follow.vYaw += accel * Math.min(dt, 0.05);
    this.follow.yaw += this.follow.vYaw * Math.min(dt, 0.05);
    this.follow.zoom += (wantZoom - this.follow.zoom) * k * 0.5;
    const shake = shakeAngles(t, s.shake, this.seed + (sp.id === 'main' ? 0 : sp.id === 'blue' ? 7 : 13));
    const d2r = Math.PI / 180;
    this.camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), -this.follow.yaw + shake.yaw * d2r);
    this.camera.rotateX(-shake.pitch * d2r);
    this.camera.rotateZ(sp.roll * d2r + shake.roll * d2r);
    this.camera.updateMatrixWorld(true);
    // Projection over the (zoomed) tangent rectangle.
    const z = this.follow.zoom;
    const r = this.rect;
    const n = this.camera.near;
    this.camera.projectionMatrix.makePerspective((r.left / z) * n, (r.right / z) * n, (r.top / z) * n, (r.bottom / z) * n, n, this.camera.far);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }

  /** Current zoom (the ISP divides the tangent rectangle by it too). */
  get zoom(): number {
    return this.follow.zoom;
  }

  /** Tangent scale used by the ISP and labels this frame. */
  get tan(): { tx: number; ty: number } {
    const t = lensTan(this.lens);
    return { tx: t.tx / this.follow.zoom, ty: t.ty / this.follow.zoom };
  }
}
