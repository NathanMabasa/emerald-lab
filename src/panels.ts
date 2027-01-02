/** Dark battle panels. The game's own words, bars and cursor are kept; only the boxes behind them are redrawn. */
import { room } from './windows';

const W = 240, H = 160, SCALE = 4, TEXT_TOP = 112;
const WHITE = 0xfffaf6f2, CURSOR = 0xffffc45a, TRACK = 0xff3d3029;
// The experience bar is the last three rows of our own, taller health box.
const EXP_ROW = 34, EXP_LABEL = 0xff00e7ff, EXP_DARK = 0xff8a5a10;
const DARK = 0xff4a3f38;
const OURS = '#4aa8ff', THEIRS = '#ff5d6c';
// Two colours that together identify each of the game's health box palettes.
const BOX_MARK: readonly [number, number] = [0x6fff, 0x00e4], BAR_MARK: readonly [number, number] = [0x7fff, 0x3edf];

/** The thin tray under each trainer's row of balls wears the same colours as a health box. We draw the balls ourselves. */
const TRAY = 14;

export type Skin = 'box' | 'bar' | null;
interface Box { left: number; right: number; top: number; bottom: number }

export class Panels {
  private boxes = new Map<string, Box>();
  private strip: Box | null = null;
  private cursor: Box | null = null;
  private shown = { x: 0, y: 0, at: 0 };

  /** Where the arrow is, in the game's own pixels. */
  get arrow(): { left: number; top: number } | null { return this.cursor; }

  /** Draws one side's health boxes on a canvas of their own, one under the other. */
  lift(to: HTMLCanvasElement, from: HTMLCanvasElement, ours: boolean): void {
    const boxes = [...this.boxes].filter(([key, b]) => key.startsWith('ours') === ours && b.right - b.left > 80 && b.bottom - b.top > TRAY).map(([, b]) => b).sort((a, b) => a.top - b.top), g = to.getContext('2d');
    const wide = Math.max(0, ...boxes.map((b) => b.right - b.left)), tall = boxes.reduce((sum, b) => sum + b.bottom - b.top + 4, 0);
    to.hidden = !boxes.length;
    if (!g || !boxes.length) return;
    if (to.width !== wide * SCALE || to.height !== tall * SCALE) { to.width = wide * SCALE; to.height = tall * SCALE; to.style.setProperty('--wide', String(wide)); }
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.clearRect(0, 0, wide, tall);
    g.imageSmoothingEnabled = false;
    let y = 2;
    for (const b of boxes) {
      const w = b.right - b.left, h = b.bottom - b.top;
      g.drawImage(from, b.left, b.top, w, h, 0, y, w, h);
      y += h + 4;
    }
  }

  /** Set when the boxes sit on light plates, which need dark words. */
  light = false;

  begin(): void { this.boxes = new Map(); this.strip = null; this.cursor = null; }

  skin(u16: Uint16Array, unfadedRow: number): Skin {
    const is = ([a, b]: readonly [number, number]) => u16[unfadedRow + 2] === a && u16[unfadedRow + 7] === b;
    return is(BOX_MARK) ? 'box' : is(BAR_MARK) ? 'bar' : null;
  }

  /** The colour to use for one pixel of a health box, or 0 to let the panel show through. */
  health(skin: Skin, v: number, colour: number, x: number, y: number, spriteX: number, spriteY: number): number {
    if (skin === 'bar') return v === 1 || v === 3 || v === 6 ? (this.light ? TRACK : 0) : v === 2 || v === 4 ? 0xff6b5a4f : v === 5 ? TRACK : colour;
    if (v !== 6) {
      const key = `${spriteX + 32 < W / 2 ? 'theirs' : 'ours'}${spriteY}`, b = this.boxes.get(key);
      if (b) { b.left = Math.min(b.left, x); b.right = Math.max(b.right, x + 1); b.top = Math.min(b.top, y); b.bottom = Math.max(b.bottom, y + 1); }
      else this.boxes.set(key, { left: x, right: x + 1, top: y, bottom: y + 1 });
    }
    if (y - spriteY >= EXP_ROW && (v === 3 || v === 4)) return v === 4 && y - spriteY === EXP_ROW ? (this.light ? EXP_DARK : EXP_LABEL) : TRACK;
    if (this.light && v >= 9 && (colour & 255) > 200 && ((colour >> 8) & 255) > 180 && ((colour >> 16) & 255) < 110) return EXP_DARK;
    return v === 1 ? (this.light ? DARK : WHITE) : v >= 9 ? colour : 0;
  }

  /** Recolours the text layer. Returns the new pixels, with everything that was only box or frame left out. */
  text(read: (x: number, y: number) => number, allowed: Uint8Array, colours: Uint32Array, out: (i: number, colour: number) => void): void {
    const ink = new Uint16Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((allowed[y * W + x] ?? 0) & 1) ink[y * W + x] = read(x, y);
    // The cursor sits on its own tiles, which hold nothing but the arrow, its shadow and a white background.
    const pointer = new Uint8Array((W / 8) * (H / 8)).fill(1);
    ink.forEach((c, i) => { if (c !== 1 && c !== 7 && c !== 9) pointer[(i % W >> 3) + (Math.floor(i / W) >> 3) * (W / 8)] = 0; });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, c = ink[i] ?? 0;
      if (!c) continue;
      if (y >= TEXT_TOP) this.strip = { left: 0, right: W, top: Math.min(this.strip?.top ?? y, y), bottom: y + 1 };
      const arrow = pointer[(x >> 3) + (y >> 3) * (W / 8)] === 1;
      if (arrow && c === 9) {
        const k = this.cursor;
        this.cursor = k ? { left: Math.min(k.left, x), right: Math.max(k.right, x + 1), top: Math.min(k.top, y), bottom: Math.max(k.bottom, y + 1) } : { left: x, right: x + 1, top: y, bottom: y + 1 };
        out(i, CURSOR);
      } else if (c === 92 || c === 93) {
        const shade = colours[c] ?? 0, r = shade & 255, g = (shade >> 8) & 255, b = (shade >> 16) & 255;
        out(i, Math.max(r, g, b) - Math.min(r, g, b) > 40 ? shade : WHITE);
      } else if (c === 1 && !arrow) out(i, WHITE);
      else if (c > 1 && c < 6) out(i, colours[c] ?? 0);
      else if (y < TEXT_TOP) out(i, 0xeb2b1c15);
    }
  }

  draw(g: CanvasRenderingContext2D, now: number, fade: number, apart = false): void {
    if (apart) return;
    g.save();
    g.scale(SCALE, SCALE);
    for (const [key, b] of this.boxes) this.box(g, b, key.startsWith('ours'));
    if (this.strip) this.message(g, this.strip, now);
    if (fade < 0.97 && this.strip) { g.fillStyle = `rgba(0, 0, 0, ${1 - fade})`; g.fillRect(-room.left / SCALE, this.strip.top, W + (room.left + room.right) / SCALE, this.strip.bottom - this.strip.top); }
    g.restore();
  }

  private box(g: CanvasRenderingContext2D, { left, right, top, bottom }: Box, ours: boolean): void {
    const lean = 5, x0 = left - 3, x1 = right + 4, shape = (dx: number, dy: number) => {
      g.beginPath();
      g.moveTo(x0 + lean + dx, top + dy); g.lineTo(x1 + dx, top + dy); g.lineTo(x1 - lean + dx, bottom + 1 + dy); g.lineTo(x0 + dx, bottom + 1 + dy);
      g.closePath();
    };
    g.fillStyle = 'rgba(0, 0, 0, 0.28)';
    shape(1.5, 1.5);
    g.fill();
    const fill = g.createLinearGradient(0, top, 0, bottom);
    fill.addColorStop(0, 'rgba(38, 45, 62, 0.95)');
    fill.addColorStop(1, 'rgba(15, 19, 29, 0.95)');
    g.fillStyle = fill;
    shape(0, 0);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = ours ? OURS : THEIRS;
    g.beginPath();
    if (ours) { g.moveTo(x1 - 1.5, top); g.lineTo(x1, top); g.lineTo(x1 - lean, bottom + 1); g.lineTo(x1 - lean - 1.5, bottom + 1); } else { g.moveTo(x0 + lean, top); g.lineTo(x0 + lean + 1.5, top); g.lineTo(x0 + 1.5, bottom + 1); g.lineTo(x0, bottom + 1); }
    g.fill();
    g.fillStyle = 'rgba(255, 255, 255, 0.12)';
    g.fillRect(x0, top, x1 - x0, 0.5);
    g.restore();
  }

  private message(g: CanvasRenderingContext2D, { top, bottom }: Box, now: number): void {
    const fill = g.createLinearGradient(0, TEXT_TOP, 0, H);
    fill.addColorStop(0, '#242b3b');
    fill.addColorStop(1, '#0e121b');
    g.fillStyle = fill;
    g.fillRect(-room.left / SCALE, top, W + (room.left + room.right) / SCALE, bottom - top);
    if (top <= TEXT_TOP + 1) {
      const line = g.createLinearGradient(0, 0, W, 0);
      line.addColorStop(0, OURS);
      line.addColorStop(1, 'rgba(74, 168, 255, 0.1)');
      g.fillStyle = line;
      g.fillRect(0, top, W, 0.75);
    }
    const c = this.cursor;
    if (!c || c.top < TEXT_TOP) return;
    const x = c.left - 2, y = (c.top + c.bottom) / 2 - 7.5, wide = c.left >= 120 ? 52 : 66;
    if (this.shown.x !== x || this.shown.y !== y) this.shown = { x, y, at: now };
    const grow = 1 - (1 - Math.min(1, (now - this.shown.at) / 140)) ** 2;
    g.globalAlpha = 0.35 + grow * 0.65;
    g.fillStyle = 'rgba(74, 168, 255, 0.26)';
    g.beginPath();
    g.roundRect(x, y, wide * (0.85 + grow * 0.15), 15, 3);
    g.fill();
    g.strokeStyle = `rgba(120, 196, 255, ${0.65 + Math.sin(now / 320) * 0.2})`;
    g.lineWidth = 0.6;
    g.stroke();
    g.globalAlpha = 1;
  }
}
