import type { WorkerSimInit } from './workerSim';

/** Start the worker's code/WASM/CAD loads alongside the page's asset loads. */
let prepared: Worker | null = null;
/** The prepared worker has been told which match to build. */
let begun = false;

export function discardSimulationWorker(): void {
  prepared?.terminate();
  prepared = null;
  begun = false;
}

export function warmSimulationWorker(models: readonly (string | undefined)[]): void {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || new URLSearchParams(location.search).get('worker') === '0') return;
  discardSimulationWorker();
  try {
    prepared = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    prepared.postMessage({ t: 'warm', models });
  } catch {
    prepared = null;
  }
}

/** Have the worker build its copy of the match while the page builds its own: WorkerSim takes the worker over after that. */
export function beginSimulation(init: WorkerSimInit): void {
  prepared ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  prepared.postMessage({ t: 'init', ...init });
  begun = true;
}

/** The worker for a match, told what to simulate. Nothing it posts is missed as long as the caller listens before it awaits. */
export function takeSimulationWorker(init: WorkerSimInit): Worker {
  if (!begun) beginSimulation(init);
  const worker = prepared!;
  prepared = null;
  begun = false;
  return worker;
}
