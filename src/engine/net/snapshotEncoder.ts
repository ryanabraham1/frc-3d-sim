import type { GamePiecePool, PieceState } from '../gamepiece/pool';
import type { MatchClock } from '../match/clock';
import type { Scoreboard } from '../match/scoreboard';
import type { Robot } from '../robot/robot';
import type { MatchResults, SeasonRules } from '../core/season';
import {
  encodeSnapshot,
  quantize,
  quantizeRot,
  CLOCK_EVERY,
  ROT_QUANTUM,
  type NetGameState,
  type PieceStateEntry,
  type SnapshotMeta,
} from './protocol';

/** A changed score goes out with every this-many-th snapshot (10-15 Hz). */
const SCORE_EVERY = 3;
/**
 * Whatever changes is sent again in this many of the following snapshots. Snapshots travel unreliably; a guest that loses
 * up to this many in a row still ends up with everything, without a 12 KB keyframe for all (itself a dozen packets that
 * can get lost). What keeps moving is in every snapshot anyway, so the repeats cost little. Four cover a ~100 ms Wi-Fi stall.
 */
export const REPEATS = 4;
/** 0.1 mm / 0.006 degrees: full-precision floats were most of a season's state. */
const rounded = (_key: string, v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);
const isEntries = (v: unknown): v is [number, unknown][] =>
  Array.isArray(v) && v.length > 0 && v.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === 'number' && !!e[1] && typeof e[1] === 'object');
const STATE_CODE: Record<PieceState, number> = { field: 0, held: 1, reserve: 2 };

/** What a snapshot is built from: the match authority's world, on the page or in the simulation worker. */
export interface SnapshotSource {
  readonly pool: GamePiecePool;
  readonly robots: Robot[];
  readonly clock: MatchClock;
  readonly score: Scoreboard;
  readonly rules: SeasonRules;
  readonly netState: NetGameState;
  readonly countdownLeft: number;
  readonly lastResults: MatchResults | null;
}

/**
 * Builds snapshots: robots every time, only moved pieces, piece state/score/rules only when changed. Touches no network
 * or DOM, so it runs wherever the match does.
 */
export class SnapshotEncoder {
  private readonly lastQ: Int16Array;
  private readonly lastRot: Int16Array;
  private lastScore = '';
  /** Repeats left for the score: as many as reach past REPEATS lost snapshots. */
  private scoreLeft = 0;
  /** Each part of the rules state as last sent, and how many repeats it has left. */
  private readonly sentRules = new Map<string, { json: string; left: number }>();
  /** Repeats left for each piece's pose and state. */
  private readonly poseLeft: Uint8Array;
  private readonly stateLeft: Uint8Array;
  private seq = 0;
  private lastClockPhase = '';
  private forceKey = true;

  constructor(
    private readonly src: SnapshotSource,
    /** Pieces whose state changed since the last snapshot. */
    private readonly takeChanges: () => number[] = () => src.pool.takeChanges(),
  ) {
    this.lastQ = new Int16Array(src.pool.count * 3).fill(-32768);
    this.lastRot = new Int16Array(src.pool.count * 4).fill(-32768);
    this.poseLeft = new Uint8Array(src.pool.count);
    this.stateLeft = new Uint8Array(src.pool.count);
  }

  /** Force the next snapshot to carry everything (e.g. a client just (re)built its world). */
  requestKeyframe(): void {
    this.forceKey = true;
  }

  /** Build one snapshot. `time` = host sim time (s); `ack` = the last command sequence applied for a robot. */
  encode(time: number, ack: (robotId: number) => number): ArrayBuffer {
    const { pool, robots, score, rules, clock } = this.src;
    const key = this.forceKey;
    this.forceKey = false;

    // The first snapshot is a keyframe nobody can do without: what is new in it needs no repeating.
    const repeats = this.seq ? REPEATS : 0;
    const changed = this.takeChanges();
    const changedSet = new Set(changed);
    const pieces: PieceStateEntry[] = [];
    const { poseLeft, stateLeft } = this;
    for (let i = 0; i < pool.count; i++) {
      const isNew = changedSet.has(i);
      if (key || isNew || stateLeft[i]) pieces.push([i, STATE_CODE[pool.state[i]], pool.owner[i], pool.tag[i]]);
      stateLeft[i] = isNew ? repeats : Math.max(0, stateLeft[i] - 1);
    }

    const pieceIdx: number[] = [];
    const piecePos: number[] = [];
    const rotations: [number, number, number, number, number][] = [];
    const { lastQ, lastRot } = this;
    for (let i = 0; i < pool.count; i++) {
      if (pool.state[i] !== 'field') continue;
      const body = pool.bodies[i];
      const isNew = changedSet.has(i);
      const again = key || poseLeft[i] > 0;
      // Every field piece is compared with what was last sent (never skipped as "asleep": that flag is not
      // proof a body hasn't moved), so clients always see pieces where the host has them.
      const p = body.translation();
      const qx = quantize(p.x);
      const qy = quantize(p.y);
      const qz = quantize(p.z);
      const k = i * 3;
      let moved = isNew || lastQ[k] !== qx || lastQ[k + 1] !== qy || lastQ[k + 2] !== qz;
      let rot: [number, number, number, number, number] | null = null;
      if (pool.specAt(i).shape === 'tube') {
        // Tubes (not round) also need their orientation — but only when it changed.
        const q = body.rotation();
        const r = i * 4;
        const a = quantizeRot(q.x);
        const b = quantizeRot(q.y);
        const c = quantizeRot(q.z);
        const d = quantizeRot(q.w);
        const turned = isNew || lastRot[r] !== a || lastRot[r + 1] !== b || lastRot[r + 2] !== c || lastRot[r + 3] !== d;
        if (turned || again) {
          lastRot[r] = a;
          lastRot[r + 1] = b;
          lastRot[r + 2] = c;
          lastRot[r + 3] = d;
          rot = [i, a * ROT_QUANTUM, b * ROT_QUANTUM, c * ROT_QUANTUM, d * ROT_QUANTUM];
          moved ||= turned;
        }
      }
      poseLeft[i] = moved ? repeats : Math.max(0, poseLeft[i] - 1);
      if (!moved && !again) continue;
      lastQ[k] = qx;
      lastQ[k + 1] = qy;
      lastQ[k + 2] = qz;
      pieceIdx.push(i);
      piecePos.push(p.x, p.y, p.z);
      if (rot) rotations.push(rot);
    }

    const meta: SnapshotMeta = { st: this.src.netState, cd: this.src.countdownLeft, rep: REPEATS };
    const ck = clock.snapshot();
    const phase = `${ck.i}:${ck.s}:${ck.f}`;
    if (key || phase !== this.lastClockPhase || (this.seq + 1) % CLOCK_EVERY === 0) {
      meta.clock = { ...ck, ep: Math.round(ck.ep * 1000) / 1000, e: Math.round(ck.e * 1000) / 1000 };
      this.lastClockPhase = phase;
    }
    if (rotations.length) meta.rotations = rotations;
    if (key) meta.key = true;
    if (pieces.length) meta.pieces = pieces;
    const sc = score.snapshot();
    const scJson = JSON.stringify(sc);
    // In 2026 the score changes with nearly every snapshot and was a third of the stream: 10 Hz is plenty for a scoreboard.
    const news = scJson !== this.lastScore;
    // The last change is repeated; while the score keeps changing the next one does that job.
    if (key || (this.seq % SCORE_EVERY === 0 && (news || this.scoreLeft > 0))) {
      meta.score = sc;
      this.scoreLeft = news ? Math.ceil(REPEATS / SCORE_EVERY) : this.scoreLeft - 1;
      this.lastScore = scJson;
    }
    if (rules.netState) this.addRules(meta, rules.netState(), key);
    if (this.src.netState === 'results' && this.src.lastResults) meta.results = this.src.lastResults;

    return encodeSnapshot({
      seq: ++this.seq,
      time,
      robots: robots.map((r) => r.netState(ack(r.id))),
      pieceIdx,
      piecePos,
      meta,
    });
  }

  /**
   * Season rules state: a plain object is diffed per top-level key so a constantly-changing field (e.g. a
   * swinging cage) doesn't resend the rest (e.g. every scored piece) 30 times a second. A field that lists something per
   * robot, `[id, state]`, is diffed per robot as well.
   */
  private addRules(meta: SnapshotMeta, rs: unknown, key: boolean): void {
    if (!rs || typeof rs !== 'object' || Array.isArray(rs)) {
      const json = JSON.stringify(rs, rounded);
      if (key || this.due('', json)) meta.rules = JSON.parse(json);
      return;
    }
    const full: Record<string, unknown> = {};
    const patch: Record<string, unknown> = {};
    const entryPatch: Record<string, [number, unknown][]> = {};
    for (const [k, v] of Object.entries(rs)) {
      if (isEntries(v)) {
        const jsons = v.map((e) => JSON.stringify(e, rounded));
        // Someone added or removed: the list itself is news.
        const whole = this.due(`${k}#`, v.map((e) => e[0]).join());
        const some = jsons.filter((json, i) => this.due(`${k}#${v[i][0]}`, json));
        if (key) full[k] = JSON.parse(`[${jsons.join()}]`);
        else if (whole) patch[k] = JSON.parse(`[${jsons.join()}]`);
        else if (some.length) entryPatch[k] = JSON.parse(`[${some.join()}]`);
        continue;
      }
      const json = JSON.stringify(v, rounded);
      const due = this.due(k, json);
      if (json === undefined) continue;
      if (key) full[k] = JSON.parse(json);
      else if (due) patch[k] = JSON.parse(json);
    }
    if (key) meta.rules = full;
    else {
      if (Object.keys(patch).length) meta.rulesPatch = patch;
      if (Object.keys(entryPatch).length) meta.rulesEntries = entryPatch;
    }
  }

  /** Is this part of the rules state to be sent now: it changed, or did within the last REPEATS snapshots? */
  private due(part: string, json: string): boolean {
    const was = this.sentRules.get(part);
    if (!was || was.json !== json) {
      this.sentRules.set(part, { json, left: this.seq ? REPEATS : 0 });
      return true;
    }
    return was.left > 0 && was.left-- > 0;
  }
}
