import { deployJoint, hoodJoint, liftJoint } from './scoringReadiness';
import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import { box, mat, type ModelKit, type RobotModel } from './models';
import { near, poly, repaint, wide } from './crescendoCadDress';
import { hardware } from '../../seasons/2026-rebuilt/photoParts';
import { actuator, cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** 1678 Citrus Circuits "Nik" (2024 CAD assembly "Epsilon", the practice/second robot).
 *
 * Checklist (CLAUDE.md "verify before you build"):
 * - Archetype: pivoting shooter (whole E-1000 pivots on a revolute to the AMP tower base) + tilted single-stage
 *   AMP/TRAP elevator over the intake end + gas-spring climber arms pulled down by a rope winch.
 *   Source: Onshape mates (Revolute 1 E-1000 <-> P-0913, Slider 1 in E-0900 AMP, Revolute 3/13 + gas spring
 *   sliders in E-1100 Climber) and 1678's public C2024-Public code (Hood, Elevator, IntakeDeploy, Climber).
 * - Intake end: back (-X). Over-the-bumper deploying intake, hinge at the E-0800 Revolute 1; code deploy 15 deg
 *   (Epsilon), stow = home 128.1 deg [code Constants], CAD exported deployed. TBA match photos show the green
 *   intake wheels on the end under the tilted AMP tower.
 * - Scoring end: front (+X) for the SPEAKER; the AMP/TRAP rollers ride the elevator over the back.
 * - Colours: bare/silver aluminium structure, black polycarbonate/plates, green intake compliant wheels, orange
 *   shooter wheels (TBA 2024 photos, refs/1678-2024). The CAD's colours are mostly appearance-correct.
 * - Capacity 1 NOTE (game rule). Hood 15..62 deg at 200 deg/s, elevator 0..0.46 m (amp 0.303, trap 0.42) at
 *   1 m/s [code Constants].
 * - AMP (C2024-Public Superstructure.holdToAmpTransition): the elevator sits retracted, the feeder runs AMP_FEED (backwards) and
 *   lifts the NOTE off the serializer straight up between the AMP rollers and their clear back sheet until the AMP beam break
 *   sees it; only then does the elevator go to 0.303 m and the rollers push it out over the intake end, under the outer
 *   roller. Shooter stays down. The TRAP uses the same rollers. Roller centres from the CAD section; exit 37 deg down [EST].
 * - Intake deploys only while collecting and tucks away after the feeder beam break [code intakeToHoldTransition]. Climber arms rest along the
 *   sides, sloping from the tower down to the front corners with yellow hook plates just over the bumper (faaZMRT; angle [EST]
 *   from that one photo). The AMP elevator export extension (0.42 m) is [EST]
 *   from rail/sprocket clearances in the CAD.
 * - Paint from faaZMRT: green compliant wheels at the tower's foot, black intake and AMP rollers, clear AMP back sheet, orange
 *   flywheels, camera on the tower. The CAD's bare-wood bumper backing is painted black.
 */
const AMP_AXIS = new THREE.Vector3(-.342,.94,0).normalize();
const ARM_PIVOT = new THREE.Vector2(-.0687,.4461);
const STRUT_BASE = new THREE.Vector2(-.0377,.1507);
const STRUT_TOP = new THREE.Vector2(-.0229,.4747);
const EXPORT_LIFT = .42, ARM_STOW = -1.48;

export function buildNikCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const black = mat(0x191a1c,{ metal: 0, rough: .8 }), yellow = mat(0xf0c414,{ metal: 0, rough: .5 });
  repaint(root,'frame',(b,c) => b.max.y < .18 && b.max.x-b.min.x > .3 && wide(b,.7) ? 'wood' : near(c,-.2945,.2625,.02) && !wide(b,.3) ? 'wheels' : undefined,
    { wood: mat(0x1b1c1e,{ metal: 0, rough: .8 }), wheels: mat(0x35b52c,{ metal: 0, rough: .6 }) });
  repaint(root,'intake',(b) => wide(b,.55) && b.max.y-b.min.y > .022 ? 'rollers' : undefined,{ rollers: black });
  repaint(root,'shooter',(b,c) => [[.1915,.36],[.3055,.39],[.341,.2575],[.228,.2245]].some(p => near(c,p[0],p[1],.01)) && b.max.x-b.min.x > .09 && b.max.x-b.min.x < .115 && b.max.z-b.min.z > .03 ? 'wheels' : undefined,{ wheels: mat(0xe8641b,{ metal: 0, rough: .65 }) });
  repaint(root,'amp',(b,c) => b.max.y-b.min.y > .3 && wide(b,.3) && !wide(b,.4) ? 'sheet' : wide(b,.36) && b.max.y-b.min.y < .06 && b.max.x-b.min.x > .03 && c.y > .7 ? 'rollers' : undefined,{ sheet: poly(0xc9d4da,.2), rollers: black });
  // Yellow hook plates at the ends of the climber arms, drawn along the arm in the exported pose.
  const climber = root.getObjectByName('climber')!, along = Math.atan2(.408,.26);
  for (const s of [-1,1]) {
    const hook = new THREE.Shape([[.335,.018],[.47,.018],[.49,.004],[.49,-.05],[.472,-.058],[.462,-.03],[.44,-.016],[.335,-.018]].map(([x,y]) => new THREE.Vector2(x,y)));
    const g = new THREE.ExtrudeGeometry(hook,{ depth: .005, bevelEnabled: false }); g.translate(0,0,-.0025);
    const m = new THREE.Mesh(g,yellow); m.name = 'climber-hook-plate'; m.position.set(ARM_PIVOT.x,ARM_PIVOT.y,s*.3185); m.rotation.z = along; m.castShadow = true; root.add(m); root.updateMatrixWorld(true); climber.attach(m);
  }
  hardware().camera(root,-.098,.632,.15); box(root,.03,.02,.03,black,-.118,.632,.15);
  const shooter = cadJoint(root,['shooter'],[.0248,.189,0],'cad-shooter-pivot');
  const intakeJoint = cadJoint(root,['intake'],[-.2969,.16,0],'cad-intake-pivot');
  const arms = cadJoint(root,['climber'],[ARM_PIVOT.x,ARM_PIVOT.y,0],'cad-climber-pivot');
  const strut = cadJoint(root,['climber-strut','climber-rod'],[STRUT_BASE.x,STRUT_BASE.y,0],'cad-climber-strut');
  const rod = root.getObjectByName('climber-rod');
  const rodRest = rod?.position.clone() ?? new THREE.Vector3();
  const amp = root.getObjectByName('amp')!;
  const ampRest = amp.position.clone();
  const intake = cadAnchor(root,intakeJoint,[-.6,.095,0],'cad-intake-mouth');
  const held = cadAnchor(root,shooter,[.04,.239,0],'cad-held-note',THREE.MathUtils.degToRad(15));
  const shot = cadAnchor(root,shooter,[.4,.335,0],'cad-shot-mouth',THREE.MathUtils.degToRad(15));
  cadAnchor(root,arms,[.17,.83,0],'cad-climb-hook');
  const ampHold = cadAnchor(root,amp,[-.302,.9,0],'cad-amp-hold',Math.PI-1.22), ampExit = cadAnchor(root,amp,[-.444,1.012,0],'cad-amp-exit',Math.PI+.65);
  const restStrut = STRUT_TOP.clone().sub(STRUT_BASE);
  const strutRestAngle = Math.atan2(restStrut.y,restStrut.x), strutRestLength = restStrut.length();
  let pitch = 0, down = 1, lift = 0, arm = 0;
  const tilt = hoodJoint('nik-1678'), drop = deployJoint('nik-1678', 7), rise = liftJoint('nik-1678');
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.318,0.01), // [CAD] clear width between the throat's plates
    
    amp:{exit:ampExit,yaw:Math.PI,hold:ampHold,trap:true,path:()=>[new THREE.Vector3(-.09,.215,0),new THREE.Vector3(-.112,.3,0),new THREE.Vector3(-.125,.4,0)]},lightAt:[-.1,.35,.25],
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.3,.17,0),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      const active = animated(), amping = s.amp ?? false, climbing = s.climb > 0;
      const aim = s.aiming || s.firing > 0;
      // Passing keeps the speaker hood law; only the AMP request raises the elevator.
      const hood = (aim || s.passing) && !amping ? THREE.MathUtils.clamp(s.hood,THREE.MathUtils.degToRad(15),THREE.MathUtils.degToRad(62)) : THREE.MathUtils.degToRad(15);
      pitch = active ? tilt(pitch,hood-THREE.MathUtils.degToRad(15),s.dt) : 0;
      // Intake: stowed at 128.1 deg (home), deployed at 15 deg = the CAD export pose.
      down = active ? drop(down,s.intaking ? 1 : 0,s.dt) : 1;
      // Elevator: 0 = retracted, 0.303 m AMP, 0.42 m TRAP/climb; the CAD is exported at 0.42.
      const loaded = (s.ampLoad ?? 1) >= 1;
      const height = active ? (!loaded ? 0 : climbing ? .42 : amping ? .303 : 0) : EXPORT_LIFT;
      lift = active ? rise(lift,height,s.dt) : EXPORT_LIFT;
      // Gas springs push the arms up once released; the rope winch folds them back down to hang.
      arm = active ? actuator(arm,climbing ? (s.climb > .5 ? 0 : -.75) : ARM_STOW,2.5,s.dt) : 0;
      shooter.rotation.z = pitch; intakeJoint.rotation.z = (down-1)*THREE.MathUtils.degToRad(113.1); arms.rotation.z = arm;
      amp.position.copy(ampRest).addScaledVector(AMP_AXIS,lift-EXPORT_LIFT);
      const top = STRUT_TOP.clone().sub(ARM_PIVOT).rotateAround(new THREE.Vector2(),arm).add(ARM_PIVOT).sub(STRUT_BASE);
      strut.rotation.z = Math.atan2(top.y,top.x)-strutRestAngle;
      if (rod) rod.position.copy(rodRest).addScaledVector(new THREE.Vector3(Math.cos(strutRestAngle),Math.sin(strutRestAngle),0),top.length()-strutRestLength);
    },
  };
}
