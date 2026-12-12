import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

/**
 * Draw-call batching for the broadcast view. Robot models are hundreds of small meshes with a material each, and the
 * program feed draws every one of them once per view and per shadow map for every shutter sub-frame: that JavaScript
 * and state-change cost, not the GPU, set the capture speed. Plain untextured parts are drawn here through a few
 * `BatchedMesh`es instead (one per surface finish, colour per part), which follow the source meshes' world matrices,
 * visibility and colour every sub-frame. The source meshes stay in the scene graph untouched (labels, game code and
 * animation still address them); they are only moved to a layer no camera renders.
 *
 * The batched copy of a dense mesh is also simplified to what a stream camera can resolve (`SIMPLIFY_ERROR`): team CAD
 * models carry over a million triangles of bolt heads and fillets, drawn five times per sub-frame.
 *
 * Anything a batch cannot reproduce stays as it was: textured, transparent, shader-patched, skinned, instanced or
 * mirrored meshes. A part whose material or geometry is replaced or restyled later drops out of its batch.
 */

/** Layer for batched source meshes: no camera has it enabled. */
const HIDDEN_LAYER = 30;
const MIN_GROUP = 3;
/** Largest surface deviation of a simplified copy, metres in the world [EST: compared side by side with the full meshes in all three views]. */
const SIMPLIFY_ERROR = 0.0015;
/**
 * Deviation of the coarse copies that stand in for the batches where no camera looks at them directly: shadow maps
 * (a texel is about 8 mm of field) and the motion-blur velocity image [EST: compared with the full copies' shadows].
 */
const COARSE_ERROR = 0.005;
/** Layer of the coarse copies: only the passes that want them enable it. */
export const COARSE_LAYER = 29;
/** Meshes below this many triangles are copied as they are. */
const SIMPLIFY_MIN_TRIANGLES = 400;

const round = (v: number, step: number) => Math.round(v / step) * step;

interface Source {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  geometry: THREE.BufferGeometry;
  batch: THREE.BatchedMesh;
  id: number;
  coarse: THREE.BatchedMesh;
  coarseId: number;
  colour: number;
  style: string;
  visible: boolean;
  live: boolean;
  /** World matrix last written to the batch. */
  last: Float32Array;
}

const DEFAULT_COMPILE = THREE.Material.prototype.onBeforeCompile;

/**
 * Properties that select the batch (colour is per part). Roughness, metalness and reflection strength are bucketed so
 * near-identical finishes share a batch; the batch takes its first part's values.
 */
function finishKey(m: THREE.MeshStandardMaterial): string {
  const lit = m.emissive.getHex() !== 0 && m.emissiveIntensity > 0;
  return [round(m.roughness, 0.1).toFixed(1), round(m.metalness, 0.2).toFixed(1), m.side, lit ? `${m.emissive.getHex()}*${m.emissiveIntensity}` : '', round(m.envMapIntensity, 0.2).toFixed(1), m.flatShading, m.envMap?.uuid ?? ''].join('|');
}

function batchable(mesh: THREE.Mesh): mesh is THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const m = mesh.material as THREE.MeshStandardMaterial;
  if (Array.isArray(m) || m.type !== 'MeshStandardMaterial') return false;
  if ((mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh || (mesh as unknown as THREE.BatchedMesh).isBatchedMesh) return false;
  if (mesh.userData.noBatch) return false;
  if (m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.wireframe || m.vertexColors || !m.depthWrite || !m.depthTest) return false;
  if (m.map || m.normalMap || m.roughnessMap || m.metalnessMap || m.emissiveMap || m.aoMap || m.alphaMap || m.bumpMap || m.displacementMap || m.lightMap) return false;
  if (m.onBeforeCompile !== DEFAULT_COMPILE || mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  const g = mesh.geometry;
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  if (!pos || !nor || pos.itemSize !== 3 || nor.itemSize !== 3) return false;
  if (Object.keys(g.morphAttributes).length) return false;
  // (Geometry groups only matter with a material array, which is excluded above.)
  if (g.drawRange.start !== 0 || g.drawRange.count < (g.index ? g.index.count : pos.count)) return false;
  return mesh.matrixWorld.determinant() > 0;
}

export class SceneBatcher {
  /** Simplify dense meshes (off in tests that compare geometry). */
  static simplify = true;
  /** Resolves when batches can be built (the simplifier is WebAssembly). */
  static readonly ready: Promise<void> = MeshoptSimplifier.ready;
  /** Holds the batches; add it to the scene root (identity transform). */
  readonly group = new THREE.Group();
  private sources: Source[] = [];
  private roots: THREE.Object3D[] = [];
  /** Position + normal + index views of source geometries (batches need one attribute layout). */
  private readonly slim = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  private readonly rough = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  /** The batches cameras draw, and their coarse stand-ins (`COARSE_LAYER`) for shadow maps and velocity. */
  readonly full: THREE.BatchedMesh[] = [];
  readonly coarse: THREE.BatchedMesh[] = [];
  private readonly coarseMaterial = new THREE.MeshBasicMaterial();

  private readonly depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });

  constructor() {
    this.group.name = 'broadcast-batches';
  }

  /** True when `roots` are the objects the batches were built from. */
  covers(roots: THREE.Object3D[]): boolean {
    return roots.length === this.roots.length && roots.every((r, i) => r === this.roots[i]);
  }

  /** (Re)build the batches from every batchable mesh under `roots`. */
  build(roots: THREE.Object3D[]): void {
    this.clear();
    this.roots = roots.slice();
    const groups = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]>();
    for (const root of roots) {
      root.updateWorldMatrix(true, true);
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        // Clear two-sided panels: three.js draws them back faces then front faces and rebuilds the shader parameters
        // for each, every render. One pass is the same picture at stream resolution.
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
        }
        if (!batchable(mesh)) return;
        const key = `${finishKey(mesh.material)}|${mesh.castShadow}|${mesh.receiveShadow}`;
        let list = groups.get(key);
        if (!list) groups.set(key, (list = []));
        list.push(mesh);
      });
    }
    for (const list of groups.values()) {
      if (list.length < MIN_GROUP) continue;
      let verts = 0, indices = 0, coarseVerts = 0, coarseIndices = 0;
      for (const g of new Set(list.map((m) => this.slimGeometry(m.geometry, m.matrixWorld)))) {
        verts += g.getAttribute('position').count;
        indices += g.index!.count;
      }
      for (const g of new Set(list.map((m) => this.coarseGeometry(m.geometry, m.matrixWorld)))) {
        coarseVerts += g.getAttribute('position').count;
        coarseIndices += g.index!.count;
      }
      const coarse = new THREE.BatchedMesh(list.length, coarseVerts, coarseIndices, this.coarseMaterial);
      coarse.layers.set(COARSE_LAYER);
      coarse.frustumCulled = true;
      coarse.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 80);
      coarse.perObjectFrustumCulled = false;
      coarse.sortObjects = false;
      coarse.renderOrder = 1;
      coarse.customDepthMaterial = this.depthMaterial;
      coarse.receiveShadow = false;
      const coarseIds = new Map<THREE.BufferGeometry, number>();
      const first = list[0];
      const material = first.material.clone();
      material.color.set(0xffffff);
      const batch = new THREE.BatchedMesh(list.length, verts, indices, material);
      batch.castShadow = first.castShadow;
      coarse.castShadow = first.castShadow;
      batch.receiveShadow = first.receiveShadow;
      // Culled as one object against a sphere that holds the whole field: every stream camera and light draws it,
      // the pipeline's shadow-priming camera (far below the floor, looking away) does not.
      batch.frustumCulled = true;
      batch.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 80);
      // The GPU has room for the off-screen parts; culling 700 of them in JavaScript for every render does not pay.
      batch.perObjectFrustumCulled = false;
      batch.sortObjects = false;
      batch.userData.keepWithCad = true;
      // Passes that draw everything with one material (shadow depth, the AO normal pass) rebuild their shader
      // parameters whenever a batch follows a plain mesh: draw the batches together, with their own depth material.
      batch.renderOrder = 1;
      batch.customDepthMaterial = this.depthMaterial;
      const ids = new Map<THREE.BufferGeometry, number>();
      for (const mesh of list) {
        try {
          let gid = ids.get(mesh.geometry);
          if (gid === undefined) {
            gid = batch.addGeometry(this.slimGeometry(mesh.geometry, mesh.matrixWorld));
            ids.set(mesh.geometry, gid);
          }
          let cgid = coarseIds.get(mesh.geometry);
          if (cgid === undefined) {
            cgid = coarse.addGeometry(this.coarseGeometry(mesh.geometry, mesh.matrixWorld));
            coarseIds.set(mesh.geometry, cgid);
          }
          const coarseId = coarse.addInstance(cgid);
          coarse.setMatrixAt(coarseId, mesh.matrixWorld);
          const id = batch.addInstance(gid);
          batch.setColorAt(id, mesh.material.color);
          batch.setMatrixAt(id, mesh.matrixWorld);
          mesh.layers.set(HIDDEN_LAYER);
          this.sources.push({ mesh, material: mesh.material, geometry: mesh.geometry, batch, id, coarse, coarseId, colour: mesh.material.color.getHex(), style: finishKey(mesh.material), visible: true, live: true, last: Float32Array.from(mesh.matrixWorld.elements) });
        } catch {
          // Leave a mesh the batch refuses (unexpected attribute layout) to draw as before.
        }
      }
      this.group.add(batch, coarse);
      this.full.push(batch);
      this.coarse.push(coarse);
    }
  }

  /** The coarse stand-in of a source geometry: positions and index only, simplified from the batch's copy. */
  private coarseGeometry(g: THREE.BufferGeometry, world: THREE.Matrix4): THREE.BufferGeometry {
    let c = this.rough.get(g);
    if (c) return c;
    const slim = this.slimGeometry(g, world);
    let position = slim.getAttribute('position').array as Float32Array;
    let index = slim.index!.array as Uint32Array;
    if (SceneBatcher.simplify && index.length / 3 >= 60) {
      const scale = Math.cbrt(Math.abs(world.determinant())) || 1;
      const [kept] = MeshoptSimplifier.simplify(index, position, 3, 0, COARSE_ERROR / scale, ['ErrorAbsolute', 'Prune', 'Permissive']);
      if (kept.length >= 3 && kept.length < index.length * 0.9) {
        const [remap, unique] = MeshoptSimplifier.compactMesh(kept);
        const p2 = new Float32Array(unique * 3);
        for (let i = 0; i < remap.length; i++) {
          const j = remap[i];
          if (j !== 0xffffffff) p2.set(position.subarray(i * 3, i * 3 + 3), j * 3);
        }
        position = p2;
        index = kept;
      }
    }
    c = new THREE.BufferGeometry();
    c.setAttribute('position', new THREE.BufferAttribute(position, 3));
    c.setIndex(new THREE.BufferAttribute(index, 1));
    c.computeBoundingBox();
    c.computeBoundingSphere();
    this.rough.set(g, c);
    return c;
  }

  /**
   * The batch's copy of a geometry: float positions and normals and an index (model files quantise and interleave
   * them; a batch holds one vertex layout), simplified when dense. `world` gives the scale the part is drawn at.
   */
  private slimGeometry(g: THREE.BufferGeometry, world: THREE.Matrix4): THREE.BufferGeometry {
    let s = this.slim.get(g);
    if (s) return s;
    const floats = (name: string): Float32Array => {
      const a = g.getAttribute(name);
      if (a.array instanceof Float32Array && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return a.array;
      const out = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) {
        out[i * 3] = a.getX(i);
        out[i * 3 + 1] = a.getY(i);
        out[i * 3 + 2] = a.getZ(i);
      }
      return out;
    };
    let position = floats('position'), normal = floats('normal');
    const count = position.length / 3;
    let index: Uint32Array;
    if (g.index) index = g.index.array instanceof Uint32Array ? g.index.array : Uint32Array.from(g.index.array);
    else {
      index = new Uint32Array(count);
      for (let i = 0; i < count; i++) index[i] = i;
    }
    if (SceneBatcher.simplify && index.length / 3 >= SIMPLIFY_MIN_TRIANGLES) {
      const scale = Math.cbrt(Math.abs(world.determinant())) || 1;
      const [kept] = MeshoptSimplifier.simplify(index, position, 3, 0, SIMPLIFY_ERROR / scale, ['ErrorAbsolute', 'Prune', 'Permissive']);
      if (kept.length >= 3 && kept.length < index.length * 0.9) {
        // Drop the vertices the simplified index no longer uses.
        const [remap, unique] = MeshoptSimplifier.compactMesh(kept);
        const p2 = new Float32Array(unique * 3), n2 = new Float32Array(unique * 3);
        for (let i = 0; i < remap.length; i++) {
          const j = remap[i];
          if (j === 0xffffffff) continue;
          p2.set(position.subarray(i * 3, i * 3 + 3), j * 3);
          n2.set(normal.subarray(i * 3, i * 3 + 3), j * 3);
        }
        position = p2;
        normal = n2;
        index = kept;
      }
    }
    s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.BufferAttribute(position, 3));
    s.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    s.setIndex(new THREE.BufferAttribute(index, 1));
    s.computeBoundingBox();
    s.computeBoundingSphere();
    this.slim.set(g, s);
    return s;
  }

  /**
   * Follow the source meshes: call after the scene is posed, before each render. World matrices must be current.
   * `restyle` also looks for parts whose material or geometry changed (once per output frame is enough).
   */
  sync(restyle = true): void {
    for (const s of this.sources) {
      if (!s.live) continue;
      const mesh = s.mesh;
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (m !== s.material || mesh.geometry !== s.geometry || !mesh.parent || (restyle && (m.transparent || m.map !== null || finishKey(m) !== s.style))) {
        this.release(s);
        continue;
      }
      let visible = true;
      for (let o: THREE.Object3D | null = mesh; o; o = o.parent) {
        if (!o.visible) { visible = false; break; }
      }
      if (visible !== s.visible) {
        s.visible = visible;
        s.batch.setVisibleAt(s.id, visible);
        s.coarse.setVisibleAt(s.coarseId, visible);
      }
      if (!visible) continue;
      // Parts that have not moved keep their row (and a batch nothing moved in skips its texture upload).
      const e = mesh.matrixWorld.elements, last = s.last;
      let moved = false;
      for (let i = 0; i < 16; i++) {
        if (last[i] !== e[i]) { moved = true; break; }
      }
      if (moved) {
        last.set(e);
        s.batch.setMatrixAt(s.id, mesh.matrixWorld);
        s.coarse.setMatrixAt(s.coarseId, mesh.matrixWorld);
      }
      if (restyle) {
        const colour = m.color.getHex();
        if (colour !== s.colour) {
          s.colour = colour;
          s.batch.setColorAt(s.id, m.color);
        }
      }
    }
  }

  /** Hand a part back to normal drawing. */
  private release(s: Source): void {
    s.live = false;
    s.batch.setVisibleAt(s.id, false);
    s.coarse.setVisibleAt(s.coarseId, false);
    s.mesh.layers.set(0);
  }

  get count(): number {
    return this.sources.length;
  }

  clear(): void {
    for (const s of this.sources) if (s.live) s.mesh.layers.set(0);
    this.sources = [];
    this.roots = [];
    for (const b of [...this.group.children] as THREE.BatchedMesh[]) {
      b.removeFromParent();
      if (b.material !== this.coarseMaterial) (b.material as THREE.Material).dispose();
      b.dispose();
    }
    this.full.length = 0;
    this.coarse.length = 0;
    this.slim.clear();
    this.rough.clear();
  }
}

/** Meshes `slimStatic` has already seen. */
const slimmed = new WeakSet<THREE.Object3D>();
const slimIndex = new WeakMap<THREE.BufferGeometry, Map<number, THREE.BufferGeometry>>();
const STATIC_MIN_TRIANGLES = 3000;

/**
 * Thin the dense meshes under `root` that hold still (field CAD, the crowd): every one is drawn for each view and
 * each shadow map of every frame. Only the index changes (`error` metres at the size the mesh is drawn, by the
 * simplifier's estimate: real deviation can be nearly twice that; the vertices and all their attributes stay), so materials, UVs and instancing are untouched. Meshes seen
 * before are skipped: call again when assets arrive. Needs `SceneBatcher.ready`. Returns the triangles removed.
 */
export function slimStatic(root: THREE.Object3D, error: number): number {
  let removed = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || slimmed.has(o)) return;
    slimmed.add(o);
    const g = mesh.geometry;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh || (mesh as unknown as THREE.BatchedMesh).isBatchedMesh || o.userData.noBatch) return;
    const pos = g.getAttribute('position');
    if (!pos || pos.itemSize !== 3 || g.groups.length > 1 || Object.keys(g.morphAttributes).length) return;
    const triangles = (g.index ? g.index.count : pos.count) / 3;
    const copies = (mesh as unknown as THREE.InstancedMesh).isInstancedMesh ? (mesh as unknown as THREE.InstancedMesh).count : 1;
    if (triangles * copies < STATIC_MIN_TRIANGLES || triangles < 100 || g.drawRange.start !== 0 || g.drawRange.count < triangles * 3) return;
    const scale = Math.cbrt(Math.abs(mesh.matrixWorld.determinant())) || 1;
    const local = error / scale;
    let byError = slimIndex.get(g);
    if (!byError) slimIndex.set(g, (byError = new Map()));
    const key = Math.round(Math.log2(local) * 4);
    let out = byError.get(key);
    if (!out) {
      let position: Float32Array;
      if (pos.array instanceof Float32Array && !(pos as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) position = pos.array;
      else {
        position = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          position[i * 3] = pos.getX(i);
          position[i * 3 + 1] = pos.getY(i);
          position[i * 3 + 2] = pos.getZ(i);
        }
      }
      let index: Uint32Array;
      if (g.index) index = g.index.array instanceof Uint32Array ? g.index.array : Uint32Array.from(g.index.array);
      else {
        index = new Uint32Array(pos.count);
        for (let i = 0; i < index.length; i++) index[i] = i;
      }
      const [kept] = MeshoptSimplifier.simplify(index, position, 3, 0, local, ['ErrorAbsolute', 'Prune', 'Permissive']);
      out = g;
      if (kept.length >= 3 && kept.length < index.length * 0.9) {
        out = new THREE.BufferGeometry();
        for (const name of Object.keys(g.attributes)) out.setAttribute(name, g.getAttribute(name));
        out.setIndex(new THREE.BufferAttribute(kept, 1));
        out.boundingBox = g.boundingBox;
        out.boundingSphere = g.boundingSphere;
        out.userData = g.userData;
      }
      byError.set(key, out);
    }
    if (out !== g) {
      removed += triangles - out.index!.count / 3;
      mesh.geometry = out;
    }
  });
  return removed;
}
