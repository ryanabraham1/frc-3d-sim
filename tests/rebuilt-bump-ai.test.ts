/**
 * REBUILT bots around the BUMPs and the human driver: they cross a BUMP without beaching on it, take another lane
 * when the driver parks at an exit, and don't stall in the neutral zone (or stop shooting) because the driver is near.
 */
import { beforeAll, expect, it } from 'vitest';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { HeadlessSim } from '../src/engine/testing/headless';
import { CycleBot } from '../src/engine/ai/cycleBot';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { routeThroughBands } from '../src/engine/ai/steering';
import { getSeason } from '../src/seasons';
import { BANDS } from '../src/seasons/2026-rebuilt/autopilot';
import { routeRebuiltTraffic } from '../src/seasons/2026-rebuilt/traffic';
import type { RebuiltRules } from '../src/seasons/2026-rebuilt/rules';
import * as C from '../src/seasons/2026-rebuilt/constants';

let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });
const season = getSeason('2026-rebuilt');
const band = BANDS[0];
const UPPER = (band.gaps[2].yMin + band.gaps[2].yMax) / 2, LOWER = (band.gaps[1].yMin + band.gaps[1].yMax) / 2;

type P = { x: number; y: number; yaw?: number };
/**
 * A loaded blue Einstein bot in TELEOP (SHIFT 1, our HUB active), with the human driver parked at `driver` (or off by
 * the wall). Returns when it first crossed home past the HUB row and when it first fired.
 */
function run(bot: P, driver: P | null, secs = 8, opts: { chassis?: boolean } = {}) {
  const config = opts.chassis ? season.teamRobots!.find(t => t.team === 581)!.config : season.botRobotConfig!();
  const sim = new HeadlessSim(season, R, { robot: season.botRobotConfig!(), alliance: 'blue', station: 1,
    pose: { yaw: 0, ...(driver ?? { x: 1, y: 7.5 }) }, extraRobots: [{ config, alliance: 'blue', station: 2, id: 1, pose: { yaw: Math.PI, ...bot } }] });
  try {
    sim.robot.controller = 'player';
    const rules = sim.rules as RebuiltRules;
    rules.stage();
    rules.onPeriodChange(sim.ctx.clock.start());
    for (const ch of sim.ctx.clock.advance(23.2)) rules.onPeriodChange(ch);
    rules.firstInactive = 'red';
    const me = sim.ctx.robots[1];
    for (const i of me.held.splice(0)) sim.pool.reserve(i);
    for (const i of sim.pool.indices('reserve').slice(0, 30)) { sim.pool.hold(i, me.id); me.held.push(i); }
    const pilot = season.createBotPilot!(sim.ctx, rules, me);
    const dt = sim.physics.dt;
    let crossed = Infinity, fired = Infinity, beached = 0, worstBeached = 0;
    for (let t = 0; t < secs; t += dt) {
      for (const ch of sim.ctx.clock.advance(dt)) rules.onPeriodChange(ch);
      me.enabled = true;
      let cmd = pilot.update(dt);
      const target = rules.aimTarget(me);
      cmd = me.autoAlign(cmd, target);
      me.lastCommand = cmd;
      me.drive(cmd, dt);
      me.tick(dt);
      me.aimTurretAt(target, dt);
      sim.step({ ...IDLE_COMMAND });
      const p = me.pose;
      if (crossed === Infinity && p.x < band.xMin - 0.1) crossed = t;
      if (fired === Infinity && cmd.shoot) fired = t;
      // Stopped on a BUMP while driving at it.
      const onBump = p.x > band.xMin - 0.2 && p.x < band.xMax + 0.2 && p.y > band.gaps[0].yMax && p.y < band.gaps[3].yMin;
      beached = onBump && me.speed < 0.2 && Math.hypot(cmd.vx, cmd.vy) > 0.8 ? beached + dt : 0;
      worstBeached = Math.max(worstBeached, beached);
    }
    return { crossed, fired, worstBeached };
  } finally { sim.dispose(); }
}

it('a driver parked just past a BUMP exit closes that lane: the bot takes another instead of climbing into them', () => {
  const half = 0.48, from = { x: band.xMax + 2, y: UPPER }, goal = { x: 2.4, y: C.HUB_CENTER.y };
  const driver = { x: band.xMin - 0.98, y: UPPER, halfWidth: 0.48, speed: 0, driver: true };
  const route = routeRebuiltTraffic(from, goal, BANDS, half, C.TRENCH_CLEARANCE + 0.05, [driver], true, { speed: 0.25, reach: 0.15 - half });
  expect(Math.abs(route.y - UPPER)).toBeGreaterThan(0.5);
  // A driver parked in front of the entrance on our side closes it too: they won't move off it for us.
  const atEntry = routeRebuiltTraffic(from, goal, BANDS, half, C.TRENCH_CLEARANCE + 0.05,
    [{ ...driver, x: band.xMax + 0.9, y: UPPER - 0.5 }], true, { speed: 0.25, reach: 0.15 - half });
  expect(Math.abs(atEntry.y - UPPER)).toBeGreaterThan(0.5);
});

it('a robot already on a BUMP leaves by its own lane, never across the HUB to another', () => {
  const route = routeThroughBands({ x: C.HUB_CENTER.x + 0.2, y: UPPER }, { x: 2.0, y: 1.0 }, BANDS, 0.45, 0.8, true);
  expect(route.x).toBeLessThan(band.xMin);
  expect(route.y).toBeCloseTo(UPPER);
});

it('a teammate keeps driving at a BUMP the stationary driver waits behind (no phantom collision 4 m out)', () => {
  const config = season.botRobotConfig!();
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x: 3.0, y: UPPER, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 7.4, y: UPPER, yaw: Math.PI } }] });
  try {
    sim.robot.controller = 'player';
    const mate = sim.ctx.robots[1];
    const bot: CycleBot = new CycleBot(sim.ctx, mate, { yieldToDriver: true, tactics: () => bot.driveTo({ x: 5.8, y: UPPER }),
      score: () => ({ ...IDLE_COMMAND }), supply: () => ({ x: 1, y: 1, yaw: 0 }), accepts: () => true });
    expect(bot.update(sim.physics.dt).vx).toBeLessThan(-2);
  } finally { sim.dispose(); }
});

it.each([
  ['parked 0.7 m past the exit', { x: 3.0, y: UPPER }],
  ['parked at the entrance', { x: 6.2, y: 5.0 }],
  ['parked beside the lane', { x: 3.2, y: 6.9 }],
])('a loaded bot comes home and shoots with the driver %s', (_name, driver) => {
  const res = run({ x: 7.0, y: UPPER }, driver);
  expect(res.crossed).toBeLessThan(3.6); // 2.3-3.5 s depending on how the load shifts: moving the start by 1 cm swings it by a second
  expect(res.fired).toBeLessThan(4.5);
  expect(res.worstBeached).toBeLessThan(0.5);
});

// 581, not 254: with a full 80 FUEL on its short 25 in frame 254 tips over in about 8 of 20 such runs (coming off the BUMP or
// riding up a FUEL pile; 3 of 20 when it was drawn 27 in long), which is about the robot, not about the driver in the way.
it('a dumper comes home to shoot with the driver parked in the middle of the zone', () => {
  const res = run({ x: 7.0, y: UPPER }, { x: 2.5, y: 4.4 }, 10, { chassis: true });
  expect(res.fired).toBeLessThan(8);
});

it('a loaded bot starting at the foot of a BUMP gets over it without beaching', () => {
  // (Not on the ramp itself: a robot spawned there starts embedded in the BUMP.)
  for (const y of [UPPER, LOWER]) {
    const res = run({ x: band.xMax + 0.75, y }, null, 5);
    expect(res.crossed).toBeLessThan(2.5);
    expect(res.worstBeached).toBeLessThan(0.5);
  }
});
