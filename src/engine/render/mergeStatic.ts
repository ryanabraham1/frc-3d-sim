import * as THREE from 'three';
import { computeBounds, points, values } from './vertices';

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

  for (const g of groups.values()) {
    if (g.meshes.length < 2 && !isInstanced(g.meshes[0])) continue;
    const textured = g.mat as THREE.MeshStandardMaterial;
    const needUv = !!(textured.map || textured.normalMap || textured.bumpMap || textured.roughnessMap || textured.metalnessMap || textured.alphaMap || textured.emissiveMap);
    const merged = mergeParts(g.meshes, inv, needUv);
    if (!merged) continue;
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
 * The surfaces (position, normal, index, and uv if asked) of `meshes`, every placement of an instanced one included, in the frame
 * `inv` leads to. Written straight into the merged arrays. Null when they can't be one geometry.
 */
function mergeParts(meshes: THREE.Mesh[], inv: THREE.Matrix4, needUv: boolean): THREE.BufferGeometry | null {
  const indexed = meshes.every((m) => !!m.geometry.index), parts = meshes.flatMap(placements);
  if (parts.length < 2 || (needUv && !uvsAlike(meshes))) return null;
  // Read each geometry once, however often it is placed.
  const read = new Map<THREE.BufferGeometry, { p: Float32Array; n: Float32Array; uv: THREE.TypedArray | null; index: ArrayLike<number> | null; count: number }>();
  let vertices = 0, corners = 0;
  for (const { m } of parts) {
    let r = read.get(m.geometry);
    if (!r) {
      let geo = !indexed && m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      const position = geo.getAttribute('position');
      if (!geo.getAttribute('normal')) { // three's smooth normals, worked out on a copy
        const copy = new THREE.BufferGeometry();
        copy.setIndex(geo.index);
        copy.setAttribute('position', new THREE.BufferAttribute(values(position, 3), 3));
        if (needUv) copy.setAttribute('uv', geo.getAttribute('uv'));
        copy.computeVertexNormals();
        geo = copy;
      }
      read.set(m.geometry, r = { p: points(geo.getAttribute('position')), n: points(geo.getAttribute('normal')), uv: needUv ? (geo.getAttribute('uv').clone() as THREE.BufferAttribute).array : null,
        index: geo.index?.array ?? null, count: position.count });
    }
    vertices += r.count;
    corners += r.index?.length ?? 0;
  }
  const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3), index = new Uint32Array(corners), rel = new THREE.Matrix4(), turn = new THREE.Matrix3();
  const like = needUv ? meshes[0].geometry.getAttribute('uv') as THREE.BufferAttribute : null;
  const uv = like ? new (like.array.constructor as new (n: number) => THREE.TypedArray)(vertices * like.itemSize) : null;
  let v0 = 0, i0 = 0;
  for (const { m, matrix } of parts) {
    const { p, n, uv: t, index: from, count } = read.get(m.geometry)!;
    rel.multiplyMatrices(inv, matrix);
    // A mirrored part flips its triangle winding: swap two corners so front faces stay front.
    const mirrored = rel.determinant() < 0, e = rel.elements, k = turn.getNormalMatrix(rel).elements;
    for (let v = 0; v < count; v++) {
      const at = mirrored && !indexed && v < count - (count % 3) ? v + [0, 1, -1][v % 3] : v, i = at * 3, o = (v0 + v) * 3;
      const x = p[i], y = p[i + 1], z = p[i + 2], w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      position[o] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
      position[o + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
      position[o + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
      const nx = n[i], ny = n[i + 1], nz = n[i + 2];
      const a = k[0] * nx + k[3] * ny + k[6] * nz, b = k[1] * nx + k[4] * ny + k[7] * nz, c = k[2] * nx + k[5] * ny + k[8] * nz;
      const s = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
      normal[o] = a * s; normal[o + 1] = b * s; normal[o + 2] = c * s;
      if (uv && t) for (let q = 0, size = like!.itemSize; q < size; q++) uv[(v0 + v) * size + q] = t[at * size + q];
    }
    if (from) {
      for (let i = 0; i < from.length; i++) index[i0 + i] = v0 + from[i];
      if (mirrored) for (let i = i0; i + 2 < i0 + from.length; i += 3) { const second = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = second; }
      i0 += from.length;
    }
    v0 += count;
  }
  const merged = new THREE.BufferGeometry();
  if (indexed) merged.setIndex(new THREE.BufferAttribute(vertices > 65535 ? index : Uint16Array.from(index), 1));
  merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  if (uv) merged.setAttribute('uv', new THREE.BufferAttribute(uv, like!.itemSize, like!.normalized));
  computeBounds(merged);
  return merged;
}

/** Texture coordinates can only be joined when every mesh has them, stored the same way. */
function uvsAlike(meshes: THREE.Mesh[]): boolean {
  const first = meshes[0].geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
  return !!first && meshes.every((m) => {
    const a = m.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
    return !!a && a.itemSize === first.itemSize && a.normalized === first.normalized && a.array.constructor === first.array.constructor;
  });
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
