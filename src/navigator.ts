import { type Paper, Pen } from './pen';
import { taps } from './taps';
import { ACCENT, DARK_INK, FAINT, INK, ON_LIGHT, PANEL, edge, room, slab, stage } from './windows';

/** Draws the PokéNav's menus over the game's own, which keep the cursor and every choice. */
type G = CanvasRenderingContext2D;

const PARTS = 0x3cf40, MENU = 0x14, MAP = 0x50, HOENN = ['HOENN MAP', 'See where you are in HOENN.'], CONDITION = ['CONDITION', 'See how your POKéMON shine.'], CALLS = ['MATCH CALL', 'Call a TRAINER you know.'], RIBBONS = ['RIBBONS', 'Look at the RIBBONS you won.'], OFF = ['SWITCH OFF', 'Put the POKéNAV away.'], BACK = ['CANCEL', 'Go back.'];
const MENUS = [
  [HOENN, CONDITION, OFF], [HOENN, CONDITION, CALLS, OFF], [HOENN, CONDITION, CALLS, RIBBONS, OFF],
  [['PARTY', 'Look at your party in detail.'], ['SEARCH', 'Look for POKéMON by condition.'], BACK],
  [...['COOL', 'BEAUTY', 'CUTE', 'SMART', 'TOUGH'].map((name) => [name, `Look for ${name} POKéMON.`]), BACK],
];
const COLOURS: Record<string, string> = { 'HOENN MAP': '#3f9f5f', CONDITION: '#6a5acd', 'MATCH CALL': '#d9822c', RIBBONS: '#d9527f', PARTY: '#6a5acd', SEARCH: '#4a78c8', COOL: '#dd6a2c', BEAUTY: '#4a78c8', CUTE: '#d9527f', SMART: '#3f9f5f', TOUGH: '#c99a16' };
const SPLIT = 404, FLOOR = 512;

/** Which part of the PokéNav is open. Most parts have a screen of their own that is not a menu. */
export function partOf({ u32, wram }: Paper): { menu: number; map: boolean } {
  const host = (p: number) => (p >= 0x02000000 && p < 0x02040000 ? wram + p - 0x02000000 : 0), parts = host(u32[(wram + PARTS) >> 2] ?? 0);
  return parts ? { menu: host(u32[(parts + MENU) >> 2] ?? 0), map: (u32[(parts + MAP) >> 2] ?? 0) !== 0 } : { menu: 0, map: false };
}

export class Navigator {
  private readonly pen = new Pen();

  draw(g: G, m: Paper, menu: number, fade: number, now: number): boolean {
    const items = MENUS[m.u16[menu >> 1] ?? -1], cursor = m.u16[(menu + 2) >> 1] ?? 0, chosen = items?.[cursor];
    if (!items || !chosen) return false;
    const [title = '', hint = ''] = chosen, colour = COLOURS[title] ?? '#5a6883', right = 944 + room.list, tall = Math.min(84, 560 / items.length), top = (640 - tall * items.length) / 2;
    stage(g, colour, SPLIT, FLOOR, now);
    this.pen.say(g, m, 'POKéNAV', 24, 150, 5, INK);
    this.pen.say(g, m, title, 24, 290, 3, INK);
    hint.split(' ').reduce<string[]>((lines, word) => { const last = lines.at(-1) ?? ''; return this.pen.width(m, `${last} ${word}`, 2) > 320 ? [...lines, word] : [...lines.slice(0, -1), `${last} ${word}`.trim()]; }, ['']).forEach((line, n) => this.pen.say(g, m, line, 24, 350 + n * 34, 2, FAINT));
    items.forEach(([name = ''], n) => {
      const here = n === cursor, x = 452 - (here ? 18 : 0) - n * 5, y = top + n * tall;
      g.fillStyle = here ? INK : PANEL;
      slab(g, x, y, right - x, tall - 10);
      g.fillStyle = here ? ACCENT : COLOURS[name] ?? '#5a6883';
      edge(g, x, y, 10, tall - 10);
      this.pen.say(g, m, name, x + 48, y + (tall - 10) / 2 - 24, 3, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
      taps.line(name, n, cursor, x - 20, y - 5, right - x + 40, tall);
    });
    this.pen.dim(g, fade);
    return true;
  }
}
