import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * People for the broadcast venue: crowds in the stands, drive teams behind the alliance walls, referees, FTAs and
 * volunteers around the field. One instanced mesh per pose (standing, seated); each person carries their own shirt,
 * pants, skin and hair colours and a sway phase (per-instance attributes), so a whole crowd is one draw call. Referee
 * shirts get vertical black stripes in the shader.
 */

const UP = new THREE.Vector3(0, 1, 0);

/** Body part ids stored per vertex. */
const SHIRT = 0, PANTS = 1, SKIN = 2, HAIR = 3, SHOES = 4;

export type Pose = 'standing' | 'seated';

export interface PersonSpec {
  /** World position of the feet (standing) or the seat (seated), metres. */
  x: number;
  y: number;
  z: number;
  /** Facing (rotation about +y, radians): 0 faces +z. */
  yaw: number;
  shirt: THREE.ColorRepresentation;
  pants?: THREE.ColorRepresentation;
  skin?: THREE.ColorRepresentation;
  hair?: THREE.ColorRepresentation;
  /** Referee stripes on the shirt. */
  stripes?: boolean;
  height?: number;
  /** Sway amplitude (0 = still, 1 = normal fidgeting, 3 = cheering). */
  energy?: number;
}

const SKIN_TONES = [0xf1c8a8, 0xe0ac8a, 0xc68863, 0xa86a45, 0x8d5524, 0x5e3a1f, 0xf5d5bf, 0xd29b74];
const HAIR_COLOURS = [0x16110d, 0x2a1d14, 0x3b2a1e, 0x5a3f2a, 0x8a6a45, 0xc9a66b, 0x6b3a20, 0x8f8a85, 0x101010];
const PANTS_COLOURS = [0x1d2533, 0x23262b, 0x2f3d55, 0x3d3a36, 0x15171a, 0x4a4b4f, 0x5b6f8c, 0x6b5a45];
/** Team shirts skew bright; event crowds are a wall of team colours. */
export const TEAM_SHIRTS = [
  0x1f4fbf, 0x2563eb, 0x0d2a6b, 0xc81d25, 0xe23b3b, 0x8b0f14, 0x1b1b1b, 0x2a2a2a, 0x444444, 0xf2f2f2, 0x9aa0a6,
  0x16a34a, 0x0b6b35, 0xfacc15, 0xf59e0b, 0xea580c, 0x7c3aed, 0x5b21b6, 0x0e7490, 0x14b8a6, 0xdb2777, 0x65a30d, 0x7a1f1f,
  0x0f766e, 0x1e3a8a, 0xb45309, 0xffffff, 0x334155,
];

function mark(geo: THREE.BufferGeometry, part: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.getAttribute('position').count;
  g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  g.deleteAttribute('uv');
  return g;
}

function cyl(r0: number, r1: number, h: number, seg: number, x: number, y: number, z: number, rx = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1);
  g.rotateX(rx);
  g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function ball(r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, w = 8, h = 6, thetaLen = Math.PI): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, thetaLen);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

/** Standing adult, 1.0 = 1.72 m, feet at the origin, facing +z. */
function standingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Legs and shoes.
  for (const sx of [-1, 1]) {
    parts.push(mark(cyl(0.062, 0.075, 0.82, 6, sx * 0.095, 0.47, 0), PANTS));
    parts.push(mark(new THREE.BoxGeometry(0.1, 0.07, 0.25).translate(sx * 0.095, 0.035, 0.04), SHOES));
  }
  // Hips (pants) and torso (shirt): slightly flattened front-to-back.
  parts.push(mark(cyl(0.17, 0.165, 0.14, 8, 0, 0.92, 0).scale(1, 1, 0.68), PANTS));
  parts.push(mark(cyl(0.165, 0.2, 0.56, 9, 0, 1.25, 0).scale(1, 1, 0.62), SHIRT));
  // Shoulders, sleeves, forearms, hands.
  parts.push(mark(ball(0.2, 0, 1.5, 0, 1, 0.28, 0.6, 9, 4), SHIRT));
  for (const sx of [-1, 1]) {
    parts.push(mark(cyl(0.055, 0.06, 0.3, 6, sx * 0.235, 1.37, 0.0, 0, sx * 0.1), SHIRT));
    parts.push(mark(cyl(0.04, 0.047, 0.28, 6, sx * 0.255, 1.08, 0.02, 0, sx * 0.05), SKIN));
    parts.push(mark(ball(0.045, sx * 0.262, 0.91, 0.03, 0.8, 1.2, 0.6, 6, 4), SKIN));
  }
  // Neck, head, hair.
  parts.push(mark(cyl(0.05, 0.05, 0.08, 6, 0, 1.55, 0), SKIN));
  parts.push(mark(ball(0.105, 0, 1.66, 0.01, 0.92, 1.1, 1, 10, 7), SKIN));
  parts.push(mark(ball(0.112, 0, 1.68, -0.012, 0.95, 1.08, 1.02, 10, 5, Math.PI * 0.55), HAIR));
  return mergeGeometries(parts)!;
}

/** Seated adult: seat surface at the origin, facing +z (thighs forward, shins down). */
function seatedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    parts.push(mark(cyl(0.07, 0.075, 0.42, 6, sx * 0.1, 0.06, 0.17, Math.PI / 2), PANTS));
    parts.push(mark(cyl(0.055, 0.065, 0.42, 6, sx * 0.1, -0.17, 0.38), PANTS));
    parts.push(mark(new THREE.BoxGeometry(0.1, 0.07, 0.24).translate(sx * 0.1, -0.4, 0.43), SHOES));
  }
  parts.push(mark(cyl(0.17, 0.165, 0.12, 8, 0, 0.07, 0).scale(1, 1, 0.68), PANTS));
  parts.push(mark(cyl(0.16, 0.195, 0.54, 9, 0, 0.39, -0.02).scale(1, 1, 0.62), SHIRT));
  parts.push(mark(ball(0.195, 0, 0.64, -0.02, 1, 0.28, 0.6, 9, 4), SHIRT));
  for (const sx of [-1, 1]) {
    parts.push(mark(cyl(0.055, 0.06, 0.28, 6, sx * 0.23, 0.5, 0.0, 0, sx * 0.08), SHIRT));
    // Forearms resting forward on the thighs.
    parts.push(mark(cyl(0.04, 0.047, 0.28, 6, sx * 0.2, 0.3, 0.14, Math.PI / 2.6), SKIN));
  }
  parts.push(mark(cyl(0.05, 0.05, 0.08, 6, 0, 0.69, -0.02), SKIN));
  parts.push(mark(ball(0.105, 0, 0.8, -0.01, 0.92, 1.1, 1, 10, 7), SKIN));
  parts.push(mark(ball(0.112, 0, 0.82, -0.032, 0.95, 1.08, 1.02, 10, 5, Math.PI * 0.55), HAIR));
  return mergeGeometries(parts)!;
}

const VERTEX_DECL = /* glsl */ `
attribute float part;
attribute vec3 aShirt;
attribute vec3 aPants;
attribute vec3 aSkin;
attribute vec3 aHair;
attribute vec3 aMisc;
uniform float uTime;
uniform float uHip;
varying vec3 vPersonColor;
varying float vStripe;
varying vec3 vLocal;
`;

const VERTEX_BODY = /* glsl */ `
#include <begin_vertex>
vPersonColor = part < 0.5 ? aShirt : part < 1.5 ? aPants : part < 2.5 ? aSkin : part < 3.5 ? aHair : vec3(0.025);
vStripe = part < 0.5 ? aMisc.y : 0.0;
vLocal = position;
{
  float up = max(0.0, position.y - uHip);
  float ph = aMisc.x * 6.2831;
  float f = 0.45 + fract(aMisc.x * 7.31) * 0.8;
  float e = aMisc.z;
  transformed.x += sin(uTime * f + ph) * 0.03 * e * up;
  transformed.z += sin(uTime * f * 0.71 + ph * 1.7) * 0.02 * e * up;
  // Cheering: occasional bounce when energy is high.
  transformed.y += max(0.0, sin(uTime * 2.3 + ph * 3.0)) * 0.035 * max(0.0, e - 1.0);
}
`;

const FRAGMENT_DECL = /* glsl */ `
varying vec3 vPersonColor;
varying float vStripe;
varying vec3 vLocal;
`;

const FRAGMENT_BODY = /* glsl */ `
#include <color_fragment>
diffuseColor.rgb *= vPersonColor;
if (vStripe > 0.5) {
  float a = atan(vLocal.z, vLocal.x);
  float s = step(0.5, fract(a * 18.0 / 6.2831853));
  diffuseColor.rgb *= mix(1.0, 0.035, s);
}
`;

function personMaterial(hip: number, time: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uHip = { value: hip };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_DECL}`).replace('#include <begin_vertex>', VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAGMENT_DECL}`).replace('#include <color_fragment>', FRAGMENT_BODY);
  };
  mat.customProgramCacheKey = () => `broadcast-person-${hip}`;
  return mat;
}

/** Linear-space RGB of a colour (three converts hex sRGB to its linear working space). */
function lin(c: THREE.ColorRepresentation, out: THREE.Color): THREE.Color {
  return out.set(c);
}

/** Everyone in the venue, by pose. Call `update(t)` every frame for the idle motion. */
export class People {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };

  /** People that walk (field crew): their instance matrices are rewritten by `place`. */
  private crewMesh: THREE.InstancedMesh | null = null;
  private readonly crewScale: THREE.Vector3[] = [];

  constructor(specs: { standing: PersonSpec[]; seated: PersonSpec[]; crew?: PersonSpec[] }, rand: () => number) {
    this.group.name = 'broadcast-people';
    for (const pose of ['standing', 'seated', 'crew'] as const) {
      const list = specs[pose] ?? [];
      if (!list.length) continue;
      const geo = pose === 'seated' ? seatedGeometry() : standingGeometry();
      const n = list.length;
      const shirt = new Float32Array(n * 3), pants = new Float32Array(n * 3), skin = new Float32Array(n * 3), hair = new Float32Array(n * 3), misc = new Float32Array(n * 3);
      const mesh = new THREE.InstancedMesh(geo, personMaterial(pose === 'seated' ? 0.1 : 0.95, this.time), n);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      const c = new THREE.Color();
      list.forEach((spec, i) => {
        const h = spec.height ?? 0.92 + rand() * 0.16;
        const wide = 0.92 + rand() * 0.2;
        m.compose(p.set(spec.x, spec.y, spec.z), q.setFromAxisAngle(up, spec.yaw), s.set(h * wide, h, h * wide));
        mesh.setMatrixAt(i, m);
        if (pose === 'crew') this.crewScale.push(s.clone());
        const put = (arr: Float32Array, col: THREE.ColorRepresentation) => { lin(col, c); arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; };
        put(shirt, spec.stripes ? 0xf4f4f4 : spec.shirt);
        put(pants, spec.pants ?? PANTS_COLOURS[Math.floor(rand() * PANTS_COLOURS.length)]);
        put(skin, spec.skin ?? SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)]);
        put(hair, spec.hair ?? HAIR_COLOURS[Math.floor(rand() * HAIR_COLOURS.length)]);
        misc[i * 3] = rand();
        misc[i * 3 + 1] = spec.stripes ? 1 : 0;
        misc[i * 3 + 2] = spec.energy ?? 1;
      });
      geo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(shirt, 3));
      geo.setAttribute('aPants', new THREE.InstancedBufferAttribute(pants, 3));
      geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skin, 3));
      geo.setAttribute('aHair', new THREE.InstancedBufferAttribute(hair, 3));
      geo.setAttribute('aMisc', new THREE.InstancedBufferAttribute(misc, 3));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = pose !== 'seated';
      if (pose === 'crew') {
        this.crewMesh = mesh;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
      }
      mesh.receiveShadow = true;
      // The sway moves vertices a few cm: keep the default bounding sphere from culling edge instances.
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += 1;
      mesh.name = `people-${pose}`;
      this.group.add(mesh);
    }
  }

  update(t: number): void {
    this.time.value = t;
  }

  private readonly m4 = new THREE.Matrix4();
  private readonly q4 = new THREE.Quaternion();
  private readonly p4 = new THREE.Vector3();

  /** Move crew member `i` (world position of the feet, facing yaw). Call `commitCrew` after a batch. */
  place(i: number, x: number, y: number, z: number, yaw: number): void {
    if (!this.crewMesh) return;
    this.m4.compose(this.p4.set(x, y, z), this.q4.setFromAxisAngle(UP, yaw), this.crewScale[i]);
    this.crewMesh.setMatrixAt(i, this.m4);
  }

  commitCrew(): void {
    if (this.crewMesh) this.crewMesh.instanceMatrix.needsUpdate = true;
  }
}

/** A random team shirt colour. */
export function teamShirt(rand: () => number): number {
  return TEAM_SHIRTS[Math.floor(rand() * TEAM_SHIRTS.length)];
}

/** Everyday clothes: black, charcoal, heather grey, navy, denim, white, olive, tan. */
export const NEUTRAL_SHIRTS = [0x151515, 0x1e1e20, 0x2b2c30, 0x3d3f44, 0x6b6e73, 0x8d9096, 0x1a2233, 0x26324a, 0x3b4a63, 0xdcdcd8, 0x4a4d3a, 0x8a7c66];

export function neutralShirt(rand: () => number): number {
  return NEUTRAL_SHIRTS[Math.floor(rand() * NEUTRAL_SHIRTS.length)];
}
