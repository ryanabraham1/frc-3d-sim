import { describe, expect, it } from 'vitest';
import { Predictor } from '../src/engine/net/prediction';
import type { RobotNetState } from '../src/engine/net/protocol';
import type { Robot } from '../src/engine/robot/robot';

/** Minimal stand-in for a Rapier body: pose only. */
function fakeRobot() {
  const pos = { x: 0, y: 0, z: 0 };
  let rot = { x: 0, y: 0, z: 0, w: 1 };
  const body = {
    translation: () => ({ ...pos }),
    rotation: () => ({ ...rot }),
    setTranslation: (p: typeof pos) => Object.assign(pos, p),
    setRotation: (q: typeof rot) => (rot = { ...q }),
    setLinvel: () => {},
    setAngvel: () => {},
  };
  const vel = { x: 0, z: 0, w: 0 };
  const nudgeVelocity = (x: number, z: number, w: number) => { vel.x += x; vel.z += z; vel.w += w; };
  return { robot: { body, resetDriveState() {}, shiftPreviousPose() {}, nudgeVelocity } as unknown as Robot, pos, vel };
}

const net = (x: number, z: number, seq = 0): RobotNetState => ({
  id: 0, x, y: 0, z, yaw: 0, turretYaw: 0, held: 0, enabled: true, climbPhase: 0, climbLevel: 0, climbSlot: null, climbProgress: 0, cmdSeq: seq,
});

describe('Predictor', () => {
  it('reconciles only the newest pose when a connection releases a burst of queued snapshots', () => {
    const { robot, pos } = fakeRobot();
    const p = new Predictor(robot);
    p.onSnapshot(net(0, 0), 0, true);
    pos.x = 2;
    p.record(1000);
    // Old frames would snap the driver backwards even though the newest frame agrees with prediction.
    for (let i = 0; i < 20; i++) p.queueSnapshot(net(i / 10, 0), 1000, true);
    p.queueSnapshot(net(2, 0), 1000, true);
    p.flush();
    expect(pos.x).toBe(2);
    expect(p.snaps).toBe(1);
    expect(p.corrections).toBe(0);
    p.flush();
    expect(p.corrections).toBe(0);
    p.queueSnapshot({ ...net(2, 0), enabled: false }, 1100, true);
    p.flush();
    expect(p.active).toBe(false);
  });
  it('snaps on activation, then blends out the error measured one RTT ago', () => {
    const { robot, pos } = fakeRobot();
    const p = new Predictor(robot);
    p.onSnapshot(net(1, 0), 0, true);
    expect(p.active).toBe(true);
    expect(pos.x).toBe(1);

    // RTT = 200 ms (command 1 sent at t=800, acknowledged at t=1000).
    // Predict: move +1 m/s in x for 1 s, recording every 100 ms.
    for (let t = 0; t <= 1000; t += 100) {
      pos.x = 1 + t / 1000;
      p.record(t);
    }
    p.onSent(1, 800);
    // Host agrees with where we were at t=800 (1.8) → no correction.
    p.onSnapshot(net(1.8, 0, 1), 1000, true);
    expect(p.rtt).toBeCloseTo(0.2, 5);
    expect(pos.x).toBeCloseTo(2.0, 5);
  });

  it('recovers quickly from one stalled round trip (host still loading the match)', () => {
    const { robot } = fakeRobot();
    const p = new Predictor(robot);
    // First command acknowledged 4 s late, then the link is 30 ms.
    p.onSent(1, 0);
    p.onSnapshot(net(0, 0, 1), 4000, true);
    expect(p.rtt).toBeLessThanOrEqual(1);
    for (let k = 2; k < 8; k++) {
      p.onSent(k, 4000 + k * 250);
      p.onSnapshot(net(0, 0, k), 4000 + k * 250 + 30, true);
    }
    expect(p.rtt).toBeLessThan(0.05);
  });

  it('corrects a position error progressively and shifts history so it is not double-counted', () => {
    const { robot, pos } = fakeRobot();
    const p = new Predictor(robot);
    p.onSnapshot(net(0, 0), 0, true);
    for (let t = 0; t <= 1000; t += 100) p.record(t);
    // RTT is zero: the host is 0.5 m ahead of the newest predicted sample.
    p.onSnapshot(net(0.5, 0), 1000, true);
    expect(pos.x).toBeCloseTo(0.3, 5);
    // Repeating the report removes part of the remaining error, not the original error again.
    p.onSnapshot(net(0.5, 0), 1000, true);
    expect(pos.x).toBeCloseTo(0.41, 5);
  });

  it('takes over the host speed after a contact went differently here, instead of being dragged back with every snapshot', () => {
    // The host's robot keeps doing 2 m/s; ours came out of a collision at 1 m/s and (wheels at their limit) stays there.
    const run = (matchSpeed: boolean) => {
      const { robot, pos, vel } = fakeRobot();
      if (!matchSpeed) robot.nudgeVelocity = () => {};
      const p = new Predictor(robot);
      vel.x = 1;
      p.onSent(1, 0);
      p.record(0);
      p.onSnapshot(net(0, 0, 1), 0, true, 0);
      let worst = 0;
      for (let k = 1; k <= 180; k++) {
        pos.x += vel.x / 90;
        p.record((k * 1000) / 90);
        if (k % 3 === 0) p.onSnapshot(net((2 * k) / 90, 0, 1 + k), (k * 1000) / 90, true, k / 90);
        p.onSent(2 + k, (k * 1000) / 90);
        if (k > 90) worst = Math.max(worst, Math.abs(pos.x - (2 * k) / 90));
      }
      return { worst, speed: vel.x, snaps: p.snaps };
    };
    const fixed = run(true), before = run(false);
    expect(before.worst).toBeGreaterThan(0.05);
    expect(fixed.worst).toBeLessThan(0.03);
    expect(Math.abs(fixed.speed - 2)).toBeLessThan(0.15);
    expect(fixed.snaps).toBe(1);
  });

  it('uses simulation timestamps instead of packet arrival time after a network delay', () => {
    const { robot, pos } = fakeRobot();
    const p = new Predictor(robot);
    p.onSnapshot(net(0, 0), 0, true, 4);
    for (let t = 0; t <= 2000; t += 100) { pos.x = t / 1000; p.record(t); }
    p.onSent(1, 1000);
    p.onSnapshot(net(1, 0, 1), 1200, true, 5);
    // The next host pose is accurate at local t=1300, but the packet arrives 300 ms late.
    p.onSnapshot(net(1.3, 0, 1), 1800, true, 5.3);
    expect(pos.x).toBeCloseTo(2, 5);
    expect(p.corrections).toBe(0);
    expect(p.offX).toBe(0);
  });

  it('keeps comparing against the base input delay when an ack is held up by a stall', () => {
    const { robot, pos } = fakeRobot();
    const p = new Predictor(robot);
    p.onSnapshot(net(0, 0), 0, true, 0);
    // A robot at 3 m/s; the host runs 100 ms behind what we sent.
    for (let t = 0; t <= 3000; t += 10) { pos.x = (t / 1000) * 3; p.record(t); }
    let seq = 0;
    const ack = (sentMs: number, hostTime: number, x: number) => {
      p.onSent(++seq, sentMs);
      p.onSnapshot(net(x, 0, seq), sentMs + 150, true, hostTime);
    };
    for (let t = 1000; t <= 2000; t += 100) ack(t, (t + 100) / 1000, (t / 1000) * 3);
    expect(p.corrections).toBe(0);
    // The next commands sit in a stall for an extra 100 ms. The host's pose still matches ours one base delay ago.
    for (let t = 2100; t <= 2500; t += 100) ack(t, (t + 200) / 1000, ((t + 100) / 1000) * 3);
    expect(p.corrections).toBe(0);
    expect(pos.x).toBeCloseTo(9, 5);
  });
  it('does not reset an accurately predicted moving robot because a delayed snapshot has different tilt', () => {
    const { robot, pos } = fakeRobot();
    let resets = 0;
    robot.resetDriveState = () => { resets++; };
    const p = new Predictor(robot);
    p.onSnapshot(net(0, 0), 0, true);
    for (let t = 0; t <= 1000; t += 100) { pos.x = t / 1000; p.record(t); }
    robot.body.setRotation({ x: Math.sin(0.3 / 2), y: 0, z: 0, w: Math.cos(0.3 / 2) }, true);
    p.onSent(1, 800);
    p.onSnapshot({ ...net(0.8, 0, 1), rot: [0, 0, 0, 1] }, 1000, true);
    expect(p.active).toBe(true);
    expect(pos.x).toBeCloseTo(1, 5);
    expect(p.snaps).toBe(1);
    expect(resets).toBe(1);
  });

  it('snaps on large errors and stops predicting while climbing or disabled', () => {
    const { robot, pos } = fakeRobot();
    const p = new Predictor(robot);
    p.onSnapshot(net(0, 0), 0, true);
    p.record(0);
    p.onSnapshot(net(5, 0), 10, true);
    expect(pos.x).toBe(5);
    expect(p.snaps).toBe(2);
    p.onSnapshot({ ...net(5, 0), climbPhase: 2 }, 20, true);
    expect(p.active).toBe(false);
    p.onSnapshot(net(5, 0), 30, false);
    expect(p.active).toBe(false);
  });
});
