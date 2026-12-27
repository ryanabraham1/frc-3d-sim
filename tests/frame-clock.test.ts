import { expect, it } from 'vitest';
import { FrameClock } from '../src/engine/sim/frameClock';

/** Play a worker's frames (match time, arrival time) against a 60 Hz page; returns how the drawn time behaved. */
function play(frames: { t: number; at: number }[], seconds: number) {
  const clock = new FrameClock();
  let i = 0, last = 0, worst = 0, behind = 0, n = 0;
  for (let now = 0; now < seconds; now += 1 / 60) {
    while (i < frames.length && frames[i].at <= now) { clock.arrived(frames[i].t, frames[i].at); i++; }
    if (!i) continue;
    const t = clock.draw(now, true);
    if (now > seconds / 2) { worst = Math.max(worst, Math.abs(t - last - 1 / 60)); behind += now - t; n++; }
    last = t;
  }
  return { worst, behind: behind / n };
}
const steps = (hz: number, seconds: number, late: (k: number) => number) =>
  Array.from({ length: Math.floor(seconds * hz) }, (_, k) => ({ t: k / hz, at: k / hz + 0.004 + late(k) })).map((f, k, a) => ({ ...f, at: Math.max(f.at, a[k - 1]?.at ?? 0) }));
const jitter = (k: number) => ((k * 7919) % 100) / 100;

it('draws close behind a steady 90 Hz worker, and evenly', () => {
  const r = play(steps(90, 10, (k) => jitter(k) * 0.004), 10);
  expect(r.behind).toBeLessThan(0.027);
  expect(r.worst).toBeLessThan(0.003);
});

it('falls further behind when frames come less often, without uneven motion', () => {
  const r = play(steps(30, 10, (k) => jitter(k) * 0.008), 10);
  expect(r.behind).toBeGreaterThan(0.035);
  expect(r.behind).toBeLessThan(0.08);
  expect(r.worst).toBeLessThan(0.006);
});

it('follows a match that runs slower than real time', () => {
  const frames = Array.from({ length: 600 }, (_, k) => ({ t: k / 90, at: (k / 90) * 1.25 }));
  const r = play(frames, 8);
  expect(r.worst).toBeLessThan(0.008);
});

it('starts over after a pause instead of racing to catch up', () => {
  const clock = new FrameClock();
  for (let k = 0; k < 90; k++) clock.arrived(k / 90, k / 90);
  clock.draw(1, true);
  for (let k = 90; k < 100; k++) clock.arrived(k / 90, 5 + k / 90);
  const t = clock.draw(5 + 99 / 90, true);
  expect(t).toBeGreaterThan(1);
  expect(t).toBeLessThanOrEqual(99 / 90);
});
