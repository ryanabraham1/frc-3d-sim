import type { Alliance } from '../coords';
import type { NetClient } from '../net/netClient';
import type { MatchSetup, RobotSetup } from '../net/protocol';
import type { RapierModule } from '../physics/world';
import { Renderer, type Pace } from '../render/renderer';
import { getRobotEnvironment, setRobotEnvironment } from '../robot/models';
import { beginSimulation, simulationReady } from '../sim/workerBoot';
import type { WorkerSimInit } from '../sim/workerSim';
import { clamp } from '../units';
import { botSettings } from './matchSim';
import { MatchWorld, type WorldHooks } from './matchWorld';
import { QUALITY, multiplayerQuality, resolveTier, type QualityProfile } from './quality';
import type { GameSettings, SeasonDefinition } from './season';

/** `?speed=`: see `Game.simSpeed`. */
export const soloSpeed = (): number => clamp(Number(new URLSearchParams(location.search).get('speed')) || 1, 0.25, 3);

/** Set once the worker has failed in this session: later matches run on the page straight away. */
let workerBroken = false;
export function giveUpOnWorker(): void { workerBroken = true; }

/** Single player runs the match in a worker unless the browser can't, or `?worker=0` asks not to. */
export function workerAllowed(): boolean {
  return !workerBroken && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && new URLSearchParams(location.search).get('worker') !== '0';
}

/** What the simulation worker needs to build a match. */
export function workerInit(settings: GameSettings, setup: MatchSetup, role: 'local' | 'host', playerId: number | null, record: boolean): WorkerSimInit {
  const host = role === 'host', profile = QUALITY[resolveTier()], quality = host ? multiplayerQuality(profile) : profile, speed = host ? 1 : soloSpeed();
  // `?hopper=all|player|none` overrides the device tier's choice of real-body hoppers (StowBay).
  const query = new URLSearchParams(location.search), asked = query.get('hopper');
  const hopper = host ? 'none' : asked === 'all' || asked === 'player' || asked === 'none' ? asked : quality.hopperWorker;
  return { settings, setup, role, playerId, hopper, activeMax: quality.activeMax, log: query.get('log') === '1', ghost: record && speed === 1, speed };
}

/** The network half of what a view is built from (a `GameNet`). */
export interface ViewNet { role: 'host' | 'client'; client: Pick<NetClient, 'peerId'>; recovering?: boolean }

/** Without input for this long (ms), the player isn't doing anything in the menu a busy page would spoil. */
const QUIET_MS = 500;
/** On the loading screen: longest the page is kept from painting (ms), as far as one slice allows. */
const BUSY_MS = 40;
const CANCELLED = Symbol('cancelled');
let lastInput = 0;
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown']) window.addEventListener(type, () => { lastInput = performance.now(); }, { passive: true, capture: true });
}

/**
 * Everything of a match that is slow to make and that the driver doesn't touch: the page's copy of the world, its renderer
 * with every shader compiled, and the simulation worker's own copy. Built in slices, so it can be made in the menu while
 * nobody is doing anything (`build`), and by the time the player presses Start it is there. `hurry` finishes it behind
 * the loading screen. A `Game` takes it over.
 */
export class MatchView {
  readonly role: 'local' | 'host' | 'client';
  readonly quality: QualityProfile;
  readonly playerId: number | null;
  /** The match runs in the simulation worker. */
  readonly worker: boolean;
  renderer!: Renderer;
  world!: MatchWorld;
  /** Where the world's messages go: nowhere until a Game sets this. */
  hooks: Pick<WorldHooks, 'toast' | 'cue'> = { toast() {}, cue() {} };
  private building: Promise<void> | null = null;
  private hurried = false;
  private wake = (): void => {};
  private cancelled = false;
  private progress: (done: number) => void = () => {};
  private done = 0;
  private breath = 0;
  /** This renderer's reflections. The menu's robot previews have their own, on another GL context. */
  private environment: ReturnType<typeof getRobotEnvironment> = null;

  constructor(readonly R: RapierModule, readonly season: SeasonDefinition, readonly settings: GameSettings, readonly setup: MatchSetup, private readonly net?: ViewNet, readonly record = false) {
    this.role = net?.role ?? 'local';
    const profile = QUALITY[resolveTier()];
    this.quality = this.role === 'local' ? profile : multiplayerQuality(profile);
    // Local AI fills the other stations; network matches retain their human drivers.
    this.playerId = (net ? setup.robots.find((r) => r.peerId === net.client.peerId) : setup.robots[0])?.id ?? null;
    this.worker = this.role !== 'client' && workerAllowed();
    if (this.worker) beginSimulation(this.init());
  }

  init(): WorkerSimInit { return workerInit(this.settings, this.setup, this.role === 'host' ? 'host' : 'local', this.playerId, this.record); }

  /** Build in the background. Resolves when done; rejects if the view is disposed first. */
  build(): Promise<void> {
    if (!this.building) {
      this.building = this.run();
      this.building.catch(() => {});
    }
    return this.building;
  }

  /** Somebody is waiting: finish without pausing for them. `progress` gets 0-1. */
  hurry(progress: (done: number) => void): Promise<void> {
    this.hurried = true;
    this.progress = progress;
    progress(this.done);
    this.wake();
    return this.build();
  }

  private async run(): Promise<void> {
    const { season, settings, quality } = this, robots = this.setup.robots.length;
    const total = 1 + MatchWorld.slices(robots) + robots + 1 + 8;
    let n = 0;
    const step = () => { this.progress(this.done = Math.min(1, ++n / total)); };
    const pace: Pace = async () => { step(); await this.pause(); };
    await this.pause();
    // The worker measures which parts of each robot move: with time to spare, use its answer instead of measuring again.
    while (this.worker && !this.hurried && !simulationReady()) await this.sleep(100);
    await this.pause();
    this.slice(() => {
      this.renderer = new Renderer(document.createElement('div'), season.fieldLength, season.fieldWidth, {
        shadows: settings.shadows && quality.shadows,
        shadowMapSize: quality.shadowMapSize,
        lighting: settings.lighting,
        brightness: settings.brightness,
        pixelRatioCap: quality.pixelRatioCap,
        minPixelRatio: quality.minPixelRatio,
      });
    });
    await pace();
    this.slice(() => {
      this.world = new MatchWorld(this.R, season, this.setup, {
        scene: this.renderer.scene,
        playerId: this.playerId,
        realHopper: (rs) => !this.worker && this.wantsRealHopper(rs),
        pieceFlow: true,
        lightweight: this.role !== 'local',
        optimize: true,
        aiSettings: botSettings(this.setup, settings),
        sliced: true,
      }, {
        toast: (...a) => this.hooks.toast(...a),
        cue: (...a) => this.hooks.cue(...a),
        humanPlayerIsAuto: (a: Alliance) => {
          if (this.role !== 'local') return this.setup.autoHumanPlayer || !this.setup.robots.some((r) => r.alliance === a && !r.bot);
          const player = this.world.player;
          return !player || a !== player.alliance || settings.autoHumanPlayer;
        },
      });
    });
    while (this.slice(() => this.world.buildSlice())) await pace();
    this.world.player?.showIntakeGuide(true);
    await pace();
    if (new URLSearchParams(location.search).get('batch') !== '0') {
      const batching = this.renderer.batchSlices(this.world.builder.root, this.world.robots.map((r) => r.visual));
      while (!this.slice(() => batching.next().done)) await pace();
    }
    await this.renderer.prewarm(this.world.builder.root, pace);
    this.progress(this.done = 1);
  }

  /** A Game takes over: the picture goes into `container`. */
  adopt(container: HTMLElement): void {
    setRobotEnvironment(this.environment);
    this.renderer.attach(container);
  }

  /** Not needed after all. Waits for the slice in progress (the driver may still be compiling). */
  dispose(): void {
    if (this.cancelled) return;
    this.cancelled = true;
    this.wake();
    void (this.building ?? Promise.resolve()).catch(() => {}).then(() => {
      this.renderer?.dispose();
      this.world?.free();
    });
  }

  /** Run one slice with this renderer's reflections, and put the menu's back. */
  private slice<T>(work: () => T): T {
    const menu = getRobotEnvironment();
    if (this.environment) setRobotEnvironment(this.environment);
    try { return work(); } finally {
      this.environment = getRobotEnvironment();
      setRobotEnvironment(menu);
    }
  }

  /** Between slices: wait for the player to be idle, or if they are waiting for us just let the page paint now and then. */
  private async pause(): Promise<void> {
    while (!this.hurried && !this.cancelled) {
      const quiet = performance.now() - lastInput;
      if (quiet < QUIET_MS) { await this.sleep(QUIET_MS - quiet); continue; }
      await this.idle();
      break;
    }
    if (this.hurried && performance.now() - this.breath > BUSY_MS) {
      await new Promise<void>((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); resolve(); }; c.port2.postMessage(0); });
      this.breath = performance.now();
    }
    if (this.cancelled) throw CANCELLED;
  }
  private sleep(ms: number): Promise<void> {
    if (this.cancelled || this.hurried) return Promise.resolve();
    return new Promise((resolve) => { const t = setTimeout(resolve, ms); this.wake = () => { clearTimeout(t); resolve(); }; });
  }
  private idle(): Promise<void> {
    const request = (window as unknown as { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => void }).requestIdleCallback;
    return new Promise((resolve) => { this.wake = resolve; if (request) request(() => resolve(), { timeout: 300 }); else setTimeout(resolve, 30); });
  }

  /** Should this robot's held pieces be simulated as real bodies (StowBay) rather than a count? The page's own simulation only. */
  private wantsRealHopper(rs: RobotSetup): boolean {
    const { net } = this;
    if (this.role === 'client' || net?.recovering) return false;
    const asked = this.role === 'local' ? new URLSearchParams(location.search).get('hopper') : null;
    const mode = asked === 'all' || asked === 'player' || asked === 'none' ? asked : this.role === 'host' ? this.quality.hopperHost : this.quality.hopperSolo;
    if (mode === 'none') return false;
    if (this.role === 'host' && rs.peerId && rs.peerId !== net!.client.peerId) return false;
    return mode === 'all' || rs.id === this.playerId;
  }
}
