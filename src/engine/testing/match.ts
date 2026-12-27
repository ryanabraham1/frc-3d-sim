import type { Alliance } from '../coords';
import { localSetup } from '../core/game';
import { collectPieces, driveRobot, stepPhysics } from '../core/robotStep';
import type { AutoPilot, GameSettings, SeasonDefinition } from '../core/season';
import type { RapierModule } from '../physics/world';
import { IDLE_COMMAND } from '../robot/robot';
import { HeadlessSim } from './headless';

export interface MatchRunOptions {
  /** Drive the player's station with a bot too (an all-AI match), instead of leaving it idle. */
  playerBot?: boolean;
  /** Stop after this many seconds of match time (default: the whole match). */
  seconds?: number;
  /** Called after every physics step. */
  onStep?: (sim: HeadlessSim) => void;
}

export interface MatchRunResult {
  score: Record<Alliance, number>;
  /** Points by scoreboard category, per alliance. */
  categories: Record<Alliance, Record<string, number>>;
  /** Points credited to each robot, by robot id. */
  robotPoints: number[];
  /** Foul points each alliance gave away. */
  fouls: Record<Alliance, number>;
  /** Every foul called: "alliance rule". */
  foulList: string[];
  counters: Record<Alliance, Record<string, number>>;
}

/**
 * A complete single-player match in Node: the player's robot plus the five AI robots `localSetup` creates, AUTO
 * routines then TELEOP bot pilots, through the game's own step (core/robotStep.ts). Used by the AI tests and the
 * strategy benchmark.
 */
export function runMatch(season: SeasonDefinition, R: RapierModule, settings: GameSettings, opts: MatchRunOptions = {}): MatchRunResult {
  const setup = localSetup(settings, season);
  const player = setup.robots[0];
  const sim = new HeadlessSim(season, R, {
    robot: player.config, alliance: player.alliance, station: player.station, pose: player.start!, seed: settings.seed,
    extraRobots: setup.robots.slice(1).map((r) => ({ config: r.config, alliance: r.alliance, station: r.station, pose: r.start!, id: r.id })),
  });
  try {
    Object.assign(sim.ctx.settings, settings, { robot: sim.robot.config });
    sim.ctx.humanPlayerIsAuto = () => true;
    const { ctx, rules } = sim;
    const dt = sim.physics.dt;
    rules.stage();
    const autos: (AutoPilot | null)[] = ctx.robots.map((r, i) => (i === 0 && !opts.playerBot ? null : season.createAutoPilot(ctx, rules, r, setup.robots[i].autoRoutine)));
    const bots: (AutoPilot | null)[] = ctx.robots.map((r, i) => (i === 0 && !opts.playerBot ? null : season.createBotPilot?.(ctx, rules, r) ?? null));
    rules.onPeriodChange(ctx.clock.start());
    const limit = opts.seconds ?? Infinity;
    while (!ctx.clock.finished && ctx.clock.elapsed < limit) {
      for (const change of ctx.clock.advance(dt)) rules.onPeriodChange(change);
      const mode = ctx.clock.mode, enabled = mode !== 'disabled';
      for (const [i, r] of ctx.robots.entries()) {
        r.enabled = enabled;
        const cmd = enabled ? (mode === 'auto' ? autos[i] : bots[i])?.update(dt) : undefined;
        driveRobot(ctx, rules, r, cmd ?? IDLE_COMMAND, dt);
      }
      if (enabled) collectPieces(ctx, rules, dt);
      stepPhysics(ctx, rules, dt);
      opts.onStep?.(sim);
    }
    const sum = (o: Record<string, number> | undefined) => Object.values(o ?? {}).reduce((s, n) => s + n, 0);
    return {
      score: { blue: ctx.score.total('blue'), red: ctx.score.total('red') },
      categories: { blue: { ...ctx.score.points.blue }, red: { ...ctx.score.points.red } },
      robotPoints: ctx.robots.map((r) => sum(ctx.score.robots[r.id]?.points)),
      fouls: { blue: ctx.score.foulPointsFor('red'), red: ctx.score.foulPointsFor('blue') },
      foulList: ctx.score.fouls.map((f) => `${f.alliance}#${f.robotId} ${f.rule}${f.note ? ` (${f.note})` : ''} @${f.t.toFixed(0)}`),
      counters: { blue: { ...ctx.score.counters.blue }, red: { ...ctx.score.counters.red } },
    };
  } finally {
    sim.dispose();
  }
}
