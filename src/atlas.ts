import { words } from './party';
import { type Paper, Pen } from './pen';
import { toPlace } from './reach';
import { taps } from './taps';
import { ACCENT, DARK_INK, FAINT, H, INK, NIGHT, ON_LIGHT, PANEL, TALL, W, WIDE, edge, flood, room, slab } from './windows';

/** Draws the map of Hoenn over the game's own, both for flying and in the PokéNav. The game keeps the cursor and decides where a Pokemon can land. */
export interface AtlasMemory extends Paper { io: number; vram: number; oam: number }
type G = CanvasRenderingContext2D;

const REGION = 0x3a144, KIND = 2, NAME = 4, CURSOR = 0x54, CLOSE = 0x78, LANDS = new Set([2, 4]), UNFADED = 0x37714;
const COLUMNS = 28, ROWS = 15, FIRST = { x: 1, y: 2 }, CELL = 8, HEADER = 84, REDRAW = 200, SETTLES = 70, ICON = { bank: 2, reach: 0.75, most: 16 };

export class Atlas {
  private readonly pen = new Pen();
  private readonly map = Object.assign(document.createElement('canvas'), { width: W, height: H });
  private drawnAt = -Infinity;
  private rest = '';
  private restedAt = 0;

  /** Returns false to leave the game's own screen showing, as it must for the close view with its list of landmarks. */
  draw(g: G, m: AtlasMemory, flying: boolean, fade: number, now: number): boolean {
    const { u8, u16, u32, wram } = m, at = (u32[(wram + REGION) >> 2] ?? 0) - 0x02000000 + wram;
    if (at <= wram || at >= wram + 0x40000 || u8[at + CLOSE]) return false;
    const x = (u16[(at + CURSOR) >> 1] ?? 0) - FIRST.x, y = (u16[(at + CURSOR + 2) >> 1] ?? 0) - FIRST.y;
    if (x < 0 || x >= COLUMNS || y < 0 || y >= ROWS) return false;
    const rest = `${x} ${y}`, lands = flying && LANDS.has(u8[at + KIND] ?? 0);
    if (rest !== this.rest) { this.rest = rest; this.restedAt = now; }
    taps.rest = rest;
    taps.settling = now - this.restedAt < SETTLES;
    const icons = this.sprites(m);
    if (now - this.drawnAt > REDRAW) { this.drawnAt = now; this.paint(m, icons); }
    const whole = WIDE + room.left + room.right, size = Math.min((whole - 24) / (COLUMNS * CELL), (TALL - HEADER - 12) / (ROWS * CELL)), wide = COLUMNS * CELL * size, tall = ROWS * CELL * size, left = (whole - wide) / 2 - room.left, top = HEADER, cell = CELL * size;
    flood(g, NIGHT);
    g.fillStyle = ACCENT;
    g.fillRect(left - 4, top - 4, wide + 8, tall + 8);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.map, FIRST.x * CELL, FIRST.y * CELL, COLUMNS * CELL, ROWS * CELL, left, top, wide, tall);
    for (let n = 0; n < COLUMNS * ROWS; n++) this.spot(n % COLUMNS, Math.floor(n / COLUMNS), x, y, left, top, cell, 0, lands);
    if (flying) for (const icon of icons) if (icon.bank === ICON.bank) for (let dx = 0; dx < icon.wide / CELL; dx++) for (let dy = 0; dy < icon.tall / CELL; dy++) this.spot(icon.x / CELL + dx - FIRST.x, icon.y / CELL + dy - FIRST.y, x, y, left, top, cell, ICON.reach, lands);
    const swell = 3 + Math.sin(now / 160) * 2, cx = left + x * cell, cy = top + y * cell;
    for (const [colour, line] of [['#172036', 9], ['#ffffff', 4]] as const) { g.strokeStyle = colour; g.lineWidth = line; g.strokeRect(cx - swell, cy - swell, cell + swell * 2, cell + swell * 2); }
    this.header(g, m, words(u8, at + NAME, 20), flying, lands);
    this.pen.dim(g, fade);
    return true;
  }

  private spot(column: number, row: number, x: number, y: number, left: number, top: number, cell: number, more: number, lands: boolean): void {
    const next = toPlace(x, y, column, row);
    if (next === 'A' && !lands) return;
    // Landing somewhere leaves the map at once, so the first tap points and the second one goes.
    taps.add(`place ${column} ${row}`, left + (column - more) * cell, top + (row - more) * cell, cell * (1 + more * 2), cell * (1 + more * 2), next, true);
  }

  private header(g: G, m: AtlasMemory, name: string, flying: boolean, lands: boolean): void {
    const right = WIDE + room.right - 24, button = 210, x = 110 - room.left / 2;
    g.fillStyle = PANEL;
    slab(g, x, 12, right - x - button - 16, 56);
    g.fillStyle = ACCENT;
    edge(g, x, 12, 8, 56);
    this.pen.say(g, m, name || 'HOENN', x + 32, 16, 3, name ? INK : FAINT);
    const ready = !flying || lands;
    g.fillStyle = ready ? INK : PANEL;
    slab(g, right - button, 12, button, 56);
    g.fillStyle = ready ? ACCENT : '#5a6883';
    edge(g, right - button, 12, 8, 56);
    this.pen.middle(g, m, flying ? 'FLY HERE' : 'LOOK CLOSER', right - button / 2 + 4, 24, 2, ready ? DARK_INK : FAINT, ready ? ON_LIGHT : undefined);
    if (ready) taps.add('go', right - button, 4, button + 24, 72, 'A');
  }

  /** Towns and the player. Anything wider is the banner of the game's own screen. */
  private sprites({ u16, oam }: AtlasMemory): { x: number; y: number; wide: number; tall: number; tile: number; bank: number }[] {
    const SIZES = [[[8, 8], [16, 16], [32, 32], [64, 64]], [[16, 8], [32, 8], [32, 16], [64, 32]], [[8, 16], [8, 32], [16, 32], [32, 64]]] as const, out = [];
    for (let n = 1; n < 128; n++) {
      const at = (oam >> 1) + n * 4, a = u16[at] ?? 0, b = u16[at + 1] ?? 0, c = u16[at + 2] ?? 0, size = SIZES[a >> 14]?.[b >> 14];
      if (a & 0x300 || !size || size[0] > ICON.most || (a & 255) >= H || (b & 511) >= W) continue;
      out.push({ x: b & 511, y: a & 255, wide: size[0], tall: size[1], tile: c & 1023, bank: c >> 12 });
    }
    return out;
  }

  /** The land is one stretched layer, so it is read here at its own size, with the towns and the player on top. */
  private paint(m: AtlasMemory, icons: ReturnType<Atlas['sprites']>): void {
    const { u8, u16, wram, vram, io } = m, control = u16[(io >> 1) + 6] ?? 0, tiles = vram + ((control >> 2) & 3) * 0x4000, grid = vram + ((control >> 8) & 31) * 0x800, across = 16 << (control >> 14);
    const image = new ImageData(W, H), px = new Uint32Array(image.data.buffer);
    const colour = (n: number) => { const c = u16[((wram + UNFADED) >> 1) + n] ?? 0; return (0xff000000 | (((c >> 10) & 31) << 19) | (((c >> 5) & 31) << 11) | ((c & 31) << 3)) >>> 0; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px[y * W + x] = colour(u8[tiles + (u8[grid + (y >> 3) * across + (x >> 3)] ?? 0) * 64 + (y & 7) * 8 + (x & 7)] ?? 0);
    for (const { x, y, wide, tall, tile, bank } of [...icons].reverse()) for (let dy = 0; dy < tall; dy++) for (let dx = 0; dx < wide; dx++) {
      const pair = u8[vram + 0x10000 + (tile + (dy >> 3) * (wide >> 3) + (dx >> 3)) * 32 + (dy & 7) * 4 + ((dx & 7) >> 1)] ?? 0, v = dx & 1 ? pair >> 4 : pair & 15;
      if (v && x + dx < W && y + dy < H) px[(y + dy) * W + x + dx] = colour(256 + bank * 16 + v);
    }
    this.map.getContext('2d')?.putImageData(image, 0, 0);
  }
}
