import { deployJoint, hoodJoint, hoodLive } from '@engine/robot/scoringReadiness';
import { adaptedDumper } from '@engine/robot/adaptedCadParts';
import * as THREE from 'three';
import type { TeamRobot } from '@engine/core/season';
import { approach, bar, box, deployableIntake, drivebase, feedColumn, fillBlock, flowAt, hoodShell, hopperStow, hopperWalls, lattice, mat, overBumperIntake, type ModelKit, pivot, registerRobotModel, roller, sidePlates, spin, tubeMat } from '@engine/robot/models';
import { belt, camera, fasteners, motor } from '@engine/robot/mechanicalDetail';
import { hoodFor, turretShooter, type TurretShooter } from '@engine/robot/turretShooter';
import { inch } from '@engine/units';
import { KNOTTED_NET, fabricHandle, fabricPanel } from '@engine/robot/fabricNet';
import { launcherExitOffsets } from '@engine/robot/config';
import { slidingHopper } from '@engine/robot/slidingHopper';
import { build, normalizeRebuiltConfig, setRebuiltAccuracy } from './config';

// Spectrum row 24, 1678-26c-0000 CAD Release: expanding rectangular hopper and full-width drum.
// https://1678.onshape.com/documents/acdaaf42764a293a9452326d/w/f887ef4c6a254c09c73344c3/e/a9684fa7665096e977b19c44
// Chassis aim, rear slapdown intake/front drum; black/silver frame. Capacity/rate remain simulator estimates.
registerRobotModel('limestone-1678', (k: ModelKit) => {
  const color = 0x34383b;
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop;
  const black = mat(0x16191d), accent = tubeMat(color), smoke = mat(0x64707b, { opacity: 0.35 });
  const db = drivebase(k, { motorRing: color });
  hopperWalls(k.visual, { intakeSide: k.groundSide, floorDepth: .12, x: -L * 0.08, y0: bt, length: L * 0.8, width: W * 0.94, height: H - bt - 0.06, m: smoke });
  const fill = fillBlock(k.visual, { x: -L * 0.08, y0: bt + 0.02, length: L * 0.78, width: W * 0.92, height: c.hopperExpansion!.fullHeight - bt - 0.07, color: 0xf7cd1c, capacity: c.hopperCapacity });
  const roof = new THREE.Group(); k.visual.add(roof);
  let roofLift = 0;
  let skirt: THREE.Mesh;
  {
    roof.name = 'telescoping-hopper-roof';
    for (const x of [-L * 0.45,L * 0.18]) for (const sign of [-1,1]) {
      const z = sign * W * 0.46;
      // Nested 1×2 and .75×1.5 tubes, with black slider collars.
      box(k.visual,0.025,H-bt-0.07,0.05,accent,x,(H+bt-0.07)/2,z);
      box(k.visual,0.035,0.025,0.057,black,x,H-0.09,z);
      const rail = new THREE.Group(); roof.add(rail);
      box(rail,0.019,0.25,0.038,mat(0xc2c8ce,{metal:0.8}),x,H-0.13,z);
      motor(k.visual,x,bt+0.065,z,0xecc62d);
    }
    for (const sign of [-1,1]) bar(roof,[-L*.45,H-.025,sign*W*.46],[L*.18,H-.025,sign*W*.46],.019,accent);
    for (const x of [-L*.45,L*.18]) bar(roof,[x,H-.025,-W*.46],[x,H-.025,W*.46],.019,accent);
    // Net tied to the roof frame; its front section bridges down to the fixed shooter/intake frame.
    fabricHandle(k.visual, { name: 'telescoping-hopper-net', style: KNOTTED_NET, x0: -L*.45, x1: L*.45, width: W*.92,
      y: x => H-.025+roofLift*THREE.MathUtils.clamp((L*.45-x)/(L*.27),0,1) });
    // Intake-side retaining net stays tethered to the raised rim.
    skirt = fabricPanel(KNOTTED_NET, .4, W*.92);
    skirt.name = 'telescoping-hopper-skirt'; skirt.userData.mirrorGeometry = true; skirt.frustumCulled = false;
    k.visual.add(skirt);
  }
  for (const z of [-1,1]) bar(k.visual, [-L * 0.46,bt,z * W * 0.46], [-L * 0.46,H - 0.035,z * W * 0.46], 0.024, accent);
  const wheels: THREE.Group[] = [], hoods: THREE.Group[] = [];
  const t = k.turret; t.position.set(L * 0.32,H - 0.1,0);
  {
    const head = pivot(t, 0, 0);
    const width = W * 0.88;
    sidePlates(head, [[-0.12,-0.07],[0.08,-0.07],[0.13,0.05],[0.02,0.15],[-0.12,0.12]], width / 2, black, [[-0.07,0.03,0.025],[0.02,0.09,0.023]]);
    for (const sign of [-1,1]) {
      motor(head,-0.075,-0.015,sign*(width/2+.046));
      belt(head,[-.075,-.015],[.01,.015],sign*(width/2+.018));
      fasteners(head,[[-.1,-.045],[-.1,.095],[.07,-.045],[.095,.045]],sign*(width/2+.008));
    }
    // Exposed hood adjustment screw and clevis.
    bar(head,[-.1,.075,width/2+.01],[.02,.13,width/2+.01],.009,mat(0xbac1c8,{metal:.8}));
    wheels.push(roller(head, 0.055, width, black, 0.01,0.015));
    const hood = pivot(head,0.01,0.015); hoodShell(hood,0.065,width,black); hoods.push(hood);
  }
  // The front roof beam is the shallow triangular pocketed panel visible in the CAD.
  lattice(k.visual,[L*.2,H-.12,-W*.46],[0,0,W*.92],[0,.09,0],{cells:5,w:.013,m:accent,zig:true});
  const intake = deployableIntake(k, { reach: c.intake.reach, rollers: 2, width: W * 0.9, frame: accent, stow: Math.PI * .95, rollerMaterial: black });
  const slide = slidingHopper(k);
  let deploy = 0, hood = 0;
  camera(k.visual,L*.4,bt+.08,W*.35);
  const r = inch(5.91) / 2;
  const pile = hopperStow({ x: -L * 0.08, y0: bt + 0.02, length: L * 0.72, width: W * 0.86, height: H - bt - 0.07, r });
  const drop = deployJoint('limestone-1678', 6), tilt = hoodJoint('limestone-1678');
  return { replaces: ['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    flow: {
      intake: overBumperIntake(k, intake.tip, r),
      stow: pile.stow,
      // Along Limestone's floor to the front drum.
      feed: (shot = 0) => {
        const exits = launcherExitOffsets(c), z = -exits[shot % exits.length];
        const head = wheels[0];
        return [new THREE.Vector3(-L * 0.35, bt + 0.04 + r, z), new THREE.Vector3(L * 0.22, bt + 0.05 + r, z * 0.4), flowAt(k, head, -0.09, -0.02, z), flowAt(k, head, 0.02, 0.04, z)];
      },
    },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill);
      deploy = drop(deploy, s.enabled || s.deployed ? s.out ?? 1 : 0, s.dt); { const dv = deploy; intake.update(s, dv); slide.set(dv, s.fill); }
      {
        // The driver toggle controls the same raised envelope as collision/routing.
        const e = c.hopperExpansion!;
        const load = s.blocker;
        // The telescoping rails creep up (and settle back) instead of jumping a step per FUEL.
        const lift = (e.fullHeight-H)*load;
        roofLift = s.dt > 0 ? approach(roofLift,lift,6,s.dt) : lift;
        if (Math.abs(roofLift-lift) < 1e-4) roofLift = lift;
        roof.position.y = roofLift;
        k.visual.updateMatrixWorld(true);
        const lip = k.visual.worldToLocal(intake.tip.getWorldPosition(new THREE.Vector3()));
        const q = skirt.geometry.getAttribute('position') as THREE.BufferAttribute; // plane corners: top edge first
        for (let i = 0; i < 4; i++) {
          const z = (i % 2 - .5) * W * .92;
          if (i < 2) q.setXYZ(i, -L*.45, H-.025+roofLift, z); else q.setXYZ(i, lip.x, lip.y-.03, z);
        }
        q.needsUpdate = true;
      }
      // Hood folds flat when idle and swings to the solved angle while aiming (see turretShooter).
      hood = tilt(hood, hoodLive(s) ? hoodFor(s.hood) : -0.35, s.dt); for (const h of hoods) h.rotation.z = hood;
      for (const w of wheels) spin(w, s.enabled ? 40 + 60 * s.firing : 0, s.dt);
    } };
});

// Spectrum row 44, use ReBlitz (dfb391...), not the separate original Blitz assembly.
// https://2910.onshape.com/documents/dfb391aac173a4555d00a5b5/w/3dc64f602735252892b0e47b/e/6c654da4eb6b1710fb0900bd
// Chassis aim, hard roof, broad drum, rising conveyor; silver/black and green rollers; no climber.
registerRobotModel('reblitz-2910', (k: ModelKit) => {
  const c=k.config,L=c.frameLength,W=c.frameWidth,H=c.height,bt=c.bumperTop;
  const silver=tubeMat(0xbcc4cd),black=mat(0x181b20),clear=mat(0xbac5cd,{opacity:.25}),green=mat(0x37963c);
  const db=drivebase(k,{motorRing:0x37963c});
  hopperWalls(k.visual,{intakeSide:k.groundSide,floorDepth:.12,x:-L*.08,y0:bt,length:L*.82,width:W*.94,height:H-bt-.06,m:clear});
  const fill=fillBlock(k.visual,{x:-L*.08,y0:bt+.02,length:L*.78,width:W*.88,height:H-bt-.08,color:0xf7cd1c,capacity:c.hopperCapacity});
  box(k.visual,L*.75,.006,W*.93,clear,-L*.1,H-.035,0);
  // Full-height cheek plates follow the sloping intake roof and support the drum bearings.
  sidePlates(k.visual,[[-L*.44,bt+.02],[L*.4,bt+.02],[L*.4,H-.04],[-L*.16,H-.04],[-L*.44,H-.16]],W*.46,clear);
  for(const sign of [-1,1]) {
    bar(k.visual,[-L*.44,bt,sign*W*.46],[L*.4,H-.04,sign*W*.46],.018,silver);
    bar(k.visual,[L*.4,bt,sign*W*.46],[L*.4,H-.04,sign*W*.46],.025,silver);
  }
  const drum=pivot(k.visual,L*.31,H-.11);
  sidePlates(drum,[[-.14,-.09],[.11,-.09],[.14,.04],[.04,.12],[-.14,.12]],W*.44,black,[[0,0,.04]]);
  const fly=roller(drum,.055,W*.87,silver,.01,.015);
  const overspeed=roller(drum,.076,.025,mat(0xb7a146,{metal:.8}),-.05,.02,W*.47);
  const hood=pivot(drum,.01,.015);hoodShell(hood,.065,W*.87,black);
  for(const sign of [-1,1]) {motor(drum,-.075,-.015,sign*W*.47);belt(drum,[-.075,-.015],[.01,.015],sign*W*.455);}
  const cadShooter=adaptedDumper(k.visual,{model:'reblitz-2910',x:L*.31+.01,y:H-.065,width:W*.90,color:0x8f969e});
  drum.visible=!cadShooter;
  const conveyor: THREE.Group[]=[];
  for(let i=0;i<7;i++) {
    const x=-L*.4+i*L*.095,y=bt+.035+i*.012;
    conveyor.push(roller(k.visual,.019,W*.86,green,x,y));
    if(i<6) belt(k.visual,[x,y],[x+L*.095,y+.012],W*.44,.012);
  }
  const intake=deployableIntake(k,{reach:c.intake.reach,rollers:2,width:W*.9,frame:silver,stow:Math.PI*.95,rollerMaterial:green});
  const slide = slidingHopper(k);
  const r=inch(5.91)/2,pile=hopperStow({x:-L*.08,y0:bt+.02,length:L*.72,width:W*.86,height:H-bt-.08,r});
  let deploy=0,angle=0;
  const drop=deployJoint('reblitz-2910',6),tilt=hoodJoint('reblitz-2910');
  return {replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    flow:{intake:overBumperIntake(k,intake.tip,r),stow:pile.stow,
      feed:(shot=0)=>{const exits=launcherExitOffsets(c),z=-exits[shot%exits.length];return [new THREE.Vector3(-L*.35,bt+.04+r,z),new THREE.Vector3(L*.22,bt+.12+r,z),flowAt(k,cadShooter?.flywheel ?? fly,-.09,-.02,z),flowAt(k,cadShooter?.flywheel ?? fly,.02,.04,z)];}},
    update(s){cadShooter?.update(s);db.update(s);fill.set(s.fill);pile.setFill(s.fill);
      deploy=drop(deploy,s.enabled || s.deployed ? s.out ?? 1 : 0,s.dt);{ const dv = deploy; intake.update(s, dv); slide.set(dv, s.fill); }
      angle=tilt(angle,hoodLive(s)?hoodFor(s.hood):-.35,s.dt);hood.rotation.z=angle;
      for(const wheel of [fly,overspeed,...conveyor])spin(wheel,s.enabled?40+60*s.firing:0,s.dt);
    }};
});

// Spectrum row 15, 2026 971 Robot Mixtape Public Release: two black turret pods, clear rear hopper,
// full-width silver truss deck and angled side supports. One simulation aim is shared by both heads.
// https://frc971.onshape.com/documents/cabaa0c1c77517916df80783/w/48cb057db38a03cc202ff44e/e/96844befd4591dac162d657b
registerRobotModel('mixtape-971', (k: ModelKit) => {
  const c=k.config,L=c.frameLength,W=c.frameWidth,H=c.height,bt=c.bumperTop;
  const silver=tubeMat(0xbcc4cd),black=mat(0x15181c),clear=mat(0xdde5ec,{opacity:.25});
  const db=drivebase(k,{motorRing:0xbcc4cd});
  // Retaining walls behind the heads stay open at the shooter end.
  hopperWalls(k.visual,{intakeSide:k.groundSide,floorDepth:.12,x:-L*.18,y0:bt,length:L*.55,width:W*.92,height:H-bt-.035,m:clear,ports:{z:[-W*.24,W*.24],w:.17,h:.19}});
  const fill=fillBlock(k.visual,{x:-L*.18,y0:bt+.02,length:L*.5,width:W*.86,height:H-bt-.06,color:0xf7cd1c,capacity:c.hopperCapacity});
  for(const sign of [-1,1]) {
    const z=sign*W*.46;
    lattice(k.visual,[-L*.44,bt,z],[L*.88,0,0],[0,H-bt-.08,0],{cells:4,w:.014,m:silver,zig:true});
    bar(k.visual,[-L*.44,bt,z],[-L*.44,H-.035,z],.02,silver);
  }
  lattice(k.visual,[L*.34,bt,-W*.46],[0,0,W*.92],[0,.12,0],{cells:5,w:.014,m:silver,zig:true});
  const x=L*.23,floorY=bt-.02,heads:THREE.Group[]=[],shooters:TurretShooter[]=[],lift:THREE.Object3D[]=[];
  // Belt floor under the hopper, out through its front wall to the foot of each head's column.
  box(k.visual,L*.72,.006,W*.88,black,-L*.09,floorY-.006,0);
  for(const sign of [-1,1]) {
    const z=sign*W*.24;
    // Each turret ring sits on a frame-connected deck, open over the column; yaw happens about this ring.
    for(const s of [-1,1]) {
      box(k.visual,.27,.009,W*.21-.085,silver,x,H-.17,z+s*(W*.105+.0425));
      bar(k.visual,[x+.11,bt,z+s*.12],[x+.11,H-.17,z+s*.12],.018,silver);bar(k.visual,[x-.11,bt,z+s*.12],[x-.11,H-.17,z+s*.12],.018,silver);
    }
    lift.push(...feedColumn(k.visual,{x,y:floorY,z,radius:.087,height:H-.19-floorY,facing:Math.PI,wall:mat(0x22252a,{rough:.45}),accent:silver}).rollers);
    const head=pivot(k.visual,x,H-.03,z);heads.push(head);
    shooters.push(turretShooter(head,{model:'mixtape-971',width:.16,wheelR:.045,wheel:black,plate:black,accent:black,height:.13,topY:.05}));
  }
  const intake=deployableIntake(k,{reach:c.intake.reach,rollers:2,width:W*.9,frame:silver,stow:Math.PI*.95,rollerMaterial:black});
  const slide = slidingHopper(k);
  const r=inch(5.91)/2,pile=hopperStow({x:-L*.18,y0:bt+.02,length:L*.5,width:W*.86,height:H-bt-.06,r});
  let deploy=0;
  const drop=deployJoint('mixtape-971',6);
  return {replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    mech:{rollers:[],belts:[{x:[-L,x],z:[-W,W],v:[2.4,0]}]},
    flow:{intake:overBumperIntake(k,intake.tip,r),stow:pile.stow,
      feed:(shot=0)=>{const i=shot%heads.length,z=heads[i].position.z,y=floorY+r+.003;return [new THREE.Vector3(-.05,y,z),new THREE.Vector3(x-.06,y,z),new THREE.Vector3(x-.01,y+.02,z),new THREE.Vector3(x,y+.06,z),...shooters[i].path(k)];}},
    update(s){db.update(s);fill.set(s.fill);pile.setFill(s.fill);
      deploy=drop(deploy,s.enabled || s.deployed ? s.out ?? 1 : 0,s.dt);{ const dv = deploy; intake.update(s, dv); slide.set(dv, s.fill); }
      for(const head of heads)head.rotation.y=k.turret.rotation.y;
      for(const sh of shooters)sh.update(s);
      for(const l of lift)spin(l,s.enabled&&s.firing>0?40:0,s.dt,'y');
    }};
});

export function additionalRebuiltTeamRobots(): TeamRobot[] {
  return [
    { id: 'reblitz-2910', team: 2910, name: 'Re•Blitz',
      description: '2910 Jack in the Bot (Einstein finalists). Champs rebuild: hard-roof hopper, roller floor, wide drum shooter with an overspeed flywheel and pivoting intake that compresses the hopper. No climber. 32 FUEL/s (technical binder: consistently over 30, sustained maximum 34), 55 FUEL and 90% accuracy (team’s own averages). 5.3 m/s drive is a simulator estimate.',
      source: '2026 technical binder and match numbers https://www.chiefdelphi.com/t/521705; https://www.chiefdelphi.com/t/2910-robot-reveal-2026-blitz/516325?page=5 — Champs rebuild team Q&A; frcteam2910.org 2026 recap',
      config: config(2910,'reblitz-2910',false,55,32,5.3,90) },
    { id: 'limestone-1678', team: 1678, name: 'Limestone',
      description: '1678 Citrus Circuits. Wide chassis-aimed drum shooter, slapdown intake and vertically expanding net hopper. 27 × 27 in frame. 50 FUEL with the hopper down (user tuning), 78 with it raised (team: 75 to 80). About 80% accuracy (a Chief Delphi count of its reveal had 20–25% missing). Simulator estimates: 24 FUEL/s, in line with 254’s 22–24 for robots of this type, and 4.7 m/s drive; F toggles hopper capacity between 50 and 78 FUEL.',
      source: 'Behind the Bumpers https://youtu.be/wsAJGi3yxSk; https://www.chiefdelphi.com/t/515707; https://www.chiefdelphi.com/t/1678-2026-robot-limestone/515709 — reveal and team hopper/CAD discussion',
      config: config(1678,'limestone-1678',false,78,24,4.7,80) },
    { id: 'mixtape-971', team: 971, name: 'Mixtape',
      description: '971 Spartan Robotics. Twin turret flywheel shooter; compact precision-cycling alternative to wide drum dumpers. 35 FUEL capacity (packed into the modeled hopper; user tuning was 33). 14 FUEL/s combined (counted from the reveal video). Simulator estimate: 5.0 m/s drive. Both heads share simulated aim and alternate shots from their own turret throats.',
      source: 'https://www.chiefdelphi.com/t/frc-971-spartan-robotics-2026-robot-reveal-mixtape/515582; https://github.com/frc971/971-second-robot-2026',
      config: config(971,'mixtape-971',true,35,14,5.0,90) },
  ];
}

// [EST] performance tuning; chassis dimensions for 1678 are published.
function config(team: number, model: string, turret: boolean, capacity: number, rate: number, speed: number, accuracy: number) {
  const c = build({ intake: 'both', aim: turret ? 'turret' : 'align', dumper: !turret, hopper: capacity, tall: false, rate, climb: 0 });
  if (team === 2910) { c.frameLength = .6985; c.height = .55; c.hopperCovered = true; } // Supplied Robot 2 frame and roof envelope; hard-roof hopper, not open-top.
  if (team === 971) { c.frameLength = .6223; c.frameWidth = inch(29.5); /* CAD frame, code */ c.height = .55; /* CAD compact envelope: 0.54465 m; raised shooting hood is not travel height. */ }
  c.teamNumber = team; c.model = model; c.maxSpeed = speed; c.maxAccel = team === 2910 ? 11 : team === 1678 ? 9 : 10;
  if (team === 1678) { c.frameLength = c.frameWidth = inch(27); c.hopperExpansion = { startCount: 50, fullHeight: inch(29), mechanism: 'telescoping' }; } // Lowered / raised capacities follow user tuning.
  if (team === 971) {
    c.launcher.mounts = [1,-1].map(sign => ({ forward: c.frameLength * .23, side: sign * c.frameWidth * .24 }));
    c.launcher.muzzleForward = -.048; c.launcher.height = .445; // over the back of the CAD's flywheel
  }
  if (!turret) c.launcher.exitSpan = .6; // FUEL centers clear the drum cheek plates.
  setRebuiltAccuracy(c,accuracy);
  return normalizeRebuiltConfig(c);
}
