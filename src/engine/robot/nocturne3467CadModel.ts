import { armJoint } from './scoringReadiness';
import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import { mat, type ModelKit, type RobotModel } from './models';
import { face, near, poly, repaint, wide } from './crescendoCadDress';
import { sign } from './signs';
import { cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** 3467 Windham Windup "Nocturne" (public Onshape "Nocturne - 2024").
 *
 * Checklist (CLAUDE.md "verify before you build"):
 * - Archetype: single-pivot arm on a front tower carrying the whole shooter head ("Current": VersaRoller feed +
 *   two 4 in urethane flywheel shafts) with chain hooks ("betahooks") on the arm, so the arm aims, scores the AMP
 *   and climbs. No TRAP mechanism (team's 2026 build blog: "despite not having a mechanism to score in the trap").
 *   Source: part tree + public Skip-5.14-Nocturne code (Constants: arm setpoints in degrees from the stowed hard
 *   stop, which is 19 deg below horizontal: kARM_HORIZONTAL_OFFSET 180.4 - kARM_STARTING_OFFSET 161.4).
 *   The Onshape assembly API refused this document (403), so the pivot is the arm's MAXSpline shaft centre.
 * - Intake end: back (-X). Fixed full-width under-bumper VersaRoller intake ("Nocturne intake"); the stowed head
 *   sits over it.
 * - Scoring end: front (+X). The head exits forward between the flywheels: -26 deg in the CAD pose, where the
 *   arm is 78 deg from its stop, so the exit is 52 deg minus the arm angle (SUBWOOFER 1 -> 51 deg, PODIUM 23,
 *   WING 30, AMP 93, CLIMB 88, HARMONY 122).
 * - AMP: front first, arm nearly vertical (setpoint 93, both wheel shafts at the same slow speed [code]), so the head reaches
 *   over the front bumper and shoots down into the opening; BtB tmRQ12MZrVo 1:39 "single jointed arm ... that's how we do
 *   amp". No footage of the moment itself was found: how far the NOTE levels out as it leaves the wheels (24 deg) is [EST],
 *   picked so it clears the lip; the published PODIUM angle suggests the true head angle is a few degrees flatter than the CAD.
 * - Colours: black/dark-grey structure and black "NOCTURNE" head, red bumpers (TBA 2024 photo
 *   refs/3467-2024/sheet.jpg); the CAD's grey parts are kept.
 * - Lettering (hHFKl6V, the only usable photo): NOCTURNE / Windham Windup 3467 / WINDHAM HIGH SCHOOL on the head's dark top
 *   plate; BAE Systems, Analog Devices and NH DOE on the smoked side shields. The rail over the intake is black there (the CAD
 *   has it yellow). A 114 x 430 mm cylinder on its cradle through the head is in the CAD but on no photo; it is left out.
 * - Capacity 1 NOTE (rule). Arm cruise 4 rad/s [code]. The hanging arm angle (30 deg) is [EST].
 */
const EXPORT_ARM = 78;

export function buildNocturneCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  repaint(root,'shooter',(b,c) => near(c,.195,.70,.03) && !wide(b,.13) && b.max.x-b.min.x > .3 || near(c,.11,.684,.03) && wide(b,.17) ? 'stray' : near(c,.0185,1.038,.012) && wide(b,.35) && b.max.x-b.min.x > .15 ? 'top' : undefined,
    { stray: null, top: mat(0x0d0e11,{ metal: .1, rough: .22 }) });
  repaint(root,'frame',(b,c) => near(c,-.454,.245) && wide(b,.6) ? 'rail' : near(c,-.147,c.y,.02) && Math.abs(c.z) > .23 && b.max.x-b.min.x > .6 ? 'shield' : undefined,
    { rail: mat(0x17181a,{ metal: .3, rough: .5 }), shield: poly(0x15171b,.72) });
  const up = -26*Math.PI/180, head = root.getObjectByName('shooter')!;
  sign(face(head,[.0185+.0035*Math.sin(-up),1.038+.0045*Math.cos(up),0],[0,0,1],[Math.cos(up),Math.sin(up),0]),.35,.18,{ x: 0, y: 0, z: .002 },[
    { t: 'NOCTURNE', x: 0, y: .052, h: .042, w: .3, style: '800' }, { shape: 'gear', x: -.068, y: .0, h: .036, w: .036 }, { t: 'WINDHAM WINDUP', x: .03, y: .01, h: .012, w: .14 }, { t: '3467', x: .03, y: -.012, h: .021, style: 'italic 800' },
    { t: 'WINDHAM HIGH SCHOOL', x: 0, y: -.055, h: .025, w: .32 }]);
  for (const s of [1,-1] as const) {
    // The shields slope up and inwards from the outer edge.
    const [y,z] = s > 0 ? [.221,.2485] : [.2445,-.2375];
    sign(face(root,[-.17,y,z],[s,0,0],[0,.132,-s*.185]),.5,.19,{ x: 0, y: 0, z: .004 },[
      { shape: 'box', x: -.14, y: .05, h: .026, w: .13 }, { t: 'BAE SYSTEMS', x: -.14, y: .05, h: .015, w: .115, color: '#101114' },
      { shape: 'box', x: -.185, y: -.015, h: .05, w: .045 }, { shape: 'triangle', x: -.184, y: -.015, h: .032, w: .032, color: '#101114', angle: -Math.PI/2 }, { t: 'ANALOG', x: -.1, y: -.003, h: .022, w: .1 }, { t: 'DEVICES', x: -.1, y: -.028, h: .022, w: .1 },
      { t: 'NH', x: .13, y: .03, h: .034, font: 'Georgia, serif' }, { t: 'DOE', x: .145, y: -.012, h: .034, font: 'Georgia, serif' }]);
  }
  const arm = cadJoint(root,['arm','shooter'],[.165,.5145,0],'cad-shooter-pivot');
  const intake = cadAnchor(root,root,[-.4,.07,0],'cad-intake-mouth');
  const exit = THREE.MathUtils.degToRad(-26);
  const held = cadAnchor(root,arm,[-.029,.918,0],'cad-held-note',exit); // front edge just short of the flywheels
  const shot = cadAnchor(root,arm,[.17,.84,0],'cad-shot-mouth',exit);
  const amp = cadAnchor(root,arm,[.146,.833,0],'cad-amp-exit',exit+THREE.MathUtils.degToRad(24));
  cadAnchor(root,arm,[-.03,.85,0],'cad-climb-hook');
  let angle = EXPORT_ARM;
  const turn = armJoint('nocturne-3467');
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.354,0.017), // [CAD] clear width between the throat's plates
    lightAt:[0,.262,.215],
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.36,.2,0),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    amp:{exit:amp},
    update(s) {
      const active = animated(), climbing = s.climb > 0, aim = s.aiming || s.firing > 0;
      // Arm setpoints in degrees from the stowed stop (Skip-5.14-Nocturne Constants).
      const target = climbing ? (s.climb > .5 ? 88 : 30) : s.amp ? 93 : aim || s.passing
        ? THREE.MathUtils.clamp(52-THREE.MathUtils.radToDeg(s.hood),0,60) : s.intaking ? 1 : 0;
      angle = active ? THREE.MathUtils.radToDeg(turn(THREE.MathUtils.degToRad(angle),THREE.MathUtils.degToRad(target),s.dt)) : EXPORT_ARM;
      arm.rotation.z = THREE.MathUtils.degToRad(EXPORT_ARM-angle);
    },
  };
}
