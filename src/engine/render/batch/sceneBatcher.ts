import * as THREE from 'three';
import type { LodRange } from './lod';
import { batchableMesh, batchKey, RenderBatch } from './renderBatch';

/** Field structure is batched per square of this size (m), so what is behind the camera or far away stays cheap. */
const FIELD_CELL = 6;
/** A lone mesh is only worth a batch if it has enough triangles to simplify. */
const LONE_MIN_INDICES = 6000;

/**
 * Batches a match's robots and field for drawing, then has a worker simplify them. Until a batch's levels arrive it is
 * drawn at full detail, so nothing waits for it.
 */
export class SceneBatcher {
  readonly batches: RenderBatch[] = [];
  private worker: Worker | null = null;
  private pending: RenderBatch[] = [];
  private disposed = false;

  /** With `field` and `robots`, batches them right away; otherwise run `build`. */
  constructor(private readonly scene: THREE.Scene, field?: THREE.Object3D, robots: readonly THREE.Object3D[] = []) {
    if (field) for (const slice of this.build(field, robots)) void slice;
  }

  /** Make the batches, pausing after each object's. Nothing is drawn by a batch before the next `sync`. */
  *build(field: THREE.Object3D, robots: readonly THREE.Object3D[]): Generator<void, void> {
    this.scene.updateMatrixWorld(true);
    const center = new THREE.Vector3();
    this.collect(field, null, (m) => {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      m.geometry.boundingBox!.getCenter(center).applyMatrix4(m.matrixWorld);
      return `${Math.floor(center.x / FIELD_CELL)},${Math.floor(center.z / FIELD_CELL)}|`;
    });
    yield;
    for (const r of robots) {
      this.collect(r, r, () => '');
      yield;
    }
    this.simplify();
  }

  private collect(root: THREE.Object3D, anchor: THREE.Object3D | null, place: (m: THREE.Mesh) => string): void {
    const groups = new Map<string, THREE.Mesh[]>();
    root.traverse((o) => {
      if (o.userData.flowToken || !batchableMesh(o)) return;
      const key = place(o) + batchKey(o);
      const g = groups.get(key);
      if (g) g.push(o); else groups.set(key, [o]);
    });
    for (const meshes of groups.values()) {
      if (meshes.length < 2 && (meshes[0].geometry.index?.count ?? meshes[0].geometry.getAttribute('position').count) < LONE_MIN_INDICES) continue;
      const batch = new RenderBatch(meshes, anchor);
      this.batches.push(batch);
      this.scene.add(batch.mesh);
    }
  }

  private simplify(): void {
    if (typeof Worker === 'undefined') return this.stopWorker();
    // Heaviest first: they are what a slow GPU is waiting on.
    const size = (b: RenderBatch) => b.mesh.geometry.index!.count;
    this.pending = this.batches.filter((b) => size(b) >= LONE_MIN_INDICES).sort((a, b) => size(b) - size(a));
    for (const b of this.batches) if (!this.pending.includes(b)) b.releaseArrays();
    if (!this.pending.length) return;
    try {
      this.worker = new Worker(new URL('./lodWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      return this.stopWorker(); // full detail, as without levels
    }
    this.worker.onerror = () => this.stopWorker();
    this.worker.onmessage = (e: MessageEvent<{ id: number; index?: Uint32Array; levels?: LodRange[]; error?: string }>) => {
      const batch = this.pending[e.data.id];
      if (!this.disposed && e.data.index && e.data.levels) batch.setLods(e.data.index, e.data.levels);
      this.next(e.data.id + 1);
    };
    this.next(0);
  }

  /** One batch in flight at a time keeps the copies' memory to a single robot. */
  private next(id: number): void {
    const batch = this.pending[id];
    if (!batch || !this.worker) return this.stopWorker();
    const input = batch.lodInput();
    batch.releaseArrays();
    this.worker.postMessage({ id, ...input }, [input.positions.buffer, input.normals.buffer, input.index.buffer]);
  }

  private stopWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending = [];
    for (const b of this.batches) b.releaseArrays();
  }

  /** Every level of detail has arrived (or the worker gave up). */
  get settled(): boolean { return !this.worker; }

  /** Before each render, after world matrices are up to date. `pixels`: drawing-buffer height. */
  sync(camera: THREE.PerspectiveCamera, pixels: number): void {
    for (const b of this.batches) {
      b.sync(this.scene);
      b.updateLod(camera, pixels);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopWorker();
    for (const b of this.batches) b.dispose();
    this.batches.length = 0;
  }
}
