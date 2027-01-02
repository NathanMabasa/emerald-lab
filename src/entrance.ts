/** The moment before a battle that matters: a legend steps out of the dark, or a great trainer's portrait sweeps in. */
import type { Black, Figure } from './black';
import { buzz } from './buzz';
import type { Moment, MomentMemory, Rgb } from './moments';
import { type Paper, Pen } from './pen';
import { TALL, WIDE, flood, room } from './windows';
import { unpack } from './world';

type G = CanvasRenderingContext2D;
const PORTRAITS = 0x305654, PORTRAIT_COLOURS = 0x30593c, SIDE = 64;
/** How long each entrance stays at least, how long it takes to leave, and when a battle that never comes lets it go. */
const LEAST = { legend: 3400, trainer: 2400 } as const, LEAVES = 420, LONGEST = 12_000, CRY = 1250;
const css = ([r, g, b]: Rgb, a = 1) => `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return 1 - (1 - k) ** 3; };

export class Entrance {
  private moment: Moment | null = null;
  private since = 0;
  private leaving = Infinity;
  private cried = false;
  private art: HTMLCanvasElement | null = null;
  private dark: HTMLCanvasElement | null = null;
  private readonly pen = new Pen();

  get on(): boolean { return this.moment !== null; }

  begin(moment: Moment | null, m: MomentMemory, black: Black, now: number): void {
    const figure = moment?.kind === 'legend' ? black.mon(moment.dex, false, false) : null;
    const art = moment && (moment.kind === 'trainer' ? this.portrait(m, moment.portrait) : figure && this.figure(figure));
    this.clear();
    if (!moment || !art) return;
    this.moment = moment;
    this.art = art;
    this.since = now;
    this.dark = this.shadow(art);
  }

  clear(): void {
    this.moment = this.art = this.dark = null;
    this.leaving = Infinity;
    this.cried = false;
  }

  /** The player has seen enough. */
  skip(now: number): void { this.leaving = Math.min(this.leaving, now); }

  /** `ready` is true once the battle behind it can be seen. */
  draw(g: G, paper: Paper, ready: boolean, now: number): void {
    const { moment, art } = this, t = now - this.since;
    if (!moment || !art) return;
    if (t > LONGEST || (ready && t > LEAST[moment.kind])) this.skip(now);
    const gone = ready || t > LONGEST ? ease((now - this.leaving) / LEAVES) : 0;
    if (gone >= 1) { this.clear(); return; }
    g.save();
    g.imageSmoothingEnabled = false;
    if (moment.kind === 'legend') this.legend(g, paper, moment, art, t, gone); else this.trainer(g, paper, moment, art, t, gone);
    g.restore();
  }

  private legend(g: G, paper: Paper, { name, title, dark, bright }: Moment, art: HTMLCanvasElement, t: number, gone: number): void {
    const lit = ease((t - CRY) / 260), shake = t > CRY && t < CRY + 620 ? (1 - (t - CRY) / 620) * 11 : 0, wide = WIDE + room.left + room.right, middle = WIDE / 2 - room.left / 2 + room.right / 2;
    if (!this.cried && t > CRY) { this.cried = true; buzz('heavy'); }
    g.globalAlpha = 1 - gone;
    flood(g, '#04050b');
    g.translate(Math.sin(t / 15) * shake, Math.cos(t / 12) * shake * 0.7);
    const glow = g.createRadialGradient(middle + 130, TALL * 0.46, 20, middle + 130, TALL * 0.46, 620);
    glow.addColorStop(0, css(bright, 0.2 + lit * 0.5));
    glow.addColorStop(0.35, css(dark, 0.55 + lit * 0.45));
    glow.addColorStop(1, 'rgba(4, 5, 11, 0)');
    g.fillStyle = glow;
    g.fillRect(-room.left - 20, -20, wide + 40, TALL + 40);
    this.streaks(g, bright, t, 0.16 + lit * 0.3, 1.9);
    // It grows slowly all the while, so it always seems to be coming closer.
    const size = (5.6 + Math.min(1, t / 4200) * 1.1) * (1 + gone * 0.5), w = art.width * size, h = art.height * size, x = middle + 130 - w / 2, y = TALL * 0.5 - h / 2 + 10;
    if (this.dark) { g.globalAlpha = (1 - gone) * ease(t / 700); g.drawImage(this.dark, x, y, w, h); }
    g.globalAlpha = (1 - gone) * lit;
    g.drawImage(art, x, y, w, h);
    const flash = t > CRY ? Math.max(0, 1 - (t - CRY) / 320) * 0.55 : 0;
    g.globalAlpha = (1 - gone) * flash;
    flood(g, css(bright));
    this.banner(g, paper, title, name, bright, ease((t - CRY - 260) / 420), gone);
    this.bars(g, ease(t / 500), gone);
  }

  private trainer(g: G, paper: Paper, { name, title, dark, bright }: Moment, art: HTMLCanvasElement, t: number, gone: number): void {
    const open = ease(t / 320), come = ease((t - 160) / 480), wide = WIDE + room.left + room.right, lean = 60, half = TALL * 0.34 * open * (1 - gone), middle = TALL * 0.47;
    g.globalAlpha = 1 - gone;
    flood(g, '#05070f');
    g.globalAlpha = 1;
    g.beginPath();
    g.moveTo(-room.left, middle - half + lean * 0.5); g.lineTo(-room.left + wide, middle - half - lean * 0.5); g.lineTo(-room.left + wide, middle + half - lean * 0.5); g.lineTo(-room.left, middle + half + lean * 0.5);
    g.closePath();
    g.save();
    g.clip();
    const back = g.createLinearGradient(-room.left, 0, wide - room.left, 0);
    back.addColorStop(0, css(dark));
    back.addColorStop(1, css(bright));
    g.fillStyle = back;
    g.fillRect(-room.left, 0, wide, TALL);
    this.streaks(g, [255, 255, 255], t, 0.34, 3.4);
    const size = 7.4, x = WIDE + room.right - 90 - SIDE * size + (1 - come) * 560 - Math.min(1, t / 3000) * 26 + gone * 400, y = middle + TALL * 0.34 - SIDE * size + 30;
    if (this.dark) { g.globalAlpha = 0.45; g.drawImage(this.dark, x + 22, y + 10, SIDE * size, SIDE * size); g.globalAlpha = 1; }
    g.drawImage(art, x, y, SIDE * size, SIDE * size);
    const flash = Math.max(0, 1 - (t - 200) / 260);
    if (t > 200 && flash > 0) { if (!this.cried) { this.cried = true; buzz('medium'); } g.globalAlpha = flash * 0.7; flood(g, '#fff'); }
    g.restore();
    this.banner(g, paper, title, name, bright, ease((t - 420) / 380), gone);
  }

  private banner(g: G, paper: Paper, title: string, name: string, bright: Rgb, come: number, gone: number): void {
    if (come <= 0) return;
    const wide = Math.max(this.pen.width(paper, name, 5), this.pen.width(paper, title, 3)) + 96, x = -room.left - 20 - (1 - come) * 420, y = TALL * 0.62;
    g.globalAlpha = come * (1 - gone);
    g.fillStyle = 'rgba(6, 9, 18, 0.82)';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + wide + room.left + 60, y); g.lineTo(x + wide + room.left + 20, y + 124); g.lineTo(x, y + 124); g.fill();
    g.fillStyle = css(bright);
    g.fillRect(x, y, wide + room.left + 60, 4);
    this.pen.say(g, paper, title, x + room.left + 50, y + 10, 3, css(bright));
    this.pen.say(g, paper, name, x + room.left + 50, y + 46, 5, '#ffffff');
  }

  private bars(g: G, open: number, gone: number): void {
    g.globalAlpha = 1;
    g.fillStyle = '#000';
    const tall = 46 * open * (1 - gone), wide = WIDE + room.left + room.right + 60;
    g.fillRect(-room.left - 30, -20, wide, tall + 20);
    g.fillRect(-room.left - 30, TALL - tall, wide, tall + 20);
  }

  private streaks(g: G, colour: Rgb, t: number, strength: number, speed: number): void {
    const wide = WIDE + room.left + room.right;
    for (let i = 0; i < 26; i++) {
      const own = (i * 0.618) % 1, long = 120 + own * 340, span = wide + long * 2, x = -room.left + wide + long - ((t * speed * (0.5 + own) + i * 197) % span), y = ((i * 97) % 640) + own * 30;
      g.fillStyle = css(colour, strength * (0.25 + own * 0.6));
      g.fillRect(Math.round(x), Math.round(y), long, 2 + Math.round(own * 4));
    }
  }

  private shadow(from: HTMLCanvasElement): HTMLCanvasElement {
    const c = Object.assign(document.createElement('canvas'), { width: from.width, height: from.height }), g = c.getContext('2d');
    if (!g) return c;
    g.drawImage(from, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#020308';
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  private figure({ px, colours, left, right, top, bottom }: Figure): HTMLCanvasElement {
    const w = Math.max(1, right - left), h = Math.max(1, bottom - top), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), image = new ImageData(w, h), out = new Uint32Array(image.data.buffer);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = px[(y + top) * 96 + x + left] ?? 0;
      if (v) out[y * w + x] = (0xff000000 | ((colours[v * 4 + 2] ?? 0) << 16) | ((colours[v * 4 + 1] ?? 0) << 8) | (colours[v * 4] ?? 0)) >>> 0;
    }
    c.getContext('2d')?.putImageData(image, 0, 0);
    return c;
  }

  private portrait({ u8, u32, rom }: MomentMemory, n: number): HTMLCanvasElement {
    const from = (table: number) => (u32[(rom + table + n * 8) >> 2] ?? 0) - 0x08000000 + rom, tiles = unpack(u8, from(PORTRAITS), 0x800), paint = unpack(u8, from(PORTRAIT_COLOURS), 32);
    const c = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE }), image = new ImageData(SIDE, SIDE), out = new Uint32Array(image.data.buffer);
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const pair = tiles[((y >> 3) * 8 + (x >> 3)) * 32 + (y & 7) * 4 + ((x & 7) >> 1)] ?? 0, v = x & 1 ? pair >> 4 : pair & 15, ink = (paint[v * 2] ?? 0) | ((paint[v * 2 + 1] ?? 0) << 8), up = (k: number) => { const five = (ink >> k) & 31; return (five << 3) | (five >> 2); };
      if (v) out[y * SIDE + x] = (0xff000000 | (up(10) << 16) | (up(5) << 8) | up(0)) >>> 0;
    }
    c.getContext('2d')?.putImageData(image, 0, 0);
    return c;
  }
}
