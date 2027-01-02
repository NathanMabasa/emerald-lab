import { Font } from './font';
import { ITEMS, ITEM_SIZE, LAST_ITEM, MOVES, MOVE_NAME, MOVE_NAMES, MOVE_SIZE, words } from './party';
import { ACCENT, type BackgroundPixel, DARK_FAINT, DARK_INK, FAINT, INK, ON_LIGHT, PANEL, TYPE_COLOURS, TYPE_NAMES, Windows, edge, flood, room, slab, stage } from './windows';
import { taps } from './taps';
import { unpack } from './world';

/** Draws the bag over the game's own, which keeps running underneath and still owns the cursor, the sorting and every choice. */
export interface BagMemory { u8: Uint8Array; u16: Uint16Array; wram: number; rom: number; save: number; settings: number }
interface Item { id: number; count: number; name: string; move: number; keep: boolean }
type G = CanvasRenderingContext2D;

const POCKET = 0x3ce5d, CURSORS = 0x3ce60, SCROLLS = 0x3ce6a, STATE = 0x3ce54, MOVING = 0x81a, LINES = 0x829, NOT_MOVING = 0xff;
const SCRAMBLE = 0xac, REGISTERED = 0x496, ICONS = 0x614410, ICON = 24, LEAVE = 377, KEEP = 24;
const FIRST_TM = 289, FIRST_HM = 339, LAST_HM = 346, TAUGHT = 0x616040;
const POCKETS = [
  { name: 'ITEMS', at: 0x560, room: 30, colour: '#3f78c4', badge: 13 },
  { name: 'POKé BALLS', at: 0x650, room: 16, colour: '#c2433f', badge: 4 },
  { name: 'TMs and HMs', at: 0x690, room: 64, colour: '#7a55b8', badge: 289 },
  { name: 'BERRIES', at: 0x790, room: 46, colour: '#4c9a4c', badge: 139 },
  { name: 'KEY ITEMS', at: 0x5d8, room: 30, colour: '#c08a22', badge: 260 },
] as const;
const FLOOR = 640, SPLIT = 412, ROWS = 8, ROW = 66, STEP = 71, LIST_TOP = 60;
// Where the game writes about the chosen item, and the colour numbers of its lettering there.
const NOTE = { left: 0, top: 104, wide: 112, tall: 48 }, NOTE_BANK = 1, NOTE_INK = 1, NOTE_SHADOW = 3;
// Pop-ups open on the right. Only a full-width message reaches this far left, and it covers the note.
const WINDOW_BANK = 15, SPEECH = { x: 20, y: 140 };

export class Pack {
  private readonly font = new Font();
  private readonly windows = new Windows();
  private readonly icons = new Map<number, HTMLCanvasElement>();
  private readonly slide = new Array<number>(ROWS).fill(0);
  private shown = '';
  private changedAt = 0;
  private pocket = 0;
  private turnedAt = 0;
  private turn = 1;
  private seen = 0;

  draw(g: G, m: BagMemory, pixel: BackgroundPixel, fade: number, now: number): boolean {
    const { u8, u16, wram } = m, pocket = u8[wram + POCKET] ?? 0, about = POCKETS[pocket];
    if (!about) return false;
    const passed = Math.min(100, now - this.seen), fresh = now - this.seen > 500;
    this.seen = now;
    if (fresh || pocket !== this.pocket) {
      this.turn = (pocket - this.pocket + POCKETS.length) % POCKETS.length <= 2 ? 1 : -1;
      this.turnedAt = fresh ? -Infinity : now;
      this.pocket = pocket;
    }
    const items = this.read(m, pocket), cursor = u16[(wram + CURSORS) / 2 + pocket] ?? 0, scroll = u16[(wram + SCROLLS) / 2 + pocket] ?? 0;
    const chosen = items[cursor + scroll], key = `${pocket}:${chosen?.id ?? LEAVE}`;
    if (key !== this.shown) { this.shown = key; this.changedAt = now; }
    const state = ((u8[wram + STATE] ?? 0) | ((u8[wram + STATE + 1] ?? 0) << 8) | ((u8[wram + STATE + 2] ?? 0) << 16)), moving = state ? u8[wram + state + MOVING] ?? NOT_MOVING : NOT_MOVING;
    // The game counts CLOSE BAG as a line, and leaves it out when the player has to pick something.
    const lines = state ? Math.min(items.length + 1, u8[wram + state + LINES + pocket] ?? 0) : items.length + 1;
    g.save();
    stage(g, about.colour, SPLIT, FLOOR, now);
    this.pockets(g, m, pocket);
    this.showcase(g, m, chosen, now);
    if (pixel(1, SPEECH.x, SPEECH.y) >> 4 !== WINDOW_BANK) this.note(g, pixel, chosen?.move ? 462 : 400);
    const arrive = 1 - (1 - Math.min(1, (now - this.turnedAt) / 220)) ** 3;
    g.save();
    g.globalAlpha = arrive;
    g.translate((1 - arrive) * 60 * this.turn, 0);
    this.say(g, m, about.name, 470, 12, 2, INK);
    for (let line = 0; line < ROWS && scroll + line < lines; line++) this.row(g, m, items[scroll + line], line, cursor, scroll, { chosen: line === cursor, moving: scroll + line === moving, colour: about.colour }, passed);
    this.track(g, scroll, lines);
    g.restore();
    this.windows.draw(g, pixel, 1, WINDOW_BANK, 'number');
    if (fade < 0.97) { flood(g, `rgba(0, 0, 0, ${1 - fade})`); }
    g.restore();
    return true;
  }

  private read(m: BagMemory, pocket: number): Item[] {
    const { u8, u16, rom, save, settings } = m, scramble = u16[(settings + SCRAMBLE) >> 1] ?? 0, items: Item[] = [], { at, room } = POCKETS[pocket] ?? POCKETS[0];
    for (let n = 0; n < room; n++) {
      const id = u16[(save + at) / 2 + n * 2] ?? 0;
      if (!id || id > LAST_ITEM) break;
      const from = rom + ITEMS + id * ITEM_SIZE, move = id >= FIRST_TM && id <= LAST_HM ? u16[(rom + TAUGHT) / 2 + id - FIRST_TM] ?? 0 : 0;
      items.push({ id, move, count: (u16[(save + at) / 2 + n * 2 + 1] ?? 0) ^ scramble, name: words(u8, from, 14), keep: (u8[from + KEEP] ?? 0) > 0 });
    }
    return items;
  }

  private pockets(g: G, m: BagMemory, open: number): void {
    POCKETS.forEach(({ badge }, n) => {
      const x = 22 + n * 74, here = n === open;
      g.fillStyle = here ? INK : 'rgba(13, 18, 31, 0.4)';
      slab(g, x, 16, 64, 52);
      taps.tab(`pocket ${n}`, n, open, x, 0, 74, 78);
      g.globalAlpha = here ? 1 : 0.55;
      g.imageSmoothingEnabled = false;
      g.drawImage(this.icon(m, badge), x + 10, 18, 48, 48);
      g.globalAlpha = 1;
    });
  }

  private showcase(g: G, m: BagMemory, item: Item | undefined, now: number): void {
    const enter = 1 - (1 - Math.min(1, (now - this.changedAt) / 200)) ** 3, float = Math.sin(now / 620) * 5;
    g.save();
    g.globalAlpha = enter;
    g.fillStyle = 'rgba(11, 18, 48, 0.4)';
    g.beginPath();
    g.ellipse(196, 312, 84 - float, 13, 0, 0, Math.PI * 2);
    g.fill();
    g.imageSmoothingEnabled = false;
    g.drawImage(this.icon(m, item?.id ?? LEAVE), 196 - 96, 106 + float + (1 - enter) * 18, 192, 192);
    g.restore();
    const name = item ? (item.move ? words(m.u8, m.rom + MOVE_NAMES + item.move * MOVE_NAME, MOVE_NAME) : item.name) : 'CLOSE BAG';
    this.say(g, m, name, 24, 338, 3, INK);
    if (!item?.move) return;
    const at = m.rom + MOVES + item.move * MOVE_SIZE, type = m.u8[at + 2] ?? 0, power = m.u8[at + 1] ?? 0, sure = m.u8[at + 3] ?? 0;
    const label = TYPE_NAMES[type] ?? '', wide = this.font.width(m.u8, m.rom, label) * 2 + 16;
    g.fillStyle = TYPE_COLOURS[type] ?? FAINT;
    g.fillRect(24, 392, wide, 26);
    this.say(g, m, label, 33, 390, 2, INK);
    const facts = [power > 1 ? `POWER ${power}` : '', sure ? `HITS ${sure}%` : '', `PP ${m.u8[at + 4] ?? 0}`].filter(Boolean).join('    ');
    this.say(g, m, facts, 24, 420, 2, FAINT);
  }

  /** Lifts whatever the game is saying about the item, so questions such as how many to toss still appear. */
  private note(g: G, pixel: BackgroundPixel, top: number): void {
    for (const [wanted, colour] of [[NOTE_SHADOW, 'rgba(0, 0, 0, 0.35)'], [NOTE_INK, INK]] as const) {
      g.fillStyle = colour;
      for (let y = 0; y < NOTE.tall; y++) for (let x = 0; x < NOTE.wide; x++) {
        const c = pixel(0, NOTE.left + x, NOTE.top + y);
        if (c >> 4 === NOTE_BANK && (c & 15) === wanted) g.fillRect(14 + x * 3, top + y * 3, 3, 3);
      }
    }
  }

  private row(g: G, m: BagMemory, item: Item | undefined, line: number, cursor: number, scroll: number, { chosen, moving, colour }: { chosen: boolean; moving: boolean; colour: string }, passed: number): void {
    const out = (this.slide[line] = (this.slide[line] ?? 0) + ((chosen ? 1 : 0) - (this.slide[line] ?? 0)) * Math.min(1, passed / 60));
    const x = 470 - out * 16 - line * 5, y = LIST_TOP + line * STEP, right = 930 + room.list, ink = chosen ? DARK_INK : INK, quiet = chosen ? DARK_FAINT : FAINT, under = chosen ? ON_LIGHT : undefined;
    g.fillStyle = chosen ? INK : PANEL;
    slab(g, x, y, right - x, ROW);
    taps.line(`line ${line + scroll}`, line, cursor, x, y, right - x, ROW);
    g.fillStyle = moving ? '#ffb545' : chosen ? ACCENT : item?.move ? TYPE_COLOURS[m.u8[m.rom + MOVES + item.move * MOVE_SIZE + 2] ?? 0] ?? colour : colour;
    edge(g, x, y, 8, ROW);
    if (moving) { g.strokeStyle = '#ffb545'; g.lineWidth = 4; g.strokeRect(x + 12, y + 2, right - x - 14, ROW - 4); }
    g.globalAlpha *= item ? 1 : 0.8;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.icon(m, item?.id ?? LEAVE), x + 24, y + 9, 48, 48);
    g.globalAlpha = Math.min(1, g.globalAlpha / (item ? 1 : 0.8));
    if (!item) { this.say(g, m, 'CLOSE BAG', x + 88, y + 17, 2, quiet, under); return; }
    const start = item.move ? this.say(g, m, `${item.id >= FIRST_HM ? 'HM' : 'TM'}${String(item.id - (item.id >= FIRST_HM ? FIRST_HM : FIRST_TM) + 1).padStart(2, '0')} `, x + 88, y + 17, 2, quiet, under) : x + 88;
    this.say(g, m, item.move ? words(m.u8, m.rom + MOVE_NAMES + item.move * MOVE_NAME, MOVE_NAME) : item.name, start, y + 17, 2, ink, under);
    const note = !item.keep ? `x${item.count}` : item.id === m.u16[(m.save + REGISTERED) >> 1] ? 'SELECT' : '';
    this.say(g, m, note, right - 18 - this.font.width(m.u8, m.rom, note) * 2, y + 17, 2, item.keep ? '#d99a20' : ink, under);
  }

  private track(g: G, scroll: number, total: number): void {
    if (total <= ROWS) return;
    const tall = ROWS * STEP - 5;
    g.fillStyle = PANEL;
    g.fillRect(940 + room.list, LIST_TOP, 8, tall);
    g.fillStyle = ACCENT;
    g.fillRect(940 + room.list, LIST_TOP + (tall * scroll) / total, 8, (tall * ROWS) / total);
  }

  private say(g: G, m: BagMemory, text: string, x: number, y: number, size: number, colour: string, shadow?: string): number { return this.font.write(g, m.u8, m.rom, text, x, y, size, colour, shadow); }

  held(m: BagMemory, id: number): number {
    const { u16, save, settings } = m, scramble = u16[(settings + SCRAMBLE) >> 1] ?? 0;
    let held = 0;
    for (const { at, room } of POCKETS) for (let n = 0; n < room; n++) if (u16[(save + at) / 2 + n * 2] === id) held += (u16[(save + at) / 2 + n * 2 + 1] ?? 0) ^ scramble;
    return held;
  }

  icon({ u8, u16, rom }: BagMemory, id: number): HTMLCanvasElement {
    const known = this.icons.get(id);
    if (known) return known;
    const address = (at: number) => rom + (((u16[at / 2 + 1] ?? 0) & 0x1ff) << 16 | (u16[at / 2] ?? 0)), entry = rom + ICONS + id * 8;
    const px = unpack(u8, address(entry), (ICON * ICON) / 2), paint = unpack(u8, address(entry + 4), 32);
    const out = Object.assign(document.createElement('canvas'), { width: ICON, height: ICON }), image = new ImageData(ICON, ICON), to = new Uint32Array(image.data.buffer);
    for (let y = 0; y < ICON; y++) for (let x = 0; x < ICON; x++) {
      const pair = px[((y >> 3) * 3 + (x >> 3)) * 32 + (y & 7) * 4 + ((x & 7) >> 1)] ?? 0, v = x & 1 ? pair >> 4 : pair & 15, c = (paint[v * 2] ?? 0) | ((paint[v * 2 + 1] ?? 0) << 8);
      if (v) to[y * ICON + x] = (0xff000000 | (Math.round(((c >> 10) & 31) * 8.226) << 16) | (Math.round(((c >> 5) & 31) * 8.226) << 8) | Math.round((c & 31) * 8.226)) >>> 0;
    }
    out.getContext('2d')?.putImageData(image, 0, 0);
    this.icons.set(id, out);
    return out;
  }
}
