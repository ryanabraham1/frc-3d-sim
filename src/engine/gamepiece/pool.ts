import { bodyState, restoreBody, roundVec, captureFields, restoreFields } from '../net/recovery';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { collisionGroups, Group, GROUPS, PhysicsWorld } from '../physics/world';
import { FieldFrame } from '../coords';

export interface GamePieceSpec {
  /**
   * sphere (default) · tube (pipe along its length) · ring (a flat torus such as a 2024 NOTE: `radius` = outer
   * radius, `innerRadius` = hole radius, `length` = thickness; it rests flat and its collider is a flat disc).
   */
  shape?: 'sphere' | 'tube' | 'ring';
  length?: number;
  innerRadius?: number;
  /** Ring only: number of equidistant white tape bands (e.g. 3 for a 2024 HIGH NOTE). */
  stripes?: number;
  /**
   * Tube only: a real hollow collider (a ring of staves around the bore) so a pipe can pass through it — e.g. a 2025
   * CORAL sliding onto a BRANCH. `colliderInnerRadius` sets the bore (default `innerRadius`).
   */
  hollow?: boolean;
  colliderInnerRadius?: number;
  /** Additional piece types use stable index ranges in the same synchronized pool. */
  variants?: { start: number; spec: Omit<GamePieceSpec, 'variants'> }[];
  name: string;
  /** Visual radius (m). */
  radius: number;
  /** Collider radius as a fraction of visual radius (<1 models squishy foam, allows tight staging). */
  colliderScale?: number;
  /**
   * Soft foam that a robot's chassis crushes flat and squeezes out rather than riding up on (2026 FUEL). The season's
   * rules squash it on the host; a multiplayer client hands such a piece under its predicted chassis back to the host.
   */
  crushedUnderRobots?: boolean;
  mass: number;
  restitution: number;
  friction: number;
  /** Linear damping while airborne (keep low so ballistic aim math stays accurate). */
  airDamping?: number;
  /**
   * Aerodynamic drag coefficient on the frontal area (a sphere at shot speeds ≈ 0.47). Set it and an airborne piece
   * feels real quadratic air drag, ½ρ·Cd·A·v², on top of `airDamping`: a fast shot loses speed much faster than a lob,
   * and a big light ball (ALGAE) slows far more than a small dense one. Robots aim with the same model.
   */
  dragCoefficient?: number;
  /** Linear damping while touching the floor: the speed-dependent part of carpet drag (pile brushing the piece). */
  groundDamping?: number;
  /**
   * Rolling resistance coefficient on carpet (Crr): a rolling piece on the floor loses Crr·g of speed per second
   * whatever its speed, so a hard-hit ball rolls far (distance grows with v²) and then stops crisply instead of
   * creeping. Foam and soft balls deform on the pile and lose a lot; a firm inflated ball much less.
   */
  rollingResistance?: number;
  angularDamping?: number;
  color: THREE.ColorRepresentation;
  count: number;
}

/**
 * field    – simulated rigid body on the field
 * held     – inside a robot (body disabled, hidden)
 * reserve  – out of play: human player stock, inside a goal being processed, etc.
 */
export type PieceState = 'field' | 'held' | 'reserve';

/** Hand-back glide (multiplayer clients): speed (m/s), shortest and longest glide (s), and the gap beyond which a piece just moves (m). */
const HAND_BACK_SPEED = 1.5;
const HAND_BACK_MIN_S = 0.2;
const HAND_BACK_MAX_S = 0.8;
const HAND_BACK_MAX = 4;
/** Flat staves around the bore of a hollow tube's collider. */
const STAVES = 10;
/** Farther than any piece moves in one physics step (m): 45 m/s at 90 Hz. */
const ROUGH_SLACK = 0.5;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Sea-level air density (kg/m³) at ≈ 20 °C. */
export const AIR_DENSITY = 1.204;

/**
 * Quadratic drag factor k (1/m) of a piece: its drag deceleration is k·v². 0 when the spec sets no `dragCoefficient`.
 */
export function quadraticDrag(s: Omit<GamePieceSpec, 'variants'>): number {
  if (!s.dragCoefficient) return 0;
  return (AIR_DENSITY * s.dragCoefficient * Math.PI * s.radius * s.radius) / (2 * s.mass);
}

/**
 * Air drag acts only above this speed (m/s). The shot solver applies drag at every speed: below this it is under 2 % of g,
 * so the two agree to millimetres while the solver's speed search stays smooth.
 */
export const DRAG_MIN_SPEED = 3;

/**
 * Launch velocity (world frame) that carries a piece from `from` to `to` in `flight` seconds through the real air: the
 * vacuum answer, corrected until the same integration as a physics step (quadratic drag, gravity, air damping) arrives.
 * For throws that aren't aimed by a robot's shot solver, such as a human player's.
 */
export function throwVelocity(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, flight: number,
  s: Omit<GamePieceSpec, 'variants'>, dt: number, gravity = 9.81): THREE.Vector3 {
  const v0 = new THREE.Vector3((to.x - from.x) / flight, (to.y - from.y + 0.5 * gravity * flight * flight) / flight, (to.z - from.z) / flight);
  const k = quadraticDrag(s), lin = 1 / (1 + dt * (s.airDamping ?? 0.02)), steps = Math.round(flight / dt);
  const v = { x: 0, y: 0, z: 0 };
  for (let iter = 0; iter < 8; iter++) {
    let px = from.x, py = from.y, pz = from.z;
    v.x = v0.x; v.y = v0.y; v.z = v0.z;
    for (let n = 0; n < steps; n++) {
      if (k > 0 && v.x * v.x + v.y * v.y + v.z * v.z > DRAG_MIN_SPEED * DRAG_MIN_SPEED) applyQuadraticDrag(v, k, dt);
      v.y -= gravity * dt;
      v.x *= lin; v.y *= lin; v.z *= lin;
      px += v.x * dt; py += v.y * dt; pz += v.z * dt;
    }
    const ex = to.x - px, ey = to.y - py, ez = to.z - pz;
    if (ex * ex + ey * ey + ez * ez < 1e-6) break;
    v0.x += ex / flight; v0.y += ey / flight; v0.z += ez / flight;
  }
  return v0;
}

/** The flight model a robot's shot solver mirrors for this game piece (`robot.projectile`). */
export function projectileOf(s: GamePieceSpec): { radius: number; airDamping: number; drag: number } {
  return { radius: s.radius, airDamping: s.airDamping ?? 0.02, drag: quadraticDrag(s) };
}

/**
 * One step of quadratic air drag on a velocity, in place: v ← v / (1 + k·|v|·dt). Implicit in the speed, so it never
 * reverses the motion however large the step; the shot solver applies exactly this before gravity.
 */
export function applyQuadraticDrag(v: { x: number; y: number; z: number }, k: number, dt: number): void {
  const f = 1 / (1 + k * Math.hypot(v.x, v.y, v.z) * dt);
  v.x *= f; v.y *= f; v.z *= f;
}

function ringHalfHeight(s: Omit<GamePieceSpec, 'variants'>): number {
  return (s.length ?? s.radius * 0.28) / 2;
}

function restHeightOf(s: Omit<GamePieceSpec, 'variants'>): number {
  return s.shape === 'ring' ? ringHalfHeight(s) : s.radius;
}

/** Flat torus (hole axis = world up). Striped variants get white tape bands via vertex colors. */
function ringGeometry(s: Omit<GamePieceSpec, 'variants'>): THREE.BufferGeometry {
  const inner = s.innerRadius ?? s.radius * 0.7;
  const tube = (s.radius - inner) / 2;
  const geo = new THREE.TorusGeometry(inner + tube, tube, 10, 32).rotateX(Math.PI / 2);
  // Squash the round cross-section to the piece's thickness.
  geo.scale(1, ringHalfHeight(s) / tube, 1);
  const stripes = s.stripes ?? 0;
  if (stripes > 0) {
    const base = new THREE.Color(s.color);
    const white = new THREE.Color(0xffffff);
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const a = Math.atan2(pos.getZ(k), pos.getX(k));
      const band = Math.abs(((a / (2 * Math.PI)) * stripes) % 1);
      const c = band < 0.12 ? white : base;
      colors.set([c.r, c.g, c.b], k * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return geo;
}

interface ParkedPose { t: Vec; q: { x: number; y: number; z: number; w: number }; v: Vec; w: Vec; damping: number }
interface Vec { x: number; y: number; z: number }
/** Real bodies' stand-ins that have not been needed yet. */
const parked = new WeakSet<object>();

/**
 * Stand-in for the body of a piece that has not been in play yet. Rapier spends time on every body and collider of the
 * world in every step, switched off or not (500 unused FUEL cost more than the rest of a one-robot step), so the real one
 * is made (`build`) the first time a piece is switched on or anything else is asked of it. Until then this holds its pose.
 */
function parkedBody(t: Vec, damping: number, build: (at: ParkedPose) => RAPIER.RigidBody): RAPIER.RigidBody {
  const at: ParkedPose = { t, q: { x: 0, y: 0, z: 0, w: 1 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 }, damping };
  let real: RAPIER.RigidBody | null = null;
  const make = () => { if (!real) { parked.delete(body); real = build(at); } return real; };
  const idle = {
    translation: () => ({ ...at.t }), rotation: () => ({ ...at.q }), linvel: () => ({ ...at.v }), angvel: () => ({ ...at.w }),
    setTranslation: (p: Vec) => { at.t = { x: p.x, y: p.y, z: p.z }; },
    setRotation: (q: ParkedPose['q']) => { at.q = { x: q.x, y: q.y, z: q.z, w: q.w }; },
    setLinvel: (v: Vec) => { at.v = { x: v.x, y: v.y, z: v.z }; },
    setAngvel: (w: Vec) => { at.w = { x: w.x, y: w.y, z: w.z }; },
    setLinearDamping: (d: number) => { at.damping = d; },
    isEnabled: () => false, isSleeping: () => false,
    setEnabled: (on: boolean) => { if (on) make().setEnabled(true); },
  };
  const body = new Proxy(idle, {
    get(target, name) {
      if (!real && name in target) return target[name as keyof typeof idle];
      const value = Reflect.get(make(), name) as unknown;
      return typeof value === 'function' ? value.bind(real) : value;
    },
  }) as unknown as RAPIER.RigidBody;
  parked.add(body);
  return body;
}

/** Fixed-size pool of game pieces (spheres, tubes or rings), one InstancedMesh per piece type. */
export class GamePiecePool {
  readonly bodies: RAPIER.RigidBody[] = [];
  /** Per owner robot: hopper that keeps held pieces as real physics bodies (see robot/stowBay.ts). */
  readonly bays = new Map<number, { accept(i: number): void; forget(i: number): void }>();
  /** Held pieces that are real bodies inside a hopper (drawn from their body, like field pieces). */
  private readonly stowed: boolean[] = [];
  readonly state: PieceState[] = [];
  /** Robot id holding the piece, or -1. */
  readonly owner: number[] = [];
  /** Free-form tag set by season rules (e.g. which hub is processing it). */
  readonly tag: (string | null)[] = [];
  private readonly airborne: boolean[] = [];
  /** Pieces whose state/owner/tag changed since the last `takeChanges()` (multiplayer host). */
  private readonly changed = new Set<number>();
  /** Per piece: 1 = instance matrix shows its current field pose, 2 = shows it hidden, 0 = stale. */
  private shown = new Uint8Array(0);
  /** Held pieces another visual draws for now (a robot's indexer animation): their own instance stays hidden. */
  readonly drawnElsewhere = new Set<number>();
  /** Just-launched pieces the shooting robot still draws for a few frames, from its indexer out to the real body (see PieceFlow). */
  readonly leaving = new Set<number>();
  /** Multiplayer client: poses come from snapshots, so only pieces touched since the last draw are redrawn. */
  private replica = false;
  /** Multiplayer client: replica pieces simulated locally near the predicted robot (see net/localPieces.ts). */
  private localSim = new Uint8Array(0);
  /** Host render poses are separate from speculative collision bodies on multiplayer clients. */
  private replicaPose = new Float32Array(0);
  /**
   * Multiplayer client: pieces gliding from where the local simulation left them to the host's pose (see releaseLocal).
   * `handFrom` is the pose at release; `handHold` the time left before the glide starts, `handT`/`handDur` its progress (s).
   */
  private handing = new Uint8Array(0);
  private handFrom = new Float32Array(0);
  private handHold = new Float32Array(0);
  private handT = new Float32Array(0);
  private handDur = new Float32Array(0);
  private readonly handList: number[] = [];
  /** Hand-back glides started, and how far they had to go in total (m): how much the local simulation disagreed with the host. */
  handBacks = 0;
  handBackMeters = 0;
  readonly mesh: THREE.InstancedMesh;
  readonly radius: number;
  readonly colliderRadius: number;
  readonly meshes: THREE.InstancedMesh[] = [];
  private readonly specs: GamePieceSpec[] = [];
  /** Quadratic air-drag factor of each piece (see quadraticDrag). */
  private readonly dragK: number[] = [];
  private readonly meshIndex: number[] = [];
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpP = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly prevP = new THREE.Vector3();
  private readonly prevQ = new THREE.Quaternion();
  /** Pose of each moving piece before the latest physics step (x y z qx qy qz qw), for render interpolation. */
  private prevPose = new Float32Array(0);
  private prevOk = new Uint8Array(0);

  constructor(
    readonly physics: PhysicsWorld,
    scene: THREE.Scene,
    readonly frame: FieldFrame,
    readonly spec: GamePieceSpec,
  ) {
    this.radius = spec.radius;
    this.colliderRadius = spec.radius * (spec.colliderScale ?? 1);
    const types = [{ start: 0, spec }, ...(spec.variants ?? [])];
    for (const t of types) {
      const s = t.spec;
      const half = (s.length ?? s.radius * 2) / 2;
      const inner = s.innerRadius ?? s.radius * 0.8;
      const geo = s.shape === 'tube'
        ? new THREE.LatheGeometry([new THREE.Vector2(inner, -half), new THREE.Vector2(s.radius, -half), new THREE.Vector2(s.radius, half), new THREE.Vector2(inner, half), new THREE.Vector2(inner, -half)], 16).rotateZ(Math.PI / 2)
        : s.shape === 'ring'
          ? ringGeometry(s)
          : new THREE.SphereGeometry(s.radius, 14, 10);
      const striped = s.shape === 'ring' && (s.stripes ?? 0) > 0;
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: striped ? 0xffffff : s.color, vertexColors: striped, roughness: 0.65, side: THREE.DoubleSide }), spec.count);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      for (let i = 0; i < spec.count; i++) mesh.setMatrixAt(i, HIDDEN);
      this.meshes.push(mesh);
      scene.add(mesh);
    }
    this.mesh = this.meshes[0];
    this.shown = new Uint8Array(spec.count);
    this.localSim = new Uint8Array(spec.count);
    this.replicaPose = new Float32Array(spec.count * 7);
    for (let i = 0; i < spec.count; i++) this.replicaPose[i * 7 + 6] = 1;
    this.handing = new Uint8Array(spec.count);
    this.handFrom = new Float32Array(spec.count * 7);
    this.handHold = new Float32Array(spec.count);
    this.handT = new Float32Array(spec.count);
    this.handDur = new Float32Array(spec.count);
    this.prevPose = new Float32Array(spec.count * 7);
    this.prevOk = new Uint8Array(spec.count);

    for (let i = 0; i < spec.count; i++) {
      const type = types.reduce((last, t, k) => i >= t.start ? k : last, 0);
      const piece = types[type].spec;
      this.specs.push(piece);
      this.dragK.push(quadraticDrag(piece));
      this.meshIndex.push(type);
      this.bodies.push(this.buildBody(i, { t: { x: 0, y: -10 - i * 0.2, z: 0 }, q: { x: 0, y: 0, z: 0, w: 1 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 }, damping: piece.groundDamping ?? 0.5 }));
      this.state.push('reserve');
      this.stowed.push(false);
      this.owner.push(-1);
      this.tag.push(null);
      this.airborne.push(false);
      this.mesh.setMatrixAt(i, HIDDEN);
    }
  }

  private parkedUnused = false;
  /**
   * Swap the bodies nothing has used yet for stand-ins (see parkedBody), once the field and robots are in place. They are
   * made first and removed only then, last piece first, so each one that comes into play gets a slot of the physics world
   * ahead of the field's: Rapier orders a contact by its colliders' slots, and pieces made after the field bounced
   * differently (2025 robots missed half the CORAL dropped off-centre into their funnels).
   */
  private parkUnused(): void {
    this.parkedUnused = true;
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (this.state[i] !== 'reserve' || b.isEnabled()) continue;
      const damping = b.linearDamping(), t = b.translation();
      this.physics.world.removeRigidBody(b);
      this.bodies[i] = parkedBody({ x: t.x, y: t.y, z: t.z }, damping, (at) => this.bodies[i] = this.buildBody(i, at));
    }
  }

  /** The real physics body of piece i, taking over from its stand-in (see parkedBody). */
  private buildBody(i: number, at: ParkedPose): RAPIER.RigidBody {
    const R = this.physics.R, piece = this.specs[i];
    const body = this.physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(at.t.x, at.t.y, at.t.z)
        .setRotation(at.q)
        .setLinvel(at.v.x, at.v.y, at.v.z)
        .setAngvel(at.w)
        .setLinearDamping(at.damping)
        .setAngularDamping(piece.angularDamping ?? 0.6)
        .setCcdEnabled(true)
        .setCanSleep(true)
        .setEnabled(false),
    );
    if (piece.shape === 'tube' && piece.hollow) {
      // Staves around the tube axis (body-local +X): a polygonal bore a pipe can pass through.
      const n = STAVES;
      const half = (piece.length ?? piece.radius * 2) / 2;
      const rIn = piece.colliderInnerRadius ?? piece.innerRadius ?? piece.radius * 0.8;
      const wall = Math.max(piece.radius - rIn, 0.004);
      const rMid = rIn + wall / 2;
      const chord = 2 * piece.radius * Math.tan(Math.PI / n);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);
        const stave = R.ColliderDesc.cuboid(half, wall / 2, chord / 2)
          .setTranslation(0, rMid * Math.cos(a), rMid * Math.sin(a))
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setMass(piece.mass / n)
          .setRestitution(piece.restitution)
          .setFriction(piece.friction)
          .setCollisionGroups(GROUPS.piece);
        this.physics.world.createCollider(stave, body);
      }
      return body;
    }
    const col = (piece.shape === 'tube'
      ? R.ColliderDesc.cylinder((piece.length ?? piece.radius * 2) / 2, piece.radius).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })
      : piece.shape === 'ring'
        // Flat disc (world y = up); rounded edge so rings slide over each other instead of snagging.
        ? R.ColliderDesc.roundCylinder(ringHalfHeight(piece) * 0.5, piece.radius * (piece.colliderScale ?? 1) - ringHalfHeight(piece) * 0.5, ringHalfHeight(piece) * 0.5)
        : R.ColliderDesc.ball(piece.radius * (piece.colliderScale ?? 1)))
      .setMass(piece.mass)
      .setRestitution(piece.restitution)
      .setFriction(piece.friction)
      .setCollisionGroups(GROUPS.piece);
    this.physics.world.createCollider(col, body);
    return body;
  }

  get count(): number {
    return this.bodies.length;
  }

  specAt(i: number): GamePieceSpec { return this.specs[i]; }
  radiusAt(i: number): number { return this.specs[i].radius; }
  /** Height of a resting piece's center above the carpet (a ring lies flat). */
  restHeight(i: number): number { return restHeightOf(this.specs[i]); }
  /** Vertical half-extent of the collider (= radius for spheres, half the thickness for rings). */
  get colliderHalfHeight(): number { return this.spec.shape === 'ring' ? ringHalfHeight(this.spec) : this.colliderRadius; }

  /** Put piece i on the field at a WORLD position with optional WORLD velocity. */
  placeWorld(i: number, pos: THREE.Vector3, vel?: THREE.Vector3, rot?: { x: number; y: number; z: number; w: number }): void {
    this.leaveBay(i);
    this.rough[i * 2] = NaN;
    if (this.ghost.delete(i)) this.setIgnoreRobots(i, false);
    const b = this.bodies[i];
    b.setEnabled(true);
    b.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
    b.setRotation(rot ? { x: rot.x, y: rot.y, z: rot.z, w: rot.w } : { x: 0, y: 0, z: 0, w: 1 }, true);
    b.setLinvel(vel ? { x: vel.x, y: vel.y, z: vel.z } : { x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.state[i] = 'field';
    this.owner[i] = -1;
    this.tag[i] = null;
    this.shown[i] = 0;
    this.changed.add(i);
  }

  /** Relabel a piece without moving it (e.g. an ALGAE resting in a NET it already scored in). Placing it again clears this. */
  setTag(i: number, tag: string | null): void {
    if (this.tag[i] === tag) return;
    this.tag[i] = tag;
    this.changed.add(i);
  }

  /** Put piece i on the field at a FIELD position (x, y, z-up), resting on the carpet if z omitted. */
  placeField(i: number, x: number, y: number, z?: number): void {
    this.placeWorld(i, this.frame.toWorld(x, y, z ?? this.restHeight(i) + 0.001, this.tmpP));
  }

  /**
   * Let piece i pass through robots (true) or collide with them again (false) — for a piece released from inside
   * a robot's mechanism (it starts overlapping that robot's collision box).
   */
  setIgnoreRobots(i: number, ignore: boolean): void {
    const b = this.bodies[i];
    const groups = ignore ? collisionGroups(Group.PIECE, Group.FIELD | Group.PIECE | Group.PIECE_ONLY) : GROUPS.piece;
    for (let k = 0; k < b.numColliders(); k++) b.collider(k).setCollisionGroups(groups);
  }

  private readonly ghost = new Map<number, { t: number; clear: () => boolean }>();
  /**
   * A piece just thrown out of a robot's shooter starts inside that robot's collision box: let it pass through robots
   * until `clear()` says it has left the chassis (or `seconds` run out), then collide normally.
   */
  releaseGhost(i: number, clear: () => boolean, seconds = 0.3): void {
    this.setIgnoreRobots(i, true);
    this.ghost.set(i, { t: seconds, clear });
  }

  /** Forget a piece's hopper: it is a normal collidable field piece again (position and velocity untouched). */
  private leaveBay(i: number): void {
    const owner = this.owner[i];
    if (owner >= 0) this.bays.get(owner)?.forget(i);
    if (!this.stowed[i]) return;
    this.stowed[i] = false;
    this.rough[i * 2] = NaN;
    this.setGroups(i, GROUPS.piece);
    this.setColliderRadius(i, this.colliderRadius);
    this.setColliderMass(i, this.specs[i].mass);
    this.airborne[i] = false;
    this.bodies[i].setLinearDamping(this.specs[i].groundDamping ?? 0.5);
  }

  /** Held balls are a touch smaller than field balls (foam and net compress them): 40+ real-size FUEL fit a hopper rated for them. */
  static readonly STOWED_SCALE = 0.93;
  /**
   * Held balls weigh a tenth of a field ball to the chassis: a full hopper of real-mass balls sits high on the robot and
   * its sloshing would tip it over when it hits a pile or a wall. The rest of their weight rides on the chassis as a
   * rigid load (`Robot.payloadMass`).
   */
  static readonly STOWED_MASS = 0.1;
  private setColliderMass(i: number, mass: number): void {
    const shape = this.specs[i].shape;
    if (shape === 'tube' || shape === 'ring') return;
    this.bodies[i].collider(0).setMass(mass);
  }

  private setColliderRadius(i: number, radius: number): void {
    const shape = this.specs[i].shape;
    if (shape === 'tube' || shape === 'ring') return;
    this.bodies[i].collider(0).setRadius(radius);
  }

  /**
   * Squeeze a foam piece (a mechanism compressing it, e.g. a HUB's counter wheels): its collider shrinks to `scale` of
   * its normal radius while it is drawn full size. `scale` 1 restores it.
   */
  squeeze(i: number, scale: number): void {
    this.setColliderRadius(i, this.colliderRadius * scale);
  }

  private setGroups(i: number, groups: number): void {
    const b = this.bodies[i];
    for (let k = 0; k < b.numColliders(); k++) b.collider(k).setCollisionGroups(groups);
  }

  /** Keep a held piece's body live inside a hopper with these collision groups (GROUPS.feeding / GROUPS.stowed). */
  setStowed(i: number, groups: number, scale = GamePiecePool.STOWED_SCALE): void {
    const b = this.bodies[i];
    if (!this.stowed[i]) {
      this.stowed[i] = true;
      // No world-frame damping: it would brake a carried ball against the chassis' own motion (StowBay damps the motion
      // relative to the robot instead).
      b.setLinearDamping(0);
      this.setColliderRadius(i, this.colliderRadius * scale);
      this.setColliderMass(i, this.specs[i].mass * GamePiecePool.STOWED_MASS);
    }
    b.setEnabled(true);
    this.setGroups(i, groups);
    b.wakeUp();
    this.shown[i] = 0;
  }

  isStowed(i: number): boolean { return this.stowed[i]; }

  /** A piece that rolled out of a hopper becomes an ordinary field piece, exactly where it is and moving as it was. */
  releaseToField(i: number): void {
    this.leaveBay(i);
    this.state[i] = 'field';
    this.owner[i] = -1;
    this.tag[i] = null;
    this.shown[i] = 0;
    this.changed.add(i);
  }

  /** A held piece leaves its robot's physics hopper but stays held: back to a plain (disabled) held body. */
  parkHeld(i: number): void {
    this.leaveBay(i);
    this.bodies[i].setLinvel({ x: 0, y: 0, z: 0 }, false);
    this.bodies[i].setEnabled(false);
    this.shown[i] = 0;
  }

  hold(i: number, ownerId: number): void {
    const bay = this.bays.get(ownerId);
    if (bay) {
      this.state[i] = 'held';
      this.owner[i] = ownerId;
      this.shown[i] = 0;
      this.changed.add(i);
      bay.accept(i);
      return;
    }
    this.bodies[i].setEnabled(false);
    this.state[i] = 'held';
    this.owner[i] = ownerId;
    this.changed.add(i);
  }

  reserve(i: number, tag: string | null = null): void {
    this.leaveBay(i);
    this.bodies[i].setEnabled(false);
    this.state[i] = 'reserve';
    this.owner[i] = -1;
    this.tag[i] = tag;
    this.changed.add(i);
  }

  recoveryState() {
    return { fields: captureFields(this, ['state', 'owner', 'tag', 'airborne']), bodies: this.bodies.map((b, i) => parked.has(b)
      ? { p: roundVec(b.translation()), q: roundVec(b.rotation()), v: roundVec(b.linvel()), w: roundVec(b.angvel()), type: this.physics.R.RigidBodyType.Dynamic, enabled: false, sleeping: false,
        colliders: Array.from({ length: this.specs[i].shape === 'tube' && this.specs[i].hollow ? STAVES : 1 }, () => ({ groups: GROUPS.piece, sensor: false })) } satisfies ReturnType<typeof bodyState>
      : bodyState(b)) };
  }
  restoreRecovery(state: ReturnType<GamePiecePool['recoveryState']>): void {
    this.replica = false;
    restoreFields(this, ['state', 'owner', 'tag', 'airborne'], state.fields);
    state.bodies.forEach((body, i) => {
      this.stowed[i] = false;
      const b = this.bodies[i];
      if (parked.has(b) && !body.enabled) { b.setTranslation(body.p, false); b.setRotation(body.q, false); b.setLinvel(body.v, false); b.setAngvel(body.w, false); }
      else restoreBody(b, body);
      this.rough[i * 2] = NaN;
      // Held bodies from a previous host's real hopper become logical inventory on the new host.
      if (this.state[i] !== 'field') this.bodies[i].setEnabled(false);
      this.shown[i] = 0; this.prevOk[i] = 0; this.changed.add(i);
    });
  }

  /** Indices changed since the last call (and clears the set). */
  takeChanges(): number[] {
    const out = [...this.changed];
    this.changed.clear();
    return out;
  }

  /**
   * Replica (multiplayer client) bookkeeping. Nearby collision proxies may step physics;
   * all visible positions come from snapshots.
   */
  applyReplicaState(i: number, state: PieceState, owner: number, tag: string | null): void {
    this.replica = true;
    if (state !== this.state[i]) {
      this.shown[i] = 0;
      // Captured, scored or back in play somewhere else: nothing to glide from.
      this.handing[i] = 0;
    }
    if (state !== 'field') this.releaseLocal(i, 0, false);
    this.state[i] = state;
    this.owner[i] = owner;
    this.tag[i] = tag;
  }

  setReplicaPosition(i: number, x: number, y: number, z: number): void {
    const k = i * 7;
    this.replicaPose[k] = x; this.replicaPose[k + 1] = y; this.replicaPose[k + 2] = z;
    if (!this.localSim[i]) this.bodies[i].setTranslation({ x, y, z }, false);
    this.shown[i] = 0;
  }

  setReplicaRotation(i: number, x: number, y: number, z: number, w: number): void {
    const k = i * 7;
    this.replicaPose[k + 3] = x; this.replicaPose[k + 4] = y; this.replicaPose[k + 5] = z; this.replicaPose[k + 6] = w;
    if (!this.localSim[i]) this.bodies[i].setRotation({ x, y, z, w }, false);
    this.shown[i] = 0;
  }

  /**
   * Multiplayer client: simulate replica piece i locally from this pose and velocity (it collides with the predicted
   * robot and other local pieces) until `releaseLocal`. It is drawn where this simulation has it, so a ball the
   * driver's robot pushes moves with the robot instead of a round trip later.
   */
  adoptLocal(i: number, pos: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }): void {
    const b = this.bodies[i];
    this.localSim[i] = 1;
    this.handing[i] = 0;
    this.prevOk[i] = 0;
    this.shown[i] = 0;
    this.airborne[i] = false;
    b.setLinearDamping(this.specs[i].groundDamping ?? 0.5);
    b.setTranslation(pos, false);
    b.setLinvel(vel, false);
    b.setAngvel({ x: 0, y: 0, z: 0 }, false);
    b.setEnabled(true);
    b.wakeUp();
  }

  /** Where a replica piece is drawn right now: its local simulation, a hand-back glide, or the host's pose. */
  drawnPosition(i: number): { x: number; y: number; z: number } {
    if (this.localSim[i]) { const t = this.bodies[i].translation(); return { x: t.x, y: t.y, z: t.z }; }
    const k = i * 7, p = this.replicaPose;
    if (!this.handing[i]) return { x: p[k], y: p[k + 1], z: p[k + 2] };
    const w = this.handWeight(i), f = this.handFrom;
    return { x: p[k] + (f[k] - p[k]) * w, y: p[k + 1] + (f[k + 1] - p[k + 1]) * w, z: p[k + 2] + (f[k + 2] - p[k + 2]) * w };
  }

  /** How much of the release pose is still drawn (1 while held, easing to 0). */
  private handWeight(i: number): number {
    if (this.handHold[i] > 0 || this.handDur[i] <= 0) return 1;
    const u = Math.min(1, this.handT[i] / this.handDur[i]);
    return 1 - u * u * (3 - 2 * u);
  }

  /**
   * Back to a disabled snapshot-posed body. The piece stays drawn where the local simulation left it for `hold`
   * seconds (the host has not seen the push yet: its copy still sits at the old pose), then glides to the host's pose.
   * `glide` false: drawn at the host's pose at once.
   */
  releaseLocal(i: number, hold = 0, glide = true): void {
    if (!this.localSim[i]) return;
    this.localSim[i] = 0;
    this.prevOk[i] = 0;
    this.shown[i] = 0;
    const b = this.bodies[i], k = i * 7, p = this.replicaPose;
    if (glide) {
      const t = b.translation(), r = b.rotation(), f = this.handFrom;
      const far = Math.hypot(t.x - p[k], t.y - p[k + 1], t.z - p[k + 2]);
      // Farther apart than a push explains (a reset, a restart): no slow slide across the field.
      if (far > 1e-4 && far < HAND_BACK_MAX) {
        f[k] = t.x; f[k + 1] = t.y; f[k + 2] = t.z; f[k + 3] = r.x; f[k + 4] = r.y; f[k + 5] = r.z; f[k + 6] = r.w;
        this.handHold[i] = Math.max(0, hold);
        this.handT[i] = 0;
        this.handDur[i] = 0;
        if (!this.handing[i] && !this.handList.includes(i)) this.handList.push(i);
        this.handing[i] = 1;
      }
    }
    b.setEnabled(false);
    b.setTranslation({ x: p[k], y: p[k + 1], z: p[k + 2] }, false);
    b.setRotation({ x: p[k + 3], y: p[k + 4], z: p[k + 5], w: p[k + 6] }, false);
  }

  /** Multiplayer client, once per drawn frame: advance the hand-back glides. */
  advanceHandBacks(dt: number): void {
    const list = this.handList;
    for (let n = list.length - 1; n >= 0; n--) {
      const i = list[n];
      if (this.handing[i]) {
        this.shown[i] = 0;
        if (this.handHold[i] > 0) this.handHold[i] -= dt;
        else {
          if (this.handDur[i] <= 0) {
            // Glide time from how far the host's copy ended up from ours.
            const k = i * 7, p = this.replicaPose, f = this.handFrom;
            const far = Math.hypot(f[k] - p[k], f[k + 1] - p[k + 1], f[k + 2] - p[k + 2]);
            this.handBacks++;
            this.handBackMeters += far;
            this.handDur[i] = Math.min(HAND_BACK_MAX_S, Math.max(HAND_BACK_MIN_S, far / HAND_BACK_SPEED));
          } else this.handT[i] += dt;
          if (this.handT[i] >= this.handDur[i]) this.handing[i] = 0;
        }
      }
      if (!this.handing[i]) { list[n] = list[list.length - 1]; list.pop(); }
    }
  }

  isLocal(i: number): boolean { return this.localSim[i] === 1; }

  /** Air/ground damping for one piece (see updateDamping). */
  updateDampingOf(i: number): void {
    const b = this.bodies[i];
    if (b.isSleeping()) return;
    const s = this.specs[i], at = b.translation();
    this.rough[i * 2] = at.x; this.rough[i * 2 + 1] = at.z;
    const inAir = at.y > restHeightOf(s) + 0.03;
    if (inAir !== this.airborne[i]) {
      this.airborne[i] = inAir;
      b.setLinearDamping(inAir ? (s.airDamping ?? 0.02) : (s.groundDamping ?? 0.5));
    }
    const rr = s.rollingResistance ?? 0;
    if (!inAir && rr > 0) {
      const v = b.linvel(), sp = Math.hypot(v.x, v.z);
      if (sp > 1e-4) {
        // Coulomb-like: take Crr·g·dt off the ground speed, never reversing it. Spin about horizontal axes slows by the
        // same factor so the ball keeps rolling without slipping (friction would otherwise spin it back up).
        // Easing off below ~0.25 m/s: a flat Crr·g brakes a ball to a dead halt in an instant, which reads as it hitting a wall.
        const ease = Math.min(1, Math.max(0.4, sp / 0.25));
        const f = Math.max(0, 1 - (rr * ease * 9.81 * this.physics.dt) / sp);
        v.x *= f; v.z *= f;
        b.setLinvel(v, false);
        const w = b.angvel();
        w.x *= f; w.z *= f;
        b.setAngvel(w, false);
      }
    }
    const k = this.dragK[i];
    if (inAir && k > 0) {
      const v = b.linvel();
      // Only flights: below DRAG_MIN_SPEED drag is under 2 % of g, and a ball shoved or rolled by a robot is left to the
      // contact solver untouched.
      if (v.x * v.x + v.y * v.y + v.z * v.z > DRAG_MIN_SPEED * DRAG_MIN_SPEED) {
        applyQuadraticDrag(v, k, this.physics.dt);
        b.setLinvel(v, false);
      }
    }
  }

  /** Render-interpolation pose of one piece before a physics step (see capturePrevPoses). */
  capturePrevPoseOf(i: number): void {
    const b = this.bodies[i];
    if (b.isSleeping()) { this.prevOk[i] = 0; return; }
    const t = b.translation(), r = b.rotation(), k = i * 7, pp = this.prevPose;
    pp[k] = t.x; pp[k + 1] = t.y; pp[k + 2] = t.z; pp[k + 3] = r.x; pp[k + 4] = r.y; pp[k + 5] = r.z; pp[k + 6] = r.w;
    this.prevOk[i] = 1;
  }

  /** Indices in a state (optionally with a tag). */
  indices(state: PieceState, tag?: string | null): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.state.length; i++) {
      if (this.state[i] === state && (tag === undefined || this.tag[i] === tag)) out.push(i);
    }
    return out;
  }

  countIn(state: PieceState, tag?: string | null): number {
    let n = 0;
    for (let i = 0; i < this.state.length; i++) if (this.state[i] === state && (tag === undefined || this.tag[i] === tag)) n++;
    return n;
  }

  /** Where each field piece was before the latest physics step (x, z), NaN when it has come into play since. */
  private rough = new Float32Array(0);
  /**
   * Could field piece i be within `reach` of (x, z) along each axis? Answered from its position one step ago with room for
   * the fastest shot, so a loop looking for the few pieces near a robot doesn't read hundreds of poses out of Rapier.
   */
  readonly near = (i: number, x: number, z: number, reach: number): boolean => {
    const k = i * 2, r = this.rough, far = reach + ROUGH_SLACK;
    return !(Math.abs(r[k] - x) > far || Math.abs(r[k + 1] - z) > far);
  };

  /** World position of a field piece (live reference from Rapier). */
  position(i: number): { x: number; y: number; z: number } {
    return this.bodies[i].translation();
  }

  velocity(i: number): { x: number; y: number; z: number } {
    return this.bodies[i].linvel();
  }

  /** Switch damping between air/ground values. Call once per physics step. */
  updateDamping(): void {
    if (!this.parkedUnused) this.parkUnused();
    if (this.ghost.size) {
      const dt = this.physics.dt;
      for (const [i, g] of this.ghost) {
        g.t -= dt;
        if (g.t <= 0 || g.clear()) { this.ghost.delete(i); this.setIgnoreRobots(i, false); }
      }
    }
    const n = this.bodies.length;
    if (this.rough.length !== n * 2) this.rough = new Float32Array(n * 2).fill(NaN);
    for (let i = 0; i < n; i++) {
      if (this.state[i] === 'field') this.updateDampingOf(i);
      else this.rough[i * 2] = NaN;
    }
  }

  /** Before each physics step: remember where every moving piece is (sleeping pieces are drawn where they are). */
  capturePrevPoses(): void {
    const pp = this.prevPose;
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if ((this.state[i] !== 'field' && !this.stowed[i]) || b.isSleeping()) { this.prevOk[i] = 0; continue; }
      const t = b.translation(), r = b.rotation(), k = i * 7;
      pp[k] = t.x; pp[k + 1] = t.y; pp[k + 2] = t.z; pp[k + 3] = r.x; pp[k + 4] = r.y; pp[k + 5] = r.z; pp[k + 6] = r.w;
      this.prevOk[i] = 1;
    }
  }

  /** Is piece i drawn by the pool (on the field, or a real body in a robot's hopper)? Same test as syncVisuals. */
  isDrawn(i: number): boolean {
    return !((this.state[i] !== 'field' && !this.stowed[i]) || (this.state[i] === 'held' && this.drawnElsewhere.has(i)) || this.leaving.has(i));
  }

  /** Screen mirror of a simulation running elsewhere: draw piece i at this pose, or hide it (null). Call flushMirror after. */
  drawMirror(i: number, p: THREE.Vector3 | null, q?: THREE.Quaternion): void {
    const mesh = this.meshes[this.meshIndex[i]];
    if (!p) {
      if (this.shown[i] !== 2) { mesh.setMatrixAt(i, HIDDEN); this.shown[i] = 2; this.mirrorDirty = true; }
      return;
    }
    this.tmpM.compose(p, q ?? this.tmpQ.identity(), this.one);
    mesh.setMatrixAt(i, this.tmpM);
    this.shown[i] = 1;
    this.mirrorDirty = true;
  }
  private mirrorDirty = false;
  flushMirror(): void {
    if (!this.mirrorDirty) return;
    this.mirrorDirty = false;
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  /** `alpha`: how far the clock is between the previous physics step and the latest (1 = draw the latest). */
  syncVisuals(alpha = 1): void {
    let dirty = false;
    for (let i = 0; i < this.bodies.length; i++) {
      const mesh = this.meshes[this.meshIndex[i]];
      if ((this.state[i] !== 'field' && !this.stowed[i]) || (this.state[i] === 'held' && this.drawnElsewhere.has(i)) || this.leaving.has(i)) {
        if (this.shown[i] !== 2) {
          mesh.setMatrixAt(i, HIDDEN);
          this.shown[i] = 2;
          dirty = true;
        }
        continue;
      }
      const b = this.bodies[i];
      // Multiplayer clients: poses only change through setReplicaPosition/Rotation, which mark the piece
      // stale — untouched pieces keep last frame's matrix. (The simulating side always reads the body: a
      // "sleeping" flag is not proof that a body hasn't moved.)
      const local = this.replica && this.localSim[i] === 1;
      if (this.replica && this.shown[i] === 1 && !local) continue;
      const t = b.translation();
      const r = b.rotation();
      this.tmpP.set(t.x, t.y, t.z);
      this.tmpQ.set(r.x, r.y, r.z, r.w);
      if (this.replica && !local) {
        const p = this.replicaPose, k = i * 7;
        this.tmpP.set(p[k], p[k + 1], p[k + 2]);
        this.tmpQ.set(p[k + 3], p[k + 4], p[k + 5], p[k + 6]);
        if (this.handing[i]) {
          const w = this.handWeight(i), f = this.handFrom;
          this.tmpP.lerp(this.prevP.set(f[k], f[k + 1], f[k + 2]), w);
          this.tmpQ.slerp(this.prevQ.set(f[k + 3], f[k + 4], f[k + 5], f[k + 6]), w);
        }
      }
      if ((!this.replica || local) && alpha < 1 && this.prevOk[i] && this.shown[i] === 1) {
        const pp = this.prevPose, k = i * 7;
        this.prevP.set(pp[k], pp[k + 1], pp[k + 2]);
        // A piece that jumped (launched from a robot, reset, handed off) is drawn where it is, not streaked.
        if (this.prevP.distanceToSquared(this.tmpP) < 0.25) {
          this.tmpP.lerpVectors(this.prevP, this.tmpP, alpha);
          this.tmpQ.slerpQuaternions(this.prevQ.set(pp[k + 3], pp[k + 4], pp[k + 5], pp[k + 6]), this.tmpQ, alpha);
        }
      }
      this.tmpM.compose(this.tmpP, this.tmpQ, this.one);
      mesh.setMatrixAt(i, this.tmpM);
      this.shown[i] = 1;
      dirty = true;
    }
    if (dirty) for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }
}
