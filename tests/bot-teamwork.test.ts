/** How the bots play together: who fills the AMP, who takes the ALGAE, room at the REEF, full loads at the chute,
 * and what they do about a robot in the way. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { AutoPilot } from '../src/engine/core/season';
import { collectPieces, driveRobot, stepPhysics } from '../src/engine/core/robotStep';
import { aroundCircles } from '../src/engine/ai/cycleBot';
import { bumpersTouch } from '../src/engine/ai/steering';
import { TeamBrain } from '../src/engine/ai/team';
import type { FieldPose } from '../src/engine/coords';
import { loadRapier, type RapierModule } from '../src/engine/physics/world';
import { IDLE_COMMAND, type Robot } from '../src/engine/robot/robot';
import { HeadlessSim } from '../src/engine/testing/headless';
import { SEASONS } from '../src/seasons';
import type { CrescendoRules } from '../src/seasons/2024-crescendo/rules';
import { storage } from '../src/seasons/wcp-hero-heist/config';
import { reefCenter, stations } from '../src/seasons/2025-reefscape/constants';
import type { ReefscapeRules } from '../src/seasons/2025-reefscape/rules';

let R: RapierModule;
beforeAll(async () => { R = await loadRapier(); });
const season = (id: string) => SEASONS.find((s) => s.id === id)!;

/** A blue alliance of the season's bot lineup (robot 0 can be the player). */
function alliance(id: string, poses?: FieldPose[], driver = false): HeadlessSim {
  const s = season(id);
  const config = (k: number) => [...(s.teamRobots ?? []), ...(s.robotPresets ?? [])].find((r) => r.id === s.botArchetype!(k, undefined, false))!.config;
  const sim = new HeadlessSim(s, R, { robot: config(1), alliance: 'blue', station: 1, pose: poses?.[0] ?? s.startPose('blue', 1),
    extraRobots: ([2, 3] as const).map((k) => ({ config: config(k), alliance: 'blue' as const, station: k, pose: poses?.[k - 1] ?? s.startPose('blue', k), id: k - 1 })) });
  sim.robot.controller = driver ? 'player' : 'bot';
  sim.rules.stage();
  sim.rules.onPeriodChange(sim.ctx.clock.start());
  return sim;
}
function toTeleop(sim: HeadlessSim): void {
  while (sim.ctx.clock.mode !== 'teleop') for (const change of sim.ctx.clock.advance(0.1)) sim.rules.onPeriodChange(change);
}
function run(sim: HeadlessSim, pilots: Map<Robot, AutoPilot>, seconds: number, until: () => boolean): void {
  const dt = sim.physics.dt;
  for (let t = 0; t < seconds && !until(); t += dt) {
    for (const change of sim.ctx.clock.advance(dt)) sim.rules.onPeriodChange(change);
    for (const [r, pilot] of pilots) { r.enabled = true; driveRobot(sim.ctx, sim.rules, r, pilot.update(dt), dt, () => {}); }
    collectPieces(sim.ctx, sim.rules, dt, [...pilots.keys()]);
    stepPhysics(sim.ctx, sim.rules, dt);
  }
}

describe('CRESCENDO', () => {
  it('whoever carries a NOTE fills the AMP, one at a time, and nobody brings a third', () => {
    const sim = alliance('2024-crescendo', [{ x: 5, y: 7, yaw: 0 }, { x: 4, y: 7, yaw: 0 }, { x: 5, y: 2, yaw: 0 }]);
    try {
      toTeleop(sim);
      const rules = sim.rules as CrescendoRules;
      for (const r of sim.ctx.robots) expect(rules.heldNote(r)).toBeDefined();
      const pilots = new Map(sim.ctx.robots.slice(0, 2).map((r) => [r, season('2024-crescendo').createBotPilot!(sim.ctx, rules, r)]));
      let banked = 0;
      run(sim, pilots, 14, () => (banked = Math.max(banked, rules.bank.blue)) >= 2);
      expect(banked).toBe(2);
      // The third robot, on the far side with the bank full, keeps its NOTE for the SPEAKER.
      const third = sim.ctx.robots[2], bot = season('2024-crescendo').createBotPilot!(sim.ctx, rules, third);
      expect(bot.update(sim.physics.dt).pass).toBeFalsy();
      expect(rules.heldNote(third)).toBeDefined();
    } finally { sim.dispose(); }
  });
});

describe('REEFSCAPE', () => {
  it('an alliance with a player on it still gets an ALGAE robot', () => {
    const sim = alliance('2025-reefscape', undefined, true);
    try {
      toTeleop(sim);
      const bots = sim.ctx.robots.slice(1);
      for (const r of bots) season('2025-reefscape').createBotPilot!(sim.ctx, sim.rules, r).update(sim.physics.dt);
      expect(bots.filter((r) => TeamBrain.for(sim.ctx, 'blue').role(r) === 'algae')).toHaveLength(1);
    } finally { sim.dispose(); }
  });

  // Two of the three used to pick BRANCHES on neighboring faces, touch bumpers and push each other until AUTO ended.
  it('all three robots place their AUTO preload', () => {
    const s = season('2025-reefscape'), sim = alliance('2025-reefscape');
    try {
      const rules = sim.rules as ReefscapeRules;
      const pilots = new Map(sim.ctx.robots.map((r) => [r, s.createAutoPilot(sim.ctx, rules, r, 'reef-l4')]));
      const preloaded = () => sim.ctx.robots.filter((r) => r.held.length).length;
      expect(preloaded()).toBe(3);
      run(sim, pilots, 9, () => preloaded() === 0);
      expect(preloaded()).toBe(0);
      sim.run(0.5);
      expect(rules.placements.filter((p) => p.alliance === 'blue' && p.level === 4)).toHaveLength(3);
    } finally { sim.dispose(); }
  });

  it('bumpersTouch sees touching bumpers at any angle', () => {
    const f = { length: 0.9, width: 0.9 }, at = (x: number, y: number, yaw = 0) => ({ x, y, yaw });
    expect(bumpersTouch(at(0, 0), f, at(0.85, 0), f)).toBe(true);
    expect(bumpersTouch(at(0, 0), f, at(1.1, 0), f)).toBe(false);
    expect(bumpersTouch(at(0, 0), f, at(1.05, 0, Math.PI / 4), f)).toBe(true);
    expect(bumpersTouch(at(0, 0), f, at(0.9, 0.9, Math.PI / 4), f)).toBe(false);
  });
});

it('a HERO HEIST bot fills up at the chute before it leaves', () => {
  const s = season('wcp-hero-heist');
  const config = [...(s.teamRobots ?? []), ...(s.robotPresets ?? [])].find((r) => r.id === 'mystic-turret')!.config;
  const sim = new HeadlessSim(s, R, { robot: config, alliance: 'blue', station: 1, pose: { x: 2, y: 1.2, yaw: 0 } });
  try {
    sim.robot.controller = 'bot';
    sim.ctx.humanPlayerIsAuto = () => true;
    sim.rules.stage();
    sim.rules.onPeriodChange(sim.ctx.clock.start());
    toTeleop(sim);
    for (const i of sim.robot.held.splice(0)) sim.pool.reserve(i);
    for (const i of sim.pool.indices('field')) sim.pool.reserve(i);
    const pilots = new Map([[sim.robot, s.createBotPilot!(sim.ctx, sim.rules, sim.robot)]]);
    let most = 0;
    run(sim, pilots, 20, () => { const n = sim.robot.held.length, left = n < most; most = Math.max(most, n); return left; });
    expect(most).toBe(storage(sim.robot.config).bubbles);
  } finally { sim.dispose(); }
});

describe('a robot in the way', () => {
  /** One blue bot with a CORAL, and an opponent that drives to `block(bot)` every step. */
  function duel(block: (bot: Robot, t: number) => FieldPose | null, seconds: number, start: FieldPose, blocker: FieldPose): { placed: number; stuck: number } {
    const s = season('2025-reefscape'), config = s.teamRobots!.find((r) => r.id === 'spectre-2910')!.config;
    const sim = new HeadlessSim(s, R, { robot: config, alliance: 'blue', station: 1, pose: start,
      extraRobots: [{ config: s.robotDefaults, alliance: 'red', station: 1, pose: blocker, id: 1 }] });
    try {
      sim.robot.controller = 'bot';
      const foe = sim.ctx.robots[1];
      foe.controller = 'player';
      sim.ctx.humanPlayerIsAuto = () => true;
      sim.rules.stage();
      sim.rules.onPeriodChange(sim.ctx.clock.start());
      toTeleop(sim);
      const bot = sim.robot;
      let t = 0, placed = 0, had = bot.held.length, last = bot.pose, since = 0, stuck = 0;
      const drive: AutoPilot = { update: () => {
        t += sim.physics.dt;
        if (bot.held.length < had) placed++;
        had = bot.held.length;
        if (Math.hypot(bot.pose.x - last.x, bot.pose.y - last.y) > 0.5) { last = bot.pose; since = t; }
        stuck = Math.max(stuck, t - since);
        const q = block(bot, t);
        if (!q) return { ...IDLE_COMMAND };
        const dx = q.x - foe.pose.x, dy = q.y - foe.pose.y, d = Math.hypot(dx, dy) || 1, v = Math.min(4, d * 4);
        return { ...IDLE_COMMAND, vx: dx / d * v, vy: dy / d * v };
      } };
      run(sim, new Map([[bot, s.createBotPilot!(sim.ctx, sim.rules, bot)], [foe, drive]]), seconds, () => false);
      return { placed, stuck };
    } finally { sim.dispose(); }
  }

  it('parked on the nearest REEF face: the bot takes another one', () => {
    // Blue's nearest face from here points at the bot; the opponent sits right on it.
    const c = reefCenter('blue');
    const { placed } = duel(() => null, 7, { x: 1.6, y: c.y, yaw: 0 }, { x: c.x - 1.35, y: c.y, yaw: 0 });
    expect(placed).toBeGreaterThanOrEqual(1);
  });

  it('shadowing it at arm\'s length: the bot never locks up', () => {
    // One duel is a single chaotic sample: from starts millimetres apart about 1 in 8 has a 12 s standoff, the rest 4 s.
    const standoffs = [3, 3.004, 3.008].map((x) => {
      const h = { x: 1, y: 0 };
      return duel((bot) => {
        const c = bot.lastCommand, n = Math.hypot(c.vx, c.vy);
        if (n > 0.5) { h.x += (c.vx / n - h.x) * 0.03; h.y += (c.vy / n - h.y) * 0.03; }
        const k = Math.hypot(h.x, h.y) || 1;
        return { x: bot.pose.x + h.x / k * 1.15, y: bot.pose.y + h.y / k * 1.15, yaw: 0 };
      }, 40, { x, y: 6, yaw: 0 }, { x: 6, y: 6, yaw: 0 }).stuck;
    }).sort((a, b) => a - b);
    expect(standoffs[1]).toBeLessThan(8);
    expect(standoffs[2]).toBeLessThan(20);
  });

  // The wide berth 2025 bots gave their driver (`yieldToDriver`) left them waiting at the STATION or circling for most of a match.
  it('a driver who drives straight through traffic does not stop the bots cycling', () => {
    const sim = alliance('2025-reefscape', undefined, true);
    try {
      toTeleop(sim);
      sim.ctx.humanPlayerIsAuto = () => true;
      const c = reefCenter('blue'), bots = sim.ctx.robots.slice(1);
      for (const r of bots) sim.pool.reserve(r.held.splice(0)[0], 'station:blue');
      // STATION to a REEF face and back in straight lines, leaning on whoever is in the way.
      let leg = 0, pause = 0;
      const driver: AutoPilot = { update: (dt) => {
        const p = sim.robot.pose, a = (leg * 2 % 6) * Math.PI / 3, s = stations('blue')[(leg >> 1) % 2];
        const goal = leg % 2 ? { x: s.x + Math.cos(s.yaw) * 0.5, y: s.y + Math.sin(s.yaw) * 0.5 } : { x: c.x + Math.cos(a) * 1.35, y: c.y + Math.sin(a) * 1.35 };
        if (Math.hypot(goal.x - p.x, goal.y - p.y) < 0.25 && (pause += dt) > 1) { leg++; pause = 0; }
        const w = aroundCircles(p, goal, [{ ...c, r: 1.3 }]), d = Math.hypot(w.x - p.x, w.y - p.y) || 1, v = w === goal ? Math.min(4, d * 3) : 4;
        return { ...IDLE_COMMAND, vx: (w.x - p.x) / d * v, vy: (w.y - p.y) / d * v };
      } };
      const last = bots.map((r) => ({ x: r.pose.x, y: r.pose.y, held: '', t: 0 }));
      const pilots = new Map<Robot, AutoPilot>(bots.map((r) => [r, season('2025-reefscape').createBotPilot!(sim.ctx, sim.rules, r)]));
      pilots.set(sim.robot, driver);
      let t = 0, frozen = 0;
      run(sim, pilots, 75, () => {
        t += sim.physics.dt;
        bots.forEach((r, k) => { const held = r.held.join(); if (Math.hypot(r.pose.x - last[k].x, r.pose.y - last[k].y) > 0.5 || held !== last[k].held) last[k] = { x: r.pose.x, y: r.pose.y, held, t }; frozen = Math.max(frozen, t - last[k].t); });
        return false;
      });
      const placed = (sim.rules as ReefscapeRules).placements.filter((p) => p.alliance === 'blue').length;
      expect(placed).toBeGreaterThanOrEqual(7);
      expect(frozen).toBeLessThan(10);
    } finally { sim.dispose(); }
  }, 60000);

  it('a driver holding the stick against something is not shoved by a teammate', () => {
    const sim = alliance('2025-reefscape', undefined, true);
    try {
      toTeleop(sim);
      const team = TeamBrain.for(sim.ctx, 'blue');
      sim.robot.enabled = true;
      sim.robot.lastCommand = { ...IDLE_COMMAND, vx: 3 };
      for (let i = 0; i < 100; i++) {
        sim.ctx.clock.advance(0.1);
        team.tick();
        for (const mate of sim.ctx.robots.slice(1)) expect(team.rescueFor(mate)).toBeNull();
      }
    } finally { sim.dispose(); }
  });
});
