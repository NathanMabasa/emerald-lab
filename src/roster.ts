import type { Black, Figure } from './black';
import { Font } from './font';
import { type Member, readParty } from './party';
import { taps } from './taps';
import { type BackgroundPixel, H, INK, FAINT, TYPE_COLOURS, TYPE_NAMES, W, Windows, edge, flood, room, slab, stage } from './windows';

/** Draws the party screen over the game's own, which keeps running underneath and still owns the cursor and every choice. */
export interface MenuMemory { u8: Uint8Array; wram: number; rom: number }
type G = CanvasRenderingContext2D;

const MENU = 0x3cec8, LAYOUT = MENU + 8, CURSOR = MENU + 9, CARRIED = MENU + 10, ACTION = MENU + 11, INSIDE = 0x3cec4, CHOICES = 0xf, CHOICE_COUNT = 0x17, SWITCH = 1, SWITCHING = 8, SHARING_HEALTH = 10, TWO_PLAYERS = 2, CONFIRM = 6, CANCEL = 7;
// Colour numbers the game uses inside a party box: its lettering, and the first one only the health bar needs.
const LETTERING = 3, BAR_COLOURS = 9;
const FLOOR = 512, SPLIT = 404, ROW = 78, STEP = 83;
const STATUS_COLOURS = { SLP: '#7b8494', PSN: '#a04bb0', BRN: '#d8542f', FRZ: '#3f9ec4', PAR: '#c29a14', FNT: '#b3303d' };

/** While someone is being moved, or is giving their own health, the game keeps them in one place and moves a second cursor. */
const cursorAt = (u8: Uint8Array, wram: number) => wram + ([SWITCHING, SHARING_HEALTH].includes(u8[wram + ACTION] ?? 0) ? CARRIED : CURSOR);
/** Puts the cursor straight on one of the team. */
export const pointMember = (u8: Uint8Array, wram: number, n: number): void => { u8[cursorAt(u8, wram)] = n; };
export const movingMember = (u8: Uint8Array, wram: number): boolean => u8[wram + ACTION] === SWITCHING;
/** Which line of the open list moves a Pokemon, or -1. */
export function switchLine(u8: Uint8Array, u32: Uint32Array, wram: number): number {
  const at = (u32[(wram + INSIDE) >> 2] ?? 0) - 0x02000000;
  return at < 0 || at >= 0x40000 ? -1 : u8.subarray(wram + at + CHOICES, wram + at + CHOICES + Math.min(8, u8[wram + at + CHOICE_COUNT] ?? 0)).indexOf(SWITCH);
}

export class Roster {
  private readonly font = new Font();
  private readonly pictures = new Map<string, HTMLCanvasElement>();
  private readonly windows = new Windows();
  private readonly health = new Map<string, number>();
  private readonly slide = [0, 0, 0, 0, 0, 0];
  private shown = 0;
  private changedAt = 0;
  private seen = 0;
  /** True while the team can be put in another order by dragging. */
  loose = false;

  constructor(private readonly black: Black) {}

  /** Returns false to leave the game's own screen showing. */
  draw(g: G, m: MenuMemory, pixel: BackgroundPixel, fade: number, now: number): boolean {
    const { u8, wram, rom } = m, layout = ((u8[wram + LAYOUT] ?? 0) >> 4) & 3, team = readParty(u8, wram, rom);
    if (!this.black.ready || layout >= TWO_PLAYERS || !team.length) return false;
    if (now - this.seen > 500) { this.health.clear(); this.shown = 0; this.changedAt = now; }
    const passed = Math.min(100, now - this.seen), second = cursorAt(u8, wram) === wram + CARRIED, cursor = u8[cursorAt(u8, wram)] ?? 0, carried = second ? u8[wram + CURSOR] ?? -1 : -1;
    this.seen = now;
    if (cursor < team.length && cursor !== this.shown) { this.shown = cursor; this.changedAt = now; }
    const star = team[Math.min(this.shown, team.length - 1)] as Member;
    g.save();
    g.textBaseline = 'alphabetic';
    stage(g, star.egg ? '#7d7a68' : TYPE_COLOURS[star.types[0] ?? 0] ?? INK, SPLIT, FLOOR, now);
    this.showcase(g, m, star, now);
    team.forEach((_, n) => taps.line(`member ${n}`, n, cursor, 420, 10 + n * STEP, 524 + room.list, ROW));
    team.forEach((member, n) => this.row(g, m, member, n, { chosen: n === cursor, carried: n === carried, double: layout === 1 }, pixel, passed, now));
    const choices = this.choices(pixel);
    if (choices !== 'none') this.button(g, m, 'CANCEL', choices === 'both' ? 582 : 560, cursor === CANCEL);
    if (choices === 'both') this.button(g, m, 'CONFIRM', 534, cursor === CONFIRM);
    this.windows.draw(g, pixel, 2, 14);
    this.loose = ((u8[wram + LAYOUT] ?? 0) & 15) === 0 && !u8[wram + ACTION] && !this.windows.listing && team.length > 1 && choices === 'cancel';
    if (this.loose) this.say(g, m, 'Drag to reorder', 750 + room.list, 516, 2, FAINT);
    const held = taps.held, lifted = held ? team[Number(held.key.split(' ')[1])] : undefined;
    if (held && lifted) this.carry(g, m, lifted, held.x - taps.from, held.y, team.findIndex((_, n) => taps.at(held.x, held.y)?.key === `member ${n}`), held.key);
    if (fade < 0.97) { flood(g, `rgba(0, 0, 0, ${1 - fade})`); }
    g.restore();
    return true;
  }

  private showcase(g: G, m: MenuMemory, star: Member, now: number): void {
    const enter = 1 - (1 - Math.min(1, (now - this.changedAt) / 240)) ** 3, figure = star.egg ? null : this.black.mon(star.dex, false, star.shiny);
    g.save();
    g.globalAlpha = enter;
    g.fillStyle = 'rgba(11, 18, 48, 0.4)';
    g.beginPath();
    g.ellipse(196, 262, 104, 16, 0, 0, Math.PI * 2);
    g.fill();
    if (figure) {
      const wide = figure.right - figure.left, tall = figure.bottom - figure.top, size = Math.min(4.5, 236 / tall, 340 / wide), breath = star.hp ? 1 + Math.sin(now / 560) * 0.016 : 1;
      if (!star.hp) g.filter = 'grayscale(0.8) brightness(0.75)';
      g.imageSmoothingEnabled = false;
      g.drawImage(this.portrait(star, figure), figure.left, figure.top, wide, tall, 196 - (wide * size) / 2 - (1 - enter) * 40, 266 - tall * size * breath, wide * size, tall * size * breath);
      g.filter = 'none';
    } else this.egg(g, 196, 262, 3);
    g.restore();
    if (star.egg) { this.say(g, m, 'EGG', 24, 288, 3, INK); return; }
    const end = this.say(g, m, star.name, 24, 280, 3, INK);
    if (star.gender) this.say(g, m, star.gender, end + 6, 280, 3, star.gender === '♂' ? '#7fc0ff' : '#ff9dbb');
    const level = `Lv ${star.level}`;
    this.say(g, m, level, 344 - this.font.width(m.u8, m.rom, level) * 2, 288, 2, INK);
    star.types.reduce((x, type) => x + this.chip(g, m, TYPE_NAMES[type] ?? '', x, 332, TYPE_COLOURS[type] ?? FAINT) + 6, 24);
    if (star.item) this.say(g, m, star.item, 340 - this.font.width(m.u8, m.rom, star.item) * 2, 329, 2, FAINT);
    star.moves.forEach((move, n) => {
      const y = 368 + n * 34;
      g.fillStyle = 'rgba(255, 255, 255, 0.07)';
      g.fillRect(24, y, 326 - n * 4, 30);
      g.fillStyle = TYPE_COLOURS[move.type] ?? FAINT;
      g.fillRect(24, y, 6, 30);
      this.say(g, m, move.name, 42, y, 2, INK);
      const left = `PP ${move.pp}`;
      this.say(g, m, left, 336 - n * 4 - this.font.width(m.u8, m.rom, left) * 2, y, 2, move.pp ? FAINT : '#ff8a80');
    });
  }

  /** The one under the finger, and a frame round the place they would take. */
  private carry(g: G, m: MenuMemory, member: Member, x: number, y: number, over: number, key: string): void {
    if (over >= 0 && key !== `member ${over}`) { g.strokeStyle = '#ffb545'; g.lineWidth = 6; g.strokeRect(436, 12 + over * STEP, 506 + room.list, ROW - 4); }
    g.save();
    g.globalAlpha = 0.92;
    g.fillStyle = 'rgba(9, 13, 24, 0.5)';
    slab(g, x - 142, y - 32, 300, 76);
    g.fillStyle = '#ffb545';
    slab(g, x - 150, y - 40, 300, 76);
    const walker = member.egg ? null : this.black.swimmer(member.dex, member.shiny, 'down', 0);
    g.imageSmoothingEnabled = false;
    if (walker) g.drawImage(this.canvas(`w${member.dex}${member.shiny}0`, walker.wide, walker.tall, () => walker.px), x - 96 - walker.wide, y + 30 - walker.tall * 2, walker.wide * 2, walker.tall * 2);
    else this.egg(g, x - 96, y + 28, 1);
    this.say(g, m, member.egg ? 'EGG' : member.name, x - 46, y - 18, 2, '#172036', 'rgba(23, 32, 54, 0.18)');
    g.restore();
  }

  private row(g: G, m: MenuMemory, member: Member, n: number, { chosen, carried, double }: { chosen: boolean; carried: boolean; double: boolean }, pixel: BackgroundPixel, passed: number, now: number): void {
    const out = (this.slide[n] = (this.slide[n] ?? 0) + ((chosen ? 1 : 0) - (this.slide[n] ?? 0)) * Math.min(1, passed / 70));
    const x = 452 - out * 18 - n * 5, y = 10 + n * STEP, right = 944 + room.list, dead = member.status === 'FNT', beat = dead ? 0 : Math.floor(now / (chosen ? 180 : 420)) % 2;
    g.fillStyle = chosen ? '#f2f6fa' : dead ? '#3a2430' : '#25304a';
    slab(g, x, y, right - x, ROW);
    g.fillStyle = carried ? '#ffb545' : chosen ? '#4aa8ff' : dead ? '#b3303d' : TYPE_COLOURS[member.types[0] ?? 0] ?? FAINT;
    edge(g, x, y, 8, ROW);
    if (carried) { g.strokeStyle = '#ffb545'; g.lineWidth = 4; g.strokeRect(x + 12, y + 2, right - x - 14, ROW - 4); }
    const ink = chosen ? '#172036' : INK, quiet = chosen ? '#5a6883' : FAINT, under = chosen ? 'rgba(23, 32, 54, 0.18)' : undefined;
    if (member.egg) this.egg(g, x + 54, y + 66, 1);
    else {
      const walker = this.black.swimmer(member.dex, member.shiny, 'down', beat);
      if (walker) {
        const size = Math.min(2, 70 / walker.tall, 84 / walker.wide);
        if (dead) g.filter = 'grayscale(1) brightness(0.8)';
        g.imageSmoothingEnabled = false;
        g.drawImage(this.canvas(`w${member.dex}${member.shiny}${beat}`, walker.wide, walker.tall, () => walker.px), x + 54 - (walker.wide * size) / 2, y + ROW - 6 - walker.tall * size, walker.wide * size, walker.tall * size);
        g.filter = 'none';
      }
    }
    const end = this.say(g, m, member.egg ? 'EGG' : member.name, x + 104, y + 6, 2, ink, under);
    if (member.egg) return;
    if (member.gender) this.say(g, m, member.gender, end + 4, y + 6, 2, member.gender === '♂' ? '#3f8fe0' : '#e0567f', under);
    if (member.status) this.chip(g, m, member.status, x + 104, y + 44, STATUS_COLOURS[member.status]);
    else this.say(g, m, `Lv ${member.level}`, x + 104, y + 40, 2, quiet, under);
    if (member.item) { g.fillStyle = '#ffb545'; g.fillRect(x + 84, y + 58, 10, 10); g.fillStyle = '#8a5a12'; g.fillRect(x + 88, y + 58, 2, 10); }
    if (this.verdict(g, n, double, pixel, y, ink)) return;
    const key = `${member.dex}:${member.name}:${member.max}:${n}`, before = this.health.get(key) ?? member.hp, hp = Math.abs(member.hp - before) < 0.3 ? member.hp : before + (member.hp - before) * Math.min(1, passed / 260);
    this.health.set(key, hp);
    const part = member.max ? hp / member.max : 0, text = `${Math.round(hp)}/${member.max}`;
    g.fillStyle = chosen ? '#c9d3e2' : '#111827';
    g.fillRect(700 + room.list, y + 20, 228, 12);
    g.fillStyle = part > 0.5 ? '#38b46a' : part > 0.2 ? '#e0a526' : '#dc4343';
    g.fillRect(700 + room.list, y + 20, Math.ceil((228 * part) / 2) * 2, 12);
    g.fillStyle = 'rgba(255, 255, 255, 0.28)';
    g.fillRect(700 + room.list, y + 20, Math.ceil((228 * part) / 2) * 2, 4);
    this.say(g, m, text, 928 + room.list - this.font.width(m.u8, m.rom, text) * 2, y + 40, 2, ink, under);
  }

  /** The game swaps the health bar for words such as ABLE! when it asks who can use something. Shows those words. */
  private verdict(g: G, n: number, double: boolean, pixel: BackgroundPixel, y: number, ink: string): boolean {
    const lead = n < (double ? 2 : 1), left = lead ? 20 : 173, top = lead ? 58 + (double ? n * 56 - 16 : 0) : double ? 12 + (n - 2) * 32 : 12 + (n - 1) * 24;
    const marks: [number, number][] = [];
    for (let dy = 0; dy < 16; dy++) for (let dx = 0; dx < 64; dx++) {
      const v = pixel(0, left + dx, top + dy) & 15;
      if (v >= BAR_COLOURS) return false;
      if (v === LETTERING) marks.push([dx, dy]);
    }
    if (!marks.length) return false;
    const from = Math.min(...marks.map(([dx]) => dx)), wide = Math.max(...marks.map(([dx]) => dx)) + 1 - from, high = Math.min(...marks.map(([, dy]) => dy));
    g.fillStyle = ink;
    for (const [dx, dy] of marks) g.fillRect(928 + room.list - (wide - dx + from) * 3, y + 24 + (dy - high) * 3, 3, 3);
    return true;
  }

  /** Where the game has written CONFIRM and CANCEL. It hides them when the player has to choose someone. */
  private choices(pixel: BackgroundPixel): 'none' | 'cancel' | 'both' {
    for (let y = 128; y < H; y++) for (let x = 192; x < W; x++) if ((pixel(0, x, y) & 15) === LETTERING) return y < 136 ? 'both' : 'cancel';
    return 'none';
  }

  private button(g: G, m: MenuMemory, label: string, y: number, chosen: boolean): void {
    g.fillStyle = chosen ? '#f2f6fa' : '#25304a';
    slab(g, 760 + room.list, y, 184, 40);
    taps.add(label, 740 + room.list, y - 4, 220, 48, chosen ? 'A' : 'Down');
    g.fillStyle = chosen ? '#4aa8ff' : '#5a6883';
    edge(g, 760 + room.list, y, 8, 40);
    this.say(g, m, label, 852 + room.list - this.font.width(m.u8, m.rom, label), y + 5, 2, chosen ? '#172036' : INK, chosen ? 'rgba(23, 32, 54, 0.18)' : undefined);
  }

  private say(g: G, m: MenuMemory, text: string, x: number, y: number, size: number, colour: string, shadow?: string): number { return this.font.write(g, m.u8, m.rom, text, x, y, size, colour, shadow); }

  private chip(g: G, m: MenuMemory, text: string, x: number, y: number, colour: string): number {
    const wide = this.font.width(m.u8, m.rom, text) * 2 + 16;
    g.fillStyle = colour;
    g.fillRect(x, y, wide, 26);
    this.say(g, m, text, x + 9, y - 2, 2, INK);
    return wide;
  }

  egg(g: G, x: number, y: number, size: number): void {
    g.fillStyle = '#f3ead0';
    g.beginPath(); g.ellipse(x, y - 26 * size, 20 * size, 26 * size, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#7fb46a';
    for (const [dx, dy, r] of [[-8, -34, 5], [8, -22, 6], [-6, -12, 4], [5, -43, 3]] as const) { g.beginPath(); g.arc(x + dx * size, y + dy * size, r * size, 0, Math.PI * 2); g.fill(); }
  }

  portrait(star: Pick<Member, 'dex' | 'shiny'>, figure: Figure): HTMLCanvasElement {
    return this.canvas(`p${star.dex}${star.shiny}`, 96, 96, () => Uint32Array.from(figure.px, (v) => (v ? (0xff000000 | ((figure.colours[v * 4 + 2] ?? 0) << 16) | ((figure.colours[v * 4 + 1] ?? 0) << 8) | (figure.colours[v * 4] ?? 0)) >>> 0 : 0)));
  }

  canvas(key: string, width: number, height: number, make: () => Uint32Array): HTMLCanvasElement {
    const known = this.pictures.get(key);
    if (known) return known;
    const out = Object.assign(document.createElement('canvas'), { width, height }), image = new ImageData(width, height);
    new Uint32Array(image.data.buffer).set(make());
    out.getContext('2d')?.putImageData(image, 0, 0);
    this.pictures.set(key, out);
    return out;
  }
}
