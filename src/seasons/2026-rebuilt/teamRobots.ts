import { bumperNumber } from '@engine/render/bumper';
import { HIGHTIDE_CHAMFER, highTideHopper } from './highTideHopper';
import { highTideShooter, keplerShooter, pocketPlate, xTruss } from './teamShooterDetail';
import { highTideIntake } from './highTideIntake';
import { highTideRotor } from './highTideRotor';
import { dyeRotorRate, scoringApproach } from '@engine/robot/scoringReadiness';
import { cadRebuiltTeamRobots } from './cadTeamRobots';
import { cadBatchRebuiltTeamRobots } from './cadBatchTeamRobots';
import { additionalRebuiltTeamRobots } from './additionalTeamRobots';
import { moreRebuiltTeamRobots } from './moreTeamRobots';
import { dyeFeed, flywheelSpeed, FUEL, FUEL_R, latchDeploy } from './rebuiltParts';
import './madtown1323';
import './overload254';
import './kepler1690';
import './sandspit3476';
import * as THREE from 'three';
import type { TeamRobot } from '@engine/core/season';
import { approach, bar, box, decal, deployableIntake, drivebase, fillBlock, hoodShell, hopperWalls, INTAKE_RUBBER, lattice, mat, pivot, plate, registerRobotModel, roller, spin, tubeMat, bumperRing, darkTubeMat, type ModelKit, type RobotAnimState, type HopperMechanism, columnFeed, dyeRotor, flowAt, hopperStow, jitter, overBumperIntake } from '@engine/robot/models';
import { adaptedDumper, adaptedRotorColumn, adaptedTurretShooter } from '@engine/robot/adaptedCadParts';
import { hoodFor, turretShooter } from '@engine/robot/turretShooter';
import { inch } from '@engine/units';
import { hopperNetCeiling, launcherExitOffsets } from '@engine/robot/config';
import { slidingHopper } from '@engine/robot/slidingHopper';
import { build, INTAKE_RATE_BONUS, INTAKE_RATE_BOOST, MIN_INTAKE_RATE, normalizeRebuiltConfig, setRebuiltAccuracy } from './config';

/**
 * Real 2026 REBUILT robots (docs/ROBOT-ARCHETYPES.md "Real team robots"). Capabilities come from each team's tech
 * binder / Chief Delphi thread; values the teams didn't publish are marked [EST]. Models are simplified.
 */

// ── 4414 HighTide RIPCURRENT. Verification checklist (CLAUDE.md "Never model a robot from a guess"):
//    Sources: TBA 2026 match photos refs/4414-2026 (0DqbRg6: fixed-end corner, mYDBhBN: fixed end straight on);
//    Chief Delphi 520190 Behind the Bumpers thumbnail (sponsor side + deployed extension + net, Champs); CD 519602 tech
//    binder thread (2026.team4414.com); CD 518974 reveal.
//    - Archetype: TURRET ("compact pancake turret built for high speed scoring", BtB 520190; binder "pancake turret")
//      on a centre column over a "dolphin tail dye rotor" (BtB). Trench height, no climber.
//    - Shape: tall full-width box, 25 × 32 in frame, two CHAMFERED corners at the fixed end (bumper and panels both cut,
//      photos; chamfer size derived from the 110 in perimeter, see HIGHTIDE_CHAMFER).
//    - Intake end: the end opposite the fabworks face; a black-framed smoked hopper extension slides out over the intake
//      (BtB photo shows it deployed beyond the sponsor side). Scoring: turret on top, any direction.
//    - Colours (photos): clear smoked polycarbonate with white "fabworks." print on the fixed end, teal X-truss columns at
//      both fixed-end corners and on both chamfer facets, teal rails along that end's top and bottom; darker smoked sponsor
//      panels on the long sides (HAAS, Google, FRCDesign.org, DoDSTEM, Raytheon, RIPCURRENT) with black riveted edges and
//      black top rail; black top deck and black turret; red/blue bumpers, white 4414 on every face.
//    - Net roof: real. The BtB Champs photo shows a black net with FUEL bulging well above the rim, so the stretch-net
//      expansion (57 rigid + 28 stretched = binder's 85) stays.
//    - Not confirmed: the intake-end face of the main box and the second long side (never photographed; modelled open
//      and as a mirror of the sponsor side). Capacity 85 / 15 FUEL/s from the binder as before; speed [EST].
registerRobotModel('ripcurrent-4414', (k: ModelKit) => {
  const c = k.config;
  const L = c.frameLength;
  const W = c.frameWidth;
  const H = c.height;
  const bt = c.bumperTop;
  const teal = mat(0x17a3b3, { metal: 0.5, rough: 0.4 });
  const black = mat(0x16171a, { metal: 0.35, rough: 0.5 });
  // Fixed-end polycarbonate is lightly smoked (FUEL clearly visible); the sponsor sides are darker.
  const smoke = mat(0x1f2428, { opacity: 0.38, metal: 0.1, rough: 0.2 });
  const sponsor = mat(0x15181b, { opacity: 0.66, metal: 0.1, rough: 0.3 });
  const side = k.groundSide;
  const hx=L/2,hz=W/2,cut=HIGHTIDE_CHAMFER;
  const bumperOutline:[number,number][]=[[-hx,-hz],[hx-cut,-hz],[hx,-hz+cut],[hx,hz-cut],[hx-cut,hz],[-hx,hz]];
  if(side>0)for(const p of bumperOutline)p[0]*=-1;
  const db = drivebase(k, { motorRing: 0x17a3b3, outline:bumperOutline });
  const bumper=bumperRing(k,bumperOutline,c.bumperThickness);bumper.name='hightide-chamfered-bumpers';
  for(const z of [-1,1]) {
    const n=bumperNumber(c.teamNumber,c.bumperTop-c.bumperBottom,L*.72,true);
    n.position.set(-side*.04,(c.bumperTop+c.bumperBottom)/2,z*(W/2+c.bumperThickness+.008));
    n.rotation.y=z>0?0:Math.PI;k.visual.add(n);
  }
  for(const end of [-1,1]) {
    const n=bumperNumber(c.teamNumber,c.bumperTop-c.bumperBottom,W*.7,true);
    n.position.set(end*(L/2+c.bumperThickness+.008),(c.bumperTop+c.bumperBottom)/2,0);
    n.rotation.y=end*Math.PI/2;k.visual.add(n);
  }
  const hopH = H - bt - 0.05;
  const outline=highTideHopper(k.visual,L,W,bt,H-.01,side,smoke,teal,black,sponsor);
  k.visual.userData.hopperChamfer=outline;
  const shooterX=L*.05, deck=H-.075;
  k.visual.userData.fuelKeepouts=[
    {x:shooterX,z:0,radius:.075,bottom:bt-.12,top:deck-.035},
    {x:shooterX,z:0,radius:.17,bottom:deck-.035,top:H+.24},
  ];
  const netCeiling=hopperNetCeiling(c);
  const mechanismCeiling=(x:number,z:number)=>Math.hypot(x-shooterX,z)<.245 ? deck-.075 : netCeiling(x,z);
  Object.assign(mechanismCeiling,{setStretch:netCeiling.setStretch});
  const fill = fillBlock(k.visual, { x: 0, y0: bt + 0.03, length: L * 0.97, width: W * 0.97, height: (c.hopperExpansion?.fullHeight ?? H) - bt - .04, color: FUEL, capacity: c.hopperCapacity, keepouts:k.visual.userData.fuelKeepouts, inside: (x,z) => Math.hypot(x-(L*.05),z) > .153 && outline.inside(x,z), ceiling: mechanismCeiling });
  // Dye rotor: pocketed spinning plate in a fenced tub, spiral guide wall into the open tower under the turret.
  const rr = Math.min(L, W) * 0.44;
  const dye = highTideRotor(k.visual, L*.05, bt+.02, rr, H-.08, black, teal);
  const t = k.turret;
  t.position.set(L * 0.05, H - 0.07, 0);
  // Pancake turret: wide black disc with a teal ring, shooter on top.
  const sh = highTideShooter(t,k.visual,shooterX,t.position.y,W);
  // Hopper extension that slides out over the deployed intake: black frame, smoked sides, nearly full height (BtB
  // photo). Stowed it sits inside the open intake end of the main box.
  const tray = new THREE.Group();
  tray.name = 'sliding-hopper';
  k.visual.add(tray);
  const trayH = H - .02 - (bt + .02);
  // Sides, top rails and an outer end wall above the intake mouth; open toward the main hopper and underneath, where
  // the intake ramp lifts FUEL in over the bumper (a closed inner end would wall the extension off from the rotor).
  const trayX = side * (L / 2 - 0.155), mouthTop = bt + .10;
  // Deployed, the extension runs out to the intake: its outer wall stands over the intake's tip (frame edge + bumper +
  // reach), so the load has the whole run over the intake to spread into. [binder: "Extending hopper holds 85+"]
  const trayTravel = c.bumperThickness + c.intake.reach - 0.015;
  for (const sz of [-1, 1]) {
    box(tray, .30, trayH, .008, sponsor, trayX, bt + .02 + trayH / 2, sz * W * .465);
    box(tray, .30, .05, .006, black, trayX, bt + .045, sz * (W * .465 + .004));
    box(tray, .30, .018, .018, black, trayX, bt + .02 + trayH, sz * W * .465);
    box(tray, .022, trayH, .022, black, trayX + side * .15, bt + .02 + trayH / 2, sz * W * .465);
  }
  box(tray, .008, bt + .02 + trayH - mouthTop, W * .93, sponsor, trayX + side * .15, (mouthTop + bt + .02 + trayH) / 2, 0).name = 'hightide-extension-end-wall';
  box(tray, .018, .018, W * .93, black, trayX + side * .15, bt + .02 + trayH, 0);
  // Hopper floor around the dye rotor: a funnel falling from the walls to the rotor's lip, so FUEL in the corners rolls
  // onto the plate. [EST: the binder shows the rotor filling the floor; the corners outside its circle need a floor]
  const rotorR = Math.min(L, W) * .44 + .012;
  const floorShape = new THREE.Shape(outline.points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const hole = new THREE.Path(); hole.absarc(L * .05, 0, rotorR, 0, Math.PI * 2, true); floorShape.holes.push(hole);
  const floorGeo = new THREE.ShapeGeometry(floorShape, 48).rotateX(-Math.PI / 2);
  const fp = floorGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < fp.count; i++) fp.setY(i, bt + .045 + .09 * Math.min(1, Math.max(0, Math.hypot(fp.getX(i) - L * .05, fp.getZ(i)) - rotorR) / .2));
  floorGeo.computeVertexNormals();
  const hopperFloor = new THREE.Mesh(floorGeo, black);
  hopperFloor.name = 'hightide-hopper-floor';
  k.visual.add(hopperFloor);
  const trayFill = fillBlock(tray, { x: side*(L/2-.13), y0:bt+.03, length:.25, width:W*.88, height:(c.hopperExpansion?.fullHeight ?? H)-bt-.04, color:FUEL, capacity:c.hopperCapacity, ceiling:hopperNetCeiling(c) });
  const intake = highTideIntake(k);
  const deploy = { v: 0 };
  let rotorRate = 0;
  const pile = hopperStow({ x: 0, y0: bt + 0.03, length: L * 0.9, width: W * 0.9, height: hopH, r: FUEL_R });
  // Physical hopper hooks (robot/mechHopper.ts): the intake drums carry FUEL up the ramp over the bumper (their tops run
  // inward), the spinning rotor floor and its fin sweep it into the open throat, the three lift wheels push it up the
  // column, and the turret's flywheel takes it at the top. Surface speeds [EST].
  const full = c.hopperExpansion?.fullHeight ?? H;
  const mech: HopperMechanism = {
    rollers: [
      ...intake.rollers.map((node, i) => ({ node, axis: 'z' as const, speed: side * 4, run: 'intake' as const, capture: i < 2, grip: true })),
      ...dye.lift.map(node => ({ node, axis: 'z' as const, speed: 4, run: 'feed' as const, grip: true })),
    ],
    drive: [dye.floor],
    rotor: { node: dye.floor, radius: dye.radius + .01, top: .004, inward: 1.5 },
    // The turret's flywheel stands in the top of the throat: a ball the lift wheels bring up to it is pinched against
    // the hood. Only a ball inside the column gets there (a ball on top of the pile beside it does not).
    shooter: [{ node: sh.flywheel, at: [0, 0, 0], axis: 'z', length: .12, radius: .13, gate: (x, _y, z) => Math.hypot(x - dye.tower.position.x, z) < .11 }],
    net: { rim: H - .01, full, inside: () => true, area: { min: [side < 0 ? -L / 2 - .25 : -outline.hx, -W * .485], max: [side < 0 ? outline.hx : L / 2 + .25, W * .485] } },
  };
  return {
    replaces: ['bumpers', 'chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [-L * 0.4, H - 0.01, W * 0.4],
    mech,
    flow: { intake: intake.intake, stow: pile.stow, feed: () => [...dye.feed(FUEL_R), ...sh.path().map(p => flowAt(k, sh.root, p.x, p.y, p.z))] },
    update(s) {
      db.update(s);
      pile.setFill(s.fill);
      // Keep the intake and extension deployed while the indexer draws the load.
      const d = latchDeploy(deploy, s);
      intake.update(s, d);
      tray.position.x = side * d * trayTravel;
      k.visual.userData.netIntakeExtension={side,length:d*trayTravel};
      trayFill.set(d > .35 ? s.fill : 0);
      fill.set(s.fill);
      // Slowly turns back to agitate; spins hard to feed while firing, the way that screws the fin's spiral inward.
      rotorRate = approach(rotorRate, !s.enabled ? 0 : s.aiming || s.firing > 0 ? -3 : 0, 6, s.dt);
      dye.update(rotorRate, s.dt);
      sh.update(s);
    },
  };
});

// ── 9483 Overcharge "Enigma" (photo: The Blue Alliance 2026 media; Chief Delphi "Team 9483 Presents: Enigma"): too
//    tall for the TRENCH, a giant black hopper box with big white team numbers and silver corner extrusions, a
//    spindexer bowl with a grip-taped cone for a floor, a turret shooter on 3 Kraken X60s, intake on silver arms ──
registerRobotModel('enigma-9483', (k: ModelKit) => {
  const c = k.config;
  const L = c.frameLength;
  const W = c.frameWidth;
  const H = c.height;
  const bt = c.bumperTop;
  const black = mat(0x141518, { rough: 0.45 });
  const smoke = mat(0x1a1b1f, { opacity: 0.72, rough: 0.3 });
  const silverTube = tubeMat(0xc9ced5);
  const silver = mat(0xc9ced5, { metal: 0.7, rough: 0.3 });
  const db = drivebase(k, { motorRing: 0x2f6fd6 });
  const hopH = H - bt - 0.04;
  hopperWalls(k.visual, { intakeSide: k.groundSide, floorDepth: .12, x: 0, y0: bt, length: L * 0.97, width: W * 0.97, height: hopH, m: smoke });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar(k.visual, [sx * L * 0.485, bt, sz * W * 0.485], [sx * L * 0.485, H - 0.04, sz * W * 0.485], 0.03, silverTube);
  for (const sz of [-1, 1]) {
    const rotY = sz > 0 ? 0 : Math.PI;
    const z = sz * (W * 0.485 + 0.006);
    decal(k.visual, '9483', { w: 0.3, h: 0.11, x: 0, y: bt + hopH * 0.55, z, rotY });
    decal(k.visual, 'BOEING   Altinbas   OVERCHARGE', { w: 0.42, h: 0.03, x: 0, y: bt + hopH * 0.85, z, rotY });
    decal(k.visual, 'ROBOTICS · ISTANBUL', { w: 0.3, h: 0.025, x: 0, y: bt + hopH * 0.25, z, rotY });
  }
  const fill = fillBlock(k.visual, { x: 0, y0: bt + 0.03, length: L * 0.97, width: W * 0.97, height: hopH * 0.97, color: FUEL, capacity: c.hopperCapacity });
  // Spindexer bowl: a wide grippy disc floor with a center cone, spinning.
  const spindex = new THREE.Group();
  spindex.position.set(0, bt + 0.02, 0);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(L, W) * 0.44, Math.min(L, W) * 0.4, 0.02, 36), mat(0x26282c, { rough: 0.95 }));
  spindex.add(bowl);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.12, 20), mat(0x2b2d31, { rough: 0.95 }));
  cone.position.y = 0.07;
  spindex.add(cone);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    box(spindex, 0.2, 0.02, 0.01, silver, Math.cos(a) * 0.17, 0.02, -Math.sin(a) * 0.17).rotation.y = a;
  }
  k.visual.add(spindex);
  // Turret on top, toward the front.
  const t = k.turret;
  t.position.set(L * 0.18, H - 0.06, 0);
  box(k.visual, 0.24, 0.035, W * 0.95, silver, L * 0.18, H - 0.06 - 0.19 - 0.083, 0);
  const colH = H - 0.06 - 0.19 - 0.1 - bt; // up to the support beam under the turret plate
  const feedColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, colH, 16), black);
  feedColumn.position.set(L * 0.18, bt + colH / 2, 0);
  k.visual.add(feedColumn);
  const sh = turretShooter(t, { width: Math.max(0.19, 0.16 + 0.04), wheel: mat(0x8a9099, { metal: 0.6 }), plate: black, accent: silver, height: 0.15, topY: 0.06 });
  // Intake on silver arms with a silver roller.
  const intake = deployableIntake(k, { reach: c.intake.reach, rollers: 2, frame: silver });
  const slide = slidingHopper(k);
  const deploy = { v: 0 };
  let rate = 0;
  const pile = hopperStow({ x: 0, y0: bt + 0.05, length: L * 0.9, width: W * 0.9, height: hopH, r: FUEL_R });
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [-L * 0.45, H - 0.02, W * 0.4],
    flow: { intake: overBumperIntake(k, intake.tip, FUEL_R), stow: pile.stow, feed: columnFeed(k, L * 0.18, sh.flywheel, Math.min(L, W) * 0.36, FUEL_R) },
    update(s) {
      db.update(s);
      pile.setFill(s.fill);
      { const dv = latchDeploy(deploy, s); intake.update(s, dv); slide.set(dv, s.fill); }
      fill.set(s.fill);
      rate = dyeRotorRate(rate, s, 8);
      spin(spindex, rate, s.dt, 'y');
      sh.update(s);
    },
  };
});

// ── 4946 The Alpha Dogs "Moto Moto" (photos + 2026 Engineering Report, Chief Delphi): an over-the-BUMP "roomba" —
//    a half-circle robot (16.375 in radius, 30 in flat edge) about 30 in tall; a 35 in round clear hopper around a
//    dye rotor that feeds an 11 in turret on a center column; silver perforated goalpost over the intake on the flat
//    side, whose bottom piece rides up over the BUMP on omni wheels ──
registerRobotModel('motomoto-4946', (k: ModelKit) => {
  const c = k.config;
  const L = c.frameLength;
  const W = c.frameWidth;
  const H = c.height;
  const bt = c.bumperTop;
  const R = W / 2;
  const side = k.groundSide; // flat edge = intake face
  const flatX = side * (L / 2);
  const centerX = flatX - side * (L - R); // semicircle center
  const silverTube = tubeMat(0xc9ced5);
  const black = mat(0x141518, { rough: 0.5 });
  const gray = mat(0x5d6168, { metal: 0.3, rough: 0.6 });
  const clear = mat(0xdde8f0, { opacity: 0.42, metal: 0, rough: 0.12 });
  // D-shaped frame outline (flat edge on the intake face, semicircle opposite) and its bumper.
  const outline: [number, number][] = [[flatX, -R], [flatX, R]];
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI / 2 - (i / 24) * Math.PI; // +90° → −90°: the arc bulging away from the flat edge
    outline.push([centerX - side * R * Math.cos(a), R * Math.sin(a)]);
  }
  const db = drivebase(k, { motorRing: 0x8a8f96, outline, modulePositions: [
    [flatX - side * 0.09, -R * 0.72], [flatX - side * 0.09, R * 0.72],
    [centerX - side * R * 0.52, -R * 0.48], [centerX - side * R * 0.52, R * 0.48],
  ] });
  bumperRing(k, outline, c.bumperThickness);
  for (const sz of [-1, 1]) {
    const radial = R + c.bumperThickness + 0.008;
    const n=bumperNumber(c.teamNumber,c.bumperTop-c.bumperBottom,R*.8);
    n.position.set(centerX-side*radial*Math.SQRT1_2,(c.bumperTop+c.bumperBottom)/2,sz*radial*Math.SQRT1_2);
    n.rotation.y=Math.atan2(-side,sz);k.visual.add(n);
  }
  // Round clear hopper wall following the semicircle, straight clear walls to the flat edge.
  const hopH = H - bt - 0.05;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.02, R + 0.02, hopH, 40, 1, true, side > 0 ? Math.PI : 0, Math.PI), clear);
  wall.position.set(centerX, bt + hopH / 2, 0);
  k.visual.add(wall);
  for (const sz of [-1, 1]) box(k.visual, Math.abs(flatX - centerX), hopH, 0.006, clear, (flatX + centerX) / 2, bt + hopH / 2, sz * (R + 0.02));
  for (const y of [bt + 0.015, H - 0.045]) {
    outline.forEach(([x, z], i) => {
      const next = outline[(i + 1) % outline.length];
      bar(k.visual, [x, y, z], [next[0], y, next[1]], 0.018, gray);
    });
  }
  for (const i of [2, 8, 14, 20, 26]) {
    const [x, z] = outline[Math.min(i, outline.length - 1)];
    bar(k.visual, [x, bt, z], [x, H - 0.045, z], 0.014, gray);
  }
  k.visual.userData.fuelOutline=outline.map(p=>[...p]);
  const funnelH = Math.max(.12,H-bt-.19);
  k.visual.userData.fuelKeepouts=[{x:centerX,z:0,radius:.075,radiusTop:.16,bottom:bt+.1,top:bt+.1+funnelH}];
  // Keep the round pieces inside the curved half of the hopper.
  // The round hopper: FUEL packs the whole D-shaped footprint (semicircle plus the straight run to the flat edge).
  const fill = fillBlock(k.visual, {
    x: (flatX + centerX - side * R) / 2, y0: bt + 0.03, length: Math.abs(flatX - centerX) + R, width: W * 0.97, height: hopH * 0.97,
    color: FUEL, capacity: c.hopperCapacity, allowAboveRim:true, outline, keepouts:k.visual.userData.fuelKeepouts,
    inside: (x, z) => (side * (x - centerX) > 0 || Math.hypot(x - centerX, z) < R - .078) && side * (flatX - x) > .078,
  });
  // Dye rotor filling the round hopper, its tower rising to the 11 in turret ring at the top.
  const dye = dyeRotor(k.visual, { x: centerX, y0: bt + 0.02, R: R * 0.86, wallH: 0.1, towerX: centerX, towerR: 0.11, towerTop: H - 0.07, plate: gray, accent: black, motors: 2, motorSide: side > 0 ? 1 : -1 });
  // Spectrum row 57 / MOTO MOTO, Houston finalist build: the tall tapered feed funnel is a defining silhouette.
  // https://cad.onshape.com/documents/705d953d40f0cc3373a8313b/w/deefd59a3b22618d064531b8/e/eec4de188759a18321ec20c9
  // Turret, D-frame and same flat-side intake; clear curved hopper, black funnel, silver portal. Rates [EST].
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(.16,.075,funnelH,28,1,true),black);
  funnel.position.set(centerX,bt+.1+funnelH/2,0);k.visual.add(funnel);
  const seam = new THREE.Mesh(new THREE.TorusGeometry(.12,.008,6,28),gray);
  seam.rotation.x=Math.PI/2;seam.position.set(centerX,bt+.1+funnelH*.55,0);k.visual.add(seam);
  const t = k.turret;
  t.position.set(centerX, H - 0.06, 0);
  const sh = turretShooter(t, { width: Math.max(0.19, 0.15 + 0.04), wheel: mat(0x2f6fd6, { metal: 0.3 }), plate: black, accent: mat(0xc62828, { metal: 0.2 }), height: 0.15, topY: 0.06 });
  // Silver perforated goalpost over the intake on the flat side.
  const gx = flatX - side * 0.03;
  for (const sz of [-1, 1]) bar(k.visual, [gx, bt, sz * (R - 0.03)], [gx, H - 0.01, sz * (R - 0.03)], 0.025, silverTube);
  bar(k.visual, [gx, H - 0.01, -(R - 0.03)], [gx, H - 0.01, R - 0.03], 0.025, silverTube);
  for (const sz of [-1, 1]) bar(k.visual, [gx, H - 0.01, sz * (R - 0.03)], [centerX, H - 0.05, sz * 0.15], 0.02, silverTube);
  // Intake on the flat side: silver frame, green compliant wheels.
  const intake = deployableIntake(k, { reach: c.intake.reach, rollers: 3, frame: silverTube, width: W * 0.9, rollerMaterial: mat(0x388d3c) });
  const slide = slidingHopper(k);
  const deploy = { v: 0 };
  let rotorRate = 0;
  let load = 0;
  return {
    replaces: ['bumpers', 'chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [gx, H + 0.01, 0],
    flow: {
      // Under the goalpost, in over the flat edge and onto the pile in the round hopper.
      intake: overBumperIntake(k, intake.tip, FUEL_R),
      stow: () => {
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * (R - 0.08);
        return new THREE.Vector3(centerX + Math.cos(a) * d, bt + 0.03 + FUEL_R + hopH * Math.min(0.92, load) * 0.9, Math.sin(a) * d);
      },
      feed: dyeFeed(k, dye, sh.flywheel),
    },
    update(s) {
      db.update(s);
      load = s.fill;
      { const dv = latchDeploy(deploy, s); intake.update(s, dv); slide.set(dv, s.fill);
        k.visual.userData.fuelOutline[0][0]=k.visual.userData.fuelOutline[1][0]=flatX+side*dv*.2;
      }
      fill.set(s.fill);
      rotorRate = approach(rotorRate, !s.enabled ? 0 : s.firing > 0 ? 10 : -1.2, 6, s.dt);
      spin(dye.floor, rotorRate, s.dt, 'y');
      for (const r of dye.rollers) spin(r, rotorRate * 4, s.dt, 'y');
      sh.update(s);
    },
  };
});

function teamConfig(team: number, model: string, base: Parameters<typeof build>[0], tweak: (c: ReturnType<typeof build>) => void) {
  const c = build(base);
  c.teamNumber = team;
  c.model = model;
  tweak(c);
  return normalizeRebuiltConfig(c);
}

/**
 * Floor-intake throughput, FUEL/s [EST: nobody publishes it; scaled from each intake's width, roller count and how
 * wide / uninterrupted its ball path is, as discussed in each robot's reveal thread].
 */
const INTAKE_RATE: Record<number, number> = {
  4414: 18, 254: 16, 9128: 17, 6329: 15, 2910: 14, 1323: 14, 3476: 14, 9483: 13, 4946: 13, 5940: 13,
  604: 16, 1678: 12, 7769: 12, 971: 11, 1690: 11, 1778: 11, 1706: 14, 1987: 13, 9496: 14,
};

export function rebuiltTeamRobots(): TeamRobot[] {
  return withIntakeRates([
    ...additionalRebuiltTeamRobots(),
    ...moreRebuiltTeamRobots(),
    ...cadRebuiltTeamRobots(),
    ...cadBatchRebuiltTeamRobots(),
    {
      id: 'ripcurrent-4414', team: 4414, name: 'RIPCURRENT',
      description: '4414 HighTide (2026 World Champions, captain). Pancake turret with a 3 in quad-Kraken flywheel and adjustable hood (shoots on the move), "dolphin fin" dye rotor feeding a single high-BPS stream, structural-bumper hopper that extends with the intake, under a very stretchy net roof: 57 FUEL fit the rigid box, about 85 (the binder’s figure) still pass under the TRENCH with the net slack over them, and stretched to about 29.5 in (just under the 30 in limit) it holds 105 (the user’s figure, above the binder’s 85). No climber.',
      source: '4414 2026 Technical Binder (2026.team4414.com); Chief Delphi "Team 4414 HighTide 2026 Tech Binder - RIPCURRENT"',
      config: teamConfig(4414, 'ripcurrent-4414', { intake: 'both', aim: 'turret', hopper: 105, tall: false, rate: 15, climb: 0 }, (c) => {
        // 25 × 32 in frame with chamfered back corners, inside the 110 in perimeter: modeled as an equal-perimeter box.
        c.frameLength = inch(24);
        c.frameWidth = inch(31);
        // Capture zone = the drawn intake (highTideIntake.ts): rollers 87% of the frame width on a carriage that slides
        // out 0.20 m, the outer drum about 7.3 in past the bumper face. The 24 x 6 in default caught less than it shows.
        c.intake.width = c.frameWidth * 0.87;
        c.intake.reach = inch(7.5);
        // FUEL under this very elastic net: 57 below the rigid rim; the slack net drapes over the binder's 85 while the
        // load still clears the TRENCH (21.7 in); stretched to about 29.5 in it holds 105 (user's figure). [EST]
        c.hopperExpansion = { startCount: 57, slack: { count: 85, height: inch(21.7) }, fullHeight: inch(29.5) };
        setRebuiltAccuracy(c, 90); // [EST] precomputed robust shot map
        c.maxSpeed = 4.4; // [EST] geared 7.67:1 for low current draw
      }),
    },
    {
      id: 'madtown-2026-1323', team: 1323, name: 'MadTown',
      description: '1323 MadTown Robotics (2026 World Champions). A trench-height turret robot in the RIPCURRENT mould: dye rotor feeding a turret that shoots on the move, a net-roofed hopper (45 FUEL in the rigid box, about 15 more as the net stretches: 60) and a lower fire rate (13 FUEL/s) than 4414; past 45 the net bulges above TRENCH height. Its signature SHOT BLOCKER, the X-braced end panel of its hopper, rides up and tips out flat, reaching 12 in over a neighbouring trench robot\'s shooter (F / gamepad L3). Raised, it hits the TRENCH arm, so the robot cannot drive under, and it cannot be raised under the arm. The intake is off while it is up. No climber [EST].',
      source: 'Match photos/video (2026 Champs, Einstein); Chief Delphi "How does 1323 get away with such a complicated robot?" ("turreted dye rotor with a shot blocker"); user tuning relative to 4414',
      config: teamConfig(1323, 'madtown-2026-1323', { intake: 'both', aim: 'turret', hopper: 60, tall: false, rate: 13, climb: 0 }, (c) => {
        c.hopperCovered = true; // net over the hopper
        // Real-size FUEL packed into this hopper: 45 under the rigid rim, +15 under the net. In match video (2026 Daly Q87) a
        // big load stands about one ball above the rim, so the net's average stretch is 4 in. [EST]
        c.hopperExpansion = { startCount: 45, fullHeight: inch(25) };
        c.frameLength = inch(27); // [EST] near-square frame in photos
        c.frameWidth = inch(27);
        // [R: 12 in extension past the FRAME PERIMETER, on the intake side so the intake and blocker share one side;
        // 30 in max height, which the corner tabs on the plate reach] Full frame width; plate height and deploy time [EST].
        c.shotBlocker = { reach: inch(12), rise: inch(27.6) - c.height, width: c.frameWidth, seconds: 0.35 };
        setRebuiltAccuracy(c, 88); // [EST]
        c.maxSpeed = 4.6; // [EST]
      }),
    },
    {
      id: 'overload-254', team: 254, name: 'Overload',
      description: '254 Cheesy Poofs. Fixed multi-wheel shooter aimed by rotating the chassis, net hopper (40 FUEL in the rigid box, fits under the TRENCH up to 50, 62 with the net stretched), 29 FUEL/s in the sim, with a belt floor agitator and a top feeder roller; the intake retracts while shooting to push FUEL into the shooter.',
      source: 'Chief Delphi "Team 254 Presents: Overload"; team254.com/first/2026',
      config: teamConfig(254, 'overload-254', { intake: 'both', aim: 'align', dumper: true, hopper: 62, tall: false, rate: 29, climb: 0 }, (c) => {
        c.hopperCovered = true; // net hopper
        // Capacity from packing real-size FUEL into this hopper: 40 under the rigid rim, +22 under the stretched net. [EST]
        c.hopperExpansion = { startCount: 40, fullHeight: inch(27), slack: { count: 50, height: inch(21.7) } }; // slack net: drives under the TRENCH (21.75 in safe) up to 50 FUEL
        c.launcher.exits = 3; // [EST] wide multi-wheel shooter
        // Photos (refs/254-2026 BQxxojQ, 72hb2vC): the shooter fills the front of the frame and FUEL leaves over its top
        // front roller, at the front edge of the robot, in columns across most of its width.
        c.launcher.exitForward = c.frameLength / 2 - 0.04;
        c.launcher.exitSpan = 0.85;
      }),
    },
    {
      id: 'kepler-1690', team: 1690, name: 'Kepler',
      description: '1690 Orbit. Turret on an 8 in bearing, gear-driven (beltless) shooter with an adjustable hood, intake deployed by surgical tubing, spiked tread for pushing.',
      source: 'Chief Delphi "FRC Orbit 1690 2026 Robot CAD Release"',
      config: teamConfig(1690, 'kepler-1690', { intake: 'both', aim: 'turret', hopper: 39, tall: false, rate: 12, climb: 0 }, (c) => {
        c.wheelCOF = 1.3; // [EST] spiked tread
        c.maxSpeed = 5.0; // [EST]
      }),
    },
    {
      id: 'enigma-9483', team: 9483, name: 'Enigma',
      description: '9483 Overcharge — an over-the-BUMP robot (too tall for the TRENCH). A giant hopper over a grip-taped spindexer bowl, turret shooter on three Kraken X60s, intake on silver arms; went 12-0 as the #1 seed at Istanbul.',
      source: 'Chief Delphi "Team 9483 Presents: Enigma"; "What 1678\'s Robot Reveal Reveals About REBUILT"; The Blue Alliance 2026 media',
      config: teamConfig(9483, 'enigma-9483', { intake: 'both', aim: 'turret', hopper: 80, tall: true, rate: 14, climb: 0 }, (c) => {
        c.hopperCapacity = 86; // [EST] "giant hopper": real-size FUEL packed into the modeled box
      }),
    },
    {
      id: 'motomoto-4946', team: 4946, name: 'Moto Moto',
      description: '4946 The Alpha Dogs — an over-the-BUMP "roomba": a half-circle robot about 30 in tall with a 35 in round hopper, a dye rotor feeding an 11 in turret on a center column (~14 FUEL/s single stream, shoots on the fly), and an intake whose bottom piece rides up over the BUMP on omni wheels.',
      source: '4946 2026 Engineering Report; Chief Delphi "4946 The Alpha Dogs 2026 Robot: Moto Moto" and CAD/documentation release',
      config: teamConfig(4946, 'motomoto-4946', { intake: 'both', aim: 'turret', hopper: 80, tall: true, rate: 14, climb: 0 }, (c) => {
        c.hopperCapacity = 88; // [EST] real-size FUEL packed into the 35 in round hopper
        // Half circle of 16.375 in radius with a 30 in flat edge: modeled as a 30 × 25 in box (110 in perimeter).
        c.frameWidth = inch(30);
        c.frameLength = inch(25);
        c.intake.width = inch(27);
        // FUEL leaves from the turret on the center column of the round hopper (the model's `centerX`), not the generic spot.
        c.launcher.mounts = [{ forward: (c.frameLength - c.frameWidth) / 2, side: 0 }];
        setRebuiltAccuracy(c, 88); // [EST] shoots on the fly
      }),
    },
    {
      id: 'sandspit-3476', team: 3476, name: 'Sandspit',
      description: '3476 Code Orange — a tall closed-hopper BUMP bot: a wide multi-lane shooter (20 FUEL/s published, 24 in the sim) fed by a top roller, the intake retracts while shooting to compact FUEL into it, chassis-aimed.',
      source: 'Chief Delphi "Team 3476: Code Orange 2026 Sandspit Robot Reveal"; The Blue Alliance 2026 media',
      config: teamConfig(3476, 'sandspit-3476', { intake: 'both', aim: 'align', dumper: true, hopper: 80, tall: true, rate: 24, climb: 0 }, (c) => {
        c.launcher.exits = 3; // [EST] "2/3 lane shooter"
        c.hopperCapacity = 70; // [EST]
      }),
    },
  ]);
}

function withIntakeRates(robots: TeamRobot[]): TeamRobot[] {
  for (const r of robots) {
    const rate = INTAKE_RATE[r.team] !== undefined ? Math.round(INTAKE_RATE[r.team] * INTAKE_RATE_BOOST) + INTAKE_RATE_BONUS : r.config.intake.rate;
    r.config.intake.rate = rate === undefined ? rate : Math.max(MIN_INTAKE_RATE, rate);
  }
  return robots;
}
