/**
 * Einstein A/B benchmark (skipped unless EINSTEIN_BENCH is set): one all-AI 2026 match through the production MatchSim,
 * with a per-robot breakdown of where TELEOP time and FUEL went.
 *   EINSTEIN_BENCH=1 BENCH_SEED=1 BENCH_LEGACY=blue npx vitest run --project slow tests/slow/einstein-bench.test.ts
 * BENCH_LEGACY = blue | red | both | none: which alliance drives with the previous Einstein policy (bots.ts `legacyAi`).
 * BENCH_BLUE_SKILL / BENCH_RED_SKILL override a side's skill. BENCH_HUMAN=1 | blind: see below; `inWay` in the result is
 * how long (s) the driver's own partners touched it, sat in its path, or held it up. Prints one `RESULT {json}` line.
 */
import { expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import * as THREE from 'three';
import { defaultSettings } from '../../src/app/menu';
import { loadRapier } from '../../src/engine/physics/world';
import { SEASONS } from '../../src/seasons';
import { localSetup } from '../../src/engine/core/game';
import { MatchWorld } from '../../src/engine/core/matchWorld';
import { MatchSim } from '../../src/engine/core/matchSim';
import { IDLE_COMMAND, type RobotCommand } from '../../src/engine/robot/robot';
import type { AiSkill } from '../../src/engine/core/season';
import type { RebuiltRules } from '../../src/seasons/2026-rebuilt/rules';
import { createRebuiltBot } from '../../src/seasons/2026-rebuilt/bots';

const env = process.env;
it.skipIf(!env.EINSTEIN_BENCH)('Einstein A/B match', async () => {
  const R = await loadRapier(), season = SEASONS.find(s => s.id === '2026-rebuilt')!;
  const seed = Number(env.BENCH_SEED ?? 1);
  (globalThis as { __rebuiltLegacyAi?: string }).__rebuiltLegacyAi = env.BENCH_LEGACY ?? 'none';
  let random = 0x2f6e2b1 + seed * 7919;
  Math.random = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random / 4294967296; };
  const lineup = (env.BENCH_LINEUP ?? 'ripcurrent-4414,overload-254,reblitz-2910').split(',');
  const archetypes = { 1: lineup[0], 2: lineup[1], 3: lineup[2] };
  // BENCH_HUMAN=1: blue station 1 is a 'player' robot (what Einstein hunts) driven by the previous Einstein brain, with
  // the Normal lineup's robots as its partners: a stand-in for a good driver carrying an ordinary alliance.
  const human = !!env.BENCH_HUMAN;
  const allyArch = human ? { 1: lineup[0], 2: 'limestone-1678', 3: 'sandspit-3476' } : archetypes;
  const robot = season.teamRobots!.find(r => r.config.model === archetypes[1])!.config;
  const blueSkill = (env.BENCH_BLUE_SKILL ?? 'einstein') as AiSkill, redSkill = (env.BENCH_RED_SKILL ?? 'einstein') as AiSkill;
  const settings = { ...defaultSettings(season), robot, seed, alliance: 'blue' as const, aiDifficulty: redSkill,
    aiAlly: { skill: blueSkill, archetypes: allyArch }, aiOpponent: { skill: redSkill, archetypes } };
  const setup = localSetup(settings, season);
  Object.assign(setup.robots[0], human ? { manualAuto: false, autoRoutine: 'shoot-collect' } : { bot: true, manualAuto: false, autoRoutine: 'shoot-depot' });
  const world = new MatchWorld(R, season, setup, { scene: new THREE.Scene(), playerId: 0,
    realHopper: () => false, pieceFlow: false, optimize: false, aiSettings: settings },
  { toast() {}, cue() {}, humanPlayerIsAuto: () => true });
  const sim = new MatchSim(world, season, settings, { periodChange() {}, results() {} });
  const rules = world.rules as RebuiltRules;
  const driver = human ? createRebuiltBot(world.ctx, rules, world.robots[0]) : null;
  // BENCH_HUMAN=blind: the driver plans as if its partners weren't there (a human drives their line and expects the
  // bots to get out of the way), so `inWay` measures how well the partners yield.
  // BENCH_HUMAN=erratic: blind, and every few seconds swerves off at full stick for a moment, like a person.
  const erratic = env.BENCH_HUMAN === 'erratic';
  const blind = env.BENCH_HUMAN === 'blind' || erratic;
  let swerve = { until: -1, next: 3, vx: 0, vy: 0 };
  const humanize = (c: RobotCommand): RobotCommand => {
    if (!erratic || !world.clock.started || world.clock.current.id === 'auto') return c;
    const now = world.clock.elapsed;
    if (now >= swerve.next) {
      const a = Math.random() * Math.PI * 2, s = world.robots[0].config.maxSpeed;
      swerve = { until: now + 0.4 + Math.random() * 0.5, next: now + 2 + Math.random() * 3, vx: Math.cos(a) * s, vy: Math.sin(a) * s };
    }
    return now < swerve.until ? { ...c, vx: swerve.vx, vy: swerve.vy, shoot: false } : c;
  };
  const drivesBlind = <T>(think: () => T): T => {
    const ctx = world.ctx as { robots: typeof world.robots }, all = ctx.robots;
    ctx.robots = all.filter(o => o === world.robots[0] || o.alliance !== world.robots[0].alliance);
    try { return think(); } finally { ctx.robots = all; }
  };
  // Where the wall-clock goes: bot thinking per alliance vs everything else (physics, rules).
  const think = { blue: 0, red: 0 }, slowest = { t: 0, ms: 0 };
  for (const pilots of [sim.autoPilots, sim.botPilots]) for (const [id, pilot] of pilots) {
    const robot = world.robots.find(x => x.id === id)!, inner = pilot.update.bind(pilot);
    pilot.update = (dt: number) => { const t = performance.now(); const c = inner(dt); const ms = performance.now() - t; think[robot.alliance] += ms; if (ms > slowest.ms) { slowest.ms = ms; slowest.t = world.clock.elapsed; } return c; };
  }
  const stepMs: number[] = [];
  const stat = world.robots.map(() => ({ shoot: 0, carryOut: 0, carryIn: 0, emptyActive: 0, fullInactive: 0, still: 0, teleop: 0, heldAtOff: 0, offs: 0, active: 0 }));
  const wasActive = world.robots.map(() => false);
  const inWay = { touch: 0, ahead: 0, heldUp: 0, rescue: 0 };
  const t0 = Date.now();
  while (sim.state !== 'results') {
    const stepT = performance.now();
    sim.step(sim.dt, { command: () => !driver ? { ...IDLE_COMMAND } : !blind ? driver.update(sim.dt) : humanize(drivesBlind(() => driver.update(sim.dt))), humanPlayer: [] });
    const bucket = Math.floor(world.clock.elapsed / 10);
    stepMs[bucket] = (stepMs[bucket] ?? 0) + performance.now() - stepT;
    const period = world.clock.started && !world.clock.finished ? world.clock.current.id : '';
    if (env.BENCH_TRACE && !world.clock.finished && Math.floor(world.clock.elapsed / 0.5) !== Math.floor((world.clock.elapsed - sim.dt) / 0.5)) {
      appendFileSync(env.BENCH_TRACE, `${world.clock.elapsed.toFixed(1)} ${period} ` + world.robots.map(r => { const p = r.pose, c = r.lastCommand;
        return `${r.alliance[0]}${r.station}[${rules.hubActive(r.alliance) ? 'A' : '-'} ${p.x.toFixed(1)},${p.y.toFixed(1)} h${r.held.length} v${r.speed.toFixed(1)} ${c.shoot ? 'S' : ''}${c.pass ? 'P' : ''}${c.intake ? 'i' : ''} sc${world.score.robotCounter(r.id, 'scored')}/${world.score.robotCounter(r.id, 'shots')} ${(period === 'auto' ? sim.autoPilots.get(r.id) as { note?: string } | undefined : sim.botPilots.get(r.id) as { note?: string } | undefined)?.note ?? ''}]`; }).join(' ') + '\n');
    }
    if (env.BENCH_TRACE && env.BENCH_FUELMAP && !world.clock.finished && Math.floor(world.clock.elapsed / 2) !== Math.floor((world.clock.elapsed - sim.dt) / 2) && world.clock.elapsed >= Number(env.BENCH_FUELMAP.split(',')[0]) && world.clock.elapsed <= Number(env.BENCH_FUELMAP.split(',')[1])) {
      const grid = Array.from({ length: 8 }, () => new Array(17).fill(0));
      for (let i = 0; i < world.pool.count; i++) {
        if (world.pool.state[i] !== 'field') continue;
        const f = world.frame.toField(world.pool.position(i));
        grid[Math.min(7, Math.max(0, Math.floor(f.y)))][Math.min(16, Math.max(0, Math.floor(f.x)))]++;
      }
      appendFileSync(env.BENCH_TRACE, `MAP ${world.clock.elapsed.toFixed(0)}\n` + grid.reverse().map(row => 'MAP ' + row.map(n => String(n).padStart(3)).join('')).join('\n') + '\n');
    }
    if (env.BENCH_DUMP && env.BENCH_TRACE && Math.abs(world.clock.elapsed - Number(env.BENCH_DUMP)) < sim.dt / 2) {
      const pts: string[] = [];
      for (let i = 0; i < world.pool.count; i++) {
        if (world.pool.state[i] !== 'field') continue;
        const f = world.frame.toField(world.pool.position(i));
        if (f.x > 12.2 && f.x < 16.6) pts.push(`${f.x.toFixed(2)},${f.y.toFixed(2)},${f.z.toFixed(2)}`);
      }
      appendFileSync(env.BENCH_TRACE, `DUMP ${pts.join(' ')}\n`);
    }
    if (!period || period === 'auto') continue;
    if (human) {
      // How much our own bots get in the driver's way: touching, sitting in the path ahead, or holding the driver up.
      const d = world.robots[0], q = d.pose, c = d.lastCommand, want = Math.hypot(c.vx, c.vy);
      const dh = Math.max(d.footprint.length, d.footprint.width) / 2;
      let touch = false, ahead = false;
      for (const m of world.robots) {
        if (m === d || m.alliance !== d.alliance) continue;
        const mh = Math.max(m.footprint.length, m.footprint.width) / 2, dx = m.pose.x - q.x, dy = m.pose.y - q.y, gap = Math.hypot(dx, dy) - dh - mh;
        if (gap < 0.12) touch = true;
        let mine = gap < 0.12;
        if (want > 1) {
          const along = (dx * c.vx + dy * c.vy) / want, lateral = Math.abs(dx * c.vy - dy * c.vx) / want;
          if (along > 0 && along < dh + mh + 1.5 && lateral < dh + mh) { ahead = true; mine = true; }
        }
        if (mine && env.BENCH_INWAY_LOG && Math.floor(world.clock.elapsed / 0.25) !== Math.floor((world.clock.elapsed - sim.dt) / 0.25)) {
          const pilot = sim.botPilots.get(m.id) as { note?: string; role?: string } | undefined;
          appendFileSync(env.BENCH_INWAY_LOG, `${world.clock.elapsed.toFixed(2)} gap${gap.toFixed(2)} drv ${q.x.toFixed(1)},${q.y.toFixed(1)} cmd ${c.vx.toFixed(1)},${c.vy.toFixed(1)} v${d.speed.toFixed(1)} h${d.held.length} ${c.shoot ? 'S' : ''} | b${m.station} ${m.pose.x.toFixed(1)},${m.pose.y.toFixed(1)} v${m.speed.toFixed(1)} cmd ${m.lastCommand.vx.toFixed(1)},${m.lastCommand.vy.toFixed(1)} h${m.held.length} ${m.lastCommand.shoot ? 'S' : ''} ${pilot?.role ?? ''} ${pilot?.note ?? ''} act${rules.hubActive('blue') ? 1 : 0}\n`);
        }
      }
      // Teammates sent to shove the driver free (team.ts rescues): to a human that is being rammed.
      if (world.robots.some(m => m !== d && m.alliance === d.alliance && (sim.botPilots.get(m.id) as { note?: string } | undefined)?.note === 'rescue')) inWay.rescue += sim.dt;
      inWay.touch += touch ? sim.dt : 0;
      inWay.ahead += ahead ? sim.dt : 0;
      if (touch && want > 1 && d.speed < 0.5) inWay.heldUp += sim.dt;
    }
    world.robots.forEach((r, k) => {
      const s = stat[k], dt = sim.dt, active = rules.hubActive(r.alliance), inZone = rules.inAllianceZone(r);
      s.teleop += dt;
      if (active) s.active += dt;
      if (wasActive[k] && !active) { s.heldAtOff += r.held.length; s.offs++; }
      wasActive[k] = active;
      if (r.lastCommand.shoot && r.held.length) s.shoot += dt;
      else if (active && r.held.length > 3 && !inZone) s.carryOut += dt;
      else if (active && r.held.length > 3) s.carryIn += dt;
      else if (active) s.emptyActive += dt;
      else if (r.capacityLeft === 0) s.fullInactive += dt;
      if (r.speed < 0.25 && !r.lastCommand.shoot && !r.isClimbing) s.still += dt;
    });
  }
  const pts = (a: 'blue' | 'red') => world.score.points[a];
  const robots = world.robots.map((r, k) => ({ id: `${r.alliance[0]}${r.station}:${r.config.teamNumber}`,
    scored: world.score.robotCounter(r.id, 'scored'), shots: world.score.robotCounter(r.id, 'shots'), endHeld: r.held.length,
    ...Object.fromEntries(Object.entries(stat[k]).map(([key, v]) => [key, Math.round(v * 10) / 10])) }));
  const out = { seed, legacy: env.BENCH_LEGACY ?? 'none', blue: world.score.total('blue'), red: world.score.total('red'),
    blueFuel: (pts('blue').fuelAuto ?? 0) + (pts('blue').fuelTeleop ?? 0), redFuel: (pts('red').fuelAuto ?? 0) + (pts('red').fuelTeleop ?? 0),
    blueAuto: pts('blue').fuelAuto ?? 0, redAuto: pts('red').fuelAuto ?? 0,
    human: human ? world.score.robotCounter(world.robots[0].id, 'scored') : -1,
    inWay: human ? Object.fromEntries(Object.entries(inWay).map(([k, v]) => [k, Math.round(v * 10) / 10])) : undefined,
    thinkBlue: Math.round(think.blue / 1000), thinkRed: Math.round(think.red / 1000), slowest: `${slowest.ms.toFixed(0)}ms@${slowest.t.toFixed(0)}`, per10s: stepMs.map(v => Math.round((v ?? 0) / 100) / 10),
    fouls: world.score.fouls.map(f => `${f.rule}@${f.alliance}`), secs: Math.round((Date.now() - t0) / 1000), robots };
  console.log('RESULT', JSON.stringify(out));
  if (env.BENCH_OUT) appendFileSync(env.BENCH_OUT, JSON.stringify(out) + '\n');
  expect(out.blue + out.red).toBeGreaterThan(0);
  world.free();
}, 900_000);
