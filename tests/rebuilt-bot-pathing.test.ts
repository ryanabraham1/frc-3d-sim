import { beforeAll, expect, it } from 'vitest';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { HeadlessSim } from '../src/engine/testing/headless';
import { CycleBot, driverMotion } from '../src/engine/ai/cycleBot';
import { TeamBrain, radioFor } from '../src/engine/ai/team';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { SEASONS } from '../src/seasons';
import { routeThroughBands } from '../src/engine/ai/steering';
import { BANDS } from '../src/seasons/2026-rebuilt/autopilot';
import * as C from '../src/seasons/2026-rebuilt/constants';

const season = SEASONS.find(s => s.id === '2026-rebuilt')!;
let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });

it('routes around its own driver before reaching the bumper', () => {
  const config = season.botRobotConfig!('hard');
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x: 3.5, y: 4.5, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 1.5, y: 4.5, yaw: 0 } }] });
  try {
    const mate = sim.ctx.robots[1];
    const bot = new CycleBot(sim.ctx, mate, { yieldToDriver: true, score: () => ({ ...IDLE_COMMAND }), supply: () => ({ x: 1, y: 1, yaw: 0 }), accepts: () => true });
    sim.robot.lastCommand = { ...IDLE_COMMAND, shoot: true };
    const command = bot.driveTo({ x: 6, y: 4.5 });
    expect(Math.abs(command.vy)).toBeGreaterThan(0.5);
    // An explicit rescue can still approach the driver rather than orbiting forever.
    const rescue = bot.driveTo({ x: 6, y: 4.5 }, undefined, sim.robot);
    expect(Math.abs(rescue.vy)).toBeLessThan(0.01);
  } finally { sim.dispose(); }
});

it('does not send a teammate to shove a stationary shooting or feeding driver', () => {
  const config = season.botRobotConfig!('hard');
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x: 2.5, y: 4.5, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 2.5, y: 6.8, yaw: 0 } }] });
  try {
    sim.ctx.settings.aiAlly = { skill: 'einstein' };
    const team = TeamBrain.for(sim.ctx, 'blue');
    const driver = sim.robot, mate = sim.ctx.robots[1];
    Object.defineProperty(driver, 'traction', { get: () => 0.2 });
    driver.enabled = true;
    driver.lastCommand = { ...IDLE_COMMAND, shoot: true };
    sim.ctx.clock.start();
    for (let i = 0; i < 60; i++) {
      sim.ctx.clock.advance(0.1);
      if (i === 30) driver.lastCommand = { ...IDLE_COMMAND, pass: true };
      team.tick();
      expect(team.rescueFor(mate)).toBeNull();
    }
    expect(radioFor(sim.ctx).messages.some(m => m.text.includes('need a push'))).toBe(false);
    driver.lastCommand = { ...IDLE_COMMAND, vx: 1.5 };
    sim.ctx.clock.advance(0.1);
    team.tick();
    expect(team.rescueFor(mate)?.target).toBe(driver);
  } finally { sim.dispose(); }
});


it('gives a driver crawling through FUEL five seconds before sending a teammate to shove them', () => {
  const config = season.botRobotConfig!('hard');
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x: 2.5, y: 4.5, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 2.5, y: 6.8, yaw: 0 } }] });
  try {
    sim.ctx.settings.aiAlly = { skill: 'einstein' };
    const team = TeamBrain.for(sim.ctx, 'blue');
    const driver = sim.robot, mate = sim.ctx.robots[1];
    Object.defineProperty(driver, 'traction', { get: () => 0.2 }); // wheels on FUEL
    driver.enabled = true;
    driver.lastCommand = { ...IDLE_COMMAND, vx: 1.5 };
    sim.ctx.clock.start();
    for (let i = 0; i < 45; i++) { sim.ctx.clock.advance(0.1); team.tick(); expect(team.rescueFor(mate)).toBeNull(); }
    for (let i = 0; i < 10; i++) { sim.ctx.clock.advance(0.1); team.tick(); }
    expect(team.rescueFor(mate)?.target).toBe(driver);
  } finally { sim.dispose(); }
});

it('a parked teammate steps out of the lane its driver is about to drive through', () => {
  const config = season.botRobotConfig!('hard');
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x: 2, y: 4.5, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 3.7, y: 4.6, yaw: 0 } }] });
  try {
    const mate = sim.ctx.robots[1];
    // Parked (shooting from a stance): its own command doesn't move at all.
    const bot = new CycleBot(sim.ctx, mate, { yieldToDriver: true, tactics: () => ({ ...IDLE_COMMAND }), score: () => ({ ...IDLE_COMMAND }), supply: () => ({ x: 1, y: 1, yaw: 0 }), accepts: () => true });
    Object.defineProperty(sim.robot, 'fieldVelocity', { get: () => ({ vx: 2.5, vy: 0, omega: 0 }) });
    const command = bot.update(sim.physics.dt);
    // Sidestep to the side it's already on (above the driver's path), not into it.
    expect(command.vy).toBeGreaterThan(0.5);
  } finally { sim.dispose(); }
});

it('reads the driver\'s stick: a parked teammate clears the line a driver is pulling away into', () => {
  const config = season.botRobotConfig!('hard');
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x: 2, y: 4.5, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 3.4, y: 4.6, yaw: 0 } }] });
  try {
    const mate = sim.ctx.robots[1];
    const bot = new CycleBot(sim.ctx, mate, { yieldToDriver: true, tactics: () => ({ ...IDLE_COMMAND }), score: () => ({ ...IDLE_COMMAND }), supply: () => ({ x: 1, y: 1, yaw: 0 }), accepts: () => true });
    // Standing still with the stick idle: the teammate stays put.
    expect(Math.hypot(bot.update(sim.physics.dt).vx, bot.update(sim.physics.dt).vy)).toBeLessThan(0.05);
    // Still standing, stick full ahead (just setting off, or shoving): get out of the way now.
    sim.robot.lastCommand = { ...IDLE_COMMAND, vx: 4 };
    expect(driverMotion(sim.robot).vx).toBeGreaterThan(1);
    expect(bot.update(sim.physics.dt).vy).toBeGreaterThan(0.5);
  } finally { sim.dispose(); }
});

it('a teammate crossing ahead of a fast driver goes round their line, not through it', () => {
  const config = season.botRobotConfig!('hard');
  // The driver at 2 m/s along y = 4; the teammate 3.6 m ahead of them, wanting to cross their line (it would be in
  // it about 1.3 s from now, just as they get there).
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x: 6, y: 4, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 9.6, y: 5.6, yaw: 0 } }] });
  try {
    const mate = sim.ctx.robots[1];
    const bot = new CycleBot(sim.ctx, mate, { yieldToDriver: true, score: () => ({ ...IDLE_COMMAND }), supply: () => ({ x: 1, y: 1, yaw: 0 }), accepts: () => true });
    Object.defineProperty(sim.robot, 'fieldVelocity', { get: () => ({ vx: 2, vy: 0, omega: 0 }) });
    const cmd = bot.driveTo({ x: 9.6, y: 1.5 });
    // Straight down would cut across the driver's line: instead it swings away from the oncoming bumper.
    expect(cmd.vx).toBeGreaterThan(0.8);
  } finally { sim.dispose(); }
});

it('a stalled teammate never breaks free by backing into the driver behind it', () => {
  const config = season.botRobotConfig!('hard');
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x: 6, y: 2, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 7.9, y: 2, yaw: 0 } }] });
  try {
    const mate = sim.ctx.robots[1];
    mate.body.setBodyType(R.RigidBodyType.Fixed, true); // wedged: it can't move whatever it commands
    const bot: CycleBot = new CycleBot(sim.ctx, mate, { yieldToDriver: true, tactics: () => bot.driveTo({ x: 12, y: 2 }),
      score: () => ({ ...IDLE_COMMAND }), supply: () => ({ x: 1, y: 1, yaw: 0 }), accepts: () => true });
    sim.ctx.clock.start();
    let escape = null;
    for (let i = 0; i < 200 && !escape; i++) {
      sim.ctx.clock.advance(sim.physics.dt);
      const cmd = bot.update(sim.physics.dt);
      if (bot.note.includes('escape') || Math.hypot(cmd.vx, cmd.vy) > 0.5 && cmd.vx < 1) escape = cmd;
    }
    // The first way out is straight back, at the driver: it takes a sidestep instead.
    expect(escape).not.toBeNull();
    expect(escape!.vx).toBeGreaterThan(-0.3);
  } finally { sim.dispose(); }
});

it('keeps a teammate on course when it is close to a driver but moving away', () => {
  const config = season.botRobotConfig!('hard');
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', pose: { x: 2, y: 4.5, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 3.6, y: 4.5, yaw: 0 } }] });
  try {
    const mate = sim.ctx.robots[1];
    const bot: CycleBot = new CycleBot(sim.ctx, mate, { yieldToDriver: true, tactics: () => bot.driveTo({ x: 6, y: 4.5 }),
      score: () => ({ ...IDLE_COMMAND }), supply: () => ({ x: 1, y: 1, yaw: 0 }), accepts: () => true });
    const command = bot.update(sim.physics.dt);
    expect(command.vx).toBeGreaterThan(1);
    expect(command.vy).toBeCloseTo(0);
  } finally { sim.dispose(); }
});

it('takes the TRENCH when the robot fits under it, the BUMP when it does not', () => {
  // Without the BUMP penalty the BUMP lane is the shorter way here.
  const from = { x: 2.5, y: 1.5 }, to = { x: 7.5, y: 2.0 };
  const trench = routeThroughBands(from, to, BANDS, 0.45, C.TRENCH_SAFE_HEIGHT - 0.05, true);
  expect(trench.y).toBeLessThan(C.TRENCH_OPENING_CENTER_Y * 2);
  const bump = routeThroughBands(from, to, BANDS, 0.45, C.TRENCH_CLEARANCE + 0.2, true);
  expect(bump.y).toBeGreaterThan(C.TRENCH_OPENING_CENTER_Y * 2);
});

it('1678 extends its telescoping hopper once the trench-safe load is nearly full, and drops it when emptied', () => {
  const config = season.teamRobots!.find(r => r.config.model === 'limestone-1678')!.config;
  const sim = new HeadlessSim(season, R, { robot: season.botRobotConfig!('hard'), alliance: 'red', pose: { x: 14, y: 4, yaw: Math.PI },
    extraRobots: [{ config, alliance: 'blue', station: 1, id: 1, pose: { x: 2.5, y: 6.5, yaw: 0 } }] });
  try {
    sim.ctx.settings.aiAlly = { skill: 'einstein' };
    sim.rules.stage();
    sim.rules.onPeriodChange(sim.ctx.clock.start());
    for (const change of sim.ctx.clock.advance(30)) sim.rules.onPeriodChange(change);
    const bot = sim.ctx.robots[1], start = config.hopperExpansion!.startCount;
    expect(bot.manualHopper).toBe(true);
    const pilot = season.createBotPilot!(sim.ctx, sim.rules, bot);
    for (const i of bot.held.splice(0)) sim.pool.reserve(i);
    expect(pilot.update(sim.physics.dt).block).toBe(false);
    for (const i of sim.pool.indices('reserve').slice(0, start - 1)) { sim.pool.hold(i, bot.id); bot.held.push(i); }
    expect(pilot.update(sim.physics.dt).block).toBe(true);
  } finally { sim.dispose(); }
});
