import type { Black } from './black';
import { KIT, LEVEL, STARTERS } from './newcomer';
import { type BagMemory, Pack } from './pack';
import { ITEMS, ITEM_SIZE, words } from './party';
import { type Paper, Pen } from './pen';
import { taps } from './taps';
import { ACCENT, DARK_INK, FAINT, INK, ON_LIGHT, PANEL, TALL, TYPE_COLOURS, TYPE_NAMES, WIDE, edge, flood, slab, stage } from './windows';

/** A new online player picks their first Pokemon and gets their starter kit here. */
type G = CanvasRenderingContext2D;
const SETTLE = 90, FOOT = 420, SIZE = 3.6, ICON = 24, BALL = 4;

export class Starter {
  private readonly pen = new Pen();
  private readonly pack = new Pack();
  private readonly icons = new Map<number, HTMLCanvasElement>();
  fingers = false;
  private at = 1;
  private slide = 1;
  private seen = 0;
  private yes = true;
  private part: 'closed' | 'looking' | 'asking' | 'kit' | 'sure' = 'closed';

  constructor(private readonly black: Black) {}

  get open(): boolean { return this.part !== 'closed'; }

  /** The Pokemon they chose, once they have seen their kit too. */
  get answer(): number | null { return this.part === 'sure' ? this.at : null; }

  begin(): void { this.at = this.slide = 1; this.yes = true; this.part = 'looking'; }

  end(): void { this.part = 'closed'; }

  press(button: string): void {
    const yes = button === 'A' || button === 'Start';
    if (this.part === 'looking') {
      if (button === 'Left' || button === 'Right') this.at = (this.at + (button === 'Left' ? -1 : 1) + STARTERS.length) % STARTERS.length;
      if (yes) { this.part = 'asking'; this.yes = true; }
    } else if (this.part === 'asking') {
      if (button === 'Up' || button === 'Down') this.yes = !this.yes;
      if (button === 'B' || (yes && !this.yes)) this.part = 'looking';
      else if (yes) this.part = 'kit';
    } else if (this.part === 'kit' && yes) this.part = 'sure';
  }

  /** A finger or click at a point of the picture, both from 0 to 1. */
  touch(x: number, y: number): void {
    if (this.part === 'looking') {
      const n = Math.max(0, Math.min(STARTERS.length - 1, Math.floor(x * STARTERS.length)));
      if (n === this.at) this.press('A'); else this.at = n;
    } else if (this.part === 'asking') {
      const on = [true, false].find((yes) => { const b = this.button(yes); return x * WIDE >= b.x && x * WIDE <= b.x + b.w && y * TALL >= b.y && y * TALL <= b.y + b.h; });
      if (on === undefined) return;
      this.yes = on;
      this.press('A');
    } else this.press('A');
  }

  draw(g: G, m: Paper, now: number): void {
    const { pen } = this, here = STARTERS[this.at] ?? STARTERS[0];
    this.slide += (this.at - this.slide) * (1 - Math.exp(-Math.min(100, now - this.seen) / SETTLE));
    this.seen = now;
    g.save();
    stage(g, TYPE_COLOURS[here.type] ?? ACCENT, WIDE + 40, TALL, now);
    if (this.part === 'looking') this.choices(g, m, now);
    else {
      this.monster(g, m, this.at, WIDE * 0.27, 500, SIZE * 1.25, 1, now);
      if (this.part === 'asking') this.question(g, m, here.name); else this.kit(g, m, here.name);
    }
    pen.middle(g, m, this.part === 'looking' ? 'Pick your first POKéMON' : this.part === 'asking' ? 'Is this your partner?' : 'Your starter kit', WIDE / 2, 26, 3, INK);
    g.restore();
  }

  /** The same choice in the story, where Professor Birch's bag asks. The game keeps its own arrow and answer; this only shows them. */
  mirror(g: G, m: Paper, { at, asking, yes }: { at: number; asking: boolean; yes: boolean }, fade: number, now: number): void {
    if (now - this.seen > 500) this.slide = at;
    this.at = at;
    this.yes = yes;
    this.part = asking ? 'asking' : 'looking';
    this.borrowed = true;
    this.draw(g, m, now);
    this.borrowed = false;
    this.part = 'closed';
    if (asking) [true, false].forEach((answer, n) => { const { x, y, w, h } = this.button(answer); taps.line(answer ? 'yes' : 'no', n, yes ? 0 : 1, x, y, w, h); });
    else STARTERS.forEach((_, n) => { const w = WIDE / STARTERS.length; taps.add(`starter${n}`, n * w, 90, w, TALL - 90, n === at ? 'A' : n < at ? 'Left' : 'Right'); });
    if (fade < 0.98) flood(g, `rgba(0, 0, 0, ${1 - Math.max(0, fade)})`);
  }
  private borrowed = false;

  private column(n: number): number { return ((n + 0.5) / STARTERS.length) * WIDE; }

  private choices(g: G, m: Paper, now: number): void {
    STARTERS.forEach(({ name, type }, n) => {
      const lit = Math.max(0, 1 - Math.abs(this.slide - n)), here = n === this.at, x = this.column(n), w = 268, y = 456 - (here ? 6 : 0), under = here ? ON_LIGHT : undefined;
      this.monster(g, m, n, x, FOOT, SIZE * (0.86 + lit * 0.14), lit, now);
      g.fillStyle = here ? INK : PANEL;
      slab(g, x - w / 2, y, w, 94);
      g.fillStyle = TYPE_COLOURS[type] ?? ACCENT;
      edge(g, x - w / 2, y, 8, 94);
      this.pen.middle(g, m, name, x + 8, y + 10, 2, here ? DARK_INK : INK, under);
      this.pen.chip(g, m, TYPE_NAMES[type] ?? '', x + 8 - (this.pen.width(m, TYPE_NAMES[type] ?? '', 2) + 16) / 2, y + 54, TYPE_COLOURS[type] ?? FAINT);
    });
    this.pen.middle(g, m, this.fingers ? this.borrowed ? 'Tap the one you want' : 'Tap to look, tap again to choose' : 'Left and right to look, A to choose', WIDE / 2, 588, 2, FAINT);
  }

  private monster(g: G, m: Paper, n: number, x: number, foot: number, size: number, lit: number, now: number): void {
    const who = STARTERS[n], figure = who ? this.black.mon(who.dex, false, false) : null, lift = lit * (5 + Math.sin(now / 420) * 4);
    g.fillStyle = 'rgba(11, 18, 48, 0.45)';
    g.beginPath(); g.ellipse(x, foot, 84 - lift, 13, 0, 0, Math.PI * 2); g.fill();
    if (!who) return;
    if (!figure) { this.item(g, m, BALL, x - 60, foot - 130 - lift, 5); return; }
    this.pen.stand(g, `starter${who.dex}`, figure, x, foot - lift, size);
    if (lit >= 1) return;
    g.save();
    g.globalAlpha = (1 - lit) * 0.5;
    this.pen.stand(g, `starter${who.dex}`, figure, x, foot - lift, size, '#0b1230');
    g.restore();
  }

  private button(yes: boolean): { x: number; y: number; w: number; h: number } { return { x: 580, y: yes ? 272 : 354, w: 260, h: 68 }; }

  private question(g: G, m: Paper, name: string): void {
    this.pen.say(g, m, name, 580, 150, 3, INK);
    this.pen.say(g, m, `Level ${LEVEL}`, 580, 206, 2, FAINT);
    for (const yes of [true, false]) {
      const { x, y, w, h } = this.button(yes), here = yes === this.yes;
      g.fillStyle = here ? INK : PANEL;
      slab(g, x, y, w, h);
      g.fillStyle = here ? ACCENT : '#5a6883';
      edge(g, x, y, 8, h);
      this.pen.say(g, m, yes ? 'YES' : 'NO', x + 44, y + 10, 3, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
    }
  }

  private kit(g: G, m: Paper, partner: string): void {
    const rows = [...KIT.map(({ id, count }) => ({ id, name: words(m.u8, m.rom + ITEMS + id * ITEM_SIZE, 14), value: `x${count}` })), { id: 0, name: 'RUNNING SHOES', value: 'Hold B' }, { id: 0, name: 'MONEY', value: '$3,000' }];
    rows.forEach(({ id, name, value }, n) => {
      const y = 112 + n * 72;
      this.pen.row(g, m, '', value, 470, y, WIDE - 30);
      if (id) this.item(g, m, id, 500, y + 1, 2);
      this.pen.say(g, m, name, 560, y + 8, 2, INK);
    });
    this.pen.middle(g, m, partner, WIDE * 0.27, 516, 2, INK);
    this.pen.middle(g, m, this.part === 'sure' ? 'Off to LITTLEROOT TOWN' : this.fingers ? 'Tap to begin' : 'Press A to begin', WIDE / 2, 588, 2, this.part === 'sure' ? INK : FAINT);
  }

  private item(g: G, m: Paper, id: number, x: number, y: number, size: number): void {
    let icon = this.icons.get(id);
    if (!icon) { icon = this.pack.icon({ ...m, save: 0, settings: 0 } satisfies BagMemory, id); this.icons.set(id, icon); }
    g.imageSmoothingEnabled = false;
    g.drawImage(icon, x, y, ICON * size, ICON * size);
  }
}
