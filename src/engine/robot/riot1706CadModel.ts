import { scoringActuator } from './scoringReadiness';
import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import { box, mat, type ModelKit, type RobotModel } from './models';
import { face, near, repaint, wide } from './crescendoCadDress';
import { sign } from './signs';
import { actuator, cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** 1706 Ratchet Rockers "Riot" (public Onshape "CR-000-00" full robot).
 *
 * Checklist (CLAUDE.md "verify before you build"):
 * - Archetype: rack-and-pinion pivoting shooter at the front + 16 degree back-leaning two-stage elevator whose
 *   CR800 roller carriage scores AMP/TRAP + two Thrifty 2-stage telescoping climbers. Source: Onshape mates
 *   (Cylindrical 1 indexer <-> shooter pivot, Planar 5/6 rack/pinion, Slider 2 carriage <-> inner stage) and the
 *   part tree (TTB Telescoping Tube configs).
 * - Intake end: both. One under-bumper roller train with squish-wheel rollers at both bumper faces (front roller
 *   at the drivetrain Revolute 1, rear roller at the indexer), so the roster entry takes NOTES on both sides
 *   (`dualSideIntake`).
 * - Scoring end: front (+X) for the SPEAKER; the carriage on the elevator over the back serves AMP/TRAP.
 * - Colours: silver/clear structure, blue polycarbonate and blue/orange shooter wheels, blue "RIOT" bumpers
 *   (TBA 2024 photos, refs/1706-2024).
 * - Paint from TBA 0ahlo92 and RXwhqmU: blue churro shafts, a blue mirrored-R "RR" on the carriage crossbar, blue stripes up the
 *   elevator uprights, orange outer carriage roller.
 * - Capacity 1 NOTE (rule). Shooter export exit angle 8 deg (normal to the exit wheel pair); hood range
 *   8..60 deg, elevator travel (AMP 0.30 m, TRAP 0.55 m along the rails) and 0.45 m climber stroke are [EST]
 *   from the rail and tube overlaps in the CAD.
 * - AMP / TRAP (reveal video s1pZHbQDQNk, 17 s: the NOTE runs up off the indexer into the carriage; 70-73 s: it rides there gripped
 *   by its lower edge between the outer and inner rollers, half the ring above the carriage, and leaves up over the back while the
 *   shooter faces away). Both are scored with the back to the target. AMP height [EST] so that arc ends in the pocket.
 */
const ELEVATOR = new THREE.Vector3(-.276,.961,0).normalize();

export function buildRiotCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const blue = mat(0x1f4fc4,{ metal: .5, rough: .38 }), shaft = (b: THREE.Box3) => wide(b,.3) && b.max.x-b.min.x < .0185 && b.max.y-b.min.y < .0185 ? 'shafts' : undefined;
  for (const n of ['frame','shooter']) repaint(root,n,shaft,{ shafts: blue });
  repaint(root,'carriage',(b,c) => near(c,-.31,.489) && b.max.x-b.min.x > .018 ? 'roller' : shaft(b),{ shafts: blue, roller: mat(0xe8734a,{ metal: 0, rough: .7 }) });
  const bar = face(root.getObjectByName('carriage')!,[-.178+ELEVATOR.y*.005,.4205-ELEVATOR.x*.005,0],[0,0,-1],[ELEVATOR.x,ELEVATOR.y,0]);
  box(bar,.16,.08,.004,mat(0xc9ced3,{ metal: .6, rough: .4 }),0,0,0);
  for (const x of [-.07,.07]) for (const y of [-.031,.031]) box(bar,.007,.007,.006,mat(0x26282b,{ metal: .6, rough: .4 }),x,y,0);
  sign(bar,.15,.07,{ x: 0, y: 0, z: .0032 },[{ t: '\u042f', x: -.022, y: 0, h: .05, style: '900' },{ t: 'R', x: .022, y: 0, h: .05, style: '900' }],{ color: '#1f4fc4' });
  for (const s of [-1,1]) { const stripe = box(root.getObjectByName('frame')!,.012,.26,.001,blue,-.2035,.39,s*.3591); stripe.rotation.z = Math.atan2(-ELEVATOR.x,ELEVATOR.y); }
  const shooter = cadJoint(root,['shooter'],[-.0941,.2533,0],'cad-shooter-pivot');
  const stage = root.getObjectByName('elevator-stage')!, carriage = root.getObjectByName('carriage')!;
  const hooks = root.getObjectByName('climber')!, mid = root.getObjectByName('climber-mid');
  const rests = [stage,carriage,hooks,mid].map(o => o?.position.clone() ?? new THREE.Vector3());
  const intake = cadAnchor(root,root,[-.3,.07,0],'cad-intake-mouth');
  const held = cadAnchor(root,shooter,[.04,.325,0],'cad-held-note',THREE.MathUtils.degToRad(8));
  const shot = cadAnchor(root,shooter,[.29,.36,0],'cad-shot-mouth',THREE.MathUtils.degToRad(8));
  cadAnchor(root,hooks,[.13,.5,.3],'cad-climb-hook');
  const lean = Math.atan2(ELEVATOR.y,ELEVATOR.x);
  const ampHold = cadAnchor(root,carriage,[-.317,.58,0],'cad-amp-hold',lean), ampExit = cadAnchor(root,carriage,[-.335,.64,0],'cad-amp-exit',lean);
  let pitch = 0, lift = 0, reach = 0;
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.33), // [CAD] clear width between the throat's plates
    
    amp:{exit:ampExit,yaw:Math.PI,hold:ampHold,trap:true,path:()=>[new THREE.Vector3(-.09,.305,0),new THREE.Vector3(-.2,.275,0),new THREE.Vector3(-.24,.34,0),new THREE.Vector3(-.28,.45,0)]},lightAt:[0,.3,.3],
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.12,.1,0),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      const active = animated(), climbing = s.climb > 0, aim = s.aiming || s.firing > 0;
      const loaded = (s.ampLoad ?? 1) >= 1;
      const angle = (aim || s.passing) && !s.amp ? THREE.MathUtils.clamp(s.hood,THREE.MathUtils.degToRad(8),THREE.MathUtils.degToRad(60)) : THREE.MathUtils.degToRad(8);
      pitch = active ? scoringActuator(pitch,angle-THREE.MathUtils.degToRad(8),4,s.dt) : 0;
      // TRAP: "hold Y to put the elevator at max height after the driver climbed" (1706 code release).
      lift = active ? scoringActuator(lift,!loaded ? 0 : climbing && s.climb <= .5 ? .55 : s.amp ? .3 : 0,1.2,s.dt) : 0;
      reach = active ? actuator(reach,climbing ? (s.climb > .5 ? .45 : .08) : 0,.8,s.dt) : 0;
      shooter.rotation.z = pitch;
      // Continuous rigging: the inner stage moves half as far as the carriage it carries.
      stage.position.copy(rests[0]).addScaledVector(ELEVATOR,lift/2);
      carriage.position.copy(rests[1]).addScaledVector(ELEVATOR,lift);
      hooks.position.copy(rests[2]); hooks.position.y += reach;
      if (mid) { mid.position.copy(rests[3]); mid.position.y += reach/2; }
    },
  };
}
