import { expect, it } from 'vitest';
import * as THREE from 'three';
import { FabricNet, FINE_NET, KNOTTED_NET, type FabricFrame } from '../src/engine/robot/fabricNet';

const RIM = 0.53, R = 0.075;
const frame = (balls: number[], extra: Partial<FabricFrame> = {}): FabricFrame => ({
  cx: 0, sx: 0.33, sz: 0.33, rim: RIM, balls, count: balls.length / 3, radius: R, maxY: 0.78, gravity: new THREE.Vector3(0, -9.81, 0), ...extra });
const run = (net: FabricNet, f: FabricFrame, s: number) => { for (let t = 0; t < s; t += 1 / 60) net.update(1 / 60, f); };
const points = (net: FabricNet) => net.mesh.geometry.getAttribute('position');
const top = (net: FabricNet) => { const p = points(net); let y = -Infinity; for (let i = 0; i < p.count; i++) y = Math.max(y, p.getY(i)); return y; };

it('a ball pushes the net up into a dome, stays under it, and the net falls back when it leaves', () => {
  const net = new FabricNet('net', FINE_NET, 0.33, 0.33), ball = [0.05, RIM + 0.02, 0];
  run(net, frame(ball), 1.5);
  const p = points(net);
  expect(top(net)).toBeGreaterThan(RIM + 0.02 + R - 0.005);
  for (let i = 0; i < p.count; i++) expect(Math.hypot(p.getX(i) - ball[0], p.getY(i) - ball[1], p.getZ(i) - ball[2])).toBeGreaterThan(R - 0.004);
  run(net, frame([]), 2);
  expect(top(net)).toBeLessThanOrEqual(RIM + 0.001);
});

it('braking swings the slack net and it settles again', () => {
  const net = new FabricNet('net', KNOTTED_NET, 0.33, 0.33), p = points(net);
  const meanX = () => { let s = 0; for (let i = 0; i < p.count; i++) s += p.getX(i); return s / p.count; };
  run(net, frame([]), 2);
  const rest = meanX();
  run(net, frame([], { gravity: new THREE.Vector3(8, -9.81, 0) }), 0.3);
  const swing = meanX() - rest;
  expect(swing).toBeGreaterThan(0.0015);
  run(net, frame([]), 2);
  expect(Math.abs(meanX() - rest)).toBeLessThan(swing / 2);
});

it('a settled net stops working until something moves', () => {
  const net = new FabricNet('net', FINE_NET, 0.33, 0.33), f = frame([0, RIM, 0]);
  run(net, f, 3);
  const version = (points(net) as THREE.BufferAttribute).version;
  run(net, f, 0.5);
  expect((points(net) as THREE.BufferAttribute).version).toBe(version);
});
