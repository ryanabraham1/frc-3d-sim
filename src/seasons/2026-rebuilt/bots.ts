import { aroundCircles, clusterCounts, CycleBot } from '@engine/ai/cycleBot';
import { dist, routeThroughBands, turnToward } from '@engine/ai/steering';
import { aiOrders, TeamBrain } from '@engine/ai/team';
import type { FieldPoint, FieldPose } from '@engine/coords';
import type { AiChoice, AutoPilot, SeasonContext } from '@engine/core/season';
import { IDLE_COMMAND, type Robot, type RobotCommand } from '@engine/robot/robot';
import { clamp, wrapAngle } from '@engine/units';
import { BANDS } from './autopilot';
import * as C from './constants';
import { dir, side, towerSlots } from './field';
import type { RebuiltRules } from './rules';
import { routeRebuiltTraffic } from './traffic';

export const REBUILT_AI_STRATEGIES: AiChoice[] = [
  { id: 'auto', label: 'Adaptive', description: 'Reads how the opponents (you) play and counters it: a defender on you when you are carrying your alliance past them, Press when they fall behind, otherwise everyone scores (Einstein: Shift control, Normal/Hard: Press). Drops defense that is not working.' },
  { id: 'shift', label: 'Shift control', description: 'Everyone scores: fill hoppers while your HUB is inactive, stage at the zone line, dump the moment it lights up, then climb as high as possible.' },
  { id: 'press', label: 'Press', description: 'Shift control, but a robot that is already full while your HUB is inactive goes and contests the opponents’ best shooter until it is time to come back.' },
  { id: 'stockpile', label: 'Stockpile', description: 'A dedicated feeder stays in the NEUTRAL ZONE lobbing FUEL into your zone all match; scorers shoot from the pile.' },
  { id: 'defense', label: 'Lockdown', description: 'A dedicated defender contests the opponents’ best shooter whenever their HUB is active.' },
];

export const REBUILT_AI_ROLES: AiChoice[] = [
  { id: 'scorer', label: 'Scorer', description: 'Collects to a full hopper, stages at the zone line and scores during active shifts.' },
  { id: 'feeder', label: 'Feeder', description: 'Works the NEUTRAL ZONE, intaking and lobbing FUEL into your ALLIANCE ZONE for the scorers.' },
  { id: 'defender', label: 'Defender', description: 'Scores during your active shifts and contests opponent shooters during theirs.' },
];

/** Robots fit for the scoring role first: biggest hopper × fire rate. */
const scoringPower = (r: Robot) => r.config.hopperCapacity * r.config.launcher.rate * (r.config.launcher.enabled ? 1 : 0);

function planRoles(team: TeamBrain): Map<number, string> {
  const roles = new Map<number, string>();
  const robots = team.members;
  const free: Robot[] = [];
  for (const r of robots) {
    const ordered = team.orderedRole(r);
    if (ordered !== 'auto') roles.set(r.id, ordered);
    else if (r === team.ctx.playerRobot) roles.set(r.id, 'scorer');
    else free.push(r);
  }
  free.sort((a, b) => scoringPower(a) - scoringPower(b));
  const taken = (role: string) => [...roles.values()].includes(role);
  for (const r of free) roles.set(r.id, 'scorer');
  const weakest = free[0];
  if (weakest && robots.length >= 3) {
    if (team.strategy === 'stockpile' && !taken('feeder')) roles.set(weakest.id, 'feeder');
    if (team.strategy === 'defense' && !taken('defender')) roles.set(weakest.id, 'defender');
  }
  return roles;
}

/**
 * The plan follows how the other alliance (usually the human driver) is playing, re-read every couple of seconds from
 * the scout: a driver who defends us gets a feeder so our scorers stay home, a driver carrying their alliance gets a
 * defender on them (unless our defense has been failing), and an alliance falling behind presses harder. A pick is kept
 * at least 15 s so the robots aren't thrashing between plans.
 */
function adaptRebuilt(team: TeamBrain): { id: string; reason: string } | null {
  const memo = team.memo('adapt', () => ({ id: '', at: -99 }));
  const now = team.ctx.clock.elapsed;
  const pick = choosePlan(team);
  if (memo.id && pick.id !== memo.id && now - memo.at < 15) return null;
  if (pick.id !== memo.id) { memo.id = pick.id; memo.at = now; }
  return pick;
}

function choosePlan(team: TeamBrain): { id: string; reason: string } {
  const { score } = team.ctx;
  const them = team.alliance === 'blue' ? 'red' : 'blue';
  const pts = (r: Robot) => Object.values(score.robots[r.id]?.points ?? {}).reduce((a, b) => a + b, 0);
  const driver = team.opponents.find((o) => o.controller === 'player');
  const name = (r: Robot) => team.label(r).replace('You', 'the driver');
  const failing = team.memo('defenseFailing', () => ({ until: -1 })).until > team.ctx.clock.elapsed;
  const early = team.ctx.clock.elapsed < 35;
  const margin = team.scout.margin();
  // Benchmarked (all-AI, seeds 5-7): every robot scoring beats a feeder or a dedicated defender by ~150 points, so
  // scoring is the default and defense is only worth it against one robot carrying an alliance that is beating us.
  if (failing) return { id: 'shift', reason: 'our defense isn\'t slowing them down: out-score them instead' };
  const carrier = driver && pts(driver) / Math.max(1, score.total(them)) > 0.55 && pts(driver) > 25 ? driver : null;
  if (!early && carrier && margin < -20 && team.members.length >= 3) {
    return { id: 'defense', reason: `${name(carrier)} is carrying their alliance: one of us shadows them during their shifts` };
  }
  if (!early && margin < -30) return { id: 'press', reason: 'behind: full robots contest their shooters while our HUB is off' };
  if (team.skill === 'einstein') return { id: 'shift', reason: 'everyone fills up and dumps in our windows; full robots feed the zone' };
  const top = team.scout.topScorer();
  return { id: 'press', reason: `full robots hound ${top ? name(top) : 'their best shooter'} while our HUB is off` };
}

/** Turrets shoot from anywhere in the zone this far from the HUB center (m) [EST: steep close-in shots clip the rim; far ones scatter]. */
const SHOT_MIN = 1.9, SHOT_MAX = 4.6;
/** Chassis-aimed stances: anywhere on this ring around the HUB, nearest to where the robot already is (m). */
const STANCE_MIN = 1.8, STANCE_MAX = 3.3;

/** Fresh HUB FUEL closer than this (m) turns a Hard bot's intake off (G408). 2.6 m (the stance check) cost ~65 FUEL a match. */
const CATCH_RADIUS = 1.2;
/** m/s along x a robot keeps while on a BUMP. Measured: every archetype high-centers on the crest at 0.5 m/s, none at 1 m/s. */
const BUMP_PACE = 1.6;

interface RebuiltPlan {
  /** Last hub state announced on the radio. */
  announced: string;
}

/** Einstein bots on a FUEL routine play AUTO with their TELEOP brain (which stays on its own half in AUTO). */
export function eliteAuto(ctx: SeasonContext, r: Robot, routine: string): boolean {
  const legacy = (globalThis as { __rebuiltLegacyAi?: string }).__rebuiltLegacyAi;
  return r.controller === 'bot' && (routine === 'shoot-collect' || routine === 'shoot-depot') && r.config.intake.ground !== false &&
    aiOrders(ctx.settings, r.alliance).skill === 'einstein' && legacy !== r.alliance && legacy !== 'both';
}

export function createRebuiltEliteAuto(ctx: SeasonContext, rules: RebuiltRules, r: Robot): AutoPilot {
  const bot = createRebuiltBot(ctx, rules, r);
  const half = Math.max(r.footprint.length, r.footprint.width) / 2;
  const pilot: AutoPilot & { readonly note: string } = {
    get note() { return bot.note; },
    update(dt: number): RobotCommand {
      const cmd = bot.update(dt);
      // G403: brake so the robot can always stop with its bumpers short of the CENTER LINE, whatever it is chasing.
      const d = dir(r.alliance), room = d * (C.CENTER_X - r.pose.x) - half - 0.12;
      const vMax = Math.sqrt(2 * r.config.maxAccel * 0.35 * Math.max(0, room));
      if (d * cmd.vx > vMax) cmd.vx = d * vMax;
      return cmd;
    },
  };
  return pilot;
}

export function createRebuiltBot(ctx: SeasonContext, rules: RebuiltRules, r: Robot): CycleBot {
  const team = TeamBrain.for(ctx, r.alliance);
  team.usePlanner(planRoles);
  team.useAdapter('shift', adaptRebuilt, REBUILT_AI_STRATEGIES);
  const plan = team.memo<RebuiltPlan>('rebuilt', () => ({ announced: '' }));
  const enemy = r.alliance === 'blue' ? 'red' : 'blue';
  const fromWall = (x: number) => (r.alliance === 'blue' ? x : C.FIELD_LENGTH - x);
  // Reading a pose goes through WASM; a bot's own pose can't change while it thinks, so read it once per think().
  let poseCache: FieldPose | null = null;
  const myPose = (): FieldPose => (poseCache ??= r.pose);
  const half = Math.max(r.footprint.width, r.footprint.length) / 2;
  const speed = () => r.config.maxSpeed * bot.pace * 0.8;
  const laneY = (k: number) => [1.35, C.FIELD_WIDTH - 1.35, C.FIELD_WIDTH / 2 + 1.75][k % 3];
  const myLane = () => laneY(r.station - 1);
  // Shooting spot: the nearest point inside the ALLIANCE ZONE that is within shooting range of the HUB. A turret fires
  // from wherever it already is in that range (accuracy falls off with distance by itself, see config.ts); from outside
  // the zone it only drives as far as it must, on our own lane when it is far away.
  const shootSpot = (): FieldPoint => {
    if (elite()) return eliteStance();
    if (chassisAim) return stanceSpot();
    const p = myPose();
    const y = bot.hunter && fromWall(p.x) > C.ALLIANCE_ZONE_DEPTH ? side(r.alliance, 0, C.HUB_CENTER.y + (r.station - 2) * 1.1).y : clamp(fromWall(p.x) < C.ALLIANCE_ZONE_DEPTH + 1.5 ? p.y : myLane(), 1.0, C.FIELD_WIDTH - 1.0);
    return inShotRange({ x: side(r.alliance, clamp(fromWall(p.x), 1.6, C.ALLIANCE_ZONE_DEPTH - half - 0.3), 0).x, y });
  };
  /** Move `q` along the line from the HUB until it is SHOT_MIN..SHOT_MAX from it, staying inside the zone. */
  const inShotRange = (q: FieldPoint): FieldPoint => {
    const dx = q.x - hubP.x, dy = q.y - hubP.y, d = Math.hypot(dx, dy) || 1;
    const want = clamp(d, SHOT_MIN, SHOT_MAX);
    if (want === d) return q;
    const out = { x: hubP.x + dx / d * want, y: clamp(hubP.y + dy / d * want, 1.0, C.FIELD_WIDTH - 1.0) };
    return { x: side(r.alliance, clamp(fromWall(out.x), 1.6, C.ALLIANCE_ZONE_DEPTH - half - 0.3), 0).x, y: out.y };
  };
  const towerCenter = side(r.alliance, C.TOWER_DEPTH / 2, C.TOWER_CENTER_Y);
  const tower = { ...towerCenter, r: Math.hypot(C.TOWER_DEPTH, C.TOWER_WIDTH) / 2 + half * 0.7 };
  // Crossing a hub row costs time; a robot too tall for the TRENCH has to go over a BUMP, which costs more.
  const rowCost = () => r.clearanceHeight > C.TRENCH_CLEARANCE ? 2.5 : 1.2;
  /** Which side of both hub rows a point is on (0..4): equal for two points = no row between them. */
  const rowSide = (x: number) => (x < BANDS[0].xMin ? 0 : x <= BANDS[0].xMax ? 1 : x < BANDS[1].xMin ? 2 : x <= BANDS[1].xMax ? 3 : 4);
  const travelBetween = (from: FieldPoint, goal: FieldPoint) => {
    // Called for every FUEL a plan considers: most are on our side of the rows, where it is just the distance.
    if (rowSide(from.x) === rowSide(goal.x)) return dist(from, goal) / Math.max(1, speed()) + 0.3;
    // Through a hub row the drive goes by way of the lane (BUMP or TRENCH), not straight at the goal.
    const via = routeThroughBands(from, goal, BANDS, half, r.clearanceHeight);
    return via === goal ? dist(from, goal) / Math.max(1, speed()) + 0.3 : (dist(from, via) + dist(via, goal)) / Math.max(1, speed()) + rowCost();
  };
  const travelTime = (goal: FieldPoint) => travelBetween(myPose(), goal);
  // A/B switch for tests/slow/einstein-bench.test.ts: the named alliance keeps the previous Einstein policy.
  const legacyAi = (globalThis as { __rebuiltLegacyAi?: string }).__rebuiltLegacyAi;
  const elite = () => bot.hunter && legacyAi !== r.alliance && legacyAi !== 'both';
  /** Our TOWER climb spot: each teammate claims a different one so nobody races a teammate for it. */
  const mySlot = (): { idx: number; pose: { x: number; y: number; yaw: number }; dist: number } | null => {
    const claims = team.memo('towerClaims', () => new Map<number, number>());
    const slots = towerSlots(r.alliance, r.footprint.length, r.footprint.width);
    const takenByOther = (i: number) => team.members.some((o) => o !== r && (o.climbSlot === i || claims.get(o.id) === i));
    let idx = claims.get(r.id);
    if (idx === undefined || takenByOther(idx)) {
      const free = slots.map((p, i) => ({ i, d: dist(myPose(), p) })).filter(({ i }) => !takenByOther(i)).sort((a, b) => a.d - b.d);
      if (!free.length) return null;
      idx = free[0].i;
    }
    return { idx, pose: slots[idx], dist: dist(myPose(), slots[idx]) };
  };
  const claimSlot = (idx: number) => team.memo('towerClaims', () => new Map<number, number>()).set(r.id, idx);
  const inZone = () => rules.inAllianceZone(r);
  const insideZone = () => fromWall(myPose().x) < C.ALLIANCE_ZONE_DEPTH - half - 0.05;

  // Fuel on the carpet, scanned once per tick for the whole alliance.
  const fuel = () => team.memo('fuelScan', () => ({ t: -1, pts: [] as { i: number; p: FieldPoint }[] }));
  const scanFuel = () => {
    const s = fuel();
    if (s.t === ctx.clock.elapsed) return s.pts;
    s.t = ctx.clock.elapsed;
    s.pts = [];
    for (let i = 0; i < ctx.pool.count; i++) {
      if (ctx.pool.state[i] !== 'field') continue;
      const p = ctx.frame.toField(ctx.pool.position(i));
      const wm = bot.hard ? 0.12 : 0.5; // Hard and up also work the FUEL packed along the walls, where most of it ends up
      if (p.z > 0.25 || p.x < wm || p.x > C.FIELD_LENGTH - wm || p.y < wm || p.y > C.FIELD_WIDTH - wm) continue;
      s.pts.push({ i, p });
    }
    return s.pts;
  };
  // TRENCH lanes (both hub rows): FUEL that collects under them packs a robot in, so a lane with a pile in it is
  // treated as closed and robots go over a BUMP instead.
  const trenchLanes = BANDS.flatMap((band) => band.gaps.filter((g) => g.maxRobotHeight !== undefined).map((gap) => ({ band, gap })));
  const inTrench = (p: FieldPoint) => trenchLanes.some(({ band, gap }) => inLane(p, band, gap));
  const inLane = (p: FieldPoint, band: (typeof BANDS)[number], gap: (typeof BANDS)[number]['gaps'][number]) =>
    p.x > band.xMin - 0.2 && p.x < band.xMax + 0.2 && p.y > gap.yMin && p.y < gap.yMax;
  /** On a BUMP (or wedged against the HUB): a tilted robot's intake rides over it. */
  const onBump = (p: FieldPoint) => BANDS.some((band) => p.x > band.xMin - 0.25 && p.x < band.xMax + 0.25) && !inTrench(p);
  /**
   * Right under a HUB's exit slots while it is emptying: FUEL falls on a robot parked here (a G408 catch), so Einstein
   * leaves what lands at the foot of the HUB and takes it a bumper's length further out, once it has rolled clear.
   */
  const underExit = (p: FieldPoint) => (['blue', 'red'] as const).some((a) => {
    if (rules.fuelInHub(a) === 0) return false;
    const hub = rules.hubCenter(a), out = (p.x - hub.x) * (a === 'blue' ? 1 : -1) - C.HUB_SIZE / 2;
    return out > -0.2 && out < 0.75 && Math.abs(p.y - hub.y) < C.HUB_SIZE / 2 + 0.25;
  });
  const openBands = () => {
    const m = team.memo('bands', () => ({ t: -1, bands: BANDS }));
    if (m.t === ctx.clock.elapsed) return m.bands;
    m.t = ctx.clock.elapsed;
    const fuelNow = scanFuel();
    m.bands = BANDS.map((band) => ({ ...band, gaps: band.gaps.filter((gap) => gap.maxRobotHeight === undefined || bot.hard || fuelNow.filter(({ p }) => inLane(p, band, gap)).length < 8) }));
    return m.bands;
  };
  // FUEL tucked against either TOWER can't be reached by an intake.
  const nearTower = (p: FieldPoint) => (['blue', 'red'] as const).some((a) => {
    const t = side(a, C.TOWER_DEPTH / 2, C.TOWER_CENTER_Y);
    return Math.abs(p.x - t.x) < C.TOWER_DEPTH / 2 + 0.35 && Math.abs(p.y - t.y) < C.TOWER_WIDTH / 2 + 0.35;
  });
  // The human driver on our alliance: FUEL around them and ahead of them is theirs, and a teammate that goes after it
  // ends up bumper to bumper with them.
  const driver = () => team.members.find((o) => o !== r && o.controller === 'player' && !o.isClimbing);
  let driverLane: { pose: FieldPose; vx: number; vy: number; reach: number } | null = null;
  const driversFuel = (p: FieldPoint): boolean => {
    if (!driverLane) return false;
    const { pose: q, vx, vy, reach } = driverLane;
    const speedSq = vx * vx + vy * vy;
    const t = speedSq > 0.16 ? clamp(((p.x - q.x) * vx + (p.y - q.y) * vy) / speedSq, 0, 0.8) : 0;
    return dist({ x: q.x + vx * t, y: q.y + vy * t }, p) < reach;
  };
  // FUEL we chased without getting closer (wedged against a wall, under a robot) is skipped for a while.
  const blocked: { p: FieldPoint; until: number }[] = [];
  let chase: { p: FieldPoint; best: number; since: number } | null = null;
  const isBlocked = (p: FieldPoint) => blocked.some((b) => b.until > ctx.clock.elapsed && dist(b.p, p) < 0.6);
  /** Nearest worthwhile FUEL under `filter`, spreading teammates over different patches. */
  const canRaid = (p:FieldPoint) => !rules.hubActive(r.alliance) && rules.secondsUntilActive(r.alliance) > (dist(myPose(),p)+dist(p,shootSpot()))/Math.max(1,r.config.maxSpeed*.65)+8;
  const nearestFuel = (filter: (p: FieldPoint) => boolean, maxCost = Infinity): FieldPoint | null => {
    const mates = team.members.filter((o) => o !== r && o.capacityLeft > 0 && !o.isClimbing);
    // Poses are read through WASM: take each once instead of once per FUEL.
    const me = myPose();
    const matePoses = mates.map((m) => m.pose);
    const raidWindow = rules.hubActive(r.alliance) ? -Infinity : rules.secondsUntilActive(r.alliance);
    const spot = raidWindow > 8 ? shootSpot() : me;
    const raidSpeed = Math.max(1, r.config.maxSpeed * 0.65);
    const raidable = (p: FieldPoint) => !bot.hunter && raidWindow > (dist(me, p) + dist(p, spot)) / raidSpeed + 8;
    let best: FieldPoint | null = null, cost = maxCost;
    const teammates = team.members.filter(mate => mate !== r).map(mate => ({
      pose: mate.pose, radius: Math.hypot(mate.footprint.length, mate.footprint.width) / 2 + 0.1,
    }));
    const candidates = scanFuel().filter(({ p }) => filter(p) &&
      (fromWall(p.x) <= C.FIELD_LENGTH - C.ALLIANCE_ZONE_DEPTH - 0.3 || raidable(p)) && !isBlocked(p) && !nearTower(p) &&
      !teammates.some(mate => dist(mate.pose, p) < mate.radius) && !driversFuel(p));
    const density=clusterCounts(candidates.map(({p})=>p),1.2);
    const opps = ctx.robots.filter((o) => o.alliance !== r.alliance && !o.isClimbing && o.capacityLeft > 0).map((o) => o.pose);
    for (const [idx,{p}] of candidates.entries()) {
      // Stay off the HUB/BUMP/TRENCH row: fuel there is slow to reach.
      const inRow = Math.abs(fromWall(p.x) - C.HUB_CENTER.x) < C.HUB_SIZE / 2 + 0.3;
      if (!bot.hard && inTrench(p)) continue; // FUEL under a TRENCH jams robots that go in after it
      // FUEL on a BUMP rolls off the ridge by itself. Chasing it means slowing and turning on the ramp: the robot
      // stops across the ridge and beaches.
      if (onBump(p)) continue;
      const mine = dist(me, p);
      if (mine > maxCost + 4) continue;
      // Value a pile by FUEL per second of driving, not by how close its nearest ball is: a big pile a few metres
      // further beats a lone ball. Hard and up also chase it harder and keep teammates on separate patches.
      const pile = Math.min(density[idx], Math.max(1, r.capacityLeft), bot.hard ? 20 : 12);
      let c = mine + (inRow && !bot.hard ? 1.5 : 0) - (bot.hard ? 1.0 : 0.7) * (pile - 1);
      // An opponent much closer to it gets there first: it won't be there when we arrive.
      if (opps.some((o) => dist(o, p) < Math.min(2.5, mine * 0.5))) c += 3;
      // Keep sweeping a patch intake-first instead of turning around for every ball behind us.
      if (bot.hunter && r.speed > 0.5 && mine < 3) {
        const heading = myPose().yaw - r.intakeYawOffset;
        const forward = (p.x - me.x) * Math.cos(heading) + (p.y - me.y) * Math.sin(heading);
        if (forward < 0) c += Math.min(2, -forward * 2);
      }
      for (const mp of matePoses) if (dist(mp, p) + 0.4 < mine) c += bot.hard ? 6 : 2.5;
      if (c < cost) { cost = c; best = p; }
    }
    return best;
  };
  const trackChase = (p: FieldPoint) => {
    const d = dist(myPose(), p), t = ctx.clock.elapsed;
    if (!chase || dist(chase.p, p) > 0.5 || d < chase.best - 0.25) chase = { p, best: d, since: t };
    else if (t - chase.since > 1.8) { blocked.push({ p, until: t + 6 }); chase = null; }
    if (blocked.length > 40) blocked.splice(0, blocked.length - 40);
  };
  const collect = (p: FieldPoint, extra?: Partial<RobotCommand>): RobotCommand => {
    trackChase(p);
    const yaw = dist(myPose(), p) < 3 ? Math.atan2(p.y - myPose().y, p.x - myPose().x) + r.intakeYawOffset : undefined;
    return { ...bot.driveTo(p, yaw,undefined,.3), intake: r.capacityLeft > 0, ...extra };
  };

  // ── Sweep planner (Einstein): drivers don't chase FUEL one ball at a time. They pick a line through the densest strip
  // (a wall lane, the back wall, a packed pile), run it at speed with the intake leading, and replan only when it is spent.
  interface Sweep { a: FieldPoint; b: FieldPoint; dir: FieldPoint; len: number; since: number; started: boolean; startedAt: number; score: number; left: number; leftAt: number }
  let sweepPlan: Sweep | null = null, sweepLookAt = 0, sweepRetryAt = 0;
  const sweepClaims = team.memo('sweepClaims', () => new Map<number, Sweep>());
  const SWEEP_WIDTH = 0.5, SWEEP_MAX = 7, SWEEP_SPEED = 3.4;
  const alongCorridor = (pts: FieldPoint[], a: FieldPoint, dir: FieldPoint, len: number) => {
    let n = 0, far = 0;
    for (const q of pts) {
      const dx = q.x - a.x, dy = q.y - a.y, along = dx * dir.x + dy * dir.y;
      if (along < -0.3 || along > len || Math.abs(-dx * dir.y + dy * dir.x) > SWEEP_WIDTH) continue;
      n++; if (along > far) far = along;
    }
    return { n, far };
  };
  const planSweep = (allowed: (q: FieldPoint) => boolean): Sweep | null => {
    const room = Math.max(1, r.capacityLeft);
    const pts = scanFuel().map(({ p }) => p).filter((q) => allowed(q) && !isBlocked(q) && !nearTower(q) && !driversFuel(q) && !onBump(q) && !(elite() && underExit(q)));
    if (pts.length < 4) return null;
    const regions = Array.from({ length: 5 }, () => [] as FieldPoint[]);
    if (elite()) for (const p of pts) regions[rowSide(p.x)].push(p);
    const mates = [...sweepClaims.entries()].filter(([id, sw]) => id !== r.id && ctx.clock.elapsed - sw.since < 8).map(([, sw]) => sw);
    const stride = Math.max(1, Math.floor(pts.length / 110));
    let best: Sweep | null = null, bestScore = 0;
    for (let i = 0; i < pts.length; i += stride) {
      const a = pts[i];
      // A straight intake run ends at its HUB row. Count FUEL on its far side only after routing through a crossing.
      const reachable = elite() ? regions[rowSide(a.x)] : pts;
      const tTo = travelTime(a);
      for (let k = 0; k < 8; k++) {
        const ang = k * Math.PI / 4, dir = { x: Math.cos(ang), y: Math.sin(ang) };
        const { n, far } = alongCorridor(reachable, a, dir, SWEEP_MAX);
        if (n < 3) continue;
        const value = Math.min(n, room);
        let score = value / (tTo + far / SWEEP_SPEED + 0.4);
        for (const m of mates) if (Math.min(dist(a, m.a), dist(a, m.b)) < 1.6) score *= 0.35;
        if (score > bestScore) { bestScore = score; best = { a, b: { x: a.x + dir.x * far, y: a.y + dir.y * far }, dir, len: far, since: ctx.clock.elapsed, started: false, startedAt: 0, score, left: 0, leftAt: -1 }; }
      }
    }
    return best;
  };
  /** The sweep in progress (or a fresh one), with what it should still yield: FUEL, seconds to finish it, where it ends. */
  const sweepOutlook = (allowed: (q: FieldPoint) => boolean): { gain: number; time: number; end: FieldPoint } | null => {
    const now = ctx.clock.elapsed, me = myPose();
    // FUEL still lying in a strip. The geometry test comes first so `allowed` (a drive-time estimate) only runs for the
    // few FUEL in the strip, and the count is refreshed a few times a second, not every physics step.
    const remaining = (sw: Sweep) => {
      if (now < sw.leftAt + 0.15) return sw.left;
      let n = 0;
      for (const { p: q } of scanFuel()) {
        const dx = q.x - sw.a.x, dy = q.y - sw.a.y, along = dx * sw.dir.x + dy * sw.dir.y;
        if (along < -0.3 || along > sw.len + 0.3 || Math.abs(-dx * sw.dir.y + dy * sw.dir.x) > SWEEP_WIDTH) continue;
        if (allowed(q)) n++;
      }
      sw.leftAt = now;
      return sw.left = n;
    };
    let left = 0;
    if (sweepPlan) {
      left = remaining(sweepPlan);
      if (r.capacityLeft === 0 || now - sweepPlan.since > 7 || left < 2 || (sweepPlan.started && dist(me, sweepPlan.b) < 0.7)) {
        sweepPlan = null;
        sweepClaims.delete(r.id);
      }
    }
    if (!sweepPlan && now >= sweepRetryAt) {
      sweepPlan = planSweep(allowed);
      if (sweepPlan) sweepClaims.set(r.id, sweepPlan); else { sweepClaims.delete(r.id); sweepRetryAt = now + 0.25; }
      if (sweepPlan) left = remaining(sweepPlan);
    }
    if (!sweepPlan) return null;
    let time = (sweepPlan.started ? dist(me, sweepPlan.b) / SWEEP_SPEED : travelTime(sweepPlan.a) + sweepPlan.len / SWEEP_SPEED) + 0.4;
    // A pile that has just appeared (a HUB emptying onto the carpet) beats finishing a thin strip: look again now and then.
    if (elite() && now >= sweepLookAt) {
      sweepLookAt = now + 0.7;
      const alt = planSweep(allowed);
      if (alt && alt.score > 1.6 * Math.min(left, Math.max(1, r.capacityLeft)) / time) {
        sweepPlan = alt;
        sweepClaims.set(r.id, alt);
        left = remaining(alt);
        time = travelTime(alt.a) + alt.len / SWEEP_SPEED + 0.4;
      }
    }
    return { gain: Math.min(left, Math.max(1, r.capacityLeft)), time, end: sweepPlan.b };
  };
  const sweepCommand = (allowed: (q: FieldPoint) => boolean, extra?: Partial<RobotCommand>): RobotCommand | null => {
    const me = myPose();
    if (!sweepOutlook(allowed) || !sweepPlan) return null;
    if (!sweepPlan.started && dist(me, sweepPlan.a) < 0.6) { sweepPlan.started = true; sweepPlan.startedAt = ctx.clock.elapsed; }
    const goal = sweepPlan.started ? sweepPlan.b : sweepPlan.a;
    const heading = Math.atan2(goal.y - me.y, goal.x - me.x);
    // In AUTO the chassis also stays short of the CENTER LINE (the intake reaches the FUEL staged along it).
    const lineX = ctx.clock.current.id === 'auto' ? C.CENTER_X - half - 0.15 : C.FIELD_LENGTH;
    const wallClamp = (q: FieldPoint) => ({ x: side(r.alliance, clamp(fromWall(q.x), half + 0.04, Math.min(lineX, C.FIELD_LENGTH - half - 0.04)), 0).x, y: clamp(q.y, half + 0.04, C.FIELD_WIDTH - half - 0.04) });
    trackChase(goal);
    return { ...bot.driveTo(wallClamp(goal), heading + r.intakeYawOffset, undefined, sweepPlan.started ? 0.05 : 0.3), intake: r.capacityLeft > 0, ...extra };
  };

  // Chassis-aimed robots (dumpers, fixed shooters) score like real drivers play them: drive to a stance ~1.8 m from the
  // HUB facing it, stop, square up and unload. Measured standing still: 97-100% from 1.6-2 m, vs ~40% firing while
  // chasing FUEL around the zone. Turrets keep shooting on the move.
  const chassisAim = !r.config.launcher.turret;
  const hubP = side(r.alliance, C.HUB_CENTER.x, C.HUB_CENTER.y);
  const towardWall = r.alliance === 'blue' ? Math.PI : 0;
  let levelStance: FieldPoint | null = null;
  const stanceSpot = (): FieldPoint => {
    if (levelStance) {
      const taken = team.members.some((o) => o !== r && dist(o.pose, levelStance!) < Math.max(o.footprint.length, o.footprint.width) + (o.controller === 'player' ? 1.2 : 0.15));
      if (!taken) return levelStance;
      levelStance = null;
    }
    // Angle around the HUB on the wall side, from where the robot is; teammates already there push it round.
    const off = (a: number) => wrap(a - towardWall);
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    let a = towardWall + clamp(off(Math.atan2(myPose().y - hubP.y, myPose().x - hubP.x)), -0.8, 0.8);
    const spotAt = (ang: number) => {
      // Far enough that the whole bumper stays inside the ALLIANCE ZONE (the HUB straddles the zone line).
      const minD = (C.ALLIANCE_ZONE_DEPTH - C.HUB_CENTER.x) * -1 + half + 0.12;
      const now = clamp(dist(myPose(), hubP), STANCE_MIN, STANCE_MAX);
      const d = Math.max(now, minD / Math.max(0.35, Math.abs(Math.cos(ang - towardWall))));
      return { x: hubP.x + Math.cos(ang) * d, y: clamp(hubP.y + Math.sin(ang) * d, half + 0.3, C.FIELD_WIDTH - half - 0.3) };
    };
    for (let k = 0; k < 3; k++) {
      const p = spotAt(a);
      const taken = team.members.some((o) => o !== r && dist(o.pose, p) < Math.max(o.footprint.length, o.footprint.width) + (o.controller === 'player' ? 1.2 : 0.15));
      if (!taken) return levelStance = p;
      a = towardWall + clamp(off(a) + (off(a) >= 0 ? -0.55 : 0.55) * (k + 1) * (k % 2 ? -1 : 1), -0.8, 0.8);
    }
    return levelStance = spotAt(a);
  };
  // G408: don't run the intake while FUEL the HUB just released is rolling at us (a catch is a foul).
  const hubFuelNear = (radius = bot.hunter ? CATCH_RADIUS : 2.6): boolean => {
    // Einstein: G408 is only a ball that drops out of the HUB onto the robot (rules.ts). FUEL rolling out across the
    // carpet is fair game, so the intake stays on beside an emptying HUB and only stops for a ball overhead.
    if (elite()) {
      const me = myPose(), reach = Math.hypot(r.footprint.length, r.footprint.width) / 2 + 0.2;
      return rules.freshHubFuel().some((i) => { const f = ctx.frame.toField(ctx.pool.position(i)); return f.z > r.config.bumperTop && dist(me, f) < reach; });
    }
    return rules.freshHubFuel().some((i) => dist(myPose(), ctx.frame.toField(ctx.pool.position(i))) < radius);
  };
  const stanceCommand = (live: boolean): RobotCommand => {
    let spot = stanceSpot();
    // A stopped robot can still be perched on FUEL. Its launcher tilts with the chassis, so a level-field shot
    // solution misses until all four wheels reach the carpet. Move around the HUB instead of dumping from that perch.
    if (dist(myPose(), spot) < 0.3 && r.speed < 0.4 && r.uprightness < 0.995) {
      const a = Math.atan2(spot.y - hubP.y, spot.x - hubP.x);
      const off = Math.atan2(Math.sin(a - towardWall), Math.cos(a - towardWall));
      const next = towardWall + (Math.abs(off) > 0.3 ? off - Math.sign(off) * 0.45 : (off >= 0 ? -0.55 : 0.55));
      const d = Math.hypot(spot.x - hubP.x, spot.y - hubP.y);
      levelStance = spot = { x: hubP.x + Math.cos(next) * d, y: hubP.y + Math.sin(next) * d };
    }
    const face = Math.atan2(hubP.y - myPose().y, hubP.x - myPose().x) + r.shotYawOffset;
    const there = dist(myPose(), spot) < 0.3;
    const cmd = there ? { ...IDLE_COMMAND, omega: turnToward(myPose().yaw, face, r.config.maxOmega * 0.8) } : bot.driveTo(spot, face, undefined, 0.5);
    cmd.intake = r.capacityLeft > 0 && !hubFuelNear();
    // Fire once planted (auto-align squares the chassis and holds the first shot until aligned). Once a burst is going
    // the robot keeps firing wherever it points, so a driver lets off the trigger while the robot is being shoved or
    // swung around (it would only spray FUEL) and fires again when it settles.
    const settled = r.speed < 0.4 && r.uprightness >= 0.995 && Math.abs(r.body.angvel().y) < 1.2 && !(r.inBurst && Math.abs(Math.atan2(Math.sin(face - myPose().yaw), Math.cos(face - myPose().yaw))) > 0.1);
    cmd.shoot = inZone() && live && r.held.length > 0 && settled && (there || insideZone());
    return cmd;
  };

  // Einstein claims a short scoring stance for unloading. Turrets can also score along an intake run in that range.
  // The stances sit line abreast 2.4 m off our wall: in front of the HUB and to either side of it, deep enough in the
  // zone that a parked robot never closes a BUMP exit to a partner coming home.
  const RING = 2.3, RING_MIN = 1.75, RING_MAX = 3.35, STANCE_X = 2.4, STANCE_YS = [0, 1.27, -1.27, 2.1, -2.1];
  const stanceClaims = team.memo('stanceClaims', () => new Map<number, { p: FieldPoint; until: number }>());
  let myStance: FieldPoint | null = null, perched = 0;
  const badStances: { p: FieldPoint; until: number }[] = [];
  const eliteStance = (): FieldPoint => {
    const now = ctx.clock.elapsed, me = myPose();
    const others = [...stanceClaims].filter(([id, c]) => id !== r.id && c.until > now).map(([, c]) => c.p);
    const defenders = team.opponents.filter((o) => !o.isClimbing).map((o) => o.pose).filter((p) => fromWall(p.x) < C.ALLIANCE_ZONE_DEPTH);
    const free = (p: FieldPoint) => !others.some((o) => dist(o, p) < 1.1) && !driversFuel(p) &&
      !defenders.some((o) => dist(o, p) < 1.15) && !badStances.some((b) => b.until > now && dist(b.p, p) < 0.5);
    let best = myStance && free(myStance) ? myStance : null;
    // Out in the field the stance follows the robot (whichever is nearest when it comes home); in the zone it is kept.
    if (!best || !insideZone()) {
      let cost = best ? dist(me, best) - 0.6 : Infinity;
      for (const dy of STANCE_YS) {
        const p = { x: side(r.alliance, STANCE_X, 0).x, y: hubP.y + dy };
        if (!free(p)) continue;
        const c = dist(me, p);
        if (c < cost) { cost = c; best = p; }
      }
    }
    myStance = best ?? myStance ?? { x: hubP.x + Math.cos(towardWall) * RING, y: hubP.y };
    stanceClaims.set(r.id, { p: myStance, until: now + 0.6 });
    return myStance;
  };
  const turretRange = (p: FieldPoint) => {
    const d = dist(p, hubP);
    return fromWall(p.x) < C.ALLIANCE_ZONE_DEPTH - half && d > RING_MIN && d < RING_MAX;
  };
  const limitDrive = (cmd: RobotCommand, limit: number) => {
    const magnitude = Math.hypot(cmd.vx, cmd.vy);
    if (magnitude > limit) { cmd.vx *= limit / magnitude; cmd.vy *= limit / magnitude; }
  };
  const turretScore = (cmd: RobotCommand, live: boolean): RobotCommand => {
    const me = myPose(), v = r.fieldVelocity;
    if (!live || !r.held.length || !inZone() || (r.hasHood && rules.nearTrenchArm(r, 0.55))) return cmd;
    cmd.aim = true;
    if (!turretRange(me)) return cmd;
    const limit = dist(me, hubP) < 2.9 ? 2.7 : 1.9;
    const ahead = { x: me.x + v.vx * 0.2, y: me.y + v.vy * 0.2 };
    if (turretRange({ x: me.x + cmd.vx * 0.2, y: me.y + cmd.vy * 0.2 })) limitDrive(cmd, limit);
    cmd.shoot = turretRange(ahead) && r.turretTrackingReady && !r.lastCommand.pass && r.uprightness >= 0.995 && r.speed < limit + 0.25;
    return cmd;
  };
  let zonePickup: FieldPoint | null = null, nextZonePickup = -1;
  const eliteShoot = (live: boolean, dt: number): RobotCommand => {
    const me = myPose(), h = r.held.length;
    const spot = eliteStance();
    const dh = dist(me, hubP), d = dist(me, spot);
    const inRing = dh > RING_MIN && dh < RING_MAX && insideZone();
    const face = Math.atan2(hubP.y - me.y, hubP.x - me.x) + r.shotYawOffset;
    const level = r.uprightness >= 0.995;
    // Drive the intake through nearby FUEL while the turret keeps aiming at the HUB, even with a large load onboard.
    if (!chassisAim && live && h > 0 && r.capacityLeft > 0 && inRing) {
      const now = ctx.clock.elapsed;
      if (now >= nextZonePickup || (zonePickup && dist(me, zonePickup) < 0.45)) {
        nextZonePickup = now + 0.2;
        zonePickup = nearestFuel((p) => turretRange(p) && fromWall(p.x) > 0.9 && dist(me, p) < 2.35 &&
          turretRange({ x: (p.x + me.x) / 2, y: (p.y + me.y) / 2 }));
      }
      if (zonePickup && !driversFuel(zonePickup)) return turretScore(collect(zonePickup), live);
    }
    // Good enough: anywhere on the ring near our stance. A chassis-aimed robot stops there and makes it its stance
    // rather than creeping the last metre with a full hopper.
    // The driver in the way to the stance: take one here rather than orbiting them with a full hopper.
    const there = d < 0.25 || (inRing && (d < (chassisAim ? 1.0 : 0.6) || bot.passingDriver) && fromWall(me.x) < STANCE_X + 0.5);
    if (there && d >= 0.25 && chassisAim && live && r.speed < 0.8) {
      const now = ctx.clock.elapsed;
      if (![...stanceClaims].some(([id, c]) => id !== r.id && c.until > now && dist(c.p, me) < 1.05)) { myStance = { x: me.x, y: me.y }; stanceClaims.set(r.id, { p: myStance, until: now + 0.6 }); }
    }
    // Still perched on FUEL after a moment: the launcher tilts with the chassis. Take another stance.
    perched = there && r.speed < 0.3 && !level ? perched + dt : 0;
    if (perched > 0.6) { badStances.push({ p: spot, until: ctx.clock.elapsed + 4 }); if (badStances.length > 6) badStances.shift(); myStance = null; perched = 0; }
    // A chassis-aimed robot turns onto the HUB on its way in (measured: waiting until it is in the zone costs ~40 points
    // a match); a turret never needs to face it and drives nose-first.
    const cmd = there ? { ...IDLE_COMMAND, omega: turnToward(me.yaw, face, r.config.maxOmega * 0.8) } : bot.driveTo(spot, chassisAim ? face : undefined, undefined, 0.6);
    cmd.intake = r.capacityLeft > 0 && !hubFuelNear();
    if (chassisAim) {
      const settled = r.speed < 0.4 && Math.abs(r.body.angvel().y) < 1.2 && !(r.inBurst && Math.abs(Math.atan2(Math.sin(face - me.yaw), Math.cos(face - me.yaw))) > 0.1);
      cmd.shoot = inZone() && live && h > 0 && settled && level && (there || inRing);
      return cmd;
    }
    return turretScore(cmd, live);
  };

  const shootingCommand = (active: boolean): RobotCommand => {
    if (chassisAim && r.held.length > 0) {
      return stanceCommand(active);
    }
    // Hard and up: FUEL is the scarce resource, not fire time (a robot shoots ~15% of an active shift), so every ball is worth
    // its best shot. A turret firing on the move hit ~55%; planted and level it hits far more (docs/AI-STRATEGY.md).
    // A turret's point is intaking and shooting at once: in the zone with FUEL lying around, sweep it up while firing,
    // a little slower than flat out so the shots on the move stay accurate.
    if (r.held.length > 0 && inZone()) {
      const zf = r.capacityLeft > 0 ? nearestFuel((p) => fromWall(p.x) < C.ALLIANCE_ZONE_DEPTH - 0.45 && fromWall(p.x) > 0.7 && Math.hypot(p.x - hubP.x, p.y - hubP.y) > SHOT_MIN - 0.4, 4) : null;
      if (zf) {
        const c = collect(zf);
        const sp = Math.hypot(c.vx, c.vy), cap = r.config.maxSpeed * 0.55;
        if (sp > cap) { c.vx *= cap / sp; c.vy *= cap / sp; }
        c.intake = r.capacityLeft > 0 && !hubFuelNear();
        c.shoot = active;
        return c;
      }
    }
    if (bot.hard && r.held.length > 0) {
      const planted = bot.driveTo(shootSpot());
      if (insideZone()) { planted.vx *= 0.3; planted.vy *= 0.3; }
      planted.intake = r.capacityLeft > 0 && !hubFuelNear();
      planted.shoot = inZone() && active && r.speed < 0.6 && r.uprightness >= 0.995;
      return planted;
    }
    // In the zone with FUEL: shoot, and keep scooping up FUEL lying in the zone (fed stockpile, misses).
    const zoneFuel = r.capacityLeft > 0 ? nearestFuel((p) => fromWall(p.x) < C.ALLIANCE_ZONE_DEPTH - 0.45 && fromWall(p.x) > 0.7, 4) : null;
    const cmd = zoneFuel && inZone() ? collect(zoneFuel) : bot.driveTo(!bot.hunter && insideZone() && inZone() ? myPose() : shootSpot());
    if (!zoneFuel && insideZone()) { cmd.vx *= 0.5; cmd.vy *= 0.5; }
    cmd.intake = r.capacityLeft > 0 && !hubFuelNear();
    cmd.shoot = inZone() && active && r.held.length > 0;
    return cmd;
  };

  /** Neutral-zone conveyor: intake while lobbing FUEL into our ALLIANCE ZONE for the scorers. */
  const feedCommand = (keep: number): RobotCommand => {
    const p = nearestFuel((q) => fromWall(q.x) > C.ALLIANCE_ZONE_DEPTH + C.HUB_SIZE + 0.3);
    const lane = side(r.alliance, C.CENTER_X - 1.6, 0).x;
    const cmd = p ? collect(p) : bot.driveTo({ x: lane, y: myLane() });
    cmd.intake = r.capacityLeft > 0;
    cmd.pass = !inZone() && r.held.length > keep && fromWall(myPose().x) > C.ALLIANCE_ZONE_DEPTH + C.HUB_SIZE / 2 + 0.8 && Math.abs(myPose().y - C.HUB_CENTER.y) > 0.9;
    return cmd;
  };

  let defending = 0, retreatUntil = 0;
  // One robot on defense at a time (a dedicated defender, a hunter or a presser): the others are worth more scoring or
  // feeding. Claims expire half a second after the robot stops defending.
  const defenseClaims = team.memo('defenseClaims', () => new Map<number, number>());
  const othersDefending = () => [...defenseClaims].filter(([id, until]) => id !== r.id && until > ctx.clock.elapsed).length;
  // Defense that isn't working (the target keeps scoring through it) is dropped until our next window.
  let guard: { target: number; since: number; scored: number } | null = null;
  let giveUpUntil = -1;
  const defendCommand = (dt: number, prefer?: Robot | null, maxDefenders = 1, onlyPreferred = false): RobotCommand | null => {
    if (ctx.clock.elapsed < giveUpUntil || othersDefending() >= maxDefenders) return null;
    const targets = ctx.robots.filter((o) => o.alliance === enemy && !o.isClimbing && !o.tippedOver && o.held.length > 0);
    targets.sort((a, b) => Number(b === prefer) - Number(a === prefer) || Number(b.lastCommand.shoot) - Number(a.lastCommand.shoot) || b.held.length * b.config.launcher.rate - a.held.length * a.config.launcher.rate || dist(myPose(), a.pose) - dist(myPose(), b.pose));
    const target = onlyPreferred ? targets.find((o) => o === prefer) : targets[0];
    if (!target) return null;
    const scored = ctx.score.robotCounter(target.id, 'scored');
    if (!guard || guard.target !== target.id || (elite() && dist(myPose(), target.pose) > 2.5)) {
      guard = { target: target.id, since: ctx.clock.elapsed, scored };
    }
    // About 1 FUEL/s still going in after 6 s on it: we aren't slowing it down. Go score or feed instead.
    if (ctx.clock.elapsed - guard.since > 6) {
      if (scored - guard.scored >= 6) {
        giveUpUntil = ctx.clock.elapsed + Math.max(8, rules.secondsUntilActive(r.alliance));
        team.memo('defenseFailing', () => ({ until: -1 })).until = ctx.clock.elapsed + 40;
        guard = null;
        team.say(r, `Defense on ${team.label(target).replace('You', 'the driver')} isn't working — back to FUEL`, `defquit:${r.id}`, 15);
        return null;
      }
      guard = { target: target.id, since: ctx.clock.elapsed, scored };
    }
    defenseClaims.set(r.id, ctx.clock.elapsed + 0.5);
    team.say(r, `Defending ${team.label(target).replace('You', 'the driver')}`, `defend:${r.id}:${target.id}`, 15);
    const p = target.pose, v = target.fieldVelocity;
    const hub = rules.hubCenter(enemy);
    // G418 is called strictly in the opponent's own ALLIANCE ZONE: any contact that holds it still is a pin, and the
    // count only clears 6 ft apart. There, shadow it between it and its HUB a little off its bumpers, never touching.
    if (rules.inAllianceZone(target) && !r.config.shotBlocker) {
      defending = 0;
      const toHub = Math.atan2(hub.y - p.y, hub.x - p.x);
      const gap = (Math.max(target.footprint.length, target.footprint.width) + Math.max(r.footprint.length, r.footprint.width)) / 2 + 0.45;
      const spot = { x: p.x + Math.cos(toHub) * gap + v.vx * 0.3, y: clamp(p.y + Math.sin(toHub) * gap + v.vy * 0.3, half + 0.1, C.FIELD_WIDTH - half - 0.1) };
      return bot.driveTo(spot, Math.atan2(p.y - myPose().y, p.x - myPose().x), undefined, 0.4);
    }
    // A shot blocker stands off instead of pushing, so it never builds toward a pin count.
    if (dist(myPose(), p) < 1.25 && !r.config.shotBlocker) defending += dt; else defending = Math.max(0, defending - dt);
    // Break contact well before a 3-count pin (G418) and come back.
    if (defending > 1.2) { retreatUntil = ctx.clock.elapsed + 1.6; defending = 0; }
    if (ctx.clock.elapsed < retreatUntil) {
      const away = Math.atan2(myPose().y - p.y, myPose().x - p.x);
      return bot.driveTo({ x: myPose().x + Math.cos(away) * 1.5, y: clamp(myPose().y + Math.sin(away) * 1.5, 0.8, C.FIELD_WIDTH - 0.8) });
    }
    // A shot blocker (1323) doesn't need to shove: park it between the shooter and its HUB, panel raised and facing the
    // shooter, and move with it. FUEL fired into the panel drops short. The panel is on the intake side.
    if (r.config.shotBlocker) {
      const toHub = Math.atan2(hub.y - p.y, hub.x - p.x);
      // Right against its bumper: shots climb fast, so the panel only catches them close to the launcher.
      const gap = (Math.max(target.footprint.length, target.footprint.width) + Math.max(r.footprint.length, r.footprint.width)) / 2 + 0.06;
      const spot = { x: p.x + Math.cos(toHub) * gap + v.vx * 0.3, y: clamp(p.y + Math.sin(toHub) * gap + v.vy * 0.3, half + 0.1, C.FIELD_WIDTH - half - 0.1) };
      const cmd = bot.driveTo(spot, Math.atan2(p.y - myPose().y, p.x - myPose().x) + r.intakeYawOffset, target, 0.4);
      cmd.block = dist(myPose(), spot) < 1.6 && !rules.nearTrenchArm(r, 0.6);
      cmd.intake = false;
      return cmd;
    }
    team.pushing(r);
    // Get between the shooter and its HUB, then lean on it.
    const k = dist(myPose(), p) > 2 ? 0.35 : 0;
    const goal = { x: p.x + (hub.x - p.x) * k + v.vx * 0.3, y: p.y + (hub.y - p.y) * k + v.vy * 0.3 };
    return bot.driveTo(goal, Math.atan2(p.y - myPose().y, p.x - myPose().x), target);
  };

  const climbTime = () => {
    const slot = mySlot();
    return slot ? travelTime(slot.pose) + r.config.climber.secondsPerLevel * r.config.climber.maxLevel + 1.5 : Infinity;
  };

  const announce = () => {
    const key = `${rules.hubActive(r.alliance)}:${ctx.clock.current.id}`;
    if (plan.announced === key) return;
    plan.announced = key;
    if (ctx.clock.current.id === 'endgame') team.say(null, 'END GAME — dump everything, then climb', 'phase', 5);
    else if (rules.hubActive(r.alliance)) team.say(null, 'HUB ACTIVE — dump it all!', 'phase', 5);
    else team.say(null, `HUB inactive for ${Math.round(rules.secondsUntilActive(r.alliance))} s — fill up and stage at the line`, 'phase', 5);
  };

  let raidReturning = false;
  const think = (dt: number): RobotCommand => {
    const cmd = decide(dt);
    // Hard and up, G408: no intake while FUEL the HUB just released is falling within reach. Normal bots still catch it
    // and give the foul away; benchmarked, Hard bots gave up ~9 fouls a match to it (docs/AI-STRATEGY.md).
    // Einstein keeps the intake running beside a HUB that is emptying: only FUEL falling onto the robot itself is a catch.
    if (bot.hard && cmd.intake && hubFuelNear(CATCH_RADIUS)) cmd.intake = false;
    // Telescoping hopper (1678): stay trench-height while the small load has room, extend it to keep collecting (the
    // robot then routes over a BUMP), and let it drop again once the load fits below the rim.
    if (r.manualHopper) cmd.block = r.held.length >= r.config.hopperExpansion!.startCount - 1;
    // Cross a BUMP square and without steering: spinning the chassis on the ramps lifts a wheel, and a robot that ends
    // up across the ridge rests its belly on it and beaches (every level did this; it cost bots 8-10 s at a time).
    const me = myPose();
    if (onBump(me)) {
      cmd.omega = clamp(cmd.omega, -0.8, 0.8);
      // Keep momentum over the ridge: below ~1 m/s every robot high-centers on the crest (measured, all archetypes)
      // and sliding along the ridge does the same. Hold a crossing pace unless a robot is right ahead in the lane.
      // Not routed this tick (planted, a scripted move): carry on the way it is rolling, if it is.
      if (!bumpCrossing && Math.abs(r.fieldVelocity.vx) > 0.3) bumpCrossing = Math.sign(r.fieldVelocity.vx);
      const ahead = ctx.robots.some((o) => o !== r && Math.abs(o.pose.y - me.y) < 0.9 &&
        (o.pose.x - me.x) * bumpCrossing > 0 && (o.pose.x - me.x) * bumpCrossing < half + 1.2);
      if (bumpCrossing && !ahead && cmd.vx * bumpCrossing < BUMP_PACE) cmd.vx = bumpCrossing * Math.min(BUMP_PACE, r.config.maxSpeed);
      cmd.vy = clamp(cmd.vy, -0.6, 0.6);
    } else bumpCrossing = 0;
    return cmd;
  };
  const decide = (dt: number): RobotCommand => {
    if (r.isClimbing) return { ...IDLE_COMMAND };
    if (bot.smart) announce();
    const role = bot.role;
    const active = rules.hubActive(r.alliance);
    const untilActive = rules.secondsUntilActive(r.alliance);
    const activeLeft = active ? rules.secondsActiveRemaining(r.alliance) + 2 : 0;
    const spot = shootSpot();
    const toSpot = travelTime(spot);
    const remaining = ctx.clock.driveRemaining;

    // END GAME climb: empty the hopper on the way, start early enough to reach the top rung.
    // Leave time to empty the hopper on the way (shots fired from the zone still count in END GAME), plus a 10 s cushion to square up inside the climb grab tolerance:
    // 150 lb robots get up to speed slower than the straight-line travel estimate assumes.
    if (r.config.climber.maxLevel > 0 && remaining < climbTime() + 10 + r.held.length / r.config.launcher.rate) {
      const slot = mySlot();
      if (slot) {
        claimSlot(slot.idx);
        team.say(r, `Climbing to LEVEL ${r.config.climber.maxLevel}`, `climb:${r.id}`, 30);
        // Line up in front of the slot first so the approach doesn't wedge against the TOWER's side.
        const pre = { x: slot.pose.x - Math.cos(slot.pose.yaw) * 0.8, y: slot.pose.y - Math.sin(slot.pose.yaw) * 0.8 };
        const lined = dist(myPose(), pre) < 0.35 || slot.dist < 0.75;
        const cmd = bot.driveTo(lined ? slot.pose : pre, slot.pose.yaw);
        cmd.shoot = inZone() && r.held.length > 0 && slot.dist > 0.5;
        if (slot.dist < 0.75 && (r.held.length === 0 || remaining < r.config.climber.secondsPerLevel * r.config.climber.maxLevel + 1.5)) cmd.climb = r.config.climber.maxLevel;
        return cmd;
      }
    }

    const human = bot.hunter ? ctx.robots.find((o) => o.alliance === enemy && o.controller === 'player') : undefined;
    // Einstein: while our HUB is off, the best-placed loaded robot hounds the human driver
    // whenever their HUB is (about to be) live; it breaks off in time to be back for our own shift. A robot with a shot
    // blocker (1323) gets the job first: it raises the panel in the driver's face instead of shoving (defendCommand).
    if (!elite() && human && r.held.length >= r.config.hopperCapacity * 0.6 && !active && untilActive > toSpot + 2 && remaining > 25) {
      if (human && !human.isClimbing && (rules.hubActive(enemy) || rules.secondsUntilActive(enemy) < 4)) {
        // Only robots that have finished their refill compete for the job; an empty nearby teammate must not
        // win the assignment and then decline to hunt. Two loaded robots can pressure a large human load.
        const free = team.members.filter((m) => !m.isClimbing && !m.tippedOver && m.held.length >= m.config.hopperCapacity * 0.6);
        const cost = (m: Robot) => dist(m.pose, human.pose) - (m.capacityLeft === 0 ? 3 : 0) - (m.config.shotBlocker ? 3 : 0);
        const hunters = free.sort((a, b) => cost(a) - cost(b)).slice(0, human.held.length > 20 && free.filter((m) => m.capacityLeft === 0).length >= 2 ? 2 : 1);
        if (hunters.includes(r)) {
          team.say(r, `Hunting ${team.label(human).replace('You', 'the driver')}`, `hunt:${r.id}`, 20);
          const d = human.held.length === 0 ? bot.defend(human, rules.hubCenter(enemy)) : defendCommand(dt, human, hunters.length);
          if (d) { d.intake = r.capacityLeft > 0; return d; }
        }
      }
    }

    if(bot.hard && !bot.hunter && !active && role !== 'defender' && untilActive > toSpot+3 && remaining>30) {
      if(r.held.length>=12 && fromWall(myPose().x)>C.FIELD_LENGTH-C.ALLIANCE_ZONE_DEPTH) raidReturning=true;
      if(!r.held.length) raidReturning=false;
      if(raidReturning) {
        const goal=side(r.alliance,C.ALLIANCE_ZONE_DEPTH+C.HUB_SIZE/2+1.3,myLane());
        const cmd=bot.driveTo(goal); cmd.intake=r.capacityLeft>0;
        cmd.pass=!inZone() && dist(myPose(),goal)<.9; return cmd;
      }
      const raid=r.capacityLeft>0 ? nearestFuel(p=>fromWall(p.x)>C.FIELD_LENGTH-C.ALLIANCE_ZONE_DEPTH && canRaid(p),3) : null;
      if(raid) return collect(raid);
    }

    // A feeder keeps the zone stocked until END GAME, then scores like everyone else.
    if (role === 'feeder' && ctx.clock.current.id !== 'endgame' && !elite()) return feedCommand(active ? 0 : 6);

    if (!elite() && role === 'defender' && !active && rules.hubActive(enemy) && bot.smart && team.members.length > 1 && remaining > 30) {
      const d = defendCommand(dt, team.scout.topScorer());
      if (d) { d.intake = r.capacityLeft > 0; return d; }
    }

    if (elite()) return decideElite(dt, { active, untilActive, spot, toSpot, remaining });

    if (active || untilActive < toSpot + 0.4) {
      const live = active || untilActive < 0.6; // shots land after activation
      // Einstein amortizes barrier crossings over larger loads; both competitive skills leave slack so the
      // hopper is empty before the shift ends instead of carrying FUEL through 25 s of an inactive HUB.
      const enough = bot.hard ? Math.min(r.config.hopperCapacity * (bot.hunter ? 0.8 : 0.5), bot.hunter ? 64 : 24) : Math.min(r.config.hopperCapacity, 48);
      const margin = bot.hard ? 3.5 : 1;
      // A turret empties as it goes (it shoots while it intakes). A chassis-aimed robot has to stop and square up for
      // every volley, so it doesn't run back to its stance for a handful: it fills a real batch first (zone, then neutral).
      const batch = chassisAim ? Math.min(r.config.hopperCapacity * 0.5, 25) : 1;
      if (r.held.length > 0 && ((inZone() && (r.held.length >= batch || levelStance !== null && dist(myPose(), levelStance) < 0.6)) || r.capacityLeft === 0 || r.held.length >= enough || activeLeft < toSpot + r.held.length / r.config.launcher.rate + margin || !active)) {
        return shootingCommand(live);
      }
      // Empty (or nearly): refill nearby; head back before the shift runs out.
      if (bot.hunter) {
        const sw = sweepCommand((p) => fromWall(p.x) <= C.FIELD_LENGTH - C.ALLIANCE_ZONE_DEPTH - 0.3 && travelTime(p) + travelTime(spot) < Math.max(4, activeLeft - 1), { shoot: inZone() && live && r.held.length > 0 });
        if (sw) return sw;
      }
      const near = nearestFuel((p) => travelTime(p) + travelTime(spot) < Math.max(4, activeLeft - 1));
      if (near) return collect(near, { shoot: inZone() && live && r.held.length > 0 });
      return shootingCommand(live);
    }

    // Our HUB is inactive: fill the hopper, keep the zone stocked, and be at the line when it lights up.
    if (r.capacityLeft > 0) {
      if (bot.hunter) {
        const sw = sweepCommand((q) => fromWall(q.x) <= C.FIELD_LENGTH - C.ALLIANCE_ZONE_DEPTH - 0.3 && travelTime(q) + travelTime(spot) < untilActive + 0.5);
        if (sw) return sw;
      }
      const p = nearestFuel((q) => travelTime(q) + travelTime(spot) < untilActive + 0.5);
      if (p) return collect(p);
    }
    // Full with time to spare and their HUB live: on 'press', go make their shift harder, back in time for ours.
    if (r.capacityLeft === 0 && team.strategy === 'press' && bot.smart && rules.hubActive(enemy) && untilActive > toSpot + 4 && remaining > 30) {
      const d = defendCommand(dt, team.scout.topScorer());
      if (d) return d;
    }
    // Full with a long wait: don't sit idle. Lob part of the load into our zone (a stockpile for the shift) and refill,
    // then be back at the line, full, in time for the HUB.
    if (r.capacityLeft === 0 || r.held.length >= r.config.hopperCapacity - 2) {
      if (ctx.clock.current.id !== 'endgame' && remaining > 30 && untilActive > toSpot + 7 && r.config.launcher.enabled) {
        team.say(r, `Full (${r.held.length}) — feeding the zone until our shift`, `feedfull:${r.id}`, 25);
        return feedCommand(Math.max(0, r.config.hopperCapacity - 12));
      }
      team.say(r, `Full (${r.held.length}) — staged at the line`, `full:${r.id}`, 25);
    }
    const cmd = bot.driveTo(spot);
    cmd.intake = r.capacityLeft > 0;
    return cmd;
  };

  // ── Einstein cycle economics. A championship driver never asks "is the hopper full yet?". They ask whether the next
  // strip of FUEL raises or lowers their FUEL per second once the drive home and the dump are counted, and they are
  // always home and empty before the HUB (or the match) shuts off.
  // Scored FUEL rolls out of the HUB onto the NEUTRAL ZONE carpet behind it, and a pile of a hundred is gone four seconds
  // later. The robot that is already waiting there gets it: ours while we score, theirs while they do (which also
  // leaves the opponents nothing to reload with).
  const discharge = (a: 'blue' | 'red') => rules.fuelInHub(a) + ctx.robots.reduce((n, o) =>
    n + (o.alliance === a && o.lastCommand.shoot && rules.inAllianceZone(o) ? Math.min(o.held.length, o.config.launcher.rate * 2) : 0), 0);
  const pileSpot = (a: 'blue' | 'red'): FieldPoint => {
    const hub = rules.hubCenter(a);
    return { x: hub.x + (a === 'blue' ? 1 : -1) * (C.HUB_SIZE / 2 + 1.9), y: hub.y + (r.station - 2) * 0.95 };
  };
  const pileClaims = team.memo('pileClaims', () => new Map<string, { id: number; until: number }>());
  const pileWatch = (a: 'blue' | 'red', ok: (q: FieldPoint) => boolean): RobotCommand | null => {
    if (r.capacityLeft < 8 || discharge(a) < 12) return null;
    const p = pileSpot(a), me = myPose();
    const claim = pileClaims.get(a);
    if ((claim && claim.id !== r.id && claim.until > ctx.clock.elapsed) || !ok(p)) return null;
    // Already rolling out around the spot: the sweep planner takes it from here.
    let lying = 0;
    for (const { p: q } of scanFuel()) if (dist(q, p) < 2.2 && ++lying >= 6) return null;
    pileClaims.set(a, { id: r.id, until: ctx.clock.elapsed + 0.5 });
    const hub = rules.hubCenter(a);
    const cmd = bot.driveTo(p, dist(me, p) < 1.2 ? Math.atan2(hub.y - me.y, hub.x - me.x) + r.intakeYawOffset : undefined, undefined, 0.5);
    cmd.intake = r.capacityLeft > 0;
    return cmd;
  };
  // While our HUB is off, a full hopper is wasted time. A FEED lob from anywhere in the NEUTRAL ZONE lands against our
  // own wall (measured: 40 of 40, tests/slow/einstein-passmap.test.ts), so a full robot lobs its load home and goes
  // straight back to collecting. By the time our HUB lights up the FUEL the opponents were going to reload with is
  // stacked in our zone, a few metres from our stances.
  const towerY = towerCenter.y;
  const lobLane = (y: number) => Math.abs(y - towerY) > 1.4 && Math.abs(y - hubP.y) > 1.2;
  const lobStart = C.ALLIANCE_ZONE_DEPTH + C.HUB_SIZE + 0.3;
  const lobLanes = [towerY - 1.65, towerY + 1.65, hubP.y - 1.5, hubP.y + 1.5].filter(lobLane);
  const canLobHere = () => {
    const me = myPose();
    return fromWall(me.x) >= lobStart && lobLane(me.y) && !onBump(me) &&
      (!r.hasHood || !rules.nearTrenchArm(r, 0.85));
  };
  const lobPosition = (): FieldPoint => {
    const me = myPose();
    const y = lobLanes.reduce((best, lane) => Math.abs(lane - me.y) < Math.abs(best - me.y) ? lane : best);
    const x = clamp(fromWall(me.x), lobStart + 0.35, C.FIELD_LENGTH - lobStart - 0.35);
    return { x: side(r.alliance, x, 0).x, y };
  };
  const lobCommand = (position: FieldPoint, rolling?: RobotCommand): RobotCommand => {
    const me = myPose();
    const face = (r.alliance === 'blue' ? Math.PI : 0) + r.shotYawOffset;
    const parked = { ...IDLE_COMMAND, intake: r.capacityLeft > 0, omega: chassisAim ? turnToward(me.yaw, face, r.config.maxOmega) : 0 };
    if (!canLobHere()) return { ...bot.driveTo(position, chassisAim ? face : undefined, undefined, 0.4), intake: parked.intake };
    const cmd = !chassisAim && rolling ? rolling : parked;
    if (!chassisAim) limitDrive(cmd, 2.5);
    cmd.pass = r.uprightness >= 0.99 && (chassisAim ? r.speed < 0.6 && Math.abs(wrapAngle(face - me.yaw)) < 0.14 : r.speed < 2.8);
    return cmd;
  };
  let lobbing = false;
  /** Give up on the current strip and write its FUEL off for a while (wedged, on a ramp, under a robot, out of reach). */
  const dropSweep = () => {
    if (!sweepPlan) return;
    const until = ctx.clock.elapsed + 6;
    for (let s = 0; s <= sweepPlan.len + 0.01; s += 0.5) blocked.push({ p: { x: sweepPlan.a.x + sweepPlan.dir.x * s, y: sweepPlan.a.y + sweepPlan.dir.y * s }, until });
    if (blocked.length > 60) blocked.splice(0, blocked.length - 60);
    sweepPlan = null;
    sweepClaims.delete(r.id);
  };
  const pressure = (dt: number, untilActive: number, spot: FieldPoint): RobotCommand | null => {
    if (!rules.hubActive(enemy) || othersDefending() > 0 || ctx.clock.elapsed < giveUpUntil) return null;
    const dedicated = bot.role === 'defender';
    const press = team.strategy === 'press';
    const hub = rules.hubCenter(enemy);
    const targets = team.opponents.filter((o) => {
      if (o.isClimbing || o.tippedOver || !o.config.launcher.enabled || (!dedicated && !press && o.controller !== 'player')) return false;
      if (o.held.length < Math.min(8, o.config.hopperCapacity) && !(o.lastCommand.shoot && o.held.length)) return false;
      const p = o.pose, v = o.fieldVelocity;
      const projected = { x: p.x + v.vx * 0.7, y: p.y + v.vy * 0.7 };
      return rules.inAllianceZone(o) || (dist(p, hub) < 4.5 && dist(projected, hub) < dist(p, hub) - 0.35);
    });
    const target = targets.sort((a, b) => Number(b.controller === 'player') - Number(a.controller === 'player') ||
      Number(b.lastCommand.shoot) - Number(a.lastCommand.shoot) || b.held.length - a.held.length)[0];
    if (!target) return null;
    const p = target.pose, toTarget = travelTime(p);
    const volleyTime = target.held.length / Math.max(1, target.config.launcher.rate * 0.7);
    const timeToScore = rules.inAllianceZone(target) ? 1.5 : 3;
    if (toTarget > volleyTime + timeToScore) return null;
    // Budget the trip from the shooter back to our stance, including both HUB rows when we cross the whole field.
    if (toTarget + travelBetween(p, spot) + 1.5 >= untilActive || toTarget + 0.5 >= rules.secondsActiveRemaining(enemy)) return null;
    const eligible = (m: Robot) => m.controller === 'bot' && !m.isClimbing && !m.tippedOver &&
      (team.role(m) === 'defender' || m.held.length >= m.config.hopperCapacity * 0.6);
    const cost = (m: Robot) => dist(m.pose, p) / Math.max(1, m.config.maxSpeed) - (m.config.shotBlocker ? 0.8 : 0) - (team.role(m) === 'defender' ? 0.6 : 0);
    const myCost = cost(r);
    if (!eligible(r) || team.members.some((m) => m !== r && eligible(m) &&
      dist(m.pose, p) / Math.max(1, m.config.maxSpeed * 0.8) + travelBetween(p, spot) + 1.5 < untilActive &&
      (cost(m) < myCost || (cost(m) === myCost && m.id < r.id)))) return null;
    const cmd = defendCommand(dt, target, 1, true);
    if (!cmd) return null;
    cmd.intake = !cmd.block && !rules.inAllianceZone(target) && r.capacityLeft > 0;
    if (target.controller === 'player') team.say(r, `Hunting ${team.label(target).replace('You', 'the driver')}`, `hunt:${r.id}`, 20);
    bot.note = 'pressure';
    return cmd;
  };
  let tripStart = 0, homing = false, lastActiveAt = -99, gainAt = 0, gainHeld = 0;
  /** Seconds after our HUB shuts off in which a volley still gets there in time to count (3 s grace less the flight). */
  const GRACE_FIRE = 1.7;
  const decideElite = (dt: number, s: { active: boolean; untilActive: number; spot: FieldPoint; toSpot: number; remaining: number }): RobotCommand => {
    const { active, untilActive, spot, toSpot, remaining } = s;
    const now = ctx.clock.elapsed, h = r.held.length;
    const dump = (n: number) => n / r.config.launcher.rate + (chassisAim ? 1.0 : 0.4);
    if (h === 0) { tripStart = now; homing = false; }
    if (h !== gainHeld) { if (h > gainHeld) gainAt = now; gainHeld = h; }
    if (active) lastActiveAt = now;
    const grace = !active && h > 0 && inZone() && now - lastActiveAt < GRACE_FIRE && remaining > 0;
    // AUTO is one more scoring window, played the same way but on our half only (G403: never across the CENTER LINE).
    const auto = ctx.clock.current.id === 'auto';
    const ours = (q: FieldPoint) => auto ? fromWall(q.x) < C.CENTER_X - 0.2 : fromWall(q.x) <= C.FIELD_LENGTH - C.ALLIANCE_ZONE_DEPTH - 0.3;
    if (bot.role === 'feeder' && active && !auto && ctx.clock.current.id !== 'endgame') return feedCommand(0);
    if (active || grace) {
      lobbing = false;
      // Seconds we can still score in: this active stretch plus the grace, or what is left of the match.
      const windowLeft = active ? Math.min(rules.secondsActiveRemaining(r.alliance) + GRACE_FIRE, remaining) : GRACE_FIRE - (now - lastActiveAt);
      const lastWindow = remaining - windowLeft < 1;
      const batch = chassisAim ? Math.min(r.config.hopperCapacity * 0.5, 25) : 10;
      const atStance = myStance !== null && dist(myPose(), myStance) < 0.6;
      const fitsTrip = (t: number, end: FieldPoint, n: number) => windowLeft > t + travelBetween(end, spot) * 1.2 + dump(n) + 0.8;
      const reachable = (q: FieldPoint) => ours(q) && fitsTrip(travelTime(q), q, h + 4);
      if (h > 0 && !homing) {
        if (r.capacityLeft === 0 || grace || (inZone() && (h >= batch || atStance))) homing = true;
        else if (windowLeft < toSpot * 1.2 + dump(h) + 0.8) homing = lastWindow || h >= Math.max(4, r.config.hopperCapacity * 0.1);
        // Chasing FUEL that isn't coming in (wedged, taken, on a BUMP): take what we have home.
        else if (now - gainAt > 2.2 && now - tripStart > 2.2 && h >= 5 && (!sweepPlan || (sweepPlan.started && now - sweepPlan.startedAt > 2.2))) { homing = true; dropSweep(); }
        else {
          const out = sweepOutlook(reachable);
          if (!out) homing = h >= 4 || !nearestFuel(reachable, 6);
          else {
            // Marginal value: take the strip only if FUEL per second for the whole trip goes up with it.
            const elapsed = now - tripStart, n = h + out.gain;
            const rateNow = h / (elapsed + toSpot + dump(h));
            // (What a strip really yields: about 80% of the FUEL counted along it, at half again the planned time.)
            const rateMore = (h + out.gain * 0.8) / (elapsed + out.time * 1.5 + travelBetween(out.end, spot) + dump(n));
            if (rateMore < rateNow) homing = true;
          }
        }
      }
      if (h > 0 && homing) {
        sweepPlan = null;
        sweepClaims.delete(r.id);
        bot.note = 'home';
        return eliteShoot(true, dt);
      }
      if (sweepPlan && sweepPlan.started && now - gainAt > 2.2 && now - sweepPlan.startedAt > 2.2) { dropSweep(); gainAt = now; }
      const pile = active ? pileWatch(r.alliance, reachable) : null;
      if (pile) { bot.note = 'pile'; gainAt = now; return pile; }
      // Nothing aboard that is worth the drive: collect what fits in the window (or, failing that, for the next one).
      const sw = sweepCommand(reachable) ?? (lastWindow ? null : sweepCommand(ours));
      if (sw) { bot.note = 'sweep'; return chassisAim ? sw : turretScore(sw, true); }
      const near = nearestFuel(reachable) ?? (lastWindow ? null : nearestFuel(ours));
      if (near) { bot.note = 'single'; const cmd = collect(near); return chassisAim ? cmd : turretScore(cmd, true); }
      bot.note = 'nofuel';
      return eliteShoot(true, dt);
    }
    homing = false;
    // Keep working until the route home actually consumes what remains of the inactive shift.
    const counter = pressure(dt, untilActive, spot);
    if (counter) return counter;
    const cap = r.config.hopperCapacity;
    const leaveIn = untilActive - toSpot;
    const inTime = (q: FieldPoint) => ours(q) && travelTime(q) + travelBetween(q, spot) + 0.65 < untilActive + (h === 0 ? 1.5 : 0);
    const feeder = bot.role === 'feeder';
    const canFeed = !auto && r.config.launcher.enabled && (feeder || (fromWall(myPose().x) > lobStart - 0.65 && leaveIn > 1.5));
    const startLoad = feeder ? Math.min(cap, 8) : Math.ceil(cap * 0.88);
    const keep = feeder ? 0 : Math.ceil(cap * (leaveIn > 9 ? 0.25 : 0.68));
    if (!canFeed || h <= keep) lobbing = false;
    else if (h >= startLoad) lobbing = true;
    if (lobbing) {
      const here = canLobHere();
      const position = here ? myPose() : lobPosition();
      const hasTime = feeder || (here ? leaveIn > 1.5 : travelTime(position) + travelBetween(position, spot) + 2 < untilActive);
      if (hasTime) {
        // A turret can keep the intake moving through a strip while it feeds. With no strip it still unloads here.
        const feedable = (q: FieldPoint) => inTime(q) && fromWall(q.x) >= lobStart && lobLane(q.y) && !onBump(q);
        const collectWhileFeeding = here && !chassisAim && r.capacityLeft > 0 ? sweepCommand(feedable) : null;
        bot.note = collectWhileFeeding ? 'fill-lob' : 'lob';
        return lobCommand(position, collectWhileFeeding ?? undefined);
      }
    }
    if (r.capacityLeft > 0 && (leaveIn > 0.65 || h === 0 || feeder)) {
      const collectOffShift = feeder ? (q: FieldPoint) => ours(q) && fromWall(q.x) >= lobStart : inTime;
      const pile = pileWatch(enemy, inTime);
      if (pile) { bot.note = 'raid-pile'; return pile; }
      // A strip that stopped paying (under a TRENCH arm with a full net, wedged, taken): drop it and look elsewhere.
      if (sweepPlan && sweepPlan.started && r.capacityLeft > 0 && now - gainAt > 2.5 && now - sweepPlan.startedAt > 2.5) { dropSweep(); gainAt = now; }
      const sw = sweepCommand(collectOffShift);
      if (sw) { bot.note = 'fill-sweep'; return sw; }
      const p = nearestFuel(collectOffShift);
      if (p) { bot.note = 'fill-single'; return collect(p); }
    }
    if (feeder || !h || (!insideZone() && leaveIn > 1.25)) {
      bot.note = 'standby';
      const me = myPose();
      // Wait on the neutral side, clear of the crossing entrances, where a new discharge can be collected.
      const wait = fromWall(me.x) > lobStart + 0.55 && !onBump(me) ? me : side(r.alliance, lobStart + 0.85, myLane());
      return { ...bot.driveTo(wait), intake: r.capacityLeft > 0 };
    }
    if (r.capacityLeft === 0 || h >= cap - 2) team.say(r, `Full (${h}) — staged at the line`, `full:${r.id}`, 25);
    bot.note = 'stage';
    const cmd = eliteShoot(untilActive < 0.6, dt);
    cmd.intake = r.capacityLeft > 0;
    return cmd;
  };

  // G418: once a pin count has started against us it only clears 6 ft apart. Drop everything and open that gap, in the
  // direction (of eight) that gets furthest from the robots we are counted against while staying on the carpet.
  const clearPin = (): RobotCommand | null => {
    const ids = rules.pinnedBy(r.id);
    if (!ids.length) return null;
    const others = ctx.robots.filter((o) => ids.includes(o.id));
    const me = myPose();
    let goal: { x: number; y: number } = me, best = -Infinity;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const g = { x: clamp(me.x + Math.cos(a) * 2.5, half + 0.2, C.FIELD_LENGTH - half - 0.2), y: clamp(me.y + Math.sin(a) * 2.5, half + 0.2, C.FIELD_WIDTH - half - 0.2) };
      const score = Math.min(...others.map((o) => dist(g, o.pose)));
      if (score > best) { best = score; goal = g; }
    }
    team.say(r, 'Pin count on us — backing off 6 ft', `pinclear:${r.id}`, 10);
    const cmd = bot.driveTo(goal);
    cmd.intake = r.capacityLeft > 0;
    cmd.shoot = inZone() && rules.hubActive(r.alliance) && r.held.length > 0;
    return cmd;
  };

  // A raised shooter hood blocks the robot at a TRENCH arm: drivers stow it (stop shooting) before rolling through.
  const stowNearTrench = (cmd: RobotCommand): RobotCommand => {
    // Only while rolling: a robot planted at a stance beside an arm keeps shooting.
    if (!r.hasHood || r.speed < 0.8 || !rules.nearTrenchArm(r, 1.2)) return cmd;
    return { ...cmd, shoot: false, pass: false, aim: false };
  };
  /** Direction (+1/-1 along x) of the BUMP crossing under way, 0 when not on a BUMP. */
  let bumpCrossing = 0;
  const bot: CycleBot = new CycleBot(ctx, r, {
    batch: Infinity,
    yieldToDriver: true,
    // Every decision is made by `think`; the generic collector is only the fallback.
    tactics: (dt) => {
      poseCache = null;
      const human = driver();
      driverLane = human ? { pose: human.pose, ...human.fieldVelocity, reach: Math.hypot(human.footprint.length, human.footprint.width) / 2 + 0.8 } : null;
      return stowNearTrench(clearPin() ?? think(dt));
    },
    // Touching an opponent inside its own ALLIANCE ZONE draws a strict G418 pin count: give it room.
    cautious: (o) => rules.inAllianceZone(o),
    accepts: (_i, p) => fromWall(p.x) < C.CENTER_X && !onBump(p),
    // Beached on a BUMP: the ridge runs along the field, so sliding along it or spinning (the generic way out) never
    // frees the robot. Drive straight off, square and without turning: first down the ramp the robot's center is on
    // (from a standstill it can't climb the rest of the ridge; the route brings it back over with momentum), then the
    // other way.
    unstick: (attempt, want) => {
      const me = myPose();
      const band = onBump(me) ? BANDS.find((b) => me.x > b.xMin - 0.25 && me.x < b.xMax + 0.25) : undefined;
      if (!band) return null;
      const off = me.x - (band.xMin + band.xMax) / 2;
      const downhill = Math.abs(off) > 0.05 ? Math.sign(off) : Math.sign(want.x) || 1;
      bumpCrossing = 0;
      return { vx: downhill * (attempt % 2 ? -1 : 1) * r.config.maxSpeed * 0.8, vy: 0, omega: 0 };
    },
    supply: () => ({ ...side(r.alliance, 1.1, C.OUTPOST_AREA_WIDTH / 2), yaw: r.alliance === 'blue' ? 0 : Math.PI }),
    onStuck: () => { if (chase) blocked.push({ p: chase.p, until: ctx.clock.elapsed + 8 }); chase = null; },
    release: () => r.climbPhase === 'hanging' && ctx.clock.driveRemaining > 40,
    route: (goal) => {
      const me = myPose();
      // Once on a BUMP, finish the crossing the way we came in. A goal that changes mid-crossing (a new FUEL, the plan
      // switching) had robots reverse on the ramp: they crawled back up, stopped across the ridge and beached on it.
      // Only a lane closed ahead turns us back (routeRebuiltTraffic backs out of it).
      const band = onBump(me) ? BANDS.find((b) => me.x > b.xMin - 0.25 && me.x < b.xMax + 0.25) : undefined;
      if (!band) bumpCrossing = 0;
      else {
        if (!bumpCrossing) bumpCrossing = Math.abs(r.fieldVelocity.vx) > 0.3 ? Math.sign(r.fieldVelocity.vx) : Math.sign(goal.x - me.x) || 1;
        const beyond = bumpCrossing > 0 ? band.xMax + half + 0.6 : band.xMin - half - 0.6;
        if (Math.sign(goal.x - me.x) !== bumpCrossing || onBump(goal)) goal = { x: beyond, y: me.y };
      }
      // Einstein doesn't thread the TRENCH with a net hopper within a finger of the arm: a stretched load goes over a BUMP.
      const via = routeRebuiltTraffic(me, goal, openBands(), half, r.clearanceHeight + (elite() && r.config.hopperExpansion ? 0.02 : 0),
        ctx.robots.filter(other => other !== r).map(other => ({ ...other.pose,
          halfWidth: Math.max(other.footprint.length, other.footprint.width) / 2, speed: other.speed, driver: other.controller === 'player' })), bot.hard,
        // Einstein only treats a lane as closed by a robot stopped ON the BUMP or under the TRENCH. Robots creeping along
        // a strip beside the row, or waiting their turn at the entrance, are not parked in it (two partners that each
        // read the other as a closed lane stood at a BUMP for six seconds).
        elite() ? { speed: 0.25, reach: 0.15 - half } : undefined);
      // Backing out of a lane closed ahead: that is the crossing now.
      if (band && (via.x - me.x) * bumpCrossing < -0.1) bumpCrossing = -bumpCrossing;
      return via === goal ? aroundCircles(myPose(), goal, [tower]) : via;
    },
    score: () => stowNearTrench(shootingCommand(rules.hubActive(r.alliance))),
  });
  return bot;
}
