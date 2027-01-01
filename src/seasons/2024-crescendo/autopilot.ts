import { aroundCircles, CycleBot } from '@engine/ai/cycleBot';
import { NEED } from '@engine/ai/space';
import { dist, turnToward } from '@engine/ai/steering';
import type { AutoPilot, AutoRoutine, SeasonContext } from '@engine/core/season';
import { IDLE_COMMAND, type Robot, type RobotCommand } from '@engine/robot/robot';
import * as C from './constants';
import { stageObstacles } from './obstacles';
import type { CrescendoRules } from './rules';

export const AUTO_ROUTINES: AutoRoutine[] = [
  { id: 'wing-4', label: 'Speaker + 3 wing notes', description: 'Shoot the preload into the SPEAKER, then collect and shoot each NOTE on your WING SPIKE MARKS.' },
  { id: 'center-2', label: 'Speaker + 2 center notes', description: 'Shoot the preload, then bring back the two CENTER LINE NOTES on your side of the field and shoot them from the WING.' },
  { id: 'amp-2', label: 'Amp + wing note', description: 'Score the preload in the AMP, then collect the AMP-side WING NOTE and shoot it.' },
  { id: 'shoot-leave', label: 'Shoot + leave', description: 'Shoot the preload and drive out of the ROBOT STARTING ZONE for LEAVE.' },
  { id: 'leave', label: 'Leave only', description: 'Drive out of the ROBOT STARTING ZONE (2 pts).' },
  { id: 'none', label: 'Do nothing', description: 'Stay still during AUTO.' },
];

type Phase = 'shoot' | 'amp' | 'collect' | 'return' | 'leave' | 'idle';

/** Scripted AUTO for a player's robot (drivers may not control robots in AUTO [M 6.4]). */
export class CrescendoAutoPilot implements AutoPilot {
  private phase: Phase;
  private shootTime = 0;
  private readonly visited = new Set<number>();
  private shots = 0;
  private readonly startY: number;
  /** Does the driving: round the STAGE legs and partners, and out of a partner's way. */
  private readonly driver: CycleBot;
  private dt = 0;

  constructor(private readonly ctx: SeasonContext, private readonly rules: CrescendoRules, private readonly robot: Robot, private readonly routine: string) {
    this.phase = routine === 'none' ? 'idle' : routine === 'leave' ? 'leave' : routine === 'amp-2' ? 'amp' : 'shoot';
    this.startY = robot.pose.y;
    const legs = stageObstacles(robot);
    this.driver = new CycleBot(ctx, robot, { accepts: () => false, supply: () => robot.pose, score: () => ({ ...IDLE_COMMAND }), route: (goal) => aroundCircles(robot.pose, goal, legs) });
  }

  private faceSpeaker(): number {
    const r = this.robot;
    const s = C.speakerAim(r.alliance);
    return Math.atan2(s.y - r.pose.y, s.x - r.pose.x);
  }

  private steer(cmd: RobotCommand, to: { x: number; y: number }, yaw: number, speed = 3.2, need: number = NEED.normal): number {
    const d = this.driver.go(to, yaw, speed, this.dt, need, 0.9);
    cmd.vx = d.vx;
    cmd.vy = d.vy;
    cmd.omega = d.omega;
    return dist(this.robot.pose, to);
  }

  private nextNote(): number | null {
    const { pool, frame } = this.ctx;
    const r = this.robot;
    const wing = this.routine === 'center-2' ? [6, 7, 8, 9, 10] : r.alliance === 'blue' ? [0, 1, 2] : [3, 4, 5];
    if (this.routine === 'center-2' && this.shots >= 3) return null;
    const options = wing.filter((i) => pool.state[i] === 'field' && !this.visited.has(i));
    if (this.routine === 'center-2') {
      // Our side of the CENTER LINE, nearest our starting lane first (the other center robot takes the other end).
      options.sort((x, y) => Math.abs(frame.toField(pool.position(x)).y - this.startY) - Math.abs(frame.toField(pool.position(y)).y - this.startY));
      return options.filter((i) => Math.abs(frame.toField(pool.position(i)).x - C.L / 2) < 0.3)[0] ?? null;
    }
    if (this.routine === 'amp-2') options.sort((x, y) => y - x); // AMP-side note first
    else options.sort((x, y) => {
      const px = frame.toField(pool.position(x)), py = frame.toField(pool.position(y));
      return Math.hypot(px.x - r.pose.x, px.y - r.pose.y) - Math.hypot(py.x - r.pose.x, py.y - r.pose.y);
    });
    return options[0] ?? null;
  }

  update(dt: number): RobotCommand {
    const r = this.robot;
    const cmd: RobotCommand = { ...IDLE_COMMAND };
    this.dt = dt;
    if (this.phase === 'idle' || r.isClimbing) return cmd;
    const a = r.alliance;

    if (this.phase === 'shoot') {
      // G404: never launch from completely outside the WING.
      if (!this.rules.inWing(r, a, false) || C.fromWall(a, r.pose.x) > C.WING_DEPTH - 0.3) {
        this.steer(cmd, C.side(a, 3.4, C.SPEAKER_Y), this.faceSpeaker(), 3.4);
        return cmd;
      }
      this.shootTime += dt;
      const turret = r.config.launcher.turret && r.config.aimAssist === 'full';
      if (!turret) cmd.omega = turnToward(r.pose.yaw, this.faceSpeaker(), r.config.maxOmega);
      cmd.shoot = turret || Math.abs(Math.atan2(Math.sin(this.faceSpeaker() - r.pose.yaw), Math.cos(this.faceSpeaker() - r.pose.yaw))) < 0.06;
      if (this.rules.heldNote(r) === undefined || this.shootTime > 2.5) {
        this.shootTime = 0;
        this.shots++;
        this.phase = this.routine === 'shoot-leave' ? 'leave' : this.routine === 'wing-4' || this.routine === 'amp-2' || this.routine === 'center-2' ? 'collect' : 'idle';
        if (this.routine === 'amp-2') this.phase = 'idle';
      }
      return cmd;
    }

    if (this.phase === 'amp') {
      const spot = this.rules.ampPose(r), d = this.steer(cmd, spot, spot.yaw, 2.4, NEED.exact);
      if (d < 0.12 && this.rules.nearAmp(r)) cmd.pass = true;
      if (this.rules.heldNote(r) === undefined) this.phase = 'collect';
      return cmd;
    }

    if (this.phase === 'collect') {
      if (this.rules.heldNote(r) !== undefined) {
        // From the CENTER LINE, come back inside the WING first (G404: AUTO shots must start in the WING).
        this.phase = this.routine === 'center-2' ? 'return' : 'shoot';
        return cmd;
      }
      const i = this.nextNote();
      if (i === null) {
        this.phase = 'leave';
        return cmd;
      }
      const p = this.ctx.frame.toField(this.ctx.pool.position(i));
      // Approach from the ALLIANCE WALL side, intake first (the STAGE is behind the lowest NOTE).
      const u = C.sideYaw(a, 0);
      const back = r.footprint.length / 2 + 0.02;
      const to = { x: p.x - Math.cos(u) * back, y: p.y - Math.sin(u) * back };
      const d = Math.hypot(to.x - r.pose.x, to.y - r.pose.y);
      // The ground intake is on the back: face away from the NOTE so the intake face leads into it.
      const heading = u + r.intakeYawOffset;
      if (d > 0.9) {
        // Line up behind the NOTE first.
        this.steer(cmd, { x: to.x - Math.cos(u) * 0.35, y: to.y - Math.sin(u) * 0.35 }, heading);
      } else this.steer(cmd, to, heading, 1.8);
      cmd.intake = true;
      if (this.ctx.clock.periodRemaining < 0.5) this.visited.add(i);
      return cmd;
    }

    if (this.phase === 'return') {
      const spot = C.side(a, 3.4, C.SPEAKER_Y + (this.startY > C.SPEAKER_Y - 0.5 ? 0.9 : -0.2));
      if (this.steer(cmd, spot, this.faceSpeaker(), 3.4) < 0.4) this.phase = 'shoot';
      return cmd;
    }

    if (this.phase === 'leave') {
      const x = C.START_ZONE_DEPTH + Math.max(r.footprint.length, r.footprint.width) / 2 + 0.35;
      const to = C.side(a, x, r.pose.y);
      if (this.steer(cmd, to, r.pose.yaw, 2.2) < 0.05) this.phase = 'idle';
      return cmd;
    }
    return cmd;
  }
}
