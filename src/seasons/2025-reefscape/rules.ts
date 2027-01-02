import { captureFields, restoreFields } from '@engine/net/recovery';
import { fitCoralInTool } from './coralVisual';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { bodiesTouching, colliderTouchesBody } from '@engine/physics/contacts';
import { ALLIANCES, opponent, type Alliance } from '@engine/coords';
import type { MatchResults, SeasonContext, SeasonRules } from '@engine/core/season';
import type { PeriodChange } from '@engine/match/clock';
import { PIN_SEPARATION, PinTracker, reportPins } from '@engine/match/pinning';
import { ageContacts, newContact, Referee, type ContactEpisodes } from '@engine/match/referee';
import { throwVelocity } from '@engine/gamepiece/pool';
import { groundSideSign, stationFace, toolLateral } from '@engine/robot/config';
import { animateAlgaeGrip, heldAlgaeGeometry, pressAlgae } from './algaeVisual';
import type { PlaceAnim } from '@engine/robot/models';
import { reachSpeed } from '@engine/robot/mechanismSpeeds';
import { handoffPoint, overBumper } from '@engine/robot/handoff';
import { alongRoute, chuteTurn, blendCoralPose, troughAxis, coralReleasePose, coralTransferPose, ejectTravel, HANDOFF_RECEIVE, pickupTravel, PICKUP_SECONDS } from './transferVisual';
import type { AimTarget, Robot, RobotCommand } from '@engine/robot/robot';
import { clamp, inch, wrapAngle } from '@engine/units';
import * as C from './constants';
import type { HangingNetState } from '@engine/field/hanging';
import { ClimbGrip, type ClimbGripSpec, type GripRecovery } from '@engine/field/climbGrip';
import { coralGeometry, type ReefscapeFieldRefs } from './field';
import { coralPoints, reefscapeResults } from './scoring';

export interface CoralPlacement { i: number; alliance: Alliance; level: number; face: number; branch: number; auto: boolean }
/**
 * Elevator/end effector: `height` = held piece center height, `forward` = piece center out from the robot center along
 * the scoring direction, `side` quarter turns from the front: 0 = front or stowed, +1 / -1 = left / right (side scorers),
 * 2 = back (end scorers that flip the arm over the top).
 * `handoff` runs 0→1 while a floor-intaken CORAL travels from the ground intake into the end effector (0 = none).
 * `eject` runs 0→1 while rollers drive a piece out (0 = none); it leaves at 1. `out` says which piece and where to:
 * unset = CORAL onto a BRANCH, `net` / `proc` = ALGAE into the NET / PROCESSOR, `spit` = CORAL out onto the carpet.
 * `inIntake`: the CORAL stays in the floor intake for L1 (`placement.troughFrom`); `tip`: that intake is tipped out to the
 * trough; `taking`: seconds left of drawing it in; `rehand`: seconds since another level was selected for it.
 * `raised`: the level (or `algae`) the mechanism got into place for; until then auto-align keeps the robot `placement.raiseGap` off the REEF.
 * `stay`: the pose it let go or took a piece in at the REEF, kept until the robot has backed away (lowering there would hit it).
 * `reach` = a low ALGAE pose: down on the carpet for a loose ball (`floor`) or level with the PROCESSOR opening (`proc`).
 */
interface MechanismState { height: number; level: number; harvest: number; forward: number; aligned: boolean; side: number; handoff: number; algae?: boolean; eject?: number; out?: OutKind; reach?: 'floor' | 'proc'; algaeMode?: boolean; carry?: boolean; grab?: number; inIntake?: boolean; tip?: boolean; rehand?: number; taking?: number; raised?: number | 'algae'; harvesting?: boolean; stay?: { height: number; forward: number; side: number; level: number; algae: boolean } }
type OutKind = 'net' | 'proc' | 'spit';

/** One held piece's drawn motion (robot frame): what holds it, its last drawn pose, and the travel in progress (`from` null = seated). */
interface Glide { i: number; holder: string; position: THREE.Vector3; quaternion: THREE.Quaternion; from: THREE.Vector3 | null; fromQ: THREE.Quaternion; age: number; seconds: number; chute?: THREE.Vector3[]; /** The intake that is drawing it in, and `from` in its frame: it rides the intake as that folds. */ ride?: { by: THREE.Object3D; from: THREE.Vector3; fromQ: THREE.Quaternion } }
/** Average speed of a piece being drawn into or across the robot (m/s). [EST, visual only] */
const GLIDE_SPEED = 2.5;
/** No part of a robot (arm and held piece out) reaches further than this from its centre (m). */
const TOUCH_RANGE = 2.5;
/** Handoff progress (drawn) at which a buffered CORAL waits in the conveyor, unless the model says otherwise. */
const BUFFER_PROGRESS = 0.5;
/** Longest a CORAL waits at the end of the conveyor for the end effector to arrive (s). [EST] */
const HANDOFF_WAIT = 1.5;
/** Held ALGAE center height feeding the PROCESSOR: it rolls in over the 7 in sill (§5.6). */
const PROCESSOR_HEIGHT = inch(7) + C.ALGAE_RADIUS + 0.015;

/** Held CORAL center height where the end effector meets the stowed ground intake. [EST] */
const HANDOFF_HEIGHT = 0.42;
/**
 * Time for the end effector's rollers to drive a CORAL out of the tool and onto the BRANCH. The piece is drawn
 * sliding from its seat to the release pose over this time instead of appearing there, and the mechanism holds
 * still until it has left. [EST: about one tube length at ~2 m/s roller surface speed]
 */
export const EJECT_SECONDS = 0.15;
/**
 * ALGAE NET outtake (2025 robots raised the elevator at the BARGE and spat the ALGAE up and over the NET lip rather
 * than shooting it): held ALGAE center at full elevator height and the rollers' fixed outtake velocity. [EST]
 */
const NET_RELEASE_HEIGHT = inch(80);
const NET_OUTTAKE = { up: 3.7, out: 1.5 };
/** Seconds the rollers take to push each kind of piece from its seat to where it leaves the robot. [EST] */
const OUT_SECONDS: Record<OutKind, number> = { net: 0.2, proc: 0.3, spit: 0.25 };
/** Spitting CORAL back through the floor intake: it retraces the whole handoff route first. [EST] */
const REVERSE_SECONDS = 0.5;
/** L1 out of the floor intake: how long its rollers take to send the CORAL into the trough. [EST] */
const TROUGH_SECONDS = 0.35;
/** How far before its release point a CORAL is clear of everything on the REEF (m). */
const RELEASE_IN = 0.25;
/** The way a CORAL leaves the tool: straight down onto L4, along the BRANCH onto L2/L3, level into the trough. */
const releaseTravel = (level: number, dir: number) => level === 4 ? { x: 0, y: 0, z: -1 } : C.dir3(dir, level === 1 ? 0 : -C.BRANCH_ANGLE);
/** A CORAL kept in the floor intake for L1, and another level selected: the intake and the tool get into place before the handoff (s). [EST] */
const REHAND_SECONDS = 0.3;
/** How long a pass-through intake stays down after it picks up a CORAL it keeps (s). [EST] */
const TAKE_SECONDS = 0.2;
/** How far a lowered floor intake reaches past the bumper [CAD, the longest], and how much more room it needs before it comes back down (m). */
const INTAKE_OUT = 0.3, INTAKE_ROOM = 0.04;
/** Bumper to REEF from which a mechanism comes down clear of the trough and the BRANCHES (m). [EST] */
const LOWER_GAP = 0.3;
/** Bumper to REEF at which the claw has the staged ALGAE (m). [EST] */
const HARVEST_GAP = 0.12;
/** How long the tool stays down on the carpet after it has touched a floor ALGAE, while its rollers pull it in (s). [EST] */
const GRAB_SECONDS = 0.35;
/** How squarely the end effector must face the PROCESSOR to feed it (rad). */
const PROCESSOR_FACING = 0.3;
/** Staged reef ALGAE: height of its center above the lower level's nominal height, and how long knocking it off the pipes takes (s). */
const REEF_ALGAE_RISE = 0.08, DISLODGE_SECONDS = 0.2;
/** A fed ALGAE rolls this far past the wall (m) before the HUMAN PLAYER has it, at least at this speed (m/s), within this time (s). */
const DELIVER_DEPTH = 0.4, DELIVER_SPEED = 1.5, DELIVER_SECONDS = 0.6;
export interface ReefscapeNetState {
  placements: CoralPlacement[];
  mechanisms: [number, MechanismState][];
  forcedBarge: Record<Alliance, boolean>;
  /** Swinging cage poses in ALLIANCES order, by station. */
  cages: HangingNetState[];
}

export class ReefscapeRules implements SeasonRules {
  recoveryState() {
    return { visible: this.netState(), fields: captureFields(this, 'plannedTargets hpTimer chuteQueue candidates autoKeys autoTrough passThrough delivering netted dislodging alignNoise simTime defenderTime cageContacts protectedContacts notices launchedBy autoAssessed bargeAssessed'.split(' ')),
      ref: this.ref.recoveryState(), pins: this.pins.recoveryState(), cages: ALLIANCES.flatMap(a => this.refs.cages[a].map(c => c.recoveryState())), grips: this.ctx.robots.flatMap((r) => r.grip && r.climbSlot !== null ? [{ robotId: r.id, slot: r.climbSlot, grip: r.grip.recoveryState() }] : []) as { robotId: number; slot: number; grip: GripRecovery }[] };
  }
  restoreRecovery(state: unknown): void {
    const s = state as ReturnType<ReefscapeRules['recoveryState']>;
    this.applyNetState(s.visible);
    restoreFields(this, 'plannedTargets hpTimer chuteQueue candidates autoKeys autoTrough passThrough delivering netted dislodging alignNoise simTime defenderTime cageContacts protectedContacts notices launchedBy autoAssessed bargeAssessed'.split(' '), s.fields);
    this.ref.restoreRecovery(s.ref);
    this.pins.restoreRecovery(s.pins);
    ALLIANCES.flatMap(a => this.refs.cages[a]).forEach((c, i) => c.restoreRecovery(s.cages[i]));
    // Joints aren't part of the physics snapshot: rebuild each climber's grip on its cage.
    for (const r of this.ctx.robots) r.grip?.destroy();
    for (const r of this.ctx.robots) {
      const g = s.grips.find((x) => x.robotId === r.id);
      r.grip = g ? ClimbGrip.restore(this.ctx.physics, r.body, this.refs.cages[r.alliance][g.slot], g.grip) : null;
    }
  }

  readonly plannedTargets = new Map<number, { face: number; branch: number }>();
  readonly handlesIntake = true;
  readonly placements: CoralPlacement[] = [];
  readonly mechanisms = new Map<number, MechanismState>();
  private readonly carriages = new Map<number, THREE.Group>();
  private readonly masts = new Map<number, THREE.Mesh[]>();
  private readonly elevatorColliders = new Map<number, RAPIER.Collider>();
  /** How long each robot's CORAL has waited at the end of its conveyor for the tool (s). */
  private readonly handoffWait = new Map<number, number>();
  private readonly heldVisuals = new Map<number, { coral: THREE.Mesh; algae: THREE.Mesh }>();
  /** Visual only: per robot and piece type, what holds the piece and how it was last drawn (see `glide`). */
  private readonly glides = new Map<string, Glide>();
  /** Visual only: world position of reef ALGAE that left the REEF this frame. */
  private readonly pulled = new Map<number, THREE.Vector3>();
  /** ALGAE already counted in a PROCESSOR, still rolling through its opening: index → alliance and seconds since. */
  private readonly delivering = new Map<number, { a: Alliance; t: number }>();
  /** ALGAE counted in each NET. They stay real pieces lying in it. */
  private readonly netted = new Map<number, Alliance>();
  /** Reef ALGAE being knocked off its pipes: slid from → to (world), then let go with `v`. */
  private readonly dislodging = new Map<number, { t: number; from: [number, number, number]; to: [number, number, number]; v: [number, number, number] }>();
  private hpTimer: Record<Alliance, number> = { blue: 0, red: 0 };
  /** Manual (H) drops waiting for the CHUTE to clear, by station index; a second CORAL dropped on top of one still in the CHUTE would wedge both. */
  private chuteQueue: Record<Alliance, number[]> = { blue: [], red: [] };
  /** CORAL candidates on a BRANCH / in a trough and how long they've stayed there (s). */
  private readonly candidates = new Map<number, { key: string; t: number }>();
  /** BRANCH keys holding CORAL at the end of AUTO, and L1 counts then (§6.5.1 AUTO credit rules). */
  private readonly autoKeys = new Set<string>();
  private autoTrough: Record<Alliance, number> = { blue: 0, red: 0 };
  /** Pieces released from a mechanism pass through robots briefly: index → match time to restore collisions. */
  private readonly passThrough = new Map<number, number>();
  /** Per-robot vision/alignment error for the current auto-align attempt (m, lateral). */
  private readonly alignNoise = new Map<number, number>();
  private simTime = 0;
  private defenderTime: Record<Alliance, number> = { blue: 0, red: 0 };
  private forcedBarge: Record<Alliance, boolean> = { blue: false, red: false };
  private readonly cageContacts: ContactEpisodes = new Map();
  private readonly protectedContacts: ContactEpisodes = new Map();
  /** G425: 3-count on PINS. */
  private readonly pins = new PinTracker({ rule: 'G425', countSeconds: 3, separation: PIN_SEPARATION });
  private readonly notices = new Map<number, number>();
  private readonly launchedBy = new Map<number, { robotId: number; at: number }>();
  private autoAssessed = false;
  private bargeAssessed = false;
  private readonly coralGeo = coralGeometry();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpQ2 = new THREE.Quaternion();
  private readonly tmpV = new THREE.Vector3();
  /** How far each robot's ALGAE was last drawn from its seat (m): riding in, or on its way out. */
  private readonly algaeAway = new Map<number, number>();
  private readonly algaeGeo = heldAlgaeGeometry(C.ALGAE_RADIUS); // held ALGAE (a handful of meshes): round up close, and it deforms
  private readonly coralMat = new THREE.MeshStandardMaterial({ color: C.COLORS.coral, roughness: 0.65, side: THREE.DoubleSide });
  private readonly algaeMat = new THREE.MeshStandardMaterial({ color: C.COLORS.algae, roughness: 0.7 });

  /** The head referee (shared calls: tipping, collusion, launching at robots, ejecting pieces). */
  readonly ref: Referee;
  constructor(readonly ctx: SeasonContext, readonly refs: ReefscapeFieldRefs) {
    this.ref = new Referee(ctx, { tip: 'G424', collusion: 'G426', launchAtRobot: 'G406', eject: 'G407' });
    for (const robot of ctx.robots) {
      this.mechanisms.set(robot.id, { height: 0.45, level: robot.config.placement!.maxLevel, harvest: 0, forward: robot.footprint.length / 2 - 0.05, aligned: false, side: 0, handoff: 0 });
      const mast = new THREE.Group(); mast.name = 'reefscape-elevator';
      const rails: THREE.Mesh[] = [];
      const alu = new THREE.MeshStandardMaterial({ color: 0xbdc6d0, metalness: 0.7, roughness: 0.4 });
      for (const z of [-0.13, 0.13]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, robot.config.height - 0.2, 0.035), alu);
        rail.position.set(0.15, robot.config.height / 2 + 0.1, z); mast.add(rail); rails.push(rail);
      }
      const carriage = new THREE.Group();
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 0.2), alu);
      beam.name = 'end-effector-arm'; carriage.add(beam);
      const coral = new THREE.Mesh(this.coralGeo, this.coralMat);
      coral.userData.heldGamePiece=true;
      coral.userData.mirrorParent = true;
      const algae = new THREE.Mesh(this.algaeGeo.clone(), this.algaeMat); algae.position.set(0.36, -0.24, 0);
      algae.userData.heldGamePiece = true;
      algae.userData.mirrorGeometry = true;
      // It moves to the tool's own ALGAE seat: the page's copy must follow, or it stays on the hidden generic carriage in the
      // middle of the robot.
      algae.userData.mirrorParent = true;
      coral.visible = algae.visible = false;
      carriage.add(coral, algae); mast.add(carriage); robot.visual.add(mast);
      this.carriages.set(robot.id, carriage); this.heldVisuals.set(robot.id, { coral, algae });
      this.masts.set(robot.id, rails);
      const collider = ctx.physics.world.createCollider(ctx.physics.R.ColliderDesc.cuboid(0.025, (robot.config.height - 0.2) / 2, 0.17)
        .setTranslation(0.15, robot.config.height / 2 + 0.1, 0).setMass(0.1).setCollisionGroups(robot.body.collider(0).collisionGroups()), robot.body);
      this.elevatorColliders.set(robot.id, collider);
    }
  }

  stage(): void {
    const { pool, robots } = this.ctx;
    this.placements.length = 0; this.bufferPassLatch.clear(); for (const m of this.mechanisms.values()) { m.inIntake = m.tip = false; m.rehand = 0; m.raised = m.stay = undefined; } this.autoKeys.clear(); this.candidates.clear(); this.passThrough.clear(); this.delivering.clear(); this.netted.clear(); this.dislodging.clear(); this.launchedBy.clear(); this.cageContacts.clear(); this.protectedContacts.clear(); this.pins.reset(); this.ref.reset();
    this.autoTrough = { blue: 0, red: 0 };
    this.autoAssessed = this.bargeAssessed = false;
    for (const r of robots) r.releaseGrip();
    for (const a of ALLIANCES) for (const cage of this.refs.cages[a]) cage.reset();
    this.hpTimer = { blue: 0, red: 0 };
    this.chuteQueue = { blue: [], red: [] };
    this.defenderTime = { blue: 0, red: 0 }; this.forcedBarge = { blue: false, red: false };
    for (let i = 0; i < pool.count; i++) pool.reserve(i);
    for (const r of robots) r.held.length = 0;
    // 63 CORAL per alliance: 3 marks, up to 3 preloads, all remaining in its stations.
    for (const [ai, a] of ALLIANCES.entries()) {
      const base = ai * 63;
      for (const [k, p] of C.coralMarks(a).entries()) {
        pool.placeField(base + k, p.x, p.y, C.CORAL_LENGTH / 2);
        pool.bodies[base + k].setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }, true);
        // Six starting ALGAE sit atop vertical CORAL as in Figure 6-2.
        pool.placeField(C.CORAL_COUNT + 12 + ai * 3 + k, p.x, p.y, C.CORAL_LENGTH + C.ALGAE_RADIUS);
      }
      let i = base + 3;
      for (const robot of robots.filter((r) => r.alliance === a)) {
        if (robot.config.preload > 0 && robot.config.hopperCapacity > 0) { pool.hold(i, robot.id); robot.held.push(i++); }
      }
      for (; i < base + 63; i++) pool.reserve(i, `station:${a}`);
      for (let f = 0; f < 6; f++) pool.reserve(C.CORAL_COUNT + ai * 6 + f, `reef:${a}:${f}`);
    }
  }

  private isAuto(): boolean { return ['auto', 'auto-pause'].includes(this.ctx.clock.current.id); }
  private activeScoring(): boolean { return this.ctx.clock.started && !this.ctx.clock.finished; }
  private held(robot: Robot, algae: boolean): number | undefined {
    const index = robot.held.find((i) => i >= 0 && (i >= C.CORAL_COUNT) === algae);
    if (index !== undefined || !robot.held.includes(-1)) return index;
    // Replica robot snapshots carry a count (-1 placeholders); the pool carries the real IDs and piece types.
    const { pool } = this.ctx;
    const replica = pool.owner.findIndex((owner, i) => owner === robot.id && pool.state[i] === 'held' && (i >= C.CORAL_COUNT) === algae);
    return replica < 0 ? undefined : replica;
  }
  private readonly bufferPassLatch = new Set<number>();

  private coralBuffered(robot: Robot): boolean {
    return !this.mechanisms.get(robot.id)?.inIntake && robot.config.options?.coralBuffer === true && this.held(robot, true) !== undefined && this.held(robot, false) !== undefined;
  }
  private algaeIndex(a: Alliance, f: number): number { return C.CORAL_COUNT + (a === 'red' ? 0 : 6) + f; }
  reefAlgae(a: Alliance, f: number): boolean { return this.ctx.pool.tag[this.algaeIndex(a, f)] === `reef:${a}:${f}` && this.ctx.pool.state[this.algaeIndex(a, f)] === 'reserve'; }
  private tell(robot: Robot, message: string): void {
    const now = this.ctx.clock.elapsed;
    if (now < (this.notices.get(robot.id) ?? -1)) return;
    this.notices.set(robot.id, now + 2);
    this.ctx.toast(message, 'info', robot.alliance, robot);
  }

  /** BRANCH key used for occupancy and AUTO credit. L1 uses the face's two trough halves. */
  static key(a: Alliance, level: number, face: number, branch: number): string {
    return `${a}:${level}:${face}:${branch}`;
  }
  occupied(a: Alliance, level: number, face: number, branch: number): boolean {
    return level > 1 && this.placements.some((p) => p.alliance === a && p.level === level && p.face === face && p.branch === branch);
  }
  /** Every CORAL lying in (or hanging over) this face of the trough: where along the face, and how far from the REEF's centre. */
  private troughLoad(a: Alliance, face: number): { along: number; radial: number }[] {
    const c = C.reefCenter(a), yaw = C.sideYaw(a, face * Math.PI / 3), n = { x: Math.cos(yaw), y: Math.sin(yaw) }, out: { along: number; radial: number }[] = [];
    for (let i = 0; i < C.CORAL_COUNT; i++) {
      if (this.ctx.pool.state[i] !== 'field') continue;
      const p = this.ctx.frame.toField(this.ctx.pool.position(i)), dx = p.x - c.x, dy = p.y - c.y, radial = dx * n.x + dy * n.y, along = dy * n.x - dx * n.y;
      if (radial > 0.4 && radial < C.REEF_APOTHEM + 0.1 && Math.abs(along) < 0.5 && p.z > 0.35 && p.z < 0.75) out.push({ along, radial });
    }
    return out;
  }
  /** What lies where the next CORAL goes: nothing, a tube against the lip, one in the back row only, or both rows. */
  private troughUnder(load: { along: number; radial: number }[], along: number, lie: 'end' | 'across'): 'empty' | 'lip' | 'back' | 'full' {
    const near = load.filter((q) => Math.abs(q.along - along) < (lie === 'end' ? 0.1 : 0.23));
    if (!near.length) return 'empty';
    if (lie === 'end') return 'full';
    const lip = near.some((q) => q.radial > 0.7), back = near.some((q) => q.radial <= 0.7);
    return lip && back ? 'full' : lip ? 'lip' : 'back';
  }
  /** Staged ALGAE on this face blocks its level (`stagedAlgaeLevel`) until removed. */
  blocked(a: Alliance, level: number, face: number): boolean {
    return level > 1 && level === C.stagedAlgaeLevel(face) && this.reefAlgae(a, face);
  }

  /**
   * The BRANCH the end effector is heading for: the approached face of our REEF, and of its two BRANCHES the one
   * nearest the end effector (preferring open, unblocked ones).
   */
  placementTarget(robot: Robot, level: number, selected?: { face: number; branch: number }): { face: number; branch: number; side: number; approach: ReturnType<typeof C.coralApproach> } | null {
    if (!robot.config.placement!.enabled || level > robot.config.placement!.maxLevel) return null;
    selected ??= this.plannedTargets.get(robot.id);
    const a = robot.alliance;
    const face = selected?.face ?? C.nearestFace(a, robot.pose);
    const m = this.mechanisms.get(robot.id);
    // A side scorer reaches out of whichever side faces the REEF face.
    const side = this.fromIntake(robot, level) ? this.intakeSide(robot) : this.sideToward(robot, C.coralApproach(a, face, 0, level).faceYaw + Math.PI);
    const p = robot.pose, f = m?.forward ?? this.halfDepth(robot, side), dir = p.yaw + side * Math.PI / 2;
    // Choose with the same tool center used by alignPose and ejectCoral. On a side
    // scorer the claw can sit more than half a branch spacing behind the chassis center.
    const lat = this.fromIntake(robot, level) ? 0 : this.toolLateral(robot, side);
    const ee = { x: p.x + Math.cos(dir) * f - Math.sin(dir) * lat, y: p.y + Math.sin(dir) * f + Math.cos(dir) * lat };
    if (level === 1) {
      // The middle is for the second layer: two fit side by side between the pipes, and the next one lies in the notch on top of them.
      // The emptiest place along the trough for the way this robot lays CORAL down; nearest the tool when several are free.
      const lie = this.lie(robot), room = lie === 'end' ? 0.13 : 0.31, load = this.troughLoad(a, face);
      const best = C.TROUGH_SLOTS[lie].filter((t) => !selected || t === 0 || (t < 0 ? 0 : 1) === selected.branch)
        .map((t) => { const approach = C.coralApproach(a, face, t < 0 ? 0 : 1, 1, t); return { t, approach, bad: load.reduce((s, q) => s + Math.max(0, 1 - Math.abs(q.along - t) / room), lie === 'end' && t === 0 ? (load.some((q) => q.along < 0 && q.along > -room) && load.some((q) => q.along > 0 && q.along < room) ? -0.3 : 0.5) : 0), d: Math.hypot(approach.pos.x - ee.x, approach.pos.y - ee.y) }; })
        .sort((x, y) => (Math.abs(x.bad - y.bad) < 0.15 ? 0 : x.bad - y.bad) || (Math.abs(x.d - y.d) < 0.01 ? 0 : x.d - y.d))[0];
      // Over CORAL already lying there it is let go higher and further in, so it drops into the second row or on top
      // instead of shoving into it. Not a whole tube higher: the L2 BRANCHES are right above.
      const pos = { ...best.approach.pos }, under = this.troughUnder(load, best.t, lie);
      if (under === 'lip' || under === 'full') { const { travel } = best.approach; pos.z += lie === 'end' ? 0.06 : under === 'full' ? 0.045 : 0.025; pos.x += travel.x * 0.03; pos.y += travel.y * 0.03; }
      return { face, branch: selected?.branch ?? (best.t < 0 ? 0 : 1), side, approach: { ...best.approach, pos } };
    }
    const options = (selected ? [selected.branch] : [0, 1]).map((branch) => ({ branch, approach: C.coralApproach(a, face, branch, level) }))
      // An open, unblocked BRANCH.
      .map((o) => ({ ...o, d: Math.hypot(o.approach.pos.x - ee.x, o.approach.pos.y - ee.y), bad: Number(this.occupied(a, level, face, o.branch) || this.blocked(a, level, face)) }))
      .sort((x, y) => x.bad - y.bad || (Math.abs(x.d - y.d) < 0.01 ? 0 : x.d - y.d)); // centered: stable pick, not chassis jitter
    return { face, branch: options[0].branch, side, approach: options[0].approach };
  }

  /**
   * Scoring side for a robot facing field yaw `toward`, in quarter turns from the front: 0 for front scorers, +1 (left)
   * / -1 (right) for side scorers, 0 (front) / 2 (back) for end scorers.
   */
  private sideToward(robot: Robot, toward: number): number {
    const mode = robot.config.placement!.scoreSide;
    if (mode === 'ends') return Math.cos(toward - robot.pose.yaw) >= 0 ? 0 : 2;
    if (mode !== 'sides') return 0;
    const only = robot.config.placement!.onlySide;
    if (only) return only === 'left' ? 1 : -1;
    return Math.sin(toward - robot.pose.yaw) >= 0 ? 1 : -1;
  }

  /** The robot's centre, moved across the scoring direction to where an off-centre ALGAE tool is. */
  private toolBase(robot: Robot, side: number): { x: number; y: number } {
    const dir = robot.pose.yaw + side * Math.PI / 2, lat = this.toolLateral(robot, side, true);
    return { x: robot.pose.x - Math.sin(dir) * lat, y: robot.pose.y + Math.cos(dir) * lat };
  }
  /** The end effector's offset across the scoring direction (`placement.toolOffset` / `algaeToolOffset`). */
  private toolLateral(robot: Robot, side: number, algae = false): number {
    return toolLateral(robot.config, side, algae);
  }

  /** Can this robot score L1 out of its floor intake (`placement.troughFrom`)? */
  private intakeScores(robot: Robot): boolean {
    const c = robot.config;
    return c.placement!.enabled && c.placement!.troughFrom === 'intake' && c.intake.enabled && c.intake.primary !== false && c.intake.ground !== false;
  }
  /** Does the CORAL this robot holds go to `level` straight out of its floor intake? Only L1, and only if it never left it. */
  private fromIntake(robot: Robot, level: number): boolean {
    return level === 1 && !!this.mechanisms.get(robot.id)?.inIntake;
  }
  /** How the CORAL it holds will lie in the trough: across the face out of a floor intake, else as its tool holds it. */
  private lie(robot: Robot): 'across' | 'end' {
    return this.fromIntake(robot, 1) ? 'across' : robot.config.placement!.trough ?? 'across';
  }

  /** Bumper to the nearest REEF face (m), and that face's outward direction. */
  private reefGap(robot: Robot): { gap: number; x: number; y: number } {
    const p = robot.pose, a = ALLIANCES.reduce((q, r) => { const c = C.reefCenter(r), d = C.reefCenter(q); return Math.hypot(c.x - p.x, c.y - p.y) < Math.hypot(d.x - p.x, d.y - p.y) ? r : q; });
    const reef = C.reefCenter(a), yaw = C.sideYaw(a, C.nearestFace(a, p) * Math.PI / 3), x = Math.cos(yaw), y = Math.sin(yaw);
    const half = (Math.abs(Math.cos(p.yaw - yaw)) * robot.footprint.length + Math.abs(Math.sin(p.yaw - yaw)) * robot.footprint.width) / 2;
    return { gap: (p.x - reef.x) * x + (p.y - reef.y) * y - half - C.REEF_APOTHEM, x, y };
  }

  /** Would this robot's lowered floor intake stand in a REEF? */
  private intakeInReef(robot: Robot): boolean {
    if (robot.config.intake.ground === false) return false;
    const out = this.halfDepth(robot, this.intakeSide(robot)) + INTAKE_OUT + (robot.intakeBlocked ? INTAKE_ROOM : 0), half = robot.config.intake.width / 2;
    const dir = robot.pose.yaw + this.intakeSide(robot) * Math.PI / 2, c = Math.cos(dir), s = Math.sin(dir);
    return ALLIANCES.some((a) => {
      const reef = C.reefCenter(a), x = robot.pose.x - reef.x, y = robot.pose.y - reef.y;
      if (Math.hypot(x, y) > out + half + C.REEF_APOTHEM * 1.16) return false;
      for (const u of [out, out - 0.1, out - 0.2]) for (const k of [-1, -0.5, 0, 0.5, 1]) {
        const px = x + c * u - s * k * half, py = y + s * u + c * k * half;
        if ([0, 1, 2, 3, 4, 5].every((f) => px * Math.cos(f * Math.PI / 3) + py * Math.sin(f * Math.PI / 3) < C.REEF_APOTHEM)) return true;
      }
      return false;
    });
  }
  /** Face of the CORAL floor intake, in quarter turns from the front (1 = left, 2 = back, -1 = right). */
  private intakeSide(robot: Robot): number {
    const m = robot.mouth('coral');
    return m.yaw === undefined ? (m.side > 0 ? 0 : 2) : Math.round(m.yaw / (Math.PI / 2));
  }

  /** Half the bumper-to-bumper depth along the scoring direction (`side` in quarter turns, when it isn't the usual one). */
  private halfDepth(robot: Robot, side?: number): number {
    if (side !== undefined) return (side % 2 ? robot.footprint.width : robot.footprint.length) / 2;
    return robot.config.placement!.scoreSide === 'sides' ? robot.footprint.width / 2 : robot.footprint.length / 2;
  }

  /** How far out from its center (along the scoring direction) this robot's end effector can hold CORAL. */
  private forwardRange(robot: Robot, side?: number): [number, number] {
    return [this.halfDepth(robot, side) - 0.15, this.halfDepth(robot, side) + robot.config.placement!.reach];
  }

  /**
   * Where to stand to outtake ALGAE into our NET from a raised elevator: facing the BARGE (side-on for side scorers),
   * at the distance the fixed outtake arc needs to drop the ALGAE in the middle of the NET. Null without NET scoring.
   */
  netPose(robot: Robot): { x: number; y: number; yaw: number; reachable: boolean; side: number } | null {
    if (!robot.config.options?.net || !robot.config.intake.secondary) return null;
    const n = C.netCenter(robot.alliance);
    const toward = robot.pose.x <= n.x ? 0 : Math.PI;
    const side = robot.config.placement!.netSide === 'back' ? 2 : this.sideToward(robot, toward);
    const land = C.NET_HEIGHT + C.ALGAE_RADIUS + 0.02, g = 9.81, up = NET_OUTTAKE.up;
    const flight = (up + Math.sqrt(up * up + 2 * g * (NET_RELEASE_HEIGHT - land))) / g;
    const out = NET_OUTTAKE.out * flight + this.netForward(robot);
    const y = clamp(robot.pose.y, n.y - C.NET_LENGTH / 2 + 0.45, n.y + C.NET_LENGTH / 2 - 0.45);
    return { x: n.x - Math.cos(toward) * out, y, yaw: toward - side * Math.PI / 2, reachable: true, side };
  }

  /** End effector reach (from the robot center) while outtaking ALGAE: just past the bumper. */
  private netForward(robot: Robot): number {
    if (robot.config.placement!.netSide === 'back') return 0.1; // straight off the top of the elevator
    const [fMin, fMax] = this.forwardRange(robot);
    return clamp(this.halfDepth(robot) + 0.05, fMin, fMax);
  }

  private nearProcessor(robot: Robot): boolean {
    const p = C.processor(robot.alliance);
    return Math.hypot(p.x - robot.pose.x, p.y - robot.pose.y) <= 1.45;
  }

  /**
   * The driver is asking for a NET outtake. ALGAE has its own button (G, away from the PROCESSOR) so it scores while
   * CORAL is also held; Space still shoots the NET when the robot holds only ALGAE.
   */
  private wantsNet(robot: Robot, cmd: RobotCommand): boolean {
    if (this.held(robot, true) === undefined || !robot.config.options?.net) return false;
    if (cmd.shoot) return this.held(robot, false) === undefined;
    return cmd.pass && !(robot.config.processor!.enabled && this.nearProcessor(robot));
  }

  /** Holding ALGAE close enough to the BARGE to raise the elevator for the NET. */
  private atNet(robot: Robot): ReturnType<ReefscapeRules['netPose']> {
    if (this.held(robot, true) === undefined) return null;
    const pose = this.netPose(robot);
    return pose && Math.hypot(pose.x - robot.pose.x, pose.y - robot.pose.y) < 1.6 ? pose : null;
  }

  /**
   * Reef auto-align (driver holds Space with CORAL near the REEF): drive to the pose that puts the end effector on
   * the target BRANCH — bumpers ~3 cm off the REEF base (against it for L4), facing it — like the vision/pose alignment most 2025
   * robots used. A small per-attempt lateral error models vision noise.
   */
  alignPose(robot: Robot, level: number, selected?: { face: number; branch: number }): { x: number; y: number; yaw: number; reachable: boolean; nx: number; ny: number; out: number } | null {
    const t = this.placementTarget(robot, level, selected);
    if (!t) return null;
    const a = robot.alliance, c = C.reefCenter(a), yawOut = t.approach.faceYaw;
    const n = { x: Math.cos(yawOut), y: Math.sin(yawOut) }, tan = { x: -n.y, y: n.x };
    const rel = { x: t.approach.pos.x - c.x, y: t.approach.pos.y - c.y };
    // An off-center tool (`toolOffset`) puts the robot center beside the BRANCH so the tool lines up on it.
    const radial = rel.x * n.x + rel.y * n.y, own = this.fromIntake(robot, level), lateral = rel.x * tan.x + rel.y * tan.y + (own ? 0 : this.toolLateral(robot, t.side)) + (this.alignNoise.get(robot.id) ?? 0);
    const [fMin, fMax] = this.forwardRange(robot, own ? t.side : undefined);
    const bumper = C.REEF_APOTHEM + this.halfDepth(robot, own ? t.side : undefined) + (own ? robot.config.placement!.troughGap ?? 0.03 : level === 4 ? 0.005 : 0.03); // L4's pipe stands furthest in: bumpers right up to the REEF
    // Robot center distance from the REEF center: as close as the bumpers allow, while the end effector reaches.
    const centerR = Math.max(bumper, radial + Math.max(fMin, own ? 0 : robot.config.placement!.standoff?.[level - 1] ?? 0));
    const reachable = centerR - radial <= fMax + 1e-6;
    // Face the REEF with the scoring side: nose-in, or side-on for side scorers.
    return { x: c.x + n.x * centerR + tan.x * lateral, y: c.y + n.y * centerR + tan.y * lateral, yaw: yawOut + Math.PI - t.side * Math.PI / 2, reachable, nx: n.x, ny: n.y, out: centerR - radial };
  }

  adjustCommand(robot: Robot, cmd: RobotCommand, _dt: number): RobotCommand {
    const m = this.mechanisms.get(robot.id);
    if (!m) return cmd;
    // Once the rollers engage, finish this assisted release before accepting a new
    // level or drive command. Manual placement still inherits the driver's motion.
    if (robot.config.autoAlign && (m.eject ?? 0) > 0 && m.out !== 'spit') return { ...cmd, vx: 0, vy: 0, omega: 0 };
    m.aligned = false;
    const coral = this.held(robot, false);
    const reef = C.reefCenter(robot.alliance);
    const near = Math.hypot(robot.pose.x - reef.x, robot.pose.y - reef.y) < C.REEF_APOTHEM + 2.2;
    // Near the BARGE, the same assist lines up the NET outtake (ALGAE button, or Space holding only ALGAE).
    const algaeNet = this.wantsNet(robot, cmd);
    const coralPlace = cmd.shoot && coral !== undefined && !this.coralBuffered(robot);
    const net = algaeNet ? this.netPose(robot) : null;
    const nearNet = !!net && Math.hypot(net.x - robot.pose.x, net.y - robot.pose.y) < 2.5;
    // At the PROCESSOR it turns the end effector to the opening; the driver keeps the position.
    if (robot.config.autoAlign && cmd.pass && !cmd.shoot && !robot.isClimbing && robot.config.processor!.enabled && this.held(robot, true) !== undefined && this.nearProcessor(robot)) {
      const err = this.processorError(robot);
      if (Math.abs(err) > 0.05) return { ...cmd, omega: clamp(err * 6, -robot.config.maxOmega, robot.config.maxOmega) };
    }
    // ALGAE off the REEF: the driver drives, but not up against it before the tool is up.
    const raiseGap = robot.config.placement!.raiseGap ?? 0;
    if (raiseGap && robot.config.autoAlign && m.harvesting && !robot.isClimbing) {
      const g = this.reefGap(robot), out = cmd.vx * g.x + cmd.vy * g.y, up = m.raised === 'algae';
      // Then it rolls in to the ball, unless the driver pulls away.
      const least = up ? -clamp((g.gap - HARVEST_GAP) * 6, 0, 1.2) : clamp((raiseGap - g.gap) * 6, -robot.config.maxSpeed, 1.5);
      if (up ? out > least && out < 0.1 : out < least) return { ...cmd, vx: cmd.vx + (least - out) * g.x, vy: cmd.vy + (least - out) * g.y };
    }
    if (!robot.config.autoAlign || !(coralPlace || algaeNet) || robot.isClimbing || !(coralPlace ? near : nearNet)) {
      if (!cmd.shoot && !algaeNet) this.alignNoise.delete(robot.id);
      return cmd;
    }
    if (!this.alignNoise.has(robot.id)) this.alignNoise.set(robot.id, this.ctx.rng.gauss(0, 0.006));
    const level = Math.round(clamp(cmd.scoringLevel ?? m.level, 1, robot.config.placement!.maxLevel));
    const place = coralPlace ? this.alignPose(robot, level) : null, pose = coralPlace ? place : net;
    if (!pose) return cmd;
    // The mechanism gets into place before the robot rolls in: swinging up against the REEF it would hit it.
    const back = place && m.raised !== level && !this.fromIntake(robot, level) ? raiseGap : 0;
    const p = robot.pose;
    const dx = pose.x + back * (place?.nx ?? 0) - p.x, dy = pose.y + back * (place?.ny ?? 0) - p.y, d = Math.hypot(dx, dy);
    const yawErr = wrapAngle(pose.yaw - p.yaw);
    const speed = Math.min(1.8, robot.config.maxSpeed, d * 4 + 0.05);
    m.aligned = !back && d < 0.012 && Math.abs(yawErr) < 0.02 && pose.reachable;
    return { ...cmd, vx: d > 0.004 ? (dx / d) * speed : 0, vy: d > 0.004 ? (dy / d) * speed : 0, omega: clamp(yawErr * 6, -robot.config.maxOmega, robot.config.maxOmega) };
  }

  handleMechanisms(robot: Robot, cmd: RobotCommand, dt: number): boolean {
    const m = this.mechanisms.get(robot.id)!;
    const mechanism = robot.config.placement!;
    if (!cmd.pass) this.bufferPassLatch.delete(robot.id);
    if ((m.eject ?? 0) > 0) {
      // The rollers are driving a piece out of the end effector: the mechanism holds its pose until the piece leaves.
      const out = m.out, i = this.held(robot, out === 'net' || out === 'proc');
      m.eject = (m.eject ?? 0) + dt / (out === undefined ? (this.fromIntake(robot, m.level) ? TROUGH_SECONDS : EJECT_SECONDS) : out === 'spit' && !m.inIntake && this.reverses(robot) ? REVERSE_SECONDS : OUT_SECONDS[out]);
      if (i === undefined) { m.eject = 0; m.out = undefined; }
      else if (m.eject >= 1) {
        m.eject = 0; m.out = undefined;
        if (out === undefined) this.ejectCoral(robot, i, m.level);
        else if (out === 'net') this.outtakeNet(robot, i);
        else if (out === 'proc') this.releaseToProcessor(robot, i);
        else this.spitCoral(robot, i);
      }
      robot.placeAnim = this.placeAnim(robot, m);
      robot.advanceScoringMechanisms(dt);
      return true;
    }
    m.level = Math.round(clamp(cmd.scoringLevel ?? m.level, 1, mechanism.maxLevel));
    robot.intakeBlocked = this.intakeInReef(robot);
    const coral = this.held(robot, false), algae = this.held(robot, true);
    // L1 selected with a CORAL waiting in the folded floor intake: it is already where it is scored from.
    if (m.level === 1 && this.coralBuffered(robot) && robot.config.options?.coralBufferLocation === 'intake' && this.intakeScores(robot)) m.inIntake = true;
    m.taking = m.inIntake ? Math.max(0, (m.taking ?? 0) - dt) : 0;
    m.rehand = m.inIntake && m.level > 1 ? (m.rehand ?? 0) + dt : 0;
    if (m.inIntake && (coral === undefined || m.rehand > REHAND_SECONDS)) {
      // Another level after all: the intake hands it over as it would have on the way in (a folding one is already up).
      m.inIntake = false; m.rehand = 0;
      if (coral !== undefined) m.handoff = this.handoffTime(robot, this.returnFrom(robot));
    }
    const buffered = this.coralBuffered(robot);
    if (buffered) m.handoff = 0; // CORAL waits in its buffer until the ALGAE leaves.
    // A floor-intaken CORAL is still on its way from the ground intake into the end effector. It waits at the end of the
    // conveyor until the tool is there to take it.
    const waiting = m.handoff >= this.handoffTime(robot, HANDOFF_RECEIVE) && !robot.scoringMechanismReady && (this.handoffWait.get(robot.id) ?? 0) < HANDOFF_WAIT;
    this.handoffWait.set(robot.id, waiting ? (this.handoffWait.get(robot.id) ?? 0) + dt : m.handoff > 0 ? this.handoffWait.get(robot.id) ?? 0 : 0);
    if (m.handoff > 0 && !waiting) {
      m.handoff += dt / Math.max(0.05, mechanism.handoffSeconds ?? 0.5);
      if (m.handoff >= 1 || coral === undefined) m.handoff = 0;
    }
    const handingOff = m.handoff > 0 || (!!m.inIntake && m.level > 1);
    const target = coral !== undefined && !handingOff && !buffered ? this.placementTarget(robot, m.level) : null;
    const algaeNet = this.wantsNet(robot, cmd);
    const net = algaeNet ? this.atNet(robot) : null;
    // The elevator / arm only move into scoring position while the driver holds Space (CORAL) or G (ALGAE, the same
    // buttons that start auto-align); otherwise they stay stowed low for driving. A tipped-over robot is helpless.
    const placing = cmd.shoot && coral !== undefined && !buffered;
    m.algae = algae !== undefined && (buffered || cmd.pass || coral === undefined || (!!m.inIntake && !placing));
    const netDeploy = !!net && !placing;
    const deploy = (cmd.shoot || netDeploy) && !robot.tippedOver;
    // Holding CORAL: the elevator rides at the selected level and the end effector reaches toward the BRANCH.
    let desiredHeight = target && deploy && placing ? target.approach.pos.z : handingOff ? HANDOFF_HEIGHT : 0.45;
    const own = this.fromIntake(robot, m.level) && target ? target.side : undefined;
    const [fMin, fMax] = this.forwardRange(robot, own);
    let desiredForward = handingOff ? fMin : this.halfDepth(robot) - 0.05;
    let need = desiredForward;
    // Side scorers swing out toward the REEF only when there (stowed while driving around).
    const home = C.reefCenter(robot.alliance);
    const atReef = Math.hypot(robot.pose.x - home.x, robot.pose.y - home.y) < C.REEF_APOTHEM + 1.6;
    m.side = deploy ? (placing && atReef ? target?.side : undefined) ?? (netDeploy ? net?.side : undefined) ?? 0 : 0;
    m.tip = this.fromIntake(robot, m.level) && placing && deploy && atReef && !!target;
    if (target && deploy && placing) {
      const p = robot.pose, dir = p.yaw + m.side * Math.PI / 2;
      need = (target.approach.pos.x - p.x) * Math.cos(dir) + (target.approach.pos.y - p.y) * Math.sin(dir);
      // Driving itself in, it reaches as far as it will have to once it is there.
      const there = robot.config.autoAlign ? this.alignPose(robot, m.level)?.out ?? need : need;
      desiredForward = clamp(Math.abs(need - there) > 0.03 ? there : need, fMin, fMax);
    } else if (net && netDeploy && deploy) {
      // ALGAE at the BARGE: the elevator goes to full height to outtake over the NET.
      desiredHeight = NET_RELEASE_HEIGHT;
      desiredForward = this.netForward(robot);
    }
    const processing = algae !== undefined && !placing && cmd.pass && !!robot.config.processor!.enabled && this.nearProcessor(robot) && !robot.tippedOver;
    if (processing) {
      // Level with the PROCESSOR opening, held out over the bumper.
      desiredHeight = PROCESSOR_HEIGHT;
      desiredForward = clamp(this.halfDepth(robot) + C.ALGAE_RADIUS + 0.04, fMin, Math.max(fMax, this.halfDepth(robot) + C.ALGAE_RADIUS + 0.04));
      m.side = this.processorSide(robot);
    }
    // ALGAE is neutral: it can be collected from either reef (G410 protects only opponent CORAL).
    const harvestAlliance = ALLIANCES.reduce((nearest, a) => {
      const p = C.reefCenter(a), q = C.reefCenter(nearest);
      return Math.hypot(p.x - robot.pose.x, p.y - robot.pose.y) < Math.hypot(q.x - robot.pose.x, q.y - robot.pose.y) ? a : nearest;
    }, robot.alliance);
    const face = C.nearestFace(harvestAlliance, robot.pose);
    const reef = C.reefCenter(harvestAlliance);
    const nearReef = Math.hypot(robot.pose.x - reef.x, robot.pose.y - reef.y) < C.REEF_APOTHEM - 0.07 + robot.config.frameLength / 2 + mechanism.reach + C.ALGAE_RADIUS;
    // Empty CORAL-only robots can dislodge ALGAE, but carrying ALGAE blocks further removal.
    const canHold = robot.config.intake.secondary && robot.config.intake.enabled && algae === undefined && robot.capacityLeft > 0;
    const hasTool = robot.config.intake.secondary || mechanism.enabled;
    const harvest = algae === undefined && cmd.intake && cmd.algaeMode && !cmd.shoot && hasTool && C.stagedAlgaeLevel(face) <= mechanism.maxLevel && nearReef && this.reefAlgae(harvestAlliance, face);
    if (harvest && canHold) m.algae = true;
    m.harvesting = harvest;
    m.algaeMode = cmd.intake && !!cmd.algaeMode;
    // A floor ALGAE is pulled into the tool while the tool is still down there; only then does it lift off with it.
    m.grab = algae !== undefined && !processing && !deploy ? Math.max(0, (m.grab ?? 0) - dt) : 0;
    m.carry = !!m.algae && !harvest && !deploy && !processing && !handingOff && !m.grab;
    m.reach = processing ? 'proc' : m.grab ? 'floor' : cmd.intake && cmd.algaeMode && !cmd.shoot && canHold && !harvest && robot.config.options?.algaeGround && !robot.tippedOver ? 'floor' : undefined;
    if (harvest) {
      desiredHeight = this.reefAlgaePoint(harvestAlliance, face).z;
      // Reach out to the ALGAE, as far as the mechanism goes.
      const at = this.reefAlgaePoint(harvestAlliance, face);
      m.side = this.sideToward(robot, Math.atan2(at.y - robot.pose.y, at.x - robot.pose.x));
      const dir = robot.pose.yaw + m.side * Math.PI / 2, out = (at.x - robot.pose.x) * Math.cos(dir) + (at.y - robot.pose.y) * Math.sin(dir);
      desiredForward = clamp(out, desiredForward, Math.max(desiredForward, fMax));
    }
    // What it just did at the REEF is done: it lowers once the robot has backed away.
    if (m.stay && (harvest || processing || netDeploy || (placing && target) || handingOff || robot.isClimbing || robot.tippedOver || this.reefGap(robot).gap > LOWER_GAP)) m.stay = undefined;
    if (m.stay) { desiredHeight = m.stay.height; desiredForward = m.stay.forward; m.side = m.stay.side; m.algae = m.stay.algae; m.carry = false; m.reach = undefined; }
    m.height += clamp(desiredHeight - m.height, -mechanism.liftSpeed * dt, mechanism.liftSpeed * dt);
    const reachRate = reachSpeed(robot.config.model) * dt;
    m.forward += clamp(desiredForward - m.forward, -reachRate, reachRate);
    this.updateElevatorCollider(robot, m.height);
    robot.placeAnim = this.placeAnim(robot, m);
    robot.advanceScoringMechanisms(dt);
    if (robot.isClimbing) return true;
    const moving = harvest ? 'algae' : target && deploy && placing ? m.level : undefined;
    if (m.raised !== moving) m.raised = undefined;
    if (moving !== undefined && robot.scoringMechanismReady && Math.abs(m.height - desiredHeight) < 0.02 && Math.abs(m.forward - desiredForward) < 0.02) m.raised = moving;
    if (harvest && Math.abs(m.height - desiredHeight) < 0.06 && (m.harvest > 0 || robot.scoringMechanismReady) && (!mechanism.raiseGap || !robot.config.autoAlign || this.reefGap(robot).gap < HARVEST_GAP + 0.04)) {
      m.harvest += dt;
      if (m.harvest >= mechanism.harvestSeconds) {
        const i = this.algaeIndex(harvestAlliance, face);
        this.ctx.pool.tag[i] = null; m.harvest = 0;
        if (canHold) {
          // Its body leaves from where it was staged, so it is drawn being pulled off the pipes into the claw.
          const at = this.reefAlgaePoint(harvestAlliance, face);
          this.ctx.pool.placeWorld(i, this.ctx.frame.toWorld(at.x, at.y, at.z));
          this.ctx.pool.hold(i, robot.id); robot.held.push(i);
          m.stay = { height: m.height, forward: m.forward, side: m.side, level: m.level, algae: true };
          this.ctx.toast('ALGAE removed · branch level cleared', 'good', robot.alliance, robot);
        } else {
          this.dislodgeAlgae(robot, i, harvestAlliance, face);
          this.ctx.toast('ALGAE knocked off the REEF · branch level cleared', 'good', robot.alliance, robot);
        }
      }
    } else m.harvest = 0;
    if (cmd.intake && robot.config.intake.enabled) this.intake(robot, !!cmd.algaeMode);
    if (cmd.shoot && coral !== undefined && robot.fireCooldown <= 0) {
      if (buffered) { this.tell(robot, 'Score ALGAE with G first · CORAL is waiting in its buffer'); return true; }
      if (!mechanism.enabled) { this.tell(robot, 'No CORAL scorer on this robot · G ejects held CORAL'); return true; }
      if (handingOff || !target) return true;
      if (need > fMax + 0.03) { this.tell(robot, robot.config.autoAlign ? 'Too far from the REEF · hold Space closer to auto-align' : 'Out of reach · drive closer to the REEF'); return true; }
      if (need < fMin - 0.03) { this.tell(robot, 'Too close for the end effector · back off the REEF'); return true; }
      // Auto-align robots wait until lined up; manual robots release wherever the driver put them.
      if (robot.config.autoAlign && !m.aligned) return true;
      if (Math.abs(m.height - desiredHeight) > 0.02 || Math.abs(m.forward - desiredForward) > 0.02) return true;
      if (!robot.scoringMechanismReady) return true;
      m.eject = 1e-6; // the rollers start driving it out; ejectCoral releases it once it has left the tool
    } else if (algae !== undefined && robot.fireCooldown <= 0 && (cmd.pass || cmd.shoot)) {
      if (!robot.scoringMechanismReady) return true;
      if (cmd.pass && robot.config.processor!.enabled && (this.nearProcessor(robot) || !robot.config.options?.net)) { if (!processing || (Math.abs(m.height - desiredHeight) < 0.03 && Math.abs(m.forward - desiredForward) < 0.03)) this.feedProcessor(robot, m); }
      else if (algaeNet) {
        if (!net) this.tell(robot, 'Drive up to the BARGE facing your NET · the elevator rises and outtakes the ALGAE');
        else if ((!robot.config.autoAlign || m.aligned) && Math.abs(m.height - desiredHeight) < 0.03 && Math.abs(m.forward - desiredForward) < 0.03) this.startOut(m, 'net');
      } else this.tell(robot, cmd.pass ? 'No ALGAE scoring mechanism on this robot' : 'No ALGAE NET mechanism on this robot');
    } else if (cmd.pass && coral !== undefined && !this.bufferPassLatch.has(robot.id) && robot.fireCooldown <= 0) {
      // Short reverse-intake ejection is the explicit G412 exception (about 3 ft).
      m.handoff = 0; m.tip = !!m.inIntake;
      this.startOut(m, 'spit');
    }
    return true;
  }

  private startOut(m: MechanismState, out: OutKind): void { m.out = out; m.eject = 1e-6; }

  /** CORAL goes back out the way it came when a floor intake hands it to a separate end effector; otherwise the tool spits it out in front. */
  private reverses(robot: Robot): boolean {
    const c = robot.config;
    return c.intake.enabled && c.intake.primary !== false && c.intake.ground !== false && (c.placement!.handoffSeconds ?? 0) > 0 && robot.modelHandoffStyle !== 'direct';
  }

  /** Robot-frame pose (mesh +Y = tube axis) where `spitCoral` lets go, lying across its direction of travel. */
  private spitPose(robot: Robot): { position: THREE.Vector3; quaternion: THREE.Quaternion; yaw: number } {
    const reverse = this.reverses(robot), mouth = robot.mouth('coral');
    const yaw = !reverse ? 0 : mouth.yaw ?? (mouth.side < 0 ? Math.PI : 0);
    const edge = (Math.abs(Math.cos(yaw)) * robot.footprint.length + Math.abs(Math.sin(yaw)) * robot.footprint.width) / 2 + (reverse ? 0.14 : 0.1);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    return { yaw, position: new THREE.Vector3(edge, reverse ? 0.16 : 0.34, 0).applyQuaternion(turn),
      quaternion: turn.multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1))) };
  }

  private spitCoral(robot: Robot, i: number): void {
    const pose = this.spitPose(robot), body = this.bodyMatrix(robot), v = robot.fieldVelocity, dir = robot.pose.yaw + pose.yaw;
    this.release(robot, i);
    // Body +X is the tube axis; the mesh's is +Y.
    const q = body.q.clone().multiply(pose.quaternion).multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)));
    this.ctx.pool.placeWorld(i, pose.position.applyQuaternion(body.q).add(body.p), this.ctx.frame.velToWorld(v.vx + Math.cos(dir) * 0.8, v.vy + Math.sin(dir) * 0.8, 0), q);
    this.ctx.pool.setIgnoreRobots(i, true);
    this.passThrough.set(i, this.simTime + 0.25);
    this.launchedBy.set(i, { robotId: robot.id, at: this.ctx.clock.elapsed });
    robot.fireCooldown = 0.6;
  }

  private bodyMatrix(robot: Robot): { p: THREE.Vector3; q: THREE.Quaternion } {
    const t = robot.body.translation(), r = robot.body.rotation();
    return { p: new THREE.Vector3(t.x, t.y, t.z), q: new THREE.Quaternion(r.x, r.y, r.z, r.w) };
  }

  /** Field position of the ALGAE staged on a REEF face. */
  private reefAlgaePoint(a: Alliance, face: number): { x: number; y: number; z: number } {
    const c = C.reefCenter(a), angle = C.sideYaw(a, face * Math.PI / 3), r = C.REEF_APOTHEM - 0.07;
    return { x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r, z: C.LEVEL_HEIGHTS[C.stagedAlgaeLevel(face)] + REEF_ALGAE_RISE };
  }

  /**
   * Release CORAL from the end effector: it leaves nose-first along the robot's heading (pitched 35° down for
   * L2/L3, straight down for L4, lying sideways for the L1 trough). Physics decides whether a BRANCH ends up inside
   * it — misalignment of more than about an inch, or a crooked heading, and it falls off.
   */
  ejectCoral(robot: Robot, i: number, level: number): void {
    const m = this.mechanisms.get(robot.id)!;
    const p = robot.pose, v = robot.fieldVelocity, dir = p.yaw + m.side * Math.PI / 2;
    const lat = this.fromIntake(robot, level) ? 0 : this.toolLateral(robot, m.side);
    const travel = releaseTravel(level, dir), stop = this.releaseStop(robot, m, level);
    const pos = { x: p.x + Math.cos(dir) * m.forward - Math.sin(dir) * lat - travel.x * stop, y: p.y + Math.sin(dir) * m.forward + Math.cos(dir) * lat - travel.y * stop, z: m.height - travel.z * stop };
    const endOn = level === 1 ? this.troughLie(robot, m.side) : null;
    const axis = level === 1 ? C.dir3(dir + Math.PI / 2, 0) : travel;
    // Rollers spit CORAL out fast enough that it barely drops before the BRANCH tip is inside it.
    const speed = level === 1 ? this.troughSpeed(robot, pos) : level === 4 ? 0.9 : 2.2;
    m.stay = this.fromIntake(robot, level) ? undefined : { height: m.height, forward: m.forward, side: m.side, level, algae: false };
    this.release(robot, i);
    this.ctx.pool.placeWorld(i, this.ctx.frame.toWorld(pos.x, pos.y, pos.z), this.ctx.frame.velToWorld(v.vx + travel.x * speed, v.vy + travel.y * speed, travel.z * speed));
    // Body +X is the tube axis.
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), endOn ? endOn.applyQuaternion(this.bodyMatrix(robot).q) : this.ctx.frame.velToWorld(axis.x, axis.y, axis.z).normalize());
    this.ctx.pool.bodies[i].setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    // It leaves from inside some robots' collision box. One let go clear of it can drop onto the bumper.
    if (level !== 1 || this.inRobot(i)) { this.ctx.pool.setIgnoreRobots(i, true); this.passThrough.set(i, this.simTime + 0.5); }
    this.launchedBy.set(i, { robotId: robot.id, at: this.ctx.clock.elapsed });
    this.ctx.score.tally(robot.id, 'shots');
    robot.fireCooldown = robot.config.placement!.cycleSeconds;
    this.alignNoise.delete(robot.id);
  }

  /** Drop staged reef ALGAE past the side of the face's pipe pair, away from the robot, so it falls to the carpet. */
  private dislodgeAlgae(robot: Robot, i: number, a: Alliance, face: number): void {
    const c = C.reefCenter(a), angle = C.sideYaw(a, face * Math.PI / 3), at = this.reefAlgaePoint(a, face);
    const n = { x: Math.cos(angle), y: Math.sin(angle) }, t = { x: -n.y, y: n.x };
    const lateral = (robot.pose.x - c.x) * t.x + (robot.pose.y - c.y) * t.y;
    const sign = lateral > 0 ? -1 : 1;
    const off = sign * 0.41;
    const from = this.ctx.frame.toWorld(at.x, at.y, at.z), to = this.ctx.frame.toWorld(at.x + t.x * off, at.y + t.y * off, at.z);
    const v = this.ctx.frame.velToWorld(n.x * 1.1 + t.x * sign * 0.7, n.y * 1.1 + t.y * sign * 0.7, 0.4);
    // The tool rolls it sideways off the pipe pair first (beforeStep), then it is free.
    this.ctx.pool.placeWorld(i, from);
    this.dislodging.set(i, { t: 0, from: from.toArray(), to: to.toArray(), v: v.toArray() });
    this.launchedBy.set(i, { robotId: robot.id, at: this.ctx.clock.elapsed });
  }

  /** Does this loose CORAL overlap a robot's collision box where it is now? */
  private inRobot(i: number): boolean {
    const { physics, pool, robots } = this.ctx, b = pool.bodies[i], r = b.rotation(), own = new Set(robots.map((o) => o.body.handle));
    // Body +X is the tube axis, the cylinder's is +Y.
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2));
    return physics.world.intersectionWithShape(b.translation(), q, new physics.R.Cylinder(C.CORAL_LENGTH / 2, C.CORAL_RADIUS), undefined, undefined, undefined, b, (c) => own.has(c.parent()?.handle ?? -1)) !== null;
  }

  /**
   * How far short of its release point (m) the CORAL meets one that is already there: it comes in the way it leaves the
   * tool and stops at the first CORAL (for L1 also pipes and deck) in its way. Let go inside another one the two would lock
   * together; stopped short, physics decides, and where there is no room left it falls off.
   */
  private releaseStop(robot: Robot, m: MechanismState, level: number): number {
    const { physics, frame, pool } = this.ctx, i = this.held(robot, false), p = robot.pose, dir = p.yaw + m.side * Math.PI / 2;
    const lat = this.fromIntake(robot, level) ? 0 : this.toolLateral(robot, m.side), travel = releaseTravel(level, dir), endOn = level === 1 ? this.troughLie(robot, m.side) : null, along = level === 1 ? C.dir3(dir + Math.PI / 2, 0) : travel;
    const axis = endOn ? endOn.applyQuaternion(this.bodyMatrix(robot).q) : frame.velToWorld(along.x, along.y, along.z).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    const robots = new Set(this.ctx.robots.map((r) => r.body.handle)), pieces = new Set<number>(pool.bodies.flatMap((b, k) => k !== i && pool.state[k] === 'field' ? [b.handle] : []));
    const shape = new physics.R.Cylinder(C.CORAL_LENGTH / 2 - 0.002, C.CORAL_RADIUS - 0.002);
    const blocked = (back: number): boolean => {
      const at = frame.toWorld(p.x + Math.cos(dir) * m.forward - Math.sin(dir) * lat - travel.x * back, p.y + Math.sin(dir) * m.forward + Math.cos(dir) * lat - travel.y * back, m.height - travel.z * back);
      return physics.world.intersectionWithShape(at, turn, shape, undefined, undefined, undefined, i === undefined ? undefined : pool.bodies[i], (c) => { const h = c.parent()?.handle ?? -1; return level === 1 ? !robots.has(h) : pieces.has(h); }) !== null;
    };
    let back = RELEASE_IN;
    while (back > 0 && !blocked(back - 0.005)) back -= 0.005;
    return Math.max(0, back);
  }

  /** L1 exit speed (m/s) [EST]: a push for a tube nosed in or going over one at the lip, a gentle drop otherwise so it settles against the lip. */
  private troughSpeed(robot: Robot, pos: { x: number; y: number }): number {
    const a = robot.alliance, face = C.nearestFace(a, robot.pose), c = C.reefCenter(a), yaw = C.sideYaw(a, face * Math.PI / 3);
    const along = (pos.y - c.y) * Math.cos(yaw) - (pos.x - c.x) * Math.sin(yaw), lie = this.lie(robot);
    const under = this.troughUnder(this.troughLoad(a, face), along, lie);
    return lie === 'end' ? 0.6 : under === 'lip' ? 0.6 : under === 'back' ? 0.15 : 0.3;
  }

  /** How the CORAL leaves for the trough: the axis it is nosed in along, or null when this robot lays it across. */
  private troughLie(robot: Robot, side: number): THREE.Vector3 | null {
    return this.lie(robot) === 'end' ? troughAxis(this.toolAxis(robot), side) : null;
  }

  /** Axis of a CORAL in this robot's end effector right now (robot frame), if its model says how it is held. */
  private toolAxis(robot: Robot): THREE.Vector3 | null {
    const anchor = robot.modelHeldAnchor, axis = robot.modelCoralAxis;
    if (!anchor || !axis) return null;
    robot.visual.updateMatrixWorld(true);
    return new THREE.Vector3(...axis).normalize().applyQuaternion(anchor.getWorldQuaternion(new THREE.Quaternion()))
      .applyQuaternion(robot.visual.getWorldQuaternion(new THREE.Quaternion()).invert());
  }

  private updateElevatorCollider(robot: Robot, height: number): void {
    const mastHeight = Math.max(robot.config.height, height + 0.15);
    const collider = this.elevatorColliders.get(robot.id)!;
    collider.setHalfExtents({ x: 0.025, y: (mastHeight - 0.2) / 2, z: 0.17 });
    collider.setTranslationWrtParent({ x: 0.15, y: mastHeight / 2 + 0.1, z: 0 });
    collider.setEnabled(!robot.isClimbing);
  }

  private release(robot: Robot, i: number): void {
    const transferring = i >= C.CORAL_COUNT && this.coralBuffered(robot), m = this.mechanisms.get(robot.id)!;
    if (i < C.CORAL_COUNT) { m.inIntake = m.tip = false; m.rehand = 0; }
    robot.held.splice(robot.held.indexOf(i), 1);
    // A buffered CORAL waits partway along the conveyor and carries on from there.
    if (transferring) { m.handoff = this.bufferPoint(robot) ? this.handoffTime(robot, robot.modelBufferAt ?? BUFFER_PROGRESS) : 1e-6; this.bufferPassLatch.add(robot.id); }
  }


  /** Floor CORAL (and the station funnel) in CORAL mode, floor ALGAE in ALGAE mode, each at its own mouth (possibly on different faces). */
  private intake(robot: Robot, algaeMode = false): void {
    const { pool } = this.ctx;
    const placed = new Set(this.placements.map((p) => p.i));
    for (let i = 0; i < pool.count; i++) {
      const isAlgae = i >= C.CORAL_COUNT;
      if (pool.state[i] !== 'field' || robot.capacityLeft <= 0 || this.held(robot, isAlgae) !== undefined || placed.has(i) || this.delivering.has(i) || this.netted.has(i) || this.dislodging.has(i)) continue;
      const launched = this.launchedBy.get(i);
      if (launched?.robotId === robot.id && this.ctx.clock.elapsed - launched.at < 0.65) continue;
      const p = pool.position(i);
      let take = false, ground = false;
      // CORAL mode picks up CORAL only; ALGAE mode picks up floor ALGAE only (and pulls it off the REEF).
      if (isAlgae !== algaeMode) continue;
      if (!isAlgae && robot.config.intake.primary) {
        ground = p.y <= 0.35 && robot.config.intake.ground !== false && robot.groundMouthContains(p, C.CORAL_RADIUS);
        take = ground || robot.stationContains(p, C.CORAL_RADIUS);
      } else if (isAlgae && robot.config.intake.secondary && robot.config.options?.algaeGround) {
        // Only once the tool is down on the carpet: it picks the ball up, the ball never rises to it.
        take = p.y <= 0.65 && this.mechanisms.get(robot.id)?.reach === 'floor' && robot.scoringMechanismReady && robot.groundMouthContains(p, C.ALGAE_RADIUS, 'algae');
      }
      if (!take) continue;
      pool.hold(i, robot.id); robot.held.push(i);
      // Floor CORAL is handed from the ground intake to the end effector before it can be scored.
      const m = this.mechanisms.get(robot.id);
      if (isAlgae && m) m.grab = GRAB_SECONDS;
      // With L1 selected, a robot whose intake scores it keeps it there.
      if (ground && m && m.level === 1 && this.intakeScores(robot)) { m.inIntake = true; m.rehand = 0; m.taking = TAKE_SECONDS; }
      else if (ground && m && robot.config.placement!.enabled && (robot.config.placement!.handoffSeconds ?? 0) > 0) m.handoff = 1e-6;
    }
  }

  // ─────────────────────────── CORAL scoring by physics (§6.5.1) ───────────────────────────

  /** Where a free CORAL sits: on a BRANCH (the BRANCH inside its volume) or in a trough, else null. */
  private coralSpot(i: number): { alliance: Alliance; level: number; face: number; branch: number } | null {
    const { pool, frame } = this.ctx;
    const c = frame.toField(pool.position(i));
    const q = pool.bodies[i].rotation();
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
    const axis = { x: ax.x, y: -ax.z, z: ax.y };
    for (const a of ALLIANCES) {
      const rc = C.reefCenter(a);
      const dr = Math.hypot(c.x - rc.x, c.y - rc.y);
      if (dr > C.REEF_APOTHEM + 0.3) continue;
      const face = C.nearestFace(a, c);
      for (let level = 2; level <= 4; level++) for (let branch = 0; branch < 2; branch++) {
        const seg = C.branchSegment(a, face, branch, level);
        const sd = { x: seg.tip.x - seg.base.x, y: seg.tip.y - seg.base.y, z: seg.tip.z - seg.base.z };
        const sl = Math.hypot(sd.x, sd.y, sd.z);
        if (Math.abs(axis.x * sd.x + axis.y * sd.y + axis.z * sd.z) / sl < Math.cos((25 * Math.PI) / 180)) continue;
        if (segmentDistance(c, axis, C.CORAL_LENGTH / 2, seg.base, sd) < C.CORAL_INNER_RADIUS - C.BRANCH_RADIUS * 0.3) return { alliance: a, level, face, branch };
      }
      // L1: resting in (or stacked on CORAL in) the trough along this face.
      const yaw = C.sideYaw(a, face * Math.PI / 3);
      const n = { x: Math.cos(yaw), y: Math.sin(yaw) };
      const radial = (c.x - rc.x) * n.x + (c.y - rc.y) * n.y;
      if (radial > C.REEF_APOTHEM - 0.3 && radial < C.REEF_APOTHEM + 0.03 && c.z > 0.25 && c.z < C.LEVEL_HEIGHTS[1] + 0.3 && Math.hypot(pool.velocity(i).x, pool.velocity(i).y, pool.velocity(i).z) < 0.15) {
        const lateral = -(c.x - rc.x) * n.y + (c.y - rc.y) * n.x;
        return { alliance: a, level: 1, face, branch: lateral < 0 ? 0 : 1 };
      }
    }
    return null;
  }

  /** CORAL touching a robot of the scoring alliance does not count (§6.5.1). */
  private touchingAllianceRobot(i: number, a: Alliance): boolean {
    const body = this.ctx.pool.bodies[i], at = body.translation();
    for (const r of this.ctx.robots) {
      if (r.alliance !== a) continue;
      const p = r.body.translation();
      if (Math.hypot(at.x - p.x, at.z - p.z) > TOUCH_RANGE) continue;
      if (bodiesTouching(this.ctx.physics.world, body, r.body)) return true;
    }
    return false;
  }

  /** Re-derive scored CORAL from where the pieces physically are; a spot must hold for 0.3 s. */
  private detectCoral(dt: number): void {
    const { pool } = this.ctx;
    const seen = new Set<number>();
    for (let i = 0; i < C.CORAL_COUNT; i++) {
      if (pool.state[i] !== 'field') continue;
      const spot = this.coralSpot(i);
      if (!spot || this.touchingAllianceRobot(i, spot.alliance)) continue;
      const key = ReefscapeRules.key(spot.alliance, spot.level, spot.face, spot.branch);
      const prev = this.candidates.get(i);
      this.candidates.set(i, { key, t: prev && prev.key === key ? prev.t + dt : 0 });
      seen.add(i);
    }
    for (const i of [...this.candidates.keys()]) if (!seen.has(i)) this.candidates.delete(i);
    const next: CoralPlacement[] = [];
    const taken = new Set<string>();
    // Keep existing placements first so a second CORAL can't take over an occupied BRANCH.
    const order = [...this.candidates.entries()].sort(([x], [y]) => Number(!this.placements.some((p) => p.i === x)) - Number(!this.placements.some((p) => p.i === y)));
    for (const [i, cand] of order) {
      if (cand.t < 0.3) continue;
      const [a, level, face, branch] = cand.key.split(':');
      const lvl = Number(level);
      if (lvl > 1 && taken.has(cand.key)) continue;
      taken.add(cand.key);
      next.push({ i, alliance: a as Alliance, level: lvl, face: Number(face), branch: Number(branch), auto: false });
    }
    const before = new Set(this.placements.map((p) => `${p.i}@${ReefscapeRules.key(p.alliance, p.level, p.face, p.branch)}`));
    for (const p of next) if (!before.has(`${p.i}@${ReefscapeRules.key(p.alliance, p.level, p.face, p.branch)}`) && this.activeScoring()) {
      this.ctx.toast(`${p.alliance.toUpperCase()} CORAL L${p.level} · scored`, 'good', p.alliance);
    }
    this.placements.splice(0, this.placements.length, ...next);
    this.scoreCoral();
  }

  /** CORAL points from the current placements with AUTO credit per §6.5.1. */
  private scoreCoral(): void {
    const auto = this.isAuto();
    for (const a of ALLIANCES) {
      let autoPts = 0, telePts = 0;
      const counts = [0, 0, 0, 0, 0];
      const trough = this.placements.filter((p) => p.alliance === a && p.level === 1).length;
      const troughAuto = auto ? trough : Math.min(trough, this.autoTrough[a]);
      for (const p of this.placements) {
        if (p.alliance !== a) continue;
        counts[p.level]++;
        if (p.level === 1) continue;
        p.auto = auto || this.autoKeys.has(ReefscapeRules.key(a, p.level, p.face, p.branch));
        if (p.auto) autoPts += coralPoints(p.level, true); else telePts += coralPoints(p.level, false);
      }
      autoPts += troughAuto * coralPoints(1, true);
      telePts += (trough - troughAuto) * coralPoints(1, false);
      let k = 0;
      for (const p of this.placements) if (p.alliance === a && p.level === 1) p.auto = k++ < troughAuto;
      this.ctx.score.set(a, 'autoCoral', autoPts);
      this.ctx.score.set(a, 'teleopCoral', telePts);
      for (let l = 1; l <= 4; l++) this.ctx.score.counters[a][`coralL${l}`] = counts[l];
      this.creditCoral(a);
    }
  }

  /** Attribute this alliance's placements to the robot that last released each CORAL. */
  private creditCoral(a: Alliance): void {
    const { score, robots } = this.ctx;
    const mine = robots.filter((r) => r.alliance === a);
    const got = new Map<number, { auto: number; tele: number; n: number }>(mine.map((r) => [r.id, { auto: 0, tele: 0, n: 0 }]));
    for (const p of this.placements) {
      if (p.alliance !== a) continue;
      const g = got.get(this.launchedBy.get(p.i)?.robotId ?? -1);
      if (!g) continue;
      g.n++;
      if (p.auto) g.auto += coralPoints(p.level, true); else g.tele += coralPoints(p.level, false);
    }
    for (const [id, g] of got) {
      score.setCredit(id, 'autoCoral', g.auto);
      score.setCredit(id, 'teleopCoral', g.tele);
      score.setTally(id, 'scored', g.n + score.robotCounter(id, 'algaeScored'));
    }
  }

  /** End of AUTO scoring (§6.5 A): remember which locations earned AUTO credit. */
  private snapshotAuto(): void {
    this.autoKeys.clear();
    for (const a of ALLIANCES) {
      const mine = this.placements.filter((p) => p.alliance === a);
      for (const p of mine) if (p.level > 1) this.autoKeys.add(ReefscapeRules.key(a, p.level, p.face, p.branch));
      this.autoTrough[a] = mine.filter((p) => p.level === 1).length;
      this.ctx.score.counters[a].autoCoral = mine.length;
    }
  }

  private processorBearing(robot: Robot, from: { x: number; y: number } = robot.pose): number {
    const p = C.processor(robot.alliance);
    return Math.atan2(p.y - from.y, p.x - from.x);
  }

  /** Turn (rad) that would point the end effector (its nearest scoring face) at our PROCESSOR. */
  private processorError(robot: Robot): number {
    const side = this.processorSide(robot), bearing = this.processorBearing(robot, this.toolBase(robot, side));
    return wrapAngle(bearing - robot.pose.yaw - side * Math.PI / 2);
  }

  /** The scoring side (quarter turns from the front) this robot feeds the PROCESSOR with. */
  private processorSide(robot: Robot): number {
    return robot.config.placement!.processorSide === 'back' ? 2 : this.sideToward(robot, this.processorBearing(robot));
  }

  /** What the robot's model needs to pose its mechanisms. */
  private placeAnim(robot: Robot, m: MechanismState): PlaceAnim {
    const ball = this.held(robot, true) !== undefined;
    const pose: PlaceAnim = { height: m.height, forward: m.forward, level: m.stay?.level ?? m.level, side: m.side, handoff: m.handoff > 0 ? this.handoffProgress(robot, m.handoff) : 0, algae: m.algae, eject: m.eject, lateral: this.toolLateral(robot, m.side, m.algae),
      reach: m.reach, algaeMode: m.stay ? m.stay.algae : m.algaeMode, carry: m.carry, station: this.atStation(robot), coral: this.held(robot, false) !== undefined, ball };
    if (!m.inIntake || !pose.coral) return pose;
    // The CORAL is in the floor intake: the tool is empty, and keeps to its own ALGAE work or stays stowed.
    pose.coral = false; pose.trough = m.tip ? 1 : 0;
    if (!m.algae || m.carry) Object.assign(pose, { height: 0.45, forward: this.halfDepth(robot) - 0.05, side: 0, lateral: 0, eject: 0, algae: ball, carry: ball });
    // Another level selected: the tool comes for it, and a pass-through intake goes back down to run it through.
    // And it stays down until a CORAL it picked up is between its rollers.
    if (m.rehand || (m.taking ?? 0) > 0 && this.returnFrom(robot) === 0) { pose.handoff = 1e-6; if (this.returnFrom(robot) === 0) pose.trough = undefined; }
    return pose;
  }

  /** Handoff progress at which the CORAL is back in the floor intake (a folding intake meets the tool at 0.65 of it). */
  private returnFrom(robot: Robot): number { return robot.modelHandoffStyle === undefined || robot.modelHandoffStyle === 'conveyor' ? 0 : 0.65; }

  /** Is this station-fed robot in front of one of its CORAL STATIONS, with its station side toward the chute? */
  private atStation(robot: Robot): boolean {
    const c = robot.config, { x, y, yaw } = robot.pose;
    if (!c.intake.enabled || !c.intake.station) return false;
    const { yaw: mouth, half } = stationFace(c), face = yaw + mouth;
    return C.stations(robot.alliance).some((s) => {
      const dx = x - s.x, dy = y - s.y, out = dx * Math.cos(s.yaw) + dy * Math.sin(s.yaw), along = dy * Math.cos(s.yaw) - dx * Math.sin(s.yaw);
      return out < half - c.bumperThickness + 0.9 && Math.abs(along) < C.STATION_WALL_LENGTH / 2 && Math.cos(face - s.yaw - Math.PI) > 0.8;
    });
  }

  /**
   * Handoff clock at which the drawn CORAL is `progress` of the way along: it first has to be drawn from the carpet onto
   * the intake rollers (`PICKUP_SECONDS`), then it rides the conveyor.
   */
  private handoffTime(robot: Robot, progress: number): number {
    const lead = Math.min(0.45, PICKUP_SECONDS / Math.max(0.05, robot.config.placement!.handoffSeconds ?? 0.5));
    return lead + progress * (1 - lead);
  }
  private handoffProgress(robot: Robot, clock: number): number {
    const lead = this.handoffTime(robot, 0);
    return Math.max(1e-6, (clock - lead) / (1 - lead));
  }

  private feedProcessor(robot: Robot, m: MechanismState): void {
    const p = C.processor(robot.alliance);
    const dist = Math.hypot(p.x - robot.pose.x, p.y - robot.pose.y);
    if (dist > 1.45) { this.tell(robot, 'Drive to your PROCESSOR · G feeds ALGAE into its opening'); return; }
    if (Math.abs(this.processorError(robot)) > PROCESSOR_FACING) {
      if (!robot.config.autoAlign) this.tell(robot, 'Turn your ALGAE mechanism toward the PROCESSOR');
      return;
    }
    this.startOut(m, 'proc');
  }

  /** World pose and velocity of the ALGAE as the rollers let it go into the PROCESSOR. */
  private processorRelease(robot: Robot): { pos: THREE.Vector3; vel: THREE.Vector3 } {
    const from = this.toolBase(robot, this.processorSide(robot)), p = C.processor(robot.alliance), dx = p.x - from.x, dy = p.y - from.y;
    const dist = Math.hypot(dx, dy), d = Math.max(0.01, dist), out = this.halfDepth(robot) + C.ALGAE_RADIUS + 0.03;
    const pos = this.ctx.frame.toWorld(from.x + dx / d * out, from.y + dy / d * out, PROCESSOR_HEIGHT);
    const flight = Math.max(0.06, (dist - out) / 2.3);
    return { pos, vel: this.ctx.frame.velToWorld(dx / d * 2.3, dy / d * 2.3, 4.905 * flight + 0.03) };
  }

  private releaseToProcessor(robot: Robot, i: number): void {
    const { pos, vel } = this.processorRelease(robot);
    this.release(robot, i); this.ctx.pool.placeWorld(i, pos, vel);
    this.onLaunch(robot, i); robot.fireCooldown = 0.65;
  }

  /**
   * NET outtake from the raised elevator: the rollers spit the ALGAE up and out of the end effector at a fixed speed
   * along the scoring direction. Physics decides whether it clears the NET lip and drops in — stand too close or too
   * far (or crooked) and it bounces off the rim or falls short.
   */
  private outtakeNet(robot: Robot, i: number): void {
    const m = this.mechanisms.get(robot.id)!;
    const p = robot.pose, v = robot.fieldVelocity, dir = p.yaw + m.side * Math.PI / 2;
    const out = { x: Math.cos(dir), y: Math.sin(dir) }, from = this.toolBase(robot, m.side);
    this.release(robot, i);
    this.ctx.pool.placeWorld(i, this.ctx.frame.toWorld(from.x + out.x * m.forward, from.y + out.y * m.forward, m.height),
      this.ctx.frame.velToWorld(v.vx + out.x * NET_OUTTAKE.out, v.vy + out.y * NET_OUTTAKE.out, NET_OUTTAKE.up));
    this.ctx.pool.setIgnoreRobots(i, true);
    this.passThrough.set(i, this.simTime + 0.5);
    this.onLaunch(robot, i); robot.fireCooldown = 0.65;
  }

  /** No REEFSCAPE mechanism is a projectile shooter (the NET is an elevator outtake), so there is no aim target. */
  aimTarget(_robot: Robot): AimTarget | null {
    return null;
  }
  onLaunch(robot: Robot, i: number): void {
    this.launchedBy.set(i, { robotId: robot.id, at: this.ctx.clock.elapsed });
    this.ctx.score.tally(robot.id, 'shots');
    // CORAL has no goal to throw at, ALGAE is thrown at the NET: a piece that hits an opponent was launched at it (G406).
    const n = C.netCenter(robot.alliance);
    this.ref.launched(robot, i, i < C.CORAL_COUNT ? null : this.ctx.frame.toWorld(n.x, n.y, C.NET_HEIGHT), i < C.CORAL_COUNT);
    if (i < C.CORAL_COUNT && !C.inReefZone(robot.alliance, robot.pose, robot.footprint.length, robot.footprint.width) && this.ctx.clock.mode !== 'disabled') {
      this.ref.call({ rule: 'G412', kind: 'major', robot, note: 'launched CORAL from outside the REEF ZONE' });
    }
  }

  onPeriodChange(change: PeriodChange): void {
    if (change.from?.id === 'auto') { this.assessLeave(); this.plannedTargets.clear(); }
    if (change.from?.id === 'auto-pause') this.snapshotAuto();
    if (!change.to) this.assessBarge();
  }
  private assessLeave(): void {
    if (this.autoAssessed) return;
    this.autoAssessed = true;
    for (const r of this.ctx.robots) {
      const line = r.alliance === 'blue' ? C.START_LINE : C.FIELD_LENGTH - C.START_LINE;
      const xs = r.corners().map((p) => p.x);
      if (Math.max(...xs) < line || Math.min(...xs) > line) { this.ctx.score.inc(r.alliance, 'leave'); this.ctx.score.add(r.alliance, 'leave', 3, 0, r.id); }
    }
  }
  private assessBarge(): void {
    if (this.bargeAssessed) return;
    this.bargeAssessed = true;
    for (const a of ALLIANCES) {
      let points = 0;
      for (const r of this.ctx.robots.filter((r) => r.alliance === a)) {
        let mine = 0;
        if (r.climbPhase === 'hanging' && r.elevation > 0.03 && r.climbSlot !== null) mine = C.CAGE_POINTS[this.refs.cageDepth[a][r.climbSlot]];
        else if (this.inBargeZone(r)) mine = 2;
        points += mine;
        this.ctx.score.setCredit(r.id, 'barge', mine);
      }
      this.ctx.score.set(a, 'barge', points);
    }
  }
  /** The robot that last released piece `i`, if it is on alliance `a`. */
  private scorer(i: number, a: Alliance): number | undefined {
    const id = this.launchedBy.get(i)?.robotId;
    return id !== undefined && this.ctx.robots.find((r) => r.id === id)?.alliance === a ? id : undefined;
  }
  inBargeZone(robot: Robot): boolean {
    const corners = robot.corners();
    const ys = corners.map((p) => p.y), xs = corners.map((p) => p.x);
    const [y0, y1] = C.bargeZoneY(robot.alliance);
    return Math.min(...xs) <= C.FIELD_LENGTH / 2 + C.BARGE_ZONE_DEPTH / 2 && Math.max(...xs) >= C.FIELD_LENGTH / 2 - C.BARGE_ZONE_DEPTH / 2 && Math.max(...ys) >= y0 && Math.min(...ys) <= y1;
  }

  beforeStep(dt: number): void {
    this.simTime += dt;
    for (const [i, d] of this.dislodging) {
      d.t += dt;
      const body = this.ctx.pool.bodies[i], k = Math.min(1, d.t / DISLODGE_SECONDS), e = k * k * (2 - k);
      if (this.ctx.pool.state[i] !== 'field') { this.dislodging.delete(i); continue; }
      body.setTranslation({ x: d.from[0] + (d.to[0] - d.from[0]) * e, y: d.from[1], z: d.from[2] + (d.to[2] - d.from[2]) * e }, true);
      body.setLinvel(k >= 1 ? { x: d.v[0], y: d.v[1], z: d.v[2] } : { x: 0, y: 0, z: 0 }, true);
      if (k >= 1) this.dislodging.delete(i);
    }
    for (const [i, until] of this.passThrough) if (this.simTime >= until) { this.ctx.pool.setIgnoreRobots(i, false); this.passThrough.delete(i); }
    if (!this.activeScoring()) return;
    for (const a of ALLIANCES) {
      this.hpTimer[a] -= dt;
      this.feedQueuedDrops(a);
      if (this.ctx.clock.mode === 'disabled' || !this.ctx.humanPlayerIsAuto(a) || this.hpTimer[a] > 0) continue;
      if (!this.isAuto() && this.ctx.pool.countIn('reserve', `hp:${a}`) > 0) { this.throwAlgae(a); this.hpTimer[a] = 1.7; continue; }
      // The automatic HUMAN PLAYER drops CORAL down the CHUTE for a robot waiting at a station.
      for (const [k, st] of C.stations(a).entries()) {
        const r = this.ctx.robots.find((x) => x.alliance === a && this.wantsCoral(x) && Math.hypot(x.pose.x - st.x, x.pose.y - st.y) < 1.7);
        if (r && !this.coralInChute(st)) { this.dropCoral(a, k, r); this.hpTimer[a] = 1.1; break; }
      }
    }
    this.enforceDefenders(dt);
    this.enforceCageContact(dt);
  }

  afterStep(dt: number): void {
    // Sensors run even outside a match (tests, pre-match); fouls and toasts only in a match.
    this.detectCoral(dt);
    for (const a of ALLIANCES) this.refs.algaeColliders[a].forEach((c, f) => c.setEnabled(this.reefAlgae(a, f)));
    if (!this.activeScoring()) return;
    this.ref.update(dt);
    this.enforceProtectedContact(dt);
    this.enforceBlockade(dt);
    if (this.ctx.clock.mode !== 'disabled') reportPins(this.pins.updateRobots(dt, this.ctx.robots, this.ctx.physics), this.ctx, this.ctx.clock.elapsed);
    const { pool, frame, score } = this.ctx;
    for (let i = C.CORAL_COUNT; i < pool.count; i++) {
      if (pool.state[i] !== 'field') continue;
      const p = frame.toField(pool.position(i));
      const fed = this.delivering.get(i);
      if (fed) {
        // Counted already: it rolls on through the opening to the HUMAN PLAYER instead of vanishing in it.
        fed.t += dt;
        const depth = fed.a === 'blue' ? -p.y : p.y - C.FIELD_WIDTH;
        if (depth > DELIVER_DEPTH || fed.t > DELIVER_SECONDS) { this.delivering.delete(i); pool.reserve(i, `hp:${opponent(fed.a)}`); continue; }
        const v = pool.velocity(i), into = fed.a === 'blue' ? 1 : -1; // world z = -field y
        if (v.z * into < DELIVER_SPEED) pool.bodies[i].setLinvel({ x: v.x * 0.8, y: v.y, z: DELIVER_SPEED * into }, true);
        continue;
      }
      const caught = this.netted.get(i);
      if (caught) {
        const n = C.netCenter(caught);
        if (p.z > C.NET_HEIGHT - 0.4 && Math.abs(p.x - n.x) < C.NET_WIDTH / 2 + 0.3 && Math.abs(p.y - n.y) < C.NET_LENGTH / 2 + 0.3) continue;
        // Knocked back out by another ALGAE: only what is in the NET counts.
        this.netted.delete(i); pool.setTag(i, null);
        score.add(caught, 'net', -4, this.ctx.clock.elapsed, this.scorer(i, caught)); score.inc(caught, 'net', -1);
        continue;
      }
      for (const a of ALLIANCES) {
        const pr = C.processor(a);
        const pastWall = a === 'blue' ? p.y < 0.05 : p.y > C.FIELD_WIDTH - 0.05;
        if (pastWall && Math.abs(p.x - pr.x) < inch(14) - C.ALGAE_RADIUS * 0.5 && p.z > inch(7) + C.ALGAE_RADIUS * 0.75 && p.z < inch(27) - C.ALGAE_RADIUS * 0.5) {
          const by = this.scorer(i, a);
          score.add(a, 'processor', 6, this.ctx.clock.elapsed, by); score.inc(a, 'processor');
          if (by !== undefined) score.tally(by, 'algaeScored');
          this.delivering.set(i, { a, t: 0 });
          this.ctx.toast(`${a.toUpperCase()} PROCESSOR · +6 · ALGAE delivered to ${opponent(a).toUpperCase()} human player`, 'good', a);
          break;
        }
        const n = C.netCenter(a);
        if (Math.abs(p.x - n.x) <= C.NET_WIDTH / 2 - C.ALGAE_RADIUS * 0.7 && Math.abs(p.y - n.y) <= C.NET_LENGTH / 2 - C.ALGAE_RADIUS * 0.7 && p.z >= C.NET_HEIGHT && p.z <= C.NET_HEIGHT + C.ALGAE_RADIUS + 0.08 && pool.velocity(i).y <= 0.3) {
          const by = this.scorer(i, a);
          score.add(a, 'net', 4, this.ctx.clock.elapsed, by); const count = score.inc(a, 'net');
          if (by !== undefined) score.tally(by, 'algaeScored');
          this.netted.set(i, a); pool.setTag(i, `net:${a}:${count}`);
          // The slack net soaks up the landing; it stays where it settles.
          const v = pool.velocity(i);
          pool.bodies[i].setLinvel({ x: v.x * 0.3, y: v.y * 0.3, z: v.z * 0.3 }, true);
          const w = pool.bodies[i].angvel(); pool.bodies[i].setAngvel({ x: w.x * 0.3, y: w.y * 0.3, z: w.z * 0.3 }, true);
          this.ctx.toast(`${a.toUpperCase()} NET · +4`, 'good', a); break;
        }
      }
    }
    // Accidental out-of-field pieces are safely returned (§6.9); preserve total supply.
    for (let i = 0; i < pool.count; i++) {
      if (pool.state[i] !== 'field' || this.delivering.has(i)) continue;
      const p = frame.toField(pool.position(i));
      if (p.x < -0.7 || p.x > C.FIELD_LENGTH + 0.7 || p.y < -0.7 || p.y > C.FIELD_WIDTH + 0.7 || p.z < -0.3) {
        this.ref.ejected(i); // G407
        pool.placeField(i, clamp(p.x, 0.7, C.FIELD_LENGTH - 0.7), clamp(p.y, 0.7, C.FIELD_WIDTH - 0.7));
      }
    }
  }

  /**
   * HUMAN PLAYER buttons: 1 (H) drops a CORAL down the CHUTE of the station nearest your robot, aimed at it;
   * 2 (B) throws an ALGAE received from the PROCESSOR at your NET (TELEOP only).
   */
  humanPlayerAction(a: Alliance, button = 1): void {
    if (this.ctx.clock.mode === 'disabled' || !this.activeScoring()) return;
    if (button === 2) { this.throwAlgae(a, true); return; }
    const robot = this.ctx.playerRobot?.alliance === a ? this.ctx.playerRobot : this.ctx.robots.find((r) => r.alliance === a);
    const stations = C.stations(a);
    const k = robot ? (Math.hypot(robot.pose.x - stations[0].x, robot.pose.y - stations[0].y) <= Math.hypot(robot.pose.x - stations[1].x, robot.pose.y - stations[1].y) ? 0 : 1) : 0;
    if (this.ctx.pool.indices('reserve', `station:${a}`).length <= this.chuteQueue[a].length) { this.ctx.toast('No CORAL left at the CORAL STATION', 'warn', a); return; }
    // Fast presses queue up and are fed one at a time, like a human player waiting for the CHUTE to clear.
    if (this.chuteQueue[a].length > 0 || this.chuteOccupied(stations[k])) { this.chuteQueue[a].push(k); return; }
    this.dropCoral(a, k, robot ?? null);
  }

  private feedQueuedDrops(a: Alliance): void {
    const queue = this.chuteQueue[a];
    if (queue.length === 0) return;
    if (this.ctx.clock.mode === 'disabled') { queue.length = 0; return; }
    const robot = this.ctx.playerRobot?.alliance === a ? this.ctx.playerRobot : this.ctx.robots.find((r) => r.alliance === a) ?? null;
    if (this.chuteOccupied(C.stations(a)[queue[0]])) return;
    if (!this.dropCoral(a, queue[0], robot)) queue.length = 0;
    else queue.shift();
  }

  /** Wait for the whole CHUTE and lip to clear, including either edge of its wide opening. */
  private chuteOccupied(st: { x: number; y: number; yaw: number }): boolean {
    const { pool, frame } = this.ctx;
    const nx = Math.cos(st.yaw), ny = Math.sin(st.yaw);
    const back = C.CHUTE_LIP * Math.cos(C.CHUTE_LIP_ANGLE) + C.CHUTE_LENGTH * Math.cos(C.CHUTE_ANGLE);
    return pool.indices('field').some((i) => {
      if (i >= C.CORAL_COUNT) return false;
      const q = frame.toField(pool.position(i));
      const dx = q.x - st.x, dy = q.y - st.y;
      const out = dx * nx + dy * ny, along = -dx * ny + dy * nx;
      // Include the pipe's extent so a rotating piece must fully exit before another follows.
      const margin = C.CORAL_LENGTH / 2 + 0.03;
      return out >= -back - margin && out <= margin && Math.abs(along) <= C.STATION_MOUTH_WIDTH / 2 + margin && q.z > C.STATION_MOUTH_HEIGHT - C.CORAL_RADIUS;
    });
  }

  /** Automatic feeding also waits for CORAL around the robot below the opening. */
  private coralInChute(st: { x: number; y: number; yaw: number }): boolean {
    const { pool, frame } = this.ctx;
    return pool.indices('field').some((i) => {
      if (i >= C.CORAL_COUNT) return false;
      const q = frame.toField(pool.position(i));
      return Math.hypot(q.x - st.x, q.y - st.y) < 0.9 && q.z > 0.3;
    });
  }

  /**
   * Physically feed a CORAL: placed lying across the top of the 55° CHUTE, it rolls down, out of the opening and
   * either into a robot's funnel or onto the carpet. Aimed along the opening at `robot`'s intake when given.
   */
  dropCoral(a: Alliance, k: number, robot: Robot | null): boolean {
    const { pool, frame } = this.ctx;
    const i = pool.indices('reserve', `station:${a}`)[0];
    if (i === undefined) return false;
    const st = C.stations(a)[k];
    const t = { x: -Math.sin(st.yaw), y: Math.cos(st.yaw) };
    const p = this.chuteSpawn(a, k, robot);
    pool.placeWorld(i, frame.toWorld(p.x, p.y, p.z));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), frame.velToWorld(t.x, t.y, 0).normalize());
    pool.bodies[i].setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    return true;
  }

  /** Field-frame centre of a CORAL freshly placed at the top of station `k`'s CHUTE, aimed along the opening at `robot`'s intake. */
  private chuteSpawn(a: Alliance, k: number, robot: Robot | null) {
    const st = C.stations(a)[k];
    const t = { x: -Math.sin(st.yaw), y: Math.cos(st.yaw) };
    let along = 0;
    if (robot) {
      // Aim at the robot's funnel side (or its ground-intake face).
      const m = robot.config.intake.station ? stationFace(robot.config) : { yaw: groundSideSign(robot.config) > 0 ? 0 : Math.PI, half: robot.footprint.length / 2 };
      const fx = robot.pose.x + Math.cos(robot.pose.yaw + m.yaw) * m.half, fy = robot.pose.y + Math.sin(robot.pose.yaw + m.yaw) * m.half;
      along = clamp((fx - st.x) * t.x + (fy - st.y) * t.y, -C.STATION_MOUTH_WIDTH / 2 + C.CORAL_LENGTH / 2 + 0.03, C.STATION_MOUTH_WIDTH / 2 - C.CORAL_LENGTH / 2 - 0.03);
    }
    const top = C.chutePoint(st, along, C.CHUTE_LIP + C.CHUTE_LENGTH - 0.12);
    const n = { x: Math.cos(st.yaw) * Math.sin(C.CHUTE_ANGLE), y: Math.sin(st.yaw) * Math.sin(C.CHUTE_ANGLE), z: Math.cos(C.CHUTE_ANGLE) };
    const r = C.CORAL_RADIUS + 0.004;
    return { x: top.x + n.x * r, y: top.y + n.y * r, z: top.z + n.z * r };
  }

  private throwAlgae(a: Alliance, verbose = false): void {
    const { pool, frame } = this.ctx;
    if (this.isAuto()) { if (verbose) this.ctx.toast('Human players throw ALGAE only in TELEOP', 'info', a); return; }
    const i = pool.indices('reserve', `hp:${a}`)[0];
    if (i === undefined) { if (verbose) this.ctx.toast('No PROCESSOR ALGAE to throw yet', 'info', a); return; }
    const source = C.processor(opponent(a)), n = C.netCenter(a);
    const from = frame.toWorld(source.x, source.y + (source.y === 0 ? 0.08 : -0.08), 1.6);
    const to = frame.toWorld(n.x, n.y, C.NET_HEIGHT + C.ALGAE_RADIUS + 0.02);
    const flight = 1.35;
    // The human player throws for where the ball really goes: a big light ALGAE slows a lot in the air.
    pool.placeWorld(i, from, throwVelocity(from, to, flight, pool.specAt(i), this.ctx.physics.dt));
  }

  private wantsCoral(r: Robot): boolean {
    return r.lastCommand.intake && !!r.config.intake.primary && r.config.intake.enabled && this.held(r, false) === undefined && r.capacityLeft > 0 && !r.isClimbing;
  }

  /** The robot's climber hangs from cages of its own type; the preselected depth comes from its menu choice. */
  climberDepth(robot: Robot): C.CageDepth | null {
    return robot.config.climber.maxLevel === 1 ? 'shallow' : robot.config.climber.maxLevel >= 2 ? 'deep' : null;
  }

  /** Approach poses for every alliance cage matching this climber (slot = cage index), free or not: where it hangs, not where a bumper has swung it to. */
  cageApproaches(robot: Robot): { slot: number; x: number; y: number; yaw: number; occupied: boolean }[] {
    const depth = this.climberDepth(robot), yaw = this.climbYaw(robot);
    return this.refs.cages[robot.alliance].flatMap((_, slot) => {
      if (this.refs.cageDepth[robot.alliance][slot] !== depth) return [];
      const p = C.cage(robot.alliance, slot + 1);
      const occupied = this.ctx.robots.some((r) => r !== robot && r.alliance === robot.alliance && r.isClimbing && r.climbSlot === slot);
      return [{ slot, ...this.climbCenter(robot,p,yaw), yaw, occupied }];
    });
  }

  /** Plan a physical approach to the closest unoccupied cage matching this climber. */
  climbApproach(robot: Robot): { x: number; y: number; yaw: number } | null {
    const depth = this.climberDepth(robot), yaw = this.climbYaw(robot);
    const options = this.refs.cages[robot.alliance].flatMap((cage, slot) => {
      if (this.refs.cageDepth[robot.alliance][slot] !== depth || this.ctx.robots.some((r) => r !== robot && r.alliance === robot.alliance && r.isClimbing && r.climbSlot === slot)) return [];
      const p = cage.fieldPosition();
      return [{ ...this.climbCenter(robot,p,yaw), yaw }];
    });
    options.sort((a, b) => Math.hypot(a.x - robot.pose.x, a.y - robot.pose.y) - Math.hypot(b.x - robot.pose.x, b.y - robot.pose.y));
    return options[0] ?? null;
  }

  /** §6.5.2: CAGE points come from any one of the alliance's three cages, not only the driver station's. */
  climbableCage(robot: Robot): { slot: number; depth: C.CageDepth; occupied: boolean } | null {
    const want = this.climberDepth(robot);
    if (!want) return null;
    let best: { slot: number; depth: C.CageDepth; occupied: boolean; d: number } | null = null;
    for (let slot = 0; slot < 3; slot++) {
      const depth = this.refs.cageDepth[robot.alliance][slot];
      const p = this.refs.cages[robot.alliance][slot].fieldPosition(); // wherever it has swung to
      const d = Math.hypot(robot.pose.x - p.x, robot.pose.y - p.y);
      if (depth !== want || d > 1.25 || (best && best.d <= d)) continue;
      const occupied = this.ctx.robots.some((r) => r !== robot && r.alliance === robot.alliance && r.climbSlot === slot && r.isClimbing);
      best = { slot, depth, occupied, d };
    }
    return best;
  }

  requestClimb(robot: Robot, _level: number): void {
    if (this.ctx.clock.mode !== 'teleop') { this.tell(robot, 'CAGE climbing is available during TELEOP'); return; }
    const want = this.climberDepth(robot);
    if (!want) return;
    const cage = this.climbableCage(robot);
    if (!cage) { this.tell(robot, `Drive to one of your alliance's ${want.toUpperCase()} cages in your BARGE ZONE`); return; }
    if (cage.occupied) { this.tell(robot, 'CAGE already occupied · try another of your cages'); return; }
    const yaw = this.climbYaw(robot);
    const live = this.refs.cages[robot.alliance][cage.slot].fieldPosition();
    const grab = this.climbCenter(robot,live,yaw);
    if (Math.hypot(robot.pose.x-grab.x,robot.pose.y-grab.y)>.4 || Math.abs(wrapAngle(robot.pose.yaw-yaw))>Math.PI/6) {
      this.tell(robot,'Line up square with the CAGE · move closer and face it'); return;
    }
    robot.startGripClimb(new ClimbGrip(this.ctx.physics, robot.body, this.refs.cages[robot.alliance][cage.slot], this.gripSpec(robot, cage.depth, yaw)),
      cage.depth === 'shallow' ? 1 : 2, cage.slot);
  }

  /**
   * The climber as teams built it: the seat where the pipe ends up in the gripper (the CAD cage contact, moved from the
   * cage's center to its near face), the cage's pipes (roller claws) or the bars between pipes (hooks), and the
   * winch. A deep climb pulls the bumpers well clear of the carpet; a shallow one only has to clear it.
   */
  private gripSpec(robot: Robot, depth: C.CageDepth, yaw: number): ClimbGripSpec {
    const cl = robot.config.climber, style = cl.grip ?? (depth === 'shallow' ? 'hooks' : 'rollers');
    const s2 = C.CAGE_SIZE / 2 - C.CAGE_PIPE_RADIUS;
    const [gx, gz] = cl.gripOffset ?? [this.gripReach(robot), 0], r = Math.hypot(gx, gz) || 1;
    // [EST] grip heights: deep climbers reach about 16 in up the hanging pipes, shallow ones the cage's lower bar.
    const seatY = depth === 'shallow' ? C.CAGE_BOTTOM.shallow + 0.1 : 0.4;
    const hc = clamp(seatY - C.CAGE_BOTTOM[depth], 0.06, C.CAGE_HEIGHT - 0.06);
    const seat = new THREE.Vector3(gx - gx / r * s2, seatY, gz - gz / r * s2);
    const out = this.catchReach(robot), catchAt = out > r ? new THREE.Vector3(gx / r * (out - s2), seatY, gz / r * (out - s2)) : undefined;
    const pullIn = 0.1;
    // Cage body axes are world axes (x, up, -field y); its pipes stand at the corners of the square.
    const up = new THREE.Vector3(0, 1, 0);
    const targets = style === 'rollers'
      ? [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => ({ point: new THREE.Vector3(x * s2, hc, z * s2), axis: up }))
      : [...[-1, 1].map((x) => ({ point: new THREE.Vector3(x * s2, hc, 0), axis: new THREE.Vector3(0, 0, 1) })),
         ...[-1, 1].map((z) => ({ point: new THREE.Vector3(0, hc, z * s2), axis: new THREE.Vector3(1, 0, 0) }))];
    return {
      style, seat, catchAt, targets, yaw,
      captureHeight: 0.15, // [EST] compliant grabber reach above/below the intended contact
      captureRadius: style === 'rollers' ? 0.1 : 0.06, yawTolerance: style === 'rollers' ? 0.5 : 0.3,
      latchSeconds: cl.latchSeconds ?? (style === 'rollers' ? 0.35 : 0.3),
      liftSeconds: cl.secondsToClimb ?? cl.secondsPerLevel * 2,
      lift: depth === 'shallow' ? 0.15 : 0.28, pullIn,
      // Good climbers rotate the cage (and its taut chain) over the chassis until the truss pivot is above the CG,
      // so the robot hangs level; a climber that doesn't hangs pitched off its side.
      tilt: Math.asin(clamp((cl.balance ?? 0.8) * Math.max(0, Math.hypot(seat.x, seat.z) - pullIn) / (C.CAGE_PIVOT_HEIGHT - C.CAGE_BOTTOM[depth] - hc), 0, 0.7)),
      // Roller wheels let the robot twist about the pipe and spring back; hooks only rock a little on their bar.
      compliance: style === 'rollers' ? { limit: 0.35, stiffness: 12, damping: 3 } : { limit: 0.08, stiffness: 400, damping: 40 },
      approachSeconds: 3, reach: 0.6,
    };
  }
  private gripReach(robot: Robot): number { return robot.footprint.length / 2 + C.CAGE_SIZE / 2 + 0.02; }
  private climbYaw(robot:Robot):number {const g=robot.config.climber.gripOffset;return C.sideYaw(robot.alliance,0)-(g?Math.atan2(-g[1],g[0]):0);}
  /**
   * Distance from the robot's center, along its grip direction, to the CAGE's center when the gripper catches it. Many
   * CAD grip points (`gripOffset`) are where the CAGE ends up, inside the bumpers; the CAGE hangs at bumper height, so
   * outside them is as close as it gets until the climber has hold of it and reels it in.
   */
  private catchReach(robot: Robot): number {
    const g = robot.config.climber.gripOffset;
    if (!g) return this.gripReach(robot);
    const r = Math.hypot(g[0], g[1]) || 1, clear = C.CAGE_SIZE / 2 + 0.02, f = robot.footprint;
    const face = Math.min((f.length / 2 + clear) / Math.max(1e-6, Math.abs(g[0] / r)), (f.width / 2 + clear) / Math.max(1e-6, Math.abs(g[1] / r)));
    return Math.max(r, face);
  }
  private climbCenter(robot:Robot,cage:{x:number;y:number},yaw:number){const g=robot.config.climber.gripOffset??[1,0],k=this.catchReach(robot)/(Math.hypot(g[0],g[1])||1),x=g[0]*k,z=g[1]*k;return{x:cage.x-Math.cos(yaw)*x-Math.sin(yaw)*z,y:cage.y-Math.sin(yaw)*x+Math.cos(yaw)*z};}


  requestDescend(robot: Robot): void { robot.startDescend(); }

  private enforceDefenders(dt: number): void {
    // G421 is a ROBOT rule for the whole MATCH, not only TELEOP.
    if (this.ctx.clock.mode === 'disabled') return;
    for (const a of ALLIANCES) {
      const defenders = this.ctx.robots.filter((r) => r.alliance === a && this.beyondBarge(r));
      if (defenders.length < 2) { this.defenderTime[a] = 0; continue; }
      const old = this.defenderTime[a]; this.defenderTime[a] += dt;
      if (old === 0 || Math.floor(old / 3) < Math.floor(this.defenderTime[a] / 3)) {
        this.ref.call({ rule: 'G421', kind: old === 0 ? 'minor' : 'major', robot: defenders[1], note: 'was a second defender beyond the BARGE ZONES' });
      }
    }
  }
  /** G426: two or more partners walling off the opponent's CAGES from a climber that is trying to get to them. */
  private enforceBlockade(dt: number): void {
    if (this.ctx.clock.current.id !== 'endgame') return;
    for (const a of ALLIANCES) {
      const opp = opponent(a), c = C.cage(opp, 2);
      this.ref.blockAccess(dt, `cage:${opp}`, a, c, `blocked ${opp.toUpperCase()}'s CAGES`, { wall: 3.2, want: 4.5, min: 1.2 });
    }
  }

  /** Bumpers completely on the opponent's side of both BARGE ZONES (G403/G421). */
  private beyondBarge(r: Robot): boolean {
    return r.corners().every((p) => r.alliance === 'blue' ? p.x > C.FIELD_LENGTH / 2 + C.BARGE_ZONE_DEPTH / 2 : p.x < C.FIELD_LENGTH / 2 - C.BARGE_ZONE_DEPTH / 2);
  }

  /** Real collider contact between a robot (including its raised elevator) and a swinging cage. */
  private touchesCage(r: Robot, a: Alliance, slot: number): boolean {
    for (const cageCollider of this.refs.cages[a][slot].colliders) if (colliderTouchesBody(this.ctx.physics.world, cageCollider, r.body.handle)) return true;
    return false;
  }

  private enforceCageContact(dt: number): void {
    ageContacts(this.cageContacts, dt);
    for (const r of this.ctx.robots) for (let s = 1; s <= 3; s++) {
      const contact = this.touchesCage(r, opponent(r.alliance), s - 1);
      const key = `${r.id}:${s}`;
      if (contact && newContact(this.cageContacts, key) && this.ctx.clock.mode !== 'disabled') {
        const auto = this.ctx.clock.mode === 'auto';
        this.ref.call({ rule: auto ? 'G405' : 'G418', kind: 'major', robot: r, note: `contacted ${opponent(r.alliance).toUpperCase()}'s CAGE` });
        if (!auto) this.forcedBarge[opponent(r.alliance)] = true;
      }
    }
  }

  private enforceProtectedContact(dt: number): void {
    if (this.ctx.clock.mode === 'disabled') return;
    ageContacts(this.protectedContacts, dt);
    for (const r of this.ctx.robots) for (const other of this.ctx.robots) {
      if (r.alliance === other.alliance) continue;
      const contact = this.ref.touching(r, other); // direct, or through a game piece both are touching
      if (!contact) continue;
      let rule: string | null = null;
      if (this.ctx.clock.mode === 'auto' && this.beyondBarge(r)) rule = 'G403';
      else if (this.ctx.clock.current.id === 'endgame' && ['rise', 'hanging'].includes(other.climbPhase)) { rule = 'G428'; this.forcedBarge[other.alliance] = true; }
      else if (this.inBargeZone(other) || C.inReefZone(other.alliance, other.pose, other.footprint.length, other.footprint.width)) rule = 'G427';
      if (!rule) continue;
      const key = `${r.id}:${other.id}:${rule}`;
      if (newContact(this.protectedContacts, key)) {
        // G403: MAJOR FOUL and VERBAL WARNING, YELLOW CARD for any subsequent violation during the event.
        const again = rule === 'G403' && this.ctx.score.fouls.some((f) => f.robotId === r.id && f.rule === 'G403');
        this.ref.call({ rule, kind: 'major', robot: r, ...(again ? { card: 'yellow' as const } : {}), note: `contacted ${other.config.teamNumber}${rule === 'G403' ? ' across the BARGE ZONE in AUTO' : rule === 'G428' ? ' at its CAGE' : ' in its protected ZONE'}` });
      }
    }
  }

  updateVisuals(dt: number, time: number, robotVisualsMirrored = false): void {
    const { pool, score } = this.ctx;
    for (const a of ALLIANCES) {
      for (let f = 0; f < 6; f++) {
        const staged = this.refs.algae[a][f], still = this.reefAlgae(a, f);
        if (staged.visible && !still) this.pulled.set(this.algaeIndex(a, f), staged.getWorldPosition(new THREE.Vector3()));
        staged.visible = still;
      }
      this.refs.algaeColliders[a].forEach((c, f) => c.setEnabled(this.reefAlgae(a, f)));
      for (const [i, light] of this.refs.lights[a].entries()) {
        const coop = score.counter('blue', 'processor') >= 2 && score.counter('red', 'processor') >= 2;
        const flash = this.ctx.clock.current.id === 'endgame' && Math.sin(time * 9) > 0;
        (light.material as THREE.MeshStandardMaterial).emissiveIntensity = flash || coop || score.counter(a, 'processor') > i ? 2.5 : 0.15;
      }
    }
    for (const a of ALLIANCES) for (const cage of this.refs.cages[a]) cage.syncVisual(dt);
    const up = new THREE.Vector3(0, 1, 0);
    for (const robot of this.ctx.robots) {
      const m = this.mechanisms.get(robot.id)!;
      // Replica clients also predict driving against the raised elevator and barge.
      this.updateElevatorCollider(robot, m.height);
      // The worker already seats and animates these pieces. Rebuilding them from its
      // newest possession state fights interpolation and repeats costly CAD clearance searches.
      if (robotVisualsMirrored) continue;
      robot.intakeBlocked = this.intakeInReef(robot);
      const carriage = this.carriages.get(robot.id)!;
      carriage.position.y = m.height;
      // The generic end effector reaches along the scoring direction (yawed out to the side for side scorers).
      carriage.rotation.y = m.side * Math.PI / 2;
      const arm = carriage.getObjectByName('end-effector-arm')!;
      arm.scale.x = Math.max(0.05, m.forward - 0.12);
      arm.position.x = 0.12 + arm.scale.x / 2;
      arm.position.y = 0.09;
      for (const rail of this.masts.get(robot.id)!) {
        const height = Math.max(robot.config.height, m.height + 0.15);
        rail.scale.y = (height - 0.2) / (robot.config.height - 0.2);
        rail.position.y = height / 2 + 0.1;
        rail.visible = !robot.modelReplaces('mast');
      }
      // Team models (254's elevator, 2910's telescoping arm…) draw their own mast and follow the end effector.
      arm.visible = !robot.modelReplaces('mast');
      robot.placeAnim = this.placeAnim(robot, m);
      const held = this.heldVisuals.get(robot.id)!;
      held.coral.visible = pool.owner.some((owner, i) => owner === robot.id && pool.state[i] === 'held' && i < C.CORAL_COUNT);
      held.algae.visible = pool.owner.some((owner, i) => owner === robot.id && pool.state[i] === 'held' && i >= C.CORAL_COUNT);
      // Held CORAL sits in the end effector the way it will leave: nose-down 35° (L2/L3), vertical (L4), sideways (L1),
      // pointing out of the scoring side (carriage frame, which is yawed with the scoring direction).
      held.coral.position.set(m.forward, 0, 0);
      const dir = m.level === 4 ? new THREE.Vector3(0, -1, 0) : m.level === 1 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(Math.cos(C.BRANCH_ANGLE), -Math.sin(C.BRANCH_ANGLE), 0);
      held.coral.quaternion.setFromUnitVectors(up, dir);
      // A team model with its own end effector holds the pieces there (same orientation relative to the robot).
      const anchor = robot.modelHeldAnchor;
      if (anchor) {
        if (held.coral.parent !== anchor) anchor.add(held.coral);
        robot.visual.updateMatrixWorld(true);
        const inv = anchor.getWorldQuaternion(this.tmpQ).invert().multiply(robot.visual.quaternion);
        held.coral.position.set(0, 0, 0);
        if(robot.modelCoralAxis)held.coral.quaternion.setFromUnitVectors(up,new THREE.Vector3(...robot.modelCoralAxis).normalize());
        else held.coral.quaternion.premultiply(this.tmpQ2.setFromAxisAngle(up, m.side * Math.PI / 2)).premultiply(inv);
        const algaeAnchor = robot.modelAlgaeAnchor ?? anchor;
        if (held.algae.parent !== algaeAnchor) algaeAnchor.add(held.algae);
        held.algae.position.set(robot.modelAlgaeAnchor ? 0 : .05, robot.modelAlgaeAnchor ? 0 : -.14, 0);
      } else if (held.coral.parent !== carriage) carriage.add(held.coral);
      // Seat the tube in the tool first, so a handoff ends exactly where the tool then holds it.
      if(anchor && !m.inIntake && !this.coralBuffered(robot) && !robot.modelCoralBore)fitCoralInTool(held.coral,anchor);
      const buffered = this.coralBuffered(robot);
      if (anchor && buffered) {
        const buffer = this.bufferPoint(robot, held.coral)
          ?? (robot.config.options?.coralBufferLocation === 'intake' && robot.modelIntakeAnchor ? robot.visual.worldToLocal(robot.modelIntakeAnchor.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3(-robot.footprint.length * .25, robot.config.bumperTop + .09, 0));
        held.coral.position.copy(anchor.worldToLocal(robot.visual.localToWorld(buffer.clone())));
        // Horizontal CORAL in the conveyor, independent of the arm carrying ALGAE.
        const orientation = new THREE.Quaternion().setFromUnitVectors(up, robot.modelHandoffAxis ? new THREE.Vector3(...robot.modelHandoffAxis) : new THREE.Vector3(0, 0, 1));
        held.coral.quaternion.copy(anchor.getWorldQuaternion(this.tmpQ).invert().multiply(robot.visual.quaternion).multiply(orientation));
      }
      const seat = m.inIntake ? robot.modelTroughSeat : undefined;
      if (seat) this.seatInIntake(robot, held.coral, seat);
      if (!anchor) held.algae.position.set(0.36, -0.24, 0);
      animateAlgaeGrip(held.algae, held.algae.visible, robot.modelAlgaeGripScale, dt, this.algaeAway.get(robot.id) ?? 0, robot.modelAlgaeSeated);
      const algaeSeat = held.algae.position.clone();
      const ejecting = (m.eject ?? 0) > 0;
      if (m.handoff > 0 && held.coral.visible) this.animateHandoff(robot, held.coral, this.handoffProgress(robot, m.handoff));
      if (ejecting && !m.out && held.coral.visible) this.animateEject(robot, held.coral, m);
      if (ejecting && m.out === 'spit' && held.coral.visible) this.animateSpit(robot, held.coral, m.eject!);
      if (ejecting && (m.out === 'net' || m.out === 'proc') && held.algae.visible) this.animateAlgaeOut(robot, held.algae, m);
      this.glide(robot, held.coral, false, seat ? 'intake' : buffered ? 'buffer' : m.handoff > 0 ? 'handoff' : 'tool', dt);
      this.glide(robot, held.algae, true, 'tool', dt);
      this.algaeAway.set(robot.id, held.algae.visible ? held.algae.position.distanceTo(algaeSeat) : 1);
    }
    this.pulled.clear();
  }

  /** A CORAL kept for L1: between the floor intake's rollers, lying across them. */
  private seatInIntake(robot: Robot, coral: THREE.Mesh, seat: THREE.Object3D): void {
    const visual = robot.visual; visual.updateMatrixWorld(true);
    if (coral.parent !== visual) visual.add(coral);
    visual.worldToLocal(seat.getWorldPosition(coral.position));
    const yaw = this.intakeSide(robot) * Math.PI / 2;
    coral.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)));
  }

  /** Where a CORAL waits (robot frame) while the tool carries ALGAE: partway along the conveyor, or null when the robot has none. */
  private bufferPoint(robot: Robot, coral?: THREE.Mesh): THREE.Vector3 | null {
    const path = robot.modelHandoffPath, style = robot.modelHandoffStyle, anchor = robot.modelHeldAnchor;
    if (robot.config.options?.coralBufferLocation === 'intake' || !anchor || !path || path.length < 2 || (style !== undefined && style !== 'conveyor')) return null;
    if (!coral) return path[0];
    robot.visual.updateMatrixWorld(true);
    const at = new THREE.Vector3();
    coralTransferPose(robot.visual, undefined, robot.visual.worldToLocal(coral.getWorldPosition(new THREE.Vector3())), new THREE.Quaternion(), robot.modelBufferAt ?? BUFFER_PROGRESS,
      this.handoffRoute(robot), style, at, new THREE.Quaternion());
    return at;
  }

  /**
   * Handoff animation: the CORAL rides the ground intake as it folds in (first half), then transfers into the end
   * effector (second half), turning from lying across the intake to the end effector's hold. Drawn in the robot frame
   * from the team model's intake / end effector anchors, or the generic intake rollers and carriage.
   */
  private animateHandoff(robot: Robot, coral: THREE.Mesh, t: number): void {
    const visual = robot.visual;
    visual.updateMatrixWorld(true);
    // Where the end effector will hold it (the pose computed above), in the robot frame.
    const endPos = visual.worldToLocal(coral.getWorldPosition(this.tmpV.set(0, 0, 0))).clone();
    const endQ = visual.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(coral.getWorldQuaternion(new THREE.Quaternion()));
    if (coral.parent !== visual) visual.add(coral);
    coralTransferPose(visual, robot.modelIntakeAnchor, endPos, endQ, t,
      this.handoffRoute(robot), robot.modelHandoffStyle, coral.position, coral.quaternion, robot.modelHandoffAxis, robot.modelHandoffTurn, robot.modelEntryAxis);
  }

  /** The model's conveyor route, lifted over the bumper where it crosses it. */
  private handoffRoute(robot: Robot): THREE.Vector3[] | undefined {
    const path = robot.modelHandoffPath;
    return path && overBumper(path, robot.footprint, robot.config.bumperTop, C.CORAL_RADIUS);
  }

  /** The held CORAL's pose in the robot frame (re-parenting it to the robot visual for this frame). */
  private coralInRobotFrame(robot: Robot, coral: THREE.Mesh): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
    const visual = robot.visual;
    visual.updateMatrixWorld(true);
    const position = visual.worldToLocal(coral.getWorldPosition(new THREE.Vector3()));
    const quaternion = visual.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(coral.getWorldQuaternion(new THREE.Quaternion()));
    if (coral.parent !== visual) visual.add(coral);
    return { position, quaternion };
  }

  /**
   * Scoring: the end effector's rollers drive the CORAL out of its seat to the pose `ejectCoral` releases it from, so
   * it visibly leaves the tool (a fixed ejector shoots it forward, an arm slides it off the claw) instead of
   * appearing at the BRANCH.
   */
  private animateEject(robot: Robot, coral: THREE.Mesh, m: MechanismState): void {
    const to = new THREE.Vector3(), toQ = new THREE.Quaternion();
    if (this.fromIntake(robot, m.level)) {
      // The rollers throw it out of the mouth (upwards, folded) and over the lip: it climbs first, then carries on over the trough.
      const from = this.coralInRobotFrame(robot, coral), off = ejectTravel(m.eject ?? 0);
      coralReleasePose(m.height, m.forward - this.releaseStop(robot, m, 1), m.side, 1, to, toQ);
      const mouth = robot.modelTroughSeat !== robot.modelIntakeAnchor && robot.modelIntakeAnchor ? robot.visual.worldToLocal(robot.modelIntakeAnchor.getWorldPosition(new THREE.Vector3())) : null;
      const at = from.position.clone(), y = THREE.MathUtils.lerp(at.y, to.y, 1 - (1 - off) ** 2);
      blendCoralPose(from.position, from.quaternion, to, toQ, off); from.position.y = y;
      if (mouth) alongRoute([at, mouth, to], off, from.position);
      coral.position.copy(from.position); coral.quaternion.copy(from.quaternion);
      return;
    }
    const pose = this.coralInRobotFrame(robot, coral);
    const stop = this.releaseStop(robot, m, m.level), way = releaseTravel(m.level, 0);
    coralReleasePose(m.height - way.z * stop, m.forward - way.x * stop, m.side, m.level, to, toQ, this.toolLateral(robot, m.side), m.level === 1 ? this.troughLie(robot, m.side) : null);
    blendCoralPose(pose.position, pose.quaternion, to, toQ, ejectTravel(m.eject ?? 0));
    coral.position.copy(pose.position); coral.quaternion.copy(pose.quaternion);
  }

  /** Spitting CORAL out: back along the handoff route to the floor intake (or straight out of the tool), then out of the mouth. */
  private animateSpit(robot: Robot, coral: THREE.Mesh, eject: number): void {
    const back = this.reverses(robot) && !this.mechanisms.get(robot.id)!.inIntake ? 0.7 : 0;
    // A folding intake meets the tool at 0.65 of the handoff; before that the piece only rides the intake.
    const start = robot.modelHandoffStyle === undefined || robot.modelHandoffStyle === 'conveyor' ? 0 : 0.65;
    if (back > 0) this.animateHandoff(robot, coral, 1 - (1 - start) * Math.min(1, eject / back));
    const pose = this.coralInRobotFrame(robot, coral), out = this.spitPose(robot);
    blendCoralPose(pose.position, pose.quaternion, out.position, out.quaternion, ejectTravel((eject - back) / (1 - back)));
    coral.position.copy(pose.position); coral.quaternion.copy(pose.quaternion);
  }

  /** ALGAE outtake: rolled from its seat to where `outtakeNet` / `releaseToProcessor` lets it go. */
  private animateAlgaeOut(robot: Robot, algae: THREE.Mesh, m: MechanismState): void {
    const parent = algae.parent!, visual = robot.visual;
    visual.updateMatrixWorld(true);
    const from = algae.getWorldPosition(new THREE.Vector3());
    const to = m.out === 'proc' ? this.processorRelease(robot).pos
      : visual.localToWorld(new THREE.Vector3(Math.cos(m.side * Math.PI / 2) * m.forward, m.height, -Math.sin(m.side * Math.PI / 2) * m.forward)
        .add(new THREE.Vector3(-Math.sin(m.side * Math.PI / 2), 0, -Math.cos(m.side * Math.PI / 2)).multiplyScalar(this.toolLateral(robot, m.side, true))));
    algae.position.copy(parent.worldToLocal(from.lerp(to, ejectTravel(m.eject ?? 0))));
  }

  /**
   * Keeps a held piece's motion continuous. Whenever what holds it changes (it is picked up from the carpet or pulled off
   * the REEF, the tool takes it from the conveyor, it moves into its buffer) the piece is drawn travelling from where it was
   * last seen to where it is held now, at a roller's pace, instead of appearing there. Robot frame, so it follows a
   * moving robot. Visual only.
   */
  private glide(robot: Robot, mesh: THREE.Mesh, algae: boolean, holder: string, dt: number): void {
    const key = `${robot.id}:${algae}`, i = this.held(robot, algae);
    if (i === undefined || !mesh.visible) { this.glides.delete(key); return; }
    const visual = robot.visual, parent = mesh.parent!;
    visual.updateMatrixWorld(true);
    const robotQ = visual.getWorldQuaternion(new THREE.Quaternion()).invert();
    const target = visual.worldToLocal(mesh.getWorldPosition(new THREE.Vector3()));
    const targetQ = robotQ.clone().multiply(mesh.getWorldQuaternion(new THREE.Quaternion()));
    let g = this.glides.get(key);
    const fresh = !g || g.i !== i;
    if (!g || fresh) {
      // Held pieces keep the pose they last had on the field; preloads and reserve pieces are nowhere near the robot.
      g = { i, holder, position: target.clone(), quaternion: targetQ.clone(), from: null, fromQ: targetQ.clone(), age: 0, seconds: 0 };
      this.glides.set(key, g);
      const p = this.ctx.pool.position(i), r = this.ctx.pool.bodies[i].rotation(), world = new THREE.Vector3(p.x, p.y, p.z);
      // Multiplayer clients never get the pose of a staged ALGAE: use the REEF face it has just left.
      if (this.pulled.has(i)) world.copy(this.pulled.get(i)!);
      if (world.distanceTo(visual.position) < 2.2) {
        // Field CORAL bodies run their tube along +X; the held mesh runs it along +Y.
        const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
        if (!algae) q.multiply(this.tmpQ2.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)));
        g.position.copy(visual.worldToLocal(world)); g.quaternion.copy(robotQ).multiply(q);
        this.startGlide(g, target);
        const by = robot.modelIntakeAnchor;
        if (!algae && by && g.from && (holder === 'intake' || holder === 'handoff' && (robot.modelHandoffStyle === 'fold' || robot.modelHandoffStyle === 'toss'))) {
          g.ride = { by, from: by.worldToLocal(visual.localToWorld(g.from.clone())), fromQ: by.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(visual.getWorldQuaternion(new THREE.Quaternion())).multiply(g.fromQ) };
        }
        // Out of the station it slides down the robot's chute, not straight through the mechanisms.
        const floor = algae && g.from && g.position.y < 0.3 ? robot.modelAlgaeFloor : undefined;
        if (floor && g.from!.x > floor.route[0].x) g.chute = floor.route;
        const chute = algae || g.position.y < robot.config.bumperTop + .2 ? undefined : robot.modelStationPath;
        if (chute?.length && g.from) {
          g.chute = chute;
        }
        if (g.chute && g.from) {
          const route = [g.from, ...g.chute, target];
          g.seconds = clamp(route.slice(1).reduce((n, p, k) => n + p.distanceTo(route[k]!), 0) / GLIDE_SPEED, PICKUP_SECONDS, 0.6);
        }
      }
    } else if (g.holder !== holder) {
      // (A handoff starts at the intake, where the piece already is.)
      if (g.holder !== 'tool' || holder !== 'handoff') this.startGlide(g, target);
      g.holder = holder;
    }
    if (g.from) {
      g.age += dt;
      const t = pickupTravel(g.age, g.seconds);
      if (g.ride) {
        g.from.copy(visual.worldToLocal(g.ride.by.localToWorld(g.ride.from.clone())));
        g.fromQ.copy(robotQ).multiply(g.ride.by.getWorldQuaternion(new THREE.Quaternion())).multiply(g.ride.fromQ);
      }
      if (t >= 1) g.from = null;
      else {
        // Up and over the bumper, never through it.
        const route = overBumper([g.from, target], robot.footprint, robot.config.bumperTop, algae ? C.ALGAE_RADIUS : C.CORAL_RADIUS, undefined, algae && g.from.y < 0.3);
        const p = g.from.clone(), q = g.fromQ.clone();
        const chute = g.chute && [g.from, ...g.chute, target];
        blendCoralPose(p, q, target, chute ? chuteTurn(chute, t, targetQ) : targetQ, chute ? Math.min(1, t * 1.8) : t);
        if (chute) alongRoute(chute, t, p);
        else if (route.length > 2) handoffPoint(route.slice(0, -1), route[route.length - 1], g.age / g.seconds, p);
        // A ball on the carpet rolls up to the tool and climbs it at the end: nothing lifts it before the tool touches it.
        else if (algae && g.from.y < 0.3 && target.y > g.from.y) p.y = g.from.y + (target.y - g.from.y) * t ** 4;
        // Nor does a CORAL on the carpet: it passes under the front rollers before the rest of the intake lifts it.
        else if (g.ride && target.y > g.from.y) p.y = g.from.y + (target.y - g.from.y) * t ** 8;
        // An ALGAE collected at the other end of the robot is lifted over it, not dragged through it.
        if (algae && route.length === 2 && g.from.x * target.x + g.from.z * target.z < 0) p.y += Math.sin(Math.PI * t) * Math.min(0.25, 0.3 * Math.hypot(g.from.x - target.x, g.from.z - target.z));
        mesh.position.copy(parent.worldToLocal(visual.localToWorld(p.clone())));
        if (algae && g.chute) for (const [x, y, r] of robot.modelAlgaeFloor?.press ?? []) {
          const to = this.tmpV.set(x - p.x, y - p.y, 0), gap = to.length() - r;
          if (gap < C.ALGAE_RADIUS) pressAlgae(mesh, to.setLength(gap).applyQuaternion(visual.getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()).invert()));
        }
        if (!algae) mesh.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(visual.getWorldQuaternion(new THREE.Quaternion())).multiply(q));
        target.copy(p); targetQ.copy(q);
      }
    }
    g.position.copy(target); g.quaternion.copy(targetQ);
  }

  private startGlide(g: Glide, to: THREE.Vector3): void {
    const distance = g.position.distanceTo(to);
    if (distance < 0.01) { g.from = null; return; }
    g.chute = undefined; g.ride = undefined; g.from = g.position.clone(); g.fromQ = g.quaternion.clone(); g.age = 0;
    g.seconds = clamp(distance / GLIDE_SPEED, PICKUP_SECONDS, 0.45);
  }

  results(): MatchResults {
    return reefscapeResults(this.ctx.score, { blue: this.ctx.robots.filter((r) => r.alliance === 'blue').length, red: this.ctx.robots.filter((r) => r.alliance === 'red').length }, this.forcedBarge);
  }
  netState(): ReefscapeNetState { return { placements: this.placements.map((p) => ({ ...p })), mechanisms: [...this.mechanisms].map(([id, m]) => [id, { ...m }]), forcedBarge: { ...this.forcedBarge },
    cages: ALLIANCES.flatMap((a) => this.refs.cages[a].map((c) => c.netState())) }; }
  applyNetState(state: unknown): void {
    const s = state as ReefscapeNetState;
    this.placements.splice(0, this.placements.length, ...s.placements);
    for (const [id, m] of s.mechanisms) this.mechanisms.set(id, { ...m });
    this.forcedBarge = { ...s.forcedBarge };
    ALLIANCES.flatMap((a) => this.refs.cages[a]).forEach((c, k) => s.cages?.[k] && c.applyNetState(s.cages[k]));
  }
}

/** Closest distance between a CORAL axis segment (center c, unit axis u, half-length h) and a BRANCH segment p0 + t·d. */
function segmentDistance(c: { x: number; y: number; z: number }, u: { x: number; y: number; z: number }, h: number, p0: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): number {
  let best = Infinity;
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    const q = { x: p0.x + d.x * t, y: p0.y + d.y * t, z: p0.z + d.z * t };
    const w = { x: q.x - c.x, y: q.y - c.y, z: q.z - c.z };
    const along = w.x * u.x + w.y * u.y + w.z * u.z;
    if (Math.abs(along) > h) continue; // only the part of the BRANCH within the CORAL's length
    best = Math.min(best, Math.hypot(w.x - u.x * along, w.y - u.y * along, w.z - u.z * along));
  }
  return best;
}
