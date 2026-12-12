import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Field elements drawn from the season's field CAD in the broadcast view, where the procedural stand-ins look
 * modelled. The game keeps its own colliders and rules; only what is drawn changes. Moving or rule-driven visuals
 * (cages, staged pieces, lights), floor markings, the carpet and the AprilTags stay drawn by the engine: they carry
 * `userData.keepWithCad`.
 *
 * Each asset is in the engine's world frame (metres, y up, origin at the field centre, red at +x).
 */
const FIELD_CAD: Record<string, string> = {
  // tools/prepare-field-cad-2025.mjs, from the AdvantageScope welded field (BSD-3-Clause).
  '2025-reefscape': '2025-field.glb',
};

export function hasBroadcastFieldCad(seasonId: string): boolean {
  return seasonId in FIELD_CAD;
}

export async function loadBroadcastFieldCad(seasonId: string): Promise<THREE.Group | null> {
  const file = FIELD_CAD[seasonId];
  if (!file || typeof document === 'undefined') return null;
  try {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/field/${file}`);
    const root = gltf.scene;
    root.name = 'broadcast-field-cad';
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      m.castShadow = !mat.transparent;
      m.receiveShadow = true;
      if (mat.transparent) mat.depthWrite = false;
    });
    return root;
  } catch (e) {
    console.warn('[broadcast] field CAD unavailable, drawing the procedural field', e);
    return null;
  }
}

/** Hide the procedural field's drawn elements the CAD replaces. Returns the meshes hidden (to restore them). */
export function hideReplacedField(fieldRoot: THREE.Object3D): THREE.Object3D[] {
  const hidden: THREE.Object3D[] = [];
  const walk = (o: THREE.Object3D) => {
    if (o.userData.keepWithCad || o.name === 'carpet') return;
    if ((o as THREE.Mesh).isMesh || (o as THREE.InstancedMesh).isInstancedMesh) {
      if (o.visible) { o.visible = false; hidden.push(o); }
      return;
    }
    for (const c of o.children) walk(c);
  };
  for (const c of fieldRoot.children) walk(c);
  return hidden;
}
