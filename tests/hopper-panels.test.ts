import { appendFileSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { SEASONS } from '../src/seasons';
import { HeadlessSim } from '../src/engine/testing/headless';
import { cloneConfig } from '../src/engine/robot/config';
import { CAD_MODEL_IDS, decodeCadModel, setCadModelsEnabled } from '../src/engine/robot/cadModels';
import { IDLE_COMMAND, type RobotCommand } from '../src/engine/robot/robot';

/**
 * What a spectator sees of a full hopper: no held FUEL (drawn at its real 5.91 in) sticks out through a drawn side panel,
 * and none lies outside the net. Checked against the drawn, baked model over a whole ride, not only at rest.
 */
// Net: the worst frame of a run is 13-18 mm over 12 starts a centimetre apart (254, CAD; the same with unsimplified mechanisms).
const FUEL = 0.075, PANEL_TOL = 0.007, NET_TOL = 0.019;
const season = SEASONS.find(s => s.year === 2026)!, everyone = [...season.teamRobots!, ...(season.robotPresets ?? [])] as any[];
const TEAMS = (process.env.TEAMS?.split(',').map(s => isNaN(+s) ? s : +s) ?? [4414, 1323, 1690, 9483, 1987, 604, 5940, 3256, 1706, 971, 1778, 254, 3476]) as (number | string)[];
/** Upright parts inside the hopper, not its skin (m from the centre line): 1323's rotor fence, the sheet behind 1690's tower. */
const INSIDE: Record<number | string, number> = { 1323: 0.3, 1690: 0.26 };

/** The baked model's triangles as ray targets, each following its own node. */
function drawnShell(visual: THREE.Object3D) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 }), parts: { mesh: THREE.Mesh; collider: RAPIER.Collider; scale: THREE.Vector3 }[] = [];
  const inverse = new THREE.Matrix4(), m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  visual.updateMatrixWorld(true); inverse.copy(visual.matrixWorld).invert();
  visual.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || mesh.userData.grid || /net|fuel|hem|thread|cord|SHCS|screw|bolt|nut\b/i.test(mesh.name)) return;
    const at = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
    if (!at || at.count < 3) return;
    m.multiplyMatrices(inverse, mesh.matrixWorld).decompose(p, q, s);
    const v = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) { v[i * 3] = at.getX(i) * s.x; v[i * 3 + 1] = at.getY(i) * s.y; v[i * 3 + 2] = at.getZ(i) * s.z; }
    const idx = index ? Uint32Array.from(index.array) : Uint32Array.from({ length: at.count - at.count % 3 }, (_, i) => i);
    parts.push({ mesh, scale: s.clone(), collider: world.createCollider(RAPIER.ColliderDesc.trimesh(v, idx)) });
  });
  const shown = (o: THREE.Object3D | null): boolean => !o || o === visual || (o.visible && shown(o.parent));
  return {
    sync() {
      visual.updateMatrixWorld(true); inverse.copy(visual.matrixWorld).invert();
      for (const { mesh, collider } of parts) {
        m.multiplyMatrices(inverse, mesh.matrixWorld).decompose(p, q, s);
        collider.setTranslation(p); collider.setRotation(q); collider.setEnabled(shown(mesh));
      }
      world.step();
    },
    /** How far a ball at `c` reaches past the outside of the first upright panel it touches towards `dir`. */
    past(c: THREE.Vector3, dir: THREE.Vector3): { d: number; name: string } {
      let from = 0, outside = -1, name = '';
      for (let n = 0; n < 6; n++) {
        const o = c.clone().addScaledVector(dir, from), hit = world.castRayAndGetNormal(new RAPIER.Ray(o, dir), outside < 0 ? FUEL - from : 0.02, false);
        if (!hit) break;
        if (outside < 0 && Math.abs(dir.x * hit.normal.x + dir.z * hit.normal.z) < 0.9) return { d: 0, name: '' };
        outside = from + hit.timeOfImpact; from = outside + 2e-4;
        name = parts.find(k => k.collider.handle === hit.collider.handle)!.mesh.name;
      }
      // A panel, not a tube, bolt or plate edge the ball leans on: it goes on past the ball's middle at the same depth.
      if (outside < 0) return { d: 0, name };
      let flat = 0;
      for (const [along, up] of [[.05, 0], [-.05, 0], [0, .05], [0, -.05]]) {
        const o = c.clone().add(new THREE.Vector3(dir.z * along, up, dir.x * along)), hit = world.castRay(new RAPIER.Ray(o, dir), outside + 0.006, false);
        if (hit && hit.timeOfImpact > outside - 0.014) flat++;
      }
      if (flat < 3) return { d: 0, name };
      // Another upright face further out hides it: that was a part inside the hopper (a rotor's fence, a funnel), not its skin.
      const behind = world.castRayAndGetNormal(new RAPIER.Ray(c.clone().addScaledVector(dir, outside + 0.02), dir), 0.3, false);
      if (behind && Math.abs(dir.x * behind.normal.x + dir.z * behind.normal.z) > 0.9) return { d: 0, name };
      return { d: FUEL - outside, name };
    },
    free: () => world.free(),
  };
}

const ride = (t: number): RobotCommand => {
  const ph = Math.floor(t / 0.35) % 6;
  return { ...IDLE_COMMAND, vx: [1, 0, -1, 0, 0, 0][ph] * 4, vy: [0, 0, 0, 1, -1, 0][ph] * 3, omega: ph === 5 ? 6 : 0, intake: t % 2 < 1 } as RobotCommand;
};

describe.each([true, false])('held FUEL stays behind the drawn panels and the net (CAD %s)', cad => {
  beforeAll(async () => {
    await RAPIER.init();
    if (cad) for (const id of [...CAD_MODEL_IDS, 'intake-581-donor', 'shooter-581-donor', 'rotor-604-donor']) {
      const b = readFileSync(`public/models/robots/2026/${id}.glb`);
      await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    }
    setCadModelsEnabled(cad);
  }, 300_000);
  afterAll(() => setCadModelsEnabled(false));

  // Without CAD only the robots that have one look different. 4946 still shows FUEL at its net and walls (up to 55 / 15 mm).
  it.each(cad ? TEAMS : TEAMS.filter(n => (CAD_MODEL_IDS as readonly string[]).includes(everyone.find(t => (t.team ?? t.id) === n)!.config.model)))('%s', n => {
    const sim = new HeadlessSim(season, RAPIER, { robot: cloneConfig(everyone.find(t => (t.team ?? t.id) === n)!.config), alliance: 'blue', pose: { x: 4, y: 4, yaw: 0 } }), r = sim.robot, dt = sim.physics.dt;
    r.optimizeVisual();
    sim.run(1.2, { ...IDLE_COMMAND, intake: true }); sim.load(r.config.hopperCapacity); r.syncVisual(dt);
    const shell = drawnShell(r.visual), c = new THREE.Vector3(), a = new THREE.Vector3(), q = new THREE.Quaternion();
    const worst: Record<string, { d: number; at: string; n: number }> = {};
    const note = (key: string, d: number, at: string, tol: number) => {
      const w = worst[key] ??= { d: 0, at: '', n: 0 };
      if (d > tol) w.n++;
      if (d > w.d) { w.d = d; w.at = at; }
    };
    let frames = 0;
    const probe = (phase: string) => {
      frames++;
      shell.sync();
      const cav = r.fuelCavity()!, rot = r.body.rotation(), t = r.body.translation();
      q.set(rot.x, rot.y, rot.z, rot.w).invert();
      const nets: { pos: ArrayLike<number>; index: ArrayLike<number> }[] = [];
      r.visual.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.grid && m.visible) nets.push({ pos: m.geometry.getAttribute('position').array, index: m.geometry.index!.array }); });
      for (const i of r.bay!.stowed) {
        if ((r.bay as any).staging.has(i)) continue; // on its way through the intake or the feeder
        const b = sim.pool.bodies[i].translation();
        c.set(b.x - t.x, b.y - t.y, b.z - t.z).applyQuaternion(q);
        const at = `${phase} ${c.toArray().map(v => v.toFixed(3))}`;
        for (const [side, x, z, edge] of [['z-', 0, -1, c.z - cav.min.z], ['z+', 0, 1, cav.max.z - c.z], ['x-', -1, 0, c.x - cav.min.x], ['x+', 1, 0, cav.max.x - c.x]] as const) {
          if (edge > 0.11) continue;
          const { d, name } = shell.past(c, a.set(x, 0, z));
          if (Math.abs(x ? c.x : c.z) + FUEL - d < (INSIDE[n] ?? 0)) continue;
          note(`panel ${side} ${phase}`, d, `${at} ${name}`, PANEL_TOL);
        }
        for (const net of nets) for (let k = 0; k < net.index.length; k += 3) {
          const [i0, i1, i2] = [net.index[k], net.index[k + 1], net.index[k + 2]];
          if (i0 === i1) continue;
          a.set(0, 0, 0); for (const v of [i0, i1, i2]) { a.x += net.pos[v * 3] / 3; a.y += net.pos[v * 3 + 1] / 3; a.z += net.pos[v * 3 + 2] / 3; }
          note(`net ${phase}`, FUEL - a.distanceTo(c), `${at} net at ${a.toArray().map(v => v.toFixed(2))}`, NET_TOL);
        }
      }
    };
    const run = (phase: string, secs: number, cmd: (t: number) => RobotCommand, every = 10) => {
      for (let k = 0; k * dt < secs; k++) { sim.step(cmd(k * dt)); r.syncVisual(dt); if (k % every === every - 1) probe(phase); }
    };
    run('settled', 1, () => IDLE_COMMAND, 20);
    run('driving', 2.5, ride);
    r.body.setLinvel({ x: -3.5, y: 0, z: 2.5 }, true); run('bumped', 0.6, () => IDLE_COMMAND);
    r.body.setLinvel({ x: 3.5, y: 0, z: -2.5 }, true); run('bumped', 0.6, () => IDLE_COMMAND);
    run('intaking', 1, () => ({ ...IDLE_COMMAND, intake: true, vx: -1.5 }));
    run('shooting', 2, () => ({ ...IDLE_COMMAND, shoot: true }));
    shell.free(); sim.dispose();
    const bad = Object.entries(worst).filter(([k, w]) => w.d > (k.startsWith('net') ? NET_TOL : PANEL_TOL)).map(([k, w]) => `${k}: ${(w.d * 1000).toFixed(0)} mm (${(w.n / frames).toFixed(1)}/frame) ${w.at}`);
    if (process.env.OUT) appendFileSync(process.env.OUT, `${n} cad=${cad}\n${bad.map(b => '   ' + b).join('\n')}\n`);
    expect(bad).toEqual([]);
  }, 300_000);
});
