import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const target = new THREE.Vector3();
const origin = new THREE.Vector3(), local = new THREE.Vector3(), ray = new THREE.Ray();

/** Probe rays that find how the ball seats in its holder (evenly spread, about 10° apart). */
const PROBES = 320;
/** Deepest a contact presses the ball in, as a fraction of its radius: past that the part is simply inside the ball. */
const MAX_DENT = 0.42;
/**
 * How deep the holder presses into the seated ball, as a fraction of its radius (about 1.3 to 2.3 in): a claw that only
 * grazes it pulls it in until it is squeezed (up to `MAX_PULL` m), one drawn far inside it lets it out (up to `MAX_SHIFT` m). [EST]
 */
const GRIP_DENT = 0.16, SEAT_DENT = 0.28, MAX_PULL = 0.04, MAX_SHIFT = 0.09;
/** How far round the ball (rad) its skin takes to come back to its free shape beside a contact. [EST] */
const REACH = 0.3;
/** The whole ball flattens along the squeeze and widens across it: share of the deepest dent, and its most. [EST] */
const FLATTEN = 0.4, MAX_FLATTEN = 0.08;
/** Share of the pressed-in volume that swells the free surface (the rest is the air getting denser), and the most it swells. [EST] */
const SWELL = 0.6, MAX_SWELL = 0.05;
/** How much smaller all round the ball is where the robot leaves it no room to bulge (`RobotModel.algaeSeated`). [EST] */
const TIGHT = 0.07;
/** Gap left between the ball's skin and the part pressing on it (m). */
const SKIN = 0.003;
/** Farther than this from its seat (m) the ball is out of the holder and round again. */
const FREE_AT = 0.16;

/** A held ALGAE's own mesh: evenly spaced vertices and no seam, so it can be pressed in anywhere without creases. */
export function heldAlgaeGeometry(radius: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, 12);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const merged = mergeVertices(g, radius * 1e-4);
  merged.computeVertexNormals();
  g.dispose();
  return merged;
}

/** Each vertex's neighbours, per vertex count (every held ball has the same mesh). */
const neighbourCache = new Map<number, number[][]>();
function neighbours(geometry: THREE.BufferGeometry): number[][] {
  const n = geometry.getAttribute('position').count, had = neighbourCache.get(n);
  if (had) return had;
  const sets = Array.from({ length: n }, () => new Set<number>()), index = geometry.getIndex()!;
  for (let i = 0; i < index.count; i += 3) for (let e = 0; e < 3; e++) {
    const a = index.getX(i + e), b = index.getX(i + (e + 1) % 3);
    sets[a].add(b); sets[b].add(a);
  }
  const out = sets.map((s) => [...s]);
  neighbourCache.set(n, out);
  return out;
}

const PROBE_DIRS: THREE.Vector3[] = (() => {
  const out: THREE.Vector3[] = [], golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < PROBES; i++) {
    const y = 1 - (2 * (i + 0.5)) / PROBES, r = Math.sqrt(1 - y * y), a = golden * i;
    out.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  return out;
})();

/**
 * The holder's triangles within `range` of the ball's centre, in the ball's frame. CAD grippers run to hundreds of
 * thousands of triangles; searching only these keeps the measurement (once per robot) to tens of milliseconds.
 */
function holderNear(mouth: THREE.Object3D, mesh: THREE.Mesh, range: number): MeshBVH | null {
  const out: number[] = [], toBall = mesh.matrixWorld.clone().invert(), m = new THREE.Matrix4(), sphere = new THREE.Sphere();
  const add = (o: THREE.Object3D): void => {
    if (o === mesh || o.userData.heldGamePiece || o.userData.flowToken) return;
    for (const child of o.children) add(child);
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry, p = g.getAttribute('position'), index = g.getIndex();
    if (!p) return;
    m.multiplyMatrices(toBall, o.matrixWorld);
    if (!g.boundingSphere) g.computeBoundingSphere();
    sphere.copy(g.boundingSphere!).applyMatrix4(m);
    if (sphere.center.length() > sphere.radius + range) return;
    const at = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) local.fromBufferAttribute(p, i).applyMatrix4(m).toArray(at, i * 3);
    for (let i = 0, n = index ? index.count : p.count; i + 2 < n; i += 3) {
      const a = 3 * (index ? index.getX(i) : i), b = 3 * (index ? index.getX(i + 1) : i + 1), c = 3 * (index ? index.getX(i + 2) : i + 2);
      let near = true;
      for (let k = 0; k < 3 && near; k++) near = Math.min(at[a + k], at[b + k], at[c + k]) < range && Math.max(at[a + k], at[b + k], at[c + k]) > -range;
      if (near) out.push(at[a], at[a + 1], at[a + 2], at[b], at[b + 1], at[b + 2], at[c], at[c + 1], at[c + 2]);
    }
  };
  add(mouth);
  if (!out.length) return null;
  return new MeshBVH(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3)));
}

/**
 * How far each vertex of the held ball is pressed in (negative: swollen out), as a fraction of its radius, from the parts
 * of the holder that reach into it. Measured once per holder in the ball's own frame: the holder and the ball move together.
 *
 * The ball is an inflated skin: it lies against whatever it is pulled into, is stretched smoothly between and beside the
 * contacts, flattens as a whole along the squeeze, and the air pushed out of the dents swells the free surface.
 */
function gripDents(mesh: THREE.Mesh, radius: number, shift: THREE.Vector3, seated: boolean): Float32Array | undefined {
  const anchor = mesh.parent, mouth = anchor?.parent;
  if (!anchor || !mouth) return;
  mouth.updateWorldMatrix(true, true);
  const tree = holderNear(mouth, mesh, radius * (1 + MAX_SWELL + MAX_FLATTEN) + MAX_SHIFT);
  if (!tree) return;
  /** Distance from the (shifted) centre to the holder along `d`, as a fraction of the radius. */
  const reach = (d: THREE.Vector3, far: number): number => {
    ray.origin.copy(origin); ray.direction.copy(d);
    const hit = tree.raycastFirst(ray, THREE.DoubleSide, 0, radius * far);
    return hit ? (hit.distance - SKIN) / radius : Infinity;
  };
  const push = new THREE.Vector3(), best = new THREE.Vector3();
  let error = Infinity;
  shift.set(0, 0, 0);
  for (let pass = 0; pass < (seated ? 0 : 6); pass++) {
    origin.copy(shift);
    push.set(0, 0, 0);
    let deepest = 0;
    for (const d of PROBE_DIRS) {
      const raw = Math.max(0, 1 - reach(d, pass ? 1 : 1.12) + (pass ? 0 : 0.12)); // a holder just short of the ball counts as its grip too
      deepest = Math.max(deepest, pass ? raw : raw - 0.12);
      push.addScaledVector(d, -raw * raw); // away from where the holder reaches in, deepest contacts first
    }
    const off = deepest > SEAT_DENT ? deepest - SEAT_DENT : deepest < GRIP_DENT ? deepest - GRIP_DENT : 0;
    if (Math.abs(off) < error) { error = Math.abs(off); best.copy(shift); }
    if (!off || push.lengthSq() < 1e-9) break;
    const out = off > 0;
    shift.addScaledVector(push.normalize(), out ? Math.min(0.045, off * radius + 0.004) : Math.max(-0.02, off * radius - 0.002));
    shift.clampLength(0, out ? MAX_SHIFT : MAX_PULL);
  }
  shift.copy(best);

  // How far out the skin may be at each vertex before it meets the holder.
  origin.copy(shift);
  const positions = mesh.geometry.getAttribute('position'), n = positions.count, near = neighbours(mesh.geometry);
  const dirs = Array.from({ length: n }, (_, v) => new THREE.Vector3().fromBufferAttribute(positions, v).normalize());
  const hits = dirs.map((d) => Math.max(-MAX_DENT, reach(d, 1 + MAX_SWELL + MAX_FLATTEN) - 1));
  let deepest = 0;
  for (const h of hits) deepest = Math.max(deepest, -h);
  if (deepest <= 0) { shift.set(0, 0, 0); return; }
  const limit = hits.map((h, v) => near[v].reduce((m, w) => Math.min(m, hits[w]), h)); // parts thinner than the mesh stay outside too

  // The direction of the squeeze: contacts weighted by how deep they press.
  const q = [0, 0, 0, 0, 0, 0]; let trace = 0;
  for (let v = 0; v < n; v++) if (hits[v] < 0) {
    const d = dirs[v], w = -hits[v];
    q[0] += w * d.x * d.x; q[1] += w * d.y * d.y; q[2] += w * d.z * d.z; q[3] += w * d.x * d.y; q[4] += w * d.y * d.z; q[5] += w * d.z * d.x; trace += w;
  }
  const flat = Math.min(MAX_FLATTEN, deepest * FLATTEN);
  const rest = dirs.map((d) => -flat * ((q[0] * d.x * d.x + q[1] * d.y * d.y + q[2] * d.z * d.z + 2 * (q[3] * d.x * d.y + q[4] * d.y * d.z + q[5] * d.z * d.x)) / trace - 1 / 3) - (seated ? TIGHT : 0));

  // The skin at rest under tension and air pressure, held back where it touches.
  const u = rest.map((r, v) => Math.min(r, limit[v])), edge = dirs[0].angleTo(dirs[near[0][0]]), k = (edge / REACH) ** 2 / 4;
  let swell = 0;
  for (let round = 0; round < 5; round++) {
    for (let it = 0; it < 40; it++) for (let v = 0; v < n; v++) {
      let sum = 0; for (const w of near[v]) sum += u[w] - rest[w];
      u[v] = Math.min(limit[v], rest[v] + (sum / near[v].length + k * swell) / (1 + k));
    }
    let pressed = 0, lost = 0;
    for (let v = 0; v < n; v++) { lost += 1 - (1 + u[v]) ** 3; pressed += Math.max(0, rest[v] + swell - u[v]); }
    swell = THREE.MathUtils.clamp(swell + (lost - (1 - SWELL) * 3 * pressed) / (3 * n), 0, seated ? 0 : MAX_SWELL);
  }
  return Float32Array.from(u, (x) => -x);
}

/**
 * Held ALGAE deforms against its holder like the inflated ball it is (`gripDents`), squeezed in as it reaches its seat and
 * springing back as it leaves. Visual only: the field ball and its collision radius are unchanged, and the shared sphere
 * geometry is never edited (the held mesh gets its own copy).
 *
 * `scale` (the model's grip squeeze, in the holder's axes) is only used, gently, when nothing presses on the ball: an
 * anchor with no drawn holder. `away`: how far the ball was drawn from its seat (m). `seated`: there is
 * no room round it to settle further into the holder than its anchor, or to bulge.
 */
export function animateAlgaeGrip(mesh: THREE.Mesh, visible: boolean, scale: [number, number, number], dt: number, away = 0, seated = false): void {
  if (!visible) {
    if (mesh.userData.gripActive && mesh.userData.gripOriginal) restore(mesh);
    mesh.scale.setScalar(1); mesh.userData.gripActive = false; mesh.userData.gripBlend = 0; return;
  }
  if (!mesh.userData.gripActive) mesh.scale.setScalar(1);
  mesh.userData.gripActive = true;
  if (!mesh.userData.gripOriginal) {
    mesh.geometry = mesh.geometry.clone();
    mesh.userData.gripOriginal = (mesh.geometry.getAttribute('position').array as Float32Array).slice();
    mesh.userData.gripNormals = (mesh.geometry.getAttribute('normal')?.array as Float32Array | undefined)?.slice();
  }
  if (mesh.userData.gripAnchor !== mesh.parent) {
    mesh.userData.gripAnchor = mesh.parent; mesh.userData.gripChecked = false; mesh.userData.gripDents = undefined; mesh.userData.gripBlend = 0;
    restore(mesh); mesh.scale.setScalar(1);
  }
  const pressed = !!mesh.userData.gripPressed;
  if (pressed) { restore(mesh); mesh.userData.gripPressed = false; }
  const original = mesh.userData.gripOriginal as Float32Array;
  if (!mesh.userData.gripChecked) {
    mesh.userData.gripShift ??= new THREE.Vector3();
    mesh.userData.gripDents = gripDents(mesh, Math.hypot(original[0], original[1], original[2]), mesh.userData.gripShift, seated);
    mesh.userData.gripChecked = !!mesh.parent?.parent;
  }
  const ease = 1 - Math.exp(-14 * Math.max(0, dt));
  const dents = mesh.userData.gripDents as Float32Array | undefined;
  if (!dents) {
    mesh.scale.lerp(target.set(...scale).clampScalar(0.92, 1.03), ease);
    return;
  }
  mesh.scale.setScalar(1);
  const blend = mesh.userData.gripBlend ?? 0, want = seated ? 1 : 1 - THREE.MathUtils.smoothstep(away, 0.02, FREE_AT); // no room: squeezed all the way through
  if (!pressed && Math.abs(want - blend) < 1e-3) return; // settled: nothing to upload
  const step = (want - blend) * ease, next = dt <= 0 || Math.abs(want - blend) < 5e-3 ? want : blend + step;
  mesh.userData.gripBlend = next;
  const positions = mesh.geometry.getAttribute('position'), shift = mesh.userData.gripShift as THREE.Vector3;
  const sx = shift.x * next, sy = shift.y * next, sz = shift.z * next;
  for (let i = 0; i < positions.count; i++) {
    const k = 1 - dents[i] * next;
    positions.setXYZ(i, original[i * 3] * k + sx, original[i * 3 + 1] * k + sy, original[i * 3 + 2] * k + sz);
  }
  positions.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

/**
 * Presses the held ball flat where a roller or edge squeezes it on its way in, this frame only (`animateAlgaeGrip` undoes it).
 * `toward`: from the ball's centre straight to the contact, in the mesh's own frame, ending on its surface.
 */
export function pressAlgae(mesh: THREE.Mesh, toward: THREE.Vector3): void {
  const h = toward.length(), positions = mesh.geometry.getAttribute('position');
  if (h < 1e-4 || !mesh.userData.gripOriginal) return;
  const u = toward.clone().divideScalar(h), soft = 0.02;
  let moved = false;
  for (let i = 0; i < positions.count; i++) {
    const d = local.fromBufferAttribute(positions, i).dot(u), over = d - h + SKIN;
    if (over < -3 * soft) continue;
    local.addScaledVector(u, -soft * Math.log1p(Math.exp(over / soft))); // rounded shoulder into a flat patch
    positions.setXYZ(i, local.x, local.y, local.z); moved = true;
  }
  if (!moved) return;
  mesh.userData.gripPressed = true; positions.needsUpdate = true; mesh.geometry.computeVertexNormals();
}

function restore(mesh: THREE.Mesh): void {
  const positions = mesh.geometry.getAttribute('position');
  (positions.array as Float32Array).set(mesh.userData.gripOriginal as Float32Array); positions.needsUpdate = true;
  const normals = mesh.geometry.getAttribute('normal'), saved = mesh.userData.gripNormals as Float32Array | undefined;
  if (normals && saved) { (normals.array as Float32Array).set(saved); normals.needsUpdate = true; }
}
