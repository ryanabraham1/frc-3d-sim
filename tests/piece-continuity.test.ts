import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND, type RobotCommand } from '../src/engine/robot/robot';
import { cloneConfig } from '../src/engine/robot/config';
import { liftJoint, LIFT_ACCEL, LIFT_RATE } from '../src/engine/robot/scoringReadiness';
import { SEASONS } from '../src/seasons';
import * as C24 from '../src/seasons/2024-crescendo/constants';
import * as C25 from '../src/seasons/2025-reefscape/constants';
import * as C26 from '../src/seasons/2026-rebuilt/constants';
import type { ReefscapeFieldRefs } from '../src/seasons/2025-reefscape/field';
import type { CrescendoFieldRefs } from '../src/seasons/2024-crescendo/field';

/**
 * Game pieces never teleport: wherever a piece is drawn (its field body, a robot's held mesh, an intake / indexer token,
 * a goal's own mesh), it is drawn close by on the next frame too, right through pickups, handoffs, shots and scoring.
 */
beforeAll(async () => { await RAPIER.init(); });
const season = (year: string) => SEASONS.find((s) => s.id.startsWith(year))!;
interface Drawn { p: THREE.Vector3; axis: THREE.Vector3; where: string }
const visible = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };

/** Every piece drawn right now. `axis`: a ring's hole (its flip shows), up for the rest. */
function drawn(sim: HeadlessSim, extra: [THREE.Object3D, string][]): Drawn[] {
  const out: Drawn[] = [], q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), z = new THREE.Vector3(0, 0, 1);
  sim.robot.visual.updateMatrixWorld(true);
  for (let i = 0; i < sim.pool.count; i++) if (sim.pool.isDrawn(i)) {
    const t = sim.pool.position(i), r = sim.pool.bodies[i].rotation();
    out.push({ p: new THREE.Vector3(t.x, t.y, t.z), axis: up.clone().applyQuaternion(q.set(r.x, r.y, r.z, r.w)), where: 'field' });
  }
  const mesh = (o: THREE.Object3D, where: string, axis: THREE.Vector3) => {
    if (visible(o)) { o.updateWorldMatrix(true, false); out.push({ p: o.getWorldPosition(new THREE.Vector3()), axis: axis.clone().applyQuaternion(o.getWorldQuaternion(q)), where }); }
  };
  for (const [o, where] of extra) mesh(o, where, z);
  sim.robot.visual.traverse((o) => { if (o.userData.flowToken) mesh(o, 'token', up); });
  return out;
}

/** Run a command and list every drawn piece that jumped (or came from / went nowhere) between two frames. */
function jumps(sim: HeadlessSim, extra: [THREE.Object3D, string][], seconds: number, cmd: RobotCommand, limit: number, turn = 180): string[] {
  const dt = sim.physics.dt, bad: string[] = [];
  let before = drawn(sim, extra);
  for (let n = 0; n < seconds / dt; n++) {
    for (const c of sim.ctx.clock.advance(dt)) sim.rules.onPeriodChange(c);
    sim.step(cmd); sim.robot.syncVisual(dt); sim.rules.updateVisuals!(dt, n * dt);
    const now = drawn(sim, extra);
    for (const [a, b, what] of [[now, before, 'appeared'], [before, now, 'vanished']] as const) for (const d of a) {
      const near = b.reduce<Drawn | null>((best, x) => (!best || x.p.distanceTo(d.p) < best.p.distanceTo(d.p) ? x : best), null);
      const gap = near ? near.p.distanceTo(d.p) : Infinity, angle = near ? THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.abs(near.axis.dot(d.axis))))) : 0;
      if (gap > limit || (turn < 180 && angle > turn)) bad.push(`${(n * dt).toFixed(2)} s: ${d.where} ${what} ${gap.toFixed(2)} m, ${angle.toFixed(0)}° from ${near?.where} at ${d.p.toArray().map((x) => x.toFixed(2))}`);
    }
    before = now;
  }
  return bad;
}

function start(year: string, team: string, pose: { x: number; y: number; yaw: number }): HeadlessSim {
  const s = season(year), sim = new HeadlessSim(s, RAPIER, { robot: cloneConfig(s.teamRobots!.find((t) => t.id === team)!.config), alliance: 'blue', pose, station: 2 });
  if (year !== '2026') { sim.rules.onPeriodChange(sim.ctx.clock.start()); for (const c of sim.ctx.clock.advance(18)) sim.rules.onPeriodChange(c); }
  sim.robot.held.length = 0;
  for (let i = 0; i < sim.pool.count; i++) if (sim.pool.state[i] !== 'reserve') sim.pool.reserve(i, 'spare');
  return sim;
}
const settle = (sim: HeadlessSim, cmd = IDLE_COMMAND) => { for (let n = 0; n < 90; n++) { sim.step(cmd); sim.robot.syncVisual(1 / 90); sim.rules.updateVisuals!(1 / 90, 0); } };
const hold = (sim: HeadlessSim, i: number) => { sim.pool.hold(i, sim.robot.id); sim.robot.held.push(i); };
/** A field spot inside one of the robot's floor intake mouths. */
function mouth(sim: HeadlessSim, z: number, inside: (w: THREE.Vector3) => boolean): { x: number; y: number } {
  const o = sim.robot.pose;
  for (let d = 0.2; d < 1.4; d += 0.02) for (let a = 0; a < 6.28; a += 0.09) {
    const x = o.x + Math.cos(a) * d, y = o.y + Math.sin(a) * d;
    if (inside(sim.frame.toWorld(x, y, z))) return { x, y };
  }
  throw new Error('no floor intake mouth');
}

describe('2024 NOTES move continuously', () => {
  const meshes = (sim: HeadlessSim): [THREE.Object3D, string][] => {
    const r = sim.rules as unknown as { heldVisuals: Map<number, THREE.Mesh>; refs: CrescendoFieldRefs };
    return [[r.heldVisuals.get(0)!, 'held'], [r.refs.ampNotes.blue, 'amp']];
  };
  it.each(['gold-rush-27', 'domotron-604', 'vortex-254'])('%s: carpet → robot, robot → SPEAKER, robot → AMP', (team) => {
    let sim = start('2024', team, { x: 3.2, y: 2.5, yaw: 0.3 });
    sim.robot.enablePieceFlow(() => new THREE.Mesh(sim.pool.mesh.geometry, sim.pool.mesh.material), false);
    settle(sim);
    const at = mouth(sim, 0.03, (w) => sim.robot.intakeContains(w, C24.NOTE_OUTER_RADIUS * 0.6));
    sim.pool.placeField(4, at.x, at.y);
    expect(jumps(sim, meshes(sim), 1.2, { ...IDLE_COMMAND, intake: true }, 0.2, 25)).toEqual([]);
    expect(sim.robot.held).toEqual([4]);
    sim.dispose();

    sim = start('2024', team, { x: 2.6, y: C24.SPEAKER_Y, yaw: Math.PI }); hold(sim, 3); settle(sim);
    let lost = jumps(sim, meshes(sim), 2, { ...IDLE_COMMAND, shoot: true }, 0.2, 25);
    expect(lost).toHaveLength(1); // only once it is well inside the SPEAKER
    expect(sim.ctx.score.counter('blue', 'speakerNotes')).toBe(1);
    sim.dispose();

    const amp = C24.ampCenter('blue');
    // The end that scores faces the wall: 254 backs its intake side up to the AMP.
    const back = team === 'vortex-254' ? Math.PI : 0;
    sim = start('2024', team, { x: amp.x, y: C24.W - 0.55, yaw: Math.PI / 2 - back }); hold(sim, 3); settle(sim);
    lost = jumps(sim, meshes(sim), 2, { ...IDLE_COMMAND, pass: true }, 0.2, 25);
    expect(lost).toHaveLength(1); // behind the AMP's front panel
    expect(lost[0]).toContain('amp vanished');
    expect(sim.ctx.score.counter('blue', 'ampNotes')).toBe(1);
    sim.dispose();
  });
});

describe('2025 ALGAE and CORAL move continuously', () => {
  const rules = (sim: HeadlessSim) => sim.rules as unknown as { refs: ReefscapeFieldRefs; heldVisuals: Map<number, { coral: THREE.Mesh; algae: THREE.Mesh }>; algaeIndex(a: string, f: number): number };
  const meshes = (sim: HeadlessSim): [THREE.Object3D, string][] => {
    const h = rules(sim).heldVisuals.get(0)!;
    return [[h.coral, 'coral'], [h.algae, 'algae'], ...rules(sim).refs.algae.blue.map((m): [THREE.Object3D, string] => [m, 'reef'])];
  };
  const ALGAE = C25.CORAL_COUNT + 12;
  it.each(['zuma-581', 'subzero-1778', 'undertow-254'])('%s: CORAL off the carpet and back out', (team) => {
    const sim = start('2025', team, { x: 2.2, y: 2.2, yaw: 0.4 }), intake = { ...IDLE_COMMAND, intake: true };
    settle(sim, intake);
    const at = mouth(sim, C25.CORAL_RADIUS, (w) => sim.robot.groundMouthContains(w, C25.CORAL_RADIUS));
    sim.pool.placeField(0, at.x, at.y, C25.CORAL_RADIUS);
    expect(jumps(sim, meshes(sim), 2, intake, 0.15)).toEqual([]);
    expect(sim.robot.held).toEqual([0]);
    expect(jumps(sim, meshes(sim), 1, { ...IDLE_COMMAND, pass: true }, 0.15)).toEqual([]);
    expect(sim.pool.state[0]).toBe('field');
    sim.dispose();
  });
  it.each(['zuma-581', 'spectre-2910', 'subzero-1778'])('%s: ALGAE off the REEF and into the PROCESSOR', (team) => {
    const rc = C25.reefCenter('blue'), out = C25.sideYaw('blue', 0), cfg = season('2025').teamRobots!.find((t) => t.id === team)!.config;
    const d = C25.REEF_APOTHEM + 0.2 + cfg.frameLength / 2;
    let sim = start('2025', team, { x: rc.x + Math.cos(out) * d, y: rc.y + Math.sin(out) * d, yaw: out + Math.PI });
    const i = rules(sim).algaeIndex('blue', 0);
    sim.pool.reserve(i, 'reef:blue:0'); settle(sim);
    expect(jumps(sim, meshes(sim), 2.5, { ...IDLE_COMMAND, intake: true, algaeMode: true }, 0.15)).toEqual([]);
    expect(sim.robot.held).toEqual([i]);
    sim.dispose();

    const p = C25.processor('blue');
    sim = start('2025', team, { x: p.x, y: 0.85, yaw: -Math.PI / 2 }); hold(sim, ALGAE); settle(sim);
    const lost = jumps(sim, meshes(sim), 1.5, { ...IDLE_COMMAND, pass: true }, 0.15);
    expect(lost).toHaveLength(1);
    expect(lost[0]).toContain('field vanished'); // past the wall, with the HUMAN PLAYER
    expect(sim.pool.tag[ALGAE]).toBe('hp:red');
    sim.dispose();
  });
  it('ALGAE scored in the NET stays there as a real ball, counted once', () => {
    const n = C25.netCenter('blue'), sim = start('2025', 'subzero-1778', { x: n.x - 1.5, y: n.y, yaw: 0 }); hold(sim, ALGAE); settle(sim);
    expect(jumps(sim, meshes(sim), 5, { ...IDLE_COMMAND, pass: true }, 0.15)).toEqual([]);
    expect(sim.pool.state[ALGAE]).toBe('field');
    expect(sim.frame.toField(sim.pool.position(ALGAE)).z).toBeGreaterThan(C25.NET_HEIGHT - 0.1);
    expect(sim.ctx.score.counter('blue', 'net')).toBe(1);
    expect(sim.ctx.score.category('blue', 'net')).toBe(4);
    sim.dispose();
  });
});

it.each(['rubble-581', 'limestone-1678'])('2026 %s: FUEL runs from the indexer out of the shooter without a gap', (team) => {
  const sim = start('2026', team, { x: C26.HUB_CENTER.x - 2.6, y: C26.HUB_CENTER.y, yaw: 0 });
  sim.robot.enablePieceFlow(() => new THREE.Mesh(new THREE.SphereGeometry(0.075)), true);
  sim.load(3); sim.run(1);
  expect(jumps(sim, [], 2, { ...IDLE_COMMAND, shoot: true }, 0.3)).toEqual([]);
  expect(sim.fired).toBe(3);
  sim.dispose();
});

describe('mechanisms move like motor-driven ones', () => {
  it('a lift accelerates, cruises and brakes onto its target', () => {
    const joint = liftJoint(), dt = 1 / 90, pos = [0];
    for (let n = 0; n < 120; n++) pos.push(joint(pos[pos.length - 1], 1.5, dt));
    const v = pos.slice(1).map((x, i) => (x - pos[i]) / dt), a = v.slice(1).map((x, i) => (x - v[i]) / dt);
    expect(Math.max(...v)).toBeLessThanOrEqual(LIFT_RATE + 1e-6);
    expect(v[0]).toBeLessThan(LIFT_RATE / 4); // starts from rest
    expect(Math.max(...a)).toBeLessThan(LIFT_ACCEL * 1.1);
    expect(pos[pos.length - 1]).toBeCloseTo(1.5, 3);
    expect(Math.max(...pos)).toBeLessThan(1.51);
  });
  it('drawing a frame does not move a mechanism the physics already moved', () => {
    const sim = start('2025', 'undertow-254', { x: 2.2, y: 2.2, yaw: 0 }); hold(sim, 0); settle(sim);
    const at = () => { sim.robot.visual.updateMatrixWorld(true); return sim.robot.visual.worldToLocal(sim.robot.modelHeldAnchor!.getWorldPosition(new THREE.Vector3())); };
    const spot = { x: C25.reefCenter('blue').x - 1.35, y: C25.reefCenter('blue').y, yaw: 0 };
    sim.robot.resetTo(spot);
    for (let n = 0; n < 12; n++) sim.step({ ...IDLE_COMMAND, shoot: true, scoringLevel: 4 });
    const before = at();
    sim.robot.syncVisual(12 / 90);
    expect(at().distanceTo(before)).toBeLessThan(1e-6);
    sim.robot.syncVisual(0);
    expect(at().distanceTo(before)).toBeLessThan(1e-6);
    sim.dispose();
  });
});
