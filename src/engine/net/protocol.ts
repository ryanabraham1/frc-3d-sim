import type { Alliance, FieldPose } from '../coords';
import type { MatchResults, ToastKind } from '../core/season';
import type { ClockState } from '../match/clock';
import type { ScoreState } from '../match/scoreboard';
import type { RobotConfig } from '../robot/config';
import type { RobotCommand } from '../robot/robot';
import type { StartSpot } from '../startPose';
import type { DraftState, RankedMode } from './ranked';
import type { RoomVisibility } from './relayProtocol';

/**
 * Game-level multiplayer protocol (carried inside relay `send`/`msg` envelopes, see relayProtocol.ts),
 * plus the binary snapshot codec the host streams to clients. Pure — unit tested in tests/net.test.ts.
 */

// ───────────────────────────── lobby / setup ─────────────────────────────

export type SlotId = 'red1' | 'red2' | 'red3' | 'blue1' | 'blue2' | 'blue3';
export const SLOTS: SlotId[] = ['red1', 'red2', 'red3', 'blue1', 'blue2', 'blue3'];

export const slotAlliance = (s: SlotId): Alliance => (s.startsWith('red') ? 'red' : 'blue');
export const slotStation = (s: SlotId): number => Number(s.slice(-1));
export const slotId = (a: Alliance, station: number): SlotId => `${a}${station}` as SlotId;
export const slotLabel = (s: SlotId): string => `${slotAlliance(s) === 'red' ? 'Red' : 'Blue'} ${slotStation(s)}`;

export interface LobbyPlayer {
  peerId: string;
  name: string;
  /** Driver station, or null = spectator. */
  slot: SlotId | null;
  team: number;
  host: boolean;
  /** Bumpered footprint (m) of this driver's robot — lets everyone draw it on the placement map. */
  dims?: { length: number; width: number };
  /** Chosen starting position (blue frame); null = the station's preset. */
  spot?: StartSpot | null;
  /** Locked in during the placement phase. */
  ready?: boolean;
  /** Ranked: rating and games played in this mode when the match was made. */
  rating?: number;
  games?: number;
}

/** Ranked match state carried in the lobby. */
export interface RankedLobby {
  mode: RankedMode;
  /** `draft` (bans and picks) → `placing` (start positions) → `playing`. */
  phase: 'draft' | 'placing' | 'playing';
  draft: DraftState;
  /** Milliseconds left on the current turn when the host sent this (clients count down from receipt). */
  turnMs: number;
}

export interface ChatLine {
  /** Sender's display name ('' = system line). */
  from: string;
  text: string;
  /** Alliance colour of the sender's driver station, for tinting. */
  alliance?: Alliance;
}

export const MAX_CHAT_LENGTH = 200;
export const CHAT_HISTORY = 40;

export interface LobbyState {
  room: string;
  hostId: string;
  /** Public rooms appear in the server browser; private ones need the code or an invite link. */
  visibility?: RoomVisibility;
  /** Host-chosen room name shown in the public list. */
  title?: string;
  /** Present for ranked matches: drivers are fixed, robots come from the draft. */
  ranked?: RankedLobby;
  /** Recent lobby chat (oldest first). */
  chat?: ChatLine[];
  seasonId: string;
  players: LobbyPlayer[];
  /** Human players act automatically for every alliance (otherwise drivers press H). */
  autoHumanPlayer: boolean;
  /** Host selects whether all human drivers control their robots during AUTO. */
  manualAuto?: boolean;
  fillBots?: boolean;
  inMatch: boolean;
  /** Starting-position phase: drivers place their robots, then lock in; the match starts when everyone is ready. */
  placing?: boolean;
}

export interface RobotSetup {
  /** Index in MatchSetup.robots — also the Robot id. */
  id: number;
  slot: SlotId;
  alliance: Alliance;
  station: number;
  config: RobotConfig;
  /** Host drives this robot with the season AI; it has no network peer. */
  bot?: boolean;
  autoRoutine: string;
  manualAuto: boolean;
  /** Starting pose (field frame) — the driver's custom spot, or absent for the station preset. */
  start?: FieldPose;
  /** Relay peer id of the driver ('' in singleplayer). */
  peerId: string;
  name: string;
}

export interface MatchSetup {
  seasonId: string;
  seed: number;
  /** Bots filled a lobby's open stations: both alliances run the season's own plan, not the host's singleplayer orders. */
  lobbyBots?: boolean;
  autoHumanPlayer: boolean;
  robots: RobotSetup[];
  /** Every peer taking part (drivers + spectators, incl. host). The host waits for each one's `ready`. */
  peers: string[];
}

// ───────────────────────────── messages ─────────────────────────────

/** [vx, vy, omega, flags, climbLevel (-1 = none), optional scoringLevel (1–4, 0 = none), optional aimTarget (-1 = auto), optional aimVisible mask] */
export type PackedCommand = [number, number, number, number, number, number?, number?, number?];

const F_INTAKE = 1;
const F_SHOOT = 2;
const F_PASS = 4;
const F_DESCEND = 8;
const F_BLOCK = 16;
const F_ALGAE_MODE = 32;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function packCommand(c: RobotCommand): PackedCommand {
  const flags = (c.intake ? F_INTAKE : 0) | (c.shoot ? F_SHOOT : 0) | (c.pass ? F_PASS : 0) | (c.descend ? F_DESCEND : 0) | (c.block ? F_BLOCK : 0) | (c.algaeMode ? F_ALGAE_MODE : 0);
  const packed: PackedCommand = [r3(c.vx), r3(c.vy), r3(c.omega), flags, c.climb ?? -1];
  if (c.scoringLevel !== undefined || c.aimTarget !== undefined || c.aimVisible !== undefined) packed.push(c.scoringLevel ?? 0);
  if (c.aimTarget !== undefined || c.aimVisible !== undefined) packed.push(c.aimTarget ?? -1);
  if (c.aimVisible !== undefined) packed.push(c.aimVisible);
  return packed;
}

export function unpackCommand(p: unknown): RobotCommand | null {
  if (!Array.isArray(p) || p.length < 5 || p.length > 8 || !p.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  if (p.length >= 6 && (!Number.isInteger(p[5]) || p[5] < (p.length >= 7 ? 0 : 1) || p[5] > 4)) return null;
  if (p.length >= 7 && (!Number.isInteger(p[6]) || p[6] < -1 || p[6] > 63)) return null;
  if (p.length === 8 && (!Number.isInteger(p[7]) || p[7] < 0 || p[7] > 0x7fffffff)) return null;
  const [vx, vy, omega, flags, climb] = p as PackedCommand;
  return {
    vx,
    vy,
    omega,
    intake: (flags & F_INTAKE) !== 0,
    shoot: (flags & F_SHOOT) !== 0,
    pass: (flags & F_PASS) !== 0,
    descend: (flags & F_DESCEND) !== 0,
    ...((flags & F_BLOCK) !== 0 ? { block: true } : {}),
    ...((flags & F_ALGAE_MODE) !== 0 ? { algaeMode: true } : {}),
    climb: climb >= 0 ? climb : null,
    ...(p.length >= 6 && p[5] ? { scoringLevel: p[5] } : {}),
    ...(p.length >= 7 ? { aimTarget: p[6] } : {}),
    ...(p.length === 8 ? { aimVisible: p[7] } : {}),
  };
}

export type ClientMsg =
  /** `slot` omitted = keep the current station; null = spectate. */
  | { t: 'lobby-set'; seasonId?: string; slot?: SlotId | null; robot: RobotConfig; autoRoutine: string; manualAuto: boolean }
  /** Placement phase: where this driver wants to start (blue frame; null = preset) and whether they're locked in. */
  | { t: 'place'; spot: StartSpot | null; ready: boolean }
  /** Client finished building its Game and can take snapshots. */
  | { t: 'ready' }
  | { t: 'cmd'; s: number; c: PackedCommand }
  /** Human-player button (e.g. open the CHUTE) for the sender's alliance. `n` = button (1 default). */
  | { t: 'hp'; n?: number }
  /** A snapshot went missing (sequence gap, e.g. dropped by the relay for a slow link): send a keyframe. */
  | { t: 'resync' }
  /** Relay guests, twice a second: the newest snapshot that has arrived, so the host sees a link falling behind. */
  | { t: 'seen'; s: number }
  /** Lobby chat line. */
  | { t: 'chat'; text: string }
  /** Ranked draft: ban or pick this robot id on my turn. */
  | { t: 'draft'; id: string };

export type HostMsg =
  | { t: 'lobby'; lobby: LobbyState }
  | { t: 'start'; setup: MatchSetup }
  /** New authority's setup; clients rebuild their snapshot baseline after a handoff. */
  | { t: 'resume'; setup: MatchSetup; /** The same match, never interrupted: a guest that still has it open ignores this. */ soft?: boolean }
  | { t: 'toast'; msg: string; kind: ToastKind; alliance?: Alliance }
  | { t: 'cue'; text: string; cls?: string }
  | { t: 'to-lobby' }
  | { t: 'notice'; message: string };

// ───────────────────────────── snapshots ─────────────────────────────

export const CLIMB_PHASES = ['none', 'align', 'rise', 'hanging', 'lower'] as const;

export interface RobotNetState {
  id: number;
  /** World (Three.js, y-up) position of the robot origin. */
  x: number;
  y: number;
  z: number;
  /** Field yaw (rad). */
  yaw: number;
  /** Full chassis orientation (world quaternion x, y, z, w) — robots tilt and tip. Absent = level at `yaw`. */
  rot?: [number, number, number, number];
  /** Seconds the robot has been tipped over / wedged off its wheels (0 = fine). */
  tipped?: number;
  turretYaw: number;
  held: number;
  enabled: boolean;
  /** Index into CLIMB_PHASES. */
  climbPhase: number;
  climbLevel: number;
  climbSlot: number | null;
  climbProgress: number;
  /** Mechanism bits: intake=1, pass=2, blocker=4, aim=8, AMP deployment=16, low roof=32, intake out for FUEL while shooting=64. */
  act?: number;
  hood?: number;
  /** Last client command sequence the host applied (for prediction/reconciliation). */
  cmdSeq: number;
}

/** [pieceIndex, state (0 field · 1 held · 2 reserve), owner robot id, tag] */
export type PieceStateEntry = [number, number, number, string | null];

export type NetGameState = 'waiting' | 'countdown' | 'running' | 'paused' | 'results';

export interface SnapshotMeta {
  st: NetGameState;
  /** Pre-match countdown remaining. */
  cd: number;
  /** Match clock: every keyframe, every CLOCK_EVERY-th snapshot, and whenever the period / started / finished flags change. */
  clock?: ClockState;
  /** Piece state changes since the previous snapshot (all pieces in a keyframe). */
  pieces?: PieceStateEntry[];
  /** Orientations of moved non-spherical pieces, [index,x,y,z,w]. */
  rotations?: [number, number, number, number, number][];
  /** Present when changed (always in a keyframe). */
  score?: ScoreState;
  /** Full season rules state (keyframes, or when the state isn't a plain object). */
  rules?: unknown;
  /** Only the top-level keys of the rules state that changed since the previous snapshot. */
  rulesPatch?: Record<string, unknown>;
  /** Changed `[id, state]` entries of rules keys that hold a list of them (per-robot state). */
  rulesEntries?: Record<string, [number, unknown][]>;
  /** Everything that changed in this many snapshots before this one is in it too: losing them needs no keyframe. */
  rep?: number;
  results?: MatchResults;
  /** Keyframe: every field piece position is included. */
  key?: boolean;
}

export interface Snapshot {
  /** Increments by one per snapshot sent; a gap tells the client it missed a delta and needs a keyframe. */
  seq: number;
  /** Host simulation time (s). */
  time: number;
  robots: RobotNetState[];
  /** Moved field pieces: indices + world positions (m), 3 per piece. */
  pieceIdx: number[];
  piecePos: number[];
  meta: SnapshotMeta;
}

/** Bumped whenever the binary layout changes (3: robots carry full orientation + tip timer). */
export const SNAPSHOT_KIND = 3;
/** The clock only drives the HUD timer on clients (whole seconds): ~10 Hz is plenty. */
export const CLOCK_EVERY = 3;
const ROBOT_BYTES = 1 + 9 * 4 + 7 + 4 + 2;
/** Piece positions are sent as int16 millimetres (±32.7 m covers any FRC field). */
export const PIECE_QUANTUM = 0.001;

/** Quaternion components are sent rounded to 1e-4 (and only when that rounded value changes). */
export const ROT_QUANTUM = 1e-4;

export function quantizeRot(v: number): number {
  return Math.round(v / ROT_QUANTUM);
}

export function quantize(v: number): number {
  return Math.max(-32767, Math.min(32767, Math.round(v / PIECE_QUANTUM)));
}

export function encodeSnapshot(s: Snapshot): ArrayBuffer {
  const metaBytes = new TextEncoder().encode(JSON.stringify(s.meta));
  const n = s.pieceIdx.length;
  const size = 1 + 4 + 8 + 1 + s.robots.length * ROBOT_BYTES + 2 + n * 8 + 4 + metaBytes.length;
  const buf = new ArrayBuffer(size);
  const v = new DataView(buf);
  let o = 0;
  v.setUint8(o, SNAPSHOT_KIND);
  o += 1;
  v.setUint32(o, s.seq >>> 0, true);
  o += 4;
  v.setFloat64(o, s.time, true);
  o += 8;
  v.setUint8(o, s.robots.length);
  o += 1;
  for (const r of s.robots) {
    v.setUint8(o, r.id);
    o += 1;
    const q = r.rot ?? [0, Math.sin(r.yaw / 2), 0, Math.cos(r.yaw / 2)];
    for (const f of [r.x, r.y, r.z, r.yaw, r.turretYaw, ...q]) {
      v.setFloat32(o, f, true);
      o += 4;
    }
    v.setUint8(o++, Math.round(Math.max(0, Math.min(25.5, r.tipped ?? 0)) * 10));
    v.setUint8(o++, Math.min(255, r.held));
    v.setUint8(o++, r.enabled ? 1 : 0);
    v.setUint8(o++, r.climbPhase);
    v.setUint8(o++, r.climbLevel);
    v.setInt8(o++, r.climbSlot ?? -1);
    v.setUint8(o++, Math.round(Math.max(0, Math.min(1, r.climbProgress)) * 255));
    v.setUint32(o, r.cmdSeq >>> 0, true);
    o += 4;
    v.setUint8(o++, (r.act ?? 0) & 0xff);
    v.setUint8(o++, Math.round(Math.max(0, Math.min(127, ((r.hood ?? 0) * 180) / Math.PI)) * 2));
  }
  v.setUint16(o, n, true);
  o += 2;
  for (let i = 0; i < n; i++) {
    v.setUint16(o, s.pieceIdx[i], true);
    v.setInt16(o + 2, quantize(s.piecePos[i * 3]), true);
    v.setInt16(o + 4, quantize(s.piecePos[i * 3 + 1]), true);
    v.setInt16(o + 6, quantize(s.piecePos[i * 3 + 2]), true);
    o += 8;
  }
  v.setUint32(o, metaBytes.length, true);
  o += 4;
  new Uint8Array(buf, o).set(metaBytes);
  return buf;
}

export function decodeSnapshot(buf: ArrayBuffer): Snapshot | null {
  const v = new DataView(buf);
  if (buf.byteLength < 20 || v.getUint8(0) !== SNAPSHOT_KIND) return null;
  let o = 1;
  const seq = v.getUint32(o, true);
  o += 4;
  const time = v.getFloat64(o, true);
  o += 8;
  const nr = v.getUint8(o);
  o += 1;
  const robots: RobotNetState[] = [];
  for (let i = 0; i < nr; i++) {
    const id = v.getUint8(o);
    o += 1;
    const f: number[] = [];
    for (let k = 0; k < 9; k++, o += 4) f.push(v.getFloat32(o, true));
    const tipped = v.getUint8(o++) / 10;
    const held = v.getUint8(o++);
    const enabled = v.getUint8(o++) === 1;
    const climbPhase = v.getUint8(o++);
    const climbLevel = v.getUint8(o++);
    const slot = v.getInt8(o++);
    const climbProgress = v.getUint8(o++) / 255;
    const cmdSeq = v.getUint32(o, true);
    o += 4;
    const act = v.getUint8(o++);
    const hood = ((v.getUint8(o++) / 2) * Math.PI) / 180;
    robots.push({ id, x: f[0], y: f[1], z: f[2], yaw: f[3], rot: [f[5], f[6], f[7], f[8]], tipped, turretYaw: f[4], held, enabled, climbPhase, climbLevel, climbSlot: slot < 0 ? null : slot, climbProgress, cmdSeq, act, hood });
  }
  const n = v.getUint16(o, true);
  o += 2;
  const pieceIdx: number[] = new Array(n);
  const piecePos: number[] = new Array(n * 3);
  for (let i = 0; i < n; i++) {
    pieceIdx[i] = v.getUint16(o, true);
    piecePos[i * 3] = v.getInt16(o + 2, true) * PIECE_QUANTUM;
    piecePos[i * 3 + 1] = v.getInt16(o + 4, true) * PIECE_QUANTUM;
    piecePos[i * 3 + 2] = v.getInt16(o + 6, true) * PIECE_QUANTUM;
    o += 8;
  }
  const len = v.getUint32(o, true);
  o += 4;
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o, len))) as SnapshotMeta;
  return { seq, time, robots, pieceIdx, piecePos, meta };
}
