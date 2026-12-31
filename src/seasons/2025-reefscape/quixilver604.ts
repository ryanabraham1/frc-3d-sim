import { liftSpeed } from '@engine/robot/mechanismSpeeds';
import type { TeamRobot } from '@engine/core/season';
import * as THREE from 'three';
import { bar, drivebase, mat, pivot, registerRobotModel } from '@engine/robot/models';
import { QUIXILVER, quixilverJoints } from '@engine/robot/quixilverCadModel';
import { build, normalizeReefscapeConfig } from './config';
import { place } from './additionalTeamRobots';

// Simple model (no CAD): station funnel at the back, elevator, arm and CORAL/ALGAE gripper, moved by the same joints as the
// CAD rig. Sources and poses: src/engine/robot/quixilverCadModel.ts. No CORAL floor intake; the gripper takes floor ALGAE.
registerRobotModel('quixilver-604-2025',k=>{
  const silver=mat(0xc3c8ce,{metal:.7}),black=mat(0x17191b),db=drivebase(k),Q=QUIXILVER;
  for(const z of [-.31,.31]){bar(k.visual,[Q.shaftX,.06,z],[Q.shaftX,1.03,z],.04,silver);bar(k.visual,[-.24,.06,z*.45],[-.24,.45,z*.45],.025,silver);}
  bar(k.visual,[Q.shaftX,1.01,-.31],[Q.shaftX,1.01,.31],.04,silver);
  // Funnel: sloped sides down to the feed gap.
  for(const z of [-1,1])bar(k.visual,[-.36,.62,z*.3],[.04,.62,z*.3],.02,black),bar(k.visual,[-.24,.45,z*.108],[.06,.45,z*.108],.02,black),bar(k.visual,[-.24,.45,z*.108],[-.24,.62,z*.3],.02,black),bar(k.visual,[.06,.45,z*.108],[.06,.62,z*.3],.02,black),bar(k.visual,[.06,.62,z*.3],[Q.shaftX,.62,z*.31],.02,black);
  const carriage=pivot(k.visual,Q.shaftX,.806),arm=pivot(carriage,0,0),head=pivot(arm,Q.arm,0);
  for(const z of [-.27,.27])bar(carriage,[0,-.6,z],[0,.2,z],.03,silver);
  bar(carriage,[0,0,-.27],[0,0,.27],.03,silver);
  for(const z of [-.2,.2])bar(arm,[0,0,z],[Q.arm,0,z],.025,silver);
  bar(head,[0,0,-.2],[0,0,.2],.014,silver);
  for(const z of [-.12,.12]){bar(head,[-.13,.005,z],[.13,.005,z],.02,black);bar(head,[.13,.005,z],[.15,.005,z*1.25],.02,black);}
  bar(head,[-.13,.005,-.12],[-.13,.005,.12],.02,black);
  const posts=[-.12,.02].flatMap(x=>[-.07,.07].map(z=>pivot(head,x,0,z))),fronts=[-.15,.15].map(z=>pivot(head,.14,0,z));
  for(const p of posts){bar(p,[0,0,0],[0,.13,0],.012,mat(0xfab604));}
  for(const p of fronts)bar(p,[0,-.05,0],[0,.05,0],.05,mat(0x27292b));
  const held=pivot(head,Q.tube[0],Q.tube[1]),algae=pivot(head,Q.ball[0],Q.ball[1]),joints=quixilverJoints(),mouth=pivot(k.visual,-.2,.55);
  return {replaces:['chassis','mast','hopper','intakeRollers','funnel'],heldAnchor:held,coralAxis:[1,0,0],handoffStyle:'direct',algaeAnchor:algae,algaeGripScale:[.94,1,.94],intakeAnchor:mouth,
    flow:{station:()=>[new THREE.Vector3(-.25,.68,0),new THREE.Vector3(-.12,.545,0),new THREE.Vector3(.03,.466,0)]},
    update(s){
      const j=joints(place(s),s.dt);
      carriage.position.y=j.y;arm.rotation.z=j.phi;head.rotation.z=j.grip-j.phi;held.position.x=Q.tube[0]+j.nose;
      if(s.enabled&&s.intaking)for(const w of [...posts,...fronts])w.rotation.y+=20*s.dt;
      db.update(s);
    }};
});
export function quixilver604():TeamRobot {
  const c=build({coral:'l4',intake:'funnel',algae:'reefGround',algaeScore:'both',climb:2,align:true,speed:4.7});
  c.model='quixilver-604-2025';c.teamNumber=604;c.frameLength=c.frameWidth=.7366;c.height=1.035;
  c.options={...c.options,dualPieceStorage:false,coralBuffer:false};
  // Where the code's arm angles put the CORAL and the ALGAE (quixilverCadModel.ts); NET is thrown over the funnel.
  c.placement={...c.placement!,liftSpeed:liftSpeed(c.model,c.placement!.liftSpeed),standoff:[.39,.465,.465,.51],netSide:'back'};
  c.intake.groundYaw=0; // Floor ALGAE enters the front gripper; CORAL remains station-fed.
  return {id:c.model,team:604,name:'Quixilver',description:'604 Quixilver. Supplied CAD station funnel, elevator, arm and CORAL/ALGAE claw. Front gripper collects floor ALGAE with the elevator lowered; CORAL is station-fed. Integrated funnel climber. Actuator travel and performance are simulator estimates.',source:'User supplied 2025 FRC604 Robot.glb',config:normalizeReefscapeConfig(c)};
}
