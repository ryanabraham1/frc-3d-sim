import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BroadcastCamera } from './cameras';
import { sourceSize } from './lens';
import type { BroadcastSettings } from './settings';
import { whiteBalanceGains } from './settings';
import * as S from './shaders';

/**
 * Renders the program feed: for every view, the scene (accumulated over shutter sub-frames for real motion blur),
 * ambient occlusion and lens bloom in linear light, then the camera ISP and detail circuit into the view's region of
 * the frame; then the stream graphics; then (optionally) the codec emulation; then to the canvas.
 */

interface ViewTargets {
  cam: BroadcastCamera;
  src: { w: number; h: number };
  scene: THREE.WebGLRenderTarget;
  accum: THREE.WebGLRenderTarget;
  ao: THREE.WebGLRenderTarget;
  aoPass: GTAOPass;
  bloom: UnrealBloomPass;
  isp: THREE.WebGLRenderTarget;
  /** The frame's static layer (colour + depth), the start of every sub-frame (`layered`). Made on first use. */
  base: THREE.WebGLRenderTarget | null;
}

/** Linear exposure that puts the field's mid grey where broadcast engineers put it, before the user's ± stops. */
const BASE_EXPOSURE = 1.4;

export class BroadcastPipeline {
  private views: ViewTargets[] = [];
  private frameRT: THREE.WebGLRenderTarget;
  private readonly quad: THREE.Mesh;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mats: Record<string, THREE.ShaderMaterial> = {};
  private codec: { dctA: THREE.WebGLRenderTarget; dctB: THREE.WebGLRenderTarget; dec: THREE.WebGLRenderTarget; out: THREE.WebGLRenderTarget; prev: THREE.WebGLRenderTarget; motion: THREE.WebGLRenderTarget } | null = null;
  private readonly white: THREE.DataTexture;
  private frameNo = 0;
  /** Transparent meshes hidden from the AO normal pass (they would occlude like solids). */
  private transparents: THREE.Object3D[] = [];
  /** Sub-frames each view accumulated for the frame being built. */
  private viewCounts: number[] = [];
  /** Fraction of the scene render resolution (live preview can drop it). */
  sourceScale = 1;
  /**
   * Scene roots that hold still while the shutter is open (venue, field). With several sub-frames, their opaque
   * meshes are drawn once per output frame and every sub-frame starts from that image and depth, drawing only what
   * moves (and the clear parts in front of it). Empty: every sub-frame draws everything.
   */
  staticRoots: THREE.Object3D[] = [];
  /** Set when the caller has just updated the scene's world matrices for the coming sub-frame. */
  worldPosed = false;
  private readonly split = { opaque: [] as THREE.Object3D[], clear: [] as THREE.Object3D[], moving: [] as THREE.Object3D[] };
  private readonly primeRT: THREE.WebGLRenderTarget;
  /** Full-screen mesh that writes the static layer's colour and depth at the start of a moving-layer render. */
  private readonly seed: THREE.Mesh;
  private readonly primeCam = new THREE.PerspectiveCamera(1, 1, 0.01, 0.02);

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private width: number,
    private height: number,
  ) {
    this.frameRT = this.target(width, height, THREE.UnsignedByteType);
    this.primeRT = this.target(4, 4, THREE.UnsignedByteType, 0, true);
    this.primeCam.position.set(0, -500, 0);
    this.primeCam.lookAt(0, -600, 0);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    this.white.needsUpdate = true;
    const mk = (name: string, frag: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) => {
      this.mats[name] = new THREE.ShaderMaterial({ vertexShader: S.FULLSCREEN_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, blending });
    };
    mk('accum', S.ACCUM_FRAG, { tSrc: { value: null }, uWeight: { value: 1 } });
    this.mats.accum.blending = THREE.CustomBlending;
    this.mats.accum.blendSrc = THREE.OneFactor;
    this.mats.accum.blendDst = THREE.OneFactor;
    mk('copy', S.COPY_FRAG, { tSrc: { value: null } });
    mk('restore', S.RESTORE_FRAG, { tSrc: { value: null }, tDepth: { value: null } });
    this.mats.restore.depthTest = true;
    this.mats.restore.depthFunc = THREE.AlwaysDepth;
    this.mats.restore.depthWrite = true;
    this.seed = new THREE.Mesh(this.quad.geometry, this.mats.restore);
    this.seed.name = 'broadcast-static-seed';
    this.seed.frustumCulled = false;
    this.seed.renderOrder = -1e9;
    this.seed.visible = false;
    scene.add(this.seed);
    mk('isp', S.ISP_FRAG, {
      tScene: { value: null }, tAO: { value: null }, uAOStrength: { value: 1 }, uCrop: { value: new THREE.Vector4() }, uTan: { value: new THREE.Vector2() },
      uK: { value: new THREE.Vector2() }, uAspect: { value: 16 / 9 }, uRect: { value: new THREE.Vector4() }, uCA: { value: 0 }, uVignette: { value: 1 },
      uExposure: { value: 1 }, uWB: { value: new THREE.Vector3(1, 1, 1) }, uNoise: { value: 1 }, uSeed: { value: 0 }, uKnee: { value: 0.86 },
      uPedestal: { value: 0.012 }, uSaturation: { value: 0.96 }, uContrast: { value: 1.0 }, uGlare: { value: 0 }, uGlareTint: { value: new THREE.Vector3(1, 1, 1) },
      uRes: { value: new THREE.Vector2(1, 1) },
    });
    mk('detail', S.DETAIL_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uAmount: { value: 1 }, uSoft: { value: 0 } });
    mk('overlay', S.OVERLAY_FRAG, { tSrc: { value: null } });
    this.mats.overlay.blending = THREE.CustomBlending;
    this.mats.overlay.blendSrc = THREE.OneFactor;
    this.mats.overlay.blendDst = THREE.OneMinusSrcAlphaFactor;
    const size = { value: new THREE.Vector2(width, height) };
    mk('motion', S.MOTION_FRAG, { tCur: { value: null }, tPrev: { value: null }, uSize: size });
    mk('dctRow', S.DCT_ROW_FRAG, { tSrc: { value: null }, uSize: size });
    mk('dctCol', S.DCT_COL_QUANT_FRAG, { tSrc: { value: null }, tMotion: { value: null }, uSize: size, uQ: { value: S.QUANT_TABLE.slice() }, uQScale: { value: 0.5 }, uMotionGain: { value: 1.5 } });
    mk('idctCol', S.IDCT_COL_FRAG, { tSrc: { value: null }, uSize: size });
    mk('idctRow', S.IDCT_ROW_FRAG, { tSrc: { value: null }, tPrev: { value: null }, tMotion: { value: null }, uSize: size, uSkip: { value: 0.0015 } });
    mk('deblock', S.DEBLOCK_FRAG, { tSrc: { value: null }, uSize: size, uStrength: { value: 0.6 } });
  }

  private target(w: number, h: number, type: THREE.TextureDataType, samples = 0, depth = false, filter: THREE.MagnificationTextureFilter = THREE.LinearFilter): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, { type, samples, depthBuffer: depth, magFilter: filter, minFilter: filter as THREE.MinificationTextureFilter, generateMipmaps: false, colorSpace: THREE.NoColorSpace });
  }

  /** (Re)build per-view targets for these cameras. */
  setViews(cams: BroadcastCamera[], width: number, height: number): void {
    for (const v of this.views) this.disposeView(v);
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.frameRT.dispose();
      this.frameRT = this.target(width, height, THREE.UnsignedByteType);
      (this.mats.motion.uniforms.uSize.value as THREE.Vector2).set(width, height);
      this.disposeCodec();
    }
    this.views = cams.map((cam) => {
      const r = cam.spec.region;
      const src = sourceSize(cam.lens, cam.rect, r.w, r.h, this.sourceScale);
      const scene = this.target(src.w, src.h, THREE.HalfFloatType, 4, true);
      const accum = this.target(src.w, src.h, THREE.HalfFloatType);
      const aoW = Math.max(16, Math.round(src.w / 2)), aoH = Math.max(16, Math.round(src.h / 2));
      const ao = this.target(aoW, aoH, THREE.UnsignedByteType);
      const aoPass = new GTAOPass(this.scene, cam.camera, aoW, aoH);
      aoPass.output = GTAOPass.OUTPUT.Denoise;
      aoPass.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
      aoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      const bloom = new UnrealBloomPass(new THREE.Vector2(Math.round(src.w / 2), Math.round(src.h / 2)), 0.3, 0.55, 1);
      const isp = this.target(r.w, r.h, THREE.UnsignedByteType);
      return { cam, src, scene, accum, ao, aoPass, bloom, isp, base: null };
    });
  }

  /** Visible transparent meshes, found per frame: assets can arrive after setup (field CAD) and views hide things. */
  private visibleTransparents(): THREE.Object3D[] {
    const out = this.transparents;
    out.length = 0;
    const walk = (o: THREE.Object3D) => {
      if (!o.visible) return;
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      // Floor tape is a film on the carpet: as geometry it would draw dark AO specks along every line.
      if ((o as THREE.Mesh).isMesh && m && !Array.isArray(m) && (m.transparent || o.userData.fieldTape)) out.push(o);
      for (const c of o.children) walk(c);
    };
    walk(this.scene);
    return out;
  }

  private disposeView(v: ViewTargets): void {
    v.scene.dispose();
    v.accum.dispose();
    v.ao.dispose();
    v.isp.dispose();
    v.aoPass.dispose();
    v.bloom.dispose();
    v.base?.depthTexture?.dispose();
    v.base?.dispose();
    v.base = null;
  }

  /** Sort what is visible into the static opaque layer, the clear static parts and the moving roots. */
  private classify(): void {
    const { opaque, clear, moving } = this.split;
    opaque.length = clear.length = moving.length = 0;
    const walk = (o: THREE.Object3D) => {
      if (!o.visible) return;
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (mat && ((o as THREE.Mesh).isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite)) {
        const solid = (m: THREE.Material) => !m.transparent && m.depthWrite && m.depthTest && m.visible;
        ((Array.isArray(mat) ? mat.every(solid) : solid(mat)) ? opaque : clear).push(o);
      }
      for (const c of o.children) walk(c);
    };
    for (const c of this.scene.children) {
      if (this.staticRoots.includes(c)) walk(c);
      else if (c.visible && !(c as THREE.Light).isLight) moving.push(c);
    }
  }

  /** Render with some objects hidden, restoring them after. */
  private renderWithout(hidden: THREE.Object3D[], cam: THREE.Camera): void {
    for (const o of hidden) o.visible = false;
    this.renderer.render(this.scene, cam);
    for (const o of hidden) o.visible = true;
  }

  private disposeCodec(): void {
    if (!this.codec) return;
    for (const t of Object.values(this.codec)) t.dispose();
    this.codec = null;
  }

  private draw(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null, clear = false): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    if (clear) this.renderer.clear(true, false, false);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  /**
   * Render shutter sub-frame `k` of `count` for every view (scene state must be posed for that instant). `strides`
   * thins the sub-frames per view: view i renders every `strides[i]`-th one (a view whose image barely moves needs
   * fewer). Shadow maps are drawn for the first sub-frame only: a shadow's own motion blur is below what the lens,
   * sensor and codec leave of it.
   */
  renderSubframe(k: number, count: number, strides?: number[]): void {
    const r = this.renderer;
    const prevAuto = r.autoClear;
    r.autoClear = true;
    // One world-matrix pass for the sub-frame, not one per view and shadow map.
    if (!this.worldPosed) this.scene.updateMatrixWorld();
    this.worldPosed = false;
    const autoMatrices = this.scene.matrixWorldAutoUpdate;
    this.scene.matrixWorldAutoUpdate = false;
    const layered = count > 1 && this.staticRoots.length > 0;
    if (k === 0) {
      this.viewCounts.length = 0;
      if (r.shadowMap.enabled) {
        r.shadowMap.needsUpdate = true;
        // Layered views draw partial scenes: give the shadow maps the whole scene first (this camera sees nothing).
        if (layered) {
          r.setRenderTarget(this.primeRT);
          r.render(this.scene, this.primeCam);
        }
      }
      if (layered) this.classify();
    }
    this.views.forEach((v, i) => {
      const stride = Math.max(1, Math.min(count, strides?.[i] ?? 1));
      const n = Math.ceil(count / stride);
      this.viewCounts[i] = n;
      if (k % stride !== 0) return;
      r.setRenderTarget(v.scene);
      if (layered && n > 1) {
        if (k === 0) {
          // The static opaque layer: colour and depth, resolved to textures.
          if (!v.base) {
            v.base = this.target(v.src.w, v.src.h, THREE.HalfFloatType, 4, true, THREE.NearestFilter);
            v.base.depthTexture = new THREE.DepthTexture(v.src.w, v.src.h, THREE.UnsignedIntType);
          }
          r.setRenderTarget(v.base);
          this.renderWithout([...this.split.moving, ...this.split.clear], v.cam.camera);
        }
        // Seed the sub-frame with it, in the same render as the moving parts (a full-screen mesh drawn first; after a
        // separate pass three.js would resolve and discard the multisampled buffer). WebGL cannot copy between
        // multisampled buffers, so the static layer's edges arrive resolved: a robot passing behind a static edge
        // meets it at pixel, not sample, precision.
        const seed = this.mats.restore;
        seed.uniforms.tSrc.value = v.base!.texture;
        seed.uniforms.tDepth.value = v.base!.depthTexture;
        r.setRenderTarget(v.scene);
        this.seed.visible = true;
        this.renderWithout(this.split.opaque, v.cam.camera);
        this.seed.visible = false;
      } else r.render(this.scene, v.cam.camera);
      if (n > 1) {
        const m = this.mats.accum;
        m.uniforms.tSrc.value = v.scene.texture;
        m.uniforms.uWeight.value = 1 / n;
        r.autoClear = false;
        r.setRenderTarget(v.accum);
        if (k === 0) {
          r.setClearColor(0x000000, 0);
          r.clear(true, false, false);
        }
        this.draw(m, v.accum);
        r.autoClear = true;
      }
    });
    this.scene.matrixWorldAutoUpdate = autoMatrices;
    r.autoClear = prevAuto;
  }

  /** Finish the frame: AO, bloom, ISP and detail per view, graphics, codec, present. */
  finishFrame(s: BroadcastSettings, overlay: THREE.Texture | null, t: number): void {
    const r = this.renderer;
    const prevAuto = r.autoClear;
    r.autoClear = false;
    this.frameNo++;
    const exposure = BASE_EXPOSURE * Math.pow(2, s.exposure);
    // The AO passes draw the scene as the last sub-frame posed it.
    const autoMatrices = this.scene.matrixWorldAutoUpdate;
    this.scene.matrixWorldAutoUpdate = false;
    const wb = whiteBalanceGains(s.lightTemp, s.whiteBalance, s.tint);
    for (const [i, v] of this.views.entries()) {
      const hdr = (this.viewCounts[i] ?? 1) > 1 ? v.accum : v.scene;
      // Ambient occlusion (normal pass without the polycarbonate).
      let aoTex: THREE.Texture = this.white;
      if (s.ao) {
        // Only meshes that were visible are hidden and restored, so hidden ones (labels, replaced field parts) stay hidden.
        const glass = this.visibleTransparents();
        for (const o of glass) o.visible = false;
        r.autoClear = true;
        v.aoPass.render(r, v.ao, hdr, 0, false);
        r.autoClear = false;
        for (const o of glass) o.visible = true;
        aoTex = v.ao.texture;
      }
      // Lens bloom / veiling glare on the bright fixtures and LEDs, in scene light (threshold in display terms).
      if (s.bloom > 0) {
        v.bloom.threshold = 0.92 / exposure;
        v.bloom.strength = 0.22 * s.bloom;
        v.bloom.radius = 0.6;
        r.autoClear = true;
        v.bloom.render(r, null as unknown as THREE.WebGLRenderTarget, hdr, 0, false);
        r.autoClear = false;
      }
      // Camera head.
      const m = this.mats.isp;
      const u = m.uniforms;
      const lens = v.cam.lens;
      const tan = v.cam.tan;
      const z = v.cam.zoom;
      u.tScene.value = hdr.texture;
      u.tAO.value = aoTex;
      u.uAOStrength.value = s.ao ? 0.7 : 0;
      (u.uCrop.value as THREE.Vector4).set(lens.crop.x0, lens.crop.x1, lens.crop.y0, lens.crop.y1);
      (u.uTan.value as THREE.Vector2).set(tan.tx, tan.ty);
      (u.uK.value as THREE.Vector2).set(lens.k1, lens.k2);
      u.uAspect.value = lens.sensorAspect;
      const rect = v.cam.rect;
      (u.uRect.value as THREE.Vector4).set(rect.left / z, rect.right / z, rect.bottom / z, rect.top / z);
      u.uCA.value = 0.0035 * s.aberration;
      u.uVignette.value = s.vignette;
      u.uExposure.value = exposure;
      (u.uWB.value as THREE.Vector3).set(wb[0], wb[1], wb[2]);
      // The main camera is a broadcast camera on a clean lens. The small windows are fixed wide cameras on the field
      // (small sensor, more gain, a dome or polycarbonate in front): more stray light, less colour, softer, noisier.
      const small = v.cam.spec.id === 'blue' || v.cam.spec.id === 'red';
      u.uGlare.value = s.glare * (small ? 0.016 : 0.004);
      (u.uGlareTint.value as THREE.Vector3).set(wb[0], wb[1], wb[2]);
      u.uSaturation.value = small ? 0.84 : 0.96;
      u.uNoise.value = s.noise * (small ? 1.5 : 1);
      u.uSeed.value = (this.frameNo * 7.123) % 1000;
      (u.uRes.value as THREE.Vector2).set(v.cam.spec.region.w, v.cam.spec.region.h);
      this.draw(m, v.isp);
      // Detail circuit into the program frame region.
      const d = this.mats.detail;
      d.uniforms.tSrc.value = v.isp.texture;
      (d.uniforms.uTexel.value as THREE.Vector2).set(1 / v.cam.spec.region.w, 1 / v.cam.spec.region.h);
      d.uniforms.uAmount.value = s.sharpen;
      d.uniforms.uSoft.value = s.softness * (small ? 1.05 : 0.75);
      const reg = v.cam.spec.region;
      this.frameRT.viewport.set(reg.x, this.height - reg.y - reg.h, reg.w, reg.h);
      this.frameRT.scissor.copy(this.frameRT.viewport);
      this.frameRT.scissorTest = true;
      this.draw(d, this.frameRT);
      this.frameRT.scissorTest = false;
      this.frameRT.viewport.set(0, 0, this.width, this.height);
    }
    this.scene.matrixWorldAutoUpdate = autoMatrices;
    if (overlay) {
      this.mats.overlay.uniforms.tSrc.value = overlay;
      this.draw(this.mats.overlay, this.frameRT);
    }
    let out = this.frameRT;
    if (s.codec > 0) out = this.encode(s);
    // Present.
    this.mats.copy.uniforms.tSrc.value = out.texture;
    r.setRenderTarget(null);
    r.setViewport(0, 0, this.width / r.getPixelRatio(), this.height / r.getPixelRatio());
    this.draw(this.mats.copy, null);
    r.autoClear = prevAuto;
    void t;
  }

  private encode(s: BroadcastSettings): THREE.WebGLRenderTarget {
    const { width: w, height: h } = this;
    if (!this.codec) {
      const f = () => this.target(w, h, THREE.HalfFloatType, 0, false, THREE.NearestFilter);
      this.codec = { dctA: f(), dctB: f(), dec: this.target(w, h, THREE.UnsignedByteType), out: this.target(w, h, THREE.UnsignedByteType), prev: this.target(w, h, THREE.UnsignedByteType), motion: this.target(Math.ceil(w / 8), Math.ceil(h / 8), THREE.HalfFloatType, 0, false, THREE.NearestFilter) };
      this.mats.copy.uniforms.tSrc.value = this.frameRT.texture;
      this.draw(this.mats.copy, this.codec.prev);
    }
    const c = this.codec;
    const m = this.mats;
    m.motion.uniforms.tCur.value = this.frameRT.texture;
    m.motion.uniforms.tPrev.value = c.prev.texture;
    this.draw(m.motion, c.motion);
    m.dctRow.uniforms.tSrc.value = this.frameRT.texture;
    this.draw(m.dctRow, c.dctA);
    m.dctCol.uniforms.tSrc.value = c.dctA.texture;
    m.dctCol.uniforms.tMotion.value = c.motion.texture;
    // codec 1 ≈ 1080p at ~4.5 Mbps (fine detail softened, moving blocks smear); 2 ≈ a starved 720p stream.
    m.dctCol.uniforms.uQScale.value = 0.22 + 0.55 * (s.codec - 1) + 0.12 * Math.min(1, s.codec);
    m.dctCol.uniforms.uMotionGain.value = 1.4 + s.codec;
    this.draw(m.dctCol, c.dctB);
    m.idctCol.uniforms.tSrc.value = c.dctB.texture;
    this.draw(m.idctCol, c.dctA);
    m.idctRow.uniforms.tSrc.value = c.dctA.texture;
    m.idctRow.uniforms.tPrev.value = c.prev.texture;
    m.idctRow.uniforms.tMotion.value = c.motion.texture;
    m.idctRow.uniforms.uSkip.value = 0.0012 * s.codec;
    this.draw(m.idctRow, c.dec);
    m.deblock.uniforms.tSrc.value = c.dec.texture;
    m.deblock.uniforms.uStrength.value = 0.7;
    this.draw(m.deblock, c.out);
    // Keep the decoded frame as the reference for the next one.
    const prev = c.prev;
    c.prev = c.out;
    c.out = prev;
    return c.prev;
  }

  dispose(): void {
    for (const v of this.views) this.disposeView(v);
    this.views = [];
    this.disposeCodec();
    this.frameRT.dispose();
    this.primeRT.dispose();
    this.seed.removeFromParent();
    for (const m of Object.values(this.mats)) m.dispose();
    this.white.dispose();
  }
}
