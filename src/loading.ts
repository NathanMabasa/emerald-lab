import type { Black, Figure } from './black';
import type { Look } from './hero';

/** Covers the game while it starts: the hero running under the sky of the hour, and a bar for the real steps. */
type Tint = [number, number, number];
interface Hour { high: Tint; low: Tint; far: Tint; near: Tint; grass: Tint; path: Tint; stars: number }
const DAY: Hour = { high: [74, 144, 214], low: [186, 228, 240], far: [96, 168, 158], near: [62, 140, 104], grass: [96, 184, 112], path: [222, 200, 150], stars: 0 };
const DUSK: Hour = { high: [70, 66, 128], low: [246, 164, 112], far: [120, 92, 128], near: [74, 78, 96], grass: [104, 128, 92], path: [206, 164, 128], stars: 0.35 };
const NIGHT: Hour = { high: [12, 18, 46], low: [40, 62, 104], far: [30, 52, 80], near: [20, 40, 56], grass: [32, 70, 66], path: [84, 88, 100], stars: 1 };
const RAYQUAZA = 384, STRIDE = 110, PACE = 0.075, LEAVE_MS = 450, STALLED_MS = 30_000;

const scatter = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5; return v - Math.floor(v); };
const css = ([r, g, b]: Tint, a = 1) => `rgb(${r} ${g} ${b} / ${a})`;
const sky = (hour: number) => (hour >= 7 && hour < 17 ? DAY : hour >= 5 && hour < 20 ? DUSK : NIGHT);

export class Loading {
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly black: Black;
  private readonly look: Look;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly frames: (HTMLCanvasElement | null)[] = [];
  private dragon: HTMLCanvasElement | null = null;
  private seen = 0;
  private dressed = '';
  private leaving = 0;
  private frame = 0;
  private watch = 0;

  private readonly stalled: () => void;

  constructor(root: HTMLElement, black: Black, look: Look, stalled: () => void) {
    this.stalled = stalled;
    this.root = root;
    this.black = black;
    this.look = look;
    this.canvas = root.querySelector('canvas') as HTMLCanvasElement;
  }

  get up(): boolean { return !this.root.hidden && !this.leaving; }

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

  private dress(): void {
    const { black, look } = this, key = `${black.ready}${look.art}${look.slot}`;
    if (key === this.dressed) return;
    this.dressed = key;
    const paint = (image: ImageData | null) => { if (!image) return null; const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }); c.getContext('2d')?.putImageData(image, 0, 0); return c; };
    this.frames.length = 0;
    if (black.ready && look.art === 'black') this.frames.push(...[1, 0, 2, 0].map((beat) => paint(black.walker(look.slot, 'run', 'right', beat))));
    const figure = black.mon(RAYQUAZA, false, false);
    this.dragon = figure && paint(this.portrait(figure));
    this.seen = performance.now();
  }

  private portrait({ px, colours, left, right, top, bottom }: Figure): ImageData {
    const side = Math.sqrt(px.length), image = new ImageData(right - left, bottom - top);
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const c = px[y * side + x] ?? 0;
      if (c) image.data.set([colours[c * 4] ?? 0, colours[c * 4 + 1] ?? 0, colours[c * 4 + 2] ?? 0, 255], ((y - top) * image.width + x - left) * 4);
    }
    return image;
  }

  private draw(now: number): void {
    if (this.root.hidden) return;
    this.frame = requestAnimationFrame((next) => this.draw(next));
    const box = this.root.getBoundingClientRect(), scale = Math.max(2, Math.round(Math.min(box.width, box.height) / 170)), w = Math.ceil(box.width / scale), h = Math.ceil(box.height / scale), { canvas } = this;
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const g = canvas.getContext('2d');
    if (!g) return;
    this.dress();
    g.imageSmoothingEnabled = false;
    const t = this.still.matches ? 0 : now, hour = sky(new Date().getHours()), ground = Math.round(h * 0.6), gone = t * PACE, light = g.createLinearGradient(0, 0, 0, ground);
    light.addColorStop(0, css(hour.high));
    light.addColorStop(1, css(hour.low));
    g.fillStyle = light;
    g.fillRect(0, 0, w, ground);
    for (let i = 0; hour.stars && i < 40; i++) {
      g.fillStyle = `rgb(255 255 255 / ${hour.stars * (0.35 + 0.35 * Math.sin(now / 700 + i * 2.4))})`;
      g.fillRect(Math.floor(scatter(i) * w), Math.floor(scatter(i + 0.5) * ground * 0.6), 1, 1);
    }
    if (this.dragon) {
      const span = w + this.dragon.width * 2, x = w - ((gone * 0.35 + span * 0.45) % span) + this.dragon.width * 0.5;
      g.globalAlpha = 0.75 * Math.min(1, (now - this.seen) / 900);
      g.drawImage(this.dragon, Math.round(x), Math.round(h * 0.1 + Math.sin(t / 900) * 4));
      g.globalAlpha = 1;
    }
    const hills = (tone: Tint, top: number, rise: number, speed: number, wide: number) => {
      g.fillStyle = css(tone);
      for (let x = 0; x < w; x++) { const u = (x + gone * speed) / wide, y = Math.round(top - rise * (0.6 * Math.sin(u) + 0.4 * Math.sin(u * 2.3 + 1))); g.fillRect(x, y, 1, ground - y); }
    };
    hills(hour.far, ground - h * 0.14, h * 0.06, 0.12, 46);
    hills(hour.near, ground - h * 0.05, h * 0.035, 0.3, 28);
    const road = ground + Math.round(h * 0.05), deep = 22;
    g.fillStyle = css(hour.grass);
    g.fillRect(0, ground, w, h - ground);
    g.fillStyle = css(hour.path);
    g.fillRect(0, road, w, deep);
    g.fillStyle = css(hour.near, 0.55);
    for (let i = -1; i < w / 14 + 1; i++) {
      const x = Math.round(i * 14 - (gone % 14)), n = Math.floor(gone / 14) + i, lift = ((n * 7) % 5 + 5) % 5;
      g.fillRect(x, road - 4 + lift - 2, 2, 2);
      g.fillRect(x + 6, road + deep + 3 + lift * 2, 2, 2);
      g.fillRect(x + 3, road + 5 + lift * 3, 3, 1);
    }
    const hero = this.frames[Math.floor(t / STRIDE) % 4], middle = Math.round(w / 2);
    if (!hero) return;
    g.fillStyle = 'rgb(0 0 0 / 0.22)';
    g.beginPath();
    g.ellipse(middle, road + 15, 9, 3, 0, 0, Math.PI * 2);
    g.fill();
    g.drawImage(hero, middle - 16, road - 16);
  }
}
