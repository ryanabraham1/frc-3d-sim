import { HOOD_SHOT_MAX, scoringEase, hoodLive } from './scoringReadiness';
import * as THREE from 'three';
import { box, bar, mat, fillBlock, drivebase, roller } from './models';
import type { HopperMechanism, ModelKit, RobotModel } from './models';
import { hopperNetCeiling } from './config';
import { flatNet } from './rebuiltCadKit';
import { NET_STYLES } from './fabricNet';
import { articulateRollers } from './rollerArticulation';
import { dumperFeed } from './dumperLane';
import { splitPieces } from './reefscapeCadRig';

// Source: user-supplied 9470 MAIN, Valor VR26A and 971 Championship assemblies.
// Dimensions/pivots below are in meters, measured from the exported shafts/rings.
// Photo references: refs/{9470,6800,971}-2026/sheet.jpg (TBA, three or more views).
// 9470's complete export supplies its intake, indexer and sliding hopper; retraction travel remains estimated.
// 6800's supplied wide-shooter variant differs from the turret in Valor's earlier binder.
// 971 keeps both imported turrets, with a shared simulated aim and alternating feeds.
export const ease = (a:number,b:number,dt:number) => dt > 0 ? THREE.MathUtils.lerp(a,b,1-Math.exp(-7*dt)) : b;
export function articulation(root: THREE.Group) {
  return (name:string, at:[number,number,number], yaw=0) => {
    const g=new THREE.Group(); g.name=`cad-${name}-pivot`; if(name.startsWith('hood')){g.userData.hood=true;g.userData.hoodRotor=g;} g.position.fromArray(at); g.rotation.y=yaw;
    root.add(g); root.updateMatrixWorld(true);
    const part=root.getObjectByName(name); if(part) g.attach(part);
    return g;
  };
}
export function point(k:ModelKit,o:THREE.Object3D,x=0,y=0,z=0) {
  k.visual.updateMatrixWorld(true);
  // A feeder follows the shaft's articulated hood/turret, not the rubber's cosmetic spin.
  // Offsets in a spinning flywheel's own frame orbit the shaft and carry staged balls through it.
  if (/^cad-flywheel(?:-.*)?-pivot$/.test(o.name) && o.parent) {
    return k.visual.worldToLocal(o.parent.localToWorld(new THREE.Vector3(x,y,z).add(o.position)));
  }
  return k.visual.worldToLocal(o.localToWorld(new THREE.Vector3(x,y,z)));
}
export function fuel(k:ModelKit,front:number,back:number,base:number,rim:number,width:number,compactFront=front,inside?:(x:number,z:number)=>boolean,roofAt?:(x:number,z:number)=>number) {
  const g=new THREE.Group();g.name='cad-hopper-fuel';k.visual.add(g);
  // A stretching net roof lets FUEL rise above the rigid rim into the net's dome.
  const e=k.config.hopperExpansion,netted=!!e&&e.mechanism!=='telescoping',roof=netted?e!.fullHeight:rim;
  const pile=fillBlock(g,{x:(front+back)/2,y0:base,length:back-front,width,height:roof-base-.006,exactFloor:true,allowAboveRim:!netted&&!e&&!k.config.hopperCovered,color:0xf7cd1c,capacity:k.config.hopperCapacity,inside,keepouts:k.visual.userData.fuelKeepouts,ceiling:netted?hopperNetCeiling(k.config,rim):roofAt});
  const mesh=g.getObjectByName('hopper-fuel-pile')!;
  let fill=0,deploy=0;
  return {update(f:number,d:number){fill=f;deploy=d;
    const edge=THREE.MathUtils.lerp(compactFront,front,d);
    mesh.userData.resizeFuelBin({x:(edge+back)/2,length:back-edge,height:roof-base-.006});pile.set(f);
  },stow(){
    const f=deploy<.5?compactFront:front;
    for(let i=0;i<100;i++) {
      const x=f+.075+Math.random()*(back-f-.15),z=(Math.random()-.5)*(width-.15);
      if(!inside||inside(x,z))return new THREE.Vector3(x,base+.075+fill*(rim-base-.15),z);
    }
    return new THREE.Vector3((f+back)/2,base+.075,0);
  }};
}
export const replaces:RobotModel['replaces']=['chassis','launcher','hopper','intakeRollers','climber','funnel'];

/** S26-A000 supplies the intake/hopper only; drivetrain and shooter remain procedural.
 * CAD origin is shifted 12 inches so the hopper lies over the existing chassis.
 * The lower pickup carriage translates for deployment; upper panels stay rigid.
 * Travel is a simulator approximation because the export contains only one pose.
 * Ball path (Chief Delphi 522887: "active wall in front of the shooter tower", active floor rollers, passive side
 * rollers): pickup roller, floor, up the face of the red roller wall, over the flywheel. On the real robot the clear
 * box rides out with the pickup (UrV2T0c); here it stays still.
 */
export function build1114Cad(root:THREE.Group,k:ModelKit,isAnimated:()=>boolean):RobotModel {
  const db=drivebase(k,{motorRing:0xb93628});
  const intake=articulation(root)('intake',[0,0,0]);
  const tip=new THREE.Object3D();tip.position.set(-.15445,.085,0);intake.add(tip);
  // The hopper's panels are clear polycarbonate (UrV2T0c, JyscuiL and FvYb4GA, TBA 2026); the export paints them grey.
  for(const name of ['mesh_9','mesh_11']){const o=root.getObjectByName(name);if(o instanceof THREE.Mesh){o.material=mat(0xdfe8ec,{rough:.15,opacity:.2});o.castShadow=false;}}
  const pile=fuel(k,-.325,.245,.15,.695,.73);
  // Red cloth roof over the panels, up to the hood (same photos); tie line [EST].
  if(!k.config.hopperExpansion)flatNet(root,-.285,.13,.692,.66,NET_STYLES['simbot-tim-1114']);
  const dark=mat(0x17191c,{rough:.85}),silver=mat(0xbdc4cc,{metal:.7});
  const x=.27,y=k.config.launcher.height,width=.63;
  const drum=roller(k.visual,.051,width,dark,x,y);
  // No public shooter CAD: E8vOusF, JyscuiL and DPhEQBo (TBA 2026) show a wall of red rollers facing the hopper from the
  // floor up, a dark flywheel over it and, on the hopper's side, red hood rollers on silver lattice arms. Sizes are [EST].
  const red=mat(0xc3242b,{rough:.6}),hood=new THREE.Group();hood.name='cad-hood-pivot';hood.position.set(x,y,0);k.visual.add(hood);
  const RELEASE=64*Math.PI/180,arm=(a:number,r:number):[number,number]=>[Math.cos(a)*r,Math.sin(a)*r],hoodAt=[Math.PI/2+RELEASE,Math.PI/2+RELEASE+.42];
  const hoodRolls=hoodAt.map(a=>roller(hood,.02,width-.02,red,...arm(a,.205)));
  for(const z of [-1,1].map(s=>s*(width/2+.004))) {
    const pts=[[hoodAt[0]-.09,.05],[hoodAt[0]-.09,.215],[hoodAt[1]+.09,.215],[hoodAt[1]+.09,.05]].map(([a,r])=>arm(a,r));
    pts.forEach((p,i)=>{const q=pts[(i+1)%4];bar(hood,[...p,z],[...q,z],.009,silver);});
    bar(hood,[...pts[0],z],[...pts[2],z],.007,silver);bar(hood,[...pts[3],z],[...pts[1],z],.007,silver);
    bar(hood,[0,0,z],[...pts[0],z],.012,silver);bar(hood,[0,0,z],[...pts[3],z],.012,silver);
  }
  const feeds=[.24,.35,.46,.57].map(h=>roller(k.visual,.025,width,red,.235,h));
  // Supplemental telescoping supports keep the exported pickup carriage connected
  // to the frame throughout the approximated horizontal deployment.
  const rails=[-.365,.365].map(z=>{const rail=box(k.visual,1,.018,.018,silver,-.147,.195,z);rail.scale.x=.025;return rail;});
  for(const z of [-.335,.335]) {
    bar(k.visual,[x,.23,z],[x,y+.06,z],.022,silver);
  }
  let deploy=0,angle=0;
  return {replaces,lightAt:[x,y+.1,.32],intakeAnchor:tip,
    // Robot code, AgitateIntake ("moving the intake slide while shooting"): waits 0.65 s, then pulls the slide from 13.5
    // in to 6.3 in. Speed [EST].
    shootIntake:{kind:'retract',to:.47,after:.65},
    flow:{intake:()=>[point(k,tip,0,.075),new THREE.Vector3(-.30,.22,0),new THREE.Vector3(-.24,.30,0)],stow:pile.stow,
      feed:dumperFeed(k.visual,'simbot-tim-1114')},
    update(s){db.update(s);deploy=ease(deploy,s.enabled||s.deployed||s.fill>.5?s.out ?? 1 : 0,s.dt);pile.update(s.fill,deploy);
      if(!isAnimated())return;
      intake.position.x=-.36*deploy;
      for(const rail of rails){rail.scale.x=.025+.36*deploy;rail.position.x=-.147-.18*deploy;}
      // Hood turns with the launch angle across the shot map [EST travel].
      angle=scoringEase(angle,hoodLive(s) ? THREE.MathUtils.clamp(s.hood,.5,HOOD_SHOT_MAX)-RELEASE : 0,s.dt);hood.rotation.z=angle;
      for(const r of hoodRolls)r.rotation.z+=(s.enabled&&(s.aiming||s.firing>0)?30:0)*s.dt;
      drum.rotation.z+=(s.enabled&&(s.aiming||s.firing>0)?45:0)*s.dt;
      for(const r of feeds)r.rotation.z+=(s.enabled&&(s.intaking||s.firing>0)?32:0)*s.dt;
    }};
}

/** Complete supplied wide-drum robot with a clear, horizontally extending hopper. */
export function build9470Cad(root:THREE.Group,k:ModelKit,isAnimated:()=>boolean):RobotModel {
  const p=articulation(root),wheel=p('flywheel',[.24765,.492823,0]),hood=p('hood',[.24765,.492823,0]);
  const intake=p('intake',[0,0,0]),extension=root.getObjectByName('hopper-slide')!;
  // The export filed four corner brackets of the sliding wall under the frame: they ride out with it.
  splitPieces(root,'frame',(b,c)=>b.max.x<-.5&&Math.abs(c.z)>.3?'slide-corners':undefined);
  const corners=root.getObjectByName('frame-slide-corners');if(corners)intake.attach(corners);
  const roof=root.getObjectByName('hopper-roof')!,slideRoof=root.getObjectByName('hopper-roof-slide')!;
  // The supplied export is deployed. Keep its actual intake and sliding walls together.
  // Robot renders the flexible net in place of the CAD's flat ceiling sheets.
  roof.visible=slideRoof.visible=!k.config.hopperExpansion;
  for(const panel of [root.getObjectByName('hopper-walls')!,extension,roof,slideRoof])panel.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    o.castShadow=false;
    for(const material of (Array.isArray(o.material)?o.material:[o.material]))material.depthWrite=false;
  });
  extension.userData.fuelStructure=true;
  const tip=new THREE.Object3D();tip.position.set(-.61,.10,0);intake.add(tip);
  const pile=fuel(k,-.628,.014,.205,.545,.64,-.408);
  let deploy=0,angle=0;
  return {replaces,lightAt:[0,.56,.28],intakeAnchor:tip,
    flow:{intake:()=>[point(k,tip),new THREE.Vector3(-.43,.23,0),new THREE.Vector3(-.31,.29,0),new THREE.Vector3(-.26,.26,0)],stow:pile.stow,feed:dumperFeed(k.visual,'ctrl-alt-defeat-9470')},
    update(s){deploy=ease(deploy,s.enabled||s.deployed?s.out ?? 1 : 0,s.dt);pile.update(s.fill,deploy);
      if(!isAnimated())return; intake.position.x=(1-deploy)*.22;
      extension.position.x=slideRoof.position.x=intake.position.x;
      angle=scoringEase(angle,hoodLive(s)?THREE.MathUtils.clamp(s.hood,.5,HOOD_SHOT_MAX)-1.43:0,s.dt);hood.rotation.z=angle;
      wheel.rotation.z+=(s.enabled&&s.aiming?45:0)*s.dt;
    }};
}

/** Valor supplied drum variant: CAD intake and walls slide together, no invented turret. */
export function build6800Cad(root:THREE.Group,k:ModelKit,isAnimated:()=>boolean):RobotModel {
  // Concentric CAD hood faces fit this center within 0.01 mm.
  const p=articulation(root),wheel=p('flywheel',[.26035,.474486,0]),hood=p('hood',[.26035,.474486,0]);
  const intake=p('intake',[0,0,0]),slide=root.getObjectByName('hopper-slide');
  const tip=new THREE.Object3D();tip.position.set(-.592211,.218235,0);intake.add(tip);
  // Fabric roof is absent from the CAD; the gallery photo shows a black net.
  // With a stretching net configured, Robot draws that net over the load instead of this one.
  const roof=flatNet(root,0,1,.514,.62,undefined,!k.config.hopperExpansion);
  roof.position.x=-.63;roof.scale.x=.655;
  // The usable roller floor is above the chassis bellypan; FUEL must not settle into that dead space.
  const pile=fuel(k,-.615,.025,.19,.515,.65,-.4095);
  let deploy=1,angle=0;
  return {replaces,lightAt:[0,.55,.3],intakeAnchor:tip,
    flow:{intake:()=>[point(k,tip,-.02,-.06),new THREE.Vector3(-.36,.3,0)],stow:pile.stow,feed:dumperFeed(k.visual,'downpour-6800')},
    update(s){deploy=ease(deploy,s.enabled||s.deployed||s.fill>.5?s.out ?? 1 : 0,s.dt);pile.update(s.fill,deploy);if(!isAnimated())return;
      // Source is extended. 7.5 in travel matches the binder's 13.5 → 21 in hopper.
      intake.position.x=(1-deploy)*.1905;if(slide)slide.position.x=intake.position.x;
      roof.position.x=-.63+intake.position.x;roof.scale.x=.025-roof.position.x;
      // Park the hood forward/down during travel, rather than retaining the raised export.
      const target=hoodLive(s) ? THREE.MathUtils.clamp(s.hood,.5,HOOD_SHOT_MAX) : 1.5;
      angle=scoringEase(angle,target-.925,s.dt);hood.rotation.z=angle;
      wheel.rotation.z+=(s.enabled&&s.aiming?45:0)*s.dt;
    }};
}

/** Championship twin turrets, source right head exported 60 degrees around its ring. */
export function build971Cad(root:THREE.Group,k:ModelKit,isAnimated:()=>boolean):RobotModel {
  const p=articulation(root);
  const heads=[p('turret-left',[.147955,.32855,-.20955]),p('turret-right',[.147955,.32855,.20955])];
  const wheels=[p('flywheel-left',[.205334,.477139,-.209588]),p('flywheel-right',[.175834,.477139,.1594],Math.PI/3)];
  const hoods=[p('hood-left',[.205334,.477139,-.209588]),p('hood-right',[.175834,.477139,.1594],Math.PI/3)];
  heads.forEach((head,i)=>{head.attach(wheels[i]);head.attach(hoods[i]);});
  const intake=p('intake',[-.28445,.175757,0]);
  const tip=new THREE.Object3D();tip.position.set(-.55,.16535,0);root.add(tip);intake.attach(tip);
  // How FUEL travels (this CAD; two wjojarth posts on Chief Delphi 515582 describe the mecanum pair): the intake drops it on a floor of
  // powered rollers that slopes down toward the shooters. Two staggered pairs of mecanum stacks stand in the middle, square
  // to that floor, and turn against each other, so they split the pile left and right. Each half runs under two cross
  // rollers into its own black curved chute, up through the turret bearing, and in between hood and flywheel.
  // [EST]: surface speeds of the rollers.
  const spinners=(['inner','outer'] as const).flatMap(n=>[-1,1].map(s=>({s,node:root.getObjectByName(`spindexer-${n}-${s<0?'left':'right'}`)})));
  k.visual.userData.fuelKeepouts=[-1,1].flatMap(s=>[{x:-.084,z:s*.046,radius:.043,bottom:.12,top:k.config.height+3},{x:-.02,z:s*.095,radius:.043,bottom:.12,top:k.config.height+3}]);
  const pile=fuel(k,-.56,-.016,.143,.545,.70,-.36);
  // Tops of the imported floor rollers.
  const floorY:[number,number][]=[[-.3,.246],[-.24,.236],[-.19,.218],[-.145,.176],[-.095,.156],[-.035,.149],[.03,.143]];
  k.visual.getObjectByName('hopper-fuel-pile')!.userData.fuelFloor=(x:number)=>{
    const i=floorY.findIndex(p=>x<p[0]);if(i===0)return floorY[0][1];if(i<0)return .143;
    const [a,b]=[floorY[i-1],floorY[i]];return THREE.MathUtils.lerp(a[1],b[1],(x-a[0])/(b[0]-a[0]));};
  const belts=[-1,1].map(s=>({x:[-.17,.05] as [number,number],z:(s<0?[-.15,0]:[0,.15]) as [number,number],v:[1.6,s*2] as [number,number]}));
  let deploy=1;const angles=[0,0];
  return {replaces,lightAt:[-.05,.415,.27],intakeAnchor:tip,
    mech:{rollers:[],belts:[...belts,{x:[-.7,.05],z:[-.4,.4],v:[2.4,0]}]},
    flow:{intake:()=>[point(k,tip),new THREE.Vector3(-.28,.31,0)],stow:pile.stow,feed:(shot=0)=>{
      // Chute first (fixed to the frame), then up the bearing, turning with the head to the back of its flywheel.
      const s=shot%2?1:-1,yaw=k.turret.rotation.y,up=(x:number,y:number)=>new THREE.Vector3(.148+x*Math.cos(yaw),y,s*.2095-x*Math.sin(yaw));
      return [[-.1,.236,.235],[-.03,.224,.225],[.045,.213,.212],[.1,.226,.2095],[.133,.256,.2095],[.15,.292,.2095]].map(([x,y,z])=>new THREE.Vector3(x,y,s*z)).concat(up(-.004,.33),up(-.02,.375),up(-.05,.425),up(-.062,.47));}},
    update(s){deploy=ease(deploy,s.enabled||s.deployed||s.fill>.5?s.out ?? 1 : 0,s.dt);pile.update(s.fill,deploy);if(!isAnimated())return;
      intake.rotation.z=-(1-deploy)*2.0;
      const rate=s.enabled&&s.firing>0?30:s.enabled&&s.intaking?8:0;
      for(const p of spinners)p.node?.rotateY(p.s*rate*s.dt);
      heads.forEach((head,i)=>{
        head.rotation.y=k.turret.rotation.y-(i===1?Math.PI/3:0);
        // Same hood CAD part: right export is pitched 0.647268 rad below the left.
        const shot = s.aiming || s.firing > 0;
        // Left export is already compact. Park both hoods there during travel;
        // the right export alone is 0.647268 rad higher and must fold down.
        const target = shot ? THREE.MathUtils.clamp(s.hood,.5,HOOD_SHOT_MAX) : 1.28;
        angles[i]=scoringEase(angles[i],target-(i===0?1.28:.632732),s.dt);
        hoods[i].rotation.z=angles[i];wheels[i].rotation.z+=(s.enabled&&s.aiming?50:0)*s.dt;
      });
    }};
}

/** User's Robot 2 assembly: native roller floor, hard roof, pivoting rear intake,
 * fixed wide shooter and overspeed flywheel. Source meters mapped Y/Z/X.
 * Intake hinge and hood bearings are measured; actuator travel is estimated.
 */
export function build2910Cad(root:THREE.Group,k:ModelKit,isAnimated:()=>boolean):RobotModel {
  const p=articulation(root);
  const intake=p('intake',[-.27305,.1698625,0]);
  const hood=p('hood',[.282575,.4699,0]);
  const flywheel=p('flywheel',[.2651125,.3726602,-.3309938]);
  // Parallel feeder shafts measured from the supplied CAD, in its normalized robot frame.
  const feederRollers=articulateRollers(root,root.getObjectByName('feeder'),[
    [-.2556,.1955],[-.1939,.179],[-.1322,.1623],[-.0707,.146],[-.009,.1293],
    [.0528,.1127],[.1611,.1127],[.2506,.1737],[.289,.261],[.2784,.3563],
  ]);
  const tip=new THREE.Object3D();tip.position.set(-.610318,.160655,0);
  root.add(tip);root.updateMatrixWorld(true);intake.attach(tip);
  const hopper=root.getObjectByName('hopper');
  // The source exports the clear containment sheets as opaque gray plastic.
  // Give only these panels their own material so shared metal parts stay opaque.
  hopper?.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    const clearPanel=(source:THREE.Material)=>{
      const material=source.clone();
      if(material instanceof THREE.MeshStandardMaterial){
        material.color.set(0xdde8f0);
        material.transparent=true;
        material.opacity=.22;
        material.depthWrite=false;
        material.metalness=0;
        material.roughness=.18;
        material.side=THREE.DoubleSide;
        material.flatShading=true;
      }
      return material;
    };
    o.material=Array.isArray(o.material)?o.material.map(clearPanel):clearPanel(o.material);
    o.castShadow=false;
  });
  // Bin from the clear hopper's own mesh: the roof slopes up from 0.456 at x = -0.59 to 0.546 at x = -0.50 (a ball centre
  // must keep its top under that slope, 0.075 m of it), and the roller floor/feeder ramp begins at x = -0.2556, so the
  // pile stops short of it instead of spilling toward the shooter.
  const pile=fuel(k,-.60,.025,.1905,.5461,.67,-.20,undefined,x=>Math.min(.5461,.456+(x+.52)));
  let deploy=1,angle=0;
  // Hopper hooks. Intake rollers measured from the deployed source CAD (side slice at
  // z = 0.1): A, the outer top drum at (-.611, .160) r 27 mm, then the lower pair C (-.484, .043) and B (-.452, .102)
  // r 17 mm that lift the ball up the bumper face; positions here are in the intake pivot's frame. A counter-rotates
  // against C and B to pinch the ball and roll it up over the bumper. Surface speeds [EST]. The ten feeder shafts are the
  // roller floor (falling toward the front) and the rising front conveyor; the drum flywheel has its own bearing below
  // the hood hinge.
  const mech:HopperMechanism={
    rollers:[
      {node:intake,at:[-.338,-.0099,0],axis:'z',radius:.027,length:.62,run:'intake',capture:true},
      {node:intake,at:[-.211,-.127,0],axis:'z',radius:.017,length:.62,run:'intake',capture:true},
      {node:intake,at:[-.179,-.068,0],axis:'z',radius:.017,length:.62,run:'intake',capture:true},
      ...feederRollers.map(node=>({node,axis:'z' as const,run:'feed' as const})),
    ],
    // A ball squashed to 0.9 r slips between the 17-18 mm feeder shafts and the intake drums; held FUEL in this roller
    // hopper is only lightly loaded, so it keeps more of its size.
    packRadius:.95,
  };
  // Intake arm: 114.3 deg of travel, held at 10 deg while shooting (FRCTeam2910/2026CompetitionRobot-Public
  // IntakeConstants / IntakeSubsystem retractAngle). It swings up INSIDE the hopper: "the hard top design with the
  // chamfered corner to match the intake sweep" (Nuttyman54, Chief Delphi 516325 #98). Timing [EST].
  const SWING=THREE.MathUtils.degToRad(114.3);
  let box=1;
  return {replaces,shootIntake:{kind:'retract',to:10/114.3,after:.4,time:1.3},
    lightAt:[0,.55,.30],intakeAnchor:tip,mech,
    flow:{intake:()=>[point(k,tip,-.025,-.01),new THREE.Vector3(-.52,.175,0),new THREE.Vector3(-.45,.23,0),new THREE.Vector3(-.26,.26,0),new THREE.Vector3(-.12,.27,0)],
      stow:pile.stow,feed:dumperFeed(k.visual,'reblitz-2910')},
    update(s){deploy=ease(deploy,s.enabled||s.deployed?s.out ?? 1 : 0,s.dt);
      // FUEL lies in front of the arm: where a ball on the floor meets it at this angle, less the arm's own depth.
      const lift=(1-deploy)*SWING,edge=lift<.05?-.60:THREE.MathUtils.clamp(-.273-.0955/Math.tan(lift)+.055,-.60,-.20);
      pile.update(s.fill,(edge+.20)/-.40);
      if(!isAnimated())return;
      // Source pickup is deployed. Fold upward and inward about its real bearing.
      intake.rotation.z=-lift;
      // The clear box is not tied to the arm: it pops out once, when the intake first comes down, "and it just stays out
      // like that" (Behind the Bumpers, youtu.be/tKCFKqK_sXs 5:17). Start-of-match travel 0.25 m [EST].
      box=ease(box,s.enabled||s.deployed?1:0,s.dt);
      if(hopper)hopper.position.x=(1-box)*.25;
      angle=scoringEase(angle,hoodLive(s)?THREE.MathUtils.clamp(s.hood,.5,HOOD_SHOT_MAX)-1.05:0,s.dt);
      hood.rotation.z=angle;
      flywheel.rotation.z+=(s.enabled&&(s.aiming||s.firing>0)?70:0)*s.dt;
      for(const shaft of feederRollers)shaft.rotation.z=(shaft.rotation.z+(s.enabled&&(s.intaking||s.aiming||s.firing>0)?-35:0)*s.dt)%(Math.PI*2);
    }};
}
