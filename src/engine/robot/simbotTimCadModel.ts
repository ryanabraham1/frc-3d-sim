import { HOOD_SHOT_MAX, scoringEase, hoodLive } from './scoringReadiness';
import * as THREE from 'three';
import { bar, box, battery, controller, drivebase, mat } from './models';
import type { ModelKit, RobotModel } from './models';
import { flatNet } from './rebuiltCadKit';
import { NET_STYLES } from './fabricNet';
import { dumperFeed } from './dumperLane';
import { articulation, ease, fuel, point, replaces } from './additionalCadModels';
import { gapBumper, ledStrip, sign, type SignItem } from './signs';
import { cyl, drum as treadDrum, hardware, line, rivets, roundPlate, type P2, type P3 } from '../../seasons/2026-rebuilt/photoParts';
import { pocketPlate, trussPockets, webPlate } from '../../seasons/2026-rebuilt/teamShooterDetail';

/**
 * 1114 "Simbot Tim" (REBUILT). Checklist, with the TBA 2026 photo or Chief Delphi post behind each line:
 * - Archetype: fixed full-width drum shooter at the front (+x), no turret, chassis aims (CD 522887).
 * - Intake end (-x): the whole clear box slides out over the bumper with the black pickup rollers on its low edge, on
 *   red side plates and a toothed clear rack (UrV2T0c, E8vOusF). 13.5 in of travel (robot code).
 * - Shooter tower: silver punched-tube posts, webbed side plates, red rollers with silver ends up the hopper's side and
 *   over the hood, silver rod across the front top, orange flywheel discs, triangulated cross plate (E8vOusF, ZfvgeV3,
 *   JyscuiL and the Onshape thumbnail in CD 522887).
 * - Dressing: warm LED strip up the tower and along the side plate, tall black camera housing on the tower's rear
 *   corner, grey controller with a green light and cable loops under the plate, brass pulley with a webbed link low on
 *   each side, silver bent trays on the bumper at the shooter corners (E8vOusF, UrV2T0c).
 * - Cover: opaque red-orange plush cloth with a black edge, bulging over the load (UrV2T0c).
 * - Capacity about 80 FUEL and rate: see the config entry.
 * S26-A000 (the supplied CAD) holds the sliding box and pickup only. Everything else is drawn from the photos, so its
 * sizes are [EST]; the full assembly is on Onshape but can't be exported without an account.
 * Ball path (CD 522887, "active wall in front of the shooter tower"): pickup roller, floor, up the face of the red
 * roller wall, over the flywheel, under the hood rollers. The CAD origin is shifted 12 in to sit over the chassis.
 */
const TRAVEL = .343;
const SIDE_LEFT: SignItem[] = [
  { shape: 'box', x: -.175, y: .135, h: .042, w: .042 }, { t: 'MOUNTAINVIEW', x: -.055, y: .143, h: .024, w: .17 }, { t: 'BUILDING GROUP', x: -.075, y: .118, h: .013, w: .13, style: '500' },
  { shape: 'ring', x: .19, y: .125, h: .075, w: .075, color: '#f4f6fa' }, { t: 'HALL OF FAME', x: .19, y: .125, h: .012, w: .052 },
  { t: 'Brock', x: .185, y: .03, h: .04, w: .12, font: 'Georgia, serif' }, { t: 'University', x: .19, y: .003, h: .013, w: .08, style: '400' },
  { shape: 'bar', x: -.2, y: -.05, h: .09, w: .038 }, { t: 'DSBN', x: -.2, y: -.05, h: .026, w: .085, angle: Math.PI / 2, color: '#26303a', font: 'Georgia, serif' },
  { shape: 'oval', x: -.15, y: -.05, h: .085, w: .045, line: .006 },
  { t: 'ONTARIO', x: -.045, y: -.045, h: .022, w: .085, style: '400' }, { t: 'POWER', x: .045, y: -.045, h: .024, w: .085, style: '900' }, { t: 'GENERATION', x: .035, y: -.072, h: .015, w: .1 },
  { shape: 'triangle', x: .185, y: -.05, h: .03, w: .06 }, { t: 'H', x: .185, y: -.085, h: .045, style: 'italic 900' }, { t: 'GENE HAAS FOUNDATION', x: .185, y: -.12, h: .009, w: .1 },
];
const SIDE_RIGHT: SignItem[] = [
  { shape: 'triangle', x: -.13, y: .13, h: -.055, w: .06, line: .006 }, { shape: 'triangle', x: -.13, y: .137, h: -.026, w: .03 }, { t: 'WALLS BY WALLS', x: -.13, y: .083, h: .02, w: .19 },
  { t: 'BARLOW', x: .1, y: .14, h: .03, w: .15, style: '900' }, { shape: 'ring', x: .21, y: .13, h: .06, w: .06 }, { t: 'L', x: .21, y: .13, h: .026 },
  { t: 'FBT', x: .19, y: .045, h: .04, w: .09, style: '900' }, { t: 'Rotary', x: .0, y: .005, h: .024, w: .08 }, { shape: 'gear', x: .063, y: .006, h: .042, w: .042 }, { t: 'Club of St. Catharines', x: -.012, y: -.018, h: .009, w: .1, style: '400' },
  { shape: 'bar', x: .165, y: -.045, h: .034, w: .14, line: .003 }, { t: '▲ METAL SUPERMARKETS', x: .165, y: -.045, h: .013, w: .125 },
  { t: 'ONTARIO', x: -.15, y: -.08, h: .024, w: .095, style: '400' }, { t: 'POWER', x: -.05, y: -.08, h: .026, w: .095, style: '900' }, { t: 'GENERATION', x: -.06, y: -.11, h: .017, w: .11 },
  { t: 'G', x: .185, y: -.105, h: .035, style: '900' }, { t: 'GO BEYOND', x: .185, y: -.14, h: .012, w: .08 },
];
const END: SignItem[] = [
  { t: 'SIMBOT TIM', x: 0, y: .125, h: .055, w: .4, style: '900', font: '"Arial Black", Impact, sans-serif', angle: -.05 },
  { shape: 'gear', x: -.21, y: -.02, h: .13, w: .13 }, { t: 'WCP', x: -.21, y: -.02, h: .024, w: .07 },
  { shape: 'leaf', x: -.02, y: -.045, h: .15, w: .14 },
  { shape: 'box', x: .165, y: -.04, h: .115, w: .125, line: .007 }, { t: 'gm', x: .165, y: -.028, h: .05, w: .1 }, { shape: 'bar', x: .18, y: -.072, h: .007, w: .045 },
  { t: 'G', x: .285, y: .02, h: .038, style: '900' }, { t: 'GO BEYOND', x: .285, y: -.015, h: .011, w: .075 },
  { t: 'H', x: .285, y: -.09, h: .042, style: 'italic 900' }, { t: 'GENE HAAS', x: .285, y: -.125, h: .01, w: .07 },
];

export function build1114Cad(root: THREE.Group, k: ModelKit, isAnimated: () => boolean): RobotModel {
  const c = k.config, r = k.visual, L = c.frameLength, W = c.frameWidth, bt = c.bumperTop, hw = hardware();
  const db = drivebase(k, { motorRing: 0xb93628 });
  gapBumper(r, c, k.mats.bumper, -1, W / 2 - .1);
  const pivot = articulation(root), slide = pivot('frame', [0, 0, 0]), pickup = pivot('intake', [0, 0, 0]);
  slide.name = 'simbot-slide';
  const tip = new THREE.Object3D(); tip.position.set(-.15445, .085, 0); pickup.add(tip);
  // The box is clear polycarbonate (UrV2T0c, JyscuiL and FvYb4GA, TBA 2026); the export paints it grey.
  for (const name of ['mesh_9', 'mesh_11']) { const o = root.getObjectByName(name); if (o instanceof THREE.Mesh) { o.material = mat(0xdfe8ec, { rough: .15, opacity: .2 }); o.castShadow = false; } }
  const pile = fuel(k, -.325 - TRAVEL, .2, .15, .695, .73, -.325, (x, z) => x < -.02 || Math.abs(z) < .24);

  const dark = mat(0x17191c, { rough: .85 }), silver = mat(0xbdc4cc, { metal: .7 }), red = mat(0xc3242b, { rough: .6 }), orange = mat(0xe0451c, { rough: .5 }), brass = mat(0xc09a42, { metal: .7, rough: .35 }), cord = mat(0x101113, { rough: .9, metal: 0 });
  const clear = mat(0xdfe8ec, { rough: .12, opacity: .16 });
  // ── Cloth cover: tied to the box all round, reaching back to the hood; black binding along the tied edges.
  const cloth = flatNet(r, 0, 1, .692, .7, NET_STYLES['simbot-tim-1114']), CLOTH_END = .1;
  for (const s of [-1, 1]) cyl(slide, .006, .4, cord, -.09, .6955, s * .372, 'x', 8);
  cyl(slide, .006, .742, cord, -.295, .6955, 0, 'z', 8);
  // ── Lettering, on the sliding box.
  sign(slide, .56, .34, { x: -.02, y: .46, z: -.3805, rotY: Math.PI }, SIDE_LEFT, { name: 'simbot-logos-left' });
  sign(slide, .56, .34, { x: -.02, y: .46, z: .3805 }, SIDE_RIGHT, { name: 'simbot-logos-right' });
  sign(slide, .7, .34, { x: -.3065, y: .5, z: 0, rotY: -Math.PI / 2 }, END, { name: 'simbot-logos-end' });

  // ── Shooter tower.
  const x = .27, y = c.launcher.height, width = .63, fx = L / 2 - .026, rx = .115, pz = .338, base = .1;
  const drum = treadDrum(r, .051, width - .03, dark, x, y, 0, { cap: hw.alu, seams: 8, seam: hw.black, shaft: hw.steel });
  for (const s of [-1, 1]) cyl(drum, .062, .009, orange, 0, 0, s * (width / 2 - .008), 'z', 26);
  // Red wall rollers with silver ends, then two more in front of the drum under the top rod.
  const redRoll = (parent: THREE.Object3D, rad: number, px: number, py: number, len = width - .01) => treadDrum(parent, rad, len, red, px, py, 0, { cap: hw.alu, collar: .035, shaft: hw.steel, seams: 5, seam: orange });
  const feeds = [.17, .24, .31, .38, .45, .52, .585].map(h => redRoll(r, .025, .235, h));
  const front = [y - .115, y - .19].map(h => redRoll(r, .022, fx - .012, h));
  cyl(r, .013, .69, hw.steel, fx + .004, y + .062, 0, 'z', 18);
  for (const s of [-1, 1]) {
    const z = s * pz;
    // Punched-tube posts, tied by a mid rail, a lower rail and braces.
    for (const [px, top] of [[fx, y + .062], [rx, y - .08]] as const) {
      bar(r, [px, base, z], [px, top, z], .024, silver);
      rivets(r, line([px, base + .05, z + s * .0125], [px, top - .02, z + s * .0125], 14), 'z', cord, .0035, .003);
    }
    bar(r, [rx, y - .09, z], [fx, y - .09, z], .02, silver); bar(r, [rx, .2, z], [fx, .2, z], .02, silver);
    bar(r, [rx + .01, .4, z], [fx - .09, y - .1, z], .013, silver); bar(r, [rx, .42, z], [rx + .13, .21, z], .013, silver);
    bar(r, [fx, y - .1, z], [fx - .05, y - .2, z], .012, silver);
    // Webbed side plate round the flywheel bearing, sweeping back and up to the hopper.
    const plate: P2[] = [[fx + .006, y + .078], [fx - .02, y + .08], [x + .012, y + .05], [.17, y + .0], [rx - .03, y - .012], [rx - .036, y - .05], [.17, y - .098], [fx - .03, y - .1], [fx + .004, y - .04]];
    webPlate(r, plate, [x, y - .01], silver, s * (width / 2 + .009), { t: .006, ring: .34, web: .13, maxEdge: .075 });
    hw.bearing(r, x, y, s * (width / 2 + .012), .019);
    rivets(r, plate.map(([a, b]) => [a + (x - a) * .05, b + (y - b) * .05, s * (width / 2 + .014)] as P3), 'z', hw.steel, .004, .004);
    for (const f of [...feeds, ...front]) hw.bearing(r, f.position.x, f.position.y, s * (width / 2 + .006), .012);
    // Roller-wall side plate that carries the red stack.
    pocketPlate(r, [[.205, .13], [.262, .13], [.262, y - .06], [.205, y - .06]], [.15, .22, .29, .36, .43, .5].map(h => [[.214, h + .012], [.253, h + .012], [.2335, h + .05]] as P2[]), silver, s * (width / 2 + .003), .004);
    // LED strip: up the post from the tray, then along the lower edge of the side plate to the camera.
    ledStrip(r, [[fx - .055, bt + .02, s * .352], [fx - .055, y - .135, s * .352], [fx - .075, y - .11, s * .352], [.2, y - .1, s * .352], [.13, y - .066, s * .352], [rx - .03, y - .03, s * .352]], 0xffdf9a);
    box(r, .03, y - .11 - bt, .006, silver, fx - .055, (y - .11 + bt) / 2, s * .347); bar(r, [fx - .055, .2, s * .344], [fx, .2, s * .344], .012, silver);
    // Brass pulley, the webbed link beside it, belt and motor.
    const gx = .16, gy = .235, gz = s * .349;
    roundPlate(r, [[gx - .05, gy - .02], [gx + .11, gy - .012], [gx + .11, gy + .012], [gx + .02, gy + .035], [gx - .05, gy + .03]], .015, .005, silver, gz + s * .008, [[[gx + .03, gy - .006], [gx + .085, gy - .004], [gx + .035, gy + .016]], [[gx - .035, gy - .008], [gx - .012, gy - .008], [gx - .024, gy + .016]]]);
    cyl(r, .045, .009, brass, gx, gy, gz, 'z', 28); for (let i = 0; i < 5; i++) { const a = i * Math.PI * .4; cyl(r, .009, .0095, dark, gx + Math.cos(a) * .026, gy + Math.sin(a) * .026, gz + s * .0004, 'z', 10); }
    hw.bearing(r, gx, gy, gz + s * .01); hw.bearing(r, gx + .085, gy, gz + s * .01);
    hw.drive(r, [gx, gy], [.235, .31], s * .333, .024, .016); hw.kraken(r, .2, .165, s * .29, 'z', s); hw.kraken(r, fx - .055, .26, s * .3, 'z', s);
    if (s > 0) { cyl(r, .032, .008, hw.wires.blue, .235, .38, s * .345, 'z', 24); cyl(r, .02, .0085, dark, .235, .38, s * .3455, 'z', 18); hw.drive(r, [.235, .38], [.235, .45], s * .334, .014); }
    // Grey controller with its light, breaker block and looped cables.
    box(r, .075, .045, .016, mat(0x4a4e54, { rough: .5 }), .19, y - .135, s * .343); box(r, .01, .012, .004, mat(0x4dff6a, { emissive: 0x2ad84a }), .175, y - .13, s * .3525); box(r, .06, .02, .02, hw.black, .19, y - .168, s * .343);
    for (const [q, d] of [[0, .055], [.012, .07], [.024, .085]]) hw.cable(r, [[.21 + q, y - .175, s * .35], [.225 + q, y - .2 - d, s * .356], [.185, y - .235 - d, s * .355], [.15 - q, y - .19 - d, s * .355], [.165, y - .16, s * .35]], cord, .0035);
    // Heavy loom down the front post.
    hw.cable(r, [[fx + .012, y + .04, s * .325], [fx + .022, y - .06, s * .325], [fx + .02, y - .25, s * .325], [fx + .014, .22, s * .32], [fx - .02, .12, s * .28]], cord, .011);
    // Bent sheet tray over the bumper corner, on a flange screwed to the frame rail.
    const bx = L / 2 + .045, bz = W / 2 + .045, th = .085;
    box(r, .22, .004, .055, silver, bx - .11, bt + .002, s * (bz - .0275)); box(r, .05, .004, .24, silver, bx - .025, bt + .002, s * (bz - .12));
    pocketPlate(r, [[bx - .27, bt], [bx, bt], [bx, bt + th], [bx - .19, bt + th]], [], silver, s * bz, .003);
    const nose = pocketPlate(r, [[-.24, bt], [0, bt], [0, bt + th], [-.24, bt + th * .55]], [], silver, 0, .003); nose.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2; nose.scale.z = 1; nose.position.set(bx, 0, s * bz);
    box(r, .19, .003, .03, silver, bx - .095, bt + th, s * (bz - .015));
    rivets(r, line([bx - .2, bt + .012, s * (bz + .002)], [bx - .02, bt + .012, s * (bz + .002)], 5), 'z', hw.steel);
    // Fixed clear guide between the box and the tower, seen when the box is out.
    box(r, .17, .4, .003, clear, .03, .4, s * .353).userData.fuelStructure = true; box(r, .025, .05, .02, silver, .1, .24, s * .345); box(r, .025, .05, .02, silver, .1, .57, s * .345);
  }
  // Triangulated cross plate on the hopper side of the tower's top, with the rear LED bar over it.
  const truss = new THREE.Group(); truss.rotation.y = Math.PI / 2; truss.position.set(rx + .125, 0, 0); r.add(truss);
  pocketPlate(truss, [[-.32, .108], [.32, .108], [.32, .142], [-.32, .142]], trussPockets(-.31, .31, .113, () => .138, 12, .004), silver, 0, .004);
  for (const s of [-1, 1]) bar(r, [rx + .125, .125, s * .318], [rx + .125, .125, s * .338], .018, silver);
  // Tall camera housing on one rear corner (robot left, E8vOusF), on a bracket from the side plate.
  {
    const g = new THREE.Group(); g.position.set(rx - .005, y - .03, -.352); r.add(g);
    roundPlate(g, [[-.035, 0], [.035, 0], [.045, .075], [.055, .135], [-.02, .15], [-.03, .08]], .008, .055, hw.black, .02); box(g, .03, .03, .046, dark, .045, .115, .02); cyl(g, .011, .008, hw.wires.blue, .062, .117, .02, 'x', 14); box(g, .05, .03, .02, silver, 0, -.005, .012);
  }
  battery(r, L / 2 - .075, bt - .125, 0, Math.PI / 2); for (const z of [-.16, .16]) controller(r, L / 2 - .07, bt - .11, z);

  // ── Hood: the two hopper-side rollers and their silver arms swing round the flywheel.
  const hood = new THREE.Group(); hood.name = 'cad-hood-pivot'; hood.position.set(x, y, 0); r.add(hood);
  const RELEASE = 64 * Math.PI / 180, arm = (a: number, d: number): P2 => [Math.cos(a) * d, Math.sin(a) * d], hoodAt = [Math.PI / 2 + RELEASE, Math.PI / 2 + RELEASE + .42];
  const hoodRolls = hoodAt.map((a, i) => redRoll(hood, i ? .02 : .026, ...arm(a, i ? .2 : .206), width - .03));
  for (const z of [-1, 1].map(s => s * (width / 2 + .001))) {
    const [a0, a1] = [hoodAt[0] - .16, hoodAt[1] + .12], rim: P2[] = [arm(a0, .045), arm(a0, .235), arm((a0 + a1) / 2, .235), arm(a1, .228), arm(a1, .045)];
    webPlate(hood, rim, arm((a0 + a1) / 2, .12), silver, z, { t: .005, ring: .3, web: .14, maxEdge: .08 });
    for (const [i, a] of hoodAt.entries()) hw.bearing(hood, ...arm(a, i ? .2 : .206), z + Math.sign(z) * .003, .012);
  }
  const bar2 = arm(hoodAt[0] - .14, .228); cyl(hood, .009, width + .004, hw.steel, ...bar2, 0, 'z', 14);

  // Telescoping rails keep the sliding box carried by the frame at full travel.
  const rails = [-.34, .34].map(z => box(r, 1, .02, .02, silver, 0, .195, z));
  for (const z of [-.34, .34]) for (const px of [-.24, .02]) bar(r, [px, .1, z], [px, .195, z], .02, silver);
  let deploy = 0, angle = 0;
  const place = () => {
    slide.position.x = pickup.position.x = -TRAVEL * deploy;
    const hi = .12, lo = -.25 - TRAVEL * deploy; for (const rail of rails) { rail.scale.x = hi - lo; rail.position.x = (hi + lo) / 2; }
    const a = -.292 - TRAVEL * deploy; cloth.position.x = a; cloth.scale.x = CLOTH_END - a;
  };
  place();
  return { replaces: [...replaces, 'bumpers'], lightAt: [fx + .004, y + .1, .32], intakeAnchor: tip,
    // Robot code, AgitateIntake ("moving the intake slide while shooting"): waits 0.65 s, then pulls the slide from 13.5
    // in to 6.3 in. Speed [EST].
    shootIntake: { kind: 'retract', to: .47, after: .65 },
    flow: { intake: () => [point(k, tip, 0, .075), point(k, tip, .1, .14), new THREE.Vector3(-.24, .30, 0)], stow: pile.stow, feed: dumperFeed(r, 'simbot-tim-1114') },
    update(s) {
      db.update(s); deploy = ease(deploy, s.enabled || s.deployed || s.fill > .5 ? s.out ?? 1 : 0, s.dt); pile.update(s.fill, deploy);
      if (!isAnimated()) return;
      place();
      // Hood turns with the launch angle across the shot map [EST travel].
      angle = scoringEase(angle, hoodLive(s) ? THREE.MathUtils.clamp(s.hood, .5, HOOD_SHOT_MAX) - RELEASE : 0, s.dt); hood.rotation.z = angle;
      const shooting = s.enabled && (s.aiming || s.firing > 0), feeding = s.enabled && (s.intaking || s.firing > 0);
      for (const o of hoodRolls) o.rotation.z += (shooting ? 30 : 0) * s.dt;
      drum.rotation.z += (shooting ? 45 : 0) * s.dt;
      for (const o of [...feeds, ...front]) o.rotation.z += (feeding ? 32 : 0) * s.dt;
    } };
}
