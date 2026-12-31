import type { Black } from './black';
import type { Slot } from './hero';
import { type Paper, Pen } from './pen';
import { words } from './party';
import { taps } from './taps';
import { ACCENT, type BackgroundPixel, DARK_FAINT, DARK_INK, FAINT, INK, NIGHT, ON_LIGHT, PANEL, TALL, TYPE_COLOURS, TYPE_NAMES, W, WIDE, edge, flood, room, slab, stage } from './windows';

/** Draws the Pokedex over the game's own, which keeps running underneath and still owns every choice. */
export interface DexMemory extends Paper { oam: number; settings: number }
type G = CanvasRenderingContext2D;
interface Entry { dex: number; seen: boolean; owned: boolean }

const VIEW = 0x39b4c, COUNT = 0x60c, SELECTED = 0x60e, NUMBERING = 0x612, SEEN = 0x61a, OWNED = 0x61c, PAGE = 0x64a, FOUND = 0x64c, SCREEN = 0x64d, MENU = 0x64f, MENU_LINE = 0x650, LAST = 386;
const LIST = 0, INFO = 1, SEARCH = 2, RESULTS = 3, AREA = 5, CRY = 6, SIZE = 7;
const NOTES = 0x56b5b0, NOTE_SIZE = 32, NAMES = 0x3185c8, NAME = 11, NATIONAL = 0x31dc82, REGIONAL = 0x31d94c, LAST_SPECIES = 411, LAST_REGIONAL = 202, SPECIES = 0x3203cc, SPECIES_SIZE = 28, FOOTPRINTS = 0x56e694;
const SPLIT = 412, LEFT = 456, RIGHT = 936, ROWS = 9, ROW = 56, STEP = 61, LIST_TOP = 78, HERO_METRES = 1.5;
const SCREENS = ['AREA', 'CRY', 'SIZE', 'BACK'], MENU_LIST = ['BACK TO LIST', 'LIST TOP', 'LIST BOTTOM', 'CLOSE POKéDEX'], MENU_RESULTS = ['BACK TO LIST', 'LIST TOP', 'LIST BOTTOM', 'BACK TO POKéDEX', 'CLOSE POKéDEX'];
const TASKS = 0x5e00, TASK_SIZE = 0x28, ON_FIELDS = 0x080c170d, CHOOSING = 0x080c1bcd, SEARCH_CODE = 0x080c1400, SEARCH_CODE_END = 0x080c2200, CAUGHT_CODE = 0x080bfe39, CAUGHT_CODE_END = 0x080c012e;
const ANY = "DON'T SPECIFY.", TYPES = ['NONE', 'NORMAL', 'FIGHT', 'FLYING', 'POISON', 'GROUND', 'ROCK', 'BUG', 'GHOST', 'STEEL', 'FIRE', 'WATER', 'GRASS', 'ELECTR.', 'PSYCHIC', 'ICE', 'DRAGON', 'DARK'];
// The fields in the order the game numbers them, with where each keeps its choice.
const FIELDS = [
  { label: 'NAME', at: 6, options: [ANY, 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQR', 'STU', 'VWX', 'YZ'] },
  { label: 'COLOR', at: 8, options: [ANY, 'RED', 'BLUE', 'YELLOW', 'GREEN', 'BLACK', 'BROWN', 'PURPLE', 'GRAY', 'WHITE', 'PINK'] },
  { label: 'TYPE', at: 10, options: TYPES }, { label: '', at: 12, options: TYPES },
  { label: 'ORDER', at: 4, options: ['NUMERICAL MODE', 'A TO Z MODE', 'HEAVIEST MODE', 'LIGHTEST MODE', 'TALLEST MODE', 'SMALLEST MODE'] },
  { label: 'MODE', at: 2, options: ['HOENN DEX', 'NATIONAL DEX'] },
] as const;
const OK = 6, NATIONAL_MAGIC = 0x1a, NATIONAL_ON = 0xda;
// Where the game writes its hints on the search page, and its cry's wave.
const HINT = { left: 8, top: 118, wide: 224, tall: 34 }, WAVE = { top: 92, bottom: 150, bank: 8, ink: 8 }, MAP_TOP = 16;
// Routes and towns glow on the map itself. Caves and other hidden places are marked with a sprite each.
const HABITAT = 0x3ab7c, PLACES = 0x110, MARKERS = 0x660, MARKER_COUNT = 0x6e0, MOST_MARKERS = 32, SPRITES = 0x20630, SPRITES_END = 0x21770;

export class Dex {
  private readonly pen = new Pen();
  private readonly map = Object.assign(document.createElement('canvas'), { width: W, height: TALL / 4 });
  private readonly glow = Object.assign(document.createElement('canvas'), { width: W, height: TALL / 4 });
  private readonly head = Object.assign(document.createElement('canvas'), { width: 32, height: 32 });
  private outline: { slot: Slot; canvas: HTMLCanvasElement; top: number; tall: number } | null = null;
  private species = new Map<number, number>();
  private shown = 0;
  private changedAt = 0;
  private seen = 0;
  private scroll = 0;

  /** Returns false to leave the game's own screen showing. */
  draw(g: G, m: DexMemory, black: Black, slot: Slot, pixel: BackgroundPixel, colours: Uint32Array, fade: number, now: number): boolean {
    const { u8, u16, u32, wram } = m, view = (u32[(wram + VIEW) >> 2] ?? 0) - 0x02000000;
    if (!black.ready || view <= 0 || view & 3 || view + 0x700 >= 0x40000) return false;
    const at = wram + view, page = u8[at + PAGE] ?? 0, count = Math.min(LAST, u16[(at + COUNT) >> 1] ?? 0), selected = u16[(at + SELECTED) >> 1] ?? 0;
    if (![LIST, INFO, SEARCH, RESULTS, AREA, CRY, SIZE].includes(page)) return false;
    this.learn(m);
    const entry = this.entry(m, at, selected), fresh = now - this.seen > 500;
    if (fresh || entry.dex !== this.shown) { this.shown = entry.dex; this.changedAt = now; }
    if (fresh) this.scroll = selected;
    this.scroll += (selected - this.scroll) * Math.min(1, Math.min(100, now - this.seen) / 70);
    this.seen = now;
    g.save();
    if (page === LIST || page === RESULTS) this.list(g, m, black, at, entry, count, selected, now);
    else if (page === SEARCH) this.search(g, m, pixel);
    else {
      if (page === AREA) this.area(g, m, black, slot, pixel, colours, now);
      else if (page === INFO) this.info(g, m, black, entry, now);
      else if (page === CRY) this.cry(g, m, black, entry, pixel, now);
      else this.size(g, m, black, slot, entry, now);
      const open = u8[at + SCREEN] ?? 0, wide = 122 + room.list / 4;
      SCREENS.forEach((name, n) => { this.pen.tab(g, m, name, LEFT + n * wide, 16, wide - 6, n === open); taps.add(name, LEFT + n * wide, 0, wide, 72, n === open ? 'A' : n < open ? 'Left' : 'Right'); });
    }
    this.pen.dim(g, fade);
    g.restore();
    return true;
  }

  /** The entry a battle opens after a first catch, which the game shows without leaving the battle. Returns false when there is none. */
  drawCaught(g: G, m: DexMemory, black: Black, fade: number, now: number): boolean {
    const task = this.task(m, CAUGHT_CODE, CAUGHT_CODE_END), dex = task ? m.u16[(task.at >> 1) + 5] ?? 0 : 0;
    if (!black.ready || !dex || dex > LAST) return false;
    this.learn(m);
    if (now - this.seen > 500 || dex !== this.shown) { this.shown = dex; this.changedAt = now; }
    this.seen = now;
    g.save();
    this.info(g, m, black, { dex, seen: true, owned: true }, now);
    this.pen.say(g, m, 'NEW IN YOUR POKéDEX', LEFT + 6, 22, 2, INK);
    this.pen.dim(g, fade);
    g.restore();
    return true;
  }

  private learn({ u16, rom }: DexMemory): void {
    if (this.species.size) return;
    for (let s = 1; s <= LAST_SPECIES; s++) { const dex = u16[(rom + NATIONAL) / 2 + s - 1] ?? 0; if (dex && !this.species.has(dex)) this.species.set(dex, s); }
  }

  private entry(m: DexMemory, at: number, n: number): Entry {
    const flags = m.u8[at + n * 4 + 2] ?? 0;
    return { dex: m.u16[(at + n * 4) >> 1] ?? 0, seen: (flags & 1) !== 0, owned: (flags & 2) !== 0 };
  }

  private name(m: DexMemory, dex: number): string { return words(m.u8, m.rom + NAMES + (this.species.get(dex) ?? 0) * NAME, NAME); }

  private number(m: DexMemory, dex: number, national: boolean): string {
    const local = m.u16[(m.rom + REGIONAL) / 2 + (this.species.get(dex) ?? 1) - 1] ?? 0;
    return `No. ${String(national || local > LAST_REGIONAL ? dex : local).padStart(3, '0')}`;
  }

  private types(m: DexMemory, dex: number): number[] {
    const at = m.rom + SPECIES + (this.species.get(dex) ?? 0) * SPECIES_SIZE;
    return [...new Set([m.u8[at + 6] ?? 0, m.u8[at + 7] ?? 0])];
  }

  /** The chosen Pokemon on the left. One never seen stays a question mark. */
  private portrait(g: G, m: DexMemory, black: Black, { dex, seen }: Entry, foot: number, room: number, now: number): void {
    const enter = 1 - (1 - Math.min(1, (now - this.changedAt) / 220)) ** 3, figure = seen ? black.mon(dex, false, false) : null;
    stage(g, seen ? TYPE_COLOURS[this.types(m, dex)[0] ?? 0] ?? PANEL : '#3b475f', SPLIT, TALL, now);
    g.save();
    g.globalAlpha = enter;
    if (figure) {
      const tall = figure.bottom - figure.top, wide = figure.right - figure.left;
      g.fillStyle = 'rgba(11, 18, 48, 0.4)';
      g.beginPath(); g.ellipse(196, foot - 4, 112, 17, 0, 0, Math.PI * 2); g.fill();
      this.pen.stand(g, String(dex), figure, 196 - (1 - enter) * 30, foot, Math.min(5, room / tall, 340 / wide));
    } else this.pen.middle(g, m, '?', 196, foot - room / 2 - 90, 12, 'rgba(255, 255, 255, 0.22)', 'rgba(0, 0, 0, 0)');
    g.restore();
  }

  private list(g: G, m: DexMemory, black: Black, at: number, chosen: Entry, count: number, selected: number, now: number): void {
    const { pen } = this, { u8, u16 } = m, national = (u16[(at + NUMBERING) >> 1] ?? 0) !== 0, found = u8[at + FOUND] === 1;
    this.portrait(g, m, black, chosen, 430, 290, now);
    pen.say(g, m, this.number(m, chosen.dex, national), 24, 18, 2, INK);
    pen.say(g, m, chosen.seen ? this.name(m, chosen.dex) : '-----', 24, 452, 3, INK);
    let x = 24;
    if (chosen.owned) for (const type of this.types(m, chosen.dex)) x += pen.chip(g, m, TYPE_NAMES[type] ?? '', x, 510, TYPE_COLOURS[type] ?? FAINT) + 6;
    for (const [label, value, left] of [['SEEN', SEEN, 24], ['CAUGHT', OWNED, 180]] as const) { const end = pen.say(g, m, label, left, 548, 2, FAINT); pen.say(g, m, String(u16[(at + value) >> 1] ?? 0), end + 12, 548, 2, INK); }
    for (const [label, press, left] of [['MENU', 'Start', 24], ['SEARCH', 'Select', 172]] as const) if (press === 'Start' || !found) { pen.tab(g, m, label, left, 584, 136, false); taps.add(label, left, 576, 140, 64, press); }
    pen.say(g, m, found ? 'SEARCH RESULTS' : national ? 'NATIONAL DEX' : 'HOENN DEX', LEFT + 14, 24, 2, INK);
    pen.right(g, m, `${count ? selected + 1 : 0}/${count}`, RIGHT + room.list - 4, 24, FAINT);
    const first = Math.max(0, Math.min(count - ROWS, this.scroll - (ROWS - 1) / 2));
    g.save();
    g.beginPath(); g.rect(SPLIT, LIST_TOP - 6, WIDE + room.list - SPLIT, ROWS * STEP + 6); g.clip();
    for (let n = Math.floor(first); n < Math.min(count, first + ROWS + 1); n++) {
      const entry = this.entry(m, at, n), here = n === selected, y = LIST_TOP + (n - first) * STEP, left = LEFT - (here ? 14 : 0) - ((y - LIST_TOP) / STEP) * 5 + 22, ink = here ? DARK_INK : entry.seen ? INK : '#5a6883', under = here ? ON_LIGHT : undefined;
      g.fillStyle = here ? INK : PANEL;
      slab(g, left, y, RIGHT + room.list - 8 - left, ROW);
      taps.line(`entry ${n}`, n, selected, left, y, RIGHT + room.list - left, ROW);
      g.fillStyle = here ? ACCENT : entry.seen ? TYPE_COLOURS[this.types(m, entry.dex)[0] ?? 0] ?? FAINT : '#3b475f';
      edge(g, left, y, 8, ROW);
      if (entry.owned) this.ball(g, left + 44, y + ROW / 2, 11);
      pen.say(g, m, this.number(m, entry.dex, national).slice(4), left + 70, y + 11, 2, here ? DARK_FAINT : FAINT, under);
      pen.say(g, m, entry.seen ? this.name(m, entry.dex) : '-----', left + 136, y + 11, 2, ink, under);
    }
    g.restore();
    if (count > ROWS) {
      const tall = ROWS * STEP - 5;
      g.fillStyle = PANEL;
      g.fillRect(942 + room.list, LIST_TOP, 8, tall);
      g.fillStyle = ACCENT;
      g.fillRect(942 + room.list, LIST_TOP + (tall * first) / count, 8, Math.max(24, (tall * ROWS) / count));
    }
    if (u8[at + MENU] === 1) this.menu(g, m, found ? MENU_RESULTS : MENU_LIST, u16[(at + MENU_LINE) >> 1] ?? 0);
  }

  private menu(g: G, m: DexMemory, choices: string[], line: number): void {
    flood(g, 'rgba(9, 13, 24, 0.6)');
    const top = 320 - choices.length * 32;
    taps.front();
    choices.forEach((name, n) => {
      const here = n === line, y = top + n * 64;
      g.fillStyle = here ? INK : PANEL;
      slab(g, 300, y, 360, 56);
      taps.line(`choice ${n}`, n, line, 300, y - 4, 360, 64);
      g.fillStyle = ACCENT;
      edge(g, 300, y, 8, 56);
      this.pen.middle(g, m, name, 484, y + 12, 2, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
    });
  }

  private ball(g: G, x: number, y: number, r: number): void {
    for (const [from, colour] of [[Math.PI, '#e2483d'], [0, '#f4f6fa']] as const) { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, from, from + Math.PI); g.fill(); }
    g.fillStyle = NIGHT;
    g.fillRect(x - r, y - 1.5, r * 2, 3);
    g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f4f6fa';
    g.beginPath(); g.arc(x, y, 2.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = NIGHT; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  }

  private info(g: G, m: DexMemory, black: Black, entry: Entry, now: number): void {
    const { pen } = this, note = NOTES + entry.dex * NOTE_SIZE, half = (m.rom + note) / 2;
    this.portrait(g, m, black, entry, 424, 330, now);
    pen.say(g, m, this.number(m, entry.dex, this.national(m)), 24, 18, 2, INK);
    if (entry.owned) this.ball(g, 360, 36, 13);
    pen.say(g, m, this.name(m, entry.dex), LEFT + 4, 78, 4, INK);
    pen.say(g, m, `${entry.owned ? words(m.u8, m.rom + note, 12) : '?????'} POKéMON`, LEFT + 6, 144, 2, FAINT);
    let x = LEFT + 6;
    if (entry.owned) for (const type of this.types(m, entry.dex)) x += pen.chip(g, m, TYPE_NAMES[type] ?? '', x, 190, TYPE_COLOURS[type] ?? FAINT) + 6;
    pen.row(g, m, 'HEIGHT', entry.owned ? `${((m.u16[half + 6] ?? 0) / 10).toFixed(1)} m` : '?', LEFT, 234, (RIGHT + room.list));
    pen.row(g, m, 'WEIGHT', entry.owned ? `${((m.u16[half + 7] ?? 0) / 10).toFixed(1)} kg` : '?', LEFT, 292, (RIGHT + room.list));
    g.fillStyle = PANEL;
    slab(g, LEFT, 350, (RIGHT + room.list) - LEFT, 82);
    g.fillStyle = ACCENT;
    edge(g, LEFT, 350, 6, 82);
    pen.say(g, m, 'FOOTPRINT', LEFT + 28, 374, 2, FAINT);
    if (entry.owned) this.footprint(g, m, this.species.get(entry.dex) ?? 0, (RIGHT + room.list) - 88, 358);
    else pen.right(g, m, '?', (RIGHT + room.list) - 18, 374, INK);
    g.fillStyle = 'rgba(9, 13, 24, 0.5)';
    g.fillRect(30, 458, 912 + room.list, 164);
    g.fillStyle = '#1a2338';
    g.fillRect(24, 452, 912 + room.list, 164);
    g.fillStyle = ACCENT;
    g.fillRect(24, 452, 912 + room.list, 4);
    if (entry.owned) pen.lines(g, m, pen.pointed(m, note + 16, 220), 48, 466, 35);
    else pen.say(g, m, 'Catch one to learn more about it.', 48, 512, 2, FAINT);
  }

  private national(m: DexMemory): boolean { return m.u8[m.settings + NATIONAL_MAGIC] === NATIONAL_ON; }

  private footprint(g: G, m: DexMemory, species: number, x: number, y: number): void {
    const from = (m.u32[(m.rom + FOOTPRINTS + species * 4) >> 2] ?? 0) - 0x08000000;
    if (from <= 0 || from > 0xffffe0) return;
    g.fillStyle = INK;
    for (let n = 0; n < 256; n++) { const dx = n & 15, dy = n >> 4; if (((m.u8[m.rom + from + ((dy >> 3) * 2 + (dx >> 3)) * 8 + (dy & 7)] ?? 0) >> (dx & 7)) & 1) g.fillRect(x + dx * 4, y + dy * 4, 4, 4); }
  }

  private cry(g: G, m: DexMemory, black: Black, entry: Entry, pixel: BackgroundPixel, now: number): void {
    this.portrait(g, m, black, entry, 440, 330, now);
    this.pen.say(g, m, this.name(m, entry.dex), 24, 476, 3, INK);
    this.pen.say(g, m, 'CRY', 24, 536, 2, FAINT);
    g.fillStyle = PANEL;
    slab(g, LEFT, 110, RIGHT - LEFT, 360);
    const middle = 290, bars = 40, colour = TYPE_COLOURS[this.types(m, entry.dex)[0] ?? 0] ?? ACCENT;
    for (let n = 0; n < bars; n++) {
      let top: number = WAVE.bottom, bottom: number = WAVE.top;
      for (let x = n * 6; x < n * 6 + 6; x++) for (let y = WAVE.top; y < WAVE.bottom; y++) { const c = pixel(0, x, y); if (c >> 4 === WAVE.bank && (c & 15) >= WAVE.ink) { top = Math.min(top, y); bottom = Math.max(bottom, y); } }
      const loud = bottom >= top ? Math.max(0, bottom - top - 1) / (WAVE.bottom - WAVE.top) : 0, tall = 5 + loud * 300;
      g.fillStyle = loud > 0.02 ? INK : '#5a6883';
      g.fillRect(LEFT + 62 + n * 9.6, middle - tall / 2, 6, tall);
      g.fillStyle = colour;
      if (loud > 0.02) g.fillRect(LEFT + 62 + n * 9.6, middle - tall / 4, 6, tall / 2);
    }
    this.pen.middle(g, m, 'Press A to hear it', (LEFT + RIGHT) / 2, 500, 2, FAINT);
  }

  /** Both at their true heights, so a Wailord really does tower over the hero. */
  private size(g: G, m: DexMemory, black: Black, slot: Slot, entry: Entry, now: number): void {
    const { pen } = this, metres = Math.max(0.1, (m.u16[(m.rom + NOTES + entry.dex * NOTE_SIZE) / 2 + 6] ?? 10) / 10), figure = black.mon(entry.dex, false, false), hero = this.silhouette(black, slot);
    stage(g, TYPE_COLOURS[this.types(m, entry.dex)[0] ?? 0] ?? PANEL, WIDE + 60, TALL, now);
    g.fillStyle = 'rgba(9, 13, 24, 0.55)';
    g.fillRect(-room.left, 520, WIDE + room.left + room.right, 120);
    const floor = 520, one = 380 / Math.max(metres, HERO_METRES);
    if (figure) { const wide = figure.right - figure.left, tall = figure.bottom - figure.top; pen.stand(g, String(entry.dex), figure, 300, floor, Math.min((metres * one) / tall, 520 / wide), '#ffc857'); }
    if (hero) {
      const { canvas, top, tall } = hero, scale = (HERO_METRES * one) / tall;
      g.imageSmoothingEnabled = false;
      g.drawImage(canvas, 0, top, canvas.width, tall, 720 - (canvas.width * scale) / 2, floor - tall * scale, canvas.width * scale, tall * scale);
    }
    pen.middle(g, m, this.name(m, entry.dex), 300, 536, 3, INK);
    pen.middle(g, m, entry.owned ? `${metres.toFixed(1)} m` : '?', 300, 590, 2, FAINT);
    pen.middle(g, m, words(m.u8, m.settings, 7), 720, 536, 3, INK);
    pen.middle(g, m, `${HERO_METRES.toFixed(1)} m`, 720, 590, 2, FAINT);
  }

  private silhouette(black: Black, slot: Slot): Dex['outline'] {
    if (this.outline?.slot === slot) return this.outline;
    const pose = black.pose(slot);
    if (!pose) return null;
    const canvas = Object.assign(document.createElement('canvas'), { width: pose.width, height: pose.height }), p = canvas.getContext('2d');
    const rows = Array.from({ length: pose.height }, (_, y) => pose.data.subarray(y * pose.width * 4, (y + 1) * pose.width * 4).some((v, i) => i % 4 === 3 && v > 0)), top = rows.indexOf(true);
    if (!p || top < 0) return null;
    p.putImageData(pose, 0, 0);
    p.globalCompositeOperation = 'source-in';
    p.fillStyle = '#f2f6fa';
    p.fillRect(0, 0, pose.width, pose.height);
    return (this.outline = { slot, canvas, top, tall: rows.lastIndexOf(true) + 1 - top });
  }

  private area(g: G, m: DexMemory, black: Black, slot: Slot, pixel: BackgroundPixel, colours: Uint32Array, now: number): void {
    const tall = TALL / 4, land = new ImageData(W, tall), lit = new ImageData(W, tall), to = new Uint32Array(land.data.buffer), glow = new Uint32Array(lit.data.buffer);
    for (let y = MAP_TOP; y < tall; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      to[i] = this.chart(colours[pixel(3, x, y)] ?? 0);
      if (pixel(2, x, y)) glow[i] = 0xff8b3cff;
    }
    this.map.getContext('2d')?.putImageData(land, 0, 0);
    this.glow.getContext('2d')?.putImageData(lit, 0, 0);
    flood(g, NIGHT);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.map, 0, 0, WIDE, TALL);
    g.globalAlpha = 0.55 + Math.sin(now / 260) * 0.3;
    g.drawImage(this.glow, 0, 0, WIDE, TALL);
    const { unknown, markers } = this.habitat(m), marks = new Set(markers.map(({ tile }) => tile));
    for (const { x, y } of markers) {
      g.fillStyle = '#ff3c8b';
      g.beginPath(); g.arc(x * 4, y * 4, 26, 0, Math.PI * 2); g.fill();
      g.strokeStyle = INK; g.lineWidth = 5;
      g.beginPath(); g.arc(x * 4, y * 4, 26, 0, Math.PI * 2); g.stroke();
    }
    g.globalAlpha = 1;
    this.pen.say(g, m, this.name(m, this.shown), 24, 14, 3, INK);
    const word = (n: number) => m.u16[(m.oam >> 1) + n] ?? 0;
    let hero: [number, number] | null = null;
    for (let n = 0; n < 128; n++) {
      const a = word(n * 4), b = word(n * 4 + 1);
      if ((a & 0x300) === 0x200 || a >> 14 !== 0 || (a & 255) >= 160 || (b & 511) >= W) continue;
      if (b >> 14 === 1 && !hero && !marks.has(word(n * 4 + 2) & 0x3ff)) hero = [(b & 511) * 4 + 32, (a & 255) * 4 + 32];
    }
    const head = black.walker(slot, 'walk', 'down', 0);
    if (hero && head) {
      this.head.getContext('2d')?.putImageData(head, 0, 0);
      g.fillStyle = INK;
      g.beginPath(); g.arc(hero[0], hero[1], 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = ACCENT;
      g.beginPath(); g.arc(hero[0], hero[1], 29, 0, Math.PI * 2); g.fill();
      g.drawImage(this.head, 6, 4, 20, 17, hero[0] - 30, hero[1] - 27, 60, 51);
    }
    if (unknown) { g.fillStyle = '#1a2338'; slab(g, 640, 556, 296, 60); this.pen.middle(g, m, 'AREA UNKNOWN', 792, 570, 2, INK); }
  }

  private habitat({ u8, u16, u32, wram }: DexMemory): { unknown: boolean; markers: { x: number; y: number; tile: number }[] } {
    const about = (u32[(wram + HABITAT) >> 2] ?? 0) - 0x02000000, markers: { x: number; y: number; tile: number }[] = [];
    if (about <= 0 || about & 3 || about + MARKER_COUNT >= 0x40000) return { unknown: false, markers };
    const count = Math.min(MOST_MARKERS, u16[(wram + about + MARKER_COUNT) >> 1] ?? 0);
    for (let n = 0; n < count; n++) {
      const sprite = (u32[(wram + about + MARKERS + n * 4) >> 2] ?? 0) - 0x02000000, half = (wram + sprite) >> 1;
      if (sprite < SPRITES || sprite >= SPRITES_END || !((u8[wram + sprite + 0x3e] ?? 0) & 1)) continue;
      markers.push({ x: u16[half + 0x10] ?? 0, y: u16[half + 0x11] ?? 0, tile: (u16[half + 2] ?? 0) & 0x3ff });
    }
    return { unknown: !u32[(wram + about + PLACES) >> 2], markers };
  }

  /** The game's map in calmer colours: one flat dark sea, brighter sea routes, and softer land. */
  private chart(c: number): number {
    const r = c & 255, gr = (c >> 8) & 255, b = (c >> 16) & 255;
    if (b > gr * 1.08 && b > r * 1.15) return r + gr > 260 ? 0xff4a2c1a : r + gr > 150 ? 0xff85562c : 0xff6a3f22;
    return (0xff000000 | (Math.round(b * 0.82 + 14) << 16) | (Math.round(gr * 0.86) << 8) | Math.round(r * 0.86)) >>> 0;
  }

  private search(g: G, m: DexMemory, pixel: BackgroundPixel): void {
    const { pen } = this, task = this.task(m, SEARCH_CODE, SEARCH_CODE_END), data = (n: number) => (task ? m.u16[(task.at >> 1) + 4 + n] ?? 0 : 0), step = task?.step ?? 0, tab = data(0), field = data(1);
    stage(g, '#3f78c4', WIDE + 60, TALL, 0);
    ['SEARCH', 'SHIFT', 'CANCEL'].forEach((name, n) => pen.tab(g, m, name, 24 + n * 160, 16, 150, n === tab));
    const national = this.national(m), shown = FIELDS.map((f, n) => ({ ...f, n })).filter(({ n }) => (tab !== 1 || n >= 4) && (n !== 5 || national));
    let y = 82;
    for (const { label, at, options, n } of shown) {
      const second = n === 3, here = (step === ON_FIELDS || step === CHOOSING) && n === field, value = options[data(at) + data(at + 1)] ?? options[0];
      if (second) y -= 60;
      const x = second ? 320 : 24, right = n === 2 ? 310 : 500;
      if (second) { g.fillStyle = here ? INK : PANEL; slab(g, x, y, right - x, 50); pen.right(g, m, value, right - 18, y + 8, here ? DARK_INK : INK, here ? ON_LIGHT : undefined); }
      else pen.row(g, m, label, value, x, y, right, here);
      y += 60;
    }
    const ready = step === ON_FIELDS && field === OK;
    g.fillStyle = ready ? INK : PANEL;
    slab(g, 24, y, 160, 50);
    pen.middle(g, m, 'OK', 108, y + 8, 2, ready ? DARK_INK : INK, ready ? ON_LIGHT : undefined);
    if (step === CHOOSING) {
      const options = FIELDS[field]?.options ?? [], own = FIELDS[field]?.at ?? 0, cursor = data(own) + data(own + 1), first = Math.max(0, Math.min(options.length - 7, cursor - 3));
      options.slice(first, first + 7).forEach((name, k) => {
        const here = first + k === cursor, top = 22 + k * 62;
        g.fillStyle = here ? INK : PANEL;
        slab(g, 560, top, 376, 54);
        g.fillStyle = ACCENT;
        edge(g, 560, top, 8, 54);
        pen.say(g, m, name, 598, top + 10, 2, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
      });
    }
    g.fillStyle = '#1a2338';
    g.fillRect(24, 476, 912, 140);
    g.fillStyle = ACCENT;
    g.fillRect(24, 476, 912, 4);
    for (const [wanted, colour] of [[2, 'rgba(0, 0, 0, 0.35)'], [15, INK]] as const) {
      g.fillStyle = colour;
      for (let dy = 0; dy < HINT.tall; dy++) for (let dx = 0; dx < HINT.wide; dx++) if (pixel(2, HINT.left + dx, HINT.top + dy) === wanted) g.fillRect(40 + dx * 3, 494 + dy * 3, 3, 3);
    }
  }

  private task(m: DexMemory, from: number, to: number): { at: number; step: number } | null {
    for (let at = m.iwram + TASKS, n = 0; n < 16; n++, at += TASK_SIZE) {
      const step = m.u32[at >> 2] ?? 0;
      if (m.u8[at + 4] === 1 && step >= from && step < to) return { at, step };
    }
    return null;
  }
}
