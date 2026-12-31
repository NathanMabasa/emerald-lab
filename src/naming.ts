import type { Black } from './black';
import type { Look } from './hero';
import { words } from './party';
import { type Paper, Pen } from './pen';
import { taps } from './taps';
import { ACCENT, DARK_INK, INK, ON_LIGHT, PANEL, TALL, WIDE, edge, flood, room, slab } from './windows';

/** The game's keyboard for names, with keys the size of a thumb. The game still moves its own cursor and keeps the name. */
const SCREEN = 0x39f94, NAME = 0x1800, PAGE = 0x1e22, CURSOR = 0x1e23, ASKS = 0x1e28, SPECIES = 0x1e34, SCREEN_SIZE = 0x1e38, SPRITES = 0x20630, SPRITE_SIZE = 0x44, NATIONAL_NUMBER = 0x31dc82;
/** Pages run symbols, capitals, small letters. The cartridge lists them the other way round. */
const KEYS = 0x58be40, PAGES = 3, ROWS = 4, ROW = 8, COLUMNS = [6, 8, 8], TURN = ['ABC', 'abc', '123'], END = 0xff, FOR_POKEMON = 3;
const LEFT = 40, TOP = 214, KEY = 88, TALL_KEY = 92, GAP = 8, SIDE = 176, SWAP = 0, RUB = 1, DONE = 2;

export class Naming {
  private readonly pen = new Pen();
  private paper: CanvasPattern | null = null;
  private readonly walker = Object.assign(document.createElement('canvas'), { width: 32, height: 32 });

  constructor(private readonly black: Black, private readonly look: Look) {}

  draw(g: CanvasRenderingContext2D, m: Paper, fade: number): boolean {
    const { u8, u16, u32, wram, rom } = m, held = (u32[(wram + SCREEN) >> 2] ?? 0) - 0x02000000, at = held + wram;
    if (held <= 0 || held + SCREEN_SIZE >= 0x40000) return false;
    const page = u8[at + PAGE] ?? 0, columns = COLUMNS[page], asks = (u32[(at + ASKS) >> 2] ?? 0) - 0x08000000 + rom, sprite = (wram + SPRITES + (u8[at + CURSOR] ?? 0) * SPRITE_SIZE) >> 1, x = u16[sprite + 0x17] ?? 0, y = u16[sprite + 0x18] ?? 0;
    if (!columns || asks < rom || asks >= rom + 0x1000000) return false;
    const { pen } = this, most = Math.min(12, u8[asks + 1] ?? 7), edgeRight = WIDE - 24 + room.list;
    this.back(g);
    pen.say(g, m, pen.pointed(m, asks + 8 - rom, 24), LEFT, 14, 3, INK);
    this.who(g, m, u8[asks + 2] ?? 0, u16[(at + SPECIES) >> 1] ?? 0);
    let count = 0;
    while (count < most && u8[at + NAME + count] !== END) count++;
    const cell = Math.min(56, 620 / most), from = 230;
    for (let n = 0; n < most; n++) {
      g.fillStyle = n === count ? '#ffd84a' : INK;
      g.fillRect(from + n * cell, 182, cell - 10, 5);
      if (n < count) pen.middle(g, m, words(u8, at + NAME + n, 1), from + n * cell + (cell - 10) / 2, 128, 3, INK);
    }
    const wide = (ROW * KEY) / columns;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < columns; c++) {
      const here = c === x && r === y, kx = LEFT + c * wide, ky = TOP + r * (TALL_KEY + GAP);
      g.fillStyle = here ? INK : PANEL;
      slab(g, kx, ky, wide - GAP, TALL_KEY);
      const text = words(u8, rom + KEYS + (PAGES - 1 - page) * ROWS * ROW + r * ROW + c, 1);
      if (text.trim()) pen.middle(g, m, text, kx + (wide - GAP) / 2 + 4, ky + 20, 3, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
      // Either way round the row comes back to the start, so the cursor takes the shorter way off the buttons.
      taps.add(`key ${page} ${r} ${c}`, kx, ky, wide - GAP, TALL_KEY, x >= columns ? c < columns / 2 ? 'Right' : 'Left' : c !== x ? c < x ? 'Left' : 'Right' : r !== y ? r < y ? 'Up' : 'Down' : 'A');
    }
    const sx = LEFT + ROW * KEY + 8, sw = Math.max(SIDE, edgeRight - sx), at2 = x >= columns ? y : -1;
    ([[SWAP, TURN[page] ?? '', 0, 1], [RUB, 'DELETE', 1, 1], [DONE, 'OK', 2, 2]] as const).forEach(([n, text, row, rows]) => {
      const by = TOP + row * (TALL_KEY + GAP), h = rows * TALL_KEY + (rows - 1) * GAP, here = at2 === n;
      g.fillStyle = here ? INK : n === DONE ? '#1f8a5b' : '#3a4869';
      slab(g, sx, by, sw, h);
      g.fillStyle = here ? '#ffd84a' : ACCENT;
      edge(g, sx, by, 8, h);
      pen.middle(g, m, text, sx + sw / 2 + 6, by + h / 2 - (n === DONE ? 28 : 16), n === DONE ? 3 : 2, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
      taps.add(`side ${n}`, sx, by, sw, h, n === SWAP ? 'Select' : n === RUB ? 'B' : at2 < 0 ? x < columns / 2 ? 'Left' : 'Right' : at2 === DONE ? 'A' : 'Down');
    });
    pen.dim(g, fade);
    return true;
  }

  private back(g: CanvasRenderingContext2D): void {
    this.paper ??= g.createPattern(this.black.sign('paper'), 'repeat');
    flood(g, '#fff');
    if (this.paper) { this.paper.setTransform(new DOMMatrix([3, 0, 0, 3, 0, 0])); g.fillStyle = this.paper; g.fillRect(-room.left, 0, WIDE + room.left + room.right, TALL); }
    const wash = g.createLinearGradient(0, 0, 0, TALL);
    wash.addColorStop(0, '#4fc48cd8'); wash.addColorStop(1, '#127a56ea');
    flood(g, wash);
    g.fillStyle = '#1c1f26'; g.fillRect(-room.left, 0, WIDE + room.left + room.right, 76);
    g.fillStyle = '#46d27c'; g.fillRect(-room.left, 76, WIDE + room.left + room.right, 6);
    g.imageSmoothingEnabled = false;
  }

  /** Whoever the name is for. */
  private who(g: CanvasRenderingContext2D, m: Paper, kind: number, species: number): void {
    if (kind === FOR_POKEMON) {
      const dex = species ? m.u16[(m.rom + NATIONAL_NUMBER + (species - 1) * 2) >> 1] ?? 0 : 0, figure = this.black.mon(dex, false, false);
      if (figure) this.pen.stand(g, `naming${dex}`, figure, 130, 204, Math.min(1.7, 116 / (figure.bottom - figure.top)));
      return;
    }
    const step = this.look.art === 'black' ? this.black.walker(this.look.slot, 'walk', 'down', 0) : null;
    if (!step) return;
    this.walker.getContext('2d')?.putImageData(step, 0, 0);
    g.drawImage(this.walker, 76, 92, 112, 112);
  }
}
