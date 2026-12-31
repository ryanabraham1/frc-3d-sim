import * as THREE from 'three';
import type { ModelKit, RobotModel } from './models';
import { scoringSlew } from './scoringReadiness';
import { actuator, cadAnchor, cadJoint, cadLane, cadPoint } from './crescendoCadJoints';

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
 * - Colours: black cut plates, covers and rollers, silver shafts, gears and guide sheets (TBA photos). Capacity 1 NOTE.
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
  const shooter = cadJoint(root,['shooter'],[.248,.145,0],'cad-shooter-pivot');
  const arms = cadJoint(root,['amp'],[-.213,.145,0],'cad-trap-arm-pivot',shooter);
  const hooks = ['climber-left','climber-right'].map((n,i) => cadJoint(root,[n],[.0175,.147,i ? .3145 : -.3145],`cad-${n}-pivot`));
  const intake = cadAnchor(root,root,[.36,.065,0],'cad-intake-mouth',0,Math.PI);
  const held = cadAnchor(root,shooter,[.045,.144,0],'cad-held-note',0,Math.PI);
  const shot = cadAnchor(root,shooter,[-.34,.145,0],'cad-shot-mouth',0,Math.PI);
  root.rotation.y = Math.PI;
  let pitch = 0, fold = 0, hook = 0;
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,lightAt:[.02,.116,.24],
    amp:{exit:shot,yaw:Math.PI,feedSeconds:.3},
    flow:{intake:()=>[...cadLane([[-.391,.033],[-.34,.079],[-.262,.11],[-.192,.125]])],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      if (!animated()) { pitch = fold = hook = 0; }
      else {
        const amp = !!(s.amp ?? s.passing), hang = s.climb > 0;
        const target = amp || (hang && s.climb <= .5) ? AMP_PITCH : s.enabled && (s.aiming || s.firing > 0) ? THREE.MathUtils.clamp(s.hood,.14,1.5) : 0;
        pitch = scoringSlew(pitch,target,6,s.dt);
        fold = actuator(fold,hang && s.climb <= .5 ? Math.PI : 0,4,s.dt);
        hook = actuator(hook,hang ? -1.85 : 0,3,s.dt);
      }
      shooter.rotation.z = 0 - pitch; arms.rotation.z = fold;
      for (const h of hooks) h.rotation.z = hook;
    },
  };
}
