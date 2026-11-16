/** Where FEED passes land for the Einstein lineup (skipped unless PASSMAP_OUT is set). */
import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { runShotTrial } from '../../src/engine/testing/shotHarness';
import { cloneConfig } from '../../src/engine/robot/config';
import { rebuilt2026 as season } from '../../src/seasons/2026-rebuilt';

const env = process.env;
it.skipIf(!env.PASSMAP_OUT)('pass map', async () => {
  await RAPIER.init();
  for (const model of ['ripcurrent-4414', 'overload-254', 'reblitz-2910']) {
    const base = season.teamRobots!.find(r => r.id === model)!.config;
    for (const [x, y] of [[6.4, 0.75], [6.4, 1.6], [7.5, 0.75], [9.5, 0.75], [6.4, 2.6], [11.0, 4.0]]) {
      const r = runShotTrial(season, RAPIER, { label: model, robot: cloneConfig(base), alliance: 'blue', pose: { x, y, yaw: Math.PI }, shots: 40, seed: 5, mode: 'pass', settle: 4 });
      const xs = r.misses.map(m => m.x).sort((a, b) => a - b), ys = r.misses.map(m => m.y).sort((a, b) => a - b);
      const q = (v: number[], f: number) => v[Math.floor((v.length - 1) * f)]?.toFixed(1);
      const inZone = r.misses.filter(m => m.x < 4.0).length;
      appendFileSync(env.PASSMAP_OUT!, `${model} from ${x},${y}: fired ${r.fired} on field ${r.misses.length} in zone ${inZone}  x[${q(xs, 0.1)} ${q(xs, 0.5)} ${q(xs, 0.9)}] y[${q(ys, 0.1)} ${q(ys, 0.5)} ${q(ys, 0.9)}]\n`);
    }
  }
}, 900_000);
