/**
 * The match loading screen: a label over a progress bar that only moves forward. Each stage owns a stretch of the bar as long
 * as it took last time on this device. The page is blocked for most of some stages (building robots), so the bar is a CSS
 * transition of `transform`, which the browser keeps moving without the page's thread.
 */
export type LoadStage = 'engine' | 'assets' | 'build' | 'finish';
const STAGES: readonly LoadStage[] = ['engine', 'assets', 'build', 'finish'];
/** First guess of each stage's time (ms), before this device has loaded that season. */
const GUESS: Record<LoadStage, number> = { engine: 150, assets: 400, build: 700, finish: 600 };
/** A stage that isn't over yet stops this far into its stretch. */
const NEARLY = 0.94;
const MIN_MS = 60;

/** Where each stage's stretch of the bar begins (0-1), plus the end. */
export function stageStarts(times: Record<LoadStage, number>): number[] {
  const ms = STAGES.map((s) => Math.max(MIN_MS, times[s] || 0)), total = ms.reduce((a, b) => a + b, 0), out = [0];
  for (const t of ms) out.push(out[out.length - 1] + t / total);
  out[STAGES.length] = 1;
  return out;
}

export class LoadingScreen {
  readonly el = document.createElement('div');
  private readonly label = document.createElement('div');
  private readonly track = document.createElement('div');
  private readonly bar = document.createElement('div');
  private readonly key: string;
  private readonly times: Record<LoadStage, number>;
  private readonly starts: number[];
  private stage: LoadStage | null = null;
  private since = 0;

  constructor(parent: HTMLElement, seasonId: string) {
    this.key = `frc-load-${seasonId}`;
    this.times = { ...GUESS };
    try { Object.assign(this.times, JSON.parse(localStorage.getItem(this.key) ?? '{}')); } catch { /* storage blocked */ }
    this.starts = stageStarts(this.times);
    this.el.className = 'loading';
    this.label.className = 'loading-label';
    this.label.setAttribute('role', 'status');
    this.track.className = 'loading-track';
    this.track.setAttribute('role', 'progressbar');
    this.track.setAttribute('aria-label', 'Match loading');
    this.track.setAttribute('aria-valuemin', '0');
    this.track.setAttribute('aria-valuemax', '100');
    this.bar.className = 'loading-bar';
    this.track.append(this.bar);
    this.el.append(this.label, this.track);
    parent.append(this.el);
  }

  text(label: string): void { this.label.textContent = label; }

  /** Begin a stage: the bar goes to where it starts and on through its stretch in about the time it took last time. */
  begin(stage: LoadStage, label: string): void {
    this.text(label);
    this.close();
    this.stage = stage;
    this.since = performance.now();
    const i = STAGES.indexOf(stage), from = this.starts[i], to = from + (this.starts[i + 1] - from) * NEARLY;
    this.move(from, 0);
    void this.bar.offsetWidth; // start from there, not from wherever the last stage's transition was
    this.move(to, Math.max(MIN_MS, this.times[stage]));
    this.track.setAttribute('aria-valuenow', String(Math.round(from * 100)));
  }

  /** Real progress inside the current stage (0-1), e.g. files downloaded. */
  progress(done: number): void {
    if (!this.stage) return;
    const i = STAGES.indexOf(this.stage), at = this.starts[i] + (this.starts[i + 1] - this.starts[i]) * Math.min(1, done) * NEARLY;
    if (at > this.shown()) this.move(at, 150);
  }

  /** Resolves once the screen has been painted: call before blocking the page. A hidden tab paints nothing, so don't insist. */
  painted(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve));
      setTimeout(resolve, 100);
    });
  }

  /** The match is ready. */
  done(): void {
    this.close();
    try { localStorage.setItem(this.key, JSON.stringify(this.times)); } catch { /* storage blocked */ }
    this.el.remove();
  }

  /** How far the bar is right now (0-1), part-way through a transition included. */
  private shown(): number { return new DOMMatrix(getComputedStyle(this.bar).transform).a; }
  private move(to: number, ms: number): void {
    this.bar.style.transition = ms ? `transform ${Math.round(ms)}ms linear` : 'none';
    this.bar.style.transform = `scaleX(${to.toFixed(4)})`;
  }
  private close(): void {
    if (this.stage) this.times[this.stage] = Math.round(performance.now() - this.since);
    this.stage = null;
  }
}
