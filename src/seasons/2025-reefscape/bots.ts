import { aroundCircles, CycleBot } from '@engine/ai/cycleBot';
import { NEED } from '@engine/ai/space';
import { PathGrid } from '@engine/ai/pathGrid';
import { bumpersTouch, dist } from '@engine/ai/steering';
import { TeamBrain } from '@engine/ai/team';
import type { FieldPoint } from '@engine/coords';
import type { AiChoice, SeasonContext } from '@engine/core/season';
import { stationFace } from '@engine/robot/config';
import { IDLE_COMMAND, type Robot, type RobotCommand } from '@engine/robot/robot';
import { wrapAngle } from '@engine/units';
import * as C from './constants';
import type { ReefscapeRules } from './rules';

export const REEFSCAPE_AI_STRATEGIES: AiChoice[] = [
  { id: 'auto', label: 'Adaptive', description: 'Reads the match every few seconds and switches between the plans below (see docs/AI-STRATEGY.md for the benchmarks behind each switch).' },
  { id: 'reef', label: 'Reef race', description: 'CORAL cyclers split the two CORAL STATIONS and claim different REEF faces, filling L4 first, then L3/L2 (clearing blocking ALGAE) and finally the L1 trough; an ALGAE robot clears your REEF and shoots the NET when one is available. Everyone deep-climbs.' },
  { id: 'coral', label: 'All coral', description: 'Every robot cycles CORAL; ALGAE is only knocked off when it blocks an open level.' },
  { id: 'algae', label: 'Coral + algae', description: 'One robot works ALGAE full time — clearing your REEF, collecting floor ALGAE and scoring the NET (or the PROCESSOR) — while the others cycle CORAL.' },
  { id: 'press', label: 'Reef race + press', description: 'Reef race until your L2–L4 BRANCHES are full; then one robot defends the opponents’ best CORAL cycler between their STATION and REEF (outside their protected REEF ZONE) instead of filling the 2-point trough.' },
];

export const REEFSCAPE_AI_ROLES: AiChoice[] = [
  { id: 'coral', label: 'Coral cycler', description: 'CORAL STATION → highest open BRANCH on an unclaimed REEF face.' },
  { id: 'algae', label: 'Algae', description: 'Clears ALGAE off your REEF (opening L2/L3) and scores it in the NET or PROCESSOR.' },
  { id: 'defender', label: 'Defender', description: 'Slows the opponents’ CORAL cyclers between their STATION and REEF, outside their REEF ZONE (one defender at a time, G421).' },
];

const coralCapable = (r: Robot) => !!r.config.placement?.enabled && r.config.intake.primary !== false && r.config.intake.enabled;
const algaeCapable = (r: Robot) => !!r.config.intake.secondary && (r.config.options?.net || !!r.config.processor?.enabled);

function planRoles(team: TeamBrain): Map<number, string> {
  const roles = new Map<number, string>();
  const free: Robot[] = [];
  for (const r of team.members) {
    const ordered = team.orderedRole(r);
    if (ordered !== 'auto') roles.set(r.id, ordered);
    else if (r === team.ctx.playerRobot) roles.set(r.id, coralCapable(r) ? 'coral' : 'algae');
    else free.push(r);
  }
  for (const r of free) roles.set(r.id, coralCapable(r) ? 'coral' : 'algae');
  const taken = [...roles.values()].includes('algae');
  if (!taken && team.strategy !== 'coral') {
    // The algae robot: the one that can score ALGAE, ideally one that is weakest at CORAL.
    const candidates = free.filter(algaeCapable).sort((a, b) => (a.config.placement?.maxLevel ?? 0) - (b.config.placement?.maxLevel ?? 0) || b.station - a.station);
    const dedicated = team.strategy === 'algae' || candidates.some((r) => !coralCapable(r));
    // Counts the driver: with a human on CORAL the alliance still has three robots, and the ALGAE is worth 25-30 points.
    const enough = team.members.length >= 3 && free.length >= 2;
    if (candidates[0] && (dedicated || enough)) roles.set(candidates[0].id, 'algae');
  }
  return roles;
}

/** Our L2-L4 BRANCHES are all taken: only the 2-point trough is left for CORAL. */
export function reefSaturated(rules: ReefscapeRules, a: 'blue' | 'red'): boolean {
  return [2, 3, 4].every((level) => [0, 1, 2, 3, 4, 5].every((f) => [0, 1].every((b) => rules.occupied(a, level, f, b))));
}

/**
 * Adaptive plan for 'auto' (docs/AI-STRATEGY.md): Reef race. Pressing the opponents once our high BRANCHES are full
 * benchmarked worse (−25 a match), and the coral-only / dedicated-ALGAE variants were within noise; Reef race already
 * brings an ALGAE robot in when the alliance has three bots. The radio still calls out each level filling up.
 */
function adaptReefscape(_team: TeamBrain, _rules: ReefscapeRules): { id: string; reason: string } | null {
  return { id: 'reef', reason: 'filling the high BRANCHES first' };
}

interface ReefPlan {
  faces: Map<number, { face: number; until: number }>;
  stations: Map<number, number>;
  cages: Map<number, number>;
}

export function createReefscapeBot(ctx: SeasonContext, rules: ReefscapeRules, r: Robot): CycleBot {
  const team = TeamBrain.for(ctx, r.alliance);
  team.usePlanner(planRoles);
  team.useAdapter('reef', (t) => adaptReefscape(t, rules), REEFSCAPE_AI_STRATEGIES);
  const plan = team.memo<ReefPlan>('reef', () => ({ faces: new Map(), stations: new Map(), cages: new Map() }));
  const now = () => ctx.clock.elapsed;
  const center = C.reefCenter(r.alliance);
  const half = Math.max(r.footprint.length, r.footprint.width) / 2;
  const reef = { ...center, r: C.REEF_APOTHEM / Math.cos(Math.PI / 6) + half + 0.1 };
  const oppReef = { ...C.reefCenter(r.alliance === 'blue' ? 'red' : 'blue'), r: reef.r };
  const dockDistance = r.footprint.length / 2 + 0.02;
  const coralHeld = () => r.held.some((i) => i < C.CORAL_COUNT);
  const algaeHeld = () => r.held.some((i) => i >= C.CORAL_COUNT);
  const maxLevel = r.config.placement?.maxLevel ?? 0;
  const opp = r.alliance === 'blue' ? 'red' : 'blue';
  const fromWall = (x: number) => (r.alliance === 'blue' ? x : C.FIELD_LENGTH - x);
  const oppCages = [1, 2, 3].map((s) => ({ ...C.cage(opp, s), r: 0.35 + half }));
  /** Until when to stay away from a face, STATION, CAGE or NET slot that a robot is blocking. */
  const avoiding = new Map<string, number>();
  const avoided = (key: string) => (avoiding.get(key) ?? 0) > now();
  let netShift = 0;
  /** A robot standing still there that isn't one of our bots (they claim their faces): nobody else fits. */
  const parkedAt = (q: FieldPoint, reach: number) => ctx.robots.some((o) => o !== r && !(o.controller === 'bot' && o.alliance === r.alliance) && !o.isClimbing && o.speed < 0.6 && dist(o.pose, q) < reach);
  /** Points a drive to `q` loses to an opponent or our driver standing in the way: another face may be wide open. */
  const obstructed = (q: FieldPoint): number => {
    const p = r.pose, dx = q.x - p.x, dy = q.y - p.y, len2 = dx * dx + dy * dy || 1;
    return ctx.robots.some((o) => {
      if (o === r || o.isClimbing || (o.controller === 'bot' && o.alliance === r.alliance) || dist(o.pose, p) > 2.5) return false;
      const t = ((o.pose.x - p.x) * dx + (o.pose.y - p.y) * dy) / len2;
      return t > 0 && Math.hypot(p.x + dx * Math.min(t, 1) - o.pose.x, p.y + dy * Math.min(t, 1) - o.pose.y) < half * 2 + 0.2;
    }) ? 1.5 : 0;
  };
  /** Our human driver is at this CAGE approach (climbing it, or parked there), nearer than we are: it is theirs. */
  const driverAt = (q: FieldPoint) => team.members.some((o) => o !== r && o.controller === 'player' && !o.isClimbing && o.speed < 1 && dist(o.pose, q) < Math.min(0.75, dist(r.pose, q)));
  /** Toward the BARGE from our side (+x for blue). */
  const dir = Math.cos(C.sideYaw(r.alliance, 0));
  const ways = new PathGrid(C.FIELD_LENGTH, C.FIELD_WIDTH);
  let surveyAt = 0;
  /** The ways to our CAGES, with the robot turned `yaw` as it will be there: round the REEFS, the BARGE's far side and whoever is standing about. */
  const surveyCages = (yaw: number) => {
    const still = ctx.robots.filter((o) => o !== r && o.speed < 0.4);
    const mid = C.FIELD_LENGTH / 2, near = mid - dir * (half + 0.35);
    const ours = [1, 2, 3].map((s) => C.cage(r.alliance, s));
    ways.solve(r.pose, (q) => {
      let c = 0;
      if (q.x < half || q.x > C.FIELD_LENGTH - half || q.y < half || q.y > C.FIELD_WIDTH - half) c += 20;
      if (dist(q, reef) < reef.r || dist(q, oppReef) < oppReef.r) c += 20;
      // Under the BARGE: only as the way back from the far side, past our own CAGES (theirs are a G418 foul).
      if ((q.x - near) * dir > 0) {
        c += 0.3;
        if (oppCages.some((o) => dist(q, o) < o.r) || Math.abs(q.x - mid) < half + C.TRUSS.half && Math.abs(q.y - C.FIELD_WIDTH / 2) < half + C.TRUSS.half) c += 20;
        if (ours.some((o) => dist(q, o) < half + C.CAGE_SIZE / 2)) c += 1;
      }
      for (const o of still) if (Math.abs(o.pose.x - q.x) < 1.5 && Math.abs(o.pose.y - q.y) < 1.5 && bumpersTouch({ ...q, yaw }, r.footprint, o.pose, o.footprint, 0.06)) c += 8;
      return c;
    });
  };
  let freeing = { until: -1, side: 1 };
  const speed = () => Math.max(1, r.config.maxSpeed * 0.7);

  /** Heading that points the robot's station funnel at a STATION whose opening faces `openingYaw` (field-out): back-funnel robots face away, front-funnel robots (2910's claw) face it. */
  const stationYaw = (openingYaw: number) => (!r.config.intake.station ? openingYaw + Math.PI + r.intakeYawOffset : openingYaw + Math.PI - stationFace(r.config).yaw);

  /** CORAL STATION: split the two between teammates (closest free one), dock squarely at its mouth. */
  const supplyPose = () => {
    const sts = C.stations(r.alliance);
    let k = plan.stations.get(r.id);
    const others = new Set([...plan.stations].filter(([id]) => id !== r.id && team.members.some((o) => o.id === id && coralCapable(o) && !o.isClimbing)).map(([, s]) => s));
    if (k === undefined || (others.has(k) && others.size < 2)) {
      const order = [0, 1].sort((a, b) => dist(r.pose, sts[a]) - dist(r.pose, sts[b]));
      const open = order.filter((s) => !avoided(`station:${s}`));
      k = open.find((s) => !others.has(s)) ?? open[0] ?? order[0];
      plan.stations.set(r.id, k);
    }
    const st = sts[k];
    return { x: st.x + Math.cos(st.yaw) * dockDistance, y: st.y + Math.sin(st.yaw) * dockDistance, yaw: stationYaw(st.yaw) };
  };
  const approach = (f: number, extra = 0.25): FieldPoint => {
    const yaw = C.sideYaw(r.alliance, f * Math.PI / 3);
    return { x: center.x + Math.cos(yaw) * (reef.r + extra), y: center.y + Math.sin(yaw) * (reef.r + extra) };
  };
  const faceFree = (f: number) => ![...plan.faces].some(([id, c]) => id !== r.id && c.face === f && c.until > now() && team.members.some((o) => o.id === id));
  const openAt = (level: number, f: number) => level === 1 || (!rules.blocked(r.alliance, level, f) && [0, 1].some((b) => !rules.occupied(r.alliance, level, f, b)));
  const pts = (level: number) => C.CORAL_TELEOP[level];

  /** Best (face, level): points earned minus the time to get there, on a face no teammate has claimed. */
  const chooseTarget = (): { face: number; level: number; clear: boolean } | null => {
    let best: { face: number; level: number; clear: boolean; value: number } | null = null;
    for (let f = 0; f < 6; f++) {
      const travel = dist(r.pose, approach(f)) / speed();
      if (avoided(`face:${f}`)) continue;
      const claimPenalty = faceFree(f) && !parkedAt(approach(f, -0.1), 0.9) ? 0 : 3;
      const around = obstructed(approach(f));
      for (let level = maxLevel; level >= 1; level--) {
        if ((badSpot.get(`${f}:${level}`) ?? 0) > now()) continue;
        let value: number, clear = false;
        if (openAt(level, f)) value = pts(level);
        else if (level > 1 && rules.blocked(r.alliance, level, f) && [0, 1].some((b) => !rules.occupied(r.alliance, level, f, b))) {
          // Knock the ALGAE off first (a couple of seconds) to open two BRANCHES at this level.
          value = pts(level) - 1.2; clear = true;
        } else continue;
        value -= travel * 0.45 + claimPenalty + around;
        if (!best || value > best.value) best = { face: f, level, clear, value };
        break; // the highest open level on this face is the one worth comparing
      }
    }
    return best;
  };

  /** What the bot is driving to, for `onBlocked`. */
  let heading: string | null = null;
  let target: { face: number; level: number; clear: boolean } | null = null;
  // A spot we couldn't line up on (CORAL on the carpet against the REEF, traffic) is avoided for a while.
  const badSpot = new Map<string, number>();
  let trying: { key: string; since: number } | null = null;
  const giveUp = (key: string) => {
    if (!trying || trying.key !== key) { trying = { key, since: now() }; return false; }
    if (now() - trying.since < 3) return false;
    trying = null;
    target = null;
    return true;
  };
  let retargetAt = 0;
  const placeCoral = (): RobotCommand => {
    if (!target || now() >= retargetAt || !openAt(target.level, target.face) && !target.clear) {
      target = chooseTarget();
      retargetAt = now() + 0.4;
    }
    if (!target) return bot.driveTo(supplyPose());
    plan.faces.set(r.id, { face: target.face, until: now() + 1.5 });
    heading = `face:${target.face}`;
    if (C.nearestFace(r.alliance, r.pose) !== target.face || dist(r.pose, center) > reef.r + 0.8) return { scoringLevel: target.level, ...bot.driveTo(approach(target.face), C.sideYaw(r.alliance, target.face * Math.PI / 3) + Math.PI) };
    if (target.clear && rules.blocked(r.alliance, target.level, target.face)) {
      // Raise the elevator into the ALGAE until it falls (or is taken, with an ALGAE intake).
      const pose = rules.alignPose(r, target.level === 3 ? 4 : Math.min(maxLevel, 3)) ?? { ...approach(target.face, 0), yaw: C.sideYaw(r.alliance, target.face * Math.PI / 3) + Math.PI };
      const cmd = bot.driveTo(pose, pose.yaw);
      cmd.algaeMode = true; cmd.intake = true;
      team.say(r, 'Clearing ALGAE off the REEF', `clear:${r.id}`, 20);
      return cmd;
    }
    let level = target.level;
    while (level > 1 && !openAt(level, target.face)) level--;
    const pose = rules.alignPose(r, level);
    if (!pose) return bot.driveTo(supplyPose());
    const face = target.face;
    // Same CORAL, same spot, still not placed after 3 s near it: try somewhere else.
    if (dist(r.pose, pose) < 0.5 && giveUp(`${face}:${level}:${r.held.find((i) => i < C.CORAL_COUNT)}`)) {
      badSpot.set(`${face}:${level}`, now() + 8);
      return bot.driveTo(approach(face, 0.6));
    }
    const cmd = bot.driveTo(pose, pose.yaw);
    cmd.scoringLevel = level;
    cmd.shoot = dist(r.pose, pose) < (r.config.autoAlign ? 0.25 + (r.config.placement!.raiseGap ?? 0) : 0.25) && (r.config.autoAlign || (dist(r.pose, pose) < 0.04 && Math.abs(wrapAngle(pose.yaw - r.pose.yaw)) < 0.03));
    return cmd;
  };

  // ALGAE robot: clear our REEF (never the opponent's — that would open their levels), take floor ALGAE, score it.
  const netSpot = () => {
    const pose = rules.netPose(r);
    const net = C.netCenter(r.alliance);
    const y = (k: number) => net.y + ((r.station + netShift + k) % 3 - 1) * 1.1;
    // Somebody parked there: one of the other two.
    const shift = pose ? [0, 1, 2].find((k) => !parkedAt({ x: pose.x, y: y(k) }, 1)) ?? 0 : 0;
    return pose ? { ...pose, y: y(shift), moved: shift + netShift > 0 } : { x: net.x + (r.alliance === 'blue' ? -1.9 : 1.9), y: net.y, yaw: r.alliance === 'blue' ? 0 : Math.PI, moved: false };
  };
  const scoreAlgae = (): RobotCommand => {
    if (r.config.options?.net) {
      const spot = netSpot();
      heading = 'net';
      const cmd = bot.driveTo(spot, spot.yaw);
      cmd.shoot = dist(r.pose, spot) < (r.config.autoAlign ? 1.2 : .04) && Math.abs(wrapAngle(spot.yaw-r.pose.yaw)) < (r.config.autoAlign ? .6 : .03);
      // NET auto-align lines up wherever we press it: not before we are past the robot that had our spot.
      if (spot.moved && Math.abs(spot.y - r.pose.y) > 0.3) cmd.shoot = false;
      if(coralHeld()){cmd.pass=cmd.shoot;cmd.shoot=false;}
      return cmd;
    }
    const proc = C.processor(r.alliance);
    const goal = { x: proc.x, y: proc.y + (proc.y < 1 ? dockDistance + 0.05 : -dockDistance - 0.05) };
    const cmd = bot.driveTo(goal, Math.atan2(proc.y - goal.y, 0) + (r.config.placement!.processorSide === 'back' ? Math.PI : 0));
    cmd.pass = dist(r.pose, goal) < 0.3;
    return cmd;
  };
  const floorAlgae = (): FieldPoint | null => {
    let best: FieldPoint | null = null, cost = Infinity;
    for (let i = C.CORAL_COUNT; i < C.CORAL_COUNT + C.ALGAE_COUNT; i++) {
      if (ctx.pool.state[i] !== 'field') continue;
      const p = ctx.frame.toField(ctx.pool.position(i));
      if (p.z > 0.5 || p.x < 0.4 || p.x > C.FIELD_LENGTH - 0.4 || p.y < 0.4 || p.y > C.FIELD_WIDTH - 0.4) continue;
      // Our side of the BARGE only: past it are the opponent's CAGES (G418) and REEF ZONE (G427).
      if (fromWall(p.x) > C.FIELD_LENGTH / 2 - C.BARGE_ZONE_DEPTH / 2 - half - 0.2) continue;
      const d = dist(r.pose, p);
      if (d < cost) { cost = d; best = p; }
    }
    return best;
  };
  const algaeWork = (): RobotCommand | null => {
    if (algaeHeld()) return scoreAlgae();
    if (!r.config.intake.secondary) return null;
    // Our REEF ALGAE first: it also opens L2/L3 for the CORAL cyclers.
    const faces = [0, 1, 2, 3, 4, 5].filter((f) => rules.reefAlgae(r.alliance, f) && C.stagedAlgaeLevel(f) <= Math.max(3, maxLevel) && faceFree(f) && !avoided(`face:${f}`));
    faces.sort((a, b) => dist(r.pose, approach(a)) - dist(r.pose, approach(b)));
    const f = faces[0];
    if (f !== undefined) {
      plan.faces.set(r.id, { face: f, until: now() + 1.5 });
      heading = `face:${f}`;
      const yaw = C.sideYaw(r.alliance, f * Math.PI / 3);
      if (C.nearestFace(r.alliance, r.pose) !== f || dist(r.pose, center) > reef.r + 0.8) return bot.driveTo(approach(f), yaw + Math.PI);
      const goal = { x: center.x + Math.cos(yaw) * (C.REEF_APOTHEM + r.footprint.length / 2 + 0.05), y: center.y + Math.sin(yaw) * (C.REEF_APOTHEM + r.footprint.length / 2 + 0.05) };
      const cmd = bot.driveTo(goal, yaw + Math.PI);
      cmd.algaeMode = true;
      cmd.intake = true;
      team.say(r, 'Pulling ALGAE off our REEF', `algae:${r.id}`, 25);
      return cmd;
    }
    const p = floorAlgae();
    if (p) {
      // Arrive with the ALGAE mouth (which can be on another face than the CORAL one) toward it.
      const cmd = bot.driveTo(p, Math.atan2(p.y - r.pose.y, p.x - r.pose.x) + r.algaeIntakeYawOffset);
      cmd.intake = true;
      cmd.algaeMode = true;
      return cmd;
    }
    return null;
  };

  const stationIntake = r.config.intake.station !== false;
  /** A CORAL lying (or hung up in the CHUTE) right at our bumper without being taken: the dock needs a nudge. */
  const pieceStuckNear = (): boolean => {
    for (let i = 0; i < C.CORAL_COUNT; i++) {
      if (ctx.pool.state[i] !== 'field') continue;
      const p = ctx.frame.toField(ctx.pool.position(i));
      if (Math.hypot(p.x - r.pose.x, p.y - r.pose.y) < half + 0.6 && ctx.pool.velocity(i).y ** 2 + ctx.pool.velocity(i).x ** 2 < 0.05) return true;
    }
    return false;
  };
  /** Our human player has no CORAL left to drop: station feeding is over, so only the carpet has any (checked twice a second). */
  let dryAt = -1, dry = false;
  const stationDry = (): boolean => {
    if (now() >= dryAt) { dry = ctx.pool.countIn('reserve', `station:${r.alliance}`) === 0; dryAt = now() + 0.5; }
    return dry;
  };
  /** Nearest CORAL lying on the carpet on our side that a ground intake can reach (none without one). */
  const groundCoral = (): FieldPoint | null => {
    // Robots with a station intake are faster taking CORAL from the human player (benchmarks: chasing loose CORAL
    // halved their AUTO), so they only live off the carpet once the station has nothing left to drop.
    if (r.config.intake.ground === false || coralHeld() || (stationIntake && !stationDry())) return null;
    let best: FieldPoint | null = null, cost = Infinity;
    for (let i = 0; i < C.CORAL_COUNT; i++) {
      if (ctx.pool.state[i] !== 'field') continue;
      const p = ctx.frame.toField(ctx.pool.position(i));
      if (p.z > 0.3 || p.x < 0.35 || p.x > C.FIELD_LENGTH - 0.35 || p.y < 0.35 || p.y > C.FIELD_WIDTH - 0.35) continue;
      if (fromWall(p.x) > C.FIELD_LENGTH / 2 - C.BARGE_ZONE_DEPTH / 2 - half - 0.2) continue;
      // CORAL tight against our REEF base can't be reached by a floor intake.
      if (dist(p, center) < C.REEF_APOTHEM + 0.25) continue;
      const d = dist(r.pose, p);
      if (d < cost) { cost = d; best = p; }
    }
    return best;
  };

  const announce = () => {
    for (const level of [4, 3, 2]) {
      const full = [0, 1, 2, 3, 4, 5].every((f) => [0, 1].every((b) => rules.occupied(r.alliance, level, f, b)));
      if (full) { team.say(null, `L${level} is full${level > 2 ? ` — L${level - 1} next` : ' — trough and ALGAE now'}`, `full${level}`, 9999); }
    }
  };

  const oppReefZone = (o: Robot) => C.inReefZone(o.alliance, o.pose, o.footprint.length, o.footprint.width) || rules.inBargeZone(o);
  /** Slow their best CORAL cycler between its STATION and REEF; hang back while it is inside its protected zones. */
  const defend = (): RobotCommand | null => {
    const top = team.scout.topScorer();
    const targets = team.opponents.filter((o) => !o.isClimbing && !o.tippedOver && o.config.placement?.enabled);
    targets.sort((a, b) => Number(b.held.some((i) => i < C.CORAL_COUNT)) - Number(a.held.some((i) => i < C.CORAL_COUNT)) || Number(b === top) - Number(a === top) || dist(r.pose, a.pose) - dist(r.pose, b.pose));
    const t = targets[0];
    if (!t) return null;
    team.say(r, `Defending ${team.label(t).replace('You', 'the driver')}`, `def:${r.id}:${t.id}`, 15);
    const goal = C.reefCenter(opp);
    if (oppReefZone(t)) {
      const d = dist(t.pose, goal) || 1, stand = C.REEF_ZONE_APOTHEM + half + 0.6;
      return bot.driveTo({ x: goal.x + (t.pose.x - goal.x) / d * stand, y: goal.y + (t.pose.y - goal.y) / d * stand });
    }
    return bot.defend(t, goal);
  };
  /** On 'press' one robot (never more: G421) turns defender once only the trough is left. */
  const presser = () => team.members.filter((o) => o.controller === 'bot' && !o.isClimbing && team.role(o) !== 'algae').sort((a, b) => b.station - a.station)[0];

  const think = (): RobotCommand => {
    heading = null;
    rules.plannedTargets.delete(r.id); // the BRANCH held for the AUTO preload
    if (r.isClimbing) return { ...IDLE_COMMAND };
    announce();
    const role = bot.role;
    if (ctx.clock.mode === 'teleop' && (role === 'defender' || (team.strategy === 'press' && reefSaturated(rules, r.alliance) && presser() === r))) {
      const d = defend();
      if (d) { if (!coralHeld()) d.intake = false; return d; }
    }
    // A buffered CORAL cannot enter a shared tool until ALGAE leaves it.
    if (coralHeld() && algaeHeld() && r.config.options?.coralBuffer && (r.config.options?.net || r.config.processor?.enabled)) return scoreAlgae();
    if (coralHeld() && maxLevel > 0) return placeCoral();
    if (role === 'algae' || !coralCapable(r)) {
      const w = algaeWork();
      if (w) return w;
    }
    // Holding ALGAE we can score: do it on the way (it can't be dropped for free).
    if (algaeHeld() && (r.config.options?.net || r.config.processor?.enabled)) return scoreAlgae();
    if (!coralCapable(r)) return bot.driveTo(netSpot());
    // Collect CORAL. A ground intake grabs any loose CORAL on our side first (dropped, missed, knocked off).
    const loose = groundCoral();
    if (loose) {
      const yaw = Math.atan2(loose.y - r.pose.y, loose.x - r.pose.x) + r.intakeYawOffset;
      const cmd = bot.driveTo(loose, dist(r.pose, loose) < 2.5 ? yaw : undefined, undefined, 0.3);
      cmd.intake = true;
      // A floor intake that scores L1 itself keeps the CORAL when that is where it is going.
      cmd.scoringLevel = chooseTarget()?.level ?? maxLevel;
      return cmd;
    }
    const pose = supplyPose();
    heading = `station:${plan.stations.get(r.id)}`;
    if (stationIntake) {
      // Docked and nothing coming (CORAL hung up in the CHUTE against our bumper): back off and re-dock.
      const st = C.stations(r.alliance)[plan.stations.get(r.id) ?? 0];
      const away = { x: pose.x + Math.cos(st.yaw) * 0.6, y: pose.y + Math.sin(st.yaw) * 0.6 };
      const nudge = bot.redock(dist(r.pose, pose) < 0.25 && pieceStuckNear(), away, pose.yaw);
      if (nudge) { nudge.intake = true; return nudge; }
    }
    if (!stationIntake) {
      // No station intake (floor-pickup robots like 1690 WHISPER): hold a little off the CORAL STATION, intake
      // toward it, so the human player's CORAL drops onto the carpet in front of us; then drive over it.
      const st = C.stations(r.alliance)[plan.stations.get(r.id) ?? 0];
      const back = 0.55 + half;
      const wait = { x: st.x + Math.cos(st.yaw) * back, y: st.y + Math.sin(st.yaw) * back };
      const cmd = bot.driveTo(wait, st.yaw + Math.PI + r.intakeYawOffset);
      cmd.intake = true;
      cmd.scoringLevel = chooseTarget()?.level ?? maxLevel;
      return cmd;
    }
    const cmd = bot.driveTo(pose, pose.yaw);
    cmd.intake = true;
    return cmd;
  };

  const bot: CycleBot = new CycleBot(ctx, r, {
    accepts: (i, p) => i < C.CORAL_COUNT && r.config.intake.ground !== false && dist(p, r.pose) < 2.5 && !coralHeld(),
    supply: () => supplyPose(),
    route: (goal) => bot.planned ? goal : aroundCircles(r.pose, goal, dist(goal, reef) < reef.r + 0.4 ? [oppReef, ...oppCages] : [reef, oppReef, ...oppCages]),
    // G427: an opponent in its own BARGE ZONE or REEF ZONE is protected; G428: so is a climbing one.
    cautious: (o) => rules.inBargeZone(o) || C.inReefZone(o.alliance, o.pose, o.footprint.length, o.footprint.width) || o.isClimbing,
    endgame: () => {
      if (!r.config.climber.maxLevel) return null;
      const climb = r.config.climber.secondsToClimb ?? r.config.climber.secondsPerLevel * 2;
      const left = ctx.clock.driveRemaining;
      if (left > 20) return null;
      const options = rules.cageApproaches(r).filter((o) => !o.occupied);
      if (!options.length) return null;
      if (now() >= surveyAt) { surveyAt = now() + 0.25; surveyCages(options[0].yaw); }
      // Line up a little short of the CAGE, unless somebody stands there: then come at it from the side that is open.
      const line = (o: FieldPoint) => { const q = { x: o.x - dir * 0.6, y: o.y }; return ways.free(q) ? q : o; };
      // Each climber takes its own CAGE, chosen when it leaves for it (the quickest one to reach then) and kept. A partner's
      // driver makes no claims: one that gets to our CAGE first has it, and there is a CAGE for everyone.
      const claimed = (s: number) => [...plan.cages].some(([id, c]) => id !== r.id && c === s && team.members.some((o) => o.id === id && o.controller === 'bot' && !o.tippedOver));
      const cost = (o: typeof options[number]) => ways.cost(line(o)) + (driverAt(o) ? 20 : 0) + (avoided(`cage:${o.slot}`) ? 10 : 0);
      const free = options.filter((o) => !claimed(o.slot)).sort((a, b) => cost(a) - cost(b));
      let goal = free.find((o) => o.slot === plan.cages.get(r.id));
      if (!goal || cost(goal) > cost(free[0]) + 5) goal = free[0];
      if (!goal || left > Math.max(ways.cost(line(goal)) / speed() + climb + 5, 12)) return null;
      plan.cages.set(r.id, goal.slot);
      heading = `cage:${goal.slot}`;
      bot.need = NEED.urgent;
      bot.needs = 'my CAGE';
      team.say(r, `Taking CAGE ${goal.slot + 1}`, `cage:${r.id}`, 30);
      // Come in square from our side of the BARGE so the cage swings into the climber, not the bumper corner. Which way the
      // robot faces doesn't say where that is: plenty of climbers are on the back or a side.
      const back = (goal.x - r.pose.x) * dir, turn = Math.abs(wrapAngle(goal.yaw - r.pose.yaw));
      const lined = Math.abs(r.pose.y - goal.y) < 0.12 + 0.3 * Math.max(0, back) && back < 1.2 && (back < 0.3 || turn < 0.5);
      bot.planned = true;
      // Our CAGE got past us (we came from the far side, or brushed it in passing) and leans on our flank: step out and
      // aside until it swings free.
      const cage = rules.refs.cages[r.alliance][goal.slot], hangs = cage.fieldPosition();
      if (dist(r.pose, goal) < 0.35 && cage.swing() > 0.35 && (hangs.x - r.pose.x) * dir < 0.25) freeing = { until: now() + 1, side: goal.slot === 0 ? Math.sign(C.FIELD_WIDTH / 2 - goal.y) : Math.sign(r.pose.y - hangs.y) || 1 };
      if (now() < freeing.until) return bot.driveTo({ x: goal.x - dir * 0.9, y: goal.y + freeing.side * 1.1 }, goal.yaw);
      const cmd = bot.driveTo(lined ? goal : ways.next(r.pose, line(goal)), goal.yaw, undefined, lined ? undefined : 0.6);
      if (dist(r.pose, goal) < 0.3 && turn < 0.5) cmd.climb = r.config.climber.maxLevel;
      return cmd;
    },
    // No `yieldToDriver`: its wide berth froze bots beside the driver (docs/AI-STRATEGY.md, "Bots around the driver in REEFSCAPE").
    // They still dodge the driver and step out of their lane (CycleBot.makeRoom).
    // Somebody is parked on our spot or defending it: there are five other faces and another STATION. Go there.
    onBlocked: (by, goal) => {
      const until = now() + 4;
      if (r.isClimbing) return;
      if (heading?.startsWith('cage:')) { if (by.speed < 0.5 && dist(by.pose, goal) < 1.2) avoiding.set(heading, until); return; }
      if (heading?.startsWith('face:')) { plan.faces.delete(r.id); target = null; }
      if (heading?.startsWith('station:')) plan.stations.delete(r.id);
      if (heading === 'net') netShift = (netShift + 1) % 3;
      else if (heading) avoiding.set(heading, until);
    },
    tactics: () => think(),
    score: () => placeCoral(),
  });
  return bot;
}
