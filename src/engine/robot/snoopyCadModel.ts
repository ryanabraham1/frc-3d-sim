import { scoringActuator } from './scoringReadiness';
import * as THREE from 'three';
import type { ModelKit, RobotModel } from './models';
import { cadAnchor, cadJoint, cadLane, cadPoint } from './crescendoCadJoints';

/** Snoopy: complete turret-mounted A-frame and shooter-mounted chain hooks.
 * AMP (team6036/FRC-2024-Public): `Turret.snapToAmp` points the turret at field -90 deg, i.e. AWAY from the AMP, and the arm goes
 * over the top to `ArmConstants.amp` = .34 rotations (122 deg) with `ampDirect` ("bounce into") at 12 rps, so the NOTE leaves up and
 * back over the pivot into the pocket. The .27 pose is the unused lob. Drives up with its bumper on the wall (y = 7.85 m).
 * The turret here squares to the AMP itself instead of to the nearest quarter turn of the chassis. [EST]
 * NOTE: intake (front) -> four 1.75 in index tubes in the arm, where it rides until shot (binder p.5, 8). Fixed intake, nothing stows.
 * Public code expresses climb=.31, pull-in=.001 in rotations.
 * Source yaw is 145 degrees; pitch and NOTE outlet are measured along the paired flywheel bank centers.
 */
export function buildSnoopyCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const sourceYaw = THREE.MathUtils.degToRad(145);
  // The exported shooter is pitched about 31 degrees; level it for collection.
  const sourcePitch = .547;
  const turret = cadJoint(root,['turret','pivot-frame','shooter'],[0,.15,0],'cad-turret-pivot',root,sourceYaw);
  const shooter = cadJoint(root,['shooter'],[.125005,.479425,.087175],'cad-shooter-pivot',turret,sourceYaw);
  // The transverse shaft is parallel to the normalized turret's Z axis.
  shooter.rotation.y = 0;
  const intake = cadAnchor(root,root,[.445,.065,0],'cad-intake-mouth');
  const held = cadAnchor(root,shooter,[-.082,.528,-.057],'cad-held-note',sourcePitch,sourceYaw);
  const shot = cadAnchor(root,shooter,[-.1623,.5873,-.1133],'cad-shot-mouth',sourcePitch,sourceYaw);
  let pitch = 0, yaw = sourceYaw;
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,amp:{exit:shot,turret:true,yaw:Math.PI,trapYaw:Math.PI},lightAt:[0,.25,.3],
    // Over the bumper: the NOTE is lifted outside it before it comes in.
    flow:{intake:()=>[new THREE.Vector3((k.config.frameLength/2+0.12),0.23,0),cadPoint(k,intake).add(new THREE.Vector3(.077,.081,0)),...cadLane([[.431,.212],[.232,.237],[.038,.349],[.025,.474]]),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      const active = animated(), amp = s.amp ?? s.passing;
      const goal = s.climb > .5 ? .31*Math.PI*2 : s.climb > 0 ? ((s.aiming || s.firing > 0) ? .14 : .001)*Math.PI*2
        : amp ? .34*Math.PI*2 : s.aiming || s.firing > 0 ? s.hood : 0;
      pitch = active ? (k.turret.userData.simulatedShooter && !amp && s.climb === 0
        ? k.turret.userData.shooterPitch-sourcePitch
        : scoringActuator(pitch,goal-sourcePitch,5,s.dt)) : 0;
      const yawGoal = s.climb > 0 ? Math.PI : k.turret.userData.simulatedShooter || s.aiming || s.firing > 0 ? k.turret.rotation.y : 0;
      const yawError = Math.atan2(Math.sin(yawGoal-yaw),Math.cos(yawGoal-yaw));
      yaw = active ? (k.turret.userData.simulatedShooter && s.climb === 0 ? yawGoal : scoringActuator(yaw,yaw+yawError,8,s.dt)) : sourceYaw;
      yaw = Math.atan2(Math.sin(yaw),Math.cos(yaw));
      shooter.rotation.z = pitch; turret.rotation.y = yaw;
    },
  };
}
