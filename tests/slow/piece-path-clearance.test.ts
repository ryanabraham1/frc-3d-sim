import { beforeAll, expect, it } from 'vitest';
import { SEASONS } from '../../src/seasons';
import { checkRobot, loadPathModels, type PathKind } from '../helpers/piecePaths';

/** Drawn FUEL may squeeze a third of its radius into a part (hoods, guides); the sphere is tested without its outer 25%. */
const LIMIT = 0.026;
/** Being rebuilt elsewhere. */
const SKIP = ['enigma-9483'];
/** Known deeper contacts (mm). `exit` ones are the launch point lying under the hood at that angle: shot physics, not the path. */
const KNOWN: Record<string, Partial<Record<PathKind, number>>> = {
  'aimbot-3256': { feed: 29 }, // hood at its steepest
  'ctrl-alt-defeat-9470': { exit: 42 },
  'cyclone-1987': { exit: 33 },
  'hailstorm-1778': { feed: 36, intake: 33 }, // hood at its steepest; bumper number at the mouth
  'limestone-1678': { exit: 49 },
  'mixtape-971': { exit: 59, feed: 34 }, // left and right hoods
  'reblitz-2910': { intake: 36 }, // hopper panel and the name on it, at the mouth
  'ripcurrent-4414': { take: 52 }, // motor rivets under the resting pile
  'rubble-581': { exit: 40 },
  'sandspit-3476': { exit: 29 },
  'toploader-604': { exit: 75 },
};

beforeAll(loadPathModels, 240000);

it('every 2026 team robot draws FUEL along a clear path', () => {
  const bad: string[] = [];
  for (const { id } of SEASONS.find((s) => s.id.startsWith('2026'))!.teamRobots!) {
    if (SKIP.includes(id)) continue;
    const r = checkRobot('2026', id);
    for (const h of r.hits) if (h.depth > Math.max(LIMIT, (KNOWN[id]?.[h.path] ?? 0) / 1000)) bad.push(`${id} ${h.path} ${(h.depth * 1000).toFixed(0)} mm ${h.part} @${h.at} [${h.pose}]`);
    r.dispose();
  }
  expect(bad).toEqual([]);
}, 600000);
