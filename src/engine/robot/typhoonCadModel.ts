import { armJoint, scoringActuator } from './scoringReadiness';
import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import type { ModelKit, RobotModel } from './models';
import { face } from './crescendoCadDress';
import { sign } from './signs';
import { splitPieces } from './reefscapeCadRig';
import { actuator, cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** 2910 Typhoon V2. The paired 64T pivot sprockets and fixed feeder bearings
 * share source Y=.19163045,Z=.28691241. The previous hinge was a flywheel axle.
 * Source +Y is the feeder end; flywheel exit is -Y. Normalize its turret by pi
 * so +X is the scoring direction. Preserve the unchanged exported pose when paused.
 * Source wheel pairs put the outlet center at Z=.325; pitch datum is nearly flat.
 *
 * AMP: the turret faces the wall, the shooter pitches to 47 deg and the amp bar swings 140 deg over the top of the
 * flywheels, so the NOTE is lobbed out of the nose under the bar. Sources: public 2024 robot code (OperatorDashboard
 * getAmpPitch default 47.0, PivotSubsystem AMP_BAR_AMP_PITCH 140.0) and the reveal video (xP2E3VtpTvo, 5.6-9.6 s: bar out
 * ahead of the nose while driving to the wall, robot against the wall, turret turns away after). The bar is two black
 * rods between clear plates that hinge on the upper flywheel shaft (CAD section; pit video AefyOa_38F8, 176-216 s shows
 * it folded back over the feeder). The export merged it with the shooter; it is split out here.
 * NOTE rides in the feeder and shooter, its rear edge showing between the feeder rollers (AefyOa_38F8, 178 s).
 * Bar speed is [EST].
 * The black deck plate behind the turret lists the sponsors in white, read from the intake end (TBA NHVqg3F; names that are
 * legible there).
 */
const AMP_PITCH=47*Math.PI/180,AMP_BAR=140*Math.PI/180;
export function buildTyphoonCad(root: THREE.Group,k: ModelKit,animated:()=>boolean): RobotModel {
  sign(face(root.getObjectByName('frame')!,[-.2885,.1912,0],[0,0,1],[1,0,0]),.5,.225,{x:0,y:0,z:0},[
    {t:'2024 Emerald & Legacy Sponsors',x:0,y:.092,h:.017,w:.42},{t:'BOEING',x:-.15,y:.048,h:.026,style:'italic 800'},{t:'HAAS',x:.0,y:.048,h:.026,style:'italic 900'},{t:'onshape',x:.15,y:.048,h:.023},
    {shape:'box',x:-.205,y:.0,h:.02,w:.02},{t:'Microsoft',x:-.135,y:.0,h:.023},{t:'GENE HAAS',x:.02,y:.006,h:.017},{t:'FOUNDATION',x:.02,y:-.012,h:.011},{t:'ptc',x:.155,y:.0,h:.028,style:'800'},
    {shape:'bar',x:0,y:-.032,h:.0016,w:.44}]);
  const pieces=splitPieces(root,'shooter',b=>b.max.y>.45?b.max.z-b.min.z<.05?'amp-plates':'amp-rods':undefined);
  // The climber export also holds the winch's two standing plates and their bolts, which stay on the frame.
  splitPieces(root,'climber',(b,c)=>b.max.y<.15&&c.x>-.1?'winch':undefined);
  const plates=pieces['amp-plates'];
  plates?.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh)m.material=new THREE.MeshStandardMaterial({color:0xdde8f0,roughness:.15,transparent:true,opacity:.3,depthWrite:false});});
  const turret=cadJoint(root,['turret','feeder','shooter'],[.1397,.1524,0],'cad-turret-pivot',root,Math.PI);
  const shooter=cadJoint(root,['shooter'],[.19163045,.28691241,0],'cad-shooter-pivot',turret,Math.PI);
  shooter.rotation.y=0;
  const bar=cadJoint(root,['shooter-amp-plates','shooter-amp-rods'],[-.108,.375,0],'cad-amp-bar-pivot',shooter,Math.PI);
  const intake=cadAnchor(root,root,[-.425,.065,0],'cad-intake-mouth');
  const held=cadAnchor(root,shooter,[.04,.325,0],'cad-held-note',0,Math.PI);
  const shot=cadAnchor(root,shooter,[-.17,.325,0],'cad-shot-mouth');
  const exit=cadAnchor(root,shooter,[-.21,.325,0],'cad-amp-exit',0,Math.PI);
  const climb=cadJoint(root,['climber'],[-.364,.204,0],'cad-climber-pivot');
  let pitch=0,yaw=Math.PI,climbAngle=0,barAngle=0;
  const turn=armJoint('typhoon-2910');
  return {replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.32,0.003), // [CAD] clear width between the throat's plates
    lightAt:[0,.189,.25],
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.2,.12,0)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    amp:{exit,turret:true},
    update(s){
      if(!animated()){pitch=0;yaw=Math.PI;climbAngle=0;barAngle=0;}else{
        const target=(s.amp??s.passing)?AMP_PITCH:s.aiming||s.firing>0?THREE.MathUtils.clamp(s.hood,.14,1.25):0;
        pitch=turn(pitch,target,s.dt);
        barAngle=scoringActuator(barAngle,(s.amp??s.passing)?AMP_BAR:0,7,s.dt);
        yaw=k.turret.rotation.y; // already slewed at the turret's own speed (Robot.turretAxis)
        climbAngle=actuator(climbAngle,s.climb*1.8,3,s.dt);
      }
      shooter.rotation.z=pitch;bar.rotation.z=0-barAngle;turret.rotation.y=yaw;climb.rotation.z=climbAngle;
    }};
}
