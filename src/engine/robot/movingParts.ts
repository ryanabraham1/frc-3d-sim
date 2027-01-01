/**
 * Which nodes of each robot model move on their own, measured once by running a copy through every animation state
 * (Robot.probeModelDynamics). In a file of its own so the simulation worker's answer can be passed to the page, which then
 * skips the measuring, without the menu loading the robot code for it.
 */
const SIZE = 200;
const parts = new Map<string, number[]>();

export const movingPartsOf = (key: string): number[] | undefined => parts.get(key);
export function setMovingParts(key: string, moving: number[]): void {
  if (parts.size >= SIZE) parts.delete(parts.keys().next().value!);
  parts.set(key, moving);
}
export const knownMovingParts = (): [string, number[]][] => [...parts];
export function learnMovingParts(known: readonly [string, number[]][]): void { for (const [key, moving] of known) setMovingParts(key, moving); }
