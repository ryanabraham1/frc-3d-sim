import { armJoint } from '@engine/robot/scoringReadiness';
import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import { mat, type ModelKit, type RobotModel } from './models';
import { face, repaint } from './crescendoCadDress';
import { sign } from './signs';

import { actuator, cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** 1690 Orbit "Doppler" (public 2024 CAD release).
 *
 * Checklist (CLAUDE.md "verify before you build"):
 * - Archetype: a flat PITCHING CONVEYOR with the flywheels at its nose, no turret. It pivots on the big sector-gear plates right
 *   above the under-bumper intake and lies over the deck when stowed (reveal 1iyUdlndgBE 52.0-52.4, 54.2 s; TBA vIHnwa2).
 * - Intake end: the pivot end (back). Scoring end: the nose (front). Reveal 67.4-69.4 s: the robot drives away from the SPEAKER
 *   over a row of NOTES and shoots them back the other way without turning. The CAD's nose is on source -X, so the assembly is
 *   turned half round here.
 * - AMP: the pivot end goes against the wall and the conveyor stands just past vertical; slow wheels lift the NOTE straight up
 *   out of the nose, it tips against the back of the opening and drops in (22.4-24.1, 45.8-46.8, 53.0-54.0 s). 97 deg is [EST].
 *   The TRAP is scored the same way, with two hooked arms folded out past the nose (81.5-82.5 s).
 * - The NOTE rides low in the conveyor, next to the pivot (45.8-46.2 s).
 * - Pivot: the bearing shared by the conveyor side plates and the frame's sector plates in the CAD section.
 * - Colours: black cut plates, covers and rollers, silver conveyor side plates, shafts, gears and guide sheets (TBA HQdDpMT,
 *   8V0OHXW). The flat cover carries fifteen white sponsor marks, read from the pivot end (HQdDpMT). Capacity 1 NOTE.
 */
const DEG = Math.PI / 180, AMP_PITCH = 97 * DEG;

export function buildDopplerCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      // Orbit's photos show black cut plates, covers and rollers; CAD whites are manufacturing swatches.
      if (m.userData.cadSheet || /^1\.000000_1\.000000_1\.000000/.test(m.name)) { m.color.setHex(0x181a1d); m.metalness = .12; m.roughness = .65; }
    }
  });
  repaint(root,'shooter',(b) => b.max.x-b.min.x > .5 && b.max.z-b.min.z < .01 ? 'plates' : undefined,{ plates: mat(0xb4b9bf,{ metal: .65, rough: .38 }) });
  const serif = 'Georgia, serif', logo = '#101215';
  sign(face(root.getObjectByName('shooter')!,[-.0715,.2412,0],[0,0,-1],[-1,0,0]),.276,.232,{ x: 0, y: 0, z: 0 },[
    { shape: 'ring', x: -.116, y: .088, h: .021, w: .021 }, { t: 'CHECK POINT', x: -.058, y: .088, h: .013, w: .088 }, { t: '24', x: .03, y: .088, h: .026, style: 'italic 900' }, { shape: 'ring', x: .1, y: .088, h: .034, w: .034 }, { t: 'ZOKO', x: .1, y: .088, h: .008 },
    { t: 'HAAS', x: -.088, y: .045, h: .021, w: .068, style: 'italic 900' }, { shape: 'swoosh', x: .022, y: .053, h: .016, w: .05 }, { t: 'GTL', x: .022, y: .041, h: .018, style: 'italic 700' }, { shape: 'box', x: .078, y: .045, h: .024, w: .026 }, { t: 'K', x: .078, y: .045, h: .015, color: logo }, { t: 'KUSTO', x: .112, y: .045, h: .012, w: .036 },
    { shape: 'oval', x: -.09, y: .001, h: .033, w: .044 }, { t: 'salesforce', x: -.09, y: .001, h: .008, color: logo }, { shape: 'gear', x: -.028, y: .0, h: .018, w: .018 }, { t: 'Markforged', x: .03, y: .0, h: .015, w: .09 }, { shape: 'box', x: .108, y: .001, h: .032, w: .024 }, { t: 'JBC', x: .108, y: .001, h: .01, color: logo },
    { t: 'ARAN', x: -.088, y: -.044, h: .021, w: .062, font: serif }, { t: 'm', x: -.032, y: -.043, h: .021, style: '900' }, { t: 'mobileye', x: .024, y: -.044, h: .016, w: .078 }, { t: 'isp', x: .106, y: -.044, h: .021, style: '900' },
    { shape: 'gear', x: -.088, y: -.09, h: .034, w: .034 }, { shape: 'box', x: -.028, y: -.088, h: .013, w: .013, angle: .785 }, { t: 'DCMS', x: .012, y: -.088, h: .016, font: serif }, { t: '3S', x: .065, y: -.088, h: .019, style: 'italic 800' }, { t: 'DASSAULT', x: .108, y: -.083, h: .009, w: .05 }, { t: 'SYSTEMES', x: .108, y: -.095, h: .009, w: .05 },
  ]);
  const shooter = cadJoint(root,['shooter'],[.248,.145,0],'cad-shooter-pivot');
  const arms = cadJoint(root,['amp'],[-.213,.145,0],'cad-trap-arm-pivot',shooter);
  const hooks = ['climber-left','climber-right'].map((n,i) => cadJoint(root,[n],[.0175,.147,i ? .3145 : -.3145],`cad-${n}-pivot`));
  const intake = cadAnchor(root,root,[.36,.065,0],'cad-intake-mouth',0,Math.PI);
  const held = cadAnchor(root,shooter,[.045,.144,0],'cad-held-note',0,Math.PI);
  const shot = cadAnchor(root,shooter,[-.34,.145,0],'cad-shot-mouth',0,Math.PI);
  root.rotation.y = Math.PI;
  let pitch = 0, fold = 0, hook = 0;
  const turn = armJoint('doppler-1690');
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.268,0.003), // [CAD] clear width between the throat's plates
    lightAt:[.02,.116,.24],
    amp:{exit:shot,yaw:Math.PI,feedSeconds:.3},
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.23,.115,0)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      if (!animated()) { pitch = fold = hook = 0; }
      else {
        const amp = !!(s.amp ?? s.passing), hang = s.climb > 0;
        const target = amp || (hang && s.climb <= .5) ? AMP_PITCH : s.enabled && (s.aiming || s.firing > 0) ? THREE.MathUtils.clamp(s.hood,.14,1.5) : 0;
        pitch = turn(pitch,target,s.dt);
        fold = actuator(fold,hang && s.climb <= .5 ? Math.PI : 0,4,s.dt);
        hook = actuator(hook,hang ? -1.85 : 0,3,s.dt);
      }
      shooter.rotation.z = 0 - pitch; arms.rotation.z = fold;
      for (const h of hooks) h.rotation.z = hook;
    },
  };
}
