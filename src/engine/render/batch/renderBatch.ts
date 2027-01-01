import * as THREE from 'three';
import { batchMaterials, NODE_TEXELS, TEX_WIDTH } from './batchMaterial';
import { pickLod, type LodNode, type LodRange } from './lod';

/**
 * One draw call for a whole assembly (a robot, a corner of the field).
 *
 * The source meshes stay in the scene graph exactly as they were built: animations, the simulation mirror and the season
 * rules keep moving, hiding and recolouring them. They are only taken off the camera's layer; this mesh draws a merged
 * copy of their geometry, with each source's current transform and material look read from a small data texture that
 * `sync` refreshes every frame. A source that turns into something this can't draw (a fading see-through material, a
 * deforming surface) goes back to drawing itself until it is ordinary again.
 */

/** Layer sources sit on while batched. No camera renders it; raycasters that must still hit them enable it. */
export const BATCHED_LAYER = 30;
/** Shadow-map texels are ~18 mm on the field: detail finer than this level's 5 mm doesn't show in a shadow. */
const SHADOW_LOD = 2;
/** On-screen error allowed when choosing a level of detail (device pixels). */
const MAX_LOD_PIXELS = 0.6;
/** How far a robot's mechanisms may reach past its built pose before the culling sphere is too small (m). */
const CULL_MARGIN = 1;

interface Source {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  positionVersion: number;
  layers: number;
  /** Material last checked against the batch's render state, and whether it matched. */
  material: THREE.Material | THREE.Material[] | null;
  matches: boolean;
  /** Drawn by the batch right now (false = drawing itself). */
  batched: boolean;
  shown: boolean;
}

const versionOf = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): number =>
  (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data.version : (a as THREE.BufferAttribute).version;

/** Free an uploaded attribute's array. Its `count` stays; three only reads the array again if `version` changes. */
function drop(a: THREE.BufferAttribute): void {
  a.array = new (a.array.constructor as new (n: number) => THREE.TypedArray)(0);
}

const BLACK = new THREE.Color(0);
const noop = THREE.Object3D.prototype.onBeforeRender;
const noCompile = THREE.Material.prototype.onBeforeCompile;

type Batchable = THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;

/** Can the batch shader draw this material exactly as three would? See-through parts can't share a draw: they blend back to front. */
export function batchableMaterial(material: THREE.Material | THREE.Material[]): material is Batchable {
  if (Array.isArray(material)) return false;
  const m = material as THREE.MeshPhysicalMaterial & { isMeshBasicMaterial?: boolean; specularMap?: THREE.Texture | null; reflectivity?: number };
  if (m.isMeshBasicMaterial ? !!(m.envMap || m.specularMap) : !m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) return false;
  return m.side !== THREE.BackSide && !m.transparent && m.blending === THREE.NormalBlending && !m.premultipliedAlpha
    && !m.normalMap && !m.emissiveMap && !m.alphaMap && !m.aoMap && !m.lightMap && !m.displacementMap
    && !m.wireframe && !m.vertexColors && !m.alphaTest && !m.alphaHash && m.depthTest && m.colorWrite && !m.clippingPlanes && !m.dithering
    && m.onBeforeCompile === noCompile;
}

/** Render state a whole draw shares. Colour, roughness, glow, opacity and the like are per source instead. */
export function materialState(m: Batchable): string {
  const s = m as THREE.MeshStandardMaterial;
  return [m.type, m.side, m.transparent, m.depthWrite, m.fog, m.toneMapped, m.polygonOffset && `${m.polygonOffsetFactor}/${m.polygonOffsetUnits}`,
    m.map?.uuid, s.bumpMap?.uuid, s.bumpMap && s.bumpScale, s.roughnessMap?.uuid, s.metalnessMap?.uuid].join('|');
}

const textured = (m: Batchable): boolean => {
  const s = m as THREE.MeshStandardMaterial;
  return !!(m.map || s.bumpMap || s.roughnessMap || s.metalnessMap);
};

export function batchableMesh(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh;
  if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh || (m as unknown as THREE.BatchedMesh).isBatchedMesh) return false;
  // Deforming surfaces (hopper nets) are rewritten every frame.
  if (m.userData.mirrorGeometry || m.renderOrder !== 0 || m.onBeforeRender !== noop || !m.layers.isEnabled(0)) return false;
  const g = m.geometry;
  const position = g?.getAttribute('position');
  if (!position || !position.count || g.drawRange.start !== 0 || g.drawRange.count !== Infinity || Object.keys(g.morphAttributes).length) return false;
  return batchableMaterial(m.material) && (!textured(m.material) || g.getAttribute('uv')?.itemSize === 2);
}

/** Meshes that can share one draw. */
export function batchKey(m: THREE.Mesh): string {
  return `${m.receiveShadow}|${materialState(m.material as Batchable)}`;
}

export class RenderBatch {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, Batchable>;
  private readonly state: string;
  private readonly sources: Source[] = [];
  private readonly data: Float32Array;
  private readonly texture: THREE.DataTexture;
  private readonly nodes: LodNode[] = [];
  private levels: LodRange[];
  private level = 0;
  private readonly depth: THREE.MeshDepthMaterial;
  private readonly envMap: THREE.Texture | null;
  private readonly sphere = new THREE.Sphere();
  /** Sphere centre relative to `anchor` (a robot's root), so it follows the robot. */
  private readonly offset = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  /** Vertex data already on the GPU, and whether the LOD builder still needs the page's copy of it. */
  private readonly uploaded = new Set<THREE.BufferAttribute>();
  private keepArrays = true;

  /** `anchor`: the object the assembly travels with, or null for fixed field structure. */
  constructor(meshes: THREE.Mesh[], private readonly anchor: THREE.Object3D | null) {
    // Shadow casters first: the shadow pass draws a prefix.
    const ordered = [...meshes].sort((a, b) => Number(b.castShadow) - Number(a.castShadow));
    let vertices = 0, indices = 0;
    for (const m of ordered) {
      const n = m.geometry.getAttribute('position').count;
      vertices += n;
      indices += m.geometry.index?.count ?? n;
    }
    const position = new Float32Array(vertices * 3);
    const normal = new Int16Array(vertices * 4);
    const index = new Uint32Array(indices);
    const box = new THREE.Box3(), all = new THREE.Box3(), scale = new THREE.Vector3();
    let v0 = 0, i0 = 0;
    const like = ordered[0].material as Batchable;
    this.state = materialState(like);
    const uv = textured(like) ? new Float32Array(vertices * 2) : null;
    this.envMap = (ordered.map((m) => (m.material as THREE.MeshStandardMaterial).envMap).find((t) => !!t)) ?? null;
    for (let node = 0; node < ordered.length; node++) {
      const m = ordered[node], g = m.geometry;
      const p = g.getAttribute('position');
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      const nrm = g.getAttribute('normal'), n = p.count;
      const plain = !(p as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !p.normalized && p.array instanceof Float32Array && p.itemSize === 3;
      if (plain) position.set((p.array as Float32Array).subarray(0, n * 3), v0 * 3);
      else for (let i = 0; i < n; i++) { const j = (v0 + i) * 3; position[j] = p.getX(i); position[j + 1] = p.getY(i); position[j + 2] = p.getZ(i); }
      const flat = !(nrm as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !nrm.normalized && nrm.itemSize === 3 ? nrm.array : null;
      for (let i = 0, j = v0 * 4; i < n; i++, j += 4) {
        const x = flat ? flat[i * 3] : nrm.getX(i), y = flat ? flat[i * 3 + 1] : nrm.getY(i), z = flat ? flat[i * 3 + 2] : nrm.getZ(i);
        const l = Math.sqrt(x * x + y * y + z * z) || 1;
        normal[j] = (x / l) * 32767; normal[j + 1] = (y / l) * 32767; normal[j + 2] = (z / l) * 32767; normal[j + 3] = node;
      }
      if (uv) {
        const t = g.getAttribute('uv');
        for (let i = 0; i < n; i++) { uv[(v0 + i) * 2] = t.getX(i); uv[(v0 + i) * 2 + 1] = t.getY(i); }
      }
      const count = g.index?.count ?? n;
      m.updateWorldMatrix(true, false);
      // A mirrored part draws with reversed winding, which three flips per draw; here it is baked in.
      const flip = m.matrixWorld.determinant() < 0;
      const corners = g.index?.array;
      for (let i = 0; i < count; i++) {
        const k = flip ? i - (i % 3) + (2 - (i % 3)) : i;
        index[i0 + i] = v0 + (corners ? corners[k] : k);
      }
      m.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
      this.nodes.push({ start: i0, count, scale: Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z), 1e-6), cast: m.castShadow });
      if (!g.boundingBox) g.computeBoundingBox();
      all.union(box.copy(g.boundingBox!).applyMatrix4(m.matrixWorld));
      this.sources.push({ mesh: m, geometry: g, position: p, positionVersion: versionOf(p), layers: m.layers.mask, material: null, matches: false, batched: false, shown: false });
      v0 += n; i0 += count;
    }
    all.getBoundingSphere(this.sphere);
    if (anchor) {
      this.offset.copy(this.sphere.center);
      anchor.worldToLocal(this.offset);
      this.sphere.radius += CULL_MARGIN;
    }
    const cast = this.nodes.reduce((n, d) => n + (d.cast ? d.count : 0), 0);
    this.levels = [{ start: 0, count: indices, cast }];

    const texels = ordered.length * NODE_TEXELS;
    const height = Math.max(1, Math.ceil(texels / TEX_WIDTH));
    this.data = new Float32Array(TEX_WIDTH * height * 4);
    this.texture = new THREE.DataTexture(this.data, TEX_WIDTH, height, THREE.RGBAFormat, THREE.FloatType);
    this.texture.needsUpdate = true;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    // One buffer under two names: three shades flat when a geometry has no attribute called `normal`.
    const packed = new THREE.BufferAttribute(normal, 4);
    geometry.setAttribute('batchNormal', packed);
    geometry.setAttribute('normal', packed);
    if (uv) geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.boundingSphere = this.sphere;
    const { material, depth } = batchMaterials(this.texture, like, this.envMap);
    this.depth = depth;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'render-batch';
    // The sources answer raycasts; this copy's vertices may only exist on the GPU.
    this.mesh.raycast = () => {};
    this.watchUploads();
    this.mesh.matrixAutoUpdate = false;
    this.mesh.castShadow = cast > 0;
    this.mesh.receiveShadow = ordered[0].receiveShadow;
    this.mesh.customDepthMaterial = depth;
    this.mesh.onBeforeRender = () => this.use(this.levels[this.level], false);
    this.mesh.onBeforeShadow = () => this.use(this.levels[Math.min(this.levels.length - 1, Math.max(this.level, SHADOW_LOD))], true);
  }

  get sourceCount(): number { return this.sources.length; }

  /** Input for the LOD builder (copies: the originals stay on the page). */
  lodInput(): { positions: Float32Array; normals: Int16Array; index: Uint32Array; nodes: LodNode[] } {
    const g = this.mesh.geometry;
    return {
      positions: (g.getAttribute('position').array as Float32Array).slice(), normals: (g.getAttribute('normal').array as Int16Array).slice(),
      index: (g.index!.array as Uint32Array).slice(), nodes: this.nodes,
    };
  }

  setLods(index: Uint32Array, levels: LodRange[]): void {
    // A new attribute, not a bigger array: three sizes a GPU buffer once.
    this.mesh.geometry.setIndex(new THREE.BufferAttribute(index, 1));
    this.levels = levels;
    this.watchUploads();
  }

  /** The merged vertices are only read by the GPU from here on: drop the page's copy of each buffer once it is there. */
  releaseArrays(): void {
    this.keepArrays = false;
    for (const a of this.uploaded) drop(a);
    this.uploaded.clear();
  }

  private watchUploads(): void {
    const g = this.mesh.geometry;
    for (const a of [...Object.values(g.attributes), g.index!] as THREE.BufferAttribute[]) {
      a.onUpload(() => { if (this.keepArrays) this.uploaded.add(a); else drop(a); });
    }
  }

  private use(range: LodRange, shadow: boolean): void {
    this.mesh.geometry.setDrawRange(range.start, shadow ? range.cast : range.count);
  }

  /** Copy every source's world transform, look and visibility. Call after world matrices are up to date. */
  sync(scene: THREE.Object3D): void {
    const d = this.data;
    let dirty = false;
    for (let i = 0; i < this.sources.length; i++) {
      const s = this.sources[i], mesh = s.mesh, mat = mesh.material as THREE.MeshStandardMaterial;
      const j = i * NODE_TEXELS * 4;
      const drawable = mesh.geometry === s.geometry && s.geometry.getAttribute('position') === s.position && versionOf(s.position) === s.positionVersion
        && this.accepts(s, mat);
      if (drawable !== s.batched) {
        s.batched = drawable;
        if (drawable) mesh.layers.set(BATCHED_LAYER);
        else mesh.layers.mask = s.layers;
      }
      let shown = drawable && mat.visible;
      if (shown) {
        let o: THREE.Object3D | null = mesh;
        while (o && o !== scene) { if (!o.visible) { shown = false; break; } o = o.parent; }
        if (!o) shown = false;
      }
      if (!shown) {
        // A zero transform collapses the part to a point.
        if (s.shown) { d.fill(0, j, j + 12); s.shown = false; dirty = true; }
        continue;
      }
      s.shown = true;
      const e = mesh.matrixWorld.elements;
      dirty = this.put(j, e[0], e[4], e[8], e[12]) || dirty;
      dirty = this.put(j + 4, e[1], e[5], e[9], e[13]) || dirty;
      dirty = this.put(j + 8, e[2], e[6], e[10], e[14]) || dirty;
      const c = mat.color, em = mat.emissive ?? BLACK, ei = mat.emissiveIntensity ?? 0;
      dirty = this.put(j + 12, c.r, c.g, c.b, mat.roughness ?? 1) || dirty;
      dirty = this.put(j + 16, em.r * ei, em.g * ei, em.b * ei, mat.metalness ?? 0) || dirty;
      dirty = this.put(j + 20, mat.envMap ? mat.envMapIntensity : 0, mat.flatShading ? 1 : 0, mat.opacity, 0) || dirty;
    }
    if (dirty) this.texture.needsUpdate = true;
    if (this.anchor) this.anchor.localToWorld(this.sphere.center.copy(this.offset));
  }

  /** Does this batch still draw that material right? Its full state is only compared when the source gets another one. */
  private accepts(s: Source, mat: THREE.MeshStandardMaterial): boolean {
    if (s.material !== mat) {
      s.material = mat;
      s.matches = batchableMaterial(mat) && materialState(mat) === this.state && (!mat.envMap || mat.envMap === this.envMap);
    }
    return s.matches && mat.transparent === this.mesh.material.transparent && mat.depthWrite === this.mesh.material.depthWrite && (mat.transparent || mat.opacity >= 1);
  }

  private put(k: number, a: number, b: number, c: number, w: number): boolean {
    const d = this.data;
    a = Math.fround(a); b = Math.fround(b); c = Math.fround(c); w = Math.fround(w);
    if (d[k] === a && d[k + 1] === b && d[k + 2] === c && d[k + 3] === w) return false;
    d[k] = a; d[k + 1] = b; d[k + 2] = c; d[k + 3] = w;
    return true;
  }

  /** Choose the level of detail for this camera. `pixels`: drawing-buffer height. */
  updateLod(camera: THREE.PerspectiveCamera, pixels: number): void {
    if (this.levels.length < 2) return;
    // CULL_MARGIN is slack for culling, not size: the nearest real surface is about this far away.
    const radius = this.sphere.radius - (this.anchor ? CULL_MARGIN : 0);
    const distance = Math.max(0.3, this.eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.sphere.center) - radius);
    this.level = pickLod(pixels / (2 * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2) * distance), this.levels.length, this.level, MAX_LOD_PIXELS);
  }

  /** Give the sources back to the renderer and free the merged copy. */
  dispose(): void {
    for (const s of this.sources) s.mesh.layers.mask = s.layers;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.depth.dispose();
    this.texture.dispose();
  }
}
