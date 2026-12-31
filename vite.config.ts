import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import { availableParallelism, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { relayPlugin } from './server/vitePlugin';

// Unique per build; the page compares it with /version.json to spot a newer deploy (see src/app/updateCheck.ts).
const BUILD_ID = String(Date.now());
const versionPlugin = (): Plugin => ({
  name: 'build-version',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID }) });
  },
});

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  // Multiplayer relay at /ws on `npm run dev` / `npm run preview` (see docs/MULTIPLAYER.md).
  plugins: [relayPlugin(), versionPlugin(), process.env.FRC_IMPACT ? import('./tools/testImpact').then((m) => m.impactPlugin()) : null],
  resolve: {
    alias: {
      '@engine': fileURLToPath(new URL('./src/engine', import.meta.url)),
      '@seasons': fileURLToPath(new URL('./src/seasons', import.meta.url)),
      // Same API as the compat build (types still come from it) with a SIMD solver: ~27% less physics time per step.
      '@dimforge/rapier3d-compat': fileURLToPath(new URL('./node_modules/@dimforge/rapier3d-simd-compat', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    // Rapier ships its WASM inlined (~2 MB gzipped); it is lazy-loaded when a match starts.
    chunkSizeWarningLimit: 4500,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          rapier: ['@dimforge/rapier3d-simd-compat'],
        },
      },
    },
  },
  // The simulation worker (src/engine/sim/worker.ts) splits out the same vendor chunks, so a browser that already has
  // Rapier and three cached from the page fetches only the worker's own code.
  worker: {
    format: 'es',
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          rapier: ['@dimforge/rapier3d-simd-compat'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    // Physics suites fire hundreds of real shots per test; the 5 s default times out on slower machines.
    testTimeout: 300_000,
    setupFiles: [...(process.env.FRC_IMPACT ? ['tests/impact.setup.ts'] : []), 'tests/setup.ts'],
    // The suite is CPU-bound physics, so use every core that has memory to go with it: a worker takes 0.5-1 GB, and one per
    // core ran 16 GB machines out of memory. This beats `--maxWorkers`; set VITEST_MAX_WORKERS to use fewer.
    maxWorkers: Math.max(1, Math.min(availableParallelism(), Math.floor(totalmem() / 2 ** 31))),
    // `npm test` runs the fast project; whole-match benchmarks in tests/slow/ are opt-in (`npm run test:slow`).
    projects: [
      { extends: true, test: { name: 'fast', include: ['tests/**/*.test.ts'], exclude: ['tests/slow/**'] } },
      { extends: true, test: { name: 'slow', include: ['tests/slow/**/*.test.ts'] } },
    ],
  },
});
