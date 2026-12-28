import { existsSync, readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HeadlessSim } from '../src/engine/testing/headless';
import { decodeCadModel } from '../src/engine/robot/cadModels';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { cloneConfig, type RobotConfig } from '../src/engine/robot/config';
import { crescendo2024 as season } from '../src/seasons/2024-crescendo';
import * as C from '../src/seasons/2024-crescendo/constants';
import type { CrescendoRules } from '../src/seasons/2024-crescendo/rules';

/** Every 2024 robot at its AMP, in the real physics loop: what lets go of the NOTE must point into the opening. */
const PASS = { ...IDLE_COMMAND, pass: true };
let sim: HeadlessSim | null = null;
beforeAll(async () => { await RAPIER.init(); });
afterEach(() => { sim?.dispose(); sim = null; });

/** Not audited yet: no `amp` mechanism on the model, so the deposit is assisted. */
const TODO = new Set(['madtown-2024-1323', 'twister-118', 'presto-6328', 'domotron-604', 'gold-rush-27', 'nik-1678', 'riot-1706', 'ultraviolet-3847', 'nocturne-3467', 'skyfall-1114', 'doppler-1690', 'axl-4522', 'lowkey-2056', 'vortex-254', 'typhoon-2910', 'surge-3005', 'tidepod-4414', 'titan-581', 'roti-5940', 'preset pivot', 'preset turret', 'preset source-pivot', 'preset kitbot', 'preset amp-trap']);
const robots: [string, RobotConfig][] = [
  ...season.teamRobots!.map((r) => [r.id, r.config] as [string, RobotConfig]),
  ...season.robotPresets!.filter((p) => p.config.options?.amp !== false).map((p) => [`preset ${p.id}`, p.config] as [string, RobotConfig]),
];
async function atAmp(id: string, cfg: RobotConfig, o: { dx?: number; off?: number; gap?: number } = {}): Promise<HeadlessSim> {
  const glb = `public/models/robots/2024/${id}.glb`;
  if (existsSync(glb)) { const b = readFileSync(glb); await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); }
  const amp = C.ampCenter('blue');
  sim = new HeadlessSim(season, RAPIER, { robot: cloneConfig(cfg), alliance: 'blue', pose: { x: amp.x + (o.dx ?? 0), y: 6, yaw: Math.PI / 2 } });
  const half = Math.max(sim.robot.footprint.length, sim.robot.footprint.width) / 2;
  sim.robot.body.setTranslation(sim.frame.toWorld(amp.x + (o.dx ?? 0), C.W - half - (o.gap ?? 0.04), sim.robot.body.translation().y), true);
  const yaw = Math.PI / 2 - (sim.robot.modelAmp?.turret ? 0 : sim.robot.modelAmp?.yaw ?? 0) + (o.off ?? 0);
  sim.robot.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
  sim.rules.onPeriodChange(sim.ctx.clock.start());
  for (const c of sim.ctx.clock.advance(18)) sim.rules.onPeriodChange(c);
  for (const i of sim.robot.held.splice(0)) sim.pool.reserve(i);
  sim.pool.hold(0, 0); sim.robot.held.push(0);
  for (let i = 0; i < 90; i++) { sim.step(IDLE_COMMAND); sim.rules.updateVisuals(1 / 90, 0); }
  return sim;
}
const rules = (s: HeadlessSim) => s.rules as CrescendoRules;

describe('2024 AMP', () => {
  for (const [id, cfg] of robots) it(`${id}: its exit points into the opening when the NOTE leaves`, async () => {
    const s = await atAmp(id, cfg), held = (s.rules as unknown as { heldVisuals: Map<number, THREE.Mesh> }).heldVisuals.get(0)!;
    let last = rules(s).ampFlight(s.robot)!, prev: THREE.Vector3 | null = null, step = 0, t = 0;
    for (; t < 4 && s.robot.held.length; t += 1 / 90) {
      last = rules(s).ampFlight(s.robot)!;
      s.step(PASS); s.robot.syncVisual(1 / 90); s.rules.updateVisuals(1 / 90, 0);
      if (!s.robot.held.length) break;
      const at = held.getWorldPosition(new THREE.Vector3());
      if (prev) step = Math.max(step, at.distanceTo(prev));
      prev = at;
    }
    const p = s.frame.toField(last.p), info = `at y ${(C.W - p.y).toFixed(2)} m from the face, ${p.z.toFixed(2)} m up, dir ${last.vel.toArray().map((v) => v.toFixed(1))}, crosses ${(last.to.x - C.ampCenter('blue').x).toFixed(2)} m off centre ${last.to.z.toFixed(2)} m up`;
    if (process.env.AMP_LOG) console.log(id, `${t.toFixed(2)} s`, info, `step ${step.toFixed(3)}`);
    expect(s.robot.held, `never let go: ${info}`).toEqual([]);
    expect(last.hit, info).toBe(true);
    if (TODO.has(id)) return;
    // The rollers have to bring it to the opening: not thrown at the pocket from down in the robot.
    expect(p.z, info).toBeGreaterThan(C.AMP_POCKET_BOTTOM - 0.25);
    expect(s.ctx.score.counter('blue', 'ampNotes')).toBe(1);
    expect(step, 'the NOTE jumped inside the robot').toBeLessThan(0.12);
  });

  it('a turret turns all the way onto the AMP before the NOTE leaves, whatever way the chassis faces', async () => {
    const cfg = season.teamRobots!.find((r) => r.id === 'snoopy-6036')!.config;
    for (const off of [-1.4, 0.7, 2.6]) {
      const s = await atAmp('snoopy-6036', cfg, { off, gap: 0.2 }), yaws: number[] = [];
      for (let i = 0; i < 360 && s.robot.held.length; i++) { s.step(PASS); yaws.push(s.robot.turretYaw); }
      expect(Math.cos(yaws.at(-1)! + Math.PI / 2)).toBeGreaterThan(0.99); // turret away from the AMP, arm over the top
      expect(s.ctx.score.counter('blue', 'ampNotes')).toBe(1);
      s.dispose(); sim = null;
    }
  });

  it('a robot that is not lined up misses: the NOTE stays in play', async () => {
    const cfg = cloneConfig(season.robotPresets!.find((p) => p.id === 'kitbot')!.config);
    for (const o of [{ dx: 0.45 }, { off: 0.9, gap: 0.2 }]) {
      const s = await atAmp('kitbot', cfg, o);
      for (let i = 0; i < 360 && s.robot.held.length; i++) s.step(PASS);
      expect(s.robot.held).toEqual([]);
      expect(s.ctx.score.counter('blue', 'ampNotes')).toBe(0);
      expect(s.pool.state[0]).toBe('field');
      s.dispose(); sim = null;
    }
  });
});
