import { armJoint, liftJoint } from './scoringReadiness';
import * as THREE from 'three';
import { dress2910 } from './dressing/spectre2910';
import { approach, placeParked, type ModelKit, type RobotModel } from './models';

// 2910 Spectre: supplied 2025 CAD, TBA pit/match photos, team reveal and
// FRCTeam2910/2025CompetitionRobot-Public ArmPoseConstants. Low silver/black
// chassis, brass forward ballast, A-frame dead axle, two cascade stages, real
// powered wrist, shared coral/algae claw, sliding cage intake on fixed stage.
//
// Claw (interview, youtu.be/tRGdwm2JD9c 6:32-7:20 and 6:48-7:48; TBA photo eY8SSKf; FRCTeam2910/2025CompetitionRobot-Public
// ArmPoseConstants): two pairs of vertical wheels (blue, green) and one roller swallow a CORAL end first, so for L2-L4 the
// tube runs THROUGH the claw, square to the wheel shafts, and leaves by the far side; for L1 it lies across the wheels
// ("hot dog style"). A second roller on the long lever takes ALGAE, which sits on the two rollers and hangs over the arm
// side. One claw, so one piece at a time (the driver's buttons depend on which one it is).
// The code's claw angle (shoulder + wrist) is the way the open side faces. With this CAD's measured joints every pose of
// that file then lands on its target: carpet CORAL center .068 m up, L2/L3 branch .80/1.20 m, L4 down onto its tip,
// ALGAE .17 m on the carpet, .95/1.35 m on the REEF, 2.4 m at the NET.
// Source -Y becomes forward, Z becomes up. Joints measured in meters; motion
// solves simulator targets, with the team's 110° -> -5° climb shoulder poses.
const shaft = new THREE.Vector3(-.26035,.32385,0);
const joint = new THREE.Vector3(.47110156,1.79530156,0);
const sourcePitch = 68*Math.PI/180;
const rail = new THREE.Vector3(Math.cos(sourcePitch),Math.sin(sourcePitch),0);
const normal = new THREE.Vector3(-rail.y,rail.x,0);
const sourceReach = joint.clone().sub(shaft).dot(rail);
const crossOffset = joint.clone().sub(shaft).dot(normal);
const sourceExtension = 1.0287; // 40.5 in; CAD shows the fully extended nested stages.
const baseReach = sourceReach-sourceExtension;
const sourceToolPitch = 23*Math.PI/180; // measured roller-row centers in export.
const rotationAxis = new THREE.Vector3(0,0,1);
/** Claw pitch (its wheel shafts) for the code's absolute claw angle: shoulder + wrist, the way the open side faces. */
const claw = (deg:number) => (deg-90)*Math.PI/180;
const deg = (a:number) => a*Math.PI/180;
const L_AXIS = new THREE.Vector3(-Math.sin(sourceToolPitch),Math.cos(sourceToolPitch),0), FLAT = new THREE.Vector3(0,0,1);

export function buildSpectreCad(root:THREE.Group,_k:ModelKit,animated:()=>boolean):RobotModel {
  dress2910(root);
  function mount(name:string,at:THREE.Vector3){
    const part=root.getObjectByName(name)!;const g=new THREE.Group();g.name=`cad-${name}-pivot`;g.position.copy(at);root.add(g);
    root.updateMatrixWorld(true);g.attach(part);return g;
  }
  function anchor(parent:THREE.Object3D,at:THREE.Vector3){const a=new THREE.Object3D();a.position.copy(at);root.add(a);root.updateMatrixWorld(true);parent.attach(a);return a;}
  const arm=mount('arm',shaft),mid=mount('elevator-stage',shaft),inner=mount('carriage',shaft),head=mount('effector',joint);
  const climber=mount('climber',shaft);
  root.updateMatrixWorld(true);arm.attach(mid);mid.attach(inner);inner.attach(head);arm.attach(climber);
  const midBind=mid.position.clone(),innerBind=inner.position.clone(),climbBind=climber.position.clone();
  // CORAL through the wheels (its side on the coral roller), or lying across them for L1; ALGAE on the two rollers.
  const held=anchor(head,new THREE.Vector3(.517,2.017,0)),across=anchor(head,new THREE.Vector3(.492,2.07,0));
  const algae=anchor(head,new THREE.Vector3(.285,2.209,0));
  const cage=anchor(climber,new THREE.Vector3(-.29,.514,0));
  const through=held.position.clone(),flatSeat=across.position.clone(),axis=L_AXIS.clone();across.removeFromParent();
  const coralAxis:[number,number,number]=[axis.x,axis.y,0];
  let pitch=0,extension=0,toolPitch=claw(125),slide=0,flat=0,taking=0,inside=0;
  const pitchJoint = armJoint('spectre-2910'), extensionJoint = liftJoint('spectre-2910', 'extension'), toolPitchJoint = armJoint('spectre-2910', 'wrist'), slideJoint = liftJoint();
  return {
    replaces:['chassis','mast','hopper','intakeRollers','climber','funnel'],
    heldAnchor:held,coralAxis,handoffStyle:'direct',algaeAnchor:algae,algaeGripScale:[.96,.9,1],
    intakeAnchor:held,climbAnchor:cage,lightAt:[-.26,.32,.12],
    flow:{handoff:()=>[]},
    update(s){
      if(!animated())return;
      const p=s.place??{height:.45,forward:.3,level:1};
      const climbing=s.climb>.01,parked=placeParked(p),empty=s.intaking&&parked&&!p.carry&&!p.coral;
      // It keeps the collecting pose until the tube is through the wheels, then lifts.
      taking=empty&&!p.handoff?.3:p.coral&&parked?Math.max(0,taking-s.dt):0;
      const collecting=!!p.handoff||empty||taking>0;
      // An L1 CORAL is turned across the wheels once it is aboard.
      const goal=p.level===1&&!!p.coral&&!p.algaeMode&&!collecting?1:0;
      flat=s.dt>0?flat+THREE.MathUtils.clamp(goal-flat,-s.dt/.3,s.dt/.3):goal;
      axis.copy(L_AXIS).lerp(FLAT,flat).normalize();coralAxis[0]=axis.x;coralAxis[1]=axis.y;coralAxis[2]=axis.z;
      // The front of the tube is in the wheels while the claw is down at the bumper; they draw the rest in as it lifts.
      inside=approach(inside,collecting&&!p.station?0:toolPitch<-.6&&!flat?0:1,8,s.dt);
      held.position.lerpVectors(through,flatSeat,flat).addScaledVector(L_AXIS,.12*(1-inside)*(1-flat));
      // Shoulder, extension and claw of the team's ArmPoseConstants; the scoring poses keep their claw angle and solve
      // the arm for the exact target.
      let nextPitch=0,nextExtension=0,nextTool=claw(125),nextSlide=0;
      const back=p.side===2;
      if(climbing){
        const pull=THREE.MathUtils.clamp((1-s.climb)/.75,0,1);
        nextPitch=deg(THREE.MathUtils.lerp(110,-5,pull));nextTool=claw(THREE.MathUtils.lerp(35,10,pull));
        nextSlide=.1905*(1-pull);nextExtension=.08255*pull;
      }else if(p.reach==='floor'){nextPitch=deg(32);nextExtension=.045;nextTool=claw(-53); // the code's pose, out by a bumper's give [EST]
      }else if(p.carry||p.algae&&!p.reach&&!p.coral&&s.fill>0&&p.height<1.4){ // carrying, and until the NET lift passes this height
        nextPitch=deg(90);nextTool=claw(70);
      }else if(collecting){
        if(p.station){nextPitch=deg(69);nextExtension=.142;nextTool=claw(38);}
        else nextTool=claw(-2);
      }else if(parked){
        if(p.coral){nextPitch=deg(70.5);nextTool=s.dt>0&&toolPitch<0&&pitch<.75?toolPitch:claw(150.5);} // up before it turns the tube over the arm
      }else{
        const at=p.reach==='proc'?25:p.algae?(p.height>1.7?70:back?(p.height>1.1?217:205):-6):back?(p.level===4?246:p.level===3?215:229):[0,37,156,151,110.5][p.level]??151;
        nextTool=claw(at);
        const targetX=(back?-1:1)*p.forward,offset=(p.algae||p.reach==='proc'?algae.position:held.position).clone().applyAxisAngle(rotationAxis,nextTool-sourceToolPitch);
        const dx=targetX-offset.x-shaft.x,dy=p.height-offset.y-shaft.y;
        const reach=Math.sqrt(Math.max(baseReach*baseReach,dx*dx+dy*dy-crossOffset*crossOffset));
        nextPitch=Math.atan2(dy,dx)-Math.atan2(crossOffset,reach);
        nextExtension=THREE.MathUtils.clamp(reach-baseReach,0,1.05);
      }
      // ArmSubsystem.java: the arm stays in until the shoulder is within 40° of its pose, and from L4 the shoulder leans
      // back in over the robot before the arm retracts.
      if(!climbing&&s.dt>0){
        if(extension>=.889&&extension-nextExtension>.127){
          if(pitch>=deg(93)){nextPitch=deg(91);nextExtension=extension;}
          else if(pitch<=deg(73)){nextPitch=deg(75);nextExtension=extension;}
        }else if(Math.abs(nextPitch-pitch)>deg(40))nextExtension=0;
      }
      pitch = pitchJoint(pitch,nextPitch, s.dt);extension = extensionJoint(extension,nextExtension, s.dt);
      toolPitch = toolPitchJoint(toolPitch,nextTool, s.dt);slide = slideJoint(slide,nextSlide, s.dt);
      arm.rotation.z=pitch-sourcePitch;
      const shift=(extension-sourceExtension)/2;
      mid.position.copy(midBind).addScaledVector(rail,shift);
      inner.position.copy(innerBind).addScaledVector(rail,shift);
      head.rotation.z=toolPitch-sourceToolPitch-arm.rotation.z;
      climber.position.copy(climbBind).addScaledVector(rail,slide);
    },
  };
}
