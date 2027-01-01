import * as THREE from 'three';
import type { Alliance } from '../coords';
import { FieldFrame } from '../coords';
import { FieldBuilder } from '../field/builder';
import { GamePiecePool, projectileOf } from '../gamepiece/pool';
import type { Hud } from '../hud/hud';
import { MatchClock } from '../match/clock';
import { Scoreboard } from '../match/scoreboard';
import type { MatchSetup, RobotSetup } from '../net/protocol';
import { PhysicsWorld, type RapierModule } from '../physics/world';
import { Rng } from '../random';
import { sanitizeConfig } from '../robot/config';
import { Robot } from '../robot/robot';
import type { GameSettings, SeasonContext, SeasonDefinition, SeasonRules, ToastKind } from './season';

/** How the world talks back to whoever runs it (a view, a host, or a worker posting to a view). */
export interface WorldHooks {
  toast(msg: string, kind: ToastKind, alliance?: Alliance, robot?: Robot): void;
  cue(robot: Robot, text: string, cls?: string): void;
  humanPlayerIsAuto(alliance: Alliance): boolean;
}

export interface WorldOptions {
  /** Scene the field, robots and pieces are added to (a view's render scene, or an unrendered one). */
  scene: THREE.Scene;
  /** The id of the robot driven from this screen (null = spectator, or a worker with no screen). */
  playerId: number | null;
  /** Real-body hopper for this robot? */
  realHopper(rs: RobotSetup): boolean;
  /** Draw pieces travelling through the robots (intake → hopper → shooter). */
  pieceFlow: boolean;
  /** Multiplayer uses visual held loads and bounded pile work, preserving field and robot physics. */
  lightweight?: boolean;
  /** Bake static robot parts into a few meshes (only worth it where the robots are drawn — and both sides of a mirror must agree). */
  optimize: boolean;
  /** HUD handed to the season context (rules only use ctx.toast; season HUDs get their own slots). */
  hud?: Hud | null;
  /** Settings the AI reads (a lobby's bot difficulty applied). */
  aiSettings: GameSettings;
  /** Build only the empty world now, and the rest one `buildSlice` at a time (a page that must stay responsive). */
  sliced?: boolean;
}

/**
 * The match world: Rapier physics, the season's field, game pieces, robots and rules, with nothing about how it is
 * stepped or shown. The authority (MatchSim) steps it; views and multiplayer clients pose a replica of it.
 */
export class MatchWorld {
  readonly frame: FieldFrame;
  readonly physics: PhysicsWorld;
  readonly builder: FieldBuilder;
  readonly pool: GamePiecePool;
  readonly robots: Robot[] = [];
  readonly robotSetups = new Map<number, RobotSetup>();
  readonly clock: MatchClock;
  readonly score: Scoreboard;
  readonly rng: Rng;
  ctx!: SeasonContext;
  rules!: SeasonRules;
  player: Robot | null = null;
  private readonly slices: Generator<void, void>;

  constructor(R: RapierModule, readonly season: SeasonDefinition, readonly setup: MatchSetup, opts: WorldOptions, hooks: WorldHooks) {
    const scene = opts.scene;
    this.frame = new FieldFrame(season.fieldLength, season.fieldWidth);
    this.physics = new PhysicsWorld(R, 1 / 90);
    this.builder = new FieldBuilder(this.physics, scene, this.frame);
    this.rng = new Rng(setup.seed);
    this.clock = new MatchClock(season.timeline);
    this.score = new Scoreboard(season.foulValues);
    this.pool = new GamePiecePool(this.physics, scene, this.frame, season.gamePiece);

    this.slices = this.assemble(opts, hooks);
    if (!opts.sliced) while (this.buildSlice()) { /* all of it */ }
  }

  /** How many slices a world of this many robots takes. */
  static slices(robots: number): number { return robots * 2 + 2; }
  /** Build the next part (`sliced`): false when the world is complete. */
  buildSlice(): boolean { return !this.slices.next().done; }

  private *assemble(opts: WorldOptions, hooks: WorldHooks): Generator<void, void> {
    const { season, setup } = this, { scene } = opts;
    for (const rs of setup.robots) {
      const cfg = season.normalizeRobotConfig?.(rs.config) ?? sanitizeConfig(rs.config, season.maxRobotHeight, season.maxRobotPerimeter);
      const robot = new Robot(this.physics, scene, this.frame, cfg, rs.alliance, rs.id, rs.station, rs.start ?? season.startPose(rs.alliance, rs.station));
      robot.projectile = projectileOf(season.gamePiece);
      robot.pieceMass = season.gamePiece.mass;
      robot.shootWhileTracking = season.id === '2026-rebuilt';
      robot.controller = rs.bot ? 'bot' : 'player';
      season.configureRobot?.(robot);
      // Held FUEL becomes real physics bodies only where it is worth the step time; everyone else draws the visual
      // particle pile.
      robot.setLightweight(opts.lightweight ?? false);
      if (!opts.lightweight && opts.realHopper(rs)) robot.attachPool(this.pool);
      if (opts.pieceFlow && season.pieceFlow !== false) {
        const piece = this.pool.mesh;
        const round = season.gamePiece.shape !== 'ring' && season.gamePiece.shape !== 'tube';
        robot.enablePieceFlow(() => {
          const m = new THREE.Mesh(piece.geometry, piece.material);
          m.castShadow = true;
          return m;
        }, round);
      }
      // Bake each robot's static parts into a few meshes (draw calls dominate the frame cost).
      if (opts.optimize) {
        yield;
        robot.optimizeVisual();
      }
      this.robots.push(robot);
      this.robotSetups.set(rs.id, rs);
      yield;
    }
    this.player = opts.playerId === null ? null : this.robots.find((r) => r.id === opts.playerId) ?? null;

    this.ctx = {
      physics: this.physics,
      scene,
      frame: this.frame,
      builder: this.builder,
      pool: this.pool,
      robots: this.robots,
      clock: this.clock,
      score: this.score,
      rng: this.rng,
      hud: (opts.hud ?? null) as Hud, // rules must only talk to the HUD through ctx.toast
      settings: opts.aiSettings,
      playerRobot: this.player,
      toast: (msg: string, kind: ToastKind = 'info', alliance?: Alliance, robot?: Robot) => hooks.toast(msg, kind, alliance, robot),
      cue: (robot: Robot, text: string, cls?: string) => hooks.cue(robot, text, cls),
      humanPlayerIsAuto: (a: Alliance) => hooks.humanPlayerIsAuto(a),
    };
    season.buildField(this.ctx);
    yield;
    this.rules = season.createRules(this.ctx);
  }

  /** The machine can't keep up: turn one simulated hopper into a drawn pile, the farthest from the player first and theirs last. */
  shedHopper(): void {
    const p = this.player?.pose;
    const cost = (r: Robot) => r === this.player ? -1 : p ? Math.hypot(r.pose.x - p.x, r.pose.y - p.y) : 0;
    const live = this.robots.filter((r) => r.bay).sort((a, b) => cost(b) - cost(a));
    live[0]?.shedHopper(this.pool);
  }

  robot(id: number): Robot | undefined {
    return this.robots.find((r) => r.id === id);
  }

  free(): void {
    this.physics.free();
  }
}
