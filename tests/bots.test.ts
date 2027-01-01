import { beforeAll, describe, expect, it } from 'vitest';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { routeThroughBands } from '../src/engine/ai/steering';
import { CycleBot } from '../src/engine/ai/cycleBot';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { HeadlessSim } from '../src/engine/testing/headless';
import { localSetup } from '../src/engine/core/game';
import { fieldToSpot, footprintPoly, polysOverlap } from '../src/engine/startPose';
import { footprint } from '../src/engine/robot/config';
import { defaultSettings } from '../src/app/menu';
import { SEASONS } from '../src/seasons';

import { radioFor, TeamBrain } from '../src/engine/ai/team';

let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });

describe.each(SEASONS)('$name AI', (season) => {
  it('fills six unique stations and keeps solo practice available', () => {
    const settings = defaultSettings(season);
    const setup = localSetup(settings, season);
    expect(setup.robots).toHaveLength(6);
    expect(new Set(setup.robots.map((r) => r.slot)).size).toBe(6);
    expect(setup.robots.filter((r) => r.alliance === settings.alliance)).toHaveLength(3);
    expect(setup.robots[0].name).toBe('You');
    expect(setup.robots.slice(1).every((r) => !r.manualAuto)).toBe(true);
    expect(localSetup({ ...settings, aiOpponents: false }, season).robots).toHaveLength(1);
  });

  it('places bots clear of a custom player starting spot', () => {
    const settings = defaultSettings(season);
    const dims = { length: season.fieldLength, width: season.fieldWidth, symmetry: season.mapSymmetry };
    settings.startSpot = fieldToSpot(dims, settings.alliance, season.startPose(settings.alliance, 1));
    const robots = localSetup(settings, season).robots;
    for (let i = 0; i < robots.length; i++) for (let j = i + 1; j < robots.length; j++) {
      const a = footprint(robots[i].config), b = footprint(robots[j].config);
      expect(polysOverlap(footprintPoly(robots[i].start!, a.length, a.width), footprintPoly(robots[j].start!, b.length, b.width))).toBe(false);
    }
  });

  it('bots play real robots with stock hardware: no edge over the same robot in a player\'s hands', () => {
    const settings = defaultSettings(season), preset = season.robotPresets![0];
    const same = Object.fromEntries([1, 2, 3].map((k) => [k, preset.id]));
    const setup = localSetup({ ...settings, aiOpponent: { archetypes: same } }, season);
    for (const r of setup.robots.filter((r) => r.alliance !== settings.alliance)) {
      expect(r.config.maxSpeed).toBe(preset.config.maxSpeed);
      expect(r.config.launcher.spread).toBe(preset.config.launcher.spread);
    }
    expect(settings.robot).toEqual(setup.robots[0].config);
    // Without orders the opponents play real team robots (their own models) from the season's lineup.
    const lineup = localSetup({ ...settings }, season).robots.filter((r) => r.alliance !== settings.alliance);
    // A standalone game with no real robots yet (WCP CADathon) plays its derived archetype presets instead.
    const builds = season.id === 'wcp-hero-heist' ? [...(season.teamRobots ?? []), ...(season.robotPresets ?? [])] : season.teamRobots?.length ? season.teamRobots : season.robotPresets ?? [];
    for (const r of lineup) expect(builds.some((t) => t.config.model === r.config.model)).toBe(true);
    if (season.id === '2024-crescendo') for (const r of lineup) { expect(r.config.launcher.turret).toBe(false); expect(r.config.intake.ground).toBe(true); }
  });

  it.each(['blue', 'red'] as const)('collects and scores repeated TELEOP cycles for %s', (alliance) => {
    const sim = new HeadlessSim(season, R, { robot: season.robotDefaults, alliance, pose: season.startPose(alliance, 2) });
    try {
      sim.ctx.humanPlayerIsAuto = () => true;
      sim.rules.stage();
      sim.rules.onPeriodChange(sim.ctx.clock.start());
      while (sim.ctx.clock.mode !== 'teleop') {
        for (const change of sim.ctx.clock.advance(0.1)) sim.rules.onPeriodChange(change);
      }
      const bot = season.createBotPilot!(sim.ctx, sim.rules, sim.robot);
      for (let step = 0; step < 60 / sim.physics.dt; step++) {
        for (const change of sim.ctx.clock.advance(sim.physics.dt)) sim.rules.onPeriodChange(change);
        sim.step(bot.update(sim.physics.dt));
      }
      const scored = season.testing!.goalCount(sim.ctx, alliance);
      expect(scored).toBeGreaterThan(season.robotDefaults.preload);
    } finally { sim.dispose(); }
  });
});

it('two AI robots pass head-on without needing the player to bump them', () => {
  const season = SEASONS[0], x = season.fieldLength / 2, y = season.fieldWidth / 2;
  const sim = new HeadlessSim(season, R, { robot: season.robotDefaults, alliance: 'blue', pose: { x: x - 1.5, y, yaw: 0 },
    extraRobots: [{ config: season.robotDefaults, alliance: 'blue', station: 1, pose: { x: x + 1.5, y, yaw: Math.PI }, id: 1 }] });
  try {
    sim.ctx.clock.start();
    const robots = sim.ctx.robots;
    const goals = [{ x: x + 1.5, y }, { x: x - 1.5, y }];
    const pilots = robots.map((r, i) => {
      const pilot: CycleBot = new CycleBot(sim.ctx, r, { accepts: () => false, supply: () => ({ ...goals[i], yaw: 0 }), wantsScore: () => true, score: () => pilot.driveTo(goals[i]) });
      return pilot;
    });
    for (let i = 0; i < 8 / sim.physics.dt; i++) {
      sim.ctx.clock.advance(sim.physics.dt);
      for (const [k, r] of robots.entries()) { r.enabled = true; r.drive(pilots[k].update(sim.physics.dt), sim.physics.dt); r.tick(sim.physics.dt); }
      sim.physics.step();
    }
    for (const [i, r] of robots.entries()) expect(Math.hypot(r.pose.x - goals[i].x, r.pose.y - goals[i].y)).toBeLessThan(0.5);
  } finally { sim.dispose(); }
});

it('routes to fuel inside a barrier lane instead of stopping at its exit', () => {
  const goal = { x: 2, y: 1.5 };
  expect(routeThroughBands({ x: 0.6, y: 1.5 }, goal, [{ xMin: 1, xMax: 3, gaps: [{ yMin: 0, yMax: 3 }] }], 0.4, 0.5)).toBe(goal);
});

it('a beached robot calls for help, a teammate pushes, then backs off if it will not come free', () => {
  const season = SEASONS.find((s) => s.id === '2026-rebuilt')!;
  const config = season.botRobotConfig!();
  const sim = new HeadlessSim(season, R, { robot: config, alliance: 'blue', station: 2, pose: { x: 2.5, y: 4.5, yaw: 0 },
    extraRobots: [{ config, alliance: 'blue', station: 1, pose: { x: 2.53, y: 6.78, yaw: 0 }, id: 1 }] });
  try {
    sim.rules.stage();
    sim.rules.onPeriodChange(sim.ctx.clock.start());
    while (sim.ctx.clock.mode !== 'teleop') for (const change of sim.ctx.clock.advance(0.1)) sim.rules.onPeriodChange(change);
    const [stuck, mate] = sim.ctx.robots;
    // The player's robot is high-centered: wheels barely touching, going nowhere however hard it drives.
    Object.defineProperty(stuck, 'traction', { get: () => 0.2, set: () => {} });
    stuck.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
    const pilot = season.createBotPilot!(sim.ctx, sim.rules, mate);
    const dt = sim.physics.dt;
    let closest = Infinity;
    for (let i = 0; i < 24 / dt; i++) {
      for (const change of sim.ctx.clock.advance(dt)) sim.rules.onPeriodChange(change);
      for (const r of sim.ctx.robots) {
        r.enabled = true;
        const cmd = r === stuck ? { ...IDLE_COMMAND, vx: 1.5 } : pilot.update(dt);
        r.lastCommand = cmd; r.drive(cmd, dt); r.tick(dt);
      }
      sim.rules.beforeStep(dt); sim.pool.updateDamping(); sim.physics.step(); sim.rules.afterStep(dt);
      closest = Math.min(closest, Math.hypot(mate.pose.x - stuck.pose.x, mate.pose.y - stuck.pose.y));
    }
    const radio = radioFor(sim.ctx).messages.map((m) => `${m.from}: ${m.text}`);
    console.log(radio.filter((m) => /push|way|backing/.test(m)));
    expect(radio.some((m) => m.includes('need a push'))).toBe(true);
    expect(radio.some((m) => m.startsWith('Blue 1: On my way'))).toBe(true);
    expect(closest).toBeLessThan(1.6);
    expect(radio.some((m) => m.includes('backing off'))).toBe(true);
  } finally { sim.dispose(); }
});

it('teammates follow the player’s orders and every season offers strategies and roles', () => {
  for (const season of SEASONS) {
    expect(season.aiStrategies?.[0].id).toBe('auto');
    expect(season.aiStrategies!.length).toBeGreaterThan(2);
    expect(season.aiRoles!.length).toBeGreaterThan(1);
    const preset = season.robotPresets!.at(-1)!;
    const settings = { ...defaultSettings(season), aiAlly: { archetypes: { 1: preset.id, 3: preset.id } } };
    const normal = localSetup(settings, season);
    expect(normal.robots[1].config.hopperCapacity).toBe(preset.config.hopperCapacity);
    const sim = new HeadlessSim(season, R, { robot: season.robotDefaults, alliance: 'blue', station: 2, pose: season.startPose('blue', 2),
      extraRobots: [{ config: season.robotDefaults, alliance: 'blue', station: 1, pose: season.startPose('blue', 1), id: 1 }] });
    try {
      const role = season.aiRoles!.at(-1)!.id, strategy = season.aiStrategies![2].id;
      sim.ctx.settings.aiAlly = { strategy, roles: { 1: role } };
      season.createBotPilot!(sim.ctx, sim.rules, sim.ctx.robots[1]);
      const team = TeamBrain.for(sim.ctx, 'blue');
      expect(team.role(sim.ctx.robots[1])).toBe(role);
      expect(team.strategy).toBe(strategy);
    } finally { sim.dispose(); }
  }
});
