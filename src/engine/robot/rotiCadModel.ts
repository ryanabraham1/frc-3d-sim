import { armJoint, liftJoint } from './scoringReadiness';
import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import type { ModelKit, RobotModel } from './models';
import { ledStrip } from './signs';
import { cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** Roti: continuous two-stage elevator and pitching pod. Published BETA goals:
 * idle/intake 15 mm, AMP 430.4 mm / -24 degree outlet, preclimb 620 mm,
 * pulled in 0 mm, TRAP 580 mm. Exported carriage is 310.72 mm above zero.
 * AMP (reveal b_z8SFSKbFU 23.4-24.4 s, published AMP state): the robot faces the wall with the elevator next to it, the pod goes up
 * and noses down ~24 deg, and slow flywheels (950 rpm) send the NOTE down past the elevator into the opening. Until then it hangs out
 * of the pod's tail, its leading edge just short of the flywheels. TRAP is spat out of the tail instead.
 * Purple LED strips up the backs of the two lower braces and along the deck (TBA fPIFRn8; exact lengths [EST]).
 * The pod is exported nosed down 37.7 deg (slope of its roller pairs in the CAD section).
 */
const POD = THREE.MathUtils.degToRad(-37.7);

export function buildRotiCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const stage = root.getObjectByName('elevator-stage')!, carriage = root.getObjectByName('carriage')!;
  root.updateMatrixWorld(true); stage.attach(carriage);
  for (const z of [-.12,.12]) ledStrip(root.getObjectByName('frame')!,[[-.3,.1045,z],[-.02,.1045,z]],0x8b3dff,{ pitch: .012, tape: 0x141416 });
  for (const s of [-1,1]) ledStrip(root.getObjectByName('frame')!,[[.283,.125,s*.124],[.237,.288,s*.243]],0x8b3dff,{ pitch: .012, tape: 0x141416 });
  const shooter = cadJoint(root,['shooter'],[.0889,.705518,0],'cad-shooter-pivot',carriage);
  const intake = cadAnchor(root,root,[-.455,.10,0],'cad-intake-mouth');
  const held = cadAnchor(root,shooter,[-.082,.998,0],'cad-held-note',POD);
  const shot = cadAnchor(root,shooter,[.165,.81,0],'cad-shot-mouth',POD);
  const reverseFeed = cadAnchor(root,shooter,[-.32,1.18,0],'cad-reverse-feed-mouth');
  const stageY=stage.position.y,carriageY=carriage.position.y;
  let lift=0,pitch=0,reverse=false;
  const turn=armJoint('roti-5940'),rise=liftJoint('roti-5940');
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.318), // [CAD] clear width between the throat's plates
    lightAt:[0,.35,.3],
    amp:{exit:shot,trapYaw:Math.PI,feedSeconds:.25},
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.15,.16,0),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,reverse?reverseFeed:shot)]},
    update(s) {
      const active=animated(),amp=s.amp??s.passing;
      reverse=s.climb>0;
      // Steep SPEAKER shots go with the elevator part way up (published 0.125 m short / 0.22 m fender) so the tail clears the frame.
      const steep=!amp&&(s.aiming||s.firing>0)?THREE.MathUtils.clamp((s.hood-.5)/.44,0,1)*.205:0;
      const liftTarget=s.climb>.5?.62:s.climb>0?(s.aiming||s.firing>0?.58:0):amp?.4304:.015+steep;
      const pitchTarget=s.climb>.5?THREE.MathUtils.degToRad(40):s.climb>0?(s.aiming||s.firing>0?0:THREE.MathUtils.degToRad(-29))
        :amp?THREE.MathUtils.degToRad(-24):s.aiming||s.firing>0?THREE.MathUtils.clamp(s.hood,.14,1.25):THREE.MathUtils.degToRad(27);
      lift=active?rise(lift,liftTarget,s.dt):0;
      pitch=active?turn(pitch,pitchTarget-POD,s.dt):0;
      stage.position.y=stageY+lift/2;
      carriage.position.y=carriageY+lift/2-(active?.31072:0);
      shooter.rotation.z=pitch;
    },
  };
}
