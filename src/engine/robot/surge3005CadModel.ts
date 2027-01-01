import { armJoint, scoringActuator } from './scoringReadiness';
import * as THREE from 'three';
import { straightChannel } from '../gamepiece/softRing';
import { mat, type ModelKit, type RobotModel } from './models';
import { repaint, sidePanel } from './crescendoCadDress';
import { actuator, cadAnchor, cadJoint, cadPoint } from './crescendoCadJoints';

/** 3005 RoboChargers "Surge" (public Onshape "3005 2024: FULL ROBOT (PUBLIC)").
 *
 * Checklist (CLAUDE.md "verify before you build"):
 * - Archetype: "pivoting launcher with a diverter to allow for amp and speaker shots" (reveal; lead-screw "4: Pivot"
 *   drive) with the flip-down diverter head on its nose
 *   + one 2-stage telescoping climber. Source: Onshape root mates (Revolute 1 launcher <-> frame, Revolute 2
 *   diverter <-> launcher nose, Slider 1/2 in "7: Telescoping Climber") and the Chief Delphi reveal (refs/cd-456489).
 * - Intake end: both. Full-width under-bumper roller intake feeding the launcher from either bumper face
 *   (reveal: "under-the-bumper, double-sided intake"), so the roster entry uses `dualSideIntake`.
 * - Scoring end: front (+X, the launcher nose).
 * - AMP: backs its intake / launcher-hinge end to the wall, launcher straight up, diverter turned over the nose so the NOTE
 *   goes up between the flywheels, round the upper one and down into the opening (reveal video 8Q35zErAfHI: 38.3-38.8 s
 *   close-up, 35.8-38.0 and 51.8-54 s driving). Launcher 92 deg and diverter -72 deg are [EST] from the close-up.
 * - Colours: black launcher and side plates (SRPP, "self-reinforced polypropylene", per the team in the reveal
 *   thread, not carbon fibre), silver tube frame, blue bumpers (TBA 2024 photo refs/3005-2024/sheet.jpg). The CAD's
 *   grey appearance swatch on the launcher plates is recoloured black.
 * - Side plates carry white lettering (TBA dDk5nyE); the telescoping climber is bare aluminium there.
 * - Capacity 1 NOTE (rule). Launcher export angle 18.4 deg; launcher range 10..60 deg, the diverter's AMP
 *   swing and the 0.45 m climber stroke are [EST] (no published constants found).
 */
const AMP_LAUNCHER = THREE.MathUtils.degToRad(92), AMP_DIVERTER = THREE.MathUtils.degToRad(-72);
const CLIMB = new THREE.Vector3(0,.994,-.108).normalize();

export function buildSurgeCad(root: THREE.Group, k: ModelKit, animated: () => boolean): RobotModel {
  const launcher = cadJoint(root,['shooter'],[-.2222,.3302,0],'cad-shooter-pivot');
  const diverter = cadJoint(root,['diverter'],[.2685,.4983,0],'cad-diverter-pivot',launcher);
  const hooks = root.getObjectByName('climber')!, mid = root.getObjectByName('climber-mid');
  const hookRest = hooks.position.clone(), midRest = mid?.position.clone() ?? new THREE.Vector3();
  // The CAD shows the launcher plates in a grey appearance swatch; the real SRPP plates are black.
  const black = new Map<THREE.Material,THREE.Material>();
  for (const name of ['shooter','diverter']) root.getObjectByName(name)?.traverse(o => {
    const mesh = o as THREE.Mesh, m = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (!mesh.isMesh || !m?.color) return;
    const { r, g, b } = m.color, hi = Math.max(r,g,b), lo = Math.min(r,g,b);
    if (hi - lo > .08 || hi < .15 || hi > .75) return;
    if (!black.has(m)) { const c = m.clone(); c.color.setHex(0x1c1d20); c.metalness = .2; c.roughness = .45; black.set(m,c); }
    mesh.material = black.get(m)!;
  });
  const raw = mat(0xcdd2d6,{ metal: .75, rough: .3 });
  for (const o of [hooks,mid]) o?.traverse(c => { if (c instanceof THREE.Mesh) c.material = raw; });
  repaint(root,'frame',(b,c) => Math.abs(c.x-.0765) < .01 && Math.abs(c.y-.3585) < .01 && c.z < 0 && b.max.y-b.min.y > .35 && b.max.z-b.min.z > .08 ? 'post' : undefined,{ post: raw });
  for (const s of [1,-1] as const) sidePanel(root.getObjectByName('frame')!,[[-.33,.074],[.012,.074],[.012,.2],[-.292,.463],[-.33,.463]],s*.3315,s,[
    { t: 'VICKERY', x: -.276, y: .402, h: .019, w: .085, style: '500' }, { t: 'MEADOW', x: -.276, y: .38, h: .019, w: .085, style: '500' },
    { t: 'Raytheon', x: -.265, y: .348, h: .02, w: .105 }, { t: 'Technologies', x: -.265, y: .329, h: .016, w: .105, style: '400' }, { shape: 'gear', x: -.194, y: .339, h: .026, w: .026 },
    { t: 'Liberty Mutual', x: -.251, y: .3, h: .019, w: .135, font: 'Georgia, serif' }, { t: 'INSURANCE', x: -.251, y: .283, h: .011, w: .08 },
    { t: 'EQUINIX', x: -.257, y: .257, h: .02, w: .12, style: '500' }, { t: 'ni', x: -.3, y: .224, h: .025, style: '900' }, { t: 'H', x: -.213, y: .225, h: .032, style: 'italic 900' },
    { shape: 'ring', x: -.105, y: .23, h: .048, w: .048 }, { shape: 'gear', x: -.105, y: .23, h: .022, w: .022 }],null);
  const intake = cadAnchor(root,root,[-.3,.07,0],'cad-intake-mouth');
  const tilt = THREE.MathUtils.degToRad(18.4);
  const held = cadAnchor(root,launcher,[.04,.37,0],'cad-held-note',tilt);
  const shot = cadAnchor(root,launcher,[.27,.446,0],'cad-shot-mouth',tilt);
  const nip = cadAnchor(root,launcher,[.235,.435,0],'cad-amp-nip',tilt);
  // The AMP route is laid out in the AMP pose, then the joints go back to the exported one.
  launcher.rotation.z = AMP_LAUNCHER-tilt; diverter.rotation.z = AMP_DIVERTER; root.updateMatrixWorld(true);
  const over = cadAnchor(root,diverter,[-.215,.9,0],'cad-amp-diverter');
  const exit = cadAnchor(root,diverter,[-.4,.805,0],'cad-amp-exit',Math.PI+.48);
  launcher.rotation.z = 0; diverter.rotation.z = 0; root.updateMatrixWorld(true);
  cadAnchor(root,hooks,[.05,.75,-.2],'cad-climb-hook');
  let pitch = 0, flip = 0, reach = 0;
  const turn = armJoint('surge-3005');
  return {
    replaces:['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    intakeAnchor:intake,heldAnchor:held,noteGuide:straightChannel(held,0.304,0.004), // [CAD] clear width between the throat's plates
    lightAt:[0,.3,.3],
    flow:{intake:()=>[cadPoint(k,intake),new THREE.Vector3(-.15,.12,0),cadPoint(k,held)],stow:()=>cadPoint(k,held),feed:()=>[cadPoint(k,held),cadPoint(k,shot)]},
    amp:{exit,yaw:Math.PI,path:()=>[cadPoint(k,nip),cadPoint(k,over)]},
    update(s) {
      const active = animated(), climbing = s.climb > 0, aim = s.aiming || s.firing > 0;
      const angle = s.amp ? AMP_LAUNCHER : aim || s.passing ? THREE.MathUtils.clamp(s.hood,THREE.MathUtils.degToRad(10),THREE.MathUtils.degToRad(60)) : tilt;
      pitch = active ? turn(pitch,(climbing ? THREE.MathUtils.degToRad(10) : angle)-tilt,s.dt) : 0;
      flip = active ? scoringActuator(flip,s.amp ? AMP_DIVERTER : 0,5,s.dt) : 0;
      reach = active ? actuator(reach,climbing ? (s.climb > .5 ? .45 : .06) : 0,.8,s.dt) : 0;
      launcher.rotation.z = pitch; diverter.rotation.z = flip;
      hooks.position.copy(hookRest).addScaledVector(CLIMB,reach);
      if (mid) mid.position.copy(midRest).addScaledVector(CLIMB,reach/2);
    },
  };
}
