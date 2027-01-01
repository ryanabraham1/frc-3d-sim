import type { FieldPoint, FieldPose } from '../coords';
import type { AutoPilot, SeasonContext } from '../core/season';
import { IDLE_COMMAND, type Robot, type RobotCommand } from '../robot/robot';
import { clamp, wrapAngle } from '../units';
import { NEED, passRadius, type SpaceClaim } from './space';
import { arrive, avoid, bumpersTouch, dist, dodge, turnToward, type Circle } from './steering';
import { RETARGET_S, TeamBrain } from './team';

/** How far ahead along a moving driver's line teammates keep clear (m). */
const DRIVER_LOOKAHEAD_M = 4;
/** Room (m beyond bumper contact) teammates try to leave round the driver, so a sudden swerve doesn't hit them. */
const DRIVER_SPACE_M = 1.1;

/**
 * Where a human driver is going: their stick as well as their wheels. A driver pulling away from a stop, or pushing
 * against something, is already heading somewhere; reading only the chassis speed treated them as parked until they
 * were on top of us. While the stick asks for more than the robot is doing, predict along the stick at a pace the
 * robot reaches within a moment.
 */
export function driverMotion(o: Robot): { vx: number; vy: number; speed: number } {
  const v = o.fieldVelocity, c = o.lastCommand, speed = Math.hypot(v.vx, v.vy), want = Math.hypot(c.vx, c.vy);
  if (want < 0.5 || want <= speed + 0.3) return { vx: v.vx, vy: v.vy, speed };
  const pace = Math.min(want, Math.max(speed, 1.5));
  return { vx: c.vx / want * pace, vy: c.vy / want * pace, speed: pace };
}

export interface BotStrategy {
  /** False = never step aside for a partner that needs the room (see docs/AI-STRATEGY.md for where that cost points). */
  makesRoom?: boolean;
  /** Give the human driver a wider, predicted path through traffic. Opt in per season. */
  yieldToDriver?: boolean;
  score(): RobotCommand;
  supply(): FieldPose;
  accepts(index: number, point: FieldPoint): boolean;
  /** Adjust travel cost to favor useful resources over merely nearby pieces. */
  pieceCost?(point: FieldPoint): number;
  /** Pose to collect a piece from when a straight approach can't reach it (e.g. against a wall). */
  collectPose?(point: FieldPoint): FieldPose | null;
  route?(goal: FieldPoint): FieldPoint;
  batch?: number;
  wantsScore?(): boolean | undefined;
  endgame?(): RobotCommand | null;
  tactics?(dt: number): RobotCommand | null;
  /** Touching this opponent now would draw a foul (it or we are in a protected zone): keep well clear. */
  cautious?(opponent: Robot): boolean;
  /** In a single-file lane (a BUMP, a TRENCH): brake for a robot ahead, there is no room to swerve round it. */
  confined?(): boolean;
  /** The bot keeps getting stuck where it is going: forget the current goal. */
  onStuck?(): void;
  /**
   * `by` (an opponent or a human driver) has held the bot up on the way to `goal` for half a second (parked on the spot, or defending it). The bot is
   * already looking for a way round; pick somewhere else to go if there is a choice.
   */
  onBlocked?(by: Robot, goal: FieldPoint): void;
  /**
   * Way out for a stalled robot where the generic escape (back off, sideways, spinning) can't work, e.g. beached on a
   * ramp. `attempt` counts tries; `want` is the velocity the bot was commanding. Null = use the generic escape.
   */
  unstick?(attempt: number, want: { x: number; y: number }): { vx: number; vy: number; omega: number } | null;
  /** True = let go of a climb made earlier (an AUTO climb) and get back to work. */
  release?(): boolean;
  /** Extra command fields while hanging / climbing (e.g. 2024: place the held NOTE in the TRAP). */
  climbing?(): Partial<RobotCommand> | null;
}

/** Repeated physical collect/score cycles. No pieces or points are created by the AI. */
export class CycleBot implements AutoPilot {
  private static readonly claims = new WeakMap<SeasonContext, Map<number, { robot: number; until: number }>>();
  private readonly blockedTargets = new Map<number, number>();
  private scoring: boolean;
  private target = -1;
  private retarget = 0;
  /** Seconds spent right next to the current target piece without collecting it. */
  private lingering = 0;
  private stalled = 0;
  private distanceToGoal = 0;
  private previous: FieldPoint;
  /** What the bot is doing right now, for tests and match traces. */
  note = '';
  /** How much this bot needs the exact spot it is driving to (NEED) and its name on the radio. Set by the season every tick. */
  need: number = NEED.normal;
  needs = '';
  /**
   * The season planned this drive round every robot standing still (`PathGrid`), so don't keep the usual distance from
   * them: next to a parked partner that held a climber off its own CAGE for good. Set by the season every tick.
   */
  planned = false;
  /** Shared alliance brain: roles, plan blackboard, rescues and radio. */
  readonly team: TeamBrain;

  constructor(readonly ctx: SeasonContext, readonly robot: Robot, private readonly strategy: BotStrategy) {
    this.scoring = robot.held.length > 0;
    if (!CycleBot.claims.has(ctx)) CycleBot.claims.set(ctx, new Map());
    this.previous = robot.pose;
    this.team = TeamBrain.for(ctx, robot.alliance);
  }

  /** This robot's current alliance role (season role id). */
  get role(): string {
    return this.team.role(this.robot);
  }

  update(dt: number): RobotCommand {
    const r = this.robot;
    this.team.tick();
    // Set by driveTo: a bot that plants itself this tick (shooting stance, waiting) is not stalled against anything.
    // Left over from the last drive they made a planted shooter "escape" mid-volley.
    this.intent = 0;
    this.distanceToGoal = 0;
    this.need = NEED.normal;
    this.needs = '';
    this.planned = false;
    if (r.isClimbing) return { ...IDLE_COMMAND, descend: !!this.strategy.release?.(), ...(this.strategy.climbing?.() ?? {}) };
    if (r.tippedOver) return { ...IDLE_COMMAND };
    const rescue = this.rescue();
    if (rescue) { this.note = 'rescue'; return this.antiPin(rescue, dt); }
    this.note = '';
    const endgame = this.strategy.endgame?.();
    if (endgame) return this.recover(endgame, dt);
    const tactic = this.strategy.tactics?.(dt);
    if (tactic) return this.recover(tactic, dt);
    this.retarget -= dt;
    if (!r.held.length) this.scoring = false;
    if (r.held.length >= Math.min(this.strategy.batch ?? 1, r.config.hopperCapacity)) this.scoring = true;
    const wantsScore = this.strategy.wantsScore?.();
    if (wantsScore !== undefined) this.scoring = wantsScore;
    if (this.scoring) { this.releaseTarget(); return this.recover(this.strategy.score(), dt); }
    const piece = this.pickPiece();
    if (!piece && r.held.length && wantsScore !== false) { this.scoring = true; this.releaseTarget(); return this.recover(this.strategy.score(), dt); }
    // A piece wedged against a wall or resting on a bumper can sit just outside the intake: give up on it
    // rather than parking beside it for the rest of the match.
    if (piece && dist(r.pose, piece) < Math.hypot(r.footprint.length, r.footprint.width) / 2 + 0.3) this.lingering += dt;
    else this.lingering = 0;
    if (piece && this.lingering > 2.5) {
      this.blockedTargets.set(this.target, this.ctx.clock.elapsed + 8);
      this.releaseTarget();
      this.lingering = 0;
      this.retarget = 0;
    }
    let cmd: RobotCommand;
    const approach = piece && this.strategy.collectPose?.(piece);
    if (approach) cmd = this.driveTo(approach, approach.yaw);
    else if (piece) {
      // Drive through the piece at speed instead of braking on top of each one: the intake reaches past the bumper.
      const travel = dist(r.pose, piece);
      const yaw = travel > 0.4 ? Math.atan2(piece.y - r.pose.y, piece.x - r.pose.x) + r.intakeYawOffset : r.pose.yaw;
      const off = this.besideIntake(piece);
      // A piece beside or behind the intake (or half under the bumper) can't be taken by sitting on it: back away from it
      // while swinging the intake round, then drive in.
      if (off) cmd = this.driveTo(off, Math.atan2(piece.y - r.pose.y, piece.x - r.pose.x) + r.intakeYawOffset);
      else cmd = this.driveTo(piece, yaw, undefined, 0.3);
    } else {
      const supply = this.strategy.supply();
      cmd = this.driveTo(supply, supply.yaw);
    }
    cmd.intake = true;
    return this.recover(cmd, dt);
  }

  /** Where to back off to when `piece` is right at the robot but not in front of its intake; null = just drive at it. */
  private besideIntake(piece: FieldPoint): FieldPoint | null {
    const r = this.robot, p = r.pose, half = Math.max(r.footprint.length, r.footprint.width) / 2;
    const d = dist(p, piece), bearing = Math.atan2(piece.y - p.y, piece.x - p.x);
    const clear = Math.hypot(r.footprint.length, r.footprint.width) / 2 + 0.15;
    if (d > clear || d >= half * 0.8 && Math.abs(wrapAngle(bearing - (p.yaw - r.intakeYawOffset))) < 0.45) return null;
    const { length, width } = this.ctx.frame, room = half + 0.05;
    // Away from the piece, or along the wall when there is no room straight back.
    let best: FieldPoint | null = null, score = -Infinity;
    for (let k = 0; k < 8; k++) {
      const a = bearing + Math.PI + k * Math.PI / 4;
      const q = { x: clamp(piece.x + Math.cos(a) * (clear + 0.25), room, length - room), y: clamp(piece.y + Math.sin(a) * (clear + 0.25), room, width - room) };
      const s = Math.min(dist(q, piece), clear + 0.2) * 3 - dist(p, q);
      if (s > score) { score = s; best = q; }
    }
    return best;
  }

  /** Push a stuck teammate free (or shove the robot pinning it) when the alliance brain sends this robot. */
  private rescue(): RobotCommand | null {
    const job = this.team.rescueFor(this.robot);
    if (!job) return null;
    const r = this.robot, p = r.pose, t = job.push.pose;
    const size = (o: Robot) => Math.max(o.footprint.length, o.footprint.width) / 2;
    const reach = size(r) + size(job.push);
    const behind = { x: t.x - job.dir.x * (reach + 0.3), y: t.y - job.dir.y * (reach + 0.3) };
    const along = (p.x - t.x) * job.dir.x + (p.y - t.y) * job.dir.y;
    const lateral = Math.abs(-(p.x - t.x) * job.dir.y + (p.y - t.y) * job.dir.x);
    const yaw = Math.atan2(job.dir.y, job.dir.x);
    if (along > -reach + 0.1 || lateral > 0.35) {
      const cmd = this.driveTo(behind, yaw, job.push);
      this.distanceToGoal = 0; // routing around robots near the target isn't a stall
      return cmd;
    }
    this.team.pushing(r);
    const speed = Math.min(2, r.config.maxSpeed * 0.5);
    return { ...IDLE_COMMAND, vx: job.dir.x * speed, vy: job.dir.y * speed,
      omega: turnToward(p.yaw, yaw, r.config.maxOmega) };
  }

  /** A robot standing still that the season's planned way already clears: a neighbour, not something to keep our distance from. */
  private cleared(o: Robot): boolean {
    return this.planned && (o.controller === 'player' ? driverMotion(o).speed : o.speed) < 0.4;
  }

  private oppContact = 0;
  private backoff: { until: number; x: number; y: number } | null = null;

  /**
   * Pin avoidance: an opponent held against something for a 5-count is a foul in every season. A bot that has been
   * pressed against an opponent without moving for 1.5 s backs straight off for a moment, then re-plans.
   */
  private antiPin(cmd: RobotCommand, dt: number): RobotCommand {
    const r = this.robot, now = this.ctx.clock.elapsed;
    if (this.backoff && now < this.backoff.until) {
      this.note += ' backoff';
      return { ...cmd, vx: this.backoff.x * r.config.maxSpeed * 0.5, vy: this.backoff.y * r.config.maxSpeed * 0.5, shoot: cmd.shoot, intake: cmd.intake, climb: null };
    }
    const size = (o: Robot) => Math.hypot(o.footprint.length, o.footprint.width) / 2;
    const opp = this.ctx.robots.find((o) => o.alliance !== r.alliance && dist(o.pose, r.pose) < size(o) + size(r) - 0.05);
    if (opp && r.speed < 0.35 && opp.speed < 0.35 && Math.hypot(cmd.vx, cmd.vy) > 0.3) this.oppContact += dt;
    else this.oppContact = Math.max(0, this.oppContact - dt * 2);
    if (opp && this.oppContact > 1.5) {
      const dx = r.pose.x - opp.pose.x, dy = r.pose.y - opp.pose.y, d = Math.hypot(dx, dy) || 1;
      this.backoff = { until: now + 1.2, x: dx / d, y: dy / d };
      this.oppContact = 0;
      if (this.target >= 0) this.blockedTargets.set(this.target, now + 8);
      this.releaseTarget();
      this.retarget = 0;
    }
    return cmd;
  }

  private escape: { until: number; x: number; y: number; spin: number } | null = null;
  /** Speed the last driveTo wanted toward its waypoint before avoidance (0 when not driving to anything). */
  private intent = 0;
  private escapes = 0;

  /**
   * Get out of the human driver's way. A teammate parked at a stance, staged at the line or sweeping FUEL steps aside
   * when the driver is about to come through, instead of waiting for bumper contact: slide off the driver's predicted
   * path (the side we're already on) and stop pushing toward them.
   */
  private clearDriverLane(cmd: RobotCommand): RobotCommand {
    if (!this.strategy.yieldToDriver) return cmd;
    const r = this.robot, p = r.pose;
    for (const other of this.ctx.robots) {
      if (other === r || other.controller !== 'player' || other.alliance !== r.alliance || other.isClimbing || this.cleared(other)) continue;
      const q = other.pose, v = driverMotion(other), speed = v.speed;
      const bumpers = (Math.hypot(other.footprint.width, other.footprint.length) + Math.hypot(r.footprint.width, r.footprint.length)) / 2;
      // A driver sitting still only needs room to turn; one on the move gets a wider lane ahead.
      const clearance = bumpers + (speed > 0.4 ? 0.5 : 0.15);
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy);
      // A driver standing still is an obstacle like any other: driveTo already routes and repels around it. Only make
      // room once we are actually beside them. Predicting our own approach at full speed instead read a teammate 4 m
      // away driving toward a BUMP the driver waits behind as an imminent crash, cancelled its whole approach and pushed
      // it back: it shuttled in the neutral zone for the rest of the match.
      if (speed <= 0.4 && d >= clearance) continue;
      const vx = cmd.vx - v.vx, vy = cmd.vy - v.vy, relativeSpeedSq = vx * vx + vy * vy;
      const closing = dx * vx + dy * vy;
      if (closing >= 0 && d > bumpers) continue;
      // Predict both robots. A teammate already driving clear can keep going, and a crossing teammate yields early.
      const t = relativeSpeedSq > 0.04 ? clamp(-closing / relativeSpeedSq, 0, 1.2) : 0;
      const miss = Math.hypot(dx + vx * t, dy + vy * t);
      if (miss >= clearance) continue;
      const lateral = dx * -v.vy + dy * v.vx;
      const side = lateral >= 0 ? 1 : -1;
      const nx = speed > 0.4 ? -v.vy / speed * side : dx / (d || 1);
      const ny = speed > 0.4 ? v.vx / speed * side : dy / (d || 1);
      const urgency = (1 - miss / clearance) * (1 - t * 0.5);
      const push = r.config.maxSpeed * 0.75 * urgency;
      const towardLane = Math.min(0, cmd.vx * nx + cmd.vy * ny);
      const half = Math.max(r.footprint.width, r.footprint.length) / 2 + 0.04;
      const roomX = nx >= 0 ? this.ctx.frame.length - p.x : p.x;
      const roomY = ny >= 0 ? this.ctx.frame.width - p.y : p.y;
      const maxX = Math.abs(nx) > 0.01 ? (roomX - half) * 4 / Math.abs(nx) : Infinity;
      const maxY = Math.abs(ny) > 0.01 ? (roomY - half) * 4 / Math.abs(ny) : Infinity;
      const sidestep = Math.max(0, Math.min(push, maxX, maxY));
      cmd = { ...cmd, vx: cmd.vx + nx * (sidestep - towardLane), vy: cmd.vy + ny * (sidestep - towardLane) };
      const s = Math.hypot(cmd.vx, cmd.vy), limit = r.config.maxSpeed;
      if (s > limit) cmd = { ...cmd, vx: cmd.vx * limit / s, vy: cmd.vy * limit / s };
    }
    return cmd;
  }

  /** Drive to a pose for a scripted routine (AUTO), no faster than `speed`, with the same manners: round partners, out of their way, out of a stall. */
  go(goal: FieldPoint, yaw: number, speed: number, dt: number, need: number = NEED.normal, slowRadius?: number): RobotCommand {
    this.team.tick();
    this.note = this.needs = '';
    this.need = need;
    const cmd = this.driveTo(goal, yaw, undefined, slowRadius), v = Math.hypot(cmd.vx, cmd.vy);
    if (v > speed) { cmd.vx *= speed / v; cmd.vy *= speed / v; }
    return this.recover(cmd, dt);
  }

  /** The teammate we are letting through, which side of its lane we move to (+1 left), and for how long so far. */
  private yielding: { to: number; side: number; since: number; until: number } | null = null;

  /**
   * Get out of the way of a teammate that goes first (team.space): off its lane to the side with room, and stay off it
   * until it is through. A robot firing finishes its shot: it will have gone a moment later.
   */
  private makeRoom(cmd: RobotCommand): RobotCommand {
    const r = this.robot, p = r.pose, now = this.ctx.clock.elapsed;
    if (this.strategy.makesRoom === false || cmd.shoot || cmd.pass || r.midShot || this.strategy.confined?.()) return cmd;
    for (const o of this.ctx.robots) {
      if (o === r || o.alliance !== r.alliance || o.isClimbing || o.tippedOver) continue;
      // A human says nothing on the radio: where their stick points is where they are going (clearDriverLane where a season uses it).
      const human = o.controller === 'player';
      if (human) {
        const m = driverMotion(o);
        if (this.strategy.yieldToDriver || m.speed < 0.5) continue;
        const to = { x: o.pose.x + m.vx * 0.9, y: o.pose.y + m.vy * 0.9 };
        this.team.space.claim(o, to, to, NEED.driver, '', now);
      }
      const c: SpaceClaim | null = this.team.space.of(o, now);
      if (!c) continue;
      const q = o.pose, dx = p.x - q.x, dy = p.y - q.y, room = passRadius(r) + passRadius(o) + 0.1;
      const reach = room + 0.5 + o.speed * 0.6;
      if (dx * dx + dy * dy > reach * reach) continue;
      const len = Math.hypot(c.via.x - q.x, c.via.y - q.y);
      // It has arrived: it is an obstacle like any other.
      if (len < 0.3) continue;
      // Two robots on the move pass each other (dodge). Room is for when one of them is standing in the way or held up.
      if (!human && r.speed > 0.8 && o.speed > 0.8) continue;
      const own = this.team.space.of(r, now), need = own?.need ?? NEED.flexible;
      if (!human) {
        // Its spot matters no more than ours: only step aside if we are parked and it is held up.
        if (c.need < need + 0.5 && (r.speed > 0.3 || o.speed > 0.8)) continue;
        // At our own spot and busy there (loading, placing): finish, unless theirs matters more.
        if (own && need >= NEED.normal && own.left < 0.7 && c.need < need + 1) continue;
      }
      const ux = (c.via.x - q.x) / len, uy = (c.via.y - q.y) / len;
      const along = dx * ux + dy * uy, off = ux * dy - uy * dx;
      // Beside or behind it, past where it is going, or clear of its lane and staying so.
      if (along < 0.15 || along > len + room || Math.abs(off) > room + 0.2 || !this.team.space.first(o, r, now)) continue;
      const mine = this.yielding?.to === o.id && now < this.yielding.until ? this.yielding : null;
      let side = mine?.side ?? 0;
      if (!side) {
        // The side we are on, or the one our own goal is on when we are dead ahead; the other if a wall leaves no room there.
        side = Math.abs(off) > 0.2 || !own ? (off >= 0 ? 1 : -1) : ux * (own.goal.y - q.y) - uy * (own.goal.x - q.x) >= 0 ? 1 : -1;
        const fits = (s: number) => { const spot = { x: q.x + ux * along - uy * s * room, y: q.y + uy * along + ux * s * room }; return dist(spot, this.onField(spot)) < 0.05; };
        if (!fits(side) && fits(-side)) side = -side;
      }
      const nx = -uy * side, ny = ux * side, gap = room - off * side;
      let out = cmd.vx * nx + cmd.vy * ny, on = cmd.vx * ux + cmd.vy * uy;
      if (gap > 0) { out = Math.max(out, r.config.maxSpeed * 0.7 * clamp(gap / 0.45, 0.25, 1)); this.callForRoom(o, c, side); }
      else out = Math.max(out, 0);
      // Never head back at it; moving on ahead of it is fine.
      if (gap > 0) on = Math.max(on, 0);
      this.yielding = { to: o.id, side, since: mine?.since ?? now, until: now + 0.4 };
      this.note += ' yield';
      // Waiting for it to pass is not a stall, unless we can't get out of its way either.
      if (now - this.yielding.since < 2) { this.distanceToGoal = 0; this.intent = 0; }
      return { ...cmd, vx: nx * out + ux * on, vy: ny * out + uy * on };
    }
    return cmd;
  }

  /** The radio call behind a real yield: who needs the room, and who is giving it. */
  private callForRoom(o: Robot, c: SpaceClaim, side: number): void {
    if (!c.what || c.need <= this.need || o.speed > 1.5) return;
    const way = side > 0 ? 'left' : 'right', me = this.team.label(this.robot);
    if (this.team.say(o, `Need ${c.what}, ${me} slide ${way}`, `room:${o.id}`, 12)) this.team.say(this.robot, 'Copy, moving', `copy:${this.robot.id}`, 12);
  }

  private recover(cmd: RobotCommand, dt: number): RobotCommand {
    cmd = this.clearDriverLane(this.makeRoom(this.antiPin(cmd, dt)));
    const r = this.robot, now = this.ctx.clock.elapsed;
    if (this.escape && now < this.escape.until) {
      this.note += ' escape';
      this.previous = r.pose;
      return this.clearDriverLane({ ...cmd, vx: this.escape.x, vy: this.escape.y, omega: this.escape.spin });
    }
    // Stalled against a wall, a robot, a pile of pieces or beached on a field edge: try a different way out each time
    // (back off, either side, diagonally) with a twist of the chassis, which un-beaches a robot hung up on an edge.
    const moving = dist(r.pose, this.previous) > 0.003;
    // Count what the bot WANTS to do, not only what it commands: forces that cancel out are a stall too.
    if (!moving && this.distanceToGoal > 0.2 && Math.max(Math.hypot(cmd.vx, cmd.vy), this.intent) > 0.2) this.stalled += dt;
    else this.stalled = Math.max(0, this.stalled - dt * 2);
    if (moving && dist(r.pose, this.previous) > 0.01) this.escapes = Math.max(0, this.escapes - dt * 0.2);
    this.previous = r.pose;
    if (this.stalled > 1.1) {
      const want = Math.hypot(cmd.vx, cmd.vy) > 0.1 ? Math.atan2(cmd.vy, cmd.vx) : r.pose.yaw;
      const turns = [Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI * 0.75, -Math.PI * 0.75];
      // Never break free by driving into a human driver: a blind back-off or sidestep rammed them. Skip the ways out that
      // head at them while they are close.
      const human = this.ctx.robots.find((o) => o !== r && o.controller === 'player' && dist(o.pose, r.pose) < 2.5);
      const intoHuman = (a: number) => !!human && Math.cos(a) * (human.pose.x - r.pose.x) + Math.sin(a) * (human.pose.y - r.pose.y) > 0.2 * dist(human.pose, r.pose);
      let pick = Math.floor(this.escapes);
      for (let k = 0; k < turns.length && intoHuman(want + turns[pick % 5]); k++) pick++;
      const turn = turns[pick % 5];
      const speed = r.config.maxSpeed * 0.7;
      const custom = this.strategy.unstick?.(Math.floor(this.escapes), { x: cmd.vx, y: cmd.vy });
      this.escape = custom ? { until: now + 0.8, x: custom.vx, y: custom.vy, spin: custom.omega }
        : { until: now + 0.8, x: Math.cos(want + turn) * speed, y: Math.sin(want + turn) * speed, spin: (this.escapes % 2 ? 1 : -1) * r.config.maxOmega * 0.4 };
      this.escapes++;
      this.stalled = 0;
      if (this.escapes >= 2) {
        if (this.target >= 0) this.blockedTargets.set(this.target, now + 8);
        this.releaseTarget();
        this.retarget = 0;
        this.strategy.onStuck?.();
      }
      return this.clearDriverLane({ ...cmd, vx: this.escape.x, vy: this.escape.y, omega: this.escape.spin });
    }
    return cmd;
  }

  /**
   * Defense: get between `target` and where it scores (`goal`), then lean on it. Pin avoidance (antiPin) breaks contact
   * before any 5-count, so the bot repeatedly re-engages instead of holding a robot still.
   */
  defend(target: Robot, goal: FieldPoint): RobotCommand {
    const r = this.robot, p = target.pose, v = target.fieldVelocity;
    const far = dist(r.pose, p) > 2;
    const k = far ? 0.35 : 0;
    const aim = { x: p.x + (goal.x - p.x) * k + v.vx * 0.3, y: p.y + (goal.y - p.y) * k + v.vy * 0.3 };
    if (!far) this.team.pushing(r);
    return this.driveTo(aim, Math.atan2(p.y - r.pose.y, p.x - r.pose.x), target);
  }

  driveTo(goal: FieldPoint, yaw?: number, engage?: Robot, slowRadius = 0.85): RobotCommand {
    const r = this.robot, p = r.pose;
    let waypoint = this.strategy.route?.(goal) ?? goal;
    // Route around our driver before contact. Repulsion alone only reacts at the bumper and can look like defense.
    // Predict a short way along their motion so we yield to the lane they are entering.
    for (const other of this.ctx.robots) {
      if (!this.strategy.yieldToDriver || other === r || other === engage || other.controller !== 'player' || other.alliance !== r.alliance || this.cleared(other)) continue;
      const q = other.pose, velocity = driverMotion(other);
      // Both diagonals already leave room between square bumpers: a driver standing still needs only a little more.
      const radius = (Math.hypot(other.footprint.width, other.footprint.length) + Math.hypot(r.footprint.width, r.footprint.length)) / 2 + (velocity.speed < 0.4 ? 0.12 : 0.3);
      // Where the driver is now and where they will be over the next second or so: all of it has to stay clear. Looking
      // only 0.8 s ahead let a bot cut across the driver's line and still be in it when they got there.
      const reach = Math.min(1, DRIVER_LOOKAHEAD_M / Math.max(0.01, velocity.speed * 1.3));
      const circles = (velocity.speed < 0.4 ? [0] : [0, 0.35, 0.8, 1.3]).map((t) => ({ x: q.x + velocity.vx * t * reach, y: q.y + velocity.vy * t * reach, r: radius }));
      // A driver already beside us does not block a route that leads out of their space.
      const blocking = circles.filter((c) => dist(p, c) >= radius ||
        (waypoint.x - p.x) * (p.x - c.x) + (waypoint.y - p.y) * (p.y - c.y) < 0);
      const detour = this.passDriver(p, waypoint, blocking);
      if (detour !== waypoint) waypoint = this.strategy.route?.(detour) ?? detour;
    }
    const breakOut = this.ctx.clock.elapsed < this.breakOutUntil;
    const byPass = !breakOut && this.around && this.ctx.clock.elapsed < this.around.until && !this.strategy.confined?.() ? this.ctx.robots.find((o) => o.id === this.around!.id && o !== engage && !this.cleared(o)) : undefined;
    if (byPass) {
      const c = { ...byPass.pose, r: (Math.hypot(byPass.footprint.width, byPass.footprint.length) + Math.hypot(r.footprint.width, r.footprint.length)) / 2 + 0.1 };
      // Between them and a wall there is only one way out: along the wall.
      const ways = ([this.around!.turn, -this.around!.turn]).map((turn) => aroundCircles(p, waypoint, [c], turn));
      const detour = dist(goal, c) > c.r ? ways.find((q) => dist(q, this.onField(q)) < 0.05) ?? this.alongWall(ways) : waypoint;
      if (detour !== waypoint) waypoint = this.strategy.route?.(detour) ?? detour;
    }
    this.distanceToGoal = dist(p, goal);
    const space = this.team.space, clock = this.ctx.clock.elapsed;
    space.claim(r, goal, waypoint, this.need + (clock < this.pennedUntil ? 0.5 : 0), this.needs, clock);
    // Bots of ours that let us through: hold our line past them, they are the ones moving.
    const yields = (o: Robot) => o.controller === 'bot' && o.alliance === r.alliance && !o.isClimbing && this.need >= NEED.exact && dist(o.pose, p) < 2.5 && space.first(r, o, clock);
    // Lane entries and detours are pass-through points: brake only for the real goal.
    const v = arrive(p, waypoint, r.config.maxSpeed, waypoint === goal ? slowRadius : 0.45);
    // Read the traffic: steer clear of robots whose path crosses ours before we get there. The repulsion below only
    // starts at the bumper, too late at 4-5 m/s.
    const mean = (o: Robot) => (o.footprint.length + o.footprint.width) / 4 * 1.12;
    // A partner on its CAGE or CHAIN is staying there, a robot's width from the next one: keeping our distance from it
    // held the last climber half a meter short of its own spot until the end of the match.
    const settled = (o: Robot) => this.cleared(o) || o.isClimbing && (o.alliance === r.alliance ? dist(p, goal) < 1.5 : o.elevation > 0.3);
    const movers = this.ctx.robots.filter((o) => o !== r && o !== engage && !settled(o)).map((o) => {
      const q = o.pose, m = o.controller === 'player' ? driverMotion(o) : o.fieldVelocity;
      return { x: q.x, y: q.y, vx: m.vx, vy: m.vy, r: mean(o) + mean(r) + (o.controller === 'player' ? 0.2 : 0.06), shares: o.controller === 'bot' };
    });
    const clear = dodge(p, v, movers, r.config.maxSpeed, this.strategy.confined?.() ? 0 : 1);
    v.vx = clear.vx; v.vy = clear.vy;
    const near = dist(p, goal) < 0.35 && waypoint === goal;
    // Opponents it would be a foul to touch right now (protected zones) get a much wider berth.
    // A moving opponent beside or behind us is not in the way: flinching from a defender on our tail knocked the bot off the spot
    // it was scoring from, and it ran laps instead. Hold the line and finish.
    const chasing = (o: Robot) => o.alliance !== r.alliance && !this.strategy.cautious?.(o) &&
      (breakOut || dist(p, goal) < 0.5 || o.speed > 0.4 && (o === byPass || (o.pose.x - p.x) * (waypoint.x - p.x) + (o.pose.y - p.y) * (waypoint.y - p.y) < 0.35 * dist(o.pose, p) * dist(waypoint, p)));
    const obstacles = this.ctx.robots.filter((o) => o !== r && o !== engage && !settled(o) && !chasing(o)).map((o) => ({ ...o.pose,
      r: yields(o) ? passRadius(o) + passRadius(r) - 0.3 : (Math.hypot(o.footprint.width, o.footprint.length) + Math.hypot(r.footprint.width, r.footprint.length)) / 2 + (this.strategy.yieldToDriver && o.alliance === r.alliance && o.controller === 'player' ? (driverMotion(o).speed < 0.4 ? 0.12 : 0.3) : o.alliance !== r.alliance && this.strategy.cautious?.(o) ? 0.75 : 0.08) }));
    const repulsion = avoid(p, obstacles, 0.45, r.config.maxSpeed * 0.55);
    // Our driver gets room to turn and swerve, not a bumper's width: start easing off well before contact.
    if (this.strategy.yieldToDriver) for (const o of this.ctx.robots) {
      if (o === r || o === engage || o.controller !== 'player' || o.alliance !== r.alliance || o.isClimbing || this.cleared(o)) continue;
      const space = avoid(p, [{ ...o.pose, r: (Math.hypot(o.footprint.width, o.footprint.length) + Math.hypot(r.footprint.width, r.footprint.length)) / 2 }], DRIVER_SPACE_M, r.config.maxSpeed * 0.4);
      repulsion.vx += space.vx; repulsion.vy += space.vy;
    }
    let vx = v.vx + repulsion.vx, vy = v.vy + repulsion.vy;
    // Circulate clockwise around an approaching teammate. Radial repulsion alone leaves two robots
    // nose-to-nose with cancelling commands; the shared passing convention gives both a way out.
    for (const other of this.ctx.robots) {
      if (other === r || other === engage || other.alliance !== r.alliance || other.isClimbing || this.cleared(other) || yields(other)) continue;
      // A driver standing still takes no part in the passing convention: the detour and repulsion above go round them.
      // Circling them as well set the two fighting and the bot dithered beside the driver instead of getting by.
      if (other.controller === 'player' && (this.strategy.yieldToDriver ? driverMotion(other).speed : other.speed) < 0.4) continue;
      const q = other.pose, dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
      const clearance = (Math.hypot(other.footprint.width, other.footprint.length) + Math.hypot(r.footprint.width, r.footprint.length)) / 2;
      if (d < 0.01 || d > clearance + 0.65 || v.vx * dx + v.vy * dy <= 0) continue;
      const yieldSpeed = r.config.maxSpeed * (r.id > other.id ? 0.85 : 0.4);
      const urgency = clamp((clearance + 0.65 - d) / 0.65, 0, 1);
      vx -= dy / d * yieldSpeed * urgency;
      vy += dx / d * yieldSpeed * urgency;
    }
    // Local minimum: the pull toward the waypoint and the push away from a robot in the way cancel out, and the bot
    // would sit still forever. Slide around the obstacle instead (the side nearer the goal).
    const want = Math.hypot(v.vx, v.vy);
    this.intent = want;
    if (want > 0.5 && Math.hypot(vx, vy) < want * 0.3 && Math.hypot(repulsion.vx, repulsion.vy) > 0.2) {
      const rn = Math.hypot(repulsion.vx, repulsion.vy);
      let tx = -repulsion.vy / rn, ty = repulsion.vx / rn;
      if (tx * (goal.x - p.x) + ty * (goal.y - p.y) < 0) { tx = -tx; ty = -ty; }
      vx += tx * want * 0.8;
      vy += ty * want * 0.8;
    }
    this.watchBlocked(goal, waypoint, want, engage);
    // Never shove through a robot that is only in the way: slide along its bumper. Leaning on it holds them both there.
    for (const o of this.ctx.robots) {
      if (o === r || o === engage || breakOut && o.alliance !== r.alliance || !bumpersTouch(p, r.footprint, o.pose, o.footprint, 0.05)) continue;
      const dx = o.pose.x - p.x, dy = o.pose.y - p.y, d = Math.hypot(dx, dy) || 1, into = (vx * dx + vy * dy) / d;
      if (into > 0.2) { vx -= dx / d * (into - 0.2); vy -= dy / d * (into - 0.2); }
    }
    const speed = Math.hypot(vx, vy), limit = r.config.maxSpeed;
    if (speed > limit) { vx *= limit / speed; vy *= limit / speed; }
    const half = Math.max(r.footprint.width, r.footprint.length) / 2 + 0.04;
    if (p.x < half && vx < 0 || p.x > this.ctx.frame.length - half && vx > 0) vx = 0;
    if (p.y < half && vy < 0 || p.y > this.ctx.frame.width - half && vy > 0) vy = 0;
    return { ...IDLE_COMMAND, vx: near && v.dist < 0.035 ? 0 : vx, vy: near && v.dist < 0.035 ? 0 : vy,
      omega: turnToward(p.yaw, yaw ?? Math.atan2(v.vy, v.vx), r.config.maxOmega) };
  }

  /** Seconds a robot has been in our way, and when that was last updated. */
  private heldFor = 0;
  private heldAt = 0;
  /** Where we were last blocked and how many times in a row; until when we push our way out of it. */
  private blockedAt: { x: number; y: number; at: number; times: number } | null = null;
  private breakOutUntil = -1;
  /** A partner has us shut in: until when that outranks partners with the same need. */
  private pennedUntil = -1;
  /** The robot we are going round, and which way (+1 counter-clockwise, -1 clockwise). */
  private around: { id: number; turn: number; until: number } | null = null;

  /**
   * A robot right in front of us that we make no headway past: commit to one way round it (the other way next time, a
   * defender follows) and let the season choose another destination.
   */
  private watchBlocked(goal: FieldPoint, waypoint: FieldPoint, want: number, engage?: Robot): void {
    const r = this.robot, p = r.pose, now = this.ctx.clock.elapsed, dt = clamp(now - this.heldAt, 0, 0.1);
    this.heldAt = now;
    const d = dist(p, waypoint), ux = (waypoint.x - p.x) / (d || 1), uy = (waypoint.y - p.y) / (d || 1);
    const ahead = (o: Robot) => (o.pose.x - p.x) * ux + (o.pose.y - p.y) * uy > 0.3 * dist(o.pose, p);
    const by = want > 0.3 && d > 0.05 ? this.ctx.robots.find((o) => o !== r && o !== engage && !(o.isClimbing && o.elevation > 0.3) && ahead(o) && bumpersTouch(p, r.footprint, o.pose, o.footprint, 0.5)) : undefined;
    const v = r.fieldVelocity;
    this.heldFor = by && v.vx * ux + v.vy * uy < want * 0.35 ? this.heldFor + dt : Math.max(0, this.heldFor - dt);
    if (!by || this.heldFor < 0.5) return;
    this.heldFor = 0;
    // Penned in the same place again and again (a corner): stop dodging and push straight out for a moment.
    const repeat = this.blockedAt && now - this.blockedAt.at < 3 && dist(p, this.blockedAt) < 1.2;
    this.blockedAt = { x: repeat ? this.blockedAt!.x : p.x, y: repeat ? this.blockedAt!.y : p.y, at: now, times: repeat ? this.blockedAt!.times + 1 : 1 };
    if (this.blockedAt.times >= 3 && by.alliance !== r.alliance) {
      this.blockedAt = null;
      this.breakOutUntil = now + 0.6;
      return;
    }
    // Two bots of one alliance have the passing convention in driveTo; both detouring as well had them circle each other.
    // Say so instead: a partner that only happens to stand there has the room to step aside.
    if (by.controller === 'bot' && by.alliance === r.alliance) { this.pennedUntil = now + 1.5; return; }
    // A defender sliding across to cover one side leaves the other open; round a parked robot take the shorter way, and
    // the other way if that didn't work.
    const o = by.fieldVelocity, across = ux * o.vy - uy * o.vx, again = this.around?.id === by.id && now < this.around.until + 1;
    const offset = ux * (by.pose.y - p.y) - uy * (by.pose.x - p.x);
    this.around = { id: by.id, turn: Math.abs(across) > 0.5 ? (across > 0 ? 1 : -1) : again ? -this.around!.turn : offset > 0 ? 1 : -1, until: now + 0.9 };
    if (this.target >= 0 && dist(by.pose, goal) < 1.2) {
      this.blockedTargets.set(this.target, now + 5);
      this.releaseTarget();
      this.retarget = 0;
    }
    this.strategy.onBlocked?.(by, goal);
  }

  /** The nearest spot to `q` where the robot fits inside the field walls. */
  private onField(q: FieldPoint): FieldPoint {
    const room = Math.max(this.robot.footprint.width, this.robot.footprint.length) / 2 + 0.05;
    return { x: clamp(q.x, room, this.ctx.frame.length - room), y: clamp(q.y, room, this.ctx.frame.width - room) };
  }

  /** Squeezed between a robot and a wall: of the ways round (all outside the field), the one with room to drive to. */
  private alongWall(ways: FieldPoint[]): FieldPoint {
    const p = this.robot.pose;
    return ways.map((q) => this.onField(q)).sort((a, b) => dist(p, b) - dist(p, a))[0];
  }

  /** Which way round the driver we are passing (+1 counter-clockwise, -1 clockwise, 0 = not passing). */
  private passTurn = 0;
  private passUntil = 0;
  private passAt = -Infinity;

  /** Driving round the human driver right now (they are between us and where we were going). */
  get passingDriver(): boolean {
    return this.ctx.clock.elapsed - this.passAt < 0.3;
  }

  /**
   * Detour round the driver, keeping to one side while passing. The shorter way round can lead into a HUB row or a
   * wall; flipping to it and back every tick left the bot dithering beside the driver. Take a side the route can
   * really drive (route() leaves the detour point alone) and keep it until the driver is passed.
   */
  private passDriver(p: FieldPoint, waypoint: FieldPoint, blocking: Circle[]): FieldPoint {
    const now = this.ctx.clock.elapsed;
    const natural = aroundCircles(p, waypoint, blocking);
    if (natural === waypoint) return waypoint;
    const clean = (q: FieldPoint) => {
      const half = Math.max(this.robot.footprint.width, this.robot.footprint.length) / 2;
      const inside = q.x > half && q.x < this.ctx.frame.length - half && q.y > half && q.y < this.ctx.frame.width - half;
      return inside && (this.strategy.route?.(q) ?? q) === q;
    };
    const options = ([1, -1] as const).map((turn) => {
      const q = aroundCircles(p, waypoint, blocking, turn);
      return { turn, q, ok: clean(q), cost: dist(p, q) + dist(q, waypoint) };
    });
    const kept = now < this.passUntil ? options.find((o) => o.turn === this.passTurn && o.ok) : undefined;
    const pick = kept ?? options.filter((o) => o.ok).sort((a, b) => a.cost - b.cost)[0] ?? options.sort((a, b) => a.cost - b.cost)[0];
    // No clean way round (squeezed against a wall): slide along it. A point outside the field held the bot there for good.
    if (!pick.ok && dist(pick.q, this.onField(pick.q)) > 0.05) pick.q = this.alongWall(options.map((o) => o.q));
    this.passTurn = pick.turn;
    this.passUntil = now + 1.5;
    this.passAt = now;
    return pick.q;
  }

  private dockedSince = -1;
  private redockUntil = -1;
  private redockTo: FieldPoint | null = null;
  /**
   * Station watchdog: docked at a supply point (`docked`) without getting a piece for `patience` s, back off to
   * `away` for a moment and come back in, which is what a driver does when a piece hangs up in the chute against
   * the bumper. Returns the back-off command while backing off, else null. Call every tick while waiting to dock.
   */
  redock(docked: boolean, away: FieldPoint, yaw: number, patience = 2.5): RobotCommand | null {
    const now = this.ctx.clock.elapsed;
    if (now < this.redockUntil && this.redockTo) {
      this.dockedSince = -1;
      return this.driveTo(this.redockTo, yaw, undefined, 0.2);
    }
    if (!docked) { this.dockedSince = -1; return null; }
    if (this.dockedSince < 0) this.dockedSince = now;
    if (now - this.dockedSince > patience) {
      this.redockUntil = now + 0.7;
      this.redockTo = away;
      this.dockedSince = -1;
      return this.driveTo(away, yaw, undefined, 0.2);
    }
    return null;
  }

  private releaseTarget(): void {
    if (this.target >= 0 && CycleBot.claims.get(this.ctx)?.get(this.target)?.robot === this.robot.id) CycleBot.claims.get(this.ctx)!.delete(this.target);
    this.target = -1;
  }

  private pickPiece(): FieldPoint | null {
    if (this.robot.config.intake.ground === false) return null;
    const { pool, frame } = this.ctx;
    const eligible = (i: number) => {
      if (i < 0 || pool.state[i] !== 'field' || this.robot.justLaunched(i)) return null;
      if ((this.blockedTargets.get(i) ?? 0) > this.ctx.clock.elapsed) return null;
      const claim = CycleBot.claims.get(this.ctx)!.get(i);
      if (claim && claim.robot !== this.robot.id && claim.until > this.ctx.clock.elapsed) return null;
      const p = frame.toField(pool.position(i));
      const margin = Math.min(this.robot.footprint.length, this.robot.footprint.width) / 2 - this.robot.config.intake.reach;
      if (p.x < margin || p.x > frame.length - margin || p.y < margin || p.y > frame.width - margin) return null;
      return p.z < 0.3 && this.strategy.accepts(i, p) ? p : null;
    };
    if (this.retarget > 0) { const p = eligible(this.target); if (p) { CycleBot.claims.get(this.ctx)!.set(this.target, { robot: this.robot.id, until: this.ctx.clock.elapsed + 1 }); return p; } }
    this.retarget = RETARGET_S;
    this.releaseTarget();
    const candidates: { i: number; p: FieldPoint }[] = [];
    for (let i = 0; i < pool.count; i++) {
      const p = eligible(i);
      if (p) candidates.push({ i, p });
    }
    // Robots that hold several pieces head for dense clusters rather than the single nearest straggler:
    // each neighbour within CLUSTER_RADIUS saves a separate trip later.
    const room = this.robot.capacityLeft;
    const density = room > 1 ? clusterCounts(candidates.map((c) => c.p), CLUSTER_RADIUS) : null;
    let best: FieldPoint | null = null, cost = Infinity;
    for (const [k, { i, p }] of candidates.entries()) {
      const travel = dist(this.robot.pose, p);
      let d = travel + (this.strategy.pieceCost?.(p) ?? 0);
      if (density) d -= CLUSTER_BONUS * Math.min(density[k] - 1, room - 1, CLUSTER_CAP);
      // Yield a piece to a closer teammate instead of all chasing the same one.
      if (this.ctx.robots.some((r) => r !== this.robot && r.alliance === this.robot.alliance && r.capacityLeft > 0 && dist(r.pose, p) + 0.3 < travel)) d += 4;
      if (d < cost) { best = p; cost = d; this.target = i; }
    }
    if (this.target >= 0) CycleBot.claims.get(this.ctx)!.set(this.target, { robot: this.robot.id, until: this.ctx.clock.elapsed + 1 });
    return best;
  }
}

const CLUSTER_RADIUS = 1.2;
/** Meters of detour one extra nearby piece is worth, and how many neighbours count. */
const CLUSTER_BONUS = 0.4;
const CLUSTER_CAP = 12;

/** For each point, how many points (itself included) lie within `radius`, using a uniform grid. */
export function clusterCounts(points: FieldPoint[], radius: number): number[] {
  const cells = new Map<number, number[]>();
  // Numeric cell keys: string keys allocated on every lookup and dominated the bots' per-step cost.
  const key = (cx: number, cy: number) => (cx + 32768) * 65536 + (cy + 32768);
  points.forEach((p, k) => {
    const id = key(Math.floor(p.x / radius), Math.floor(p.y / radius));
    const list = cells.get(id);
    if (list) list.push(k);
    else cells.set(id, [k]);
  });
  const r2 = radius * radius;
  return points.map((p) => {
    const cx = Math.floor(p.x / radius), cy = Math.floor(p.y / radius);
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const list = cells.get(key(cx + dx, cy + dy));
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const q = points[list[i]];
        if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= r2) n++;
      }
    }
    return n;
  });
}

/**
 * Follow an arc around a solid structure when the direct segment intersects it: the shorter way round, or the way
 * `turn` gives (+1 counter-clockwise, -1 clockwise).
 */
export function aroundCircles(from: FieldPoint, goal: FieldPoint, obstacles: Circle[], turn = 0): FieldPoint {
  for (const o of obstacles) {
    const dx = goal.x - from.x, dy = goal.y - from.y, len2 = dx * dx + dy * dy;
    const t = len2 ? clamp(((o.x - from.x) * dx + (o.y - from.y) * dy) / len2, 0, 1) : 0;
    if (Math.hypot(from.x + t * dx - o.x, from.y + t * dy - o.y) >= o.r) continue;
    const start = Math.atan2(from.y - o.y, from.x - o.x);
    const end = Math.atan2(goal.y - o.y, goal.x - o.x);
    let delta = wrapAngle(end - start);
    if (turn && Math.sign(delta) !== turn) delta += turn * 2 * Math.PI;
    const angle = start + clamp(delta, -0.45, 0.45);
    return { x: o.x + Math.cos(angle) * (o.r + 0.15), y: o.y + Math.sin(angle) * (o.r + 0.15) };
  }
  return goal;
}
