import { expect, it } from 'vitest';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { SEASONS } from '../src/seasons';
import { HeadlessSim } from '../src/engine/testing/headless';
import { cloneConfig } from '../src/engine/robot/config';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { loadCad2026 } from './helpers/cad2026';
import type { RobotCommand } from '../src/engine/robot/robot';

const season = () => SEASONS.find(s => s.id === '2026-rebuilt')!;
// The plain box robot: these tests are about where the balls are, not about a drawn mechanism.
const box = (): ReturnType<typeof cloneConfig> => ({ ...cloneConfig(season().robotDefaults), bodyModel: '' });
const make = (config = box(), load = 0, pose = { x: 2, y: 2, yaw: 0 }) => {
  const sim = new HeadlessSim(season(), RAPIER, { robot: cloneConfig(config), alliance: 'blue', pose });
  sim.robot.enabled = true;
  sim.load(load);
  return sim;
};
const run = (sim: HeadlessSim, frames: number, cmd: RobotCommand = IDLE_COMMAND) => {
  for (let i = 0; i < frames; i++) { sim.step(cmd); sim.step(cmd); sim.robot.syncVisual(1 / 45); }
};
const local = (sim: HeadlessSim, i: number) => {
  const p = sim.pool.bodies[i].translation(), t = sim.robot.body.translation(), r = sim.robot.body.rotation();
  // Robot-frame position (the chassis here is only yawed).
  const yaw = 2 * Math.atan2(r.y, r.w), c = Math.cos(yaw), s = Math.sin(yaw);
  const dx = p.x - t.x, dz = p.z - t.z;
  return { x: dx * c - dz * s, y: p.y - t.y, z: dx * s + dz * c };
};

it('a wide shooter never lines balls up: each goes from the pile through the wheels without stopping, all across the drum', async () => {
  await RAPIER.init();
  const team = season().teamRobots!.find(t => t.team === 254)!, sim = make(team.config, 50);
  try {
    run(sim, 120);
    const r = sim.robot, bay = r.bay!, last = new Map<number, THREE.Vector3>(), still = new Map<number, number>();
    let parked = 0; const across: number[] = [];
    const cmd = { ...IDLE_COMMAND, shoot: true };
    for (let k = 0; k < 150; k++) {
      const before = new Set(r.held);
      sim.step(cmd); r.syncVisual(1 / 90);
      for (const i of before) if (!r.held.includes(i) && last.has(i)) across.push(last.get(i)!.z);
      for (const i of r.held) {
        if (!bay.inChannel(i)) { last.delete(i); continue; }
        expect(sim.pool.bodies[i].isEnabled()).toBe(true); // the very same body all the way
        const p = bay.localOf(i)!, was = last.get(i);
        if (was && p.distanceTo(was) < .001) still.set(i, (still.get(i) ?? 0) + 1); else still.set(i, 0);
        parked = Math.max(parked, still.get(i)!);
        last.set(i, p);
      }
    }
    expect(across.length).toBeGreaterThan(20);
    expect(parked).toBeLessThan(6);
    // Anywhere on the drum, not a few fixed lanes.
    const spots = new Set(across.map(z => Math.round(z / .03)));
    expect(spots.size).toBeGreaterThan(10);
    // Let go: nothing is pulled back out of the shooter, what was past the kicker still leaves.
    const inside = r.held.filter(i => bay.inChannel(i));
    for (let k = 0; k < 40; k++) { sim.step(); r.syncVisual(1 / 90); }
    for (const i of inside) expect(r.held.includes(i)).toBe(false);
    expect(r.held.some(i => bay.inChannel(i))).toBe(false);
  } finally { sim.dispose(); }
});

it('a single-file feeder keeps its balls as solid bodies nose to tail and leaves them there between bursts', async () => {
  await RAPIER.init();
  const team = season().teamRobots!.find(t => t.team === 4946)!, sim = make(team.config, 40);
  try {
    run(sim, 120);
    const r = sim.robot, lines = (r.bay as unknown as { lines: { i: number }[][] }).lines;
    for (let k = 0; k < 90; k++) { sim.step({ ...IDLE_COMMAND, shoot: true }); r.syncVisual(1 / 90); }
    const queue = lines[0].map(b => b.i);
    expect(queue.length).toBeGreaterThan(1);
    for (const i of queue) { expect(sim.pool.bodies[i].isEnabled()).toBe(true); expect(sim.pool.drawnElsewhere.has(i)).toBe(false); }
    const at = queue.map(i => r.bay!.localOf(i)!);
    for (let k = 1; k < at.length; k++) expect(at[k].distanceTo(at[k - 1])).toBeGreaterThan(.11);
    for (let k = 0; k < 200; k++) { sim.step(); r.syncVisual(1 / 90); }
    expect(lines[0].slice(0, queue.length).map(b => b.i)).toEqual(queue); // it may fill up behind them, never back out
  } finally { sim.dispose(); }
});

it('the drawn rotor itself pushes the FUEL it touches', async () => {
  await RAPIER.init();
  const team = season().teamRobots!.find(t => t.team === 1323)!, sim = make(team.config, 25);
  try {
    const r = sim.robot;
    run(sim, 120);
    const cad = (r.bay as unknown as { cad: { node: THREE.Object3D | null; body: { angvel(): { y: number } } | null }[] }).cad;
    const rotor = cad.find(c => c.node === r.rotorNodes()[0])!;
    expect(rotor.body).toBeTruthy();
    let fastest = 0;
    for (let k = 0; k < 250; k++) {
      sim.step({ ...IDLE_COMMAND, shoot: true });
      const drawn = r.floorRotors()[0].rate, spin = rotor.body!.angvel().y - r.body.angvel().y;
      if (k > 10) expect(Math.abs(spin - drawn)).toBeLessThan(2.5); // a step apart while it speeds up
      fastest = Math.max(fastest, Math.abs(spin));
    }
    expect(fastest).toBeGreaterThan(4);
  } finally { sim.dispose(); }
});

it('held FUEL are the pool\'s own live bodies, resting inside the hopper walls', async () => {
  await RAPIER.init();
  const sim = make(undefined, 20);
  try {
    expect(sim.robot.bay).not.toBeNull();
    run(sim, 120);
    const cav = sim.robot.fuelCavity()!;
    expect(sim.robot.bay!.stowed.size).toBe(20);
    for (const i of sim.robot.held) {
      expect(sim.pool.isStowed(i)).toBe(true);
      expect(sim.pool.bodies[i].isEnabled()).toBe(true);
      const p = local(sim, i);
      expect(p.x).toBeGreaterThan(cav.min.x - 0.01); expect(p.x).toBeLessThan(cav.max.x + 0.01);
      expect(Math.abs(p.z)).toBeLessThan(Math.max(cav.max.z, -cav.min.z) + 0.01);
      expect(p.y).toBeGreaterThan(cav.min.y); expect(p.y).toBeLessThan(cav.max.y + 0.01);
    }
  } finally { sim.dispose(); }
});

it('a captured ball is counted and drawn immediately, then pulled into the hopper as the same body', async () => {
  await RAPIER.init();
  const sim = make();
  try {
    const r = sim.robot, side = r.fuelIntakeSide();
    const t = r.body.translation();
    // Put a ball just in front of the intake mouth and run the intake.
    const idx = sim.pool.indices('reserve')[0];
    sim.pool.placeWorld(idx, new THREE.Vector3(t.x + side * (r.config.frameLength / 2 + 0.2), 0.08, t.z), undefined);
    const cmd = { ...IDLE_COMMAND, intake: true };
    let capturedAt = -1;
    for (let k = 0; k < 120 && capturedAt < 0; k++) { sim.step(cmd); if (r.held.length) capturedAt = k; }
    expect(capturedAt).toBeGreaterThanOrEqual(0);
    expect(r.held).toEqual([idx]);
    expect(sim.pool.bodies[idx].isEnabled()).toBe(true);
    expect(r.piecesInTransit).toBe(0);
    run(sim, 60, cmd);
    expect(r.bay!.stowed.has(idx)).toBe(true);
  } finally { sim.dispose(); }
});

it('an open hopper keeps intaking past full: extras roll over the rim as the same bodies, nothing is spawned', async () => {
  await RAPIER.init();
  const team = season().teamRobots!.find(t => t.team === 971)!;
  const sim = make(team.config, team.config.hopperCapacity);
  try {
    const r = sim.robot;
    expect(r.openHopper).toBe(true);
    run(sim, 120);
    const before = new Set(r.held);
    const poolBodies = sim.pool.count;
    // Feed more balls straight into the mouth than the hopper can hold.
    const side = r.fuelIntakeSide(), t = r.body.translation();
    const extras = sim.pool.indices('reserve').slice(0, 10);
    for (const i of extras) sim.pool.hold(i, r.id), r.held.push(i);
    run(sim, 240);
    expect(sim.pool.count).toBe(poolBodies);
    // Everything is accounted for: held, or loose on the field, never duplicated.
    const heldNow = new Set(r.held), escaped = [...before, ...extras].filter(i => !heldNow.has(i));
    for (const i of heldNow) expect(sim.pool.state[i]).toBe('held');
    for (const i of escaped) {
      expect(sim.pool.state[i]).toBe('field');
      expect(sim.pool.isStowed(i)).toBe(false);
    }
    void side; void t;
  } finally { sim.dispose(); }
});

it('shooting takes the ball nearest the launcher and that ball leaves, the rest stay', async () => {
  await RAPIER.init();
  const sim = make(undefined, 12);
  try {
    run(sim, 90);
    const before = new Set(sim.robot.held);
    run(sim, 30, { ...IDLE_COMMAND, shoot: true });
    expect(sim.robot.held.length).toBeLessThan(12);
    const gone = [...before].filter(i => !sim.robot.held.includes(i));
    for (const i of gone) expect(sim.pool.state[i]).toBe('field');
    for (const i of sim.robot.held) expect(sim.pool.isStowed(i)).toBe(true);
  } finally { sim.dispose(); }
});

it('every 2026 robot with a hopper holds its full rated load and loses none at rest', async () => {
  await RAPIER.init();
  await loadCad2026();
  const robots = [season().robotDefaults, ...season().teamRobots!.map(t => t.config)];
  let withBay = 0;
  for (const config of robots) {
    const sim = make(config);
    try {
      const r = sim.robot;
      r.optimizeVisual();
      if (!r.bay) continue;
      withBay++;
      const cap = r.config.hopperCapacity;
      run(sim, 55, { ...IDLE_COMMAND, intake: true }); // the capacity counts the space a deployed extension adds
      sim.load(cap);
      run(sim, 150);
      // Tipped in all at once, an open hopper may let a few of the last ones roll off its heap.
      const least = r.openHopper ? Math.floor(cap * 0.93) : cap;
      expect(r.held.length, String(config.model)).toBeGreaterThanOrEqual(least);
      expect([config.model, r.bay.count, sim.pool.indices('field').length]).toEqual([config.model, r.held.length, cap - r.held.length]);
    } finally { sim.dispose(); }
  }
  expect(withBay).toBeGreaterThanOrEqual(15);
}, 300_000);

it('a deep pile simulates only its top layers; the buried ones ride the chassis and come back when the pile is used up', async () => {
  await RAPIER.init();
  const sim = make({ ...box(), height: 0.76 }, 0);
  try {
    const r = sim.robot, bay = r.bay!;
    sim.load(60);
    run(sim, 200);
    // The lower layers are buried, nothing is lost, and every ball is still inside the hopper.
    expect(bay.count).toBeGreaterThanOrEqual(58); // one or two may roll off the heap
    expect(r.held.length).toBe(bay.count);
    expect(bay.buriedCount).toBeGreaterThan(0);
    expect(bay.stowed.size).toBeLessThan(60);
    expect(bay.stowed.size).toBeGreaterThanOrEqual(8);
    const cav = r.fuelCavity()!;
    for (const i of r.held) {
      const p = local(sim, i);
      expect(p.x).toBeGreaterThan(cav.min.x - 0.02); expect(p.x).toBeLessThan(cav.max.x + 0.02);
      expect(p.y).toBeGreaterThan(cav.min.y - 0.02);
    }
    // Driving carries the buried layers with the robot: they stay at the same spot in the hopper.
    const before = r.held.map(i => local(sim, i));
    run(sim, 90, { ...IDLE_COMMAND, vx: 1.5 });
    const after = r.held.map(i => local(sim, i));
    const drift = Math.max(...before.map((b, k) => Math.hypot(b.x - after[k].x, b.z - after[k].z)));
    expect(drift).toBeLessThan(0.3);
    // Shooting everything wakes the buried layers as the live ones run out: every ball leaves, none is stranded.
    run(sim, 900, { ...IDLE_COMMAND, shoot: true });
    expect(r.held.length).toBe(0);
    expect(bay.count).toBe(0);
  } finally { sim.dispose(); }
}, 300_000);

it('a ball taken in on top of a buried pile lands above the raised floor and stays in the hopper', async () => {
  await RAPIER.init();
  const sim = make(undefined, 0);
  try {
    const r = sim.robot, bay = r.bay!;
    sim.load(38);
    run(sim, 200);
    expect(bay.buriedCount).toBeGreaterThan(0);
    const side = r.fuelIntakeSide(), t = r.body.translation();
    const idx = sim.pool.indices('reserve')[0];
    sim.pool.placeWorld(idx, new THREE.Vector3(t.x + side * (r.config.frameLength / 2 + 0.2), 0.08, t.z), undefined);
    run(sim, 150, { ...IDLE_COMMAND, intake: true });
    expect(r.held).toContain(idx);
    expect(bay.count).toBe(r.held.length);
    const cav = r.fuelCavity()!, p = local(sim, idx);
    expect(p.x).toBeGreaterThan(cav.min.x - 0.02); expect(p.x).toBeLessThan(cav.max.x + 0.02);
    expect(p.y).toBeGreaterThan(cav.min.y);
  } finally { sim.dispose(); }
}, 300_000);

it('works a few stragglers over to the feeder and shoots them all', async () => {
  await RAPIER.init();
  const sim = make(undefined, 3);
  try {
    for (let n = 0; n < 400; n++) { sim.step({ ...IDLE_COMMAND, shoot: true }); sim.robot.syncVisual(1 / 90); }
    expect(sim.robot.held).toHaveLength(0);
    expect(sim.fired).toBe(3);
  } finally { sim.dispose(); }
});

it.each([[2910, false], [4414, true]])('team %s pulls its intake in while shooting (shaking: %s) and runs it out again after', async (n, shakes) => {
  await RAPIER.init();
  const { readFileSync } = await import('node:fs');
  const { decodeCadModel, setCadModelsEnabled } = await import('../src/engine/robot/cadModels');
  const team = season().teamRobots!.find(t => t.team === n)!, id = team.config.model!, b = readFileSync(`public/models/robots/2026/${id}.glb`);
  await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  setCadModelsEnabled(true);
  const sim = make(team.config, 30);
  try {
    const out = () => (sim.robot as unknown as { anim: { out: number } }).anim.out;
    run(sim, 120);
    expect(out()).toBe(1);
    let low = 1, turns = 0, last = 1, dir = 0;
    for (let k = 0; k < 200 && sim.robot.held.length > 1; k++) {
      sim.step({ ...IDLE_COMMAND, shoot: true });
      const now = out(), d = Math.sign(now - last);
      if (d && dir && d !== dir) turns++;
      if (d) dir = d;
      last = now; low = Math.min(low, now);
    }
    expect(low).toBeLessThan(.75);
    if (shakes) expect(turns).toBeGreaterThan(2); else expect(turns).toBe(0);
    run(sim, 120);
    expect(out()).toBe(1);
  } finally { sim.dispose(); setCadModelsEnabled(false); }
});
