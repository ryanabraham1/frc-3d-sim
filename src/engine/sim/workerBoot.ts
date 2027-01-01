import { learnMovingParts } from '../robot/movingParts';
import type { FromWorker } from './protocol';
import type { WorkerSimInit } from './workerSim';

/** Start the worker's code/WASM/CAD loads alongside the page's asset loads. */
let prepared: Worker | null = null;
/** The match the prepared worker was told to build (its settings as JSON), or null. */
let begun: string | null = null;
/** What the prepared worker has posted so far. */
let posted: MessageEvent<FromWorker>[] = [];

export function discardSimulationWorker(): void {
  prepared?.terminate();
  prepared = null;
  begun = null;
  posted = [];
}

function spawn(): Worker {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), inbox: MessageEvent<FromWorker>[] = [];
  posted = inbox;
  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    if (e.data.t === 'ready' && e.data.moving) learnMovingParts(e.data.moving);
    inbox.push(e);
  };
  return prepared = worker;
}

const unsupported = () => typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || new URLSearchParams(location.search).get('worker') === '0';

export function warmSimulationWorker(models: readonly (string | undefined)[]): void {
  if (unsupported()) return;
  discardSimulationWorker();
  try {
    spawn().postMessage({ t: 'warm', models });
  } catch {
    prepared = null;
  }
}

/**
 * The player is still in the menu, on a match they could start: build it in the background. If that is the match they start,
 * its simulation is ready by then; if anything about it changed, `beginSimulation` starts over.
 */
export function planSimulation(init: WorkerSimInit): void {
  if (unsupported() || begun === JSON.stringify(init)) return;
  try {
    beginSimulation(init);
  } catch {
    discardSimulationWorker();
  }
}

/** Is exactly this match being built, or built? */
export const simulationPlanned = (init: WorkerSimInit): boolean => !!prepared && begun === JSON.stringify(init);
/** Has the prepared worker built its match, or failed to? (Or is there none to wait for.) */
export const simulationReady = (): boolean => !prepared || posted.length > 0;

/** Have the worker build its copy of the match while the page builds its own: WorkerSim takes the worker over after that. */
export function beginSimulation(init: WorkerSimInit): void {
  const match = JSON.stringify(init);
  if (prepared && begun === match) return;
  if (begun !== null) discardSimulationWorker(); // it built another match
  (prepared ?? spawn()).postMessage({ t: 'init', ...init });
  begun = match;
}

/** The worker for a match, told what to simulate. Listen with `replay` once `onmessage` is set: it may have answered already. */
export function takeSimulationWorker(init: WorkerSimInit): { worker: Worker; replay(): void } {
  beginSimulation(init);
  const worker = prepared!, inbox = posted;
  prepared = null;
  begun = null;
  posted = [];
  return { worker, replay: () => { for (const e of inbox.splice(0)) worker.onmessage?.(e); } };
}
