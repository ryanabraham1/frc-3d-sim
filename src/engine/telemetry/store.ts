import { NetClient } from '../net/netClient';

/**
 * Where finished match logs go (browser side): IndexedDB on this device only, for **Download match log** and the
 * `matchLogs` console helpers. Logging is opt-in (`?log=1`) and nothing is uploaded any more. Best-effort: logging
 * must never break a match.
 */

const DB = 'frc-sim-logs';
const STORE = 'matches';
/** Keep at most this many logs locally. */
const KEEP_UPLOADED = 10;

export interface StoredLog {
  id: string;
  createdAt: string;
  seasonId: string;
  frames: number;
  text: string;
  uploaded: boolean;
  attempts: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(tx.error);
});

export function logFileName(seasonId: string, createdAt: string): string {
  return `${seasonId}-${createdAt.replace(/[:.]/g, '-')}.jsonl`;
}

/** The relay's HTTP origin: VITE_RELAY_URL (ws[s]://host/ws) when the site is hosted apart from it, else this page. */
export function relayHttpBase(): string {
  const ws = NetClient.defaultUrl();
  return ws.startsWith('ws') ? ws.replace(/^ws/, 'http').replace(/\/ws\/?$/, '') : '';
}

async function put(log: StoredLog): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(log);
  await done(tx);
  db.close();
}

/** Keep a finished log on this device (for **Download match log** and the console helpers). Never uploaded. */
export async function saveLog(log: Pick<StoredLog, 'createdAt' | 'seasonId' | 'frames' | 'text'>): Promise<string> {
  const stored: StoredLog = { ...log, id: logFileName(log.seasonId, log.createdAt), uploaded: true, attempts: 0 };
  try { await put(stored); } catch { /* private mode / quota */ }
  await prune();
  return stored.id;
}

async function prune(): Promise<void> {
  try {
    const sent = (await listLogs()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const stale = sent.slice(0, Math.max(0, sent.length - KEEP_UPLOADED));
    if (!stale.length) return;
    const db = await open();
    const tx = db.transaction(STORE, 'readwrite');
    for (const s of stale) tx.objectStore(STORE).delete(s.id);
    await done(tx);
    db.close();
  } catch { /* ignore */ }
}

export async function listLogs(): Promise<StoredLog[]> {
  try {
    const db = await open();
    const rows = await new Promise<StoredLog[]>((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result as StoredLog[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  } catch { return []; }
}

export function downloadText(name: string, text: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-ndjson' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Console helper: `await matchLogs.list()`, `await matchLogs.downloadAll()`. */
export function installConsoleHelpers(): void {
  (window as unknown as { matchLogs: unknown }).matchLogs = {
    list: async () => (await listLogs()).map(({ id, frames, createdAt }) => ({ id, frames, createdAt })),
    downloadAll: async () => { for (const l of await listLogs()) downloadText(l.id, l.text); },
  };
}
