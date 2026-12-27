import { Font } from './font';

/** Emerald's own start menu with ONLINE added, and SETTINGS for everything but the story. The other rows are the game's picture of them, so names, times and fades stay its own. */
type G = CanvasRenderingContext2D;
/** What the game's menu is doing: how many of its rows exist, which one is lit, and whether it is listening. */
export interface Menu { kind: number; item: number; ready: boolean }
export type Choice = number | 'online' | 'settings' | 'resume' | 'back';
interface Row { choice: Choice; from: number; tall: number; text?: string }
interface Source { u8: Uint8Array; rom: number; frame: number; pixel: (x: number, y: number) => number; colours: Uint32Array }

const WIDE = 240, TALL = 160, FIRST = 64, ROW = 32, LEFT = 8, RIGHT = 232, SMALL = 8;
const FRAMES = 0x50e87c, FRAME_SIZE = 0x120, FRAME_COLOURS = 0x50fefc, WHITE = 0xffffffff, DARKEN = 9 / 16;

export class StartMenu {
  private readonly font = new Font();
  private readonly paper = Object.assign(document.createElement('canvas'), { width: WIDE, height: TALL });
  private rows: Row[] = [];
  private at = 0;
  choice: Choice | null = null;
  open = false;

  /** resume is true when there is a place to go back to that the game's own save does not hold. Emerald's own OPTION stays in its START menu while playing, so one row here is enough. */
  begin({ kind, item }: Menu, resume: boolean, settings: boolean): void {
    const count = kind + 2, own: Row[] = Array.from({ length: count }, (_, n) => (kind ? { choice: n, from: n ? FIRST + (n - 1) * ROW : 0, tall: n ? ROW : FIRST } : { choice: n, from: n * ROW, tall: ROW }));
    if (kind && resume && own[0]) own[0].choice = 'resume';
    const options = own.pop();
    this.rows = [...(!kind && resume ? [{ choice: 'resume' as const, from: 0, tall: ROW, text: 'CONTINUE' }] : []), ...own, { choice: 'online', from: 0, tall: ROW, text: 'ONLINE' }, ...(settings ? [{ choice: 'settings' as const, from: 0, tall: ROW, text: 'SETTINGS' }] : options ? [options] : [])];
    const before = this.rows.findIndex((r) => r.choice === item);
    this.at = item && before > 0 ? before : 0;
    this.choice = null;
    this.open = true;
  }

  end(): void { this.open = false; this.choice = null; }

  press(button: string): void {
    if (!this.open || this.choice !== null) return;
    if (button === 'Up') this.at = Math.max(0, this.at - 1);
    if (button === 'Down') this.at = Math.min(this.rows.length - 1, this.at + 1);
    if (button === 'A' || button === 'Start') this.choice = this.rows[this.at]?.choice ?? null;
    if (button === 'B') this.choice = 'back';
  }

  /** A finger or click at a point of the picture, both from 0 to 1. */
  touch(x: number, y: number): void {
    if (this.choice !== null || x < LEFT / WIDE || x > RIGHT / WIDE || y < 0 || y > 1) return;
    let top = -this.scroll();
    const n = this.rows.findIndex((r) => { const here = y * TALL >= top && y * TALL < top + r.tall; top += r.tall; return here; });
    if (n < 0) return;
    this.at = n;
    this.press('A');
  }

  private scroll(): number { const end = this.rows.slice(0, this.at + 1).reduce((sum, r) => sum + r.tall, 0); return Math.max(0, end - TALL); }

  draw(out: G, source: Source): void {
    const g = this.paper.getContext('2d');
    if (!g) return;
    const { colours, pixel } = source, image = new ImageData(WIDE, TALL), px = new Uint32Array(image.data.buffer), backdrop = colours[0] ?? 0;
    const shaded = (c: number, lit: boolean) => (lit ? c : 0xff000000 | (Math.round(((c >> 16) & 255) * DARKEN) << 16) | (Math.round(((c >> 8) & 255) * DARKEN) << 8) | Math.round((c & 255) * DARKEN)) >>> 0;
    px.fill(backdrop);
    const words: { row: Row; y: number; lit: boolean }[] = [];
    // The game fades its colours itself. White is on every row, so it says how far along the fade is.
    const white = colours[0xfa] ?? WHITE, fade = [white & 255, (white >> 8) & 255, (white >> 16) & 255].map((v) => v / 255);
    let top = -this.scroll();
    this.rows.forEach((row, n) => {
      const lit = n === this.at, sample = row.text ? this.window(source, fade) : (x: number, y: number) => { const c = pixel(x, row.from + y); return c ? colours[c] ?? 0 : 0; };
      for (let y = Math.max(0, -top); y < row.tall && top + y < TALL; y++) for (let x = LEFT; x < RIGHT; x++) { const c = sample(x, y); if (c) px[(top + y) * WIDE + x] = shaded(c, lit); }
      if (row.text) words.push({ row, y: top, lit });
      top += row.tall;
    });
    g.putImageData(image, 0, 0);
    for (const { row, y, lit } of words) {
      const tint = (v: number) => `rgb(${fade.map((f) => Math.round(v * f * (lit ? 1 : DARKEN))).join(' ')})`;
      this.font.write(g, source.u8, source.rom, row.text ?? '', LEFT * 2, y + SMALL + 1, 1, tint(99), tint(214));
    }
    out.imageSmoothingEnabled = false;
    out.drawImage(this.paper, 0, 0, out.canvas.width, out.canvas.height);
  }

  /** The frame the player picked in Options, one row tall. */
  private window({ u8, rom, frame }: Source, fade: number[]): (x: number, y: number) => number {
    const tiles = rom + FRAMES + frame * FRAME_SIZE, paint = rom + FRAME_COLOURS + frame * 32, side = (v: number, size: number) => (v < SMALL ? 0 : v >= size - SMALL ? 2 : 1);
    return (x, y) => {
      const u = x - LEFT, across = side(u, RIGHT - LEFT), down = side(y, ROW), tint = (n: number, v: number) => Math.round(v * (fade[n] ?? 1));
      if (across === 1 && down === 1) return (0xff000000 | (tint(2, 255) << 16) | (tint(1, 255) << 8) | tint(0, 255)) >>> 0;
      const pair = u8[tiles + (down * 3 + across) * 32 + (y & 7) * 4 + ((u & 7) >> 1)] ?? 0, v = u & 1 ? pair >> 4 : pair & 15;
      if (!v) return 0;
      const c = (u8[paint + v * 2] ?? 0) | ((u8[paint + v * 2 + 1] ?? 0) << 8);
      return (0xff000000 | (tint(2, ((c >> 10) & 31) * 8.226) << 16) | (tint(1, ((c >> 5) & 31) * 8.226) << 8) | tint(0, (c & 31) * 8.226)) >>> 0;
    };
  }
}
