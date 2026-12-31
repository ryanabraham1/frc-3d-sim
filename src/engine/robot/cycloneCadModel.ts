import { rotorSpeed } from './mechanismSpeeds';
import { HOOD_SHOT_MAX, deployJoint, dyeRotorRate, hoodLive, scoringEase } from './scoringReadiness';
import * as THREE from 'three';
import type { ModelKit, RobotModel } from './models';
import { rotorLane } from './cadRig';
import { dress1987 } from './dressing/cyclone1987';
import { articulation, ease, fuel, point, replaces } from './additionalCadModels';

/**
 * 1987 Broncobots CYCLONE (public Onshape release "2026_1987_Main" / "1. Main"; GLB export).
 *
 * Checklist (CLAUDE.md "verify before you build"):
 *  - Archetype: TURRET over a "dye rotor" floor (spinning disc with a sweeper arm and a flex-wheel kicker up the
 *    centre column), coaxial with the turret; the turret's top is held by a fixed 1.5 in "cell tower" column. Floating
 *    hood with 1 in rollers, driven by a Thrifty cycloidal about the flywheel shaft; single 4 in urethane flywheel
 *    (CD "1987 Broncobots 2026 Robot Reveal" and CAD threads, refs/cd-517100, refs/cd-524348; CAD part names).
 *  - Intake end: BACK (source -Y). "V5 intake slip & slide" runs out on racks with the hopper's end wall, a two-roller
 *    head and a floor kicker ("dejamifier"). Scoring end: the turret, which can face anywhere.
 *  - Colours: raw aluminium frame, clear polycarbonate hopper walls, black hood/turret plates and prints, red bumpers
 *    (TBA 2026 match photos refs/1987-2026/sheet.jpg). CAD colours kept; the clock-face hopper walls get a clear finish.
 *  - Frame 25 x 30.4 in (source ±.317 x ±.386), CAD top 0.553 m: trench robot.
 *  - Capacity / rate / speed: no team figure. [EST]
 *
 * Measured joints (robot metres, X = source Y, Y = source Z, Z = source X): turret and dye-rotor axis (.038, ·, 0) from
 * the sprocket/coax plates; flywheel shaft (-.0655, .5015, -.0125); hood cycloidal bore (-.0735, .5015). The export is
 * the deployed intake. [EST] rack travel 0.20 m (end wall back to the bumper line) and hood travel 0.35 rad.
 */
export const CYCLONE_TRAVEL = .20;
const AXIS_X = .038;
/** Export heading of the shot (radians about +Y): the flywheel sits behind the turret axis, so the head faces -X. */
export const CYCLONE_EXPORT_YAW = Math.PI;

export function build1987Cad(root: THREE.Group, k: ModelKit, isAnimated: () => boolean): RobotModel {
  const p = articulation(root);
  const turret = p('turret', [AXIS_X, .41, 0]);
  const flywheel = p('flywheel', [-.0655, .5015, -.0125]);
  const hood = p('hood', [-.0735, .5015, 0]);
  turret.attach(flywheel); turret.attach(hood);
  const rotor = p('rotor', [AXIS_X, .07, 0]);
  const intake = p('intake', [0, 0, 0]);
  const tip = new THREE.Object3D(); tip.position.set(-.585, .085, 0); intake.add(tip);
  // Clear polycarbonate hopper round the rotor bowl: the racked end wall rides with the intake, the other three are fixed.
  const clear = new THREE.MeshStandardMaterial({ color: 0xdde8f0, roughness: .15, transparent: true, opacity: .25, depthWrite: false });
  const wall = (parent: THREE.Object3D, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), clear); m.position.set(x, y, z); parent.add(m);
  };
  // The end wall stands on the roller head's guard, at the CAD's own extension side plates' ends (x -.60, y .30-.48).
  wall(intake, .008, .18, .74, -.60, .39, 0);
  dress1987(root, intake, k); // fixed walls on the frame's edge, lettering, lit ring (dressing/cyclone1987.ts)
  const pile = fuel(k, -.47, .27, .1, .54, .622, -.29, (x, z) => Math.hypot(x - AXIS_X, z) > .13 || x < -.2);
  // FUEL comes in over the sloped intake ramp (it rides with the rack) and drops off its end into the bowl; round the
  // bowl it lies on the rim, 10 cm over the plate. [CAD sections]
  k.visual.getObjectByName('hopper-fuel-pile')!.userData.fuelFloor = (x: number, z: number) =>
    x < -.24 ? Math.min(.25, .20 + (x + .50 - (1 - deploy) * CYCLONE_TRAVEL) * .33) : Math.hypot(x - AXIS_X, z) > .29 ? .2 : .1;
  let deploy = 1, spin = 0, feed = 0, lift = 0, rotorRate = 0;
  const drop = deployJoint('cyclone-1987', 7);
  return {
    replaces, lightAt: [-.23, .242, .27], intakeAnchor: tip,
    floorRotor: { node: rotor, radius: .27, inward: 0 },
    flow: {
      intake: () => [point(k, tip, 0, .02), new THREE.Vector3(-.44, .235, 0), new THREE.Vector3(-.27, .27, 0), new THREE.Vector3(-.18, .26, 0)],
      stow: pile.stow,
      feed: () => rotorLane([AXIS_X, 0], rotor.rotation.y, k.turret.rotation.y,
        [[-.145, .18, -.13], [-.137, .18, -.04], [-.09, .18, .02], [-.035, .183, .008], [.015, .205, 0], [AXIS_X, .28, 0], [AXIS_X, .37, 0]], [[.0, .41], [.005, .445]]),
    },
    update(s) {
      deploy = drop(deploy, s.enabled || s.deployed || s.fill > .5 ? s.out ?? 1 : 0, s.dt);
      pile.update(s.fill, deploy);
      if (!isAnimated()) return;
      intake.position.x = (1 - deploy) * CYCLONE_TRAVEL;
      // The simulated aim is about the launcher's +X heading; remove the export heading first.
      turret.rotation.y = k.turret.rotation.y - CYCLONE_EXPORT_YAW;
      spin = scoringEase(spin, s.enabled && (s.aiming || s.firing > 0) ? 1 : 0, s.dt);
      // Not an aiming axis: waiting for the feeder to stop spinning up would hold every shot back.
      feed = ease(feed, s.enabled && (s.intaking || s.firing > 0) ? 1 : 0, s.dt);
      flywheel.rotation.z += 60 * spin * s.dt;
      rotorRate = dyeRotorRate(rotorRate, s, rotorSpeed('cyclone-1987', 8));
      rotor.rotation.y -= rotorRate * s.dt; // 1987's rotor turns the opposite way to the other dye rotors
      // Floating hood: steeper (closer to the wheel) for short shots, flatter for long ones.
      // Full travel across the shot map: ~82 deg up close, ~55 deg from deep in the zone.
      // One degree of hood per degree of launch angle, like the other contact hoods. [EST] travel: no team figure.
      lift = ease(lift, s.enabled && hoodLive(s) ? THREE.MathUtils.clamp(s.hood - .95, 0, HOOD_SHOT_MAX - .95) : 0, s.dt);
      hood.rotation.z = lift;
    },
  };
}
