import { beforeAll, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { drive, netPair } from './helpers/netPair';

beforeAll(async () => { await RAPIER.init(); });

// The host stops feeding a relay guest that falls behind, and starts again on the guest's report. A guest that only
// reported when a snapshot arrived never got to send it: its match froze and its robot went dead for good.
it.each([1500, 3000])('a guest plays on after the relay stalls for %i ms', (stallMs) => {
  const from = 2000, to = from + stallMs;
  const p = netPair({ latencyMs: 40, local: false, snapshotDelayMs: (t) => (t >= from && t < to ? to - t : 0) });
  try {
    p.run(from / 1000 + stallMs / 1000 + 2);
    const before = p.cs.snapshots;
    p.run(1, drive(1));
    expect(p.cs.snapshots - before).toBeGreaterThan(25); // 30 Hz again
    const { client, host } = p.samples.at(-1)!;
    expect(client.distanceTo(host)).toBeLessThan(0.3);
  } finally { p.dispose(); }
});
