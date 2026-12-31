import type { Black } from './black';
import { Font } from './font';
import { words } from './party';
import { ACCENT, type BackgroundPixel, FAINT, INK, PANEL, TALL, edge, flood, room, slab, stage } from './windows';

/** Draws the trainer card over the game's own, which keeps running underneath. */
export interface CardMemory { u8: Uint8Array; u16: Uint16Array; u32: Uint32Array; wram: number; rom: number; save: number }
type G = CanvasRenderingContext2D;

const UNFADED = 0x37714, SCREEN = 0x39ce8, LINKED = 5, TURNED = 8, CARD = 0x534, NAME = 0x30, FIRST_BADGE = 0x867, FLAGS = 0x1270, BADGES = 8;
// Where the game has drawn each badge on its own card.
const BADGE = { left: 32, top: 120, step: 24, size: 16 };
// The card gains a star, and a richer colour, for each of the four great things a trainer can do.
const COLOURS = ['#3f8f5c', '#a8693c', '#7f8ea3', '#c79a2a', '#7a55b8'], SPLIT = 412, LEFT = 456, RIGHT = 936;

export class Card {
  private readonly font = new Font();
  private figure: { key: string; canvas: HTMLCanvasElement } | null = null;
  private turned = false;
  private turnedAt = 0;
  private seen = 0;
  private readonly badges = new Map<number, HTMLCanvasElement>();

  /** Returns false to leave the game's own screen showing. */
  draw(g: G, m: CardMemory, black: Black, pixel: BackgroundPixel, fade: number, now: number): boolean {
    const { u8, u16, u32, wram, save } = m, screen = (u32[(wram + SCREEN) >> 2] ?? 0) - 0x02000000;
    if (!black.ready || screen <= 0 || screen + CARD >= 0x3ff00 || u8[wram + screen + LINKED]) return false;
    const at = wram + screen + CARD, turned = u8[wram + screen + TURNED] === 1, stars = Math.min(4, u8[at + 1] ?? 0), number = (k: number) => u16[(at + k) >> 1] ?? 0, fresh = now - this.seen > 500;
    this.seen = now;
    if (fresh) this.badges.clear();
    if (fresh || turned !== this.turned) { this.turned = turned; this.turnedAt = fresh ? -Infinity : now; }
    const arrive = 1 - (1 - Math.min(1, (now - this.turnedAt) / 260)) ** 3;
    g.save();
    stage(g, COLOURS[stars] ?? ACCENT, SPLIT, TALL, now);
    this.hero(g, black, u8[at] === 1 ? 'girl' : 'boy', now);
    this.say(g, m, 'TRAINER CARD', 24, 18, 2, INK);
    for (let n = 0; n < 4; n++) this.star(g, 260 + n * 30, 34, n < stars);
    this.say(g, m, words(u8, at + NAME, 7), 24, 520, 4, INK);
    this.say(g, m, `ID No. ${String(number(0x0e)).padStart(5, '0')}`, 26, 590, 2, FAINT);
    g.save();
    g.globalAlpha = arrive;
    g.translate((1 - arrive) * 60 * (turned ? 1 : -1), 0);
    if (turned) this.back(g, m, at, number);
    else {
      const rows: [string, string][] = [['MONEY', `$${(u32[(at + 0x24) >> 2] ?? 0).toLocaleString('en-US')}`], ['POKéDEX', u8[at + 2] ? `${number(0x0c)} caught` : '-'], ['TIME PLAYED', `${number(0x10)}:${String(number(0x12)).padStart(2, '0')}`]];
      rows.forEach(([label, value], n) => this.row(g, m, label, value, 84 + n * 68));
      this.shelf(g, m, save, pixel, fade > 0.97);
    }
    g.restore();
    if (fade < 0.97) { flood(g, `rgba(0, 0, 0, ${1 - fade})`); }
    g.restore();
    return true;
  }

  private back(g: G, m: CardMemory, at: number, number: (k: number) => number): void {
    const won = number(0x14), lost = number(0x16), champion = number(0x06) || number(0x08) || number(0x0a);
    const rows: [string, string][] = [
      ['HALL OF FAME', champion ? `${number(0x06)}:${String(number(0x08)).padStart(2, '0')}:${String(number(0x0a)).padStart(2, '0')}` : '-'],
      ['LINK BATTLES', won || lost ? `${won} won, ${lost} lost` : '-'],
      ['TRADES', String(number(0x20) || '-')], ['POKéBLOCKS', String(number(0x1e) || '-')], ['CONTESTS', String(number(0x1c) || '-')],
      ['BATTLE POINTS', String(m.u16[(at + 0x58) >> 1] || '-')],
    ];
    rows.forEach(([label, value], n) => this.row(g, m, label, value, 84 + n * 68));
  }

  private shelf(g: G, m: CardMemory, save: number, pixel: BackgroundPixel, settled: boolean): void {
    g.fillStyle = PANEL;
    slab(g, LEFT, 296, (RIGHT + room.list) - LEFT, 300);
    this.say(g, m, 'BADGES', LEFT + 52, 306, 2, FAINT);
    let earned = 0;
    for (let n = 0; n < BADGES; n++) {
      const flag = FIRST_BADGE + n, won = ((m.u8[save + FLAGS + (flag >> 3)] ?? 0) >> (flag & 7)) & 1, x = LEFT + 60 + (n % 4) * 102, y = 356 + Math.floor(n / 4) * 112;
      g.fillStyle = 'rgba(9, 13, 24, 0.55)';
      g.beginPath(); g.arc(x + 40, y + 44, 44, 0, Math.PI * 2); g.fill();
      if (!won) { this.say(g, m, String(n + 1), x + 40 - this.font.width(m.u8, m.rom, String(n + 1)), y + 28, 2, '#4a5975'); continue; }
      earned++;
      const badge = this.badge(m, n, pixel, settled);
      g.imageSmoothingEnabled = false;
      g.drawImage(badge, x + 8, y + 12, 64, 64);
    }
    const text = `${earned} of ${BADGES}`;
    this.say(g, m, text, (RIGHT + room.list) - 18 - this.font.width(m.u8, m.rom, text) * 2, 306, 2, INK);
  }

  private badge(m: CardMemory, n: number, pixel: BackgroundPixel, settled: boolean): HTMLCanvasElement {
    const known = this.badges.get(n);
    if (known) return known;
    const { left, top, step, size } = BADGE, out = Object.assign(document.createElement('canvas'), { width: size, height: size }), image = new ImageData(size, size), px = new Uint32Array(image.data.buffer);
    for (let i = 0; i < px.length; i++) { const c = pixel(3, left + n * step + (i % size), top + Math.floor(i / size)); if (c) px[i] = this.trueColour(m.u16[(m.wram + UNFADED) / 2 + c] ?? 0); }
    out.getContext('2d')?.putImageData(image, 0, 0);
    // While the screen fades in, the game may still be loading its pictures.
    if (settled && px.some((c) => c)) this.badges.set(n, out);
    return out;
  }

  private trueColour(c: number): number { return (0xff000000 | (Math.round(((c >> 10) & 31) * 8.226) << 16) | (Math.round(((c >> 5) & 31) * 8.226) << 8) | Math.round((c & 31) * 8.226)) >>> 0; }

  private hero(g: G, black: Black, slot: 'boy' | 'girl', now: number): void {
    if (this.figure?.key !== slot) {
      const image = black.pose(slot);
      if (!image) return;
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      canvas.getContext('2d')?.putImageData(image, 0, 0);
      this.figure = { key: slot, canvas };
    }
    const { canvas } = this.figure, size = 5, high = canvas.height * size * (1 + Math.sin(now / 700) * 0.006);
    g.fillStyle = 'rgba(11, 18, 48, 0.4)';
    g.beginPath(); g.ellipse(190, 490, 110, 16, 0, 0, Math.PI * 2); g.fill();
    g.imageSmoothingEnabled = false;
    g.drawImage(canvas, 190 - (canvas.width * size) / 2, 494 - high, canvas.width * size, high);
  }

  private row(g: G, m: CardMemory, label: string, value: string, y: number): void {
    g.fillStyle = PANEL;
    slab(g, LEFT, y, (RIGHT + room.list) - LEFT, 58);
    g.fillStyle = ACCENT;
    edge(g, LEFT, y, 6, 58);
    this.say(g, m, label, LEFT + 28, y + 12, 2, FAINT);
    this.say(g, m, value, (RIGHT + room.list) - 18 - this.font.width(m.u8, m.rom, value) * 2, y + 12, 2, INK);
  }

  private star(g: G, x: number, y: number, won: boolean): void {
    g.fillStyle = won ? '#ffd45a' : 'rgba(255, 255, 255, 0.14)';
    g.beginPath();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 5 : 12, a = (k * Math.PI) / 5 - Math.PI / 2; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    g.fill();
  }

  private say(g: G, m: CardMemory, text: string, x: number, y: number, size: number, colour: string): number { return this.font.write(g, m.u8, m.rom, text, x, y, size, colour); }
}
