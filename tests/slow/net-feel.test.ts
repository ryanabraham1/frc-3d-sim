/**
 * What a guest sees over realistic links, on one simulated clock (so a busy computer can't skew it): how late and how
 * evenly another robot moves, and how hard the guest's own robot is corrected. Prints a table.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, it, expect } from 'vitest';
import { drive, netPair } from '../helpers/netPair';
import { FAST_SNAPSHOT_EVERY_STEPS } from '../../src/engine/sim/hostStream';
import type { RobotCommand } from '../../src/engine/robot/robot';

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SECONDS = 30;

const LINKS: Record<string, { latencyMs: number; jitter: number; loss: number; stall?: [ms: number, every: number] }> = {
  lan: { latencyMs: 2, jitter: 2, loss: 0 },
  home: { latencyMs: 18, jitter: 6, loss: 0.01 },
  wifi: { latencyMs: 20, jitter: 10, loss: 0.02, stall: [100, 1048] },
  far: { latencyMs: 60, jitter: 12, loss: 0.01 },
};

/** A driver who accelerates, weaves, reverses and spins, never holding still for long. */
const weave = (k: number): RobotCommand => {
  const t = k / 90;
  return drive(2.6 * Math.sign(Math.sin(t * 6)), 1.2 * Math.sin(t * 3.1), { omega: 2.5 * Math.sin(t * 1.3) });
};

/** Where the guest starts: open carpet, or among the hanging cages it keeps running into. */
const SPOTS = { open: { x: 4.2, y: 1.2, yaw: 0 }, cages: { x: 8.0, y: 2.4, yaw: 0 } };

export function feel(name: string, spot: keyof typeof SPOTS, seasonId = '2025-reefscape', every?: number, seed = 7) {
  const link = LINKS[name];
  const rand = rng(seed);
  const p = netPair({
    seasonId, latencyMs: link.latencyMs, direct: true, local: true, pose: SPOTS[spot], snapshotEvery: every,
    others: [{ id: 1, pose: { x: 10.9, y: 1.6, yaw: 0 } }],
    link: (now) => {
      if (rand() < link.loss) return null;
      const phase = link.stall ? now % link.stall[1] : Infinity;
      return rand() * link.jitter + (link.stall && phase < link.stall[0] ? link.stall[0] - phase : 0);
    },
  });
  const other = (sim: typeof p.hostSim) => sim.ctx.robots.find((r) => r.id === 1)!.body.translation();
  const host: number[][] = [], seen: number[][] = [], mine: number[][] = [], truth: number[][] = [];
  p.run(2);
  const frames0 = p.hostFrames.length, snaps0 = p.predictor.snaps;
  let pull = 0;
  for (let k = 0; k < 90 * SECONDS; k++) {
    p.otherCmds.set(1, weave(k));
    const { offX, offZ } = p.predictor;
    p.step(weave(k + 40));
    pull += Math.hypot(p.predictor.offX - offX, p.predictor.offZ - offZ);
    p.predictor.decayOffset(1 / 90);
    const h = other(p.hostSim), c = other(p.clientSim), a = p.clientSim.robot.body.translation(), b = p.hostSim.robot.body.translation();
    host.push([h.x, h.z]);
    seen.push([c.x, c.z]);
    mine.push([a.x, a.z]);
    truth.push([b.x, b.z]);
  }
  const at = (path: number[][], i: number) => { const a = Math.floor(i), f = i - a; return [0, 1].map((d) => path[a][d] * (1 - f) + path[Math.min(a + 1, path.length - 1)][d] * f); };
  // The shift (steps) at which `a` fits `b` best, and the RMS distance left.
  const fit = (a: number[][], b: number[][], sign: number): [number, number] => {
    let lag = 0, best = Infinity;
    for (let l = 0; l < 40; l += 0.25) {
      let e = 0;
      for (let i = 60; i < a.length - 60; i++) { const h = at(b, i + sign * l); e += (h[0] - a[i][0]) ** 2 + (h[1] - a[i][1]) ** 2; }
      if (e < best) { best = e; lag = l; }
    }
    return [lag, Math.sqrt(best / (a.length - 120))];
  };
  const [lag, pathErr] = fit(seen, host, -1);
  const [, ownErr] = fit(mine, truth, 1);
  // Uneven motion: drawn step length against the real one at that delay.
  let uneven = 0, hitches = 0;
  for (let i = 61; i < seen.length; i++) {
    const a = at(host, i - lag), b = at(host, i - 1 - lag);
    const d = Math.hypot(seen[i][0] - seen[i - 1][0] - (a[0] - b[0]), seen[i][1] - seen[i - 1][1] - (a[1] - b[1]));
    uneven += d * d;
    if (d > 0.015) hitches++;
  }
  const bytes = p.hostFrames.slice(frames0).reduce((s, b) => s + b.byteLength, 0);
  const out = {
    link: name, spot,
    otherLateMs: Math.round((lag * 1000) / 90 - link.latencyMs), delayMs: Math.round(p.cs.delay * 1000),
    pathErrMm: +(pathErr * 1000).toFixed(1), unevenMm: +(Math.sqrt(uneven / (seen.length - 61)) * 1000).toFixed(2), hitches,
    ownErrMm: +(ownErr * 1000).toFixed(1), pullMmPerS: Math.round((pull * 1000) / SECONDS), ownSnaps: p.predictor.snaps - snaps0,
    kbps: Math.round((bytes * 8) / SECONDS / 1000), missed: p.cs.missed,
  };
  p.dispose();
  return out;
}

beforeAll(async () => { await RAPIER.init(); });

it('feel over realistic links', () => {
  const every = Number(process.env.EVERY ?? FAST_SNAPSHOT_EVERY_STEPS);
  const rows = (['open', 'cages'] as const).flatMap((s) => Object.keys(LINKS).map((l) => feel(l, s, '2025-reefscape', every)));
  process.stderr.write(rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
  for (const r of rows) expect(r.ownSnaps, `${r.link} ${r.spot}`).toBe(0);
}, 900_000);
