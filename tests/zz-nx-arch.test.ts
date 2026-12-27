import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { HeadlessSim } from '../src/engine/testing/headless';
import { IDLE_COMMAND } from '../src/engine/robot/robot';
import { rebuilt2026 as season } from '../src/seasons/2026-rebuilt';
import { build, normalizeRebuiltConfig, rebuiltRobotPresets, stretchNet } from '../src/seasons/2026-rebuilt/config';
it('x', async () => {
  await RAPIER.init(); const rows: string[] = [];
  const list = rebuiltRobotPresets().map(p => [p.id, p.config] as const) as [string, any][];
  for (const L of [.457, .61, .762]) for (const W of [.457, .686]) for (const tall of [false, true]) for (const kind of ['turret', 'align', 'dumper'] as const) for (const intake of ['both', 'outpost'] as const) {
    const c = build({ intake, aim: kind === 'turret' ? 'turret' : 'align', dumper: kind === 'dumper', hopper: L > .7 ? 80 : 30, tall, rate: 10, climb: L > .6 && W > .5 ? 3 : 0 }); c.frameLength = L; c.frameWidth = W; if (tall && L === .61) c.hopperCovered = true; if (!tall && L === .762 && W > .5) stretchNet(c, 15); if (L === .457) c.shotBlocker = { reach: .3, rise: .15, width: .5, seconds: .5 };
    list.push([`${L}x${W} ${tall ? 'tall' : 'low'} ${kind} ${intake}`, normalizeRebuiltConfig(c)]);
  }
  for (const [name, c] of list) {
    const sim = new HeadlessSim(season, RAPIER, { robot: c, alliance: 'blue', pose: { x: 2, y: 3, yaw: 0 } }), r = sim.robot, lim = r.config, out: string[] = [];
    let tris = 0, meshes = 0, top = 0, low = 9; const mats = new Set(); const v = new THREE.Vector3(), M = new THREE.Matrix4();
    r.visual.updateMatrixWorld(true); const inv = r.visual.matrixWorld.clone().invert();
    r.visual.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || !m.visible || m.name === 'hopper-fuel-pile') return; for (let p: any = m; p; p = p.parent) if (!p.visible) return;
      const g = m.geometry, n = (m as any).count ?? 1, pos = g.getAttribute('position'); tris += (g.index?.count ?? pos.count) / 3 * n; meshes++; mats.add(m.material);
      let mx = -9, ox = -9, oz = -9, mn = 9; for (let i = 0; i < n; i++) { M.identity(); if ((m as any).isInstancedMesh) (m as any).getMatrixAt(i, M); M.premultiply(m.matrixWorld).premultiply(inv); for (let j = 0; j < pos.count; j++) { v.fromBufferAttribute(pos as any, j).applyMatrix4(M); mx = Math.max(mx, v.y); mn = Math.min(mn, v.y); if (v.y > lim.bumperTop + .005) { ox = Math.max(ox, Math.abs(v.x)); oz = Math.max(oz, Math.abs(v.z)); } } }
      let path = m.name; for (let p = m.parent; p && p !== r.visual; p = p.parent) if (p.name) path += '<' + p.name;
      if (/net/.test(path)) return; top = Math.max(top, mx); low = Math.min(low, mn);
      if (mx > lim.height + .001) out.push(`HIGH ${path} ${(mx - lim.height).toFixed(3)}`);
      if (Math.max(ox - lim.frameLength / 2, oz - lim.frameWidth / 2) > .004 && !/bumper/i.test(path)) out.push(`OUT ${path || (g as any).type} x${(ox - lim.frameLength / 2).toFixed(3)} z${(oz - lim.frameWidth / 2).toFixed(3)}`); });
    // full load, then shooting
    let shot = '';
    try { r.config.launcher.spread = 0; sim.load(r.config.hopperCapacity); sim.run(1); const held0 = r.held.length, fired0 = sim.fired; sim.run(4, { ...IDLE_COMMAND, shoot: true }); shot = `held ${held0}/${r.config.hopperCapacity} fired in 4s ${sim.fired - fired0} (rate ${r.config.launcher.rate})`;
      const p = r.model?.flow?.feed?.(0) ?? (r as any).model.flow.feed(0), e = r.launcherExit(0), q = p[p.length - 1]; shot += ` muzzle d ${Math.hypot(q.x - e.forward, q.y - e.up).toFixed(3)}`; } catch (e) { shot = 'ERR ' + (e as Error).message; }
    rows.push(`${name}: tris ${Math.round(tris)} meshes ${meshes} mats ${mats.size} top ${top.toFixed(3)}/${lim.height.toFixed(3)} low ${low.toFixed(3)} | ${shot} ${[...new Set(out)].slice(0, 6).join('; ')}`); sim.dispose();
  }
  writeFileSync('refs/nx/arch.txt', rows.join('\n'));
}, 900000);
