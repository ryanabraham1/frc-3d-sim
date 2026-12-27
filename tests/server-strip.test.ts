import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/**
 * `npm run serve` runs server/*.ts straight in Node, which only strips types: a parameter property, enum or namespace
 * anywhere in its import graph stops the production server from starting. Vite and tsc both accept that syntax, so
 * nothing else notices.
 */
describe('production server', () => {
  it('loads in plain Node', () => {
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./server/relay.ts'); await import('./server/matchLogs.ts'); await import('./server/soloScoresNode.ts');"], { cwd: process.cwd(), encoding: 'utf8' });
    expect(run.stderr).not.toMatch(/SyntaxError/);
    expect(run.status).toBe(0);
  });
});
