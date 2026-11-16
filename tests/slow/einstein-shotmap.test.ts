/** Hit-rate map for the Einstein lineup (skipped unless SHOTMAP_OUT is set): distance x bearing from the HUB, planted or rolling. */
import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { runShotTrial } from '../../src/engine/testing/shotHarness';
import { cloneConfig } from '../../src/engine/robot/config';
import { rebuilt2026 as season } from '../../src/seasons/2026-rebuilt';
import { side } from '../../src/seasons/2026-rebuilt/field';
import * as C from '../../src/seasons/2026-rebuilt/constants';

const env = process.env;
it.skipIf(!env.SHOTMAP_OUT)('shot map', async () => {
  await RAPIER.init();
  const model = env.SHOTMAP_MODEL ?? 'ripcurrent-4414';
  const base = season.teamRobots!.find(r => r.id === model)!.config;
  const speed = Number(env.SHOTMAP_SPEED ?? 0);
  for (const d of (env.SHOTMAP_DISTS ?? '1.8,2.2,2.6,3.0,3.4,3.8,4.4').split(',').map(Number)) {
    const row: string[] = [];
    for (const deg of [0, 20, 40, 60, 75]) {
      const a = deg * Math.PI / 180;
      const spot = side('blue', C.HUB_CENTER.x - d * Math.cos(a), C.HUB_CENTER.y - d * Math.sin(a));
      if (spot.x < 0.5 || spot.y < 0.5 || spot.x > C.ALLIANCE_ZONE_DEPTH - 0.4) { row.push('  - '); continue; }
      const face = Math.atan2(C.HUB_CENTER.y - spot.y, C.HUB_CENTER.x - spot.x);
      // Rolling: tangentially around the HUB (the way a turret sweeps the zone while it fires).
      const drive = speed ? { vx: -Math.sin(face) * speed, vy: Math.cos(face) * speed } : undefined;
      const r = runShotTrial(season, RAPIER, { label: model, robot: cloneConfig(base), alliance: 'blue', pose: { ...spot, yaw: face }, shots: 60, seed: 5, drive });
      row.push(String(Math.round(100 * r.entered / Math.max(1, r.fired))).padStart(3) + '%');
    }
    appendFileSync(env.SHOTMAP_OUT!, `${model} v=${speed} d=${d.toFixed(1)}: ${row.join(' ')}\n`);
  }
}, 900_000);
