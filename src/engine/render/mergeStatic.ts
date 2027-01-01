import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Draw-call reduction for rigid assemblies (robot models, the venue): every mesh that never moves relative to its
 * nearest moving ancestor is baked into one mesh per material on that ancestor. Moving nodes (`dynamic`) and
 * everything under them keep their own transforms; their own static content is merged the same way, one level down.
 *
 * Instanced parts that never change (bolts, belt teeth, chain links) are written out into the merge as well, where the
 * scene batcher can draw them with everything else and simplify them at a distance. Clear panels of one material become
 * one mesh centred on the lot, so it still sorts against decals and FUEL.
 *
 * Skipped (left as they are): invisible meshes, live instanced meshes (FUEL piles, travelling chains), textured or
 * depth-writing transparent materials (they need per-object sorting), multi-material meshes and `userData.keep`.
 */
export function mergeStatic(root: THREE.Object3D, dynamic: Set<THREE.Object3D> = new Set()): { before: number; after: number } {
  let before = 0;
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) before++; });
  mergeCluster(root, dynamic);
  let after = 0;
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) after++; });
  return { before, after };
}

function mergeable(m: THREE.Mesh): boolean {
  if (!m.isMesh || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh) return false;
  if ((m as THREE.InstancedMesh).isInstancedMesh && !staticInstances(m as THREE.InstancedMesh)) return false;
  if (!m.visible || m.userData.keep || Array.isArray(m.material)) return false;
  const mat = m.material as THREE.Material;
  if ((mat.transparent || mat.opacity < 1) && !clearPanel(mat as THREE.MeshStandardMaterial)) return false;
  return !m.geometry.morphAttributes || Object.keys(m.geometry.morphAttributes).length === 0;
}

/** Instances placed once and never touched again. */
export function staticInstances(m: THREE.InstancedMesh): boolean {
  return m.count > 0 && m.count === m.instanceMatrix.count && m.instanceMatrix.usage === THREE.StaticDrawUsage && !m.instanceColor
    && !m.morphTexture && !m.userData.mirrorGeometry && m.name !== 'hopper-fuel-pile';
}

/** Plain see-through sheet: panels of one colour blend the same whichever is drawn first. */
function clearPanel(m: THREE.MeshStandardMaterial): boolean {
  return m.isMeshStandardMaterial && !(m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial && m.transparent && !m.depthWrite && !m.map && !m.alphaMap
    && m.blending === THREE.NormalBlending;
}

function mergeCluster(anchor: THREE.Object3D, dynamic: Set<THREE.Object3D>): void {
  anchor.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(anchor.matrixWorld).invert();
  const groups = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; order: number; meshes: THREE.Mesh[] }>();
  const subAnchors: THREE.Object3D[] = [];
  // Walk the static part of the tree below `anchor`; stop at moving nodes (merged later as their own clusters).
  const walk = (o: THREE.Object3D) => {
    for (const child of o.children) {
      if (dynamic.has(child)) {
        subAnchors.push(child);
        continue;
      }
      // An invisible subtree may be toggled on later: leave it whole.
      if (!child.visible) continue;
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh && mergeable(mesh)) {
        const mat = mesh.material as THREE.Material;
        // Identical-looking materials (models create one per part) merge together; the first instance is drawn.
        const key = `${materialKey(mat)}|${mesh.castShadow ? 1 : 0}${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${!!mesh.userData.fuelCadContact}|${!!mesh.userData.fuelDrivenSurface}|${noContact(mesh)}`;
        let g = groups.get(key);
        if (!g) groups.set(key, (g = { mat, cast: mesh.castShadow, receive: mesh.receiveShadow, order: mesh.renderOrder, meshes: [] }));
        g.meshes.push(mesh);
      }
      walk(child);
    }
  };
  walk(anchor);

  const rel = new THREE.Matrix4();
  for (const g of groups.values()) {
    if (g.meshes.length < 2 && !isInstanced(g.meshes[0])) continue;
    const textured = g.mat as THREE.MeshStandardMaterial;
    const needUv = !!(textured.map || textured.normalMap || textured.bumpMap || textured.roughnessMap || textured.metalnessMap || textured.alphaMap || textured.emissiveMap);
    const geos: THREE.BufferGeometry[] = [];
    const indexed = g.meshes.every((m) => !!m.geometry.index);
    for (const { m, matrix } of g.meshes.flatMap(placements)) {
      rel.multiplyMatrices(inv, matrix);
      if (needUv && !m.geometry.attributes.uv) {
        geos.length = 0;
        break;
      }
      let geo = placedCopy(!indexed && m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, rel, needUv);
      // A mirrored part flips its triangle winding: swap two corners so front faces stay front.
      if (rel.determinant() < 0) geo = flipWinding(geo);
      geos.push(geo);
    }
    if (geos.length < 2) continue;
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, g.mat);
    if (g.mat.transparent) {
      // Transparent draws sort by the mesh's origin: put it in the middle of the panels.
      const c = merged.boundingSphere!.center.clone();
      merged.translate(-c.x, -c.y, -c.z);
      mesh.position.copy(c);
    }
    if (noContact(g.meshes[0])) mesh.userData.fuelNoContact = true;
    mesh.castShadow = g.cast;
    mesh.receiveShadow = g.receive;
    mesh.renderOrder = g.order;
    mesh.name = 'merged-static';
    mesh.userData.fuelCadContact = !!g.meshes[0].userData.fuelCadContact;
    mesh.userData.fuelDrivenSurface = !!g.meshes[0].userData.fuelDrivenSurface;
    anchor.add(mesh);
    mesh.updateMatrixWorld();
    for (const m of g.meshes) {
      m.removeFromParent();
      // Shared geometries (e.g. a bolt reused 40 times) stay alive for whoever else uses them; GC handles the rest.
    }
  }
  for (const sub of subAnchors) mergeCluster(sub, dynamic);
}

/**
 * A geometry's surface (position, normal, index, and uv if asked) moved by `matrix`. Works on the arrays: a match's CAD
 * robots have millions of corners, and three's accessor and vector per corner were a third of the time it took to load.
 */
function placedCopy(source: THREE.BufferGeometry, matrix: THREE.Matrix4, needUv: boolean): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  if (source.index) geo.setIndex(source.index.clone());
  const p = floats(source.getAttribute('position'));
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const own = source.getAttribute('normal');
  if (own) geo.setAttribute('normal', new THREE.BufferAttribute(floats(own), 3));
  else geo.computeVertexNormals();
  if (needUv) geo.setAttribute('uv', source.getAttribute('uv').clone());
  const e = matrix.elements;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2], w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    p[i] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    p[i + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    p[i + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
  }
  const n = geo.getAttribute('normal').array as Float32Array, k = new THREE.Matrix3().getNormalMatrix(matrix).elements;
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i], y = n[i + 1], z = n[i + 2];
    const a = k[0] * x + k[3] * y + k[6] * z, b = k[1] * x + k[4] * y + k[7] * z, c = k[2] * x + k[5] * y + k[8] * z;
    const s = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
    n[i] = a * s; n[i + 1] = b * s; n[i + 2] = c * s;
  }
  return geo;
}

/**
 * An attribute's x, y, z as a new float array. glTF meshopt assets store positions and normals as normalized integers:
 * baking a metre-space transform into those would wrap or clamp values outside their encoded range.
 */
function floats(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array {
  const interleaved = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? a as THREE.InterleavedBufferAttribute : null;
  const from = a.array, n = a.count, stride = interleaved ? interleaved.data.stride : a.itemSize, at = interleaved?.offset ?? 0;
  if (!a.normalized && from instanceof Float32Array && stride === 3) return from.slice(0, n * 3);
  const out = new Float32Array(n * 3);
  const unit = !a.normalized ? 1 : from instanceof Int16Array ? 32767 : from instanceof Int8Array ? 127 : 0;
  if (!unit) for (let i = 0; i < n; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  else for (let i = 0, j = at; i < n; i++, j += stride) for (let k = 0; k < 3; k++) out[i * 3 + k] = a.normalized ? Math.max(from[j + k] / unit, -1) : from[j + k];
  return out;
}

const isInstanced = (m: THREE.Mesh): m is THREE.InstancedMesh => !!(m as THREE.InstancedMesh).isInstancedMesh;

/** FUEL never touches instanced hardware (see FuelContacts), so it must not end up in a mesh it does touch. */
const noContact = (m: THREE.Mesh): boolean => !!m.userData.fuelNoContact || isInstanced(m);

/** World matrix of every copy of a mesh. */
function placements(m: THREE.Mesh): { m: THREE.Mesh; matrix: THREE.Matrix4 }[] {
  if (!isInstanced(m)) return [{ m, matrix: m.matrixWorld }];
  return Array.from({ length: m.count }, (_, i) => {
    const matrix = new THREE.Matrix4();
    m.getMatrixAt(i, matrix);
    return { m, matrix: matrix.premultiply(m.matrixWorld) };
  });
}

/**
 * Appearance signature of a material: two materials with the same key render identically. Only safe for materials
 * nobody mutates after the merge (robot model parts; per-frame lights are kept out of merges as dynamic nodes).
 */
function materialKey(m: THREE.Material): string {
  const s = m as THREE.MeshStandardMaterial & THREE.MeshBasicMaterial;
  if (!(s.isMeshStandardMaterial || s.isMeshBasicMaterial)) return m.uuid;
  const c = (x?: THREE.Color) => (x ? x.getHexString() : '-');
  return [m.type, c(s.color), c(s.emissive), s.emissiveIntensity, s.metalness, s.roughness, s.map?.uuid, s.envMap?.uuid,
    (m as THREE.MeshStandardMaterial).roughnessMap?.uuid, (m as THREE.MeshStandardMaterial).bumpMap?.uuid, (m as THREE.MeshStandardMaterial).bumpScale,
    s.envMapIntensity, m.side, s.flatShading, m.polygonOffset, m.polygonOffsetFactor, m.vertexColors, m.depthWrite,
    m.alphaTest, s.wireframe, m.transparent, m.opacity].join(',');
}

function flipWinding(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geo.index) {
    const index = geo.index;
    for (let i = 0; i + 2 < index.count; i += 3) {
      const second = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, second);
    }
    index.needsUpdate = true;
    return geo;
  }
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.attributes[name] as THREE.BufferAttribute;
    const n = a.itemSize;
    for (let t = 0; t + 2 < a.count; t += 3) {
      for (let k = 0; k < n; k++) {
        const i1 = (t + 1) * n + k;
        const i2 = (t + 2) * n + k;
        const tmp = a.array[i1];
        (a.array as Float32Array)[i1] = a.array[i2];
        (a.array as Float32Array)[i2] = tmp;
      }
    }
    a.needsUpdate = true;
  }
  return geo;
}

/** Snapshot of every node's local transform + visibility, for detecting which parts an animation moves. */
export function poseSnapshot(root: THREE.Object3D): Map<THREE.Object3D, string> {
  const snap = new Map<THREE.Object3D, string>();
  root.traverse((o) => snap.set(o, poseKey(o)));
  return snap;
}

export function poseKey(o: THREE.Object3D): string {
  const r = (v: number) => Math.round(v * 1e4);
  const p = o.position, q = o.quaternion, s = o.scale;
  return `${r(p.x)},${r(p.y)},${r(p.z)},${r(q.x)},${r(q.y)},${r(q.z)},${r(q.w)},${r(s.x)},${r(s.y)},${r(s.z)},${o.visible ? 1 : 0}`;
}
