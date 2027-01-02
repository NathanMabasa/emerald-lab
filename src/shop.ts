import type { Pack } from './pack';
import { ITEMS, ITEM_SIZE, MOVE_NAME, MOVE_NAMES, words } from './party';
import { type Paper, Pen } from './pen';
import { taps } from './taps';
import { ACCENT, type BackgroundPixel, DARK_FAINT, DARK_INK, FAINT, H, INK, ON_LIGHT, PANEL, TALL, W, WIDE, Windows, edge, room, slab, stage } from './windows';

/** Draws a shop's shelves over the game's own, which keeps running underneath and still takes the money. */
export interface ShopMemory extends Paper { save: number; settings: number; oam: number; vram: number }
type G = CanvasRenderingContext2D;
interface Ware { id: number; name: string; about: string; price: number }

const LIST = 0x39f68, KIND = 0x39f6f, COUNT = 0x39f6c, STATE = 0x39f70, ROW_AT = 0x2006, SCROLL_AT = 0x2008, MONEY = 0x490, SCRAMBLE = 0xac;
const PRICE = 16, ABOUT = 20, DECORATIONS = 0x5a5c08, DECORATION = 32, LEAVE = 377, FIRST_TM = 289, TAUGHT = 0x616040;
// Where the game centres the picture of whatever is chosen: ready-made pictures, then ones built from the furniture itself. And the sizes a sprite can have, by shape.
const PICTURES = [[24, 88], [20, 84]] as const, SHAPES: number[][][] = [[[8, 8], [16, 16], [32, 32], [64, 64]], [[16, 8], [32, 8], [32, 16], [64, 32]], [[8, 16], [8, 32], [16, 32], [32, 64]]];
const NEWS = 0x2b50, NEWS_COUNT = 16, SLATEPORT = 1, NEWS_ON = 2, FIRST_VITAMIN = 63, LAST_VITAMIN = 71;
const SPLIT = 412, LEFT = 470, RIGHT = 930, ROWS = 8, ROW = 60, STEP = 68, LIST_TOP = 78;
// Questions open above the shelves on the right; what the shopkeeper says takes the bottom, inside a frame.
const FRONT = 15, FRAME = 14, SAID_FROM = 112, ASKED_FROM = 112;

export class Shop {
  private readonly pen = new Pen();
  private readonly windows = new Windows();
  private readonly picture = document.createElement('canvas');
  private shown = -1;
  private changedAt = 0;
  private seen = 0;
  private scroll = 0;

  /** Returns false to leave the game's own screen showing. */
  draw(g: G, m: ShopMemory, pack: Pack, pixel: BackgroundPixel, colours: Uint32Array, fade: number, now: number): boolean {
    const { u8, u16, u32, wram, rom, save, settings } = m, { pen } = this, state = (u32[(wram + STATE) >> 2] ?? 0) - 0x02000000, list = (u32[(wram + LIST) >> 2] ?? 0) - 0x08000000;
    if (state <= 0 || state & 3 || state + ROW_AT >= 0x40000 || list <= 0 || list >= 0x1000000) return false;
    const count = u16[(wram + COUNT) >> 1] ?? 0, decorations = u8[wram + KIND] !== 0, chosen = Math.min(count, (u16[(wram + state + ROW_AT) >> 1] ?? 0) + (u16[(wram + state + SCROLL_AT) >> 1] ?? 0));
    const ware = (n: number) => (n < count ? this.ware(m, u16[(rom + list) / 2 + n] ?? 0, decorations) : null), here = ware(chosen), fresh = now - this.seen > 500;
    if (fresh || chosen !== this.shown) { this.shown = chosen; this.changedAt = now; }
    if (fresh) this.scroll = chosen;
    this.scroll += (chosen - this.scroll) * Math.min(1, Math.min(100, now - this.seen) / 70);
    this.seen = now;
    const talking = this.talking(pixel);
    g.save();
    stage(g, '#2f8f7a', SPLIT, TALL, now);
    pen.say(g, m, 'MONEY', 24, 18, 2, INK);
    pen.right(g, m, `$${((u32[(save + MONEY) >> 2] ?? 0) ^ (u32[(settings + SCRAMBLE) >> 2] ?? 0)).toLocaleString('en-US')}`, 380, 18, INK);
    const enter = 1 - (1 - Math.min(1, (now - this.changedAt) / 200)) ** 3, float = Math.sin(now / 620) * 5;
    g.save();
    g.globalAlpha = enter;
    g.fillStyle = 'rgba(11, 18, 48, 0.4)';
    g.beginPath(); g.ellipse(196, 294, 84 - float, 13, 0, 0, Math.PI * 2); g.fill();
    g.imageSmoothingEnabled = false;
    if (here && decorations) this.furniture(g, m, colours, float + (1 - enter) * 18);
    else g.drawImage(pack.icon(m, here?.id ?? LEAVE), 100, 88 + float + (1 - enter) * 18, 192, 192);
    g.restore();
    pen.say(g, m, here?.name ?? 'LEAVE', 24, 326, 3, INK);
    if (!talking) {
      pen.lines(g, m, here?.about ?? 'Go back to the counter.', 24, 390, 34);
      if (here && !decorations) { const end = pen.say(g, m, 'IN BAG', 24, 588, 2, FAINT); pen.say(g, m, String(pack.held(m, here.id)), end + 12, 588, 2, INK); }
    }
    pen.say(g, m, 'FOR SALE', LEFT, 24, 2, INK);
    this.shelves(g, m, pack, ware, count, chosen, decorations);
    const across = W / 8, solid = new Uint8Array(across * (H / 8)).fill(1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = pixel(0, x, y); if (c >> 4 !== FRONT || !(c & 15)) solid[(y >> 3) * across + (x >> 3)] = 0; }
    this.windows.draw(g, (bg, x, y) => (solid[(y >> 3) * across + (x >> 3)] && (y >= SAID_FROM ? talking : x >= ASKED_FROM) ? pixel(bg, x, y) : 0), 0, FRONT, 'number');
    pen.dim(g, fade);
    g.restore();
    return true;
  }

  private shelves(g: G, m: ShopMemory, pack: Pack, ware: (n: number) => Ware | null, count: number, chosen: number, decorations: boolean): void {
    const { pen } = this, end = RIGHT + room.list, total = count + 1, first = Math.max(0, Math.min(total - ROWS, this.scroll - (ROWS - 1) / 2));
    g.save();
    g.beginPath(); g.rect(SPLIT, LIST_TOP - 6, WIDE + room.list - SPLIT, ROWS * STEP + 6); g.clip();
    for (let n = Math.floor(first); n < Math.min(total, first + ROWS + 1); n++) {
      const item = ware(n), here = n === chosen, y = LIST_TOP + (n - first) * STEP, x = LEFT - (here ? 16 : 0) - (n - first) * 5, under = here ? ON_LIGHT : undefined;
      g.fillStyle = here ? INK : PANEL;
      slab(g, x, y, end - x, ROW);
      taps.line(`ware ${n}`, n, chosen, x, y, end - x, ROW);
      g.fillStyle = here ? ACCENT : '#3fb59b';
      edge(g, x, y, 8, ROW);
      g.imageSmoothingEnabled = false;
      if (!item || !decorations) g.drawImage(pack.icon(m, item?.id ?? LEAVE), x + 22, y + 6, 48, 48);
      pen.say(g, m, item?.name ?? 'LEAVE', x + (item && decorations ? 30 : 82), y + 14, 2, item ? here ? DARK_INK : INK : here ? DARK_FAINT : FAINT, under);
      if (item) pen.right(g, m, `$${item.price.toLocaleString('en-US')}`, end - 18, y + 14, here ? DARK_INK : INK, under);
    }
    g.restore();
    if (total <= ROWS) return;
    const tall = ROWS * STEP - 8;
    g.fillStyle = PANEL;
    g.fillRect(940 + room.list, LIST_TOP, 8, tall);
    g.fillStyle = ACCENT;
    g.fillRect(940 + room.list, LIST_TOP + (tall * first) / total, 8, (tall * ROWS) / total);
  }

  private ware(m: ShopMemory, id: number, decoration: boolean): Ware {
    const { u8, u16, rom } = m;
    if (decoration) { const at = DECORATIONS + id * DECORATION; return { id, name: words(u8, rom + at + 1, 16), about: this.pen.pointed(m, at + 0x18, 120), price: u16[(rom + at + 0x14) >> 1] ?? 0 }; }
    const at = ITEMS + id * ITEM_SIZE, move = id >= FIRST_TM ? u16[(rom + TAUGHT) / 2 + id - FIRST_TM] ?? 0 : 0, name = words(u8, rom + at, 14);
    return { id, name: move ? `${name} ${words(u8, rom + MOVE_NAMES + move * MOVE_NAME, MOVE_NAME)}` : name, about: this.pen.pointed(m, at + ABOUT, 120), price: (u16[(rom + at + PRICE) >> 1] ?? 0) >> (this.halfPrice(m, id) ? 1 : 0) };
  }

  /** The vitamin seller in Slateport halves every price while the television is reporting the sale. */
  private halfPrice({ u8, save }: ShopMemory, id: number): boolean {
    if (id < FIRST_VITAMIN || id > LAST_VITAMIN || u8[save + 4] !== 0 || u8[save + 5] !== 1) return false;
    for (let n = 0; n < NEWS_COUNT; n++) if (u8[save + NEWS + n * 4] === SLATEPORT && u8[save + NEWS + n * 4 + 1] === NEWS_ON) return true;
    return false;
  }

  private talking(pixel: BackgroundPixel): boolean {
    for (let y = SAID_FROM; y < SAID_FROM + 12; y++) if (pixel(0, W / 2, y) >> 4 === FRAME) return true;
    return false;
  }

  /** The game builds a picture of each decoration as it is chosen, so that one is borrowed from the screen. */
  private furniture(g: G, { u8, u16, oam, vram }: ShopMemory, colours: Uint32Array, lift: number): void {
    for (let n = 0; n < 128; n++) {
      const at = (oam >> 1) + n * 4, a = u16[at] ?? 0, b = u16[at + 1] ?? 0, c = u16[at + 2] ?? 0, [wide = 0, tall = 0] = SHAPES[a >> 14]?.[b >> 14] ?? [];
      if ((a & 0x300) === 0x200 || !wide || !PICTURES.some(([x, y]) => (((b & 511) + wide / 2) & 511) === x && (((a & 255) + tall / 2) & 255) === y)) continue;
      const image = new ImageData(wide, tall), px = new Uint32Array(image.data.buffer);
      let left = wide, right = 0, top = tall, bottom = 0;
      for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) {
        const pair = u8[vram + 0x10000 + ((c & 0x3ff) + (y >> 3) * (wide / 8) + (x >> 3)) * 32 + (y & 7) * 4 + ((x & 7) >> 1)] ?? 0, v = x & 1 ? pair >> 4 : pair & 15;
        if (!v) continue;
        px[y * wide + x] = colours[256 + (c >> 12) * 16 + v] ?? 0;
        left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
      }
      if (right <= left) return;
      this.picture.width = wide; this.picture.height = tall;
      this.picture.getContext('2d')?.putImageData(image, 0, 0);
      const w = right - left, h = bottom - top, size = Math.min(8, 230 / w, 190 / h);
      g.drawImage(this.picture, left, top, w, h, 196 - (w * size) / 2, 282 + lift - h * size, w * size, h * size);
      return;
    }
  }
}
