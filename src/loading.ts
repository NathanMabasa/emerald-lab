import type { Black, Swimmer } from './black';
import { type Hour, type Setting, bar, hourly, logo, metres, setting } from './scenery';

/** Covers the game while something loads: Pokemon running through the scenery of Emerald's ending, over a bar for the real steps. */
const EDGE = 64, SOIL = 80, FRAME_MS = 1000 / 60, ROOM = 64, LEAVE_MS = 450, STALLED_MS = 30_000, TALL = 176, WIDE = 240, SCROLL = 34, CELLS = 14, STEP_MS = 120;
/** Runners with a full set of moving pictures, by their number: some of Hoenn's, and a few old friends. */
const RUNNERS = [25, 38, 59, 78, 136, 197, 254, 255, 257, 258, 261, 262, 263, 264, 300, 309, 310, 359];
const GAP = 26, PACE = 0.55, CHARGE = 5, SETTLE_MS = 700, LONGEST_TICK = 6;
/** Heights are drawn a little closer together than life, or the smallest would be a few dots beside the largest. */
const TALLEST = 58, METRES = 1.9, EVEN = 0.7;
interface Runner { beats: HTMLCanvasElement[]; x: number; phase: number }

export class Loading {
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly black: Black;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private rom: Uint8Array | null = null;
  private hour: Hour | '' = '';
  private place: Setting | null = null;
  private meter: ReturnType<typeof bar> | null = null;
  private runners: Runner[] = [];
  private title: HTMLCanvasElement | null = null;
  private waiting: number[] = [];
  private done = 0;
  private along = 0;
  private last = 0;
  private began = 0;
  private leaving = 0;
  private frame = 0;
  private watch = 0;

  private readonly stalled: () => void;

  constructor(root: HTMLElement, black: Black, stalled: () => void) {
    this.stalled = stalled;
    this.root = root;
    this.black = black;
    this.canvas = root.querySelector('canvas') as HTMLCanvasElement;
  }

  get up(): boolean { return !this.root.hidden && !this.leaving; }

  /** Only Emerald carries this scenery. Anything else gets the plain cover. */
  show(rom: Uint8Array | null): void {
    this.rom = rom;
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
    this.done = done;
    if (hidden) { this.along = 0; this.runners = []; this.began = this.last = performance.now(); }
    if (hidden) this.frame = requestAnimationFrame((now) => this.draw(now));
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

  private dress(rom: Uint8Array): void {
    if (this.hour) return;
    this.hour = hourly(new Date().getHours());
    this.place = setting(rom, this.hour);
    this.title = logo(rom);
    this.meter = bar(rom, CELLS);
  }

  /** Moves the pack along. Whoever runs off the left makes room for someone new on the right. */
  private run(rom: Uint8Array, w: number, ticks: number, since: number): void {
    if (this.still.matches) {
      for (let x = GAP; x < w && !this.runners.some((r) => r.x + GAP * 4 > w);) { const next = this.next(rom, x); if (!next) break; this.runners.push(next); x += (next.beats[0]?.width ?? 0) + GAP; }
      return;
    }
    // They charge in, then settle into a steady run.
    const pace = PACE + CHARGE * Math.exp(-since / SETTLE_MS);
    for (const r of this.runners) r.x -= pace * ticks;
    this.runners = this.runners.filter((r) => r.x + (r.beats[0]?.width ?? 0) > 0);
    const last = this.runners.at(-1), end = last ? last.x + (last.beats[0]?.width ?? 0) + GAP : w;
    if (end <= w) { const next = this.next(rom, w); if (next) this.runners.push(next); }
  }

  private next(rom: Uint8Array, x: number): Runner | null {
    if (!this.waiting.length) this.waiting = [...RUNNERS].sort(() => Math.random() - 0.5);
    const dex = this.waiting.pop() ?? 0, drawn = this.black.swimmer(dex, false, 'left', 0, 1)?.tall ?? 1, size = (TALLEST * (metres(rom, dex) / METRES) ** EVEN) / drawn;
    const beats = [0, 1].map((beat) => this.black.swimmer(dex, false, 'left', beat, size)).filter((s): s is Swimmer => s !== null).map((s) => {
      const c = Object.assign(document.createElement('canvas'), { width: s.wide, height: s.tall }), image = new ImageData(s.wide, s.tall);
      new Uint32Array(image.data.buffer).set(s.px);
      c.getContext('2d')?.putImageData(image, 0, 0);
      return c;
    });
    return beats.length === 2 ? { beats, x, phase: Math.random() } : null;
  }

  private draw(now: number): void {
    if (this.root.hidden) return;
    this.frame = requestAnimationFrame((next) => this.draw(next));
    const box = this.root.getBoundingClientRect(), scale = Math.max(1, Math.floor(Math.min(box.height / TALL, box.width / WIDE))), w = Math.ceil(box.width / scale), h = Math.ceil(box.height / scale), { canvas, rom } = this;
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const g = canvas.getContext('2d');
    if (!g || !rom) return;
    this.dress(rom);
    const { place, title } = this;
    if (!place || !title) return;
    g.imageSmoothingEnabled = false;
    const ticks = this.still.matches ? 0 : now / FRAME_MS, ground = Math.round(h * 0.74), top = ground - EDGE - SCROLL;
    const across = (image: HTMLCanvasElement, speed: number, from: number, y: number, tall: number) => {
      for (let x = Math.floor((ticks * speed) % 256) - 256; x < w; x += 256) g.drawImage(image, 0, from, 256, tall, x, y, 256, tall);
    };
    const upper = (image: HTMLCanvasElement) => { for (let x = 0; x < w; x += 256) g.drawImage(image, 0, 0, 256, 1, x, 0, 256, Math.max(0, top)); };
    upper(place.back.image);
    across(place.back.image, place.back.speed, 0, top, SCROLL + SOIL);
    for (const d of place.drifts) for (const start of d.every) for (let x = Math.floor((start + ticks * d.speed) % 256) - 256; x < w; x += 256) g.drawImage(d.image, x, top + d.y);
    across(place.middle.image, place.middle.speed, 0, top, SCROLL + SOIL);
    across(place.grass.image, place.grass.speed, 0, top, SCROLL + SOIL);
    for (let x = 0; x < w; x += 256) g.drawImage(place.grass.image, 0, SCROLL + SOIL - 1, 256, 1, x, ground + SOIL - EDGE, 256, Math.max(0, h - ground));
    g.drawImage(title, Math.round((w - title.width) / 2), Math.max(2, Math.round((ground - ROOM - title.height) / 2)));
    this.along += (this.done - this.along) * (1 - Math.exp((this.last - now) / 260));
    this.run(rom, w, Math.min(LONGEST_TICK, (now - this.last) / FRAME_MS), now - this.began);
    this.last = now;
    for (const { beats, x, phase } of this.runners) {
      const beat = Math.floor((ticks * FRAME_MS) / STEP_MS + phase) % 2, image = beats[beat];
      if (image) g.drawImage(image, Math.round(x), ground + 7 - image.height - beat * 2);
    }
    const { meter } = this, low = ground + Math.round((h - ground) * 0.5);
    if (meter) {
      const wide = meter.empty.width, left = Math.round((w - wide) / 2), filled = Math.round(this.along * wide);
      g.drawImage(meter.empty, left, low);
      if (filled) g.drawImage(meter.full, 0, 0, filled, 8, left, low, filled, 8);
    }
  }
}
