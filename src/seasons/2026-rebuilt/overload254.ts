import * as THREE from 'three';
import { approach, bar, box, darkTubeMat, decal, drivebase, fillBlock, flowAt, hopperStow, jitter, mat, pivot, registerRobotModel, spin, tube, wire, type ModelKit } from '@engine/robot/models';
import { belt, fasteners, motor } from '@engine/robot/mechanicalDetail';
import { HOOD_SHOT_MAX, hoodJoint, hoodLive } from '@engine/robot/scoringReadiness';
import { hopperNetCeiling } from '@engine/robot/config';
import { dumperFeed } from '@engine/robot/dumperLane';
import { pocketPlate, webPlate } from './teamShooterDetail';
import { FUEL, FUEL_R, flywheelSpeed, knurled, print, type Print } from './rebuiltParts';

// ── 254 Overload. Verification checklist (CLAUDE.md "Never model a robot from a guess"):
//    Sources: Chief Delphi "Team 254 Presents: Overload" studio render (refs/254-2026/cd0.jpg, 3/4 view, hopper out);
//    TBA 2026 photos BQxxojQ (side on, driving with a load), OySSYGT (other side), hbaHzV8 (intake end, stowed),
//    5UpB1Jk (pit, stowed, net on top), 72hb2vC (shooter end while firing).
//    - Archetype: FIXED full-width shooter ("dumper") aimed by turning the chassis. No turret.
//    - Scoring end: the front. Lace-pocketed black side plates; a black drum across the top front, a silver disc
//      flywheel with a black three-arm guard below it, silver idlers up the back of the ball lane, a long black roller
//      behind the lane at rim height, a slotted BLUE box tube along the top front edge. FUEL rises behind the flywheel
//      and leaves over the drum (72hb2vC).
//    - Intake end: the back. The rear hopper box telescopes out over the bumper on black gear racks; blue Warren-truss rail
//      under its end panel, a 3 in roller tucked under that, a 2 in roller in blue bearing blocks above it, and a sprung
//      kicker ramp: arms from the rack ends down and inward to the bumper, blue feet back out to a thin bar just off the
//      carpet, BEHIND the main roller (technical binder p13, cd0, BQxxojQ). The bumper lifts it as the box comes in.
//    - Hopper: near-black smoked polycarbonate; a loaded hopper glows olive-yellow through it (BQxxojQ). The floor is
//      eight grey rubber-backed belts on a blue welded frame, hinged at the feeder and lifted by the intake's cam (binder p15). White print, different on each side; NASA and Bellarmine College Preparatory on the end.
//    - Colours: black everything, blue accents, blue / red bumpers with white 254.
//    - Ball path: main roller over the kicker ramp, belt floor sloping down to the front, under the lowest idler (the kicker), up
//      between the idlers and the lower feed rollers (cd0), past the flywheel, over the front drum (72hb2vC). The
//      intake comes in while it shoots, to 3 in from stowed (CD 516252 #113). Feed kicker height, the floor's
//      slope and how far it tilts are [EST]; which end hinges is read from the binder render (motors and bracket).
//    - Capacity: "A net on top stretches to increase capacity from ~50 to ~80" (binder p14). 23 FUEL/s: the team says ~22-24 (CD t/516252 #113).
//    - Not confirmed: how the shot angle changes. Here the long roller behind the lane swings over the drum [EST], which
//      puts it exactly where the photos show it when parked.

const LEFT: Print[] = [
  { text: 'WCP', u: -.12, v: .232, w: .05, h: .03, font: 'black' }, { text: 'GREG & GLORIA SHEAN', u: .025, v: .232, w: .16, h: .026, font: 'black' },
  { text: 'VIVIDHOSTING', u: -.1, v: .18, w: .105, h: .022 }, { text: 'LinkedIn', u: .085, v: .18, w: .075, h: .026, font: 'black' }, { text: 'BOEING', u: -.04, v: .135, w: .09, h: .024, font: 'black' }, { text: 'THE GU FAMILY', u: .075, v: .135, w: .085, h: .019, font: 'black' },
  { text: 'Johnson&Johnson', u: -.085, v: .092, w: .13, h: .022 }, { text: 'MedTech', u: -.12, v: .07, w: .06, h: .02 }, { text: 'NVIDIA', u: .085, v: .078, w: .05, h: .018, font: 'black' },
];
const RIGHT: Print[] = [
  { text: 'fabworks.', u: -.09, v: .232, w: .1, h: .03 }, { text: 'AMEX', u: -.1, v: .186, w: .065, h: .024, font: 'black' }, { text: 'ARTERIS', u: .055, v: .186, w: .08, h: .02 },
  { text: 'INTUITIVE', u: -.09, v: .145, w: .08, h: .018 }, { text: 'Foundation', u: -.09, v: .13, w: .055, h: .012 }, { text: 'ptc', u: .055, v: .142, w: .045, h: .024 },
  { text: 'CodeRabbit', u: -.07, v: .096, w: .1, h: .02, font: 'black' }, { text: 'SOLIDWORKS', u: .075, v: .1, w: .085, h: .016 }, { text: 'Google', u: .03, v: .06, w: .075, h: .026 },
];

registerRobotModel('overload-254', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide;
  const black = mat(0x131417, { metal: .35, rough: .42 }), tubeBlack = darkTubeMat(0x16171a), drumM = mat(0x17191c, { rough: .7 }), knurl = mat(0x2a2d31, { rough: .7 });
  const blue = mat(0x1763e0, { metal: .55, rough: .34 }), alloy = mat(0xb9bfc6, { metal: .85, rough: .26 }), screw = mat(0x3a3d42, { metal: .6, rough: .4 });
  const smoke = mat(0x211e12, { opacity: .4, metal: .05, rough: .07 }), curtain = mat(0xc9cfd6, { opacity: .4, rough: .3, metal: 0 });
  const db = drivebase(k, { motorRing: 0x1763e0 });
  const hx = L / 2, hz = W / 2 - .006, rim = H - .004;

  // ── Shooter across the whole front.
  const D: [number, number] = [hx - .085, H - .062], drumR = .042;             // top drum
  const F: [number, number] = [hx - .08, H - .195], flyR = .066;               // flywheel
  const backX = hx - .322;                                                      // rear column of the ball lane
  // Idlers up the back of the lane (cd0 shows their ends); the lowest is the kicker FUEL is drawn under.
  const IDLERS = [[backX + .012, H - .056, .017], [backX + .022, H - .104, .017], [backX + .022, H - .158, .017], [backX + .021, .301, .018]] as const;
  const cheek: [number, number][] = [[backX, bt - .01], [hx - .008, bt - .01], [hx - .008, H - .03], [hx - .03, H - .004], [hx - .15, H - .004], [hx - .19, H - .09], [backX + .05, H - .09], [backX + .045, H - .004], [backX, H - .004]];
  const shooter = new THREE.Group(); shooter.name = 'overload-shooter'; k.visual.add(shooter);
  for (const sz of [-1, 1]) {
    const z = sz * (hz - .012);
    // Lace plate: pockets fan out from the flywheel bearing, then the fine web in front of the lane.
    webPlate(shooter, cheek, F, black, z, { t: .006, ring: .34, web: .1, maxEdge: .055 }).name = 'overload-side-plate';
    for (const r of [.09, .125, .165, .205]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, .0032, 5, 26, 1.9), black); ring.position.set(F[0], F[1], z + sz * .003); ring.rotation.z = 2.05; shooter.add(ring);
    }
    for (let i = 0; i < 9; i++) { const a = 2.1 + i * .215; bar(shooter, [F[0] + Math.cos(a) * .07, F[1] + Math.sin(a) * .07, z + sz * .003], [F[0] + Math.cos(a + .16) * .205, F[1] + Math.sin(a + .16) * .205, z + sz * .003], .005, black); }
    // Silver disc flywheel end with its three-arm guard.
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(flyR, flyR, .012, 36), alloy); disc.rotation.x = Math.PI / 2; disc.position.set(F[0], F[1], z + sz * .014); shooter.add(disc);
    for (const r of [.03, .046]) { const groove = new THREE.Mesh(new THREE.TorusGeometry(r, .0018, 5, 32), knurl); groove.position.set(F[0], F[1], z + sz * .0205); shooter.add(groove); }
    for (const a of [Math.PI / 2 + .5, -.35, Math.PI + .35]) { const v = Math.cos(a), u = Math.sin(a); bar(shooter, [F[0], F[1], z + sz * .026], [F[0] + v * .085, F[1] + u * .085, z + sz * .02], .013, black); }
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .02, 18), black); boss.rotation.x = Math.PI / 2; boss.position.set(F[0], F[1], z + sz * .024); shooter.add(boss);
    // Drum end cap, idlers up the back of the lane, the small gears that drive them.
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(drumR + .002, drumR + .002, .01, 30), black); cap.rotation.x = Math.PI / 2; cap.position.set(D[0], D[1], z + sz * .012); shooter.add(cap);
    for (const [x, y, r] of IDLERS) {
      for (const [rr, m, dz] of [[r, alloy, .012], [r * .62, black, .0135], [r * .4, alloy, .015]] as const) { const o = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, .012, 22), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, z + sz * dz); shooter.add(o); }
    }
    const teeth: [number, number][] = Array.from({ length: 28 }, (_, i) => { const a = i * Math.PI / 14, r = i % 2 ? .019 : .014; return [backX + .03 + Math.cos(a) * r, H - .188 + Math.sin(a) * r]; });
    pocketPlate(shooter, teeth, [], alloy, z + sz * .012, .006);
    belt(shooter, F, D, z + sz * .008, .02); belt(shooter, [backX + .03, H - .188], [backX + .045, bt + .05], z + sz * .008, .013);
    motor(shooter, hx - .05, bt + .05, z - sz * .13, 0x1763e0); motor(shooter, hx - .05, bt + .05, z - sz * .05, 0x1763e0);
    fasteners(shooter, [[hx - .018, bt + .02], [hx - .018, H - .06], [backX + .012, bt + .03], [backX + .012, H - .02], [hx - .14, bt + .01], [hx - .1, bt + .01]], z + sz * .005, screw);
    // Low smoked guard over the bumper, front to hopper.
    box(k.visual, .39, .1, .004, smoke, hx - .2, bt + .05, sz * (hz + .004));
  }
  // Slotted blue box tube along the top front edge, on two black hangers.
  const top = new THREE.Group(); top.position.set(hx - .034, H - .0125, 0); shooter.add(top);
  const slotShape = new THREE.Shape([[-W / 2 + .02, -.024], [W / 2 - .02, -.024], [W / 2 - .02, .024], [-W / 2 + .02, .024]].map(p => new THREE.Vector2(...(p as [number, number]))));
  const slotN = 6, cell = (W - .06) / slotN;
  for (let i = 0; i < slotN; i++) { const x = -W / 2 + .03 + cell * (i + .5), h = cell * .42; const hole = new THREE.Path([[-h, -.012], [h, -.012], [h, .012], [-h, .012]].map(p => new THREE.Vector2(x + p[0], p[1]))); hole.closePath(); slotShape.holes.push(hole); }
  const slotted = new THREE.ExtrudeGeometry(slotShape, { depth: .003, bevelEnabled: false });
  for (const y of [-.0125, .0065]) { const m = new THREE.Mesh(slotted, blue); m.rotation.set(-Math.PI / 2, 0, Math.PI / 2); m.position.y = y; top.add(m); }
  for (const x of [-.0225, .0225]) box(top, .003, .02, W - .04, blue, x, -.002, 0);
  // Drum and flywheel stack on through shafts, carried by three inner lace plates so the lanes stay straight.
  const drum = knurled(shooter, drumR, W - .06, drumM, knurl, D[0], D[1]);
  const fly = new THREE.Group(); fly.name = 'overload-flywheel'; fly.position.set(F[0], F[1], 0); fly.userData.flowSpinAxis = 'z'; shooter.add(fly);
  const flyGeo = new THREE.CylinderGeometry(flyR - .006, flyR - .006, .032, 26).rotateX(Math.PI / 2), hubGeo = new THREE.CylinderGeometry(.024, .024, .036, 12).rotateX(Math.PI / 2);
  const wheels = 10, flyers = new THREE.InstancedMesh(flyGeo, drumM, wheels), hubs = new THREE.InstancedMesh(hubGeo, alloy, wheels), m4 = new THREE.Matrix4();
  for (let i = 0; i < wheels; i++) { m4.makeTranslation(0, 0, (i - (wheels - 1) / 2) * (W - .09) / wheels); flyers.setMatrixAt(i, m4); hubs.setMatrixAt(i, m4); }
  fly.add(flyers, hubs); tube(fly, [0, 0, -hz + .01], [0, 0, hz - .01], .008, alloy); box(fly, .09, .008, W - .1, alloy);
  for (const z of [-W * .16, W * .16]) {
    webPlate(shooter, [[hx - .135, bt], [hx - .012, bt], [hx - .012, H - .08], [hx - .04, H - .03], [hx - .105, H - .03], [hx - .118, H - .11]], F, black, z, { t: .005, ring: .38, web: .13, maxEdge: .07 });
    // Blue uprights on the front face (72hb2vC).
    box(shooter, .012, H - bt - .05, .03, blue, hx - .012, (H + bt - .04) / 2, z);
  }
  for (const z of [-W * .33, 0, W * .33]) box(shooter, .01, H - bt - .08, .02, tubeBlack, hx - .014, (H + bt - .06) / 2, z);
  box(shooter, .02, .04, W - .04, tubeBlack, hx - .02, bt + .015, 0);
  // Lower feed rollers that lift FUEL off the floor into the lane.
  const idlers = IDLERS.map(([x, y, r]) => knurled(shooter, r, W - .06, drumM, knurl, x, y));
  const feeders = [knurled(shooter, .024, W - .06, drumM, knurl, hx - .115, bt + .05), knurled(shooter, .02, W - .06, drumM, knurl, hx - .1, bt + .125)];
  wire(shooter, [[hx - .03, bt + .02, -.2], [hx - .02, bt + .09, -.16], [hx - .024, bt + .06, -.05], [hx - .02, bt + .12, .05], [hx - .03, bt + .03, .2]], 0xc21f26, .003);
  wire(shooter, [[hx - .03, bt + .03, -.22], [hx - .018, bt + .13, -.1], [hx - .022, bt + .05, .1], [hx - .03, bt + .02, .24]], 0x111214, .0045);
  // Hood: the long roller behind the lane and a second below it, on arms that turn about the drum.
  const hood = new THREE.Group(); hood.name = 'overload-hood-pivot'; hood.userData.hood = true; hood.userData.hoodRotor = hood; hood.position.set(D[0], D[1], 0); shooter.add(hood);
  const track = drumR + 2 * FUEL_R - .014 + .016, at = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
  const lipRoll = knurled(hood, .017, W - .07, drumM, knurl, ...at(0, track)), backRoll = knurled(hood, .012, W - .07, drumM, knurl, ...at(.26, track));
  for (const sz of [-1, 1]) {
    const z = sz * (W / 2 - .027);
    pocketPlate(hood, [at(-.6, .02), at(.6, .02), at(.4, track), at(.34, track + .018), at(0, track + .024), at(-.09, track)], [[at(0, .06), at(.24, .075), at(.25, track - .03), at(.02, track - .03)]], black, z, .005);
  }
  box(hood, .01, .004, W - .08, black, ...at(.16, track + .012), 0).rotation.z = .16 + Math.PI / 2;

  // ── Fixed hopper: smoked walls, roller floor, black corner posts.
  const x1 = backX, x0 = -hx + .006, y0 = bt + .004, wallZ = hz - .012;
  for (const sz of [-1, 1]) {
    box(k.visual, x1 - x0, rim - .012 - y0, .004, smoke, (x0 + x1) / 2, (rim - .012 + y0) / 2, sz * wallZ);
    box(k.visual, x1 - x0, .022, .006, black, (x0 + x1) / 2, rim - .02, sz * wallZ);
    box(k.visual, x1 - x0, .02, .014, tubeBlack, (x0 + x1) / 2, y0 + .008, sz * wallZ);
    fasteners(k.visual, Array.from({ length: 6 }, (_, i) => [x0 + .03 + i * (x1 - x0 - .06) / 5, rim - .02] as [number, number]), sz * (wallZ + .004), screw);
    // Inner bracket plate that carries the slide's pinion (cd0: black pocketed plate low behind the shooter).
    pocketPlate(k.visual, [[x1 - .13, bt - .01], [x1 + .06, bt - .01], [x1 + .06, bt + .07], [x1 + .02, bt + .085], [x1 - .07, bt + .08], [x1 - .13, bt + .03]], [[[x1 - .1, bt + .005], [x1 - .05, bt + .005], [x1 - .055, bt + .06]], [[x1 - .035, bt + .006], [x1 + .04, bt + .006], [x1 - .04, bt + .065]], [[x1 + .045, bt + .015], [x1 + .045, bt + .06], [x1 - .01, bt + .066]]], black, sz * (hz + .01), .006);
  }
  // Hopper floor (binder p15): eight rubber-backed belts on a welded blue frame, carbon tube shafts, tread rollers between
  // the belts at the intake end, two Krakens slung under the feeder end. It hinges at the feeder end.
  const BED = .425, bedR = .019, bedX = x0 + .488, bedY = bt - .057, bedW = W - .07; // 190T of 5 mm belt on 20T pulleys
  const bed = pivot(k.visual, bedX, bedY); bed.name = 'overload-hopper-floor';
  const frameBlue = mat(0x2430c8, { metal: .35, rough: .4 }), beltGrey = mat(0x8b8e92, { metal: 0, rough: .85 });
  const beltZ = Array.from({ length: 8 }, (_, i) => (i - 3.5) * (bedW - .05) / 7);
  const shafts = [0, -BED].map((x, end) => {
    const g = new THREE.Group(); g.position.x = x; bed.add(g);
    const cyl = (rad: number, len: number, m: THREE.Material, z: number, sides = 16) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, sides).rotateX(Math.PI / 2), m); o.position.z = z; g.add(o); };
    cyl(.0127, bedW, tubeBlack, 0);
    for (const z of beltZ) cyl(bedR - .003, .022, black, z, 20);
    if (end) for (let i = 0; i < 7; i++) if (i !== 3) { const r = knurled(g, bedR - .002, (bedW - .05) / 7 - .03, drumM, knurl, 0, 0); r.position.z = (beltZ[i] + beltZ[i + 1]) / 2; }
    return g;
  });
  for (const z of beltZ) for (const y of [bedR - .0015, -bedR + .0015]) box(bed, BED, .003, .015, beltGrey, -BED / 2, y, z);
  for (const x of [-.035, -BED + .035]) box(bed, .012, .006, bedW, frameBlue, x, 0, 0);
  box(bed, BED - .07, .006, .012, frameBlue, -BED / 2, 0, 0);
  for (const s of [-1, 1]) {
    for (const [a, b] of [[-.035, -.11], [-BED + .035, -BED + .11]]) bar(bed, [a, 0, 0], [b, 0, s * bedW / 2], .010, frameBlue);
    // Side plate with the closed cam track the intake's bearing runs in.
    pocketPlate(bed, [[.014, -.014], [.014, .014], [-.10, .012], [-.24, -.004], [-BED - .012, .012], [-BED - .012, -.012], [-.26, -.040], [-.12, -.030]], [[[-.12, -.004], [-.24, -.015], [-.25, -.028], [-.13, -.018]]], frameBlue, s * (bedW / 2 + .004), .006);
    motor(bed, -.075, -.048, s * (bedW / 2 - .055), 0x1763e0);
  }

  // ── Rear box that telescopes over the bumper, with the intake flap under it.
  const slide = new THREE.Group(); slide.name = 'sliding-hopper'; k.visual.add(slide);
  const E = .325, xe = side * (hx - .004), xi = xe - side * E, sTop = H - .002, sy = bt + .045, sz0 = hz - .001, mid = (xi + xe) / 2;
  for (const s of [-1, 1]) {
    box(slide, E, sTop - sy, .004, smoke, mid, (sTop + sy) / 2, s * sz0);
    box(slide, E, .014, .012, black, mid, sTop - .006, s * (sz0 - .004));
    box(slide, .012, sTop - sy, .012, black, xe - side * .006, (sTop + sy) / 2, s * (sz0 - .004));
    // Gear rack and its carrier plate along the foot.
    const rack: [number, number][] = [[xi - side * .1, bt + .03], [xe - side * .07, bt + .03]];
    for (let i = 0; i <= 84; i++) rack.push([xe - side * (.07 + (E + .03) * i / 84), bt + .008 + (i % 2 ? .006 : 0)]);
    pocketPlate(slide, rack, [], black, s * (sz0 + .004), .012);
    pocketPlate(slide, [[xe, bt + .05], [xe, bt - .015], [xe - side * .05, bt - .015], [xe - side * .16, bt + .028], [xe - side * .16, bt + .05]], [], smoke, s * (sz0 + .012), .004);
    // Blue bearing block at the corner.
    box(slide, .05, .055, .016, blue, xe - side * .03, bt + .062, s * (sz0 + .004));
    for (const [r, m, dz] of [[.02, black, .013], [.012, blue, .016], [.006, alloy, .018]] as const) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .008, 18), m); o.rotation.x = Math.PI / 2; o.position.set(xe - side * .03, bt + .062, s * (sz0 + dz)); slide.add(o); }
    fasteners(slide, Array.from({ length: 6 }, (_, i) => [xe - side * (.02 + i * .056), sTop - .012] as [number, number]), s * (sz0 + .004), screw);
    fasteners(slide, Array.from({ length: 6 }, (_, i) => [xe - side * .008, sy + .03 + i * .044] as [number, number]), s * (sz0 + .004), screw);
  }
  box(slide, .004, sTop - sy, 2 * sz0, smoke, xe, (sTop + sy) / 2, 0);
  box(slide, .014, .014, 2 * sz0, black, xe - side * .004, sTop - .006, 0);
  // Blue Warren truss under the end panel.
  const ty0 = bt - .004, ty1 = bt + .046, bays = 9, bay = (2 * sz0 - .02) / bays;
  for (const y of [ty0, ty1]) box(slide, .012, .008, 2 * sz0 - .01, blue, xe, y, 0);
  for (let i = 0; i < bays; i++) { const a = -sz0 + .01 + i * bay; bar(slide, [xe, ty0, a], [xe, ty1, a + bay / 2], .008, blue); bar(slide, [xe, ty1, a + bay / 2], [xe, ty0, a + bay], .008, blue); }
  const endX = xe + side * .004, endRot = side * Math.PI / 2;
  const nasa = decal(slide, 'NASA', { w: .1, h: .1, round: true, background: '#15489c', x: endX, y: sy + .175, z: 0, rotY: endRot, font: '900 78px Arial, sans-serif' }); nasa.renderOrder = 5;
  bar(slide, [endX + side * .001, sy + .15, side * -.055], [endX + side * .001, sy + .215, side * .05], .004, mat(0xd8262f, { rough: .6, metal: 0 }));
  decal(slide, 'Bellarmine College Preparatory', { w: .34, h: .04, x: endX, y: sy + .072, z: 0, rotY: endRot, font: 'bold 25px Georgia, serif' });
  box(slide, .001, .0022, .33, mat(0xeef0f2, { metal: 0, rough: .7 }), endX, sy + .052, 0);
  print(slide, LEFT, (u, v) => [mid - u, sy - .01 + v, -sz0 - .004], Math.PI);
  print(slide, RIGHT, (u, v) => [mid + u, sy - .01 + v, sz0 + .004], 0);
  // Intake (binder p13: 3 in main roller under the truss, 2 in upper roller in the blue bearing blocks, sprung "kicker"
  // ramp below). The ramp hangs from the rack ends: its arms run down and INWARD to an elbow just outside the bumper, and
  // a blue foot turns back out to the thin kicker bar, low behind the main roller. Offsets from the end panel measured on
  // BQxxojQ (side on; bumper height and a FUEL give the scale), then drawn in to this config's reach (12 in past the frame).
  const w = 2 * sz0 - .04, PY = .175;
  const mainRoll = knurled(slide, .038, w, drumM, knurl, xe - side * .040, .193), upper = knurled(slide, .025, w, drumM, knurl, xe - side * .040, .296);
  mainRoll.name = 'overload-main-roller';
  const ramp = pivot(slide, xe - side * .085, PY); ramp.name = 'overload-kicker-ramp';
  const ELBOW: [number, number] = [-side * .092, -.085], KICK: [number, number] = [-side * .046, -.142];
  /** A flat link between two points, `h` wide. */
  const link = (a: [number, number], b: [number, number], h: number, m: THREE.Material, z: number, t: number) => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / d * h, (b[0] - a[0]) / d * h], e = [(b[0] - a[0]) / d * h * .7, (b[1] - a[1]) / d * h * .7];
    pocketPlate(ramp, [[a[0] + n[0] - e[0], a[1] + n[1] - e[1]], [b[0] + n[0] + e[0], b[1] + n[1] + e[1]], [b[0] - n[0] + e[0], b[1] - n[1] + e[1]], [a[0] - n[0] - e[0], a[1] - n[1] - e[1]]], [], m, z, t);
  };
  for (const s of [-1, 1]) { link([0, 0], ELBOW, .017, black, s * (w / 2 - .004), .005); link(ELBOW, KICK, .010, blue, s * (w / 2 - .010), .006); }
  tube(ramp, [...ELBOW, -w / 2], [...ELBOW, w / 2], .0065, tubeBlack);
  const kick = knurled(ramp, .0075, w - .02, drumM, knurl, ...KICK); kick.name = 'overload-kicker-bar';
  for (let i = 0; i < 6; i++) { const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.0092, .0092, .016, 14), alloy); cuff.rotation.x = Math.PI / 2; cuff.position.z = -w / 2 + w * (i + .5) / 6; kick.add(cuff); }
  const sheet = box(ramp, Math.hypot(KICK[0] - ELBOW[0], KICK[1] - ELBOW[1]) - .012, .002, w - .03, curtain, (ELBOW[0] + KICK[0]) / 2, (ELBOW[1] + KICK[1]) / 2, 0);
  sheet.rotation.z = Math.atan2(KICK[1] - ELBOW[1], KICK[0] - ELBOW[0]);

  // ── FUEL.
  const net = hopperNetCeiling(c), laneX = x1 - .01;
  const roof = (x: number, z: number) => x > laneX - .03 ? H - .055 : net(x, z);
  Object.assign(roof, { setStretch: net.setStretch });
  const bx = -L * .12, bl = L * .72;
  const fill = fillBlock(k.visual, { x: bx, y0: bt - .035, length: bl * .97, width: W * .94, height: (c.hopperExpansion?.fullHeight ?? H) - bt + .025, color: FUEL, capacity: c.hopperCapacity, ceiling: roof });
  // The intake's bearing pushes the floor up its cam track as the box comes in (binder p15): the back rises over the folded
  // kicker ramp and the last FUEL runs down to the feeder. FUEL rests on the drawn belts at whatever angle they have.
  const LEVEL = .05, STEEP = .42; // [EST] rest slope; the steep end clears the folded ramp and the upper roller
  let tilt = LEVEL;
  k.visual.getObjectByName('hopper-fuel-pile')!.userData.fuelFloor = (x: number) => {
    const u = bedX - x;
    return u < 0 ? -Infinity : bedY + Math.min(u, BED * Math.cos(tilt)) * Math.tan(tilt) + bedR / Math.cos(tilt);
  };
  const slideFill = fillBlock(slide, { x: mid + side * .01, y0: bt + .055, length: E - .03, width: 2 * sz0 - .03, height: (c.hopperExpansion?.fullHeight ?? H) - bt - .06, color: FUEL, capacity: c.hopperCapacity, ceiling: hopperNetCeiling(c) });
  const area = { cx: 0, sx: 0, sz: wallZ };
  k.visual.userData.hopperNetProfile = { rim: H, area };
  const netTo = (out: number) => { const a = xe + side * out, b = laneX; area.cx = (a + b) / 2; area.sx = Math.abs(a - b) / 2; };
  netTo(0);

  const travel = c.bumperThickness + c.intake.reach - .01;
  // "Sprung down and lifted up by Bumper during retraction" (binder): at each point of the slide, the least angle that
  // keeps the ramp off the bumper and the frame (eased over the first 5 cm, where the foam gives).
  const LIFT = Array.from({ length: 41 }, (_, i) => {
    const px = hx - .089 + travel * i / 40;
    for (let a = 0; a < 1.3; a += .01) {
      let clear = true;
      for (const [p, q] of [[[0, 0], ELBOW], [ELBOW, KICK]] as const) for (let k = 0; k <= 6 && clear; k++) {
        const u = Math.abs(p[0] + (q[0] - p[0]) * k / 6), v = p[1] + (q[1] - p[1]) * k / 6; // u: toward the robot
        const inward = u * Math.cos(a) - v * Math.sin(a), up = u * Math.sin(a) + v * Math.cos(a);
        if (px - inward < hx + c.bumperThickness + .008 && PY + up < Math.min(PY, bt + .012)) clear = false;
      }
      if (clear) return a;
    }
    return 1.3;
  });
  const liftAt = (slid: number) => { const f = THREE.MathUtils.clamp(slid / travel, 0, 1) * 40, i = Math.min(39, Math.floor(f)); return Math.min(LIFT[i] + (LIFT[i + 1] - LIFT[i]) * (f - i), Math.max(0, 39 - f) * .13); };
  const pile = hopperStow({ x: bx, y0: bt - .035, length: bl * .9, width: W * .9, height: H - bt + .035, r: FUEL_R });
  const STOW = Math.PI * .94;
  let out = 0, lip = STOW, roll = 0;
  const tiltHood = hoodJoint('overload-254');
  bed.rotation.z = -LEVEL;
  hood.rotation.z = lip;
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [backX + .02, H + .004, W * .3],
    // "When shooting we only compact to about +3 in of fully stowed" (Torrance, Chief Delphi 516252 #113). Timing [EST].
    shootIntake: { kind: 'retract', to: .076 / travel, after: .3, time: 1.7 },
    flow: {
      // Off the carpet between the main roller and the kicker bar, up the ramp behind the roller, over the bumper.
      intake: () => { const z = jitter(W * .6); return [flowAt(k, slide, xe - side * .06, .08, z), flowAt(k, slide, xe - side * .13, .19, z), flowAt(k, slide, xe - side * .15, .27, z), new THREE.Vector3(side * (hx - .06), bt + .04 + FUEL_R, z * .8)]; },
      stow: pile.stow,
      // Along the roller bed, under the kicker, up between the idlers and the flywheel, out over the drum.
      feed: dumperFeed(k.visual, 'overload-254'),
    },
    update(s) {
      db.update(s);
      pile.setFill(s.fill);
      // Out to collect; drawn back while shooting, so the box squeezes FUEL toward the shooter (shootIntake).
      out = approach(out, s.enabled || s.deployed ? s.out ?? 1 : 0, 4, s.dt);
      const slid = out * travel;
      slide.position.x = side * slid;
      netTo(slid);
      ramp.rotation.z = -side * liftAt(slid);
      tilt = LEVEL + (STEEP - LEVEL) * Math.min(1, liftAt(slid) / .8);
      bed.rotation.z = -tilt;
      const run = s.enabled && (s.intaking || s.firing > 0) ? 1 : 0;
      roll = approach(roll, run * 26, 8, s.dt);
      spin(mainRoll, -side * roll, s.dt); spin(upper, -side * roll * 1.6, s.dt); spin(kick, side * roll, s.dt);
      shafts.forEach(r => spin(r, -roll * .6, s.dt)); feeders.forEach(r => spin(r, s.firing > 0 ? -roll : 0, s.dt)); idlers.forEach(r => spin(r, s.firing > 0 ? roll : 0, s.dt));
      fill.set(s.fill);
      slideFill.set(out > .1 ? s.fill : 0);
      const speed = flywheelSpeed(s);
      spin(fly, -speed, s.dt); spin(drum, -speed, s.dt);
      lip = tiltHood(lip, hoodLive(s) ? Math.PI / 2 + THREE.MathUtils.clamp(s.hood, .5, HOOD_SHOT_MAX) : STOW, s.dt);
      hood.rotation.z = lip;
      spin(lipRoll, speed, s.dt); spin(backRoll, speed, s.dt);
    },
  };
});
