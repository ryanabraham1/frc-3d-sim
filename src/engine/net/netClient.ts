import { DEFAULT_ICE_SERVERS, DirectTransport } from './directTransport';
import { Emitter } from '../core/events';
import type { Outcome, RankedMode } from './ranked';
import { cleanClientId, CLOSE_LEAVE, MAX_BINARY_BACKLOG, RECONNECT_GRACE_MS, RELAY_PATH, type RelayEvent, type RelayRequest, type RoomListing, type RoomMeta } from './relayProtocol';

type Ev<K extends RelayEvent['op']> = Omit<Extract<RelayEvent, { op: K }>, 'op'>;

export interface NetClientEvents {
  /** JSON game message from another peer (clients only ever hear from the host). */
  msg: { from: string; data: unknown };
  /** Binary frame from the host (snapshots). */
  binary: ArrayBuffer;
  transport: { directPeers: number };
  'peer-joined': { peerId: string; name: string };
  'peer-left': { peerId: string };
  /** Host only: a client's connection dropped (it may come back). */
  'peer-lost': { peerId: string };
  /** Host only: a dropped client is back. */
  'peer-back': { peerId: string };
  /** Clients: the host's connection dropped / came back. */
  'host-lost': Record<string, never>;
  'host-back': Record<string, never>;
  'host-changed': Ev<'host-changed'>;
  /** Public room list (reply to `list()`). */
  rooms: { rooms: RoomListing[] };
  queued: Ev<'queued'>;
  'queue-status': Ev<'queue-status'>;
  unqueued: Ev<'unqueued'>;
  matched: Ev<'matched'>;
  profile: Ev<'profile'>;
  leaderboard: Ev<'leaderboard'>;
  rating: Ev<'rating'>;
  /** Relay error not tied to a pending create/join (e.g. a refused ranked search). */
  'relay-error': { message: string };
  /** Our connection dropped; trying to resume the same seat. */
  reconnecting: Record<string, never>;
  /** Resumed after a drop. */
  reconnected: Record<string, never>;
  /** Connection or room ended for good. */
  closed: { reason: string };
}

/** Thrown for an answer from the relay (as opposed to a network failure). */
class RelayError extends Error {}

/** Host: first retry of a failed or dropped direct link (ms), doubling up to DIRECT_RETRY_MAX_MS. */
const DIRECT_RETRY_MS = 2000;
const DIRECT_RETRY_MAX_MS = 30000;
/** A ping unanswered for this long means the connection is dead (ms). */
const PING_TIMEOUT_MS = 10000;
/** TURN credentials last hours, tabs stay open for days: fetch them again after this long (ms). */
const ICE_REFRESH_MS = 2 * 3600 * 1000;
/** Game messages that may cross a direct link while the relay is unreachable (normally they keep to the ordered relay). */
const DIRECT_FROM_GUEST = new Set(['cmd', 'ready', 'resync', 'hp']);
const DIRECT_FROM_HOST = new Set(['toast', 'cue']);

/** A guest's seat in a running match, kept over a page reload (same tab only). */
export interface SavedSeat { url: string; room: string; token: string; peerId: string; at: number; commandSeq: number }
const SEAT_KEY = 'frc-sim-seat';

/** The relay's ICE endpoint (TURN credentials when configured): wss://relay/ws → https://relay/ice. */
export function iceUrl(relayUrl: string): string | null {
  try {
    const u = new URL(relayUrl);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    u.pathname = '/ice';
    u.search = '';
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Browser WebSocket client for the relay (server/relay.ts). One instance lives across menu ↔ match so
 * a lobby survives between matches. A dropped connection is resumed automatically (same peer id) for up
 * to the relay's grace period.
 */
export class NetClient extends Emitter<NetClientEvents> {
  peerId = '';
  hostId = '';
  room = '';
  /** True while a dropped connection is being resumed. */
  reconnecting = false;
  private token = '';
  private readonly peers = new Set<string>();
  private snapshotRoute = '';
  private readonly direct = new DirectTransport(
    (to, data) => this.raw({ op: 'signal', to, data }),
    (from, data) => {
      if (data instanceof ArrayBuffer) { if (!this.isHost && from === this.hostId) this.emit('binary', data); }
      else {
        try {
          const msg = JSON.parse(data);
          if (this.isHost ? this.peers.has(from) && DIRECT_FROM_GUEST.has(msg?.t) : from === this.hostId && DIRECT_FROM_HOST.has(msg?.t)) this.emit('msg', { from, data: msg });
        } catch { /* malformed direct message */ }
      }
    },
    (peer, wasOpen) => {
      // Behind a strict NAT every retry fails: asking for a 12 KB keyframe each time only slowed the relay stream it stays on.
      if (wasOpen && this.room && !this.isHost) this.raw({ op: 'send', data: { t: 'resync' } });
      if (this.isHost) this.scheduleDirectRetry(peer);
      this.emit('transport', { directPeers: this.direct.peers.length });
    },
  );
  private readonly directRetries = new Map<string, { attempts: number; timer: ReturnType<typeof setTimeout> | null }>();
  private iceLoadedFor = '';
  private iceLoadedAt = 0;

  /**
   * Host: a direct link that failed to negotiate or dropped mid-match is offered again with backoff, instead of leaving
   * that player on the relay (TCP: every lost packet stalls the stream) for the rest of the session.
   */
  private scheduleDirectRetry(peer: string): void {
    const r = this.directRetries.get(peer) ?? { attempts: 0, timer: null };
    this.directRetries.set(peer, r);
    if (this.direct.isOpen(peer)) {
      r.attempts = 0;
      return;
    }
    if (r.timer || !this.direct.available) return;
    const delay = Math.min(DIRECT_RETRY_MAX_MS, DIRECT_RETRY_MS * 2 ** r.attempts);
    r.attempts++;
    r.timer = setTimeout(() => {
      r.timer = null;
      if (this.isHost && this.connected && this.peers.has(peer) && !this.direct.has(peer)) void this.direct.offer(peer);
    }, delay);
  }

  private clearDirectRetries(): void {
    for (const r of this.directRetries.values()) if (r.timer) clearTimeout(r.timer);
    this.directRetries.clear();
  }

  /** TURN lets players behind strict NATs connect directly; without it (or if the fetch fails) STUN only. */
  private async loadIceServers(relayUrl: string): Promise<void> {
    const url = iceUrl(relayUrl);
    if (!url || (this.iceLoadedFor === url && performance.now() - this.iceLoadedAt < ICE_REFRESH_MS) || typeof fetch === 'undefined') return;
    this.iceLoadedFor = url;
    this.iceLoadedAt = performance.now();
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      const body = res.ok ? (await res.json()) as { iceServers?: RTCIceServer[] } : null;
      if (Array.isArray(body?.iceServers) && body.iceServers.length) this.direct.setIceServers([...body.iceServers, ...DEFAULT_ICE_SERVERS]);
    } catch {
      this.iceLoadedFor = '';
    }
  }

  /** Number of direct host/client links; zero means game traffic uses the relay. */
  get directPeerCount(): number { return this.direct.peers.length; }
  /** Host: every guest has an open direct link, so nothing in the match goes over the relay. */
  get allDirect(): boolean { return this.peers.size > 0 && [...this.peers].every((p) => this.direct.isOpen(p)); }
  get directSupported(): boolean { return this.direct.available; }
  /** Is there an open direct link to this peer (for a guest: the host)? */
  hasDirect(peerId: string): boolean { return this.direct.isOpen(peerId); }

  /**
   * Can game traffic flow? A direct link keeps carrying commands and snapshots while the relay socket is being resumed, so
   * a relay hiccup doesn't stop the match for players who don't need the relay.
   */
  get gameLinked(): boolean {
    return this.connected || (!!this.room && (this.isHost ? this.direct.peers.length > 0 : this.direct.isOpen(this.hostId)));
  }

  /** Driver-command numbers never restart while this seat is held, even over a page reload: the host ignores any that aren't newer. */
  private commandSeq = 0;
  nextCommandSeq(): number { return ++this.commandSeq; }

  /** Host: relay guests too far behind to be sent more snapshots for now (see HostSync). */
  private readonly heldBack = new Set<string>();
  holdRelaySnapshots(peerId: string, hold: boolean): void {
    if (hold) this.heldBack.add(peerId); else this.heldBack.delete(peerId);
  }

  private resetDirect(): void {
    this.clearDirectRetries();
    this.direct.close();
    this.peers.clear();
    this.heldBack.clear();
    this.snapshotRoute = '';
  }
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  /** When the oldest ping with nothing heard since was sent (null: the relay has answered). */
  private unansweredSince: number | null = null;
  private pingId = 0;
  private sentPingAt = 0;
  rttMs = 0;
  /** Cancel asynchronous retries when a player leaves or starts another connection. */
  private generation = 0;
  /** A seat I abandoned while offline; the relay is told at the next chance. */
  private forget: { room: string; token: string } | null = null;
  /** Per-tab identity so a fresh join replaces a ghost left by this tab's previous page. */
  private readonly clientId: string = (() => {
    const fresh = () => Array.from({ length: 16 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
    try {
      const KEY = 'frc-sim-tab';
      const saved = cleanClientId(sessionStorage.getItem(KEY));
      if (saved) return saved;
      const id = fresh();
      sessionStorage.setItem(KEY, id);
      return id;
    } catch {
      return fresh();
    }
  })();
  private connecting: Promise<void> | null = null;
  private url = '';
  private ws: WebSocket | null = null;
  private pending: { resolve: (e: RelayEvent) => void; reject: (err: Error) => void } | null = null;
  private closedReason: string | null = null;
  /**
   * Dev aid: simulated round-trip latency in ms (`?netlag=200` in the page URL). Half is added to each
   * direction; constant delay keeps ordering.
   */
  readonly lagMs: number = (() => {
    try {
      return Math.max(0, Number(new URLSearchParams(location.search).get('netlag')) || 0);
    } catch {
      return 0;
    }
  })();

  /**
   * Dev aid: periodic link stalls, `?netstall=100:524` holds traffic for 100 ms every 524 ms (the pattern a Mac's Wi-Fi
   * shows while AWDL hops channels). Held messages are released in order, as TCP would.
   */
  private readonly held: { at: number; fn: () => void }[] = [];
  private readonly stall: { ms: number; every: number } | null = (() => {
    try {
      const [ms, every] = (new URLSearchParams(location.search).get('netstall') ?? '').split(':').map(Number);
      return ms > 0 && every > ms ? { ms, every } : null;
    } catch {
      return null;
    }
  })();

  constructor() {
    super();
    // Closing the tab is a deliberate leave: don't make the room wait out the reconnect window.
    if (typeof window !== 'undefined') window.addEventListener('pagehide', () => {
      // A guest reloading mid-match keeps the seat (as after a dropped connection) and takes it back when the page returns.
      if (this.keepSeatOnReload && this.saveSeat()) return;
      this.ws?.close(CLOSE_LEAVE, 'leave');
    });
  }

  /** Set by the lobby while a match runs. */
  keepSeatOnReload = false;

  private saveSeat(): boolean {
    if (this.isHost || !this.room || !this.token) return false; // a host's simulation dies with its page
    try {
      sessionStorage.setItem(SEAT_KEY, JSON.stringify({ url: this.url, room: this.room, token: this.token, peerId: this.peerId, at: Date.now(), commandSeq: this.commandSeq } satisfies SavedSeat));
      return true;
    } catch {
      return false;
    }
  }

  /** The seat this tab held before it was reloaded, if the relay is still keeping it. Reading it uses it up. */
  static takeSavedSeat(): SavedSeat | null {
    try {
      const raw = sessionStorage.getItem(SEAT_KEY);
      sessionStorage.removeItem(SEAT_KEY);
      const seat = JSON.parse(raw ?? 'null') as SavedSeat | null;
      return seat && seat.url && seat.room && seat.token && seat.peerId && Date.now() - seat.at < RECONNECT_GRACE_MS - 3000 ? seat : null;
    } catch {
      return null;
    }
  }

  /** Sit back down in a seat kept over a reload. */
  async resumeSeat(seat: SavedSeat): Promise<void> {
    await this.connect(seat.url);
    const ev = await this.request({ op: 'rejoin', room: seat.room, token: seat.token });
    if (ev.op !== 'joined') throw new Error('Unexpected relay reply');
    this.room = ev.room;
    this.peerId = ev.peerId;
    this.hostId = ev.hostId;
    this.token = ev.token;
    this.commandSeq = seat.commandSeq ?? 0;
    this.askForDirect();
  }

  /** Guest back on the relay without a direct link: the host may still believe in the old one. */
  private askForDirect(): void {
    if (!this.isHost && this.direct.available && !this.direct.isOpen(this.hostId)) this.raw({ op: 'signal', to: this.hostId, data: { renew: true } });
  }

  private later(fn: () => void): void {
    if (!this.lagMs && !this.stall) return fn();
    const now = performance.now();
    const phase = this.stall ? now % this.stall.every : Infinity;
    const wait = this.lagMs / 2 + (this.stall && phase < this.stall.ms ? this.stall.ms - phase : 0);
    // One queue, so messages can't pass each other when a stall gives them different delays.
    this.held.push({ at: now + wait, fn });
    setTimeout(() => {
      const t = performance.now();
      while (this.held.length && this.held[0].at <= t + 1) this.held.shift()!.fn();
    }, wait);
  }

  /** Relay URL: VITE_RELAY_URL if set at build time, else /ws on the page's own host. */
  static defaultUrl(): string {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_RELAY_URL;
    if (env) return env;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}${RELAY_PATH}`;
  }

  get isHost(): boolean {
    return !!this.room && !!this.peerId && this.peerId === this.hostId;
  }

  /** In a room with a live socket. */
  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN && !!this.room;
  }

  /** Socket open (in a room or not) — enough to ask for the room list. */
  get open(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /** Check relay readiness using the same WebSocket transport as create/join. */
  static probe(url: string, timeoutMs = 30000): Promise<boolean> {
    return new Promise((resolve) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        resolve(false);
        return;
      }
      let settled = false;
      const finish = (ready: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ws.onopen = ws.onerror = ws.onclose = null;
        try { ws.close(); } catch { /* already closed */ }
        resolve(ready);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      ws.onopen = () => finish(true);
      ws.onerror = () => finish(false);
      ws.onclose = () => finish(false);
    });
  }

  /** Open a socket (replacing any existing one). */
  async connect(url: string, timeoutMs = 15000): Promise<void> {
    this.close();
    this.closedReason = null;
    this.url = url;
    void this.loadIceServers(url);
    await this.openSocket(url, timeoutMs);
    this.flushForget();
  }

  /** Reuse the open socket if it is already on `url` and idle; otherwise connect (concurrent callers share one attempt). */
  ensureConnected(url: string): Promise<void> {
    if (this.open && this.url === url) return Promise.resolve();
    if (this.connecting && this.url === url) return this.connecting;
    const attempt = this.connect(url).finally(() => {
      if (this.connecting === attempt) this.connecting = null;
    });
    this.connecting = attempt;
    return attempt;
  }

  private async openSocket(url: string, timeoutMs: number): Promise<void> {
    const generation = this.generation;
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    await new Promise<void>((resolve, reject) => {
      const fail = () => {
        clearTimeout(t);
        ws.onopen = ws.onerror = ws.onclose = null;
        if (this.ws === ws) this.ws = null;
        try { ws.close(); } catch { /* already closed */ }
        reject(new Error(`Could not reach relay at ${url}`));
      };
      const t = setTimeout(fail, timeoutMs);
      ws.onopen = () => { clearTimeout(t); resolve(); };
      ws.onerror = fail;
      ws.onclose = fail;
    });
    // Install listeners only for the current socket (a cancelled connection may open late).
    if (this.ws !== ws || generation !== this.generation) { ws.close(CLOSE_LEAVE, 'leave'); throw new Error('Connection cancelled'); }
    ws.onmessage = (e) => {
      this.unansweredSince = null;
      this.later(() => { if (this.ws === ws) this.onMessage(e); });
    };
    ws.onclose = () => this.onSocketClosed(ws);
    ws.onerror = () => { ws.close(); this.onSocketClosed(ws); };
    this.stopHeartbeat();
    this.unansweredSince = null;
    this.heartbeat = setInterval(() => {
      if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      const now = performance.now();
      // Count from an unanswered ping, not from the last message: a hidden tab's timer may fire once a minute, and going by
      // silence alone it dropped a healthy connection on every beat.
      if (this.unansweredSince !== null && now - this.unansweredSince >= PING_TIMEOUT_MS) {
        // The close handshake can stall on a dead link; detach it and reconnect immediately.
        ws.close(); this.onSocketClosed(ws); return;
      }
      this.unansweredSince ??= now;
      this.sentPingAt = now;
      void this.loadIceServers(this.url);
      this.raw({ op: 'ping', id: ++this.pingId });
    }, 2000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }

  private onSocketClosed(ws: WebSocket): void {
    if (this.ws !== ws) return;
    this.ws = null;
    // Open direct links stay: they don't run through the relay (`finish` closes them if the seat is lost).
    this.snapshotRoute = '';
    this.stopHeartbeat();
    this.pending?.reject(new Error(this.closedReason ?? 'Disconnected from relay'));
    this.pending = null;
    // A drop while seated in a room is resumed in the background; anything else ends here.
    if (this.closedReason === null && this.room && this.token && !this.reconnecting) {
      void this.resume();
      return;
    }
    if (this.reconnecting) return;
    this.finish(this.closedReason ?? 'Disconnected from relay');
  }

  private finish(reason: string): void {
    this.room = '';
    this.resetDirect();
    this.token = '';
    this.stopHeartbeat();
    this.reconnecting = false;
    this.emit('closed', { reason });
  }

  /** Retry `rejoin` with a short backoff until the relay's grace period runs out. */
  private async resume(): Promise<void> {
    this.reconnecting = true;
    this.emit('reconnecting', {});
    const generation = this.generation;
    const deadline = performance.now() + RECONNECT_GRACE_MS - 2000;
    let delay = 400;
    while (this.closedReason === null && generation === this.generation && performance.now() < deadline) {
      try {
        await this.openSocket(this.url, Math.min(6000, Math.max(1, deadline - performance.now())));
        // Left while this attempt was connecting: don't take the seat back.
        if (this.closedReason !== null || generation !== this.generation) return;
        const ev = await this.request({ op: 'rejoin', room: this.room, token: this.token }, Math.min(6000, Math.max(1, deadline - performance.now())));
        if (this.closedReason !== null || generation !== this.generation) return;
        if (ev.op !== 'joined') throw new RelayError('Unexpected relay reply');
        this.snapshotRoute = '';
        if (this.isHost) {
          for (const peer of this.peers) if (!this.direct.isOpen(peer)) void this.direct.offer(peer);
        } else this.askForDirect();
        this.reconnecting = false;
        this.emit('reconnected', {});
        return;
      } catch (e) {
        if (e instanceof RelayError) break; // the room is gone — no point retrying
        if (generation !== this.generation) return;
        this.stopHeartbeat();
        this.ws?.close();
        this.ws = null;
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 1.6, 3000);
      }
    }
    if (this.closedReason !== null || generation !== this.generation) return; // the player left while we were retrying
    this.finish('Connection lost');
  }

  /** Host back after an outage: learn who came and went while the relay couldn't tell us. */
  private syncPeers(now: { peerId: string; name: string }[] | undefined): void {
    if (!now) return; // older relay
    const present = new Set(now.map((p) => p.peerId));
    for (const peer of [...this.peers]) if (!present.has(peer)) {
      this.peers.delete(peer);
      this.heldBack.delete(peer);
      this.direct.drop(peer);
      this.emit('peer-left', { peerId: peer });
    }
    for (const p of now) if (p.peerId !== this.peerId && !this.peers.has(p.peerId)) {
      this.peers.add(p.peerId);
      this.emit('peer-joined', p);
    }
  }

  /** Proof of this socket's room membership, sent only to the relay when inviting someone. */
  get inviteProof(): { room: string; token: string } | null {
    return this.connected ? { room: this.room!, token: this.token } : null;
  }

  async create(name: string, meta?: RoomMeta): Promise<void> {
    const ev = await this.request({ op: 'create', name, meta, client: this.clientId });
    if (ev.op !== 'created') throw new Error('Unexpected relay reply');
    this.room = ev.room;
    this.peerId = ev.peerId;
    this.hostId = ev.peerId;
    this.token = ev.token;
  }

  async join(room: string, name: string): Promise<void> {
    const ev = await this.request({ op: 'join', room, name, client: this.clientId });
    if (ev.op !== 'joined') throw new Error('Unexpected relay reply');
    this.room = ev.room;
    this.peerId = ev.peerId;
    this.hostId = ev.hostId;
    this.token = ev.token;
  }

  /** Ask for the public room list; the answer arrives as a `rooms` event. */
  list(): void {
    this.raw({ op: 'list' });
  }

  queue(mode: RankedMode, name: string, secret: string): void {
    this.raw({ op: 'queue', mode, name, secret });
  }

  unqueue(): void {
    this.raw({ op: 'unqueue' });
  }

  profile(name: string, secret: string): void {
    this.raw({ op: 'profile', name, secret });
  }

  leaderboard(secret?: string): void {
    this.raw({ op: 'leaderboard', secret });
  }

  /** Ranked: report the match result as this player saw it. */
  reportResult(winner: Outcome, red: number, blue: number): void {
    this.raw({ op: 'result', winner, red, blue });
  }

  /** Host: publish what the public room list shows (and flip public/private). */
  setMeta(meta: RoomMeta): void {
    this.raw({ op: 'meta', meta });
  }

  /** Host: cache a portable match/lobby checkpoint at the relay. */
  checkpoint(data: unknown): void {
    if (this.isHost && this.connected && this.buffered < 16 * 1024) this.raw({ op: 'checkpoint', data });
  }

  /** Host: remove a peer from the room. */
  kick(peerId: string): void {
    this.raw({ op: 'kick', peerId });
  }

  /** Client → host, or host → `to` (all clients when omitted). */
  send(data: unknown, to?: string): void {
    // Room/lobby events stay ordered on the relay; only frequent driver controls go direct. Each command goes on the
    // unreliable channel (fresh, never stuck behind a lost packet) and the reliable one (always arrives); the host keeps
    // only the newest sequence number, so the copy that comes second is dropped.
    if (!this.isHost && data && typeof data === 'object' && (data as { t?: string }).t === 'cmd') {
      const json = JSON.stringify(data);
      this.direct.sendUnreliable(this.hostId, json);
      if (this.direct.send(this.hostId, json)) return;
    } else if (!this.connected && data && typeof data === 'object') {
      const t = (data as { t?: string }).t ?? '';
      if (!this.isHost && DIRECT_FROM_GUEST.has(t)) this.direct.send(this.hostId, JSON.stringify(data));
      else if (this.isHost && DIRECT_FROM_HOST.has(t)) for (const peer of to ? [to] : this.direct.peers) this.direct.send(peer, JSON.stringify(data));
      return;
    }
    this.raw({ op: 'send', data, to });
  }

  /** Host only: stream a binary frame to every client. */
  sendBinary(buf: ArrayBuffer): void {
    const room = this.room;
    this.later(() => {
      if (!this.isHost || this.room !== room) return;
      const exclude = this.direct.peers.filter(peer => this.direct.send(peer, buf));
      const ws = this.ws;
      if (ws?.readyState !== WebSocket.OPEN) return;
      for (const peer of this.heldBack) if (!exclude.includes(peer)) exclude.push(peer);
      const wanted = !this.peers.size || [...this.peers].some(peer => !exclude.includes(peer));
      // A checkpoint filling the relay socket costs relay guests a frame, never the direct ones.
      if (wanted && ws.bufferedAmount > MAX_BINARY_BACKLOG) return;
      const route = JSON.stringify(exclude.sort());
      if (route !== this.snapshotRoute) {
        // Same socket preserves the route update before the following binary frame.
        ws.send(JSON.stringify({ op: 'snapshot-route', exclude }));
        this.snapshotRoute = route;
      }
      if (wanted) ws.send(buf);
    });
  }

  /** Bytes queued but not yet sent (back-pressure hint for the host). */
  get buffered(): number {
    return this.ws?.bufferedAmount ?? 0;
  }

  /**
   * Bytes queued ahead of the next snapshot. Zero once any peer is on a direct link: a checkpoint going up the relay
   * socket must not hold back snapshots that don't use it (`sendBinary` skips just the relay's copy; direct channels have
   * their own back-pressure).
   */
  get relaySnapshotBacklog(): number {
    return this.direct.peers.length ? 0 : this.buffered;
  }

  /** Leave deliberately: the relay frees the seat at once instead of holding it for a reconnect. */
  close(reason = 'Left the room'): void {
    const ws = this.ws;
    this.generation++;
    this.stopHeartbeat();
    this.closedReason = reason;
    this.resetDirect();
    // Mid-reconnect there is no live room to leave: stop retrying, remember to free the seat, report once.
    if (this.reconnecting) {
      if (this.room && this.token) this.forget = { room: this.room, token: this.token };
      this.finish(reason);
      this.flushForget();
    }
    ws?.close(CLOSE_LEAVE, 'leave');
  }

  /** Tell the relay to free a seat abandoned while offline (needs an open socket). */
  private flushForget(): void {
    if (!this.forget || this.ws?.readyState !== WebSocket.OPEN) return;
    this.raw({ op: 'forget', ...this.forget });
    this.forget = null;
  }

  private raw(req: RelayRequest): void {
    const ws = this.ws;
    const text = JSON.stringify(req);
    this.later(() => {
      if (this.ws === ws && ws?.readyState === WebSocket.OPEN) ws.send(text);
    });
  }

  private request(req: RelayRequest, timeoutMs = 6000): Promise<RelayEvent> {
    if (this.ws?.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Not connected'));
    return new Promise<RelayEvent>((resolve, reject) => {
      const pending = {
        resolve: (ev: RelayEvent) => { clearTimeout(timer); resolve(ev); },
        reject: (err: Error) => { clearTimeout(timer); reject(err); },
      };
      const timer = setTimeout(() => {
        if (this.pending === pending) this.pending = null;
        reject(new Error('Relay response timed out'));
      }, timeoutMs);
      this.pending = pending;
      this.raw(req);
    });
  }

  private onMessage(e: MessageEvent): void {
    if (e.data instanceof ArrayBuffer) {
      this.emit('binary', e.data);
      return;
    }
    let ev: RelayEvent;
    try {
      ev = JSON.parse(String(e.data)) as RelayEvent;
    } catch {
      return;
    }
    switch (ev.op) {
      case 'pong':
        if (ev.id === this.pingId) this.rttMs = Math.round(performance.now() - this.sentPingAt);
        break;
      case 'host-changed':
        this.resetDirect();
        this.hostId = ev.hostId;
        if (this.isHost) for (const peer of ev.peers) if (peer.peerId !== this.peerId) { this.peers.add(peer.peerId); void this.direct.offer(peer.peerId); }
        this.emit('host-changed', ev);
        break;
      case 'created':
      case 'joined':
        // Apply a resumed seat's room before the next message, not when `resume` gets to run: someone leaving right behind
        // this reply was removed first and then put back by its older list, a ghost for the rest of the session.
        if (ev.op === 'joined' && this.pending && this.reconnecting) {
          this.hostId = ev.hostId;
          if (this.isHost) this.syncPeers(ev.peers);
        }
        this.pending?.resolve(ev);
        this.pending = null;
        break;
      case 'error':
        if (this.pending) {
          this.pending.reject(new RelayError(ev.message));
          this.pending = null;
        } else this.emit('relay-error', { message: ev.message });
        break;
      case 'queued':
      case 'queue-status':
      case 'unqueued':
      case 'profile':
      case 'leaderboard':
      case 'rating': {
        const { op, ...rest } = ev;
        (this.emit as (t: string, p: unknown) => void).call(this, op, rest);
        break;
      }
      case 'matched':
        this.room = ev.room;
        this.peerId = ev.peerId;
        this.hostId = ev.hostId;
        this.token = ev.token;
        if (this.isHost) for (const peer of ev.roster) if (peer.peerId !== this.peerId) { this.peers.add(peer.peerId); void this.direct.offer(peer.peerId); }
        this.emit('matched', ev);
        break;
      case 'rooms':
        this.emit('rooms', { rooms: ev.rooms });
        break;
      case 'signal':
        if (this.isHost && this.peers.has(ev.from) && (ev.data as { renew?: boolean } | null)?.renew) {
          // The guest lost its end (a reload): replace a link that only looks open from here.
          if (this.direct.isOpen(ev.from)) void this.direct.offer(ev.from);
        } else if (this.room && (this.isHost ? this.peers.has(ev.from) : ev.from === this.hostId)) this.direct.handleSignal(ev.from, ev.data, !this.isHost);
        break;
      case 'msg':
        this.emit('msg', { from: ev.from, data: ev.data });
        break;
      case 'peer-joined':
        if (this.peers.has(ev.peerId)) break; // already learned from the rejoin reply (see syncPeers)
        this.peers.add(ev.peerId);
        if (this.isHost) void this.direct.offer(ev.peerId);
        this.emit('peer-joined', { peerId: ev.peerId, name: ev.name });
        break;
      case 'peer-left':
        this.peers.delete(ev.peerId);
        this.heldBack.delete(ev.peerId);
        this.direct.drop(ev.peerId);
        this.emit('peer-left', { peerId: ev.peerId });
        break;
      case 'peer-lost':
        // Only its relay socket dropped. An open direct link carries on (and closes itself if the peer is really gone).
        this.heldBack.delete(ev.peerId);
        if (!this.direct.isOpen(ev.peerId)) this.direct.drop(ev.peerId);
        this.emit('peer-lost', { peerId: ev.peerId });
        break;
      case 'peer-back':
        this.peers.add(ev.peerId);
        if (this.isHost && !this.direct.isOpen(ev.peerId)) void this.direct.offer(ev.peerId);
        this.emit('peer-back', { peerId: ev.peerId });
        break;
      case 'host-lost':
        if (!this.direct.isOpen(this.hostId)) this.direct.drop(this.hostId);
        this.emit('host-lost', {});
        break;
      case 'host-back':
        this.emit('host-back', {});
        break;
      case 'room-closed':
        this.closedReason = ev.reason === 'host left' ? 'The host left — room closed' : ev.reason;
        this.room = '';
        this.resetDirect();
        this.ws?.close();
        break;
    }
  }
}
