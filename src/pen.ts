import type { Figure } from './black';
import { Font } from './font';
import { words } from './party';
import { ACCENT, DARK_INK, FAINT, INK, ON_LIGHT, PANEL, TALL, WIDE, edge, slab } from './windows';

type G = CanvasRenderingContext2D;
export interface Paper { u8: Uint8Array; u16: Uint16Array; u32: Uint32Array; wram: number; iwram: number; rom: number }

/** Lettering, rows and pictures in our menu style, using the lettering on the player's cartridge. */
export class Pen {
  private readonly font = new Font();
  private readonly pictures = new Map<string, HTMLCanvasElement>();

  say(g: G, m: Paper, text: string, x: number, y: number, size: number, colour: string, shadow?: string): number { return this.font.write(g, m.u8, m.rom, text, x, y, size, colour, shadow); }

  width(m: Paper, text: string, size: number): number { return this.font.width(m.u8, m.rom, text) * size; }

  right(g: G, m: Paper, text: string, x: number, y: number, colour: string, shadow?: string): void { this.say(g, m, text, x - this.width(m, text, 2), y, 2, colour, shadow); }

  middle(g: G, m: Paper, text: string, x: number, y: number, size: number, colour: string, shadow?: string): void { this.say(g, m, text, x - this.width(m, text, size) / 2, y, size, colour, shadow); }

  lines(g: G, m: Paper, text: string, x: number, y: number, step = 34): void { text.split('\n').forEach((line, n) => this.say(g, m, line, x, y + n * step, 2, INK)); }

  chip(g: G, m: Paper, text: string, x: number, y: number, colour: string): number {
    const wide = this.width(m, text, 2) + 16;
    g.fillStyle = colour;
    g.fillRect(x, y, wide, 26);
    this.say(g, m, text, x + 9, y - 2, 2, INK);
    return wide;
  }

  tab(g: G, m: Paper, text: string, x: number, y: number, wide: number, here: boolean): void {
    g.fillStyle = here ? INK : PANEL;
    slab(g, x, y, wide, 44);
    g.fillStyle = here ? ACCENT : '#5a6883';
    edge(g, x, y, 6, 44);
    this.middle(g, m, text, x + wide / 2 + 4, y + 6, 2, here ? DARK_INK : FAINT, here ? ON_LIGHT : undefined);
  }

  /** One labelled fact on a slanted panel. */
  row(g: G, m: Paper, label: string, value: string, x: number, y: number, right: number, here = false): void {
    g.fillStyle = here ? INK : PANEL;
    slab(g, x, y, right - x, 50);
    g.fillStyle = ACCENT;
    edge(g, x, y, 6, 50);
    this.say(g, m, label, x + 28, y + 8, 2, here ? '#5a6883' : FAINT, here ? ON_LIGHT : undefined);
    this.right(g, m, value, right - 18, y + 8, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
  }

  pointed(m: Paper, at: number, limit: number): string {
    const from = (m.u32[(m.rom + at) >> 2] ?? 0) - 0x08000000;
    return from > 0 && from < 0x1000000 ? words(m.u8, m.rom + from, limit) : '';
  }

  dim(g: G, fade: number): void {
    if (fade >= 0.97) return;
    g.fillStyle = `rgba(0, 0, 0, ${1 - Math.max(0, fade)})`;
    g.fillRect(0, 0, WIDE, TALL);
  }

  /** A Pokemon standing at a point, no bigger than the room it is given. A flat colour turns it into a silhouette. */
  stand(g: G, key: string, figure: Figure, x: number, foot: number, size: number, flat?: string): void {
    const wide = figure.right - figure.left, tall = figure.bottom - figure.top;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.picture(`${key}${flat ?? ''}`, figure, flat), figure.left, figure.top, wide, tall, x - (wide * size) / 2, foot - tall * size, wide * size, tall * size);
  }

  private picture(key: string, figure: Figure, flat?: string): HTMLCanvasElement {
    const known = this.pictures.get(key);
    if (known) return known;
    const out = Object.assign(document.createElement('canvas'), { width: 96, height: 96 }), image = new ImageData(96, 96), { colours } = figure, g = out.getContext('2d');
    new Uint32Array(image.data.buffer).set(Uint32Array.from(figure.px, (v) => (v ? (0xff000000 | ((colours[v * 4 + 2] ?? 0) << 16) | ((colours[v * 4 + 1] ?? 0) << 8) | (colours[v * 4] ?? 0)) >>> 0 : 0)));
    g?.putImageData(image, 0, 0);
    if (g && flat) { g.globalCompositeOperation = 'source-in'; g.fillStyle = flat; g.fillRect(0, 0, 96, 96); }
    this.pictures.set(key, out);
    return out;
  }
}
