import * as THREE from 'three';

/** Sample a moving model's conveyor route by distance, so short segments don't cause speed jumps. */
export function handoffPoint(path: THREE.Vector3[], end: THREE.Vector3, progress: number, out = new THREE.Vector3()): THREE.Vector3 {
  const route = [...path, end];
  if (route.length < 2) return out.copy(end);
  const lengths = route.slice(1).map((p, i) => p.distanceTo(route[i]));
  const t = THREE.MathUtils.clamp(progress, 0, 1), eased = t*t*(3-2*t);
  let distance = eased * lengths.reduce((sum, n) => sum + n, 0), segment = 0;
  while (segment < lengths.length - 1 && distance > lengths[segment]) distance -= lengths[segment++];
  return out.lerpVectors(route[segment], route[segment+1], THREE.MathUtils.clamp(distance / Math.max(1e-6,lengths[segment]),0,1));
}

/**
 * A route (robot frame) with every leg that would run through the bumper ring lifted over it: up to clear the bumper's top
 * by the piece's `radius` at its outer face, level across it, then on. Legs already high enough, and routes that never
 * cross, are returned as they are. `rolls`: a piece coming in off the carpet rolls right up to the bumper before it climbs.
 */
export function overBumper(route: THREE.Vector3[], fp: { length: number; width: number }, top: number, radius: number, thickness = 0.09, rolls = false): THREE.Vector3[] {
  const y = top + radius + 0.012, hx = fp.length / 2, hz = fp.width / 2;
  const outside = (p: THREE.Vector3) => Math.max(Math.abs(p.x) - hx, Math.abs(p.z) - hz); // > 0 = past the bumper's face
  const out: THREE.Vector3[] = [route[0]];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], da = outside(a), db = outside(b);
    if ((da > 0) !== (db > 0) && Math.min(a.y, b.y) < y) {
      // Where the leg passes `depth` inside the bumper's outer face.
      const at = (depth: number): THREE.Vector3 | null => {
        let lo = 0, hi = 1;
        const f = (t: number) => outside(new THREE.Vector3().lerpVectors(a, b, t)) + depth;
        if ((f(0) > 0) === (f(1) > 0)) return null;
        for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if ((f(m) > 0) === (f(0) > 0)) lo = m; else hi = m; }
        return new THREE.Vector3().lerpVectors(a, b, hi);
      };
      const via = [at(-radius * 0.5), at(thickness)].filter((p): p is THREE.Vector3 => !!p);
      const touch = rolls && da > radius && a.y < y ? at(-radius) : null;
      if (touch) { touch.y = a.y; out.push(touch); }
      if (da <= 0) via.reverse();
      for (const p of via) if (p.y < y) { p.y = y; out.push(p); }
    }
    out.push(b);
  }
  return out;
}
