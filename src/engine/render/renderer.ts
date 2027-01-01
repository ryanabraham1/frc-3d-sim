import * as THREE from 'three';
import { LIGHTING, normalizeLighting, normalizeBrightness, type LightingPreset } from './lighting';
import { arenaEnvironment, disposeEnvironment } from './arenaEnvironment';
import { getRobotEnvironment, setRobotEnvironment } from '../robot/models';
import { disposeScene, releaseRenderer } from './disposeScene';
import { mergeStatic } from './mergeStatic';
import { fadedSamples } from './occlusionFader';
import { SceneBatcher } from './batch/sceneBatcher';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Dynamic resolution never renders below this many device pixels per CSS pixel. */
const DEFAULT_MIN_PIXEL_RATIO = 0.75;

export interface RendererOptions {
  shadows?: boolean;
  shadowMapSize?: number;
  lighting?: LightingPreset;
  brightness?: number;
  pixelRatioCap?: number;
  minPixelRatio?: number;
}

/** Awaited between slices of long work, so whoever is building can let the page breathe. */
export type Pace = () => Promise<void>;
/** While `prewarm` draws the scene in parts, the parts waiting their turn sit on this layer, which nothing shows. */
const WAITING_LAYER = 29;
/** Most a part may hold: meshes, and corners to upload. */
const PART_MESHES = 24, PART_CORNERS = 400_000;

/** Owns the Three.js renderer, scene, main camera, lights and a generic arena backdrop. */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly onResize = () => this.resize();
  /** Highest pixel ratio used (device ratio, capped); `adaptQuality` works between the floor and this. */
  private readonly maxPixelRatio: number;
  private readonly minPixelRatio: number;
  private pixelRatio: number;
  private slowWindows = 0;
  private fastWindows = 0;
  private environment: THREE.WebGLRenderTarget;

  constructor(
    public container: HTMLElement,
    fieldLength: number,
    fieldWidth: number,
    opts: RendererOptions = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // 1.5 looks the same as 2 on high-DPI screens with antialiasing, at ~56% of the pixels.
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, opts.pixelRatioCap ?? 1.5);
    this.minPixelRatio = Math.min(opts.minPixelRatio ?? DEFAULT_MIN_PIXEL_RATIO, this.maxPixelRatio);
    this.pixelRatio = this.maxPixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    const look = LIGHTING[normalizeLighting(opts.lighting)];
    this.renderer.toneMappingExposure = look.exposure * normalizeBrightness(opts.brightness);
    this.renderer.shadowMap.enabled = opts.shadows ?? true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onRestored);
    this.environment = this.makeEnvironment();
    // Overhead event lights to reflect: metal and polycarbonate read as aluminum / smoked plastic instead of flat gray.
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = look.reflections;

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 200);
    this.camera.position.set(0, 10, 12);

    // Event venue: the field is lit, the arena around it is dark (like a real FRC event under the house lights).
    this.scene.background = new THREE.Color(look.background);
    this.scene.fog = new THREE.Fog(look.background, 28, 70);

    const hemi = new THREE.HemisphereLight(look.sky, look.ground, look.ambient);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(look.key, look.keyPower);
    sun.position.set(look.keyPosition[0], look.keyPosition[1], look.keyPosition[2]);
    sun.castShadow = opts.shadows ?? true;
    sun.shadow.mapSize.set(opts.shadowMapSize ?? 1024, opts.shadowMapSize ?? 1024);
    sun.shadow.normalBias = 0.012;
    sun.shadow.radius = 1.6;
    const half = Math.max(fieldLength, fieldWidth) / 2 + 1;
    sun.shadow.camera.left = -half;
    sun.shadow.camera.right = half;
    sun.shadow.camera.top = half;
    sun.shadow.camera.bottom = -half;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 50;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(look.fill, look.fillPower);
    fill.position.set(8, 10, -6);
    this.scene.add(fill);

    this.addArenaBackdrop(fieldLength, fieldWidth);

    window.addEventListener('resize', this.onResize);
    this.resize();
  }

  /**
   * Studio reflections for team robot models only (the field keeps its plain lighting): metal and polycarbonate read as
   * aluminum / smoked plastic instead of flat gray.
   */
  private makeEnvironment(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = arenaEnvironment();
    const environment = pmrem.fromScene(room, 0.02);
    setRobotEnvironment(environment.texture);
    disposeEnvironment(room);
    pmrem.dispose();
    return environment;
  }

  /** A lost GL context took what exists only on the GPU with it: the reflections and the merged vertices. */
  private onRestored = (): void => {
    const old = this.environment.texture;
    this.environment = this.makeEnvironment();
    this.scene.environment = this.environment.texture;
    this.scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) if ((m as THREE.MeshStandardMaterial).envMap === old) (m as THREE.MeshStandardMaterial).envMap = this.environment.texture;
    });
    this.rebatch();
  };

  /**
   * Event venue around the field (visual only, no colliders): dark arena floor, tiered stands with a seated crowd
   * along both sides, pipe-and-drape behind the driver stations and lighting trusses overhead.
   */
  private addArenaBackdrop(L: number, W: number): void {
    const venue = new THREE.Group();
    venue.name = 'venue';
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(L + 40, W + 40),
      new THREE.MeshStandardMaterial({ color: 0x24262c, roughness: 0.92 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    floor.receiveShadow = true;
    venue.add(floor);

    // Stands: risers with rows of empty seats and a front rail (seats are one instanced mesh).
    const TIERS = 9;
    const RISE = 0.42;
    const DEPTH = 0.85;
    const standLen = L + 8;
    const riserMat = new THREE.MeshStandardMaterial({ color: 0x30333c, roughness: 0.85 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x4a4f5c, roughness: 0.6, metalness: 0.4 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x8b919d, roughness: 0.35, metalness: 0.8 });
    const seatW = 0.55;
    const perRow = Math.floor(standLen / seatW);
    // Seat: pan + back in one L-shaped geometry.
    const seatGeo = mergeSeat();
    const seats = new THREE.InstancedMesh(seatGeo, new THREE.MeshStandardMaterial({ color: 0x23334f, roughness: 0.7 }), 2 * TIERS * perRow);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    let n = 0;
    for (const side of [-1, 1]) {
      const z0 = side * (W / 2 + 3.2);
      const face = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), side > 0 ? 0 : Math.PI);
      for (let tier = 0; tier < TIERS; tier++) {
        const y = RISE * (tier + 1);
        const z = z0 + side * tier * DEPTH;
        const step = new THREE.Mesh(new THREE.BoxGeometry(standLen, y, DEPTH), riserMat);
        step.position.set(0, y / 2, z + side * DEPTH / 2);
        step.receiveShadow = true;
        venue.add(step);
        const nose = new THREE.Mesh(new THREE.BoxGeometry(standLen, 0.04, 0.06), edgeMat);
        nose.position.set(0, y, z);
        venue.add(nose);
        for (let k = 0; k < perRow; k++) {
          if (k % 12 === 6) continue; // aisle
          const x = -standLen / 2 + seatW * (k + 0.5);
          q.copy(face);
          m.compose(new THREE.Vector3(x, y, z + side * DEPTH * 0.55), q, one);
          seats.setMatrixAt(n++, m);
        }
      }
      // Front rail along the lowest tier.
      for (const h of [0.5, 1.0]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, standLen, 8), railMat);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(0, h, z0 - side * 0.15);
        venue.add(rail);
      }
      for (let x = -standLen / 2; x <= standLen / 2 + 0.01; x += 2) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 8), railMat);
        post.position.set(x, 0.5, z0 - side * 0.15);
        venue.add(post);
      }
      // Back wall behind the top row.
      const back = new THREE.Mesh(new THREE.BoxGeometry(standLen, 7, 0.3), new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.95 }));
      back.position.set(0, 3.5, z0 + side * (TIERS * DEPTH + 0.15));
      venue.add(back);
    }
    seats.count = n;
    seats.instanceMatrix.needsUpdate = true;
    venue.add(seats);

    // Pipe-and-drape behind both driver stations.
    const drapeMat = new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 1 });
    for (const end of [-1, 1]) {
      const drape = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, W + 6), drapeMat);
      drape.position.set(end * (L / 2 + 5), 1.6, 0);
      venue.add(drape);
    }

    // Lighting trusses over the field: box truss with bright fixtures (emissive only; the scene lights do the work).
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x3a3e47, roughness: 0.5, metalness: 0.7 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 2.2 });
    const lampGeo = new THREE.BoxGeometry(0.5, 0.08, 0.5);
    const trussY = 10.5;
    for (const zt of [-W / 2 - 1, W / 2 + 1]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(L + 6, 0.35, 0.35), trussMat);
      beam.position.set(0, trussY, zt);
      venue.add(beam);
      const lamps = new THREE.InstancedMesh(lampGeo, lampMat, 7);
      for (let i = 0; i < 7; i++) {
        m.makeTranslation(-L / 2 + (L * (i + 0.5)) / 7, trussY - 0.25, zt);
        lamps.setMatrixAt(i, m);
      }
      venue.add(lamps);
    }
    for (const xt of [-L / 2 - 2, L / 2 + 2]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, W + 2.4), trussMat);
      cross.position.set(xt, trussY, 0);
      venue.add(cross);
    }
    venue.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = false;
    });
    // Nothing in the venue moves: bake it into one mesh per material.
    mergeStatic(venue);
    this.scene.add(venue);
  }

  /** Move the picture into another element. */
  attach(container: HTMLElement): void {
    this.container = container;
    container.appendChild(this.renderer.domElement);
    this.resize();
  }

  resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Dynamic resolution: call with the measured frame rate every ~0.5 s. Sustained low fps lowers the
   * render resolution a step; sustained high fps raises it back (never above the starting ratio).
   */
  adaptQuality(fps: number): void {
    if (fps < 45) {
      this.fastWindows = 0;
      if (++this.slowWindows >= 2 && this.pixelRatio > this.minPixelRatio) {
        this.slowWindows = 0;
        this.setPixelRatio(Math.max(this.minPixelRatio, this.pixelRatio - 0.25));
      }
    } else if (fps > 57) {
      this.slowWindows = 0;
      if (++this.fastWindows >= 10 && this.pixelRatio < this.maxPixelRatio) {
        this.fastWindows = 0;
        this.setPixelRatio(Math.min(this.maxPixelRatio, this.pixelRatio + 0.25));
      }
    } else {
      this.slowWindows = 0;
      this.fastWindows = 0;
    }
  }

  /** Drop shadows for good (sustained low frame rate): the shadow pass redraws every caster. */
  disableShadows(): void {
    if (!this.renderer.shadowMap.enabled) return;
    this.renderer.shadowMap.enabled = false;
    this.scene.traverse((o) => {
      const light = o as THREE.DirectionalLight;
      if (light.isDirectionalLight) light.castShadow = false;
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.needsUpdate = true;
    });
  }

  get shadowsOn(): boolean {
    return this.renderer.shadowMap.enabled;
  }

  /** True once dynamic resolution has hit its floor. */
  get atMinPixelRatio(): boolean {
    return this.pixelRatio <= this.minPixelRatio;
  }

  get currentPixelRatio(): number {
    return this.pixelRatio;
  }

  private setPixelRatio(r: number): void {
    this.pixelRatio = r;
    this.renderer.setPixelRatio(r);
    this.resize();
  }

  render(): void {
    // Shadows refresh every other frame (~30 Hz at the 60 fps cap): the shadow pass redraws every caster, and a
    // robot moves ~1 cm between refreshes.
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = (this.frame++ & 1) === 0;
    if (this.batcher) this.syncBatches(this.batcher);
    this.renderer.render(this.scene, this.camera);
  }
  private frame = 0;

  /** Draws the robots and field in a few calls, with levels of detail (see batch/). */
  private batcher: SceneBatcher | null = null;
  private rebatch = (): void => {};
  private readonly bufferSize = new THREE.Vector2();

  /** Batch this field and these robots. Call once they are built, before `prewarm`. */
  batch(field: THREE.Object3D, robots: readonly THREE.Object3D[]): void {
    for (const slice of this.batchSlices(field, robots)) void slice;
  }

  /** `batch`, in slices. */
  *batchSlices(field: THREE.Object3D, robots: readonly THREE.Object3D[]): Generator<void, void> {
    this.batcher?.dispose();
    // By default three draws a see-through double-sided material in two passes and marks it changed twice every frame,
    // looking its program up again each time. The field and robots have over a hundred, all thin panels.
    this.scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
    });
    this.batcher = new SceneBatcher(this.scene);
    yield* this.batcher.build(field, robots);
    this.rebatch = () => this.batch(field, robots);
  }

  get batches(): SceneBatcher | null { return this.batcher; }

  private syncBatches(batcher: SceneBatcher): void {
    // The batches need this frame's world matrices; the renderer must not work them all out a second time.
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    batcher.sync(this.camera, this.renderer.getDrawingBufferSize(this.bufferSize).y);
  }

  /**
   * Compile every shader the match will use, then draw one frame, all behind the loading screen. WebGL otherwise
   * compiles each one the first time it's drawn: a 300-500 ms freeze on the first frame and 50-100 ms hitches later (on a
   * host, those also held up every guest's snapshots). Waits for the driver (parallel compile) at most `timeoutMs`.
   * `fading`: what may turn see-through during the match (see OcclusionFader). With `pace` the first frame is drawn in
   * parts. Calling it again only costs what is new since.
   */
  async prewarm(fading?: THREE.Object3D, pace?: Pace, timeoutMs = 4000): Promise<void> {
    // Game pieces are instanced on the field but drawn one by one while they move through a robot: a separate shader.
    const singles = new THREE.Group();
    const seen = new Set<THREE.Material>();
    this.scene.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isInstancedMesh || Array.isArray(m.material) || seen.has(m.material)) return;
      seen.add(m.material);
      const single = new THREE.Mesh(m.geometry, m.material);
      single.castShadow = m.castShadow;
      single.receiveShadow = m.receiveShadow;
      single.scale.setScalar(1e-6);
      singles.add(single);
    });
    if (fading && !this.fadedKinds.length) this.fadedKinds = fadedSamples(fading);
    if (this.fadedKinds.length) singles.add(...this.fadedKinds);
    this.scene.add(singles);
    this.scene.updateMatrixWorld();
    if (this.batcher) this.syncBatches(this.batcher);
    const done = this.renderer.compileAsync(this.scene, this.camera).then(() => undefined, () => undefined);
    await Promise.race([done, new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);
    if (this.disposed) return;
    // compileAsync doesn't upload geometry and textures or prepare the shadow pass: draw everything once, in view or not.
    const culled: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    if (pace) await this.drawInParts(pace);
    else this.render();
    for (const o of culled) o.frustumCulled = true;
    // The first use of a shader reads its variables back from the driver, which waits for it.
    for (const p of this.renderer.info.programs ?? []) p.getUniforms();
    this.scene.remove(singles);
  }

  /** Draw (and so upload) everything once, a few meshes at a time. */
  private async drawInParts(pace: Pace): Promise<void> {
    const parts: { o: THREE.Object3D; mask: number }[][] = [[]];
    let corners = 0;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.geometry || !o.layers.test(this.camera.layers)) return;
      const n = m.geometry.getAttribute('position')?.count ?? 0, last = parts[parts.length - 1];
      if (last.length >= PART_MESHES || (last.length && corners + n > PART_CORNERS)) { parts.push([]); corners = 0; }
      corners += n;
      parts[parts.length - 1].push({ o, mask: o.layers.mask });
    });
    const all = parts.flat();
    for (const { o } of all) o.layers.set(WAITING_LAYER);
    try {
      for (const part of parts) {
        for (const { o, mask } of part) o.layers.mask = mask;
        if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
        this.renderer.render(this.scene, this.camera);
        for (const { o } of part) o.layers.set(WAITING_LAYER);
        await pace();
      }
    } finally {
      for (const { o, mask } of all) o.layers.mask = mask;
    }
  }

  /** Kept so their shaders are: one nothing uses any more is thrown away. */
  private fadedKinds: THREE.Mesh[] = [];
  private disposed = false;

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('resize', this.onResize);
    this.batcher?.dispose();
    this.batcher = null;
    this.rebatch = () => {};
    for (const m of this.fadedKinds) (m.material as THREE.Material).dispose();
    this.fadedKinds = [];
    disposeScene(this.scene);
    if (getRobotEnvironment() === this.environment.texture) setRobotEnvironment(null);
    this.environment.dispose();
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onRestored);
    releaseRenderer(this.renderer);
    this.renderer.domElement.remove();
  }
}

/** Stadium seat facing -z (pan + back), origin on the riser surface. */
function mergeSeat(): THREE.BufferGeometry {
  const pan = new THREE.BoxGeometry(0.44, 0.06, 0.38).translate(0, 0.32, 0);
  const back = new THREE.BoxGeometry(0.44, 0.38, 0.05).translate(0, 0.5, 0.19);
  const post = new THREE.BoxGeometry(0.06, 0.3, 0.06).translate(0, 0.15, 0.05);
  return mergeGeometries([pan, back, post])!;
}
