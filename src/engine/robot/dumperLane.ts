import * as THREE from 'three';
import type { HopperThroat } from './fuelKeepouts';

type XY = readonly [number, number];
/** Mid launch angle of the HUB shot map (about 3 m out): where the lane lets go of the flywheel. */
const RELEASE = 64 * Math.PI / 180;

/**
 * The way a FUEL goes through a full-width shooter, as points of its centre in the side view (robot frame): up the feed
 * column through `column` (the first point is where it lies against the kicker), then round `wheel` at centre distance
 * `reach` until it leaves at the release tangent. `dir` 1 = the wheel is in front of the ball (over the top and forward),
 * -1 = behind it (a reversed shooter).
 */
export function drumLane(column: readonly XY[], wheel: XY, reach: number, dir: 1 | -1 = 1): (shot?: number) => THREE.Vector3[] {
  const last = column[column.length - 1], end = Math.PI / 2 + RELEASE;
  const start = Math.max(end, Math.atan2(last[1] - wheel[1], (last[0] - wheel[0]) * dir) + 2 * Math.PI) % (2 * Math.PI);
  const arc: XY[] = [];
  for (const t of [0.5, 1]) {
    const a = start + (end - start) * t;
    arc.push([wheel[0] + Math.cos(a) * reach * dir, wheel[1] + Math.sin(a) * reach]);
  }
  const pts = [...column, ...arc];
  return () => pts.map(([x, y]) => new THREE.Vector3(x, y, 0));
}

/** `exitForward` / `height` of a launcher whose ball leaves `wheel` on the tangent of `drumLane` (FUEL just clear of it). */
export function drumExit(wheel: XY, reach: number, dir: 1 | -1 = 1): { exitForward: number; height: number } {
  const lead = 0.07, c = Math.cos(RELEASE), s = Math.sin(RELEASE);
  return { exitForward: wheel[0] + dir * (lead * c - reach * s), height: wheel[1] + reach * c + lead * s - 0.085 };
}

/**
 * The feed path of a dumper with imported CAD, measured in side sections of the model itself (robot frame, m).
 * All of them work alike: the floor rollers carry FUEL under the lowest back roller (the kicker), which with the ones
 * above it rolls the ball up a column against a curved sheet or a second roller stack, into the gap between the flywheel
 * and the hood rollers. `throat` is the inside of the hopper on that side.
 *
 * What the intake does meanwhile is `shootIntake` on each model, from the teams' published robot code (581, 1114, 1678,
 * 2910, 3476). Nothing was found for 6329, 6800, 9470, 9496 and 9128: theirs stays out. 7769 and 254 have their own.
 */
export interface DumperPath { throat: HopperThroat; column: readonly XY[]; wheel: XY; reach: number; dir?: 1 | -1 }
export const DUMPER_PATHS: Readonly<Record<string, DumperPath>> = {
  // Kicker roller (.107, .288) under the hopper's front panel, second feeder shafts (.251, .174) / (.289, .261) / (.278, .356).
  'reblitz-2910': {
    throat: { wall: [[.022, .60], [.036, .52], [.072, .31], [.085, .268]], floor: [[-.60, .19], [-.256, .207], [-.071, .157], [.053, .124], [.161, .124], [.24, .15]], to: .235 },
    column: [[.10, .197], [.172, .215], [.195, .27], [.191, .35], [.171, .42]], wheel: [.283, .470], reach: .116 },
  // Back stack (.112, .277) / (.101, .343) / (.089, .409) against the curved front sheet.
  'rubble-581': {
    throat: { wall: [[.044, .72], [.040, .44], [.064, .366], [.092, .29], [.096, .266]], floor: [[-.64, .268], [-.50, .258], [-.42, .235], [-.30, .245], [-.125, .197], [.07, .117], [.12, .117], [.175, .128], [.245, .175]], to: .25 },
    column: [[.095, .192], [.155, .206], [.197, .262], [.203, .335], [.186, .405]], wheel: [.285, .476], reach: .115 },
  // Back stack (.083, .293) / (.09, .346) / (.09, .408), front stack (.2, .155) up to (.267, .409).
  'limestone-1678': {
    throat: { wall: [[.036, .80], [.036, .32], [.06, .30], [.07, .275]], floor: [[-.56, .17], [-.42, .17], [-.325, .222], [-.16, .201], [-.10, .181], [-.04, .163], [.015, .136], [.075, .125], [.148, .132], [.20, .165]], to: .2 },
    column: [[.082, .20], [.145, .212], [.180, .270], [.180, .34], [.178, .41]], wheel: [.288, .477], reach: .110 },
  // Back stack (.115, .29) / (.084, .358) / (.052, .427) against the curved front sheet.
  'downpour-6800': {
    throat: { wall: [[.025, .72], [.025, .49], [.030, .42], [.060, .355], [.090, .30], [.10, .267]], floor: [[-.615, .22], [-.50, .20], [-.38, .232], [-.31, .241], [-.197, .214], [-.142, .203], [-.085, .182], [-.028, .161], [.03, .132], [.125, .124], [.20, .147], [.25, .19]], to: .255 },
    column: [[.105, .197], [.160, .212], [.200, .268], [.195, .345], [.168, .41]], wheel: [.260, .474], reach: .112 },
  // Back stack (.087, .308) / (.082, .357) / (.077, .405) against the curved front sheet.
  'ctrl-alt-defeat-9470': {
    throat: { wall: [[.014, .72], [.022, .50], [.055, .42], [.066, .31], [.075, .287]], floor: [[-.628, .20], [-.40, .20], [-.31, .213], [-.197, .200], [-.145, .190], [-.028, .168], [.027, .152], [.083, .141], [.11, .142], [.16, .156], [.21, .185]], to: .22 },
    column: [[.085, .214], [.140, .226], [.170, .278], [.170, .345], [.160, .42]], wheel: [.2477, .4928], reach: .104 },
  // One Stealth-wheel feeder (.106, .3175) and the fixed hood guide above it, against the curved front guides.
  'chunk-7769': {
    throat: { wall: [[-.002, .72], [-.002, .48], [.03, .42], [.075, .345], [.082, .292]], floor: [[-.58, .205], [-.50, .175], [-.30, .180], [-.20, .210], [.01, .163], [.085, .155], [.12, .150], [.19, .170], [.24, .215]], to: .25 },
    column: [[.092, .226], [.150, .238], [.196, .290], [.195, .35], [.155, .415]], wheel: [.2285, .4955], reach: .109 },
  // FUEL rises in FRONT of the feeder rollers (x .158) and the drum, against the printed shooter-path guides.
  'matterhorn-9496': {
    throat: { wall: [[.055, .72], [.055, .45], [.10, .39], [.140, .34], [.145, .27]], floor: [[-.60, .295], [-.50, .272], [-.44, .205], [-.30, .197], [-.19, .180], [.02, .142], [.127, .125], [.19, .122], [.23, .145], [.27, .19]], to: .29 },
    column: [[.150, .197], [.207, .216], [.237, .275], [.239, .34], [.236, .40]], wheel: [.127, .454], reach: .116, dir: -1 },
  // Feed rollers (.0695, .2985) / (.0565, .375) against the rolled plate, then hood rollers (.0285, .487) / (.0335, .527).
  'roman-6329': {
    throat: { wall: [[-.055, .72], [-.055, .53], [-.006, .50], [-.006, .46], [.020, .42], [.038, .375], [.052, .30], [.060, .284]], floor: [[-.53, .285], [-.47, .283], [-.42, .22], [-.2665, .220], [.0015, .144], [.10, .142], [.15, .155], [.20, .20]], to: .21 },
    column: [[.070, .212], [.125, .226], [.153, .277], [.149, .34], [.135, .41]], wheel: [.2285, .4825], reach: .1175 },
  // The next four have no public shooter CAD: these are the builders' own rollers, placed from photos.
  // Idlers up the back of the lane (cd0) against the lower feed rollers and the flywheel, then over the top drum.
  // (Everything is drawn from the front of the frame, so it all sits 1 in further back on the real 25 in frame than on a 27 in one.)
  'overload-254': {
    throat: { wall: [[-.007, .72], [-.007, .50], [-.003, .30], [.005, .283]], floor: [[-.67, .21], [-.60, .204], [-.45, .174], [-.34, .153], [-.30, .147], [-.025, .135], [.115, .127], [.175, .16]], to: .18 },
    column: [[.067, .200], [.103, .215], [.109, .28], [.107, .34]], wheel: [.235, .473], reach: .110 },
  // Between the feed wheels and the black front sheet, then over the two grip drums.
  'triple-threat-9128': {
    throat: { wall: [[.026, .72], [.028, .41], [.032, .30], [.04, .277]], floor: [[-.58, .20], [-.42, .19], [-.34, .165], [.02, .142], [.12, .127], [.165, .127], [.20, .15]], to: .205 },
    column: [[.085, .200], [.128, .212], [.145, .275], [.145, .39]], wheel: [.281, .484], reach: .121 },
  // A wall of rollers facing the hopper lifts FUEL up its face, under the hood and over the flywheel (no sheet in between).
  'sandspit-3476': {
    throat: { wall: [[-.02, .80], [-.02, .56], [.03, .51]], floor: [[-.62, .20], [-.45, .18], [-.34, .155], [-.27, .126], [.12, .126], [.19, .15]], to: .185 },
    column: [[.108, .205], [.108, .30], [.108, .40], [.112, .48], [.122, .55]], wheel: [.2435, .597], reach: .117 },
  'simbot-tim-1114': {
    throat: { wall: [[.0, .85], [.0, .68], [.04, .60]], floor: [[-.70, .15], [.19, .15]], to: .21 },
    column: [[.140, .228], [.140, .32], [.140, .43], [.141, .54], [.148, .65]], wheel: [.27, .69], reach: .119 },
};

/** A dumper whose path comes from its own CAD (the others' own builders set theirs). */
const PHOTO_BUILT = new Set(['overload-254', 'triple-threat-9128', 'sandspit-3476']);
export const isCadDumper = (id: string): boolean => id in DUMPER_PATHS && !PHOTO_BUILT.has(id);
/** Opens the model's hopper into its feeder and returns its `flow.feed`. */
export function dumperFeed(visual: THREE.Object3D, id: string): (shot?: number) => THREE.Vector3[] {
  const p = DUMPER_PATHS[id];
  visual.userData.hopperThroat = p.throat;
  return drumLane(p.column, p.wheel, p.reach, p.dir);
}
/** Where FUEL leaves a dumper with a measured path (the shot solver aims from there, with or without the CAD loaded). */
export function dumperExit(id: string | undefined): { exitForward: number; height: number } | undefined {
  const p = id ? DUMPER_PATHS[id] : undefined;
  return p && drumExit(p.wheel, p.reach, p.dir);
}
