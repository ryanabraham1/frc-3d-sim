import { armJoint } from './scoringReadiness';
import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import { mat, type ModelKit, type RobotModel } from './models';
import { hose } from './crescendoCadDress';
import { ledStrip } from './signs';
import { cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** Snoopy: complete turret-mounted A-frame and shooter-mounted chain hooks.
 * AMP (team6036/FRC-2024-Public): `Turret.snapToAmp` points the turret at field -90 deg, i.e. AWAY from the AMP, and the arm goes
 * over the top to `ArmConstants.amp` = .34 rotations (122 deg) with `ampDirect` ("bounce into") at 12 rps, so the NOTE leaves up and
 * back over the pivot into the pocket. The .27 pose is the unused lob. Drives up with its bumper on the wall (y = 7.85 m).
 * The turret here squares to the AMP itself instead of to the nearest quarter turn of the chassis. [EST]
 * NOTE: intake (front) -> four 1.75 in index tubes in the arm, where it rides until shot (binder p.5, 8). Fixed intake, nothing stows.
 * Public code expresses climb=.31, pull-in=.001 in rotations.
 * Grey corrugated hose from the turret deck up round the pivot to the shooter, red LED strip on the turret's front (TBA WHYkrUl).
 * Wheel tread colour differs between events (green there, black in CEJYTMM and the CAD): left black.
 * Source yaw is 145 degrees; pitch and NOTE outlet are measured along the paired flywheel bank centers.
 */
export function buildSnoopyCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const sourceYaw = THREE.MathUtils.degToRad(145);
  // The exported shooter is pitched about 31 degrees; level it for collection.
  const sourcePitch = .547;
  const turret = cadJoint(root,['turret','pivot-frame','shooter'],[0,.15,0],'cad-turret-pivot',root,sourceYaw);
  const shooter = cadJoint(root,['shooter'],[.125005,.479425,.087175],'cad-shooter-pivot',turret,sourceYaw);
  // Drawn with the shooter facing +x, as in the photo. The hose's two lengths meet on the pivot axis, so it never tears.
  const grey = mat(0x9c9ea1,{ metal: 0, rough: .75 }), dress = [new THREE.Group(),new THREE.Group()];
  for (const g of dress) { g.rotation.y = sourceYaw; root.add(g); }
  hose(dress[0],[[.088,.25,.264],[.04,.285,.286],[-.05,.335,.29],[-.14,.37,.292],[-.19,.42,.292],[-.187,.468,.292],[-.152,.4795,.29]],.0135,grey);
  hose(dress[1],[[-.152,.4795,.29],[-.2,.51,.292],[-.208,.565,.288],[-.155,.6,.28],[-.09,.58,.262],[-.03,.525,.236],[.03,.5,.205]],.0135,grey);
  ledStrip(dress[0],[[.104,.217,-.2],[.104,.217,.2]],0xff2a1e,{ pitch: .012, tape: 0x141416 });
  root.updateMatrixWorld(true); turret.attach(dress[0]); shooter.attach(dress[1]);
  // The transverse shaft is parallel to the normalized turret's Z axis.
  shooter.rotation.y = 0;
  const intake = cadAnchor(root,root,[.445,.065,0],'cad-intake-mouth');
  const held = cadAnchor(root,shooter,[-.082,.528,-.057],'cad-held-note',sourcePitch,sourceYaw);
  const shot = cadAnchor(root,shooter,[-.1623,.5873,-.1133],'cad-shot-mouth',sourcePitch,sourceYaw);
  let pitch = 0, yaw = sourceYaw;
  const turn = armJoint('snoopy-6036'), slew = armJoint('snoopy-6036', 'turret');
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.338), // [CAD] clear width between the throat's plates
    amp:{exit:shot,turret:true,yaw:Math.PI,trapYaw:Math.PI},lightAt:[0,.25,.3],
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.15,.16,0),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      const active = animated(), amp = s.amp ?? s.passing;
      const goal = s.climb > .5 ? .31*Math.PI*2 : s.climb > 0 ? ((s.aiming || s.firing > 0) ? .14 : .001)*Math.PI*2
        : amp ? .34*Math.PI*2 : s.aiming || s.firing > 0 ? s.hood : 0;
      pitch = active ? (k.turret.userData.simulatedShooter && !amp && s.climb === 0
        ? k.turret.userData.shooterPitch-sourcePitch
        : turn(pitch,goal-sourcePitch,s.dt)) : 0;
      const yawGoal = s.climb > 0 ? Math.PI : k.turret.userData.simulatedShooter || s.aiming || s.firing > 0 ? k.turret.rotation.y : 0;
      const yawError = Math.atan2(Math.sin(yawGoal-yaw),Math.cos(yawGoal-yaw));
      yaw = active ? (k.turret.userData.simulatedShooter && s.climb === 0 ? yawGoal : slew(yaw,yaw+yawError,s.dt)) : sourceYaw;
      yaw = Math.atan2(Math.sin(yaw),Math.cos(yaw));
      shooter.rotation.z = pitch; turret.rotation.y = yaw;
    },
  };
}
