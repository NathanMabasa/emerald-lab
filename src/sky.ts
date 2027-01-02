/** Time of day and weather for the depth view. Every change eases in, so nothing pops. */
export type Weather = 'clear' | 'rain' | 'fog' | 'snow' | 'ash' | 'sand' | 'sun' | 'cloud';
/** The light plus how hard each kind of weather is falling, from 0 to 1. */
export interface Air extends Light { calm: number; rain: number; fog: number; snow: number; ash: number; sand: number; flash: number }
export interface Light { tint: [number, number, number]; dark: number; shadow: number; sx: number; sy: number; lamp: number }

// Hour, tint multiplied over the map, vignette strength, shadow strength, shadow offset in map pixels, lantern strength.
const HOURS: [number, Light][] = [
  [0, { tint: [92, 104, 176], dark: 0.5, shadow: 0.16, sx: 2, sy: 3, lamp: 1 }],
  [5, { tint: [104, 112, 180], dark: 0.45, shadow: 0.16, sx: 2, sy: 3, lamp: 1 }],
  [7, { tint: [255, 214, 196], dark: 0.22, shadow: 0.3, sx: -8, sy: 5, lamp: 0.1 }],
  [10, { tint: [255, 252, 244], dark: 0.14, shadow: 0.36, sx: -4, sy: 4, lamp: 0 }],
  [15, { tint: [255, 250, 236], dark: 0.14, shadow: 0.36, sx: 4, sy: 4, lamp: 0 }],
  [18, { tint: [255, 190, 140], dark: 0.26, shadow: 0.34, sx: 9, sy: 5, lamp: 0.2 }],
  [20, { tint: [128, 118, 184], dark: 0.45, shadow: 0.18, sx: 3, sy: 3, lamp: 0.9 }],
  [24, { tint: [92, 104, 176], dark: 0.5, shadow: 0.16, sx: 2, sy: 3, lamp: 1 }],
];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function blend(a: Light, b: Light, t: number): Light {
  return {
    tint: [0, 1, 2].map((i) => mix(a.tint[i] ?? 0, b.tint[i] ?? 0, t)) as Light['tint'],
    dark: mix(a.dark, b.dark, t), shadow: mix(a.shadow, b.shadow, t), sx: mix(a.sx, b.sx, t), sy: mix(a.sy, b.sy, t), lamp: mix(a.lamp, b.lamp, t),
  };
}
function lightAt(hour: number): Light {
  const next = Math.max(1, HOURS.findIndex(([h]) => h > hour)), [h0, a] = HOURS[next - 1] as [number, Light], [h1, b] = HOURS[next] as [number, Light];
  return blend(a, b, (hour - h0) / (h1 - h0));
}
const INDOORS: Light = { tint: [255, 246, 230], dark: 0.12, shadow: 0, sx: 0, sy: 0, lamp: 0 };
const SPELL = 4 * 60_000;
const FORECAST: Weather[] = ['clear', 'clear', 'cloud', 'clear', 'rain', 'clear', 'clear', 'fog'];
/** The weather the story has given a place, by the game's own numbers. It always comes before ours, so a legendary storm or drought is felt everywhere it should be. */
const STORY: Partial<Record<number, Weather>> = { 3: 'rain', 4: 'snow', 5: 'rain', 6: 'fog', 7: 'ash', 8: 'sand', 9: 'fog', 11: 'cloud', 12: 'sun', 13: 'rain', 15: 'rain' };
const HARD = new Set([5, 13, 15]), KINDS = ['rain', 'fog', 'snow', 'ash', 'sand', 'cloud', 'sun'] as const;
/** Two soft strokes together, then several dark seconds. Kept slow, since quick flashing can make people ill. */
export function lightning(now: number): number {
  const turn = Math.floor(now / 7000), at = (now % 7000) - 900 - (turn * 1377) % 3600;
  const stroke = (from: number, long: number) => (at < from || at > from + long ? 0 : 1 - (at - from) / long);
  return Math.max(stroke(0, 220) * 0.6, stroke(480, 620));
}
const DROUGHT: Light = { tint: [255, 238, 206], dark: 0.1, shadow: 0.42, sx: 3, sy: 4, lamp: 0 };

export class Sky {
  hour: number | 'auto' = 'auto';
  /** Hours ahead of UTC everyone's clock follows while playing together. Null uses this device's own time. */
  shared: number | null = null;
  weather: Weather | 'auto' = 'auto';
  private light: Light = INDOORS;
  private current: Weather = 'clear';
  private readonly amount: Record<Exclude<Weather, 'clear'>, number> = { rain: 0, fog: 0, snow: 0, ash: 0, sand: 0, cloud: 0, sun: 0 };
  private last = 0;
  private readonly drops = Array.from({ length: 170 }, () => ({ x: Math.random(), y: Math.random(), z: 0.5 + Math.random() * 0.5 }));

  /** The hour people live by: South Africa's while playing together, this device's own otherwise. */
  private time(): number {
    const now = new Date();
    return this.shared !== null ? (now.getUTCHours() + now.getUTCMinutes() / 60 + this.shared + 24) % 24 : this.hour === 'auto' ? now.getHours() + now.getMinutes() / 60 : this.hour;
  }

  get clock(): string { const t = this.time() + 1e-6; return `${String(Math.floor(t)).padStart(2, '0')}:${String(Math.floor((t % 1) * 60)).padStart(2, '0')}`; }

  /** The weather, for a small picture of it. */
  get sign(): string { const t = this.time(); return this.current === 'clear' ? t < 6 || t >= 19 ? 'moon' : 'sun' : this.current; }

  private outdoors: boolean | null = null;
  /** `story` is the number of the weather the game itself has set here, or 0 to 2 for a fine day. */
  update(now: number, outdoors: boolean, story = 0): Air {
    // Nobody sees the sky change through a door, so outside the weather is already what it is.
    const dt = Math.min(0.1, (now - this.last) / 1000), ease = outdoors === this.outdoors ? 1 - Math.exp(-dt * 2.2) : 1;
    this.last = now;
    this.outdoors = outdoors;
    const told = STORY[story], own = this.weather === 'auto' || this.shared !== null ? FORECAST[Math.floor(Date.now() / SPELL) % FORECAST.length] as Weather : this.weather;
    this.current = !outdoors ? 'clear' : told ?? own;
    const target = !outdoors ? INDOORS : this.current === 'sun' ? DROUGHT : lightAt(this.time());
    this.light = blend(this.light, target, ease);
    for (const k of KINDS) this.amount[k] += ((k === this.current ? (k === 'rain' && HARD.has(story) ? 1.6 : 1) : 0) - this.amount[k]) * ease;
    const { rain, fog, snow, ash, sand, cloud } = this.amount, overcast = Math.min(1, Math.max(rain, fog, snow * 0.6, ash * 0.7, sand * 0.55, cloud * 0.6));
    return { ...this.light, tint: this.light.tint.map((v, i) => v * mix(1, i === 2 ? 0.88 - sand * 0.2 : 0.76 + sand * 0.14, overcast)) as Light['tint'], shadow: this.light.shadow * (1 - overcast * 0.75), calm: 1 - overcast, rain, fog, snow, ash, sand, flash: outdoors && HARD.has(story) ? lightning(now) * rain : 0 };
  }

  /** scrollX and scrollY keep the weather attached to the world while the hero walks. */
  draw(g: CanvasRenderingContext2D, now: number, scrollX: number, scrollY: number): void {
    const { width: w, height: h } = g.canvas, { rain, fog, snow } = this.amount, t = now / 1000;
    const wrap = (v: number, size: number) => ((v % size) + size) % size;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (rain > 0.02) {
      g.strokeStyle = `rgba(196, 216, 255, ${0.42 * rain})`;
      g.lineWidth = 2;
      g.beginPath();
      for (const d of this.drops) {
        const x = wrap(d.x * w - t * 190 * d.z - scrollX, w + 40) - 20, y = wrap(d.y * h + t * 1150 * d.z - scrollY, h + 60) - 30;
        g.moveTo(x, y);
        g.lineTo(x - 5 * d.z, y + 30 * d.z);
      }
      g.stroke();
    }
    if (snow > 0.02) {
      g.fillStyle = `rgba(255, 255, 255, ${0.85 * snow})`;
      for (const d of this.drops) {
        const x = wrap(d.x * w + Math.sin(t * 0.9 + d.y * 20) * 22 - scrollX, w + 20) - 10, y = wrap(d.y * h + t * 90 * d.z - scrollY, h + 20) - 10, s = Math.round(3 + d.z * 4);
        g.fillRect(Math.round(x), Math.round(y), s, s);
      }
    }
    if (fog > 0.02) {
      g.fillStyle = `rgba(214, 224, 232, ${0.26 * fog})`;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 7; i++) {
        const x = wrap(i * 260 + t * (14 + i * 3) - scrollX, w + 700) - 350, y = h * (0.1 + ((i * 0.37) % 0.85)) , r = 240 + i * 22;
        const puff = g.createRadialGradient(x, y, 0, x, y, r);
        puff.addColorStop(0, `rgba(236, 242, 246, ${0.3 * fog})`);
        puff.addColorStop(1, 'rgba(236, 242, 246, 0)');
        g.fillStyle = puff;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    g.restore();
  }
}
