import { readdirSync, readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { FieldFrame } from '../../src/engine/coords';
import { PhysicsWorld } from '../../src/engine/physics/world';
import { cloneConfig, groundSideSign, launcherExitOffsets, stationSideSign } from '../../src/engine/robot/config';
import { IDLE_COMMAND, Robot } from '../../src/engine/robot/robot';
import { decodeCadModel, setCadModelsEnabled } from '../../src/engine/robot/cadModels';
import { approachRoute } from '../../src/engine/robot/approachRoute';
import { projectileOf } from '../../src/engine/gamepiece/pool';
import { SEASONS } from '../../src/seasons';
import type { HeadlessSim } from '../../src/engine/testing/headless';

/**
 * Sweeps the drawn game piece along the paths `PieceFlow` draws it on (capture → intake → hopper, feed lanes, feed end →
 * launch exit; 2024 also stowed NOTE → shooter) and reports the robot parts it goes into. Powered rollers, wheels and
 * belts (`userData.spins`) are meant to squeeze the piece and are left out.
 */
export type PathKind = 'intake' | 'take' | 'feed' | 'exit' | 'pile';
/** `depth`: how far the part reaches under the piece's skin (m). `length`: travel over which it does (m). */
/** `grip`: the part is a powered roller, wheel or belt that is meant to squeeze the piece (listed only for NOTES). */
export interface PathHit { path: PathKind; part: string; depth: number; length: number; at: number[]; pose: string; grip?: boolean; /** NOTE: only the flank of the ring (over 100 mm off the robot's centre line of travel) touches. */ flank?: boolean }

export async function loadPathModels(): Promise<void> {
  await RAPIER.init(); setCadModelsEnabled(true);
  for (const year of ['2024', '2026']) for (const f of readdirSync(`public/models/robots/${year}`)) if (f.endsWith('.glb')) {
    const b = readFileSync(`public/models/robots/${year}/${f}`); await decodeCadModel(f.slice(0, -4), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
}

// By object, not uuid: the seeded Math.random below repeats uuids.
const bvhs = new WeakMap<THREE.BufferGeometry, MeshBVH>();
function bvhOf(g: THREE.BufferGeometry): MeshBVH {
  let b = bvhs.get(g);
  if (!b) {
    const p = g.getAttribute('position'), flat = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).toArray(flat, i * 3); // CAD meshes are quantized
    const copy = new THREE.BufferGeometry(); copy.setAttribute('position', new THREE.BufferAttribute(flat, 3));
    if (g.index) copy.setIndex(g.index.clone());
    bvhs.set(g, b = new MeshBVH(copy));
  }
  return b;
}

export interface Part { grip?: boolean; name: string; bvh: MeshBVH; to: THREE.Matrix4; inv: THREE.Matrix4; scale: number; box: THREE.Box3 }

const shapes = new WeakMap<THREE.BufferGeometry, [THREE.BufferGeometry | null, THREE.BufferGeometry | null]>();
/**
 * A mesh split into [rollers and wheels, everything else]: a connected piece that is round about the robot's z axis, 25 to
 * 130 mm across, is something the NOTE is squeezed by.
 */
function byShape(g: THREE.BufferGeometry, to: THREE.Matrix4): [THREE.BufferGeometry | null, THREE.BufferGeometry | null] {
  let out = shapes.get(g);
  if (out) return out;
  const pos = g.getAttribute('position'), ix = g.index, count = ix ? ix.count : pos.count, v = new THREE.Vector3();
  const points: THREE.Vector3[] = [], ids: number[] = [], seen = new Map<string, number>(), parent: number[] = [];
  const find = (i: number): number => parent[i] === i ? i : (parent[i] = find(parent[i]));
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(to);
    const key = `${Math.round(v.x * 2000)},${Math.round(v.y * 2000)},${Math.round(v.z * 2000)}`;
    let id = seen.get(key);
    if (id === undefined) { seen.set(key, id = points.length); points.push(v.clone()); parent.push(id); }
    ids.push(id);
    if (i % 3 === 2) for (const a of [ids[i - 1], ids[i - 2]]) parent[find(a)] = find(id);
  }
  const groups = new Map<number, number[]>();
  points.forEach((_, i) => { const r = find(i); let list = groups.get(r); if (!list) groups.set(r, list = []); list.push(i); });
  const round = new Set<number>();
  for (const [r, list] of groups) {
    const box = new THREE.Box3().setFromPoints(list.map((i) => points[i])), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    if (size.x < 0.025 || size.x > 0.13 || Math.abs(size.x - size.y) > 0.12 * size.x) continue;
    // A square tube seen end on is as wide as it is tall: a round part has nothing out in the corners.
    if (list.every((i) => Math.hypot(points[i].x - c.x, points[i].y - c.y) < size.x * 0.56)) round.add(r);
  }
  const inverse = to.clone().invert(), tris: [number[], number[]] = [[], []];
  for (let i = 0; i < count; i += 3) {
    const list = tris[round.has(find(ids[i])) ? 0 : 1];
    for (let k = 0; k < 3; k++) list.push(...v.copy(points[ids[i + k]]).applyMatrix4(inverse).toArray());
  }
  out = tris.map((t) => t.length ? new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(t, 3)) : null) as [THREE.BufferGeometry | null, THREE.BufferGeometry | null];
  shapes.set(g, out);
  return out;
}

/** Drawn parts a piece must not pass into, in the robot frame, as posed now. */
export function solids(robot: Robot, grips = false): Part[] {
  const out: Part[] = [], root = robot.visual, back = root.matrixWorld.clone().invert(), each = new THREE.Matrix4();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry.getAttribute('position')?.count) return;
    const names: string[] = [];
    let grip = false;
    for (let p: THREE.Object3D | null = m; p && p !== root; p = p.parent) {
      const u = p.userData;
      if (!p.visible || u.heldGamePiece || u.flowToken || /fuel-pile|\bnet\b|fabric/i.test(p.name)) return;
      if (u.spins || u.fuelDrivenSurface || /belt|rotor|spindexer|index-wheel|roller|wheel/i.test(p.name) && grips) grip = true;
      else if (/belt|rotor|spindexer|index-wheel/i.test(p.name)) grip = true;
      if (grip && !grips) return;
      if (p.name) names.push(p.name);
    }
    const material = m.material as THREE.Material;
    if (names.includes('contact-shadow') || material.visible === false || (material.transparent && material.opacity < 0.03)) return;
    const inst = (m as THREE.InstancedMesh).isInstancedMesh ? m as THREE.InstancedMesh : null;
    for (let n = 0; n < (inst ? inst.count : 1); n++) {
      const to = back.clone().multiply(m.matrixWorld);
      if (inst) { inst.getMatrixAt(n, each); to.multiply(each); }
      if (Math.abs(to.determinant()) < 1e-15) continue;
      const bvh = bvhOf(m.geometry), box = new THREE.Box3(); bvh.getBoundingBox(box);
      const e = to.elements, scale = Math.min(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      // CAD meshes merge every part of one colour: the rollers in them are told apart by their shape.
      if (grips && !grip && !inst && !(m.geometry as { parameters?: unknown }).parameters) {
        const [round, flat] = byShape(m.geometry, to);
        for (const [g, isGrip] of [[round, true], [flat, false]] as const) if (g) {
          const tree = bvhOf(g), bb = new THREE.Box3(); tree.getBoundingBox(bb);
          out.push({ grip: isGrip, name: names.slice(0, 3).join(' < '), bvh: tree, to, inv: to.clone().invert(), scale, box: bb.applyMatrix4(to) });
        }
        continue;
      }
      out.push({ grip, name: names.slice(0, 3).join(' < ') || `${m.geometry.type} ${(material as THREE.MeshStandardMaterial).color?.getHexString?.() ?? ''}`, bvh, to, inv: to.clone().invert(), scale, box: box.applyMatrix4(to) });
    }
  });
  return out;
}

/** A piece sample: the sphere(s) standing for the drawn piece at one point of a path. */
interface Ball { p: THREE.Vector3; path: PathKind; s: number; r: number; flank?: boolean }

const STEP = 0.01;
/** Share of the piece's radius that must stay clear: FUEL gives this much against a hood or a roller. */
export const CLEAR = 0.75;
const FLANK = 0.1;
const NOTE_R = 0.1524, NOTE_TUBE = 0.0254, UP = new THREE.Vector3(0, 1, 0);

/** Points every cm along a polyline. */
function walk(pts: THREE.Vector3[]): { p: THREE.Vector3; s: number; tangent: THREE.Vector3 }[] {
  const out: { p: THREE.Vector3; s: number; tangent: THREE.Vector3 }[] = [];
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const len = pts[i].distanceTo(pts[i - 1]), tangent = pts[i].clone().sub(pts[i - 1]).normalize();
    for (let k = 0, n = Math.max(1, Math.ceil(len / STEP)); k <= n; k++) out.push({ p: pts[i - 1].clone().lerp(pts[i], k / n), s: s + len * k / n, tangent });
    s += len;
  }
  return out;
}

/** The ring of a NOTE at `p`: flat as it rides, its axis turned as little from `normal` as the path allows. */
function ring(p: THREE.Vector3, normal: THREE.Vector3, path: PathKind, s: number): Ball[] {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, normal);
  return Array.from({ length: 24 }, (_, i) => {
    const off = new THREE.Vector3(Math.cos(i * Math.PI / 12) * NOTE_R, 0, Math.sin(i * Math.PI / 12) * NOTE_R).applyQuaternion(q);
    return { p: off.clone().add(p), path, s, r: NOTE_TUBE, flank: Math.abs(off.z) > FLANK };
  });
}

function hitsOf(parts: Part[], balls: Ball[], pose: string, found: Map<string, PathHit & { ss: Set<number> }>): void {
  const local = new THREE.Vector3(), hit = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
  for (const part of parts) for (const b of balls) {
    const limit = b.r * CLEAR;
    if (part.box.distanceToPoint(b.p) >= limit) continue;
    if (!part.bvh.closestPointToPoint(local.copy(b.p).applyMatrix4(part.inv), hit, 0, limit / part.scale)) continue;
    const d = hit.point.applyMatrix4(part.to).distanceTo(b.p);
    if (d >= limit) continue;
    const key = `${b.path} ${b.flank ? 'flank ' : ''}${part.grip ? 'grip ' : ''}${part.name}`, depth = b.r - d;
    let o = found.get(key);
    if (!o) found.set(key, o = { flank: b.flank, grip: part.grip, path: b.path, part: part.name, depth: 0, length: 0, at: [], pose, ss: new Set() });
    o.ss.add(Math.round(b.s / STEP));
    if (depth > o.depth) { o.depth = depth; o.at = b.p.toArray().map((v) => +v.toFixed(3)); o.pose = pose; }
  }
}

export interface PathPose { yaw: number; hood: number; intaking: boolean }
/** Intaking with the turret ahead, then firing at several turret yaws and hood angles. */
export const PATH_POSES: PathPose[] = [{ yaw: 0, hood: 0.9, intaking: true },
  ...[[0, 0.5], [0, 0.98], [1.57, 0.9], [3.14, 0.9], [-1.57, 0.9], [0, 1.43]].map(([yaw, hood]) => ({ yaw, hood, intaking: false }))];

export interface Posed { robot: Robot; hits: PathHit[]; paths: Record<string, number[][]>; dispose(): void }

/** `id`: a team robot, or `preset:<id>` for an archetype preset. */
export function checkRobot(year: '2024' | '2026', id: string, poses: PathPose[] = PATH_POSES): Posed {
  const season = SEASONS.find((s) => s.id.startsWith(year))!;
  const entry = id.startsWith('preset:') ? season.robotPresets!.find((t) => t.id === id.slice(7))! : season.teamRobots!.find((t) => t.id === id)!;
  const config = cloneConfig(entry.config);
  // Seeded from the start: the built pile (and so the `take`) is the same alone or in a full run.
  const random = Math.random;
  let built = 11; Math.random = () => (built = (built * 16807) % 2147483647) / 2147483647;
  const physics = new PhysicsWorld(RAPIER), robot = new Robot(physics, new THREE.Scene(), new FieldFrame(0, 0), season.normalizeRobotConfig?.(config) ?? config, 'blue', 0, 1, { x: 0, y: 0, yaw: 0 });
  robot.projectile = projectileOf(season.gamePiece);
  season.configureRobot?.(robot);
  const c = robot.config, note = year === '2024', radius = note ? NOTE_TUBE : season.gamePiece.radius;
  const found = new Map<string, PathHit & { ss: Set<number> }>(), paths: Record<string, number[][]> = {};
  // The season's stowed NOTE, as CrescendoRules mounts it.
  let seat: THREE.Object3D | null = null;
  if (note) {
    seat = new THREE.Object3D(); seat.rotation.x = Math.PI / 2;
    seat.position.set(0, c.bumperTop + 0.0508, 0);
    if (robot.modelHeldAnchor) seat.position.set(0, 0, 0);
    (robot.modelHeldAnchor ?? robot.visual).add(seat);
    robot.stowedPiece = { mesh: seat, axis: new THREE.Vector3(0, 0, 1) }; // the torus' own axis
  }
  const tokens: THREE.Object3D[] = [];
  robot.enablePieceFlow(() => { const o = new THREE.Object3D(); tokens.push(o); return o; }, !note);
  const flow = (robot as unknown as { flow: { clear(n: number): void; update(dt: number, held: number, interval: number): void } }).flow;
  const hasGround = c.intake.enabled && c.intake.ground !== false, side = hasGround ? groundSideSign(c) : stationSideSign(c);
  for (const pose of poses) {
    let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same jitter every run
    const tag = `${pose.intaking ? 'intake' : 'fire'} yaw ${pose.yaw} hood ${pose.hood}`;
    const held = Math.max(1, Math.round(c.hopperCapacity * 0.5));
    const hood = note ? THREE.MathUtils.clamp(pose.hood, c.launcher.minAngle, c.launcher.maxAngle) : pose.hood;
    robot.enabled = true; robot.held.length = 0; robot.held.push(...Array(held).fill(-1));
    robot.lastCommand = { ...robot.lastCommand, intake: pose.intaking, shoot: !pose.intaking };
    robot.turretYaw = c.launcher.turret ? pose.yaw : 0; robot.lastShotAngle = hood;
    (robot as unknown as { shooterPitch: number }).shooterPitch = hood;
    flow.clear(held);
    for (let i = 0; i < 80; i++) { robot.syncVisual(0.05); flow.clear(held); }
    robot.visual.updateMatrixWorld(true);
    const parts = solids(robot, note), balls: Ball[] = [], v = robot.visual;
    const add = (path: PathKind, pts: THREE.Vector3[]) => {
      paths[`${path} ${tag} ${Object.keys(paths).length}`] = pts.map((p) => p.toArray().map((x) => +x.toFixed(3)));
      let normal = UP.clone();
      for (const q of walk(pts)) {
        if (!note) { balls.push({ p: q.p, path, s: q.s, r: radius }); continue; }
        const n = normal.clone().addScaledVector(q.tangent, -normal.dot(q.tangent));
        if (n.lengthSq() > 0.05) normal = n.normalize();
        balls.push(...ring(q.p, normal, path, q.s));
      }
    };
    // Intake: run the drawn flow itself from pieces lying across the mouth.
    if (pose.intaking && c.intake.enabled) for (const across of [-0.3, 0, 0.3]) {
      const L = robot.footprint.length, lat = across * c.intake.width, yaw = hasGround ? c.intake.groundYaw : undefined;
      const edge = yaw === undefined ? L / 2 : (Math.abs(Math.cos(yaw)) * L + Math.abs(Math.sin(yaw)) * robot.footprint.width) / 2;
      const from = new THREE.Vector3(yaw === undefined ? side * (edge + 0.12) : (edge + 0.12) * Math.cos(yaw) + lat * Math.sin(yaw), hasGround ? (note ? 0.0254 : radius) : c.height + 0.25, yaw === undefined ? lat : -(edge + 0.12) * Math.sin(yaw) + lat * Math.cos(yaw));
      flow.clear(held - 1); v.updateMatrixWorld(true);
      robot.noteCapture(v.localToWorld(from.clone()));
      const trail: THREE.Vector3[] = [], normals: THREE.Vector3[] = [];
      for (let i = 0; i < 400; i++) {
        flow.update(1 / 400, held, 1);
        const token = tokens.find((t) => t.visible);
        if (!token) break;
        if (!trail.length || trail[trail.length - 1].distanceTo(token.position) > STEP / 2) { trail.push(token.position.clone()); normals.push(UP.clone().applyQuaternion(token.quaternion)); }
      }
      if (trail.length < 2) continue;
      paths[`intake ${tag} ${across}`] = trail.map((p) => p.toArray().map((x) => +x.toFixed(3)));
      let s = 0;
      trail.forEach((p, i) => { if (i) s += p.distanceTo(trail[i - 1]); if (note) balls.push(...ring(p, normals[i], 'intake', s)); else balls.push({ p, path: 'intake', s, r: radius }); });
    }
    if (!pose.intaking && c.launcher.enabled) {
      const offsets = launcherExitOffsets(c);
      if (c.hopperCapacity > 1 && !note) offsets.forEach((o, lane) => {
        const feed = robot.feedPath(lane), ex = robot.launcherExit(o), end = new THREE.Vector3(ex.forward, ex.up, -ex.side);
        // The indexer takes the pile's nearest ball and runs it to the lane, round whatever is between.
        let best: THREE.Vector3 | null = null;
        v.traverse((m) => {
          const bin = m as THREE.InstancedMesh;
          if (!bin.isInstancedMesh || !bin.userData.fuelSurface) return;
          const surface = bin.userData.fuelSurface(), to = v.matrixWorld.clone().invert().multiply(bin.matrixWorld);
          for (let i = 0; i < surface.count; i++) { const p = new THREE.Vector3().fromArray(surface.positions, i * 3).applyMatrix4(to); if (!best || p.distanceTo(feed[0]) < best.distanceTo(feed[0])) best = p; }
        });
        if (best) add('take', approachRoute(v, best, feed[0], radius * CLEAR));
        add('feed', feed);
        add('exit', [feed[feed.length - 1], end]);
      });
      // A NOTE: the drawn feed stroke, exactly as the season poses it (stroke 0 = held in its seat).
      if (note) {
        let s = 0, last: THREE.Vector3 | null = null;
        const trail: number[][] = [];
        for (let i = 0; i <= 60; i++) {
          const at = robot.feedPose(i / 60);
          if (!at) break;
          if (last) s += at.position.distanceTo(last);
          last = at.position;
          trail.push(at.position.toArray().map((x) => +x.toFixed(3)));
          balls.push(...ring(at.position, at.normal, 'feed', s));
        }
        paths[`feed ${tag}`] = trail;
      }
    }
    hitsOf(parts, balls, tag, found);
  }
  Math.random = random;
  const hits = [...found.values()].map(({ ss, ...h }) => ({ ...h, depth: +h.depth.toFixed(3), length: ss.size * STEP })).sort((a, b) => b.depth * b.length - a.depth * a.length);
  return { robot, hits, paths, dispose: () => physics.free() };
}

/**
 * A real-body hopper (the driver's own robot) emptying itself: every held FUEL against the drawn parts, each sim frame.
 * `pile`: resting in the hopper. `take`: the feeder has it and is still pulling it into its lane. `feed`: on the lane.
 */
export function liveHits(sim: HeadlessSim, loaded: number, seconds = 8) {
  const r = sim.robot, bay = r.bay!, found = new Map<string, PathHit & { ss: Set<number> }>(), radius = sim.pool.spec.radius;
  const inner = bay as unknown as { staging: Set<number>; lines: ({ i: number; off: THREE.Vector3 }[] | undefined)[] };
  let n = 0;
  for (let step = 0; step < seconds * 90 && r.held.length; step++) {
    sim.step({ ...IDLE_COMMAND, shoot: true }); r.syncVisual(1 / 90);
    if (step % 2) continue;
    r.visual.updateMatrixWorld(true);
    const parts = solids(r), lane: Ball[] = [], pile: Ball[] = [];
    const pulled = new Set(inner.lines.flatMap((l) => l?.filter((b) => b.off.length() > 0.02).map((b) => b.i) ?? []));
    for (const i of r.held) {
      if (!sim.pool.bodies[i].isEnabled()) continue;
      const p = bay.localOf(i), run = inner.staging.has(i);
      if (p) (run ? lane : pile).push({ p: p.clone(), path: !run ? 'pile' : pulled.has(i) ? 'take' : 'feed', s: n++ * STEP, r: radius });
    }
    hitsOf(parts, lane, 'lane', found);
    // Resting FUEL is only checked now and then: it hardly moves.
    if (step % 30 === 0) hitsOf(parts, pile, 'pile', found);
  }
  const hits = [...found.values()].map(({ ss, ...h }) => ({ ...h, depth: +h.depth.toFixed(3), length: ss.size })).sort((a, b) => b.depth * b.length - a.depth * a.length);
  return { hits, fired: loaded - r.held.length, loaded };
}
export function poseRobot(year: '2024' | '2026', id: string, pose: PathPose) {
  const r = checkRobot(year, id, [pose]);
  r.robot.visual.updateMatrixWorld(true);
  return r;
}
