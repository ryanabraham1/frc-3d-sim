import * as THREE from 'three';
import type { TeamRobot } from '@engine/core/season';
import { rotorSpeed } from '@engine/robot/mechanismSpeeds';
import { deployJoint, dyeRotorRate, type Joint } from '@engine/robot/scoringReadiness';
import { approach, bar, box, decal, deployableIntake, drivebase, dyeRotor, feedColumn, fillBlock, hopperStow, hopperWalls, mat, overBumperIntake, registerRobotModel, roller, spin, tubeMat, type ModelKit } from '@engine/robot/models';
import { turretShooter } from '@engine/robot/turretShooter';
import { flatNet } from '@engine/robot/rebuiltCadKit';
import { inch } from '@engine/units';
import { build, fixedHood, normalizeRebuiltConfig, setRebuiltAccuracy, stretchNet } from './config';

/**
 * Second batch of imported public CAD for 2026 (next top teams by EPA from the Spectrum CAD Collection). The loaded CAD
 * rigs live in src/engine/robot/<name>CadModel.ts; these individual builders are the lightweight fallbacks (headless
 * runs, "Previous models", or an unavailable asset). Checklists are in each rig's header comment.
 */
const FUEL = 0xf7cd1c, FUEL_R = inch(5.91) / 2;

/** Latch the intake down once the match is enabled. */
function latch(state: { v: number; joint?: Joint }, enabled: boolean, dt: number): number {
  const goal = enabled || state.v > .95 ? 1 : 0;
  state.v = state.joint ? state.joint(state.v, goal, dt) : approach(state.v, goal, 4, dt);
  return state.v;
}

// ── 1706 MIRAGE: black-walled hopper with a sliding extension box over the back intake, two spindexer floors with blue
//    cones, and two blue-ringed turrets side by side at the front sharing one aim. ──
registerRobotModel('mirage-1706', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide;
  const alu = mat(0xc4c9d0, { metal: 0.7, rough: 0.35 }), aluTube = tubeMat(0xc4c9d0), black = mat(0x1a1c20, { metal: 0.2, rough: 0.6 }), blue = mat(0x2d55d8, { rough: 0.45 });
  const db = drivebase(k, { tube: aluTube, motorRing: 0x2d55d8 });
  hopperWalls(k.visual, { intakeSide: side, floorDepth: .12, x: -L * .2, y0: bt, length: L * .6, width: W * .97, height: H - bt - .01, m: black, frame: aluTube, ports: { z: [-.2, .2], w: .17, h: .19 } });
  for (const sz of [-1, 1]) decal(k.visual, 'MIRAGE', { w: .2, h: .05, color: '#f1f1f1', background: '#1a1c20', x: -L * .2, y: H - .1, z: sz * (W * .485 + .004), rotY: sz > 0 ? 0 : Math.PI });
  const fill = fillBlock(k.visual, { x: -L * .2, y0: bt + .03, length: L * .55, width: W * .9, height: H - bt - .1, color: FUEL, capacity: c.hopperCapacity });
  // Spindexer floors with blue cones, one under each turret's feed.
  const rotors = [-1, 1].map(sz => {
    const g = new THREE.Group(); g.position.set(-.0885, bt - .02, sz * .1775); k.visual.add(g);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(.165, .165, .01, 32), mat(0x55595f, { metal: .3 })); g.add(disc);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(.02, .05, .1, 16), blue); cone.position.y = .055; g.add(cone);
    return g;
  });
  // Level floor round the plates, out through the front wall to the foot of each turret's column.
  box(k.visual, L * .6 + .2, .006, W * .93, alu, -L * .2 + .1, bt - .03, 0);
  const columns = [-1, 1].map(sz => feedColumn(k.visual, { x: .165, y: bt - .02, z: sz * .2225, radius: .088, height: .24, facing: Math.PI, wall: mat(0x22252a, { rough: .45 }), accent: alu }));
  let rotorRate = 0;
  const extension = new THREE.Group(); k.visual.add(extension);
  hopperWalls(extension, { intakeSide: side, floorDepth: .12, x: side * (L / 2 + .07), y0: bt + .06, length: .3, width: W * .95, height: H - bt - .07, m: black, ports: { z: [0], w: W * .93, h: H - bt - .1 } }); // open toward the fixed hopper it slides over
  const turrets = [-1, 1].map(sz => {
    const g = new THREE.Group(); g.position.set(.165, .33, sz * .2225); k.visual.add(g);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.11, .012, 8, 32), blue); ring.rotation.x = Math.PI / 2; g.add(ring);
    for (const s of [-1, 1]) bar(k.visual, [.165, bt - .02, sz * .2225 + s * .112], [.165, .32, sz * .2225 + s * .112], .014, aluTube);
    return { g, sh: turretShooter(g, { width: .17, wheel: black, plate: alu, accent: blue, height: .15, topY: .21 }) };
  });
  box(k.visual, .05, .12, .05, alu, .25, .5, 0); // Limelight mast on the remnant telescoping tube
  const intake = deployableIntake(k, { reach: c.intake.reach, rollers: 2, frame: alu, rollerMaterial: black });
  const d = { v: 0 };
  const pile = hopperStow({ x: -L * .2, y0: bt + .03, length: L * .5, width: W * .85, height: H - bt - .12, r: FUEL_R });
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [-L * .3, H - .01, W * .38],
    floorRotor: rotors.map(node => ({ node, radius: .17, deck: .005 })),
    flow: { intake: overBumperIntake(k, intake.tip, FUEL_R), stow: pile.stow,
      feed: (shot = 0) => { const t = turrets[shot % 2], r = rotors[shot % 2].position; const y = r.y + .083, z = t.g.position.z; return [new THREE.Vector3(r.x + .1, y, r.z), new THREE.Vector3(.09, y, z), new THREE.Vector3(.155, y + .02, z), new THREE.Vector3(.165, y + .06, z), new THREE.Vector3(.165, y + .1, z), ...t.sh.path(k)]; } },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill);
      const dv = latch(d, s.enabled, s.dt); intake.update(s, dv);
      extension.position.x = side * (dv - 1) * .3;
      for (const t of turrets) { t.g.rotation.y = k.turret.rotation.y; t.sh.update(s); }
      rotorRate = dyeRotorRate(rotorRate, s, 9);
      rotors.forEach((r, i) => spin(r, i ? rotorRate : -rotorRate, s.dt, 'y')); // mirrored: each carries FUEL outward to its turret
      for (const c of columns) for (const r of c.rollers) spin(r, rotorRate * 4, s.dt, 'y');
    },
  };
});

// ── 1987 CYCLONE: clear clock-face hopper walls around a dye-rotor floor, one black turret on the rotor axis with a
//    floating hood, rack intake out the back carrying the hopper's end wall. ──
registerRobotModel('cyclone-1987', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide;
  const alu = mat(0xc4c9d0, { metal: 0.7, rough: 0.35 }), aluTube = tubeMat(0xc4c9d0), black = mat(0x1a1c20, { metal: 0.2, rough: 0.6 });
  const clear = mat(0xdde8f0, { rough: 0.15 }); clear.transparent = true; clear.opacity = .25; clear.depthWrite = false;
  const db = drivebase(k, { tube: aluTube, motorRing: 0xc8202a });
  // The clear box and the clock-face rotor walls fill the whole frame: FUEL rests around the turret column from the
  // racked end wall to the front of the rotor bowl (CAD rotor/clock walls span x -.25..+.32). The bin stays below the
  // turret head (bottom at ~0.39 m).
  hopperWalls(k.visual, { intakeSide: side, floorDepth: .1, x: -L * .05, y0: bt, length: L * .88, width: W * .97, height: H - bt - .01, m: clear, frame: aluTube });
  // hopperWalls leaves the intake side open; 1987's racked end wall closes it (visual only, FUEL still enters over the bumper).
  const endX = -L * .05 + side * L * .44, endH = H - bt - .01;
  box(k.visual, .008, endH, W * .97, clear, endX, bt + endH / 2, 0);
  box(k.visual, .022, .018, W * .97, aluTube, endX, bt + endH, 0);
  const fill = fillBlock(k.visual, { x: -L * .05, y0: bt + .03, length: L * .82, width: W * .88, height: H - bt - .14, color: FUEL, capacity: c.hopperCapacity });
  // The rib walks FUEL in to the mouth of the column that rides on the plate, under the turret.
  const dye = dyeRotor(k.visual, { x: .038, y0: bt - .03, R: .25, wallH: .02, towerX: .038, towerR: .087, towerTop: bt + .18, plate: mat(0x55595f, { metal: .3 }), accent: black, motors: 0, hand: -1 });
  box(k.visual, L * .86, .006, W * .95, alu, -L * .05, bt - .038, 0);
  bar(k.visual, [.294, bt, .178], [.294, .42, .178], .019, aluTube); // fixed "cell tower" column
  const t = new THREE.Group(); t.position.set(.038, .41, 0); k.visual.add(t);
  const sh = turretShooter(t, { width: .15, wheel: black, plate: black, accent: alu, height: .13, topY: .14 });
  const intake = deployableIntake(k, { reach: c.intake.reach, rollers: 2, frame: alu, rollerMaterial: black });
  const d = { v: 0, joint: deployJoint('cyclone-1987', 4) };
  let rotorRate = 0;
  const pile = hopperStow({ x: -L * .05, y0: bt + .03, length: L * .72, width: W * .82, height: H - bt - .16, r: FUEL_R });
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [-L * .3, H - .01, W * .38],
    floorRotor: { ...dye.rotor, radius: .27 },
    flow: { intake: overBumperIntake(k, intake.tip, FUEL_R), stow: pile.stow,
      feed: () => [...dye.feed(FUEL_R), ...sh.path(k)] },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill);
      intake.update(s, latch(d, s.enabled, s.dt));
      t.rotation.y = k.turret.rotation.y; sh.update(s);
      rotorRate = dyeRotorRate(rotorRate, s, rotorSpeed('cyclone-1987', 8), -1); // 1987's rotor turns the opposite way
      spin(dye.floor, rotorRate, s.dt, 'y'); for (const r of dye.rollers) spin(r, rotorRate * 4, s.dt, 'y');
    },
  };
});

// ── 9496 MATTERHORN: black fixed drum shooter across the front with three printed shot guides, vertical three-roller
//    feeder, sloped roller floor, black net roof, pivoting intake and a telescoping hopper end. ──
registerRobotModel('matterhorn-9496', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide;
  const black = mat(0x1a1c20, { metal: 0.3, rough: 0.55 }), blackTube = tubeMat(0x24262b), orange = mat(0xf07a1a, { rough: 0.5 }), brass = mat(0xb08d3c, { metal: .8, rough: .3 });
  const db = drivebase(k, { tube: blackTube, motorRing: 0xf07a1a });
  hopperWalls(k.visual, { intakeSide: side, floorDepth: .12, x: -L * .15, y0: bt, length: L * .7, width: W * .97, height: H - bt - .01, m: black, frame: blackTube });
  const fill = fillBlock(k.visual, { x: -L * .2, y0: bt + .03, length: L * .55, width: W * .9, height: H - bt - .1, color: FUEL, capacity: c.hopperCapacity });
  const drum = roller(k.visual, .051, W * .76, black, .127, .454);
  for (const sz of [-1, 1]) roller(k.visual, .051, .02, brass, .127, .454, sz * W * .37);
  const feeders = [.28, .334, .388].map(y => roller(k.visual, .022, W * .76, black, .158, y));
  for (const sz of [-1, 0, 1]) box(k.visual, .05, .15, .17, orange, .31, .48, sz * .19); // printed shot guides
  flatNet(k.visual, -L / 2, .1, H, W * .9, undefined, !c.hopperExpansion);
  const intake = deployableIntake(k, { reach: c.intake.reach, rollers: 2, frame: black, rollerMaterial: orange });
  const d = { v: 0, joint: deployJoint('matterhorn-9496', 4) };
  const pile = hopperStow({ x: -L * .2, y0: bt + .03, length: L * .5, width: W * .85, height: H - bt - .12, r: FUEL_R });
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [-L * .3, H - .01, W * .38],
    flow: { intake: overBumperIntake(k, intake.tip, FUEL_R), stow: pile.stow,
      feed: (shot = 0) => { const z = ((shot % 3) - 1) * .19; return [new THREE.Vector3(.05, bt + .1, z), new THREE.Vector3(.23, .3, z), new THREE.Vector3(.23, .45, z), new THREE.Vector3(.25, .6, z)]; } },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill);
      intake.update(s, latch(d, s.enabled, s.dt));
      spin(drum, s.enabled && (s.aiming || s.firing > 0) ? 40 : 0, s.dt);
      for (const f of feeders) spin(f, s.enabled && (s.intaking || s.firing > 0) ? 20 : 0, s.dt);
    },
  };
});

// ── 3256 AIMBOT: tall clear-walled hopper over a spindexer floor, one black turret in the +X/+Z quarter fed by a feeder
//    column, slapdown intake out the back that pushes the hopper end out. ──
registerRobotModel('aimbot-3256', (k: ModelKit) => {
  const c = k.config, L = c.frameLength, W = c.frameWidth, H = c.height, bt = c.bumperTop, side = k.groundSide;
  const alu = mat(0xc4c9d0, { metal: 0.7, rough: 0.35 }), blackTube = tubeMat(0x24262b), black = mat(0x1a1c20, { metal: 0.2, rough: 0.6 });
  const clear = mat(0xdde8f0, { rough: 0.15 }); clear.transparent = true; clear.opacity = .25; clear.depthWrite = false;
  const db = drivebase(k, { tube: blackTube, motorRing: 0x2d55d8 });
  hopperWalls(k.visual, { intakeSide: side, floorDepth: .12, x: -L * .15, y0: bt, length: L * 1.2, width: W * .97, height: H - bt - .01, m: clear, frame: blackTube });
  const fill = fillBlock(k.visual, { x: -L * .15, y0: bt + .03, length: L * 1.1, width: W * .88, height: H - bt - .14, color: FUEL, capacity: c.hopperCapacity });
  // The slapdown's ramp: over the bumper FUEL lies on it and rolls down to the plate.
  k.visual.getObjectByName('hopper-fuel-pile')!.userData.fuelFloor = (x: number) => bt - .03 + .07 * THREE.MathUtils.clamp((side * x - L * .36) / .12, 0, 1);
  const rotor = new THREE.Group(); rotor.position.set(-.07, bt + .02, 0); k.visual.add(rotor);
  rotor.add(new THREE.Mesh(new THREE.CylinderGeometry(.17, .17, .01, 36), mat(0x55595f, { metal: .3 })));
  rotor.add(new THREE.Mesh(new THREE.ConeGeometry(.1, .15, 24), mat(0x888d94, { metal: .2 }))).position.y = .08;
  const column = feedColumn(k.visual, { x: .145, y: bt + .02, z: .145, radius: .088, height: .47 - bt, facing: Math.PI * .8, wall: mat(0x22252a, { rough: .45 }), accent: black });
  for (const sx of [.02, .29]) for (const sz of [0, .29]) if (sx + sz > .1) bar(k.visual, [sx, bt, sz], [sx, .49, sz], .02, blackTube);
  for (const s of [-1, 1]) { box(k.visual, .3, .012, .05, black, .155, .495, .145 + s * .13); box(k.visual, .05, .012, .3, black, .145 + s * .13, .495, .145); }
  const t = new THREE.Group(); t.position.set(.145, .5, .145); k.visual.add(t);
  const sh = turretShooter(t, { width: .15, wheelR: .038, wheel: black, plate: black, accent: alu, height: .13, topY: .2 });
  const intake = deployableIntake(k, { reach: c.intake.reach, rollers: 3, frame: black, rollerMaterial: black });
  const d = { v: 0 };
  let rotorRate = 0;
  const pile = hopperStow({ x: -L * .15, y0: bt + .03, length: L * .95, width: W * .82, height: H - bt - .2, r: FUEL_R });
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [-L * .3, H - .01, W * .38],
    floorRotor: { node: rotor, radius: .2 },
    flow: { intake: overBumperIntake(k, intake.tip, FUEL_R), stow: pile.stow,
      feed: () => { const y = bt + .02 + .083, a = Math.PI * .8, at = (d: number, h: number) => new THREE.Vector3(.145 + Math.cos(a) * d, y + h, .145 - Math.sin(a) * d); return [at(.165, 0), at(.08, 0), at(0, .04), at(0, .42 - y), ...sh.path(k)]; } },
    update(s) {
      db.update(s); fill.set(s.fill); pile.setFill(s.fill);
      intake.update(s, latch(d, s.enabled, s.dt));
      t.rotation.y = k.turret.rotation.y; sh.update(s);
      rotorRate = dyeRotorRate(rotorRate, s, 8);
      spin(rotor, rotorRate, s.dt, 'y');
      for (const r of column.rollers) spin(r, rotorRate * 4, s.dt, 'y');
    },
  };
});

const cfg = (team: number, model: string, o: Parameters<typeof build>[0], tweak: (c: ReturnType<typeof build>) => void) => {
  const c = build(o);
  c.teamNumber = team; c.model = model;
  tweak(c);
  return normalizeRebuiltConfig(c);
};

export const MIRAGE_CAPACITY = 40, CYCLONE_CAPACITY = 50, MATTERHORN_CAPACITY = 40;
/** 3256's own figures (told to us by the team): 100 FUEL, 8-10 per second. */
export const AIMBOT_CAPACITY = 100;

export function cadBatchRebuiltTeamRobots(): TeamRobot[] {
  return [
    { id: 'mirage-1706', team: 1706, name: 'Mirage',
      description: '1706 Ratchet Rockers, Championship configuration. Two turrets side by side ("seeing double") with 3 in shooter wheels, rear accelerator wheels and 5 in inertia flywheels, each fed by its own spindexer floor; the intake and a black-walled hopper extension box slide out the back together. Both turrets share one simulated aim and alternate shots. Climber removed for Champs. 13 FUEL/s (team: 12–13). 40 FUEL is what fits in the modelled box [EST]; the real robot adds an expandable net roof whose extra capacity the team has not published. Speed is a simulator estimate.',
      source: 'Onshape public release "RB-MIRAGE" / "Mirage Public Release" https://cad.onshape.com/documents/23ba2ed5b3893ab97929c8b6; Chief Delphi "1706 Ratchet Rockers 2026 CAD Release - Mirage (Champs Version)"',
      config: cfg(1706, 'mirage-1706', { intake: 'both', aim: 'turret', hopper: MIRAGE_CAPACITY, tall: false, rate: 13, climb: 0 }, c => {
        // CAD frame 25 x 29 in (other plates reach 30.2 in wide); CAD top 0.548 m.
        c.frameLength = inch(25); c.frameWidth = inch(29); c.height = .55;
        c.launcher.height = .428; // over the back of the CAD's shooter wheels
        c.launcher.mounts = [1, -1].map(sign => ({ forward: .165, side: sign * .2225 }));
        c.launcher.muzzleForward = -.003;
        c.intake.reach = .2; c.intake.width = .66;
        c.maxSpeed = 4.6; setRebuiltAccuracy(c, 86);
      }) },
    { id: 'cyclone-1987', team: 1987, name: 'Cyclone',
      description: '1987 Broncobots. One turret sitting on the axis of a "dye rotor" floor that sweeps FUEL to a flex-wheel kicker up the centre column; the turret top is braced by a fixed "cell tower" post. 4 in urethane flywheel under a floating hood on a cycloidal drive. Clear clock-face hopper walls; the intake and the hopper end wall run out the back on racks. Loads the public CAD. Holds 50 FUEL (technical book). 16 FUEL/s: the book quotes an 18/s feed rate, early matches ran at 8–13. Speed is a simulator estimate.',
      source: '2026 Technical Book (teambroncobots.com); Onshape public release "2026_1987_Main" https://cad.onshape.com/documents/7f7a0e7897e017a2df0e247c; Chief Delphi 1987 Broncobots 2026 reveal and CAD threads',
      config: cfg(1987, 'cyclone-1987', { intake: 'both', aim: 'turret', hopper: CYCLONE_CAPACITY, tall: false, rate: 16, climb: 0 }, c => {
        // Drive Train billet rails: 25 in long x 30 in wide; CAD top 0.553 m.
        c.frameLength = inch(25); c.frameWidth = inch(30); c.height = .55;
        c.launcher.height = .50;
        c.launcher.mounts = [{ forward: .038, side: 0 }];
        c.launcher.muzzleForward = -.005; // over the flywheel's back, where the hood lets go [CAD]
        c.intake.reach = .2; c.intake.width = .70;
        c.maxSpeed = 4.6; setRebuiltAccuracy(c, 85);
      }) },
    { id: 'matterhorn-9496', team: 9496, name: 'Matterhorn',
      description: '9496 LYNK. Fixed full-width drum shooter with brass inertia flywheels and three printed shot guides, fed by a three-roller vertical feeder from a sloped roller floor; black hopper under a net. The intake pivots out the back on a sector gear and pulls the slotted hopper end out with it. Aimed by turning the chassis so the intake faces the HUB: the drum throws FUEL out toward the intake end. The net roof stretches (40 FUEL in the rigid box, 62 with the net). Loads the public CAD. About 16 FUEL/s, counted from match video; capacity and speed are simulator estimates.',
      source: 'Onshape public release "9496_2026_LYNK_Matterhorn_Public" https://cad.onshape.com/documents/768d7890bafac55a2a891aae; Chief Delphi 9496 build log',
      config: cfg(9496, 'matterhorn-9496', { intake: 'both', aim: 'align', dumper: true, hopper: MATTERHORN_CAPACITY, tall: false, rate: 16, climb: 0 }, c => {
        // Chassis 27 x 27 in; CAD top 0.556 m.
        c.frameLength = inch(27); c.frameWidth = inch(27); c.height = .55;
        c.launcher.height = .50; c.launcher.exitSpan = .57;
        // The drum throws FUEL toward the intake end from the same exit: the robot lines up with its intake facing the HUB.
        c.launcher.reversed = true;
        // Black net over the hopper stretches: 40 FUEL under the rigid rim, about 22 more under the net [EST].
        stretchNet(c, 22);
        fixedHood(c);
        c.intake.reach = .2; c.intake.width = .62;
        c.maxSpeed = 4.6; setRebuiltAccuracy(c, 84);
      }) },
    { id: 'aimbot-3256', team: 3256, name: 'Aimbot',
      description: '3256 WarriorBorgs. Tall (30 in) bump bot: a turret on an 8 in bearing carries a pivoting-hood shooter (3 in flywheel, inertia wheel, 1 in hood rollers) fed by a rotating spindexer floor and a feeder column, so it shoots on the move. A gear-driven slapdown intake out the back pushes the clear hopper end out with it. Holds 100 FUEL and shoots 8-10 per second (the team\'s figures; the binder\'s design target was ~7/s). Too tall for the TRENCH. Loads the supplied CAD. Drive speed is a simulator estimate.',
      source: 'User supplied "Real Real Main.glb" and the 2026 "AIMBOT TECH BINDER.pdf"; https://www.thebluealliance.com/team/3256/2026',
      config: cfg(3256, 'aimbot-3256', { intake: 'both', aim: 'turret', hopper: AIMBOT_CAPACITY, tall: true, rate: 9, climb: 0 }, c => {
        // MK5n swerve chassis 27 x 27 in (binder p.3, CAD rails +-0.34 m); hopper walls reach 0.754 m (CAD).
        c.frameLength = c.frameWidth = .68; c.height = inch(30);
        c.launcher.height = .554; // over the back of the CAD's flywheel
        // Turret ring centre 0.145 m forward and to the right of the frame centre (side is positive left).
        c.launcher.mounts = [{ forward: .145, side: -.145 }];
        c.launcher.muzzleForward = -.016;
        c.intake.reach = .22; c.intake.width = .62;
        c.maxSpeed = 4.3; setRebuiltAccuracy(c, 84);
      }) },
  ];
}
