/** Fortree's tree houses: decks and bridges hung at the height of the forest, huts standing on them and ladders up from the ground. */
export const FORTREE_SET = 0x3df7c4;
const ids = (text: string) => new Set(text.split(' ').map((n) => parseInt(n, 16)));
export const SIDES = ids('22b 22f 233 237 23b 23f'), BOARDS = ids('23c 23d 23e'), INDOORS = ids('22c 22d 22e 234 235 236'), ROOF = ids('224 225 226'), BRIDGE = ids('256 257 24e 24f'), SUNK = ids('257 24f'), UNDERPASS = ids('24e 24f'), LIP = ids('243 245 246 247'), LADDER = ids('245 24d');
export const PALM = ids('248 249 24a 250 251 252 241 273 25c'), IN_THE_WOODS = ids('22a 243 244 246 247 248 24a 250 252 224 226 256 257');
export const DECK_TOP = ids('22b 22c 22d 22e 22f'), HUT_DOOR_LEFT = 0x234, PALM_LEFT = 0x248, TRUNK = 0x241, SHORT_TRUNK = 0x25c, LADDER_TOP = 0x245, POSTS = ids('243 247');
/** The hut's walls narrow towards its doorstep: how far in each of the last rows begins. */
export const STEP_IN = [3, 4, 5, 5, 6, 7], HUT_ROWS = 48, LIP_H = 3, SAG = 2, DECK_EDGE = 4;
export const DECK_H = 26, GLOOM = 'rgba(6, 30, 28, 0.6)', REACH = 16;

export interface Pen {
  at: (x: number, y: number, z: number) => [number, number, number];
  rows: (g: CanvasRenderingContext2D, u: number, v: number, w: number, count: number, x: number, place: (row: number) => [number, number, number]) => void;
  quad: (g: CanvasRenderingContext2D, points: [number, number, number][]) => void;
}
interface Item { foot: number; hides?: (x: number, y: number) => boolean; house?: { c: number; from: number; to: number }; draw: (g: CanvasRenderingContext2D) => void; shade?: (g: CanvasRenderingContext2D) => void }
type Square = (id: number, layer: 0 | 1, x: number, y: number) => void;

export const isTreetop = (set: number, id: number): boolean => set === FORTREE_SET && (SIDES.has(id) || BOARDS.has(id) || INDOORS.has(id) || ROOF.has(id) || BRIDGE.has(id) || LIP.has(id) || LADDER.has(id) || PALM.has(id));
/** Squares where the forest shows behind or beneath something else. */
export const hasForest = (set: number, id: number): boolean => set === FORTREE_SET && IN_THE_WOODS.has(id);

/** The plank underfoot swaps to a lower copy of itself. For sorting the map, the two are the same square. */
export const unsunk = (id: number): number => (SUNK.has(id) ? id - 1 : id);

/** A plank dipping underfoot must not look like a new map, or every step on a bridge would build the town again. */
export const steady = (set: number): ((square: number) => number) => (set === FORTREE_SET ? (v) => (v & ~0x3ff) | unsunk(v & 0x3ff) : (v) => v);

/** How high someone stands on a square. `down` is how far their feet are below its top edge. */
export function standingHeight(set: number, id: number, down: number, aloft: boolean): number {
  if (set !== FORTREE_SET) return 0;
  if (UNDERPASS.has(id) && !aloft) return 0;
  if (SUNK.has(id)) return DECK_H - SAG;
  if (LADDER.has(id)) return DECK_H * (1 - Math.max(0, Math.min(1, (down + (id === LADDER_TOP ? 0 : 16)) / 32)));
  return SIDES.has(id) || BOARDS.has(id) || INDOORS.has(id) || BRIDGE.has(id) ? DECK_H : 0;
}

/** Copies the raised pieces on their own, without the forest painted behind them. */
export function layOut(idAt: (c: number, r: number) => number, cols: number, rows: number, square: Square, clear: (x: number, y: number, wide: number) => void): void {
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const id = idAt(c, r), x = c * 16, y = r * 16;
    if (BOARDS.has(id) || INDOORS.has(id)) square(id, 0, x, y);
    if (id !== TRUNK && id !== SHORT_TRUNK && id !== 0x273) square(id, 1, x, y);
    if (id === HUT_DOOR_LEFT) for (let k = 16; k < HUT_ROWS; k++) {
      const inset = STEP_IN[k - HUT_ROWS + STEP_IN.length] ?? 2;
      clear(x, y - 32 + k, inset);
      clear(x + 48 - inset, y - 32 + k, inset);
    }
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (idAt(c, r) !== PALM_LEFT) continue;
    for (const down of [2, 3]) if (r + down < rows && c + 1 < cols) square(TRUNK, 0, (c + 1) * 16, (r + down) * 16);
  }
}

export function treetops(idAt: (c: number, r: number) => number, cols: number, rows: number, originX: number, originY: number, kx: number, ky: number, wood: string, pen: Pen): Item[] {
  const items: Item[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const id = idAt(c, r), u = c * 16, v = r * 16, x = originX + u, y = originY + v;
    const under = (g: CanvasRenderingContext2D, left: number, wide: number) => pen.quad(g, [[x + left + DECK_H * kx, y + DECK_H * ky, 0], [x + left + wide + DECK_H * kx, y + DECK_H * ky, 0], [x + left + wide + DECK_H * kx, y + 16 + DECK_H * ky, 0], [x + left + DECK_H * kx, y + 16 + DECK_H * ky, 0]]);
    const gloom = (g: CanvasRenderingContext2D) => { g.fillStyle = GLOOM; pen.quad(g, [[x, y, 0], [x + 16, y, 0], [x + 16, y + 16, 0], [x, y + 16, 0]]); };
    if (ROOF.has(id) || PALM.has(id)) items.push({ foot: y, draw: gloom });
    if (SIDES.has(id) || BOARDS.has(id) || INDOORS.has(id)) {
      let from = r;
      while (INDOORS.has(idAt(c, from)) && from < rows) from++;
      const first = DECK_TOP.has(id) ? DECK_EDGE : 0;
      // Nobody standing on the boards can be behind them, so they go down before anyone does.
      items.push({ foot: y + 0.1, draw: (g) => { gloom(g); pen.rows(g, u, from * 16 + first, 16, 16 - first, x, (i) => [0, y + first + i, DECK_H]); }, shade: (g) => under(g, 0, 16) });
      if (id === HUT_DOOR_LEFT) items.push({ foot: y + 16.2, draw: (g) => pen.rows(g, u, v - 32, 48, HUT_ROWS, x, (i) => [0, y + 16, DECK_H + HUT_ROWS - i]) });
    } else if (BRIDGE.has(id)) {
      const high = SUNK.has(id) ? DECK_H - SAG : DECK_H;
      items.push({
        foot: y + 16.9,
        house: { c, from: r, to: r + 1 },
        hides: (px, py) => {
          const [left, top, s] = pen.at(x, y, high), [, bottom] = pen.at(x, y + 16, high);
          return px >= left && px <= left + 16 * s && py > top - REACH * s && py < bottom + REACH * s;
        },
        draw: (g) => {
          for (let z = LIP_H; z > 0; z--) pen.rows(g, u, v + 13, 16, 1, x, () => [0, y + 14, high - z]);
          pen.rows(g, u, v, 16, 16, x, (i) => [0, y + i, high]);
        },
        shade: (g) => { under(g, 1, 6); under(g, 9, 6); },
      });
    }
    if (LIP.has(id)) {
      const post = POSTS.has(id) ? x + (id === 0x243 ? 9 : 4) : null;
      items.push({
        foot: y + 0.2,
        draw: (g) => {
          if (post !== null) { g.fillStyle = wood; pen.quad(g, [[post, y, 0], [post + 3, y, 0], [post + 3, y, DECK_H - LIP_H], [post, y, DECK_H - LIP_H]]); }
          pen.rows(g, u, v, 16, LIP_H, x, (i) => [0, y, DECK_H - i]);
        },
      });
    }
    if (id === LADDER_TOP) items.push({ foot: y + 0.3, draw: (g) => pen.rows(g, u, v, 16, 32, x, (i) => [0, y + i, DECK_H * (1 - i / 32)]) });
    if (id === PALM_LEFT) {
      const tall = idAt(c + 1, r + 2) === SHORT_TRUNK ? 48 : 64, foot = y + tall;
      items.push({ foot: foot - 0.5, draw: (g) => pen.rows(g, u, v, 48, tall, x, (i) => [0, foot, tall - i]), shade: (g) => pen.quad(g, [[x + 12, foot - 8, 0], [x + 36, foot - 8, 0], [x + 44 + 12 * kx, foot + 12 * ky, 0], [x + 4 + 12 * kx, foot + 12 * ky, 0]]) });
    }
  }
  return items;
}
