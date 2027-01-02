/** The battlefield at eye level, made from the artwork of the place the hero stands in. */
import type { Air } from './sky';

export type Terrain = 'field' | 'cave' | 'deep' | 'room';
export interface Place { key: string; floor: HTMLCanvasElement; tree: HTMLCanvasElement | null; grass: HTMLCanvasElement | null; wall: HTMLCanvasElement | null; terrain: Terrain; water: boolean; shore: boolean; lawn: number; surf: HTMLCanvasElement | null }

const W = 960, H = 640, HORIZON = 142, FOCAL = 690, EYE = 70, FAR = 760, PIVOT = 230, OVERSCAN = 60;
const GROUND = 512, ROOM_DEPTH = 470, BACK_WALL = HORIZON + Math.round((FOCAL * EYE) / ROOM_DEPTH);
type Colour = [number, number, number];
type Pair = [Colour, Colour];
// Skies for day, sunset and night, top then horizon. The scene's light is multiplied over these afterwards.
const DAY: Pair = [[90, 166, 230], [214, 236, 246]], DUSK: Pair = [[104, 122, 232], [255, 232, 176]], NIGHT: Pair = [[38, 42, 84], [128, 146, 190]], GREY: Pair = [[132, 146, 162], [196, 206, 212]];
const mix = (a: Colour, b: Colour, t: number): Colour => [0, 1, 2].map((i) => Math.round((a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * t)) as Colour;
const css = (c: Colour, alpha = 1) => `rgba(${c.join(',')},${alpha})`;
const canvas = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height });
/** Repeatable scatter, so the same place always looks the same. */
const scatter = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

interface Plant { x: number; z: number; size: number; phase: number }

export class Arena {
  private key = '';
  private ground = canvas(GROUND, GROUND);
  private average: Colour = [120, 180, 120];
  private plants: Plant[] = [];
  private trees: Plant[] = [];
  private snowy: { tree: HTMLCanvasElement | null; grass: HTMLCanvasElement | null } = { tree: null, grass: null };
  private plaster: Colour | null = null;
  private high: Colour = DAY[0];
  private low: Colour = DAY[1];

  paint(g: CanvasRenderingContext2D, place: Place, air: Air, pan: number, zoom: number, now: number): void {
    if (this.key !== place.key) this.prepare(place);
    const outside = place.terrain === 'field', snow = outside && !place.water ? air.snow : 0;
    if (outside) this.mixSky(air);
    g.save();
    g.translate(W / 2, 300);
    g.scale(2 - zoom, 2 - zoom);
    g.translate(-W / 2, -300);
    if (place.terrain === 'field') {
      this.sky(g, pan, now, 1 - air.lamp * 0.7);
      if (place.shore || place.water) this.sea(g, now, place.water);
      if (!place.water) this.hills(g, pan, place.shore ? 0.45 : 1, snow);
    } else if (place.terrain === 'room') this.walls(g, place, pan);
    else this.rocks(g, pan, place.terrain === 'deep');
    this.floor(g, place, pan, now);
    if (place.terrain === 'room') this.skirting(g);
    if (outside) this.weathered(g, place, air, now);
    g.imageSmoothingEnabled = false;
    if (place.tree) for (const t of this.trees) {
      const s = FOCAL / t.z, size = t.size * s, x = this.across(t.x, t.z, pan), y = HORIZON + EYE * s;
      if (x < -size - OVERSCAN || x > W + size + OVERSCAN) continue;
      g.fillStyle = `rgba(11, 18, 48, ${0.08 + air.shadow * 0.45})`;
      g.beginPath();
      g.ellipse(x, y - size * 0.04, size * 0.46, size * 0.09, 0, 0, Math.PI * 2);
      g.fill();
      const tall = (size * place.tree.height) / place.tree.width;
      g.drawImage(place.tree, x - size / 2, y - tall, size, tall);
      if (snow > 0.03 && this.snowy.tree) { g.globalAlpha = snow; g.drawImage(this.snowy.tree, x - size / 2, y - tall, size, tall); g.globalAlpha = 1; }
    }
    if (place.terrain === 'deep') this.depths(g, now);
    const far = place.terrain === 'field' ? this.low : this.gloom(place.terrain === 'deep'), haze = g.createLinearGradient(0, HORIZON - 70, 0, HORIZON + 120);
    haze.addColorStop(0, css(far, 0));
    haze.addColorStop(0.45, css(far, place.terrain === 'field' ? 0.34 : 0.5));
    haze.addColorStop(1, css(far, 0));
    g.fillStyle = haze;
    if (place.terrain !== 'room') g.fillRect(-OVERSCAN, HORIZON - 70, W + OVERSCAN * 2, 190);
    if (outside && air.fog > 0.02) {
      const thick = g.createLinearGradient(0, HORIZON - 130, 0, 470);
      thick.addColorStop(0, css(this.low, 0.35 * air.fog));
      thick.addColorStop(0.32, css(this.low, 0.88 * air.fog));
      thick.addColorStop(1, css(this.low, 0));
      g.fillStyle = thick;
      g.fillRect(-OVERSCAN, HORIZON - 130, W + OVERSCAN * 2, 460);
    }
    this.clearing(g, 712, 284, 205, 30, place.water);
    this.clearing(g, 284, 462, 300, 52, place.water);
    if (place.grass) for (const p of this.plants) {
      const s = FOCAL / p.z, size = p.size * s, x = this.across(p.x, p.z, pan), y = HORIZON + EYE * s, half = place.grass.height / 2, sway = Math.sin(now / 900 + p.phase) * size * (0.035 + air.rain * 0.05 + air.snow * 0.02);
      g.drawImage(place.grass, 0, half, 16, half, x - size / 2, y - size / 2, size, size / 2);
      g.drawImage(place.grass, 0, 0, 16, half, x - size / 2 + sway, y - size, size, size / 2 + 0.6);
      if (snow > 0.03 && this.snowy.grass) { g.globalAlpha = snow; g.drawImage(this.snowy.grass, 0, 0, 16, half, x - size / 2 + sway, y - size, size, size / 2 + 0.6); g.globalAlpha = 1; }
    }
    g.restore();
  }

  /** Stars and the moon shine through the night tint, so they are added after it. */
  shine(g: CanvasRenderingContext2D, air: Air, now: number): void {
    const night = Math.max(0, air.lamp - 0.25) * 1.33 * air.calm;
    if (night < 0.03) return;
    const random = scatter(19);
    for (let i = 0; i < 60; i++) {
      const x = random() * W, y = random() * 74, size = random() < 0.2 ? 4 : 2;
      g.fillStyle = `rgba(240, 246, 255, ${night * (0.45 + 0.4 * Math.sin(now / 800 + i * 2.3))})`;
      g.fillRect(Math.round(x), Math.round(y), size, size);
    }
    const halo = g.createRadialGradient(560, 44, 12, 560, 44, 90);
    halo.addColorStop(0, `rgba(226, 236, 255, ${0.35 * night})`);
    halo.addColorStop(1, 'rgba(226, 236, 255, 0)');
    g.fillStyle = halo;
    g.fillRect(470, 0, 180, 134);
    g.fillStyle = `rgba(250, 248, 226, ${night})`;
    g.beginPath(); g.arc(560, 44, 20, 0, Math.PI * 2); g.fill();
    g.fillStyle = `rgba(214, 212, 196, ${night})`;
    for (const [x, y, r] of [[553, 38, 5], [567, 49, 4], [556, 53, 3]] as const) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  }

  private mixSky(air: Air): void {
    const warm = Math.max(0, Math.min(1, (air.tint[0] - air.tint[2] - 25) / 80)) * (1 - air.lamp * 0.5), night = air.lamp;
    [this.high, this.low] = [0, 1].map((i) => mix(mix(mix(DAY[i] as Colour, DUSK[i] as Colour, warm), NIGHT[i] as Colour, night), mix(GREY[i] as Colour, NIGHT[i] as Colour, night * 0.8), 1 - air.calm)) as Pair;
  }

  /** What the weather leaves on the ground: settled snow, or a wet sheen with ripples where drops land. */
  private weathered(g: CanvasRenderingContext2D, place: Place, air: Air, now: number): void {
    const from = HORIZON + 50;
    if (air.snow > 0.02 && !place.water) {
      g.fillStyle = `rgba(240, 246, 255, ${0.66 * air.snow})`;
      g.fillRect(-OVERSCAN, from, W + OVERSCAN * 2, H - from + OVERSCAN);
    }
    if (air.rain < 0.02) return;
    g.fillStyle = `rgba(16, 34, 66, ${0.24 * air.rain})`;
    g.fillRect(-OVERSCAN, from, W + OVERSCAN * 2, H - from + OVERSCAN);
    g.lineWidth = 2;
    for (let i = 0; i < 46; i++) {
      const life = now / 620 + i * 0.37, t = life % 1, random = scatter((Math.floor(life) * 131 + i * 977) >>> 0);
      random();
      const x = random() * W, y = 214 + random() * 236, near = (y - HORIZON) / 330;
      g.strokeStyle = `rgba(226, 240, 255, ${0.6 * (1 - t) * air.rain})`;
      g.beginPath(); g.ellipse(x, y, (4 + 22 * t) * near, (1.5 + 6 * t) * near, 0, 0, Math.PI * 2); g.stroke();
    }
  }

  /** White that lies thickest on top of a plant and thins out towards its base. */
  private dusted(from: HTMLCanvasElement | null): HTMLCanvasElement | null {
    if (!from) return null;
    const to = canvas(from.width, from.height), g = to.getContext('2d');
    if (!g) return null;
    g.drawImage(from, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    const white = g.createLinearGradient(0, 0, 0, to.height);
    white.addColorStop(0, 'rgba(246, 250, 255, 0.95)');
    white.addColorStop(0.45, 'rgba(236, 244, 255, 0.6)');
    white.addColorStop(1, 'rgba(226, 238, 255, 0.12)');
    g.fillStyle = white;
    g.fillRect(0, 0, to.width, to.height);
    return to;
  }

  /** Far things slide less than near ones as the camera drifts, pivoting between the two fighters. */
  private across(x: number, z: number, pan: number): number {
    return W / 2 + (x * FOCAL) / z + pan * 4 * (1 - PIVOT / z);
  }

  private sky(g: CanvasRenderingContext2D, pan: number, now: number, clouds: number): void {
    const fill = g.createLinearGradient(0, -OVERSCAN, 0, HORIZON);
    fill.addColorStop(0, css(this.high));
    fill.addColorStop(1, css(this.low));
    g.fillStyle = fill;
    g.fillRect(-OVERSCAN, -OVERSCAN, W + OVERSCAN * 2, HORIZON + OVERSCAN + 4);
    const random = scatter(11);
    for (let i = 0; i < 6; i++) {
      const wide = 90 + random() * 120, span = W + 500, x = ((random() * span + now * 0.006 + pan * 4) % span) - 250, y = 6 + random() * 74;
      for (const [dx, dy, w, h] of [[0, 0, 1, 0.16], [-0.18, -0.09, 0.5, 0.2], [0.16, -0.13, 0.42, 0.24]] as const) {
        g.fillStyle = css(mix(this.low, [255, 255, 255], 0.6), 0.62 * clouds);
        g.beginPath();
        g.ellipse(x + dx * wide, y + dy * wide, (w * wide) / 2, (h * wide) / 2, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  private hills(g: CanvasRenderingContext2D, pan: number, tall: number, snow: number): void {
    for (const [height, fade, wave, slide] of [[62, 0.62, 0.0061, 2.6], [34, 0.4, 0.0104, 3]] as const) {
      g.fillStyle = css(mix(mix(mix(this.average, [40, 90, 90], 0.35), [236, 244, 252], snow * 0.75), this.low, fade));
      g.beginPath();
      g.moveTo(-OVERSCAN, HORIZON + 12);
      for (let x = -OVERSCAN; x <= W + OVERSCAN; x += 8) {
        const at = (x - pan * slide) * wave;
        g.lineTo(x, HORIZON - height * tall * (0.45 + 0.3 * Math.sin(at + height) + 0.25 * Math.sin(at * 2.3 + 1)));
      }
      g.lineTo(W + OVERSCAN, HORIZON + 12);
      g.fill();
    }
  }

  private sea(g: CanvasRenderingContext2D, now: number, open: boolean): void {
    g.fillStyle = open ? css(mix(this.average, this.low, 0.3)) : '#4f93cf';
    g.fillRect(-OVERSCAN, HORIZON - 14, W + OVERSCAN * 2, 82);
    g.fillStyle = 'rgba(255, 255, 255, 0.45)';
    const random = scatter(5);
    for (let i = 0; i < 40; i++) {
      const x = random() * W, y = HORIZON - 11 + random() * 40, wide = 14 + random() * 34;
      g.globalAlpha = 0.35 + 0.35 * Math.sin(now / 700 + i * 1.7);
      g.fillRect(Math.round(x), Math.round(y), wide, 2);
    }
    g.globalAlpha = 1;
  }

  private gloom(deep: boolean): Colour {
    return deep ? [28, 92, 150] : mix(this.average, [22, 18, 34], 0.72);
  }

  /** Cave walls and seabed ridges: layers of broken rock, darker the further back they stand. */
  private rocks(g: CanvasRenderingContext2D, pan: number, deep: boolean): void {
    g.fillStyle = css(mix(this.gloom(deep), deep ? [90, 180, 220] : [8, 6, 14], deep ? 0.25 : 0.55));
    g.fillRect(-OVERSCAN, -OVERSCAN, W + OVERSCAN * 2, HORIZON + OVERSCAN + 90);
    const lit = deep ? mix(this.average, [40, 110, 160], 0.6) : this.average;
    for (const [n, base, height, step, shade, slide] of [[0, 164, 150, 74, 0.74, 2], [1, 186, 100, 96, 0.52, 2.6], [2, 204, 56, 120, 0.34, 3.2]] as const) {
      const random = scatter(31 + n * 17), front = mix(lit, deep ? [20, 60, 110] : [16, 12, 26], shade), side = mix(front, [0, 0, 10], 0.28);
      for (let x = -OVERSCAN - 120; x < W + OVERSCAN + 120; x += step * 0.62) {
        const wide = step * (0.8 + random() * 0.7), tall = height * (0.55 + random() * 0.6), left = x + pan * slide, peak = left + wide * (0.3 + random() * 0.3), top = base - tall;
        g.fillStyle = css(front);
        g.beginPath(); g.moveTo(left, base + 40); g.lineTo(left + wide * 0.08, top + tall * 0.35); g.lineTo(peak, top); g.lineTo(left + wide * 0.86, top + tall * 0.28); g.lineTo(left + wide, base + 40); g.fill();
        g.fillStyle = css(side);
        g.beginPath(); g.moveTo(peak, top); g.lineTo(left + wide * 0.86, top + tall * 0.28); g.lineTo(left + wide, base + 40); g.lineTo(peak + wide * 0.12, base + 40); g.lineTo(peak - wide * 0.04, top + tall * 0.5); g.fill();
      }
      if (deep) continue;
      for (let x = -OVERSCAN; x < W + OVERSCAN; x += step * 0.8) {
        const wide = step * (0.24 + random() * 0.3), left = x + random() * step * 0.5 + pan * slide, drop = (24 + random() * 60) * (0.6 + n * 0.25);
        g.fillStyle = css(front);
        g.beginPath(); g.moveTo(left, -OVERSCAN); g.lineTo(left + wide, -OVERSCAN); g.lineTo(left + wide * 0.55, drop); g.fill();
      }
    }
  }

  private depths(g: CanvasRenderingContext2D, now: number): void {
    g.save();
    g.globalCompositeOperation = 'screen';
    for (let i = 0; i < 6; i++) {
      const x = 80 + i * 170 + Math.sin(now / 2600 + i) * 26, ray = g.createLinearGradient(0, -OVERSCAN, 0, 420);
      ray.addColorStop(0, `rgba(150, 220, 255, ${0.2 + 0.08 * Math.sin(now / 1500 + i * 2)})`);
      ray.addColorStop(1, 'rgba(150, 220, 255, 0)');
      g.fillStyle = ray;
      g.beginPath(); g.moveTo(x, -OVERSCAN); g.lineTo(x + 50, -OVERSCAN); g.lineTo(x - 30, 420); g.lineTo(x - 130, 420); g.fill();
    }
    g.restore();
    const random = scatter(3);
    g.strokeStyle = 'rgba(214, 242, 255, 0.55)';
    g.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const y = 440 - ((random() * 480 + now * (0.02 + random() * 0.03)) % 480), x = random() * W + Math.sin(now / 600 + i) * 6;
      g.beginPath(); g.arc(x, y, 3 + random() * 5, 0, Math.PI * 2); g.stroke();
    }
  }

  private walls(g: CanvasRenderingContext2D, place: Place, pan: number): void {
    const base = BACK_WALL + 1, art = place.wall, slide = pan * 4 * (1 - PIVOT / ROOM_DEPTH), plain = this.plaster ?? mix(this.average, [70, 66, 84], 0.55);
    g.fillStyle = css(plain);
    g.fillRect(-OVERSCAN, -OVERSCAN, W + OVERSCAN * 2, base + OVERSCAN);
    if (!art) return;
    const size = 4.2, tall = art.height * size, wide = art.width * size;
    g.imageSmoothingEnabled = false;
    for (let x = W / 2 - wide / 2 + slide - Math.ceil(W / wide) * wide; x < W + OVERSCAN; x += wide) {
      g.drawImage(art, x, base - tall, wide + 0.5, tall);
    }
    const shade = g.createLinearGradient(0, -OVERSCAN, 0, base);
    shade.addColorStop(0, 'rgba(14, 12, 30, 0.55)');
    shade.addColorStop(1, 'rgba(14, 12, 30, 0.06)');
    g.fillStyle = shade;
    g.fillRect(-OVERSCAN, -OVERSCAN, W + OVERSCAN * 2, base + OVERSCAN);
  }

  private skirting(g: CanvasRenderingContext2D): void {
    const shade = g.createLinearGradient(0, BACK_WALL, 0, BACK_WALL + 26);
    shade.addColorStop(0, 'rgba(14, 12, 30, 0.42)');
    shade.addColorStop(1, 'rgba(14, 12, 30, 0)');
    g.fillStyle = shade;
    g.fillRect(-OVERSCAN, BACK_WALL, W + OVERSCAN * 2, 26);
  }

  private floor(g: CanvasRenderingContext2D, place: Place, pan: number, now: number): void {
    const from = place.terrain === 'room' ? BACK_WALL : HORIZON + (place.terrain === 'field' ? 0 : 50);
    g.fillStyle = css(mix(this.average, place.terrain === 'field' ? this.low : this.gloom(place.terrain === 'deep'), 0.35));
    if (!(place.shore && place.terrain === 'field')) g.fillRect(-OVERSCAN, from, W + OVERSCAN * 2, H - from + OVERSCAN);
    g.imageSmoothingEnabled = true;
    const start = Math.max(from, HORIZON + Math.ceil((FOCAL * EYE) / FAR));
    for (let y = start; y < H + OVERSCAN; y++) {
      const z = (FOCAL * EYE) / (y + 0.5 - HORIZON), s = FOCAL / z, wide = GROUND * s;
      const wave = place.water ? Math.sin(z / 9 + now / 700) * 3 * s : 0, row = Math.floor(z + (place.water ? now / 90 : 0)) % GROUND;
      let x = this.across(-GROUND / 2, z, pan) + wave;
      while (x > -OVERSCAN) x -= wide;
      for (; x < W + OVERSCAN; x += wide) g.drawImage(this.ground, 0, row, GROUND, 1, x, y, wide + 0.5, 1.4);
    }
  }

  private clearing(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, water: boolean): void {
    if (water) {
      g.strokeStyle = 'rgba(235, 248, 255, 0.5)';
      g.lineWidth = 3;
      for (const grow of [0.62, 0.84]) { g.beginPath(); g.ellipse(x, y, rx * grow, ry * grow, 0, 0, Math.PI * 2); g.stroke(); }
      return;
    }
    const light = mix(this.average, [255, 250, 214], 0.42), edge = mix(this.average, [28, 52, 40], 0.4);
    for (const [grow, colour, alpha] of [[1, edge, 0.4], [0.96, light, 0.55], [0.8, light, 0.45]] as const) {
      g.fillStyle = css(colour, alpha);
      g.beginPath();
      g.ellipse(x, y, rx * grow, ry * grow, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** Rooms leave black above a low stretch of wall. Paint it in the wall's own colour, and return that colour. */
  private fillGaps(wall: HTMLCanvasElement | null): Colour | null {
    const g = wall?.getContext('2d');
    if (!wall || !g) return null;
    const { width: w, height: h } = wall, image = g.getImageData(0, 0, w, h), px = new Uint32Array(image.data.buffer), count = new Map<number, number>();
    const empty = (c: number) => !(c >>> 24) || !(c & 0xe0e0e0);
    for (let i = 0; i < w * Math.min(12, h); i++) { const c = px[i] ?? 0; if (!empty(c)) count.set(c, (count.get(c) ?? 0) + 1); }
    const main = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (main === undefined) return null;
    for (let x = 0; x < w; x++) for (let y = 0; y < h && empty(px[y * w + x] ?? 0); y++) px[y * w + x] = main;
    g.putImageData(image, 0, 0);
    return [main & 255, (main >> 8) & 255, (main >> 16) & 255];
  }

  private prepare(place: Place): void {
    this.key = place.key;
    const g = this.ground.getContext('2d'), sample = place.floor.getContext('2d')?.getImageData(0, 0, 16, 16).data;
    if (!g || !sample) return;
    const sum: Colour = [0, 0, 0];
    for (let i = 0; i < sample.length; i += 4) for (let k = 0; k < 3; k++) sum[k] = (sum[k] ?? 0) + (sample[i + k] ?? 0) / 256;
    this.average = sum.map(Math.round) as Colour;
    for (let y = 0; y < GROUND; y += 16) for (let x = 0; x < GROUND; x += 16) g.drawImage(place.floor, x, y);
    const random = scatter(7);
    // Broad light and dark patches hide the repeating square.
    for (let i = 0; i < (place.terrain === 'room' ? 0 : 70); i++) {
      const x = random() * GROUND, y = random() * GROUND, r = 18 + random() * 46, dark = i % 2 === 0;
      for (const ox of [-GROUND, 0, GROUND]) for (const oy of [-GROUND, 0, GROUND]) {
        const patch = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        patch.addColorStop(0, dark ? css(mix(this.average, [10, 30, 50], 0.7), 0.2) : 'rgba(255, 250, 190, 0.15)');
        patch.addColorStop(1, dark ? css(mix(this.average, [10, 30, 50], 0.7), 0) : 'rgba(255, 250, 190, 0)');
        g.fillStyle = patch;
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    this.plaster = this.fillGaps(place.wall);
    this.snowy = { tree: this.dusted(place.tree), grass: this.dusted(place.grass) };
    this.trees = [];
    for (const [z, gap, size] of [[720, 54, 92], [600, 66, 96], [500, 84, 98]] as const) {
      for (let x = -620; x < 620; x += gap) {
        // The nearest row only frames the sides, leaving the middle open.
        if (z === 500 && Math.abs(x) < 210) continue;
        this.trees.push({ x: x + (random() - 0.5) * gap * 0.5, z: z + (random() - 0.5) * 40, size: size * (0.88 + random() * 0.24), phase: 0 });
      }
    }
    this.plants = [];
    for (let i = 0; i < 150; i++) {
      const z = 165 + random() * 400, x = (random() - 0.5) * 1.6 * z, s = FOCAL / z, sx = W / 2 + x * s, sy = HORIZON + EYE * s;
      const near = (cx: number, cy: number, rx: number, ry: number) => ((sx - cx) / rx) ** 2 + ((sy - cy) / ry) ** 2 < 1;
      if (near(712, 288, 235, 44) || near(284, 470, 330, 78)) continue;
      this.plants.push({ x, z, size: 16 + (z - 165) * 0.035, phase: random() * 6.3 });
    }
    this.trees.sort((a, b) => b.z - a.z);
    this.plants.sort((a, b) => b.z - a.z);
  }
}
