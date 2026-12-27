/**
 * Decides which moment of the match the page draws, from when the simulation worker's frames arrive. Drawing further
 * behind the newest frame is smoother (there is always a frame either side to blend) but the driver feels every
 * millisecond, so the delay is what recent arrivals needed instead of a fixed guess. All times in seconds.
 */
export class FrameClock {
  /** Match time being drawn (-1 before the first frame). */
  time = -1;
  /** Match time minus page time, for the frames that arrive soonest. */
  private offset = NaN;
  private newest = NaN;
  /** Smoothed delay each arrival needed, and how much that varies. */
  private need = 1 / 60;
  private spread = 0.004;
  private lastDraw = NaN;

  constructor(private readonly speed = 1) {}

  /** How far behind the soonest-arriving frames the page draws. */
  get delay(): number { return Math.min(0.12, this.need + 2.5 * this.spread); }

  /** A frame for match time `t` arrived at page time `now`. */
  arrived(t: number, now: number): void {
    if (t === this.newest) return;
    const o = t - now * this.speed;
    if (!(Math.abs(o - this.offset) < 0.25) || t < this.newest) {
      // First frame, a pause, a long stall or a new match: start over, keeping the delay learnt so far.
      this.offset = o;
      this.newest = t;
      return;
    }
    // Just before this frame arrived the page had only the previous one: this is the delay it took not to run past it.
    const need = Math.min(0.15, now * this.speed + this.offset - this.newest);
    this.spread += (Math.abs(need - this.need) - this.spread) * 0.05;
    this.need += (need - this.need) * 0.05;
    this.offset += (o - this.offset) * (o > this.offset ? 0.5 : 0.02);
    this.newest = t;
  }

  /** Match time to draw at page time `now`; `moving` while the match clock runs. */
  draw(now: number, moving: boolean): number {
    const target = Math.min(this.newest, now * this.speed + this.offset - this.delay);
    const dt = Math.max(0, now - this.lastDraw) || 0;
    this.lastDraw = now;
    if (this.time < 0 || Math.abs(target - this.time) > 0.25) this.time = target;
    else {
      // Advance with the page clock and drift toward the target, so uneven arrival never shows as uneven motion.
      if (moving) this.time += dt * this.speed;
      this.time += (target - this.time) * 0.1;
    }
    return (this.time = Math.min(this.time, this.newest));
  }
}
