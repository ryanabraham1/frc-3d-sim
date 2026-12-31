import { writeFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { SEASONS } from '../../src/seasons';
import { checkRobot, loadPathModels, type PathPose } from '../helpers/piecePaths';

/** How far (m) a plate, tube, bumper or motor may reach into the NOTE's 25 mm tube. */
const LIMIT = 0.012;
/** Powered rollers, wheels and belts squeeze the NOTE; past this they would be going through it. */
const GRIP_LIMIT = 0.019;
const POSES: PathPose[] = [{ yaw: 0, hood: 0.9, intaking: true },
  ...[[0, 0.14], [0, 0.66], [0, 0.95], [1.57, 0.66], [3.14, 0.66], [-1.57, 0.66]].map(([yaw, hood]) => ({ yaw, hood, intaking: false }))];

beforeAll(loadPathModels, 240000);

it('every 2024 robot draws the NOTE along a clear path', () => {
  const season = SEASONS.find((s) => s.id.startsWith('2024'))!;
  const bad: string[] = [], report: string[] = [];
  for (const id of [...season.teamRobots!.map((t) => t.id), ...season.robotPresets!.map((p) => `preset:${p.id}`)]) {
    const r = checkRobot('2024', id, POSES);
    for (const h of r.hits) {
      const line = `${id} ${h.path}${h.flank ? ' flank' : ''}${h.grip ? ' grip' : ''} ${(h.depth * 1000).toFixed(0)} mm ${h.length.toFixed(2)} m ${h.part} @${h.at} [${h.pose}]`;
      report.push(line);
      if (h.depth > (h.grip ? GRIP_LIMIT : LIMIT)) bad.push(line);
    }
    r.dispose();
  }
  if (process.env.NOTE_REPORT) writeFileSync(process.env.NOTE_REPORT, report.join('\n'));
  expect(bad).toEqual([]);
}, 600000);
