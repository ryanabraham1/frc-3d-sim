import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iceUrl, NetClient } from '../src/engine/net/netClient';

class Socket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances: Socket[] = [];
  readyState = 0;
  binaryType = '';
  bufferedAmount = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  constructor(_url: string) { Socket.instances.push(this); }
  open() { this.readyState = 1; this.onopen?.(); }
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = 3; this.onclose?.(); }
  message(data: unknown) { this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent); }
}
let client: NetClient;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('sessionStorage', undefined);
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  Socket.instances = [];
  client = new NetClient();
});
afterEach(() => { client.close(); vi.useRealTimers(); vi.unstubAllGlobals(); });
async function open() {
  const connecting = client.connect('ws://test/ws');
  Socket.instances.at(-1)!.open();
  await connecting;
  return Socket.instances.at(-1)!;
}
async function seated() {
  const ws = await open();
  const creating = client.create('Host');
  ws.message({ op: 'created', room: 'ABCD', peerId: 'host', token: 'secret' });
  await creating;
  return ws;
}

describe('connection recovery', () => {
  it('keeps counting driver commands after a guest reloads the page: the host ignores lower numbers', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    const page = new EventTarget();
    vi.stubGlobal('window', page);
    client = new NetClient();
    const ws = await open();
    const joining = client.join('ABCD', 'Guest');
    ws.message({ op: 'joined', room: 'ABCD', peerId: 'guest', hostId: 'host', token: 'secret', peers: [] });
    await joining;
    for (let i = 0; i < 500; i++) client.nextCommandSeq();
    client.keepSeatOnReload = true;
    page.dispatchEvent(new Event('pagehide'));

    const reloaded = new NetClient();
    const resuming = reloaded.resumeSeat(NetClient.takeSavedSeat()!);
    const again = Socket.instances.at(-1)!;
    again.open();
    await vi.advanceTimersByTimeAsync(0);
    again.message({ op: 'joined', room: 'ABCD', peerId: 'guest', hostId: 'host', token: 'secret', peers: [] });
    await resuming;
    expect(reloaded.nextCommandSeq()).toBe(501);
    reloaded.close();
  });

  it('closes a socket that never opens instead of leaving a late connection alive', async () => {
    const connecting = client.connect('ws://test/ws', 100);
    const rejected = expect(connecting).rejects.toThrow('Could not reach relay');
    await vi.advanceTimersByTimeAsync(100);
    await rejected;
    expect(Socket.instances[0].readyState).toBe(Socket.CLOSED);
    expect(client.open).toBe(false);
  });

  it('bounds requests when an open relay never answers', async () => {
    await open();
    const rejected = expect(client.create('Host')).rejects.toThrow('Relay response timed out');
    await vi.advanceTimersByTimeAsync(6000);
    await rejected;
  });

  it('detects half-open connections and resumes the same seat', async () => {
    const ws = await seated();
    await vi.advanceTimersByTimeAsync(12000);
    expect(ws.readyState).toBe(Socket.CLOSED);
    expect(client.reconnecting).toBe(true);
    const retry = Socket.instances.at(-1)!;
    retry.open();
    await vi.advanceTimersByTimeAsync(0);
    expect(retry.sent.map(s => JSON.parse(s))).toContainEqual({ op: 'rejoin', room: 'ABCD', token: 'secret' });
    retry.message({ op: 'joined', room: 'ABCD', peerId: 'host', hostId: 'host', token: 'secret', resumed: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(client.reconnecting).toBe(false);
    expect(client.connected).toBe(true);
    expect(client.peerId).toBe('host');
  });

  it('keeps a healthy connection when a hidden tab only gets to ping once a minute', async () => {
    const ws = await seated();
    let pings = 0;
    const send = ws.send.bind(ws);
    ws.send = (data) => { send(data); if (JSON.parse(data).op === 'ping') { pings++; ws.message({ op: 'pong', id: JSON.parse(data).id }); } };
    const real = performance.now.bind(performance);
    let skew = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => real() + skew);
    for (let i = 0; i < 5; i++) { skew += 58_000; await vi.advanceTimersByTimeAsync(2000); } // each beat a minute after the last
    expect(pings).toBe(5);
    expect(client.reconnecting).toBe(false);
    vi.mocked(performance.now).mockRestore();
  });

  it('leaving during an attempted reconnect cannot close a new connection', async () => {
    const ws = await seated();
    ws.close(); // starts a reconnect, still opening
    const retry = Socket.instances.at(-1)!;
    client.close();
    const connecting = client.connect('ws://new-room/ws');
    const fresh = Socket.instances.at(-1)!;
    fresh.open();
    await connecting;
    await vi.advanceTimersByTimeAsync(5000);
    expect(retry.readyState).toBe(Socket.CLOSED);
    expect(fresh.readyState).toBe(Socket.OPEN);
    expect(client.open).toBe(true);
  });
});

it('does not replay delayed commands or messages into a new socket', async () => {
  client.close();
  vi.stubGlobal('location', { search: '?netlag=200' });
  client = new NetClient();
  const old = await open();
  const received: unknown[] = [];
  client.on('msg', msg => received.push(msg));
  old.message({ op: 'msg', from: 'old-host', data: { t: 'to-lobby' } });
  client.send({ t: 'cmd', s: 1 });
  client.close();
  const fresh = await open();
  await vi.advanceTimersByTimeAsync(150);
  expect(received).toHaveLength(0);
  expect(fresh.sent.map(s => JSON.parse(s)).some(s => s.op === 'send')).toBe(false);
});

it('measures both directions of the artificial latency in relay RTT', async () => {
  client.close();
  vi.stubGlobal('location', { search: '?netlag=200' });
  client = new NetClient();
  const ws = await open();
  await vi.advanceTimersByTimeAsync(2100);
  expect(ws.sent.map(s => JSON.parse(s))).toContainEqual({ op: 'ping', id: 1 });
  ws.message({ op: 'pong', id: 1 });
  await vi.advanceTimersByTimeAsync(100);
  expect(client.rttMs).toBe(200);
});

class Channel {
  readyState = 'connecting';
  binaryType = '';
  bufferedAmount = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  send(data: unknown) { this.sent.push(data); }
  close() { this.readyState = 'closed'; }
  open() { this.readyState = 'open'; this.onopen?.(); }
}
class PC {
  static instances: PC[] = [];
  connectionState = 'new';
  localDescription: { toJSON: () => unknown } | null = null;
  onicecandidate: unknown = null;
  onconnectionstatechange: (() => void) | null = null;
  ondatachannel: unknown = null;
  channels: Channel[] = [];
  constructor(public config: RTCConfiguration) { PC.instances.push(this); }
  createDataChannel() { const c = new Channel(); this.channels.push(c); return c; }
  async createOffer() { return { type: 'offer', sdp: 'x' }; }
  async setLocalDescription(d: unknown) { this.localDescription = { toJSON: () => d }; }
  close() { this.connectionState = 'closed'; }
  state(s: string) { this.connectionState = s; this.onconnectionstatechange?.(); }
}

describe('direct links', () => {
  beforeEach(() => { PC.instances = []; vi.stubGlobal('RTCPeerConnection', PC); });

  /** Host with one guest on an open direct link. */
  async function hostWithGuest() {
    client = new NetClient();
    const ws = await seated();
    ws.message({ op: 'peer-joined', peerId: 'guest', name: 'G' });
    await vi.advanceTimersByTimeAsync(0);
    const pc = PC.instances[0];
    pc.channels.forEach(c => c.open());
    return { ws, pc, binary: () => pc.channels.flatMap(c => c.sent).filter(d => d instanceof ArrayBuffer).length };
  }

  it('a full relay socket holds back relay guests, never direct ones', async () => {
    const { ws, binary } = await hostWithGuest();
    ws.message({ op: 'peer-joined', peerId: 'slow', name: 'S' }); // its link never opens
    ws.bufferedAmount = 70000;
    expect(client.relaySnapshotBacklog).toBe(0);
    const relayed = () => ws.sent.filter(d => (d as unknown) instanceof ArrayBuffer).length;
    client.sendBinary(new ArrayBuffer(8));
    expect([binary(), relayed()]).toEqual([1, 0]);
    ws.bufferedAmount = 0;
    client.sendBinary(new ArrayBuffer(8));
    expect([binary(), relayed()]).toEqual([2, 1]);
    client.holdRelaySnapshots('slow', true);
    client.sendBinary(new ArrayBuffer(8));
    expect([binary(), relayed()]).toEqual([3, 1]);
  });

  it('direct links carry the match through a relay outage, and are not renegotiated after it', async () => {
    const { ws, pc, binary } = await hostWithGuest();
    const heard: unknown[] = [];
    client.on('msg', m => heard.push(m));
    ws.close();
    expect(client.reconnecting).toBe(true);
    expect([client.connected, client.gameLinked, client.hasDirect('guest')]).toEqual([false, true, true]);
    client.sendBinary(new ArrayBuffer(8));
    expect(binary()).toBe(1);
    pc.channels[0].onmessage?.({ data: JSON.stringify({ t: 'cmd', s: 1, c: [] }) });
    pc.channels[0].onmessage?.({ data: JSON.stringify({ t: 'chat', text: 'only over the relay' }) });
    expect(heard).toHaveLength(1);
    const retry = Socket.instances.at(-1)!;
    retry.open();
    await vi.advanceTimersByTimeAsync(0);
    retry.message({ op: 'joined', room: 'ABCD', peerId: 'host', hostId: 'host', token: 'secret', resumed: true, peers: [{ peerId: 'host', name: 'Host' }, { peerId: 'guest', name: 'G' }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(client.connected).toBe(true);
    expect(PC.instances).toHaveLength(1);
    // A guest that reloaded its page asks for a new link, even though the old one still looks open here.
    retry.message({ op: 'signal', from: 'guest', data: { renew: true } });
    await vi.advanceTimersByTimeAsync(0);
    expect(PC.instances).toHaveLength(2);
  });

  it('a returning host learns who joined and left while it was away', async () => {
    const { ws } = await hostWithGuest();
    const seen: string[] = [];
    client.on('peer-joined', p => seen.push(`+${p.name}`));
    client.on('peer-left', p => seen.push(`-${p.peerId}`));
    ws.close();
    const retry = Socket.instances.at(-1)!;
    retry.open();
    await vi.advanceTimersByTimeAsync(0);
    retry.message({ op: 'joined', room: 'ABCD', peerId: 'host', hostId: 'host', token: 'secret', resumed: true, peers: [{ peerId: 'host', name: 'Host' }, { peerId: 'b', name: 'B' }] });
    await vi.advanceTimersByTimeAsync(0);
    retry.message({ op: 'peer-joined', peerId: 'b', name: 'B' }); // the relay's replay of the same event
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual(['-guest', '+B']);
  });

  it('a player who leaves just as the host returns does not come back as a ghost', async () => {
    const ws = await seated();
    ws.message({ op: 'peer-joined', peerId: 'guest', name: 'G' });
    const present = new Set(['guest']);
    client.on('peer-joined', (p) => void present.add(p.peerId));
    client.on('peer-left', (p) => void present.delete(p.peerId));
    ws.close();
    const retry = Socket.instances.at(-1)!;
    retry.open();
    await vi.advanceTimersByTimeAsync(0);
    // Both frames arrive in one read: nothing awaited runs between them.
    retry.message({ op: 'joined', room: 'ABCD', peerId: 'host', hostId: 'host', token: 'secret', resumed: true, peers: [{ peerId: 'host', name: 'Host' }, { peerId: 'guest', name: 'G' }] });
    retry.message({ op: 'peer-left', peerId: 'guest' });
    await vi.advanceTimersByTimeAsync(0);
    expect(client.reconnecting).toBe(false);
    expect([...present]).toEqual([]);
  });

  it('maps the relay socket to its ICE endpoint', () => {
    expect(iceUrl('wss://relay.example.dev/ws')).toBe('https://relay.example.dev/ice');
    expect(iceUrl('ws://localhost:5173/ws?x=1')).toBe('http://localhost:5173/ice');
  });

  it('host offers again with backoff after a direct link fails, and rides out a brief disconnect', async () => {
    client = new NetClient();
    const ws = await seated();
    // The relay stays alive throughout (its heartbeat closes a silent socket after 10 s).
    const wait = async (ms: number) => { for (; ms > 0; ms -= 1000) { ws.message({ op: 'pong', id: -1 }); await vi.advanceTimersByTimeAsync(Math.min(1000, ms)); } };
    ws.message({ op: 'peer-joined', peerId: 'guest', name: 'G' });
    await vi.advanceTimersByTimeAsync(0);
    expect(PC.instances).toHaveLength(1);
    const first = PC.instances[0];
    first.channels.forEach(c => c.open());
    expect(client.directPeerCount).toBe(1);
    // Wi-Fi blip: 'disconnected' that recovers keeps the link.
    first.state('disconnected');
    await wait(3000);
    first.state('connected');
    await wait(10000);
    expect(client.directPeerCount).toBe(1);
    expect(PC.instances).toHaveLength(1);
    // A real failure drops to the relay, then the host tries direct again instead of staying on the relay.
    first.state('failed');
    expect(client.directPeerCount).toBe(0);
    await wait(2000);
    expect(PC.instances).toHaveLength(2);
    // That one never connects (15 s negotiation timeout): the next try waits longer.
    await wait(15000);
    await wait(3900);
    expect(PC.instances).toHaveLength(2);
    await wait(200);
    expect(PC.instances).toHaveLength(3);
  });

  it('uses TURN servers from the relay for new links', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ iceServers: [{ urls: 'turn:turn.example:3478', username: 'u', credential: 'c' }] }) }));
    client = new NetClient();
    const ws = await seated();
    await vi.advanceTimersByTimeAsync(0);
    ws.message({ op: 'peer-joined', peerId: 'guest', name: 'G' });
    await vi.advanceTimersByTimeAsync(0);
    const urls = (PC.instances[0].config.iceServers ?? []).flatMap(s => s.urls);
    expect(urls).toContain('turn:turn.example:3478');
    expect(urls).toContain('stun:stun.cloudflare.com:3478');
  });
});
