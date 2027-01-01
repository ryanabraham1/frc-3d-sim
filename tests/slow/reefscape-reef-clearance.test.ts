import { beforeAll, describe, expect, it } from 'vitest';
import { reefscape2025 as season } from '../../src/seasons/2025-reefscape';
import { loadHoldModels } from '../helpers/holdOverlap';
import { measureReef } from '../helpers/reefOverlap';

/** Parts that still touch the REEF by more than 10 mm (mm, measured + 3): gripper plates brushing a pipe. Lower these, never raise them. */
const LIMITS: Record<string, Record<string, number>> = {
  'quixilver-604-2025': { harvest1: 17 },
};
beforeAll(loadHoldModels, 120000);

describe('no 2025 robot moves a mechanism through the REEF', () => {
  it.each(season.teamRobots!.map((t) => t.id))('%s', (id) => {
    const { report, problems } = measureReef(id, ['L1', 'L1in', 'L2', 'L3', 'L4', 'harvest']);
    expect(problems).toEqual([]);
    for (const [tag, r] of Object.entries(report)) expect(r.depth * 1000, `${id} ${tag}: ${r.by} r${r.r.toFixed(2)} z${r.z.toFixed(2)}`).toBeLessThanOrEqual(LIMITS[id]?.[tag] ?? 10.5);
  }, 300000);
});
