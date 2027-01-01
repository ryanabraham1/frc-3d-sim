import type { Alliance } from '../coords';
import { bumpersTouch } from '../ai/steering';
import type { Robot } from '../robot/robot';

export interface TrafficStats {
  /** Seconds (summed over teammate pairs) bumper to bumper while both were trying to drive. */
  contact: number;
  /** Seconds two teammates stood nose to nose: close, both nearly still, at least one of them not done yet. */
  jam: number;
  /** The longest single jam (s). */
  longest: number;
}

/** Measures how much teammates get in each other's way. Call `step` after every physics step. */
export class TrafficMeter {
  readonly stats: Record<Alliance, TrafficStats> = { blue: { contact: 0, jam: 0, longest: 0 }, red: { contact: 0, jam: 0, longest: 0 } };
  /** Every jam over half a second: when it ended, who, how long and where. */
  readonly jams: { t: number; robots: [number, number]; seconds: number; at: { x: number; y: number } }[] = [];
  private readonly still = new Map<number, number>();

  private t = 0;

  private end(key: number, a: Robot, b: Robot): void {
    const seconds = this.still.get(key) ?? 0;
    if (seconds >= 0.5) this.jams.push({ t: this.t, robots: [a.id, b.id], seconds, at: { x: (a.pose.x + b.pose.x) / 2, y: (a.pose.y + b.pose.y) / 2 } });
    this.still.delete(key);
  }

  step(robots: readonly Robot[], dt: number): void {
    this.t += dt;
    for (let i = 0; i < robots.length; i++) for (let j = i + 1; j < robots.length; j++) {
      const a = robots[i], b = robots[j], key = i * 16 + j;
      if (a.alliance !== b.alliance) continue;
      const wants = (r: Robot) => Math.hypot(r.lastCommand.vx, r.lastCommand.vy) > 0.5;
      const working = (r: Robot) => r.lastCommand.shoot || r.lastCommand.pass || r.midShot;
      const near = a.enabled && b.enabled && !a.isClimbing && !b.isClimbing && bumpersTouch(a.pose, a.footprint, b.pose, b.footprint, 0.15);
      if (!near) { this.end(key, a, b); continue; }
      const s = this.stats[a.alliance];
      if (wants(a) && wants(b) && bumpersTouch(a.pose, a.footprint, b.pose, b.footprint, 0.03)) s.contact += dt;
      // Forces that cancel out leave a jammed bot commanding almost nothing, so stillness counts, not the stick.
      if (a.speed > 0.35 || b.speed > 0.35 || working(a) || working(b)) { this.end(key, a, b); continue; }
      const t = (this.still.get(key) ?? 0) + dt;
      this.still.set(key, t);
      if (t < 0.5) continue;
      s.jam += t - dt < 0.5 ? t : dt;
      s.longest = Math.max(s.longest, t);
    }
  }
}
