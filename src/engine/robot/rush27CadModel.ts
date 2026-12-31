import * as THREE from 'three';
import type { ModelKit, RobotModel } from './models';
import { scoringActuator } from './scoringReadiness';
import { splitPart, splitPieces } from './reefscapeCadRig';
import { near, poly, sidePanel } from './crescendoCadDress';
import { ledStrip } from './signs';
import { mat } from './models';
import { actuator, cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** 27 Team RUSH "Gold RUSH" (supplied CAD).
 *
 * Checklist (CLAUDE.md "verify before you build"):
 * - Archetype: PITCHING SHOOTER at the front, no turret, fed by a fixed inclined roller conveyor. The rear intake swings out OVER
 *   the bumper on clear side plates to collect (reveal WHL4vE9rUMM 60.5 s) and otherwise stands folded up over the conveyor,
 *   inside the frame (22.5, 30.5, 82 s; TBA a1yZfd3). The CAD exports it swung out; hinge = the gear on the frame plate.
 *   The folded angle (100 deg) is [EST] from the two side views, its speed too. The NOTE waits in the conveyor, behind the shooter (reveal WHL4vE9rUMM 64.0-65.2 s: the orange ring lies between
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
 * - Dressing (a1yZfd3): black side panel between rail and brace with gold lettering (DoDSTEM, AMT, faithconnector, Dickinson
 *   Wright, White Pine Helicopters, Cloverleaf Electric, Clarkston Rotary, B4M Engineering, Techmode, David W. Barrett
 *   Memorial Foundation), white-violet LED bars up both slanted braces, clear sheet over the conveyor (reveal 30.5, 82 s).
 */
const DEG = Math.PI / 180, EXPORT_PITCH = 47.6 * DEG, AMP_PITCH = 66 * DEG, CONVEYOR = 25 * DEG, BAR_STOW = 118 * DEG, INTAKE_STOW = -100 * DEG;
const GOLD = '#e8bd2c';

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
  // The CAD files the over-bumper intake with the frame: its plates and three roller shafts reach past the frame edge.
  const swing27 = splitPieces(root,'frame',(b,c) => c.x < -.375 ? c.y > .13 && b.max.z - b.min.z < .02 && b.max.x - b.min.x > .2 ? 'intake-plates' : near(c,-.606,.119,.02) ? 'intake-tip' : 'intake-rollers' : undefined);
  swing27['intake-plates']?.traverse((o) => { if (o instanceof THREE.Mesh) o.material = poly(0xd3dfe6,.34); });
  swing27['intake-tip']?.traverse((o) => { if (o instanceof THREE.Mesh) o.material = mat(0xc4c9ce,{ metal: .7, rough: .3 }); });
  const deploy = cadJoint(root,['frame-intake-plates','frame-intake-tip','frame-intake-rollers'],[-.2385,.2378,0],'cad-intake-pivot');
  dress(root);
  paint('shooter',0x24409e); paint('climber',0x2f66b5); paint('amp',0x17181b);
  const shooter = cadJoint(root,['shooter'],[.28745,.48165,0],'cad-shooter-pivot');
  const bar = cadJoint(root,['amp'],[.2667,.6477,0],'cad-amp-pivot');
  const climber = root.getObjectByName('climber')!, rest = climber.position.clone();
  const intake = cadAnchor(root,root,[-.61,.065,0],'cad-intake-mouth');
  const held = cadAnchor(root,root,[-.13,.302,0],'cad-held-note',CONVEYOR);
  const mouth = cadAnchor(root,shooter,[.2,.468,0],'cad-shooter-mouth',EXPORT_PITCH);
  const shot = cadAnchor(root,shooter,[.36,.643,0],'cad-shot-mouth',EXPORT_PITCH);
  let pitch = 0, swing = 0, lift = 0, out = 0;
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,lightAt:[0,.3,k.config.frameWidth*.35],
    amp:{exit:shot,feedSeconds:.35,path:()=>[new THREE.Vector3(.02,.372,0),cadPoint(k,mouth)]},
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.36,.15,0)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),new THREE.Vector3(.02,.372,0),cadPoint(k,mouth),cadPoint(k,shot)]},
    update(s) {
      if (!animated()) { pitch = swing = lift = out = 0; }
      else {
        const amp = !!(s.amp ?? s.passing), climbing = s.climb > 0;
        pitch = scoringActuator(pitch,(amp ? AMP_PITCH : s.aiming || s.firing > 0 ? THREE.MathUtils.clamp(s.hood,.25,1.2) : EXPORT_PITCH)-EXPORT_PITCH,4,s.dt);
        swing = scoringActuator(swing,amp || climbing ? 0 : BAR_STOW,5,s.dt);
        out = actuator(out,s.intaking ? 0 : INTAKE_STOW,7,s.dt);
        lift = actuator(lift,!climbing ? 0 : s.climb > .5 ? .35 : .04,.8,s.dt);
      }
      shooter.rotation.z = pitch; deploy.rotation.z = out; bar.rotation.z = swing; climber.position.set(rest.x,rest.y+lift,rest.z);
    },
  };
}

function dress(root: THREE.Group): void {
  const gloss = mat(0x0c0d0f,{ metal: .1, rough: .25 }), clear = poly();
  for (const s of [1,-1] as const) {
    sidePanel(root,[[-.17,.25],[.235,.25],[.05,.505],[.0,.505],[-.17,.385]],s*.3405,s,[
      { shape: 'gear', x: -.01, y: .478, h: .034, w: .034 }, { t: 'DoDSTEM', x: -.03, y: .432, h: .03, w: .15 }, { shape: 'bar', x: -.03, y: .41, h: .0014, w: .15 },
      { t: 'AMT\u00bb', x: -.128, y: .374, h: .019, w: .056, style: 'italic 900' }, { t: '(faithconnector)', x: -.01, y: .386, h: .015, w: .13 }, { t: 'DICKINSON WRIGHT', x: -.07, y: .35, h: .012, w: .13, font: 'Georgia, serif' }, { t: 'FOUNDATION', x: .055, y: .35, h: .009, w: .07 },
      { t: 'White Pine Helicopters \u2022 Cloverleaf Electric', x: -.025, y: .329, h: .011, w: .25 }, { t: 'Clarkston Rotary \u2022 B4M Engineering \u2022 Techmode', x: -.025, y: .311, h: .011, w: .25 },
      { t: 'David W. Barrett Memorial Foundation', x: -.005, y: .281, h: .021, w: .31 },
    ],gloss,{ color: GOLD });
    ledStrip(root,[[.075,.575,s*.351],[.282,.29,s*.351]],0xd9d2ff,{ pitch: .009, r: .0048 });
  }
  // Clear sheet lying on the conveyor's upper rollers.
  const a = new THREE.Vector2(-.35,.2464), b = new THREE.Vector2(-.05,.391), len = a.distanceTo(b), sheet = new THREE.Mesh(new THREE.BoxGeometry(len,.003,.525),clear);
  sheet.name = 'conveyor-sheet'; sheet.rotation.z = Math.atan2(b.y-a.y,b.x-a.x); sheet.position.set((a.x+b.x)/2-Math.sin(sheet.rotation.z)*.0205,(a.y+b.y)/2+Math.cos(sheet.rotation.z)*.0205,0); root.add(sheet);
}
