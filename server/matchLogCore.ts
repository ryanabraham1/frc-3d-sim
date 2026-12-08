/**
 * Runtime-neutral half of the dev match-log upload (docs/MATCH-LOGS.md): validation and rate limits, used by the Node
 * server (server/matchLogs.ts) and the solo leaderboard's limiter, so no node:fs / node:http imports here. No parameter properties: `node server/index.ts` runs in strip-only mode.
 */

export const MAX_GZ_BYTES = 8 * 1024 * 1024;
export const MAX_TEXT_BYTES = 64 * 1024 * 1024;
/** Per IP: uploads allowed in a sliding hour. A real player produces a handful. */
export const PER_HOUR = 30;

export interface LogMeta {
  season: string;
  mode: string;
  seed: number;
  frames: number;
  humanRobots: number;
  archetypes: string[];
  totals: unknown;
}

export interface MatchLogStore {
  readonly persistent: boolean;
  /** `key` is the client's idempotency key (retries overwrite instead of duplicating). */
  save(key: string, gz: Uint8Array, meta: LogMeta): Promise<void>;
}

/** Pull the metadata out of a log, rejecting anything that isn't one of ours. */
export function parseLog(text: string): LogMeta | null {
  const lines = text.split('\n');
  let header: { type?: string; version?: number; seasonId?: string; mode?: string; seed?: number; robots?: { archetype?: { label?: string } }[] };
  try {
    header = JSON.parse(lines[0]);
  } catch {
    return null;
  }
  if (header.type !== 'header' || header.version !== 1 || typeof header.seasonId !== 'string' || !/^[\w-]{1,40}$/.test(header.seasonId)) return null;
  let end: { frames?: number; humans?: number; totals?: unknown } = {};
  for (let i = lines.length - 1; i >= 0 && i > lines.length - 6; i--) {
    if (lines[i].startsWith('{"type":"end"')) {
      try { end = JSON.parse(lines[i]); } catch { /* partial log */ }
      break;
    }
  }
  return {
    season: header.seasonId,
    mode: String(header.mode ?? '').slice(0, 20),
    seed: Number(header.seed) || 0,
    frames: Number(end.frames) || 0,
    humanRobots: Number(end.humans) || 0,
    archetypes: [...new Set((header.robots ?? []).map((r) => String(r.archetype?.label ?? 'unknown').slice(0, 60)))],
    totals: end.totals,
  };
}

export const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.jsonl\.gz$/;

/** Sliding-hour upload count per IP. */
export class UploadLimiter {
  private readonly hits = new Map<string, number[]>();
  limited(ip: string, now = Date.now()): boolean {
    const recent = (this.hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= PER_HOUR) {
      this.hits.set(ip, recent);
      return true;
    }
    recent.push(now);
    this.hits.set(ip, recent);
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (!v.some((t) => now - t < 3_600_000)) this.hits.delete(k);
    return false;
  }
}

export function corsHeaders(allowOrigin = '*'): Record<string, string> {
  return { 'access-control-allow-origin': allowOrigin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' };
}

/** Validate a received upload (`text` = the gunzipped body, null when it wasn't gzip or was too big) and store it. */
export async function storeUpload(store: MatchLogStore, name: string, gz: Uint8Array, text: string | null, log?: (msg: string) => void): Promise<{ status: number; body: string }> {
  const meta = text === null ? null : parseLog(text);
  if (!meta) return { status: 400, body: 'not a match log' };
  try {
    await store.save(name, gz, meta);
    return { status: 204, body: '' };
  } catch (e) {
    log?.(`match log not saved: ${(e as Error).message}`);
    return { status: 502, body: 'storage error' };
  }
}
