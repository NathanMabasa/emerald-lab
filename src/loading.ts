import { Font } from './font';
import { type Hour, type Setting, hourly, logo, setting, signal } from './scenery';

/** Covers the game while something loads. On the way online, the scenery of Emerald's ending rushes by under the game's title, over a bar for the real steps. */
const EDGE = 64, SOIL = 80, FRAME_MS = 1000 / 60, LEAVE_MS = 450, STALLED_MS = 30_000, TALL = 176, WIDE = 240, SCROLL = 34;
const GLOW: Record<Hour, string> = { sea: '255, 226, 170', forest: '255, 248, 214', sunset: '255, 150, 84', city: '120, 150, 255' };
const LEAVES = 26, LEAF: Record<Hour, string[]> = { sea: ['#ffffff', '#d9f3ff'], forest: ['#e8f27a', '#8fd14f', '#f6fbd0'], sunset: ['#ffd27a', '#ff9d5c'], city: ['#fff3b0', '#bfe0ff'] };
const RAYS = 5, ARRIVE_MS = 700, TITLE_WORD = 'ONLINE', EDGING = 3, WAVE_MS = 260;
export interface Trip { clock(): string }

export class Loading {
  private readonly far: HTMLCanvasElement;
  private readonly near: HTMLCanvasElement;
  private readonly bars: HTMLCanvasElement;
  private readonly font = new Font();
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private rom: Uint8Array | null = null;
  private trip: Trip | null = null;
  private hour: Hour | '' = '';
  private place: Setting | null = null;
  private title: HTMLCanvasElement | null = null;
  private sign: HTMLCanvasElement | null = null;
  private waves: HTMLCanvasElement[] = [];
  private began = 0;
  private leaving = 0;
  private frame = 0;
  private watch = 0;

  constructor(private readonly root: HTMLElement, private readonly stalled: () => void) {
    const find = <T extends HTMLElement>(name: string) => root.querySelector(name) as T;
    this.far = find('.far');
    this.near = find('.near');
    this.bars = find('.signal');
  }

  get up(): boolean { return !this.root.hidden && !this.leaving; }

  /** Only Emerald carries this scenery. Anything else gets the plain cover. */
  show(rom: Uint8Array | null, trip: Trip): void {
    this.rom = rom;
    this.trip = trip;
    this.hour = '';
    this.root.dataset.scene = String(rom !== null);
  }

  step(text: string, done: number): void {
    if (this.leaving) { clearTimeout(this.leaving); this.leaving = 0; }
    clearTimeout(this.watch);
    this.watch = window.setTimeout(this.stalled, STALLED_MS);
    delete this.root.dataset.leaving;
    const hidden = this.root.hidden, bar = this.root.querySelector('[role=progressbar]') as HTMLElement;
    this.root.hidden = false;
    (this.root.querySelector('.step') as HTMLElement).textContent = text;
    bar.setAttribute('aria-valuenow', String(Math.round(done * 100)));
    bar.style.setProperty('--done', String(done));
    if (!hidden) return;
    this.began = performance.now();
    this.frame = requestAnimationFrame((now) => this.draw(now));
  }

  /** Fades away over the running game. */
  leave(): void {
    if (!this.up) return;
    this.root.dataset.leaving = 'true';
    this.leaving = window.setTimeout(() => this.gone(), LEAVE_MS);
  }

  /** Goes at once, so a message about what went wrong is not covered. */
  gone(): void {
    clearTimeout(this.leaving);
    clearTimeout(this.watch);
    cancelAnimationFrame(this.frame);
    this.leaving = 0;
    this.root.hidden = true;
    delete this.root.dataset.leaving;
  }

  private dress(rom: Uint8Array, trip: Trip): void {
    if (this.hour) return;
    this.hour = hourly(Number(trip.clock().slice(0, 2)));
    this.place = setting(rom, this.hour);
    this.title = logo(rom);
    this.waves = signal(rom);
  }

  private draw(now: number): void {
    if (this.root.hidden) return;
    this.frame = requestAnimationFrame((next) => this.draw(next));
    const box = this.root.getBoundingClientRect(), scale = Math.max(1, Math.floor(Math.min(box.height / TALL, box.width / WIDE))), w = Math.ceil(box.width / scale), h = Math.ceil(box.height / scale), { rom, trip } = this;
    if (!w || !h || !rom || !trip) return;
    const [back, near] = [this.far, this.near].map((c) => { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); if (g) g.imageSmoothingEnabled = false; return g; });
    this.dress(rom, trip);
    const { place, title, hour } = this;
    if (!back || !near || !place || !title || !hour) return;
    const ticks = this.still.matches ? 0 : (now * 1.6) / FRAME_MS, ground = Math.round(h * 0.76), top = ground - EDGE - SCROLL;
    const across = (g: CanvasRenderingContext2D, image: HTMLCanvasElement, speed: number, y: number, tall: number) => { for (let x = Math.floor((ticks * speed) % 256) - 256; x < w; x += 256) g.drawImage(image, 0, 0, 256, tall, x, y, 256, tall); };
    for (let x = 0; x < w; x += 256) back.drawImage(place.back.image, 0, 0, 256, 1, x, 0, 256, Math.max(0, top));
    across(back, place.back.image, place.back.speed, top, SCROLL + SOIL);
    for (const d of place.drifts) for (const start of d.every) for (let x = Math.floor((start + ticks * d.speed) % 256) - 256; x < w; x += 256) back.drawImage(d.image, x, top + d.y);
    this.shine(back, hour, w, h, top, ticks);
    across(back, place.middle.image, place.middle.speed, top, SCROLL + SOIL);

    near.clearRect(0, 0, w, h);
    across(near, place.grass.image, place.grass.speed, top, SCROLL + SOIL);
    for (let x = 0; x < w; x += 256) near.drawImage(place.grass.image, 0, SCROLL + SOIL - 1, 256, 1, x, ground + SOIL - EDGE, 256, Math.max(0, h - ground));
    const shade = near.createLinearGradient(0, ground, 0, h);
    shade.addColorStop(0, 'rgba(8, 20, 30, 0)');
    shade.addColorStop(1, 'rgba(8, 20, 30, 0.6)');
    near.fillStyle = shade;
    near.fillRect(0, ground, w, h - ground);
    this.blow(near, hour, w, h, ticks);
    this.name(near, rom, title, w, now);
    const wave = this.waves[this.still.matches ? this.waves.length - 1 : Math.floor(now / WAVE_MS) % this.waves.length];
    const bars = this.bars.getContext('2d');
    bars?.clearRect(0, 0, 16, 16);
    if (wave) bars?.drawImage(wave, 0, 0);
  }

  /** Slow beams of light from beyond the hills. */
  private shine(g: CanvasRenderingContext2D, hour: Hour, w: number, h: number, top: number, ticks: number): void {
    const x = w * 0.72, y = top + 12, sun = g.createRadialGradient(x, y, 4, x, y, w * 0.55), tone = GLOW[hour];
    sun.addColorStop(0, `rgba(${tone}, 0.8)`);
    sun.addColorStop(1, `rgba(${tone}, 0)`);
    g.fillStyle = sun;
    g.fillRect(0, 0, w, h);
    for (let n = 0; n < RAYS; n++) {
      const turn = Math.PI * (1.08 + n * 0.21) + Math.sin(ticks / 900 + n * 2) * 0.09, spread = 0.045 + 0.02 * Math.sin(ticks / 500 + n), far = w, beam = g.createRadialGradient(x, y, 8, x, y, w * 0.6);
      beam.addColorStop(0, `rgba(${tone}, 0.34)`);
      beam.addColorStop(1, `rgba(${tone}, 0)`);
      g.fillStyle = beam;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(turn - spread) * far, y + Math.sin(turn - spread) * far);
      g.lineTo(x + Math.cos(turn + spread) * far, y + Math.sin(turn + spread) * far);
      g.fill();
    }
  }

  private blow(g: CanvasRenderingContext2D, hour: Hour, w: number, h: number, ticks: number): void {
    const tones = LEAF[hour];
    for (let n = 0; n < LEAVES; n++) {
      const own = (n * 0.618) % 1, pace = 1.4 + own * 2.4, x = ((n * 97 + ticks * pace) % (w + 20)) - 10, y = (own * h * 0.9 + Math.sin(ticks / (34 + n) + n) * 9 + ticks * 0.12 * (0.5 + own)) % h, flat = Math.sin(ticks / 9 + n * 1.7) > 0;
      g.fillStyle = tones[n % tones.length] ?? '#fff';
      g.globalAlpha = 0.55 + own * 0.45;
      g.fillRect(Math.round(x), Math.round(y), flat ? 3 : 1, flat ? 1 : 2);
    }
    g.globalAlpha = 1;
  }

  /** The game's title drops in, and the word for where we are going follows in the game's own lettering. */
  private name(g: CanvasRenderingContext2D, rom: Uint8Array, title: HTMLCanvasElement, w: number, now: number): void {
    const since = this.still.matches ? Infinity : now - this.began, ease = (from: number) => 1 - (1 - Math.max(0, Math.min(1, (since - from) / ARRIVE_MS))) ** 3, float = this.still.matches ? 0 : Math.sin(now / 900) * 1.5, y = Math.round(18 + float - (1 - ease(0)) * 100), size = 2, wide = this.font.width(rom, 0, TITLE_WORD) * size, shown = ease(350);
    g.drawImage(title, Math.round((w - title.width) / 2), y);
    if (!shown) return;
    const sign = this.sign ??= this.letter(rom, wide, size);
    g.globalAlpha = shown;
    g.drawImage(sign, Math.round((w - sign.width) / 2), y + title.height + 2 + Math.round((1 - shown) * 10));
    g.globalAlpha = 1;
  }

  /** Lettered like the title above it: bright, with a heavy dark edge. */
  private letter(rom: Uint8Array, wide: number, size: number): HTMLCanvasElement {
    const make = () => Object.assign(document.createElement('canvas'), { width: wide + EDGING * 2, height: 16 * size + EDGING * 2 }), out = make(), face = make(), g = out.getContext('2d'), f = face.getContext('2d');
    if (!g || !f) return out;
    for (let y = -EDGING; y <= EDGING; y++) for (let x = -EDGING; x <= EDGING; x++) if (Math.abs(x) + Math.abs(y) <= EDGING + 1) this.font.write(g, rom, 0, TITLE_WORD, EDGING + x, EDGING + y, size, '#10241c', 'transparent');
    this.font.write(f, rom, 0, TITLE_WORD, EDGING, EDGING, size, '#fff', 'transparent');
    const shine = f.createLinearGradient(0, EDGING + 4, 0, 16 * size);
    shine.addColorStop(0, '#f4fff0');
    shine.addColorStop(0.5, '#7df0a0');
    shine.addColorStop(1, '#1fae62');
    f.globalCompositeOperation = 'source-atop';
    f.fillStyle = shine;
    f.fillRect(0, 0, face.width, face.height);
    g.drawImage(face, 0, 0);
    return out;
  }
}
