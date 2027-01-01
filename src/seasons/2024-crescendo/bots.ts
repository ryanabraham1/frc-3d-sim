import { stageObstacles } from './obstacles';
import { aroundCircles, CycleBot } from '@engine/ai/cycleBot';
import { NEED, passRadius } from '@engine/ai/space';
import { dist } from '@engine/ai/steering';
import { RETARGET_S, TeamBrain } from '@engine/ai/team';
import { opponent, type FieldPoint } from '@engine/coords';
import type { AiChoice, SeasonContext } from '@engine/core/season';
import { IDLE_COMMAND, type Robot, type RobotCommand } from '@engine/robot/robot';
import { clamp } from '@engine/units';
import { convexOverlap, pointInPolygon } from '@engine/zones';
import type { CrescendoRules } from './rules';
import * as C from './constants';

export const CRESCENDO_AI_STRATEGIES: AiChoice[] = [
  { id: 'auto', label: 'Adaptive', description: 'Reads the match every few seconds and switches between the plans below (see docs/AI-STRATEGY.md for the benchmarks behind each switch).' },
  { id: 'amplify', label: 'Amplify cycles', description: 'Whoever is carrying a NOTE fills the AMP until 2 are banked; as the next shooters get in range the human player AMPLIFIES and everyone fires into the SPEAKER for 5 points a NOTE. Every robot drives its own cycles; nobody camps at the SOURCE.' },
  { id: 'feed', label: 'Feed & shoot', description: 'One robot shuttles NOTES from the SOURCE to midfield and lobs them to your SPEAKER; everyone else shoots. No AMP cycles.' },
  { id: 'speaker', label: 'Speaker cycles', description: 'Everyone cycles SOURCE → SPEAKER; the AMP is only used when a robot is already next to it.' },
  { id: 'defend', label: 'Amplify + defense', description: 'Amplify cycles with one robot shadowing the opponents’ best shooter in the NEUTRAL ZONE instead of shooting (clear of their protected zones).' },
];

export const CRESCENDO_AI_ROLES: AiChoice[] = [
  { id: 'shooter', label: 'Shooter', description: 'Takes the closest NOTE and shoots the SPEAKER; holds fire for AMPLIFICATION when called.' },
  { id: 'amp', label: 'Amp', description: 'Banks 2 NOTES in the AMP, calls AMPLIFY, then shoots during the window.' },
  { id: 'feeder', label: 'Feeder', description: 'Takes NOTES at the SOURCE, drives clear of the opponents’ WING (G414) and lobs them into yours, in front of the SPEAKER.' },
  { id: 'defender', label: 'Defender', description: 'Shadows the opponents’ best shooter between their SOURCE and SPEAKER, staying out of their protected zones.' },
];

const canShoot = (r: Robot) => r.config.launcher.enabled && r.config.options?.shooter !== 'none';
const canAmp = (r: Robot) => r.config.options?.amp !== false;

function planRoles(team: TeamBrain): Map<number, string> {
  const roles = new Map<number, string>();
  const free: Robot[] = [];
  for (const r of team.members) {
    const ordered = team.orderedRole(r);
    if (ordered !== 'auto') roles.set(r.id, ordered);
    else if (r === team.ctx.playerRobot) roles.set(r.id, 'shooter');
    else free.push(r);
  }
  const taken = (role: string) => [...roles.values()].includes(role);
  const pick = (role: string, ok: (r: Robot) => boolean, prefer: (a: Robot, b: Robot) => number) => {
    const c = free.filter(ok).sort(prefer)[0];
    if (!c) return;
    roles.set(c.id, role);
    free.splice(free.indexOf(c), 1);
  };
  const strategy = team.strategy;
  // A robot without a shooter can only AMP (or feed by pushing NOTES, which the bots don't do).
  for (const r of [...free]) if (!canShoot(r)) { roles.set(r.id, canAmp(r) ? 'amp' : 'feeder'); free.splice(free.indexOf(r), 1); }
  const sourceOnly = (r: Robot) => r.config.intake.ground === false;
  const amping = strategy === 'amplify' || strategy === 'defend';
  if (strategy === 'defend' && !taken('defender') && free.length >= 3) pick('defender', () => true, (a, b) => a.config.launcher.rate - b.config.launcher.rate || b.station - a.station);
  if (amping && !taken('amp') && free.length >= 2) pick('amp', canAmp, (a, b) => b.station - a.station);
  // Only the plan that is about feeding gets a feeder. A robot camped at the SOURCE could only lob to midfield (G414),
  // where the opponents took most of its NOTES, and drivers hated having a partner that never left the wall.
  if (strategy === 'feed' && !taken('feeder') && free.length >= 1 && team.members.length >= 2) pick('feeder', (r) => r.config.intake.station !== false, (a, b) => Number(sourceOnly(b)) - Number(sourceOnly(a)) || a.station - b.station);
  for (const r of free) roles.set(r.id, 'shooter');
  return roles;
}

/**
 * Adaptive plan for 'auto'. Benchmarks (docs/AI-STRATEGY.md): Amplify cycles beat Feed & shoot, Speaker cycles and
 * Amplify + defense — also when the opponents defend us — so it is the plan whenever there's time to bank 2 AMP
 * NOTES and fire the window. Too late for that (or nothing banked with under ~28 s to go) every robot just shoots.
 */
function adaptCrescendo(team: TeamBrain, rules: CrescendoRules): { id: string; reason: string } | null {
  const left = team.ctx.clock.driveRemaining;
  if (team.ctx.clock.mode === 'teleop' && left < 28 && rules.bank[team.alliance] === 0 && !rules.amplified(team.alliance)) return { id: 'speaker', reason: 'no time to AMPLIFY again — everyone on the SPEAKER' };
  return { id: 'amplify', reason: 'bank 2, AMPLIFY, volley' };
}

interface CrescendoPlan {
  readySince: number;
  announcedAmp: number;
  /** Chain assignments for END GAME, robot id → chain + side. */
  chains: Map<number, { chain: number; along: number }>;
  claims: Map<number, { robot: number; until: number }>;
  /** Loaded robots on their way to the AMP: robot id → until when that holds. */
  amping: Map<number, number>;
  /** Since when shooters have been holding fire for the second AMP NOTE (-1 = not holding). */
  holdSince: number;
  /** The robot with the AMP to itself. */
  ampOwner: number | null;
  /** Robots that couldn't get at the AMP: robot id → until when they leave it alone. */
  ampLater: Map<number, number>;
}

export function createCrescendoBot(ctx: SeasonContext, rules: CrescendoRules, r: Robot): CycleBot {
  const team = TeamBrain.for(ctx, r.alliance);
  team.usePlanner(planRoles);
  team.useAdapter('amplify', (t) => adaptCrescendo(t, rules), CRESCENDO_AI_STRATEGIES);
  const plan = team.memo<CrescendoPlan>('crescendo', () => ({ readySince: -1, announcedAmp: -1, chains: new Map(), claims: new Map(), amping: new Map(), holdSince: -1, ampOwner: null, ampLater: new Map() }));
  const opp = opponent(r.alliance);
  const half = Math.max(r.footprint.length, r.footprint.width) / 2;
  const stages = (['blue', 'red'] as const).map((a) => ({ ...C.stageCenter(a), r: 1.7 + r.footprint.width / 2 }));
  const sourceYaw = C.sideYaw(C.sourceEnd(r.alliance), Math.atan2(C.SOURCE_NORMAL.y, C.SOURCE_NORMAL.x));
  const sourceMid = C.sourcePoint(r.alliance,.5,0);
  const supply = { ...C.sourcePoint(r.alliance,.5,r.footprint.length/2+(r.config.intake.station ? .02 : .75)),yaw:sourceYaw };
  /** Where a feeder lobs from: just out of the opponents' WING, so the NOTE may go all the way into ours [G414]. */
  const passSpot = C.side(r.alliance, C.L - C.WING_DEPTH - Math.hypot(r.footprint.length, r.footprint.width) / 2 - 0.35, 2.3);
  const protectedZones = [C.sourceZone(opp), C.ampZone(opp)];
  const fixedShooter = r.config.options?.shooter === 'fixed';
  // Shooting range: a fixed hood scores from against the SUBWOOFER only.
  // SPEAKER range (m from the opening): on-axis shots go in to ~5.8 m; keep a margin for traffic and spread.
  const range = fixedShooter ? 1.45 : 5.0;
  const now = () => ctx.clock.elapsed;
  const held = () => rules.heldNote(r) !== undefined;
  const trapCapable = r.config.climber.maxLevel >= 2;
  const amplified = () => rules.amplified(r.alliance);

  // Measured in the headless sim: on-axis shots go in out to ~5.8 m; the STAGE truss and legs block lines that cross it.
  const stage = C.stageCenter(r.alliance);
  const aimPt = C.speakerAim(r.alliance);
  const clearOfStage = (p: FieldPoint) => {
    const dx = aimPt.x - p.x, dy = aimPt.y - p.y, len2 = dx * dx + dy * dy;
    const t = clamp(((stage.x - p.x) * dx + (stage.y - p.y) * dy) / len2, 0, 1);
    return Math.hypot(p.x + t * dx - stage.x, p.y + t * dy - stage.y) > C.STAGE_LEG_RADIUS + 0.45;
  };
  const inRange = (p: FieldPoint) => {
    const d = C.fromWall(r.alliance, p.x), dy = Math.abs(p.y - C.SPEAKER_Y);
    return d > 0.95 && Math.hypot(d, dy) < range && Math.atan2(dy, d) < (fixedShooter ? 0.35 : 0.75) && clearOfStage(p);
  };
  const fixedSpot = C.side(r.alliance, C.SUBWOOFER_DEPTH + half + 0.05, C.SPEAKER_Y);
  /** Where a shot can be taken: an arc in front of the SPEAKER, at two distances (the AMP side is open). */
  const spots: FieldPoint[] = [];
  for (const d of [range - 1.4, range - 0.7]) for (let a = -0.6; a <= 0.61; a += 0.15) {
    const p = C.side(r.alliance, 0.3 + d * Math.cos(a), C.SPEAKER_Y + d * Math.sin(a));
    if (p.y <= C.W - half - 0.2 && inRange(p)) spots.push(p);
  }
  let spot: FieldPoint = C.side(r.alliance, 2.2, C.SPEAKER_Y), spotAt = -1;
  /** What a place to stand costs because of partners: one standing there, or one that needs the room more than we do. */
  const crowd = (p: FieldPoint) => {
    let c = team.space.conflict(r, p, team.members, now()) * 5;
    for (const o of team.members) if (o !== r && !o.isClimbing && dist(o.pose, p) < 1.2) c += 3;
    return c;
  };
  /** Where to shoot from: the nearest spot that leaves partners the room they asked for. */
  const shootSpot = (): FieldPoint => {
    if (fixedShooter) return fixedSpot;
    if (now() < spotAt) return spot;
    spotAt = now() + RETARGET_S;
    const before = spot;
    // Changing its mind for a few centimetres makes a robot dither: the spot it is already going to has a head start.
    let cost = inRange(spot) ? dist(r.pose, spot) + crowd(spot) - 0.4 : Infinity;
    const first = crowd(spot) > 1.5;
    for (const p of spots) {
      const c = dist(r.pose, p) + crowd(p);
      if (c < cost) { cost = c; spot = p; }
    }
    if (first && dist(before, spot) > 1 && dist(r.pose, before) < 2.5) team.say(r, `All yours — I'll shoot from the ${spot.y > C.SPEAKER_Y + 0.6 ? 'AMP side' : spot.y < C.SPEAKER_Y - 0.6 ? 'STAGE side' : 'middle'}`, `spot:${r.id}`, 15);
    return spot;
  };
  const ampPose = () => rules.ampPose(r);

  // NOTES on the carpet we may take: not in the opponent's protected zones, not under a STAGE, on our side or passed.
  const noteOk = (i: number, p: FieldPoint & { z: number }) => {
    if (C.isHighNote(i) || p.z > 0.3 || r.justLaunched(i)) return false;
    if (protectedZones.some((z) => pointInPolygon(p, z)) || dist(p, C.sourcePoint(opp, 0.5, 0)) < 1.8) return false;
    if (stages.some((s) => dist(s, p) < 1.35)) return false;
    if (p.x < 0.15 || p.x > C.L - 0.15 || p.y < 0.15 || p.y > C.W - 0.15) return false;
    return true;
  };
  const nearestNote = (maxD = Infinity): { i: number; p: FieldPoint } | null => {
    if (r.config.intake.ground === false) return null;
    let best: { i: number; p: FieldPoint } | null = null, cost = Infinity;
    for (let i = 0; i < C.NOTE_COUNT; i++) {
      if (ctx.pool.state[i] !== 'field') continue;
      if ((skip.get(i) ?? 0) > now()) continue;
      const claim = plan.claims.get(i);
      if (claim && claim.robot !== r.id && claim.until > now()) continue;
      const p = ctx.frame.toField(ctx.pool.position(i));
      if (!noteOk(i, p)) continue;
      let c = dist(r.pose, p);
      // The limit is on the real distance: the preferences below only rank what is inside it.
      if (c > maxD) continue;
      // Leave a NOTE to a much closer empty-handed teammate (claims keep two robots off the same NOTE).
      if (team.members.some((o) => o !== r && o.controller === 'bot' && rules.heldNote(o) === undefined && !o.isClimbing && team.role(o) !== 'feeder' && dist(o.pose, p) + 1.5 < c)) c += 2;
      // Two robots can't work the same corner: leave NOTES around a teammate that is already picking one up.
      if (team.members.some((o) => o !== r && !o.isClimbing && rules.heldNote(o) === undefined && dist(o.pose, p) < 1.5 && dist(o.pose, p) < dist(r.pose, p))) c += 4;
      // NOTES hugging a wall take a careful approach.
      if (Math.min(p.y, C.W - p.y, p.x, C.L - p.x) < 0.35) c += 2;
      // Prefer NOTES toward our SPEAKER.
      c += C.fromWall(r.alliance, p.x) * 0.15;
      if (c < cost) { cost = c; best = { i, p }; }
    }
    if (best) plan.claims.set(best.i, { robot: r.id, until: now() + 0.6 });
    return best;
  };
  // NOTES we chased without getting them (wedged on a wall, sliding away, under a robot) are skipped for a while.
  const skip = new Map<number, number>();
  let chase: { i: number; since: number; best: number } | null = null;
  const collect = (n: { i: number; p: FieldPoint }): RobotCommand => {
    const p = n.p, d = dist(r.pose, p) || 1, t = now();
    if (!chase || chase.i !== n.i || d < chase.best - 0.3) chase = { i: n.i, since: t, best: Math.min(d, chase?.i === n.i ? chase.best : d) };
    else if (t - chase.since > 3) { skip.set(n.i, t + 6); chase = null; }
    const nrm = { x:Math.cos(sourceYaw),y:Math.sin(sourceYaw) };
    const wallDist = (p.x-sourceMid.x)*nrm.x+(p.y-sourceMid.y)*nrm.y;
    if(wallDist < .7 && dist(p,sourceMid)<2.6 && r.config.intake.groundSide !== 'front') {
      const off=r.footprint.length/2+(d>r.footprint.length/2+.6 ? .5 : .05);
      const cmd=bot.driveTo({x:p.x+nrm.x*off,y:p.y+nrm.y*off},sourceYaw);
      cmd.intake=true; return cmd;
    }
    // A NOTE lying along a guardrail: square up to the wall and drive straight in, instead of scraping a corner on it.
    const rail = p.y < 0.5 ? 1 : C.W - p.y < 0.5 ? -1 : 0;
    if (rail && d < 2.5) {
      const off = r.footprint.length / 2 + (Math.abs(p.x - r.pose.x) > 0.25 ? 0.5 : 0.05);
      const cmd = bot.driveTo({ x: p.x, y: p.y + rail * off }, -rail * Math.PI / 2 + r.intakeYawOffset);
      cmd.intake = true;
      return cmd;
    }
    // Line the intake mouth up with the NOTE (14 in across): the robot center belongs a bumper-length behind it, on
    // the far side from the intake; then push through it.
    const back = r.footprint.length / 2 + 0.1;
    const intakeDir = r.pose.yaw - r.intakeYawOffset;
    if (d < back + 0.25) {
      const goal = { x: p.x - Math.cos(intakeDir) * (back - 0.25), y: p.y - Math.sin(intakeDir) * (back - 0.25) };
      const cmd = bot.driveTo(goal, r.pose.yaw);
      cmd.intake = true;
      return cmd;
    }
    const goal = { x: p.x + (r.pose.x - p.x) / d * back, y: p.y + (r.pose.y - p.y) / d * back };
    const cmd = bot.driveTo(goal, d < 3 ? Math.atan2(p.y - r.pose.y, p.x - r.pose.x) + r.intakeYawOffset : undefined);
    cmd.intake = true;
    return cmd;
  };
  const normal = Math.atan2(Math.sin(supply.yaw), Math.cos(supply.yaw));
  const queueSpot = { x: supply.x + Math.cos(normal) * 2.6, y: supply.y + Math.sin(normal) * 2.6 };
  /** The teammate feeding from the SOURCE, if one is working it right now. */
  const activeFeeder = () => team.members.find((o) => o !== r && team.role(o) === 'feeder' && !o.isClimbing && !o.tippedOver && o.controller === 'bot');
  // Where the feeder's lobs land (rules.passTarget): wait beside it for the next one.
  const landing = C.side(r.alliance, 3.8, C.W / 2 + 1.75);
  const goToSource = (): RobotCommand => {
    // A NOTE lying next to the SOURCE (dropped short, bounced off a bumper) is quicker to take off the carpet.
    if (r.config.intake.ground !== false) {
      const n = nearestNote(2.5);
      if (n) return collect(n);
    }
    // One robot docks at the SOURCE at a time (a crowd knocks NOTES out of the CHUTE); the rest queue clear of it.
    const docked = team.members.find((o) => o !== r && !o.isClimbing && dist(o.pose, supply) < 1.6 && rules.heldNote(o) === undefined);
    const wait = docked && (team.role(docked) === 'feeder' || dist(docked.pose, supply) < dist(r.pose, supply));
    if (!wait) {
      // Docked and nothing coming (a NOTE hung up in the CHUTE): back off and re-dock, like a driver would.
      const out = Math.hypot(supply.x - sourceMid.x, supply.y - sourceMid.y) || 1;
      const away = { x: supply.x + (supply.x - sourceMid.x) / out * 0.6, y: supply.y + (supply.y - sourceMid.y) / out * 0.6 };
      const stuck = Array.from({ length: C.NOTE_COUNT }, (_, i) => i).some((i) => {
        if (ctx.pool.state[i] !== 'field') return false;
        const p = ctx.frame.toField(ctx.pool.position(i)), v = ctx.pool.velocity(i);
        return Math.hypot(p.x - r.pose.x, p.y - r.pose.y) < half + 0.7 && v.x * v.x + v.y * v.y + v.z * v.z < 0.05;
      });
      const nudge = bot.redock(dist(r.pose, supply) < 0.3 && stuck, away, supply.yaw);
      if (nudge) { nudge.intake = true; return nudge; }
    }
    bot.need = wait ? NEED.flexible : NEED.exact;
    if (!wait) bot.needs = 'the SOURCE';
    const cmd = wait ? bot.driveTo(queueSpot, supply.yaw) : bot.driveTo(supply, supply.yaw);
    cmd.intake = true;
    return cmd;
  };
  const getNote = (maxD?: number): RobotCommand => {
    const feeder = role() !== 'feeder' && r.config.intake.ground !== false ? activeFeeder() : undefined;
    const n = nearestNote(feeder ? Infinity : maxD ?? (r.config.intake.station === false ? Infinity : dist(r.pose, supply) + 1));
    if (n) return collect(n);
    if (feeder) {
      team.say(r, `Ready for a feed, ${team.label(feeder)}`, `ready:${r.id}`, 30);
      const cmd = bot.driveTo(landing);
      cmd.intake = true;
      return cmd;
    }
    return goToSource();
  };
  const role = () => bot.role;

  const shooting = (hold: boolean): RobotCommand => {
    bot.need = fixedShooter ? NEED.exact : NEED.flexible;
    const spot = shootSpot();
    const aim = C.speakerAim(r.alliance);
    const yaw = Math.atan2(aim.y - r.pose.y, aim.x - r.pose.x);
    const there = inRange(r.pose);
    const cmd = bot.driveTo(there && !fixedShooter && hold ? r.pose : spot, yaw);
    // Turret robots shoot on the move; everyone fires as soon as they're in range (traffic may block the spot).
    cmd.shoot = there && !hold && !rules.inWing(r, opp);
    // A chassis-aimed shooter keeps firing wherever it points once a burst starts, so its driver holds the aim button
    // (the chassis squares up) and pulls the trigger only while lined up; mid-burst, let off if shoved or swung round.
    if (!r.config.launcher.turret && r.config.autoAlign) {
      cmd.aim = there && !hold;
      const off = Math.abs(r.alignError);
      const settled = r.speed <= 0.5 && Math.abs(r.body.angvel().y) <= 1.2;
      if (cmd.shoot) cmd.shoot = r.inBurst ? off <= 0.1 && settled : off <= 0.05;
    }
    return cmd;
  };

  /** The alliance plan for the AMP: who's carrying, when to hold, when to AMPLIFY. */
  const ampPlan = () => {
    const a = r.alliance;
    const bank = rules.bank[a];
    const amp = team.members.find((o) => team.role(o) === 'amp' && !o.isClimbing);
    const ampLoaded = !!amp && rules.heldNote(amp) !== undefined && dist(amp.pose, C.ampCenter(a)) < 5;
    const teleop = ctx.clock.mode === 'teleop';
    // Our side may press the button itself unless the player drives the human players.
    const mayPress = r.alliance !== ctx.settings.alliance || ctx.humanPlayerIsAuto(a);
    if (teleop && bank >= 2 && !amplified()) {
      if (plan.readySince < 0) { plan.readySince = now(); team.say(amp ?? null, 'AMP 2/2 — load up, AMPLIFY on my call', 'amp-ready', 8); }
      const shooters = team.members.filter((o) => canShoot(o) && !o.isClimbing).length;
      // Start the 10 s when the first shot is about to leave and the next is close behind, not while everyone drives.
      const etas = team.members.filter((o) => canShoot(o) && !o.isClimbing && rules.heldNote(o) !== undefined).map(shotEta);
      const go = etas.some((t) => t < 1.2) && (etas.filter((t) => t < 8).length >= Math.min(2, shooters) || now() - plan.readySince > 3.5) || now() - plan.readySince > 7 || ctx.clock.driveRemaining < 14;
      if (go && mayPress && rules.pressAmplify(a)) { plan.readySince = -1; team.say(null, 'AMPLIFY! 10 seconds — everything in the SPEAKER', 'amplify', 5); }
    } else plan.readySince = -1;
    if (bank !== plan.announcedAmp && teleop) {
      plan.announcedAmp = bank;
      if (bank === 1) team.say(amp ?? null, 'AMP 1/2', 'amp1', 4);
    }
    // Shooters hold while the second AMP NOTE is on its way or the button is about to be pressed (briefly).
    let soon = !amplified() && teleop && mayPress && (bank >= 2 || (bank === 1 && ampLoaded));
    // Whoever has that second NOTE may be stuck or busy with something else: don't sit on ours for more than a few seconds.
    if (!soon) plan.holdSince = -1;
    else if (plan.holdSince < 0) plan.holdSince = now();
    else if (bank < 2 && now() - plan.holdSince > 4) soon = false;
    return { bank, soon };
  };

  /** Seconds until `o` could be shooting from where it is now. */
  const shotEta = (o: Robot) => Math.max(0, dist(o.pose, C.speakerAim(r.alliance)) - range) / Math.max(1, o.config.maxSpeed * 0.75) + 0.6;
  /** How this trip to the AMP is going. */
  let ampTry: { best: number; since: number; seen: number; mine: boolean } | null = null;
  /**
   * Whether the NOTE this robot holds belongs in the AMP. Two AMP NOTES turn the next three or so SPEAKER shots from 2
   * points into 5, so filling the bank comes before any 2-point shot, whoever happens to be carrying.
   */
  const ampTurn = (): boolean => {
    if (!canAmp(r) || ctx.clock.mode !== 'teleop' ) return false;
    if (bot.role !== 'amp' && (team.orderedRole(r) !== 'auto' || team.strategy === 'speaker')) return false;
    // An AMPLIFICATION we can't make in time: take this one to the AMP, it banks once the window closes.
    if (amplified() && shotEta(r) < rules.amplifyRemaining(r.alliance)) return false;
    if (ctx.clock.driveRemaining < (rules.bank[r.alliance] ? 17 : 26)) return false;
    let coming = 0;
    for (const o of team.members) if (o !== r && rules.heldNote(o) !== undefined && (o.controller === 'bot' ? (plan.amping.get(o.id) ?? 0) > now() : team.role(o) === 'amp')) coming++;
    if (rules.bank[r.alliance] + coming >= 2) return false;
    if (ampTaken() || (plan.ampLater.get(r.id) ?? 0) > now()) return false;
    // Not getting any nearer for a few seconds (traffic, a parked robot), or the one ahead isn't: this NOTE goes in the SPEAKER instead.
    const left = dist(r.pose, ampPose()), t = now(), mine = plan.ampOwner === r.id;
    if (!ampTry || ampTry.mine !== mine || t - ampTry.seen > 1 || left < ampTry.best - 0.3) ampTry = { best: left, since: t, seen: t, mine };
    ampTry.seen = t;
    if (t - ampTry.since > 3.5) {
      ampTry = null;
      plan.ampLater.set(r.id, t + 8);
      plan.amping.delete(r.id);
      team.say(r, "Can't get to the AMP — taking this one to the SPEAKER", `amplater:${r.id}`, 15);
      return false;
    }
    plan.amping.set(r.id, now() + 0.3);
    return true;
  };

  /**
   * Is the AMP ours? Whoever is nearest when it comes free has it until its NOTE is in: picking the nearest every tick
   * had two robots swap turns whenever one nudged the other.
   */
  const ampMine = (goal: FieldPoint): boolean => {
    const t = now();
    const wants = (o: Robot) => rules.heldNote(o) !== undefined && !o.isClimbing && !o.tippedOver && (plan.amping.get(o.id) ?? 0) > t;
    if (!team.members.some((o) => o.id === plan.ampOwner && wants(o))) {
      plan.ampOwner = team.members.filter(wants).sort((a, b) => dist(a.pose, goal) - dist(b.pose, goal) || a.id - b.id)[0]?.id ?? null;
    }
    return plan.ampOwner === r.id;
  };
  const queues = [[1.84, 5.9], [3.3, 6.6], [3.9, 7.5], [2.6, 6.0]].map(([x, y]) => C.side(r.alliance, x, y));
  let queue = queues[0], queueAt = -1;
  /** Where to wait for the AMP: near it, clear of whoever is using it and of where they are going. */
  const ampQueue = (goal: FieldPoint): FieldPoint => {
    if (now() < queueAt) return queue;
    queueAt = now() + RETARGET_S;
    const cost = (p: FieldPoint) => dist(r.pose, p) + dist(p, goal) * 0.5 + crowd(p);
    let best = cost(queue) - 0.4;
    for (const p of queues) { const c = cost(p); if (c < best) { best = c; queue = p; } }
    return queue;
  };
  /** A driver parked in front of the AMP: we can't ask them to move. */
  const ampTaken = (): boolean => {
    const goal = ampPose();
    return team.members.some((o) => o !== r && o.controller === 'player' && !o.isClimbing && o.speed < 0.5 && dist(o.pose, goal) < passRadius(o) + passRadius(r) - 0.05);
  };

  /** END GAME: pair robots on chains (HARMONY) and climb with time to spare. */
  const endgame = (): RobotCommand | null => {
    const remaining = ctx.clock.driveRemaining;
    if (ctx.clock.mode !== 'teleop' || remaining > 24) return null;
    if (!r.config.climber.maxLevel) {
      if (remaining > 5) return null;
      // PARK: bumpers in our STAGE ZONE.
      const c = C.stageCenter(r.alliance);
      return bot.driveTo({ x: c.x - (r.alliance === 'blue' ? 1.1 : -1.1), y: c.y });
    }
    let slot = plan.chains.get(r.id);
    if (!slot) {
      const climbers = team.members.filter((o) => o.config.climber.maxLevel > 0).sort((a, b) => a.id - b.id);
      const k = climbers.indexOf(r);
      slot = [{ chain: 0, along: -0.5 }, { chain: 0, along: 0.5 }, { chain: r.alliance === 'blue' ? 1 : 2, along: 0 }][Math.max(0, k) % 3];
      plan.chains.set(r.id, slot);
    }
    const g = C.chainGeometry(r.alliance, slot.chain);
    const goal = { x: g.mid.x + Math.cos(g.dir) * slot.along + Math.cos(g.normal) * 0.2, y: g.mid.y + Math.sin(g.dir) * slot.along + Math.sin(g.normal) * 0.2 };
    const travel = dist(r.pose, goal) / Math.max(1, r.config.maxSpeed * 0.45) + r.config.climber.secondsPerLevel + 4;
    if (remaining > travel + 1) return null;
    bot.need = NEED.urgent;
    bot.needs = C.chainLabel(r.alliance, slot.chain);
    team.say(r, `Climbing ${C.chainLabel(r.alliance, slot.chain)}`, `climb:${r.id}`, 30);
    // Approach from the chain's outward side, clear of the core and the legs.
    const outer = { x: goal.x + Math.cos(g.normal) * 1, y: goal.y + Math.sin(g.normal) * 1 };
    const cmd = bot.driveTo(dist(r.pose, goal) < 1.1 ? goal : outer, rules.hangYaw(r, slot.chain));
    // A TRAP robot keeps its NOTE for the TRAP; everyone else empties on the way.
    cmd.shoot = held() && !trapCapable && inRange(r.pose) && !rules.inWing(r, opp) && dist(r.pose, goal) > 1.2;
    if (rules.chainFor(r)?.chain === slot.chain) cmd.climb = 1;
    return cmd;
  };

  /** Contact here would be a foul: the opponent (or we) in its protected zones, at its PODIUM, or END GAME STAGE. */
  const protectedOpp = (o: Robot) => protectedZones.some((z) => convexOverlap(o.corners(), z) || convexOverlap(r.corners(), z)) ||
    dist(o.pose, C.podium(opp)) < 1.3 || (ctx.clock.driveRemaining < 22 && rules.inStageZone(o, opp));
  /** Shadow the opponents' most dangerous shooter on its way to its SPEAKER. */
  const defend = (): RobotCommand | null => {
    const top = team.scout.topScorer();
    const targets = team.opponents.filter((o) => canShoot(o) && !o.isClimbing && !o.tippedOver);
    targets.sort((a, b) => Number(rules.heldNote(b) !== undefined) - Number(rules.heldNote(a) !== undefined) || Number(b === top) - Number(a === top) || dist(r.pose, a.pose) - dist(r.pose, b.pose));
    const t = targets[0];
    if (!t) return null;
    team.say(r, `Defending ${team.label(t).replace('You', 'the driver')}`, `def:${r.id}:${t.id}`, 15);
    const goal = C.speakerAim(opp);
    if (protectedOpp(t)) {
      const d = dist(t.pose, goal) || 1;
      return bot.driveTo({ x: t.pose.x + (goal.x - t.pose.x) / d * 1.8, y: t.pose.y + (goal.y - t.pose.y) / d * 1.8 });
    }
    return bot.defend(t, goal);
  };

  const think = (): RobotCommand => {
    if (r.isClimbing) return { ...IDLE_COMMAND, shoot: held() && r.config.climber.maxLevel >= 2 };
    const { bank, soon } = ampPlan();
    const role = bot.role;
    const amped = amplified();

    if (role === 'defender' && ctx.clock.mode === 'teleop') {
      const d = defend();
      if (d) return d;
    }

    if (role === 'feeder' && ctx.clock.mode === 'teleop') {
      if (!held()) return goToSource();
      const cmd = bot.driveTo(passSpot);
      cmd.pass = !rules.inWing(r, opp);
      team.say(r, 'Feeding from the SOURCE', `feed:${r.id}`, 40);
      return cmd;
    }

    if (held() && canShoot(r) && ampTurn()) {
      const goal = ampPose();
      // One robot fits at the AMP. The next one waits with room to spare for the one going in and coming out.
      if (!ampMine(goal)) {
        bot.need = NEED.flexible;
        return bot.driveTo(ampQueue(goal), goal.yaw);
      }
      bot.need = NEED.exact;
      bot.needs = 'the AMP';
      const cmd = bot.driveTo(goal, goal.yaw);
      cmd.pass = !amped && dist(r.pose, goal) < 0.25 && rules.nearAmp(r);
      return cmd;
    }
    if (!canShoot(r) && role === 'amp' && canAmp(r) && !amped && bank < 2 && ctx.clock.mode === 'teleop') {
      if (!held()) return getNote();
      const goal = ampPose();
      const cmd = bot.driveTo(goal, goal.yaw);
      cmd.pass = dist(r.pose, goal) < 0.25 && rules.nearAmp(r);
      return cmd;
    }
    if (!canShoot(r)) {
      // AMP-only robot during AMPLIFICATION: collect the next NOTE and wait by the AMP (AMPLIFIED NOTES don't bank).
      if (!held()) return getNote();
      return bot.driveTo({ ...ampPose(), y: ampPose().y - 0.8 }, ampPose().yaw);
    }

    if (!held()) return getNote();
    // Hold fire briefly while the alliance sets up AMPLIFICATION (never hold in the last seconds).
    const hold = soon && ctx.clock.driveRemaining > 8;
    return shooting(hold);
  };

  const bot: CycleBot = new CycleBot(ctx, r, {
    accepts: (i, p) => noteOk(i, { ...p, z: 0 }),
    supply: () => supply,
    endgame,
    // On the chain with a NOTE and a TRAP mechanism: place it in the TRAP above (5 pts) [M 6.5.1].
    climbing: () => ({ shoot: r.climbPhase === 'hanging' && held() && trapCapable }),
    tactics: () => think(),
    cautious: (o) => convexOverlap(o.corners(), protectedZones[0]) || convexOverlap(o.corners(), protectedZones[1]) ||
      protectedZones.some((z) => convexOverlap(r.corners(), z)) ||
      (ctx.clock.driveRemaining < 22 && (rules.inStageZone(o, opp) || rules.inStageZone(r, opp))) || (o.isClimbing && o.elevation > 0.02) ||
      (ctx.clock.driveRemaining > 20 && dist(o.pose, C.podium(opp)) < 1.3), // G422
    // In END GAME the opponent's whole STAGE ZONE is off limits for contact (G424): give it a wide berth.
    route: (goal) => {
      const late = ctx.clock.driveRemaining < 24;
      if (late && dist(goal, C.stageCenter(r.alliance)) < 2) return goal;
      return aroundCircles(r.pose, goal, late
        ? [{ ...C.stageCenter(opp), r: 2.4 + half }, ...stageObstacles(r, [r.alliance])]
        : stageObstacles(r));
    },
    score: () => shooting(false),
  });
  return bot;
}
