import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND, type RobotCommand } from '../src/engine/robot/robot';
import { cloneConfig } from '../src/engine/robot/config';
import { reefscape2025 as season } from '../src/seasons/2025-reefscape';
import * as C from '../src/seasons/2025-reefscape/constants';
import { loadHoldModels } from './helpers/holdOverlap';
import { measureReef } from './helpers/reefOverlap';

beforeAll(loadHoldModels, 120000);

const KEEPS = ['madtown-1323', 'wildstang-111', 'firefly-118', 'subzero-1778', 'zuma-581', 'wisp-422', 'taiyaki-5940'];

function sim(id: string): { s: HeadlessSim; m: () => any; run: (secs: number, cmd: RobotCommand) => void; collect: (level: number) => void } {
  const s = new HeadlessSim(season, RAPIER, { robot: cloneConfig(season.teamRobots!.find((t) => t.id === id)!.config), alliance: 'blue', pose: { x: 2.2, y: 2.2, yaw: 0 }, station: 2 });
  s.rules.onPeriodChange(s.ctx.clock.start()); for (const c of s.ctx.clock.advance(18)) s.rules.onPeriodChange(c);
  for (const i of s.robot.held.splice(0)) s.pool.reserve(i);
  const run = (secs: number, cmd: RobotCommand) => { for (let n = 0; n < secs * 90; n++) { for (const c of s.ctx.clock.advance(s.physics.dt)) s.rules.onPeriodChange(c); s.step(cmd); s.robot.syncVisual(1 / 90); s.rules.updateVisuals!(1 / 90, 0); } };
  const collect = (level: number) => {
    run(0.5, { ...IDLE_COMMAND, intake: true, scoringLevel: level });
    // Inside the intake's mouth, near its outer edge.
    const o = s.robot.pose, face = s.robot.config.intake.groundYaw ?? (s.robot.config.intake.groundSide === 'front' ? 0 : Math.PI), at = (d: number) => ({ x: o.x + Math.cos(face) * d, y: o.y + Math.sin(face) * d });
    let edge = 1.4; while (edge > 0.2 && !s.robot.groundMouthContains(s.frame.toWorld(at(edge).x, at(edge).y, C.CORAL_RADIUS), C.CORAL_RADIUS)) edge -= 0.02;
    s.pool.placeField(0, at(edge - 0.05).x, at(edge - 0.05).y, C.CORAL_RADIUS);
    run(1.5, { ...IDLE_COMMAND, intake: true, scoringLevel: level });
    expect(s.robot.held, 'collected').toEqual([0]);
  };
  return { s, m: () => (s.rules as any).mechanisms.get(0), run, collect };
}

/** Drives to the blue REEF's first face with Space held until the CORAL has left. */
function score(t: ReturnType<typeof sim>, level: number): { fromIntake: boolean; handedBack: boolean } {
  const held = [...t.s.robot.held], keep = t.m().inIntake, spot = (t.s.rules as any).alignPose(t.s.robot, level, { face: 0, branch: 0 });
  t.s.robot.resetTo({ x: spot.x + spot.nx * 0.5, y: spot.y + spot.ny * 0.5, yaw: spot.yaw }); t.s.robot.held.splice(0, 9, ...held); t.m().inIntake = keep;
  let fromIntake = false, handedBack = false;
  for (let n = 0; n < 60 && t.s.robot.held.length; n++) { t.run(0.1, { ...IDLE_COMMAND, shoot: true, scoringLevel: level }); fromIntake ||= t.s.robot.placeAnim!.trough === 1; handedBack ||= !!t.s.robot.placeAnim!.handoff; }
  expect(t.s.robot.held, 'released').toEqual([]);
  t.run(1.5, IDLE_COMMAND);
  return { fromIntake, handedBack };
}

describe('REEFSCAPE L1 out of the floor intake', () => {
  it('only the teams that did it', () => {
    expect(season.teamRobots!.filter((t) => t.config.placement!.troughFrom === 'intake').map((t) => t.id).sort()).toEqual([...KEEPS].sort());
  });

  it.each(KEEPS)('%s keeps a CORAL collected for L1 in its intake and scores it from there', (id) => {
    const t = sim(id); t.collect(1);
    expect(t.m()).toMatchObject({ inIntake: true, handoff: 0 });
    expect(score(t, 1)).toEqual({ fromIntake: true, handedBack: false });
    expect(t.s.ctx.score.counter('blue', 'coralL1')).toBe(1); t.s.dispose();
  }, 60000);

  it.each(['wildstang-111', 'subzero-1778'])('%s never hands a CORAL back: collected for L4, L1 goes out of the end effector', (id) => {
    const t = sim(id); t.collect(4);
    expect(t.m()).toMatchObject({ handoff: 0 }); expect(t.m().inIntake).toBeFalsy();
    expect(score(t, 1)).toEqual({ fromIntake: false, handedBack: false });
    expect(t.s.ctx.score.counter('blue', 'coralL1')).toBe(1); t.s.dispose();
  }, 60000);

  it('hands it over when another level is selected after all', () => {
    const t = sim('wildstang-111'); t.collect(1); t.run(2, { ...IDLE_COMMAND, scoringLevel: 4 });
    expect(t.m()).toMatchObject({ inIntake: false, handoff: 0 });
    expect(score(t, 4).fromIntake).toBe(false);
    expect(t.s.ctx.score.counter('blue', 'coralL4')).toBe(1); t.s.dispose();
  }, 60000);

  it('a robot that scores L1 with its tool hands the CORAL over as always', () => {
    const t = sim('sublime-1678'); t.collect(1); expect(t.m().inIntake).toBeFalsy(); t.s.dispose();
  }, 60000);
});

describe('mechanisms stay out of the REEF (every robot and level: tests/slow/reefscape-reef-clearance)', () => {
  it.each(['wildstang-111', 'fiddler-971', 'spectre-2910'])('%s', (id) => {
    const { report, problems } = measureReef(id, id === 'spectre-2910' ? ['harvest'] : ['L1', 'L1in']);
    expect(problems).toEqual([]);
    for (const [tag, r] of Object.entries(report)) expect(r.depth * 1000, `${id} ${tag}: ${r.by}`).toBeLessThanOrEqual(10.5);
  }, 120000);
});
