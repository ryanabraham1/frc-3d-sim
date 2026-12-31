/**
 * WHICH TESTS DOES AN EDIT AFFECT? — shared by the test runner (`tools/test.ts`), the Vite plugin that marks functions as
 * they run, and `tests/impact.setup.ts`, which writes down what one test file used.
 *
 * Every module is split into its functions. A test file depends on the module-level code of each module it loads, on the
 * functions it really ran, and on the files it read (robot CAD...). Nothing else can change its result, so while all of
 * that is the same as when it last passed there is no need to run it again. Editing one robot's builder re-runs the tests
 * that build that robot; editing a comment re-runs nothing.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import ts from 'typescript';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CACHE = join(ROOT, 'node_modules/.cache/frc-tests');
/** One file per test file, written by the setup file as that test file ends. */
export const RAW = join(CACHE, 'raw');

/** As it was at the start: Vite adds its own variables to a process that runs it. */
const ENV = { ...process.env };

const sha = (data: string | Uint8Array): string => createHash('sha1').update(data).digest('base64url').slice(0, 16);
export const rel = (file: string): string => relative(ROOT, file).replace(/\\/g, '/');
/** Name of a test file's own file in the cache. */
export const cacheName = (testFile: string): string => `${testFile.replace(/^tests\//, '').replace(/\//g, '__')}.json`;

/** A module by its parts. `ids[i]` names the i-th function in source order by its place in the tree, `own[i]` is its code. */
export interface Print { top: string; ids: string[]; own: string[]; env: string[]; assets: string[] }

interface Fn { node: ts.FunctionLikeDeclaration; parent: number; start: number; end: number }

function functionsOf(file: ts.SourceFile): Fn[] {
  const out: Fn[] = [];
  const visit = (node: ts.Node, parent: number): void => {
    let at = parent;
    if (ts.isFunctionLike(node) && (node as ts.FunctionLikeDeclaration).body) {
      const fn = node as ts.FunctionLikeDeclaration;
      at = out.length;
      // What names it (a method's key, a function's name) belongs to the code around it.
      const named = !ts.isArrowFunction(fn) && fn.name ? fn.name.end : fn.getStart(file);
      out.push({ node: fn, parent, start: named, end: fn.end });
    }
    ts.forEachChild(node, (child) => visit(child, at));
  };
  visit(file, -1);
  return out;
}

const parse = (path: string, code: string): ts.SourceFile => ts.createSourceFile(path, code, ts.ScriptTarget.ES2022, true);

/** The source with its comments blanked out (same length). */
function withoutComments(file: ts.SourceFile): string {
  const code = file.text, chars = code.split('');
  const blank = (pos: number): void => {
    for (const r of [...(ts.getLeadingCommentRanges(code, pos) ?? []), ...(ts.getTrailingCommentRanges(code, pos) ?? [])]) for (let i = r.pos; i < r.end; i++) chars[i] = '\u0001';
  };
  const seen = new Set<number>();
  const visit = (node: ts.Node): void => {
    for (const child of node.getChildren(file)) {
      if (child.kind >= ts.SyntaxKind.FirstJSDocNode && child.kind <= ts.SyntaxKind.LastJSDocNode) continue;
      if (child.pos !== child.end || child.kind === ts.SyntaxKind.EndOfFileToken) {
        if (!seen.has(child.pos)) { seen.add(child.pos); blank(child.pos); }
        if (!seen.has(child.end)) { seen.add(child.end); blank(child.end); }
      }
      visit(child);
    }
  };
  visit(file);
  return chars.join('');
}
const tidy = (text: string): string => text.replace(/\r/g, '').replace(/\n[ \t]*\u0001[\u0001\s]*(?=\n)/g, '').replace(/[ \t]*\u0001+/g, '');

export function fingerprint(path: string, code: string): Print {
  const file = parse(path, code), fns = functionsOf(file), text = withoutComments(file);
  const inside: number[][] = [[], ...fns.map(() => [])]; // direct children, [0] = the module itself
  fns.forEach((f, i) => inside[f.parent + 1].push(i));
  const code1 = (from: number, to: number, children: number[]): string => {
    let out = '', at = from;
    for (const c of children) { out += text.slice(at, fns[c].start) + '\u0192'; at = fns[c].end; }
    return sha(tidy(out + text.slice(at, to)));
  };
  const ids: string[] = [];
  fns.forEach((f, i) => { ids[i] = `${f.parent < 0 ? '' : ids[f.parent] + '.'}${inside[f.parent + 1].indexOf(i)}`; });
  const env = new Set<string>();
  for (const m of code.matchAll(/(?<!meta\.)\benv\.([A-Z][A-Z0-9_]*)/g)) env.add(m[1]);
  // Imports that are not modules (JSON, raw text): their content counts as part of this one.
  const assets: string[] = [];
  for (const s of file.statements) if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier)) {
    const spec = s.moduleSpecifier.text.replace(/\?.*$/, '');
    if (spec.startsWith('.') && (/\?/.test(s.moduleSpecifier.text) || (/\.\w+$/.test(spec) && !/\.[cm]?[jt]s$/.test(spec)))) { const f = resolve(dirname(path), spec); if (existsSync(f) && statSync(f).isFile()) assets.push(rel(f)); }
  }
  return { top: code1(0, code.length, inside[0]), ids, own: fns.map((f, i) => code1(f.start, f.end, inside[i + 1])), env: [...env].sort(), assets };
}

/** Print of a module as it is now, remembered by size and time so a check of the whole suite takes a moment. */
export class Prints {
  private readonly file = join(CACHE, 'prints.json');
  private readonly known: Record<string, { stat: string; print?: Print; hash?: string }>;
  private readonly now = new Map<string, string>();
  private dirty = false;
  constructor() {
    try { this.known = JSON.parse(readFileSync(this.file, 'utf8')); } catch { this.known = {}; }
  }
  private entry(path: string): { stat: string; print?: Print; hash?: string } | null {
    const full = resolve(ROOT, path), key = full.replace(/\\/g, '/');
    let stat = this.now.get(key);
    if (stat === undefined) {
      try { const s = statSync(full); stat = s.isDirectory() ? `dir` : `${s.size}:${s.mtimeMs}`; } catch { stat = ''; }
      this.now.set(key, stat);
    }
    if (!stat) return null;
    if (this.known[key]?.stat !== stat || stat === 'dir') { this.known[key] = { stat }; this.dirty = true; }
    return this.known[key];
  }
  /** Look at the files again (they may have been edited while tests ran). */
  refresh(): void { this.now.clear(); }
  module(path: string): Print | null {
    const e = this.entry(path);
    if (!e || e.stat === 'dir') return null;
    return e.print ??= fingerprint(resolve(ROOT, path), readFileSync(resolve(ROOT, path), 'utf8'));
  }
  /** Content of a file, or the names in a folder; '-' when there is nothing there. */
  hash(path: string): string {
    const e = this.entry(path);
    if (!e) return '-';
    return e.hash ??= e.stat === 'dir' ? sha(readdirSync(resolve(ROOT, path)).sort().join('\n')) : sha(readFileSync(resolve(ROOT, path)));
  }
  save(): void {
    if (!this.dirty) return;
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.known));
  }
}

/** What a test file used in one run. `ran` = functions by id, joined. */
export interface Use { modules: Record<string, { ran: string; key: string }>; reads: Record<string, string> }

/** One key for the parts of a module that count for a test which ran the functions `ran`; null when one no longer exists. */
export function moduleKey(prints: Prints, print: Print, ran: readonly string[]): string | null {
  const at = new Map(print.ids.map((id, i) => [id, i]));
  const parts = [print.top];
  for (const id of ran) { const i = at.get(id); if (i === undefined) return null; parts.push(id, print.own[i]); }
  for (const name of print.env) parts.push(`${name}=${ENV[name] ?? ''}`);
  for (const a of print.assets) parts.push(prints.hash(a));
  return sha(parts.join('|'));
}

const MARK = '__ran$';
/** The module with every function noting that it ran. Lines stay where they are, so failures still point at the source. */
export function instrument(path: string, code: string): { code: string; functions: number } {
  const file = parse(path, code), fns = functionsOf(file), edits: { at: number; text: string; order: number }[] = [];
  fns.forEach(({ node }, i) => {
    const body = node.body!, mark = `(${MARK}||${MARK}$())[${i}]=1`;
    if (ts.isBlock(body)) edits.push({ at: body.getStart(file) + 1, text: `${mark};`, order: 0 });
    else { edits.push({ at: body.getStart(file), text: `(${mark},`, order: i + 1 }); edits.push({ at: body.end, text: ')', order: 0 }); }
  });
  edits.sort((a, b) => a.at - b.at || a.order - b.order);
  // `var` and a hoisted function: a circular import can call in before this module's own first line has run.
  let out = `var ${MARK};function ${MARK}$(){return ${MARK}??=((globalThis.__frcRan??={})[${JSON.stringify(rel(path))}]??=new Uint8Array(${fns.length}))}${MARK}$();`, at = 0;
  for (const e of edits) { out += code.slice(at, e.at) + e.text; at = e.at; }
  return { code: out + code.slice(at), functions: fns.length };
}

const contentOf = (path: string): string => sha(readFileSync(resolve(ROOT, path)));
/** Content of each module when it was handed to the tests, and how many functions were marked in it. */
const served = ((globalThis as { __frcServed?: Map<string, { hash: string; functions: number }> }).__frcServed ??= new Map());
/** The print of a module the tests ran, or null when the file has been edited since. */
export function servedPrint(prints: Prints, path: string): Print | null {
  const s = served.get(path), print = s && contentOf(path) === s.hash ? prints.module(path) : null;
  return print && print.ids.length === s!.functions ? print : null;
}

export function impactPlugin(): Plugin {
  return {
    name: 'test-impact',
    enforce: 'pre',
    transform(code, id) {
      const path = id.replace(/\?.*$/, '');
      if (id.includes('?') || !/\.ts$/.test(path) || path.includes('node_modules') || rel(path).startsWith('..')) return;
      if (rel(path) === 'tests/impact.setup.ts') return;
      const marked = instrument(path, code);
      served.set(rel(path), { hash: contentOf(path), functions: marked.functions });
      return { code: marked.code, map: null };
    },
  };
}
