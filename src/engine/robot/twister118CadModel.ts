import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import { mat, type ModelKit, type RobotModel } from './models';
import { face, near, repaint } from './crescendoCadDress';
import { sign } from './signs';
import { armJoint, scoringActuator } from './scoringReadiness';
import { splitPart } from './reefscapeCadRig';
import { actuator, cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** 118 Robonauts "Twister" (public CAD, exported with the AMP arm, chain hooks and stage masts deployed).
 *
 * Checklist (CLAUDE.md "verify before you build"):
 * - Archetype: 360 deg turret with a pitching quad-roller shooter; both bumper faces intake under the bumper, and the NOTE comes
 *   up edge-on through the middle of the turret into the shooter.
 * - AMP: an arm pivoted at the FRONT of the turret, level with the shooter's throat, that rests folded back over the shooter with
 *   its grooved roller head behind it (TBA photos refs/118-2024; "Behind the Bumpers" sGW05GVcGg4 505-600 s). At the AMP the turret
 *   faces the wall, the arm swings forward and up until the head is in the opening, and the shooter gently feeds the NOTE up into
 *   the head, which turns it over the roller and down into the pocket (reveal j5TfbD7Em8s 36.3-37.6 s; photo mEzgXAK). The CAD's
 *   exported arm angle puts the head exactly there, so it is the AMP pose. The shooter pitch that lines it up with the head's
 *   entry follows from the CAD (54 deg).
 * - Climb / TRAP: hook arms and wheeled masts lie along the sides, both up while climbing (photo iFMA47i; reveal 60-68 s).
 *   Stowed angles are [EST] from the red-bumper match photo.
 * - The CAD's shooter is exported at 65 deg: slope of the roller pairs and clear guide plates in the CAD section.
 * - Colours: orange CAD swatch is gold anodizing on the real robot; the AMP arm's links are plain aluminium, its pocket panel
 *   white with ROBONAUTS in gold, the chain hooks silver (TBA iFMA47i, 1kDEW6V). Capacity 1 NOTE.
 */
const DEG = Math.PI / 180, EXPORT_PITCH = 65 * DEG, REST_PITCH = 20 * DEG, AMP_PITCH = 54 * DEG;
const ARM_STOW = 103 * DEG, HOOK_STOW = 135 * DEG, HOOK_HANG = -73 * DEG, MAST_STOW = -97 * DEG;

export function buildTwisterCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      if (m.color.r > .1 && m.color.g > .02 && m.color.r > m.color.g * 1.4 && m.color.r > m.color.b * 3) { m.color.setHex(0xbd901f); m.metalness = .4; m.roughness = .5; }
    }
  });
  const silver = mat(0xc3c8cd,{ metal: .7, rough: .35 }), white = mat(0xf1f2f3,{ metal: 0, rough: .5 });
  repaint(root,'diverter',(b,c) => near(c,.468,.891) && b.max.z-b.min.z > .2 ? 'panel' : c.x > .22 && c.x < .35 && b.max.x-b.min.x > .2 && Math.abs(c.z) > .14 ? 'links' : near(c,.4255,.873) && b.max.z-b.min.z < .003 ? 'panel' : undefined,{ panel: white, links: silver });
  for (const n of ['climber-left','climber-right']) repaint(root,n,(b,c) => near(c,.2715,.763) && b.max.x-b.min.x > .09 ? 'claws' : undefined,{ claws: silver });
  sign(face(root.getObjectByName('diverter')!,[.468+.75*.0195,.891+.66*.0195,0],[0,0,1],[.66,-.75,0]),.23,.052,{ x: 0, y: 0, z: 0 },[{ t: 'ROBONAUTS', x: 0, y: 0, h: .034, w: .2, style: '800' }],{ color: '#b07d1c' });
  // Washers of the raised left mast's two wheels are filed with the frame.
  const washers = splitPart(root,'frame',p => p.x < -.38 && p.x > -.42 && (p.y > .76 && p.y < .79 || p.y > .57 && p.y < .6) && p.z < -.22 && p.z > -.29);
  root.getObjectByName('ski-left')!.attach(washers);
  const turret = cadJoint(root,['turret','feeder'],[0,.28085,0],'cad-turret-pivot');
  const shooter = cadJoint(root,['shooter'],[-.1651,.4223,0],'cad-shooter-pivot',turret);
  const arm = cadJoint(root,['diverter'],[.178,.4695,0],'cad-amp-arm-pivot',turret);
  const hooks = ['climber-left','climber-right'].map((n,i) => cadJoint(root,[n],[.06,.335,i ? .31 : -.31],`cad-${n}-pivot`));
  const masts = ['ski-left','ski-right'].map((n,i) => cadJoint(root,[n],[-.285,.33,i ? .27 : -.27],`cad-${n}-pivot`));
  const intake = cadAnchor(root,root,[-.33,.065,0],'cad-intake-mouth');
  const held = cadAnchor(root,shooter,[.034,.4067,0],'cad-held-note',EXPORT_PITCH);
  const shot = cadAnchor(root,shooter,[.1565,.669,0],'cad-shot-mouth',EXPORT_PITCH);
  const entry = cadAnchor(root,arm,[.392,.87,0],'cad-amp-entry'), exit = cadAnchor(root,arm,[.485,.81,0],'cad-amp-exit',-60 * DEG);
  let pitch = 0, swing = 0, hook = 0, mast = 0;
  const divert = armJoint('twister-118', 'wrist');
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.236), // [CAD] clear width between the throat's plates
    lightAt:[0,.3,k.config.frameWidth*.35],
    amp:{exit,turret:true,feedSeconds:.35,path:()=>[cadPoint(k,shot),cadPoint(k,entry)]},
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.03,.1,0),new THREE.Vector3(0,.2,0)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    update(s) {
      if (!animated()) { pitch = swing = hook = mast = 0; turret.rotation.y = 0; }
      else {
        const amp = !!(s.amp ?? s.passing), climbing = s.climb > 0;
        turret.rotation.y = k.turret.rotation.y;
        const aim = amp ? AMP_PITCH : s.aiming || s.firing > 0 ? THREE.MathUtils.clamp(s.hood,.14,1.2) : REST_PITCH;
        pitch = scoringActuator(pitch,aim-EXPORT_PITCH,5,s.dt);
        swing = divert(swing,amp || climbing ? 0 : ARM_STOW,s.dt);
        hook = actuator(hook,!climbing ? HOOK_STOW : s.climb > .5 ? 0 : HOOK_HANG,2.5,s.dt);
        mast = actuator(mast,climbing ? 0 : MAST_STOW,2.5,s.dt);
      }
      shooter.rotation.z = pitch; arm.rotation.z = swing;
      for (const h of hooks) h.rotation.z = hook;
      for (const m of masts) m.rotation.z = mast;
    },
  };
}
