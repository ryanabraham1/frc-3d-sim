import { scoringActuator } from './scoringReadiness';
import * as THREE from 'three';
import type { ModelKit, RobotModel } from './models';
import { cadAnchor, cadJoint, cadLane, cadPoint } from './crescendoCadJoints';

/** Official Presto AdvantageScope CAD plus the supplied intake. Arm goals and
 * 400 mm climber travel come from RobotCode2024Public. Backpack stroke is fitted.
 * AMP (published Rollers AMP_SCORE, Arm AMP 110 deg, ampAlignedPose; match video KcNz8U_LYPw 85.5-86.7 s): the robot backs up to the
 * AMP and stops short of the wall, the arm leans past vertical over the intake end, the indexer runs backwards and shuffles the NOTE
 * round the feeder rollers into the "backpack" conveyor on top, which throws it up out of its end into the opening. The route between
 * the rollers comes from the CAD section; the stopping distance (0.3 m) is measured on the video [EST].
 */
export function buildPrestoCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const arm = cadJoint(root,['arm','feeder','shooter','backpack','backpack-slide','climber'],[-.238,.29845,0],'cad-shooter-pivot');
  const climber = root.getObjectByName('climber')!;
  const slide = root.getObjectByName('backpack-slide')!;
  const climbRest = climber.position.clone(), slideRest = slide.position.clone();
  const intake = cadAnchor(root,root,[-.413,.063,0],'cad-intake-mouth');
  const held = cadAnchor(root,arm,[-.008,.29845,0],'cad-held-note');
  const shot = cadAnchor(root,arm,[.407,.29845,0],'cad-shot-mouth');
  const back = cadAnchor(root,arm,[-.17,.298,0],'cad-shuffle-back'), gate = cadAnchor(root,arm,[-.053,.357,0],'cad-shuffle-gate');
  const channel = cadAnchor(root,arm,[.082,.402,0],'cad-backpack-channel'), exit = cadAnchor(root,slide,[.459,.576,0],'cad-amp-exit',THREE.MathUtils.degToRad(24));
  let angle = 0, extension = 0, backpack = 0;
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,lightAt:[-.2,.3,.27],
    amp:{exit,yaw:Math.PI,trapYaw:Math.PI,standoff:.3,feedSeconds:.45,path:()=>[cadPoint(k,back),cadPoint(k,gate),cadPoint(k,channel)]},
    flow:{intake:()=>[...cadLane([[-.425,.096],[-.245,.175],[-.199,.211],[-.099,.264]]),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      const active = animated(), amp = s.amp ?? s.passing;
      // Align raises arm/hooks; hanging retracts the carriage along the arm.
      const climbing = s.climb > 0;
      const target = !active ? 0 : climbing ? THREE.MathUtils.degToRad(s.climb > .5 ? 105 : 88)
        : amp ? THREE.MathUtils.degToRad(110) : s.aiming || s.firing > 0 ? THREE.MathUtils.clamp(s.hood,THREE.MathUtils.degToRad(5.8),THREE.MathUtils.degToRad(110)) : THREE.MathUtils.degToRad(5.8);
      angle = active ? scoringActuator(angle,target,Math.PI*2,s.dt) : 0;
      extension = active ? scoringActuator(extension,s.climb > .5 ? .4 : 0,.65,s.dt) : 0;
      backpack = active ? scoringActuator(backpack,climbing && s.climb <= .5 && (s.aiming || s.firing > 0) ? .18 : 0,.45,s.dt) : 0;
      arm.rotation.z = angle;
      // The carriage runs in the arm's X direction, not world vertical.
      climber.position.copy(climbRest); climber.position.x += extension;
      slide.position.copy(slideRest); slide.position.x += Math.cos(Math.PI/9)*backpack; slide.position.y += Math.sin(Math.PI/9)*backpack;
    },
  };
}
