/**
 * Driver rotate shaping: turns raw keys / stick into a rotate command (-1..1) that is easy to aim with.
 * The robot's drivetrain limits (maxOmega, acceleration) still apply afterwards; this only shapes the request.
 */

/** Share of full rotate a fresh key press asks for. */
export const KEY_ROTATE_START = 0.4;
/** Seconds of holding a rotate key to reach full rate. */
export const KEY_ROTATE_RAMP = 0.3;

/**
 * Keyboard (and touch-button) rotate ramp: a tap turns gently for fine aim, holding builds to full rate over
 * KEY_ROTATE_RAMP seconds, and release or reversal stops the ramp at once (no coast). Frame-rate independent.
 */
export class RotateRamp {
  private dir = 0;
  private held = 0;

  /** `raw` is -1, 0 or +1 (keys); `dt` is the real frame time (s). */
  update(raw: number, dt: number): number {
    const dir = Math.sign(raw);
    if (dir !== this.dir) {
      this.dir = dir;
      this.held = 0;
    } else if (dir) this.held += Math.max(0, dt);
    if (!dir) return 0;
    const k = Math.min(1, this.held / KEY_ROTATE_RAMP);
    return dir * (KEY_ROTATE_START + (1 - KEY_ROTATE_START) * k);
  }

  reset(): void {
    this.dir = 0;
    this.held = 0;
  }
}

/** Gamepad RS-x response curve (after the deadzone): fine aim near centre, full rate at full deflection. */
export function stickRotateCurve(x: number): number {
  const v = Math.max(-1, Math.min(1, x));
  return 0.3 * v + 0.7 * v * v * v;
}
