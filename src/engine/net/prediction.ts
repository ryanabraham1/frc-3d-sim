import { yawFromQuat } from '../coords';
import type { Robot } from '../robot/robot';
import { wrapAngle } from '../units';
import type { RobotNetState } from './protocol';

interface PoseSample {
  t: number;
  x: number;
  z: number;
  yaw: number;
}

/** Corrections larger than this snap instead of blending (m / rad). */
const SNAP_DIST = 1.0;
const SNAP_YAW = 1.0;
/** Longest round trip a single ack may report (s); anything slower is a stall, not the link. */
const MAX_RTT_SAMPLE = 1.0;
/** Fraction of the measured error removed per snapshot (~30 Hz). */
const BLEND = 0.3;
const DEADZONE = 0.012;
const DEADZONE_YAW = 0.012;
/**
 * A contact that went differently here and on the host (a cage, a wall, another robot) leaves the two robots at different
 * speeds, and acceleration-limited wheels keep that difference for as long as the driver keeps changing direction: correcting
 * only the position dragged the robot back with every snapshot, for seconds. Velocity differences above these (m/s, rad/s;
 * below is timing noise) are removed too, this fraction per snapshot.
 */
const DEADZONE_VEL = 0.12;
const DEADZONE_SPIN = 0.25;
const BLEND_VEL = 0.4;
/** Velocities are measured between host poses this far apart (s). */
const MIN_VEL_SPAN = 0.03;
const MAX_VEL_SPAN = 0.12;
/** Time constant of the drawn correction easing (s). */
const OFFSET_TAU = 0.09;
/** Input delay samples are compared over this long (s): long enough to span a stall, short enough to follow a route change. */
const BASE_DELAY_WINDOW = 2;

/**
 * Client-side prediction for the driver's own robot. The client drives its robot immediately with local
 * physics (field colliders and nearby piece collision proxies) and keeps a pose history.
 * Acknowledged inputs anchor host simulation timestamps to local pose history. Packet arrival jitter
 * cannot shift which pose is compared. A fraction of the error is removed from the current pose and
 * the whole history, so it is not counted twice. RTT is a fallback until an input is acknowledged.
 */
export class Predictor {
  /** Toggle for debugging (`game.predictor.enabled = false`). */
  enabled = true;
  /** Currently predicting (robot enabled, not climbing). */
  active = false;
  /** Smoothed round-trip time (s). */
  rtt = 0;
  corrections = 0;
  snaps = 0;
  velocityCorrections = 0;
  /** Visual-only offsets (m / rad): each correction moves the body at once but is drawn eased out, so the
   * robot glides to the host's pose instead of stepping 30 times a second. */
  offX = 0;
  offZ = 0;
  offYaw = 0;
  private readonly hist: PoseSample[] = [];
  private readonly sendTimes = new Map<number, number>();
  private lastAck = 0;
  /** The host pose velocities are measured from. */
  private velFrom: { t: number; x: number; z: number; yaw: number } | null = null;
  private pending: { state: RobotNetState; localMs: number; running: boolean; hostTime?: number } | null = null;
  /** Host simulation time mapped to the local prediction timeline using acknowledged inputs. */
  private hostToLocal: number | null = null;

  /** Local time (ms) at which our own inputs had reached what the host simulated at `hostTime` (s); null before the first ack. */
  localTimeOf(hostTime: number): number | null {
    return this.hostToLocal === null ? null : (hostTime + this.hostToLocal) * 1000;
  }
  /** Recent `sent - hostTime` samples; the largest is the link's base delay. */
  private readonly delaySamples: { at: number; offset: number }[] = [];

  constructor(private readonly robot: Robot) {}

  /** TCP can deliver many snapshots together after a stall. Reconcile only the newest before driving. */
  queueSnapshot(state: RobotNetState, localMs: number, running: boolean, hostTime?: number): void {
    this.pending = { state, localMs, running, hostTime };
  }

  flush(): void {
    const pending = this.pending;
    this.pending = null;
    if (pending) this.onSnapshot(pending.state, pending.localMs, pending.running, pending.hostTime);
  }

  /** Ease the visual correction offsets toward zero (call once per drawn frame). */
  decayOffset(dt: number): void {
    const k = Math.exp(-dt / OFFSET_TAU);
    this.offX *= k;
    this.offZ *= k;
    this.offYaw *= k;
    if (Math.abs(this.offX) + Math.abs(this.offZ) + Math.abs(this.offYaw) < 1e-4) this.offX = this.offZ = this.offYaw = 0;
  }

  onSent(seq: number, localMs: number): void {
    this.sendTimes.set(seq, localMs);
  }

  /** Record the predicted pose after a local physics step. */
  record(localMs: number): void {
    const t = this.robot.body.translation();
    const r = this.robot.body.rotation();
    this.hist.push({ t: localMs / 1000, x: t.x, z: t.z, yaw: yawFromQuat(r) });
    const cutoff = localMs / 1000 - 3;
    while (this.hist.length && this.hist[0].t < cutoff) this.hist.shift();
  }

  /** A snapshot arrived with the host's view of our robot. */
  onSnapshot(ss: RobotNetState, localMs: number, running: boolean, hostTime?: number): void {
    if (ss.cmdSeq > this.lastAck) {
      const sent = this.sendTimes.get(ss.cmdSeq);
      if (sent !== undefined) {
        if (hostTime !== undefined && Number.isFinite(hostTime)) {
          // Arrival time includes network stalls. The snapshot's simulation time does not.
          // An ack anchors the input timeline. Use the link's base delay, the quickest recent sample: an ack held up by a
          // stall says nothing about when the host's pose was ours (it kept driving on the last command), and averaging
          // it in read 100 ms of Wi-Fi stall as a 30 cm error at 3 m/s and rubber-banded the robot.
          const base = this.baseOffset(sent / 1000 - hostTime, localMs / 1000);
          this.hostToLocal = this.hostToLocal === null ? base : this.hostToLocal + (base - this.hostToLocal) * 0.1;
        }
        // One stall (e.g. the host still loading the match when our first commands arrive) must not
        // poison the estimate: samples are capped, and the estimate falls fast but rises slowly. A
        // multi-second RTT would compare the host's pose with where we were seconds ago and drag the
        // robot backwards — drivers saw that as "can't move".
        const sample = Math.min(MAX_RTT_SAMPLE, (localMs - sent) / 1000);
        if (this.rtt === 0) this.rtt = sample;
        else this.rtt += (sample - this.rtt) * (sample < this.rtt ? 0.5 : 0.1);
      }
      this.lastAck = ss.cmdSeq;
      for (const k of this.sendTimes.keys()) if (k <= ss.cmdSeq) this.sendTimes.delete(k);
    }

    // A tipped-over robot is posed from snapshots until the host sets it back on its wheels.
    const can = this.enabled && running && ss.enabled && ss.climbPhase === 0 && !(ss.tipped ?? 0);
    if (!can) {
      this.active = false;
      this.hostToLocal = null;
      this.delaySamples.length = 0;
      this.velFrom = null;
      return;
    }
    if (!this.active) {
      this.active = true;
      this.snap(ss);
      return;
    }
    const at = hostTime !== undefined && this.hostToLocal !== null ? hostTime + this.hostToLocal : localMs / 1000 - this.rtt;
    const h = this.sampleAt(at);
    if (!h) return;
    const ex = ss.x - h.x;
    const ez = ss.z - h.z;
    const ey = wrapAngle(ss.yaw - h.yaw);
    // Current local tilt and delayed host tilt differ naturally on bumps and piece piles.
    // Real tipped/climbing/disabled states already stop prediction through `can` above.
    if (Math.hypot(ex, ez) > SNAP_DIST || Math.abs(ey) > SNAP_YAW) {
      this.snap(ss);
      return;
    }
    if (hostTime !== undefined && this.hostToLocal !== null) this.matchVelocity(ss, hostTime, h, at);
    // Tiny errors are noise (RTT estimate wobble): correcting them every snapshot is visible jitter.
    const dist = Math.hypot(ex, ez);
    if (dist < DEADZONE && Math.abs(ey) < DEADZONE_YAW) return;
    // Small errors are removed gently, large ones faster.
    const blend = Math.min(0.6, BLEND * (0.5 + dist / 0.15));
    const dx = ex * blend;
    const dz = ez * blend;
    const dy = ey * blend;
    const b = this.robot.body;
    const t = b.translation();
    // Turn the chassis by dy about world up, keeping its tilt.
    const r = b.rotation();
    const sy = Math.sin(dy / 2);
    const cy = Math.cos(dy / 2);
    b.setTranslation({ x: t.x + dx, y: t.y, z: t.z + dz }, true);
    b.setRotation({ x: cy * r.x + sy * r.z, y: cy * r.y + sy * r.w, z: cy * r.z - sy * r.x, w: cy * r.w - sy * r.y }, true);
    // Shift both interpolation endpoints; otherwise the visual offset only cancels a fraction
    // of the correction when a snapshot arrives between physics steps.
    this.robot.shiftPreviousPose(dx, dz, dy);
    for (const p of this.hist) {
      p.x += dx;
      p.z += dz;
      p.yaw += dy;
    }
    this.offX -= dx;
    this.offZ -= dz;
    this.offYaw -= dy;
    this.corrections++;
  }

  /** Compare how far the host and our own history moved between two host poses, and take out part of the difference. */
  private matchVelocity(ss: RobotNetState, hostTime: number, h: PoseSample, at: number): void {
    const from = this.velFrom;
    const span = from ? hostTime - from.t : 0;
    if (from && span > 0 && span < MIN_VEL_SPAN) return; // too close together to tell: measure from the same pose next time
    this.velFrom = { t: hostTime, x: ss.x, z: ss.z, yaw: ss.yaw };
    const start = from && at - span;
    if (!from || start === null || span <= 0 || span > MAX_VEL_SPAN || !this.hist.length || start < this.hist[0].t) return;
    const h0 = this.sampleAt(start);
    if (!h0) return;
    const ex = (ss.x - from.x - (h.x - h0.x)) / span;
    const ez = (ss.z - from.z - (h.z - h0.z)) / span;
    const ew = (wrapAngle(ss.yaw - from.yaw) - wrapAngle(h.yaw - h0.yaw)) / span;
    const dvx = Math.hypot(ex, ez) > DEADZONE_VEL ? ex * BLEND_VEL : 0;
    const dvz = dvx || Math.hypot(ex, ez) > DEADZONE_VEL ? ez * BLEND_VEL : 0;
    const dw = Math.abs(ew) > DEADZONE_SPIN ? ew * BLEND_VEL : 0;
    if (!dvx && !dvz && !dw) return;
    this.robot.nudgeVelocity(dvx, dvz, dw);
    // As if we had moved this way since then, so the same difference isn't measured again a round trip long. The pose itself
    // is left to the position correction.
    const now = this.hist[this.hist.length - 1].t;
    for (const p of this.hist) {
      if (p.t >= now) break;
      const back = now - Math.max(p.t, at);
      p.x -= dvx * back;
      p.z -= dvz * back;
      p.yaw -= dw * back;
    }
    this.velocityCorrections++;
  }

  private baseOffset(offset: number, now: number): number {
    const s = this.delaySamples;
    s.push({ at: now, offset });
    while (s[0].at < now - BASE_DELAY_WINDOW) s.shift();
    let best = -Infinity;
    for (const x of s) if (x.offset > best) best = x.offset;
    return best;
  }

  private snap(ss: RobotNetState): void {
    const b = this.robot.body;
    b.setTranslation({ x: ss.x, y: ss.y, z: ss.z }, true);
    const q = ss.rot ?? [0, Math.sin(ss.yaw / 2), 0, Math.cos(ss.yaw / 2)];
    b.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.robot.resetDriveState();
    this.hist.length = 0;
    this.velFrom = null;
    this.offX = this.offZ = this.offYaw = 0;
    this.snaps++;
  }

  private sampleAt(t: number): PoseSample | null {
    const h = this.hist;
    if (!h.length) return null;
    if (t <= h[0].t) return h[0];
    for (let i = h.length - 1; i >= 0; i--) {
      if (h[i].t <= t) {
        const a = h[i];
        const b = h[i + 1];
        if (!b || b.t === a.t) return a;
        const k = (t - a.t) / (b.t - a.t);
        return { t, x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * k };
      }
    }
    return h[h.length - 1];
  }
}
