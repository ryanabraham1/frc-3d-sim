import { mechanismSpeeds } from './mechanismSpeeds';
import { HOOD_SHOT_MAX, deployJoint, dyeRotorRate, hoodJoint } from './scoringReadiness';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { ModelKit, RobotModel, RobotModelBuilder } from './models';
import { getRobotEnvironment } from './models';
import { buildReefscapeCad } from './reefscapeCadModels';
import { buildCrescendoCad } from './crescendoCadModels';
import { buildHeroCad } from './heroCadModels';
import { buildMulticlassCad } from './heroMulticlassCad';
import { buildFireweed1540 } from './heroFireweed1540';
import { build9408Cad } from './gadgeteerCadModel';
import { buildMystic498Cad } from './heroMystic498Cad';
import { cadHopper } from './cadHopper';
import { dumperFeed } from './dumperLane';
import { rotorLane } from './cadRig';
import { build9470Cad, build6800Cad, build971Cad, build2910Cad } from './additionalCadModels';
import { build1114Cad } from './simbotTimCadModel';
import { dress1678 } from './dressing/limestone1678';
import { dress581 } from './dressing/rubble581';
import { build6329Cad } from './romanCadModel';
import { build1706Cad } from './mirageCadModel';
import { build7769Cad } from './chunkCadModel';
import { build1987Cad } from './cycloneCadModel';
import { build9496Cad } from './matterhornCadModel';
import { buildAimbotCad } from './aimbotCadModel';
import { buildRipcurrentCad } from './ripcurrentCadModel';
import { finishReefscapeCad } from './reefscapeCadFinishes';
import { dress604 } from './dressing/toploader604';

export const HERO_CAD_MODEL_IDS = ['hero-constantine-1318','hero-sentinel-1923','hero-mantis-6800','hero-multiclass-6731','hero-fireweed-1540', 'hero-multiclass-5800', 'hero-multiclass-5800-gadgeteer', 'hero-nomad-6995','hero-poofs-254','hero-gadgeteer-9408','hero-mystic-498'] as const;
/** Model ids that reuse another model's CAD file (every real team robot needs its own id; see shot-blocker.test.ts). */
const CAD_ALIASES: Record<string, string> = { 'hero-multiclass-5800-gadgeteer': 'hero-multiclass-5800' };
const setAsset = (id: string, scene: THREE.Group) => { dropLoose(id, scene); assets.set(id, scene); for (const [alias, target] of Object.entries(CAD_ALIASES)) if (target === id) assets.set(alias, scene); };
export const CAD_2024_MODEL_IDS = ['doppler-1690','typhoon-2910','twister-118','gold-rush-27','domotron-604','roti-5940','presto-6328','snoopy-6036','nik-1678','riot-1706','surge-3005','ultraviolet-3847','nocturne-3467'] as const;
export const CAD_2025_MODEL_IDS = ['spectre-2910','whisper-1690','wildstang-111','firefly-118','sublime-1678','zuma-581','quixilver-604-2025','subzero-1778','taiyaki-5940','wisp-422','singularity-1706','relay-3005','redundancy-190'] as const;
export const CAD_MODEL_IDS = ['reblitz-2910', 'toploader-604', 'limestone-1678', 'rubble-581', 'ctrl-alt-defeat-9470', 'downpour-6800', 'mixtape-971', 'simbot-tim-1114', 'roman-6329', 'mirage-1706', 'chunk-7769', 'cyclone-1987', 'matterhorn-9496', 'aimbot-3256', 'ripcurrent-4414'] as const;
export const ADAPTED_CAD_MODEL_IDS = ['overload-254', 'sandspit-3476', 'madtown-2026-1323', 'kepler-1690', 'croquembouche-5940'] as const;
export const CAD_DONOR_DEPENDENCIES: Record<string, readonly string[]> = {
  'overload-254': ['shooter-581-donor'], 'sandspit-3476': ['shooter-581-donor'],
  'madtown-2026-1323': ['rotor-604-donor','mixtape-971'],
  'kepler-1690': ['mixtape-971'], 'croquembouche-5940': ['mixtape-971'],
};
const assets = new Map<string, THREE.Group>();
const pending = new Map<string, Promise<void>>();
let enabled = true;
let animated = true;
export function setCadModelsEnabled(value: boolean): void { enabled = value; }
export function setCadAnimationEnabled(value: boolean): void { animated = value; }
/** Also used by asset validation to exercise the actual runtime decoder. */
export async function decodeCadModel(id: string, data: ArrayBuffer): Promise<void> {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '');
  setAsset(id, gltf.scene);
}

const CAD_ASSET_IDS: readonly string[] = [...HERO_CAD_MODEL_IDS.filter(id => !(id in CAD_ALIASES)),...CAD_MODEL_IDS,...CAD_2024_MODEL_IDS,...CAD_2025_MODEL_IDS,'intake-581-donor','shooter-581-donor','rotor-604-donor'];
/** The CAD files these robots need (their own, and any whose parts they borrow). */
function cadFiles(ids: readonly (string | undefined)[]): string[] {
  const requested = ids.flatMap(id => id ? [CAD_ALIASES[id] ?? id,...(CAD_DONOR_DEPENDENCIES[id] ?? [])] : []);
  return [...new Set(requested)].filter(id => CAD_ASSET_IDS.includes(id));
}
function cadUrl(id: string): string {
  const has = (list: readonly string[]) => list.includes(id);
  const dir = has(HERO_CAD_MODEL_IDS) ? 'wcp-hero-heist' : has(CAD_2024_MODEL_IDS) ? 2024 : has(CAD_2025_MODEL_IDS) ? 2025 : 2026;
  return `${import.meta.env.BASE_URL}models/robots/${dir}/${id}.glb`;
}

const fetched = new Set<string>();
/** Download robots into the browser's cache while the player is still in the menu, so the match doesn't wait for them. */
export async function prefetchCadModels(ids: readonly (string | undefined)[]): Promise<void> {
  for (const id of cadFiles(ids)) {
    if (assets.has(id) || pending.has(id) || fetched.has(id)) continue;
    fetched.add(id);
    // One at a time and at low priority: this must not slow down the menu or a room's connection.
    try { await (await fetch(cadUrl(id), { priority: 'low' } as RequestInit)).arrayBuffer(); } catch { fetched.delete(id); }
  }
}

/** Preload before constructing robots; headless simulation retains lightweight procedural models. */
export async function prepareCadModels(
  ids: readonly (string | undefined)[] = [...HERO_CAD_MODEL_IDS,...CAD_MODEL_IDS,...CAD_2024_MODEL_IDS,...CAD_2025_MODEL_IDS,...ADAPTED_CAD_MODEL_IDS],
  opts: { timeoutMs?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<void> {
  if (typeof document === 'undefined') return;
  const wanted = cadFiles(ids);
  let done = 0;
  opts.onProgress?.(0, wanted.length);
  const all = Promise.all(wanted.map(id => {
    if (assets.has(id)) { opts.onProgress?.(++done, wanted.length); return Promise.resolve(); }
    let request = pending.get(id);
    if (!request) {
      request = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(cadUrl(id))
        .then(gltf => { setAsset(id, gltf.scene); })
        .catch(error => { console.warn(`CAD model ${id} unavailable; using procedural model.`, error); })
        .finally(() => { pending.delete(id); });
      pending.set(id, request);
    }
    return request.then(() => { opts.onProgress?.(++done, wanted.length); });
  }));
  // A stalled download must not hold the match hostage: after the limit, robots whose CAD hasn't arrived use their
  // procedural model. The requests keep running, so the CAD is cached for the next match.
  if (!opts.timeoutMs) { await all; return; }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>(resolve => { timer = setTimeout(() => { console.warn(`CAD models still loading after ${opts.timeoutMs} ms; starting with procedural models for the rest.`); resolve(); }, opts.timeoutMs); });
  await Promise.race([all, timeout]);
  clearTimeout(timer);
}

/** Independent geometry/material ownership for photo-fitted donor mechanisms. */
export function cloneCadPart(id: string, name: string): THREE.Object3D | undefined {
  const source = enabled && assets.get(id)?.getObjectByName(name);
  return source ? ownedClone(source) : undefined;
}

export function cadRobotModelBuilder(id: string | undefined): RobotModelBuilder | undefined {
  return enabled && id && assets.has(id) ? kit => buildCadModel(id, kit) : undefined;
}

/** Exports with a 2 in cube left at the CAD origin (merged into other parts), which hangs under the belly. */
const REBUILT_PLACEHOLDERS = ['rubble-581', 'limestone-1678', 'ctrl-alt-defeat-9470'];
function dropPlaceholders(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh) || !o.geometry.index) return;
    m.multiplyMatrices(toRoot, o.matrixWorld);
    const pos = o.geometry.getAttribute('position'), index = o.geometry.index as THREE.BufferAttribute;
    const cube = Array.from({ length: pos.count }, (_, i) => {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      return Math.abs(v.x) < .05 && Math.abs(v.z) < .05 && v.y > -.03 && v.y < .055;
    });
    const kept: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (!t.every(n => cube[n])) kept.push(...t);
    }
    if (kept.length === index.count) return;
    o.geometry = o.geometry.clone();
    o.geometry.setIndex(kept);
  });
}

/** Scraps an export left hanging in the air, attached to nothing: part or mesh name and the box (robot frame, min then max) that holds it. */
const LOOSE: Record<string, [mesh: string, box: [number, number, number, number, number, number]][]> = {
  'ripcurrent-4414': [['3dp,_Stadium_battery_side_2', [-.42, .32, .37, -.32, .40, .43]]], // clip beside the hopper
  'ctrl-alt-defeat-9470': [['frame', [-.03, .035, -.03, .07, .085, .13]], ['frame', [-.14, .04, .09, -.06, .08, .15]]], // two devices under the electronics pan
};
/** Runs once per file, when it is decoded. */
function dropLoose(id: string, root: THREE.Object3D): void {
  if (!LOOSE[id]) return;
  root.updateMatrixWorld(true);
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), toRoot = root.matrixWorld.clone().invert();
  for (const [name, b] of LOOSE[id]) {
    const box = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]));
    root.getObjectByName(name)?.traverse((o) => {
      const mesh = o as THREE.Mesh, index = mesh.geometry?.index;
      if (!index) return;
      const pos = mesh.geometry.getAttribute('position'), kept: number[] = [];
      m.multiplyMatrices(toRoot, mesh.matrixWorld);
      const inside = (n: number) => box.containsPoint(v.fromBufferAttribute(pos, n).applyMatrix4(m));
      for (let i = 0; i < index.count; i += 3) {
        const x = index.getX(i), y = index.getX(i + 1), z = index.getX(i + 2);
        if (!(inside(x) && inside(y) && inside(z))) kept.push(x, y, z);
      }
      if (kept.length < index.count) mesh.geometry.setIndex(kept);
    });
  }
}

function buildCadModel(id: string, k: ModelKit): RobotModel {
  const root = ownedClone(assets.get(id)!, (CAD_2025_MODEL_IDS as readonly string[]).includes(id) ? id : undefined, id === 'ripcurrent-4414');
  root.name = `cad-${id}`;
  root.userData.cadModel = id;
  k.visual.add(root);
  if ((REBUILT_PLACEHOLDERS as readonly string[]).includes(id)) dropPlaceholders(root);
  if (id === 'hero-fireweed-1540') return buildFireweed1540(id,root,k,()=>animated);
  if (id === 'hero-gadgeteer-9408') return build9408Cad(root,k,()=>animated);
  if (id === 'hero-multiclass-6731') return buildMulticlassCad(id,root,k,()=>animated);
  if (id === 'hero-mystic-498') return buildMystic498Cad(id,root,k,()=>animated);
  if ((HERO_CAD_MODEL_IDS as readonly string[]).includes(id)) return buildHeroCad(id,root,k,()=>animated);
  if ((CAD_2024_MODEL_IDS as readonly string[]).includes(id)) return buildCrescendoCad(id,root,k,()=>animated);
  if ((CAD_2025_MODEL_IDS as readonly string[]).includes(id)) return buildReefscapeCad(id,root,k,()=>animated);
  if (id === 'reblitz-2910') return build2910Cad(root,k,()=>animated);
  if (id === 'simbot-tim-1114') return build1114Cad(root,k,()=>animated);
  if (id === 'ctrl-alt-defeat-9470') return build9470Cad(root,k,()=>animated);
  if (id === 'downpour-6800') return build6800Cad(root,k,()=>animated);
  if (id === 'mixtape-971') return build971Cad(root,k,()=>animated);
  if (id === 'roman-6329') return build6329Cad(root,k,()=>animated);
  if (id === 'mirage-1706') return build1706Cad(root,k,()=>animated);
  if (id === 'chunk-7769') return build7769Cad(root,k,()=>animated);
  if (id === 'cyclone-1987') return build1987Cad(root,k,()=>animated);
  if (id === 'matterhorn-9496') return build9496Cad(root,k,()=>animated);
  if (id === 'ripcurrent-4414') return buildRipcurrentCad(root,k,()=>animated);
  if (id === 'aimbot-3256') return buildAimbotCad(root,k,()=>animated);
  const get = (name: string) => root.getObjectByName(name);
  const pivot = (name: string, at: [number, number, number], parent: THREE.Object3D = root): THREE.Group => {
    const group = new THREE.Group(); group.name = `cad-${name}-pivot`; if (name === 'hood') { group.userData.hood = true; group.userData.hoodRotor = group; } group.position.fromArray(at);
    parent.add(group);
    const part = get(name);
    if (part) { part.removeFromParent(); part.position.sub(group.position); group.add(part); }
    return group;
  };
  const isToploader = id === 'toploader-604', isLimestone = id === 'limestone-1678';
  // The flat CAD fabric proxy must give way to the load-driven net, rather than cover its bulge.
  const fabricRoof = get('hopper-roof');
  if (fabricRoof && k.config.hopperExpansion?.mechanism !== 'telescoping' && k.config.hopperExpansion) fabricRoof.visible = false;
  const intakePivot: [number, number, number] = isToploader ? [-.3048,.206375,0] : isLimestone ? [-.30465,.1689,0] : [0,0,0];
  const intake = pivot('intake', intakePivot);
  const flywheelCenter: [number, number, number] = isToploader ? [.02608,.5969,-.07444] : isLimestone ? [.2881,.4768,.00947] : [.28575,.47625,0];
  const flywheel = pivot('flywheel', flywheelCenter);
  flywheel.userData.flowSpinAxis = isToploader ? 'x' : 'z';
  // Rubble's hood plate has concentric circular faces and its bearing bore at the drum shaft.
  const hood = pivot('hood', flywheelCenter);
  const turret = isToploader ? pivot('turret', [.0254,.5588,0]) : undefined;
  if (turret) { turret.attach(hood); turret.attach(flywheel); }
  const serializer = isToploader ? pivot('serializer', [.0254,.23,0]) : undefined;
  // The feed column over the serializer (CAD: 11.6 cm radius, 15 to 52 cm up); its lower opening passes FUEL in.
  if (isToploader) k.visual.userData.fuelKeepouts = [{ x: .0254, z: 0, radius: .11, bottom: .24, top: .53 },
    // Nothing settles on the turret deck (CAD: 0.70 m up, from x -0.13 to the front): FUEL up there could never feed.
    ...[.02, .2].flatMap(x => [-.22, 0, .22].map(z => ({ x, z, radius: .15, bottom: .69, top: k.config.height + 3 })))];
  const slider = get('hopper-slide');
  const hopperLift = get('hopper-lift');
  const hopperFront = get('hopper-front');

  // 1678's curved plate hugs the intake roller and swings down with it (pit photo refs yaggu7X: the dark curve round the
  // stowed roller, seen through the clear side). Exported with the hopper's rear wall, it stood in the middle of the pile.
  const rollerGuard = isLimestone ? hopperFront?.getObjectByName('mesh_28') : undefined;
  if (rollerGuard) { root.updateMatrixWorld(true); intake.attach(rollerGuard); }
  if (id === 'rubble-581') dress581(root, intake);
  const looseNet = isLimestone ? dress1678(root, hopperLift) : undefined;
  const hopper = cadHopper(id,k,{ slider, lift:hopperLift, front:hopperFront });
  const intakeTip = new THREE.Object3D();
  intakeTip.position.set(isToploader ? -.58 : isLimestone ? -.143 : -.62, isToploader ? .085 : isLimestone ? .3675 : .09, 0);
  root.add(intakeTip); intake.attach(intakeTip);
  const dumper = isToploader ? undefined : dumperFeed(k.visual, id);
  const dressing = isToploader ? dress604(root, slider) : undefined;
  let deploy = 0;
  let hoodAngle = 0, rotorRate = 0;
  const drop = deployJoint(id, 7), tilt = hoodJoint(id), speeds = mechanismSpeeds(id);
  const point = (o: THREE.Object3D, x = 0, y = 0, z = 0) => {
    k.visual.updateMatrixWorld(true);
    return k.visual.worldToLocal(o.localToWorld(new THREE.Vector3(x,y,z)));
  };
  return {
    replaces: ['chassis','launcher','hopper','intakeRollers','climber','funnel'],
    lightAt: [0,isToploader ? .65 : .56,k.config.frameWidth*.35], intakeAnchor: intakeTip,
    // 1678: the robot code pumps the intake while it fires (contractHopper in fireCommand: 80, 25, 80 degrees of the 130
    // between down and stowed), so it never comes in past 80. Period [EST].
    // 581: SCORE_COMPACTION in the robot code: 0.7 s into the shot the slide runs from 11.8 in to 1 in in 0.93 s.
    shootIntake: isLimestone ? { kind: 'agitate', to: .38, after: .7, stroke: .43, period: 1.2 }
      : isToploader ? undefined : { kind: 'retract', to: .15, after: .7, time: speeds.compact },
    floorRotor: serializer ? { node: serializer, radius: .12, inward: 0, deck: -.075 } : undefined,
    flow: {
      intake: () => isLimestone
        // Under the extended hopper's front panel, over the bumper and onto the roller floor.
        ? [new THREE.Vector3(-.65,.15,0),new THREE.Vector3(-.56,.18,0),new THREE.Vector3(-.43,.25,0),new THREE.Vector3(-.32,.3,0),new THREE.Vector3(-.2,.29,0)]
        : isToploader ? [new THREE.Vector3(-.58,.12,0),new THREE.Vector3(-.42,.24,0),new THREE.Vector3(-.3,.33,0),new THREE.Vector3(-.27,.32,0)]
        : [point(intakeTip,0,.075), new THREE.Vector3(-.3,.315,0)],
      stow: hopper.stow,
      feed: (shot = 0) => {
        // 604: the hook and the omni wheel ride on the serializer. FUEL is scooped into the pocket between them, slides in
        // through the column's side, up its printed ramp and the tube, and waits under the flywheel in the turret. [CAD]
        if (isToploader) return rotorLane([.0254, 0], serializer!.rotation.y, k.turret.rotation.y,
          [[.202, .23, .15], [.2, .23, .06], [.173, .232, .006], [.12, .232, .0], [.05, .262, .004], [.0254, .34, 0], [.0254, .44, 0]], [[.002, .50], [-.008, .53]]);
        return dumper!(shot);
      },
    },
    update(s) {
      deploy = drop(deploy, s.enabled || s.deployed || s.fill > .5 ? s.out ?? 1 : 0, s.dt);
      hopper.update(s.fill, deploy, s.dt, s.blocker);
      if (looseNet) looseNet.visible = deploy < .3;
      if (!animated) return;
      if (isToploader) {
        intake.rotation.z = -(1-deploy)*2.02; // [EST] far enough in that the lower roller's shaft clears the shut box
        if (slider) slider.position.x = (1-deploy)*.23;
        dressing?.();
        if (turret) turret.rotation.y = k.turret.rotation.y - Math.PI/2;
        if (serializer) serializer.rotation.y = (serializer.rotation.y - (rotorRate = dyeRotorRate(rotorRate, s, speeds.rotor))*s.dt)%(Math.PI*2); // clockwise from above: the hook's open end leads
      } else if (isLimestone) {
        // The lower 0409 shaft is the intake hinge; 1507 is an upper roller shaft.
        // Deploy toward the floor around the fixed hinge, independently of the hopper slide.
        intake.rotation.z = deploy*2.4;
      } else {
        intake.position.x = (1-deploy)*.22;
      }
      // CAD contact tangent: the fixed drum hoods are exported near their high-shot position, not the UI's 52-degree middle shot.
      // Rotate from that measured reference to the actual requested launch angle.
      const cadShotAngle = isToploader ? .90 : isLimestone ? 1.265 : 1.349;
      hoodAngle = tilt(hoodAngle, s.aiming ? THREE.MathUtils.clamp(s.hood,.5,HOOD_SHOT_MAX)-cadShotAngle : 0, s.dt);
      hood.rotation[isToploader ? 'x' : 'z'] = hoodAngle;
      flywheel.rotation[isToploader ? 'x' : 'z'] += (s.enabled && (s.aiming || s.firing > 0) ? 45 : 0)*s.dt;
    },
  };
}

/** A geometry that can be disposed or given more attributes on its own, over the same vertex and index buffers. */
function shareGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  out.name = source.name;
  out.setIndex(source.index);
  for (const name of Object.keys(source.attributes)) out.setAttribute(name, source.attributes[name]);
  for (const g of source.groups) out.addGroup(g.start, g.count, g.materialIndex);
  out.boundingBox = source.boundingBox?.clone() ?? null;
  out.boundingSphere = source.boundingSphere?.clone() ?? null;
  out.userData = { ...source.userData };
  return out;
}

function ownedClone<T extends THREE.Object3D>(source:T, reefscapeId?: string, preserveAppearance = false):T {
  const clone=source.clone(true) as T;
  clone.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // Each robot owns its geometry object but shares the cached asset's vertex data (tens of MB per robot). Anything that
    // moves vertices (merging, roller articulation) clones the geometry first.
    m.geometry = shareGeometry(m.geometry);
    const materialCopies = (Array.isArray(m.material) ? m.material : [m.material]).map(material => {
      const copy = material.clone() as THREE.MeshStandardMaterial;
      if (copy.isMeshStandardMaterial) {
        if (reefscapeId) {
          let group = o;
          while (group.parent && group.parent !== clone) group = group.parent;
          finishReefscapeCad(copy, reefscapeId, group.name);
        }
        // Onshape's exported CAD swatches need a darker, matte finish under the game's bright field lighting.
        if (!preserveAppearance && copy.name !== 'rubber') copy.color.convertSRGBToLinear();
        if (copy.userData.cadSheet && !copy.userData.cadSmoothSheet) copy.flatShading = true;
        if (!preserveAppearance) { copy.envMap = getRobotEnvironment(); copy.envMapIntensity = .25; }
      }
      return copy;
    });
    m.material = Array.isArray(m.material) ? materialCopies : materialCopies[0];
    m.castShadow = m.receiveShadow = true;
  });
  return clone;
}
