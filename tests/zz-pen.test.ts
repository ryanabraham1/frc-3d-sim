import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SEASONS } from '../src/seasons';
import { HeadlessSim } from '../src/engine/testing/headless';
import { cloneConfig } from '../src/engine/robot/config';
import { CAD_MODEL_IDS, decodeCadModel, setCadModelsEnabled } from '../src/engine/robot/cadModels';
import { IDLE_COMMAND } from '../src/engine/robot/robot';

/** How FUEL sits in every REBUILT robot, and how its indexer carries it to the shooter. */
const season = SEASONS.find(s => s.year === 2026)!, team = (n: number) => season.teamRobots!.find(t => t.team === n)!;
beforeAll(async () => {
  await RAPIER.init();
  for (const id of [...CAD_MODEL_IDS, 'intake-581-donor', 'shooter-581-donor', 'rotor-604-donor']) {
    const b = readFileSync(`public/models/robots/2026/${id}.glb`);
    await decodeCadModel(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  setCadModelsEnabled(true);
}, 120_000);
afterAll(() => setCadModelsEnabled(false));


import { appendFileSync } from 'node:fs';
function near(g:any,c:any,l:THREE.Vector3){const t=c.translation(),r=c.rotation(),q=new THREE.Quaternion(r.x,r.y,r.z,r.w),x=l.clone().sub(new THREE.Vector3(t.x,t.y,t.z)).applyQuaternion(q.clone().invert());let best=9,bi=0;const bp=new THREE.Vector3(),T=new THREE.Triangle(),o=new THREE.Vector3();const V=(k:number,v:THREE.Vector3)=>v.fromArray(g.vertices,g.indices[k]*3);
for(let k=0;k<g.indices.length;k+=3){V(k,T.a);V(k+1,T.b);V(k+2,T.c);T.closestPointToPoint(x,o);const d=o.distanceTo(x);if(d<best){best=d;bi=k/3;bp.copy(o);}}bp.applyQuaternion(q).add(new THREE.Vector3(t.x,t.y,t.z));return {point:bp,src:g.src[bi]};}
const only = process.env.TEAMS?.split(',').map(Number);
it.each(season.teamRobots!.map(t=>t.team).filter(t=>!only||only.includes(t)))('%s',n=>{
  const config=cloneConfig(team(n).config);const sim=new HeadlessSim(season,RAPIER,{robot:config,alliance:'blue',pose:{x:2,y:4.02,yaw:0}});const r=sim.robot,dt=sim.physics.dt;
  (globalThis as any).__src=[]; r.optimizeVisual(); r.shootWhileTracking=true;
  sim.run(1.2,{...IDLE_COMMAND,intake:true}); sim.load(Math.min(config.hopperCapacity,Number(process.env.N??999)));
  r.enablePieceFlow(()=>new THREE.Group(),true);
  const groups=r.mechanism() as any[]; const agg=new Map<string,any>(); const W=new RAPIER.World({x:0,y:0,z:0});
  const cols=groups.map(g=>W.createCollider(RAPIER.ColliderDesc.trimesh(g.vertices,g.indices)));
  const tris=groups.reduce((a,g)=>a+g.indices.length/3,0);
  const st:any={load:[0,0,0,0],shoot:[0,0,0,0],fed:[0,0,0,0]}; const worst=new Map<string,number>();
  const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
  const probe=(phase:string)=>{ r.syncVisual(dt); W.step();
    groups.forEach((g,k)=>{ if(!g.node){return;} const m=r.partPose(g.node); if(!m){cols[k].setEnabled(false);return;} cols[k].setEnabled(true); m.decompose(p,q,s); cols[k].setTranslation(p);cols[k].setRotation(q);});
    for(const i of r.held){ if(!sim.pool.bodies[i].isEnabled())continue; const l=r.bay!.localOf(i); if(!l) continue; const fed=(r.bay as any).staging.has(i); let d=0,w=-1;
      cols.forEach((c,k)=>{ if(!c.isEnabled())return; const h=c.projectPoint(l,false); if(!h)return; const dd=.075-Math.hypot(h.point.x-l.x,h.point.y-l.y,h.point.z-l.z); if(dd>d){d=dd;w=k;} });
      const drive=w>=0&&d>.015&&/wheel|roller|index|feed|sushi|kicker|omni/i.test((groups[w].node?.name??'')+(near(groups[w],cols[w],l).src?.[2]??''))&&!/intake/i.test(groups[w].node?.name??''); if(drive&&fed)d=0; const a=st[fed?'fed':phase]; a[0]++; if(d>.015)a[1]++; if(d>.03)a[2]++; a[3]=Math.max(a[3],d); if(d>.015){const h=near(groups[w],cols[w],l);const src=h.src;const b=src[3]; const key=(fed?'F ':'')+(groups[w].node?.name||'chassis')+'/'+src[2]+' box '+[b.min.x,b.max.x,b.min.y,b.max.y,b.min.z,b.max.z].map((v:number)=>v.toFixed(2)).join(' '); const e=agg.get(key)??{n:0,d:0,x:0,y:0,z:0,nx:0,ny:0,nz:0};e.n++;e.d+=d;e.x+=l.x;e.y+=l.y;e.z+=Math.abs(l.z);e.nx+=h.point.x-l.x;e.ny+=h.point.y-l.y;e.nz+=Math.sign(l.z)*(h.point.z-l.z);agg.set(key,e);}
if(d>.015){const nm=(fed?'F:':'')+(groups[w].node? (groups[w].node!.name||groups[w].node!.parent?.name||'?'):'chassis'); worst.set(nm,(worst.get(nm)??0)+1);} } };
  let ms=performance.now(); for(let i=0;i<200;i++){sim.step({...IDLE_COMMAND,intake:i>100});r.syncVisual(dt); if(i>150&&i%10===0)probe('load');} ms=performance.now()-ms;
  const n0=r.held.length; let first=-1,done=-1,ms2=performance.now(),steps=0; const zs:number[]=[];
  const T:number[]=[],marks=[.5,.8,.95,1]; for(let k=0;k<(3*n0/config.launcher.rate+3)/dt&&r.held.length;k++){ const before=r.held.length; sim.step({...IDLE_COMMAND,shoot:true}); steps++; r.syncVisual(dt); if(first<0&&r.held.length<n0)first=k; if(done<0&&r.held.length<=n0*.2)done=k; while(T.length<4&&r.held.length<=n0*(1-marks[T.length])+1e-6)T.push((k-first)*dt); if(k%10===0)probe('shoot'); }
  ms2=performance.now()-ms2; const f=(a:number[])=>`${(100*a[1]/Math.max(1,a[0])).toFixed(1)}%>15 ${(100*a[2]/Math.max(1,a[0])).toFixed(1)}%>30 max${(a[3]*1000).toFixed(0)}`;
  appendFileSync('zz.log',`${n} n0=${n0}/${config.hopperCapacity} tris=${tris} g=${groups.length} | load ${f(st.load)} | shoot ${f(st.shoot)} | fed ${f(st.fed)} | first ${(first*dt).toFixed(2)}s bps ${(n0*.8/((done-first)*dt)).toFixed(1)}/${config.launcher.rate}${done<0?' STUCK '+r.held.length:''} | ideal ${(n0/config.launcher.rate).toFixed(1)}: ${T.map(t=>t.toFixed(1)).join('/')} left ${r.held.length} | ${(ms/200).toFixed(2)}ms ${(ms2/steps).toFixed(2)}ms | ${[...worst].sort((a,b)=>b[1]-a[1]).slice(0,5).map(x=>x.join(':')).join(' ')}\n`);
  if(process.env.TRIS){const cnt=new Map<string,number>();for(const g of groups)for(const x of g.src){const k=(g.node?.name||'chassis')+'/'+x[2];cnt.set(k,(cnt.get(k)??0)+1);}appendFileSync('zz2.log',[...cnt].sort((a,b)=>b[1]-a[1]).slice(0,22).map(x=>x.join(' ')).join('\n')+'\n');}const cv=r.fuelCavity()!;appendFileSync('zz2.log',`== ${n} cav x ${cv.min.x.toFixed(3)} ${cv.max.x.toFixed(3)} y ${cv.min.y.toFixed(3)} ${cv.max.y.toFixed(3)} z ${cv.max.z.toFixed(3)} entry ${r.feedPath(0).map(p=>p.toArray().map(v=>v.toFixed(2)).join(',')).join(' > ')} exit ${r.launcherExit().forward.toFixed(2)},${r.launcherExit().up.toFixed(2)} left ${r.held.slice(0,40).map(i=>r.bay!.localOf(i)).filter(Boolean).slice(0,8).map(p=>p!.toArray().map(v=>v.toFixed(2)).join(',')).join(' ')}\n`+[...agg].sort((a,b)=>b[1].n-a[1].n).slice(0,7).map(([k,e])=>`  ${e.n} d${(e.d/e.n*1000).toFixed(0)} at ${(e.x/e.n).toFixed(2)},${(e.y/e.n).toFixed(2)},${(e.z/e.n).toFixed(2)} toward ${(e.nx/e.n).toFixed(3)},${(e.ny/e.n).toFixed(3)},${(e.nz/e.n).toFixed(3)} ${k}`).join('\n')+'\n');W.free(); sim.dispose(); });
