/**
 * HostSync ↔ ClientSync over a fake transport, on real season worlds (HeadlessSim): what goes into each
 * snapshot (bandwidth) and how clients recover from lost snapshots / late packets (lag).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { HostSync, COMMAND_TIMEOUT_MS } from '../src/engine/net/hostSync';
import { ClientSync, MAX_INTERP_DELAY, MIN_INTERP_DELAY } from '../src/engine/net/clientSync';
import { decodeSnapshot, type ClientMsg, type Snapshot } from '../src/engine/net/protocol';
import { REPEATS } from '../src/engine/net/snapshotEncoder';
import type { NetClient } from '../src/engine/net/netClient';
import { HeadlessSim } from '../src/engine/testing/headless';
import { cloneConfig } from '../src/engine/robot/config';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { getSeason } from '../src/seasons/index';
import type { SeasonRules } from '../src/engine/core/season';

beforeAll(async () => {
  await RAPIER.init();
});

type Listener = (e: { from: string; data: unknown }) => void;

/** Stand-in for NetClient: records what is sent, lets the test deliver client messages to the host. */
function fakeNet() {
  const frames: ArrayBuffer[] = [];
  const sent: unknown[] = [];
  const listeners: Listener[] = [];
  let commandSeq = 0;
  const net = {
    peerId: 'host',
    buffered: 0,
    relaySnapshotBacklog: 0,
    connected: true,
    get gameLinked(): boolean { return this.connected; },
    hasDirect: () => false,
    holdRelaySnapshots: () => {},
    nextCommandSeq: () => ++commandSeq,
    on(ev: string, fn: Listener) {
      if (ev === 'msg') listeners.push(fn);
      return () => {};
    },
    send: (data: unknown) => void sent.push(data),
    sendBinary: (buf: ArrayBuffer) => void frames.push(buf),
  };
  const deliver = (data: ClientMsg) => listeners.forEach((l) => l({ from: 'c1', data }));
  return { net, client: net as unknown as NetClient, frames, sent, deliver };
}

function world(seasonId: string) {
  const season = getSeason(seasonId);
  const sim = new HeadlessSim(season, RAPIER, { robot: cloneConfig(season.robotDefaults), alliance: 'blue', pose: season.startPose('blue', 2) });
  sim.rules.stage();
  return sim;
}

function host(sim: HeadlessSim) {
  const t = fakeNet();
  const src = { pool: sim.pool, robots: [sim.robot], clock: sim.ctx.clock, score: sim.ctx.score, rules: sim.rules, netState: 'running' as const, countdownLeft: 0, lastResults: null };
  const hs = new HostSync(t.client, { seasonId: sim.season.id, seed: 1, autoHumanPlayer: false, robots: [], peers: [] }, src, { humanPlayer() {}, allReady() {}, peerLeft() {} });
  const last = (): Snapshot => decodeSnapshot(t.frames[t.frames.length - 1])!;
  return { ...t, hs, last };
}

/** Let the staged pieces fall asleep. */
function settle(sim: HeadlessSim, seconds = 4) {
  sim.run(seconds);
}

describe('HostSync snapshots', () => {
  it('starts when the guest loaded before the host subscribed to readiness', async () => {
    const sim = world('2025-reefscape');
    const transport = fakeNet();
    const target = { pool: sim.pool, robots: [], clock: sim.ctx.clock, score: sim.ctx.score, rules: sim.rules };
    const guest = new ClientSync(transport.client, target);
    // The start broadcast reaches the guest while the host is still loading its world.
    guest.maintainReady(0);
    transport.deliver(transport.sent.pop() as ClientMsg); // No HostSync listener yet.
    const allReady = vi.fn();
    const src = { ...target, netState: 'waiting' as 'waiting' | 'countdown', countdownLeft: 1, lastResults: null };
    const hs = new HostSync(transport.client, { seasonId: sim.season.id, seed: 1, autoHumanPlayer: false, robots: [], peers: ['host', 'c1'] }, src,
      { humanPlayer() {}, allReady() { allReady(); src.netState = 'countdown'; }, peerLeft() {} });
    try {
      await Promise.resolve();
      hs.sendSnapshot(0);
      guest.onBinary(transport.frames.at(-1)!, 200);
      expect(guest.netState).toBe('waiting');
      guest.maintainReady(999);
      expect(transport.sent).toHaveLength(0);
      guest.maintainReady(1000);
      transport.deliver(transport.sent.pop() as ClientMsg);
      expect(allReady).toHaveBeenCalledTimes(1);
      hs.sendSnapshot(0.2);
      guest.onBinary(transport.frames.at(-1)!, 1100);
      expect(guest.netState).toBe('countdown');
      guest.maintainReady(2000);
      guest.maintainReady(3000);
      expect(transport.sent).toHaveLength(0);
    } finally {
      hs.dispose();
      sim.dispose();
    }
  });

  it('retries readiness after reconnect, including spectators without a robot or keyframe', () => {
    const sim = world('2025-reefscape');
    const t = fakeNet();
    const guest = new ClientSync(t.client, { pool: sim.pool, robots: [], clock: sim.ctx.clock, score: sim.ctx.score, rules: sim.rules });
    try {
      guest.maintainReady(0);
      t.net.connected = false;
      guest.maintainReady(1500);
      expect(t.sent).toEqual([{ t: 'ready' }]);
      t.net.connected = true;
      guest.maintainReady(1600);
      expect(t.sent).toEqual([{ t: 'ready' }, { t: 'ready' }]);
      guest.maintainReady(1700);
      expect(t.sent).toHaveLength(2);
    } finally {
      sim.dispose();
    }
  });

  it('numbers snapshots and sends resting pieces only once', () => {
    const sim = world('2026-rebuilt');
    settle(sim);
    const h = host(sim);
    h.hs.sendSnapshot(1);
    const key = h.last();
    expect(key.meta.key).toBe(true);
    expect(key.pieceIdx.length).toBe(sim.pool.countIn('field'));
    sim.run(0.05);
    h.hs.sendSnapshot(1.05);
    sim.run(0.05);
    h.hs.sendSnapshot(1.1);
    const later = h.last();
    expect(later.seq).toBe(key.seq + 2);
    // Everything is asleep on the carpet: nothing to resend.
    expect(later.pieceIdx.length).toBeLessThan(5);
    expect(h.frames[h.frames.length - 1].byteLength).toBeLessThan(400);
    h.hs.dispose();
    sim.dispose();
  });

  it('sends a moving piece again, and a keyframe on resync', () => {
    const sim = world('2026-rebuilt');
    settle(sim);
    const h = host(sim);
    h.hs.sendSnapshot(1);
    const i = sim.pool.indices('field')[0];
    sim.pool.bodies[i].applyImpulse({ x: 0, y: 0.5, z: 0 }, true);
    sim.run(0.05);
    h.hs.sendSnapshot(1.05);
    expect(h.last().pieceIdx).toContain(i);
    h.deliver({ t: 'resync' });
    h.hs.sendSnapshot(1.1);
    expect(h.last().meta.key).toBe(true);
    expect(h.last().pieceIdx.length).toBe(sim.pool.countIn('field'));
    h.hs.dispose();
    sim.dispose();
  });

  it('holds snapshots while the uplink is backed up, without losing piece changes', () => {
    const sim = world('2026-rebuilt');
    const h = host(sim);
    h.hs.sendSnapshot(0);
    const i = sim.pool.indices('field')[0];
    h.net.relaySnapshotBacklog = 10 * 1024 * 1024;
    sim.pool.reserve(i, 'test');
    h.hs.sendSnapshot(0.03);
    expect(h.frames.length).toBe(1);
    h.net.relaySnapshotBacklog = 0;
    h.hs.sendSnapshot(0.06);
    expect(h.last().meta.pieces?.some(([k, st, , tag]) => k === i && st === 2 && tag === 'test')).toBe(true);
    h.hs.dispose();
    sim.dispose();
  });

  it('sends the clock ~10 Hz, but immediately when the period changes', () => {
    const sim = world('2026-rebuilt');
    const h = host(sim);
    const withClock = () => h.frames.map((f) => decodeSnapshot(f)!.meta.clock !== undefined);
    for (let k = 0; k < 6; k++) h.hs.sendSnapshot(k / 30);
    expect(withClock()).toEqual([true, false, true, false, false, true]);
    sim.ctx.clock.start();
    h.hs.sendSnapshot(0.2);
    expect(h.last().meta.clock?.s).toBe(true);
    h.hs.dispose();
    sim.dispose();
  });

  it('resends only the rules keys that changed (swinging cages, not every placement)', () => {
    const sim = world('2025-reefscape');
    settle(sim, 1);
    const h = host(sim);
    h.hs.sendSnapshot(0);
    expect(h.last().meta.rules).toBeDefined();
    const cage = (sim.rules as unknown as { refs: { cages: { blue: { push(fx: number, fy: number): void }[] } } }).refs.cages.blue[0];
    cage.push(40, 0);
    sim.run(0.1);
    h.hs.sendSnapshot(0.1);
    const m = h.last().meta;
    expect(m.rules).toBeUndefined();
    expect(Object.keys(m.rulesPatch ?? {})).toContain('cages');
    expect(Object.keys(m.rulesPatch ?? {})).not.toContain('placements');
    h.hs.dispose();
    sim.dispose();
  });

  it('sends a resting CORAL orientation once, not every snapshot', () => {
    const sim = world('2025-reefscape');
    const coral = sim.pool.indices('reserve').find((k) => sim.pool.specAt(k).shape === 'tube')!;
    sim.pool.placeField(coral, 6.5, 6.5);
    settle(sim, 4);
    const h = host(sim);
    h.hs.sendSnapshot(0);
    expect(h.last().meta.rotations?.some(([k]) => k === coral)).toBe(true);
    sim.run(0.05);
    h.hs.sendSnapshot(0.05);
    expect(h.last().meta.rotations?.some(([k]) => k === coral) ?? false).toBe(false);
    h.hs.dispose();
    sim.dispose();
  });
});

describe('ClientSync', () => {
  /** A host world streaming into a separate client replica world. */
  function pair(seasonId: string) {
    const hostSim = world(seasonId);
    const h = host(hostSim);
    const clientSim = new HeadlessSim(getSeason(seasonId), RAPIER, { robot: cloneConfig(hostSim.season.robotDefaults), alliance: 'blue', pose: hostSim.season.startPose('blue', 2) });
    const c = fakeNet();
    const applied: unknown[] = [];
    const rules = clientSim.rules;
    const spy: SeasonRules = Object.create(rules);
    spy.applyNetState = (s: unknown) => {
      applied.push(JSON.parse(JSON.stringify(s)));
      rules.applyNetState?.(s);
    };
    const cs = new ClientSync(c.client, { pool: clientSim.pool, robots: [clientSim.robot], clock: clientSim.ctx.clock, score: clientSim.ctx.score, rules: spy });
    const dispose = () => {
      h.hs.dispose();
      hostSim.dispose();
      clientSim.dispose();
    };
    return { hostSim, h, clientSim, c, cs, applied, dispose };
  }

  it('ignores old and duplicate snapshots when direct and relay delivery overlap', () => {
    const p = pair('2026-rebuilt');
    try {
      for (let k = 0; k < 3; k++) p.h.hs.sendSnapshot(k / 30);
      p.cs.onBinary(p.h.frames[0], 0);
      p.cs.onBinary(p.h.frames[1], 33);
      const received = p.cs.snapshots;
      expect(p.cs.onBinary(p.h.frames[0], 40)).toBeNull(); // delayed old keyframe
      expect(p.cs.onBinary(p.h.frames[1], 45)).toBeNull(); // duplicate
      expect(p.cs.snapshots).toBe(received);
      expect(p.cs.onBinary(p.h.frames[2], 67)).not.toBeNull();
      expect(p.cs.missed).toBe(0);
    } finally { p.dispose(); }
  });

  it('draws a locally simulated piece where it is simulated, and glides it to the host pose after release', () => {
    const p = pair('2026-rebuilt');
    try {
      p.h.hs.sendSnapshot(1);
      p.cs.onBinary(p.h.frames[0], 1000);
      p.cs.interpolate(1000);
      const pool = p.clientSim.pool;
      const i = pool.indices('field')[0];
      const initial = { ...pool.position(i) };
      const matrix = new THREE.Matrix4();
      const visible = () => {
        pool.syncVisuals(1);
        pool.mesh.getMatrixAt(i, matrix);
        return new THREE.Vector3().setFromMatrixPosition(matrix);
      };
      const before = visible();
      pool.adoptLocal(i, { ...initial, x: initial.x + 0.5 }, { x: 0, y: 0, z: 0 });
      // The ball the driver's robot is pushing is drawn where the push has it.
      expect(visible().x - before.x).toBeCloseTo(0.5, 3);
      p.h.deliver({ t: 'resync' });
      p.h.hs.sendSnapshot(1.1);
      p.cs.onBinary(p.h.frames[p.h.frames.length - 1], 1100);
      p.cs.interpolate(1100);
      // Snapshots (a repair keyframe here) move neither the local body nor what is drawn.
      expect(pool.position(i).x).toBeCloseTo(initial.x + 0.5, 3);
      expect(visible().x - before.x).toBeCloseTo(0.5, 3);
      // Released before the host has seen the push: it stays put for the hold, then glides, never jumps.
      pool.releaseLocal(i, 0.1);
      expect(pool.position(i).x).toBeCloseTo(initial.x, 3);
      expect(visible().x - before.x).toBeCloseTo(0.5, 3);
      pool.advanceHandBacks(0.09);
      expect(visible().x - before.x).toBeCloseTo(0.5, 3);
      let lastX = visible().x, worstStep = 0;
      for (let k = 0; k < 90; k++) {
        pool.advanceHandBacks(1 / 90);
        const x = visible().x;
        expect(x).toBeLessThanOrEqual(lastX + 1e-6);
        worstStep = Math.max(worstStep, lastX - x);
        lastX = x;
      }
      expect(worstStep).toBeLessThan(0.03);
      expect(visible().distanceTo(before)).toBeLessThan(0.00001);
      expect(pool.drawnPosition(i).x).toBeCloseTo(initial.x, 5);
    } finally { p.dispose(); }
  });

  it('asks for a keyframe (at most once a second) when snapshots go missing', () => {
    const p = pair('2026-rebuilt');
    const { h, cs, c } = p;
    for (let k = 0; k < 8; k++) p.h.hs.sendSnapshot(k / 30);
    cs.onBinary(h.frames[0], 0);
    cs.onBinary(h.frames[1], 33);
    cs.onBinary(h.frames[4], 133); // two lost: this one repeats what was in them
    expect(c.sent).toEqual([]);
    expect(cs.missed).toBe(2);
    cs.onBinary(h.frames[5], 167);
    for (let k = 8; k < 24; k++) h.hs.sendSnapshot(k / 30);
    const next = 5 + REPEATS + 2; // one more lost than the repeats reach back over
    cs.onBinary(h.frames[next], 300);
    expect(c.sent).toEqual([{ t: 'resync' }]);
    expect(cs.missed).toBe(2 + REPEATS + 1);
    cs.onBinary(h.frames[next + REPEATS + 2], 433); // another gap, too soon for a second request
    expect(c.sent.length).toBe(1);
    p.dispose();
  });

  it('merges rules patches into the full state the season applies', () => {
    const p = pair('2025-reefscape');
    p.h.hs.sendSnapshot(0);
    p.cs.onBinary(p.h.frames[0], 0);
    const cage = (p.hostSim.rules as unknown as { refs: { cages: { blue: { push(fx: number, fy: number): void }[] } } }).refs.cages.blue[0];
    cage.push(40, 0);
    p.hostSim.run(0.1);
    p.h.hs.sendSnapshot(0.1);
    expect(p.h.last().meta.rulesPatch).toBeDefined();
    p.cs.onBinary(p.h.frames[1], 100);
    expect(p.applied.length).toBe(2);
    const full = p.applied[1] as Record<string, unknown>;
    expect(Object.keys(full).sort()).toEqual(Object.keys(p.applied[0] as object).sort());
    expect(full.cages).toEqual(JSON.parse(JSON.stringify((p.hostSim.rules.netState!() as Record<string, unknown>).cages)));
    p.dispose();
  });

  it('retries a lost resync, and the keyframe fills in a state change that was lost', () => {
    const p = pair('2026-rebuilt');
    const { h, cs, c, hostSim, clientSim } = p;
    h.hs.sendSnapshot(0);
    cs.onBinary(h.frames[0], 0);
    const i = hostSim.pool.indices('field')[0];
    hostSim.pool.reserve(i, 'missed');
    const n = REPEATS + 2;
    for (let k = 1; k <= n; k++) h.hs.sendSnapshot(k / 30); // lose this state transition and its repeats
    cs.onBinary(h.frames[n], 133);
    expect(c.sent).toEqual([{ t: 'resync' }]);
    cs.interpolate(1134); // the requested keyframe never arrives
    expect(c.sent).toHaveLength(2);
    expect(clientSim.pool.state[i]).toBe('field');
    h.deliver({ t: 'resync' });
    h.hs.sendSnapshot(1.1);
    cs.onBinary(h.frames[n + 1], 1100);
    expect(clientSim.pool.state[i]).toBe('reserve');
    expect(clientSim.pool.tag[i]).toBe('missed');
    cs.interpolate(3000);
    expect(c.sent).toHaveLength(2);
    p.dispose();
  });

  it.each(['2026-rebuilt', '2025-reefscape'])('ends up with the host\'s exact state on a lossy link, without a single keyframe (%s)', (season) => {
    const p = pair(season);
    const { h, cs, c, hostSim, clientSim } = p;
    let rnd = 7;
    const random = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
    const cage = (hostSim.rules as unknown as { refs: { cages?: { blue: { push(fx: number, fy: number): void }[] } } }).refs.cages?.blue[0];
    let lostInRow = 0, lost = 0;
    const N = 150;
    for (let k = 0; k < N; k++) {
      const field = hostSim.pool.indices('field');
      const i = field[Math.floor(random() * field.length)];
      if (k < N - 10 && field.length) {
        if (k % 3 === 0) hostSim.pool.bodies[i].applyImpulse({ x: random() - 0.5, y: 0.3, z: random() - 0.5 }, true);
        if (k % 7 === 0 && field.length > 5) hostSim.pool.reserve(i, `r${k}`);
        if (k % 20 === 0) { cage?.push(40, 0); hostSim.ctx.score.add('blue', 'test', 1); }
      }
      hostSim.run(1 / 30);
      h.hs.sendSnapshot((k + 1) / 30);
      if (k && k < N - 1 && lostInRow < REPEATS && random() < 0.45) { lostInRow++; lost++; continue; }
      lostInRow = 0;
      cs.onBinary(h.frames[k], (k * 1000) / 30);
    }
    expect(lost).toBeGreaterThan(25);
    expect(c.sent).toEqual([]);
    cs.interpolate(1e6);
    for (let i = 0; i < hostSim.pool.count; i++) {
      expect([clientSim.pool.state[i], clientSim.pool.tag[i]]).toEqual([hostSim.pool.state[i], hostSim.pool.tag[i]]);
      if (hostSim.pool.state[i] !== 'field') continue;
      const a = clientSim.pool.position(i), b = hostSim.pool.position(i);
      expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), `piece ${i}`).toBeLessThan(0.002);
    }
    expect(clientSim.ctx.score.total('blue')).toBe(hostSim.ctx.score.total('blue'));
    p.dispose();
  });

  it('keeps moving pieces live through lost snapshots (regression: client lag spikes)', () => {
    const p = pair('2026-rebuilt');
    const { h, cs, hostSim, clientSim } = p;
    settle(hostSim);
    h.hs.sendSnapshot(0);
    cs.onBinary(h.frames[0], 0);
    const i = hostSim.pool.indices('field')[0];
    hostSim.pool.bodies[i].applyImpulse({ x: 0, y: 0.5, z: 0 }, true);
    hostSim.run(0.05);
    h.hs.sendSnapshot(1 / 30); // lost
    hostSim.run(0.05);
    h.hs.sendSnapshot(2 / 30);
    expect(decodeSnapshot(h.frames[2])!.pieceIdx).toContain(i);
    cs.onBinary(h.frames[2], 67);
    expect(cs.missed).toBe(1);
    cs.interpolate(67 + 1000);
    // The newest position is applied right away instead of waiting a round trip (or more) for a keyframe.
    expect(clientSim.pool.bodies[i].translation().y).toBeCloseTo(hostSim.pool.bodies[i].translation().y, 1);
    p.dispose();
  });

  it('applies rules patches that arrive after a lost snapshot', () => {
    const p = pair('2025-reefscape');
    p.h.hs.sendSnapshot(0);
    p.cs.onBinary(p.h.frames[0], 0);
    p.h.hs.sendSnapshot(1 / 30); // lost
    const cage = (p.hostSim.rules as unknown as { refs: { cages: { blue: { push(fx: number, fy: number): void }[] } } }).refs.cages.blue[0];
    cage.push(40, 0);
    p.hostSim.run(0.1);
    p.h.hs.sendSnapshot(0.1);
    p.cs.onBinary(p.h.frames[2], 100);
    expect(p.applied.length).toBe(2);
    expect((p.applied[1] as Record<string, unknown>).cages).toEqual(JSON.parse(JSON.stringify((p.hostSim.rules.netState!() as Record<string, unknown>).cages)));
    p.dispose();
  });

  it('does not rewind the host clock when a stalled burst of snapshots arrives', () => {
    const p = pair('2026-rebuilt');
    const { h, cs } = p;
    for (let k = 0; k < 90; k++) h.hs.sendSnapshot(k / 30);
    for (let k = 0; k < 60; k++) cs.onBinary(h.frames[k], (k * 1000) / 30);
    const before = cs.hostNow(2000);
    // 600 ms stall, then the backlog arrives at once.
    for (let k = 60; k < 78; k++) cs.onBinary(h.frames[k], 2600);
    // Render time may ease back a little, never jump back by the stall.
    expect(cs.hostNow(2000)).toBeGreaterThan(before - 0.1);
    for (let k = 78; k < 90; k++) cs.onBinary(h.frames[k], (k * 1000) / 30);
    expect(Math.abs(cs.hostNow(3000) - 3)).toBeLessThan(0.1);
    p.dispose();
  });

  it('re-anchors the host clock when latency stays much higher', () => {
    const p = pair('2026-rebuilt');
    const { h, cs } = p;
    for (let k = 0; k < 90; k++) h.hs.sendSnapshot(k / 30);
    for (let k = 0; k < 30; k++) cs.onBinary(h.frames[k], (k * 1000) / 30);
    for (let k = 30; k < 90; k++) cs.onBinary(h.frames[k], (k * 1000) / 30 + 800);
    expect(Math.abs(cs.hostNow(3800) - 89 / 30)).toBeLessThan(0.1);
    p.dispose();
  });

  it('requests a replacement when the initial keyframe was dropped', () => {
    const p = pair('2026-rebuilt');
    p.h.hs.sendSnapshot(0);
    p.h.hs.sendSnapshot(1 / 30);
    expect(p.cs.onBinary(p.h.frames[1], 33)).toBeNull();
    expect(p.c.sent).toEqual([{ t: 'resync' }]);
    p.cs.interpolate(1100);
    expect(p.c.sent).toHaveLength(2);
    p.dispose();
  });

  it('keeps robots moving through a late snapshot instead of freezing', () => {
    const p = pair('2026-rebuilt');
    const { hostSim, h, cs, clientSim } = p;
    const cmd = { vx: 2, vy: 0, omega: 0, intake: false, shoot: false, pass: false, climb: null, descend: false };
    let ms = 0;
    for (let k = 0; k < 20; k++) {
      hostSim.run(1 / 30, cmd);
      h.hs.sendSnapshot((k + 1) / 30);
      ms = ((k + 1) * 1000) / 30;
      cs.onBinary(h.frames[k], ms);
    }
    // Snapshots stop arriving; render time passes the newest one.
    const newest = cs.latest.get(0)!.x;
    cs.interpolate(ms + cs.delay * 1000 + 60);
    const x1 = clientSim.robot.body.translation().x;
    expect(x1).toBeGreaterThan(newest + 0.05);
    // …but only briefly: no runaway extrapolation.
    cs.interpolate(ms + cs.delay * 1000 + 2000);
    expect(clientSim.robot.body.translation().x).toBeLessThan(newest + 2 * 0.1 + 0.05);
    p.dispose();
  });

  it('adapts the interpolation delay to arrival jitter, within bounds', () => {
    const p = pair('2026-rebuilt');
    const { h, cs } = p;
    for (let k = 0; k < 120; k++) h.hs.sendSnapshot(k / 30);
    for (let k = 0; k < 60; k++) cs.onBinary(h.frames[k], (k * 1000) / 30);
    const smooth = cs.delay;
    expect(smooth).toBeGreaterThanOrEqual(MIN_INTERP_DELAY);
    expect(smooth).toBeLessThan(0.065);
    // Bursty arrival: ±60 ms.
    for (let k = 60; k < 120; k++) cs.onBinary(h.frames[k], (k * 1000) / 30 + (k % 2 ? 60 : -60));
    expect(cs.delay).toBeGreaterThan(smooth + 0.05);
    expect(cs.delay).toBeLessThanOrEqual(MAX_INTERP_DELAY);
    p.dispose();
  });

  it('draws other robots closer behind the host when snapshots come faster', () => {
    const p = pair('2026-rebuilt');
    const { h, cs } = p;
    for (let k = 0; k < 200; k++) h.hs.sendSnapshot(k / 45);
    for (let k = 0; k < 200; k++) cs.onBinary(h.frames[k], (k * 1000) / 45);
    expect(cs.spacing).toBeCloseTo(1 / 45, 3);
    expect(cs.delay).toBeLessThan(0.04);
    expect(cs.delay).toBeGreaterThanOrEqual(MIN_INTERP_DELAY);
    p.dispose();
  });

  it('a stall that lets its packets go newest first still counts as a stall', () => {
    const p = pair('2026-rebuilt');
    const { h, cs } = p;
    for (let k = 0; k < 64; k++) h.hs.sendSnapshot(k / 30);
    for (let k = 0; k < 60; k++) cs.onBinary(h.frames[k], (k * 1000) / 30);
    const now = (63 * 1000) / 30;
    for (const k of [63, 62, 61, 60]) cs.onBinary(h.frames[k], now);
    expect(cs.spike).toBeGreaterThan(0.08);
    p.dispose();
  });

  it('covers periodic Wi-Fi stalls (a run of snapshots ~100 ms late every half second) instead of running past them', () => {
    const p = pair('2026-rebuilt');
    const { h, cs } = p;
    for (let k = 0; k < 600; k++) h.hs.sendSnapshot(k / 30);
    // Measured on a real Wi-Fi link through the relay: every 15th snapshot stalls up to ~130 ms, the next few arrive in a burst.
    const late = (k: number) => Math.max(0, 130 - (k % 15) * 33);
    let worst = 0;
    let next = 0;
    for (let ms = 0; ms < 20000; ms += 1000 / 120) {
      while (next < 600 && (next * 1000) / 30 + late(next) <= ms) cs.onBinary(h.frames[next++], ms);
      // Each drawn frame, render time stays behind the newest snapshot that has arrived (no freeze-then-jump).
      if (next > 300 && next < 600) worst = Math.max(worst, cs.hostNow(ms) - cs.delay - (next - 1) / 30);
    }
    expect(cs.spike).toBeGreaterThan(0.06);
    expect(worst).toBeLessThan(0.002);
    expect(cs.delay).toBeLessThanOrEqual(MAX_INTERP_DELAY);
    p.dispose();
  });

  it('resends the held command every 50 ms over a direct link (unreliable copies get lost), every 250 ms over the relay', () => {
    const p = pair('2026-rebuilt');
    const cmd = { vx: 1, vy: 0, omega: 0, intake: false, shoot: false, pass: false, climb: null, descend: false };
    const count = (direct: number) => {
      const t = fakeNet();
      Object.assign(t.net, { directPeerCount: direct });
      const cs = new ClientSync(t.client, { pool: p.clientSim.pool, robots: [p.clientSim.robot], clock: p.clientSim.ctx.clock, score: p.clientSim.ctx.score, rules: p.clientSim.rules });
      for (let ms = 0; ms < 1000; ms += 1000 / 120) cs.sendCommand(cmd, ms);
      return t.sent.filter((m) => (m as ClientMsg).t === 'cmd').length;
    };
    expect(count(1)).toBeGreaterThanOrEqual(19);
    expect(count(0)).toBeLessThanOrEqual(5);
    p.dispose();
  });
});

describe('pieces are where the host has them (regression: invisible FUEL that "spawned in" and beached robots)', () => {
  it('2026: robot drives through FUEL — nothing sinks into the carpet; host view and client replica match the physics', () => {
    const season = getSeason('2026-rebuilt');
    const mk = () => new HeadlessSim(season, RAPIER, { robot: cloneConfig(season.robotDefaults), alliance: 'blue', pose: season.startPose('blue', 2) });
    const hostSim = mk();
    hostSim.rules.stage();
    const clientSim = mk();
    const h = host(hostSim);
    const cs = new ClientSync(fakeNet().client, { pool: clientSim.pool, robots: [clientSim.robot], clock: clientSim.ctx.clock, score: clientSim.ctx.score, rules: clientSim.rules });
    hostSim.ctx.clock.start();
    const m = new THREE.Matrix4();
    const drift = (view: typeof hostSim.pool) => {
      let worst = 0;
      for (let i = 0; i < hostSim.pool.count; i++) {
        if (hostSim.pool.state[i] !== 'field') continue;
        view.meshes[0].getMatrixAt(i, m);
        const p = hostSim.pool.position(i);
        worst = Math.max(worst, m.elements[0] === 0 ? Infinity : Math.hypot(m.elements[12] - p.x, m.elements[13] - p.y, m.elements[14] - p.z));
      }
      return worst;
    };
    const drive = { vx: 2.5, vy: 0, omega: 0, intake: true, shoot: false, pass: false, climb: null, descend: false };
    let ms = 0;
    let lowest = Infinity;
    for (let i = 0; i < 90 * 6; i++) {
      hostSim.step(i < 90 ? IDLE_COMMAND : { ...drive, vy: Math.sin(i / 40) });
      hostSim.ctx.clock.advance(1 / 90);
      for (let k = 0; k < hostSim.pool.count; k++) if (hostSim.pool.state[k] === 'field') lowest = Math.min(lowest, hostSim.pool.position(k).y);
      if (i % 3 === 0) {
        h.hs.sendSnapshot(i / 90);
        ms = (i / 90) * 1000;
        cs.onBinary(h.frames[h.frames.length - 1], ms);
      }
      if (i % 2 === 0) hostSim.pool.syncVisuals();
      if (i % 45 === 0 && i > 0) { // right after a snapshot
        hostSim.pool.syncVisuals();
        expect(drift(hostSim.pool), `host view at step ${i}`).toBeLessThan(0.002);
        cs.interpolate(ms + 1000); // past the newest snapshot: every piece at its latest pose
        clientSim.pool.syncVisuals();
        expect(drift(clientSim.pool), `client view at step ${i}`).toBeLessThan(0.005);
      }
    }
    expect(lowest, 'a FUEL ball sank into the carpet').toBeGreaterThan(0.03);
    h.hs.dispose();
    hostSim.dispose();
    clientSim.dispose();
  });
});

describe('GamePiecePool.syncVisuals (replica)', () => {
  it('draws a local CORAL as simulated and hides host captures immediately', () => {
    const sim = world('2025-reefscape');
    try {
      const pool = sim.pool;
      const i = pool.indices('field').find((k) => pool.specAt(k).shape === 'tube')!;
      expect(i).toBeDefined();
      const initial = { ...pool.position(i) };
      pool.applyReplicaState(i, 'field', -1, null);
      pool.setReplicaPosition(i, initial.x, initial.y, initial.z);
      pool.adoptLocal(i, { ...initial, x: initial.x + 2 }, { x: 0, y: 0, z: 0 });
      const physical = pool.bodies[i].rotation();
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.8);
      pool.setReplicaRotation(i, q.x, q.y, q.z, q.w);
      pool.syncVisuals(0.1);
      const meshIndex = (pool as unknown as { meshIndex: number[] }).meshIndex[i];
      const m = new THREE.Matrix4(), pos = new THREE.Vector3(), drawn = new THREE.Quaternion();
      pool.meshes[meshIndex].getMatrixAt(i, m);
      m.decompose(pos, drawn, new THREE.Vector3());
      // Drawn as simulated here (pose and orientation); the host's orientation waits for the hand-back.
      expect(pos.distanceTo(new THREE.Vector3(initial.x + 2, initial.y, initial.z))).toBeLessThan(0.00001);
      expect(drawn.angleTo(new THREE.Quaternion(physical.x, physical.y, physical.z, physical.w))).toBeLessThan(0.0001);
      expect(pool.bodies[i].rotation()).toEqual(physical);
      pool.applyReplicaState(i, 'held', 0, null);
      pool.syncVisuals();
      pool.meshes[meshIndex].getMatrixAt(i, m);
      expect(m.elements[0]).toBe(0);
      expect(pool.isLocal(i)).toBe(false);
      expect(pool.bodies[i].isEnabled()).toBe(false);
    } finally { sim.dispose(); }
  });

  it('redraws only pieces whose replica pose changed', () => {
    const sim = world('2026-rebuilt');
    const pool = sim.pool;
    const field = pool.indices('field');
    for (const i of field) {
      pool.applyReplicaState(i, 'field', -1, null);
      const p = pool.position(i);
      pool.setReplicaPosition(i, p.x, p.y, p.z);
    }
    pool.syncVisuals();
    let reads = 0;
    for (const b of pool.bodies) {
      const orig = b.translation.bind(b);
      b.translation = () => (reads++, orig());
    }
    pool.syncVisuals();
    expect(reads).toBe(0);
    const i = field[0];
    pool.setReplicaPosition(i, 1, 0.5, 1);
    pool.syncVisuals();
    expect(reads).toBe(1);
    const m = new THREE.Matrix4();
    pool.meshes[0].getMatrixAt(i, m);
    expect(m.elements[13]).toBeCloseTo(0.5, 5);
    sim.dispose();
  });
});


describe('stalled driver connections', () => {
  it('expires held drive/shoot commands after missed keep-alives and resumes on fresh input', () => {
    const sim = world('2026-rebuilt');
    const net = fakeNet();
    const setup = { seasonId: sim.season.id, seed: 1, autoHumanPlayer: false, peers: ['host', 'c1'],
      robots: [{ id: 0, slot: 'blue1' as const, alliance: 'blue' as const, station: 1,
        config: sim.robot.config, start: sim.robot.pose, autoRoutine: 'none', manualAuto: true, peerId: 'c1', name: 'Driver' }] };
    const src = { pool: sim.pool, robots: [sim.robot], clock: sim.ctx.clock, score: sim.ctx.score, rules: sim.rules,
      netState: 'running' as const, countdownLeft: 0, lastResults: null };
    const hs = new HostSync(net.client, setup, src, { humanPlayer() {}, allReady() {}, peerLeft() {} });
    const now = vi.spyOn(performance, 'now').mockReturnValue(100);
    try {
      net.deliver({ t: 'cmd', s: 1, c: [2, 0, 0, 1, 0] });
      expect(hs.command(0)?.vx).toBe(2);
      now.mockReturnValue(100 + COMMAND_TIMEOUT_MS + 1);
      expect(hs.command(0)).toBeNull();
      net.deliver({ t: 'cmd', s: 2, c: [1, 0, 0, 0, 0] });
      expect(hs.command(0)?.vx).toBe(1);
      net.net.connected = false;
      expect(hs.command(0)).toBeNull();
    } finally { now.mockRestore(); hs.dispose(); sim.dispose(); }
  });

  it('retains pending piece changes while the host is offline', () => {
    const sim = world('2026-rebuilt'); const h = host(sim);
    try {
      h.hs.sendSnapshot(1);
      const i = sim.pool.indices('field')[0];
      sim.pool.hold(i, 0);
      h.net.connected = false;
      h.hs.sendSnapshot(2);
      expect(h.frames).toHaveLength(1);
      h.net.connected = true;
      h.hs.sendSnapshot(3);
      expect(h.last().meta.pieces).toContainEqual([i, 1, 0, null]);
    } finally { h.hs.dispose(); sim.dispose(); }
  });
});
