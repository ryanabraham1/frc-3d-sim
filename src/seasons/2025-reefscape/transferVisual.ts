import * as THREE from 'three';
import { handoffPoint } from '@engine/robot/handoff';
import { BRANCH_ANGLE, CORAL_LENGTH } from './constants';

/** Handoff progress at which a conveyor has brought the CORAL to its end and the tool starts to take it. */
export const HANDOFF_RECEIVE = 0.7;

/** The same transfer pose is used by matches and the model workshop. The
 * intake point is re-read each frame: CORAL rides the folding roller bank
 * before the receiving wheels take it, rather than flying ahead of it. */
export function coralTransferPose(visual: THREE.Object3D, intake: THREE.Object3D | undefined,
  end: THREE.Vector3, endQ: THREE.Quaternion, progress: number, path: THREE.Vector3[] | undefined,
  style: 'fold' | 'conveyor' | 'direct' | 'toss' | undefined,
  position: THREE.Vector3, quaternion: THREE.Quaternion, axis?: [number, number, number], turn: [number, number] = [0.25, 0.5], entry: [number, number, number] = [0, 0, 1]): void {
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  const smooth = (x: number) => x * x * (3 - 2 * x);
  const receive = smooth(THREE.MathUtils.clamp((t - .65) / .35, 0, 1));
  const across = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...entry));
  if (style === 'direct') { position.copy(end); quaternion.copy(endQ); return; }
  if ((style === 'conveyor' || style === undefined) && path && path.length > 1) {
    // Along the conveyor to its end, then into the tool. The two parts are timed apart, so the CORAL stays on the conveyor
    // wherever the tool is.
    const last = path[path.length - 1];
    if (t <= HANDOFF_RECEIVE) handoffPoint(path.slice(0, -1), last, t / HANDOFF_RECEIVE, position);
    else position.copy(last).lerp(end, smooth((t - HANDOFF_RECEIVE) / (1 - HANDOFF_RECEIVE)));
    quaternion.copy(across);
    if (axis) {
      const up = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3(...axis);
      if (up.clone().applyQuaternion(across).dot(along) < 0) along.negate();
      // The tube's own swing between the two axes (its roll can't be seen), so it stays level between two level axes.
      const swing = new THREE.Quaternion().setFromUnitVectors(up.clone().applyQuaternion(across), along);
      quaternion.premultiply(new THREE.Quaternion().slerp(swing, smooth(THREE.MathUtils.clamp((t / HANDOFF_RECEIVE - turn[0]) / (turn[1] - turn[0]), 0, 1))));
    }
    blendCoralPose(new THREE.Vector3(), quaternion, new THREE.Vector3(), endQ, smooth(THREE.MathUtils.clamp((t - HANDOFF_RECEIVE) / (1 - HANDOFF_RECEIVE), 0, 1)));
    return;
  }
  const start = intake ? visual.worldToLocal(intake.getWorldPosition(new THREE.Vector3())) : path?.[0] ?? end;
  // A fold or toss with a route (roller, funnel, tool) runs the CORAL along it once the intake and tool are there; without one it goes straight over.
  const route = path && path.length > 2 ? [start, ...path.slice(1, -1), end] : null;
  if (route) alongRoute(route, receive, position); else position.copy(start).lerp(end, receive);
  // Miss Daisy's team binder (p17): OTB roller tosses into the waiting claw.
  if (style === 'toss' && !route) position.y += Math.sin(Math.PI * receive) * .12;
  if (intake) across.premultiply(visual.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(intake.getWorldQuaternion(new THREE.Quaternion())));
  quaternion.copy(across);
  blendCoralPose(new THREE.Vector3(), quaternion, new THREE.Vector3(), route ? chuteTurn(route, receive, endQ) : endQ, route ? smooth(THREE.MathUtils.clamp((receive - turn[0]) / (turn[1] - turn[0]), 0, 1)) : receive);
}

/**
 * How a CORAL lies `t` of the way down a chute (`alongRoute`) that brings it end-on into the tool: with both its ends on the
 * route, so it tips with the slope, and levelling into the tool's own hold over the last half length. A tool that holds it
 * across the robot (`toQ` along z) takes it lying across the chute, which doesn't tip it.
 */
export function chuteTurn(route: THREE.Vector3[], t: number, toQ: THREE.Quaternion): THREE.Quaternion {
  const hold = UP.clone().applyQuaternion(toQ), half = CORAL_LENGTH / 2;
  if (Math.abs(hold.z) > 0.5) return toQ;
  const end = route[route.length - 1]!, length = route.slice(1).reduce((n, p, i) => n + p.distanceTo(route[i]!), 0), at = length * THREE.MathUtils.clamp(t, 0, 1);
  if (hold.dot(end.clone().sub(route[0]!)) < 0) hold.negate();
  const on = (d: number) => d > length ? end.clone().addScaledVector(hold, d - length) : alongRoute(route, d / length, new THREE.Vector3());
  const axis = on(at + half).sub(on(Math.max(0, at - half))).normalize();
  return new THREE.Quaternion().setFromUnitVectors(UP, axis.lerp(hold, smooth(THREE.MathUtils.clamp(1 - (length - at) / half, 0, 1))).normalize());
}

/** Finish folding before the receiving rollers take the piece. */
export function transferFold(progress: number): number {
  const t = THREE.MathUtils.clamp(progress / .65, 0, 1);
  return t * t * (3 - 2 * t);
}

const UP = new THREE.Vector3(0, 1, 0);
const smooth = (x: number) => x * x * (3 - 2 * x);

/**
 * Robot-frame pose (mesh +Y = tube axis) where `ejectCoral` lets the CORAL go: `forward` out along the scoring
 * direction (`side` quarter turns from the front) at `height`, nose-first 35° down for L2/L3, straight down for L4
 * and, for the L1 trough, the way the tool holds it (`l1`, robot frame; see `troughAxis`) or lying across.
 */
export function coralReleasePose(height: number, forward: number, side: number, level: number,
  position: THREE.Vector3, quaternion: THREE.Quaternion, lateral = 0, l1?: THREE.Vector3 | null): void {
  const yaw = side * Math.PI / 2;
  const dir = level === 4 ? new THREE.Vector3(0, -1, 0) : level === 1 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(Math.cos(BRANCH_ANGLE), -Math.sin(BRANCH_ANGLE), 0);
  const turn = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  position.set(forward, height, -lateral).applyQuaternion(turn);
  quaternion.setFromUnitVectors(UP, dir).premultiply(turn);
  if (level === 1 && l1) quaternion.setFromUnitVectors(UP, l1);
}

/**
 * How a CORAL leaves for the L1 trough, from its axis in the tool (robot frame): a gripper that holds it end-on (no roll
 * wrist) can only let it out end-on, one that holds it across drops it across (null).
 */
export function troughAxis(held: THREE.Vector3 | null, side: number): THREE.Vector3 | null {
  if (!held) return null;
  const across = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, side * Math.PI / 2);
  if (Math.abs(held.dot(across)) > 0.5) return null;
  // The tool noses it over the lip nearly level: let go steep, the CORAL stands on its nose and topples off the REEF.
  const out = new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, side * Math.PI / 2), flat = held.clone().setY(0);
  if (flat.dot(out) < 0) flat.negate();
  const nose = held.dot(out) < 0 ? -held.y : held.y;
  return (flat.lengthSq() > 0.02 ? flat.normalize() : out).setY(THREE.MathUtils.clamp(nose, -L1_NOSE, 0.1)).normalize();
}
/** Steepest nose-down (slope) a CORAL leaves for the trough. [EST] */
const L1_NOSE = 0.3;

/**
 * Blend a CORAL pose toward another. A tube looks the same end-for-end, so it turns toward whichever of the target's
 * two ends is nearer instead of spinning half a turn, by the shortest swing of its axis (its roll can't be seen).
 */
export function blendCoralPose(position: THREE.Vector3, quaternion: THREE.Quaternion,
  toPosition: THREE.Vector3, toQuaternion: THREE.Quaternion, t: number): void {
  const axis = UP.clone().applyQuaternion(quaternion), target = UP.clone().applyQuaternion(toQuaternion);
  // Biased, so a tube crossing near square to its target doesn't change its mind (and flick round) as the target moves.
  if (axis.dot(target) < -0.35) target.negate();
  position.lerp(toPosition, t);
  quaternion.premultiply(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(axis, target), t));
}

/**
 * Ejection progress → how far the CORAL has slid from its seat toward the release pose. The rollers start it from
 * rest and it is moving when it leaves, so it carries on into its free flight without stopping.
 */
export function ejectTravel(eject: number): number {
  const e = THREE.MathUtils.clamp(eject, 0, 1);
  return e * e * (2 - e);
}

/** Shortest time a piece takes to be drawn from where it lay into the robot. [EST, visual only] */
export const PICKUP_SECONDS = 0.14;
/** Pickup progress → share of the way from where the piece lay to where the robot holds it. */
export function pickupTravel(age: number, seconds = PICKUP_SECONDS): number {
  return smooth(THREE.MathUtils.clamp(age / seconds, 0, 1));
}

/** The point a share `t` of the way along a polyline, by length. */
export function alongRoute(route: THREE.Vector3[], t: number, out: THREE.Vector3): THREE.Vector3 {
  let left = route.slice(1).reduce((n, p, i) => n + p.distanceTo(route[i]!), 0) * THREE.MathUtils.clamp(t, 0, 1);
  for (let i = 1; i < route.length; i++) {
    const d = route[i]!.distanceTo(route[i - 1]!);
    if (left <= d) return out.lerpVectors(route[i - 1]!, route[i]!, d > 0 ? left / d : 1);
    left -= d;
  }
  return out.copy(route[route.length - 1]!);
}
