import type { Black } from './black';
import { type Art, type Look, type Slot, portrait } from './hero';
import { type Paper, Pen } from './pen';
import { ACCENT, DARK_INK, FAINT, INK, ON_LIGHT, PANEL, TALL, WIDE, edge, slab, stage } from './windows';

/** Asks who the player is, over Professor Birch's own question. The game still gets its answer: boy or girl. */
type G = CanvasRenderingContext2D;
interface Person { art: Art; slot: Slot }
interface Figure { image: HTMLCanvasElement; shade: HTMLCanvasElement; left: number; top: number; wide: number; tall: number }
const HEIGHT = 262, FOOT = 432, CHOSEN_HEIGHT = 330, CHOSEN_FOOT = 500, SETTLE = 90;

export class Chooser {
  private readonly pen = new Pen();
  private readonly figures = new Map<string, Figure>();
  /** Whether the player is tapping the picture, not pressing buttons. */
  fingers = false;
  private people: Person[] = [];
  private at = 0;
  private slide = 0;
  private near = 0;
  private seen = 0;
  private yes = true;
  private part: 'closed' | 'looking' | 'asking' | 'sure' = 'closed';

  constructor(private readonly black: Black, private readonly look: Look) {}

  get open(): boolean { return this.part !== 'closed'; }

  /** The person the player has said yes to, until the game has taken the answer. */
  get answer(): Person | null { return this.part === 'sure' ? this.people[this.at] ?? null : null; }

  /** Whoever is lit up now. The game's own cursor follows along. */
  get slot(): Slot { return this.people[this.at]?.slot ?? 'boy'; }

  begin(): void {
    const arts: Art[] = this.black.ready ? ['game', 'black'] : ['game'];
    this.people = (['boy', 'girl'] as const).flatMap((slot) => arts.map((art) => ({ art, slot })));
    this.at = Math.max(0, this.people.findIndex((p) => p.art === this.look.art && p.slot === this.look.slot));
    this.slide = this.at;
    this.near = 0;
    this.part = 'looking';
  }

  end(): void { this.part = 'closed'; }

  press(button: string): void {
    if (this.part === 'looking') {
      if (button === 'Left' || button === 'Right') this.at = (this.at + (button === 'Left' ? -1 : 1) + this.people.length) % this.people.length;
      if (button === 'A' || button === 'Start') { this.part = 'asking'; this.yes = true; }
      return;
    }
    if (this.part !== 'asking') return;
    if (button === 'Up' || button === 'Down') this.yes = !this.yes;
    if (button === 'B' || (button === 'A' && !this.yes)) this.part = 'looking';
    else if (button === 'A') this.part = 'sure';
  }

  /** A finger or click at a point of the picture, both from 0 to 1. */
  touch(x: number, y: number): void {
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    if (this.part === 'looking') {
      const n = Math.max(0, Math.min(this.people.length - 1, Math.floor(x * this.people.length)));
      if (n === this.at) this.press('A'); else this.at = n;
      return;
    }
    const on = [true, false].find((yes) => { const b = this.button(yes); return x * WIDE >= b.x && x * WIDE <= b.x + b.w && y * TALL >= b.y && y * TALL <= b.y + b.h; });
    if (on === undefined) return;
    this.yes = on;
    this.press('A');
  }

  draw(g: G, m: Paper, fade: number, now: number): void {
    const { pen, people } = this, step = 1 - Math.exp(-Math.min(100, now - this.seen) / SETTLE), asking = this.part !== 'looking';
    this.seen = now;
    this.slide += (this.at - this.slide) * step;
    this.near += ((asking ? 1 : 0) - this.near) * step;
    g.save();
    stage(g, '#2f8f5a', WIDE + 40, TALL, now);
    pen.middle(g, m, asking ? 'Is this you?' : 'Who are you?', WIDE / 2, 26, 3, INK);
    people.forEach((person, n) => { if (n !== this.at) this.person(g, m, person, n, now); });
    const here = people[this.at];
    if (here) this.person(g, m, here, this.at, now);
    if (asking) this.question(g, m); else this.names(g, m);
    pen.dim(g, fade);
    g.restore();
  }

  private column(n: number): number { return ((n + 0.5) / this.people.length) * WIDE; }

  private person(g: G, m: Paper, person: Person, n: number, now: number): void {
    const figure = this.figure(m, person);
    if (!figure) return;
    const lit = Math.max(0, 1 - Math.abs(this.slide - n)), chosen = n === this.at, near = chosen ? this.near : 0, away = chosen ? 1 : 1 - this.near;
    const x = this.column(n) + (WIDE * 0.36 - this.column(n)) * near, foot = FOOT + (CHOSEN_FOOT - FOOT) * near, size = (HEIGHT + (CHOSEN_HEIGHT - HEIGHT) * near) / figure.tall, lift = lit * (6 + Math.sin(now / 420) * 4);
    g.save();
    g.globalAlpha = away;
    const glow = g.createRadialGradient(x, foot, 8, x, foot, 130);
    glow.addColorStop(0, `rgba(214, 255, 190, ${0.15 + lit * 0.55})`);
    glow.addColorStop(1, 'rgba(214, 255, 190, 0)');
    g.fillStyle = glow;
    g.save(); g.translate(x, foot); g.scale(1, 0.26); g.translate(-x, -foot); g.fillRect(x - 130, foot - 130, 260, 260); g.restore();
    g.fillStyle = 'rgba(11, 18, 48, 0.45)';
    g.beginPath(); g.ellipse(x, foot, 66 - lift, 11, 0, 0, Math.PI * 2); g.fill();
    g.imageSmoothingEnabled = false;
    const put = (image: HTMLCanvasElement) => g.drawImage(image, figure.left, figure.top, figure.wide, figure.tall, x - (figure.wide * size) / 2, foot - figure.tall * size - lift, figure.wide * size, figure.tall * size);
    put(figure.image);
    g.globalAlpha = away * (1 - lit) * 0.58;
    put(figure.shade);
    g.restore();
  }

  private names(g: G, m: Paper): void {
    this.people.forEach(({ art, slot }, n) => {
      const here = n === this.at, w = Math.min(212, WIDE / this.people.length - 24), x = this.column(n) - w / 2, y = 474 - (here ? 6 : 0), under = here ? ON_LIGHT : undefined;
      g.fillStyle = here ? INK : PANEL;
      slab(g, x, y, w, 86);
      g.fillStyle = here ? ACCENT : '#3fb57a';
      edge(g, x, y, 8, 86);
      this.pen.middle(g, m, slot === 'boy' ? 'BOY' : 'GIRL', this.column(n) + 8, y + 8, 2, here ? DARK_INK : INK, under);
      this.pen.middle(g, m, art === 'game' ? 'Original' : 'New look', this.column(n) + 8, y + 44, 2, here ? DARK_INK : FAINT, under);
    });
    this.pen.middle(g, m, this.fingers ? 'Tap to look, tap again to choose' : 'Left and right to look, A to choose', WIDE / 2, 588, 2, FAINT);
  }

  private button(yes: boolean): { x: number; y: number; w: number; h: number } { return { x: 600, y: yes ? 262 : 344, w: 240, h: 68 }; }

  private question(g: G, m: Paper): void {
    g.save();
    g.globalAlpha = this.near;
    for (const yes of [true, false]) {
      const { x, y, w, h } = this.button(yes), here = yes === this.yes;
      g.fillStyle = here ? INK : PANEL;
      slab(g, x, y, w, h);
      g.fillStyle = here ? ACCENT : '#3fb57a';
      edge(g, x, y, 8, h);
      this.pen.say(g, m, yes ? 'YES' : 'NO', x + 44, y + 10, 3, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
    }
    g.restore();
  }

  private figure(m: Paper, { art, slot }: Person): Figure | null {
    const known = this.figures.get(art + slot);
    if (known) return known;
    const picture = art === 'black' ? this.black.pose(slot) : portrait(m.u8.subarray(m.rom, m.rom + 0x1000000), slot);
    if (!picture) return null;
    const { width, height, data } = picture, image = Object.assign(document.createElement('canvas'), { width, height });
    image.getContext('2d')?.putImageData(picture, 0, 0);
    let left = width, right = 0, top = height, bottom = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3]) { left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }
    if (right <= left) return null;
    const shade = Object.assign(document.createElement('canvas'), { width, height }), dark = shade.getContext('2d');
    if (dark) { dark.drawImage(image, 0, 0); dark.globalCompositeOperation = 'source-in'; dark.fillRect(0, 0, width, height); }
    const figure = { image, shade, left, top, wide: right - left, tall: bottom - top };
    this.figures.set(art + slot, figure);
    return figure;
  }
}
