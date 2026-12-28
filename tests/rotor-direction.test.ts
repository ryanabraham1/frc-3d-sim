import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { SEASONS } from '../src/seasons';
import { HeadlessSim } from '../src/engine/testing/headless';
import { cloneConfig } from '../src/engine/robot/config';
import { CAD_MODEL_IDS, decodeCadModel, setCadModelsEnabled } from '../src/engine/robot/cadModels';
import { IDLE_COMMAND } from '../src/engine/robot/robot';

/**
 * Which way every REBUILT rotor turns while it feeds, seen from above (+1 counter-clockwise), and the angle between two
 * like features of what is drawn on it. Hooked and spiral fins (4414, 1323, 604, 1987, 4946): the open tip leads and the
 * hollow face pushes FUEL in to the column, read off each team's CAD. 3256: the fixed spiral guide in its CAD narrows
 * counter-clockwise to the exit. 1706: its two plates turn outward, each to its own turret. 1778, 9483 and the turret
 * preset are [EST].
 */
const TURN: [team: number | string, dir: number[], pitchDeg: number][] = [
  [4414, [-1], 360], [1323, [-1], 60], [604, [-1], 360], [1987, [-1], 360], [4946, [-1], 45],
  [3256, [1], 60], [1778, [1], 60], [9483, [1], 90], [1706, [-1, 1], 60], ['turret', [1], 60],
];
const season = SEASONS.find(s => s.year === 2026)!, everyone = [...season.teamRobots!, ...(season.robotPresets ?? [])] as any[];

describe.each([true, false])('rotors turn the way that feeds the shooter (CAD %s)', cad => {
  beforeAll(async () => {
    await RAPIER.init();
    if (cad) for (const id of [...CAD_MODEL_IDS, 'intake-581-donor', 'shooter-581-donor', 'rotor-604-donor']) {
      const b = readFileSync(`public/models/robots/2026/${id}.glb`);
      await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    }
    setCadModelsEnabled(cad);
  }, 120_000);
  afterAll(() => setCadModelsEnabled(false));

  it.each(TURN)('%s', (n, dir, pitch) => {
    const robot = everyone.find(t => (t.team ?? t.id) === n);
    expect(robot, 'a robot of that name').toBeTruthy();
    const sim = new HeadlessSim(season, RAPIER, { robot: cloneConfig(robot.config), alliance: 'blue', pose: { x: 2, y: 4.02, yaw: 0 } }), r = sim.robot, dt = sim.physics.dt;
    r.optimizeVisual(); // the spin must survive the matches' baking
    sim.run(1.2, { ...IDLE_COMMAND, intake: true }); sim.load(r.config.hopperCapacity);
    for (let i = 0; i < 1.2 / dt; i++) { sim.step({ ...IDLE_COMMAND, shoot: true }); r.syncVisual(dt); }
    const rotors = r.floorRotors().slice().sort((a, b) => a.z - b.z);
    expect(rotors.map(o => Math.sign(o.rate))).toEqual(dir);
    // Under a third of the way to the next like feature per 60 fps frame, or the eye sees it turn backwards.
    for (const o of rotors) expect(Math.abs(o.rate) / 60 * 180 / Math.PI).toBeLessThan(pitch / 3);
    sim.dispose();
  });
});
