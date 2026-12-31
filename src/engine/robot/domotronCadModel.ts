import { armJoint, deployJoint, liftJoint } from './scoringReadiness';
import * as THREE from 'three';
import { mat, type ModelKit, type RobotModel } from './models';
import { hose, near, poly, repaint } from './crescendoCadDress';
import { actuator, cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** Final FRC-2024 public constants: tilted 16-inch elevator, -50/80 degree
 * intake, 55 degree source launcher pose, reverse-feed AMP (-105) / TRAP (-128).
 * AMP (published ScoreIntoAmp, ampScoreOffsetTransform): the front faces the wall, the elevator goes up 8 in and the launcher turns nose
 * down past vertical, so its tail rollers come up over the front; the feed runs backwards while the redirect roller keeps
 * pulling in, which turns the NOTE round the feed roller and out through the side gate, ~45 deg down into the opening (roller
 * positions from the CAD section). TRAP is the same with 16 in / -128.
 * Paint from the TBA photos 5zUZ0Pa and xbfCjJd: tan flywheels, clear smoked intake side plates, yellow end caps on the
 * intake rollers, black loom up the launcher's back (its exact path is [EST]).
 * The NOTE waits in the launcher with its leading edge short of the flywheels and its tail over the lower tail roller.
 */
export function buildDomotronCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  repaint(root,'shooter',(b,c) => (near(c,.238,.515) || near(c,.129,.592)) && b.max.x-b.min.x > .09 && b.max.z-b.min.z < .09 ? 'wheels' : undefined,{ wheels: mat(0xb9a184,{ metal: 0, rough: .75 }) });
  repaint(root,'intake',(b,c) => b.max.y-b.min.y > .35 && b.max.z-b.min.z < .02 ? 'plates' : b.max.z-b.min.z < .014 && b.max.x-b.min.x > .03 && b.max.x-b.min.x < .036 && c.x < -.27 && Math.abs(c.z) > .31 ? 'caps' : undefined,
    { plates: poly(0x3a4046,.42), caps: mat(0xf2c51d,{ metal: 0, rough: .5 }) });
  const carriage = root.getObjectByName('carriage')!;
  const rest = carriage.position.clone();
  const shooter = cadJoint(root,['shooter'],[.181376,.4624,0],'cad-shooter-pivot',carriage);
  const intakeJoint = cadJoint(root,['intake'],[-.3175,.2794,0],'cad-intake-pivot');
  // The loom hangs on the launcher down to its pivot, then on the carriage.
  const loom = mat(0x121315,{ metal: 0, rough: .85 }), joints = [new THREE.Group(),new THREE.Group()];
  hose(joints[0],[[.135,.40,.21],[.09,.44,.222],[.06,.50,.222],[.09,.56,.215]],.0085,loom); hose(joints[1],[[.135,.40,.21],[.15,.36,.215],[.15,.29,.21]],.0085,loom);
  root.add(...joints); root.updateMatrixWorld(true); shooter.attach(joints[0]); carriage.attach(joints[1]);
  const climber = cadJoint(root,['climber'],[.1748,.4379,0],'cad-climber-pivot');
  const intake = cadAnchor(root,intakeJoint,[-.33683,.58563,0],'cad-intake-mouth');
  const held = cadAnchor(root,shooter,[.006,.324,0],'cad-held-note',THREE.MathUtils.degToRad(48.5));
  const shot = cadAnchor(root,shooter,[.1835,.554,0],'cad-shot-mouth');
  const back = cadAnchor(root,shooter,[-.034,.259,0],'cad-tail-rollers'), tail = cadAnchor(root,shooter,[-.062,.303,0],'cad-redirect-gate'), exit = cadAnchor(root,shooter,[-.083,.348,0],'cad-amp-exit',THREE.MathUtils.degToRad(115.2));
  let lift = 0, pitch = 0, down = 0, hook = 0;
  const turn = armJoint('domotron-604'), rise = liftJoint('domotron-604'), drop = deployJoint('domotron-604', 7);
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,lightAt:[.1,.3,.3],
    amp:{exit,feedSeconds:.3,path:()=>[cadPoint(k,back),cadPoint(k,tail)]},
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.24,.15,0),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      const active = animated(), amp = s.amp ?? s.passing, climbing = s.climb > 0;
      const aim = s.aiming || s.firing > 0;
      const degrees = climbing ? (s.climb > .5 ? -45 : -128) : amp ? -105 : s.intaking ? 45 : aim ? THREE.MathUtils.radToDeg(THREE.MathUtils.clamp(s.hood,0,THREE.MathUtils.degToRad(55))) : 55;
      pitch = active ? turn(pitch,THREE.MathUtils.degToRad(degrees-55),s.dt) : 0;
      lift = active ? rise(lift,climbing ? .4064 : amp ? .2032 : .003175,s.dt) : 0;
      down = active ? drop(down,s.intaking || climbing ? 1 : 0,s.dt) : 0;
      hook = active ? actuator(hook,s.climb > .5 ? -1.4 : 0,2.5,s.dt) : 0;
      shooter.rotation.z = pitch; intakeJoint.rotation.z = active ? THREE.MathUtils.degToRad(10+130*down) : 0; climber.rotation.z = hook;
      carriage.position.copy(rest).addScaledVector(new THREE.Vector3(Math.sin(Math.PI/12),Math.cos(Math.PI/12),0),lift);
    },
  };
}
