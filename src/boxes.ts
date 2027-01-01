import type { Black } from './black';
import { Font } from './font';
import { STORED_SIZE, type Stored, readParty, readStored, words } from './party';
import type { Roster } from './roster';
import { ACROSS, EACH, IN_BOX, IN_PARTY, ON_BUTTONS, ON_TITLE, toButton, toSquare, toTitle } from './reach';
import { type Press, taps } from './taps';
import { ACCENT, type BackgroundPixel, DARK_INK, FAINT, INK, ON_LIGHT, PANEL, TYPE_COLOURS, TYPE_NAMES, Windows, edge, flood, room, slab, stage } from './windows';

/** Draws the PC's boxes over the game's own, which keep running underneath and still own the cursor and every choice. */
export interface BoxMemory { u8: Uint8Array; u32: Uint32Array; wram: number; iwram: number; rom: number }
type G = CanvasRenderingContext2D;

const SCREEN = 0x39d08, CHOOSER = 0x39d04, OPTION = 0x39d0d, AREA = 0x39d78, PLACE = 0x39d79, HOLDING = 0x39d7a, STORAGE = 0x5d94;
const CHOSEN_BOX = 0x244, LEVEL = 0xcec, NAMES = 0x8344, NAME_SIZE = 9;
// How long the game takes to listen again once its hand has landed, in milliseconds.
const SETTLES = 70;
const TAKING_ITEMS = 3, BOXES = 14, TEAM = 6, WINDOW_BANK = 15;
const FLOOR = 512, SPLIT = 404, LEFT = 428, TOP = 78, ROW = 88;

export class Boxes {
  private readonly font = new Font();
  private readonly windows = new Windows();
  private star: Stored | null = null;
  private seen = 0;
  private changedAt = 0;
  private rest = '';
  private restedAt = 0;

  constructor(private readonly black: Black, private readonly roster: Roster) {}

  /** Returns false to leave the game's own screen showing. */
  draw(g: G, m: BoxMemory, pixel: BackgroundPixel, fade: number, now: number): boolean {
    const { u8, u32, wram, iwram, rom } = m, place = (p: number) => (p >= 0x02000000 && p < 0x02040000 ? wram + p - 0x02000000 : 0);
    const screen = place(u32[(wram + SCREEN) >> 2] ?? 0), storage = place(u32[(iwram + STORAGE) >> 2] ?? 0);
    if (!this.black.ready || !screen || !storage) return false;
    if (now - this.seen > 500) { this.star = null; this.changedAt = now; }
    this.seen = now;
    const area = u8[wram + AREA] ?? 0, cursor = u8[wram + PLACE] ?? 0, holding = (u8[wram + HOLDING] ?? 0) === 1, items = u8[wram + OPTION] === TAKING_ITEMS, open = Math.min(BOXES - 1, u8[storage] ?? 0);
    const kept = Array.from({ length: EACH }, (_, n) => readStored(u8, storage + 4 + (open * EACH + n) * STORED_SIZE, rom)), team = readParty(u8, wram, rom);
    const under = area === IN_BOX ? kept[cursor] ?? null : area === IN_PARTY ? team[cursor] ?? null : null;
    if (!holding && (under?.name !== this.star?.name || under?.dex !== this.star?.dex)) { this.star = under; this.changedAt = now; }
    const rest = `${area} ${cursor} ${open}`;
    if (rest !== this.rest) { this.rest = rest; this.restedAt = now; }
    taps.rest = rest;
    taps.settling = now - this.restedAt < SETTLES;
    g.save();
    g.textBaseline = 'alphabetic';
    stage(g, this.star && !this.star.egg ? TYPE_COLOURS[this.star.types[0] ?? 0] ?? INK : '#4b5f86', SPLIT, FLOOR, now);
    if (this.star) this.showcase(g, m, this.star, u8[screen + LEVEL] ?? 0, now);
    const right = 944 + room.list;
    if (area === IN_PARTY) this.party(g, m, team, cursor, holding, right, now);
    else this.box(g, m, kept, { area, cursor, holding, items, open, name: words(u8, storage + NAMES + open * NAME_SIZE, NAME_SIZE) }, right, now);
    this.windows.draw(g, pixel, 0, WINDOW_BANK, true, true);
    // The game never forgets where its picker was, but it empties it when it closes.
    const chooser = place(u32[(wram + CHOOSER) >> 2] ?? 0);
    if (chooser && u32[chooser >> 2] && this.windows.open && !this.windows.listing) this.choose(g, m, storage, Math.min(BOXES - 1, u8[chooser + CHOSEN_BOX] ?? 0), right);
    else if (this.windows.open && !this.windows.listing) taps.add('words', -room.left, 0, 960 + room.left + room.right, 640, 'A');
    if (fade < 0.97) flood(g, `rgba(0, 0, 0, ${1 - fade})`);
    g.restore();
    return true;
  }

  private showcase(g: G, m: BoxMemory, star: Stored, level: number, now: number): void {
    const enter = 1 - (1 - Math.min(1, (now - this.changedAt) / 200)) ** 3, figure = star.egg ? null : this.black.mon(star.dex, false, star.shiny);
    g.save();
    g.globalAlpha = enter;
    g.fillStyle = 'rgba(11, 18, 48, 0.4)';
    g.beginPath(); g.ellipse(196, 330, 104, 16, 0, 0, Math.PI * 2); g.fill();
    if (figure) {
      const wide = figure.right - figure.left, tall = figure.bottom - figure.top, size = Math.min(4.5, 270 / tall, 340 / wide), breath = 1 + Math.sin(now / 560) * 0.016;
      g.imageSmoothingEnabled = false;
      g.drawImage(this.roster.portrait(star, figure), figure.left, figure.top, wide, tall, 196 - (wide * size) / 2 - (1 - enter) * 40, 334 - tall * size * breath, wide * size, tall * size * breath);
    } else this.roster.egg(g, 196, 330, 3);
    g.restore();
    const end = this.say(g, m, star.egg ? 'EGG' : star.name, 24, 364, 3, INK);
    if (star.egg) return;
    if (star.gender) this.say(g, m, star.gender, end + 6, 364, 3, star.gender === '♂' ? '#7fc0ff' : '#ff9dbb');
    if (level) this.say(g, m, `Lv ${level}`, 24, 414, 2, INK);
    star.types.reduce((x, type) => {
      const text = TYPE_NAMES[type] ?? '', wide = this.wide(m, text, 2) + 16;
      g.fillStyle = TYPE_COLOURS[type] ?? FAINT;
      g.fillRect(x, 456, wide, 26);
      this.say(g, m, text, x + 9, 454, 2, INK);
      return x + wide + 6;
    }, 24);
    if (star.item) this.say(g, m, star.item, 24, 492, 2, FAINT);
  }

  private box(g: G, m: BoxMemory, kept: (Stored | null)[], { area, cursor, holding, items, open, name }: { area: number; cursor: number; holding: boolean; items: boolean; open: number; name: string }, right: number, now: number): void {
    const wide = (right - LEFT) / ACROSS, title = area === ON_TITLE, count = `${kept.filter(Boolean).length}/${EACH}`;
    g.fillStyle = title ? INK : PANEL;
    slab(g, LEFT + 66, 12, right - LEFT - 132, 54);
    g.fillStyle = ACCENT;
    edge(g, LEFT + 66, 12, 8, 54);
    this.say(g, m, name, LEFT + 96, 16, 3, title ? DARK_INK : INK, title ? ON_LIGHT : undefined);
    this.say(g, m, count, right - 84 - this.wide(m, count, 2), 24, 2, title ? '#5a6883' : FAINT, title ? ON_LIGHT : undefined);
    taps.add('title', LEFT + 66, 8, right - LEFT - 132, 62, toTitle(area, 'A'));
    for (const way of [-1, 1] as const) {
      const x = way < 0 ? LEFT + 24 : right - 28;
      g.fillStyle = INK;
      g.beginPath(); g.moveTo(x + way * 16, 39); g.lineTo(x - way * 10, 19); g.lineTo(x - way * 10, 59); g.fill();
      // Named by the box it leads to, so one tap turns one page.
      taps.add(`box ${(open + way + BOXES) % BOXES}`, x - 34, 4, 68, 70, toTitle(area, way < 0 ? 'Left' : 'Right'));
    }
    kept.forEach((mon, n) => {
      const x = LEFT + (n % ACROSS) * wide, y = TOP + Math.floor(n / ACROSS) * ROW, here = area === IN_BOX && n === cursor;
      g.fillStyle = here ? INK : mon ? PANEL : 'rgba(37, 48, 74, 0.45)';
      slab(g, x + 3, y + 3, wide - 6, ROW - 6);
      if (here) { g.fillStyle = holding ? '#ffb545' : ACCENT; edge(g, x + 3, y + 3, 8, ROW - 6); }
      if (mon) this.figure(g, mon, x + wide / 2 + 4, y + ROW - 10, 1, here, now, items && !mon.item);
      if (mon?.item) { g.fillStyle = '#ffb545'; g.fillRect(x + wide - 22, y + ROW - 24, 10, 10); g.fillStyle = '#8a5a12'; g.fillRect(x + wide - 18, y + ROW - 24, 2, 10); }
      if (here && holding && this.star) this.figure(g, this.star, x + wide / 2 + 4, y + ROW - 30 + Math.sin(now / 200) * 3, 1.15, true, now);
      if (mon || holding) taps.add(`square ${n}`, x, y, wide, ROW, toSquare(area, cursor, n));
    });
    (['PARTY', 'CLOSE'] as const).forEach((label, n) => this.button(g, m, label, n ? right - 190 : LEFT + 6, 546, area === ON_BUTTONS && cursor === n, toButton(area, cursor, n as 0 | 1)));
  }

  private party(g: G, m: BoxMemory, team: ReturnType<typeof readParty>, cursor: number, holding: boolean, right: number, now: number): void {
    this.say(g, m, 'PARTY', LEFT + 30, 16, 3, INK);
    const wide = (right - LEFT - 12) / 2, tall = 142;
    for (let n = 0; n < TEAM; n++) {
      const mon = team[n], x = LEFT + (n % 2) * (wide + 12), y = TOP + Math.floor(n / 2) * (tall + 8), here = n === cursor, ink = here ? DARK_INK : INK, shade = here ? ON_LIGHT : undefined;
      g.fillStyle = here ? INK : mon ? PANEL : 'rgba(37, 48, 74, 0.45)';
      slab(g, x, y, wide, tall);
      g.fillStyle = here ? (holding ? '#ffb545' : ACCENT) : mon ? TYPE_COLOURS[mon.types[0] ?? 0] ?? FAINT : '#3a4663';
      edge(g, x, y, 8, tall);
      if (mon) {
        this.figure(g, mon, x + 74, y + tall - 24, 1.35, here, now);
        this.say(g, m, mon.egg ? 'EGG' : mon.name, x + 126, y + 28, 2, ink, shade);
        if (!mon.egg) this.say(g, m, `Lv ${mon.level}`, x + 126, y + 68, 2, here ? '#5a6883' : FAINT, shade);
      }
      if (here && holding && this.star) this.figure(g, this.star, x + 74, y + tall - 44 + Math.sin(now / 200) * 3, 1.5, true, now);
      if (mon || holding) taps.line(`member ${n}`, n, cursor, x, y, wide, tall);
    }
    this.button(g, m, 'BACK', right - 190, 546, cursor === TEAM, cursor === TEAM ? 'A' : 'Down');
  }

  /** The game's own little picker, with every box laid out at once. */
  private choose(g: G, m: BoxMemory, storage: number, open: number, right: number): void {
    const { u8 } = m, wide = (right - LEFT) / 2, tall = 62;
    g.fillStyle = 'rgba(13, 18, 31, 0.94)';
    g.fillRect(LEFT - 8, 0, right - LEFT + 16 + room.right, 516);
    for (let n = 0; n < BOXES; n++) {
      const x = LEFT + (n % 2) * wide, y = 30 + Math.floor(n / 2) * 68, here = n === open, ink = here ? DARK_INK : INK, shade = here ? ON_LIGHT : undefined;
      let count = 0;
      for (let k = 0; k < EACH; k++) { const at = storage + 4 + (n * EACH + k) * STORED_SIZE; if (u8.subarray(at, at + 8).some(Boolean)) count++; }
      const text = `${count}/${EACH}`;
      g.fillStyle = here ? INK : PANEL;
      slab(g, x, y, wide - 10, tall);
      g.fillStyle = here ? ACCENT : '#5a6883';
      edge(g, x, y, 8, tall);
      this.say(g, m, words(u8, storage + NAMES + n * NAME_SIZE, NAME_SIZE), x + 30, y + 15, 2, ink, shade);
      this.say(g, m, text, x + wide - 26 - this.wide(m, text, 2), y + 15, 2, count === EACH ? '#e0567f' : here ? '#5a6883' : FAINT, shade);
      const ahead = (n - open + BOXES) % BOXES;
      taps.add(`pick ${n}`, x, y, wide - 10, tall, !ahead ? 'A' : ahead <= BOXES / 2 ? 'Right' : 'Left');
    }
  }

  private figure(g: G, mon: Pick<Stored, 'dex' | 'shiny' | 'egg'>, x: number, y: number, scale: number, lively: boolean, now: number, faint = false): void {
    g.save();
    if (faint) g.globalAlpha = 0.35;
    if (mon.egg) this.roster.egg(g, x, y, scale);
    else {
      const beat = Math.floor(now / (lively ? 180 : 420)) % 2, walker = this.black.swimmer(mon.dex, mon.shiny, 'down', beat);
      if (walker) {
        const size = Math.min(2, 70 / walker.tall, 84 / walker.wide) * scale;
        g.imageSmoothingEnabled = false;
        g.drawImage(this.roster.canvas(`w${mon.dex}${mon.shiny}${beat}`, walker.wide, walker.tall, () => walker.px), x - (walker.wide * size) / 2, y - walker.tall * size, walker.wide * size, walker.tall * size);
      }
    }
    g.restore();
  }

  private button(g: G, m: BoxMemory, label: string, x: number, y: number, chosen: boolean, next: Press): void {
    g.fillStyle = chosen ? INK : PANEL;
    slab(g, x, y, 184, 48);
    g.fillStyle = chosen ? ACCENT : '#5a6883';
    edge(g, x, y, 8, 48);
    this.say(g, m, label, x + 94 - this.wide(m, label, 1), y + 9, 2, chosen ? DARK_INK : INK, chosen ? ON_LIGHT : undefined);
    taps.add(label, x - 8, y - 8, 200, 64, next);
  }

  private wide(m: BoxMemory, text: string, size: number): number { return this.font.width(m.u8, m.rom, text) * size; }
  private say(g: G, m: BoxMemory, text: string, x: number, y: number, size: number, colour: string, shadow?: string): number { return this.font.write(g, m.u8, m.rom, text, x, y, size, colour, shadow); }
}
