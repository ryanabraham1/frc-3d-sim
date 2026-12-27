import { buildLods, type LodNode } from './lod';

/** Simplifies batches off the page's thread (a 4M-triangle CAD robot takes seconds). */
export interface LodRequest { id: number; positions: Float32Array; normals: Int16Array; index: Uint32Array; nodes: LodNode[] }

const scope = self as unknown as { postMessage(m: unknown, transfer: Transferable[]): void; onmessage: ((e: MessageEvent<LodRequest>) => void) | null };
let queue: Promise<void> = Promise.resolve();
scope.onmessage = (e) => {
  // One at a time: the page sends the next robot only after this one, but never overlap if it doesn't.
  queue = queue.then(async () => {
    const { id, positions, normals, index, nodes } = e.data;
    try {
      const out = await buildLods(positions, normals, index, nodes);
      scope.postMessage({ id, ...out }, [out.index.buffer]);
    } catch (err) {
      scope.postMessage({ id, error: String(err) }, []);
    }
  });
};
