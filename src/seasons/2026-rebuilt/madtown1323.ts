import * as THREE from 'three';
import { bar, box, decal, deployableIntake, drivebase, fillBlock, hoodShell, hopperWalls, INTAKE_RUBBER, lattice, mat, pivot, plate, registerRobotModel, roller, spin, tubeMat, darkTubeMat, approach, dyeRotor, flowAt, hopperStow, jitter, overBumperIntake, type ModelKit } from '@engine/robot/models';
import { adaptedDumper, adaptedRotorColumn, adaptedTurretShooter } from '@engine/robot/adaptedCadParts';
import { hoodFor, turretShooter } from '@engine/robot/turretShooter';
import { scoringApproach } from '@engine/robot/scoringReadiness';
import { inch } from '@engine/units';
import { hopperNetCeiling, launcherExitOffsets } from '@engine/robot/config';
import { slidingHopper } from '@engine/robot/slidingHopper';
import { dyeFeed, FUEL, FUEL_R, flywheelSpeed, latchDeploy } from './rebuiltParts';

// ── 1323 MadTown (match photos, 2026 Champs): squared-off black hopper box with sponsor panels (WE BELIEVE,
//    fabworks…), a black slatted cage on top, a turret over a dye rotor like 4414's, and a black slatted SHOT BLOCKER
//    hinged on the top edge of the intake side that swings out and up over a neighbouring trench robot's shooter ──
registerRobotModel('madtown-2026-1323', (k: ModelKit) => {
  const c = k.config;
  const L = c.frameLength;
  const W = c.frameWidth;
  const H = c.height;
  const bt = c.bumperTop;
  const blue = mat(0x2d6fe0, { metal: 0.5, rough: 0.4 });
  const black = mat(0x131417, { metal: 0.3, rough: 0.55 });
  const blackTube = darkTubeMat(0x17181b);
  const smoke = mat(0x1d1f23, { opacity: 0.62, metal: 0.1, rough: 0.3 });
  const side = k.groundSide;
  const db = drivebase(k, { motorRing: 0x2d6fe0 });
  const hopH = H - bt - 0.04;
  hopperWalls(k.visual, { intakeSide: k.groundSide, floorDepth: .12, x: 0, y0: bt, length: L * 0.96, width: W * 0.96, height: hopH, m: smoke });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar(k.visual, [sx * L * 0.48, bt, sz * W * 0.48], [sx * L * 0.48, H - 0.02, sz * W * 0.48], 0.022, blackTube);
  // Slatted black cage around the top of the hopper.
  for (const sz of [-1, 1]) lattice(k.visual, [-L * 0.48, H - 0.1, sz * W * 0.48], [L * 0.96, 0, 0], [0, 0.08, 0], { cells: 7, w: 0.012, m: black });
  for (const sz of [-1, 1]) {
    const rotY = sz > 0 ? 0 : Math.PI;
    const z = sz * (W * 0.48 + 0.006);
    decal(k.visual, 'WE BELIEVE', { w: 0.16, h: 0.035, x: -L * 0.22, y: H - 0.15, z, rotY });
    decal(k.visual, 'fabworks', { w: 0.14, h: 0.03, x: -L * 0.22, y: bt + hopH * 0.35, z, rotY });
    decal(k.visual, 'AT', { w: 0.07, h: 0.05, x: 0, y: H - 0.15, z, rotY });
    decal(k.visual, 'MADTOWN', { w: 0.15, h: 0.035, x: L * 0.22, y: H - 0.16, z, rotY });
  }
  // The net roof stretches over the load: FUEL past the rigid box rides up into its dome.
  const fill = fillBlock(k.visual, { x: 0, y0: bt + 0.03, length: L * 0.97, width: W * 0.97, height: (c.hopperExpansion?.fullHeight ?? H) - bt - .04, color: FUEL, capacity: c.hopperCapacity, inside: (x,z) => Math.hypot(x,z) > .095, ceiling: hopperNetCeiling(c) });
  // Concentric floor rotor, feed column and turret bearing at the center of the chassis.
  const tx = 0;
  const rr = Math.min(L, W) * 0.42;
  const dye = dyeRotor(k.visual, { x: 0, y0: bt + 0.02, R: rr, wallH: 0.09, towerX: tx, towerR: 0.085, towerTop: H - 0.08, plate: black, accent: blue, motors: 2, motorSide: 1 });
  const cadColumn = adaptedRotorColumn(k.visual, { x: tx, y0: bt + .02, top: H - .08, radius: .085, color: 0x2d6fe0 });
  if (cadColumn) dye.tower.visible = false;
  const t = k.turret;
  t.position.set(tx, H - 0.07, 0);
  const sh = adaptedTurretShooter(t, { width: .20, topY: .06, color: 0x2d6fe0 }) ?? turretShooter(t, { width: Math.max(0.19, 0.15 + 0.04), wheel: mat(0x2b2d31, { rough: 0.7 }), plate: black, accent: blue, height: 0.15, topY: 0.06 });
  // Photo reference: horizontal slotted shield carried by an upright lifting frame.
  const b = c.shotBlocker!;
  const len = b.reach;
  const hinge = pivot(k.visual, side * L / 2, H);
  hinge.name = 'madtown-blocker-lift';
  const panel = new THREE.Group();
  panel.name = 'madtown-blocker-shield';
  hinge.add(panel);
  for (const z of [-b.width / 2, b.width / 2]) bar(panel, [0, 0, z], [len, 0, z], 0.02, blackTube);
  for (let i = 0; i <= 4; i++) bar(panel, [(len * i) / 4, 0, -b.width / 2], [(len * i) / 4, 0, b.width / 2], 0.015, black);
  for (let i = 1; i < 8; i++) box(panel, len, 0.006, 0.012, black, len / 2, 0.005, -b.width / 2 + (b.width * i) / 8);
  const liftPosts: THREE.Mesh[] = [];
  const blockerWall = box(k.visual,.008,1,b.width,black,side*L/2,H,0);
  blockerWall.name = 'madtown-blocker-wall';
  for (const z of [-b.width*.42,b.width*.42]) {
    bar(k.visual,[side*(L/2-.025),bt,z],[side*(L/2-.025),H-.025,z],.026,blackTube);
    const post = box(k.visual,.018,1,.018,k.mats.alu,side*(L/2-.025),H,z);
    liftPosts.push(post);
    roller(k.visual,.027,.026,black,side*(L/2-.025),H-.05,z);
  }
  const intake = deployableIntake(k, { reach: c.intake.reach, rollers: 2, frame: blackTube });
  const slide = slidingHopper(k);
  const deploy = { v: 0 };
  let rotorRate = 0;
  const pile = hopperStow({ x: 0, y0: bt + 0.03, length: L * 0.9, width: W * 0.9, height: hopH, r: FUEL_R });
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [side * L * 0.4, H - 0.01, W * 0.4],
    flow: { intake: overBumperIntake(k, intake.tip, FUEL_R), stow: pile.stow, feed: dyeFeed(k, dye, sh.flywheel) },
    update(s) {
      db.update(s);
      pile.setFill(s.fill);
      { const dv = latchDeploy(deploy, s); intake.update(s, dv); slide.set(dv, s.fill); }
      fill.set(s.fill);
      rotorRate = approach(rotorRate, !s.enabled ? 0 : s.firing > 0 ? 8 : -1.2, 6, s.dt);
      spin(dye.floor, rotorRate, s.dt, 'y');
      for (const r of dye.rollers) spin(r, rotorRate * 4, s.dt, 'y');
      sh.update(s);
      cadColumn?.update(s);
      hinge.position.set(side*L/2,H+b.rise*s.blocker,0);
      // Pack the slotted shield into the intake-side bay so the centered hood can turn while stowed.
      const shieldLength = .55+.45*s.blocker;
      panel.position.x = side*b.reach*(s.blocker-1)*shieldLength;
      panel.scale.x = side*shieldLength;
      blockerWall.visible = s.blocker>.02;
      blockerWall.scale.y = Math.max(.001,b.rise*s.blocker);
      blockerWall.position.y = H+b.rise*s.blocker/2;
      for (const post of liftPosts) {
        post.scale.y = .03+b.rise*s.blocker;
        post.position.y = H-.015+b.rise*s.blocker/2;
      }
    },
  };
});

