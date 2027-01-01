import { captureFields, restoreFields } from '@engine/net/recovery';
import * as THREE from 'three';
import { ALLIANCES, opponent, type Alliance, type FieldPoint } from '@engine/coords';
import type { MatchResults, SeasonContext, SeasonRules } from '@engine/core/season';
import type { PeriodChange } from '@engine/match/clock';
import { PIN_SEPARATION, PinTracker, reportPins } from '@engine/match/pinning';
import { ageContacts, newContact, Referee, type ContactEpisodes } from '@engine/match/referee';
import { bodiesTouching } from '@engine/physics/contacts';
import type { AimTarget, Robot, RobotCommand } from '@engine/robot/robot';
import { handoffPoint } from '@engine/robot/handoff';
import { spawnClearance } from '@engine/robot/spawnClearance';
import { groundSideSign } from '@engine/robot/config';
import { clamp, inch, wrapAngle } from '@engine/units';
import { convexOverlap } from '@engine/zones';
import * as C from './constants';
import type { CrescendoFieldRefs } from './field';
import { HeldNote } from './noteVisual';
import { ampPoints, crescendoResults, speakerPoints, stagePoints, type StageRobot } from './scoring';

const DEG = Math.PI / 180;

/** Rules state multiplayer clients need for the HUD and field lights (score/clock sync separately). */
export interface CrescendoNetState {
  bank: Record<Alliance, number>;
  amp: Record<Alliance, number>;
  coop: Record<Alliance, boolean>;
  spot: Record<Alliance, boolean[]>;
  trap: Record<Alliance, boolean[]>;
  high: Record<Alliance, number>;
  slides: NoteSlide[];
  /** NOTES partway through an AMP mechanism: [robot id, handed to the AMP holder, fed to its exit rollers] (0-1). */
  feed?: [number, number, number][];
  ens: Record<Alliance, boolean>;
}

/**
 * A NOTE that has scored and is still moving to where it comes to rest: from the robot into the AMP pocket or the TRAP,
 * or down a MICROPHONE. Plain data, so multiplayer clients and the page draw the same motion.
 */
interface NoteSlide {
  kind: 'amp' | 'trap' | 'spot';
  a: Alliance;
  /** Chain (TRAP and MICROPHONE). */
  c: number;
  t: number;
  /** World position, ring axis and downward speed it starts with. */
  from: [number, number, number];
  axis: [number, number, number];
  down: number;
  /** AMP: velocity it leaves the robot with, where it meets the pocket, and how long that takes. */
  vel?: [number, number, number];
  to?: [number, number, number];
  reach?: number;
}
/** AMP: from the robot to the pocket mouth, then falling behind the front panel. TRAP: robot to TRAP. [EST] */
const AMP_REACH_SECONDS = 0.4, AMP_DROP_SECONDS = 0.36, TRAP_SECONDS = 0.4, SPOT_SECONDS = 0.7;
const SLIDE_SECONDS = { amp: AMP_REACH_SECONDS + AMP_DROP_SECONDS, trap: TRAP_SECONDS, spot: SPOT_SECONDS };
/** Feed rollers driving the stowed NOTE into the shooter wheels. [EST: ~0.4 m at a few m/s] */
const FEED_SECONDS = 0.1;
/** How fast the air turns a flying NOTE along its path (rad/s). [EST] */
const FLIGHT_TURN = 6;
/** How far behind the SPEAKER opening's plane a scored NOTE is still drawn flying, and for how long at most. */
const SPEAKER_DEPTH = 0.45, SPEAKER_SECONDS = 0.35;
/** Handing a NOTE from the shooter to a separate AMP holder, and rolling it out of the AMP rollers (s). [EST] */
const HANDOFF_SECONDS = 0.4, AMP_FEED_SECONDS = 0.18;
/** Furthest off square a robot (or turret) turns toward the AMP, and how close to that heading it must be to let go (rad). */
const AMP_MAX_ANGLE = 25 * DEG, AMP_ALIGN = 0.07;
/** A robot jammed off that heading (against the wall or a robot) lets go anyway after this long, wherever that sends the NOTE. */
const AMP_PATIENCE = 2.2;
/** AMP auto-align (G held): how close to the spot in front of the AMP it takes over the driving (m), and what counts as lined up (m, rad). */
const AMP_ASSIST_RANGE = 1.5, AMP_ON_SPOT = 0.05, AMP_SQUARE = 0.04;
/** Kept off that spot this long (another robot in the way), it lets go of the NOTE from where it is. */
const AMP_ASSIST_PATIENCE = 4;
/** How far off centre a NOTE still goes in: the pocket is 24 in wide, the NOTE 14 in, and its round edge rides in off the posts. [EST] */
export const AMP_CAPTURE = (C.AMP_POCKET_WIDTH / 2 - C.NOTE_OUTER_RADIUS) + inch(2);
const smooth = (x: number) => x * x * (3 - 2 * x);
const RING_AXIS = new THREE.Vector3(0, 0, 1); // noteMesh torus

interface Launch {
  robotId: number;
  alliance: Alliance;
  t: number;
}

/**
 * CRESCENDO runtime rules (manual sections 6.4–6.5 and 7.4). Physically simulated: SPEAKER shots through the
 * hood opening, passes, SOURCE drops, HIGH NOTE throws. AMP: aimed along the robot's real exit rollers. Assisted (animation): chain climbs, TRAP.
 */
export class CrescendoRules implements SeasonRules {
  recoveryState() {
    return { visible: this.netState(), fields: captureFields(this, 'left launches g414 contacts notices sourceTimer autoHpTimer prevZ swallowed leaveAssessed stageAssessed'.split(' ')),
      ref: this.ref.recoveryState(), pins: this.pins.recoveryState() };
  }
  restoreRecovery(state: unknown): void {
    const s = state as ReturnType<CrescendoRules['recoveryState']>;
    this.applyNetState(s.visible);
    restoreFields(this, 'left launches g414 contacts notices sourceTimer autoHpTimer prevZ swallowed leaveAssessed stageAssessed'.split(' '), s.fields);
    this.ref.restoreRecovery(s.ref);
    this.pins.restoreRecovery(s.pins);
  }

  readonly handlesIntake = true;
  /** AMP NOTES banked toward AMPLIFICATION (0–2) [M 6.5.3]. */
  bank: Record<Alliance, number> = { blue: 0, red: 0 };
  /** Match time the current AMPLIFICATION nominally ends (−Infinity = never amplified). */
  amplifiedUntil: Record<Alliance, number> = { blue: -Infinity, red: -Infinity };
  coopUsed: Record<Alliance, boolean> = { blue: false, red: false };
  spotlit: Record<Alliance, boolean[]> = { blue: [false, false, false], red: [false, false, false] };
  trapScored: Record<Alliance, boolean[]> = { blue: [false, false, false], red: [false, false, false] };
  highNotesLeft: Record<Alliance, number> = { blue: C.HIGH_NOTES_PER_ALLIANCE, red: C.HIGH_NOTES_PER_ALLIANCE };
  forcedEnsemble: Record<Alliance, boolean> = { blue: false, red: false };
  private slides: NoteSlide[] = [];
  /** NOTES already counted in a SPEAKER that are still flying on into it: index → alliance and seconds since. */
  private readonly swallowed = new Map<number, { a: Alliance; t: number }>();
  /** Where each TRAP / MICROPHONE NOTE rests (its mesh pose in field.ts). */
  private readonly restPose = new Map<THREE.Object3D, { p: THREE.Vector3; q: THREE.Quaternion }>();
  private readonly left = new Set<number>();
  private readonly launches = new Map<number, Launch>();
  private readonly g414: Record<Alliance, number> = { blue: 0, red: 0 };
  private readonly contacts: ContactEpisodes = new Map();
  /** G420: 5-count on PINS. */
  private readonly pins = new PinTracker({ rule: 'G420', countSeconds: 5, separation: PIN_SEPARATION });
  private readonly notices = new Map<number, number>();
  private sourceTimer: Record<Alliance, number> = { blue: 0, red: 0 };
  private autoHpTimer: Record<Alliance, number> = { blue: 0, red: 0 };
  /** HIGH NOTE index → previous height (for MICROPHONE ring detection). */
  private readonly prevZ = new Map<number, number>();
  private leaveAssessed = false;
  private stageAssessed = false;
  private readonly heldVisuals = new Map<number, THREE.Mesh>();
  private readonly seats = new Map<number, THREE.Object3D>();
  private readonly notes = new Map<number, HeldNote>();

  /** The head referee (shared calls: tipping, collusion, launching at robots, ejecting NOTES). */
  readonly ref: Referee;

  constructor(readonly ctx: SeasonContext, readonly refs: CrescendoFieldRefs) {
    this.ref = new Referee(ctx, { tip: 'G419', collusion: 'G421', launchAtRobot: 'G406', eject: 'G407', labels: { minor: 'FOUL', major: 'TECH FOUL' } });
    for (const r of ctx.robots) {
      r.hideHopperFill();
      // Real-team models carry the NOTE inside their shooter (it tilts and lifts with it).
      const note = new HeldNote(r);
      this.notes.set(r.id, note);
      this.heldVisuals.set(r.id, note.mesh);
      this.seats.set(r.id, note.seat);
      r.stowedPiece = { mesh: note.seat, axis: RING_AXIS };
      r.feedSeconds = FEED_SECONDS;
    }
    for (const a of ALLIANCES) for (const m of [...refs.trapNotes[a], ...refs.spotlights[a]]) this.restPose.set(m, { p: m.position.clone(), q: m.quaternion.clone() });
  }

  // ─────────────────────────── helpers ───────────────────────────

  get now(): number {
    return this.ctx.clock.elapsed;
  }
  private get period(): string {
    const c = this.ctx.clock;
    return !c.started ? 'pre' : c.finished ? 'done' : c.current.id;
  }
  isAuto(): boolean {
    return this.period === 'auto' || this.period === 'auto-pause';
  }
  isTeleop(): boolean {
    return this.period === 'teleop' || this.period === 'endgame';
  }
  isEndgame(): boolean {
    return this.period === 'endgame';
  }
  /** Seconds into TELEOP (Infinity outside TELEOP). */
  teleopElapsed(): number {
    const c = this.ctx.clock;
    if (this.period === 'teleop') return c.elapsedInPeriod;
    if (this.period === 'endgame') return C.TELEOP_SECONDS - C.ENDGAME_SECONDS + c.elapsedInPeriod;
    return Infinity;
  }
  coopWindowOpen(): boolean {
    return this.teleopElapsed() < C.COOP_WINDOW;
  }
  amplified(a: Alliance): boolean {
    return this.now < this.amplifiedUntil[a];
  }
  amplifyRemaining(a: Alliance): number {
    return Math.max(0, this.amplifiedUntil[a] - this.now);
  }
  coopBonus(): boolean {
    return this.coopUsed.blue && this.coopUsed.red;
  }
  /** NOTES may still be counted by the SPEAKER sensors (3 s after 0:00 of AUTO / TELEOP) [M 6.5 A/B]. */
  private speakerCounting(): boolean {
    const p = this.period;
    if (p === 'auto' || p === 'auto-pause' || p === 'teleop' || p === 'endgame') return true;
    return p === 'post' && this.ctx.clock.elapsedInPeriod <= C.SPEAKER_GRACE;
  }
  private tell(robot: Robot, msg: string): void {
    if (this.now < (this.notices.get(robot.id) ?? -1)) return;
    this.notices.set(robot.id, this.now + 1.8);
    this.ctx.toast(msg, 'info', robot.alliance, robot);
  }
  heldNote(robot: Robot): number | undefined {
    return robot.held.find((i) => !C.isHighNote(i));
  }
  private overlaps(robot: Robot, poly: FieldPoint[]): boolean {
    return convexOverlap(robot.corners(), poly);
  }
  inStageZone(robot: Robot, a: Alliance = robot.alliance): boolean {
    return this.overlaps(robot, C.stageZone(a));
  }
  inWing(robot: Robot, a: Alliance, completely = false): boolean {
    const x = robot.corners().map((p) => C.fromWall(a, p.x));
    return completely ? Math.max(...x) <= C.WING_DEPTH : Math.min(...x) <= C.WING_DEPTH;
  }
  nearAmp(robot: Robot): boolean {
    const amp = C.ampCenter(robot.alliance);
    const p = robot.pose;
    return Math.abs(p.x - amp.x) < C.AMP_POCKET_WIDTH / 2 + 0.45 && C.W - p.y < Math.max(robot.footprint.length, robot.footprint.width) / 2 + (robot.modelAmp?.standoff ?? 0) + 0.35;
  }

  /** Holding G here drives the robot onto its AMP spot and squares it up (robot option "AMP auto-align"). */
  ampAssist(robot: Robot): boolean {
    const c = robot.config;
    if (c.options?.amp === false || c.options?.ampAlign === false || robot.isClimbing || robot.tippedOver || this.heldNote(robot) === undefined) return false;
    const spot = this.ampPose(robot), p = robot.pose;
    return Math.hypot(spot.x - p.x, spot.y - p.y) < AMP_ASSIST_RANGE;
  }
  /** G scores in the AMP from here, rather than passing. */
  atAmp(robot: Robot): boolean {
    return this.nearAmp(robot) || this.ampAssist(robot);
  }
  private ampOffset(robot: Robot): { d: number; yaw: number } {
    const spot = this.ampPose(robot), p = robot.pose;
    return { d: Math.hypot(spot.x - p.x, spot.y - p.y), yaw: wrapAngle(spot.yaw - p.yaw) };
  }

  /** AMP auto-align: while G is held near the AMP the robot drives itself to the spot its mechanism scores from. */
  adjustCommand(robot: Robot, cmd: RobotCommand, _dt: number): RobotCommand {
    if (!cmd.pass || cmd.shoot || !this.ampAssist(robot)) return cmd;
    const spot = this.ampPose(robot), p = robot.pose, { yaw } = this.ampOffset(robot), c = robot.config;
    // Room for the corners to swing round before it goes up against the wall.
    const corner = Math.hypot(robot.footprint.length, robot.footprint.width) / 2 + 0.05;
    const y = Math.abs(yaw) > 0.35 ? Math.min(spot.y, C.W - corner) : spot.y;
    const dx = spot.x - p.x, dy = y - p.y, d = Math.hypot(dx, dy), speed = Math.min(2.2, c.maxSpeed, d * 4 + 0.05), k = d > 0.008 ? speed / d : 0;
    const turn = yaw * 7 + (Math.abs(yaw) > 0.01 ? Math.sign(yaw) * 0.8 : 0); // against carpet friction, as in Robot.autoAlign
    return { ...cmd, vx: dx * k, vy: dy * k, omega: clamp(turn, -c.maxOmega, c.maxOmega) };
  }

  /** Where this robot scores its AMP from: against the wall (or its mechanism's reach short of it), the end that scores toward the opening. */
  ampPose(robot: Robot, gap = 0.06): { x: number; y: number; yaw: number } {
    const m = robot.modelAmp, half = Math.max(robot.footprint.length, robot.footprint.width) / 2;
    return { x: C.ampCenter(robot.alliance).x, y: C.W - half - (m?.standoff ?? 0) - gap, yaw: Math.PI / 2 - (m && !m.turret ? m.yaw ?? 0 : 0) };
  }

  // ─────────────────────────── setup ───────────────────────────

  stage(): void {
    const { pool, robots } = this.ctx;
    this.ref.reset();
    this.bank = { blue: 0, red: 0 };
    this.amplifiedUntil = { blue: -Infinity, red: -Infinity };
    this.coopUsed = { blue: false, red: false };
    this.spotlit = { blue: [false, false, false], red: [false, false, false] };
    this.trapScored = { blue: [false, false, false], red: [false, false, false] };
    this.highNotesLeft = { blue: C.HIGH_NOTES_PER_ALLIANCE, red: C.HIGH_NOTES_PER_ALLIANCE };
    this.forcedEnsemble = { blue: false, red: false };
    this.slides = [];
    this.swallowed.clear();
    this.ampRelease.clear();
    this.ampReady.clear();
    this.ampFeed.clear();
    for (const robot of this.ctx.robots) { robot.ampDeploy = false; robot.ampLoad = robot.modelAmp?.hold ? 0 : undefined; }
    this.left.clear(); this.launches.clear(); this.contacts.clear(); this.pins.reset(); this.prevZ.clear();
    this.g414.blue = this.g414.red = 0;
    this.leaveAssessed = this.stageAssessed = false;
    for (let i = 0; i < pool.count; i++) pool.reserve(i);
    for (const r of robots) r.held.length = 0;
    // [M 6.3.4]: 6 WING + 5 CENTER LINE NOTES on SPIKE MARKS.
    const spots = [...C.wingSpikes('blue'), ...C.wingSpikes('red'), ...C.centerSpikes()];
    spots.forEach((p, i) => pool.placeField(i, p.x, p.y));
    // 45 NOTES per SOURCE AREA + each robot's preload; unused preloads join the SOURCE supply.
    for (const [k, a] of (['blue', 'red'] as const).entries()) {
      const base = C.FIELD_NOTES + k * (C.SOURCE_NOTES_PER_ALLIANCE + C.PRELOADS_PER_ALLIANCE);
      let i = base;
      for (const r of robots.filter((x) => x.alliance === a)) {
        if (r.config.preload > 0 && i < base + C.PRELOADS_PER_ALLIANCE) {
          pool.hold(i, r.id);
          r.held.push(i++);
        }
      }
      for (; i < base + C.SOURCE_NOTES_PER_ALLIANCE + C.PRELOADS_PER_ALLIANCE; i++) pool.reserve(i, `source:${a}`);
      for (let h = 0; h < C.HIGH_NOTES_PER_ALLIANCE; h++) pool.reserve(C.HIGH_NOTE_START + k * C.HIGH_NOTES_PER_ALLIANCE + h, `high:${a}`);
    }
  }

  // ─────────────────────────── robot mechanisms ───────────────────────────

  private readonly ampRelease = new Map<number, number>();
  private readonly ampReady = new Map<number, number>();
  /** 0-1: how far the AMP rollers have driven the NOTE from its holder to their exit. */
  private readonly ampFeed = new Map<number, number>();

  /** Headings that square this robot's AMP exit up to its AMP; `chassis` / `turret` are left out when the driver aims them. */
  ampHold(robot: Robot): { chassis?: number; turret?: number } {
    const amp = C.ampCenter(robot.alliance), p = robot.pose, m = robot.modelAmp, c = robot.config;
    const toward = clamp(Math.atan2(amp.y - p.y, amp.x - p.x) - Math.PI / 2, -AMP_MAX_ANGLE, AMP_MAX_ANGLE) + Math.PI / 2 - (m?.yaw ?? 0);
    const spot = robot.lastCommand.pass && this.ampAssist(robot) ? this.ampPose(robot).yaw : undefined; // it drives in front of the opening too
    // Only a model whose AMP exit rides on the turret aims it with the turret; 254's amplifier stands on the chassis.
    if (c.launcher.turret && (!m || m.turret)) return { chassis: spot, turret: c.aimAssist === 'full' ? (spot === undefined ? toward : Math.PI / 2 - (m?.yaw ?? 0)) : p.yaw };
    const chassis = spot ?? (c.launcher.turret || c.autoAlign ? toward : undefined);
    return c.launcher.turret ? { chassis, turret: p.yaw + (m?.handoffYaw ?? 0) } : { chassis };
  }
  private ampAligned(robot: Robot): boolean {
    if (this.ampAssist(robot)) {
      const at = this.ampOffset(robot);
      if (at.d > AMP_ON_SPOT || Math.abs(at.yaw) > AMP_SQUARE || robot.speed > 0.25) return false;
    }
    const h = this.ampHold(robot), off = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    return (h.chassis === undefined || off(h.chassis - robot.pose.yaw) < AMP_ALIGN) && (h.turret === undefined || off(h.turret - robot.turretYaw) < AMP_ALIGN);
  }

  /** Move the NOTE between the shooter's seat and the AMP holder; the holder waits down there until it has it. */
  private loadAmp(robot: Robot, want: boolean, dt: number): void {
    const m = robot.modelAmp;
    if (!m?.hold) return;
    const load = robot.ampLoad ?? 0;
    if (this.heldNote(robot) === undefined) { robot.ampLoad = want || (load > 0 && !robot.scoringMechanismReady) ? 1 : 0; return; }
    if (!robot.scoringMechanismReady) return;
    const h = robot.config.launcher.turret ? this.ampHold(robot).turret : undefined;
    if (want && load < 1 && h !== undefined && Math.abs(Math.atan2(Math.sin(h - robot.turretYaw), Math.cos(h - robot.turretYaw))) > AMP_ALIGN) return;
    robot.ampLoad = clamp(load + (want ? dt : -dt) / HANDOFF_SECONDS, 0, 1);
  }

  handleMechanisms(robot: Robot, cmd: RobotCommand, dt: number): boolean {
    // An arm that reaches out past the bumpers can't come up with the robot against the wall.
    const cramped = !!robot.modelAmp?.standoff && robot.pose.y > this.ampPose(robot, 0).y + 0.07;
    const ampRequested = robot.enabled && !robot.isClimbing && cmd.pass && !cmd.shoot
      && robot.config.options?.amp !== false && this.nearAmp(robot) && !cramped;
    if (ampRequested) {
      this.ampRelease.set(robot.id, this.now + 0.6);
      this.ampReady.set(robot.id, (this.ampReady.get(robot.id) ?? 0) + dt);
    } else this.ampReady.delete(robot.id);
    robot.ampDeploy = robot.enabled && !robot.isClimbing && !cmd.shoot && robot.config.options?.amp !== false && (ampRequested || this.now < (this.ampRelease.get(robot.id) ?? -Infinity));
    robot.advanceScoringMechanisms(dt);
    this.loadAmp(robot, robot.ampDeploy || (robot.isClimbing && !!robot.modelAmp?.trap), dt);
    const feeding = this.ampFeed.get(robot.id) ?? 0;
    if (cmd.intake && robot.config.intake.enabled && !robot.isClimbing) this.intake(robot);
    if (robot.isClimbing) {
      const m = robot.modelAmp, reached = robot.climbPhase === 'hanging' && robot.scoringMechanismReady;
      // Without a separate holder the NOTE first runs from the shooter to the AMP's exit rollers, when those score the TRAP too.
      if (cmd.shoot && this.trapOpen(robot) && m?.path && !m.hold && (m.trapYaw ?? m.yaw ?? 0) === (m.yaw ?? 0) && feeding < 1) {
        if (reached || feeding > 0) this.ampFeed.set(robot.id, clamp(feeding + dt / (m.feedSeconds ?? AMP_FEED_SECONDS), 0, 1));
      } else if (cmd.shoot) this.scoreTrap(robot);
      else if (feeding > 0) this.ampFeed.set(robot.id, Math.max(0, feeding - dt / AMP_FEED_SECONDS));
      return true;
    }
    const note = this.heldNote(robot);
    if (cmd.pass && !cmd.shoot && note !== undefined && this.atAmp(robot)) {
      if (robot.config.options?.amp === false) this.tell(robot, 'This robot has no AMP mechanism');
      else if (cramped && !this.ampAssist(robot)) this.tell(robot, 'Too close: back off about a foot so the arm fits in front of the AMP');
      else {
        const held = this.ampReady.get(robot.id) ?? 0;
        const go = robot.scoringMechanismReady && robot.fireCooldown <= 0 && (robot.ampLoad ?? 1) >= 1 && held >= 0.12 && (this.ampAligned(robot) || held > (this.ampAssist(robot) ? AMP_ASSIST_PATIENCE : AMP_PATIENCE));
        this.ampFeed.set(robot.id, clamp(feeding + (go || feeding > 0.5 ? dt : -dt) / (robot.modelAmp?.feedSeconds ?? AMP_FEED_SECONDS), 0, 1));
        if (feeding >= 1 || (go && !robot.modelAmp)) this.scoreAmp(robot, note);
      }
      return true;
    }
    if (feeding > 0) this.ampFeed.set(robot.id, Math.max(0, feeding - dt / AMP_FEED_SECONDS));
    return false;
  }

  /** Double-ended under-bumper intakes (1706 Riot, 3005 Surge) take NOTES at both bumper faces through one
   * set of rollers: a mirrored mouth on the side opposite `groundSide`, with the same width/reach/height limits. */
  private oppositeMouth(robot: Robot, p: { x: number; y: number; z: number }, radius: number): boolean {
    const c = robot.config;
    if (!c.options?.dualSideIntake || !c.intake.enabled || c.intake.ground === false || robot.climbPhase !== 'none' || robot.tippedOver) return false;
    const { f, l, h } = robot.toLocal(p);
    const out = -groundSideSign(c) * f - robot.footprint.length / 2;
    return out > -.06 && out < c.intake.reach + radius && Math.abs(l) < c.intake.width / 2 && h < c.intake.maxHeight;
  }

  private intake(robot: Robot): void {
    const { pool } = this.ctx;
    for (let i = 0; i < C.NOTE_COUNT && robot.capacityLeft > 0; i++) {
      if (pool.state[i] !== 'field') continue;
      const launched = this.launches.get(i);
      if (launched?.robotId === robot.id && this.now - launched.t < 0.6) continue;
      const p = pool.position(i);
      // Ground intake: NOTES on the carpet. SOURCE intake: NOTES falling out of the CHUTE in front of the robot.
      const ground = p.y <= 0.2 && (robot.intakeContains(p, C.NOTE_OUTER_RADIUS * 0.6) || this.oppositeMouth(robot, p, C.NOTE_OUTER_RADIUS * 0.6));
      if (ground || robot.stationContains(p, C.NOTE_OUTER_RADIUS * 0.6)) {
        robot.noteCapture(p, pool.bodies[i].rotation());
        pool.hold(i, robot.id);
        robot.held.push(i);
      }
    }
  }

  /** World pose of the NOTE the robot holds: in the shooter, on its way through the AMP mechanism, or at its exit rollers. */
  private notePose(robot: Robot): { p: THREE.Vector3; axis: THREE.Vector3; dir: THREE.Vector3 } | null {
    const seat = this.seats.get(robot.id);
    if (!seat) return null;
    const m = robot.modelAmp, feed = this.ampFeed.get(robot.id) ?? 0, load = m?.hold ? robot.ampLoad ?? 0 : 0;
    const at = (o: THREE.Object3D, local: THREE.Vector3) => {
      const w = robot.nodeWorldMatrix(o);
      return { p: new THREE.Vector3().setFromMatrixPosition(w), axis: local.clone().transformDirection(w), dir: new THREE.Vector3(1, 0, 0).transformDirection(w) };
    };
    const up = new THREE.Vector3(0, 1, 0), pose = at(seat, RING_AXIS);
    const toward = (o: THREE.Object3D, k: number, path?: THREE.Vector3[]) => {
      const to = at(o, up);
      if (pose.axis.dot(to.axis) < 0) to.axis.negate();
      const route = path ? [pose.p.clone(), ...path] : [];
      pose.p = path ? handoffPoint(route, to.p, k) : pose.p.lerp(to.p, k);
      const q = new THREE.Quaternion().slerpQuaternions(new THREE.Quaternion(), new THREE.Quaternion().setFromUnitVectors(pose.axis, to.axis), k);
      pose.axis.applyQuaternion(q);
      if (path) { // between the rollers it lies along the route, not at the average of the two ends
        const run = handoffPoint(route, to.p, k + 0.12).sub(handoffPoint(route, to.p, k - 0.12)), side = new THREE.Vector3(0, 0, 1).transformDirection(robot.nodeWorldMatrix(robot.visual));
        const flat = run.cross(side).normalize();
        if (flat.lengthSq() > 0.5) pose.axis.lerp(flat.multiplyScalar(flat.dot(pose.axis) < 0 ? -1 : 1), clamp(Math.min(k, 1 - k) * 5, 0, 1)).normalize();
      }
      pose.dir = to.dir;
    };
    const path = (p = m!.path) => p?.().map((v) => v.applyMatrix4(robot.nodeWorldMatrix(robot.visual)));
    if (load > 0) toward(m!.hold!, load, path());
    if (feed > 0 && m) { const route = m.hold ? m.out : m.path; toward(m.exit, route ? feed : feed * feed * (2 - feed), route && path(route)); }
    return pose;
  }

  /**
   * Where a NOTE let go now crosses the AMP's face: it leaves along the exit rollers, at the speed the driver tuned for the
   * opening's height, under gravity. `hit` when that is inside the pocket.
   */
  ampFlight(robot: Robot): { p: THREE.Vector3; axis: THREE.Vector3; vel: THREE.Vector3; to: { x: number; z: number }; t: number; hit: boolean } | null {
    const n = this.notePose(robot);
    if (!n) return null;
    const frame = this.ctx.frame, f = frame.toField(n.p), o = frame.toField(n.p.clone().add(n.dir));
    const d = { x: o.x - f.x, y: o.y - f.y, z: o.z - f.z }, amp = C.ampCenter(robot.alliance), gap = Math.max(0, C.W - f.y);
    let best = { v: 2.5, t: 0.2, z: f.z, off: Infinity };
    if (!robot.modelAmp) { // stand-in model without an AMP mechanism (its CAD failed to load): assisted, only the heading counts
      const yaw = robot.config.launcher.turret ? robot.turretYaw : robot.pose.yaw, x = robot.pose.x + Math.tan(Math.PI / 2 - yaw) * (C.W - robot.pose.y);
      const vel = frame.velToWorld(Math.cos(yaw) * 2.5, Math.sin(yaw) * 2.5, 1);
      return { p: n.p, axis: n.axis, vel: new THREE.Vector3(vel.x, vel.y, vel.z), to: { x, z: C.AMP_POCKET_BOTTOM + C.AMP_POCKET_HEIGHT / 2 }, t: 0.2, hit: Math.sin(yaw) > 0.3 && Math.abs(x - amp.x) < AMP_CAPTURE };
    }
    if (d.y > 0.05) for (let v = 1.5; v <= 6; v += 0.25) {
      const t = gap / (v * d.y), z = f.z + v * d.z * t - 4.905 * t * t, off = Math.abs(z - C.AMP_POCKET_BOTTOM - C.AMP_POCKET_HEIGHT / 2) + 0.02 * v; // no faster than it has to be
      if (off < best.off - 1e-4) best = { v, t, z, off };
    }
    const x = f.x + d.x * best.v * best.t;
    const hit = d.y > 0.05 && Math.abs(x - amp.x) < AMP_CAPTURE && best.z > C.AMP_POCKET_BOTTOM + inch(1) && best.z < C.AMP_POCKET_BOTTOM + C.AMP_POCKET_HEIGHT;
    return { p: n.p, axis: n.axis, vel: n.dir.clone().multiplyScalar(best.v), to: { x, z: best.z }, t: best.t, hit };
  }

  /** A robot at its AMP presses G: the NOTE leaves its AMP rollers. In the pocket it goes through the sensor [M 6.5.1]; off it, it is a loose NOTE. */
  scoreAmp(robot: Robot, i: number): void {
    const a = robot.alliance;
    const { pool, score } = this.ctx;
    if (!this.isAuto() && !this.isTeleop()) return;
    const fly = this.ampFlight(robot);
    if (!fly) return;
    robot.held.splice(robot.held.indexOf(i), 1);
    this.ampFeed.delete(robot.id);
    robot.fireCooldown = 0.45;
    robot.ampDeploy = true;
    this.ampRelease.set(robot.id, this.now + 0.6);
    if (!fly.hit) {
      const v = robot.body.linvel();
      pool.placeWorld(i, fly.p, fly.vel.clone().add(new THREE.Vector3(v.x, v.y, v.z)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), fly.axis));
      pool.releaseGhost(i, () => spawnClearance(robot, pool.position(i), pool.colliderRadius, pool.colliderRadius) > 0.02);
      this.launches.set(i, { robotId: robot.id, alliance: a, t: this.now });
      robot.noteLaunch(i);
      this.ctx.toast('AMP missed: line up with the opening', 'info', a, robot);
      return;
    }
    const amp = C.ampCenter(a), side = C.AMP_POCKET_WIDTH / 2 - C.NOTE_OUTER_RADIUS, mid = C.AMP_POCKET_BOTTOM + C.AMP_POCKET_HEIGHT / 2;
    const to = this.ctx.frame.toWorld(clamp(fly.to.x, amp.x - side, amp.x + side), C.W + C.AMP_POCKET_DEPTH / 2, clamp(fly.to.z, mid - inch(3.5), mid + inch(3)));
    this.slides = this.slides.filter((x) => !(x.kind === 'amp' && x.a === a));
    this.slides.push({ kind: 'amp', a, c: 0, t: 0, from: fly.p.toArray(), axis: fly.axis.toArray(), down: 0, vel: fly.vel.toArray(), to: to.toArray(), reach: clamp(1.4 * fly.t + 0.06, 0.16, AMP_REACH_SECONDS) });
    pool.reserve(i, `amp:${a}`);
    const auto = this.isAuto();
    score.add(a, auto ? 'autoAmp' : 'amp', ampPoints(auto), this.now, robot.id);
    score.tally(robot.id, 'scored');
    score.inc(a, 'notes');
    score.inc(a, 'ampNotes');
    // NOTES delivered during AMPLIFICATION earn points but don't count toward the next one [M 6.5.3].
    if (!this.amplified(a)) this.bank[a] = Math.min(2, this.bank[a] + 1);
    this.ctx.toast(`AMP +${ampPoints(auto)}${this.bank[a] >= 2 && !this.amplified(a) ? ' · AMPLIFY ready (B)' : ''}`, 'good', a, robot);
  }

  /** Start the drawn motion of a NOTE leaving the robot for a TRAP, from where the robot holds it now. */
  private slideFromRobot(robot: Robot, kind: 'trap', c: number): void {
    const s = this.notePose(robot);
    if (!s) return;
    this.slides = this.slides.filter((x) => !(x.kind === kind && x.a === robot.alliance && x.c === c));
    this.slides.push({ kind, a: robot.alliance, c, t: 0, from: s.p.toArray(), axis: s.axis.toArray(), down: 0 });
  }

  /** Pose a sliding NOTE's mesh. */
  private poseSlide(s: NoteSlide, mesh: THREE.Mesh): void {
    const from = new THREE.Vector3(...s.from), axis = new THREE.Vector3(...s.axis);
    const qFrom = new THREE.Quaternion().setFromUnitVectors(RING_AXIS, axis);
    if (s.kind === 'amp') {
      // Through the pocket's open front, then it falls behind the front panel.
      const p = C.ampCenter(s.a), z = C.AMP_POCKET_BOTTOM + inch(9.5);
      const mouth = s.to ? new THREE.Vector3(...s.to) : this.ctx.frame.toWorld(p.x, C.W + C.AMP_POCKET_DEPTH / 2, z);
      const out = this.ctx.frame.velToWorld(0, 1, 0);
      if (axis.dot(out) < 0) qFrom.setFromUnitVectors(RING_AXIS, axis.negate());
      const reach = s.reach ?? AMP_REACH_SECONDS, u = clamp(s.t / reach, 0, 1), k = u * u, fall = Math.max(0, s.t - reach);
      // Leaves the way the rollers throw it, and is stopped by the back of the pocket.
      const h = u * (1 - u) * (1 - u);
      mesh.position.lerpVectors(from, mouth, smooth(u)).addScaledVector(new THREE.Vector3(...(s.vel ?? [0, 1, 0])), h * reach);
      mesh.position.y -= 4.905 * fall * fall;
      mesh.quaternion.slerpQuaternions(qFrom, new THREE.Quaternion().setFromUnitVectors(RING_AXIS, out), k);
      return;
    }
    const rest = this.restPose.get(mesh)!;
    const restAxis = RING_AXIS.clone().applyQuaternion(rest.q);
    if (axis.dot(restAxis) < 0) restAxis.negate(); // a ring looks the same from both faces
    const qRest = new THREE.Quaternion().setFromUnitVectors(RING_AXIS, restAxis);
    if (s.kind === 'trap') {
      const k = smooth(clamp(s.t / TRAP_SECONDS, 0, 1));
      mesh.position.lerpVectors(from, rest.p, k);
      mesh.quaternion.slerpQuaternions(qFrom, qRest, k);
    } else {
      // Down the MICROPHONE under gravity, centring on the pipe and levelling off as it lands.
      const k = smooth(clamp(s.t / 0.25, 0, 1));
      mesh.position.lerpVectors(from, rest.p, k);
      mesh.position.y = Math.max(rest.p.y, from.y - s.down * s.t - 4.905 * s.t * s.t);
      mesh.quaternion.slerpQuaternions(qFrom, qRest, k);
    }
  }

  /** This robot could put its NOTE in the TRAP above it now. */
  private trapOpen(robot: Robot): boolean {
    const c = robot.climbSlot;
    return robot.climbPhase === 'hanging' && c !== null && robot.fireCooldown <= 0 && robot.config.climber.maxLevel >= 2 && this.heldNote(robot) !== undefined && !this.trapScored[robot.alliance][c];
  }

  /** Assisted TRAP deposit while ONSTAGE on the chain below it [M 6.5.1]. */
  private scoreTrap(robot: Robot): void {
    const a = robot.alliance;
    const c = robot.climbSlot;
    const note = this.heldNote(robot);
    if (robot.climbPhase !== 'hanging' || c === null || robot.fireCooldown > 0 || !robot.scoringMechanismReady) return;
    if (robot.config.climber.maxLevel < 2) return this.tell(robot, 'No TRAP mechanism on this robot (Climber: Chain + TRAP)');
    if (note === undefined) return this.tell(robot, 'No NOTE to place in the TRAP');
    if (robot.modelAmp?.trap && (robot.ampLoad ?? 1) < 1) return;
    if (this.trapScored[a][c]) return this.tell(robot, 'This TRAP already holds a NOTE (max. 1 per TRAP)');
    this.slideFromRobot(robot, 'trap', c);
    this.ampFeed.delete(robot.id);
    robot.held.splice(robot.held.indexOf(note), 1);
    this.ctx.pool.reserve(note, `trap:${a}:${c}`);
    this.trapScored[a][c] = true;
    this.ctx.score.add(a, 'trap', C.POINTS.trap, this.now, robot.id);
    this.ctx.score.tally(robot.id, 'scored');
    robot.fireCooldown = 0.8;
    this.ctx.toast(`TRAP +${C.POINTS.trap} · ${C.chainLabel(a, c)}`, 'good', a);
  }

  // ─────────────────────────── aiming ───────────────────────────

  /**
   * SPEAKER aim. The opening is the gap between the wall top (78 in) and the hood lip (82⅞ in, 18 in out):
   * a flat NOTE must pass UNDER the lip and OVER the wall top, so the solver gets ceilings along the approach and
   * accepts rising entries (a descending lob hits the hood).
   */
  aimTarget(robot: Robot): AimTarget | null {
    const target = this.speakerTarget(robot);
    // A turret stays on the AMP until the arm has let go of the NOTE and come back in.
    const handing = robot.isClimbing && !!robot.modelAmp?.trap; // on the chain it turns to its TRAP holder
    if (((robot.ampDeploy && !robot.lastCommand.shoot) || handing) && robot.config.launcher.turret) target.hold = { turret: this.ampHold(robot).turret };
    return target;
  }
  private speakerTarget(robot: Robot): AimTarget {
    const a = robot.alliance;
    const p = robot.pose;
    const sp = C.speakerCenter(a);
    // Aim the flight line through the MIDDLE of the 18 in-deep opening so oblique shots clear both hood cheeks.
    const mid = C.SPEAKER_OPENING_DEPTH / 2;
    const perp = Math.max(mid + 0.3, C.fromWall(a, p.x));
    const lateral = p.y - sp.y;
    const cos = (perp - mid) / Math.hypot(perp - mid, lateral);
    const dTarget = inch(7);
    const t = (dTarget - mid) / (perp - mid);
    const tx = C.side(a, dTarget, 0).x, ty = sp.y + lateral * t;
    const half = C.NOTE_THICKNESS / 2;
    const under = C.SPEAKER_OPENING_TOP - half - inch(0.3);
    return {
      point: this.ctx.frame.toWorld(tx, ty, inch(80.2)),
      allowRising: true,
      minEntryAngle: -3 * DEG,
      ceilings: [11, 18, 25].map((d) => ({ distance: inch(d - 7) / cos, height: under })),
    };
  }

  /**
   * Feed/pass (G away from the AMP): lob into our WING in front of the SPEAKER — or, with any bumper in the
   * opponent's WING, into the NEUTRAL ZONE short of our WING line (G414 forbids full-court passes).
   */
  passTarget(robot: Robot): AimTarget | null {
    const a = robot.alliance;
    const p = robot.pose;
    if (robot.config.options?.amp !== false && this.atAmp(robot)) {
      const amp = C.ampCenter(a);
      return { point: this.ctx.frame.toWorld(amp.x, amp.y, C.AMP_POCKET_BOTTOM + C.AMP_POCKET_HEIGHT / 2), hold: this.ampHold(robot) };
    }
    const inOpp = this.inWing(robot, opponent(a));
    const x = inOpp ? C.WING_DEPTH + 1.3 : 2.4;
    const y = inOpp ? clamp(p.y, 1.2, C.W - 1.2) : C.W / 2 + 1.75;
    const t = C.side(a, x, y);
    const target: AimTarget = { point: this.ctx.frame.toWorld(t.x, t.y, C.NOTE_THICKNESS / 2 + 0.01) };
    // Arc over a STAGE that lies between us and the landing spot.
    const clearances: { distance: number; height: number }[] = [];
    for (const s of ALLIANCES) {
      const c = C.stageCenter(s);
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      const u = ((c.x - p.x) * (t.x - p.x) + (c.y - p.y) * (t.y - p.y)) / (d * d);
      const off = Math.abs((c.x - p.x) * (t.y - p.y) - (c.y - p.y) * (t.x - p.x)) / d;
      if (u > 0 && u < 1 && off < C.STAGE_LEG_RADIUS + 0.4) {
        for (const k of [-1, 0, 1]) clearances.push({ distance: d * (1 - u) + k * C.STAGE_LEG_RADIUS, height: C.STAGE_TRUSS_TOP + 0.35 });
      }
    }
    if (clearances.length) target.clearances = clearances.filter((q) => q.distance > 0.2);
    return target;
  }

  onLaunch(robot: Robot, i: number): void {
    const a = robot.alliance;
    this.launches.set(i, { robotId: robot.id, alliance: a, t: this.now });
    this.ctx.score.tally(robot.id, 'shots');
    // A NOTE that heads away from the SPEAKER and into an opponent was launched at it (G406).
    const goal = this.aimTarget(robot);
    this.ref.launched(robot, i, goal?.point ?? null);
    const shot = robot.lastCommand.shoot;
    // G404: in AUTO, a robot completely outside its WING may not send NOTES into it (TECH FOUL).
    if (this.ctx.clock.mode === 'auto' && !this.inWing(robot, a)) this.foul(robot, 'major', 'G404', 'AUTO shot from outside your WING');
    // G414: no full-court shots — any bumper in the opponent's WING while sending a NOTE into our WING.
    if (shot && this.ctx.clock.mode === 'teleop' && this.inWing(robot, opponent(a))) {
      this.foul(robot, this.g414[a]++ === 0 ? 'minor' : 'major', 'G414', 'full-court shot from the opponent WING');
    }
  }

  private foul(robot: Robot, kind: 'minor' | 'major', rule: string, why: string, times = 1): void {
    for (let k = 0; k < times; k++) this.ctx.score.foul({ t: this.now, alliance: robot.alliance, kind, rule, robotId: robot.id });
    const pts = C.FOULS[kind] * times;
    this.ctx.toast(`${rule} ${kind === 'major' ? 'TECH FOUL' : 'FOUL'}${times > 1 ? ` ×${times}` : ''} · ${why} · +${pts} ${opponent(robot.alliance).toUpperCase()}`, 'foul', robot.alliance);
  }

  // ─────────────────────────── human players ───────────────────────────

  /**
   * Human player buttons: 1 (H) = SOURCE human player drops a NOTE down the CHUTE toward your robot,
   * 2 (B) = AMP button (AMPLIFY with 2 banked NOTES), 3 (N) = Coopertition button,
   * 4 (M) = throw a HIGH NOTE at a MICROPHONE (last 20 s only, G430).
   */
  humanPlayerAction(a: Alliance, button = 1): void {
    if (button === 1) this.dropNote(a, true);
    else if (button === 3) this.pressCoop(a, true);
    else if (button === 4) this.throwHighNote(a, true);
    else this.pressAmplify(a, true);
  }

  pressAmplify(a: Alliance, verbose = false): boolean {
    const say = (m: string, k: 'info' | 'good' = 'info') => verbose && this.ctx.toast(m, k, a);
    if (!this.isTeleop()) return say('AMP button works in TELEOP'), false;
    if (this.amplified(a)) return say('SPEAKER already AMPLIFIED'), false;
    if (this.bank[a] < 2) return say(`AMPLIFY needs 2 AMP NOTES (${this.bank[a]}/2)`), false;
    this.bank[a] = 0;
    this.amplifiedUntil[a] = this.now + C.AMPLIFY_SECONDS;
    this.ctx.toast(`${a.toUpperCase()} SPEAKER AMPLIFIED · 10 s · 5 pts per NOTE`, 'good', a);
    return true;
  }

  pressCoop(a: Alliance, verbose = false): boolean {
    const say = (m: string) => verbose && this.ctx.toast(m, 'info', a);
    if (this.coopUsed[a]) return say('Coopertition NOTE already used'), false;
    if (!this.coopWindowOpen()) return say('Coopertition only in the first 45 s of TELEOP'), false;
    if (this.bank[a] < 1) return say('Coopertition needs a NOTE banked in the AMP'), false;
    this.bank[a]--;
    this.coopUsed[a] = true;
    this.ctx.toast(`${a.toUpperCase()} pressed Coopertition${this.coopBonus() ? ' · BONUS earned — MELODY needs 15' : ''}`, 'good', a);
    return true;
  }

  /** Chain whose MICROPHONE a HIGH NOTE should target: most own robots on it, else CENTER STAGE. */
  private spotlightTarget(a: Alliance): number | null {
    const counts = [0, 1, 2].map((c) => this.ctx.robots.filter((r) => r.alliance === a && r.isClimbing && r.climbSlot === c).length);
    const free = [0, 1, 2].filter((c) => !this.spotlit[a][c]);
    if (!free.length) return null;
    return free.sort((x, y) => counts[y] - counts[x] || x - y)[0];
  }

  throwHighNote(a: Alliance, verbose = false): boolean {
    const say = (m: string) => verbose && this.ctx.toast(m, 'info', a);
    if (!this.isEndgame()) return say('HIGH NOTES may only be thrown in the last 20 s (G430)'), false;
    const idx = this.ctx.pool.indices('reserve', `high:${a}`)[0];
    if (idx === undefined) return say('No HIGH NOTES left'), false;
    const c = this.spotlightTarget(a);
    if (c === null) return say('Every MICROPHONE is already SPOTLIT'), false;
    const mic = C.micPoint(a, c);
    // Thrown by the AMP-side HUMAN PLAYER from in front of the COACH LINE, over the ALLIANCE WALL.
    const from = C.side(a, -0.3, C.W - 0.45);
    const flight = 1.25;
    const aim = { x: mic.x + this.ctx.rng.gauss(0, 0.075), y: mic.y + this.ctx.rng.gauss(0, 0.075), z: mic.z + 0.12 };
    const p0 = this.ctx.frame.toWorld(from.x, from.y, 2.1);
    const p1 = this.ctx.frame.toWorld(aim.x, aim.y, aim.z);
    const g = 9.81;
    const v = new THREE.Vector3((p1.x - p0.x) / flight, (p1.y - p0.y + 0.5 * g * flight * flight) / flight, (p1.z - p0.z) / flight);
    this.ctx.pool.placeWorld(idx, p0, v);
    this.prevZ.set(idx, p0.y);
    this.highNotesLeft[a]--;
    this.ctx.toast(`${a.toUpperCase()} HUMAN PLAYER throws a HIGH NOTE at the ${C.chainLabel(a, c)} MICROPHONE`, 'info', a);
    return true;
  }

  /**
   * The automatic human player waits while a NOTE is still in the CHUTE or falling out of it, or while two collectable
   * NOTES already lie in front of the SOURCE. A single NOTE that came to rest against the wall or on a BUMPER (out of an
   * intake's reach) doesn't stop the next drop, which would otherwise leave robots waiting at the SOURCE indefinitely.
   */
  private noteAtSource(a: Alliance): boolean {
    const { pool, frame } = this.ctx;
    const mid = C.sourcePoint(a, 0.5, 0);
    let resting = 0;
    for (const i of pool.indices('field')) {
      const q = frame.toField(pool.position(i));
      if (Math.hypot(q.x - mid.x, q.y - mid.y) >= 1.4) continue;
      if (q.z > C.SOURCE_OPENING_BOTTOM / 3) return true;
      // NOTES jammed into the guardrail corner can't be collected, so they don't hold up the human player.
      if (Math.min(q.x, C.L - q.x, q.y, C.W - q.y) > 0.4) resting++;
    }
    return resting >= 2;
  }

  /** The alliance robot the SOURCE human player feeds: the one nearest the SOURCE (player's robot first). */
  private sourceRobot(a: Alliance, maxDist = Infinity): Robot | undefined {
    const mid = C.sourcePoint(a, 0.5, 0);
    const d = (r: Robot) => Math.hypot(r.pose.x - mid.x, r.pose.y - mid.y);
    return this.ctx.robots.filter((r) => r.alliance === a && !r.isClimbing && d(r) < maxDist).sort((x, y) => d(x) - d(y))[0];
  }

  /**
   * SOURCE human player [M 5.4]: put a NOTE into the top of the 50° CHUTE, on the part of the 75¼ in opening nearest
   * the robot. It slides down and out of the opening; physics decides whether a SOURCE intake catches it or it
   * lands on the carpet. A manual press (`stack`) releases another NOTE even while earlier ones are still in the
   * CHUTE or in front of it, sliding along the opening to a free spot; the automatic human player waits for a clear
   * CHUTE.
   */
  dropNote(a: Alliance, verbose = false, robot = this.sourceRobot(a), stack = verbose): boolean {
    const say = (m: string) => verbose && this.ctx.toast(m, 'info', a);
    if (!this.isTeleop()) return say('SOURCE human players feed NOTES in TELEOP'), false;
    if (!stack && this.noteAtSource(a)) return false;
    const { pool, frame } = this.ctx;
    const idx = pool.indices('reserve', `source:${a}`)[0];
    if (idx === undefined) return say('The SOURCE is empty'), false;
    let t0 = 0.5;
    if (robot) {
      let bestD = Infinity;
      for (let k = 0.05; k <= 0.95; k += 0.025) {
        const q = C.sourcePoint(a, k, 0);
        const dd = Math.hypot(q.x - robot.pose.x, q.y - robot.pose.y);
        if (dd < bestD) { bestD = dd; t0 = k; }
      }
    }
    const span = (C.SOURCE_OPENING_WIDTH / 2 - C.NOTE_OUTER_RADIUS - inch(1)) / C.SOURCE_WALL_LENGTH;
    const spawnAt = (k: number) => C.chutePoint(a, clamp(k, 0.5 - span, 0.5 + span), C.CHUTE_LENGTH - C.NOTE_OUTER_RADIUS + inch(2));
    // Preferred spot first, then alternate sides of it, until one isn't occupied by a NOTE already released.
    const others = pool.indices('field').map((i) => frame.toField(pool.position(i)));
    const clear = (k: number) => {
      const q = spawnAt(k);
      return !others.some((o) => Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z) < C.NOTE_OUTER_RADIUS * 2 + 0.03);
    };
    const step = (C.NOTE_OUTER_RADIUS * 2 + 0.05) / C.SOURCE_WALL_LENGTH;
    let t: number | undefined;
    for (let j = 0; j <= 2 * Math.ceil(span / step) && t === undefined; j++) {
      const k = clamp(t0 + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * step, 0.5 - span, 0.5 + span);
      if (clear(k)) t = k;
    }
    if (t === undefined) return say('The top of the CHUTE is jammed with NOTES'), false;
    const n = C.sideYaw(C.sourceEnd(a), Math.atan2(C.SOURCE_NORMAL.y, C.SOURCE_NORMAL.x));
    const nrm = { x: Math.cos(n) * Math.sin(C.CHUTE_ANGLE), y: Math.sin(n) * Math.sin(C.CHUTE_ANGLE), z: Math.cos(C.CHUTE_ANGLE) };
    const q = spawnAt(t);
    const lift = C.NOTE_THICKNESS / 2 + 0.006;
    const down = 0.4; // released with a small push down the slope
    const dv = { x: Math.cos(n) * Math.cos(C.CHUTE_ANGLE) * down, y: Math.sin(n) * Math.cos(C.CHUTE_ANGLE) * down, z: -Math.sin(C.CHUTE_ANGLE) * down };
    pool.placeWorld(idx, frame.toWorld(q.x + nrm.x * lift, q.y + nrm.y * lift, q.z + nrm.z * lift), frame.velToWorld(dv.x, dv.y, dv.z));
    // Lay the NOTE flat on the CHUTE floor (its axis along the slope normal).
    const axis = frame.velToWorld(nrm.x, nrm.y, nrm.z).normalize();
    const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    pool.bodies[idx].setRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w }, true);
    this.sourceTimer[a] = 1.2;
    return true;
  }

  /** Automatic SOURCE human player: feeds a robot of ours waiting near the SOURCE without a NOTE. */
  private feedSource(a: Alliance, dt: number): void {
    this.sourceTimer[a] -= dt;
    if (this.sourceTimer[a] > 0 || !this.isTeleop() || !this.ctx.humanPlayerIsAuto(a)) return;
    const robot = this.sourceRobot(a, 2.2);
    if (!robot || robot.capacityLeft <= 0) return;
    this.dropNote(a, false, robot);
  }

  /** Automatic AMP human player: Coopertition early, HIGH NOTES in END GAME. AMPLIFY is never automatic: press B. */
  private autoAmpHuman(a: Alliance, dt: number): void {
    // An alliance with no robots on the field (single player) has nothing for its human player to do.
    if (!this.ctx.humanPlayerIsAuto(a) || !this.isTeleop() || !this.ctx.robots.some((r) => r.alliance === a)) return;
    const oppHasRobots = this.ctx.robots.some((r) => r.alliance === opponent(a));
    if (oppHasRobots && !this.coopUsed[a] && this.coopWindowOpen() && this.bank[a] >= 1) this.pressCoop(a);
    this.autoHpTimer[a] -= dt;
    const endgameT = this.teleopElapsed() - (C.TELEOP_SECONDS - C.ENDGAME_SECONDS);
    if (this.isEndgame() && endgameT > 4 && this.autoHpTimer[a] <= 0 && this.highNotesLeft[a] > 0) {
      this.throwHighNote(a);
      this.autoHpTimer[a] = 3.5;
    }
  }

  // ─────────────────────────── STAGE ───────────────────────────

  /** Chain the robot is under (inside its STAGE ZONE, close to the chain line), or null. */
  chainFor(robot: Robot): { chain: number; along: number; dist: number } | null {
    const a = robot.alliance;
    const p = robot.pose;
    let best: { chain: number; along: number; dist: number } | null = null;
    for (let c = 0; c < 3; c++) {
      const g = C.chainGeometry(a, c);
      const dx = p.x - g.mid.x, dy = p.y - g.mid.y;
      const dist = dx * Math.cos(g.normal) + dy * Math.sin(g.normal);
      const along = dx * Math.cos(g.dir) + dy * Math.sin(g.dir);
      if (dist < -0.45 || dist > 0.8 || Math.abs(along) > g.span / 2 - C.STAGE_LEG_SIZE / 2) continue;
      if (!best || Math.abs(dist) < Math.abs(best.dist)) best = { chain: c, along, dist };
    }
    return best;
  }

  /** Heading a robot hangs at on a chain: its TRAP mechanism toward the core (its front when it has none). */
  hangYaw(robot: Robot, chain: number): number {
    const m = robot.modelAmp, side = robot.config.climber.maxLevel < 2 ? 0 : m?.trapYaw ?? (m?.trap && !m.turret ? m.yaw ?? 0 : 0);
    return C.chainGeometry(robot.alliance, chain).normal + Math.PI - side;
  }

  requestClimb(robot: Robot, _level: number): void {
    if (!this.isTeleop()) return this.tell(robot, 'Chains can be climbed in TELEOP');
    const hit = this.chainFor(robot);
    if (!hit) return this.tell(robot, 'Drive under one of your STAGE chains (inside your STAGE ZONE) to climb');
    const a = robot.alliance;
    const g = C.chainGeometry(a, hit.chain);
    const half = robot.footprint.width / 2;
    const room = g.span / 2 - C.STAGE_LEG_SIZE / 2 - half - inch(1);
    if (room < 0) return this.tell(robot, 'Robot too wide to hang between the STAGE legs');
    // Find a free spot along the chain near the robot (other robots on this chain keep their spots).
    const others = this.ctx.robots.filter((r) => r !== robot && r.isClimbing && r.alliance === a && r.climbSlot === hit.chain);
    const alongOf = (r: Robot) => (r.pose.x - g.mid.x) * Math.cos(g.dir) + (r.pose.y - g.mid.y) * Math.sin(g.dir);
    const free = (s: number) => others.every((o) => Math.abs(alongOf(o) - s) >= half + o.footprint.width / 2 + inch(1));
    let along: number | null = null;
    for (let k = 0; k <= 40 && along === null; k++) {
      for (const sgn of [1, -1]) {
        const s = clamp(hit.along + sgn * k * 0.05, -room, room);
        if (free(s)) { along = s; break; }
      }
    }
    if (along === null) return this.tell(robot, 'No room left on this chain');
    const hang = { x: g.mid.x + Math.cos(g.dir) * along + Math.cos(g.normal) * 0.05, y: g.mid.y + Math.sin(g.dir) * along + Math.sin(g.normal) * 0.05 };
    const yaw = this.hangYaw(robot, hit.chain), back = Math.cos(yaw - g.normal) > 0;
    if(Math.hypot(robot.pose.x-hang.x,robot.pose.y-hang.y)>.4 || Math.abs(Math.atan2(Math.sin(robot.pose.yaw-yaw),Math.cos(robot.pose.yaw-yaw)))>Math.PI/6) return this.tell(robot,back ? 'Line up under the CHAIN with your back to the STAGE: this robot scores the TRAP over its back' : 'Line up under the CHAIN and face the STAGE');
    // The end with the TRAP mechanism goes toward the core.
    robot.startClimb({ ...hang, yaw }, 0.3, 1, hit.chain);
  }

  requestDescend(robot: Robot): void {
    robot.startDescend();
  }

  /** ONSTAGE: hanging from a chain, off the carpet [M 6.5.2]. */
  onstageChain(robot: Robot): number | null {
    return robot.climbPhase === 'hanging' && robot.elevation > 0.05 && robot.climbSlot !== null ? robot.climbSlot : null;
  }

  private assessStage(): void {
    if (this.stageAssessed) return;
    this.stageAssessed = true;
    for (const a of ALLIANCES) {
      const robots: StageRobot[] = this.ctx.robots.filter((r) => r.alliance === a).map((r) => ({ chain: this.onstageChain(r), inStageZone: this.inStageZone(r) }));
      const traps = this.trapScored[a].filter(Boolean).length;
      const pts = stagePoints(robots, this.spotlit[a], traps);
      this.creditStage(a, robots);
      this.ctx.score.set(a, 'park', pts.park);
      this.ctx.score.set(a, 'onstage', pts.onstage);
      this.ctx.score.set(a, 'harmony', pts.harmony);
      this.ctx.score.counters[a].onstage = pts.onstageCount;
    }
  }

  /** Credit each robot with its own PARK / ONSTAGE / HARMONY points (mirrors `stagePoints`). */
  private creditStage(a: Alliance, stage: StageRobot[]): void {
    const { score, robots } = this.ctx;
    const mine = robots.filter((r) => r.alliance === a);
    const seen = [0, 0, 0];
    mine.forEach((r, k) => {
      const s = stage[k];
      let park = 0, onstage = 0, harmony = 0;
      if (s.chain !== null) {
        onstage = this.spotlit[a][s.chain] ? C.POINTS.onstageSpotlit : C.POINTS.onstage;
        if (seen[s.chain]++ > 0) harmony = C.POINTS.harmony;
      } else if (s.inStageZone) park = C.POINTS.park;
      score.setCredit(r.id, 'park', park);
      score.setCredit(r.id, 'onstage', onstage);
      score.setCredit(r.id, 'harmony', harmony);
    });
  }

  // ─────────────────────────── period changes / per step ───────────────────────────

  onPeriodChange(change: PeriodChange): void {
    if (change.from?.id === 'auto') this.assessLeave();
    if (!change.to) this.assessStage();
  }

  private assessLeave(): void {
    if (this.leaveAssessed) return;
    this.leaveAssessed = true;
    for (const r of this.ctx.robots) {
      if (!this.left.has(r.id)) continue;
      this.ctx.score.add(r.alliance, 'leave', C.POINTS.leave, this.now, r.id);
      this.ctx.score.inc(r.alliance, 'leave');
    }
  }

  /**
   * A shot NOTE stays edge-on to its flight: as the arc flattens the ring noses over with it (it is a light foam disc, so
   * the air turns it), which is how it slips through the SPEAKER's 5 in gap. [EST: turned at up to FLIGHT_TURN rad/s]
   */
  private flyEdgeOn(): void {
    const { pool } = this.ctx;
    for (const [i, l] of this.launches) {
      if (pool.state[i] !== 'field' || C.isHighNote(i) || this.now - l.t > 1.5) continue;
      const v = pool.velocity(i), speed = Math.hypot(v.x, v.y, v.z);
      if (speed < 4 || pool.position(i).y < 0.35) continue; // landed, or knocked down
      const r = pool.bodies[i].rotation();
      const n = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
      const along = new THREE.Vector3(v.x, v.y, v.z).divideScalar(speed), off = n.dot(along);
      if (Math.abs(off) > 0.6) continue; // tumbling after a hit
      const want = n.clone().addScaledVector(along, -off).normalize(), turn = n.cross(want);
      pool.bodies[i].setAngvel(turn.multiplyScalar(Math.min(FLIGHT_TURN / Math.max(1e-6, turn.length()), 20)), true);
    }
  }

  beforeStep(dt: number): void {
    for (const s of this.slides) s.t += dt;
    if (this.slides.some((s) => s.t >= SLIDE_SECONDS[s.kind])) this.slides = this.slides.filter((s) => s.t < SLIDE_SECONDS[s.kind]);
    this.flyEdgeOn();
    const c = this.ctx.clock;
    if (!c.started || c.finished) return;
    for (const a of ALLIANCES) {
      this.feedSource(a, dt);
      this.autoAmpHuman(a, dt);
    }
  }

  afterStep(dt: number): void {
    // Sensors always run (pieces entering goals are removed even outside a match); points need the match.
    const { pool, frame, score } = this.ctx;
    // LEAVE: BUMPERS completely clear of the ROBOT STARTING ZONE at any point in AUTO.
    if (this.period === 'auto') {
      for (const r of this.ctx.robots) if (!this.left.has(r.id) && !this.overlaps(r, C.startZone(r.alliance))) this.left.add(r.id);
    }
    for (let i = 0; i < pool.count; i++) {
      if (pool.state[i] !== 'field') continue;
      const p = frame.toField(pool.position(i));
      if (C.isHighNote(i)) {
        this.checkSpotlight(i, p);
        if (pool.state[i] !== 'field') continue;
      } else {
        const inside = this.swallowed.get(i);
        if (inside) {
          // Already counted: it carries on into the SPEAKER instead of disappearing at the opening, and can't come back out.
          inside.t += dt;
          const depth = inside.a === 'blue' ? -p.x : p.x - C.L;
          if (depth > SPEAKER_DEPTH || inside.t > SPEAKER_SECONDS) { this.swallowed.delete(i); pool.reserve(i, `speaker:${inside.a}`); continue; }
          const v = pool.velocity(i), into = inside.a === 'blue' ? -1 : 1;
          if (v.x * into < 1.5) pool.bodies[i].setLinvel({ x: 1.5 * into, y: v.y, z: v.z }, true);
          continue;
        }
        // SPEAKER sensor: past the wall plane, inside the opening's width, at hood height.
        for (const a of ALLIANCES) {
          const behind = a === 'blue' ? p.x < -inch(1) : p.x > C.L + inch(1);
          if (!behind || Math.abs(p.y - C.SPEAKER_Y) > C.SPEAKER_OPENING_WIDTH / 2 || p.z < inch(64) || p.z > C.SPEAKER_HOOD_TOP + inch(4)) continue;
          this.swallowed.set(i, { a, t: 0 });
          if (this.speakerCounting()) {
            const auto = this.isAuto();
            const amp = !auto && this.now <= this.amplifiedUntil[a] + 0.25;
            const pts = speakerPoints(auto, amp);
            const shooter = this.launches.get(i);
            const by = shooter?.alliance === a ? shooter.robotId : undefined;
            score.add(a, auto ? 'autoSpeaker' : amp ? 'speakerAmplified' : 'speaker', pts, this.now, by);
            if (by !== undefined) score.tally(by, 'scored');
            score.inc(a, 'notes');
            score.inc(a, 'speakerNotes');
            this.ctx.toast(`${a.toUpperCase()} SPEAKER +${pts}${amp ? ' · AMPLIFIED' : ''}`, 'good', a);
          }
          break;
        }
        if (this.swallowed.has(i)) continue;
      }
      // NOTES that leave the FIELD are not returned to play [M 6.8].
      if (p.x < -0.35 || p.x > C.L + 0.35 || p.y < -0.35 || p.y > C.W + 0.35 || p.z < -0.3) {
        this.ref.ejected(i); // G407
        pool.reserve(i, 'out');
      }
    }
    if (this.ctx.clock.started && this.ctx.clock.mode !== 'disabled') {
      this.ref.update(dt);
      this.checkContacts(dt);
      if (this.isEndgame()) for (const a of ALLIANCES) this.ref.blockAccess(dt, `stage:${opponent(a)}`, a, C.stageCenter(opponent(a)), `blocked ${opponent(a).toUpperCase()}'s STAGE`, { wall: 3.2, want: 4.5, min: 1.2 });
      reportPins(this.pins.updateRobots(dt, this.ctx.robots, this.ctx.physics), this.ctx, this.now);
    }
  }

  /** A HIGH NOTE dropping over a MICROPHONE top (ring around the pipe) SPOTLIGHTS that chain [M 6.5.4]. */
  private checkSpotlight(i: number, p: { x: number; y: number; z: number }): void {
    const prev = this.prevZ.get(i) ?? p.z;
    this.prevZ.set(i, p.z);
    for (const a of ALLIANCES) {
      for (let c = 0; c < 3; c++) {
        const mic = C.micPoint(a, c);
        if (prev < C.MIC_TOP || p.z >= C.MIC_TOP || this.spotlit[a][c]) continue;
        if (Math.hypot(p.x - mic.x, p.y - mic.y) > C.NOTE_INNER_RADIUS - C.MIC_RADIUS) continue;
        const w = this.ctx.pool.position(i), r = this.ctx.pool.bodies[i].rotation();
        const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
        this.slides.push({ kind: 'spot', a, c, t: 0, from: [w.x, w.y, w.z], axis: axis.toArray(), down: Math.max(0, -this.ctx.pool.velocity(i).y) });
        this.ctx.pool.reserve(i, `spot:${a}:${c}`);
        this.spotlit[a][c] = true;
        this.ctx.toast(`${a.toUpperCase()} ${C.chainLabel(a, c)} SPOTLIT · ONSTAGE robots there earn 4`, 'good', a);
        return;
      }
    }
  }

  /** Protected-contact fouls G405, G422, G423, G424 (once per contact episode, robot pair and rule). */
  private checkContacts(dt: number): void {
    const { robots, physics, pool, clock } = this.ctx;
    ageContacts(this.contacts, dt);
    const touching = (r: Robot, o: Robot) => this.ref.touching(r, o); // direct, or through a NOTE both are touching
    const call = (key: string, fire: () => void) => {
      if (newContact(this.contacts, key)) fire();
    };
    const auto = clock.mode === 'auto';
    for (const r of robots) {
      const opp = opponent(r.alliance);
      const crossed = r.corners().every((q) => (r.alliance === 'blue' ? q.x > C.L / 2 : q.x < C.L / 2));
      // G405: in AUTO, past the CENTER LINE — no contact with opponent robots or NOTES staged in their WING.
      if (auto && crossed) {
        for (const i of [0, 1, 2].map((k) => (opp === 'blue' ? k : 3 + k))) {
          if (pool.state[i] !== 'field') continue;
          const spot = C.wingSpikes(opp)[i % 3];
          const q = this.ctx.frame.toField(pool.position(i));
          if (Math.hypot(q.x - spot.x, q.y - spot.y) > 0.08) continue;
          if (bodiesTouching(physics.world, r.body, pool.bodies[i])) call(`G405n:${r.id}:${i}`, () => this.foul(r, 'major', 'G405', 'AUTO contact with a NOTE staged in the opponent WING'));
        }
      }
      for (const o of robots) {
        if (o.alliance === r.alliance || !touching(r, o)) continue;
        if (auto && crossed) call(`G405:${r.id}:${o.id}`, () => this.foul(r, 'major', 'G405', 'AUTO contact past the CENTER LINE'));
        // G422: before the last 20 s, hands off an opponent touching its PODIUM.
        if (!this.isEndgame() && this.touchingPodium(o)) call(`G422:${r.id}:${o.id}`, () => this.foul(r, 'major', 'G422', 'contact with a robot at its PODIUM'));
        // G423: no contact when either robot is in the opponent's SOURCE ZONE or AMP ZONE.
        const zones = [C.sourceZone(opp), C.ampZone(opp)];
        if (zones.some((z) => this.overlaps(r, z) || this.overlaps(o, z))) call(`G423:${r.id}:${o.id}`, () => this.foul(r, 'major', 'G423', 'contact in a protected SOURCE / AMP ZONE'));
        // G424: no contact with an opponent off the carpet, or in their STAGE ZONE in the last 20 s.
        const offCarpet = o.isClimbing && o.elevation > 0.02;
        const stageEnd = this.isEndgame() && (this.inStageZone(r, opp) || this.inStageZone(o, opp));
        if (offCarpet || stageEnd) {
          call(`G424:${r.id}:${o.id}`, () => {
            this.foul(r, 'major', 'G424', 'STAGE protection', 2);
            this.forcedEnsemble[opp] = true;
          });
        }
      }
    }
  }

  private touchingPodium(robot: Robot): boolean {
    const p = C.podium(robot.alliance);
    const s = C.PODIUM_WIDTH / 2 + inch(1.5), d = inch(2);
    const box = [{ x: p.x - d, y: p.y - s }, { x: p.x + d, y: p.y - s }, { x: p.x + d, y: p.y + s }, { x: p.x - d, y: p.y + s }];
    return this.overlaps(robot, box);
  }

  // ─────────────────────────── visuals ───────────────────────────

  updateVisuals(_dt: number, time: number): void {
    const { pool } = this.ctx;
    const glow = (m: THREE.Mesh, on: boolean, strong = 2.4) => ((m.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? strong : 0.05);
    for (const a of ALLIANCES) {
      const amp = this.amplified(a);
      for (const m of this.refs.speakerLights[a]) glow(m, amp);
      const left = Math.ceil(this.amplifyRemaining(a));
      this.refs.subwooferBars[a].forEach((m, k) => glow(m, amp && k < left));
      const L = this.refs.ampLights[a];
      glow(L.bottom, this.bank[a] >= 1 || amp);
      glow(L.top, amp ? Math.sin(time * Math.PI * 4) > 0 : this.bank[a] >= 2);
      const windowOpen = this.isAuto() || this.coopWindowOpen();
      const coopOn = windowOpen ? (this.coopUsed[a] ? true : Math.sin(time * Math.PI * 2) > 0) : this.coopBonus();
      glow(L.coop, coopOn, 2);
      this.refs.highNotes[a].forEach((m, k) => (m.visible = k < this.highNotesLeft[a]));
      this.refs.spotlights[a].forEach((m, c) => (m.visible = this.spotlit[a][c]));
      this.refs.trapNotes[a].forEach((m, c) => (m.visible = this.trapScored[a][c]));
      for (const m of [...this.refs.spotlights[a], ...this.refs.trapNotes[a]]) { const rest = this.restPose.get(m)!; m.position.copy(rest.p); m.quaternion.copy(rest.q); }
      this.refs.ampNotes[a].visible = false;
    }
    for (const s of this.slides) {
      const mesh = s.kind === 'amp' ? this.refs.ampNotes[s.a] : (s.kind === 'trap' ? this.refs.trapNotes : this.refs.spotlights)[s.a][s.c];
      mesh.visible = true;
      this.poseSlide(s, mesh);
    }
    for (const r of this.ctx.robots) {
      const note = this.notes.get(r.id)!, m = note.mesh;
      note.place(r.held.some((i) => i < 0 || (!C.isHighNote(i) && pool.state[i] === 'held')));
      if (r.piecesInTransit > 0) { /* still riding in */ } else if (m.visible && ((this.ampFeed.get(r.id) ?? 0) > 0 || (r.modelAmp?.hold && (r.ampLoad ?? 0) > 0))) {
        const n = this.notePose(r)!, inv = r.nodeWorldMatrix(m.parent!).invert();
        m.position.copy(n.p).applyMatrix4(inv);
        const axis = RING_AXIS.clone().applyQuaternion(m.quaternion), want = n.axis.transformDirection(inv);
        if (axis.dot(want) < 0) want.negate();
        m.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(axis, want));
      } else if (m.visible && r.feedStroke > 0) this.poseFeed(r, m, r.feedStroke);
      note.settle();
    }
  }

  /** Shooting: the feed rollers slide the NOTE from its seat into the shooter wheels, turning into the plane of the shot. */
  private poseFeed(robot: Robot, mesh: THREE.Mesh, stroke: number): void {
    const parent = mesh.parent!, inv = new THREE.Matrix4();
    robot.visual.updateMatrixWorld(true);
    inv.copy(parent.matrixWorld).invert().multiply(robot.visual.matrixWorld); // robot frame → the tool's frame
    const to = new THREE.Vector3(), normal = new THREE.Vector3();
    robot.shotPose(to, normal);
    to.applyMatrix4(inv); normal.transformDirection(inv);
    const axis = RING_AXIS.clone().applyQuaternion(mesh.quaternion);
    if (axis.dot(normal) < 0) normal.negate();
    const k = stroke * stroke * (2 - stroke); // from rest, still moving when the wheels take it
    mesh.position.lerp(to, k);
    mesh.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(axis, normal).multiply(mesh.quaternion), k);
  }

  results(): MatchResults {
    return crescendoResults(this.ctx.score, this.coopBonus(), this.forcedEnsemble);
  }

  netState(): CrescendoNetState {
    return {
      bank: { ...this.bank },
      amp: { ...this.amplifiedUntil },
      coop: { ...this.coopUsed },
      spot: { blue: [...this.spotlit.blue], red: [...this.spotlit.red] },
      trap: { blue: [...this.trapScored.blue], red: [...this.trapScored.red] },
      high: { ...this.highNotesLeft },
      slides: this.slides.map((s) => ({ ...s, from: [...s.from], axis: [...s.axis] })),
      feed: this.ctx.robots.flatMap((r) => { const load = r.ampLoad ?? 0, feed = this.ampFeed.get(r.id) ?? 0; return load > 0 || feed > 0 ? [[r.id, +load.toFixed(3), +feed.toFixed(3)] as [number, number, number]] : []; }),
      ens: { ...this.forcedEnsemble },
    };
  }

  applyNetState(state: unknown): void {
    const s = state as CrescendoNetState;
    this.bank = { ...s.bank };
    // JSON turns -Infinity into null.
    this.amplifiedUntil = { blue: s.amp.blue ?? -Infinity, red: s.amp.red ?? -Infinity };
    this.coopUsed = { ...s.coop };
    this.spotlit = { blue: [...s.spot.blue], red: [...s.spot.red] };
    this.trapScored = { blue: [...s.trap.blue], red: [...s.trap.red] };
    this.highNotesLeft = { ...s.high };
    this.slides = (s.slides ?? []).map((x) => ({ ...x }));
    const feed = new Map((s.feed ?? []).map((f) => [f[0], f]));
    for (const r of this.ctx.robots) {
      const f = feed.get(r.id);
      if (r.modelAmp?.hold) r.ampLoad = f?.[1] ?? 0;
      if (f?.[2]) this.ampFeed.set(r.id, f[2]); else this.ampFeed.delete(r.id);
    }
    this.forcedEnsemble = { ...s.ens };
  }
}
