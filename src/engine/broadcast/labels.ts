import * as THREE from 'three';
import type { BroadcastCamera } from './cameras';
import { tangentToSensor, sensorToRegionPixel } from './lens';

/**
 * Ground truth for each output frame: where every robot is in the picture (through the same lens distortion the ISP
 * applies), plus its team number and field pose. This is what a video scanner is scored against.
 */

export interface RobotLabelSource {
  id: number;
  team: number;
  alliance: 'blue' | 'red';
  station: number;
  visual: THREE.Object3D;
  field: { x: number; y: number; yaw: number };
}

export interface ViewLabel {
  view: string;
  /** Pixel box in the output frame, clipped to the view's region: x0, y0, x1, y1. */
  bbox: [number, number, number, number];
  /** Unclipped box (may extend past the region). */
  full: [number, number, number, number];
  /** Fraction of the unclipped box inside the region. */
  inFrame: number;
  /** Projected centre of the robot's footprint at bumper height. */
  center: [number, number];
}

export interface RobotLabel {
  id: number;
  team: number;
  alliance: 'blue' | 'red';
  station: number;
  field: { x: number; y: number; yaw: number };
  views: ViewLabel[];
}

/** Robot bounding boxes in the robot's own frame, measured once (mechanisms stowed) with a small margin. */
export class RobotBoxes {
  private readonly boxes = new Map<number, THREE.Box3>();

  local(robot: RobotLabelSource): THREE.Box3 {
    let b = this.boxes.get(robot.id);
    if (b) return b;
    const v = robot.visual;
    const pos = v.position.clone(), quat = v.quaternion.clone(), scale = v.scale.clone();
    const parent = v.parent;
    v.position.set(0, 0, 0);
    v.quaternion.identity();
    v.scale.set(1, 1, 1);
    v.updateMatrixWorld(true);
    // Measure relative to the robot root (its parent's transform is removed by expressing in v's local space).
    b = new THREE.Box3();
    const inv = new THREE.Matrix4().copy(v.matrixWorld).invert();
    const tmp = new THREE.Box3();
    v.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible || !m.geometry) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      tmp.copy(m.geometry.boundingBox!).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      b!.union(tmp);
    });
    v.position.copy(pos);
    v.quaternion.copy(quat);
    v.scale.copy(scale);
    v.updateMatrixWorld(true);
    void parent;
    if (b.isEmpty()) b.set(new THREE.Vector3(-0.45, 0, -0.45), new THREE.Vector3(0.45, 1, 0.45));
    b.expandByScalar(0.01);
    this.boxes.set(robot.id, b);
    return b;
  }
}

const corners = Array.from({ length: 27 }, () => new THREE.Vector3());

/** Project a world point through a broadcast camera into output-frame pixels (null if behind the camera). */
export function projectToFrame(cam: BroadcastCamera, world: THREE.Vector3, out = { x: 0, y: 0 }): { x: number; y: number } | null {
  const p = world.clone().applyMatrix4(cam.camera.matrixWorldInverse);
  if (p.z > -cam.camera.near) return null;
  const tx = p.x / -p.z, ty = p.y / -p.z;
  const z = cam.zoom;
  const s = tangentToSensor(cam.lens, tx * z, ty * z);
  const r = cam.spec.region;
  const px = sensorToRegionPixel(cam.lens, s.x, s.y, r.w, r.h);
  out.x = r.x + px.x;
  out.y = r.y + px.y;
  return out;
}

export function labelRobots(robots: RobotLabelSource[], cams: BroadcastCamera[], boxes: RobotBoxes): RobotLabel[] {
  const out: RobotLabel[] = [];
  for (const robot of robots) {
    const b = boxes.local(robot);
    robot.visual.updateMatrixWorld(true);
    const mw = robot.visual.matrixWorld;
    let n = 0;
    for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) for (const fz of [0, 0.5, 1]) {
      corners[n++].set(b.min.x + (b.max.x - b.min.x) * fx, b.min.y + (b.max.y - b.min.y) * fy, b.min.z + (b.max.z - b.min.z) * fz).applyMatrix4(mw);
    }
    const centre = new THREE.Vector3((b.min.x + b.max.x) / 2, Math.min(b.max.y, 0.12), (b.min.z + b.max.z) / 2).applyMatrix4(mw);
    const views: ViewLabel[] = [];
    for (const cam of cams) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      let ok = true;
      for (let i = 0; i < n; i++) {
        const p = projectToFrame(cam, corners[i]);
        if (!p) { ok = false; break; }
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
      }
      if (!ok) continue;
      const r = cam.spec.region;
      const cx0 = Math.max(r.x, x0), cy0 = Math.max(r.y, y0), cx1 = Math.min(r.x + r.w, x1), cy1 = Math.min(r.y + r.h, y1);
      if (cx1 <= cx0 || cy1 <= cy0) continue;
      const area = (x1 - x0) * (y1 - y0);
      const c = projectToFrame(cam, centre);
      const round = (v: number) => Math.round(v * 10) / 10;
      views.push({
        view: cam.spec.id,
        bbox: [round(cx0), round(cy0), round(cx1), round(cy1)],
        full: [round(x0), round(y0), round(x1), round(y1)],
        inFrame: area > 0 ? Math.round(((cx1 - cx0) * (cy1 - cy0) / area) * 1000) / 1000 : 0,
        center: c ? [round(c.x), round(c.y)] : [round((cx0 + cx1) / 2), round((cy0 + cy1) / 2)],
      });
    }
    out.push({ id: robot.id, team: robot.team, alliance: robot.alliance, station: robot.station, field: { x: +robot.field.x.toFixed(3), y: +robot.field.y.toFixed(3), yaw: +robot.field.yaw.toFixed(3) }, views });
  }
  return out;
}

/** One AprilTag as one view sees it: the black square's corners in output-frame pixels. */
export interface TagLabel {
  id: number;
  view: string;
  /**
   * Corners of the 8.125 in black square, in OpenCV / AprilTag order as seen facing the tag: top-left, top-right,
   * bottom-right, bottom-left. Occlusion by robots or field parts is not tested; `facing` says the printed side faces
   * the camera.
   */
  corners: [number, number][];
  facing: boolean;
}

const TAG_FRACTION = 8.125 / 10.5;
const tagCorners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

/** Every `apriltag-<id>` panel under `root` whose corners all land inside a view's region. */
export function labelTags(root: THREE.Object3D, cams: BroadcastCamera[]): TagLabel[] {
  const out: TagLabel[] = [];
  const tags: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && /^apriltag-\d+$/.test(o.name)) tags.push(o as THREE.Mesh); });
  const normal = new THREE.Vector3(), centre = new THREE.Vector3(), toCam = new THREE.Vector3();
  for (const tag of tags) {
    tag.updateMatrixWorld(true);
    const g = tag.geometry as THREE.PlaneGeometry;
    const h = (g.parameters?.width ?? 0.2667) / 2 * TAG_FRACTION;
    // PlaneGeometry faces +z with +x to the right and +y up as seen from the front.
    tagCorners[0].set(-h, h, 0); tagCorners[1].set(h, h, 0); tagCorners[2].set(h, -h, 0); tagCorners[3].set(-h, -h, 0);
    for (const c of tagCorners) c.applyMatrix4(tag.matrixWorld);
    normal.set(0, 0, 1).transformDirection(tag.matrixWorld);
    tag.getWorldPosition(centre);
    const id = Number(tag.name.slice('apriltag-'.length));
    for (const cam of cams) {
      const r = cam.spec.region;
      const px: [number, number][] = [];
      for (const c of tagCorners) {
        const p = projectToFrame(cam, c);
        if (!p || p.x < r.x || p.y < r.y || p.x > r.x + r.w || p.y > r.y + r.h) break;
        px.push([Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100]);
      }
      if (px.length < 4) continue;
      toCam.copy(cam.camera.position).sub(centre);
      out.push({ id, view: cam.spec.id, corners: px, facing: toCam.dot(normal) > 0 });
    }
  }
  return out;
}

/**
 * A view's camera for calibration ground truth. World coords are the engine's (metres, y up, origin at the field
 * centre); field = (x + L/2, W/2 − z, y). `worldToCamera` is column-major (three.js: camera looks down −z, y up).
 * Pixels follow `projectToFrame`: tangent (x/−z, y/−z) × zoom, then the lens (Brown k1/k2 on sensor coordinates,
 * see lens.ts) and the crop into `region`. `fx, fy, cx, cy` are the pinhole intrinsics at the image centre.
 */
export interface CameraLabel {
  view: string;
  region: { x: number; y: number; w: number; h: number };
  worldToCamera: number[];
  position: [number, number, number];
  zoom: number;
  lens: { hFov: number; k1: number; k2: number; sensorAspect: number; crop: { x0: number; x1: number; y0: number; y1: number } };
  fx: number; fy: number; cx: number; cy: number;
}

export function labelCameras(cams: BroadcastCamera[]): CameraLabel[] {
  return cams.map((cam) => {
    const c = cam.camera;
    c.updateMatrixWorld(true);
    const point = (tx: number, ty: number) => new THREE.Vector3(tx, ty, -1).applyMatrix4(c.matrixWorld);
    const e = 1e-4;
    const o = projectToFrame(cam, point(0, 0))!;
    const px = projectToFrame(cam, point(e, 0))!, py = projectToFrame(cam, point(0, e))!;
    const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
    return {
      view: cam.spec.id,
      region: { ...cam.spec.region },
      worldToCamera: c.matrixWorldInverse.elements.map(r4),
      position: [r4(c.position.x), r4(c.position.y), r4(c.position.z)],
      zoom: r4(cam.zoom),
      lens: { hFov: cam.lens.hFov, k1: cam.lens.k1, k2: cam.lens.k2, sensorAspect: cam.lens.sensorAspect, crop: { ...cam.lens.crop } },
      fx: r4((px.x - o.x) / e), fy: r4(-(py.y - o.y) / e), cx: r4(o.x), cy: r4(o.y),
    };
  });
}
