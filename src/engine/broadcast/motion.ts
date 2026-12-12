import * as THREE from 'three';
import * as S from './shaders';

/**
 * Where every moving object was one output frame ago, and the velocity pass built from it, for the vector motion blur
 * (`BroadcastPipeline.renderVector`). Three kinds of mesh carry a previous transform:
 *  - `BatchedMesh` (batching.ts): a copy of its per-part matrix texture;
 *  - `InstancedMesh`: its previous world matrix and, where the instances themselves move (game pieces), a
 *    `prevInstanceMatrix` attribute beside `instanceMatrix`;
 *  - any other mesh: its previous world matrix.
 * `collect` finds what is visible, `render` draws its screen motion, `capture` remembers the pose for the next frame.
 */

interface Entry {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  prevWorld: THREE.Matrix4;
  prevBatch?: THREE.DataTexture;
  prevInstances?: THREE.InstancedBufferAttribute;
}

type Hook = THREE.Object3D['onBeforeRender'];

const matricesOf = (b: THREE.BatchedMesh) => (b as unknown as { _matricesTexture: THREE.DataTexture })._matricesTexture;

export class MotionTracker {
  private readonly entries = new Map<THREE.Object3D, Entry>();
  /** Geometry → the instanced mesh whose `prevInstanceMatrix` it carries (others sharing it are treated as rigid sets). */
  private readonly claimed = new WeakMap<THREE.BufferGeometry, THREE.Object3D>();
  private readonly plain = this.make({});
  private readonly instanced = this.make({ MOVING_INSTANCES: '' });
  private readonly rigid = this.make({});
  private readonly draw: Entry[] = [];
  private readonly hide: THREE.Object3D[] = [];
  private readonly saved: (THREE.Material | THREE.Material[])[] = [];
  /** Longest motion kept, as a fraction of the image: beyond it the object jumped (reset, respawn) and is not blurred. */
  maxUv = 0.25;

  private make(defines: Record<string, string>): THREE.ShaderMaterial {
    const m = new THREE.ShaderMaterial({
      vertexShader: S.VELOCITY_VERT,
      fragmentShader: S.VELOCITY_FRAG,
      defines,
      uniforms: { uPrevModel: { value: new THREE.Matrix4() }, uPrevBatching: { value: null }, uMaxUv: { value: 0.25 } },
      side: THREE.DoubleSide,
    });
    m.userData.velocity = true;
    return m;
  }

  /**
   * Find the visible meshes under `roots` on the layers in `layers` (new ones start with no motion). Call every frame
   * before `render`.
   */
  collect(roots: THREE.Object3D[], layers = 1): void {
    this.draw.length = 0;
    this.hide.length = 0;
    const visit = (o: THREE.Object3D) => {
      if (!o.visible) return;
      if ((o.layers.mask & layers) !== 0) {
        const mesh = o as THREE.Mesh;
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (mesh.isMesh && mat && !(mesh as THREE.SkinnedMesh).isSkinnedMesh) {
          if (Array.isArray(mat) ? mat.some((m) => m.visible) : mat.visible) this.draw.push(this.entry(mesh));
        } else if ((o as THREE.Line).isLine || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || mesh.isMesh) this.hide.push(o);
      }
      for (const c of o.children) visit(c);
    };
    for (const r of roots) visit(r);
  }

  private entry(mesh: THREE.Mesh): Entry {
    let e = this.entries.get(mesh);
    const inst = mesh as unknown as THREE.InstancedMesh;
    if (e) {
      // The piece pool can replace its matrix buffer when it grows.
      if (e.prevInstances && e.prevInstances.array.length !== inst.instanceMatrix.array.length) {
        e.prevInstances = new THREE.InstancedBufferAttribute(Float32Array.from(inst.instanceMatrix.array as Float32Array), 16);
        mesh.geometry.setAttribute('prevInstanceMatrix', e.prevInstances);
      }
      return e;
    }
    e = { mesh, material: this.plain, prevWorld: mesh.matrixWorld.clone() };
    if ((mesh as unknown as THREE.BatchedMesh).isBatchedMesh) {
      const src = matricesOf(mesh as unknown as THREE.BatchedMesh);
      e.prevBatch = new THREE.DataTexture(Float32Array.from(src.image.data as Float32Array), src.image.width, src.image.height, THREE.RGBAFormat, THREE.FloatType);
      e.prevBatch.needsUpdate = true;
      e.material = this.make({});
      e.material.uniforms.uPrevBatching.value = e.prevBatch;
    } else if (inst.isInstancedMesh) {
      if (!this.claimed.has(mesh.geometry)) {
        this.claimed.set(mesh.geometry, mesh);
        e.prevInstances = new THREE.InstancedBufferAttribute(Float32Array.from(inst.instanceMatrix.array as Float32Array), 16);
        mesh.geometry.setAttribute('prevInstanceMatrix', e.prevInstances);
        e.material = this.instanced;
      } else e.material = this.rigid;
    }
    if (!e.prevBatch) {
      const entry = e;
      const before: Hook = mesh.onBeforeRender;
      mesh.onBeforeRender = function (this: THREE.Object3D, r, s, c, g, m, grp) {
        if (m.userData.velocity) {
          const sm = m as THREE.ShaderMaterial;
          (sm.uniforms.uPrevModel.value as THREE.Matrix4).copy(entry.prevWorld);
          sm.uniformsNeedUpdate = true;
        }
        before.call(this, r, s, c, g, m, grp);
      };
    }
    this.entries.set(mesh, e);
    return e;
  }

  /** Draw the collected meshes' screen motion into the current render target (everything else must be hidden). */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const { draw, hide, saved } = this;
    saved.length = draw.length;
    for (let i = 0; i < draw.length; i++) {
      const e = draw[i];
      saved[i] = e.mesh.material;
      e.material.uniforms.uMaxUv.value = this.maxUv;
      e.mesh.material = e.material;
    }
    for (const o of hide) o.visible = false;
    renderer.render(scene, camera);
    for (const o of hide) o.visible = true;
    for (let i = 0; i < draw.length; i++) draw[i].mesh.material = saved[i];
    saved.length = 0;
  }

  /** Remember the current transforms as "one frame ago". World matrices must be current. */
  capture(): void {
    for (const [key, e] of this.entries) {
      if (e.prevBatch) {
        if (!e.mesh.parent) {
          e.prevBatch.dispose();
          e.material.dispose();
          this.entries.delete(key);
          continue;
        }
        const src = matricesOf(e.mesh as unknown as THREE.BatchedMesh);
        (e.prevBatch.image.data as Float32Array).set(src.image.data as Float32Array);
        e.prevBatch.needsUpdate = true;
        continue;
      }
      e.prevWorld.copy(e.mesh.matrixWorld);
      if (e.prevInstances) {
        (e.prevInstances.array as Float32Array).set((e.mesh as unknown as THREE.InstancedMesh).instanceMatrix.array as Float32Array);
        e.prevInstances.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const e of this.entries.values()) {
      e.prevBatch?.dispose();
      if (e.prevBatch) e.material.dispose();
    }
    this.entries.clear();
    this.plain.dispose();
    this.instanced.dispose();
    this.rigid.dispose();
  }
}
