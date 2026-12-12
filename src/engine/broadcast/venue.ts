import * as THREE from 'three';
import type { Alliance, FieldFrame } from '../coords';
import { mergeStatic } from '../render/mergeStatic';
import { neutralShirt, People, teamShirt, type PersonSpec } from './people';
import type { BroadcastSettings, VenueKind } from './settings';
import * as T from './textures';

/**
 * The event venue around the field, built for broadcast realism: what the stream cameras actually see past the field.
 *  - gym: a high-school gym (district events) — maple floor with court lines, painted block walls, school banners,
 *    telescopic bleachers full of team shirts, house lights on.
 *  - expo: a convention hall (regionals) — concrete floor, black pipe-and-drape, aluminium grandstands, a dark high
 *    ceiling.
 *  - arena: Championship — a steep seating bowl packed with people, LED ribbon boards, coloured wash lights on the
 *    crowd, stage haze, the field under bright white truss lights.
 * Plus, in every venue: event truss lights over the field, the scoring table, a field monitor, team number signs above
 * the driver stations, drive teams, human players and field staff (referees in stripes, FTA, volunteers) standing
 * around the field — the people FIRST's cameras always catch in the foreground.
 * Coordinates are field metres (WPILib: blue wall at x = 0, scoring table side at y < 0). Sizes are estimates [EST].
 */

export interface VenueTeams {
  blue: number[];
  red: number[];
}

export interface VenueOptions {
  frame: FieldFrame;
  kind: VenueKind;
  seed: number;
  teams: VenueTeams;
  /** Driver eye (behind the alliance wall) per station, field coords. */
  driverEye: (a: Alliance, station: number) => { x: number; y: number; z: number };
  carpetColor: number;
}

export interface VenueLights {
  hemi: THREE.HemisphereLight;
  field: THREE.SpotLight[];
  house: THREE.Light[];
  /** Coloured stage washes on the crowd (arena). */
  wash: THREE.SpotLight[];
}

type V2 = { x: number; y: number };

export class Venue {
  readonly group = new THREE.Group();
  readonly lights: VenueLights;
  people!: People;
  /** Emissive light fixtures (for the environment map and bloom). */
  readonly fixtures: THREE.Mesh[] = [];
  private readonly rand: () => number;
  private readonly L: number;
  private readonly W: number;
  private readonly standing: PersonSpec[] = [];
  private readonly seated: PersonSpec[] = [];
  private readonly crewSpecs: PersonSpec[] = [];
  /**
   * Field crew who move during the match (referees walk the rail after the robots on their side and turn to watch
   * them; the head referee and FTA shift along the scoring-table side). Field coords.
   */
  private readonly crew: { home: V2; range: number; side: 1 | -1; pos: V2; yaw: number; vx: number }[] = [];
  private readonly mats = new Map<string, THREE.Material>();
  readonly trussHeight: number;

  constructor(private readonly o: VenueOptions) {
    this.group.name = 'broadcast-venue';
    this.L = o.frame.length;
    this.W = o.frame.width;
    let a = (o.seed * 2654435761) >>> 0 || 1;
    this.rand = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    this.trussHeight = o.kind === 'gym' ? 8.2 : o.kind === 'expo' ? 9 : 10.5;
    // The ground colour is the light the carpet and floor bounce back up: it is what lights the sides and undersides of
    // everything, and a lit venue has a lot of it.
    this.lights = { hemi: new THREE.HemisphereLight(0xffffff, o.kind === 'gym' ? 0xa09d9a : o.kind === 'expo' ? 0x77756f : 0x55545a, 1), field: [], house: [], wash: [] };
    this.group.add(this.lights.hemi);

    this.fieldSurrounds();
    if (o.kind === 'gym') this.gym();
    else if (o.kind === 'expo') this.expo();
    else this.arena();
    this.trussAndFieldLights();
    this.stationExtras();
    this.fieldCrew();
    this.scoringTable();

    const statics = new THREE.Group();
    for (const child of [...this.group.children]) if ((child as THREE.Mesh).isMesh) statics.add(child);
    mergeStatic(statics);
    this.group.add(statics);
    this.people = new People({ standing: this.standing, seated: this.seated, crew: this.crewSpecs }, this.rand);
    this.group.add(this.people.group);
  }

  update(t: number, robots: readonly { pose: { x: number; y: number } }[] = []): void {
    const dt = this.lastT < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    this.people.update(t);
    if (!this.crew.length) return;
    this.crew.forEach((c, i) => {
      // Watch the nearest robot on this half of the field (by y), stay within range of home along the rail.
      let best: { x: number; y: number } | null = null, bestD = Infinity;
      for (const r of robots) {
        const onSide = c.side < 0 ? r.pose.y < this.W * 0.6 : r.pose.y > this.W * 0.4;
        const d = Math.abs(r.pose.x - c.pos.x) + (onSide ? 0 : 6);
        if (d < bestD) { bestD = d; best = r.pose; }
      }
      const targetX = best ? Math.max(c.home.x - c.range, Math.min(c.home.x + c.range, best.x)) : c.home.x;
      const err = targetX - c.pos.x;
      const want = Math.abs(err) < 0.4 ? 0 : Math.sign(err) * Math.min(1.1, Math.abs(err) * 0.9);
      c.vx += (want - c.vx) * Math.min(1, dt * 2.5);
      c.pos.x += c.vx * dt;
      const lookX = best ? best.x - c.pos.x : 0, lookY = best ? best.y - c.pos.y : -c.side;
      const walking = Math.abs(c.vx) > 0.25;
      const fx = walking ? Math.sign(c.vx) : lookX, fy = walking ? 0 : lookY;
      const want_yaw = this.yawFacing(fx, fy);
      let d = want_yaw - c.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      c.yaw += d * Math.min(1, dt * 3);
      const w = this.P(c.pos.x, c.pos.y, 0);
      this.people.place(i, w.x, w.y, w.z, c.yaw);
    });
    this.people.commitCrew();
  }
  private lastT = -1;

  /** House lights / venue levels from the settings (called when they change). */
  applyLevels(s: BroadcastSettings): void {
    const k = this.o.kind;
    const house = s.houseLights;
    this.lights.hemi.intensity = (k === 'gym' ? 0.75 : k === 'expo' ? 0.32 : 0.16) * (0.35 + 0.65 * house) + 0.12;
    for (const l of this.lights.house) l.intensity = (l.userData.base as number) * house;
    for (const l of this.lights.wash) l.intensity = (l.userData.base as number) * (1.2 - house * 0.8);
  }

  // ───────────── helpers ─────────────

  private P(x: number, y: number, z = 0): THREE.Vector3 {
    return this.o.frame.toWorld(x, y, z);
  }

  /** Yaw (about world +y) that faces field direction (fx, fy). */
  private yawFacing(fx: number, fy: number): number {
    return Math.atan2(fx, -fy);
  }

  private mat(key: string, make: () => THREE.Material): THREE.Material {
    let m = this.mats.get(key);
    if (!m) this.mats.set(key, (m = make()));
    return m;
  }

  private std(color: THREE.ColorRepresentation, roughness = 0.8, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}): THREE.Material {
    return this.mat(`std-${new THREE.Color(color).getHexString()}-${roughness}-${metalness}-${extra.emissiveIntensity ?? ''}`, () => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }));
  }

  /** Axis-aligned (in field frame, optionally yawed) box: centre and size in field metres (size: along x, along y, height). */
  private box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, material: THREE.Material, yaw = 0, cast = false): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sz, sy), material);
    mesh.position.copy(this.P(cx, cy, cz));
    mesh.rotation.y = yaw;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** Vertical panel facing field direction (fx, fy) with a texture. */
  private panel(cx: number, cy: number, cz: number, w: number, h: number, facing: V2, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.copy(this.P(cx, cy, cz));
    mesh.rotation.y = this.yawFacing(facing.x, facing.y);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  private emissive(color: THREE.ColorRepresentation, intensity: number): THREE.Material {
    return this.std(0x222222, 0.6, 0, { emissive: new THREE.Color(color), emissiveIntensity: intensity });
  }

  private readonly sections = new Map<string, number>();
  /**
   * Teams sit together in matching shirts: each block of seats has a team colour most of its people wear; the rest
   * wear everyday clothes (mostly dark) or another team's shirt.
   */
  private crowdShirt(section: string): number {
    let team = this.sections.get(section);
    if (team === undefined) {
      team = this.rand() < 0.2 ? neutralShirt(this.rand) : teamShirt(this.rand);
      this.sections.set(section, team);
    }
    const u = this.rand();
    return u < 0.55 ? team : u < 0.88 ? neutralShirt(this.rand) : teamShirt(this.rand);
  }

  private person(x: number, y: number, z: number, facing: V2 | number, shirt: number, extra: Partial<PersonSpec> = {}, pose: 'standing' | 'seated' = 'standing'): void {
    const p = this.P(x, y, z);
    const yaw = typeof facing === 'number' ? facing : this.yawFacing(facing.x, facing.y);
    (pose === 'standing' ? this.standing : this.seated).push({ x: p.x, y: p.y, z: p.z, yaw, shirt, ...extra });
  }

  /**
   * A block of stands: `rows` tiers starting at `origin` (front edge, field coords) running `length` along `along` and
   * stepping away along `out`. Each tier rises `rise` and is `depth` deep; `fill` of the seats hold a person.
   */
  private stands(origin: V2, along: V2, out: V2, length: number, rows: number, rise: number, depth: number, base: number, fill: number, style: { riser: number; seat: number; seatKind: 'bench' | 'chair'; energy?: number }): void {
    const riserMat = this.std(style.riser, 0.85);
    const seatMat = this.std(style.seat, 0.55, style.seatKind === 'bench' ? 0 : 0);
    // Local +x of the boxes runs along `along`: field (ax, ay) is world (ax, 0, −ay).
    const yaw = Math.atan2(along.y, along.x);
    const pitch = 0.5;
    const facing = { x: -out.x, y: -out.y };
    for (let i = 0; i < rows; i++) {
      const top = base + rise * (i + 1);
      const c = { x: origin.x + along.x * length / 2 + out.x * depth * (i + 0.5), y: origin.y + along.y * length / 2 + out.y * depth * (i + 0.5) };
      // Riser block from the floor to this tier.
      const riser = new THREE.Mesh(new THREE.BoxGeometry(length, top, depth), riserMat);
      riser.position.copy(this.P(c.x, c.y, top / 2));
      riser.rotation.y = yaw;
      riser.receiveShadow = true;
      this.group.add(riser);
      // Seat line near the front of the tier.
      const sc = { x: c.x - out.x * depth * 0.12, y: c.y - out.y * depth * 0.12 };
      if (style.seatKind === 'bench') {
        const bench = new THREE.Mesh(new THREE.BoxGeometry(length, 0.05, 0.3), seatMat);
        bench.position.copy(this.P(sc.x, sc.y, top + 0.42));
        bench.rotation.y = yaw;
        this.group.add(bench);
      }
      const n = Math.floor(length / pitch);
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n;
        const px = origin.x + along.x * length * f + out.x * depth * (i + 0.5) - out.x * depth * 0.12;
        const py = origin.y + along.y * length * f + out.y * depth * (i + 0.5) - out.y * depth * 0.12;
        if (style.seatKind === 'chair' && this.rand() < 0.97) {
          const chair = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.42), seatMat);
          chair.position.copy(this.P(px + out.x * 0.05, py + out.y * 0.05, top + 0.21));
          chair.rotation.y = yaw;
          this.group.add(chair);
        }
        if (this.rand() < fill) {
          const jitter = (this.rand() - 0.5) * 0.12;
          this.person(px + along.x * jitter, py + along.y * jitter, top + 0.44, { x: facing.x + (this.rand() - 0.5) * 0.4, y: facing.y + (this.rand() - 0.5) * 0.4 }, this.crowdShirt(`${origin.x.toFixed(1)},${origin.y.toFixed(1)}:${Math.floor((f * length) / 4.5)}:${Math.floor(i / 4)}`), { energy: (style.energy ?? 1) * (0.5 + this.rand()) }, 'seated');
        }
      }
    }
  }

  // ───────────── shared surrounds ─────────────

  /** Field carpet apron past the guardrails and under the driver stations, and the driver-station floor. */
  private fieldSurrounds(): void {
    const { L, W } = this;
    const apron = this.std(this.o.carpetColor, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L + 5.2, W + 2.4), apron);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(this.P(L / 2, W / 2, -0.004));
    m.receiveShadow = true;
    this.group.add(m);
  }

  // ───────────── venues ─────────────

  private gym(): void {
    const { L, W } = this;
    const hallX = L + 22, hallY = W + 30;
    const accent = ['#7a1424', '#14306e', '#0c4a2a', '#5b1a6e'][Math.floor(this.rand() * 4)];
    const floorTex = T.gymFloor(hallX, hallY, accent, this.o.seed);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(hallX, hallY), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.32, metalness: 0 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.copy(this.P(L / 2, W / 2, -0.01));
    floor.receiveShadow = true;
    this.group.add(floor);

    // Walls: painted block with a coloured wainscot band, high windows, banners.
    const wallTex = T.blockWall('#d9d3c7', this.o.seed);
    const H = 10.5;
    const x0 = L / 2 - hallX / 2, x1 = L / 2 + hallX / 2, y0 = W / 2 - hallY / 2, y1 = W / 2 + hallY / 2;
    const walls: [number, number, number, V2][] = [
      [L / 2, y1, hallX, { x: 0, y: -1 }],
      [L / 2, y0, hallX, { x: 0, y: 1 }],
      [x0, W / 2, hallY, { x: 1, y: 0 }],
      [x1, W / 2, hallY, { x: -1, y: 0 }],
    ];
    for (const [cx, cy, len, facing] of walls) {
      const tex = wallTex.map.clone();
      tex.needsUpdate = true;
      tex.repeat.set(len / wallTex.scale[0], H / wallTex.scale[1]);
      this.panel(cx, cy, H / 2, len, H, facing, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }));
      this.panel(cx + facing.x * 0.02, cy + facing.y * 0.02, 0.75, len, 1.5, facing, this.std(accent, 0.7));
      // High windows (daylight) on the long walls.
      if (facing.x === 0) for (let k = -3; k <= 3; k++) this.panel(cx + k * 5, cy + facing.y * 0.03, 8.6, 3.2, 1.1, facing, this.emissive(0xdce8ff, 2.2));
    }
    // Banners on the far and end walls.
    const bannerColours = [accent, '#111111', '#c9a227', '#1f2937', '#7f1d1d'];
    const titles = [['STATE', 'CHAMPIONS'], ['LEAGUE', 'CHAMPIONS'], ['DISTRICT', 'FINALISTS'], ['CONFERENCE', 'CHAMPIONS'], ['REGIONAL', 'WINNERS']];
    for (let k = 0; k < 9; k++) {
      const t = titles[Math.floor(this.rand() * titles.length)];
      const tex = T.banner([...t, String(1998 + Math.floor(this.rand() * 27))], bannerColours[Math.floor(this.rand() * bannerColours.length)], '#f5f0e6', 256, 320);
      this.panel(L / 2 + (k - 4) * 3.4, y1 - 0.06, 6.6, 1.6, 2, { x: 0, y: -1 }, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide }));
    }
    // Scoreboard on an end wall.
    this.box(x1 - 0.2, W / 2, 6.2, 0.3, 4.2, 1.8, this.std(0x0b0b0b, 0.5));
    this.panel(x1 - 0.36, W / 2, 6.2, 3.8, 1.4, { x: -1, y: 0 }, new THREE.MeshStandardMaterial({ map: T.banner(['HOME 00  GUEST 00'], '#050505', '#ff3b1f', 512, 160), emissive: 0xffffff, emissiveIntensity: 0.6, emissiveMap: T.banner(['HOME 00  GUEST 00'], '#050505', '#ff3b1f', 512, 160) }));
    // Ceiling: joists and high-bay LED fixtures.
    const steel = this.std(0x6b7078, 0.6, 0.5);
    for (let x = x0 + 2; x < x1; x += 4) this.box(x, W / 2, H - 0.4, 0.25, hallY, 0.6, steel);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(hallX, hallY), this.std(0x8d8f93, 0.9));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.copy(this.P(L / 2, W / 2, H));
    this.group.add(ceil);
    for (let x = x0 + 4; x < x1 - 2; x += 6) for (let y = y0 + 4; y < y1 - 2; y += 6) {
      const f = this.box(x, y, H - 1.0, 0.6, 0.6, 0.12, this.emissive(0xfff7ea, 9));
      this.fixtures.push(f);
    }
    const ceilingLight = new THREE.DirectionalLight(0xffffff, 0);
    ceilingLight.position.copy(this.P(L / 2, W / 2, 30));
    ceilingLight.target.position.copy(this.P(L / 2 + 2, W / 2 + 1, 0));
    // A gym is lit by a whole ceiling of high bays: light that barely changes with height and casts faint, soft
    // shadows. A directional light carries most of it; the truss spots below only add a little shape.
    ceilingLight.userData.base = 2.2;
    this.group.add(ceilingLight, ceilingLight.target);
    this.lights.house.push(ceilingLight);

    // Telescopic bleachers both sides (wood/blue plastic), fairly full; end bleachers smaller.
    const style = { riser: 0x3b3f46, seat: this.rand() < 0.5 ? 0x2b4c8f : 0xb08550, seatKind: 'bench' as const };
    this.stands({ x: L / 2 - 14, y: W + 3.2 }, { x: 1, y: 0 }, { x: 0, y: 1 }, 28, 12, 0.27, 0.62, 0, 0.62, style);
    this.stands({ x: L / 2 + 14, y: -7.5 }, { x: -1, y: 0 }, { x: 0, y: -1 }, 28, 9, 0.27, 0.62, 0, 0.55, style);
    // Team pit-side spectators standing along the far wall gaps.
    for (let k = 0; k < 26; k++) this.person(L / 2 - 13 + this.rand() * 26, W + 2.2 + this.rand() * 0.6, 0, { x: (this.rand() - 0.5) * 0.4, y: -1 }, teamShirt(this.rand), { energy: 1.2 });
  }

  private expo(): void {
    const { L, W } = this;
    const c = T.concrete(this.o.seed);
    c.map.repeat.set(90 / c.scale[0], 70 / c.scale[1]);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 70), new THREE.MeshStandardMaterial({ map: c.map, roughness: 0.55 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.copy(this.P(L / 2, W / 2, -0.01));
    floor.receiveShadow = true;
    this.group.add(floor);
    // Pipe and drape enclosing the competition area.
    const drape = this.std(0x0c0c0e, 1);
    const dx0 = -9, dx1 = L + 9, dy0 = -10, dy1 = W + 13;
    this.box((dx0 + dx1) / 2, dy1, 2, dx1 - dx0, 0.08, 4, drape);
    this.box(dx0, W / 2, 2, 0.08, dy1 - dy0, 4, drape);
    this.box(dx1, W / 2, 2, 0.08, dy1 - dy0, 4, drape);
    // Event banners on the far drape.
    const cols = ['#0f2d6b', '#a1121f', '#111827', '#0b5563'];
    for (let k = 0; k < 5; k++) {
      const tex = T.banner([['ROBOTICS', 'COMPETITION'], ['GRACIOUS', 'PROFESSIONALISM'], ['REGIONAL', 'EVENT'], ['VOLUNTEERS', 'THANK YOU'], ['STEM', 'FOR ALL']][k], cols[k % cols.length], '#ffffff', 512, 256);
      this.panel(L / 2 + (k - 2) * 6.5, dy1 - 0.06, 3.1, 4.2, 2.1, { x: 0, y: -1 }, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    }
    // Aluminium grandstands on the far side, behind the drape line (raised so they show above it), and a near side.
    const style = { riser: 0x5d636b, seat: 0x9aa3ad, seatKind: 'bench' as const };
    this.stands({ x: L / 2 - 16, y: W + 3.5 }, { x: 1, y: 0 }, { x: 0, y: 1 }, 32, 14, 0.4, 0.7, 0, 0.75, style);
    this.stands({ x: L / 2 + 16, y: -8 }, { x: -1, y: 0 }, { x: 0, y: -1 }, 32, 10, 0.4, 0.7, 0, 0.6, style);
    // Dark high ceiling with sparse industrial fixtures.
    for (let x = -20; x < L + 20; x += 8) for (let y = -20; y < W + 25; y += 8) {
      const f = this.box(x, y, 15, 0.5, 0.5, 0.15, this.emissive(0xfff2dc, 6));
      this.fixtures.push(f);
    }
    const house = new THREE.DirectionalLight(0xfff1de, 0);
    house.position.copy(this.P(L / 2, W / 2 + 10, 40));
    house.target.position.copy(this.P(L / 2, W / 2, 0));
    house.userData.base = 0.45;
    this.group.add(house, house.target);
    this.lights.house.push(house);
  }

  private arena(): void {
    const { L, W } = this;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 100), this.std(0x101114, 0.7));
    floor.rotation.x = -Math.PI / 2;
    floor.position.copy(this.P(L / 2, W / 2, -0.01));
    floor.receiveShadow = true;
    this.group.add(floor);
    // Floor-level barrier and black drape around the floor.
    this.box(L / 2, W + 6, 0.55, L + 26, 0.1, 1.1, this.std(0x0a0a0a, 0.8));
    // Seating bowl: lower bowl both long sides and both ends, steep, nearly full.
    const chair = { riser: 0x1c1d22, seat: 0x23324f, seatKind: 'chair' as const, energy: 1.6 };
    this.stands({ x: L / 2 - 22, y: W + 7 }, { x: 1, y: 0 }, { x: 0, y: 1 }, 44, 22, 0.42, 0.8, 0.4, 0.92, chair);
    this.stands({ x: L / 2 + 22, y: -11 }, { x: -1, y: 0 }, { x: 0, y: -1 }, 44, 18, 0.42, 0.8, 0.4, 0.9, chair);
    this.stands({ x: -10, y: W / 2 + 12 }, { x: 0, y: -1 }, { x: -1, y: 0 }, 24, 18, 0.42, 0.8, 0.4, 0.9, chair);
    this.stands({ x: L + 10, y: W / 2 - 12 }, { x: 0, y: 1 }, { x: 1, y: 0 }, 24, 18, 0.42, 0.8, 0.4, 0.9, chair);
    // LED ribbon boards along the bowl fascia.
    const ribbon = T.ribbonBoard(this.o.seed);
    ribbon.repeat.set(4, 1);
    const ribbonMat = new THREE.MeshStandardMaterial({ map: ribbon, emissiveMap: ribbon, emissive: 0xffffff, emissiveIntensity: 2.2, roughness: 0.5 });
    this.panel(L / 2, W + 6.95, 0.75, 44, 0.7, { x: 0, y: -1 }, ribbonMat);
    this.panel(L / 2, W + 7 + 0.8 * 22 + 0.1, 0.42 * 22 + 1.6, 44, 1.0, { x: 0, y: -1 }, ribbonMat);
    // Upper concourse wall and darkness above.
    this.box(L / 2, W + 7 + 0.8 * 22 + 1.2, 0.42 * 22 + 4, 60, 0.4, 8, this.std(0x09090b, 1));
    // Big video boards at the ends.
    for (const x of [-12, L + 12]) {
      const vb = this.panel(x, W / 2, 13, 12, 6.5, { x: x < 0 ? 1 : -1, y: 0 }, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x2a3b66, emissiveIntensity: 1.6 }));
      vb.userData.keep = true;
    }
    // Coloured wash lights raking the crowd (blue / magenta / red), from the truss.
    const washCols = [0x2f5bff, 0xb026ff, 0xff2b4a, 0x2f5bff, 0xff2b4a, 0xb026ff];
    washCols.forEach((col, i) => {
      const s = new THREE.SpotLight(col, 0, 0, 0.42, 0.9, 1.6);
      const far = i % 2 === 0;
      s.position.copy(this.P(L / 2 + (i - 2.5) * 7, far ? W + 1 : -3, 14));
      s.target.position.copy(this.P(L / 2 + (i - 2.5) * 9, far ? W + 16 : -15, 4));
      s.userData.base = 900;
      this.group.add(s, s.target);
      this.lights.wash.push(s);
    });
    const house = new THREE.DirectionalLight(0xfff0dd, 0);
    house.position.copy(this.P(L / 2, W / 2, 50));
    house.target.position.copy(this.P(L / 2, W / 2, 0));
    house.userData.base = 0.35;
    this.group.add(house, house.target);
    this.lights.house.push(house);
  }

  // ───────────── event production ─────────────

  /** Box truss rectangle over the field with LED fixtures, and the spot lights that light the field. */
  private trussAndFieldLights(): void {
    const { L, W } = this;
    const h = this.trussHeight;
    const truss = this.std(0x2b2e33, 0.45, 0.8);
    const ty0 = -2.6, ty1 = W + 2.6, tx0 = -2.5, tx1 = L + 2.5;
    for (const y of [ty0, ty1]) this.box(L / 2, y, h, tx1 - tx0 + 0.4, 0.4, 0.4, truss);
    for (const x of [tx0, tx1]) this.box(x, W / 2, h, 0.4, ty1 - ty0, 0.4, truss);
    const lamp = this.emissive(0xffffff, 14);
    for (const y of [ty0, ty1]) for (let k = 0; k < 9; k++) {
      const x = tx0 + 1.2 + ((tx1 - tx0 - 2.4) * k) / 8;
      const housing = this.box(x, y + (y < 0 ? 0.35 : -0.35), h - 0.35, 0.32, 0.32, 0.4, this.std(0x111111, 0.5));
      housing.rotation.x = 0;
      this.fixtures.push(this.box(x, y + (y < 0 ? 0.35 : -0.35), h - 0.56, 0.26, 0.26, 0.02, lamp));
    }
    // Field key lights: four big soft spots from the long-side trusses (two cast shadows, crossing).
    const spots: [number, number, boolean][] = [[L * 0.27, ty0, true], [L * 0.73, ty1, true], [L * 0.73, ty0, false], [L * 0.27, ty1, false]];
    // Event truss lighting is the key light in a dark hall or arena; in a lit gym it is a minor part of the light.
    const key = this.o.kind === 'gym' ? 0.45 : this.o.kind === 'expo' ? 0.85 : 1;
    for (const [x, y, shadow] of spots) {
      const s = new THREE.SpotLight(0xffffff, 135 * key, 0, 1.05, 0.85, 2);
      s.position.copy(this.P(x, y, h - 0.6));
      s.target.position.copy(this.P(x + (x < L / 2 ? 1.2 : -1.2), W / 2 + (y < 0 ? 0.8 : -0.8), 0));
      if (shadow) {
        s.castShadow = true;
        s.shadow.mapSize.set(2048, 2048);
        s.shadow.bias = -0.0002;
        s.shadow.normalBias = 0.02;
        s.shadow.radius = 6;
        s.shadow.blurSamples = 12;
        s.shadow.camera.near = 2;
        s.shadow.camera.far = 30;
      }
      this.group.add(s, s.target);
      this.lights.field.push(s);
    }
    // End fills from over the driver stations.
    for (const x of [tx0, tx1]) {
      const s = new THREE.SpotLight(0xffffff, 60 * key, 0, 1.0, 0.9, 2);
      s.position.copy(this.P(x, W / 2, h - 0.6));
      s.target.position.copy(this.P(x < 0 ? L * 0.3 : L * 0.7, W / 2, 0));
      this.group.add(s, s.target);
      this.lights.field.push(s);
    }
  }

  /** Diamond-plate lower walls, team number signs, stack lights, drive teams and human players. */
  private stationExtras(): void {
    const { L, W } = this;
    const dp = T.diamondPlate();
    const plate = (len: number) => {
      const map = dp.map.clone(); map.needsUpdate = true; map.repeat.set(len / dp.scale[0], 0.9 / dp.scale[1]);
      const nm = dp.normalMap!.clone(); nm.needsUpdate = true; nm.repeat.copy(map.repeat);
      return new THREE.MeshStandardMaterial({ map, normalMap: nm, roughness: 0.38, metalness: 0.85 });
    };
    for (const a of ['blue', 'red'] as const) {
      const sgn = a === 'blue' ? -1 : 1;
      const wallX = a === 'blue' ? -0.07 : L + 0.07;
      this.box(wallX, W / 2, 0.45, 0.04, W - 2.6, 0.9, plate(W - 2.6));
      const colour = a === 'blue' ? '#2f7bff' : '#ff3030';
      const teams = this.o.teams[a];
      for (let s = 1; s <= 3; s++) {
        const eye = this.o.driverEye(a, s);
        const team = teams[s - 1] ?? 0;
        // Team sign on a short mast above the wall, facing the field.
        this.box(wallX + sgn * 0.05, eye.y, 2.32, 0.06, 0.76, 0.26, this.std(0x050505, 0.6));
        const sign = this.panel(wallX - sgn * 0.0, eye.y, 2.32, 0.72, 0.22, { x: -sgn, y: 0 }, new THREE.MeshStandardMaterial({ map: T.teamSign(team, colour), emissiveMap: T.teamSign(team, colour), emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.4 }));
        sign.userData.keep = true;
        // Drive team: driver, operator, coach (and a technician a step back), all in the team's shirt colour.
        const shirt = teamShirt(this.rand);
        const fx = -sgn;
        const base = wallX + sgn * 0.75;
        this.person(base, eye.y - 0.45, 0, { x: fx, y: 0.05 }, shirt, { energy: 1.4 });
        this.person(base, eye.y + 0.45, 0, { x: fx, y: -0.05 }, shirt, { energy: 1.4 });
        this.person(base + sgn * 0.55, eye.y, 0, { x: fx, y: 0 }, shirt, { energy: 1.8 });
      }
      // Stack light (FMS) on the alliance wall: alliance colour lit when ready.
      const stackX = wallX, stackY = W / 2 + (a === 'blue' ? 1.2 : -1.2);
      this.box(stackX, stackY, 2.15, 0.06, 0.06, 0.3, this.std(0x222222, 0.5));
      this.fixtures.push(this.box(stackX, stackY, 2.4, 0.09, 0.09, 0.12, this.emissive(a === 'blue' ? 0x2a6bff : 0xff2020, 6)));
      this.box(stackX, stackY, 2.52, 0.09, 0.09, 0.1, this.emissive(0xffb000, 0.4));
      // Human players at the corner stations.
      for (const y of [-0.45, W + 0.45]) this.person(a === 'blue' ? 0.35 : L - 0.35, y, 0, { x: a === 'blue' ? 0.6 : -0.6, y: y < 0 ? 1 : -1 }, teamShirt(this.rand), { energy: 1.6 });
    }
  }

  /** A crew member who walks the rail (see `update`). */
  private walker(x: number, y: number, range: number, shirt: number, extra: Partial<PersonSpec> = {}): void {
    const side = y < this.W / 2 ? -1 : 1;
    const yaw = this.yawFacing(0, -side);
    const p = this.P(x, y, 0);
    this.crewSpecs.push({ x: p.x, y: p.y, z: p.z, yaw, shirt, ...extra });
    this.crew.push({ home: { x, y }, range, side, pos: { x, y }, yaw, vx: 0 });
  }

  /** Referees (stripes), head referee, FTA, field reset volunteers around the field — often in the camera's foreground. */
  private fieldCrew(): void {
    const { L, W } = this;
    const r = this.rand;
    const ref = (x: number, y: number, _face: V2) => this.walker(x, y, 2.6, 0xffffff, { stripes: true, pants: 0x111111, energy: 0.7 });
    ref(L * 0.22 + (r() - 0.5), -0.75, { x: 0.2, y: 1 });
    ref(L * 0.78 + (r() - 0.5), -0.75, { x: -0.2, y: 1 });
    ref(L * 0.3 + (r() - 0.5), W + 0.8, { x: 0.1, y: -1 });
    ref(L * 0.7 + (r() - 0.5), W + 0.8, { x: -0.1, y: -1 });
    // Head referee (yellow) and FTA (navy) near the scoring-table side, field reset volunteers (bright shirts).
    this.walker(L / 2 + 0.9 + r(), -0.85, 1.2, 0xf2c200, { pants: 0x111111, energy: 0.8 });
    this.walker(L / 2 + 3.4 + r(), -0.95, 1.5, 0x16233f, { energy: 0.8 });
    this.person(L / 2 - 3.2 - r(), -1.05, 0, { x: 0, y: 1 }, 0x1e88e5, { energy: 0.9 });
    this.person(L / 2 - 5.6 - r(), W + 1.1, 0, { x: 0, y: -1 }, 0x1e88e5, { energy: 0.9 });
    this.person(L / 2 + 5.2 + r(), W + 1.3, 0, { x: 0.3, y: -1 }, 0xffd400, { energy: 0.9 });
  }

  /** Scoring table on the near side (camera side), with monitors, laptops and the field monitor at the rail. */
  private scoringTable(): void {
    const { L } = this;
    const skirt = this.std(0x0b0b0c, 0.95);
    this.box(L / 2, -2.75, 0.38, 6.2, 0.8, 0.76, skirt);
    for (let k = -2; k <= 2; k++) {
      this.box(L / 2 + k * 1.2, -2.6, 0.98, 0.56, 0.05, 0.36, this.std(0x111214, 0.4));
      this.box(L / 2 + k * 1.2, -2.58, 0.98, 0.52, 0.01, 0.32, this.emissive(0x6a8cff, 0.35));
      this.person(L / 2 + k * 1.2 + (this.rand() - 0.5) * 0.2, -3.45, 0.45, { x: 0, y: 1 }, k === 0 ? 0x16233f : teamShirt(this.rand), { energy: 0.5 }, 'seated');
    }
    // Field monitor on a pole at the rail, screen toward the field.
    const fx = L / 2 - 1.1 + (this.rand() - 0.5) * 0.6;
    this.box(fx, -0.55, 0.7, 0.05, 0.05, 1.4, this.std(0x1a1a1a, 0.5, 0.6));
    this.box(fx, -0.55, 1.5, 0.62, 0.06, 0.4, this.std(0x0e0e10, 0.45));
    this.box(fx, -0.52, 1.5, 0.58, 0.005, 0.36, this.emissive(0x9fc3ff, 0.8));
    // Rolling cart with a laptop, a second monitor.
    this.box(L / 2 + 1.6, -0.75, 0.45, 0.8, 0.5, 0.9, this.std(0x2a2a2d, 0.6, 0.4));
    this.box(L / 2 + 1.6, -0.75, 1.05, 0.6, 0.08, 0.38, this.std(0x0e0e10, 0.45));
  }
}
