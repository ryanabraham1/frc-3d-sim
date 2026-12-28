import * as THREE from 'three';
import { arenaEnvironment } from '../src/engine/render/arenaEnvironment';
import { SEASONS } from '../src/seasons';
import { loadRapier } from '../src/engine/physics/world';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { cloneConfig } from '../src/engine/robot/config';
import { setRobotEnvironment } from '../src/engine/robot/models';
import { prepareCadModels } from '../src/engine/robot/cadModels';
import * as C24 from '../src/seasons/2024-crescendo/constants';
import * as C25 from '../src/seasons/2025-reefscape/constants';
import * as C26 from '../src/seasons/2026-rebuilt/constants';
await prepareCadModels(undefined, { detail: 'full' } as any);
const R = await loadRapier();
const W = 400, H = 300;
const ren = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); ren.setSize(W, H);
const env = new THREE.PMREMGenerator(ren).fromScene(arenaEnvironment(), 0.02).texture; setRobotEnvironment?.(env as any);
const cam = new THREE.PerspectiveCamera(42, W / H, 0.05, 60);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
(window as any).cap = async (o: any) => {
  const s = SEASONS.find((x) => x.id.startsWith(o.year))!;
  const cfg = cloneConfig(s.teamRobots!.find((t) => t.id === o.team)!.config);
  const pose = typeof o.pose === 'string' ? eval(o.pose)(cfg) : o.pose;
  const sim = new HeadlessSim(s, R, { robot: cfg, alliance: 'blue', pose, station: 2 });
  if (o.optimize !== false) sim.robot.optimizeVisual();
  sim.ctx.scene.environment = env; sim.ctx.scene.background = new THREE.Color(0x30363f);
  sim.ctx.scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, 1.6)); const l = new THREE.DirectionalLight(0xffffff, 2); l.position.set(-4, 9, 5); sim.ctx.scene.add(l);
  if (o.year !== '2026') { sim.rules.onPeriodChange(sim.ctx.clock.start()); for (const c of sim.ctx.clock.advance(18)) sim.rules.onPeriodChange(c); }
  if (!o.keep) { sim.robot.held.length = 0; for (let i = 0; i < sim.pool.count; i++) if (sim.pool.state[i] !== 'reserve') sim.pool.reserve(i, 'spare'); }
  if (o.hold !== undefined) { sim.pool.hold(o.hold, 0); sim.robot.held.push(o.hold); }
  if (o.load) sim.load(o.load);
  if (o.reef !== undefined) for (let f = 0; f < 6; f++) sim.pool.reserve((sim.rules as any).algaeIndex('blue', f), 'reef:blue:' + f);
  if (o.year !== '2025') sim.robot.enablePieceFlow(() => new THREE.Mesh(sim.pool.mesh.geometry, sim.pool.mesh.material as any), o.year === '2026');
  const dt = sim.physics.dt; let t = 0;
  const step = (c: any) => { for (const x of sim.ctx.clock.advance(dt)) sim.rules.onPeriodChange(x); sim.step({ ...IDLE_COMMAND, ...c }); sim.robot.syncVisual(dt); sim.rules.updateVisuals!(dt, t); t += dt; };
  for (let i = 0; i < 90; i++) step(o.pre ?? {});
  if (o.piece) for (const [i, d, side, z] of o.piece) { const p = sim.robot.pose, a = p.yaw + (o.back ? Math.PI : 0); sim.pool.placeField(i, p.x + Math.cos(a) * d - Math.sin(a) * side, p.y + Math.sin(a) * d + Math.cos(a) * side, z); }
  if (o.cut) { ren.localClippingEnabled = true; const pl = new THREE.Plane(new THREE.Vector3(0, -1, 0), o.cut); sim.robot.visual.traverse((q: any) => { if (q.isMesh && !q.userData.flowToken) for (const m of Array.isArray(q.material) ? q.material : [q.material]) { m.clippingPlanes = [pl]; m.side = THREE.DoubleSide; } }); sim.pool.mesh && ((sim.pool.mesh.material as any).clippingPlanes = null); }
  await wait(o.wait ?? 1500);
  const sheet = document.createElement('canvas'), cols = o.cols ?? 6, n = o.n ?? 18; sheet.width = W * cols; sheet.height = H * Math.ceil(n / cols); const g = sheet.getContext('2d')!;
  const drawFrame = (k: number) => {
    const p = sim.robot.pose, a = p.yaw + (o.az ?? 1.2), d = o.d ?? 2.6;
    cam.position.copy(sim.frame.toWorld(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, o.h ?? 1.3));
    cam.lookAt(sim.frame.toWorld(p.x + Math.cos(p.yaw) * (o.fwd ?? 0), p.y + Math.sin(p.yaw) * (o.fwd ?? 0), o.lz ?? 0.6));
    sim.pool.syncVisuals(1);
    ren.render(sim.ctx.scene, cam); const x = (k % cols) * W, y = Math.floor(k / cols) * H;
    g.drawImage(ren.domElement, x, y, W, H); g.fillStyle = '#ff0'; g.font = '20px sans-serif'; g.fillText((k * (o.every ?? 6) / 90).toFixed(2), x + 5, y + 20);
  };
  for (let k = 0; k < n; k++) { drawFrame(k); for (let i = 0; i < (o.every ?? 6); i++) step(typeof o.cmd === 'string' ? eval(o.cmd)(t, sim) : o.cmd); }
  const info = { held: sim.robot.held.length, fired: sim.fired, C24: !!C24, C25: !!C25, C26: !!C26 };
  sim.dispose(); return { png: sheet.toDataURL('image/jpeg', 0.85), info };
};
(window as any).ready = true;
