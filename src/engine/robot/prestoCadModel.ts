import { armJoint, scoringActuator } from './scoringReadiness';
import * as THREE from 'three';
import { bar, mat, type ModelKit, type RobotModel } from './models';
import { face, near, repaint, wide } from './crescendoCadDress';
import { sign } from './signs';
import { cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** Official Presto AdvantageScope CAD plus the supplied intake. Arm goals and
 * 400 mm climber travel come from RobotCode2024Public. Backpack stroke is fitted.
 * AMP (published Rollers AMP_SCORE, Arm AMP 110 deg, ampAlignedPose; match video KcNz8U_LYPw 85.5-86.7 s): the robot backs up to the
 * AMP and stops short of the wall, the arm leans past vertical over the intake end, the indexer runs backwards and shuffles the NOTE
 * round the feeder rollers into the "backpack" conveyor on top, which throws it up out of its end into the opening. The route between
 * the rollers comes from the CAD section (paint: cream rollers, black sponsor sheet on the backpack with PATRIOT beverages,
 * Deployed Resources, symbotic, dese, MITRE and Earle Industries, white light bars on the slanted braces; TBA VNordJO, Ez1Qjpj,
 * BL6n8hL, which was taken with the sheet off); the stopping distance (0.3 m) is measured on the video [EST].
 */
export function buildPrestoCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const cream = mat(0xe9e3d0,{ metal: 0, rough: .7 }), roll = (at: [number,number][]) => (b: THREE.Box3, c: THREE.Vector3) => wide(b,.33) && b.max.x-b.min.x < .03 && b.max.y-b.min.y < .03 && at.some(p => near(c,p[0],p[1],.0125)) ? 'rollers' : undefined;
  repaint(root,'intake',roll([[-.3495,.0245],[-.4125,.0625],[-.3365,.2085],[-.4135,.2085],[-.3815,.269],[-.3245,.1165],[-.3245,.064]]),{ rollers: cream });
  repaint(root,'feeder',roll([[-.0295,.4015],[-.321,.3265],[.007,.3395],[.0125,.2705]]),{ rollers: cream });
  repaint(root,'backpack-slide',(b,c) => near(c,.1295,.494) && wide(b,.4) ? 'sheet' : roll([[.3755,.506],[.3045,.5225],[.3635,.565],[.0905,.4445]])(b,c),{ rollers: cream, sheet: mat(0x0d0e11,{ metal: .1, rough: .22 }) });
  const T = 20.3*Math.PI/180, serif = 'Georgia, serif';
  sign(face(root.getObjectByName('backpack-slide')!,[.1295-Math.sin(T)*.0035,.494+Math.cos(T)*.0035,-.0025],[0,0,1],[Math.cos(T),Math.sin(T),0]),.4,.29,{ x: 0, y: 0, z: 0 },[
    { t: 'PATRIOT', x: -.095, y: .092, h: .04, w: .185, font: serif }, { t: 'beverages.', x: -.095, y: .062, h: .022, w: .13, font: serif }, { shape: 'bar', x: -.095, y: .045, h: .0014, w: .05 },
    { shape: 'box', x: .1, y: .088, h: .05, w: .165, line: .003 }, { t: 'DEPLOYED', x: .1, y: .099, h: .017, w: .14 }, { t: 'RESOURCES', x: .1, y: .078, h: .017, w: .145 }, { shape: 'ring', x: .035, y: .036, h: .026, w: .026 }, { t: 'symbotic', x: .11, y: .036, h: .024, w: .115 },
    { t: 'dese', x: -.105, y: .006, h: .042, w: .13, style: '800' }, { shape: 'triangle', x: .025, y: -.012, h: .036, w: .026, angle: -1.57 }, { shape: 'triangle', x: .052, y: -.012, h: .036, w: .026, angle: 1.57 }, { shape: 'ring', x: .11, y: -.012, h: .044, w: .044 },
    { t: 'MITRE', x: -.105, y: -.045, h: .034, w: .14, style: '900' }, { t: 'EARLE', x: -.105, y: -.09, h: .02, w: .09, style: '800' }, { t: 'INDUSTRIES', x: -.105, y: -.114, h: .02, w: .14, style: '800' }]);
  const glow = mat(0xeaf2ff,{ metal: 0, rough: .4, emissive: 0xc4d8ff });
  for (const s of [-1,1]) { const lamp = bar(root.getObjectByName('frame')!,[-.21,.2957,s*.283],[-.03,.2024,s*.283],.0125,glow); lamp.name = 'light-bar'; lamp.userData.noShadow = true; }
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
  const turn = armJoint('presto-6328');
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,lightAt:[-.2,.3,.27],
    amp:{exit,yaw:Math.PI,trapYaw:Math.PI,standoff:.3,feedSeconds:.45,path:()=>[cadPoint(k,back),cadPoint(k,gate),cadPoint(k,channel)]},
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.22,.15,0),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      const active = animated(), amp = s.amp ?? s.passing;
      // Align raises arm/hooks; hanging retracts the carriage along the arm.
      const climbing = s.climb > 0;
      const target = !active ? 0 : climbing ? THREE.MathUtils.degToRad(s.climb > .5 ? 105 : 88)
        : amp ? THREE.MathUtils.degToRad(110) : s.aiming || s.firing > 0 ? THREE.MathUtils.clamp(s.hood,THREE.MathUtils.degToRad(5.8),THREE.MathUtils.degToRad(110)) : THREE.MathUtils.degToRad(5.8);
      angle = active ? turn(angle,target,s.dt) : 0;
      extension = active ? scoringActuator(extension,s.climb > .5 ? .4 : 0,.65,s.dt) : 0;
      backpack = active ? scoringActuator(backpack,climbing && s.climb <= .5 && (s.aiming || s.firing > 0) ? .18 : 0,.45,s.dt) : 0;
      arm.rotation.z = angle;
      // The carriage runs in the arm's X direction, not world vertical.
      climber.position.copy(climbRest); climber.position.x += extension;
      slide.position.copy(slideRest); slide.position.x += Math.cos(Math.PI/9)*backpack; slide.position.y += Math.sin(Math.PI/9)*backpack;
    },
  };
}
