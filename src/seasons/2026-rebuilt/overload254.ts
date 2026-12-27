import * as THREE from 'three';
import { bar, box, decal, deployableIntake, drivebase, fillBlock, hoodShell, hopperWalls, INTAKE_RUBBER, lattice, mat, pivot, plate, registerRobotModel, roller, spin, tubeMat, darkTubeMat, approach, dyeRotor, flowAt, hopperStow, jitter, overBumperIntake, type ModelKit } from '@engine/robot/models';
import { adaptedDumper, adaptedRotorColumn, adaptedTurretShooter } from '@engine/robot/adaptedCadParts';
import { hoodFor, turretShooter } from '@engine/robot/turretShooter';
import { scoringApproach } from '@engine/robot/scoringReadiness';
import { inch } from '@engine/units';
import { hopperNetCeiling, launcherExitOffsets } from '@engine/robot/config';
import { slidingHopper } from '@engine/robot/slidingHopper';
import { dyeFeed, FUEL, FUEL_R, flywheelSpeed, latchDeploy } from './rebuiltParts';

// ── 254 Overload (photo: Chief Delphi "Team 254 Presents: Overload"): a low black smoked hopper box covered in sponsor
//    decals and the NASA logo, a full-width wall of black pocketed shooter plates with long rollers at the front, and
//    an intake that slides out the back on blue triangulated truss rails ──
registerRobotModel('overload-254', (k: ModelKit) => {
  const c = k.config;
  const L = c.frameLength;
  const W = c.frameWidth;
  const H = c.height;
  const bt = c.bumperTop;
  const black = mat(0x141518, { metal: 0.35, rough: 0.5 });
  const blue = mat(0x1f5fd0, { metal: 0.6, rough: 0.35 });
  const blueTube = tubeMat(0x1f5fd0);
  const smoke = mat(0x1e2024, { opacity: 0.6, metal: 0.1, rough: 0.25 });
  const side = k.groundSide;
  const db = drivebase(k, { motorRing: 0x1f5fd0 });
  // Closed smoked hopper box behind the shooter with a light lid.
  const hx = -L * 0.12;
  const hl = L * 0.72;
  const hopH = H - bt - 0.03;
  hopperWalls(k.visual, { intakeSide: k.groundSide, floorDepth: .12, x: hx, y0: bt, length: hl, width: W * 0.98, height: hopH, m: smoke });
  // Flexible net roof is drawn by Robot from hopperExpansion, following actual load.
  const fill = fillBlock(k.visual, { x: hx, y0: bt + 0.03, length: hl * 0.97, width: W * 0.97, height: (c.hopperExpansion?.fullHeight ?? H) - bt - .04, color: FUEL, capacity: c.hopperCapacity, ceiling: hopperNetCeiling(c) });
  for (const sz of [-1, 1]) {
    const rotY = sz > 0 ? 0 : Math.PI;
    const z = sz * (W * 0.49 + 0.006);
    let y = H - 0.08;
    for (const name of ['Greg & Gloria Shean', 'VIVIDHOSTING    LinkedIn', 'BOEING    THE GO FAMILY', 'Johnson&Johnson MedTech']) {
      decal(k.visual, name, { w: hl * 0.62, h: 0.03, x: hx - hl * 0.12, y, z, rotY });
      y -= 0.055;
    }
    decal(k.visual, 'NASA', { w: 0.11, h: 0.11, round: true, background: '#1d4fa3', x: hx + hl * 0.36, y: H - 0.13, z, rotY });
  }
  const legacyShooter = new THREE.Group(); k.visual.add(legacyShooter);
  // Shooter across the full width at the front: a wall of pocketed black plates, long rollers along the top.
  const sx = L / 2 - 0.09;
  const shooterPts: [number, number][] = [[-0.08, bt], [0.08, bt], [0.08, H - 0.12], [0.02, H - 0.02], [-0.08, H - 0.02]];
  const wheels: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const z = -W * 0.45 + (i * W * 0.9) / 3;
    const p = plate(legacyShooter, shooterPts, 0.008, black, z, [[0, bt + 0.08, 0.03], [0, (bt + H) / 2, 0.035], [0.02, H - 0.1, 0.025]]);
    p.position.x = sx;
  }
  wheels.push(roller(legacyShooter, 0.045, W * 0.92, black, sx + 0.02, H - 0.08), roller(legacyShooter, 0.035, W * 0.92, black, sx - 0.07, H - 0.04));
  const flywheel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 24), mat(0x8a9099, { metal: 0.8, rough: 0.3 }));
  flywheel.rotation.x = Math.PI / 2;
  flywheel.position.set(sx - 0.01, (bt + H) / 2, W * 0.47);
  legacyShooter.add(flywheel);
  for (const sz of [-1, 1]) bar(legacyShooter, [sx - 0.08, H - 0.015, sz * W * 0.47], [sx + 0.08, H - 0.015, sz * W * 0.47], 0.02, blueTube);
  bar(legacyShooter, [sx - 0.08, H - 0.015, -W * 0.47], [sx - 0.08, H - 0.015, W * 0.47], 0.02, blueTube);
  box(legacyShooter, 0.2, 0.015, W * 0.9, black, sx - 0.03, H - 0.14, 0);
  const hood = pivot(legacyShooter, sx + 0.04, H - 0.06);
  hoodShell(hood, 0.05, W * 0.9, black);
  const cadShooter = adaptedDumper(k.visual, { x: sx + .02, y: H - .065, width: W * .92, color: 0x141518 });
  legacyShooter.visible = !cadShooter;
  // Intake slides out the back on blue truss rails.
  const slide = new THREE.Group();
  k.visual.add(slide);
  for (const sz of [-1, 1]) lattice(slide, [side * (L / 2 - 0.25), bt - 0.02, sz * (W / 2 - 0.03)], [side * 0.36, 0, 0], [0, 0.07, 0], { cells: 5, w: 0.016, m: blue, zig: true });
  const rollers = [roller(slide, 0.03, W * 0.9, INTAKE_RUBBER(), side * (L / 2 + 0.1), bt - 0.03), roller(slide, 0.025, W * 0.9, INTAKE_RUBBER(), side * (L / 2 + 0.05), bt + 0.03)];
  const hop = slidingHopper(k);
  let out = 0;
  let beltSpin = 0;
  let hoodAng = 0;
  const pile = hopperStow({ x: hx, y0: bt + 0.03, length: hl * 0.9, width: W * 0.9, height: hopH, r: FUEL_R });
  return {
    replaces: ['chassis', 'launcher', 'hopper', 'intakeRollers', 'climber', 'funnel'],
    lightAt: [hx, H - 0.02, 0],
    flow: {
      // Under the low roller, over the upper one and straight into the back of the hopper.
      intake: () => {
        const z = jitter(W * 0.6);
        return [flowAt(k, rollers[0], -side * 0.02, 0.03, z), flowAt(k, rollers[1], -side * 0.03, 0.04, z), new THREE.Vector3(side * (L / 2 - 0.12), bt + 0.05 + FUEL_R, z * 0.8)];
      },
      stow: pile.stow,
      // Full-width shooter: each ball rolls forward along the floor in its lane, up the pocketed plates into the rollers.
      feed: (shot = 0) => {
        const exits = launcherExitOffsets(c), z = -exits[shot % exits.length];
        return [new THREE.Vector3(hx + hl * 0.2, bt + 0.04 + FUEL_R, z), new THREE.Vector3(sx - 0.07, bt + 0.05 + FUEL_R, z), new THREE.Vector3(sx - 0.04, H - 0.16, z), new THREE.Vector3(sx + 0.03, H - 0.06, z), new THREE.Vector3(L / 2 - 0.04, H - 0.02, z)];
      },
    },
    update(s) {
      db.update(s);
      pile.setFill(s.fill);
      // Out to collect; pulled back in while shooting so it squeezes FUEL toward the shooter.
      out = approach(out, !(s.enabled || s.deployed) ? 0 : s.firing > 0 ? 0.3 : 1, 5, s.dt);
      slide.position.x = side * (out - 1) * 0.12;
      hop.set(out, s.fill);
      beltSpin = s.enabled && (s.intaking || s.firing > 0) ? 24 : 0;
      for (const r of rollers) spin(r, -side * beltSpin, s.dt);
      fill.set(s.fill);
      const fs = flywheelSpeed(s);
      for (const r of wheels) spin(r, -fs, s.dt);
      spin(flywheel, fs, s.dt, 'y');
      // Dumper hood: lies flat until the driver shoots, then lifts to the solved angle (range-dependent).
      hoodAng = scoringApproach(hoodAng, s.aiming || s.firing > 0 ? 0.15 + hoodFor(s.hood) * 0.8 : -0.25, 5, s.dt);
      hood.rotation.z = hoodAng;
      cadShooter?.update(s);
    },
  };
});

