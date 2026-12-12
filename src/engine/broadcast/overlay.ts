import * as THREE from 'three';
import type { Region } from './cameras';

/**
 * Stream graphics in the layout of FIRST's 2025 audience display, measured off 1920×1080 stream frames: header bar
 * (season box | match name | game box), alliance panels with team numbers and avatars, blue score | white timer | red
 * score, per-alliance piece counters in the top corners, the event name lower third, and the composite's dividers.
 * Logos are replaced by plain lettering (no FIRST artwork is reproduced). Everything is drawn on one canvas at the
 * output resolution and composited before the codec, so the graphics pick up the same compression as real streams.
 */

export interface AllianceOverlay {
  score: number;
  teams: number[];
  /** Corner counters, e.g. CORAL and ALGAE scored. */
  counters: { kind: 'coral' | 'algae' | 'fuel'; value: string }[];
}

export interface OverlayData {
  matchName: string;
  eventName: string;
  /** Period clock, e.g. "1:35". */
  time: string;
  blue: AllianceOverlay;
  red: AllianceOverlay;
  seasonBrand: string;
  gameName: string;
  /** Playoff matches show "ALLIANCE n" instead of three team cells. */
  allianceNames?: { blue: string; red: string };
  /** Composite dividers (main / end cameras). */
  regions: Region[];
}

const FONT = '"Segoe UI", "Helvetica Neue", Roboto, Arial, sans-serif';
const BLUE_SCORE = '#1f6fd6', RED_SCORE = '#e3262d';
const BLUE_PANEL = ['#1c4f9f', '#1a468e', '#1c4f9f'], RED_PANEL = ['#c4232a', '#ad1d24', '#c4232a'];
const BLUE_DEEP = '#173a72', RED_DEEP = '#8c151b';

export class OverlayPainter {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private last = '';
  private readonly avatars = new Map<number, HTMLCanvasElement>();

  constructor(readonly width: number, readonly height: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.premultiplyAlpha = true;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.flipY = true;
  }

  /** Redraw if anything changed; returns true when the texture was updated. */
  paint(d: OverlayData, visible: boolean): boolean {
    const key = visible ? JSON.stringify(d) : 'hidden';
    if (key === this.last) return false;
    this.last = key;
    const g = this.g;
    const k = this.width / 1920;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.width, this.height);
    if (!visible) {
      this.texture.needsUpdate = true;
      return true;
    }
    g.setTransform(k, 0, 0, this.height / 1080, 0, 0);
    this.dividers(d.regions);
    this.scoreBar(d);
    this.counters(d);
    this.lowerThird(d.eventName);
    this.texture.needsUpdate = true;
    return true;
  }

  private text(s: string, x: number, y: number, size: number, color: string, weight = 600, align: CanvasTextAlign = 'center', maxW?: number): void {
    const g = this.g;
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, x, y + size * 0.04, maxW);
  }

  private dividers(regions: Region[]): void {
    if (regions.length < 2) return;
    const g = this.g;
    const sy = 1080 / this.height, sx = 1920 / this.width;
    const top = regions[0];
    const y = (top.y + top.h) * sy;
    const grad = g.createLinearGradient(0, 0, 1920, 0);
    grad.addColorStop(0, '#1f4fff');
    grad.addColorStop(0.5, '#a03cf0');
    grad.addColorStop(1, '#ff2433');
    g.save();
    g.shadowColor = 'rgba(160,60,240,0.8)';
    g.shadowBlur = 10;
    g.fillStyle = grad;
    g.fillRect(0, y - 3, 1920, 6);
    const mid = (regions[1].x + regions[1].w) * sx;
    const vgrad = g.createLinearGradient(0, y, 0, 1080);
    vgrad.addColorStop(0, '#a03cf0');
    vgrad.addColorStop(1, 'rgba(160,60,240,0.55)');
    g.fillStyle = vgrad;
    g.fillRect(mid - 2, y, 4, 1080 - y);
    g.restore();
  }

  private scoreBar(d: OverlayData): void {
    const g = this.g;
    // Header row.
    g.fillStyle = '#ffffff';
    g.fillRect(449, 14, 180, 46);
    g.fillRect(1289, 14, 180, 46);
    g.fillStyle = '#1b1b1d';
    g.fillRect(629, 14, 660, 46);
    this.text(d.matchName, 959, 38, 21, '#ffffff', 500);
    this.brandBox(d.seasonBrand, 539, 37, true);
    this.brandBox(d.gameName, 1379, 37, false);
    // Main row.
    const y0 = 60, h = 106;
    if (d.allianceNames) {
      g.fillStyle = BLUE_DEEP;
      g.fillRect(451, y0, 329, h);
      g.fillStyle = RED_DEEP;
      g.fillRect(1139, y0, 330, h);
      this.text(d.allianceNames.blue, 615, y0 + 38, 44, '#ffffff', 700);
      this.text(d.allianceNames.red, 1304, y0 + 38, 44, '#ffffff', 700);
      this.teamRow(d.blue.teams, 451, 329, y0 + 84, 'blue');
      this.teamRow(d.red.teams, 1139, 330, y0 + 84, 'red');
    } else {
      const cellW = [112, 104, 113];
      let x = 451;
      for (let i = 0; i < 3; i++) {
        g.fillStyle = BLUE_PANEL[i];
        g.fillRect(x, y0 + 2, cellW[i], 64);
        this.teamCell(d.blue.teams[i], x, cellW[i], y0 + 34);
        x += cellW[i];
      }
      x = 1139;
      for (let i = 0; i < 3; i++) {
        g.fillStyle = RED_PANEL[i];
        g.fillRect(x, y0 + 2, cellW[2 - i], 64);
        this.teamCell(d.red.teams[i], x, cellW[2 - i], y0 + 34);
        x += cellW[2 - i];
      }
    }
    const rowH = d.allianceNames ? h : 66;
    g.fillStyle = BLUE_SCORE;
    g.fillRect(780, y0 + (d.allianceNames ? 0 : 2), 120, rowH - (d.allianceNames ? 0 : 2));
    g.fillStyle = RED_SCORE;
    g.fillRect(1020, y0 + (d.allianceNames ? 0 : 2), 120, rowH - (d.allianceNames ? 0 : 2));
    g.fillStyle = '#ffffff';
    g.fillRect(900, y0 + (d.allianceNames ? 0 : 2), 120, d.allianceNames ? 70 : 64);
    const scoreY = y0 + (d.allianceNames ? 36 : 35);
    const scoreSize = d.allianceNames ? 54 : 50;
    this.text(String(d.blue.score), 840, scoreY, scoreSize, '#ffffff', 700, 'center', 114);
    this.text(String(d.red.score), 1080, scoreY, scoreSize, '#ffffff', 700, 'center', 114);
    this.text(d.time, 960, y0 + 35, 44, '#111111', 600);
  }

  private brandBox(label: string, cx: number, cy: number, season: boolean): void {
    const g = this.g;
    if (season) {
      const parts = label.split(' ');
      const small = parts.length > 1 ? parts[0] : '';
      const big = parts.length > 1 ? parts.slice(1).join(' ') : label;
      g.save();
      g.font = `italic 800 13px ${FONT}`;
      const sw = small ? g.measureText(small).width + 6 : 0;
      g.font = `italic 900 31px "Arial Black", ${FONT}`;
      const bw = g.measureText(big).width;
      const x0 = cx - (sw + bw) / 2;
      g.fillStyle = '#0d0d0d';
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      if (small) {
        g.font = `italic 800 13px ${FONT}`;
        g.fillText(small, x0, cy + 4);
      }
      g.font = `italic 900 31px "Arial Black", ${FONT}`;
      g.fillText(big, x0 + sw, cy + 1, 150);
      g.restore();
    } else {
      this.text(label, cx, cy, 27, '#0d0d0d', 900, 'center', 162);
    }
  }

  private teamCell(team: number | undefined, x: number, w: number, cy: number): void {
    if (!team) return;
    const g = this.g;
    const av = this.avatar(team);
    g.imageSmoothingEnabled = false;
    g.drawImage(av, x + 12, cy - 13, 26, 26);
    g.imageSmoothingEnabled = true;
    this.text(String(team), x + 42 + (w - 42) / 2, cy, 22, '#ffffff', 500, 'center', w - 46);
  }

  private teamRow(teams: number[], x: number, w: number, cy: number, _a: 'blue' | 'red'): void {
    const step = w / 3;
    teams.slice(0, 3).forEach((t, i) => {
      const g = this.g;
      g.imageSmoothingEnabled = false;
      g.drawImage(this.avatar(t), x + step * i + 12, cy - 11, 22, 22);
      g.imageSmoothingEnabled = true;
      this.text(String(t), x + step * i + 40 + (step - 46) / 2, cy, 22, '#ffffff', 500, 'center', step - 44);
    });
  }

  /** Deterministic 40×40-style pixel avatar (mirrored pattern in two team colours), like FIRST's team avatars. */
  private avatar(team: number): HTMLCanvasElement {
    let c = this.avatars.get(team);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 10;
    const g = c.getContext('2d')!;
    let a = (team * 2654435761) >>> 0;
    const r = () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return (a >>> 0) / 4294967296; };
    const hue = Math.floor(r() * 360), hue2 = (hue + 120 + Math.floor(r() * 120)) % 360;
    const cols = [`hsl(${hue},75%,${45 + r() * 20}%)`, `hsl(${hue2},70%,${40 + r() * 30}%)`, r() < 0.5 ? '#111' : '#f4f4f4'];
    for (let y = 0; y < 10; y++) for (let x = 0; x < 5; x++) {
      const v = r();
      if (v < 0.3) continue;
      g.fillStyle = cols[v < 0.62 ? 0 : v < 0.86 ? 1 : 2];
      g.fillRect(x, y, 1, 1);
      g.fillRect(9 - x, y, 1, 1);
    }
    this.avatars.set(team, c);
    return c;
  }

  private counters(d: OverlayData): void {
    const g = this.g;
    const draw = (x: number, kind: string, value: string, alliance: 'blue' | 'red', iconLeft: boolean) => {
      const y = 72, h = 44;
      const ix = iconLeft ? x : x + 90, nx = iconLeft ? x + 45 : x;
      g.fillStyle = '#ffffff';
      g.fillRect(ix, y, 45, h);
      g.fillStyle = alliance === 'blue' ? BLUE_SCORE : RED_SCORE;
      g.fillRect(nx, y, 90, h);
      this.icon(kind, ix + 22.5, y + h / 2, alliance);
      this.text(value, nx + 45, y + h / 2, 30, '#ffffff', 600);
    };
    d.blue.counters.forEach((c, i) => draw(15 + i * 150, c.kind, c.value, 'blue', true));
    d.red.counters.forEach((c, i) => draw(1905 - 135 - i * 150, c.kind, c.value, 'red', false));
  }

  private icon(kind: string, cx: number, cy: number, alliance: 'blue' | 'red'): void {
    const g = this.g;
    const col = alliance === 'blue' ? '#2a78e4' : '#e03a3a';
    g.save();
    g.translate(cx, cy);
    if (kind === 'coral') {
      g.strokeStyle = col;
      g.lineCap = 'round';
      g.lineWidth = 3;
      const branch = (x0: number, y0: number, x1: number, y1: number) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
      branch(0, 15, 0, -2);
      branch(0, 6, -9, -6); branch(-9, -6, -11, -15); branch(-9, -6, -4, -14);
      branch(0, 4, 9, -5); branch(9, -5, 12, -14); branch(9, -5, 4, -13);
      branch(0, -2, 0, -15);
    } else if (kind === 'algae') {
      g.fillStyle = col;
      g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.6;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(Math.cos(i * 1.3) * 6, Math.sin(i * 2.1) * 6, 4, 0, Math.PI * 1.4); g.stroke(); }
    } else {
      g.fillStyle = col;
      for (const [x, y] of [[0, -6], [-7, 5], [7, 5]]) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }

  private lowerThird(eventName: string): void {
    const g = this.g;
    g.fillStyle = 'rgba(28,28,30,0.94)';
    g.fillRect(623, 1013, 674, 50);
    this.text(eventName, 960, 1038, 28, '#ffffff', 500, 'center', 650);
  }
}

/** FRC clock display: m:ss, never negative. */
export function formatBroadcastClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds - 1e-6));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
