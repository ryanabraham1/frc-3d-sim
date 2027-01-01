import { liftJoint, scoringActuator } from './scoringReadiness';
import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import { mat, type ModelKit, type RobotModel } from './models';
import { face, near, repaint, wide } from './crescendoCadDress';
import { ledStrip, sign } from './signs';
import { hardware } from '../../seasons/2026-rebuilt/photoParts';
import { actuator, cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** 3847 Spectrum "Ultraviolet" (public Onshape "2024 Ultraviolet").
 *
 * Checklist (CLAUDE.md "verify before you build"):
 * - Archetype: front pivoting launcher (sector-gear pivot, Revolute 1 indexer <-> launcher plate) + back "AmpTrap"
 *   roller tower on a 15 degree single-stage elevator ("Elevator Motion" slider) + two slanted 1x1 climber slides
 *   (Slider 1/2, 42 degrees from horizontal). Source: Onshape mates and Spectrum's public 2024-Ultraviolet code
 *   (mechanisms/pivot, elevator, climber, amptrap).
 * - Intake end: back (-X). Fixed under-bumper "2. Intake" with two silicone generative rollers below the AmpTrap
 *   tower (sim x -0.29..-0.37, rollers 8-96 mm off the carpet).
 * - Scoring end: front (+X) launcher for the SPEAKER; the AmpTrap tower over the back scores AMP and TRAP
 *   (the code's "intoAmp" pivot pose feeds it).
 * - Colours: purple powder-coated frame and plates, silver tubes (CAD appearances), cream roller sleeves,
 *   white side boards with dark sponsor marks, purple LED strips up the diagonals, a Limelight on the side of the tower (reveal
 *   Cze2rBjAatM). The Limelight's exact spot is [EST].
 * - Capacity 1 NOTE (rule). Pivot: code positions are percent of travel, 0 = horizontal (the CAD export pose),
 *   subwoofer 81 %, intoAmp 78 %; the 72 degree full travel is [EST]. Elevator: amp 15 / trap 5 of 29.8
 *   rotations; the 0.45 m stroke behind those rotations is [EST] from the 0.64 m rails. Climber slide stroke
 *   0.35 m is [EST] from the brace overlap.
 * - AMP: from the launcher the NOTE rolls back down the ramp and up between the tower's lower roller and the indexer into the
 *   AmpTrap, whose back panel turns it out over the intake end between the two top roller pairs (roller gaps measured in the CAD
 *   section). [EST]: the route back out of the launcher; the code only shows that the launcher waits at the "intoAmp" pivot.
 */
const LIFT = new THREE.Vector3(-.259,.966,0).normalize();
const SLIDE = new THREE.Vector3(-.748,.663,0).normalize();
const FULL = THREE.MathUtils.degToRad(72);

export function buildUltravioletCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const cream = mat(0xe9e5d6,{ metal: 0, rough: .7 }), dress = root.getObjectByName('frame')!;
  repaint(root,'frame',(b,c) => wide(b,.6) && b.max.y-b.min.y > .03 && (near(c,-.3005,.0255) || near(c,-.3535,.0795)) ? 'rollers' : undefined,{ rollers: cream });
  repaint(root,'amp',(b,c) => wide(b,.33) && b.max.x-b.min.x > .03 && b.max.x-b.min.x < .036 && (near(c,-.192,.21) || near(c,-.2285,.4015) || near(c,-.276,.5775)) ? 'rollers' : undefined,{ rollers: cream });
  for (const s of [1,-1]) {
    // The side boards lean in: foot at z .349, top edge at .329 (left side 12 mm further in).
    const z = s > 0 ? .3395 : -.327;
    sign(face(dress,[0,.228,z],[s,0,0],[0,.137,-s*.0205]),.53,.125,{ x: 0, y: 0, z: .0025 },[
      { poly: [[-.026,0],[0,.015],[.026,0],[0,-.015]], x: -.185, y: .03, h: .03 }, { t: 'DOW', x: -.185, y: .03, h: .011, w: .028, color: '#f4f4f4' },
      { t: 'St. Agnes', x: -.107, y: .039, h: .014, w: .07, font: 'Georgia, serif' }, { t: 'Academy', x: -.107, y: .023, h: .014, w: .07, font: 'Georgia, serif' },
      { t: 'ULTRAVIOLET', x: .015, y: .031, h: .026, w: .145, style: '500' }, { shape: 'triangle', x: .115, y: .031, h: .02, w: .02, angle: -Math.PI/2, color: '#5a1f96' },
      { t: 'ANALOG', x: .164, y: .039, h: .014, w: .065, color: '#5a1f96' }, { t: 'DEVICES', x: .164, y: .023, h: .014, w: .065, color: '#5a1f96' },
      { t: 'BOEING', x: -.2, y: -.01, h: .02, w: .09, style: 'italic 800' }, { shape: 'triangle', x: -.1, y: -.006, h: .032, w: .04, color: '#5a1f96' },
      { t: 'STRAKE', x: -.038, y: -.001, h: .014, w: .065, font: 'Georgia, serif' }, { t: 'JESUIT', x: -.038, y: -.016, h: .014, w: .065, font: 'Georgia, serif' },
      { t: 'Solarcraft', x: .068, y: -.01, h: .018, w: .085 }, { t: 'TE', x: .138, y: -.009, h: .026, style: '900', color: '#5a1f96' },
      { shape: 'ring', x: .212, y: -.009, h: .042, w: .042, color: '#5a1f96' }, { t: 'REV', x: .212, y: -.009, h: .017, w: .055, style: 'italic 900', color: '#5a1f96' }],{ color: '#15161a' });
    // LED strips on the outer face of the fixed diagonal rails.
    ledStrip(dress,[[.32,.243,s > 0 ? .3185 : -.3055],[-.125,.638,s > 0 ? .3185 : -.3055]],0x8a3cff,{ pitch: .012, tape: 0x141416 });
  }
  hardware().camera(dress,-.142,.42,-.2895,Math.PI/2);
  const launcher = cadJoint(root,['shooter'],[0,.2604,0],'cad-shooter-pivot');
  const amp = root.getObjectByName('amp')!, slides = root.getObjectByName('climber')!;
  const ampRest = amp.position.clone(), slideRest = slides.position.clone();
  const intake = cadAnchor(root,root,[-.36,.05,0],'cad-intake-mouth');
  const held = cadAnchor(root,launcher,[.12,.3,0],'cad-held-note');
  const shot = cadAnchor(root,launcher,[.35,.305,0],'cad-shot-mouth');
  cadAnchor(root,slides,[-.17,.658,.26],'cad-climb-hook');
  const ampHold = cadAnchor(root,amp,[-.199,.443,0],'cad-amp-hold',Math.atan2(LIFT.y,LIFT.x)), ampExit = cadAnchor(root,amp,[-.35,.627,0],'cad-amp-exit',Math.PI-.1);
  let pitch = 0, lift = 0, reach = 0;
  const rise = liftJoint('ultraviolet-3847');
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.33), // [CAD] clear width between the throat's plates
    
    amp:{exit:ampExit,yaw:Math.PI,hold:ampHold,trap:true,path:()=>[new THREE.Vector3(-.04,.285,0),new THREE.Vector3(-.12,.215,0),new THREE.Vector3(-.165,.27,0)]},lightAt:[0,.3,.3],
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.2,.12,0),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      const active = animated(), climbing = s.climb > 0, aim = s.aiming || s.firing > 0;
      const percent = s.amp ? 78 : climbing ? 3 : 1;
      const angle = (aim || s.passing) && !s.amp ? THREE.MathUtils.clamp(s.hood,0,FULL) : FULL*percent/100;
      pitch = active ? scoringActuator(pitch,angle,4,s.dt) : 0;
      const rotations = (s.ampLoad ?? 1) < 1 ? 0 : climbing ? (s.climb <= .5 ? 5 : 0) : s.amp ? 15 : 0;
      lift = active ? rise(lift,.45*rotations/29.8,s.dt) : 0;
      // Code: topClimb 100 % to reach the chain, botClimb 0 % to hang.
      reach = active ? actuator(reach,climbing && s.climb > .5 ? .35 : 0,.7,s.dt) : 0;
      launcher.rotation.z = pitch;
      amp.position.copy(ampRest).addScaledVector(LIFT,lift);
      slides.position.copy(slideRest).addScaledVector(SLIDE,reach);
    },
  };
}
