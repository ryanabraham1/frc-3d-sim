import type * as THREE from 'three';
import { intakeZoneContains, type IntakeZone, type Robot, type RobotCommand } from '../robot/robot';
import { spawnClearance } from '../robot/spawnClearance';
import { drainSpilled } from '../robot/spill';
import type { SeasonContext, SeasonRules } from './season';

/**
 * One physics step of a match, in the order everything must happen: `driveRobot` for each robot, `collectPieces`, then
 * `stepPhysics`. The match authority (MatchSim) and the headless test sims all go through here, so tests exercise the
 * step the game runs.
 */

/** Driver assists, drive, climb requests, mechanisms and launching for one robot (set `r.enabled` first). `onLaunch` hears of each piece fired. */
export function driveRobot(ctx: SeasonContext, rules: SeasonRules, r: Robot, cmd: RobotCommand, dt: number, onLaunch?: (piece: number, pos: THREE.Vector3, vel: THREE.Vector3) => void): void {
  const { pool } = ctx;
  const enabled = r.enabled;
  // Driver-assist layers: season assists (e.g. reef auto-align) then chassis auto-align onto the shot target.
  if (enabled && rules.adjustCommand) cmd = rules.adjustCommand(r, cmd, dt);
  const target = cmd.pass && !cmd.shoot && rules.passTarget ? rules.passTarget(r) : rules.aimTarget(r);
  if (enabled) cmd = r.autoAlign(cmd, target);
  r.lastCommand = cmd;
  r.overheadLimit = rules.overheadClearance?.(r) ?? Infinity;
  r.drive(cmd, dt);
  if (enabled) {
    if (cmd.descend && r.isClimbing) rules.requestDescend(r);
    else if (cmd.climb !== null && !r.isClimbing && !r.tippedOver && r.config.climber.maxLevel > 0) rules.requestClimb(r, cmd.climb);
  }
  r.tick(dt);
  drainSpilled(r, pool);
  r.aimTurretAt(target, dt);
  if (!rules.handleMechanisms) r.advanceScoringMechanisms(dt);
  if (!enabled || rules.handleMechanisms?.(r, cmd, dt) || !(cmd.shoot || cmd.pass || r.midShot)) return;
  const shot = r.launch(target, ctx.rng, !(cmd.shoot || cmd.pass));
  if (!shot) return;
  const idx = r.held.pop()!;
  pool.placeWorld(idx, shot.pos, shot.vel, shot.rot);
  if (r.config.launcher.exitInside || shot.rot) pool.releaseGhost(idx, () => spawnClearance(r, pool.position(idx), pool.colliderRadius, shot.rot ? pool.colliderRadius : pool.colliderHalfHeight) > 0.02);
  r.noteLaunch(idx);
  rules.onLaunch(r, idx);
  onLaunch?.(idx, shot.pos, shot.vel);
}

/** Robots swallow pieces inside their capture zone (seasons with their own pickup rules set `handlesIntake`). */
export function collectPieces(ctx: SeasonContext, rules: SeasonRules, dt: number, collectors: readonly Robot[] = ctx.robots): void {
  if (rules.handlesIntake) return;
  const { pool, robots } = ctx;
  const zones: { r: Robot; z: IntakeZone }[] = [];
  for (const r of collectors) {
    r.tickIntake(dt);
    const z = r.lastCommand.intake && r.intakeRoom > 0 ? r.intakeZone() : null;
    // A real-body hopper catches floor FUEL by roller contact (StowBay); only its station funnel is a zone.
    if (z && r.capturesByContact) z.ground = null;
    if (z && (z.ground || z.station)) zones.push({ r, z });
  }
  for (let i = 0; i < pool.count && zones.length; i++) {
    if (pool.state[i] !== 'field') continue;
    const p = pool.position(i);
    for (let k = 0; k < zones.length; k++) {
      const { r, z } = zones[k];
      // Cheap zone test first; the shield test reads other robots' poses through WASM.
      if (r.justLaunched(i) || !intakeZoneContains(z, p, pool.radius, 0.4)) continue;
      if (robots.some((other) => other !== r && other.shieldsPiece(p, pool.radius))) continue;
      r.noteCapture(p);
      pool.hold(i, r.id);
      r.held.push(i);
      if (r.intakeRoom <= 0) zones.splice(k, 1);
      break;
    }
  }
}

export function stepPhysics(ctx: SeasonContext, rules: SeasonRules, dt: number): void {
  rules.beforeStep(dt);
  ctx.pool.updateDamping();
  ctx.physics.step();
  // Firm hopper faces after every step, so no step's push through a wall is ever drawn.
  for (const r of ctx.robots) r.bay?.settle();
  rules.afterStep(dt);
}
