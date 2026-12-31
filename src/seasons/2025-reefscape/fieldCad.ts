import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ALLIANCES, type Alliance } from '@engine/coords';
import type { FieldBuilder } from '@engine/field/builder';
import { applyCadFinishes } from '@engine/field/cadFinishes';
import type { GamePiecePool } from '@engine/gamepiece/pool';
import { cloneSpatialField, prepareSpatialField } from '@engine/render/spatialField';
import { getRobotEnvironment } from '@engine/robot/models';
import * as C from './constants';

/**
 * The drawn REEFSCAPE field: the official FE-2025 field CAD (tools/prepare-2025-field-cad.mjs, docs/REEFSCAPE.md).
 * Visual only. Colliders come from field.ts everywhere (page, worker, Node), so a match plays the same with or without it;
 * when it can't be loaded field.ts draws its own stand-in.
 *
 * Asset frame: metres, FIELD axes (z up), origin on the carpet at the field centre. Nodes the game moves or lights are
 * separate: `cage`, `cage-chain` (deep), `cage-carabiner` (shallow), `light-<alliance>-<1..3>`, `coral-racks`.
 */

const PARTS = ['cage', 'cage-chain', 'cage-carabiner', 'coral-racks', ...ALLIANCES.flatMap((a) => [1, 2, 3].map((i) => `light-${a}-${i}`))];

interface FieldAsset {
  field: THREE.Group;
  parts: Map<string, THREE.Object3D>;
  /** Poses of the CORAL waiting in each alliance's holders, bottom row first: position and axis. */
  racks: Record<Alliance, number[][]>;
}

let asset: FieldAsset | null = null;
let loading: Promise<void> | null = null;

/** Metre-scale UVs for the surface finishes. The asset is split where the dominant normal axis changes, so none smear. */
function addUVs(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.geometry.getAttribute('uv')) return;
    const pos = mesh.geometry.getAttribute('position'), normal = mesh.geometry.getAttribute('normal');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      n.fromBufferAttribute(normal, i).transformDirection(mesh.matrixWorld);
      const x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
      const axis = z >= x && z >= y ? 2 : y >= x ? 1 : 0;
      uv[i * 2] = p.getComponent(axis === 0 ? 1 : 0);
      uv[i * 2 + 1] = p.getComponent(axis === 2 ? 1 : 2);
    }
    mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  });
}

/** Turn the loaded scene into match-ready parts. Throws when a node the game needs is missing. */
export function prepareFieldAsset(root: THREE.Group): FieldAsset {
  addUVs(root);
  applyCadFinishes(root);
  const parts = new Map<string, THREE.Object3D>();
  for (const name of PARTS) {
    const node = root.getObjectByName(name);
    if (!node) throw new Error(`2025-field.glb has no "${name}"`);
    parts.set(name, node);
  }
  const racks = parts.get('coral-racks')!.userData.racks as FieldAsset['racks'] | undefined;
  if (!racks) throw new Error('2025-field.glb has no CORAL rack poses');
  for (const node of parts.values()) node.removeFromParent();
  prepareSpatialField(root);
  return { field: root, parts, racks };
}

/** Tests and tools: use an already loaded scene, or none. */
export function setFieldAsset(a: FieldAsset | null): void { asset = a; }

/** Load the drawn field (pages only; the simulation side needs only colliders). Never rejects. */
export function prepareReefscapeField(): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') return Promise.resolve();
  return (loading ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(`${import.meta.env.BASE_URL}models/field/2025-field.glb`)
    .then((g) => { asset = prepareFieldAsset(g.scene); })
    .catch((e) => { loading = null; console.warn('[field] REEFSCAPE field CAD unavailable, drawing the stand-in', e); }));
}

export interface FieldCad {
  /** The truss light panels, one mesh per light, each with its own glowing material. */
  lights: Record<Alliance, THREE.Mesh[]>;
  /** A CAGE with its chain or carabiner in world axes, origin at the bottom centre of the CAGE. */
  cage(a: Alliance, depth: C.CageDepth): THREE.Group;
}

const shadows = (root: THREE.Object3D) => root.traverse((o) => {
  const m = o as THREE.Mesh;
  if (m.isMesh) { m.castShadow = !(m.material as THREE.Material).transparent; m.receiveShadow = true; }
});

/** Asset axes (z up) into the world (y up). */
function upright(name: string, ...children: THREE.Object3D[]): THREE.Group {
  const inner = new THREE.Group(), g = new THREE.Group();
  inner.rotation.x = -Math.PI / 2;
  inner.add(...children);
  g.add(inner);
  g.name = name;
  return g;
}

/** Draw the field for one match. Null when the asset isn't there: the caller draws the stand-in. */
export function addFieldCad(b: FieldBuilder, pool: GamePiecePool): FieldCad | null {
  if (!asset) return null;
  const { parts, racks } = asset, env = getRobotEnvironment();
  const field = cloneSpatialField(asset.field);
  shadows(field);
  applyCadFinishes(field, env);
  b.root.add(upright('field-cad', field));

  const lights: FieldCad['lights'] = { blue: [], red: [] };
  for (const a of ALLIANCES) for (let i = 1; i <= 3; i++) {
    const node = parts.get(`light-${a}-${i}`)!.clone(true);
    const meshes: THREE.Mesh[] = [];
    node.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const glow = (meshes[0].material as THREE.MeshStandardMaterial).clone();
    glow.name = `light-${a}`;
    glow.emissive.set(C.COLORS[a]).multiplyScalar(0.35);
    glow.emissiveIntensity = 0.15;
    for (const m of meshes) { m.material = glow; m.receiveShadow = true; }
    b.root.add(upright(node.name, node));
    lights[a].push(meshes[0]);
  }

  // One set of materials per alliance: the CAD colours a single cage blue.
  const paint = new Map<string, THREE.Material>();
  const cage = (a: Alliance, depth: C.CageDepth) => {
    const nodes = [parts.get('cage')!, parts.get(depth === 'deep' ? 'cage-chain' : 'cage-carabiner')!].map((n) => n.clone(true));
    const g = upright(`cage-${depth}`, ...nodes);
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const source = m.material as THREE.MeshStandardMaterial;
      if (a === 'red' && source.name === 'alliance-blue') {
        let red = paint.get(source.uuid) as THREE.MeshStandardMaterial | undefined;
        if (!red) { red = source.clone(); red.name = 'alliance-red'; red.color.set(C.COLORS.red); paint.set(source.uuid, red); }
        m.material = red;
      }
    });
    applyCadFinishes(g, env);
    shadows(g);
    return g;
  };

  for (const a of ALLIANCES) b.root.add(coralRack(a, racks[a], pool));
  return { lights, cage };
}

/** CORAL waiting in the holders behind an alliance's CORAL STATIONS: as many as its HUMAN PLAYERS still have. */
function coralRack(a: Alliance, slots: number[][], pool: GamePiecePool): THREE.InstancedMesh {
  const source = pool.meshes[0]; // the tube, lying along its local x
  const mesh = new THREE.InstancedMesh(source.geometry, source.material, slots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), X = new THREE.Vector3(1, 0, 0);
  slots.forEach(([x, y, z, ax, ay, az], i) => {
    q.setFromUnitVectors(X, new THREE.Vector3(ax, az, -ay).normalize());
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, z, -y), q, one));
  });
  mesh.computeBoundingSphere();
  mesh.name = `coral-rack-${a}`;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => { mesh.count = Math.min(slots.length, pool.countIn('reserve', `station:${a}`)); };
  return mesh;
}
