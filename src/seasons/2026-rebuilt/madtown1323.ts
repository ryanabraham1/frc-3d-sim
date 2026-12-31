import * as THREE from 'three';
import { approach, bar, box, darkTubeMat, drivebase, dyeRotor, fillBlock, flowAt, hopperStow, jitter, mat, pivot, plate, registerRobotModel, spin, tube, wire, type ModelKit, type RobotAnimState } from '@engine/robot/models';
import { adaptedRotorColumn } from '@engine/robot/adaptedCadParts';
import { belt, fasteners, motor } from '@engine/robot/mechanicalDetail';
import { dyeRotorRate, hoodLive, scoringEase } from '@engine/robot/scoringReadiness';
import { rotorLane } from '@engine/robot/cadRig';
import { hopperNetCeiling } from '@engine/robot/config';
import { pocketPlate } from './teamShooterDetail';
import { FUEL, FUEL_R, knurled, latchDeploy, print, type Print } from './rebuiltParts';

// ── 1323 MadTown Robotics, 2026. Verification checklist (CLAUDE.md "Never model a robot from a guess"):
//    Sources: TBA 2026 studio photos refs/1323-2026 (R6IoG5z: red bumpers, afnr2QW: blue bumpers; both 3/4 views of the
//    intake end with the hopper extended); Chief Delphi "How does 1323 get away with such a complicated robot?"
//    ("turreted dye rotor with a shot blocker"); 2026 Champs match video for the raised blocker.
//      Match form (it differs from the studio photos, and is what is drawn): "Clean Robot Video 4K, 2026 Daly Q87"
//      (youtube JWSHl9DKteo).
//    - Archetype: TURRET on a 16 in bearing (measured in the photo against its camera) near the middle of the robot,
//      over a dye rotor. The shooter is two blue plates leaning back over the flywheel, with a ladder of black knurled
//      hood rollers between them, a belt up the outside of one plate and a black camera on top, looking downrange.
//    - Intake end: the back. The whole end of the hopper slides out over the bumper: smoked sides with FUEL showing
//      through, black pocketed end plates, and in matches a black laser-cut X-braced end plate (six windows round a centre
//      bar, a long slot under them) with a long black roller at its foot and a second on short arms below it.
//    - Fixed end: chamfered corners with black gussets. An open blue lattice triangle runs from the turret bearing out to
//      both front corners with a white light strip across it, on two blue uprights with holes down the front wall.
//    - Hopper: olive-smoked polycarbonate (near black over dark parts, olive where light comes through), black top rail
//      with a row of round holes, black riveted lower rail. White sponsor print, different on each side; WCP and
//      MADTOWN ROBOTICS on the intake end. A black diamond net sags between the bearing and the
//      intake end (drawn by the engine: NET_STYLES 'madtown-2026-1323'); with a big load FUEL stands about one ball above
//      the rim, no more.
//    - FUEL path: over the bumper on the intake rollers, down the sliding end's floor [EST ramp, never visible] onto the
//      turning plate of the dye rotor (Chief Delphi: "turreted dye rotor"), scooped by its hook against the infeed wheel,
//      in through the open side of the column that turns with the plate, up the ramp and tube on the turret axis, and out
//      between the back of the flywheel and the ladder of hood rollers. No photo shows 1323's own column or hook, so they
//      are 604's published CAD at full size [EST]. The hopper is not shaken while shooting: no source shows it.
//    - Not drawn: the split in the front bumper. Capacity and 13 FUEL/s are the existing config [EST: packing real-size FUEL].
//    - Not confirmed: how the hood folds under the TRENCH (it lies back through the bearing here), the linkage
//      inside the shot blocker (only its two end poses and the riser are visible in the GIF).

const LEFT: Print[] = [
  { text: 'WEBELIEVE', u: -.215, v: .235, w: .17, h: .04, font: 'black' }, { text: 'MADERAUNIFIED', u: -.19, v: .205, w: .12, h: .019 },
  { text: 'formlabs', u: -.02, v: .225, w: .13, h: .034 }, { text: 'MADERA', u: -.225, v: .15, w: .095, h: .03, font: 'serif' }, { text: 'DISTRICT FAIR', u: -.225, v: .13, w: .075, h: .013, font: 'serif' },
  { text: 'PG&E', u: -.12, v: .143, w: .055, h: .036 }, { text: 'AT', u: -.03, v: .15, w: .085, h: .06, font: 'black' }, { text: 'METAL FINISHING', u: -.03, v: .115, w: .085, h: .011 },
  { text: 'FAST LEGAL', u: .13, v: .13, w: .12, h: .025, font: 'serif' }, { text: '— GROUP —', u: .13, v: .11, w: .08, h: .015, font: 'serif' }, { text: 'fabworks.', u: -.2, v: .087, w: .14, h: .034 },
  { text: 'Star✦Finishes', u: .05, v: .07, w: .17, h: .03 }, { text: 'Greater Madera Kiwanis Club', u: -.14, v: .043, w: .23, h: .017 }, { text: 'Madera Breakfast Lions', u: -.16, v: .022, w: .19, h: .017 },
  { text: 'Madera Evening Lions', u: .09, v: .04, w: .17, h: .017 }, { text: 'Tesei Family', u: .06, v: .02, w: .1, h: .017 }, { text: 'WCP', u: .24, v: .04, w: .055, h: .03, font: 'black' },
];
const RIGHT: Print[] = [
  { text: 'WEBELIEVE', u: -.16, v: .225, w: .18, h: .042, font: 'black' }, { text: 'MADERAUNIFIED', u: -.13, v: .193, w: .12, h: .019 },
  { text: 'STREAMLINE 3D', u: -.17, v: .172, w: .15, h: .02 }, { text: 'PMMI', u: -.22, v: .13, w: .07, h: .035, font: 'black' }, { text: 'ADCO', u: -.09, v: .13, w: .12, h: .04, font: 'black' }, { text: 'evapco', u: .16, v: .175, w: .13, h: .036, font: 'black' },
  { text: 'B-K LIGHTING', u: .1, v: .1, w: .16, h: .026, font: 'black' }, { text: 'fabworks.', u: -.19, v: .075, w: .14, h: .034 }, { text: 'Madera Kiwanis Club', u: -.17, v: .04, w: .17, h: .017 },
  { text: 'Madera Sunrise Rotary', u: -.17, v: .02, w: .17, h: .017 }, { text: 'Madera Rotary Foundation', u: .08, v: .062, w: .19, h: .016 }, { text: 'Zaks Enterprises', u: .06, v: .043, w: .12, h: .016 },
  { text: 'WCP', u: .25, v: .06, w: .055, h: .03, font: 'black' },
];
/** Ø16 in turret bearing with a blue gear, and the leaning roller-ladder shooter that turns on it. Turret +x shoots. */
function ladderShooter(t: THREE.Object3D, ringY: number, blue: THREE.Material, black: THREE.Material) {
  const alloy = mat(0xaab1b8, { metal: .8, rough: .32 }), rubber = mat(0x17191b, { rough: .9 }), grip = mat(0x2a2d30, { rough: .8 });
  const root = new THREE.Group();
  root.name = 'madtown-ladder-shooter';
  root.userData.fuelStructure = true;
  t.add(root);
  // Rotating black race, bolted down all round.
  const race = new THREE.Shape(); race.absarc(0, 0, .2, 0, Math.PI * 2, false);
  const bore = new THREE.Path(); bore.absarc(0, 0, .163, 0, Math.PI * 2, true); race.holes.push(bore);
  const raceMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(race, { depth: .008, bevelEnabled: false, curveSegments: 40 }), black);
  raceMesh.rotation.x = -Math.PI / 2; raceMesh.position.y = ringY - .008; root.add(raceMesh);
  const flat = new THREE.Group(); flat.rotation.x = -Math.PI / 2; flat.position.y = ringY + .001; root.add(flat);
  fasteners(flat, Array.from({ length: 18 }, (_, i) => [Math.cos(i * Math.PI / 9) * .182, Math.sin(i * Math.PI / 9) * .182] as [number, number]), 0);
  // The flywheel hangs in the bearing on two blue plates that sweep up and back.
  const F: [number, number] = [.1, ringY - .062], wheelR = .05, rb = wheelR + FUEL_R - .012, plateZ = .1;
  const cheek: [number, number][] = [[F[0] - .13, ringY - .1], [F[0] + .075, ringY - .1], [F[0] + .085, ringY - .06], [F[0] + .075, ringY], [F[0] - .15, ringY], [F[0] - .155, ringY - .03]];
  for (const sz of [-1, 1]) {
    pocketPlate(root, cheek, [
      [[F[0] - .12, ringY - .088], [F[0] - .06, ringY - .088], [F[0] - .125, ringY - .038]],
      [[F[0] - .05, ringY - .085], [F[0] - .035, ringY - .05], [F[0] - .11, ringY - .028]],
      [[F[0] + .04, ringY - .088], [F[0] + .066, ringY - .088], [F[0] + .072, ringY - .062]],
    ], blue, sz * plateZ, .006);
    // Feet spread the load of the cheeks onto the race.
    box(root, .32, .006, .03, blue, 0, ringY + .001, sz * (plateZ + .014));
    fasteners(root, [[F[0] - .13, ringY - .02], [F[0] + .06, ringY - .02], [F[0] - .02, ringY - .015]], sz * (plateZ + .005));
    motor(root, F[0], F[1], sz * (plateZ + .04), 0x2d6fe0);
  }
  const fly = new THREE.Group(); fly.position.set(F[0], F[1], 0); fly.userData.flowSpinAxis = 'z'; fly.name = 'madtown-flywheel'; root.add(fly);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, 2 * plateZ + .02, 6), alloy); shaft.rotation.x = Math.PI / 2; fly.add(shaft);
  for (const z of [-.063, -.021, .021, .063]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, .034, 24), rubber); w.rotation.x = Math.PI / 2; w.position.z = z; fly.add(w);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(.021, .021, .038, 12), blue); h.rotation.x = Math.PI / 2; h.position.z = z; fly.add(h);
    box(fly, .08, .008, .036, alloy, 0, 0, z);
  }
  // Front cross box with the heat-sink housing the photos show low in the bearing.
  box(root, .05, .05, .1, black, F[0] + .072, ringY - .045, 0);
  for (let i = 0; i < 6; i++) box(root, .004, .046, .096, grip, F[0] + .098 + (i % 2) * .001, ringY - .045, -.04 + i * .016).scale.z = .08;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(.011, .011, .01, 16), alloy); lens.rotation.z = Math.PI / 2; lens.position.set(F[0] + .1, ringY - .04, 0); root.add(lens);
  // Hood ladder: two leaning blue plates and four knurled rollers on the ball's arc, all turning about the flywheel.
  const hood = new THREE.Group(); hood.name = 'madtown-hood-ladder'; hood.userData.hood = true; hood.userData.hoodRotor = hood; hood.position.set(F[0], F[1], 0); root.add(hood);
  const track = rb + FUEL_R, R = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
  const stations = [.05, .3, .56, .8], rollers: THREE.Group[] = [];
  const outer = stations.map(a => R(a, track + .042)), inner = [...stations].reverse().map(a => R(a, track + .004));
  const ladder: [number, number][] = [R(-.06, track + .01), R(-.05, track + .05), ...outer, R(.93, track + .03), R(.92, track + .006), ...inner];
  // A straight brace carries each side of the ladder down to the flywheel axis it swings on.
  const brace: [number, number][] = [[-.02, -.012], [.02, -.012], R(.16, track + .012), R(.3, track + .012)], brace2: [number, number][] = [[-.014, .012], [.012, -.018], R(.7, track + .012), R(.86, track + .012)];
  for (const sz of [-1, 1]) {
    const z = sz * (plateZ - .011);
    pocketPlate(hood, ladder, [], blue, z, .005);
    pocketPlate(hood, brace, [[R(.1, .05), R(.17, track - .015), R(.26, track - .012), R(.42, .05)]], blue, z, .005);
    pocketPlate(hood, brace2, [], blue, z + sz * .003, .004);
    fasteners(hood, stations.map(a => R(a, track + .02)), z + sz * .005);
  }
  stations.forEach((a, i) => {
    const r = i === 0 ? .018 : .014, [x, y] = R(a, track + r - .004);
    const g = knurled(hood, r, 2 * plateZ - .034, rubber, grip, x, y);
    if (i === 0) { const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(r + .006, r + .006, .055, 18), grip); sleeve.rotation.x = Math.PI / 2; g.add(sleeve); }
    rollers.push(g);
  });
  belt(hood, R(.05, track + .014), R(.56, track + .01), plateZ + .002, .012);
  belt(hood, [0, 0], R(.56, track + .01), plateZ + .002, .014);
  // Camera on two ears past the top roller.
  const eye = new THREE.Group(); { const [x, y] = R(.09, track + .063); eye.position.set(x, y, 0); eye.rotation.z = .09 - Math.PI / 2; } hood.add(eye);
  box(eye, .036, .05, .09, black); for (let i = 0; i < 5; i++) box(eye, .004, .004, .084, grip, .019, -.018 + i * .009, 0);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .008, 18), mat(0x0a0d12, { metal: .4, rough: .1 })); glass.rotation.z = Math.PI / 2; glass.position.set(.022, 0, 0); eye.add(glass);
  for (const z of [-.034, .034]) { const screw = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, .006, 8), mat(0xc9a227, { metal: .8, rough: .3 })); screw.rotation.z = Math.PI / 2; screw.position.set(.02, .018, z); eye.add(screw); }
  for (const sz of [-1, 1]) box(eye, .02, .06, .004, blue, -.004, -.018, sz * .048);
  wire(hood, [[...R(.12, track + .05), .05], [...R(.4, track + .05), .075], [...R(.8, track + .03), .08], [...R(.95, track - .03), .07]], 0xb51f24, .0016);
  wire(hood, [[...R(.12, track + .05), .044], [...R(.42, track + .053), .07], [...R(.8, track + .034), .075], [...R(.95, track - .03), .066]], 0x111214, .002);
  // `lip` is the angle of the top roller: FUEL leaves square to it.
  const STOW = Math.PI * .97;
  let lip = STOW, speed = 0;
  hood.rotation.z = lip;
  return {
    flywheel: fly, root,
    path: () => { const at = (a: number) => new THREE.Vector3(F[0] + rb * Math.cos(a), F[1] + rb * Math.sin(a), 0); return [at(Math.PI * 1.12), at(Math.PI), at((Math.PI + lip) / 2), at(lip)]; },
    update(s: RobotAnimState) {
      lip = scoringEase(lip, hoodLive(s) ? Math.PI / 2 + THREE.MathUtils.clamp(s.hood, .5, 1.3) : STOW, s.dt);
      hood.rotation.z = lip;
      speed = scoringEase(speed, s.enabled && hoodLive(s) ? 65 : 0, s.dt);
      spin(fly, -speed, s.dt);
      for (const r of rollers) spin(r, speed * 1.8, s.dt);
    },
  };
}

registerRobotModel('madtown-2026-1323', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop;
  const side = k.groundSide, front = -side; // the fixed end is opposite the intake
  const blue = mat(0x1d45d8, { metal: .55, rough: .36 });
  const black = mat(0x141517, { metal: .3, rough: .42 }), tubeBlack = darkTubeMat(0x17181b), knurl = mat(0x26282b, { rough: .75 });
  const smoke = mat(0x25241a, { opacity: .52, metal: .05, rough: .08 }), drum = mat(0x141618, { rough: .85 }), endBlack = mat(0x1d1c12, { metal: .1, rough: .35 });
  const alloy = mat(0xb9bfc5, { metal: .8, rough: .3 }), screw = mat(0x3a3d42, { metal: .6, rough: .4 });
  const db = drivebase(k, { motorRing: 0x2d6fe0 });

  // ── Fixed box: panels follow the chamfered outline; the intake end stays open.
  const hx = L / 2 - .006, hz = W / 2 - .008, cut = .085, y0 = bt + .004, rim = H - .004;
  const wall = (a: [number, number], b: [number, number], name?: string) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), g = new THREE.Group();
    g.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
    g.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (name) g.name = name;
    k.visual.add(g);
    box(g, len, rim - y0, .004, smoke, 0, (rim + y0) / 2, 0);
    // Upper rail: black angle with a row of round holes; lower rail: riveted strip.
    const n = Math.floor((len - .04) / .046), holes = Array.from({ length: n }, (_, i) => [-(n - 1) * .023 + i * .046, rim - .034, .0165] as [number, number, number]);
    plate(g, [[-len / 2, rim - .066], [len / 2, rim - .066], [len / 2, rim], [-len / 2, rim]], .004, black, -.005, holes);
    box(g, len, .004, .024, black, 0, rim + .001, -.01);
    box(g, len, .022, .008, black, 0, y0 + .011, 0);
    const bolts: [number, number][] = [];
    for (let i = 0; i <= Math.round(len / .035); i++) bolts.push([-len / 2 + .008 + i * (len - .016) / Math.round(len / .035), y0 + .012]);
    fasteners(g, bolts, .006, screw);
    const top: [number, number][] = [];
    for (let i = 0; i <= Math.round(len / .11); i++) top.push([-len / 2 + .015 + i * (len - .03) / Math.round(len / .11), rim - .058]);
    fasteners(g, top, .004, screw);
    return g;
  };
  // Each wall's local +z faces out of the robot.
  const F = front * hx, C = front * (hx - cut), B = side * hx;
  if (front > 0) { wall([B, hz], [C, hz]); wall([C, -hz], [B, -hz]); wall([F, hz - cut], [F, -hz + cut]); wall([C, hz], [F, hz - cut]); wall([F, -hz + cut], [C, -hz]); }
  else { wall([C, hz], [B, hz]); wall([B, -hz], [C, -hz]); wall([F, -hz + cut], [F, hz - cut]); wall([F, hz - cut], [C, hz]); wall([C, -hz], [F, -hz + cut]); }
  for (const sz of [-1, 1]) {
    // Posts at the open end and the chamfer corners stand on the frame rails.
    for (const x of [B - side * .012, C]) box(k.visual, .02, rim - bt + .02, .02, tubeBlack, x, (rim + bt - .02) / 2, sz * (hz - .014));
    box(k.visual, .02, rim - bt + .02, .02, tubeBlack, F - front * .014, (rim + bt - .02) / 2, sz * (hz - cut));
    // Triangular corner gusset on top.
    const gusset = pocketPlate(k.visual, [[C - front * .07, -sz * (hz - .006)], [C, -sz * (hz - .006)], [F - front * .004, -sz * (hz - cut)], [F - front * .004, -sz * (hz - cut - .05)]],
      [[[C - front * .035, -sz * (hz - .017)], [C - front * .004, -sz * (hz - .017)], [F - front * .02, -sz * (hz - cut)]]], black, 0, .005);
    gusset.rotation.x = -Math.PI / 2; gusset.position.y = rim + .005;
  }
  print(k.visual, LEFT, (u, v) => [-u, y0 + .012 + v, -hz - .009], Math.PI);
  print(k.visual, RIGHT, (u, v) => [u, y0 + .012 + v, hz + .009], 0);

  // ── Open blue lattice triangle from the bearing out to both front corners, standing on two blue uprights.
  const deckY = H - .034, ringR = .212;
  const deck = new THREE.Group(); deck.name = 'madtown-lattice-deck'; deck.rotation.x = -Math.PI / 2; deck.position.y = deckY; k.visual.add(deck);
  const beam = front * (hx - .03), tie = front * .06, wide = hz - cut * .75;
  const rib = (a: [number, number], b: [number, number], w = .007) => bar(deck, [a[0], a[1], .005], [b[0], b[1], .005], w, blue);
  const seat = (z: number): [number, number] => [front * Math.sqrt(Math.max(0, ringR * ringR - z * z)), z]; // on the bearing seat
  for (const sz of [-1, 1]) {
    rib([tie, sz * .2], [beam, sz * wide], .014);
    rib([front * hx * .8, sz * (hz - .02)], [beam, sz * wide], .012);
    // Second chord and zigzag, as on the machined edge.
    rib(seat(sz * .16), [beam - front * .045, sz * (wide - .07)], .008);
    let prev: [number, number] = [tie, sz * .2];
    for (let i = 1; i <= 6; i++) {
      const t = i / 7, o: [number, number] = [tie + (beam - tie) * t, sz * (.2 + (wide - .2) * t)], q = seat(sz * .16), n: [number, number] = [q[0] + (beam - front * .045 - q[0]) * t, sz * (.16 + (wide - .23) * t)];
      const next = i % 2 ? n : o; rib(prev, next); prev = next;
    }
  }
  rib([beam, -wide], [beam, wide], .014); rib([beam - front * .045, -wide + .07], [beam - front * .045, wide - .07], .009);
  for (let i = 0; i < 12; i++) {
    const at = (j: number): [number, number] => j % 2 ? [beam - front * .045, (j / 12 * 2 - 1) * (wide - .07)] : [beam, (j / 12 * 2 - 1) * wide];
    rib(at(i), at(i + 1));
  }
  for (let i = 0; i < 28; i++) { const a = i * Math.PI / 14, b = a + Math.PI / 14; rib([Math.cos(a) * ringR, Math.sin(a) * ringR], [Math.cos(b) * ringR, Math.sin(b) * ringR], .009); }
  // The light strip lies across the front of the lattice.
  const strip = box(deck, .008, 2 * wide - .06, .005, mat(0xeaf0ff, { emissive: 0xbfd0ff, rough: .5 }), beam - front * .022, 0, .013); strip.userData.noShadow = true;
  // Two uprights with a row of holes on the front wall carry the lattice down to the frame.
  for (const sz of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(F + front * .006, 0, sz * .062); g.rotation.y = front * Math.PI / 2; k.visual.add(g);
    plate(g, [[-.019, bt - .02], [.019, bt - .02], [.019, H - .01], [-.019, H - .01]], .012, blue, 0, Array.from({ length: 8 }, (_, i) => [0, bt + .03 + i * (H - bt - .07) / 7, .0045] as [number, number, number]));
    fasteners(g, [[-.01, bt + .012], [.01, bt + .012], [-.01, H - .03], [.01, H - .03]], .008, screw);
    box(k.visual, .05, .014, .03, blue, F - front * .02, H - .026, sz * .062);
  }
  box(k.visual, .02, .02, 2 * (hz - cut), tubeBlack, F - front * .014, deckY - .012, 0); // the lattice bolts to this cross tube
  // Stationary gear and bearing seat all the way round, carried across the open side by a black cross tube.
  const teeth: [number, number][] = [], T = 120;
  for (let i = 0; i < T * 2; i++) { const a = i * Math.PI / T, r = i % 2 ? .211 : .2045; teeth.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const gear = new THREE.Shape(teeth.map(p => new THREE.Vector2(...p))); const eyeHole = new THREE.Path(); eyeHole.absarc(0, 0, .176, 0, Math.PI * 2, true); gear.holes.push(eyeHole);
  const gearMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(gear, { depth: .008, bevelEnabled: false, curveSegments: 32 }), blue);
  gearMesh.rotation.x = -Math.PI / 2; gearMesh.position.y = H - .024; gearMesh.name = 'madtown-turret-gear'; k.visual.add(gearMesh);
  for (const sz of [-1, 1]) {
    bar(k.visual, [side * .04, H - .036, sz * .196], [side * .04, H - .036, sz * (hz - .01)], .02, tubeBlack);
    motor(k.visual, front * .19, H - .1, sz * .2, 0x2d6fe0);
  }

  // ── Dye rotor and the column that lifts FUEL into the bearing.
  // The plate lies low between the swerve modules, just over the belly pan. [EST height]
  const COLUMN = .974; // 604's column, a real FUEL tube, at full size
  const tx = 0, rr = Math.min(L, W) * .41, dyeY = .085;
  const dye = dyeRotor(k.visual, { x: 0, y0: dyeY, R: rr, wallH: .09, towerX: tx, towerR: .085, towerTop: H - .12, plate: black, accent: blue, motors: 0, guide: false });
  const column = adaptedRotorColumn(dye.floor, { x: tx, y0: 0, top: H - .108 - dyeY, radius: COLUMN * .116, color: 0x1d45d8 });
  if (column) dye.tower.visible = false;
  k.turret.position.set(tx, H - .07, 0);
  const sh = ladderShooter(k.turret, .062, blue, black);

  // ── Hopper end that slides out over the bumper with the intake on it.
  const slide = new THREE.Group(); slide.name = 'sliding-hopper'; k.visual.add(slide);
  const E = .3, xi = side * (hx - E), xe = side * (hx - .012), ez = hz - .02, sy0 = bt + .035, sTop = H - .016;
  const travel = c.bumperThickness + c.intake.reach - .02;
  for (const sz of [-1, 1]) {
    box(slide, E - .012, sTop - sy0, .004, smoke, (xi + xe) / 2, (sTop + sy0) / 2, sz * ez);
    box(slide, E, .004, .024, black, (xi + xe) / 2, sTop, sz * (ez - .01));
    box(slide, E, .03, .006, black, (xi + xe) / 2, sTop - .016, sz * (ez - .004));
    box(slide, E, .026, .012, tubeBlack, (xi + xe) / 2, sy0 + .012, sz * (ez - .002));
    // Slide rail fixed inside the box, so the end stays carried at full extension.
    box(k.visual, .3, .018, .008, alloy, side * (hx - .16), sy0 + .012, sz * (hz - .01));
    // Bone-shaped end plate: tall at the panel, sweeping down to the intake pivot.
    const z = sz * (ez + .006), px = (d: number) => xe - side * d;
    pocketPlate(slide, [[px(0), sTop - .01], [px(.016), sTop - .012], [px(.05), sTop - .1], [px(.085), sTop - .155], [px(.14), sTop - .185], [px(.148), sTop - .215], [px(.12), sTop - .238], [px(.1), sy0 - .02], [px(0), sy0 - .02]],
      [[[px(.014), sTop - .07], [px(.03), sTop - .09], [px(.05), sTop - .135], [px(.014), sTop - .15]], [[px(.075), sTop - .175], [px(.118), sTop - .195], [px(.075), sTop - .235]], [[px(.016), sTop - .17], [px(.058), sTop - .175], [px(.05), sTop - .23], [px(.016), sTop - .23]]], black, z, .006);
    fasteners(slide, [[px(.008), sTop - .02], [px(.008), sTop - .2], [px(.06), sTop - .155], [px(.13), sTop - .2], [px(.03), sy0 + .01], [px(.09), sy0 + .01]], z + sz * .004, screw);
    for (const [d, dy, r, m] of [[.128, -.205, .02, black], [.07, -.25, .017, knurl], [.17, -.262, .014, alloy]] as const) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .008, 22), m); cap.rotation.x = Math.PI / 2; cap.position.set(px(d), sTop + dy, z + sz * .006); slide.add(cap);
    }
  }
  // The end plate is also the SHOT BLOCKER (GIF in Chief Delphi topic 511632, post 372): it rides up on a smoked riser
  // and tips out flat over the neighbour, hinged along its top edge, with a small tab standing up at each corner.
  const b = c.shotBlocker!, lift = pivot(slide, xe, sTop); lift.name = 'madtown-blocker-lift';
  const panel = new THREE.Group(); panel.name = 'madtown-blocker-shield'; lift.add(panel);
  // X-braced end plate: six windows round a centre bar, and a long slot under them.
  const endPlate = new THREE.Group(); endPlate.name = 'madtown-x-plate'; endPlate.position.y = -sTop; endPlate.rotation.y = side * Math.PI / 2; panel.add(endPlate);
  {
    const w = ez, h0 = sy0 + .004, h1 = sTop - .004, inner = w - .062, lo = h0 + .045, hi = h1 - .03, mid = lo + (hi - lo) * .46, g = .011, holes: [number, number][][] = [];
    for (const s of [-1, 1]) {
      holes.push([[s * .016, hi], [s * (inner - .05), hi], [s * .016, mid + .05]]);
      holes.push([[s * inner, hi - .02], [s * inner, mid + g], [s * .085, mid + g]]);
      holes.push([[s * .016, lo], [s * (inner - .05), lo], [s * .016, mid - .05]]);
      holes.push([[s * inner, lo + .02], [s * inner, mid - g], [s * .085, mid - g]]);
      holes.push([[s * (w - .036), h1 - .07], [s * (w - .012), h1 - .07], [s * (w - .012), h1 - .12], [s * (w - .036), h1 - .12]]);
    }
    pocketPlate(endPlate, [[-w, h0], [w, h0], [w, h1], [-w, h1]], holes.map(q => q[0][0] * q[1][1] - q[1][0] * q[0][1] > 0 ? q : [...q].reverse()), endBlack, 0, .005);
    const edge: [number, number][] = [];
    for (let i = 0; i <= 14; i++) edge.push([-w + .012 + i * (2 * w - .024) / 14, h1 - .008], [-w + .012 + i * (2 * w - .024) / 14, h0 + .012]);
    fasteners(endPlate, edge, .004, screw);
  }
  box(slide, .024, .004, 2 * ez, black, xe - side * .01, sTop, 0);
  box(slide, .006, .02, 2 * ez, black, xe, sTop - .01, 0);
  box(slide, .012, .03, 2 * ez, tubeBlack, xe - side * .004, sy0, 0);
  // Intake: swings down from inside the slide once it is clear of the frame.
  const arm = pivot(slide, xe - side * .05, sy0 + .005); arm.name = 'madtown-intake-arm';
  const w = 2 * ez - .05, ix = side * .062, iy = -.062;
  const mainRoller = knurled(arm, .03, w - .07, drum, knurl, ix, iy), lowRoller = knurled(arm, .02, w - .02, drum, knurl, side * .012, iy - .05), kick = knurled(arm, .02, w - .02, drum, knurl, -side * .03, .005);
  for (const sz of [-1, 1]) {
    pocketPlate(arm, [[side * .085, iy - .02], [side * .095, iy + .012], [side * .06, iy + .045], [0, .024], [-side * .05, .024], [-side * .052, -.012], [-side * .012, iy - .035], [side * .0, iy - .07], [side * .024, iy - .07], [side * .032, iy - .035]],
      [[[-side * .025, -.012], [side * .008, -.004], [side * .008, -.05]]], black, sz * (w / 2 + .006), .006);
    for (const dz of [0, .014, .028]) { const o = new THREE.Mesh(new THREE.TorusGeometry(.031, .005, 8, 24), drum); o.position.set(ix, iy, sz * (w / 2 - .012 - dz)); arm.add(o); }
    belt(arm, [ix, iy], [side * .012, iy - .05], sz * (w / 2 + .016), .014);
  }
  tube(arm, [-side * .04, -.004, -w / 2], [-side * .04, -.004, w / 2], .007, alloy);
  motor(arm, -side * .025, .012, w / 2 - .08, 0x2d6fe0);

  // Riser behind the end plate: a smoked panel in a black frame on two rails that telescope out of the box's end.
  for (const sz of [-1, 1]) {
    pocketPlate(panel, [[0, 0], [side * .058, -.004], [side * .05, -.02], [0, -.085]], [], black, sz * (ez - .006), .005);
    box(panel, .012, .3, .012, tubeBlack, -side * .008, -.155, sz * (ez - .02));
  }
  const riser = new THREE.Group(); riser.name = 'madtown-blocker-wall'; lift.add(riser);
  box(riser, .004, b.rise, 2 * ez - .03, smoke, -side * .016, -b.rise / 2, 0);
  for (const y of [-.006, -b.rise + .006]) box(riser, .01, .012, 2 * ez - .03, black, -side * .016, y, 0);
  for (const sz of [-1, 1]) { box(riser, .014, .32, .014, alloy, -side * .026, -.16, sz * (ez - .035)); box(slide, .02, .3, .02, tubeBlack, xe - side * .03, sTop - .16, sz * (ez - .035)); }

  // ── FUEL.
  const net = hopperNetCeiling(c);
  const deckRoof = (x: number, z: number) => Math.hypot(x, z) < ringR + .1 || front * x > .02 ? deckY - .006 : net(x, z);
  Object.assign(deckRoof, { setStretch: net.setStretch });
  k.visual.userData.fuelKeepouts = [{ x: 0, z: 0, radius: .105, bottom: dyeY + .08, top: H - .13 }, { x: 0, z: 0, radius: .13, bottom: H - .13, top: H - .036 }, { x: 0, z: 0, radius: ringR + .04, bottom: H - .06, top: H + .2 },
    // The turret motors hang in the front corners under the bearing deck.
    ...[-1, 1].map(s => ({ x: front * .23, z: s * .23, radius: .1, bottom: H - .2, top: H + .2 }))];
  const fill = fillBlock(k.visual, { x: -front * .02, y0: bt + .03, length: L * .97 - .04, width: W * .95 - .012, height: (c.hopperExpansion?.fullHeight ?? H) - bt - .04, color: FUEL, capacity: c.hopperCapacity, keepouts: k.visual.userData.fuelKeepouts, inside: (x, z) => Math.hypot(x, z) > .13 && front * x + Math.abs(z) < hx + hz - cut, ceiling: deckRoof });
  // A smoked tray in the sliding end takes FUEL off the bumper to the plate's fence. It starts inside the bumper's face: FUEL
  // comes in under the end plate's foot and climbs over the bumper outboard of it. [EST: hidden under FUEL in every photo]
  const RAMP = .2, RAMP_OUT = .135, rampLow = dyeY + .095, rampHigh = bt + .01;
  { const m = box(slide, RAMP - RAMP_OUT, .004, 2 * ez - .03, smoke, xe - side * (RAMP + RAMP_OUT) / 2, rampLow - .003, 0); m.name = 'madtown-ramp'; }
  const slideNet = hopperNetCeiling(c), slideRoof = Object.assign((x: number, z: number) => Math.hypot(x + slide.position.x, z) < ringR + .1 ? deckY - .006 : slideNet(x, z), { setStretch: slideNet.setStretch });
  const slideFill = fillBlock(slide, { x: side * (hx - .14), y0: sy0, length: .27, width: 2 * ez - .02, height: (c.hopperExpansion?.fullHeight ?? H) - sy0 - .01, color: FUEL, capacity: c.hopperCapacity, ceiling: slideRoof });
  k.visual.add(slide); // after the main bin: an empty hopper is measured by its first bin, not by the sliding end
  const floorAt = (x: number, z: number) => { const d = side * x - .316; return d > 0 ? Math.min(rampHigh, rampLow + d * (rampHigh - rampLow) / RAMP) : Math.hypot(x, z) > rr ? dyeY + .092 : dyeY + .004; };
  k.visual.getObjectByName('hopper-fuel-pile')!.userData.fuelFloor = floorAt;
  // The net is tied from the bearing to the sliding end's top rail.
  const area = { cx: 0, sx: 0, sz: ez };
  const profile = { rim, area, openingRadius: ringR + .004 };
  k.visual.userData.hopperNetProfile = profile;
  const netTo = (out: number) => { const a = side * (hx - .01 + out), z0 = front * .02; area.cx = (a + z0) / 2; area.sx = Math.abs(a - z0) / 2; };
  netTo(0);

  const deploy = { v: 0 }, pile = hopperStow({ x: 0, y0: bt + .03, length: L * .9, width: W * .9, height: H - bt - .04, r: FUEL_R });
  let rotorRate = 0, rollRate = 0;
  // Where FUEL rides on the turning plate, measured on 604's CAD and carried to this column's size: into the pocket
  // between hook and omni wheel, through the column's open side, up its ramp and the tube.
  const lift604 = (H - .108 - dyeY) / .371475;
  const RIDE = [[.202, .23, .15], [.2, .23, .06], [.173, .232, .006], [.12, .232, 0], [.05, .262, .004], [.0254, .34, 0], [.0254, .44, 0]]
    .map(([x, y, z]): [number, number, number] => [tx + (x - .0254) * COLUMN, Math.max(dyeY + .004 + FUEL_R, dyeY + (y - .1524) * lift604), z * COLUMN]);
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [front * L * .43, H + .006, hz * .6],
    mech: { rollers: [], packRadius: .9 }, // a full load is squeezed under the net, as 4414's is
    floorRotor: { node: dye.floor, radius: rr, inward: 0, deck: .005 },
    flow: {
      // Off the carpet on the rollers, under the end plate, up over the bumper and onto the tray.
      intake: () => { const z = jitter(W * .6); return [flowAt(k, mainRoller, side * .02, -.06, z), flowAt(k, slide, xe, sy0 - .078, z), flowAt(k, slide, xe - side * .045, sy0 - .062, z), flowAt(k, slide, xe - side * .11, bt + .092, z), new THREE.Vector3(side * (L / 2 - .05), bt + .09, z * .8)]; },
      stow: pile.stow,
      feed: () => rotorLane([tx, 0], dye.floor.rotation.y, k.turret.rotation.y, RIDE, [[-.008, H - .1], [-.013, H - .07]]),
    },
    update(s) {
      db.update(s);
      pile.setFill(s.fill);
      const d = s.blocker > 0 ? (deploy.v = approach(deploy.v, 0, 9, s.dt)) : latchDeploy(deploy, s), out = THREE.MathUtils.smoothstep(d, 0, .7) * travel;
      slide.position.x = side * out;
      arm.rotation.z = side * -2.35 * (1 - THREE.MathUtils.smoothstep(d, .45, 1)) * -1;
      netTo(out);
      slideFill.set(d > .35 ? s.fill : 0);
      fill.set(s.fill);
      rollRate = approach(rollRate, s.intaking && s.enabled && d > .8 ? 26 : 0, 8, s.dt);
      spin(mainRoller, -side * rollRate, s.dt); spin(lowRoller, -side * rollRate * 1.4, s.dt); spin(kick, -side * rollRate, s.dt);
      rotorRate = dyeRotorRate(rotorRate, s, 8);
      spin(dye.floor, -rotorRate * 1.3, s.dt, 'y'); // clockwise from above: the hook's open end leads
      for (const r of dye.rollers) spin(r, rotorRate * 4, s.dt, 'y');
      sh.update(s);
      column?.update(s);
      // The plate rides up, then tips out flat; the box end is drawn in first (the intake is off while it is up).
      lift.position.y = sTop + (H + b.rise - sTop) * s.blocker;
      panel.rotation.z = side * Math.PI / 2 * THREE.MathUtils.smoothstep(s.blocker, .25, 1);
      riser.visible = s.blocker > .02;
    },
  };
});
