/** Writes down which functions and files this test file used (see tools/testImpact.ts). Only loaded by `tools/test.ts`. */
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

const root = process.cwd(), write = fs.writeFileSync, reads = new Set<string>();
const note = (p: unknown): void => {
  if (typeof p !== 'string' && !(p instanceof URL)) return;
  const at = relative(root, resolve(p instanceof URL || p.startsWith('file:') ? fileURLToPath(p) : p)).replace(/\\/g, '/');
  if (at && !at.startsWith('..') && !/^\w:/.test(at) && !at.startsWith('node_modules')) reads.add(at);
};
type Call = (...args: unknown[]) => unknown;
for (const [owner, names] of [
  [fs, ['readFileSync', 'readFile', 'readdirSync', 'readdir', 'existsSync', 'statSync', 'stat', 'openSync', 'createReadStream']],
  [fs.promises, ['readFile', 'readdir', 'stat', 'open']],
] as const) for (const name of names) {
  const calls = owner as unknown as Record<string, Call>, real = calls[name];
  calls[name] = Object.assign(function (this: unknown, ...args: unknown[]) { note(args[0]); return real.apply(this, args); }, real);
}
syncBuiltinESMExports();

afterAll(() => {
  const ran: Record<string, string> = {};
  for (const [path, hits] of Object.entries((globalThis as { __frcRan?: Record<string, Uint8Array> }).__frcRan ?? {})) ran[path] = hits.join('');
  write(process.env.FRC_IMPACT + '/' + expect.getState().testPath!.replace(/\\/g, '/').split('/tests/').pop()!.replace(/\//g, '__') + '.json', JSON.stringify({ ran, reads: [...reads] }));
});
