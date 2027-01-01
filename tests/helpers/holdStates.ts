import type RAPIER_NS from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { HeadlessSim } from '../../src/engine/testing/headless';
import { IDLE_COMMAND, type RobotCommand } from '../../src/engine/robot/robot';
import { cloneConfig, stationFace, type RobotConfig } from '../../src/engine/robot/config';
import { reefscape2025 as season } from '../../src/seasons/2025-reefscape';
import * as C from '../../src/seasons/2025-reefscape/constants';

export const HOLD_STATES = ['floor', 'station', 'stow', 'L1', 'L1in', 'L2', 'L3', 'L4', 'harvest', 'algae', 'both', 'net', 'proc', 'afloor'] as const;

/**
 * Drives one REEFSCAPE robot, in the real physics loop, through every state in which it holds or moves a game piece.
 * `onFrame(sim, tag, deep)` runs after every drawn step (`deep` = worth an expensive check), `onStart` before each state,
 * `optimize` draws the robot as a match does. `log` gets the states it could not finish.
 */
export function playHoldStates(RAPIER: typeof RAPIER_NS, cfg0: RobotConfig, lists: readonly string[],
  onFrame: (sim: HeadlessSim, tag: string, deep: boolean) => void, onStart: () => void, log: (s: string) => void, optimize = true): void {
  const start = (pose: { x: number; y: number; yaw: number }) => {
    const sim = new HeadlessSim(season, RAPIER, { robot: cloneConfig(cfg0), alliance: 'blue', pose, station: 2, optimize });
    sim.rules.onPeriodChange(sim.ctx.clock.start()); for (const c of sim.ctx.clock.advance(18)) sim.rules.onPeriodChange(c);
    for (const i of sim.robot.held.splice(0)) sim.pool.reserve(i);
    for (let i = 0; i < sim.pool.count; i++) if (sim.pool.state[i] !== 'reserve') sim.pool.reserve(i, 'spare');
    return sim;
  };
  const go = (sim: HeadlessSim, secs: number, cmd: RobotCommand, tag: string | null, every = 3, until?: () => boolean) => {
    for (let n = 0; n < secs * 90; n++) {
      for (const c of sim.ctx.clock.advance(sim.physics.dt)) sim.rules.onPeriodChange(c);
      sim.step(cmd); sim.robot.syncVisual(1 / 90); sim.rules.updateVisuals(1 / 90, 0);
      if (tag) onFrame(sim, tag, n % every === 0);
      if (until?.()) return true;
    }
    return !until;
  };
  const hold = (sim: HeadlessSim, i: number) => { sim.pool.hold(i, 0); sim.robot.held.push(i); };
  const rc = C.reefCenter('blue'), A = C.CORAL_COUNT + 12, mech = (s: HeadlessSim) => (s.rules as any).mechanisms.get(0);
  
  // The driver backs away from the REEF; the mechanism comes down on the way.
  const leave = (sim: HeadlessSim, tag: string) => { const p = sim.robot.pose, d = Math.hypot(p.x - rc.x, p.y - rc.y); go(sim, 1, { ...IDLE_COMMAND, vx: (p.x - rc.x) / d * 1.5, vy: (p.y - rc.y) / d * 1.5 }, tag); };
  const run = (tag: string, f: () => void) => { if (lists.includes(tag)) { onStart(); try { f(); } catch (e) { log(`!! ${tag}: ${(e as Error).stack?.split("\n").slice(0, 5).join(" | ")}`); } } };
  const mouth = (sim: HeadlessSim, z: number, inside: (w: THREE.Vector3) => boolean, mid = true) => { const o = sim.robot.pose; for (let d = 0.2; d < 1.4; d += 0.02) for (let k = 0; k < 126; k++) for (let a = k * 0.05, q = 0; q < 1; q++) { const x = o.x + Math.cos(a) * d, y = o.y + Math.sin(a) * d; if (inside(sim.frame.toWorld(x, y, z))) { let e = d; while (e < 1.6 && inside(sim.frame.toWorld(o.x + Math.cos(a) * (e + 0.02), o.y + Math.sin(a) * (e + 0.02), z))) e += 0.02; const m = mid ? e - 0.05 : d; return { x: o.x + Math.cos(a) * m, y: o.y + Math.sin(a) * m, z }; } } return null; };
  if (cfg0.intake.ground !== false) run('floor', () => {
    const sim = start({ x: 2.2, y: 2.2, yaw: 0 }), cmd = { ...IDLE_COMMAND, intake: true }; go(sim, 1, cmd, null);
    const at = mouth(sim, C.CORAL_RADIUS, (w) => sim.robot.groundMouthContains(w, C.CORAL_RADIUS)); if (!at) return log('!! no floor mouth');
    sim.pool.placeField(0, at.x, at.y, C.CORAL_RADIUS); go(sim, 0.02, cmd, 'floor');
    go(sim, 2, cmd, 'handoff', 1, () => sim.robot.held.includes(0) && mech(sim).handoff === 0); go(sim, 1, cmd, 'held+intaking'); go(sim, 1, IDLE_COMMAND, 'stow-after'); log(`floor held=${sim.robot.held}`); sim.dispose(); });
  if (cfg0.intake.station) run('station', () => {
    // Bumper 0.3 m off the CORAL STATION wall, station side to the chute.
    const st = C.stations('blue')[0], face = stationFace(cfg0), d = face.half - cfg0.bumperThickness + 0.4;
    const sim = start({ x: st.x + Math.cos(st.yaw) * d, y: st.y + Math.sin(st.yaw) * d, yaw: st.yaw + Math.PI - face.yaw }), cmd = { ...IDLE_COMMAND, intake: true }; go(sim, 1, cmd, null);
    // A HUMAN PLAYER's CORAL down the real CHUTE: captured where it really arrives.
    (sim.ctx as { playerRobot: unknown }).playerRobot = sim.robot; for (let n = 0; n < 3; n++) sim.pool.reserve(n, 'station:blue');
    (sim.rules as any).dropCoral('blue', 0, sim.robot);
    go(sim, 2, cmd, 'station', 1); log(`station held=${sim.robot.held}`); sim.dispose(); });
  run('stow', () => { const sim = start({ x: 2.2, y: 2.2, yaw: 0 }); hold(sim, 0); go(sim, 1.2, IDLE_COMMAND, null); go(sim, 0.1, IDLE_COMMAND, 'stow'); sim.dispose(); });
  for (const level of [1, 2, 3, 4]) run(`L${level}`, () => {
    const sim = start(season.testing!.scoringSpots('blue')[0]); hold(sim, 0); go(sim, 1, { ...IDLE_COMMAND, scoringLevel: level }, null);
    const cmd = { ...IDLE_COMMAND, shoot: true, scoringLevel: level };
    const seen = go(sim, 5, cmd, `L${level}-raise`, 3, () => (mech(sim).eject ?? 0) > 0); go(sim, 1.6, cmd, `L${level}-eject`, 1, () => !sim.robot.held.length); if (!seen || sim.robot.held.length) log(`!! L${level} not released`); go(sim, 0.3, IDLE_COMMAND, `L${level}-after`); leave(sim, `L${level}-after`); sim.dispose(); });
  if (cfg0.placement!.troughFrom === 'intake') run('L1in', () => {
    // Collected with L1 selected: it stays in the floor intake, and is scored from there.
    const cmd = { ...IDLE_COMMAND, intake: true, scoringLevel: 1 };
    const collect = () => { const sim = start({ x: 2.2, y: 2.2, yaw: 0 }); go(sim, 1, cmd, null); const at = mouth(sim, C.CORAL_RADIUS, (w) => sim.robot.groundMouthContains(w, C.CORAL_RADIUS))!; sim.pool.placeField(0, at.x, at.y, C.CORAL_RADIUS); return sim; };
    const sim = collect(); go(sim, 1, cmd, 'L1in-pickup', 1); go(sim, 0.5, { ...IDLE_COMMAND, scoringLevel: 1 }, 'L1in-hold');
    if (!mech(sim).inIntake) log('!! L1in: the CORAL left the floor intake');
    const spot = season.testing!.scoringSpots('blue')[0], side = cfg0.intake.groundYaw ?? Math.PI; sim.robot.resetTo({ ...spot, x: spot.x + 0.35, yaw: spot.yaw - side }); sim.robot.held.splice(0); hold(sim, 0); mech(sim).inIntake = true; go(sim, 0.3, { ...IDLE_COMMAND, scoringLevel: 1 }, null);
    const score = { ...IDLE_COMMAND, shoot: true, scoringLevel: 1 };
    const seen = go(sim, 5, score, 'L1in-raise', 3, () => (mech(sim).eject ?? 0) > 0); go(sim, 1.6, score, 'L1in-eject', 1, () => !sim.robot.held.length); if (!seen || sim.robot.held.length) log('!! L1in not released');
    go(sim, 0.5, cmd, 'L1in-after', 3); leave(sim, 'L1in-after'); sim.dispose();
    // Another level selected with the CORAL still in the intake: it is handed to the end effector after all.
    const other = collect(); go(other, 1, cmd, null); go(other, 2.5, { ...IDLE_COMMAND, scoringLevel: 4 }, 'L1in-rehand', 1, () => !mech(other).inIntake && mech(other).handoff === 0); if (mech(other).inIntake || mech(other).handoff) log('!! L1in: no handoff for L4'); go(other, 0.5, { ...IDLE_COMMAND, scoringLevel: 4 }, 'L1in-rehand'); other.dispose(); });
  if (cfg0.intake.secondary) {
    const d = C.REEF_APOTHEM + 0.2 + cfg0.frameLength / 2;
    run('harvest', () => { for (const f of [0, 1]) { const y = C.sideYaw('blue', f * Math.PI / 3), sides = cfg0.placement!.scoreSide === 'sides', yaw = y + Math.PI - (sides ? Math.PI / 2 : 0), [tx, ty] = cfg0.placement!.algaeToolOffset ?? cfg0.placement!.toolOffset ?? [0, 0];
      const [ox, oy] = sides ? [tx, 0] : [0, ty]; // drive so that the tool, not the robot's centre, faces the ball
      const sim = start({ x: rc.x + Math.cos(y) * d - ox * Math.cos(yaw) + oy * Math.sin(yaw), y: rc.y + Math.sin(y) * d - ox * Math.sin(yaw) - oy * Math.cos(yaw), yaw }); const i = (sim.rules as any).algaeIndex('blue', f); sim.pool.reserve(i, `reef:blue:${f}`); const cmd = { ...IDLE_COMMAND, intake: true, algaeMode: true };
      if (!go(sim, 3, cmd, `harvest${f}`, 2, () => sim.robot.held.includes(i))) log(`!! harvest${f} failed`); go(sim, 0.8, cmd, `harvest${f}-held`, 2); leave(sim, `harvest${f}-stow`); go(sim, 0.6, IDLE_COMMAND, `harvest${f}-stow`, 2); sim.dispose(); } });
    run('algae', () => { const sim = start({ x: 2.2, y: 2.2, yaw: 0 }); hold(sim, A); go(sim, 1.2, IDLE_COMMAND, null); go(sim, 0.1, IDLE_COMMAND, 'algae'); go(sim, 1, { ...IDLE_COMMAND, intake: true }, 'algae+intaking'); sim.dispose(); });
    if (cfg0.hopperCapacity > 1) run('both', () => { const sim = start({ x: 2.2, y: 2.2, yaw: 0 }); hold(sim, 0); hold(sim, A); go(sim, 1.2, IDLE_COMMAND, null); go(sim, 0.1, IDLE_COMMAND, 'both'); go(sim, 1, { ...IDLE_COMMAND, intake: true }, 'both+intaking'); sim.dispose(); });
    if (cfg0.options?.net) run('net', () => { const n = C.netCenter('blue'), sim = start({ x: n.x - 1.5, y: n.y, yaw: cfg0.placement!.netSide === 'back' ? Math.PI : cfg0.placement!.scoreSide === 'sides' ? Math.PI / 2 : 0 }); hold(sim, A); go(sim, 1, IDLE_COMMAND, null); if (!go(sim, 4, { ...IDLE_COMMAND, pass: true }, 'net', 3, () => !sim.robot.held.length)) log('!! net not released'); sim.dispose(); });
    if (cfg0.processor!.enabled) run('proc', () => { const p = C.processor('blue'), sides = cfg0.placement!.scoreSide === 'sides', [tx, ty] = cfg0.placement!.algaeToolOffset ?? cfg0.placement!.toolOffset ?? [0, 0];
      const sim = start({ x: p.x - (sides ? tx : ty), y: 0.85, yaw: sides ? 0 : -Math.PI / 2 }); hold(sim, A); go(sim, 1, IDLE_COMMAND, null); if (!go(sim, 3, { ...IDLE_COMMAND, pass: true }, 'proc', 2, () => !sim.robot.held.length)) log('!! proc not released'); sim.dispose(); });
    if (cfg0.options?.algaeGround) run('afloor', () => { const sim = start({ x: 2.2, y: 2.2, yaw: 0 }), cmd = { ...IDLE_COMMAND, intake: true, algaeMode: true }; go(sim, 1, cmd, null);
      const at = mouth(sim, C.ALGAE_RADIUS, (w) => sim.robot.groundMouthContains(w, C.ALGAE_RADIUS, 'algae')); if (!at) return log('!! no algae mouth'); sim.pool.placeField(A, at.x, at.y, C.ALGAE_RADIUS); go(sim, 1, cmd, 'afloor', 2); go(sim, 1, IDLE_COMMAND, 'afloor-stow', 2); log(`afloor held=${sim.robot.held}`); sim.dispose(); });
  }
}
