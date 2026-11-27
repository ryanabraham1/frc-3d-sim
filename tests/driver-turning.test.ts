/**
 * Driver turning: keyboard rotate ramps from a gentle tap to full rate, the gamepad stick has a fine-aim curve,
 * and a swerve turning while driving fast keeps most of its yaw rate (rotation-priority desaturation) without any
 * module exceeding its top speed. Through the real Rapier loop in HeadlessSim for the 2026 REBUILT defaults.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { KEY_ROTATE_RAMP, KEY_ROTATE_START, RotateRamp, stickRotateCurve } from '../src/engine/input/rotateShaping';
import { InputManager } from '../src/engine/input/input';
import { swerveSpeedScale, swerveTurnPriority, TURN_PRIORITY } from '../src/engine/robot/drivetrain';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { HeadlessSim } from '../src/engine/testing/headless';
import { getSeason } from '../src/seasons';

beforeAll(async () => {
  await RAPIER.init();
});

/** Fastest module speed for a chassis twist (world x/z, like swerveSpeedScale). */
const peak = (vx: number, vz: number, w: number, yaw: number, hl: number, hw: number) => {
  let p = 0;
  for (const a of [-hl, hl]) for (const b of [-hw, hw]) {
    const rx = a * Math.cos(yaw) + b * Math.sin(yaw);
    const rz = -a * Math.sin(yaw) + b * Math.cos(yaw);
    p = Math.max(p, Math.hypot(vx + w * rz, vz - w * rx));
  }
  return p;
};

describe('keyboard rotate ramp', () => {
  it('a tap turns gently, holding reaches full rate in ~0.3 s, release stops at once', () => {
    const ramp = new RotateRamp();
    expect(ramp.update(1, 1 / 60)).toBeCloseTo(KEY_ROTATE_START, 6);
    expect(KEY_ROTATE_START).toBeGreaterThanOrEqual(0.35);
    expect(KEY_ROTATE_START).toBeLessThanOrEqual(0.45);
    let held = 1 / 60;
    let out = 0;
    while (held < 0.15) { out = ramp.update(1, 1 / 60); held += 1 / 60; }
    expect(out).toBeGreaterThan(KEY_ROTATE_START);
    expect(out).toBeLessThan(1);
    while (held < KEY_ROTATE_RAMP + 0.02) { out = ramp.update(1, 1 / 60); held += 1 / 60; }
    expect(out).toBe(1);
    expect(ramp.update(0, 1 / 60)).toBe(0);
    // Reversal starts the other way gently again.
    expect(ramp.update(-1, 1 / 60)).toBeCloseTo(-KEY_ROTATE_START, 6);
  });
  it('is frame-rate independent', () => {
    const at = (fps: number, seconds: number) => {
      const r = new RotateRamp();
      let v = 0;
      // Sample exactly `seconds` after the press (the press itself is the first frame).
      for (let i = 0; i <= Math.round(seconds * fps); i++) v = r.update(1, 1 / fps);
      return v;
    };
    expect(at(30, 0.2)).toBeCloseTo(at(120, 0.2), 6);
    expect(at(30, 0.5)).toBe(1);
    expect(at(240, 0.5)).toBe(1);
  });
  it('InputManager ramps held rotate keys and touch buttons with the real frame time', () => {
    // InputManager listens on window; stub it only here (a global window confuses the Rapier tests below).
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
    const im = new InputManager();
    im.virtual.held.add('rotateLeft');
    const first = im.read(1 / 60).rotate;
    expect(first).toBeGreaterThan(0.3);
    expect(first).toBeLessThan(0.5);
    let r = first;
    for (let i = 0; i < 20; i++) r = im.read(1 / 60).rotate;
    expect(r).toBe(1);
    im.virtual.held.delete('rotateLeft');
    expect(im.read(1 / 60).rotate).toBe(0);
    im.dispose();
    vi.unstubAllGlobals();
  });
});

describe('gamepad rotate curve', () => {
  it('fine near centre, full at full deflection, odd and monotonic', () => {
    expect(stickRotateCurve(0)).toBe(0);
    expect(stickRotateCurve(1)).toBeCloseTo(1, 10);
    expect(stickRotateCurve(-1)).toBeCloseTo(-1, 10);
    expect(stickRotateCurve(0.3)).toBeLessThan(0.15);
    expect(stickRotateCurve(-0.5)).toBeCloseTo(-stickRotateCurve(0.5), 10);
    for (let x = -1; x < 1; x += 0.05) expect(stickRotateCurve(x + 0.05)).toBeGreaterThan(stickRotateCurve(x));
  });
});

describe('rotation-priority swerve desaturation', () => {
  it('keeps the turn and never asks a module for more than top speed', () => {
    for (const yaw of [0, .4, 1.8]) for (const omega of [-7, 7]) for (const [vx, vz] of [[4, -3], [5, 0], [1, 0]]) {
      const s = swerveTurnPriority(vx, vz, omega, yaw, .35, .25, 5);
      const uniform = swerveSpeedScale(vx, vz, omega, yaw, .35, .25, 5);
      expect(s.omega).toBeGreaterThanOrEqual(Math.min(1, Math.max(uniform, TURN_PRIORITY)) - 1e-9);
      expect(peak(vx * s.translation, vz * s.translation, omega * s.omega, yaw, .35, .25)).toBeLessThanOrEqual(5 + 1e-9);
      if (uniform === 1) expect(s).toEqual({ translation: 1, omega: 1 });
    }
  });
});

describe('turning while driving fast (HeadlessSim, REBUILT defaults)', () => {
  it('180° at 4 m/s finishes well under the old 0.94 s with every module within top speed', () => {
    const season = getSeason('2026-rebuilt');
    const sim = new HeadlessSim(season, RAPIER, { robot: season.robotDefaults, alliance: 'blue', pose: { x: 5.6, y: 0.9, yaw: 0 } });
    try {
      const c = sim.robot.config;
      const drive = { ...IDLE_COMMAND, vx: 4 };
      for (let i = 0; i < 70; i++) sim.step(drive);
      const hl = c.frameLength / 2 - .06, hw = c.frameWidth / 2 - .06;
      let turned = 0;
      let last = sim.robot.pose.yaw;
      let t = 0;
      let worst = 0;
      while (turned < Math.PI && t < 2) {
        sim.step({ ...drive, omega: c.maxOmega });
        t += sim.physics.dt;
        const yaw = sim.robot.pose.yaw;
        turned += Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last));
        last = yaw;
        const v = sim.robot.body.linvel(), w = sim.robot.body.angvel().y;
        worst = Math.max(worst, peak(v.x, v.z, w, yaw, hl, hw));
      }
      expect(turned).toBeGreaterThanOrEqual(Math.PI);
      expect(t).toBeLessThan(0.85);
      expect(worst).toBeLessThanOrEqual(c.maxSpeed * 1.02);
    } finally {
      sim.dispose();
    }
  });
});
