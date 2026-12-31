import type { Black } from './black';
import { Font } from './font';
import { ITEMS, ITEM_SIZE, LAST_ITEM, MOVES, MOVE_NAME, MOVE_NAMES, MOVE_SIZE, words } from './party';
import { taps } from './taps';
import { ACCENT, type BackgroundPixel, DARK_FAINT, DARK_INK, FAINT, INK, ON_LIGHT, PANEL, TALL, TYPE_COLOURS, TYPE_NAMES, edge, flood, room, slab, stage } from './windows';

/** Draws one Pokemon's four pages over the game's own, which keeps running underneath and still owns every choice. */
export interface SummaryMemory { u8: Uint8Array; u16: Uint16Array; u32: Uint32Array; wram: number; iwram: number; rom: number }
type G = CanvasRenderingContext2D;
interface Known { id: number; name: string; type: number; pp: number; most: number; power: number; sure: number; about: string }

const SCREEN = 0x3cf1c, NICKNAME = 0x14, FACTS = 0x70, MODE = 0x40bc, PAGE = 0x40c0, NEW_MOVE = 0x40c4, FIRST = 0x40c6, SECOND = 0x40c7, LEARNING = 3;
const TASKS = 0x5e00, TASK_SIZE = 0x28, CHOOSING = 0x081c0f45, SWAPPING = 0x081c12e5;
const SPECIES = 0x3203cc, SPECIES_SIZE = 28, REGIONAL = 0x31d94c, NATIONAL = 0x31dc82, LAST_SPECIES = 411, LAST_REGIONAL = 202;
const ABILITY_NAMES = 0x31b6db, ABILITY_NAME = 13, ABILITY_NOTES = 0x31bad4, NATURES = 0x61cb50, MOVE_NOTES = 0x61c524, EXPERIENCE = 0x31f72c, LEVELS = 101, TOP_LEVEL = 100;
const CONTEST_MOVES = 0x58c2b4, CONTEST_EFFECTS = 0x58cdcc, CONTEST_NOTES = 0x587c50, HMS = 0x616040 + 50 * 2, HM_COUNT = 8;
const PAGES = ['INFO', 'SKILLS', 'BATTLE', 'CONTEST'] as const, STATS = ['ATTACK', 'DEFENSE', 'SPEED', 'SP. ATK', 'SP. DEF'] as const;
const STAT_AT = [0x24, 0x26, 0x2c, 0x28, 0x2a], STAT_COLOURS = ['#e0663c', '#d9a62c', '#e0567f', '#4a8fe0', '#4cab5c'];
const TROUBLE = ['', 'PSN', 'PAR', 'SLP', 'FRZ', 'BRN', 'PKRS', 'FNT'], TROUBLE_COLOURS = ['', '#a04bb0', '#c29a14', '#7b8494', '#3f9ec4', '#d8542f', '#a04bb0', '#b3303d'];
const LOOKS = ['COOL', 'BEAUTY', 'CUTE', 'SMART', 'TOUGH'], LOOK_COLOURS = ['#d0503c', '#3f78c4', '#d9659a', '#4c9a4c', '#c08a22'];
const SPLIT = 404, LEFT = 456, RIGHT = 936, TOP = 84;
// Where the game writes how the Pokemon was met, and the colour numbers of its lettering there.
const MEMO = { left: 88, top: 112, wide: 152, tall: 48, bank: 6 };

export class Summary {
  private readonly font = new Font();
  private readonly pictures = new Map<string, HTMLCanvasElement>();
  private shown = '';
  private changedAt = 0;
  private page = 0;
  private turnedAt = 0;
  private turn = 1;
  private seen = 0;

  /** Returns false to leave the game's own screen showing. */
  draw(g: G, m: SummaryMemory, black: Black, pixel: BackgroundPixel, fade: number, now: number): boolean {
    const { u8, u16, u32, wram, rom } = m, screen = (u32[(wram + SCREEN) >> 2] ?? 0) - 0x02000000;
    if (!black.ready || screen <= 0 || screen + SECOND >= 0x40000 || screen & 3) return false;
    const at = wram + screen, facts = at + FACTS, species = u16[facts >> 1] ?? 0, page = u8[at + PAGE] ?? 0;
    if (species < 1 || species > LAST_SPECIES || page >= PAGES.length) return false;
    const egg = u8[facts + 4] === 1, about = rom + SPECIES + species * SPECIES_SIZE, own = u32[(facts + 0x0c) >> 2] ?? 0, trainer = u32[(facts + 0x48) >> 2] ?? 0;
    const shiny = ((own >>> 16) ^ (own & 0xffff) ^ (trainer >>> 16) ^ (trainer & 0xffff)) < 8, dex = u16[(rom + NATIONAL) / 2 + species - 1] ?? 0;
    const types = [...new Set([u8[about + 6] ?? 0, u8[about + 7] ?? 0])], fresh = now - this.seen > 500, key = `${own}:${species}`;
    this.seen = now;
    if (fresh || key !== this.shown) { this.shown = key; this.changedAt = now; }
    if (fresh || page !== this.page) { this.turn = page >= this.page ? 1 : -1; this.turnedAt = fresh ? -Infinity : now; this.page = page; }
    g.save();
    stage(g, egg ? '#7d7a68' : TYPE_COLOURS[types[0] ?? 0] ?? INK, SPLIT, TALL, now);
    this.portrait(g, m, black, { facts, at, about, species, dex, shiny, egg, own, types }, now);
    const learning = u8[at + MODE] === LEARNING;
    this.tabs(g, m, page, learning ? 2 : this.step(m) ? PAGES.length : 0);
    const arrive = 1 - (1 - Math.min(1, (now - this.turnedAt) / 200)) ** 3;
    g.save();
    g.globalAlpha = arrive;
    g.translate((1 - arrive) * 50 * this.turn, 0);
    if (page === 0) this.info(g, m, facts, about, egg, trainer, pixel);
    else if (page === 1) this.skills(g, m, facts, about);
    else this.moves(g, m, at, page === 3);
    g.restore();
    if (fade < 0.97) { flood(g, `rgba(0, 0, 0, ${1 - fade})`); }
    g.restore();
    return true;
  }

  private portrait(g: G, m: SummaryMemory, black: Black, who: { facts: number; at: number; about: number; species: number; dex: number; shiny: boolean; egg: boolean; own: number; types: number[] }, now: number): void {
    const { u8, u16, rom } = m, enter = 1 - (1 - Math.min(1, (now - this.changedAt) / 240)) ** 3, hp = u16[(who.facts + 0x20) >> 1] ?? 0, figure = who.egg ? null : black.mon(who.dex, false, who.shiny);
    g.save();
    g.globalAlpha = enter;
    g.fillStyle = 'rgba(11, 18, 48, 0.4)';
    g.beginPath();
    g.ellipse(190, 384, 116, 18, 0, 0, Math.PI * 2);
    g.fill();
    if (figure) {
      const wide = figure.right - figure.left, tall = figure.bottom - figure.top, size = Math.min(5, 300 / tall, 340 / wide), high = tall * size * (hp ? 1 + Math.sin(now / 560) * 0.016 : 1);
      if (!hp) g.filter = 'grayscale(0.8) brightness(0.75)';
      g.imageSmoothingEnabled = false;
      g.drawImage(this.picture(`${who.dex}${who.shiny}`, figure), figure.left, figure.top, wide, tall, 190 - (wide * size) / 2 - (1 - enter) * 40, 388 - high, wide * size, high);
      g.filter = 'none';
    } else {
      g.fillStyle = '#f3ead0';
      g.beginPath(); g.ellipse(190, 282, 78, 102, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#7fb46a';
      for (const [x, y, r] of [[158, 252, 20], [222, 300, 24], [168, 340, 16], [210, 214, 12]] as const) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
    if (who.egg) { this.say(g, m, 'EGG', 24, 424, 3, INK); return; }
    const local = u16[(rom + REGIONAL) / 2 + who.species - 1] ?? 0;
    this.say(g, m, `No. ${String(local && local <= LAST_REGIONAL ? local : who.dex).padStart(3, '0')}${who.shiny ? '   SHINY' : ''}`, 24, 18, 2, INK);
    const end = this.say(g, m, words(u8, who.at + NICKNAME, 10), 24, 424, 3, INK), ratio = u8[who.about + 16] ?? 255;
    if (ratio !== 255) { const she = ratio === 254 || (ratio !== 0 && (who.own & 0xff) < ratio); this.say(g, m, she ? '♀' : '♂', end + 6, 424, 3, she ? '#ff9dbb' : '#7fc0ff'); }
    this.right(g, m, `Lv ${u8[who.facts + 5] ?? 0}`, 336, 432, INK);
    let x = 24;
    for (const type of who.types) x += this.chip(g, m, TYPE_NAMES[type] ?? '', x, 484, TYPE_COLOURS[type] ?? FAINT) + 6;
    const trouble = hp ? u8[who.facts + 7] ?? 0 : 7;
    if (TROUBLE[trouble]) this.chip(g, m, TROUBLE[trouble], x, 484, TROUBLE_COLOURS[trouble] ?? FAINT);
    const item = u16[(who.facts + 0x2e) >> 1] ?? 0;
    this.say(g, m, 'HOLDING', 24, 528, 2, FAINT);
    this.say(g, m, item && item <= LAST_ITEM ? words(u8, rom + ITEMS + item * ITEM_SIZE, 14) : 'Nothing', 24, 562, 2, INK);
  }

  /** While a move is being picked the game only turns to some of the pages, or to none. */
  private tabs(g: G, m: SummaryMemory, open: number, first: number): void {
    PAGES.forEach((name, n) => {
      const step = 122 + room.list / 4, x = LEFT + n * step, here = n === open;
      if (n >= first) taps.tab(name, n, open, x, 0, step, 72);
      g.fillStyle = here ? INK : PANEL;
      slab(g, x, 16, step - 6, 44);
      g.fillStyle = here ? ACCENT : '#5a6883';
      edge(g, x, 16, 6, 44);
      this.say(g, m, name, x + step / 2 + 1 - this.font.width(m.u8, m.rom, name), 22, 2, here ? DARK_INK : FAINT, here ? ON_LIGHT : undefined);
    });
  }

  private info(g: G, m: SummaryMemory, facts: number, about: number, egg: boolean, trainer: number, pixel: BackgroundPixel): void {
    const { u8, rom } = m;
    let y = TOP;
    if (!egg) {
      this.fact(g, m, 'TRAINER', words(u8, facts + 0x36, 7), y);
      this.fact(g, m, 'ID No.', String(trainer & 0xffff).padStart(5, '0'), y + 58);
      this.fact(g, m, 'NATURE', this.pointed(m, NATURES + (u8[facts + 0x33] ?? 0) * 4, 12), y + 116);
      const ability = u8[about + 22 + (u8[facts + 8] ?? 0)] ?? 0;
      g.fillStyle = PANEL;
      slab(g, LEFT, y + 174, (RIGHT + room.list) - LEFT, 100);
      g.fillStyle = ACCENT;
      edge(g, LEFT, y + 174, 6, 100);
      this.say(g, m, 'ABILITY', LEFT + 32, y + 182, 2, FAINT);
      this.right(g, m, words(u8, rom + ABILITY_NAMES + ability * ABILITY_NAME, ABILITY_NAME), (RIGHT + room.list) - 18, y + 182, INK);
      this.say(g, m, this.pointed(m, ABILITY_NOTES + ability * 4, 60), LEFT + 24, y + 226, 2, INK);
      y += 290;
    }
    g.fillStyle = PANEL;
    slab(g, LEFT, y, (RIGHT + room.list) - LEFT, 176);
    for (const [wanted, colour] of [[2, 'rgba(0, 0, 0, 0.35)'], [6, 'rgba(0, 0, 0, 0.35)'], [1, INK], [5, '#ffc27a']] as const) {
      g.fillStyle = colour;
      for (let dy = 0; dy < MEMO.tall; dy++) for (let dx = 0; dx < MEMO.wide; dx++) {
        const c = pixel(0, MEMO.left + dx, MEMO.top + dy);
        if (c >> 4 === MEMO.bank && (c & 15) === wanted) g.fillRect(LEFT + 26 + dx * 3, y + 18 + dy * 3, 3, 3);
      }
    }
  }

  private skills(g: G, m: SummaryMemory, facts: number, about: number): void {
    const { u8, u16, u32, rom } = m, value = (at: number) => u16[(facts + at) >> 1] ?? 0, hp = value(0x20), most = value(0x22), part = most ? hp / most : 0, nature = u8[facts + 0x33] ?? 0;
    g.fillStyle = PANEL;
    slab(g, LEFT, TOP, (RIGHT + room.list) - LEFT, 78);
    this.say(g, m, 'HP', LEFT + 28, TOP + 8, 2, FAINT);
    this.right(g, m, `${hp}/${most}`, (RIGHT + room.list) - 18, TOP + 8, INK);
    this.bar(g, LEFT + 28, TOP + 50, 434, 12, part, part > 0.5 ? '#38b46a' : part > 0.2 ? '#e0a526' : '#dc4343');
    const numbers = STAT_AT.map(value), best = Math.max(...numbers, 1), up = Math.floor(nature / 5), down = nature % 5;
    STATS.forEach((name, n) => {
      const y = TOP + 92 + n * 58;
      g.fillStyle = PANEL;
      slab(g, LEFT, y, (RIGHT + room.list) - LEFT, 50);
      const end = this.say(g, m, name, LEFT + 28, y + 8, 2, INK);
      if (up !== down && (n === up || n === down)) {
        g.fillStyle = n === up ? '#ff8a6b' : '#7ab8ff';
        g.beginPath();
        if (n === up) { g.moveTo(end + 8, y + 32); g.lineTo(end + 28, y + 32); g.lineTo(end + 18, y + 16); } else { g.moveTo(end + 8, y + 18); g.lineTo(end + 28, y + 18); g.lineTo(end + 18, y + 34); }
        g.fill();
      }
      this.bar(g, LEFT + 178, y + 20, 218, 12, (numbers[n] ?? 0) / best, STAT_COLOURS[n] ?? INK);
      this.right(g, m, String(numbers[n] ?? 0), (RIGHT + room.list) - 18, y + 8, INK);
    });
    const level = u8[facts + 5] ?? 1, points = u32[(facts + 0x10) >> 2] ?? 0, need = (l: number) => u32[(rom + EXPERIENCE) / 4 + (u8[about + 19] ?? 0) * LEVELS + l] ?? 0;
    const from = need(level), to = need(Math.min(TOP_LEVEL, level + 1)), y = TOP + 390;
    g.fillStyle = PANEL;
    slab(g, LEFT, y, (RIGHT + room.list) - LEFT, 112);
    this.say(g, m, 'EXP. POINTS', LEFT + 28, y + 6, 2, FAINT);
    this.right(g, m, String(points), (RIGHT + room.list) - 18, y + 6, INK);
    this.say(g, m, 'NEXT LEVEL', LEFT + 28, y + 42, 2, FAINT);
    this.right(g, m, level >= TOP_LEVEL ? '-' : String(Math.max(0, to - points)), (RIGHT + room.list) - 18, y + 42, INK);
    this.bar(g, LEFT + 24, y + 86, 438, 10, to > from ? (points - from) / (to - from) : 1, ACCENT);
  }

  private moves(g: G, m: SummaryMemory, at: number, contest: boolean): void {
    const { u8, u16 } = m, facts = at + FACTS, learning = u8[at + MODE] === LEARNING, fresh = u16[(at + NEW_MOVE) >> 1] ?? 0, step = this.step(m);
    const swapping = step === SWAPPING, choosing = learning || swapping || step === CHOOSING, cursor = u8[at + (swapping ? SECOND : FIRST)] ?? 0, held = swapping ? u8[at + FIRST] ?? -1 : -1;
    const list = [0, 1, 2, 3].map((n) => this.move(m, u16[(facts + 0x14) / 2 + n] ?? 0, u8[facts + 0x1c + n] ?? 0, ((u8[facts + 0x34] ?? 0) >> (n * 2)) & 3));
    if (fresh) list.push(this.move(m, fresh, -1, 0));
    list.forEach((move, n) => this.moveRow(g, m, move, TOP + n * 64, contest, choosing && n === cursor, n === held, n === 4));
    const wide = (RIGHT + room.list) - LEFT;
    if (choosing) list.forEach((move, n) => { if (move) taps.line(`move ${n}`, n, cursor, LEFT, TOP + n * 64, wide, 62, learning); });
    else taps.add('moves', LEFT, TOP, wide, 4 * 64, 'A');
    if (choosing && !fresh) {
      taps.line('move 4', 4, cursor, 740, TOP + 4 * 64 - 2, (RIGHT + room.list) - 740, 50);
      const here = cursor === 4;
      g.fillStyle = here ? INK : PANEL;
      slab(g, 756, TOP + 4 * 64, (RIGHT + room.list) - 756, 44);
      this.right(g, m, 'CANCEL', (RIGHT + room.list) - 36, TOP + 4 * 64 + 6, here ? DARK_INK : FAINT, here ? ON_LIGHT : undefined);
    }
    const chosen = choosing ? list[cursor] : null, y = 430;
    g.fillStyle = PANEL;
    slab(g, LEFT, y, (RIGHT + room.list) - LEFT, 176);
    if (!chosen) {
      if (!choosing) this.say(g, m, 'Tap a move to read about it', LEFT + 28, y + 52, 2, FAINT);
      if (!choosing) this.say(g, m, 'or to change their order.', LEFT + 28, y + 86, 2, FAINT);
      return;
    }
    if (contest) {
      const effect = u8[m.rom + CONTEST_MOVES + chosen.id * 8] ?? 0, score = m.rom + CONTEST_EFFECTS + effect * 4;
      this.hearts(g, m, 'APPEAL', LEFT + 26, y + 12, u8[score + 1] ?? 0, '#ff6b81');
      this.hearts(g, m, 'JAM', LEFT + 26, y + 46, u8[score + 2] ?? 0, '#8d99b0');
      this.lines(g, m, this.pointed(m, CONTEST_NOTES + effect * 4, 120), LEFT + 22, y + 92);
      return;
    }
    this.say(g, m, 'POWER', LEFT + 26, y + 12, 2, FAINT);
    this.say(g, m, chosen.power > 1 ? String(chosen.power) : '-', LEFT + 126, y + 12, 2, INK);
    this.say(g, m, 'ACCURACY', LEFT + 226, y + 12, 2, FAINT);
    this.right(g, m, chosen.sure ? `${chosen.sure}%` : '-', (RIGHT + room.list) - 18, y + 12, INK);
    this.lines(g, m, chosen.about, LEFT + 22, y + 58);
    if (learning && this.isHidden(m, chosen.id)) this.say(g, m, 'HM moves cannot be forgotten here.', LEFT + 18, y + 134, 2, '#ffb545');
  }

  private moveRow(g: G, m: SummaryMemory, move: Known | null, y: number, contest: boolean, chosen: boolean, held: boolean, fresh: boolean): void {
    const look = move ? (m.u8[m.rom + CONTEST_MOVES + move.id * 8 + 1] ?? 0) & 7 : 0, colour = !move ? '#5a6883' : contest ? LOOK_COLOURS[look] ?? FAINT : TYPE_COLOURS[move.type] ?? FAINT, ink = chosen ? DARK_INK : INK, under = chosen ? ON_LIGHT : undefined;
    g.fillStyle = chosen ? INK : PANEL;
    slab(g, LEFT, y, (RIGHT + room.list) - LEFT, 58);
    g.fillStyle = held ? '#ffb545' : chosen ? ACCENT : colour;
    edge(g, LEFT, y, 8, 58);
    if (held) { g.strokeStyle = '#ffb545'; g.lineWidth = 4; g.strokeRect(LEFT + 12, y + 2, (RIGHT + room.list) - LEFT - 14, 54); }
    if (!move) { this.say(g, m, '-', LEFT + 140, y + 12, 2, FAINT); return; }
    this.chip(g, m, (contest ? LOOKS[look] : TYPE_NAMES[move.type]) ?? '', LEFT + 24, y + 16, colour);
    this.say(g, m, move.name, LEFT + 140, y + 12, 2, ink, under);
    this.right(g, m, fresh ? 'NEW' : `${move.pp}/${move.most}`, (RIGHT + room.list) - 18, y + 12, fresh ? '#d99a20' : move.pp ? (chosen ? DARK_FAINT : FAINT) : '#ff8a80', under);
  }

  private move(m: SummaryMemory, id: number, pp: number, raised: number): Known | null {
    if (!id) return null;
    const at = m.rom + MOVES + id * MOVE_SIZE, base = m.u8[at + 4] ?? 0;
    return { id, pp, most: base + Math.floor((base * 20 * raised) / 100), name: words(m.u8, m.rom + MOVE_NAMES + id * MOVE_NAME, MOVE_NAME), type: m.u8[at + 2] ?? 0, power: m.u8[at + 1] ?? 0, sure: m.u8[at + 3] ?? 0, about: this.pointed(m, MOVE_NOTES + (id - 1) * 4, 120) };
  }

  private step(m: SummaryMemory): number {
    for (let at = m.iwram + TASKS, n = 0; n < 16; n++, at += TASK_SIZE) {
      const step = m.u32[at >> 2] ?? 0;
      if (m.u8[at + 4] === 1 && (step === CHOOSING || step === SWAPPING)) return step;
    }
    return 0;
  }

  private isHidden(m: SummaryMemory, id: number): boolean {
    for (let n = 0; n < HM_COUNT; n++) if (m.u16[(m.rom + HMS) / 2 + n] === id) return true;
    return false;
  }

  private pointed(m: SummaryMemory, at: number, limit: number): string {
    const from = (m.u32[(m.rom + at) >> 2] ?? 0) - 0x08000000;
    return from > 0 && from < 0x1000000 ? words(m.u8, m.rom + from, limit) : '';
  }

  private lines(g: G, m: SummaryMemory, text: string, x: number, y: number): void { text.split('\n').forEach((line, n) => this.say(g, m, line, x, y + n * 34, 2, INK)); }

  private hearts(g: G, m: SummaryMemory, label: string, x: number, y: number, score: number, colour: string): void {
    this.say(g, m, label, x, y, 2, FAINT);
    for (let n = 0; n < 8; n++) {
      const cx = x + 130 + n * 36, cy = y + 16;
      g.fillStyle = n < score / 10 ? colour : 'rgba(255, 255, 255, 0.08)';
      g.beginPath();
      g.moveTo(cx, cy + 11); g.bezierCurveTo(cx - 20, cy - 3, cx - 9, cy - 16, cx, cy - 6); g.bezierCurveTo(cx + 9, cy - 16, cx + 20, cy - 3, cx, cy + 11);
      g.fill();
    }
  }

  private fact(g: G, m: SummaryMemory, label: string, value: string, y: number): void {
    g.fillStyle = PANEL;
    slab(g, LEFT, y, (RIGHT + room.list) - LEFT, 50);
    g.fillStyle = ACCENT;
    edge(g, LEFT, y, 6, 50);
    this.say(g, m, label, LEFT + 28, y + 8, 2, FAINT);
    this.right(g, m, value, (RIGHT + room.list) - 18, y + 8, INK);
  }

  private bar(g: G, x: number, y: number, wide: number, tall: number, part: number, colour: string): void {
    g.fillStyle = '#111827';
    g.fillRect(x, y, wide, tall);
    g.fillStyle = colour;
    g.fillRect(x, y, Math.ceil((wide * Math.max(0, Math.min(1, part))) / 2) * 2, tall);
  }

  private chip(g: G, m: SummaryMemory, text: string, x: number, y: number, colour: string): number {
    const wide = this.font.width(m.u8, m.rom, text) * 2 + 16;
    g.fillStyle = colour;
    g.fillRect(x, y, wide, 26);
    this.say(g, m, text, x + 9, y - 2, 2, INK);
    return wide;
  }

  private right(g: G, m: SummaryMemory, text: string, x: number, y: number, colour: string, shadow?: string): void { this.say(g, m, text, x - this.font.width(m.u8, m.rom, text) * 2, y, 2, colour, shadow); }

  private say(g: G, m: SummaryMemory, text: string, x: number, y: number, size: number, colour: string, shadow?: string): number { return this.font.write(g, m.u8, m.rom, text, x, y, size, colour, shadow); }

  private picture(key: string, figure: { px: Uint8Array; colours: Uint8Array }): HTMLCanvasElement {
    const known = this.pictures.get(key);
    if (known) return known;
    const out = Object.assign(document.createElement('canvas'), { width: 96, height: 96 }), image = new ImageData(96, 96), { colours } = figure;
    new Uint32Array(image.data.buffer).set(Uint32Array.from(figure.px, (v) => (v ? (0xff000000 | ((colours[v * 4 + 2] ?? 0) << 16) | ((colours[v * 4 + 1] ?? 0) << 8) | (colours[v * 4] ?? 0)) >>> 0 : 0)));
    out.getContext('2d')?.putImageData(image, 0, 0);
    this.pictures.set(key, out);
    return out;
  }
}
