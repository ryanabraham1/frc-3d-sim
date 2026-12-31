import { throatFloor, type FuelKeepout, type HopperChamfer, type HopperThroat } from './fuelKeepouts';
import { contactShadow } from '../render/contactShadow';
import { captureFields, restoreFields, type RecoveryFields } from '../net/recovery';
import { collectScoringReadiness } from './scoringReadiness';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type RAPIER from '@dimforge/rapier3d-compat';
import { Alliance, FieldFrame, FieldPoint, FieldPose, yawFromQuat } from '../coords';
import { collisionGroups, Group, GROUPS, PhysicsWorld } from '../physics/world';
import { clamp, lerp, smoothstep, wrapAngle } from '../units';
import { Rng, withPrivateRandom } from '../random';
import { DumperStream, type DumperBall } from './dumperStream';
import { DEFAULT_WHEEL_COF, FUEL_PACK_RADIUS, RobotConfig, foldedFloor, loadedRobotHeight, hopperNetArea, netDomeLift, NET_HEIGHT_LIMIT, footprint, groundSideSign, launcherExitOffsets, stationFace, stationSideSign } from './config';
import { FREE_SPEED_RATIO, swerveTurnPriority, TURN_PRIORITY, limitWheelForce, wheelLoadShares, ROLLING_RESISTANCE, STALL_RATIO, type WheelModel } from './drivetrain';
import { bumperFabric, bumperNumber } from '../render/bumper';
import { CLIMB_PHASES, type RobotNetState } from '../net/protocol';
import type { ClimbGrip } from '../field/climbGrip';
import { type AmpMechanism, fillBlock, pointIn, robotModelBuilder, type FloorBelt, type FloorRotor, type ModelPart, type PlaceAnim, type RobotAnimState, type RobotModel, type RobotModelBuilder } from './models';
import { PieceFlow } from './pieceFlow';
import { FabricNet, KNOTTED_NET, NET_STYLES, type FabricHandle } from './fabricNet';
import { FuelContacts } from './fuelContacts';
import { StowBay, type Cavity } from './stowBay';
import { mechanismGroups, ModelCache, modelDigest, type MechanismGroup } from './mechanism';
import { GamePiecePool } from '../gamepiece/pool';
import { mergeStatic, poseSnapshot } from '../render/mergeStatic';
import { movedNodes } from './modelProbe';
import { ProfiledAxis } from './profiledAxis';

/** Worked-out geometry of robots built before: which parts of a model move (by node order), and its collision shapes. */
const MOVING_PARTS = new ModelCache<number[]>(200);
const MECHANISMS = new ModelCache<(Omit<MechanismGroup, 'node'> & { at: number })[]>();

/** Field-frame drive request plus mechanism requests. Produced by input or a bot brain. */
export interface RobotCommand {
  /** Field-frame velocity (m/s) and yaw rate (rad/s). */
  vx: number;
  vy: number;
  omega: number;
  intake: boolean;
  /** REEFSCAPE ALGAE mode: floor ALGAE pickup and pulling ALGAE off the REEF are on (and CORAL pickup off); false = CORAL mode. */
  algaeMode?: boolean;
  shoot: boolean;
  /** Launch toward the season's feed/pass target instead of the goal. */
  pass: boolean;
  /** Requested climb level, or null. */
  climb: number | null;
  descend: boolean;
  /** Season scoring selection, e.g. REEFSCAPE elevator L1-L4. */
  scoringLevel?: number;
  /** Driver-selected shot target (season `aimTargets` id); -1 or omitted = the season picks. */
  aimTarget?: number;
  /** Bitmask of the `aimTargets` ids on this driver's screen (automatic targeting only picks among them). */
  aimVisible?: number;
  /** Hold the shot blocker out (robots with config.shotBlocker). */
  block?: boolean;
  /** Square the chassis onto the shot target (auto-align robots) without firing, like a driver holding the aim button. */
  aim?: boolean;
}

export const IDLE_COMMAND: RobotCommand = { vx: 0, vy: 0, omega: 0, intake: false, shoot: false, pass: false, climb: null, descend: false };

/** Where to aim: a point, plus an optional rim to clear on the way in (e.g. a goal's front edge). */
export interface AimTarget {
  point: THREE.Vector3;
  clearRadius?: number;
  clearHeight?: number;
  /** Extra obstacles to clear: `distance` = horizontal distance back from the target, `height` = world y. */
  clearances?: { distance: number; height: number }[];
  /** Overhangs to pass UNDER: the piece must be at or below `height` (world y) `distance` back from the target. */
  ceilings?: { distance: number; height: number }[];
  /**
   * Accept pieces still rising at the target (a goal entered from below/level, e.g. under a hood). The default
   * requires a descending entry, as for open-top goals.
   */
  allowRising?: boolean;
  /** With allowRising: the lowest acceptable flight-path angle at the target (radians; negative = slightly descending). */
  minEntryAngle?: number;
  /** Preferred launch elevation, subject to speed, hood and clearance limits. */
  preferredAngle?: number;
  /** Fixed world headings (rad) to servo onto instead of the bearing to `point` (e.g. squaring up to the 2024 AMP). */
  hold?: { chassis?: number; turret?: number };
}

/** A robot's capture zones frozen at one pose (see Robot.intakeZone). */
export interface IntakeZone {
  x: number;
  y: number;
  z: number;
  cos: number;
  sin: number;
  halfLength: number;
  ground: { yaw?: number; halfLength?: number; side: number; reach: number; halfWidth: number; maxHeight: number } | null;
  station: { yaw: number; half: number; halfWidth: number; minHeight: number; maxHeight: number } | null;
}

/**
 * Same test as `Robot.intakeContains(p) && p.y <= groundMaxY` or `Robot.stationContains(p)`, from a frozen zone.
 * `groundMaxY` = world height above which the ground intake ignores a piece.
 */
export function intakeZoneContains(z: IntakeZone, p: { x: number; y: number; z: number }, pieceRadius: number, groundMaxY = Infinity): boolean {
  const dx = p.x - z.x;
  const dz = p.z - z.z;
  const f = dx * z.cos - dz * z.sin;
  const l = -dx * z.sin - dz * z.cos;
  const h = p.y - z.y;
  const g = z.ground;
  const gf = g?.yaw === undefined ? f : f*Math.cos(g.yaw)+l*Math.sin(g.yaw);
  const gl = g?.yaw === undefined ? l : -f*Math.sin(g.yaw)+l*Math.cos(g.yaw);
  if (g && p.y <= groundMaxY && Math.abs(gl) < g.halfWidth && h < g.maxHeight) {
    const gout = g.side * gf - (g.halfLength ?? z.halfLength); // + = outside the bumper on the intake face
    if (gout > -0.06 && gout < g.reach + pieceRadius) return true;
  }
  const s = z.station;
  if (!s) return false;
  const out = f * Math.cos(s.yaw) + l * Math.sin(s.yaw) - s.half, across = l * Math.cos(s.yaw) - f * Math.sin(s.yaw);
  return out > -0.4 && out < 0.06 + pieceRadius && Math.abs(across) < s.halfWidth && h > s.minHeight && h < s.maxHeight;
}

export type ClimbPhase = 'none' | 'align' | 'rise' | 'hanging' | 'lower';

export const ALLIANCE_COLORS: Record<Alliance, number> = { red: 0xd32f2f, blue: 0x1e62d0 };

const G = 9.81;
/** A firing burst stays "locked on" this long after each shot (longer than the slowest launcher's shot interval). */
const BURST_HOLD_S = 0.6;
/** Feed time a dumper can make up after waiting on a ball (s). */
const ROPE_CATCH_UP_S = 0.05;
/** The same for a single-file feeder (s). Its lane keeps the balls a full ball apart however far behind it is. */
const LANE_CATCH_UP_S = 0.25;

/** A fixed beam robots drive under: plan rectangle (field coordinates, m) and the height of its underside. */
export interface OverheadBeam { x0: number; x1: number; y0: number; y1: number; z: number }
/** Time a sprung hopper top takes to stand back up once nothing holds it down (s). [EST] */
const ROOF_SPRING_SECONDS = 0.25;

/** Length (m) of the slope a hopper floor takes from the frame up over the bumper. */
const FLOOR_RAMP = 0.12;
export class Robot {
  /**
   * Visual FUEL (hopper particle piles and intake flow tokens) collides with the robot's real CAD triangles. Off in the
   * game: per-ball BVH queries against every nearby CAD mesh cost 10-120 ms per robot per frame and built BVH trees
   * mid-match. The piles stay inside their bin bounds; the robot gallery can turn this back on for close-up inspection.
   */
  static CAD_FUEL_CONTACTS = false;
  readonly body: RAPIER.RigidBody;
  readonly visual = new THREE.Group();
  /** Indices into the game piece pool. */
  readonly held: number[] = [];
  enabled = false;
  /** Field yaw of the turret/launcher. */
  turretYaw = 0;
  fireCooldown = 0;
  /** 'player' robots read input; 'bot' robots are driven by a brain. */
  controller: 'player' | 'bot' = 'bot';
  /** Endgame deployment supplied by the shared match clock. */
  climbReady = false;
  lastCommand: RobotCommand = { ...IDLE_COMMAND };

  climbPhase: ClimbPhase = 'none';
  /** Level reached (valid while hanging). */
  climbLevel = 0;
  climbTargetLevel = 0;
  climbSlot: number | null = null;
  /** Physical climb: the climber's joint on a hanging element (null for the kinematic climb animation). */
  grip: ClimbGrip | null = null;
  private climbT = 0;
  private climbDur = 0;
  private climbFrom = { x: 0, y: 0, z: 0, yaw: 0 };
  private climbTo = { x: 0, y: 0, z: 0, yaw: 0 };

  private readonly fp: { length: number; width: number };
  private expansionCollider?: RAPIER.Collider;
  private payloadCollider!: RAPIER.Collider;
  private frameCollider!: RAPIER.Collider;
  private hoodCollider: RAPIER.Collider | null = null;
  /**
   * Mass of one held game piece (kg), set by the sim from the season's piece. A robot's rated `mass` is its empty playing
   * weight; what it carries rides on top (`payloadMass`), so a full hopper accelerates, brakes and turns slower.
   */
  pieceMass = 0;
  private blockerCollider?: RAPIER.Collider;
  private blockerSupports: RAPIER.Collider[] = [];
  private blockerWall?: RAPIER.Collider;
  /** Shot blocker deployment: 0 = stowed, 1 = fully out (config.shotBlocker). */
  blockerDeploy = 0;
  private expansionHeight = -1;
  private hopperNet?: FabricNet;
  /** Dark carpet under the chassis; gone once the robot leaves the floor. */
  private contact!: THREE.Mesh;
  private readonly tiedNets: { ties: THREE.Object3D; fabric: FabricHandle; net: FabricNet }[] = [];
  private netFuel: THREE.Mesh[] = [];
  /** Net bulge actually drawn (m above `height`) and its rate: a soft spring chasing the load-based envelope. */
  private lastSync = -1;
  /** Actual envelope used for obstacle routing and flexible-roof collisions. */
  get manualHopper(): boolean { return this.config.hopperExpansion?.mechanism === 'telescoping'; }
  hopperRaised = false;
  get hopperCapacity(): number { return this.manualHopper && !this.hopperRaised ? this.config.hopperExpansion!.startCount : this.config.hopperCapacity; }
  /**
   * Travel envelope of the hopper load. The configured expansion curve defines how much FUEL fits below the rim
   * (including slack net capacity). Particle heaps and transient slosh deform the flexible net; treating their
   * highest ball as a rigid, full-footprint box falsely blocks trench-safe loads and depends on visual updates.
   */
  get clearanceHeight(): number {
    if (this.manualHopper) return this.hopperRaised ? this.config.hopperExpansion!.fullHeight : this.config.height;
    return loadedRobotHeight(this.config, this.held.length);
  }
  /** Lowest overhead obstacle above the robot this tick (set by the sim from the season; Infinity = none). */
  overheadLimit = Infinity;
  /**
   * Pieces the intake may still take right now: none while the shot blocker is out, else `capacityLeft`, but never enough to grow an expanding hopper into the
   * obstacle overhead (a net robot under the TRENCH stops intaking at its trench-safe load).
   */
  get intakeRoom(): number {
    // The shot blocker folds over the intake side: the intake can't run while it's up or moving.
    if (this.blockerDeploy > 0) return 0;
    // An open-top hopper lets one FUEL ride on top: at most capacity + 1 held, never an extra one per capture.
    let room = Math.max(0, this.hopperCapacity + (this.openHopper && this.fuelPiles.length ? (this.bay ? Robot.OVERFLOW_ROOM : 1) : 0) - this.held.length);
    if ((this.config.hopperFolds || (this.config.hopperExpansion && !this.manualHopper)) && this.overheadLimit < Infinity) {
      let n = this.held.length;
      while (n < this.config.hopperCapacity && loadedRobotHeight(this.config, n + 1) <= this.overheadLimit) n++;
      room = Math.min(room, n - this.held.length);
    }
    if (this.config.intake.rate) room = Math.min(room, Math.floor(this.intakeBudget));
    return Math.max(0, room);
  }
  /** Pieces the intake can swallow right now at `config.intake.rate`: refills with time, spent as pieces are taken. */
  private intakeBudget = 4;
  private lastHeldCount = 0;
  /** Advance the intake throughput limiter once per physics step, before reading `intakeRoom`. */
  tickIntake(dt: number): void {
    const rate = this.config.intake.rate;
    const gained = this.held.length - this.lastHeldCount;
    this.lastHeldCount = this.held.length;
    if (!rate) return;
    if (gained > 0) this.intakeBudget -= gained;
    this.intakeBudget = Math.min(4, this.intakeBudget + rate * dt);
  }
  private hopperFill!: THREE.Mesh;
  private turret!: THREE.Group;
  private climberArm!: THREE.Mesh;
  private statusLight!: THREE.Mesh;
  private readonly tmp = new THREE.Vector3();
  /** Generic parts a team model may replace (see models.ts). */
  private readonly parts = new Map<ModelPart, THREE.Object3D[]>();
  /** Real-team visual model (config.model), animated from `anim` every frame. */
  private model: RobotModel | null = null;
  private roundHopper: { set(f: number): void } | null = null;
  private readonly fuelPiles: THREE.Object3D[] = [];
  private readonly fuelAnimations: ((s: RobotAnimState) => void)[] = [];
  private readonly anim: RobotAnimState = { dt: 0, time: 0, enabled: false, intaking: false, firing: 0, passing: false, aiming: false, hood: 0, fill: 0, climb: 0, blocker: 0, place: null, vx: 0, vz: 0, omega: 0 };
  private lastFrame = -1;
  private lastHeld = 0;
  /** Animated game-piece flow through the robot (visual only; see enablePieceFlow). */
  private flow: PieceFlow | null = null;
  /** Carpet capture-zone marker meshes (see showIntakeGuide). */
  private readonly intakeGuide: THREE.Object3D[] = [];
  /** Replicated mechanism bits (1 intake, 2 pass, 4 shot blocker out) on multiplayer clients; null = read lastCommand. */
  private netAct: number | null = null;
  /** Placement-season end effector pose for team models (set by the season each frame). */
  placeAnim: PlaceAnim | null = null;
  /** Set by CRESCENDO rules; null keeps other seasons independent. */
  ampDeploy: boolean | null = null;
  /** Season-owned progress of the handoff into a separate AMP holder (`RobotAnimState.ampLoad`). */
  ampLoad: number | undefined;

  constructor(
    readonly physics: PhysicsWorld,
    scene: THREE.Scene,
    readonly frame: FieldFrame,
    readonly config: RobotConfig,
    readonly alliance: Alliance,
    readonly id: number,
    readonly station: number,
    start: FieldPose,
  ) {
    const R = physics.R;
    this.fp = footprint(config);
    const p = frame.toWorld(start.x, start.y, 0.002);
    this.body = physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation({ x: 0, y: Math.sin(start.yaw / 2), z: 0, w: Math.cos(start.yaw / 2) })
        .setLinearDamping(0.2)
        .setAngularDamping(1.0)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    this.turretYaw = start.yaw;
    this.shooterPitch = config.model === 'snoopy-6036' ? 0 : config.launcher.angle;
    this.wheelShape = new R.Ball(Robot.WHEEL_RADIUS);
    this.buildColliders();
    this.buildVisual(scene);
    this.buildHopperNet();
    this.syncVisual();
  }

  private buildColliders(): void {
    const R = this.physics.R;
    const c = this.config;
    const m = c.mass;
    const rw = .045;
    // Mass split sets the center of mass, which decides how easily the robot tips: about half the weight is
    // drivetrain + battery down at wheel level, ~15% bumpers, the rest spread through the superstructure
    // (CoM ≈ 6 in up on a 20 in robot, ≈ 8 in on a 30 in one). [EST]
    // Caster "wheels": frictionless spheres so the chassis rides over low obstacles (bumps, depot rails).
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const d = R.ColliderDesc.ball(rw)
          .setTranslation(sx * (c.frameLength / 2 - rw - 0.02), rw, sz * (c.frameWidth / 2 - rw - 0.02))
          .setFriction(0)
          .setFrictionCombineRule(R.CoefficientCombineRule.Min)
          .setRestitution(0)
          .setMass(m * 0.125)
          .setCollisionGroups(GROUPS.robot);
        this.physics.world.createCollider(d, this.body);
      }
    }
    const r = 0.015;
    const bh = (c.bumperTop - c.bumperBottom) / 2;
    // Bumper fabric (cordura over pool noodles): multiplied, it grips another robot's bumper at ≈ 0.45 — enough to
    // drag or turn a robot you're shoving — while walls, carpet and pieces see about the same friction as before.
    // [EST: nylon cordura on cordura ≈ 0.4–0.5]
    const bumper = R.ColliderDesc.roundCuboid(this.fp.length / 2 - r, bh - r, this.fp.width / 2 - r, r)
      .setTranslation(0, (c.bumperTop + c.bumperBottom) / 2, 0)
      .setFriction(Robot.BUMPER_FRICTION)
      .setFrictionCombineRule(R.CoefficientCombineRule.Multiply)
      .setRestitution(0.05)
      .setMass(m * 0.15)
      .setCollisionGroups(GROUPS.robot);
    this.physics.world.createCollider(bumper, this.body);
    const upper = Math.max(0.02, (c.height - c.bumperTop) / 2);
    const frameCol = R.ColliderDesc.cuboid(c.frameLength / 2 - 0.01, upper, c.frameWidth / 2 - 0.01)
      .setTranslation(0, c.bumperTop + upper, 0)
      .setFriction(0.3)
      .setMass(m * 0.35)
      .setCollisionGroups(GROUPS.robot);
    this.frameCollider = this.physics.world.createCollider(frameCol, this.body);
    // Carried game pieces: a contact-free mass in the hopper / carriage, sized each step from what the robot holds.
    this.payloadCollider = this.physics.world.createCollider(R.ColliderDesc.ball(0.05)
      .setTranslation(0, (c.bumperTop + c.height) / 2, 0).setMass(0).setCollisionGroups(0), this.body);
    if (c.launcher.enabled) {
      // Raised shooter hood: a box that Robot.updateHoodCollider fits to the DRAWN hood every time it moves, so the
      // TRENCH arm stops the robot exactly where the hood on screen touches it. Only field structure sees it.
      this.hoodCollider = this.physics.world.createCollider(R.ColliderDesc.cuboid(0.05, 0.02, 0.05)
        .setMass(0).setFriction(0).setCollisionGroups(collisionGroups(Group.HOOD_SKIRT, Group.HOOD_STOP)), this.body);
      this.hoodCollider.setEnabled(false);
    }
    if (c.hopperExpansion || c.hopperFolds) {
      this.expansionCollider = this.physics.world.createCollider(R.ColliderDesc.cuboid(c.frameLength * 0.32, 0.001, c.frameWidth * 0.42)
        .setTranslation(-c.frameLength * 0.1, c.height, 0).setMass(0).setFriction(0.2).setCollisionGroups(GROUPS.robot), this.body);
      this.expansionCollider.setEnabled(false);
    }
    if (c.shotBlocker) {
      // A thin panel that stops game pieces and hits field structure (a raised blocker can't pass under the TRENCH
      // arm). Other robots don't touch it: it sits above bumper height, and robots would wedge on a 1 cm plate.
      const b = c.shotBlocker;
      // 4 cm thick so a fast FUEL can't clip through an edge between steps.
      this.blockerCollider = this.physics.world.createCollider(R.ColliderDesc.cuboid((b.mechanism === 'lift' ? b.reach : Math.hypot(b.reach, b.rise)) / 2, 0.02, b.width / 2)
        .setMass(0).setFriction(0.4).setRestitution(0.25).setCollisionGroups(collisionGroups(Group.ROBOT, Group.PIECE | Group.FIELD)), this.body);
      this.blockerCollider.setEnabled(false);
      if (b.mechanism === 'lift') for (const z of [-b.width*.42,b.width*.42]) {
        const support = this.physics.world.createCollider(R.ColliderDesc.cuboid(.015,.015,.015)
          .setTranslation(groundSideSign(c)*(c.frameLength/2-.025),c.height,z)
          .setMass(0).setFriction(.4).setCollisionGroups(collisionGroups(Group.ROBOT,Group.PIECE|Group.FIELD)),this.body);
        support.setEnabled(false); this.blockerSupports.push(support);
      }
      if (b.mechanism === 'lift') {
        this.blockerWall = this.physics.world.createCollider(R.ColliderDesc.cuboid(.02,.015,b.width/2)
          .setMass(0).setFriction(.4).setRestitution(.25).setCollisionGroups(collisionGroups(Group.ROBOT,Group.PIECE|Group.FIELD)),this.body);
        this.blockerWall.setEnabled(false);
      }
    }
  }

  /** Panel angle above the outward horizontal: π = folded inward on top, atan2(rise, reach) = fully out. */
  blockerAngle(deploy = this.blockerDeploy): number {
    const b = this.config.shotBlocker;
    if (!b) return Math.PI;
    if (b.mechanism === 'lift') return 0;
    return Math.PI - deploy * (Math.PI - Math.atan2(b.rise, b.reach));
  }

  /** Hinge of the shot blocker in robot-local coordinates (top edge of the frame on the intake side). */
  blockerHinge(): { x: number; y: number } {
    // At the robot's top, so the out-swung panel clears the 20 in guardrails by ~½ in.
    return { x: groundSideSign(this.config) * this.config.frameLength / 2, y: this.config.height };
  }

  /**
   * Swing the shot blocker toward the commanded state. It stays down while climbing, disabled or tipped. Under an
   * overhead obstacle lower than its raised top (the TRENCH arm) it can't start rising; once up, the panel collider
   * stops the robot at the arm instead.
   */
  private updateBlocker(cmd: RobotCommand, dt: number): void {
    const b = this.config.shotBlocker;
    if (!b) return;
    const roofed = this.overheadLimit < this.config.height + b.rise;
    const want = !!cmd.block && this.enabled && this.climbPhase === 'none' && !this.tippedOver;
    const rate = dt / b.seconds;
    this.blockerDeploy = clamp(want ? (roofed ? this.blockerDeploy : this.blockerDeploy + rate) : this.blockerDeploy - rate, 0, 1);
    this.poseBlocker();
  }

  private poseBlocker(): void {
    const col = this.blockerCollider;
    const b = this.config.shotBlocker;
    if (!col || !b) return;
    col.setEnabled(this.blockerDeploy > 0.02);
    const side = groundSideSign(this.config);
    const phi = this.blockerAngle();
    const half = Math.hypot(b.reach, b.rise) / 2;
    const h = this.blockerHinge();
    if (b.mechanism === 'lift') {
      // The shield hangs down the end of the box, rides up and tips out flat about its top edge.
      const t = clamp((this.blockerDeploy-.25)/.75, 0, 1), tip = -Math.PI/2*(1-t*t*(3-2*t));
      col.setTranslationWrtParent({x:h.x+side*(b.reach/2*Math.cos(tip)+.02),y:h.y+b.rise*this.blockerDeploy+b.reach/2*Math.sin(tip),z:0});
      col.setRotationWrtParent({x:0,y:0,z:Math.sin(side*tip/2),w:Math.cos(side*tip/2)});
      for (let i=0;i<this.blockerSupports.length;i++) {
        const support = this.blockerSupports[i];
        support.setEnabled(this.blockerDeploy>.02);
        support.setShape(new this.physics.R.Cuboid(.015,(.03+b.rise*this.blockerDeploy)/2,.015));
        support.setTranslationWrtParent({x:side*(this.config.frameLength/2-.025),y:h.y-.015+b.rise*this.blockerDeploy/2,z:(i===0?-1:1)*b.width*.42});
      }
      if (this.blockerWall) {
        this.blockerWall.setEnabled(this.blockerDeploy>.02);
        this.blockerWall.setShape(new this.physics.R.Cuboid(.02,Math.max(.005,b.rise*this.blockerDeploy/2),b.width/2));
        this.blockerWall.setTranslationWrtParent({x:h.x,y:h.y+b.rise*this.blockerDeploy/2,z:0});
      }
      return;
    }
    col.setTranslationWrtParent({ x: h.x + side * Math.cos(phi) * half, y: h.y + Math.sin(phi) * half, z: 0 });
    const ang = Math.atan2(Math.sin(phi), side * Math.cos(phi));
    col.setRotationWrtParent({ x: 0, y: 0, z: Math.sin(ang / 2), w: Math.cos(ang / 2) });
  }

  /** Fixed beams a sprung hopper top (`config.hopperFolds`) can run into; set by the season's `configureRobot`. */
  overheadBeams: readonly OverheadBeam[] = [];
  /** How far a sprung hopper top stands up: 1 = right up, 0 = flat on the box. */
  roofUp = 1;
  /**
   * A sprung hopper top rides on whatever it touches: each beam over the robot pushes it down until it clears the
   * underside, the FUEL below holds it up (`foldedFloor`), and past the beam it springs back. When the load won't let it
   * down far enough, the load's own collider (`updateHopperEnvelope`) runs into the beam and stops the robot. Worked out
   * from the pose alone, so multiplayer replicas fold the same way.
   */
  private updateRoof(dt: number, pose: FieldPose): void {
    const f = this.config.hopperFolds, line = this.model?.roofline;
    if (!f || !line) return;
    let up = Math.min(1, this.roofUp + dt / ROOF_SPRING_SECONDS);
    const floor = foldedFloor(this.config, this.held.length), cos = Math.cos(pose.yaw), sin = Math.sin(pose.yaw), near = 1.2;
    for (const b of this.overheadBeams) {
      if (pose.x < b.x0 - near || pose.x > b.x1 + near || pose.y < b.y0 - near || pose.y > b.y1 + near) continue;
      // The part of the beam over the hopper's width, along the robot.
      let ring = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => [(x - pose.x) * cos + (y - pose.y) * sin, (y - pose.y) * cos - (x - pose.x) * sin]);
      for (const s of [-1, 1]) ring = ring.flatMap((p, i) => {
        const q = ring[(i + 1) % ring.length], a = s * p[1] - f.area.sz, c = s * q[1] - f.area.sz, cut = a / (a - c);
        return [...(a <= 0 ? [p] : []), ...((a <= 0) !== (c <= 0) ? [[p[0] + (q[0] - p[0]) * cut, p[1] + (q[1] - p[1]) * cut]] : [])];
      });
      if (!ring.length) continue;
      const x0 = Math.min(...ring.map(p => p[0])), x1 = Math.max(...ring.map(p => p[0]));
      while (up > floor && line(up, x0, x1) > b.z) up = Math.max(floor, up - 0.03);
    }
    this.roofUp = Math.max(floor, up);
  }

  private updateHopperEnvelope(): void {
    const collider = this.expansionCollider;
    if (!collider) return;
    const extra = this.clearanceHeight - this.config.height;
    if (Math.abs(extra - this.expansionHeight) < 1e-6) return;
    this.expansionHeight = extra;
    collider.setEnabled(extra > 0.001);
    if (extra <= 0.001) return;
    const area = hopperNetArea(this.config);
    collider.setShape(new this.physics.R.Cuboid(area.sx, extra / 2, area.sz));
    collider.setTranslationWrtParent({ x: area.cx, y: this.config.height + extra / 2, z: 0 });
  }

  private buildHopperNet(): void {
    this.visual.updateMatrixWorld(true);
    const e = this.config.hopperExpansion;
    if (e && e.mechanism !== 'telescoping') {
      const { sx, sz } = this.liveNetArea();
      this.hopperNet = new FabricNet('stretching-hopper-net', NET_STYLES[this.config.model ?? ''] ?? KNOTTED_NET, sx, sz);
      this.visual.add(this.hopperNet.mesh);
    }
    // Nets the model itself strings over its hopper (a plain net lid, 1678's telescoping roof).
    this.visual.traverse(ties => {
      const fabric = ties.userData.fabric as FabricHandle | undefined;
      if (fabric) this.tiedNets.push({ ties, fabric, net: new FabricNet(fabric.name, fabric.style, Math.abs(fabric.x1 - fabric.x0) / 2, fabric.width / 2) });
    });
    for (const t of this.tiedNets) this.visual.add(t.net.mesh);
  }

  private static readonly NET_FUEL_R = 0.075; // real FUEL radius: balls under the net are full size

  /** Lift of the fully stretched net above the rim at normalised (u, v) (config netDomeLift), built on first use. */
  private netLift: ((u: number, v: number) => number) | null = null;
  /**
   * Robot-frame height of the highest FUEL top under a stretching net, measured from the balls actually held (real
   * bodies each step, the drawn pile each frame); -1 until something has been measured. The
   * fabric drape follows this; the travel envelope and intake limit use the configured load curve.
   */
  measuredTop = -1;

  private netBalls = new Float32Array(0);
  private readonly netGravity = new THREE.Vector3(0, -9.81, 0);
  private readonly netLastV = new THREE.Vector3();

  /** Apparent gravity on the net this frame, in the robot frame: a braking or tipping chassis swings the cloth. */
  private updateNetGravity(dt: number): void {
    const v = this.body.linvel(), r = this.body.rotation(), g = this.netGravity;
    const target = new THREE.Vector3(0, -9.81, 0);
    if (dt > 0) {
      const a = new THREE.Vector3(v.x, v.y, v.z).sub(this.netLastV).divideScalar(dt);
      if (a.lengthSq() < 45 * 45) target.sub(a);
    }
    this.netLastV.set(v.x, v.y, v.z);
    target.applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w).invert());
    g.lerp(target, dt > 0 ? 1 - Math.exp(-30 * dt) : 1);
  }

  private updateHopperNet(dt: number): void {
    if (!this.hopperNet && !this.tiedNets.length) return;
    const c = this.config;
    const rim = this.visual.userData.hopperNetProfile?.rim ?? c.height;
    if (this.hopperNet) {
      this.hopperNet.mesh.userData.rim = rim;
      // The pile may rise into the whole dome: how far the net actually bulges is decided by the balls under it.
      for (const mesh of this.fuelPiles) {
        const ceiling = mesh.userData.fuelCeiling;
        if (!ceiling?.setStretch || mesh.userData.netStretch === 1) continue;
        ceiling.setStretch(1);
        mesh.userData.wakeFuel?.();
        mesh.userData.netStretch = 1;
      }
    }
    this.visual.updateMatrixWorld(true);
    // Balls the cloth can touch: buried layers are left out.
    const R = Robot.NET_FUEL_R, low = Math.min(this.hopperNet ? rim : Infinity, ...this.tiedNets.map(t => this.netLow(t))) - 0.09 - R;
    let highest = rim, count = 0;
    const add = (x: number, y: number, z: number) => {
      highest = Math.max(highest, y + R);
      if (y < low) return;
      if (this.netBalls.length < count * 3 + 3) { const more = new Float32Array(count * 3 + 180); more.set(this.netBalls); this.netBalls = more; }
      this.netBalls[count * 3] = x; this.netBalls[count * 3 + 1] = y; this.netBalls[count * 3 + 2] = z; count++;
    };
    this.bay?.forEachLocal(add);
    const point = new THREE.Vector3();
    for (const mesh of this.bay ? [] : this.fuelPiles) {
      const surface = mesh.userData.fuelSurface?.();
      if (!surface || !mesh.visible) continue;
      for (let i = 0; i < surface.count; i++) {
        this.visual.worldToLocal(mesh.localToWorld(point.fromArray(surface.positions, i * 3)));
        add(point.x, point.y, point.z);
      }
    }
    if (this.hopperNet) this.measuredTop = this.manualHopper || this.bay ? -1 : highest;
    this.updateNetGravity(dt);
    const common = { balls: this.netBalls, count, radius: R, gravity: this.netGravity };
    if (this.hopperNet) {
      const openings = this.netOpenings(rim);
      this.hopperNet.update(dt, { ...common, ...this.liveNetArea(), rim, maxY: Math.max(rim, NET_HEIGHT_LIMIT), openings, chamfer: this.visual.userData.hopperChamfer });
    }
    for (const t of this.tiedNets) {
      let shown = true;
      for (let o: THREE.Object3D | null = t.ties; o && o !== this.visual; o = o.parent) shown &&= o.visible;
      t.net.mesh.visible = shown;
      if (!shown) continue;
      const at = this.liveMatrix(t.ties), f = t.fabric;
      const a = point.set(f.x0, 0, 0).applyMatrix4(at).x, base = point.y, b = point.set(f.x1, 0, 0).applyMatrix4(at).x;
      const y = f.y;
      t.net.update(dt, { ...common, cx: (a + b) / 2, sx: Math.max(.01, Math.abs(b - a) / 2), sz: f.width / 2,
        rim: typeof y === 'number' ? y + base : (x, z) => y(x, z) + base, maxY: NET_HEIGHT_LIMIT + .02, openings: f.openings });
    }
  }

  /** Highest a ball top may reach under the nets strung over part of an open hopper (4946's intake net); Infinity elsewhere. */
  tiedRoofFn(): (x: number, z: number) => number {
    const spans = this.tiedNets.filter(t => t.fabric.holds !== undefined).map(t => {
      const at = this.liveMatrix(t.ties), v = new THREE.Vector3();
      const a = v.set(t.fabric.x0, 0, 0).applyMatrix4(at).x, base = v.y, b = v.set(t.fabric.x1, 0, 0).applyMatrix4(at).x;
      return { lo: Math.min(a, b), hi: Math.max(a, b), base, f: t.fabric };
    });
    if (!spans.length) return () => Infinity;
    const R = Robot.NET_FUEL_R;
    return (x, z) => {
      let roof = Infinity;
      for (const { lo, hi, base, f } of spans) {
        if (x < lo - R || x > hi + R) continue;
        const give = base + f.holds! * (1 - Math.min(1, Math.abs(2 * z / f.width)) ** 2);
        // The whole ball, not just its top: where the net is steep its side meets the cloth first.
        for (const k of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) {
          const at = x + k * R;
          if (at > lo && at < hi) roof = Math.min(roof, give + (typeof f.y === 'number' ? f.y : f.y(at, z)) + R * (1 - Math.sqrt(1 - k * k)));
        }
      }
      return roof;
    };
  }

  /** Lowest tie point of a strung net where it hangs now (robot frame). */
  private netLow(t: { ties: THREE.Object3D; fabric: FabricHandle }): number {
    const y = t.fabric.y, at = this.liveMatrix(t.ties), v = new THREE.Vector3();
    if (typeof y === 'number') return y + at.elements[13];
    return at.elements[13] + Math.min(...[t.fabric.x0, t.fabric.x1].map((x) => y(v.set(x, 0, 0).applyMatrix4(at).x, 0)));
  }

  private buildVisual(scene: THREE.Scene): void {
    const c = this.config;
    const color = ALLIANCE_COLORS[this.alliance];
    const bumperMat = bumperFabric(color);
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.5, roughness: 0.5 });
    const alu = new THREE.MeshStandardMaterial({ color: 0xa8adb5, metalness: 0.7, roughness: 0.35 });
    const bt = c.bumperThickness;
    const bh = c.bumperTop - c.bumperBottom;
    const by = (c.bumperTop + c.bumperBottom) / 2;
    const L = this.fp.length;
    const W = this.fp.width;

    // Bumpers (local +x = robot forward, local -z = robot left).
    // Rounded segments read as fabric-covered pool-noodle bumpers; the sides run the full length so the corners wrap.
    const mk = (sx: number, sz: number, px: number, pz: number) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(sx, bh, sz, 3, Math.min(bh, bt) * 0.42), bumperMat);
      m.position.set(px, by, pz);
      m.castShadow = true;
      this.visual.add(m);
      this.addPart('bumpers', m);
    };
    mk(bt, W, L / 2 - bt / 2, 0);
    mk(bt, W, -L / 2 + bt / 2, 0);
    mk(L, bt, 0, W / 2 - bt / 2);
    mk(L, bt, 0, -W / 2 + bt / 2);

    // Printed numbers use tight glyph bounds and the available straight bumper face.
    for (const side of [1, -1]) {
      const n = bumperNumber(c.teamNumber, bh, L * .8);
      n.position.set(0, by, side * (W / 2 + 0.002));
      n.rotation.y = side > 0 ? 0 : Math.PI;
      this.visual.add(n);
      this.addPart('bumpers', n);
    }
    for(const end of [-1,1]) {
      const n=bumperNumber(c.teamNumber,bh,W*.8);
      n.position.set(end*(L/2+.002),by,0);
      n.rotation.y=end*Math.PI/2;
      this.visual.add(n);this.addPart('bumpers',n);
    }

    // Belly pan + frame rails.
    const pan = new THREE.Mesh(new THREE.BoxGeometry(c.frameLength, 0.02, c.frameWidth), dark);
    pan.position.y = c.bumperBottom + 0.01;
    this.visual.add(pan);
    this.addPart('chassis', pan);
    for (const sz of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(c.frameLength, 0.05, 0.025), alu);
      rail.position.set(0, c.bumperTop - 0.02, sz * (c.frameWidth / 2 - 0.02));
      this.visual.add(rail);
      this.addPart('chassis', rail);
    }
    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.rotation.x = Math.PI / 2;
        w.position.set(sx * (c.frameLength / 2 - 0.08), 0.05, sz * (c.frameWidth / 2 - 0.08));
        this.visual.add(w);
        this.addPart('chassis', w);
      }
    }

    // Hopper (translucent) with a fill indicator.
    const hopperH = Math.max(0.08, c.height - c.bumperTop - 0.08);
    const hopperMat = new THREE.MeshStandardMaterial({ color: 0xcfd8e3, transparent: true, opacity: 0.18, depthWrite: false });
    const hopper = new THREE.Mesh(new THREE.BoxGeometry(c.frameLength * 0.7, hopperH, c.frameWidth * 0.85), hopperMat);
    hopper.position.set(-c.frameLength * 0.1, c.bumperTop + hopperH / 2, 0);
    this.visual.add(hopper);
    this.addPart('hopper', hopper);
    this.hopperFill = new THREE.Mesh(
      new THREE.BoxGeometry(c.frameLength * 0.68, hopperH, c.frameWidth * 0.83),
      new THREE.MeshStandardMaterial({ color: 0xf7cd1c, roughness: 0.7 }),
    );
    this.hopperFill.position.set(-c.frameLength * 0.1, c.bumperTop, 0);
    this.hopperFill.scale.y = 0.001;
    this.visual.add(this.hopperFill);
    // Hopper frame posts
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.025, hopperH, 0.025), alu);
        post.position.set(-c.frameLength * 0.1 + sx * c.frameLength * 0.35, c.bumperTop + hopperH / 2, sz * c.frameWidth * 0.425);
        this.visual.add(post);
        this.addPart('hopper', post);
      }
    }

    // Floor intake (rubber) on the face opposite the scoring mechanism, funnel (station intake) on its own face.
    const coralMouth = c.intake.enabled && c.intake.ground !== false, algaeMouth = c.intake.enabled && !!c.options?.algaeGround;
    if (coralMouth) this.buildGroundIntake(groundSideSign(c), dark, c.intake.groundYaw);
    // ALGAE floor mouth on a different face than the CORAL one (or the only floor mouth of an ALGAE-only robot).
    if (algaeMouth && (!coralMouth || this.algaeMouthDiffers())) { const m = this.mouth('algae'); this.buildGroundIntake(m.side, dark, m.yaw); }
    if (c.intake.enabled && c.intake.station) this.buildFunnel(stationSideSign(c), alu);
    this.buildScoringFace(dark);

    // Turret + barrel.
    this.turret = new THREE.Group();
    // Launcher sits on top of the robot (see launcherExit()).
    if ((c.launcher.exits ?? 1) > 1) {
      this.buildDumper(dark, alu);
    } else {
      this.turret.position.set(c.frameLength * 0.18, Math.max(c.launcher.height, c.height) - 0.02, 0);
      if (c.launcher.exitInside && !c.model) {
        // Leave a clear bore through the bearing and between the two wheels.
        const ring = new THREE.Mesh(new THREE.TorusGeometry(.109, .014, 10, 32), dark);
        ring.rotation.x = Math.PI / 2;
        this.turret.add(ring);
        const wheel = new THREE.CylinderGeometry(.043, .043, .054, 20);
        // Two fixed rails carry the bearing over the open hopper.
        const mountHeight = Math.max(.01, this.turret.position.y - c.bumperTop - hopperH);
        const span = c.frameWidth * .425 - .11;
        for (const sign of [-1, 1]) {
          const support = new THREE.Mesh(new THREE.BoxGeometry(.025, .025, span + .025), alu);
          support.position.set(this.turret.position.x, c.bumperTop + hopperH, sign * (.11 + span / 2));
          this.visual.add(support);
          this.addPart('launcher', support);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(.025, mountHeight, .025), alu);
          rail.position.set(this.turret.position.x, this.turret.position.y - mountHeight / 2, sign * .11);
          this.visual.add(rail);
          this.addPart('launcher', rail);
          const roller = new THREE.Mesh(wheel, dark);
          roller.position.set(0, -.01, sign * .122);
          this.turret.add(roller);
        }
      } else {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.06, 20), dark);
        this.turret.add(base);
        const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.14), alu);
        barrel.position.set(0.06, 0.07, 0);
        barrel.rotation.z = c.launcher.angle * 0.6;
        this.turret.add(barrel);
      }
    }
    if (c.launcher.enabled) this.buildGenericHood(alu);
    this.addPart('launcher', ...this.turret.children);
    if (c.launcher.enabled) this.visual.add(this.turret);

    // Climber arm (extends while climbing).
    this.climberArm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1, 0.04), alu);
    this.climberArm.position.set(-c.frameLength * 0.3, c.bumperTop, 0);
    this.climberArm.scale.y = Math.max(0.05, c.height - c.bumperTop);
    this.climberArm.visible = c.climber.maxLevel > 0;
    this.visual.add(this.climberArm);
    this.addPart('climber', this.climberArm);
    this.buildModel({ dark, alu, bumper: bumperMat });
    this.gatherHood();

    // Robot signal light (on = enabled): the small amber lens on a black base every FRC robot carries.
    this.statusLight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.017, 0.02, 0.034, 18),
      new THREE.MeshStandardMaterial({ color: 0xe8780c, emissive: 0xff6a00, emissiveIntensity: 1, roughness: 0.35 }),
    );
    const lightBase = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.014, 18), dark);
    lightBase.position.y = -0.023;
    this.statusLight.add(lightBase);
    this.statusLight.position.set(...(this.model?.lightAt ?? ([-L / 2 + 0.1, c.height + 0.02, 0] as const)));
    if (!c.model && !this.model?.lightAt && c.launcher.exitInside) this.statusLight.position.set(-c.frameLength * .45, c.bumperTop + hopperH + .02, c.frameWidth * .425);
    this.visual.add(this.statusLight);
    this.contact = contactShadow(this.fp.length, this.fp.width);
    this.visual.add(this.contact);

    this.visual.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = !m.userData.noShadow;
        m.receiveShadow = true;
      }
    });
    scene.add(this.visual);
  }

  /** Dark rubber rollers on the capture face; guide overlays remain optional. */
  private buildGroundIntake(side: 1 | -1, dark: THREE.Material, yaw: number | undefined): void {
    const c = this.config;
    const L = yaw===undefined?this.fp.length:Math.abs(Math.cos(yaw))*this.fp.length+Math.abs(Math.sin(yaw))*this.fp.width;
    const crossSpan=yaw===undefined?this.fp.width:Math.abs(Math.sin(yaw))*this.fp.length+Math.abs(Math.cos(yaw))*this.fp.width;
    const bt = c.bumperThickness;
    const rubber = new THREE.MeshStandardMaterial({ color: 0x191d20, roughness: .92 });
    const w = Math.min(c.intake.width, crossSpan - 0.04);
    const edge = L / 2;
    const g = new THREE.Group();g.name='ground-intake-guide';
    if(yaw!==undefined)g.rotation.y=yaw-(side<0?Math.PI:0);
    // Roller bar (two stacked drums, like a real under-bumper roller pair).
    for (const [dx, dy] of [[0.035, 0.085], [0.0, 0.14]] as const) {
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, w, 14), rubber);
      roller.rotation.x = Math.PI / 2;
      roller.position.set(side * (edge + dx), dy, 0);
      g.add(roller);
      this.addPart('intakeRollers', roller);
    }
    // Arms from the roller ends back to the frame.
    for (const sz of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(bt + 0.05, 0.035, 0.03), dark);
      arm.position.set(side * (edge - bt / 2 + 0.015), 0.115, sz * (w / 2 - 0.015));
      g.add(arm);
      this.addPart('intakeRollers', arm);
    }
    // Capture zone on the carpet (the same strip `groundMouthContains` tests).
    const zone = new THREE.Mesh(
      new THREE.PlaneGeometry(c.intake.reach, c.intake.width),
      new THREE.MeshBasicMaterial({ color: 0xaab7c3, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    zone.rotation.x = -Math.PI / 2;
    zone.position.set(side * (edge + c.intake.reach / 2), 0.006, 0);
    zone.userData.noShadow = true;
    zone.visible = false;
    g.add(zone);
    this.intakeGuide.push(zone);
    // Inward chevrons on the zone: pieces get pulled toward the robot.
    const chevShape = new THREE.Shape();
    chevShape.moveTo(0.06, 0);
    chevShape.lineTo(-0.04, 0.1);
    chevShape.lineTo(-0.04, 0.06);
    chevShape.lineTo(0.02, 0);
    chevShape.lineTo(-0.04, -0.06);
    chevShape.lineTo(-0.04, -0.1);
    const chevGeo = new THREE.ShapeGeometry(chevShape);
    const chevMat = new THREE.MeshBasicMaterial({ color: 0xaab7c3, side: THREE.DoubleSide });
    for (let k = 0; k < 2; k++) {
      const chev = new THREE.Mesh(chevGeo, chevMat);
      chev.rotation.set(-Math.PI / 2, 0, side > 0 ? Math.PI : 0); // lies flat, tip toward the robot
      chev.position.set(side * (edge + c.intake.reach * (0.72 - k * 0.38)), 0.012, 0);
      chev.userData.noShadow = true;
      chev.visible = false;
      g.add(chev);
      this.intakeGuide.push(chev);
    }
    this.visual.add(g);
  }

  /** Funnel / hopper mouth for pieces fed from a human-player station: two flared plates above the bumper. */
  private buildFunnel(side: 1 | -1, alu: THREE.Material): void {
    const c = this.config;
    const mat = new THREE.MeshStandardMaterial({ color: 0x4aa3ff, roughness: 0.5, transparent: true, opacity: 0.75 });
    const mouth = Math.max(c.intake.width, 0.5);
    const y = Math.max(c.bumperTop + 0.05, c.height * 0.7);
    for (const sz of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.012), mat);
      plate.position.set(side * (this.fp.length / 2 - 0.04), y, sz * (mouth / 2 + 0.02));
      plate.rotation.y = side * sz * 0.35;
      this.visual.add(plate);
      this.addPart('funnel', plate);
    }
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, mouth + 0.06), alu);
    lip.position.set(side * (this.fp.length / 2 + 0.01), y - 0.09, 0);
    this.visual.add(lip);
    this.addPart('funnel', lip);
  }

  private addPart(part: ModelPart, ...objs: THREE.Object3D[]): void {
    const list = this.parts.get(part) ?? [];
    list.push(...objs);
    this.parts.set(part, list);
  }

  /** Where the team model holds a game piece (seasons parent their held-piece mesh here), if it has one. */
  get modelAlgaeGripScale(): [number, number, number] { return this.model?.algaeGripScale ?? [.94, 1.04, .68]; }

  get modelAlgaeGripThroat(): boolean { return this.model?.algaeGripThroat ?? false; }
  get modelAlgaeAnchor(): THREE.Object3D | undefined { return this.model?.algaeAnchor; }

  get modelCoralAxis(): [number,number,number] | undefined { return this.model?.coralAxis; }

  /** The team model's AMP mechanism (2024), if it says how the robot scores there. */
  get modelAmp(): AmpMechanism | undefined { return this.model?.amp; }

  get modelHeldAnchor(): THREE.Object3D | undefined {
    return this.model?.heldAnchor;
  }

  /** Where the team model's ground intake carries a piece (for handoff animations), if it has one. */
  get modelIntakeAnchor(): THREE.Object3D | undefined {
    return this.model?.intakeAnchor;
  }

  /** Model-specific floor-to-gripper path, in the robot frame. */
  get modelHandoffPath(): THREE.Vector3[] | undefined {
    return this.model?.flow?.handoff?.();
  }

  /** The robot's own chute from the station mouth to its end effector (robot frame). */
  get modelStationPath(): THREE.Vector3[] | undefined { return this.model?.flow?.station?.(); }

  /** Tube axis once the model's conveyor has turned a CORAL (robot frame), and where along it a buffered one waits. */
  get modelHandoffAxis(): [number, number, number] | undefined { return this.model?.flow?.handoffAxis; }
  get modelEntryAxis(): [number, number, number] | undefined { return this.model?.flow?.entryAxis; }
  get modelHandoffTurn(): [number, number] | undefined { return this.model?.flow?.handoffTurn; }
  get modelAlgaeFloor(): { route: THREE.Vector3[]; press: [number, number, number][] } | undefined { return this.model?.flow?.algaeFloor?.(); }
  get modelCoralBore(): boolean { return !!this.model?.coralBore; }
  get modelBufferAt(): number | undefined { return this.model?.flow?.bufferAt; }

  get modelHandoffStyle(): 'fold' | 'conveyor' | 'direct' | 'toss' | undefined { return this.model?.handoffStyle; }

  /** True when this robot's team model draws `part` itself (seasons hide their own version of it, e.g. the mast). */
  modelReplaces(part: ModelPart): boolean {
    return !!this.model?.replaces.includes(part);
  }

  /** Build the config's team model (if registered) and hide the generic parts it replaces. */
  private buildModel(mats: { dark: THREE.Material; alu: THREE.Material; bumper: THREE.Material }): void {
    const build = (robotModelBuilder(this.config.model) ?? robotModelBuilder(this.config.bodyModel));
    if (!build) return;
    const c = this.config;
    this.anim.hood = c.launcher.angle;
    this.modelMats = mats;
    this.modelStart = [this.visual.children.length, this.turret.children.length];
    this.model = build({
      config: c, alliance: this.alliance, fp: this.fp, visual: this.visual, turret: this.turret, mats,
      groundSide: groundSideSign(c), stationSide: stationSideSign(c),
    });
    for (const part of this.model.replaces) for (const o of this.parts.get(part) ?? []) o.visible = false;
    if (this.model.replaces.includes('hopper')) this.hopperFill.visible = false;
    this.fuelAnimations.length = 0;
    this.fuelPiles.length = 0;
    this.visual.traverse(o => {
      if (typeof o.userData.animateFuel === 'function') {
        this.fuelAnimations.push(o.userData.animateFuel);
        this.fuelPiles.push(o);
      }
    });
    // The main hopper first: it is the one that counts while the robot is empty.
    const size = (o: THREE.Object3D) => { const b = o.userData.fuelBin as { length: number; width: number; height: number } | undefined; return b ? b.length * b.width * b.height : 0; };
    this.fuelPiles.sort((p, q) => size(q) - size(p));
    this.wireFuelPiles();
  }

  /** How far below a low overhead's real underside the season's `overheadLimit` is set (half an inch, Rapier's spare). */
  static OVERHEAD_SPARE = 0.0127;
  /** Enabled at some point this match (deployed mechanisms stay out while disabled between periods). */
  private everEnabled = false;

  /** FUEL an uncovered hopper keeps taking after it is brim-full: the rest roll over the rim (see StowBay). */
  private static readonly OVERFLOW_ROOM = 4;
  /** Held FUEL as real physics bodies in the hopper (host / single-player). Null: the visual-only particle pile draws the load. */
  bay: StowBay | null = null;

  private piecePool: GamePiecePool | null = null;
  /** Make held FUEL the pool's own bodies. Skipped on multiplayer replicas and for robots with no FUEL hopper. */
  attachPool(pool: GamePiecePool): void {
    this.piecePool = pool;
    if (this.bay || !this.fuelPiles.length) return;
    this.measuredTop = -1; // a drawn-pile measurement no longer describes the load
    this.bay = new StowBay(this, pool);
    pool.bays.set(this.id, this.bay);
  }

  /**
   * Go back to the visual-only particle pile (what multiplayer replicas draw) while keeping every held FUEL held; the
   * pile is filled from the held count on the next visual sync.
   */
  detachPool(pool: GamePiecePool): void {
    if (!this.bay) return;
    this.bay.park();
    this.bay = null;
    pool.bays.delete(this.id);
    for (const pile of this.fuelPiles) pile.userData.setFuelCount?.(0);
  }

  /** This machine can't keep up with a simulated hopper: hold the FUEL in the cheapest pile from now on. */
  shedHopper(pool: GamePiecePool): void {
    this.detachPool(pool);
    // The full pile would first pour its load again around the drawn mechanisms: slow, and it heaps balls over an open rim.
    this.setLightweight(true);
  }

  /** Which end of the robot the intake delivers to (the hopper mouth): -1 back, +1 front. */
  fuelIntakeSide(): number {
    const c = this.config;
    return c.intake.enabled && c.intake.ground !== false ? groundSideSign(c) : stationSideSign(c);
  }

  /** Robot-frame matrix of `o` from its nodes' live transforms (cached matrices go stale where nothing renders). */
  private liveMatrix(o: THREE.Object3D): THREE.Matrix4 {
    const out = new THREE.Matrix4(), m = new THREE.Matrix4();
    for (let p: THREE.Object3D | null = o; p && p !== this.visual; p = p.parent) out.premultiply(p.matrixAutoUpdate ? m.compose(p.position, p.quaternion, p.scale) : p.matrix);
    return out;
  }

  /** Robot-frame point where the indexer takes a ball out of the hopper: the start of the model's feed path, or null. */
  feedEntry(shot = 0): THREE.Vector3 | null {
    const path = this.model?.flow?.feed?.(shot);
    return path && path.length ? path[0].clone() : null;
  }

  /**
   * Robot-frame x span of the hopper floor that conveys FUEL toward the indexer: the model's feed rollers (a roller
   * floor), or null when the model doesn't say (then the whole floor is driven, as on most REBUILT hoppers).
   */
  drivenFloorSpan(): [number, number] | null {
    const mech = this.model?.mech, rollers = mech?.rollers.filter(r => r.run !== 'intake') ?? [];
    if (!rollers.length && !mech?.rotor) return null;
    let lo = Infinity, hi = -Infinity;
    const v = new THREE.Vector3();
    for (const r of rollers) {
      v.set(...(r.at ?? [0, 0, 0])).applyMatrix4(this.liveMatrix(r.node));
      lo = Math.min(lo, v.x); hi = Math.max(hi, v.x);
    }
    // A dye rotor is a driven floor across its whole plate.
    if (mech?.rotor) {
      v.set(0, 0, 0).applyMatrix4(this.liveMatrix(mech.rotor.node));
      lo = Math.min(lo, v.x - mech.rotor.radius); hi = Math.max(hi, v.x + mech.rotor.radius);
    }
    return [lo, hi];
  }

  /**
   * The model's intake rollers as robot-frame segments (axis point, unit direction, tread radius, length), with whether
   * each captures field FUEL by contact and whether it is running now. Empty when the model has no roller hooks.
   */
  intakeRollers(): { c: THREE.Vector3; u: THREE.Vector3; radius: number; length: number; capture: boolean; on: boolean }[] {
    const rollers = this.model?.mech?.rollers.filter(r => r.run !== 'feed') ?? [];
    const on = this.enabled && this.lastCommand.intake && this.climbPhase === 'none' && !this.tippedOver;
    if (!rollers.length) return this.mouthRoller(on);
    const q = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3();
    return rollers.map(r => {
      const m = this.liveMatrix(r.node);
      m.decompose(t, q, s);
      const axis = r.axis ?? 'z';
      return { c: new THREE.Vector3(...(r.at ?? [0, 0, 0])).applyMatrix4(m), u: new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0).applyQuaternion(q),
        radius: r.radius ?? 0.03, length: r.length ?? 0.6, capture: !!r.capture, on: on || r.run === 'both' && !!this.bay?.feedingIndexer };
    });
  }

  /**
   * A model without roller hooks: its floor intake's front roller, a bar across the intake width at the mouth (the
   * strip `groundMouthContains` tests), at ball-centre height. Balls touching it are caught; the intake lane carries
   * them from there (StowBay).
   */
  private mouthRoller(on: boolean): { c: THREE.Vector3; u: THREE.Vector3; radius: number; length: number; capture: boolean; on: boolean }[] {
    const c = this.config;
    if (!c.intake.enabled || c.intake.ground === false) return [];
    const yaw = c.intake.groundYaw, side = groundSideSign(c), r = this._projectile.radius;
    const along = yaw === undefined ? new THREE.Vector3(side, 0, 0) : new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const across = yaw === undefined ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const edge = yaw === undefined ? this.fp.length / 2 : (Math.abs(Math.cos(yaw)) * this.fp.length + Math.abs(Math.sin(yaw)) * this.fp.width) / 2;
    const reach = c.intake.reach, grip = 0.015;
    // The bar covers the mouth strip from just inside the bumper face (-6 cm) to the full reach.
    const radius = Math.max(0.015, (reach + 0.06) / 2 - r - grip);
    // Pulled in while it shoots, the intake is not out there to touch anything.
    if (this.model?.shootIntake && (this.anim.out ?? 1) < 0.7) on = false;
    const height = r - this.body.translation().y;
    return [{ c: along.multiplyScalar(edge + (reach - 0.06) / 2).setY(height), u: across, radius, length: c.intake.width, capture: true, on }];
  }

  /** The model declares its own roller positions (mechanism hooks). */
  get hasRollerHooks(): boolean { return !!this.model?.mech?.rollers.some(r => r.run !== 'feed'); }

  /** Floor FUEL comes in only by touching a running intake roller (every real-body hopper with a ground intake). */
  get capturesByContact(): boolean { return !!this.bay && this.config.intake.enabled && this.config.intake.ground !== false; }


  /** Collider radius of held FUEL as a fraction of the real ball, when the model declares one (`mech.packRadius`). */
  get packRadius(): number | undefined { const m = this.model?.mech; return m ? m.packRadius ?? FUEL_PACK_RADIUS : undefined; }

  /**
   * The model's spinning hopper floors in the robot frame: centre, radius and how fast the drawn plate is turning about
   * the vertical right now (rad/s, + = counter-clockwise from above). Empty when it has none.
   */
  floorRotors(): { x: number; z: number; radius: number; rate: number; inward: number }[] {
    return this.rotorSpecs.map((rotor, i) => {
      const v = new THREE.Vector3().applyMatrix4(this.liveMatrix(rotor.node));
      return { x: v.x, z: v.z, radius: rotor.radius, rate: this.rotorRates[i] ?? 0, inward: rotor.inward ?? 0 };
    });
  }
  floorBelts(): FloorBelt[] { return this.model?.mech?.belts ?? []; }
  rotorNodes(): THREE.Object3D[] { return this.rotorSpecs.map(r => r.node); }
  get hasFloorRotor(): boolean { return this.rotorSpecs.length > 0; }

  private get rotorSpecs(): FloorRotor[] {
    const spec = this.model?.mech?.rotor ?? this.model?.floorRotor;
    return !spec ? [] : Array.isArray(spec) ? spec : [spec];
  }
  private readonly rotorRates: number[] = [];
  private readonly rotorPose: THREE.Matrix4[] = [];

  /** Measure how fast each drawn rotor turned over the last animation step: that is what carries the FUEL on it. */
  private trackRotors(dt: number): void {
    this.rotorSpecs.forEach((rotor, i) => {
      const now = this.liveMatrix(rotor.node), last = this.rotorPose[i];
      if (last && dt > 0) {
        const e = now.clone().multiply(last.clone().invert()).elements;
        this.rotorRates[i] = Math.atan2(e[8], e[0]) / dt;
      }
      if (!last || dt > 0) this.rotorPose[i] = now;
    });
  }

  /**
   * Where a stretching net is tied (robot frame): the model's own net area when it gives one (following its bin, or its
   * sliding extension), otherwise the live hopper itself, slide-out sections included, so the net always covers the
   * whole opening it is tied round.
   */
  liveNetArea(): { cx: number; sx: number; sz: number } {
    const cadArea = this.visual.userData.hopperNetProfile?.area;
    if (cadArea) return cadArea;
    const c = this.config, area = hopperNetArea(c), bin = c.hopperExpansion?.area && this.fuelPiles[0]?.userData.fuelBin;
    const extension = this.visual.userData.netIntakeExtension;
    if (bin) return { cx: bin.x, sx: bin.length / 2, sz: bin.width / 2 };
    if (c.hopperExpansion?.area) return { cx: area.cx + (extension?.side ?? 0) * (extension?.length ?? 0) / 2, sx: area.sx + (extension?.length ?? 0) / 2, sz: area.sz };
    const cav = this.hopperBox();
    return cav ? { cx: (cav.min.x + cav.max.x) / 2, sx: (cav.max.x - cav.min.x) / 2, sz: (cav.max.z - cav.min.z) / 2 } : area;
  }

  /** Collars a stretching net is tied round: every mechanism that stands through it at rim height. */
  private netOpenings(rim: number): { x: number; z: number; radius: number }[] {
    const radius = this.visual.userData.hopperNetProfile?.openingRadius ?? 0;
    return ((this.visual.userData.fuelKeepouts ?? []) as FuelKeepout[]).filter(o => o.top >= rim && o.bottom <= rim).map(o => ({ x: o.x, z: o.z, radius: Math.max(o.radius, radius) }));
  }

  /**
   * Under a stretching net, the highest a ball top may reach at (x, z): the rim plus the net's dome over the live net
   * area, never steeper than the drawn fabric rises from its ties (the same surface `updateHopperNet` draws). Null
   * without a stretching net.
   */
  netCeilingFn(): ((x: number, z: number) => number) | null {
    if (!this.hopperNet) return null;
    const c = this.config, { cx, sx, sz } = this.liveNetArea();
    const rim = this.visual.userData.hopperNetProfile?.rim ?? c.height;
    this.netLift ??= netDomeLift(c, rim);
    const lift = this.netLift, openings = this.netOpenings(rim), chamfer = this.visual.userData.hopperChamfer as HopperChamfer | undefined, R = Robot.NET_FUEL_R;
    return (x, z) => {
      const u = (x - cx) / sx, v = z / sz;
      if (Math.abs(u) >= 1 || Math.abs(v) >= 1) return rim;
      let edge = Math.min((1 - Math.abs(u)) * sx, (1 - Math.abs(v)) * sz);
      for (const o of openings) edge = Math.min(edge, Math.max(0, Math.hypot(x - o.x, z - o.z) - o.radius));
      if (chamfer) edge = Math.min(edge, Math.max(0, (chamfer.hx + chamfer.hz - chamfer.cut - chamfer.fixedSide * x - Math.abs(z)) * Math.SQRT1_2));
      // Closer to a tie than its own radius, a ball can only bulge up as far as its shoulder stays under the tie line.
      const shoulder = edge < R ? R - Math.sqrt(R * R - edge * edge) - 0.012 : Infinity;
      return rim + Math.min(lift(u, v), 1.6 * edge, shoulder);
    };
  }

  /**
   * Robot-frame roof over (x, z) from the active bins' own ceilings (1678's sloped roof, the low deck over a turret),
   * or Infinity where none applies; a stretching net's dome comes from `netCeilingFn` instead. One function per pass.
   */
  hopperCeilingFn(): (x: number, z: number) => number {
    const net = this.netCeilingFn();
    const bins = this.fuelPiles.filter(p => p.userData.fuelRequestedFill > 0);
    const list: { inv: THREE.Matrix4; dy: number; ceiling: (x: number, z: number) => number }[] = [];
    // A net's bins carry the config-area dome; the live net replaces it (mechanism decks still apply below it).
    for (const mesh of bins.length ? bins : this.fuelPiles.slice(0, 1)) {
      const ceiling = mesh.userData.fuelCeiling as ((x: number, z: number) => number) | undefined;
      if (!ceiling || (net && (ceiling as { setStretch?: unknown }).setStretch)) continue;
      const m = this.liveMatrix(mesh);
      list.push({ inv: m.clone().invert(), dy: m.elements[13], ceiling });
    }
    const v = new THREE.Vector3();
    return (x, z) => {
      let roof = net ? net(x, z) : list.length ? -Infinity : Infinity;
      if (list.length) {
        let bins = -Infinity;
        for (const b of list) { v.set(x, 0, z).applyMatrix4(b.inv); bins = Math.max(bins, b.ceiling(v.x, v.z) + b.dy); }
        roof = net ? Math.min(roof, bins) : bins;
      }
      return roof;
    };
  }

  /**
   * Robot-frame floor under (x, z) from the active bins' own floor profiles (`userData.fuelFloor`, e.g. 604's tray over
   * its intake), or -Infinity where none is declared. One function per physics pass.
   */
  hopperFloorFn(): (x: number, z: number) => number {
    const bins = this.fuelPiles.filter(p => p.userData.fuelRequestedFill > 0);
    const list: { inv: THREE.Matrix4; dy: number; floor: (x: number, z: number) => number }[] = [];
    for (const mesh of bins.length ? bins : this.fuelPiles.slice(0, 1)) {
      const floor = mesh.userData.fuelFloor as ((x: number, z: number) => number) | undefined;
      if (!floor) continue;
      const m = this.liveMatrix(mesh);
      list.push({ inv: m.clone().invert(), dy: m.elements[13], floor });
    }
    // A section run out over the bumper lies on top of it: the floor climbs to the bumper's top at the frame's edge.
    const edge = this.config.frameLength / 2, deck = this.config.bumperTop + 0.006, side = groundSideSign(this.config);
    const slides = this.fuelPiles.length > 1; // imported CAD hoppers are one bin with the drawn floor as a collider
    const over = (x: number) => { const d = x * side - edge; return !slides || d < -FLOOR_RAMP ? -Infinity : deck + Math.min(0, d) * (this.config.bumperTop - this.config.bumperBottom) / FLOOR_RAMP; };
    if (!list.length) return over;
    const v = new THREE.Vector3();
    return (x, z) => {
      let y = over(x);
      for (const b of list) { v.set(x, 0, z).applyMatrix4(b.inv); y = Math.max(y, b.floor(v.x, v.z) + b.dy); }
      return y;
    };
  }

  /** Room for FUEL in every hopper bin the model declares, slides out (m³): less the cut-off corners and the turret column. */
  get hopperVolume(): number {
    const { fuelOutline, fuelKeepouts } = this.visual.userData as { fuelOutline?: [number, number][]; fuelKeepouts?: { radius: number; radiusTop?: number; flat?: boolean; bottom: number; top: number }[] };
    let area = 0;
    for (let i = 0; i < (fuelOutline?.length ?? 0); i++) { const a = fuelOutline![i], b = fuelOutline![(i + 1) % fuelOutline!.length]; area += (a[0] * b[1] - b[0] * a[1]) / 2; }
    return this.fuelPiles.reduce((sum, p, i) => {
      const b = p.userData.fuelBin as { length: number; width: number; height: number; y0: number } | undefined;
      if (!b) return sum;
      if (i) return sum + b.length * b.width * b.height;
      const columns = (fuelKeepouts ?? []).reduce((v, k) => v + (k.flat ? 0 : Math.PI * ((k.radius + (k.radiusTop ?? k.radius)) / 2) ** 2 * Math.max(0, Math.min(k.top, b.y0 + b.height) - Math.max(k.bottom, b.y0))), 0);
      return sum + Math.min(Math.abs(area) || Infinity, b.length * b.width) * b.height - Math.min(columns, 0.4 * b.length * b.width * b.height);
    }, 0);
  }

  /** Box in the robot frame that the active FUEL bins (main plus deployed extensions) enclose. */
  fuelCavity(): Cavity | null {
    const cav = this.hopperBox(), throat = this.visual.userData.hopperThroat as HopperThroat | undefined;
    if (cav && throat) { // it runs on under the kicker, as far as the feeder's front
      cav.throat = throat;
      cav.min.y = Math.min(...throat.floor.map(p => p[1]));
      cav.max.x = throat.to;
    }
    return cav;
  }

  /** An empty hopper has no section in use: before FUEL is put straight into it, open the ones that are out now. */
  openBins(): void {
    if (this.fuelPiles.some(p => p.userData.fuelRequestedFill > 0)) return;
    this.model?.update({ ...this.anim, dt: 0, fill: 0.1 });
  }

  /** The hopper's own box, up to the wall in front of the feeder. */
  private hopperBox(): Cavity | null {
    const active = this.fuelPiles.filter(p => p.userData.fuelRequestedFill > 0);
    const bins = active.length ? active : this.fuelPiles.slice(0, 1);
    const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const v = new THREE.Vector3();
    for (const pile of bins) {
      const b = pile.userData.fuelBin as { x: number; y0: number; length: number; width: number; height: number } | undefined;
      if (!b) continue;
      const m = this.liveMatrix(pile);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [b.y0, b.y0 + b.height]) {
        v.set(b.x + sx * b.length / 2, y, sz * b.width / 2).applyMatrix4(m);
        min.min(v); max.max(v);
      }
    }
    // Covered net loads use the same count-dependent roof as their drawn net and clearance collider.
    // A stretching net lets the load rise to the net's full stretch; the balls decide how far it actually bulges.
    for (const rotor of this.rotorSpecs) if (rotor.deck !== undefined) min.y = Math.max(min.y, this.liveMatrix(rotor.node).elements[13] + rotor.deck);
    if (this.hopperNet) max.y = Math.min(max.y, (this.config.hopperExpansion?.fullHeight ?? max.y) - .006);
    return Number.isFinite(min.x) ? { min, max, open: this.openHopper, keepouts: this.visual.userData.fuelKeepouts, chamfer:this.visual.userData.hopperChamfer, outline:this.visual.userData.fuelOutline } : null;
  }

  /** One conserved load across main and deployed extension bins. */
  private distributeFuel(): void {
    if (!this.fuelPiles.length) return;
    if (this.bay) {
      // The pool's own bodies are the load: the particle piles stay empty.
      for (const pile of this.fuelPiles) pile.userData.setFuelCount?.(0);
      return;
    }
    const bins = this.fuelPiles.filter(b => b.userData.fuelRequestedFill > 0) as THREE.InstancedMesh[];
    const load = Math.max(0, this.held.length - this.piecesInTransit);
    // Retracting sections drain their existing particles into the main cavity in the same world positions.
    for (const source of this.fuelPiles as THREE.InstancedMesh[]) {
      if (bins.includes(source)) continue;
      const surface = source.userData.fuelSurface?.();
      if (load && bins.length && surface) for (let i = 0; i < surface.count; i++) {
        const point = bins[0].worldToLocal(source.localToWorld(new THREE.Vector3().fromArray(surface.positions, i * 3)));
        bins[0].userData.receiveFuel(point);
      }
      source.userData.setFuelCount?.(0);
    }
    if (!bins.length) return;
    const counts = bins.map(b => b.count);
    let current = counts.reduce((n,c) => n+c,0);
    if (current === 0 && load > 1) {
      // Preloads have no intake history. Allocate once; subsequent shots retain particle identities.
      const slots = bins.reduce((n,b) => n+b.userData.fuelSlots,0);
      let remaining = load;
      for (let i=0; i<bins.length; i++) {
        counts[i] = Math.min(bins[i].userData.fuelSlots, i===bins.length-1 ? remaining : Math.round(load*bins[i].userData.fuelSlots/slots));
        remaining -= counts[i];
      }
      current = counts.reduce((n,c)=>n+c,0);
    }
    while (current < load) {
      let i = bins.findIndex((b,j) => b.userData.fuelPendingArrival && counts[j] < b.userData.fuelSlots);
      if (i<0) i=bins.findIndex((b,j)=>counts[j]<b.userData.fuelSlots);
      if (i<0 && this.openHopper && counts[0]===bins[0].userData.fuelSlots) i=0;
      if (i<0) break;
      counts[i]++; current++; bins[i].userData.fuelPendingArrival = false;
    }
    // A section that has just slid out starts empty: the heap beside it tumbles in, a ball at a time.
    if (bins.length > 1 && current === load && load > 1) {
      const full = (i: number) => counts[i] / Math.max(1, bins[i].userData.fuelSlots);
      let hi = 0, lo = 0;
      for (let i = 1; i < bins.length; i++) { if (full(i) > full(hi)) hi = i; if (full(i) < full(lo)) lo = i; }
      if (full(hi) - full(lo) > .15) { counts[hi]--; counts[lo]++; }
    }
    while (current > load) {
      const i=counts.findIndex(n=>n>0);
      if(i<0)break;
      counts[i]--;current--;
    }
    bins.forEach((b,i)=>b.userData.setFuelCount(counts[i]));
  }

  /** True when the loose FUEL sits in a bin with no lid: nets / covers (and non-FUEL robots) keep it in. */
  get openHopper(): boolean {
    const c = this.config;
    const netted = c.hopperCovered || !!c.hopperExpansion;
    return c.launcher.enabled && c.hopperCapacity > 1 && !netted;
  }

  /** Pieces that went over the hopper rim and are waiting for the sim to turn them back into field pieces. */
  readonly spilled: { idx: number; pos: THREE.Vector3; vel: THREE.Vector3 }[] = [];

  /** Per-world visual budget, also reapplied if a robot model is rebuilt or merged. */
  private lightweight = false;
  setLightweight(enabled: boolean): void {
    this.lightweight = enabled;
    this.wireFuelPiles();
  }

  private wireFuelPiles(): void {
    const open = this.openHopper;
    if (this.statusLight) this.statusLight.userData.fuelNoContact = true;
    for (const guide of this.intakeGuide) guide.userData.fuelNoContact = true;
    let cad = false;
    this.visual.traverse(o => { if (o.userData.cadModel || o.userData.cadDonor) cad = true; });
    this.visual.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      for (let part: THREE.Object3D | null = o; part && part !== this.visual; part = part.parent) {
        if (part.userData.cadModel || part.userData.cadDonor || part.userData.fuelStructure) o.userData.fuelCadContact = true;
        if (part.userData.fuelDrivenSurface) o.userData.fuelDrivenSurface = true;
        if (/(?:intake|feeder|serializer|flywheel)/i.test(part.name)) o.userData.fuelDrivenSurface = true;
      }
    });
    this.visual.userData.fuelCadContacts = cad || this.fuelPiles.length > 0;
    for (const pile of this.fuelPiles) {
      if (pile.userData.fuelPile) pile.userData.fuelPile.lite = this.lightweight;
      pile.userData.fuelManagedCount = true;
      pile.userData.setFuelOpen?.(open);
      pile.userData.bindFuelClearance?.(this.lightweight ? undefined : this.visual);
      pile.userData.setFuelIntakeSide?.(groundSideSign(this.config));
      if (!this.lightweight && (Robot.CAD_FUEL_CONTACTS || this.config.model==='aimbot-3256')) pile.userData.bindFuelContacts?.(this.visual, true);
      pile.userData.fuelEscape = (mesh: THREE.Object3D, x: number, y: number, z: number, vx: number, vy: number, vz: number) => this.fuelEscaped(mesh, x, y, z, vx, vy, vz);
    }
  }

  /**
   * A ball in the hopper's particle pile rose above the rim (the chassis tilted, was jolted, or is upside down): it
   * leaves the robot where it is, carrying the chassis' own motion plus its own, and falls under normal physics.
   * Nothing is thrown: if the robot is level and still, nothing ever gets here.
   */
  private fuelEscaped(mesh: THREE.Object3D, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const idx = this.held[this.held.length - 1];
    if (idx === undefined || idx < 0) return; // replicas hold placeholders: only the host spills real pieces
    this.held.pop();
    this.visual.updateMatrixWorld(true);
    const local = this.visual.worldToLocal(mesh.localToWorld(new THREE.Vector3(x, y, z)));
    const pos = this.visual.localToWorld(local);
    const t = this.body.translation(), lin = this.body.linvel(), ang = this.body.angvel();
    const arm = pos.clone().sub(new THREE.Vector3(t.x, t.y, t.z));
    const vel = new THREE.Vector3(vx, vy, vz).applyQuaternion(this.visual.quaternion)
      .add(new THREE.Vector3(lin.x, lin.y, lin.z)).add(new THREE.Vector3(ang.x, ang.y, ang.z).cross(arm));
    this.spilled.push({ idx, pos, vel });
  }

  /**
   * Render optimization (call once, after the robot is set up for the match): bake every part that never moves
   * into one mesh per material per rigid group, cutting a team model from ~200 draw calls to a few dozen. Which
   * parts move is measured, not guessed: a throwaway copy of the team model is run through every animation state
   * and any node whose transform or visibility changes stays separate. Falls back to merging only the generic
   * parts if the copy's structure doesn't match.
   */
  optimizeVisual(): { before: number; after: number } {
    const dynamic = this.movingParts();
    if (this.fuelPiles.length && !this.lightweight) this.mechanism(); // needs the parts as the model built them
    // Small parts don't need to cast shadows (bolts, wires, decals): the shadow pass is a second draw of everything.
    this.visual.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.castShadow) return;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const sc = m.getWorldScale(this.flowScale);
      if (m.geometry.boundingSphere!.radius * Math.max(sc.x, sc.y, sc.z) < 0.035) m.castShadow = false;
    });
    const result = mergeStatic(this.visual, dynamic);
    this.wireFuelPiles(); // Contact surfaces must refer to the final merged render geometry.
    return result;
  }
  private moving: Set<THREE.Object3D> | null = null;
  /** Every node that moves on its own (measured, see `probeModelDynamics`). Ask before the visual is merged. */
  private movingParts(): Set<THREE.Object3D> {
    if (this.moving) return this.moving;
    const dynamic = new Set<THREE.Object3D>([this.turret, this.climberArm, this.hopperFill, this.statusLight, ...this.netFuel]);
    for (const o of this.intakeGuide) o.userData.keep = true;
    if (this.model && !this.probeModelDynamics(dynamic)) {
      // Unknown which model parts move: keep every one as it is (a joint left out would be baked into its parent).
      for (const o of [...this.visual.children.slice(this.modelStart[0]), ...this.turret.children.slice(this.modelStart[1])]) o.traverse((n) => dynamic.add(n));
    }
    return this.moving = dynamic;
  }

  private mechanismCache: MechanismGroup[] | null = null;
  /** The drawn mechanisms as collision shapes for held FUEL (see mechanism.ts). */
  mechanism(): MechanismGroup[] {
    if (this.mechanismCache) return this.mechanismCache;
    const c = this.config, cav = this.fuelCavity(), hx = c.frameLength / 2 + 0.32, hz = c.frameWidth / 2 + 0.05;
    const zone = new THREE.Box3(new THREE.Vector3(-hx, (cav?.min.y ?? c.bumperTop) - 0.02, -hz), new THREE.Vector3(hx, (cav?.max.y ?? c.height) + 0.12, hz));
    const columns = cav?.keepouts ?? [], throat = this.visual.userData.hopperThroat as HopperThroat | undefined;
    const nodes: THREE.Object3D[] = [], moving = this.movingParts();
    this.visual.traverse(o => nodes.push(o));
    const key = [JSON.stringify([c, this.alliance, zone, columns, throat ?? null]), nodes.map(o => moving.has(o) ? 1 : 0).join(''), modelDigest(nodes, true)].join('|');
    const known = MECHANISMS.get(key);
    if (known) return this.mechanismCache = known.map(({ at, ...g }) => ({ ...g, node: at < 0 ? null : nodes[at] }));
    this.mechanismCache = mechanismGroups(this.visual, moving, zone,
      // The driven floor is one smooth surface over its rollers (see `HopperThroat`).
      p => (!!throat && p.y < throatFloor(throat, p.x) + 0.012) || columns.some(k => p.y > k.bottom && p.y < k.top && Math.hypot(p.x - k.x, p.z - k.z) < Math.min(k.radius, k.radiusTop ?? k.radius) - 0.01));
    MECHANISMS.set(key, this.mechanismCache.map(({ node, ...g }) => ({ ...g, at: node ? nodes.indexOf(node) : -1 })));
    return this.mechanismCache;
  }
  /** Is a node (and everything above it) switched on, and where is it now (robot frame)? */
  partPose(o: THREE.Object3D): THREE.Matrix4 | null {
    for (let p: THREE.Object3D | null = o; p && p !== this.visual; p = p.parent) if (!p.visible) return null;
    return this.liveMatrix(o);
  }
  private modelMats: { dark: THREE.Material; alu: THREE.Material; bumper: THREE.Material } | null = null;
  private modelStart: [number, number] = [0, 0];
  private readonly flowScale = new THREE.Vector3();

  /** Build a second copy of the team model, animate it through every state, and mark the real nodes that move. */
  private probeModelDynamics(dynamic: Set<THREE.Object3D>): boolean {
    const build = (robotModelBuilder(this.config.model) ?? robotModelBuilder(this.config.bodyModel));
    if (!build || !this.modelMats) return false;
    const c = this.config;
    const own = [...this.visual.children.slice(this.modelStart[0]), ...this.turret.children.slice(this.modelStart[1]).filter((o) => !o.userData.flowToken)];
    const parts: THREE.Object3D[] = [];
    for (const o of own) o.traverse((n) => parts.push(n));
    const key = JSON.stringify([c, this.alliance]) + modelDigest(parts, false);
    let moved = MOVING_PARTS.get(key);
    if (!moved) {
      // Its own random numbers, so a robot behaves the same whether or not this was worked out before.
      const found = withPrivateRandom(() => this.probeMovedParts(build));
      if (!found) return false;
      moved = parts.flatMap((o, i) => found.has(o) ? [i] : []);
      MOVING_PARTS.set(key, moved);
    }
    for (const i of moved) dynamic.add(parts[i]);
    return true;
  }

  /** The real nodes whose copies move in some state, or null when the copy's structure doesn't match. */
  private probeMovedParts(build: RobotModelBuilder): Set<THREE.Object3D> | null {
    const c = this.config;
    const visual = new THREE.Group();
    const turret = new THREE.Group();
    let model: RobotModel;
    try {
      model = build({ config: c, alliance: this.alliance, fp: this.fp, visual, turret, mats: this.modelMats!, groundSide: groundSideSign(c), stationSide: stationSideSign(c) });
    } catch {
      return null;
    }
    // Pair probe nodes with the real ones (same builder, same structure).
    const pairs = new Map<THREE.Object3D, THREE.Object3D>();
    const pair = (a: THREE.Object3D[], b: THREE.Object3D[]): boolean => {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        if (a[i].type !== b[i].type) return false;
        pairs.set(a[i], b[i]);
        if (!pair(a[i].children, b[i].children)) return false;
      }
      return true;
    };
    const realVisual = this.visual.children.slice(this.modelStart[0], this.modelStart[0] + visual.children.length);
    const realTurret = this.turret.children.slice(this.modelStart[1]).filter((o) => !o.userData.flowToken);
    if (!pair(visual.children, realVisual) || !pair(turret.children, realTurret)) return null;
    const base = poseSnapshot(visual);
    for (const [k, v] of poseSnapshot(turret)) base.set(k, v);
    const real = new Set<THREE.Object3D>();
    for (const o of movedNodes(model, base, c.launcher.angle)) if (pairs.has(o)) real.add(pairs.get(o)!);
    return real;
  }

  /** REBUILT's custom/generic robots also carry individual round FUEL rather than a solid fill block. */
  enableRoundHopper(): void {
    if (this.roundHopper || this.modelReplaces('hopper')) return;
    const c = this.config;
    const group = new THREE.Group();
    this.visual.add(group);
    this.roundHopper = fillBlock(group, { x: -c.frameLength * 0.05, y0: c.bumperTop,
      length: c.frameLength * 0.84, width: c.frameWidth * 0.92,
      height: Math.max(0.08, c.height - c.bumperTop - 0.08), color: 0xf7cd1c, capacity: c.hopperCapacity });
    this.hopperFill.visible = false;
    group.traverse(o => {
      if (typeof o.userData.animateFuel === 'function') {
        this.fuelAnimations.push(o.userData.animateFuel);
        this.fuelPiles.push(o);
      }
    });
    this.wireFuelPiles();
  }

  /** Select the active bin nearest the intake path (including deployed hopper extensions). */
  private fuelEntry(hint: THREE.Vector3): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null, distance = Infinity;
    const active = this.fuelPiles.some(p => p.userData.fuelRequestedFill > 0);
    for (const pile of this.fuelPiles) {
      if (active ? !(pile.userData.fuelRequestedFill > 0) : pile !== this.fuelPiles[0]) continue;
      const local = pile.worldToLocal(this.visual.localToWorld(hint.clone()));
      const entry: THREE.Vector3 = pile.userData.fuelEntry(local);
      this.visual.worldToLocal(pile.localToWorld(entry));
      const d = entry.distanceToSquared(hint);
      if (d < distance) { best = entry; distance = d; }
    }
    return best;
  }

  private receiveFuel(position: THREE.Vector3): void {
    let best: THREE.Object3D | null = null, entry: THREE.Vector3 | null = null, distance = Infinity;
    const active = this.fuelPiles.some(p => p.userData.fuelRequestedFill > 0);
    for (const pile of this.fuelPiles) {
      if (active ? !(pile.userData.fuelRequestedFill > 0) : pile !== this.fuelPiles[0]) continue;
      const local = pile.worldToLocal(this.visual.localToWorld(position.clone()));
      const nearby: THREE.Vector3 = pile.userData.fuelEntry(local);
      const d = nearby.distanceToSquared(local);
      if (d < distance) { best = pile; entry = local; distance = d; }
    }
    if (best && entry) { best.userData.receiveFuel(entry); best.userData.fuelPendingArrival = true; }
  }

  /** Seconds of mechanism motion the physics loop has done since the last drawn frame. */
  private simAnimated = 0;
  /** Advance the team model's animation (each physics step, and from syncVisual for any time physics didn't cover). */
  private animateModel(frameDt?: number, simulation = false): void {
    if (simulation) this.simAnimated = Math.min(0.25, this.simAnimated + (frameDt ?? 0));
    else if (this.scoringSimulated && this.netAct === null) {
      // The physics loop already moved every joint and roller through this time (advanceScoringMechanisms). Moving them
      // again for the drawn frame ran mechanisms at double speed, and a frame with no time in it snapped them to target.
      const left = frameDt === undefined ? 0 : frameDt - this.simAnimated;
      this.simAnimated = 0;
      if (left < 1e-4) {
        this.anim.fill = clamp((this.held.length - this.piecesInTransit) / Math.max(1, this.config.hopperCapacity), 0, 1);
        this.distributeFuel();
        for (const animate of this.fuelAnimations) animate({ ...this.anim, dt: frameDt ?? this.physics.dt });
        return;
      }
      frameDt = left;
    }
    const model = this.model;
    if (this.genericHood) this.poseGenericHood(frameDt ?? this.physics.dt);
    if (!model && !this.roundHopper) return;
    const now = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
    const a = this.anim;
    a.dt = frameDt ?? (this.lastFrame < 0 ? 0 : clamp(now - this.lastFrame, 0, 0.1));
    this.lastFrame = now;
    a.time += a.dt;
    a.enabled = this.enabled;
    if (this.enabled) this.everEnabled = true;
    a.deployed = this.everEnabled;
    const act = this.netAct ?? this.actBits();
    if (this.netAct !== null && this.manualHopper) this.hopperRaised = (act & 4) !== 0;
    a.intaking = (act & 1) !== 0 && this.blockerDeploy === 0;
    a.passing = (act & 2) !== 0;
    a.amp = this.enabled ? (this.netAct !== null ? (act & 16) !== 0 : this.ampDeploy ?? undefined) : false;
    a.ampLoad = this.ampLoad;
    a.aiming = (act & 8) !== 0 && this.enabled;
    a.roofUp = this.roofUp;
    if (this.netAct !== null && this.config.shotBlocker) {
      // Replicas aren't driven: swing the blocker toward the host's state at the real deploy speed.
      this.blockerDeploy = clamp(this.blockerDeploy + ((act & 4) ? 1 : -1) * a.dt / this.config.shotBlocker.seconds, 0, 1);
      this.poseBlocker();
    }
    a.blocker = this.manualHopper ? Number(this.hopperRaised) : this.blockerDeploy;
    // A piece leaving the robot (shot, placed or fed) flashes the shooter / end effector.
    // An end effector ejecting a placement (REEFSCAPE `place.eject`) is already spinning its rollers out.
    if (this.held.length < this.lastHeld || (this.placeAnim?.eject ?? 0) > 0) a.firing = 1;
    this.lastHeld = this.held.length;
    a.firing = Math.max(0, a.firing - a.dt / 0.35);
    a.hood = this.shooterPitch;
    a.fill = clamp((this.held.length - this.piecesInTransit) / Math.max(1, this.config.hopperCapacity), 0, 1);
    a.out = this.shootingIntake(a);
    const progress = this.netAct !== null ? (this.replicaClimbProgress ?? this.climbProgress) : this.climbProgress;
    const target = this.climbPhase === 'none' ? (this.climbReady && this.config.model !== 'spectre-2910' && this.config.climber.maxLevel > 0 ? 1 : 0)
      : this.climbPhase === 'align' ? 1 : this.climbPhase === 'rise' ? 1 - .75 * progress
      : this.climbPhase === 'lower' ? 1 : .25;
    a.climb = a.dt > 0 ? target + (a.climb - target) * Math.exp(-6 * a.dt) : target;
    a.place = this.placeAnim;
    // Chassis-frame velocity for swerve module steering / wheel spin.
    const v = this.body.linvel();
    const r = this.body.rotation();
    this.tmp.set(v.x, 0, v.z).applyQuaternion(this.q.set(r.x, r.y, r.z, r.w).invert());
    a.vx = this.tmp.x;
    a.vz = this.tmp.z;
    a.omega = this.body.angvel().y;
    this.tmp.set(0, 1, 0).applyQuaternion(this.q); // this.q is already the inverse chassis rotation
    a.upx = this.tmp.x; a.upy = this.tmp.y; a.upz = this.tmp.z;
    // A hood that is still down when the robot gets under a low overhead (TRENCH arm) can't open there.
    if (this.hoodHeldDown()) { a.aiming = false; a.firing = 0; }
    else if (this.hoodLatched) a.hood = this.hoodLatchPitch; // hood already up against the arm: it stays where it is
    if (simulation) this.scoringModelReady = collectScoringReadiness(() => model?.update(a));
    else model?.update(a);
    if (this.bay) this.trackRotors(a.dt);
    if (!simulation) {
      this.distributeFuel();
      for (const animate of this.fuelAnimations) animate(a);
    }
  }

  /**
   * Dumper shooter: a flywheel housing as wide as the robot along the front edge, with one open chute per exit (the
   * dark gaps are where each stream of pieces leaves; see `launcherExitOffsets`).
   */
  private buildDumper(dark: THREE.Material, alu: THREE.Material): void {
    const c = this.config;
    const offsets = launcherExitOffsets(c);
    const exitY = Math.max(c.launcher.height, c.height) - 0.02;
    this.turret.position.set(c.frameLength * 0.4, exitY, 0);
    const w = c.frameWidth * 0.98;
    const housing = new THREE.MeshStandardMaterial({ color: 0x8c96a3, roughness: 0.5, transparent: true, opacity: 0.55 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, w), housing);
    body.position.set(-0.05, 0.0, 0);
    this.turret.add(body);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, w), alu);
    lip.position.set(0.06, -0.05, 0);
    this.turret.add(lip);
    // One glowing chute mouth per exit, where its stream of FUEL leaves.
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0xf7cd1c, emissive: 0xf7cd1c, emissiveIntensity: 0.45, roughness: 0.6 });
    for (const side of offsets) {
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.13), mouthMat);
      mouth.position.set(0.055, 0.0, -side);
      this.turret.add(mouth);
    }
    // Dividers between chutes.
    for (let i = 0; i < offsets.length - 1; i++) {
      const gap = (offsets[i] + offsets[i + 1]) / 2;
      const div = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.015), dark);
      div.position.set(-0.05, 0.0, -gap);
      this.turret.add(div);
    }
  }

  /** Dark shooter / scoring port plate on the front bumper, so front (score) vs. intake face is obvious. */
  private buildScoringFace(dark: THREE.Material): void {
    const c = this.config;
    if (!c.launcher.enabled && !c.placement?.enabled) return;
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.05, Math.min(this.fp.width * 0.45, 0.3)), dark);
    port.position.set(this.fp.length / 2 + 0.003, c.bumperTop + 0.045, 0);
    this.visual.add(port);
    this.addPart('chassis', port);
    // Forward arrow on the roof.
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 3), new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.6 }));
    arrow.rotation.set(0, 0, -Math.PI / 2);
    arrow.scale.set(1, 1, 0.25);
    arrow.position.set(c.frameLength * 0.38, c.height + 0.005, 0);
    this.visual.add(arrow);
    this.addPart('chassis', arrow);
  }

  // ───────────────────────── state accessors ─────────────────────────

  get footprint(): { length: number; width: number } {
    return this.fp;
  }

  get pose(): FieldPose {
    const t = this.body.translation();
    const f = this.frame.toField(t);
    return { x: f.x, y: f.y, yaw: yawFromQuat(this.body.rotation()) };
  }

  /** Height of the robot origin (bottom of wheels) above carpet. */
  get elevation(): number {
    return this.body.translation().y;
  }

  get fieldVelocity(): { vx: number; vy: number } {
    const v = this.body.linvel();
    return { vx: v.x, vy: -v.z };
  }

  get speed(): number {
    const v = this.body.linvel();
    return Math.hypot(v.x, v.z);
  }

  get isClimbing(): boolean {
    return this.climbPhase !== 'none';
  }

  get capacityLeft(): number {
    return Math.max(0, this.hopperCapacity - this.held.length);
  }

  /** Bumper footprint corners in field frame. */
  corners(): FieldPoint[] {
    const { x, y, yaw } = this.pose;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const hl = this.fp.length / 2;
    const hw = this.fp.width / 2;
    return [
      [hl, hw],
      [hl, -hw],
      [-hl, -hw],
      [-hl, hw],
    ].map(([a, b]) => ({ x: x + a * c - b * s, y: y + a * s + b * c }));
  }

  // ───────────────────────── control ─────────────────────────

  /** True while at least one wheel rests on the field (set every drive() call). */
  grounded = true;
  /** Share of full drive grip this step: wheels touching something, weighted by what they touch (0..1). */
  traction = 1;
  /** Wheels resting on the field this step (0-4). */
  wheelsDown = 4;
  /** Seconds the robot has been tipped over, or stuck at rest with no wheel touching anything (0 = fine). */
  tippedTime = 0;
  private static readonly GROUND_QUERY = collisionGroups(Group.ROBOT, Group.FIELD);
  private static readonly WHEEL_QUERY = collisionGroups(Group.ROBOT, Group.FIELD | Group.PIECE);
  /**
   * Grip of a wheel resting on a game piece instead of the field: the piece rolls or squashes under the
   * tread, so a robot high-centered on pieces still inches along and can work itself off. [EST]
   */
  static readonly PIECE_GRIP = 0.35;
  /** Bumper friction coefficient, combined by multiplying (bumper on bumper ≈ 0.45). */
  static readonly BUMPER_FRICTION = 0.67;
  /** Tipped over = chassis up axis more than 60° from vertical. */
  static readonly TIPPED_UP_Y = Math.cos((60 * Math.PI) / 180);
  /** Seconds a tipped-over robot lies there before it is set back on its wheels (sim rule, not the manual). */
  static readonly TIP_RECOVERY_S = 5;
  /** Shorter wait when the chassis is still roughly upright but every wheel is off the floor (high-centered on pieces or a ramp lip). */
  static readonly WEDGE_RECOVERY_S = 2;
  /** REBUILT ramp contacts use surface-aligned traction and a tighter airborne tolerance. */
  readonly slopeTractionColliders = new Set<number>();
  private static readonly WHEEL_RADIUS = 0.05;
  private readonly wheelShape: RAPIER.Shape;
  private readonly wheelHits: { x: number; y: number; z: number; grip: number; nx: number; ny: number; nz: number; ramp:boolean; sx: number; sz: number }[] = [];
  private readonly q = new THREE.Quaternion();

  /** Vertical component of the chassis up axis: 1 = level, 0 = on its side, < 0 = upside down. */
  get uprightness(): number {
    const r = this.body.rotation();
    return 1 - 2 * (r.x * r.x + r.z * r.z);
  }

  /** Lying on its side or upside down (can't drive, shoot, intake or climb until righted). */
  get tippedOver(): boolean {
    return this.uprightness < Robot.TIPPED_UP_Y;
  }

  /** Seconds until a tipped-over (or wedged) robot is set back on its wheels (0 while fine). */
  get rightingIn(): number {
    return this.tippedTime > 0 ? Math.max(0, this.recoveryS - this.tippedTime) : 0;
  }

  private get recoveryS(): number {
    return this.tippedOver ? Robot.TIP_RECOVERY_S : Robot.WEDGE_RECOVERY_S;
  }

  /** World position of a point in the chassis frame (x forward, y up, z = robot right; origin = floor, center). */
  localToWorld(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const r = this.body.rotation();
    const t = this.body.translation();
    out.set(x, y, z).applyQuaternion(this.q.set(r.x, r.y, r.z, r.w));
    out.x += t.x;
    out.y += t.y;
    out.z += t.z;
    return out;
  }

  /**
   * Which wheels touch something? Each wheel (a 5cm-radius sphere at its corner, following the chassis tilt)
   * is swept down to find the ground. A wheel on the field has full grip, one on a game piece `PIECE_GRIP`, one in the air
   * none — so a robot rocked up onto two wheels, beached on FUEL or airborne off a bump has the traction it
   * would really have.
   */
  private updateWheels(): void {
    const c = this.config;
    const rw = Robot.WHEEL_RADIUS;
    const hx = c.frameLength / 2 - .06;
    const hz = c.frameWidth / 2 - .06;
    const r = this.body.rotation();
    this.wheelHits.length = 0;
    let grip = 0;
    let down = 0;
    for (const [a, b] of [[hx, hz], [hx, -hz], [-hx, hz], [-hx, -hz]]) {
      const w = this.localToWorld(a, rw, b, this.tmp);
      const hit = this.physics.world.castShape(w, r, { x: 0, y: -1, z: 0 }, this.wheelShape, 0, .05, true, undefined, Robot.WHEEL_QUERY, undefined, this.body);
      if (!hit) continue;
      const onField = ((hit.collider.collisionGroups() >>> 16) & Group.PIECE) === 0;
      // Preserve the existing wheel contact tolerance; only actual BUMP surfaces redirect tread forces.
      const ramp=this.slopeTractionColliders.has(hit.collider.handle);
      const g = onField ? 1 : Robot.PIECE_GRIP;
      const p = hit.witness1;
      const n = hit.normal1;
      // World.castShape returns the hit surface normal in world coordinates.
      this.wheelHits.push({ x: p.x, y: p.y, z: p.z, grip: g, nx: n.x, ny: n.y, nz: n.z, ramp, sx: Math.sign(a), sz: Math.sign(b) });
      grip += g;
      if (onField) down++;
    }
    this.wheelsDown = down;
    this.grounded = down > 0;
    this.traction = grip / 4;
  }

  /** Drive wheels sliding on the carpet this step (0-4): pushed past their grip, or spun up harder than it holds. */
  wheelsSlipping = 0;
  private readonly wheel: WheelModel = { motorLimit: 0, stall: 0, freeSpeed: 1, traction: 0 };
  private readonly tankAxis = { x: 1, z: 0 };
  private readonly force = { x: 0, z: 0 };
  private readonly vel = { x: 0, y: 0, z: 0 };
  /** Velocity right after last step's drive impulses (null = not driving): the gap to now is what else pushed us. */
  private driven: { x: number; z: number; w: number } | null = null;

  /** Forget last step's drive (call after teleporting the body or setting its velocity, so it isn't read as a shove). */
  resetDriveState(): void {
    this.driven = null;
    this.lastVel = null;
    this.accelX = this.accelZ = 0;
  }

  /**
   * Change the chassis velocity as if it had been driving that way already: the drive loop must not lean against the change
   * (it would take it for a push), nor read it as acceleration.
   */
  nudgeVelocity(dvx: number, dvz: number, dw: number): void {
    const v = this.body.linvel(), w = this.body.angvel();
    this.body.setLinvel({ x: v.x + dvx, y: v.y, z: v.z + dvz }, true);
    this.body.setAngvel({ x: w.x, y: w.y + dw, z: w.z }, true);
    if (this.driven) this.driven = { x: this.driven.x + dvx, z: this.driven.z + dvz, w: this.driven.w + dw };
    if (this.lastVel) this.lastVel = { x: this.lastVel.x + dvx, z: this.lastVel.z + dvz };
  }

  /** Velocity at the previous drive() call and the smoothed world acceleration (x, z) derived from it, for weight transfer. */
  private lastVel: { x: number; z: number } | null = null;
  private accelX = 0;
  private accelZ = 0;
  /** Smoothing time of the acceleration estimate (s): ignores single-step contact spikes, follows real launches and stops. [EST] */
  private static readonly ACCEL_SMOOTH_S = 0.08;

  private updateAccel(dt: number): void {
    const v = this.body.linvel();
    if (this.lastVel && dt > 0) {
      const k = Math.min(1, dt / Robot.ACCEL_SMOOTH_S);
      this.accelX += (((v.x - this.lastVel.x) / dt) - this.accelX) * k;
      this.accelZ += (((v.z - this.lastVel.z) / dt) - this.accelZ) * k;
    }
    if (this.lastVel) { this.lastVel.x = v.x; this.lastVel.z = v.z; } else this.lastVel = { x: v.x, z: v.z };
  }

  /**
   * Drive toward the commanded field velocity and yaw rate with what the wheels can really push (see
   * drivetrain.ts): each touching wheel asks for its share of the force that would reach the target this step —
   * translation split by grip, rotation as tangential force about the center of mass — and is clamped to its motor
   * curve and tread friction. Another robot leaning on this one is then resisted only that hard, so defense,
   * pushing matches and spins come out of mass, tread grip, motor limits and where the hit lands.
   */
  /**
   * Mass the robot carries (kg). Held FUEL that the hopper keeps as live pool bodies already weighs
   * GamePiecePool.STOWED_MASS of a ball on the chassis through contacts, so only the rest is added here.
   */
  get payloadMass(): number {
    return this.held.length * this.pieceMass * (this.bay ? 1 - GamePiecePool.STOWED_MASS : 1);
  }

  /** Put the carried load on the chassis (takes effect from the next physics step). */
  private updatePayload(): void {
    const m = this.payloadMass;
    if (Math.abs(this.payloadCollider.mass() - m) > 1e-6) this.payloadCollider.setMass(m);
  }

  drive(cmd: RobotCommand, dt: number): void {
    this.updatePayload();
    if (this.manualHopper) {
      if (cmd.block && this.overheadLimit >= this.config.hopperExpansion!.fullHeight) this.hopperRaised = true;
      else if (!cmd.block && this.held.length <= this.config.hopperExpansion!.startCount) this.hopperRaised = false;
    }
    this.updateHopperEnvelope();
    this.updateRoof(dt, this.pose);
    this.updateBlocker(cmd, dt);
    if (this.climbPhase !== 'none') {
      // A physical climb keeps the wheels: the climb assist drives onto the cage, then they hold while the winch lifts.
      if (!this.grip) { this.driven = null; return; }
      cmd = { ...cmd, ...this.grip.driveCommand() };
    }
    this.updateWheels();
    this.updateAccel(dt);
    this.wheelsSlipping = 0;
    const prev = this.driven;
    this.driven = null;
    if (this.traction <= 0) return;
    const c = this.config;
    let tvx = cmd.vx;
    let tvy = cmd.vy;
    const sp = Math.hypot(tvx, tvy);
    if (sp > c.maxSpeed) {
      tvx *= c.maxSpeed / sp;
      tvy *= c.maxSpeed / sp;
    }
    const yaw = this.pose.yaw;
    const tank = c.drive === 'tank';
    if (tank) {
      const along = tvx * Math.cos(yaw) + tvy * Math.sin(yaw);
      tvx = along * Math.cos(yaw);
      tvy = along * Math.sin(yaw);
    }
    let targetW = this.enabled ? clamp(cmd.omega, -c.maxOmega, c.maxOmega) : 0;
    if (!tank) {
      // A human driver turning at speed keeps most of the yaw rate and gives up translation (rotation-priority
      // desaturation); bots keep uniform desaturation, which preserves their planned path curvature.
      const s = swerveTurnPriority(tvx, -tvy, targetW, yaw, c.frameLength / 2 - .06, c.frameWidth / 2 - .06, c.maxSpeed,
        this.controller === 'player' ? TURN_PRIORITY : 0);
      tvx *= s.translation;
      tvy *= s.translation;
      targetW *= s.omega;
    }
    if (!this.enabled) tvx = tvy = 0;
    const m = this.body.mass();
    const v = this.body.linvel();
    const w = this.body.angvel();
    const com = this.body.worldCom();
    const inertia = this.body.effectiveAngularInertia().m22;
    // Force that would reach the target this step (world: x = field vx, z = -field vy), and the yaw torque. An
    // enabled robot also leans against what pushed it last step (another robot, a wall, a slope) — the integral
    // action of a real drive velocity loop — so it holds its spot whenever its wheels have the force to.
    let fx = (m * (tvx - v.x)) / dt;
    let fz = (m * (-tvy - v.z)) / dt;
    let torque = (inertia * (targetW - w.y)) / dt;
    if (prev && this.enabled) {
      fx -= (m * (v.x - prev.x)) / dt;
      fz -= (m * (v.z - prev.z)) / dt;
      torque -= (inertia * (w.y - prev.w)) / dt;
    }

    let total = 0;
    let lever = 0;
    for (const h of this.wheelHits) {
      total += h.grip;
      lever += h.grip * ((h.x - com.x) ** 2 + (h.z - com.z) ** 2);
    }
    const wm = this.wheel;
    // Motor force is fixed by the drivetrain (sized for the empty robot); carried pieces only add mass to move.
    wm.motorLimit = (c.mass * c.maxAccel) / 4;
    // Once the mechanisms are stowed, a compact robot can still be nose-up against a low beam. Full wheel force
    // keeps its frame pinched there even with an empty hopper. Ease the motors while the tilted frame exceeds
    // the overhead clearance so gravity can settle it onto its wheels; normal drive returns as soon as it fits.
    if (this.overheadLimit < Infinity && this.clearanceHeight <= this.overheadLimit && this.hoodTop < this.overheadLimit) {
      let touchingBeam = false;
      this.physics.world.contactPairsWith(this.frameCollider, other => {
        if (((other.collisionGroups() >>> 16) & Group.FIELD) === 0) return;
        this.physics.world.contactPair(this.frameCollider, other, manifold => {
          for (let i = 0; i < manifold.numSolverContacts(); i++) {
            const point = manifold.solverContactPoint(i);
            if (point && point.y >= this.overheadLimit) touchingBeam = true;
          }
        });
      });
      if (touchingBeam) wm.motorLimit = Math.min(wm.motorLimit, c.mass / 4); // 1 m/s² settling limit [EST]
    }
    wm.stall = wm.motorLimit * STALL_RATIO;
    wm.freeSpeed = c.maxSpeed * FREE_SPEED_RATIO;
    wm.disabled = !this.enabled;
    wm.axis = tank ? this.tankAxis : undefined;
    this.tankAxis.x = Math.cos(yaw);
    this.tankAxis.z = -Math.sin(yaw);
    const mu = c.wheelCOF ?? DEFAULT_WHEEL_COF;
    // With all four wheels down the weight splits by where the center of mass sits and shifts with acceleration
    // (launching unloads the front wheels, braking loads them); otherwise it rides evenly on the wheels that touch.
    let shares: number[] | null = null;
    if (this.wheelHits.length === 4) {
      const hl = c.frameLength / 2 - .06, hw = c.frameWidth / 2 - .06;
      const rot = this.body.rotation(), pos = this.body.translation();
      const rel = this.tmp.set(com.x - pos.x, com.y - pos.y, com.z - pos.z).applyQuaternion(this.q.set(rot.x, rot.y, rot.z, rot.w).invert());
      let floor = 0;
      for (const h of this.wheelHits) floor += h.y / 4;
      const fwdX = Math.cos(yaw), fwdZ = -Math.sin(yaw); // forward and right (= chassis +z) in world x/z
      shares = wheelLoadShares(this.wheelHits, hl, hw, rel.x, rel.z, Math.max(0, com.y - floor),
        this.accelX * fwdX + this.accelZ * fwdZ, this.accelX * -fwdZ + this.accelZ * fwdX);
    }
    for (let i = 0; i < this.wheelHits.length; i++) {
      const h = this.wheelHits[i];
      // The weight rides on the wheels that touch something (a robot rocked up on two wheels presses them down
      // twice as hard); one resting on a game piece grips less.
      const load = shares ? m * G * shares[i] : (m * G) / this.wheelHits.length;
      wm.traction = mu * load * h.grip;
      const rx = h.x - com.x;
      const rz = h.z - com.z;
      const kt = lever > 1e-9 ? (torque * h.grip) / lever : 0;
      const p = { x: h.x, y: h.y, z: h.z };
      const pv = this.body.velocityAtPoint(p, this.vel);
      if (limitWheelForce(wm, (fx * h.grip) / total + kt * rz, (fz * h.grip) / total - kt * rx, pv.x, pv.z, this.force)) this.wheelsSlipping++;
      // Rolling resistance drags against the wheel's ground motion (never reversing it).
      const ps = Math.hypot(pv.x, pv.z);
      const roll = ps > 1e-4 && h.grip === 1 ? Math.min(ROLLING_RESISTANCE * load, (m * ps) / (this.wheelHits.length * dt)) / ps : 0;
      // Wheel force acts where the tread meets the ground (below the center of mass): hard acceleration or
      // shoving pitches the chassis, and only wheels that touch something can push.
      let wx = this.force.x - pv.x * roll, wz = this.force.z - pv.z * roll, wy = 0;
      // Tread pushes along the contact surface. A horizontal impulse on a ramp drives into the face and makes
      // climbing/cresting unnaturally abrupt. Preserve the motor/friction budget in three dimensions; no upward
      // assist when airborne, resting on a rolling piece, or hitting a vertical obstacle.
      if (h.ramp && h.grip === 1 && h.ny > .5 && h.ny < .999) {
        wy = -(wx * h.nx + wz * h.nz) / h.ny;
        const horizontal = Math.hypot(wx, wz), tangent = Math.hypot(wx, wy, wz);
        const scale = tangent > 1e-9 ? horizontal / tangent : 1;
        wx *= scale; wy *= scale; wz *= scale;
      }
      this.body.applyImpulseAtPoint({ x: wx * dt, y: wy * dt, z: wz * dt }, p, true);
    }
    const nv = this.body.linvel();
    this.driven = { x: nv.x, z: nv.z, w: this.body.angvel().y };
  }

  /**
   * Count time lying tipped over — or wedged at rest with every wheel in the air (a raised elevator caught under a
   * bar, high-centered on game pieces) — and after TIP_RECOVERY_S set the robot back on its wheels where it is. A
   * robot rocking on pieces touches down now and then, which restarts the count.
   */
  private updateTipped(dt: number): void {
    const wedged = this.traction === 0 && this.speed < 0.1;
    if (this.climbPhase !== 'none' || !this.body.isDynamic() || !(this.tippedOver || wedged)) {
      this.tippedTime = 0;
      return;
    }
    this.tippedTime += dt;
    if (this.tippedTime >= this.recoveryS) this.setUpright();
  }

  /**
   * Slide game pieces lying under the footprint out past the nearest bumper, so a robot set down where it was
   * high-centered lands on the carpet instead of back on the same pieces.
   */
  private clearPiecesUnder(x: number, floor: number, z: number, yaw: number): void {
    const R = this.physics.R;
    const hl = this.fp.length / 2;
    const hw = this.fp.width / 2;
    const fx = Math.cos(yaw);
    const fz = -Math.sin(yaw);
    const box = new R.Cuboid(hl, 0.2, hw);
    const rot = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    const bodies = new Set<RAPIER.RigidBody>();
    this.physics.world.intersectionsWithShape({ x, y: floor + 0.2, z }, rot, box, (col) => {
      const b = col.parent();
      if (b?.isDynamic()) bodies.add(b);
      return true;
    }, undefined, collisionGroups(Group.ROBOT, Group.PIECE), undefined, this.body);
    const margin = 0.2; // clears the largest pieces (a CORAL lying across) [EST]
    for (const b of bodies) {
      const p = b.translation();
      const dx = p.x - x;
      const dz = p.z - z;
      let f = dx * fx + dz * fz;
      let l = -dx * fz + dz * fx;
      if (hl - Math.abs(f) < hw - Math.abs(l)) f = (Math.sign(f) || 1) * (hl + margin);
      else l = (Math.sign(l) || 1) * (hw + margin);
      b.setTranslation({ x: x + f * fx - l * fz, y: p.y, z: z + f * fz + l * fx }, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  /** Field surface height under a world x/z (ray from above, field colliders only). */
  private floorAt(x: number, z: number): number {
    const R = this.physics.R;
    const top = 3;
    const hit = this.physics.world.castRay(new R.Ray({ x, y: top, z }, { x: 0, y: -1, z: 0 }), top + 1, true, undefined, Robot.GROUND_QUERY, undefined, this.body);
    return hit ? top - hit.timeOfImpact : 0;
  }

  /** Would the upright chassis at this spot overlap a wall, field element or another robot? */
  private uprightBlocked(x: number, floor: number, z: number, yaw: number): boolean {
    const R = this.physics.R;
    const c = this.config;
    const y0 = floor + Math.max(c.bumperBottom, 0.05) + 0.01;
    const hh = Math.max(0.02, (c.height - (y0 - floor)) / 2 - 0.01);
    const box = new R.Cuboid(this.fp.length / 2 - 0.01, hh, this.fp.width / 2 - 0.01);
    const rot = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    let blocked = false;
    this.physics.world.intersectionsWithShape({ x, y: y0 + hh, z }, rot, box, () => {
      blocked = true;
      return false;
    }, undefined, collisionGroups(Group.ROBOT, Group.FIELD | Group.ROBOT), undefined, this.body);
    return blocked;
  }

  /**
   * Where to stand a righted robot: its current spot if the upright chassis fits there, otherwise the nearest spot
   * on a widening grid that is inside the field, on the carpet (not on top of a structure) and clear of walls, field
   * elements and other robots. Without this a robot tipped against a field element is set back inside it and jams.
   */
  private findUprightSpot(x: number, z: number, yaw: number): { x: number; z: number; floor: number } {
    const here = this.floorAt(x, z);
    if (!this.uprightBlocked(x, here, z, yaw)) return { x, z, floor: here };
    const halfL = this.frame.length / 2;
    const halfW = this.frame.width / 2;
    const step = 0.1;
    const rMax = 3;
    for (let r = step; r <= rMax; r += step) {
      const n = Math.max(8, Math.round((2 * Math.PI * r) / step));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const cx = x + Math.cos(a) * r;
        const cz = z + Math.sin(a) * r;
        if (Math.abs(cx) > halfL - 0.3 || Math.abs(cz) > halfW - 0.3) continue;
        const floor = this.floorAt(cx, cz);
        if (floor > 0.3) continue; // that's the top of a structure, not the carpet
        if (!this.uprightBlocked(cx, floor, cz, yaw)) return { x: cx, z: cz, floor };
      }
    }
    return { x, z, floor: here };
  }

  /** Put the robot back on its wheels at its current spot and heading, on top of whatever field surface is there. */
  setUpright(): void {
    const t = this.body.translation();
    const yaw = this.pose.yaw;
    const spot = this.findUprightSpot(t.x, t.z, yaw);
    const floor = spot.floor;
    this.clearPiecesUnder(spot.x, floor, spot.z, yaw);
    this.body.setTranslation({ x: spot.x, y: floor + 0.01, z: spot.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.resetDriveState();
    this.tippedTime = 0;
  }

  /** World point → chassis frame { f: forward, l: left, h: height above the robot origin } (follows tilt). */
  toLocal(p: { x: number; y: number; z: number }): { f: number; l: number; h: number } {
    const t = this.body.translation();
    const r = this.body.rotation();
    const v = this.tmp.set(p.x - t.x, p.y - t.y, p.z - t.z).applyQuaternion(this.q.set(r.x, r.y, r.z, r.w).invert());
    return { f: v.x, l: -v.z, h: v.y };
  }

  /** Protect airborne pieces at a neighboring chassis / shooter from intake overlap. */
  shieldsPiece(p: { x: number; y: number; z: number }, radius: number): boolean {
    const { f, l, h } = this.toLocal(p);
    return Math.abs(f) < this.fp.length / 2 + radius
      && Math.abs(l) < this.fp.width / 2 + radius
      && h > this.config.bumperTop - radius && h < this.config.height + radius;
  }

  /** Is a world-space point inside this robot's GROUND intake capture zone? (false without a ground intake) */
  intakeContains(p: { x: number; y: number; z: number }, pieceRadius: number): boolean {
    const c = this.config;
    if (!c.intake.enabled || c.intake.ground === false || this.climbPhase !== 'none' || this.tippedOver) return false;
    return this.groundMouthContains(p, pieceRadius) && this.toLocal(p).h < c.intake.maxHeight;
  }

  /**
   * Plan-view test of the floor-intake mouth (the strip just outside the bumper on the intake face), without the
   * height check or the mechanism-enabled checks — for seasons with their own pickup rules.
   */
  /** Floor mouth of a piece kind: CORAL uses `groundYaw`/`groundSide`; ALGAE may have its own (`algaeGroundYaw`/`algaeGroundSide`). */
  mouth(kind: 'coral' | 'algae'): { yaw: number | undefined; side: 1 | -1 } {
    const i = this.config.intake;
    if (kind === 'coral') return { yaw: i.groundYaw, side: groundSideSign(this.config) };
    const own = i.algaeGroundYaw !== undefined || i.algaeGroundSide !== undefined;
    return own ? { yaw: i.algaeGroundYaw, side: (i.algaeGroundSide ?? i.groundSide) === 'front' ? 1 : -1 } : { yaw: i.groundYaw, side: groundSideSign(this.config) };
  }
  algaeMouthDiffers(): boolean {
    const a = this.mouth('algae'), c = this.mouth('coral');
    return a.yaw !== c.yaw || a.side !== c.side;
  }

  groundMouthContains(p: { x: number; y: number; z: number }, pieceRadius: number, kind: 'coral' | 'algae' = 'coral'): boolean {
    const c = this.config;
    const { f, l } = this.toLocal(p);
    const m = this.mouth(kind), yaw = m.yaw;
    const along=yaw===undefined?m.side*f:f*Math.cos(yaw)+l*Math.sin(yaw);
    const across=yaw===undefined?l:-f*Math.sin(yaw)+l*Math.cos(yaw);
    const edge=yaw===undefined?this.fp.length/2:(Math.abs(Math.cos(yaw))*this.fp.length+Math.abs(Math.sin(yaw))*this.fp.width)/2;
    const out=along-edge;
    return out > -.06 && out < c.intake.reach+pieceRadius && Math.abs(across)<c.intake.width/2;
  }

  /**
   * Yaw offset (0 or π) from the direction of travel to the heading that points the floor intake along it: add it to
   * a "drive toward X" heading to arrive intake-first.
   */
  /** Same as `intakeYawOffset` for the floor ALGAE mouth (it can sit on a different face than the CORAL one). */
  get algaeIntakeYawOffset(): number {
    const m = this.mouth('algae');
    return m.yaw === undefined ? (m.side > 0 ? 0 : Math.PI) : -m.yaw;
  }

  get intakeYawOffset(): number {
    return this.config.intake.groundYaw === undefined ? (groundSideSign(this.config) > 0 ? 0 : Math.PI) : -this.config.intake.groundYaw;
  }

  /** Yaw offset (0 or π) from the heading that points the shooter at a target to the chassis heading to use (`launcher.reversed`). */
  get shotYawOffset(): number {
    return this.config.launcher.reversed && !this.config.launcher.turret ? Math.PI : 0;
  }

  /**
   * Is a world-space point inside the robot's STATION intake (funnel / hopper mouth / shooter intake at the top of
   * the chosen side)? Only pieces in the air (above `minHeight`) are caught — a piece on the carpet needs a ground
   * intake.
   */
  stationContains(p: { x: number; y: number; z: number }, pieceRadius: number, minHeight = 0.25): boolean {
    const c = this.config;
    if (!c.intake.enabled || !c.intake.station || this.climbPhase !== 'none' || this.tippedOver) return false;
    const { f, l, h } = this.toLocal(p);
    const s = stationFace(c);
    const out = f * Math.cos(s.yaw) + l * Math.sin(s.yaw) - s.half, across = l * Math.cos(s.yaw) - f * Math.sin(s.yaw); // + = outside the bumper on that side
    const halfW = Math.max(c.intake.width, 0.5) / 2 + 0.04;
    // The mouth is at the bumper face: a piece must come out of the station (not be caught through its wall).
    return out > -0.4 && out < 0.06 + pieceRadius && Math.abs(across) < halfW && h > Math.max(minHeight, c.height * 0.55) && h < c.height + 0.35;
  }

  /**
   * Both capture zones (ground + station) frozen at the robot's current pose (null = can't intake now). Read it
   * once per step and test many pieces with `intakeZoneContains` — no Rapier reads per piece.
   */
  intakeZone(): IntakeZone | null {
    const c = this.config;
    if (!c.intake.enabled || this.climbPhase !== 'none' || this.tippedOver) return null;
    const ground = c.intake.ground !== false;
    if (!ground && !c.intake.station) return null;
    const t = this.body.translation();
    const yaw = yawFromQuat(this.body.rotation());
    return {
      x: t.x, y: t.y, z: t.z, cos: Math.cos(yaw), sin: Math.sin(yaw), halfLength: this.fp.length / 2,
      ground: ground ? { yaw:c.intake.groundYaw,halfLength:c.intake.groundYaw===undefined?this.fp.length/2:(Math.abs(Math.cos(c.intake.groundYaw))*this.fp.length+Math.abs(Math.sin(c.intake.groundYaw))*this.fp.width)/2, side:c.intake.groundYaw===undefined?groundSideSign(c):1, reach: c.intake.reach, halfWidth: c.intake.width / 2, maxHeight: c.intake.maxHeight } : null,
      station: c.intake.station
        ? { ...stationFace(c), halfWidth: Math.max(c.intake.width, 0.5) / 2 + 0.04, minHeight: Math.max(0.25, c.height * 0.55), maxHeight: c.height + 0.35 }
        : null,
    };
  }

  /** Heading error (rad) to the shot target, updated by `autoAlign()`. */
  alignError = 0;
  /** Seconds left in which a firing burst continues without re-checking alignment (see launch()). */
  private burstTime = 0;
  /** True while a firing burst is under way, i.e. the next shot won't wait for the chassis to re-align. */
  get inBurst(): boolean {
    return this.burstTime > 0;
  }

  /**
   * Chassis auto-align: for a robot WITHOUT a turret that has `autoAlign`, while it shoots/passes the heading is
   * servoed onto the target (lead-compensated for its own motion); the driver keeps translation. Returns the
   * command to drive with. Robots with a turret, or without auto-align, are returned unchanged.
   */
  autoAlign(cmd: RobotCommand, target: AimTarget | null): RobotCommand {
    const c = this.config;
    this.alignError = 0;
    const hold = target?.hold?.chassis;
    if (!target || (c.launcher.turret ? hold === undefined : !c.autoAlign) || !c.launcher.enabled || this.held.length === 0) return cmd;
    if (!cmd.shoot && !cmd.pass && !cmd.aim) return cmd;
    const t = this.body.translation();
    const v = this.body.linvel();
    const dist = Math.hypot(target.point.x - t.x, target.point.z - t.z);
    const tof = dist / Math.max(4, c.launcher.maxSpeed * 0.6);
    const desired = Math.atan2(-(target.point.z - v.z * tof - t.z), target.point.x - v.x * tof - t.x);
    const yaw = this.pose.yaw;
    this.alignError = wrapAngle((hold ?? desired + this.shotYawOffset) - yaw);
    // P-control plus a static-friction feedforward (kS), like a real heading controller: without it, small
    // corrections are absorbed by carpet friction and the heading stalls a few degrees off.
    const e = this.alignError;
    // Plus a line-of-sight-rate feedforward (how fast the bearing to the target swings as the robot translates), so
    // steady strafing doesn't leave the heading a few degrees behind.
    const dx = target.point.x - t.x;
    const dy = -(target.point.z - t.z);
    const los = hold !== undefined ? 0 : (dx * v.z + dy * v.x) / Math.max(1, dx * dx + dy * dy);
    const omega = clamp(e * 7 + los + (Math.abs(e) > 0.01 ? Math.sign(e) * 0.8 : 0), -c.maxOmega, c.maxOmega);
    return { ...cmd, omega };
  }

  /** Yaw the turret is tracking (rad, world); with two turrets, for the point midway between them. */
  private turretAim = 0;
  /** Point turret at a world target (visual + used for launches). */
  aimTurretAt(target: AimTarget | null, dt: number): void {
    const yaw = this.pose.yaw;
    let desired = yaw;
    const snoopy = this.config.model === 'snoopy-6036';
    const aiming = this.lastCommand.shoot || this.lastCommand.pass || this.lastCommand.aim;
    const c = this.config;
    if (target && (c.launcher.turret ? aiming : this.lastCommand.shoot || this.lastCommand.pass) && c.launcher.enabled && c.aimAssist !== 'off' && this.climbPhase === 'none') {
      if (c.launcher.turret) {
        // Two turrets: the drawn yaw follows the point midway between them, and each head adds its own small toe-in when
        // it fires (`tryLaunch`). Following whichever head was next made both swing back and forth between shots.
        const heads = launcherExitOffsets(c).map(o => this.launcherExit(o)), mean = (k: 'forward' | 'up' | 'side') => heads.reduce((s, h) => s + h[k], 0) / heads.length;
        const ex = { forward: mean('forward'), up: mean('up'), side: mean('side') };
        const sol = this.solveMovingShot(this.localToWorld(ex.forward, ex.up, -ex.side, this.aimTmp), target);
        this.lastShotAngle = sol.angle;
        this.turretAim = sol.yaw;
        if (c.aimAssist === 'full') desired = sol.yaw;
      } else {
        this.aimSolveIn -= dt;
        if (this.aimSolveIn <= 0) {
          this.aimSolveIn = .15;
          const ex = this.launcherExit(0);
          const sol = this.solveShot(this.localToWorld(ex.forward, ex.up, -ex.side, this.aimTmp), target);
          if (sol) this.lastShotAngle = sol.angle;
        }
      }
    } else if (target && c.launcher.turret && c.aimAssist === 'full' && !snoopy) {
      const ex = this.launcherExit(0);
      const origin = this.localToWorld(ex.forward, ex.up, -ex.side, this.aimTmp);
      desired = Math.atan2(-(target.point.z-origin.z), target.point.x-origin.x);
    }
    if (target?.hold?.turret !== undefined && c.launcher.turret) desired = target.hold.turret;
    if (!this.lastCommand.shoot && !this.lastCommand.pass) this.aimSolveIn = 0;
    this.turretAxis.pos = this.turretYaw;
    this.turretYaw = this.turretAxis.step(desired, dt);
    this.pitchAxis.pos = this.shooterPitch;
    const desiredPitch = aiming ? (this.lastShotAngle || c.launcher.angle) : snoopy ? 0 : c.launcher.angle;
    this.shooterPitch = this.pitchAxis.step(desiredPitch, dt);
    this.turretTrackingReady = !!aiming && Math.abs(wrapAngle(desired - this.turretYaw)) < 0.08 && Math.abs(desiredPitch - this.shooterPitch) < 0.06;
  }

  /** The profiled turret and hood were both tracking their target on the previous physics step. */
  turretTrackingReady = false;
  /** Turret and hood under motion profiles (speed and acceleration limited, like a motion-controlled motor). */
  private turretAxisState: ProfiledAxis | null = null;
  private pitchAxisState: ProfiledAxis | null = null;
  private get turretAxis(): ProfiledAxis {
    return this.turretAxisState ??= new ProfiledAxis(this.turretYaw, this.config.model === 'snoopy-6036' ? 8 : 12, this.config.model === 'snoopy-6036' ? 40 : 60, true);
  }
  private get pitchAxis(): ProfiledAxis {
    return this.pitchAxisState ??= new ProfiledAxis(this.shooterPitch, this.config.model === 'snoopy-6036' ? 5 : 3.5, this.config.model === 'snoopy-6036' ? 40 : 30);
  }
  /** Actual shooter elevation, advanced by simulation rather than render frames. */
  private shooterPitch = 0;
  private scoringModelReady = false;
  private scoringSimulated = false;
  private aimSolveIn = 0;
  private readonly aimTmp = new THREE.Vector3();

  /** Advance scoring joints in the physics loop, so release readiness never depends on render FPS. */
  advanceScoringMechanisms(dt: number): void {
    this.scoringSimulated = true;
    const t = this.body.translation(), r = this.body.rotation();
    this.visual.position.set(t.x,t.y,t.z);
    this.visual.quaternion.set(r.x,r.y,r.z,r.w);
    this.turret.rotation.y = wrapAngle(this.turretYaw-yawFromQuat(r));
    if (this.config.model === 'snoopy-6036') {
      this.turret.userData.simulatedShooter = true;
      this.turret.userData.shooterPitch = this.shooterPitch;
    }
    this.animateModel(dt,true);
    this.updateHoodCollider();
  }

  // ───────────────────────── shooter hood ─────────────────────────

  /** Hood nodes (`userData.hood`) found in the robot's drawn model, with their meshes' local bounds. */
  private hoodParts: { mesh: THREE.Mesh; pts: Float32Array }[] | null = null;
  private hoodRoots: THREE.Object3D[] = [];
  private hoodSig: number[] = [];
  private hoodTopY = 0;
  private hoodBoxMin = new THREE.Vector3();
  private hoodBoxMax = new THREE.Vector3();
  private hoodLatched: boolean | null = null;
  private hoodLatchPitch = 0;
  private genericHood: THREE.Group | null = null;
  private genericHoodAngle = 0;
  private readonly hoodTmp = new THREE.Vector3();
  private readonly hoodInv = new THREE.Matrix4();
  private readonly hoodMat = new THREE.Matrix4();

  /** Does the robot draw an articulated shooter hood (so it has hood geometry to collide with)? */
  get hasHood(): boolean { this.gatherHood(); return this.hoodParts!.length > 0; }

  private gatherHood(): void {
    if (this.hoodParts) return;
    const parts: { mesh: THREE.Mesh; pts: Float32Array }[] = [];
    this.hoodRoots = [];
    this.visual.traverseVisible((o) => {
      if (!o.userData.hood) return;
      this.hoodRoots.push(o);
      o.traverseVisible((m) => {
        const mesh = m as THREE.Mesh;
        if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
        mesh.userData.keep = true; // static-mesh merging must not remove the node the collider reads
        parts.push({ mesh, pts: extremePoints(mesh.geometry) });
      });
    });
    this.hoodParts = parts;
    // Seat the hood assembly where the real one sits (a fixed offset; it only ever pivots from there).
    const seat = this.config.launcher.hoodSeat;
    if (seat) for (const o of new Set(this.hoodRoots.map((h) => (h.userData.hoodRotor as THREE.Object3D | undefined) ?? h))) o.position.y += seat;
  }

  /** Bounds of the drawn hood in the chassis frame (null when the robot has none). Refreshed when the hood has moved. */
  hoodBounds(force = false): { min: THREE.Vector3; max: THREE.Vector3 } | null {
    this.gatherHood();
    if (!this.hoodParts!.length) return null;
    let moved = force;
    this.hoodRoots.forEach((root, n) => {
      root.updateWorldMatrix(true, false);
      const e = root.matrixWorld.elements;
      for (let i = 0; i < 16; i++) {
        const k = n * 16 + i;
        if (!(Math.abs(e[i] - (this.hoodSig[k] ?? NaN)) <= 1e-6)) moved = true;
        this.hoodSig[k] = e[i];
      }
    });
    if (moved) {
      this.visual.updateWorldMatrix(true, false);
      this.hoodInv.copy(this.visual.matrixWorld).invert();
      const mn = this.hoodBoxMin.set(Infinity, Infinity, Infinity), mx = this.hoodBoxMax.set(-Infinity, -Infinity, -Infinity);
      for (const root of this.hoodRoots) root.updateWorldMatrix(false, true);
      for (const p of this.hoodParts!) {
        this.hoodMat.multiplyMatrices(this.hoodInv, p.mesh.matrixWorld);
        for (let i = 0; i < p.pts.length; i += 3) {
          this.hoodTmp.set(p.pts[i], p.pts[i + 1], p.pts[i + 2]).applyMatrix4(this.hoodMat);
          mn.min(this.hoodTmp); mx.max(this.hoodTmp);
        }
      }
      this.hoodTopY = mx.y;
    }
    return { min: this.hoodBoxMin, max: this.hoodBoxMax };
  }

  /** The hood collider's current box in the chassis frame (null while it is off), for tests and debugging. */
  hoodColliderBox(): { min: THREE.Vector3; max: THREE.Vector3 } | null {
    const col = this.hoodCollider;
    if (!col || !col.isEnabled()) return null;
    const he = (col.shape as RAPIER.Cuboid).halfExtents, t = col.translationWrtParent() ?? { x: 0, y: 0, z: 0 };
    return { min: new THREE.Vector3(t.x - he.x, t.y - he.y, t.z - he.z), max: new THREE.Vector3(t.x + he.x, t.y + he.y, t.z + he.z) };
  }

  /** Highest point (m above the floor) of the drawn hood, 0 when there is none. */
  get hoodTop(): number { return this.hoodBounds() ? this.hoodTopY : 0; }

  /**
   * Fit the hood collider (a skirt: the drawn hood's x reach and top on the centreline, carried down to the floor) to the drawn hood.
   * It exists only while the hood reaches the overhead clearance AND the season reports a low overhead over the robot
   * (`overheadLimit`: the TRENCH arm). It collides only with the wall under that arm (HOOD_STOP), so shooting beside the
   * HUB, the TOWER or a wall plays as before, a hood that stays below the arm never blocks, and a robot stops with a low
   * push exactly where the drawn hood meets the arm's face.
   */
  private updateHoodCollider(): void {
    const col = this.hoodCollider;
    if (!col) return;
    const b = this.hoodBounds();
    if (!b) { if (col.isEnabled()) col.setEnabled(false); return; }
    const frameTop = this.config.height;
    // Only a hood that physically reaches the arm's underside is stopped by it (the season's `overheadLimit` keeps
    // OVERHEAD_SPARE below that underside for the bodies that do collide with the arm itself).
    const on = this.overheadLimit < Infinity && b.max.y > Math.max(frameTop + 0.01, this.overheadLimit + Robot.OVERHEAD_SPARE);
    if (!on) { if (col.isEnabled()) { col.setEnabled(false); this.body.setSoftCcdPrediction(0); } return; }
    // Speculative contacts (soft CCD) while the hood can hit the arm, so a robot driven at it at full speed stops where
    // the drawn hood touches instead of sinking a step's travel into it.
    this.body.setSoftCcdPrediction(0.12);
    // The skirt has the hood's drawn x/z footprint and top, carried down to just above the floor: it meets the wall under
    // the arm (field.ts) at the same face the drawn hood touches, and the push comes at wheel height, not hood height
    // (a hood-height push tipped the robot onto its tail).
    const bottom = 0.04;
    // Only the hood's x reach and top matter for where the robot stops (the wall under the arm spans every y), so the skirt is
    // a strip on the robot's centreline: a hood sitting off to one side (a turret aimed sideways, 1690's offset head) would
    // otherwise push on the arm off-centre and spin the robot round the contact.
    const hx = Math.max(0.01, (b.max.x - b.min.x) / 2), hy = Math.max(0.01, (b.max.y - bottom) / 2);
    const hz = Math.max(0.01, Math.min(0.06, (b.max.z - b.min.z) / 2));
    col.setShape(new this.physics.R.Cuboid(hx, hy, hz));
    col.setTranslationWrtParent({ x: (b.max.x + b.min.x) / 2, y: (b.max.y + bottom) / 2, z: 0 });
    col.setEnabled(true);
  }

  /**
   * The hood can't open while the robot is under a low overhead (a TRENCH arm), like the shot blocker. A hood that is
   * already up when the robot gets there stays up (and stops it at the arm); one that is down stays down until clear.
   */
  private hoodHeldDown(): boolean {
    if (this.overheadLimit === Infinity || !this.hasHood) { this.hoodLatched = null; return false; }
    // CAD models with a measured closed stop can identify parking directly: their rim need not equal config.height.
    if (this.hoodRoots.length && this.hoodRoots.every(h => h.userData.hoodParked === true)) this.hoodLatched = false;
    // Lowering is always allowed. Once stowed, discard the raised entry latch even if the robot has never
    // left the overhead region; pressing shoot again under the beam must not drive the hood up into it.
    if (this.hoodLatched && this.hoodTop < this.overheadLimit - 0.01) this.hoodLatched = false;
    if (this.hoodLatched === null) {
      this.hoodBounds(true);
      this.hoodLatched = this.hoodTopY >= this.overheadLimit - 0.01;
      this.hoodLatchPitch = this.shooterPitch;
    }
    return !this.hoodLatched;
  }

  /** Generic (model-less) robots draw a hinged hood plate over the shooter that opens with the shot angle. */
  private buildGenericHood(alu: THREE.Material): void {
    const c = this.config;
    const wide = (c.launcher.exits ?? 1) > 1;
    const width = wide ? c.frameWidth * 0.9 : 0.2;
    const hinge = new THREE.Group();
    // Parked, the plate lies just above the frame top (so it never adds travel height); it swings up from there.
    hinge.position.set(wide ? -0.14 : -0.04, c.height - 0.002 - this.turret.position.y, 0);
    // A solid plate across the generic turret hid the ball as it left the shooter.
    const open = c.launcher.exitInside && !c.model && !wide;
    const plate = new THREE.BoxGeometry(0.22, 0.012, open ? .026 : width);
    for (const z of open ? [-.11, .11] : [0]) {
      const rail = new THREE.Mesh(plate, alu);
      rail.position.set(.11, 0, z);
      hinge.add(rail);
    }
    hinge.userData.hood = true;
    this.turret.add(hinge);
    this.genericHood = hinge;
  }

  private poseGenericHood(dt: number): void {
    const g = this.genericHood!;
    const act = this.netAct ?? this.actBits();
    let aiming = (act & 8) !== 0 && this.enabled;
    if (this.hoodHeldDown()) aiming = false;
    // Opens (further for a lob) while shooting, folds flat otherwise.
    const want = aiming ? 0.25 + 0.5 * clamp((this.shooterPitch - 0.5) / 0.95, 0, 1) : 0;
    const step = 4 * dt;
    this.genericHoodAngle += clamp(want - this.genericHoodAngle, -step, step);
    g.rotation.z = this.genericHoodAngle;
  }

  get scoringMechanismReady(): boolean {
    return !this.model || (this.scoringSimulated && this.scoringModelReady);
  }

  /**
   * Game-piece flight model the shot solver mirrors. Set from the season's GamePieceSpec when the robot
   * is created (`robot.projectile = projectileOf(season.gamePiece)`); defaults are close to a typical ball. `drag` is the
   * quadratic air-drag factor (1/m, see `quadraticDrag`).
   */
  get projectile(): { radius: number; airDamping: number; drag?: number; halfHeight?: number } {
    return this._projectile;
  }
  set projectile(p: { radius: number; airDamping: number; drag?: number; halfHeight?: number }) {
    this._projectile = p;
    this.projectileSet = true;
  }
  private _projectile: { radius: number; airDamping: number; drag?: number; halfHeight?: number } = { radius: 0.075, airDamping: 0.02 };
  private projectileSet = false;
  private static warnedProjectile = false;

  /**
   * Where pieces leave the launcher, relative to the robot origin (floor, frame center).
   * At the launcher's real exit height, which can be inside the robot's collision box (a hopper robot throws FUEL
   * out of the drum, not from above the hopper roof): the pool lets the new piece pass through robots for a moment
   * (`GamePiecePool.releaseGhost`) so it never gets shoved sideways by the chassis it left. (2026-09-29: spawning inside
   * the frame collider with physics on shoved every ball out sideways → misses; spawning above the roof fixed that but
   * showed FUEL appearing over the hopper.)
   */
  launcherExit(side = 0): { forward: number; up: number; side: number } {
    const c = this.config;
    // A dumper (several exits) shoots from the front edge of the frame; a single launcher sits near the center.
    // Flat pieces (rings) only need their half-thickness of vertical clearance.
    const up = (c.launcher.exitInside ? c.launcher.height : Math.max(c.launcher.height, c.height)) + (this._projectile.halfHeight ?? this._projectile.radius) + (c.launcher.exitInside ? 0.01 : 0.03);
    if (c.launcher.turret && c.launcher.mounts?.length) {
      const mounts = c.launcher.mounts;
      const mount = mounts.reduce((best, m) => Math.abs(m.side - side) < Math.abs(best.side - side) ? m : best);
      const yaw = this.turretYaw - this.pose.yaw;
      const throat = c.launcher.muzzleForward ?? 0;
      return { forward: mount.forward + Math.cos(yaw) * throat, side: mount.side + Math.sin(yaw) * throat, up };
    }
    return { forward: c.launcher.exitForward ?? c.frameLength * ((c.launcher.exits ?? 1) > 1 ? 0.4 : 0.18), side, up };
  }

  /**
   * Height of a projectile after travelling `dists` (ascending, horizontal meters), integrated the same
   * way as the physics step (quadratic air drag, gravity, Rapier-style linear damping, then position). Also returns the
   * vertical velocity there. null = never got that far (fell below the floor first).
   */
  simulateFlight(fromY: number, angle: number, speed: number, dists: number[]): ({ y: number; vy: number; vx: number } | null)[] {
    const dt = this.physics.dt;
    const k = 1 / (1 + dt * this._projectile.airDamping);
    const q = this._projectile.drag ?? 0;
    let x = 0;
    let y = fromY;
    let vx = speed * Math.cos(angle);
    let vy = speed * Math.sin(angle);
    const out: ({ y: number; vy: number; vx: number } | null)[] = dists.map(() => null);
    let j = 0;
    for (let i = 0; i < 3000 && j < dists.length; i++) {
      const px = x;
      const py = y;
      if (q > 0) {
        const f = 1 / (1 + q * Math.sqrt(vx * vx + vy * vy) * dt); // (hypot is several times slower)
        vx *= f;
        vy *= f;
      }
      vy -= G * dt;
      vx *= k;
      vy *= k;
      x += vx * dt;
      y += vy * dt;
      while (j < dists.length && x >= dists[j]) {
        const f = (dists[j] - px) / Math.max(1e-9, x - px);
        out[j++] = { y: py + (y - py) * f, vy, vx };
      }
      if (y < -0.5 || vx < 1e-3) break;
    }
    return out;
  }

  /** `simulateFlight` for one distance without allocating: height at horizontal distance `d`, or null if it never got there. */
  private flightHeightAt(fromY: number, angle: number, speed: number, d: number): number | null {
    const dt = this.physics.dt;
    const k = 1 / (1 + dt * this._projectile.airDamping);
    const q = this._projectile.drag ?? 0;
    let x = 0;
    let y = fromY;
    let vx = speed * Math.cos(angle);
    let vy = speed * Math.sin(angle);
    for (let i = 0; i < 3000; i++) {
      const px = x;
      const py = y;
      if (q > 0) {
        const f = 1 / (1 + q * Math.sqrt(vx * vx + vy * vy) * dt); // (hypot is several times slower)
        vx *= f;
        vy *= f;
      }
      vy -= G * dt;
      vx *= k;
      vy *= k;
      x += vx * dt;
      y += vy * dt;
      if (x >= d) return py + (y - py) * ((d - px) / Math.max(1e-9, x - px));
      if (y < -0.5 || vx < 1e-3) break;
    }
    return null;
  }

  /** Steps above `minAngle` of the last lowest clearing hood angle (0 = none), see `solveShot`. */
  private shotHint = 0;
  /**
   * Solve launch speed + hood angle so the piece passes through target.point, clears every obstacle
   * (`clearHeight` at `clearRadius` before the target, plus `clearances`) and is DESCENDING at the
   * target. Uses the same integration as the physics engine (incl. air drag), refined by a secant
   * search. `clear` is false when nothing clears everything — the result is then a best effort.
   */
  solveShot(from: THREE.Vector3, target: AimTarget): { speed: number; angle: number; clear: boolean } | null {
    const c = this.config.launcher;
    const d = Math.hypot(target.point.x - from.x, target.point.z - from.z);
    const h = target.point.y - from.y;
    const obstacles: { distance: number; height: number; ceiling?: boolean }[] = [...(target.clearances ?? [])];
    if (target.clearHeight !== undefined) obstacles.push({ distance: target.clearRadius ?? 0, height: target.clearHeight });
    for (const q of target.ceilings ?? []) obstacles.push({ ...q, ceiling: true });
    // Obstacles in flight order (farthest from the target first), as distances from the launcher.
    const ordered = obstacles.filter((q) => d - q.distance > 0).sort((a, b) => b.distance - a.distance);
    const dists = [...ordered.map((q) => d - q.distance), d];

    const errAt = (angle: number, v: number) => (this.flightHeightAt(from.y, angle, v, d) ?? -10) - target.point.y;
    /** Speed that puts the piece at the target height at distance d (secant search on the drag model). */
    const speedFor = (angle: number): number | null => {
      const denom = 2 * Math.cos(angle) ** 2 * (d * Math.tan(angle) - h);
      if (denom <= 0) return null;
      let v0 = Math.sqrt((G * d * d) / denom);
      // The vacuum speed falls short under air drag (most at steep angles): raise it until the piece gets that far, or
      // the secant search starts on a flat "never arrived" error and gives up.
      let h0 = this.flightHeightAt(from.y, angle, v0, d);
      for (let i = 0; i < 12 && h0 === null && v0 < c.maxSpeed * 1.5; i++) h0 = this.flightHeightAt(from.y, angle, (v0 *= 1.1), d);
      let f0 = (h0 ?? -10) - target.point.y;
      let v1 = v0 * 1.04;
      let f1 = errAt(angle, v1);
      for (let i = 0; i < 8 && Math.abs(f1) > 0.004; i++) {
        const slope = (f1 - f0) / (v1 - v0);
        if (!Number.isFinite(slope) || Math.abs(slope) < 1e-6) break;
        const v2 = clamp(v1 - f1 / slope, 0.5, c.maxSpeed * 1.5);
        v0 = v1;
        f0 = f1;
        v1 = v2;
        f1 = errAt(angle, v1);
      }
      return Math.abs(f1) < 0.03 ? v1 : null;
    };
    const clears = (angle: number, v: number): boolean => {
      const pts = this.simulateFlight(from.y, angle, v, dists);
      const atTarget = pts[pts.length - 1];
      if (!atTarget || (atTarget.vy > 0 && !target.allowRising)) return false; // must be coming DOWN into an open-top goal
      if (target.minEntryAngle !== undefined && Math.atan2(atTarget.vy, atTarget.vx) < target.minEntryAngle) return false;
      return ordered.every((q, i) => (q.ceiling ? (pts[i]?.y ?? Infinity) <= q.height : (pts[i]?.y ?? -Infinity) >= q.height));
    };

    const step = Math.PI / 180;
    let fallback: { speed: number; angle: number; clear: boolean } | null = null;
    let lowestClear: { speed: number; angle: number; clear: boolean } | null = null;
    const reachable = (v: number | null): v is number => v !== null && v <= c.maxSpeed && v >= c.minSpeed * 0.5;
    // The lowest hood angle that clears hardly moves from one tick to the next: when the last one still clears and the one
    // below it still doesn't, there is no need to search up to it again.
    let first = 0;
    if (target.preferredAngle === undefined && this.shotHint > 0 && c.minAngle + this.shotHint * step <= c.maxAngle + 1e-9) {
      const below = c.minAngle + (this.shotHint - 1) * step, at = below + step, vb = speedFor(below);
      if (!(reachable(vb) && clears(below, vb))) {
        const v = speedFor(at);
        if (reachable(v) && clears(at, v)) first = this.shotHint;
      }
    }
    this.shotHint = 0;
    for (let n = first, th = c.minAngle + n * step; th <= c.maxAngle + 1e-9; n++, th = c.minAngle + n * step) {
      const v = speedFor(th);
      if (!reachable(v)) continue;
      if (!clears(th, v)) {
        fallback = { speed: clamp(v, c.minSpeed, c.maxSpeed), angle: th, clear: false }; // steepest reachable so far
        continue;
      }
      this.shotHint ||= n;
      lowestClear ??= { speed: clamp(v, c.minSpeed, c.maxSpeed), angle: th, clear: true };
      if (target.preferredAngle !== undefined && th + step < Math.min(c.maxAngle, target.preferredAngle)) continue;
      // Add a margin for launch noise if the resulting trajectory still clears.
      const withMargin = Math.min(c.maxAngle, th + 4 * step);
      const v2 = speedFor(withMargin);
      if (v2 !== null && v2 <= c.maxSpeed && clears(withMargin, v2)) return { speed: clamp(v2, c.minSpeed, c.maxSpeed), angle: withMargin, clear: true };
      return { speed: clamp(v, c.minSpeed, c.maxSpeed), angle: th, clear: true };
    }
    return lowestClear ?? fallback;
  }

  /** Season policy: allow shots while the turret, hood, or model is still tracking. */
  shootWhileTracking = false;

  /** Shared moving-shot target for actuator tracking and release readiness. */
  private solveMovingShot(pos: THREE.Vector3, target: AimTarget): { speed: number; angle: number; yaw: number; clear: boolean } {
    const c = this.config.launcher, rv = this.body.linvel();
    // Aiming the turret and releasing the shot solve the same problem within one step (and the robot often barely
    // moves between steps): reuse the answer when every input is identical.
    const key = [pos.x, pos.y, pos.z, target.point.x, target.point.y, target.point.z, rv.x, rv.z, target.clearHeight ?? NaN, target.clearRadius ?? NaN,
      target.minEntryAngle ?? NaN, target.preferredAngle ?? NaN, target.allowRising ? 1 : 0, c.minAngle, c.maxAngle, c.minSpeed, c.maxSpeed, c.manualSpeed, c.angle,
      this._projectile.airDamping, this._projectile.drag ?? 0, this.physics.dt, target.clearances?.length ?? -1, target.ceilings?.length ?? -1];
    for (const q of target.clearances ?? []) key.push(q.distance, q.height);
    for (const q of target.ceilings ?? []) key.push(q.distance, q.height);
    const hit = this.movingShotCache;
    if (hit && hit.key.length === key.length && hit.key.every((v, i) => v === key[i] || (v !== v && key[i] !== key[i]))) return hit.value;
    const value = this.solveMovingShotUncached(pos, target, rv);
    this.movingShotCache = { key, value };
    return value;
  }
  private movingShotCache: { key: number[]; value: { speed: number; angle: number; yaw: number; clear: boolean } } | null = null;

  private solveMovingShotUncached(pos: THREE.Vector3, target: AimTarget, rv: { x: number; y: number; z: number }): { speed: number; angle: number; yaw: number; clear: boolean } {
    const c = this.config.launcher;
    const lead: AimTarget = { ...target, point: target.point.clone() };
    let speed = c.manualSpeed, angle = c.angle, clear = true;
    let yaw = Math.atan2(-(lead.point.z-pos.z), lead.point.x-pos.x);
    for (let k = 0; k < 3; k++) {
      const sol = this.solveShot(pos, lead);
      if (!sol) { clear = false; break; }
      speed = sol.speed; angle = sol.angle; clear = sol.clear;
      // Bearing and elevation must describe the same iteration's trajectory.
      yaw = Math.atan2(-(lead.point.z-pos.z), lead.point.x-pos.x);
      const tof = Math.hypot(lead.point.x-pos.x, lead.point.z-pos.z) / Math.max(.1, speed*Math.cos(angle));
      const x = target.point.x-rv.x*tof, z = target.point.z-rv.z*tof;
      if (x === lead.point.x && z === lead.point.z) break; // standing still: the next pass would solve the same shot again
      lead.point.set(x, target.point.y, z);
    }
    return { speed, angle, yaw, clear };
  }

  /**
   * Compute a launch (world position + velocity) toward `target` or straight ahead.
   * Returns null if the launcher can't fire this tick.
   */
  launch(target: AimTarget | null, rng: Rng, finishing = false): { pos: THREE.Vector3; vel: THREE.Vector3; rot?: THREE.Quaternion } | null {
    const c0 = this.config;
    const c = c0.launcher;
    // Wanting to fire runs the hopper's floor rollers toward the indexer, between shots too.
    if (this.bay && c.enabled && this.held.length && !finishing) this.bay.demandFeed();
    // A wide drum over a real hopper: its next few balls are already on their way through it (see planRope).
    const through = !!this.bay && this.wideShooter;
    if (!c.enabled || this.held.length === 0 || (this.fireCooldown > 0 && !through) || this.climbPhase !== 'none' || this.tippedOver) return null;
    // Auto-align robots hold fire until the chassis first points at the target (launcher.alignTolerance, default
    // ~3°). Once a burst is under way they keep firing whatever the heading error: standing still or creeping, the
    // servo keeps every ball on target, but a hard shove or a sudden sprint leaves the chassis behind and the balls
    // fly where the launcher actually points, so they miss.
    if (target && !c.turret && this.config.autoAlign && this.burstTime <= 0 && Math.abs(this.alignError) > (c.alignTolerance ?? 0.05)) return null;
    if (!this.projectileSet && !Robot.warnedProjectile && typeof console !== 'undefined') {
      Robot.warnedProjectile = true;
      console.warn('[robot] robot.projectile was never set from the season game piece — shot solver is using defaults.');
    }
    let ballSide: number | null = null;
    if (through) ballSide = this.rope[0]?.side ?? null;
    else if (this.bay) {
      // Only the ball that has reached the wheels can leave.
      const lanes = launcherExitOffsets(c0).length;
      let pick = this.bay.pickForLaunch(this.exitIndex % lanes);
      // Twin turrets take turns, but one with a ball at its wheels doesn't wait for one that has run dry.
      for (let k = 1; pick < 0 && c.turret && k < lanes; k++) {
        pick = this.bay.pickForLaunch((this.exitIndex + k) % lanes);
        if (pick >= 0) this.exitIndex += k;
      }
      // (Pieces held but never put in the hopper, e.g. scripted, still go the old way.)
      if (pick < 0 && this.bay.occupied) return null;
      this.nextUp(pick);
    }
    const rv = this.body.linvel();
    const heading = this.pose.yaw;
    // Wide dumpers feed whichever lane fills next; separate turrets still alternate.
    const offsets = launcherExitOffsets(c0);
    const ex = this.launcherExit(ballSide ?? offsets[this.exitIndex % offsets.length]);
    // The launcher is bolted to the chassis: a tilted robot launches from a tilted spot, in a tilted direction
    // (the aim below assumes a level robot, so a rocking or tipping robot misses — as it would for real).
    const pos = this.localToWorld(ex.forward, ex.up, -ex.side, new THREE.Vector3());

    let speed = c.manualSpeed;
    let theta = c.angle;
    let aimYaw = c.turret ? this.turretYaw : heading + this.shotYawOffset;
    this.lastShotClear = true;
    if (target && this.config.aimAssist !== 'off') {
      const sol = this.solveMovingShot(pos, target);
      speed = sol.speed;
      theta = sol.angle;
      this.lastShotClear = sol.clear;
      if (this.config.aimAssist === 'full' && c.turret) {
        const toe = offsets.length > 1 ? wrapAngle(sol.yaw - this.turretAim) : 0;
        aimYaw = sol.yaw - toe;
        if (!this.shootWhileTracking && Math.abs(wrapAngle(aimYaw-this.turretYaw)) > (c.alignTolerance ?? .05)) return null;
        aimYaw = this.turretYaw + toe;
      }
    }
    if (!this.shootWhileTracking && (Math.abs(theta-this.shooterPitch) > .035 || !this.scoringMechanismReady)) return null;
    if (this.feedSeconds > 0) {
      this.feedRunning = true;
      this.feedTime += this.physics.dt;
      if (this.feedTime < this.feedSeconds) return null;
      this.feedTime = 0;
    }
    if (through) {
      const first = this.planRope(rng, finishing);
      if (this.fireCooldown > 0) return null;
      if (first < 0) { if (finishing || this.bay!.occupied) return null; }
      else this.nextUp(first);
      // The ball may have been assigned only now: it leaves from where it came through.
      if (ballSide !== this.rope[0].side) { ballSide = this.rope[0].side; pos.copy(this.localToWorld(ex.forward, ex.up, -ballSide, new THREE.Vector3())); }
    }
    // Fire from the current actuator pose; tracking lag remains a physical aiming error.
    if (this.shootWhileTracking) theta = this.shooterPitch;
    this.lastShotAngle = theta;
    // The drawn feed lane nearest where the ball actually left.
    this.lastShotExit = ballSide === null ? this.exitIndex % offsets.length
      : offsets.reduce((best, o, k) => (Math.abs(o - ballSide!) < Math.abs(offsets[best] - ballSide!) ? k : best), 0);
    this.flow?.noteShot(this.lastShotExit);
    // A wide drum empties as one rope of side-by-side clumps (DumperStream); other shooters take single balls.
    const rope = c.unevenFeed && !c.turret && offsets.length > 1;
    if (rope && !through && this.burstTime <= 0) this.dumperStream.reset();
    const ball = through ? this.rope.shift()!.ball
      : rope ? this.dumperStream.next(rng, offsets.length, c.spread, c.speedError, c.rate, this.held.length / Math.max(1, c0.hopperCapacity)) : null;
    this.exitIndex = ball ? ball.nextLane : this.exitIndex + 1;
    this.burstTime = BURST_HOLD_S;
    this.anim.firing = 1;
    const yawN = aimYaw + (ball ? ball.yawError : rng.gauss(0, c.spread));
    const pitchN = theta + (ball ? ball.pitchError : rng.gauss(0, c.spread));
    const sN = speed * (1 + (ball ? ball.speedError : rng.gauss(0, c.speedError)));
    const horiz = sN * Math.cos(pitchN);
    // Loose fuel arrives in clumps, with gaps as the hopper settles. The bounded interval has mean 1/rate;
    // the physical hopper can still delay a shot until a ball arrives.
    // The feed stroke is part of each shot's cycle, not extra time on top of the rate.
    const interval = Math.max(0, (ball ? ball.interval : (c.unevenFeed ? rng.range(.45, 1.55) : 1) / c.rate) - this.feedSeconds);
    const feedDelay = this.packLimit ? Math.max(interval, 2.1 * this._projectile.radius / Math.max(.5, horiz)) : interval;
    // Carry at most one frame of overshoot into the next interval so uneven timing does not reduce average BPS.
    this.shotGap = feedDelay - interval > 0 ? feedDelay : 0;
    this.fireCooldown = feedDelay + (c.unevenFeed ? Math.min(0, this.fireCooldown) : 0);
    const vel = new THREE.Vector3(horiz * Math.cos(yawN), sN * Math.sin(pitchN), -horiz * Math.sin(yawN));
    const r = this.body.rotation();
    const tilt = this.q.set(r.x, r.y, r.z, r.w).multiply(new THREE.Quaternion(0, -Math.sin(heading / 2), 0, Math.cos(heading / 2)));
    vel.applyQuaternion(tilt);
    vel.x += rv.x;
    vel.z += rv.z;
    if (this.feedSeconds <= 0) return { pos, vel };
    // A flat piece leaves edge-on, lying in the plane of its flight.
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(vel.y, Math.hypot(vel.x, vel.z)))
      .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-vel.z, vel.x)));
    return { pos, vel, rot };
  }

  /** Cap the fire rate so balls in one line stay a full ball apart at the apex of their arc, where they are slowest. */
  packLimit = false;

  /** The launched piece is the last one on the list. */
  private nextUp(i: number): void {
    const k = i >= 0 ? this.held.lastIndexOf(i) : -1;
    if (k >= 0) { this.held.splice(k, 1); this.held.push(i); }
  }

  /**
   * The shots a wide drum is about to make, soonest first. A ball needs a moment to get from the kicker through the wheels,
   * so each shot claims the ball lying nearest its spot on the kicker that much ahead of time; it then moves through the
   * shooter without ever stopping and leaves from where it came through, anywhere across the drum.
   */
  /** The trigger was let go with FUEL already past the kicker: it can only go out. */
  get midShot(): boolean { return this.rope.some(s => s.i >= 0); }
  private readonly rope: { ball: DumperBall; at: number; side: number; i: number }[] = [];
  /** Least time between shots that keeps balls apart in the air (0 when nothing asks for it). */
  private shotGap = 0;
  private ropeLane = 0;
  private ropeIdle = 0;
  /** Extend the plan and move its balls along. Returns the ball that is at the exit now, or -1. */
  private planRope(rng: Rng, finishing: boolean): number {
    const c = this.config.launcher, offsets = launcherExitOffsets(this.config), bay = this.bay!, half = Math.abs(offsets[1] - offsets[0]) / 2;
    this.ropeIdle = 0;
    if (finishing) for (let k = this.rope.length - 1; k >= 0; k--) if (this.rope[k].i < 0) this.rope.splice(k, 1);
    if (finishing && !this.rope.length) return -1;
    let eta = Math.max(0, this.fireCooldown);
    for (let k = 0; k < (finishing ? this.rope.length : 12) && (k === 0 || eta <= StowBay.THROUGH_TIME); k++) {
      let shot = this.rope[k];
      if (!shot) {
        // Loose FUEL meets the drum anywhere along a lane's stretch, never past its outer lanes.
        const at = clamp(offsets[this.ropeLane % offsets.length] + (c.unevenFeed ? rng.range(-half, half) : 0), Math.min(offsets[0], offsets[offsets.length - 1]), Math.max(offsets[0], offsets[offsets.length - 1]));
        const ball = c.unevenFeed ? this.dumperStream.next(rng, offsets.length, c.spread, c.speedError, c.rate, this.held.length / Math.max(1, this.config.hopperCapacity))
          : { nextLane: (this.ropeLane + 1) % offsets.length, interval: 1 / c.rate, yawError: rng.gauss(0, c.spread), pitchError: rng.gauss(0, c.spread), speedError: rng.gauss(0, c.speedError) };
        this.ropeLane = ball.nextLane;
        shot = { ball, at, side: at, i: -1 };
        this.rope.push(shot);
      }
      if (shot.i >= 0 && !bay.inChannel(shot.i)) shot.i = -1;
      if (shot.i < 0) {
        const got = bay.takeThrough(-shot.at, half, Math.max(Math.abs(offsets[0]), Math.abs(offsets[offsets.length - 1])));
        if (got) { shot.i = got.i; shot.side = -got.z; }
      }
      if (shot.i >= 0) bay.moveThrough(shot.i, eta);
      eta += Math.max(shot.ball.interval, this.shotGap);
    }
    const first = this.rope[0];
    if (first.i >= 0 && bay.isThrough(first.i)) return first.i;
    // The pile hasn't reached the kicker at this spot: whichever ball is through already goes now.
    const k = this.rope.findIndex(s => s.i >= 0 && bay.isThrough(s.i));
    if (k > 0) { const other = this.rope[k]; [first.i, other.i] = [other.i, first.i]; [first.side, other.side] = [other.side, first.side]; return first.i; }
    return -1;
  }

  /** Next exit a multi-exit dumper fires from. */
  private exitIndex = 0;
  private readonly dumperStream = new DumperStream();
  private lastShotExit: number | null = null;

  /** Hood angle of the most recent shot (for visuals/HUD). */
  lastShotAngle = 0;
  /** False when the last aimed shot had no trajectory that clears the goal rim (too close/far) — for HUD hints. */
  lastShotClear = true;

  /** Pieces this robot launched in the last ~0.6 s (piece index → seconds left): it can't re-intake its own shot. */
  private readonly launchedRecently = new Map<number, number>();
  /**
   * Seconds the feed rollers take to drive a stowed piece into the shooter wheels before it leaves (0 = not modelled).
   * Seasons whose robots visibly hold one piece (2024 NOTES) set it, so the piece travels to the exit instead of
   * jumping there; `feedStroke` (0 to 1) is how far along it is.
   */
  feedSeconds = 0;
  private feedTime = 0;
  private feedRunning = false;
  get feedStroke(): number { return this.feedSeconds > 0 ? Math.min(1, this.feedTime / this.feedSeconds) : 0; }

  /** Robot-frame pose of a flat piece leaving the shooter: at the exit, lying in the plane of the shot. */
  shotPose(position: THREE.Vector3, normal: THREE.Vector3): void {
    const ex = this.launcherExit(), yaw = this.config.launcher.turret ? wrapAngle(this.turretYaw - this.pose.yaw) : this.shotYawOffset;
    position.set(ex.forward, ex.up, -ex.side);
    normal.set(-Math.sin(this.shooterPitch), Math.cos(this.shooterPitch), 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  }

  /** The mesh a season draws the stowed piece with, and its local axis (a ring's hole). Intake tokens end exactly on it. */
  stowedPiece: { mesh: THREE.Object3D; axis: THREE.Vector3 } | null = null;
  private stowedPose(): { position: THREE.Vector3; normal: THREE.Vector3 } | null {
    const s = this.stowedPiece;
    if (!s) return null;
    const m = this.liveMatrix(s.mesh);
    return { position: new THREE.Vector3().setFromMatrixPosition(m), normal: s.axis.clone().transformDirection(m) };
  }

  /**
   * Flat pieces: the drawn piece on its way from its seat into the shooter wheels as the feed rollers push it (`stroke`
   * 0..1), in the robot frame.
   */
  feedPose(stroke: number): { position: THREE.Vector3; normal: THREE.Vector3 } | null {
    const seat = this.stowedPose();
    if (!seat) return null;
    // A model's feed lane (seat → between the wheels, along the barrel) is the way the piece really goes.
    const lane = this.model?.flow?.feed?.(0);
    if (lane && lane.length > 1) {
      const pts = [seat.position, ...lane.slice(1)];
      let left = 0;
      for (let i = 1; i < pts.length; i++) left += pts[i].distanceTo(pts[i - 1]);
      left *= stroke * stroke * (2 - stroke); // from rest, still moving when the wheels take it
      let i = 1;
      while (i < pts.length - 1 && left > pts[i].distanceTo(pts[i - 1])) { left -= pts[i].distanceTo(pts[i - 1]); i++; }
      const along = pts[i].clone().sub(pts[i - 1]), length = along.length();
      along.normalize();
      const flat = seat.normal.clone().addScaledVector(along, -seat.normal.dot(along)).normalize();
      const position = pts[i - 1].clone().addScaledVector(along, Math.min(left, length));
      return { position, normal: seat.normal.lerp(flat, Math.min(1, stroke * 4)).normalize() };
    }
    const to = new THREE.Vector3(), normal = new THREE.Vector3();
    this.shotPose(to, normal);
    if (seat.normal.dot(normal) < 0) normal.negate();
    const k = stroke * stroke * (2 - stroke); // from rest, still moving when the wheels take it
    const turn = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(seat.normal, normal), k);
    return { position: seat.position.lerp(to, k), normal: seat.normal.applyQuaternion(turn) };
  }

  /** World pose of the stowed piece from the physics body (the drawn robot can lag a frame), or null when none is drawn. */
  stowedWorldPose(): { position: THREE.Vector3; normal: THREE.Vector3 } | null {
    const s = this.stowedPose();
    if (!s) return null;
    const t = this.body.translation(), r = this.body.rotation(), q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    return { position: s.position.applyQuaternion(q).add(t as THREE.Vector3), normal: s.normal.applyQuaternion(q) };
  }

  /** World pose of any node of the drawn robot, from the physics body. */
  nodeWorldMatrix(node: THREE.Object3D): THREE.Matrix4 {
    const t = this.body.translation(), r = this.body.rotation();
    return new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion(r.x, r.y, r.z, r.w), new THREE.Vector3(1, 1, 1)).multiply(this.liveMatrix(node));
  }

  noteLaunch(i: number): void {
    this.launchedRecently.set(i, 0.6);
    this.flow?.noteLaunched(i, null);
  }
  justLaunched(i: number): boolean {
    return this.launchedRecently.has(i);
  }

  tick(dt: number): void {
    const launcher = this.config.launcher;
    const uneven = launcher.unevenFeed;
    // A clump held up waiting for a ball makes the time back, so a dumper keeps its rated BPS.
    const catchUp = !uneven ? 0 : !launcher.turret && (launcher.exits ?? 1) > 1 ? ROPE_CATCH_UP_S
      : this.bay?.feedingIndexer && this.burstTime > 0 ? LANE_CATCH_UP_S : dt;
    this.fireCooldown = Math.max(-catchUp, this.fireCooldown - dt);
    this.burstTime = Math.max(0, this.burstTime - dt);
    for (const [i, t] of this.launchedRecently) {
      if (t <= dt) this.launchedRecently.delete(i);
      else this.launchedRecently.set(i, t - dt);
    }
    this.ropeIdle += dt;
    if (this.ropeIdle > 0.12 && this.rope.length) { this.rope.length = 0; this.dumperStream.reset(); }
    if (!this.feedRunning) this.feedTime = Math.max(0, this.feedTime - dt); // let go mid-feed: the rollers back it down
    this.feedRunning = false;
    this.updateClimb(dt);
    this.updateTipped(dt);
    this.bay?.update(dt);
  }

  // ───────────────────────── climbing (simplified, kinematic) ─────────────────────────

  /** Move to `target` pose then rise to `liftZ` (robot origin height) — the season decides targets. */
  startClimb(target: FieldPose, liftZ: number, level: number, slot: number): void {
    if (this.climbPhase !== 'none') return;
    const R = this.physics.R;
    const p = this.pose;
    this.climbFrom = { x: p.x, y: p.y, z: this.elevation, yaw: p.yaw };
    this.climbTo = { x: target.x, y: target.y, z: this.elevation, yaw: target.yaw };
    this.climbTargetLevel = level;
    this.climbSlot = slot;
    this.climbLevel = 0;
    this.climbPhase = 'align';
    this.climbT = 0;
    this.climbDur = 0.6;
    this.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
    this.pendingLift = liftZ;
  }

  private pendingLift = 0;

  /** Physical climb: `grip` drives the chassis onto the element, latches, and winches the robot up. */
  startGripClimb(grip: ClimbGrip, level: number, slot: number): void {
    if (this.climbPhase !== 'none') { grip.destroy(); return; }
    this.grip = grip;
    this.climbTargetLevel = level;
    this.climbSlot = slot;
    this.climbLevel = 0;
    this.climbPhase = 'align';
  }

  /** Let go of the element (missed it, set back down, or match reset). */
  releaseGrip(): void {
    this.grip?.destroy();
    this.grip = null;
  }

  startDescend(): void {
    if (this.climbPhase === 'none' || this.climbPhase === 'lower') return;
    if (this.grip) { this.grip.lower(); this.climbPhase = this.grip.phase === 'lower' ? 'lower' : this.climbPhase; this.climbLevel = 0; return; }
    const p = this.pose;
    this.climbFrom = { x: p.x, y: p.y, z: this.elevation, yaw: p.yaw };
    this.climbTo = { ...this.climbFrom, z: 0.002 };
    this.climbPhase = 'lower';
    this.climbT = 0;
    this.climbDur = Math.max(0.5, this.climbFrom.z * 1.2);
    this.climbLevel = 0;
  }

  private updateClimb(dt: number): void {
    if (this.grip) {
      const phase = this.grip.update(dt, this.enabled);
      if (phase === 'done' || phase === 'missed') {
        this.releaseGrip();
        this.climbPhase = 'none'; this.climbSlot = null; this.climbLevel = 0;
      } else {
        this.climbPhase = phase === 'approach' || phase === 'latch' ? 'align' : phase === 'lift' ? 'rise' : phase === 'hang' ? 'hanging' : 'lower';
        if (phase === 'hang') this.climbLevel = this.climbTargetLevel;
      }
      return;
    }
    if (this.climbPhase === 'none' || this.climbPhase === 'hanging') return;
    if (!this.enabled) return; // disabled robots freeze in place
    this.climbT += dt;
    const k = smoothstep(this.climbT / this.climbDur);
    const a = this.climbFrom;
    const b = this.climbTo;
    const x = lerp(a.x, b.x, k);
    const y = lerp(a.y, b.y, k);
    const z = lerp(a.z, b.z, k);
    const yaw = a.yaw + wrapAngle(b.yaw - a.yaw) * k;
    const w = this.frame.toWorld(x, y, z, this.tmp);
    this.body.setNextKinematicTranslation({ x: w.x, y: w.y, z: w.z });
    this.body.setNextKinematicRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
    if (this.climbT < this.climbDur) return;
    if (this.climbPhase === 'align') {
      this.climbFrom = { ...b };
      this.climbTo = { ...b, z: this.pendingLift };
      this.climbPhase = 'rise';
      this.climbT = 0;
      this.climbDur = Math.max(0.3, this.config.climber.secondsToClimb ?? this.config.climber.secondsPerLevel * this.climbTargetLevel);
    } else if (this.climbPhase === 'rise') {
      this.climbPhase = 'hanging';
      this.climbLevel = this.climbTargetLevel;
    } else if (this.climbPhase === 'lower') {
      this.climbPhase = 'none';
      this.climbSlot = null;
      this.body.setBodyType(this.physics.R.RigidBodyType.Dynamic, true);
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  /** Progress 0..1 of the current climb (for HUD). */
  get climbProgress(): number {
    if (this.replicaClimbProgress !== null) return this.replicaClimbProgress;
    if (this.grip) return this.grip.progress;
    if (this.climbPhase === 'hanging') return 1;
    if (this.climbPhase === 'rise') return clamp(this.climbT / this.climbDur, 0, 1);
    return 0;
  }

  recoveryState(): RecoveryFields { return captureFields(this, 'held enabled turretYaw fireCooldown climbReady climbPhase climbLevel climbTargetLevel climbSlot climbT climbDur climbFrom climbTo blockerDeploy hopperRaised overheadLimit intakeBudget lastHeldCount grounded traction wheelsDown tippedTime wheelsSlipping alignError burstTime shooterPitch aimSolveIn exitIndex lastShotExit lastShotAngle lastShotClear launchedRecently pendingLift ampDeploy'.split(' ')); }
  restoreRecovery(state: RecoveryFields): void {
    restoreFields(this, 'held enabled turretYaw fireCooldown climbReady climbPhase climbLevel climbTargetLevel climbSlot climbT climbDur climbFrom climbTo blockerDeploy hopperRaised overheadLimit intakeBudget lastHeldCount grounded traction wheelsDown tippedTime wheelsSlipping alignError burstTime shooterPitch aimSolveIn exitIndex lastShotExit lastShotAngle lastShotClear launchedRecently pendingLift ampDeploy'.split(' '), state);
    this.replicaClimbProgress = null;
    this.netAct = null;
    this.lastCommand = { ...IDLE_COMMAND };
    this.expansionHeight = -1;
    this.updateHopperEnvelope();
    this.poseBlocker();
    this.hasPrevPose = false;
  }

  // ───────────────────────── multiplayer ─────────────────────────

  /** Set on multiplayer clients (replicas), where climb timing isn't simulated. */
  private replicaClimbProgress: number | null = null;

  netState(cmdSeq = 0): RobotNetState {
    const t = this.body.translation();
    const r = this.body.rotation();
    return {
      id: this.id,
      x: t.x,
      y: t.y,
      z: t.z,
      yaw: yawFromQuat(this.body.rotation()),
      rot: [r.x, r.y, r.z, r.w],
      tipped: this.tippedTime,
      turretYaw: this.turretYaw,
      held: this.held.length,
      enabled: this.enabled,
      climbPhase: Math.max(0, CLIMB_PHASES.indexOf(this.climbPhase)),
      climbLevel: this.climbLevel,
      climbSlot: this.climbSlot,
      climbProgress: this.climbProgress,
      cmdSeq,
      act: this.actBits(),
      hood: this.shooterPitch,
    };
  }

  /** Mechanism bits replicated to clients: 1 intake, 2 pass, 4 shot blocker out, 8 aiming (shoot or pass held), 16 AMP deployed, 64 FUEL in the mouth. */
  private actBits(): number {
    return (this.lastCommand.intake ? 1 : 0) | (this.lastCommand.pass ? 2 : 0) | ((this.manualHopper ? this.hopperRaised : this.lastCommand.block && this.blockerDeploy > 0) ? 4 : 0)
      | (this.lastCommand.shoot || this.lastCommand.pass ? 8 : 0) | (this.ampDeploy ? 16 : 0)
      | (this.collecting > 0 ? 64 : 0);
  }

  /** Replica update from a (possibly interpolated) snapshot. The body is only posed, never simulated. */
  applyNet(s: RobotNetState): void {
    this.body.setTranslation({ x: s.x, y: s.y, z: s.z }, false);
    const q = s.rot ?? [0, Math.sin(s.yaw / 2), 0, Math.cos(s.yaw / 2)];
    this.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, false);
    this.applyNetDiscrete(s);
  }

  /** Everything but the chassis pose (used when the pose comes from client-side prediction). */
  applyNetDiscrete(s: RobotNetState): void {
    this.turretYaw = s.turretYaw;
    this.tippedTime = s.tipped ?? 0;
    if (this.held.length !== s.held) {
      this.held.length = 0;
      for (let i = 0; i < s.held; i++) this.held.push(-1);
    }
    this.enabled = s.enabled;
    this.climbPhase = CLIMB_PHASES[s.climbPhase] ?? 'none';
    this.climbLevel = s.climbLevel;
    this.climbSlot = s.climbSlot;
    this.replicaClimbProgress = s.climbProgress;
    if (s.act !== undefined) this.netAct = s.act;
    if (s.hood !== undefined) {
      this.lastShotAngle = s.hood;
      this.shooterPitch = s.hood;
    }
  }

  // ───────────────────────── misc ─────────────────────────

  resetTo(pose: FieldPose): void {
    this.roofUp = 1;
    const R = this.physics.R;
    this.body.setBodyType(R.RigidBodyType.Dynamic, true);
    const w = this.frame.toWorld(pose.x, pose.y, 0.002);
    this.body.setTranslation({ x: w.x, y: w.y, z: w.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(pose.yaw / 2), z: 0, w: Math.cos(pose.yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.resetDriveState();
    this.releaseGrip();
    this.climbPhase = 'none';
    this.climbLevel = 0;
    this.climbSlot = null;
    this.turretYaw = pose.yaw;
    this.shooterPitch = this.config.model === 'snoopy-6036' ? 0 : this.config.launcher.angle;
    this.turretAxisState?.set(this.turretYaw);
    this.pitchAxisState?.set(this.shooterPitch);
    this.scoringModelReady = false;
    this.scoringSimulated = false;
    this.fireCooldown = 0;
    this.feedTime = 0;
    this.exitIndex = 0;
    this.rope.length = 0;
    this.dumperStream.reset();
    this.lastShotExit = null;
    this.bay?.clear();
    this.held.length = 0;
    this.flow?.clear(0);
    this.blockerDeploy = 0;
    this.hopperRaised = false;
    this.poseBlocker();
  }

  /**
   * Draw pieces travelling through the robot: from where each was captured, along the model's intake path into the
   * stow point, and (multi-piece robots) from the stow up into the shooter while firing. Visual only.
   * `make` builds one piece mesh (lying as it rests on the carpet); `roll` spins it (balls).
   */
  enablePieceFlow(make: () => THREE.Object3D, roll: boolean): void {
    this.flow?.dispose();
    const c = this.config;
    const pieceR = this._projectile.halfHeight ?? this._projectile.radius;
    this.flow = new PieceFlow(this.visual, make, {
      intake: (from) => this.intakePath(from ?? null),
      seat: roll ? undefined : () => this.stowedPose(),
      arrive: this.fuelPiles.length ? position => this.receiveFuel(position) : undefined,
      take: roll && this.fuelPiles.length ? entry => {
        const bins = this.fuelPiles.filter(p => p.userData.fuelRequestedFill > 0 && (p as THREE.InstancedMesh).count > 0);
        let best: THREE.Object3D | undefined, distance = Infinity;
        const local = new THREE.Vector3();
        for (const bin of bins) {
          local.copy(entry).applyMatrix4(this.liveMatrix(bin).invert());
          const surface = bin.userData.fuelSurface();
          for (let i = 0; i < surface.count; i++) {
            const d = local.distanceToSquared(new THREE.Vector3().fromArray(surface.positions, i * 3));
            if (d < distance) { distance = d; best = bin; }
          }
        }
        if (!best) return null;
        const bin = best as THREE.InstancedMesh, matrix = this.liveMatrix(bin);
        const position = bin.userData.takeFuel(entry.clone().applyMatrix4(matrix.clone().invert())) as THREE.Vector3;
        position.applyMatrix4(matrix);
        return { position, release: point => {
          this.receiveFuel(point);
        } };
      } : undefined,
      // One indexer lane per shooter exit (dumper lanes, twin turrets), re-read from the model as it moves.
      feed: c.launcher.enabled && c.hopperCapacity > 1 ? (lane: number) => this.feedPath(lane) : undefined,
      // Real-body hoppers feed their own balls (StowBay); a wide drum never lines balls up in front of its wheels.
      unstaged: () => !!this.bay || this.wideShooter,
      lanes: launcherExitOffsets(c).length,
      launched: roll ? (i) => {
        const pool = this.piecePool;
        if (!pool || pool.state[i] !== 'field') return null;
        const p = pool.position(i);
        return this.visual.worldToLocal(new THREE.Vector3(p.x, p.y, p.z));
      } : undefined,
      drawLaunched: (i, mine) => { if (mine) this.piecePool?.leaving.add(i); else this.piecePool?.leaving.delete(i); },
      // Host: the exit the last shot actually left from. Replicas don't know it and alternate.
      shotLane: () => this.netAct === null ? this.lastShotExit : null,
    }, roll, pieceR, !this.lightweight && Robot.CAD_FUEL_CONTACTS && roll && this.fuelPiles.length && this.visual.userData.fuelCadContacts ? new FuelContacts(this.visual, this.visual, true, true) : undefined);
  }

  /** A drum as wide as the robot: FUEL goes through wherever it meets the kicker. */
  get wideShooter(): boolean { return !this.config.launcher.turret && (this.config.launcher.exits ?? 1) > 1; }

  /** The model's feed lane (robot frame): from where the indexer takes a ball out of the hopper up to the wheels. */
  feedPath(lane = 0): THREE.Vector3[] {
    const c = this.config, pieceR = this._projectile.halfHeight ?? this._projectile.radius;
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const custom = this.model?.flow?.feed?.(lane)?.map(p => p.clone()); // models may hand back cached points
    const offsets = launcherExitOffsets(c), ex = this.launcherExit(offsets[lane % offsets.length]);
    if (custom?.length) {
      // A full-width drum takes FUEL anywhere across it, so each lane lines up with the exit its shot leaves from.
      const end = custom[custom.length - 1];
      if (!c.launcher.turret && offsets.length > 1) {
        const dz = -ex.side - end.z;
        for (const p of custom) p.z += dz;
      }
      return custom;
    }
    const top = ex.up - pieceR - 0.04;
    return [v(-c.frameLength * 0.05, c.bumperTop + pieceR + 0.02, -ex.side), v(ex.forward - 0.1, (c.bumperTop + top) / 2, -ex.side), v(ex.forward, top, -ex.side)];
  }

  /**
   * The model's intake lane for a ball taken at robot-frame `from`: waypoints over the rollers into the hopper, ending
   * just inside the bin. Used by the intake token animation (replicas) and by the real-body pull (StowBay).
   */
  intakePath(from: THREE.Vector3 | null): THREE.Vector3[] {
    const c = this.config, model = this.model;
    const pieceR = this._projectile.halfHeight ?? this._projectile.radius;
    const L = this.fp.length;
    const hopperH = Math.max(0.08, c.height - c.bumperTop - 0.08);
    const hasGround = c.intake.enabled && c.intake.ground !== false;
    const side = hasGround ? groundSideSign(c) : stationSideSign(c);
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const stow = (): THREE.Vector3 => {
      const s = model?.flow?.stow?.();
      if (s) return s;
      if (model?.heldAnchor) return pointIn(this.visual, model.heldAnchor, 0, 0, 0);
      const fill = clamp(this.held.length / Math.max(1, c.hopperCapacity), 0, 1);
      return v(-c.frameLength * 0.1 + (Math.random() - 0.5) * c.frameLength * 0.4, c.bumperTop + pieceR + hopperH * fill * 0.85,
        (Math.random() - 0.5) * c.frameWidth * 0.5);
    };
    const custom = model?.flow?.intake?.(from);
    // Keep the pickup lane instead of snapping captured balls sideways to a randomized intake path.
    if (custom && from && this.fuelPiles.length) {
      const lane = clamp(from.z, -c.intake.width * 0.42, c.intake.width * 0.42);
      for (let i = 0; i < custom.length; i++) custom[i].z = lerp(lane, custom[i].z, i / custom.length);
    }
    const hint = custom?.[custom.length - 1] ?? v(side * c.frameLength * 0.3, c.bumperTop + pieceR, from?.z ?? 0);
    const end = this.fuelEntry(hint) ?? stow();
    if (custom) return [...custom, end];
    const pts: THREE.Vector3[] = [];
    if (hasGround) {
      // Over (or under) the bumper on the intake rollers, then up into the robot.
      pts.push(model?.intakeAnchor ? pointIn(this.visual, model.intakeAnchor, 0, 0, 0) : v(side * (L / 2 - c.bumperThickness * 0.5), c.bumperTop + pieceR * 0.6, 0));
      pts.push(v(side * L * 0.22, Math.max(end.y, c.bumperTop + pieceR) + pieceR * 1.2, end.z * 0.5));
    } else {
      // Station funnel: drop in over the top.
      pts.push(v(side * (L / 2 - 0.05), Math.max(end.y + 0.1, c.height * 0.85), 0));
    }
    pts.push(end);
    return pts;
  }

  /** Show the intake capture zone on the carpet under this robot (the driver's own robot; off for everyone else). */
  showIntakeGuide(on: boolean): void {
    for (const o of this.intakeGuide) o.visible = on;
  }

  /** A piece was just captured at this world position (animates it into the robot when piece flow is on). */
  noteCapture(world: { x: number; y: number; z: number }, rot?: { x: number; y: number; z: number; w: number }): void {
    if (!this.bay) this.flow?.noteCapture(world, rot);
  }

  /** Held pieces still animating into the robot (not yet drawn in the hopper / held position). */
  get piecesInTransit(): number {
    return (this.flow?.inTransit ?? 0) + (this.flow?.staged ?? 0);
  }
  get fuelTransportAudit(): { arrivals: number; blocked: number } | undefined { return this.flow?.transportAudit; }

  /** Hide the generic hopper fill (seasons that draw their own held game piece). */
  hideHopperFill(): void {
    this.hopperFill.visible = false;
  }

  /** Placement seasons draw their own carriage and held pieces. */
  usePlacementVisual(): void {
    this.turret.visible = false;
    this.hopperFill.visible = false;
  }

  /** Pose the visual from the body. `frameDt` overrides the measured frame time for model animation (tests). */
  private readonly prevPos = new THREE.Vector3();
  private readonly prevQuat = new THREE.Quaternion();
  private hasPrevPose = false;

  /** Remember the chassis pose before a physics step (see syncVisual's `alpha`). */
  capturePrevPose(): void {
    const t = this.body.translation(), r = this.body.rotation();
    this.prevPos.set(t.x, t.y, t.z);
    this.prevQuat.set(r.x, r.y, r.z, r.w);
    this.hasPrevPose = true;
  }

  /** Seconds the intake still stays out for FUEL it saw or caught while shooting (see `watchForFuel`). */
  private collecting = 0;
  private watchIn = 0;
  /** FUEL lying by the mouth that the intake went out for and couldn't reach, with how long it has tried. */
  private outOfReach = new Map<number, number>();

  /**
   * While shooting, an intake that shakes or pulls in (`shootIntake`) goes back out for loose FUEL: any that is in its
   * mouth now, or will be within half a second at the present motion (about the time it takes to come out). It stays
   * out a moment after the last one, so a loose row of FUEL doesn't make it flap.
   */
  watchForFuel(pool: GamePiecePool, dt: number): void {
    this.collecting = Math.max(0, this.collecting - dt);
    if (!this.model?.shootIntake || (this.watchIn -= dt) > 0) return;
    this.watchIn = 0.05;
    const c = this.config, cmd = this.lastCommand;
    if (!(cmd.shoot || cmd.pass)) this.outOfReach.clear();
    if (!this.enabled || !cmd.intake || !(cmd.shoot || cmd.pass) || c.intake.ground === false || this.blockerDeploy > 0) return;
    if (this.held.length >= this.hopperCapacity) return;
    if (this.outOfReach.size > 40) this.outOfReach.clear();
    const t = this.body.translation(), v = this.body.linvel(), spin = this.body.angvel().y, r = pool.radius;
    const at = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < pool.count; i++) {
      if (pool.state[i] !== 'field' || this.justLaunched(i)) continue;
      const b = pool.bodies[i].translation(), x = b.x - t.x, z = b.z - t.z;
      if (Math.abs(x) > 4 || Math.abs(z) > 4 || b.y > c.intake.maxHeight) continue;
      const u = pool.bodies[i].linvel();
      const vx = u.x - v.x - spin * z, vz = u.z - v.z + spin * x;
      for (let s = 0; s <= 0.5; s += 0.1) {
        at.x = b.x + vx * s; at.y = b.y; at.z = b.z + vz * s;
        if (!this.groundMouthContains(at, r)) continue;
        // Something lying still against us that it has been out for a while without catching isn't worth staying out for.
        const tried = Math.hypot(vx, vz) > 0.4 ? 0 : (this.outOfReach.get(i) ?? 0) + 0.05;
        this.outOfReach.set(i, tried);
        if (tried > 0.8) break;
        this.collecting = 0.5;
        return;
      }
    }
  }

  private shootTime = 0;
  /** How far out the intake is wanted while this robot shoots (see `ShootIntake`). */
  private shootingIntake(a: RobotAnimState): number {
    const m = this.model?.shootIntake;
    if (!m) return 1;
    // The intake command alone doesn't keep it out (Auto-intake holds it all match): FUEL to pick up does.
    const collecting = a.intaking && ((this.netAct ?? this.actBits()) & 64) !== 0;
    const shooting = a.aiming && !collecting && this.held.length > 0;
    this.shootTime = shooting ? this.shootTime + a.dt : 0;
    let want = 1;
    const to = m.to ?? 0, t = this.shootTime - (m.after ?? 0.4);
    if (shooting && t > 0) {
      if (m.kind === 'retract') want = to;
      else {
        // Shakes about a middle that creeps in as the load goes, then shuts on the last few.
        const stroke = m.stroke ?? 0.3, middle = 0.25 + 0.6 * clamp(a.fill / 0.6, 0, 1);
        want = a.fill < 0.12 ? to : clamp(middle + (Math.sin(t * Math.PI * 2 / (m.period ?? 0.5)) > 0 ? -1 : 1) * stroke / 2, to, 1);
      }
    }
    const now = a.out ?? 1, rate = want > now && !(shooting && m.kind === 'agitate') ? 2.5 : m.kind === 'agitate' ? 2.2 : 1 / (m.time ?? 1.1);
    return now + clamp(want - now, -a.dt * rate, a.dt * rate);
  }
  /** Keep render interpolation in the same coordinate frame after a prediction correction. */
  shiftPreviousPose(dx: number, dz: number, dyaw: number): void {
    if (!this.hasPrevPose) return;
    this.prevPos.x += dx;
    this.prevPos.z += dz;
    this.q.set(0, Math.sin(dyaw / 2), 0, Math.cos(dyaw / 2));
    this.prevQuat.premultiply(this.q);
  }

  /** Where the robot is drawn this frame (the interpolated pose, not the latest physics step): the camera follows this. */
  get visualPose(): FieldPose {
    const f = this.frame.toField(this.visual.position);
    return { x: f.x, y: f.y, yaw: yawFromQuat(this.visual.quaternion) };
  }

  /** `alpha`: how far the clock is between the previous physics step and the latest (1 = draw the latest). */
  syncVisual(frameDt?: number, alpha = 1): void {
    this.bay?.settle();
    const now = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
    const dt = frameDt ?? (this.lastSync < 0 ? 0 : clamp(now - this.lastSync, 0, 0.1));
    this.updateHopperEnvelope();
    if (this.netAct !== null) this.updateRoof(dt, this.pose);
    this.updateHopperNet(dt);
    this.lastSync = now;
    const t = this.body.translation();
    const r = this.body.rotation();
    this.visual.position.set(t.x, t.y, t.z);
    this.visual.quaternion.set(r.x, r.y, r.z, r.w);
    // Render interpolation: physics runs at a fixed 90 Hz but frames don't line up with its steps, so drawing the latest
    // step makes the robot (and the camera chasing it) advance in uneven jumps. Blend from the pose before that step.
    if (alpha < 1 && this.hasPrevPose && this.prevPos.distanceToSquared(this.visual.position) < 1) {
      this.visual.position.lerpVectors(this.prevPos, this.visual.position, alpha);
      this.visual.quaternion.slerpQuaternions(this.prevQuat, this.visual.quaternion, alpha);
    }
    this.flow?.update(dt, this.held.length, 1 / Math.max(0.1, this.config.launcher.rate), this.netAct !== null, this.anim.aiming && this.anim.enabled);
    const cap = Math.max(1, this.config.hopperCapacity);
    const frac = clamp((this.held.length - this.piecesInTransit) / cap, 0, 1);
    this.roundHopper?.set(frac);
    const hopperH = Math.max(0.08, this.config.height - this.config.bumperTop - 0.08);
    this.hopperFill.scale.y = Math.max(0.001, frac);
    this.hopperFill.position.y = this.config.bumperTop + (hopperH * frac) / 2;
    this.contact.visible = t.y < 0.05 && 1 - 2 * (r.x * r.x + r.z * r.z) > 0.99;
    this.turret.rotation.y = wrapAngle(this.turretYaw - yawFromQuat(r));
    if (this.config.model === 'snoopy-6036') {
      this.turret.userData.simulatedShooter = true;
      this.turret.userData.shooterPitch = this.shooterPitch;
    }
    const armBase = Math.max(0.05, this.config.height - this.config.bumperTop);
    const deployment = this.climbPhase === 'none' ? (this.climbReady && this.config.model !== 'spectre-2910' ? 1 : 0) : this.climbPhase === 'align' ? 1 : this.climbPhase === 'rise' ? 1 - .75 * this.climbProgress : .25;
    const armLen = armBase * (.25 + .75 * deployment);
    this.climberArm.scale.y = armLen;
    this.climberArm.position.y = this.config.bumperTop + armLen / 2;
    const lm = this.statusLight.material as THREE.MeshStandardMaterial;
    lm.emissiveIntensity = this.enabled ? 1.1 : 0.08;
    this.animateModel(frameDt);
  }
}

/**
 * Up to 26 vertices of `geo` that are extreme along the axes and diagonals: a tight stand-in for the mesh's convex
 * hull, so a rotated hood's bounds follow its real shape rather than the inflated corners of its local box.
 */
const HULL_DIRS: [number, number, number][] = (() => {
  const d: [number, number, number][] = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) d.push([x, y, z]);
  return d;
})();
function extremePoints(geo: THREE.BufferGeometry): Float32Array {
  const pos = geo.getAttribute('position');
  const best = HULL_DIRS.map(() => -Infinity);
  const idx = HULL_DIRS.map(() => 0);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    for (let k = 0; k < HULL_DIRS.length; k++) {
      const d = HULL_DIRS[k], v = d[0] * x + d[1] * y + d[2] * z;
      if (v > best[k]) { best[k] = v; idx[k] = i; }
    }
  }
  const out = new Float32Array(HULL_DIRS.length * 3);
  HULL_DIRS.forEach((_, k) => { out[k * 3] = pos.getX(idx[k]); out[k * 3 + 1] = pos.getY(idx[k]); out[k * 3 + 2] = pos.getZ(idx[k]); });
  return out;
}
