import * as THREE from 'three';
import type { Game } from '../core/game';
import { getRobotEnvironment, setRobotEnvironment } from '../robot/models';
import { COARSE_LAYER, SceneBatcher, slimStatic } from './batching';
import { BroadcastCamera, layoutViews } from './cameras';
import { labelCameras, labelRobots, labelTags, RobotBoxes, type CameraLabel, type RobotLabel, type TagLabel } from './labels';
import { applyLedGlows, swapEnvironment, upgradeFieldMaterials, upgradePieceMaterials } from './materials';
import { hideReplacedField, loadBroadcastFieldCad } from './fieldCad';
import { formatBroadcastClock, OverlayPainter, type OverlayData } from './overlay';
import { MotionTracker } from './motion';
import { BroadcastPipeline } from './pipeline';
import type { BroadcastSettings } from './settings';
import { Venue } from './venue';

/**
 * Broadcast studio: turns a spectator match (all six robots driven by AI) into a stream-camera program feed. It builds
 * the venue around the field, swaps in broadcast materials, and takes over the match's drawing (`Game.viewHook`).
 *
 * Two modes:
 *  - live: every drawn frame renders a few shutter sub-frames by re-posing robots and pieces between physics steps;
 *  - capture: the match runs on a manual clock (`captureFrame`) and each output frame accumulates `blurSamples`
 *    sub-frames spread over the real shutter interval, so motion blur is exact. Frames are then read off the canvas.
 */

export interface FrameRecord {
  frame: number;
  /** Match time (s since the match loop started). */
  t: number;
  state: string;
  clock: string;
  score: { blue: number; red: number };
  robots: RobotLabel[];
  /** AprilTag corners per view (calibration ground truth). */
  tags: TagLabel[];
  cameras: CameraLabel[];
}

export class BroadcastStudio {
  readonly pipeline: BroadcastPipeline;
  venue: Venue;
  cams: BroadcastCamera[] = [];
  readonly overlay: OverlayPainter;
  private readonly boxes = new RobotBoxes();
  private time = 0;
  private envRT: THREE.WebGLRenderTarget | null = null;
  /** Capture: sub-frame index within the output frame being built, and the count. */
  private capture: { k: number; count: number; strides: number[]; vector?: boolean } | null = null;
  /** Draws the robots' plain parts in a few calls (batching.ts). */
  private readonly batcher = new SceneBatcher();
  private readonly motion = new MotionTracker();
  private batchReady = false;
  private nextSlim = 0;
  private frameIndex = 0;
  /** Live preview cap on sub-frames (each is a full render of every view). */
  liveSamples = 2;
  private readonly baseEnv: THREE.Texture | null;

  constructor(readonly game: Game, public settings: BroadcastSettings) {
    const r = game.renderer.renderer;
    r.setPixelRatio(1);
    game.renderer.setFixedSize(settings.width, settings.height);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    game.hud.root.style.display = 'none';
    const scene = game.renderer.scene;
    scene.background = new THREE.Color(0x040405);
    this.venue = this.buildVenue();
    this.baseEnv = getRobotEnvironment();
    this.refreshEnvironment();
    upgradeFieldMaterials(game.builder.root, game.frame, scene.environment);
    this.applyHaze();
    this.pipeline = new BroadcastPipeline(r, scene, settings.width, settings.height);
    this.overlay = new OverlayPainter(settings.width, settings.height);
    this.layout();
    scene.add(this.batcher.group);
    void SceneBatcher.ready.then(() => { this.batchReady = true; });
    game.viewHook = { frame: (dt) => this.frame(dt) };
  }

  private fieldCad: THREE.Group | null = null;
  private nextPieceScan = 0;
  private dressing: THREE.Object3D | null = null;

  /**
   * Draw the static field from the season's field CAD where one is prepared (broadcast/fieldCad.ts). Collision and
   * rules are untouched. Resolves false when there is none and the procedural field stays.
   */
  async attachFieldCad(): Promise<boolean> {
    const g = this.game;
    const dressing = g.season.broadcastDressing?.(g.frame) ?? null;
    if (dressing) {
      this.dressing = dressing.group;
      g.renderer.scene.add(dressing.group);
    }
    const cad = await loadBroadcastFieldCad(g.season.id);
    if (!cad) {
      if (dressing) this.refreshEnvironment();
      return false;
    }
    hideReplacedField(g.builder.root);
    g.builder.root.add(cad);
    this.fieldCad = cad;
    this.refreshEnvironment();
    upgradeFieldMaterials(cad, g.frame, g.renderer.scene.environment);
    if (dressing) applyLedGlows(cad, dressing.glows.map((w) => ({ ...w, world: g.frame.toWorld(w.x, w.y, 0) })));
    return true;
  }

  private buildVenue(): Venue {
    const g = this.game;
    const teams = { blue: [0, 0, 0], red: [0, 0, 0] };
    for (const r of g.robots) teams[r.alliance][r.station - 1] = r.config.teamNumber;
    const venue = new Venue({
      frame: g.frame,
      kind: this.settings.venue,
      seed: this.settings.seed,
      teams,
      driverEye: (a, s) => g.season.driverEye(a, s),
      carpetColor: g.season.carpetColor ?? 0x44474d,
    });
    venue.applyLevels(this.settings);
    g.renderer.scene.add(venue.group);
    return venue;
  }

  /** Venue reflections for every material: a cube map of the whole scene from mid-field. */
  private refreshEnvironment(): void {
    const g = this.game;
    const r = g.renderer.renderer;
    const scene = g.renderer.scene;
    const pmrem = new THREE.PMREMGenerator(r);
    const bg = scene.background;
    const env = scene.environment;
    scene.environment = null;
    const pos = g.frame.toWorld(g.frame.length / 2, g.frame.width / 2, 1.6);
    // Shadow maps are drawn on request here: without one, the lit shaders would sample shadow maps that do not exist yet.
    r.shadowMap.needsUpdate = true;
    const rt = pmrem.fromScene(scene, 0.02, 0.1, 200, { size: 256, position: pos });
    scene.background = bg;
    void env;
    pmrem.dispose();
    const old = this.envRT;
    this.envRT = rt;
    scene.environment = rt.texture;
    swapEnvironment(scene, old ? old.texture : this.baseEnv, rt.texture);
    setRobotEnvironment(rt.texture);
    old?.dispose();
  }

  private applyHaze(): void {
    const s = this.settings;
    const col = s.venue === 'arena' ? 0x1a1c24 : s.venue === 'expo' ? 0x2a2b30 : 0x6a6660;
    this.game.renderer.scene.fog = s.haze > 0 ? new THREE.FogExp2(col, 0.0045 * s.haze) : null;
  }

  private layout(): void {
    const s = this.settings;
    const specs = layoutViews(s, this.game.frame.length, this.game.frame.width);
    this.cams = specs.map((spec) => new BroadcastCamera(spec, this.game.frame, s.seed));
    for (const c of this.cams) c.update(this.time, 0, s, null);
    this.pipeline.setViews(this.cams, s.width, s.height);
  }

  /** Apply changed settings. Venue / seed changes rebuild the venue; camera changes re-layout. */
  update(next: BroadcastSettings): void {
    const prev = this.settings;
    this.settings = next;
    if (next.venue !== prev.venue || next.seed !== prev.seed) {
      this.game.renderer.scene.remove(this.venue.group);
      this.venue.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
      this.venue = this.buildVenue();
      this.refreshEnvironment();
    }
    this.venue.applyLevels(next);
    this.applyHaze();
    if (next.width !== prev.width || next.height !== prev.height) this.game.renderer.setFixedSize(next.width, next.height);
    this.layout();
  }

  /** Where the play is (field coords): mean of the robots, for the follow operator. */
  private action(): { x: number; y: number } | null {
    const rs = this.game.robots;
    if (!rs.length) return null;
    let x = 0, y = 0;
    for (const r of rs) { const p = r.pose; x += p.x; y += p.y; }
    return { x: x / rs.length, y: y / rs.length };
  }

  private poseCameras(dt: number): void {
    const a = this.action();
    for (const c of this.cams) c.update(this.time, dt, this.settings, a);
  }

  /** Game.viewHook: called once per drawn frame (live) or per shutter sub-step (capture). */
  private frame(dt: number): void {
    this.time += dt;
    // Scored and staged piece visuals appear during the match: give new ones the broadcast finish about once a second.
    if (this.time >= this.nextPieceScan) {
      this.nextPieceScan = this.time + 1;
      const gp = this.game.season.gamePiece;
      const finishes = [gp, ...(gp.variants ?? []).map((v) => ({ ...gp, ...v.spec }))].map((p) => ({ colour: new THREE.Color(p.color).getHex(), ball: (p.shape ?? 'sphere') === 'sphere' }));
      for (const c of this.game.renderer.scene.children) {
        if (c !== this.venue.group && c !== this.batcher.group) upgradePieceMaterials(c, finishes, this.game.renderer.scene.environment);
      }
    }
    this.venue.update(this.time, this.game.robots);
    if (this.batchReady && this.time >= this.nextSlim) {
      // Field CAD and scenery arrive after start-up; thin whatever is new (2 mm on the field, coarser on the crowd).
      this.nextSlim = this.time + 2;
      if (SceneBatcher.simplify) {
        // The seated crowd is hundreds of figures a few dozen pixels tall, far behind the field.
        const crowd = this.venue.group.getObjectByName('people-seated');
        if (crowd) slimStatic(crowd, 0.02);
        slimStatic(this.venue.group, 0.006);
        slimStatic(this.game.builder.root, 0.002);
      }
    }
    if (this.capture) {
      this.poseCameras(dt);
      if (this.dry) return;
      this.syncBatches();
      if (this.capture.vector) {
        this.pipeline.renderVector(this.motion, this.settings.shutter);
        this.finish();
        this.motion.capture();
        return;
      }
      this.pipeline.renderSubframe(this.capture.k, this.capture.count, this.capture.strides);
      if (this.capture.k === this.capture.count - 1) this.finish();
      return;
    }
    const n = this.settings.shutter > 0 ? Math.max(1, Math.min(this.liveSamples, this.settings.blurSamples)) : 1;
    const alpha = this.game.stepAlpha;
    for (let k = 0; k < n; k++) {
      if (n > 1) this.game.poseAt(Math.max(0, alpha - this.settings.shutter * (1 - (k + 0.5) / n)));
      this.poseCameras(k === 0 ? dt : 0);
      this.syncBatches();
      this.pipeline.renderSubframe(k, n);
    }
    if (n > 1) this.game.poseAt(alpha);
    this.finish();
  }

  /** Keep the batched robot parts on their source meshes (rebuilt when the robots' models change). */
  private syncBatches(): void {
    this.pipeline.staticRoots = this.dressing ? [this.venue.group, this.game.builder.root, this.dressing] : [this.venue.group, this.game.builder.root];
    if (!this.batchReady) return;
    const visuals = this.game.robots.map((r) => r.visual);
    if (!this.batcher.covers(visuals)) {
      this.batcher.build(visuals);
      this.pipeline.lod = { full: this.batcher.full, coarse: this.batcher.coarse, layer: COARSE_LAYER };
    }
    // World matrices: everything for a frame's first sub-frame, then only what moves between sub-frames.
    const scene = this.game.renderer.scene;
    if (this.capture && this.capture.k > 0) {
      for (const c of scene.children) if (!this.pipeline.staticRoots.includes(c)) c.updateMatrixWorld();
    } else scene.updateMatrixWorld();
    this.pipeline.worldPosed = true;
    this.batcher.sync(!this.capture || this.capture.k === 0);
  }

  /**
   * Sub-frames this output frame needs, and each view's stride through them: one sub-frame per `blurStep` output
   * pixels the fastest robot or piece crosses in that view while the shutter is open. A parked field renders once.
   */
  private blurPlan(): { count: number; strides: number[] } {
    const s = this.settings;
    const max = s.shutter > 0 ? Math.max(1, s.blurSamples) : 1;
    if (max === 1 || s.blurStep <= 0) return { count: max, strides: this.cams.map(() => 1) };
    const open = s.shutter / s.fps;
    const g = this.game;
    const need = this.cams.map(() => 1);
    const p = new THREE.Vector3();
    const mover = (x: number, y: number, z: number, speed: number) => {
      if (speed < 0.02) return;
      p.set(x, y, z);
      this.cams.forEach((cam, i) => {
        const dist = Math.max(0.5, p.distanceTo(cam.camera.position));
        const px = ((speed * open) / dist) * (cam.spec.region.w / (2 * cam.tan.tx));
        need[i] = Math.max(need[i], px / s.blurStep);
      });
    };
    for (const r of g.robots) {
      const t = r.body.translation(), v = r.body.linvel(), w = r.body.angvel();
      // Corner speed of the spinning chassis, and mechanisms that move faster than the frame, on top of the drive.
      mover(t.x, t.y, t.z, Math.hypot(v.x, v.y, v.z) * 1.2 + Math.hypot(w.x, w.y, w.z) * 0.5);
    }
    const pool = g.pool;
    for (let i = 0; i < pool.bodies.length; i++) {
      if (!pool.isDrawn(i)) continue;
      const b = pool.bodies[i];
      if (b.isSleeping()) continue;
      const t = b.translation(), v = b.linvel();
      mover(t.x, t.y, t.z, Math.hypot(v.x, v.y, v.z));
    }
    const counts = need.map((n) => Math.min(max, Math.ceil(n)));
    const count = Math.max(...counts);
    return { count, strides: counts.map((n) => Math.max(1, Math.floor(count / n))) };
  }

  private finish(): void {
    const s = this.settings;
    const painted = this.overlay.paint(this.overlayData(), s.overlay);
    void painted;
    this.pipeline.finishFrame(s, this.overlay.texture, this.time);
    this.frameIndex++;
  }

  overlayData(): OverlayData {
    const g = this.game;
    const teams = { blue: [0, 0, 0], red: [0, 0, 0] };
    for (const r of g.robots) teams[r.alliance][r.station - 1] = r.config.teamNumber;
    const c = (a: 'blue' | 'red', k: string) => g.score.counter(a, k);
    const counters = (a: 'blue' | 'red'): OverlayData['blue']['counters'] => {
      if (g.season.id === '2025-reefscape') {
        const coral = c(a, 'coralL1') + c(a, 'coralL2') + c(a, 'coralL3') + c(a, 'coralL4');
        return [{ kind: 'coral', value: String(coral) }, { kind: 'algae', value: String(c(a, 'processor') + c(a, 'net')) }];
      }
      return [];
    };
    const st = g.matchState;
    const first = g.clock.periods[0]?.duration ?? 15;
    const time = st === 'waiting' || st === 'countdown' || !g.clock.started ? formatBroadcastClock(first) : formatBroadcastClock(g.clock.finished ? 0 : g.clock.displayTime);
    const s = this.settings;
    return {
      matchName: s.matchName,
      eventName: s.eventName,
      time,
      blue: { score: g.score.total('blue'), teams: teams.blue, counters: counters('blue') },
      red: { score: g.score.total('red'), teams: teams.red, counters: counters('red') },
      seasonBrand: g.season.id === '2025-reefscape' ? 'FIRST DIVE' : g.season.id === '2026-rebuilt' ? 'FIRST AGE' : 'FIRST',
      gameName: g.season.name.toUpperCase(),
      allianceNames: /^(final|match \d+ \(r)/i.test(s.matchName) ? { blue: 'ALLIANCE 2', red: 'ALLIANCE 1' } : undefined,
      regions: this.cams.map((cam) => cam.spec.region),
    };
  }

  // ───────────── capture ─────────────

  /** Switch the match to a manual clock at virtual time `nowMs` (once; later calls change nothing). */
  beginCapture(nowMs: number): void {
    if (this.capturing) return;
    this.capturing = true;
    this.game.useManualClock(nowMs);
    this.captureClock = nowMs;
  }
  private capturing = false;
  private captureClock = 0;
  /** Capture frames advance the match and the cameras but draw nothing (`skipFrames`). */
  private dry = false;

  /**
   * Advance `n` output frames without drawing them, through exactly the clock steps `captureFrame` would take: the
   * match, the camera operators and the frame counter end where a capture of those frames would have left them. This
   * is what lets several pages render one match in parallel, each skipping to its own segment.
   */
  skipFrames(n: number): void {
    this.dry = true;
    for (let i = 0; i < n; i++) this.captureFrame();
    this.dry = false;
    if (n > 0 && this.vectorBlur) {
      // The next drawn frame blurs from where things stand now.
      this.syncBatches();
      this.pipeline.worldPosed = false;
      this.pipeline.collectMotion(this.motion);
      this.motion.capture();
    }
  }

  /** Capture with one render per frame and velocity blur (`settings.blur`), not shutter sub-frames. */
  private get vectorBlur(): boolean {
    return this.settings.blur === 'vector' && this.settings.shutter > 0;
  }

  /**
   * Advance one output frame: up to `blurSamples` sub-steps (as many as the motion needs, `blurPlan`) spread over the
   * shutter (centred on the end of the frame interval), each re-simulating to its instant and rendering every view. Returns the frame's labels.
   */
  captureFrame(): FrameRecord {
    const s = this.settings;
    const interval = 1000 / s.fps;
    if (this.vectorBlur) {
      this.capture = { k: 0, count: 1, strides: [], vector: true };
      this.captureClock += interval;
      this.game.stepTo(this.captureClock);
      this.capture = null;
      if (this.dry) {
        this.frameIndex++;
        return null as unknown as FrameRecord;
      }
      return this.record();
    }
    const { count: samples, strides } = this.blurPlan();
    const open = interval * s.shutter;
    const start = this.captureClock + interval - open;
    for (let k = 0; k < samples; k++) {
      this.capture = { k, count: samples, strides };
      const t = samples === 1 ? this.captureClock + interval : start + (open * (k + 0.5)) / samples;
      this.game.stepTo(t);
    }
    this.capture = null;
    this.captureClock += interval;
    if (this.dry) {
      this.frameIndex++;
      return null as unknown as FrameRecord;
    }
    return this.record();
  }

  /** Advance without rendering (skip pre-match idle). */
  skip(ms: number): void {
    const steps = Math.ceil(ms / 50);
    const hook = this.game.viewHook;
    this.game.viewHook = { frame: (dt) => { this.time += dt; } };
    for (let i = 0; i < steps; i++) {
      this.captureClock += ms / steps;
      this.game.stepTo(this.captureClock);
    }
    this.game.viewHook = hook;
  }

  record(): FrameRecord {
    const g = this.game;
    const robots = labelRobots(g.robots.map((r) => ({ id: r.id, team: r.config.teamNumber, alliance: r.alliance, station: r.station, visual: r.visual, field: r.pose })), this.cams, this.boxes);
    const o = this.overlayData();
    return {
      frame: this.frameIndex, t: +this.time.toFixed(4), state: g.matchState, clock: o.time, score: { blue: o.blue.score, red: o.red.score }, robots,
      tags: labelTags(g.builder.root, this.cams), cameras: labelCameras(this.cams),
    };
  }

  dispose(): void {
    this.game.viewHook = null;
    this.batcher.clear();
    this.motion.dispose();
    this.batcher.group.removeFromParent();
    this.pipeline.dispose();
    this.envRT?.dispose();
    this.overlay.texture.dispose();
    this.dressing?.removeFromParent();
    if (this.fieldCad) {
      this.fieldCad.removeFromParent();
      this.fieldCad.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    }
  }
}
