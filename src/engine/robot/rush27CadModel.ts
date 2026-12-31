import * as THREE from 'three';
import type { ModelKit, RobotModel } from './models';
import { scoringActuator } from './scoringReadiness';
import { splitPart, splitPieces } from './reefscapeCadRig';
import { actuator, cadAnchor, cadJoint, cadLane, cadPoint } from './crescendoCadJoints';

/** 27 Team RUSH "Gold RUSH" (supplied CAD).
 *
 * Checklist (CLAUDE.md "verify before you build"):
 * - Archetype: PITCHING SHOOTER at the front, no turret, fed by a fixed inclined roller conveyor from the rear under-bumper
 *   intake. The NOTE waits in the conveyor, behind the shooter (reveal WHL4vE9rUMM 64.0-65.2 s: the orange ring lies between
 *   the clear conveyor plates while the robot lines up).
 * - AMP: the front faces the wall, the shooter tips up steeply and a thin black bar on two long arms, which rests folded back
 *   flat over the top of the robot (28.9-29.9 s), swings forward onto the opening; the NOTE is lobbed up past the edge of the
 *   opening, the bar stops it and it drops in (62.8-65.4 s). The CAD's exported bar angle is the AMP pose. The 66 deg shooter
 *   angle is [EST] from those frames.
 * - Climb: the whole blue frame (two tubes, crossbar and corner gussets, a hook on each side) rises out of the gold uprights
 *   and pulls back down (81.5-90 s); the amp bar is up meanwhile. The CAD keeps the crossbar and gussets with the frame.
 * - The CAD's shooter is exported at 47.6 deg: slope of its roller pairs and guide plate in the CAD section.
 * - Colours: gold frame and uprights, blue shooter plates and climber crossbar, black amp arms (TBA a1yZfd3, reveal). The CAD
 *   paints all of them gold. Capacity 1 NOTE.
 */
const DEG = Math.PI / 180, EXPORT_PITCH = 47.6 * DEG, AMP_PITCH = 66 * DEG, CONVEYOR = 25 * DEG, BAR_STOW = 118 * DEG;

export function buildRushCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const paint = (name: string, hex: number) => root.getObjectByName(name)?.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const tint = (m: THREE.Material) => {
      if (!(m instanceof THREE.MeshStandardMaterial) || !/rush-gold/.test(m.name)) return m;
      const c = m.clone(); c.color.setHex(hex); return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(tint) : tint(o.material);
  });
  const portal = splitPart(root,'frame',p => {
    const z = Math.abs(p.z);
    return p.x > .015 && p.x < .075 && (p.y > .655 && z < .274 || p.y > .558 && z > .16 && z < .2915) // crossbar, gussets
      || p.x > -.002 && p.x < .09 && p.y > .654 && z > .288 && z < .3145 && Math.abs(z - .311) > .0004; // bolts (not the uprights' inner face)
  });
  root.getObjectByName('climber')!.attach(portal);
  splitPieces(root,'amp',(b,c) => c.x > .13 && c.x < .22 && c.y < .67 && b.max.x - b.min.x < .02 && b.max.y - b.min.y < .02 ? 'base-bolts' : undefined);
  paint('shooter',0x24409e); paint('climber',0x2f66b5); paint('amp',0x17181b);
  const shooter = cadJoint(root,['shooter'],[.28745,.48165,0],'cad-shooter-pivot');
  const bar = cadJoint(root,['amp'],[.2667,.6477,0],'cad-amp-pivot');
  const climber = root.getObjectByName('climber')!, rest = climber.position.clone();
  const intake = cadAnchor(root,root,[-.61,.065,0],'cad-intake-mouth');
  const held = cadAnchor(root,root,[-.13,.302,0],'cad-held-note',CONVEYOR);
  const mouth = cadAnchor(root,shooter,[.2,.468,0],'cad-shooter-mouth',EXPORT_PITCH);
  const shot = cadAnchor(root,shooter,[.36,.643,0],'cad-shot-mouth',EXPORT_PITCH);
  let pitch = 0, swing = 0, lift = 0;
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,lightAt:[0,.3,k.config.frameWidth*.35],
    amp:{exit:shot,feedSeconds:.35,path:()=>[new THREE.Vector3(.02,.372,0),cadPoint(k,mouth)]},
    // Over the bumper: the NOTE is lifted outside it before it comes in.
    flow:{intake:()=>[new THREE.Vector3(-(k.config.frameLength/2+0.12),0.2,0),cadPoint(k,intake).add(new THREE.Vector3(.096,.064,0)),...cadLane([[-.497,.148],[-.351,.2],[-.302,.219]])],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),new THREE.Vector3(.02,.372,0),cadPoint(k,mouth),cadPoint(k,shot)]},
    update(s) {
      if (!animated()) { pitch = swing = lift = 0; }
      else {
        const amp = !!(s.amp ?? s.passing), climbing = s.climb > 0;
        pitch = scoringActuator(pitch,(amp ? AMP_PITCH : s.aiming || s.firing > 0 ? THREE.MathUtils.clamp(s.hood,.25,1.2) : EXPORT_PITCH)-EXPORT_PITCH,4,s.dt);
        swing = scoringActuator(swing,amp || climbing ? 0 : BAR_STOW,5,s.dt);
        lift = actuator(lift,!climbing ? 0 : s.climb > .5 ? .35 : .04,.8,s.dt);
      }
      shooter.rotation.z = pitch; bar.rotation.z = swing; climber.position.set(rest.x,rest.y+lift,rest.z);
    },
  };
}
