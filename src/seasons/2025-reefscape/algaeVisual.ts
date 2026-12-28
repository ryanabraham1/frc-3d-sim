import * as THREE from 'three';

const target = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
// Robot parts drawn by a RenderBatch sit on a layer no camera shows.
raycaster.layers.enableAll();
const origin = new THREE.Vector3(), dir = new THREE.Vector3(), local = new THREE.Vector3();
const clearanceMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

/** Probe rays cast from the ball's centre (evenly spread, about 10° apart). */
const PROBES = 320;
/** Deepest a contact presses the ball in, as a fraction of its radius: past that the part is simply inside the ball. */
const MAX_DENT = 0.42;
/**
 * A holder drawn reaching deeper than this into the ball has the ball seated too far into it: the ball is eased back out
 * (up to `MAX_SHIFT` m) until the holder presses in only this far, so it reads as a ball squeezed in a claw rather than a
 * ball with a crater bitten out of it.
 */
const SEAT_DENT = 0.24, MAX_SHIFT = 0.09;
/**
 * A dent is full depth within `CORE` of a contact (one probe spacing, so no surface between two probes is left proud of
 * the part) and fades out smoothly by `SHOULDER` (rad), like a pressed inflated ball.
 */
const CORE = 0.2, SHOULDER = 0.75;
/** Free surface swells by up to this fraction as the pressed-in volume goes somewhere. */
const MAX_BULGE = 0.045;
/** Gap left between the ball's skin and the part pressing on it (m). */
const SKIN = 0.004;

const PROBE_DIRS: THREE.Vector3[] = (() => {
  const out: THREE.Vector3[] = [], golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < PROBES; i++) {
    const y = 1 - (2 * (i + 0.5)) / PROBES, r = Math.sqrt(1 - y * y), a = golden * i;
    out.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  return out;
})();

/**
 * How far each vertex of the held ball is pressed in (0 = untouched, as a fraction of its radius), from the parts of the
 * holder that reach into it. Measured once per grab in the ball's own frame: the holder and the ball move together.
 *
 * Rays from the centre find where the holder's surfaces sit inside the ball; each contact then presses a smooth dent
 * (full depth at the contact, fading over `SHOULDER`), so a roller leaves a rounded dimple and a plate a flat face with
 * soft edges, instead of the surface being cut off vertex by vertex at whatever each ray happened to hit.
 */
function gripDents(mesh: THREE.Mesh, radius: number, shift: THREE.Vector3): Float32Array | undefined {
  const anchor = mesh.parent, mouth = anchor?.parent;
  if (!anchor || !mouth) return;
  mouth.updateWorldMatrix(true, true);
  const solids: THREE.Mesh[] = [];
  mouth.traverse(o => {
    if (o instanceof THREE.Mesh && o !== mesh && !o.userData.heldGamePiece && !o.userData.flowToken && o.parent?.type !== 'Object3D') {
      const proxy = new THREE.Mesh(o.geometry, clearanceMaterial); // both faces, without touching the robot's materials
      proxy.matrixAutoUpdate = false; proxy.matrixWorld.copy(o.matrixWorld); solids.push(proxy);
    }
  });
  if (!solids.length) return;
  // World length of the ball's radius (the robot is never scaled, but stay correct if it is).
  const worldRadius = local.set(radius, 0, 0).applyMatrix4(mesh.matrixWorld).distanceTo(origin.set(0, 0, 0).applyMatrix4(mesh.matrixWorld));
  const depth = new Float32Array(PROBES), push = new THREE.Vector3();
  let any = false;
  shift.set(0, 0, 0);
  for (let pass = 0; pass < 4; pass++) {
    origin.copy(shift).applyMatrix4(mesh.matrixWorld);
    any = false; push.set(0, 0, 0);
    let deepest = 0;
    for (let i = 0; i < PROBES; i++) {
      depth[i] = 0;
      dir.copy(PROBE_DIRS[i]).transformDirection(mesh.matrixWorld);
      raycaster.set(origin, dir); raycaster.near = 0; raycaster.far = worldRadius;
      const hit = raycaster.intersectObjects(solids, false)[0];
      if (!hit) continue;
      const raw = Math.max(0, 1 - (hit.distance - SKIN) / worldRadius);
      depth[i] = Math.min(MAX_DENT, raw);
      any ||= raw > 0; deepest = Math.max(deepest, raw);
      push.addScaledVector(PROBE_DIRS[i], -raw * raw); // away from where the holder reaches in, deepest contacts first
    }
    // Seated too deep: back the ball out of the holder and measure again.
    if (pass === 3 || deepest <= SEAT_DENT || push.lengthSq() < 1e-9) break;
    shift.addScaledVector(push.normalize(), Math.min(0.045, (deepest - SEAT_DENT) * radius + 0.004));
    if (shift.length() > MAX_SHIFT) { shift.setLength(MAX_SHIFT); }
  }
  if (!any) return;
  const positions = mesh.geometry.getAttribute('position'), dents = new Float32Array(positions.count);
  const cosCore = Math.cos(CORE), cosShoulder = Math.cos(SHOULDER);
  const free = new Float32Array(positions.count);
  let mean = 0;
  for (let v = 0; v < positions.count; v++) {
    local.fromBufferAttribute(positions, v).normalize();
    let d = 0, near = 0;
    for (let i = 0; i < PROBES; i++) {
      if (depth[i] <= 0) continue;
      const c = local.dot(PROBE_DIRS[i]);
      if (c <= cosShoulder) continue;
      const t = c >= cosCore ? 1 : (c - cosShoulder) / (cosCore - cosShoulder), w = t * t * (3 - 2 * t);
      d = Math.max(d, depth[i] * w); near = Math.max(near, w);
    }
    dents[v] = d; free[v] = 1 - near; mean += d;
  }
  mean /= Math.max(1, positions.count);
  // The air pressed out of the dents swells the surface a little, only well away from anything touching the ball.
  const bulge = Math.min(MAX_BULGE, mean * 0.6);
  for (let v = 0; v < dents.length; v++) dents[v] -= bulge * free[v];
  return dents;
}

/**
 * Held ALGAE deforms against its holder like the inflated ball it is: pressed in where rollers, plates and claws reach
 * into it, swelling slightly elsewhere, eased in as it is grabbed. Visual only: the field ball and its collision radius
 * are unchanged, and the shared sphere geometry is never edited (the held mesh gets its own copy).
 *
 * `scale` (the model's grip squeeze, in the holder's axes) is only used, gently, when nothing presses on the ball: a
 * vacuum cup or an anchor with no drawn holder.
 */
export function animateAlgaeGrip(mesh: THREE.Mesh, visible: boolean, scale: [number, number, number], dt: number, _throat = false): void {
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
  if (mesh.userData.gripPressed) { restore(mesh); mesh.userData.gripPressed = false; mesh.userData.gripBlend = Math.min(0.99, mesh.userData.gripBlend ?? 0); }
  const original = mesh.userData.gripOriginal as Float32Array;
  if (!mesh.userData.gripChecked) {
    mesh.userData.gripShift ??= new THREE.Vector3();
    mesh.userData.gripDents = gripDents(mesh, Math.hypot(original[0], original[1], original[2]), mesh.userData.gripShift);
    mesh.userData.gripChecked = !!mesh.parent?.parent;
  }
  const ease = 1 - Math.exp(-14 * Math.max(0, dt));
  const dents = mesh.userData.gripDents as Float32Array | undefined;
  if (!dents) {
    mesh.scale.lerp(target.set(...scale).clampScalar(0.92, 1.03), ease);
    return;
  }
  mesh.scale.setScalar(1);
  const blend = mesh.userData.gripBlend ?? 0;
  if (blend >= 0.999) return; // settled: nothing to upload
  const next = dt > 0 ? Math.min(1, blend + (1 - blend) * ease + 1e-3) : 1;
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
