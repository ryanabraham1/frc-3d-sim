import * as THREE from 'three';

/** Opacity a field element fades to while it hides the robot. */
const FADED_OPACITY = 0.15;
/** Fade speed (1/s, exponential). */
const FADE_RATE = 10;
/** Meshes whose bounds come this close to the camera (m) fade too: they fill the view (or enclose the camera). */
const EYE_MARGIN = 1.2;

interface Faded {
  mesh: THREE.Mesh;
  original: THREE.Material | THREE.Material[];
  faded: THREE.Material[];
  opacity: number;
  blocking: boolean;
}

/** The see-through copy of a material a faded mesh is drawn with. */
function seeThrough(m: THREE.Material): THREE.Material {
  const c = m.clone();
  c.transparent = true;
  c.depthWrite = false;
  // Two passes for a see-through double-sided panel make three rebuild the material twice a frame.
  c.forceSinglePass = true;
  return c;
}

/**
 * One tiny mesh for every kind of see-through material the fader can come to need under `root`. Compile these behind the
 * loading screen and keep their materials: see-through is a shader of its own, built (100-300 ms, the picture stands still)
 * the first time something fades, and again after every fade, as the copy is thrown away when the part is solid again.
 */
export function fadedSamples(root: THREE.Object3D): THREE.Mesh[] {
  const kinds = new Map<string, THREE.Mesh>(), dot = new THREE.PlaneGeometry(1e-6, 1e-6);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const s = m as THREE.MeshStandardMaterial;
      const key = [m.type, m.side, s.flatShading, m.vertexColors, m.alphaTest > 0, s.fog, s.envMap?.uuid, m.customProgramCacheKey(),
        ...[s.map, s.bumpMap, s.normalMap, s.roughnessMap, s.metalnessMap, s.emissiveMap, s.alphaMap].map((t) => t ? `${t.channel}${t.colorSpace}` : '')].join();
      if (kinds.has(key)) continue;
      const sample = new THREE.Mesh(dot, seeThrough(m));
      sample.receiveShadow = mesh.receiveShadow;
      kinds.set(key, sample);
    }
  });
  return [...kinds.values()];
}

/**
 * Makes field elements see-through while they sit between the camera and the robot, so a third-person camera
 * can stay put behind trusses and walls instead of zooming in. Meshes right around the camera (the SPEAKER hood it sits
 * in when the robot starts at the SUBWOOFER) fade too: a ray starting inside a mesh never hits it. FieldBuilder shares materials between meshes,
 * so each faded mesh gets its own transparent clone while it fades, and its original material back after.
 */
export class OcclusionFader {
  private readonly raycaster = new THREE.Raycaster();
  private readonly hits: THREE.Intersection[] = [];
  private readonly faded = new Map<THREE.Mesh, Faded>();
  private readonly dir = new THREE.Vector3();
  private readonly box = new THREE.Box3();
  private readonly bounds = new WeakMap<THREE.Mesh, { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4; box: THREE.Box3 }>();
  private readonly rays: THREE.Ray[] = [];
  private readonly distances: number[] = [];
  private readonly candidates: THREE.Mesh[][] = [];

  constructor(private readonly root: THREE.Object3D) {
    // Only the nearest triangle of each mesh matters, not every triangle behind it.
    this.raycaster.firstHitOnly = true;
    // Field meshes drawn by a RenderBatch sit on a layer no camera shows; they still block the view.
    this.raycaster.layers.enableAll();
  }

  /** Fade whatever blocks the view from `eye` to any of `targets`; pass no targets to fade everything back in. */
  update(dt: number, eye: THREE.Vector3, targets: readonly THREE.Vector3[]): void {
    for (const f of this.faded.values()) f.blocking = false;
    for (let i = 0; i < targets.length; i++) {
      const ray = this.rays[i] ??= new THREE.Ray();
      this.distances[i] = this.dir.copy(targets[i]).sub(eye).length();
      ray.set(eye, this.dir.normalize());
      (this.candidates[i] ??= []).length = 0;
    }
    if (targets.length) {
      this.root.traverseVisible((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        let bounds = this.box;
        if (mesh.userData.staticField) {
          let cached = this.bounds.get(mesh);
          if (!cached || cached.geometry !== mesh.geometry || !cached.matrix.equals(mesh.matrixWorld)) {
            cached = { geometry: mesh.geometry, matrix: mesh.matrixWorld.clone(),
              box: new THREE.Box3().copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld) };
            this.bounds.set(mesh, cached);
          }
          bounds = cached.box;
        } else bounds.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
        const distance = bounds.distanceToPoint(eye);
        if (distance < EYE_MARGIN) this.fade(mesh);
        // Reject remote/off-ray cells before invoking their triangle trees. traverseVisible also excludes
        // hidden ancestors (Three's recursive raycaster otherwise tests invisible descendants).
        for (let i = 0; i < targets.length; i++) {
          if (this.distances[i] >= 1e-3 && distance <= this.distances[i] && this.rays[i].intersectsBox(bounds)) {
            this.candidates[i].push(mesh);
          }
        }
      });
    }
    for (let i = 0; i < targets.length; i++) {
      const dist = this.distances[i];
      if (dist < 1e-3) continue;
      this.raycaster.ray.copy(this.rays[i]);
      this.raycaster.far = dist;
      this.hits.length = 0;
      this.raycaster.intersectObjects(this.candidates[i], false, this.hits);
      for (const h of this.hits) {
        const mesh = h.object as THREE.Mesh;
        if (mesh.isMesh && mesh.visible) this.fade(mesh);
      }
    }
    const k = 1 - Math.exp(-dt * FADE_RATE);
    for (const [mesh, f] of this.faded) {
      f.opacity += ((f.blocking ? FADED_OPACITY : 1) - f.opacity) * k;
      if (!f.blocking && f.opacity > 0.98) {
        mesh.material = f.original;
        for (const m of f.faded) m.dispose();
        this.faded.delete(mesh);
        continue;
      }
      const originals = Array.isArray(f.original) ? f.original : [f.original];
      f.faded.forEach((m, i) => (m.opacity = originals[i].opacity * f.opacity));
    }
  }

  private fade(mesh: THREE.Mesh): void {
    let f = this.faded.get(mesh);
    if (!f) {
      const original = mesh.material;
      const faded = (Array.isArray(original) ? original : [original]).map(seeThrough);
      mesh.material = Array.isArray(original) ? faded : faded[0];
      f = { mesh, original, faded, opacity: 1, blocking: true };
      this.faded.set(mesh, f);
    }
    f.blocking = true;
  }

  /** Restore every faded mesh immediately. */
  clear(): void {
    for (const [mesh, f] of this.faded) {
      mesh.material = f.original;
      for (const m of f.faded) m.dispose();
    }
    this.faded.clear();
  }
}
