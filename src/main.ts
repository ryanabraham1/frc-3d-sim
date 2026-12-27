import './app/styles.css';
import type { Game, GameRecovery, SoloRun } from '@engine/core/game';
import type { GhostRace } from '@engine/ghost/ghostLayer';
import { boardRobotForMatch } from '@engine/ghost/board';
import type { GameSettings } from '@engine/core/season';
import type { MatchSetup } from '@engine/net/protocol';
import { LobbyController } from './app/lobby';
import { NetClient } from '@engine/net/netClient';
import { showMenu } from './app/menu';
import { startPresence } from './app/presence';
import { MatchChat } from './app/matchChat';
import { autoBestGhost, localGhost, recordRun } from './app/soloScores';
import { showRunOutcome } from './app/leaderboard';
import { prefetchCadModels, prepareCadModels } from '@engine/robot/cadModels';
import { discardSimulationWorker, warmSimulationWorker } from '@engine/sim/workerBoot';
import { startUpdateCheck } from './app/updateCheck';
import { inject } from '@vercel/analytics';

// Initialize Vercel Web Analytics
inject();

// Back/Forward can restore an old running bundle without making an HTTP request.
// A fresh navigation checks the current HTML and loads the latest hashed game files.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload();
});

const app = document.getElementById('app')!;
let game: Game | null = null;
let matchChat: MatchChat | null = null;
/** Bumped on every start/stop so a slow load can't install a stale match. */
let generation = 0;
/** The multiplayer lobby lives across menu ↔ match. */
const lobby = new LobbyController();
startPresence({
  lobby,
  isPlaying: () => !!game,
  showLobby: () => menu('multiplayer'),
  join: async (room, name) => {
    stopGame();
    lobby.leave();
    menu('multiplayer');
    await lobby.join(room, name);
  },
});

startUpdateCheck(() => !!game || !!lobby.lobby);

/** Seed of the networked match loaded, or loading, on this page. */
let liveSeed: number | null = null;

function stopGame(): void {
  generation++;
  liveSeed = null;
  discardSimulationWorker();
  matchChat?.dispose();
  matchChat = null;
  game?.dispose();
  game = null;
  app.innerHTML = '';
}

/** Rapier (WASM), the renderer/game and the season registry: the heavy chunks a match needs, fetched once and shared. */
type EngineModules = { R: Awaited<ReturnType<typeof import('@engine/physics/world').loadRapier>>; Game: typeof import('@engine/core/game').Game; localSetup: typeof import('@engine/core/game').localSetup; getSeason: typeof import('@seasons/index').getSeason };
let engineModules: Promise<EngineModules> | null = null;
function loadEngineModules(): Promise<EngineModules> {
  if (engineModules) return engineModules;
  const p: Promise<EngineModules> = Promise.all([
    import('@engine/physics/world'),
    import('@engine/core/game'),
    import('@seasons/index'),
  ]).then(async ([world, game, seasons]) => ({ R: await world.loadRapier(), Game: game.Game, localSetup: game.localSetup, getSeason: seasons.getSeason }));
  engineModules ??= p;
  p.catch(() => { if (engineModules === p) engineModules = null; });
  return engineModules;
}

/** Fetch the engine in the background while the player is on the menu, so pressing Play doesn't wait for ~6 MB of code + WASM. */
const savesData = () => !!(navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData;
function warmEngine(): void {
  if (savesData()) return;
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  const run = () => void loadEngineModules().catch(() => {});
  if (idle) idle(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}

let planTimer: ReturnType<typeof setTimeout> | undefined;
/** The player is setting up a match: fetch its field and robots now (in a room, only their own robot is certain). */
function warmMatch(s: GameSettings, solo: boolean): void {
  if (savesData()) return;
  clearTimeout(planTimer);
  planTimer = setTimeout(() => void loadEngineModules().then(async ({ localSetup, getSeason }) => {
    const season = getSeason(s.seasonId);
    await season.prepareAssets?.();
    if (!game) await prefetchCadModels(solo ? localSetup(s, season).robots.map((r) => r.config.model) : [s.robot.model]);
  }).catch(() => {}), 700);
}

/** Longest the match start waits on the network before giving up and offering a retry. */
const ENGINE_LOAD_TIMEOUT_MS = 45_000;
/** Longest the match start waits on robot CAD downloads (slow ones fall back to procedural models and are cached for later). */
const CAD_LOAD_TIMEOUT_MS = 12_000;

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} timed out`)), ms); });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

function showLoading(text: string): HTMLElement {
  app.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'loading';
  el.textContent = text;
  app.appendChild(el);
  return el;
}

function showLoadError(err: unknown, retry: () => void): void {
  console.error('Match load failed', err);
  app.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'loading failed';
  const msg = document.createElement('div');
  msg.textContent = 'COULDN\u2019T LOAD THE FIELD. CHECK YOUR CONNECTION AND TRY AGAIN.';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:10px;justify-content:center';
  const again = document.createElement('button');
  again.className = 'primary';
  again.textContent = 'Retry';
  again.onclick = retry;
  const back = document.createElement('button');
  back.textContent = 'Back to menu';
  back.onclick = () => menu(lobby.lobby ? (lobby.lobby.ranked ? 'ranked' : 'multiplayer') : undefined);
  row.append(again, back);
  el.append(msg, row);
  app.appendChild(el);
}

/** `setup` is the match's robot lineup when known (network); otherwise it is derived from the settings. */
async function loadEngine(settings: GameSettings, setup: MatchSetup | undefined, status: (text: string) => void, simulates = !setup) {
  // Physics (Rapier WASM) and the renderer load on demand so the menu appears instantly.
  status('LOADING PHYSICS\u2026');
  const { R, Game, localSetup, getSeason } = await withTimeout(loadEngineModules(), ENGINE_LOAD_TIMEOUT_MS, 'Engine load');
  // Only fetch/decode the CAD models of robots actually in this match (the full set is ~130 MB).
  const lineup = setup ?? localSetup(settings, getSeason(settings.seasonId));
  if (simulates) warmSimulationWorker(lineup.robots.map((r) => r.config.model));
  status('LOADING FIELD\u2026');
  await withTimeout(getSeason(settings.seasonId).prepareAssets?.() ?? Promise.resolve(), CAD_LOAD_TIMEOUT_MS, 'Field load').catch(() => undefined);
  status('LOADING ROBOTS\u2026');
  await prepareCadModels(lineup.robots.map((r) => r.config.model), {
    timeoutMs: CAD_LOAD_TIMEOUT_MS,
    onProgress: (done, total) => { if (total > 1) status(`LOADING ROBOTS ${done}/${total}\u2026`); },
  });
  return { R, Game, getSeason };
}

function mountStage(): HTMLElement {
  app.innerHTML = '';
  const stage = document.createElement('div');
  stage.className = 'stage';
  app.appendChild(stage);
  return stage;
}

/** Leaderboard run setup for a solo match: the ghosts picked on the leaderboard, else the driver's own best. */
async function soloRun(settings: GameSettings, season: ReturnType<EngineModules['getSeason']>, picked: GhostRace[] | undefined): Promise<SoloRun | undefined> {
  const robot = boardRobotForMatch(season, settings);
  if (!robot) return picked?.length ? { ghosts: picked, record: false, onRun: () => {} } : undefined;
  const best = !picked?.length && autoBestGhost() ? await localGhost(season.id, robot.id) : null;
  return {
    ghosts: picked?.length ? picked : best ? [{ name: 'Your best', run: best }] : [],
    record: true,
    onRun: (run, slot, penalties) => void recordRun(season.id, robot.id, run, lobby.rankedSecret()).then((outcome) => showRunOutcome(slot, robot.label, outcome, penalties, lobby.rankedSecret())),
  };
}

async function startGame(settings: GameSettings, ghosts?: GhostRace[]): Promise<void> {
  stopGame();
  if (lobby.client.connected) lobby.leave();
  const gen = generation;
  const loading = showLoading('LOADING FIELD + PHYSICS\u2026');
  let engine: Awaited<ReturnType<typeof loadEngine>>;
  try {
    engine = await loadEngine(settings, undefined, (t) => { loading.textContent = t; });
  } catch (err) {
    if (gen === generation) showLoadError(err, () => void startGame(settings, ghosts));
    return;
  }
  if (gen !== generation) return;
  const { R, Game, getSeason } = engine;
  const solo = await soloRun(settings, getSeason(settings.seasonId), ghosts);
  if (gen !== generation) return;
  game = new Game(mountStage(), R, getSeason(settings.seasonId), settings, {
    onExit: () => menu(),
    onRestart: (s) => void startGame(s, ghosts),
  }, undefined, solo);
  game.start();
  // Handy for debugging in the console.
  (window as unknown as { game: Game }).game = game;
}

async function startNetGame(setup: MatchSetup, role: 'host' | 'client', recovery?: GameRecovery): Promise<void> {
  stopGame();
  liveSeed = setup.seed;
  const gen = generation;
  const loading = showLoading('LOADING FIELD + PHYSICS\u2026');
  const settings = { ...lobby.settings!, seasonId: setup.seasonId, seed: setup.seed };
  const ranked = !!lobby.lobby?.ranked;
  let engine: Awaited<ReturnType<typeof loadEngine>>;
  try {
    engine = await loadEngine(settings, setup, (t) => { loading.textContent = t; }, role === 'host');
  } catch (err) {
    if (gen !== generation) return;
    liveSeed = null;
    showLoadError(err, () => void startNetGame(setup, role, recovery));
    return;
  }
  if (gen !== generation) return;
  const { R, Game, getSeason } = engine;
  // A relay drop while loading is being resumed: only a lost room ends here.
  if (!lobby.client.room) return menu('multiplayer');
  game = new Game(
    mountStage(),
    R,
    getSeason(setup.seasonId),
    settings,
    {
      onExit: () => {
        lobby.leave();
        menu(ranked ? 'ranked' : 'multiplayer');
      },
      onRestart: () => {},
      ...(ranked ? {} : { onPlayAgain: () => { lobby.backToLobby(); lobby.beginPlacement(); }, onBackToLobby: () => lobby.backToLobby() }),
      onResults: (res, scores) => lobby.reportResult(res.winner, scores.red, scores.blue),
      onSimLost: (state) => lobby.resumeOnPage(state),
    },
    { role, client: lobby.client, setup, recovering: !!recovery, onCheckpoint: state => lobby.updateRecovery(state) },
  );
  if (recovery) game.restoreRecovery(recovery);
  matchChat = new MatchChat(game.hud.root, lobby, game.input);
  game.start();
  (window as unknown as { game: Game }).game = game;
}

function menu(page?: 'multiplayer' | 'ranked'): void {
  stopGame();
  showMenu(app, (s, ghosts) => void startGame(s, ghosts), { lobby, page, onPlan: warmMatch });
}

lobby.hasLiveMatch = (setup) => liveSeed === setup.seed;
lobby.onStart = (setup, role) => void startNetGame(setup, role);
lobby.onRecover = (setup, role, recovery) => void startNetGame(setup, role, recovery);
lobby.onToLobby = () => menu(lobby.lobby?.ranked ? 'ranked' : 'multiplayer');
// While a match is running, the Game shows its own "Disconnected" dialog; the menu re-renders itself.

// An invite link (?join=CODE) lands straight on the Multiplayer page and joins.
const seat = lobby.invite ? null : NetClient.takeSavedSeat();
menu(lobby.invite || seat ? 'multiplayer' : undefined);
if (seat) void lobby.resumeSeat(seat); // reloaded mid-match: go straight back in
warmEngine();
