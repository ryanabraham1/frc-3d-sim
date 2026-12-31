import { it } from 'vitest';

/**
 * `it` for one share of a suite too long for a single file: registers every `of`-th test, starting at `part` (from 1).
 * Vitest gives each file to one core, so the longest file is the shortest a whole run can be. Write the suite as a function
 * and call it with parts 1..of from as many `*.test.ts` files.
 */
export function shardIt(part: number, of: number): (name: string, run: () => void | Promise<void>, timeout?: number) => void {
  let n = 0;
  return (name, run, timeout) => { if (n++ % of === part - 1) it(name, run, timeout); };
}
