/**
 * `npm test`: runs the test files whose result an edit can have changed and skips those that already passed with exactly
 * the code and data they use (see testImpact.ts). Whatever is skipped has passed on this machine with these inputs.
 *
 *   npm test                      every fast test affected since it last passed
 *   npm test -- bots pinning      only files whose path contains one of these
 *   npm run test:quick            the quickest affected files that fit in about 15 s, for a check while editing
 *   npm test -- --force           run everything, whatever passed before
 *   npm test -- --list            show what would run
 *   npm run test:slow / test:full the slow project / both projects
 *
 * Any other vitest option (`-t name`, `--reporter=...`) goes straight to vitest, without the skipping.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Reporter, TestModule } from 'vitest/node';
import { CACHE, cacheName, moduleKey, Prints, RAW, rel, ROOT, servedPrint, type Use } from './testImpact.ts';

const QUICK_SECONDS = 15;
/** How many different passing states to remember per test file, so switching branches and back costs nothing. */
const KEEP = 6;

const args = process.argv.slice(2), own = new Set(['--force', '--list', '--quick', '--slow', '--full']);
const flags = new Set(args.filter((a) => own.has(a))), rest = args.filter((a) => !own.has(a));
const projects = flags.has('--full') ? ['fast', 'slow'] : flags.has('--slow') ? ['slow'] : ['fast'];
process.chdir(ROOT);

if (rest.some((a) => a.startsWith('-'))) {
  const run = spawnSync(process.execPath, [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', ...projects.flatMap((p) => ['--project', p]), ...rest], { stdio: 'inherit' });
  process.exit(run.status ?? 1);
}

interface Pass extends Use { common: string; seconds: number }
const PASSES = join(CACHE, 'passes');
const passes: Record<string, Pass[]> = {};

const prints = new Prints();
/** What every test depends on without importing it. */
const common = [process.version, process.platform, ...['package-lock.json', 'vite.config.ts', 'tools/testImpact.ts', 'tests/impact.setup.ts'].map((f) => prints.hash(f))].join('|');

const files = (readdirSync(join(ROOT, 'tests'), { recursive: true }) as string[]).map((f) => `tests/${f.replace(/\\/g, '/')}`)
  .filter((f) => f.endsWith('.test.ts') && projects.includes(f.startsWith('tests/slow/') ? 'slow' : 'fast'))
  .filter((f) => !rest.length || rest.some((r) => f.toLowerCase().includes(r.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()))).sort();
if (!files.length) { console.error(`No test files match ${rest.join(' ')}`); process.exit(1); }

for (const f of files) try { passes[f] = JSON.parse(readFileSync(join(PASSES, cacheName(f)), 'utf8')); } catch { /* never passed here */ }

function stillPasses(p: Pass): boolean {
  if (p.common !== common) return false;
  for (const [path, m] of Object.entries(p.modules)) {
    const print = prints.module(path);
    if (!print || moduleKey(prints, print, m.ran ? m.ran.split(' ') : []) !== m.key) return false;
  }
  return Object.entries(p.reads).every(([path, hash]) => prints.hash(path) === hash);
}
const affected = flags.has('--force') ? files : files.filter((f) => !passes[f]?.some(stillPasses));
prints.save();

let todo = affected;
if (flags.has('--quick')) {
  // Cheapest first: the most tests for the time. A file that never ran here counts as middling.
  const cost = (f: string) => passes[f]?.at(-1)?.seconds ?? 20, cores = 8;
  let spent = 0;
  todo = [...affected].sort((a, b) => cost(a) - cost(b)).filter((f) => cost(f) <= QUICK_SECONDS && (spent += cost(f)) <= QUICK_SECONDS * cores);
}
console.log(`${files.length - affected.length} of ${files.length} test files unchanged since they passed; running ${todo.length}${todo.length < affected.length ? ` (${affected.length - todo.length} slower ones left for npm test)` : ''}`);
if (flags.has('--list')) { for (const f of todo) console.log(`  ${f}`); process.exit(0); }
if (!todo.length) process.exit(0);

for (const dir of [RAW, PASSES]) mkdirSync(dir, { recursive: true });
process.env.FRC_IMPACT = RAW;
function save(file: string, pass: Pass): void {
  passes[file] = [...(passes[file] ?? []).filter((p) => p.common === common).slice(1 - KEEP), pass];
  writeFileSync(join(PASSES, cacheName(file)), JSON.stringify(passes[file]));
}
const recorder: Reporter = {
  onTestModuleEnd(module: TestModule) {
    const file = rel(resolve(module.moduleId));
    if (!module.ok()) return;
    try {
      prints.refresh();
      if (module.state() === 'skipped') {
        // Opt-in benchmarks (their switch is an environment variable the file itself reads): nothing ran, nothing was written down.
        const print = prints.module(file)!;
        save(file, { common, seconds: 0, modules: { [file]: { ran: print.ids.join(' '), key: moduleKey(prints, print, print.ids)! } }, reads: {} });
        return;
      }
      const raw = JSON.parse(readFileSync(join(RAW, cacheName(file)), 'utf8')) as { ran: Record<string, string>; reads: string[] };
      // A test that starts other programs uses more than can be seen from here: it always runs.
      if (/node:(child_process|worker_threads)/.test(readFileSync(file, 'utf8'))) return;
      const pass: Pass = { common, seconds: Math.round(module.diagnostic().duration / 100) / 10, modules: {}, reads: {} };
      for (const [path, hits] of Object.entries(raw.ran)) {
        const print = servedPrint(prints, path);
        if (!print) return;
        const ran = print.ids.filter((_, i) => hits[i] === '1');
        pass.modules[path] = { ran: ran.join(' '), key: moduleKey(prints, print, ran)! };
      }
      if (!pass.modules[file]) return;
      for (const path of raw.reads) if (!pass.modules[path]) pass.reads[path] = prints.hash(path);
      save(file, pass);
    } catch (e) { console.warn(`could not note what ${file} used:`, e); }
  },
};

const { startVitest } = await import('vitest/node');
const vitest = await startVitest('test', todo, { run: true, watch: false, project: projects, reporters: ['default', recorder] });
await vitest?.close();
prints.save();
process.exit(process.exitCode ?? 0);
