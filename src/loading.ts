import { Font } from './font';
import { Ride } from './ride';
import { logo, signal } from './scenery';

/** Covers the game while something loads. On the way online, the scenery of Emerald's ending rushes by under the game's title, over a bar for the real steps. */
const LEAVE_MS = 450, STALLED_MS = 30_000, TALL = 176, WIDE = 240;
const ARRIVE_MS = 700, EDGING = 3, WAVE_MS = 260;
export interface Trip { clock(): string }

export class Loading {
  private readonly far: HTMLCanvasElement;
  private readonly near: HTMLCanvasElement;
  private readonly bars: HTMLCanvasElement;
  private readonly font = new Font();
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private rom: Uint8Array | null = null;
  private trip: Trip | null = null;
  private readonly ride = new Ride();
  private word = '';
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
  show(rom: Uint8Array | null, trip: Trip, word = ''): void {
    this.rom = rom;
    this.trip = trip;
    if (word !== this.word) { this.word = word; this.sign = null; }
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
    this.ride.set(rom, trip.clock());
    if (this.title) return;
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
    const { title } = this;
    if (!back || !near || !title) return;
    this.ride.draw(back, near, w, h, now);
    this.name(near, rom, title, w, now);
    const wave = this.waves[this.still.matches ? this.waves.length - 1 : Math.floor(now / WAVE_MS) % this.waves.length];
    const bars = this.bars.getContext('2d');
    bars?.clearRect(0, 0, 16, 16);
    if (wave) bars?.drawImage(wave, 0, 0);
  }

  /** The game's title drops in, and the word for where we are going follows in the game's own lettering. */
  private name(g: CanvasRenderingContext2D, rom: Uint8Array, title: HTMLCanvasElement, w: number, now: number): void {
    const since = this.still.matches ? Infinity : now - this.began, ease = (from: number) => 1 - (1 - Math.max(0, Math.min(1, (since - from) / ARRIVE_MS))) ** 3, float = this.still.matches ? 0 : Math.sin(now / 900) * 1.5, y = Math.round(18 + float - (1 - ease(0)) * 100), size = 2, wide = this.font.width(rom, 0, this.word) * size, shown = ease(350);
    g.drawImage(title, Math.round((w - title.width) / 2), y);
    if (!shown || !this.word) return;
    const sign = this.sign ??= this.letter(rom, wide, size);
    g.globalAlpha = shown;
    g.drawImage(sign, Math.round((w - sign.width) / 2), y + title.height + 2 + Math.round((1 - shown) * 10));
    g.globalAlpha = 1;
  }

  /** Lettered like the title above it: bright, with a heavy dark edge. */
  private letter(rom: Uint8Array, wide: number, size: number): HTMLCanvasElement {
    const make = () => Object.assign(document.createElement('canvas'), { width: wide + EDGING * 2, height: 16 * size + EDGING * 2 }), out = make(), face = make(), g = out.getContext('2d'), f = face.getContext('2d');
    if (!g || !f) return out;
    for (let y = -EDGING; y <= EDGING; y++) for (let x = -EDGING; x <= EDGING; x++) if (Math.abs(x) + Math.abs(y) <= EDGING + 1) this.font.write(g, rom, 0, this.word, EDGING + x, EDGING + y, size, '#10241c', 'transparent');
    this.font.write(f, rom, 0, this.word, EDGING, EDGING, size, '#fff', 'transparent');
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
