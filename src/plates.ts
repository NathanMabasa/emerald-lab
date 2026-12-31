/** Battle buttons drawn dot by dot: a dark rim, a bevel lit from above, one emblem in the button's own colour, and block lettering. */
import { TYPE_NAMES } from './windows';

type Point = readonly [x: number, y: number];
type Rgb = readonly [number, number, number];
export type Emblem = 'clash' | 'pack' | 'shoe' | 'ball';
export interface Plate { colour: string; cut: (wide: number, tall: number) => Point[]; emblem?: Emblem; type?: number; word?: string; at?: 'left' | 'low' }

const DOT = 2, TALL = 9;
const LETTERS: Record<string, string[]> = {
  F: ['########', '########', '##......', '##......', '######..', '######..', '##......', '##......', '##......'],
  I: ['####', '####', '.##.', '.##.', '.##.', '.##.', '.##.', '####', '####'],
  G: ['.#######', '########', '##......', '##......', '##..####', '##..####', '##....##', '########', '.######.'],
  H: ['##....##', '##....##', '##....##', '########', '########', '##....##', '##....##', '##....##', '##....##'],
  T: ['########', '########', '...##...', '...##...', '...##...', '...##...', '...##...', '...##...', '...##...'],
  '!': ['###', '###', '###', '###', '##.', '##.', '...', '##.', '##.'],
  B: ['#######.', '########', '##....##', '##....##', '#######.', '#######.', '##....##', '########', '#######.'],
  A: ['.######.', '########', '##....##', '##....##', '########', '########', '##....##', '##....##', '##....##'],
  R: ['#######.', '########', '##....##', '##....##', '#######.', '#######.', '##..##..', '##...##.', '##....##'],
  U: ['##....##', '##....##', '##....##', '##....##', '##....##', '##....##', '##....##', '########', '.######.'],
  N: ['##....##', '###...##', '####..##', '#####.##', '##.#####', '##..####', '##...###', '##....##', '##....##'],
  P: ['#######.', '########', '##....##', '##....##', '########', '#######.', '##......', '##......', '##......'],
  K: ['##...###', '##..###.', '##.###..', '#####...', '####....', '#####...', '##.###..', '##..###.', '##...###'],
  M: ['##....##', '###..###', '########', '########', '##.##.##', '##.##.##', '##....##', '##....##', '##....##'],
};
const SHOE: Point[] = [[0, 10], [2, 3], [7, 0], [13, 1], [16, 6], [23, 11], [31, 13], [35, 17], [35, 20], [0, 20]];
const PACK: Point[] = [[3, 6], [6, 3], [20, 3], [23, 6], [25, 14], [25, 27], [22, 30], [4, 30], [1, 27], [1, 14]];

/** A mark for each type on a 24 by 24 sheet: how strongly each piece shows, then its corners, or a circle as x, y and size. Later pieces cover earlier ones. */
type Piece = readonly [tone: number, shape: readonly Point[] | readonly [number, number, number]];
const TYPE_MARKS: Record<string, Piece[]> = {
  NORMAL: [[0.34, [12, 12, 11]], [0, [12, 12, 5.5]]],
  FIGHTING: [[0.36, [[3, 9], [4, 5], [7, 3], [20, 3], [22, 6], [22, 15], [18, 22], [8, 22], [4, 17]]], [-0.25, [[8, 3], [9.4, 3], [9.4, 10], [8, 10]]], [-0.25, [[12.6, 3], [14, 3], [14, 10], [12.6, 10]]], [-0.25, [[17.2, 3], [18.6, 3], [18.6, 10], [17.2, 10]]], [0.5, [[3, 10], [15, 10], [16, 12], [15, 15], [5, 15]]]],
  FLYING: [[0.36, [[1, 5], [10, 9], [23, 1], [21, 8], [16, 11], [21, 11], [18, 15], [13, 16], [16, 17], [13, 20], [7, 21], [3, 15]]], [0, [[5, 13], [15, 12], [15, 13.2], [6, 14.6]]]],
  POISON: [[0.36, [12, 10, 9]], [0.36, [[7, 16], [17, 16], [17, 22], [7, 22]]], [-0.3, [8.4, 10.5, 2.7]], [-0.3, [15.6, 10.5, 2.7]], [-0.3, [[10, 18], [11, 18], [11, 22], [10, 22]]], [-0.3, [[13, 18], [14, 18], [14, 22], [13, 22]]]],
  GROUND: [[0.28, [[0, 22], [6, 14.5], [18, 14.5], [24, 22]]], [0.44, [[6.5, 12.5], [10, 5], [14, 5], [17.5, 12.5]]]],
  ROCK: [[0.3, [[1, 16], [5, 6], [13, 2], [21, 8], [23, 17], [17, 22], [6, 22]]], [0.5, [[5, 6], [13, 2], [21, 8], [11, 11]]], [-0.14, [[21, 8], [23, 17], [17, 22], [14, 16]]]],
  BUG: [[0.36, [12, 14.5, 8.5]], [0.5, [12, 5.5, 4]], [-0.25, [[11.3, 9], [12.7, 9], [12.7, 23], [11.3, 23]]], [-0.2, [8, 14, 1.8]], [-0.2, [16, 14, 1.8]], [0.5, [[9, 3], [5, 0], [6.4, 0], [10.4, 2.4]]], [0.5, [[15, 3], [19, 0], [17.6, 0], [13.6, 2.4]]]],
  GHOST: [[0.36, [12, 10, 9]], [0.36, [[3, 10], [21, 10], [21, 23], [17, 19], [14.5, 22], [12, 19], [9.5, 22], [7, 19], [3, 23]]], [-0.3, [8.6, 10, 2.3]], [-0.3, [15.4, 10, 2.3]]],
  STEEL: [[0.36, [[6.5, 2.5], [17.5, 2.5], [23, 12], [17.5, 21.5], [6.5, 21.5], [1, 12]]], [0, [12, 12, 5]]],
  FIRE: [[0.34, [[12, 0], [17, 6], [21, 12], [20, 18], [16, 23], [8, 23], [4, 18], [3, 12], [7, 7], [9, 10], [11, 6]]], [0.6, [[12, 11], [16, 17], [14, 22], [10, 22], [8, 17]]]],
  WATER: [[0.36, [12, 15, 8]], [0.36, [[12, 0], [19, 11], [5, 11]]], [0.62, [8.8, 16, 2.2]]],
  GRASS: [[0.36, [[3, 20], [3, 11], [9, 4], [22, 1], [21, 13], [14, 20], [7, 21]]], [-0.2, [[1, 23], [16, 7], [17, 8], [3, 23]]]],
  ELECTRIC: [[0.46, [[14, 0], [3, 13], [11, 13], [8, 24], [21, 9], [13, 9], [18, 0]]]],
  PSYCHIC: [[0.36, [[0, 12], [6, 6], [12, 4], [18, 6], [24, 12], [18, 18], [12, 20], [6, 18]]], [-0.25, [12, 12, 5.2]], [0.6, [12, 12, 2.6]]],
  ICE: [[0.42, [[10.8, 0], [13.2, 0], [13.2, 24], [10.8, 24]]], [0.42, [[1, 7], [2.2, 5], [23, 17], [21.8, 19]]], [0.42, [[23, 7], [21.8, 5], [1, 17], [2.2, 19]]], [0.55, [12, 12, 4.4]], [-0.15, [12, 12, 2]]],
  DRAGON: [[0.38, [[1, 15], [7, 10], [5, 3], [11, 7], [19, 0], [19, 8], [23, 14], [20, 23], [14, 18], [9, 21], [8, 17]]], [-0.35, [13.5, 12, 1.7]]],
  DARK: [[0.36, [11, 12, 11]], [0, [16.5, 8.5, 8.4]]],
};

function typeMark(name: string, x: number, y: number, wide: number, tall: number): number {
  const scale = (tall * 1.02) / 24, u = (x - wide + tall * 1.12) / scale, v = (y + tall * 0.01) / scale;
  let tone = 0;
  for (const [strength, shape] of TYPE_MARKS[name] ?? []) {
    const [a, b, c] = shape;
    if (typeof a === 'number' ? Math.hypot(u - a, v - (b as number)) < (c as number) : inside(shape as readonly Point[], u, v)) tone = strength;
  }
  return tone;
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const CREAM: Rgb = [255, 236, 214], INK: Rgb = [28, 8, 18];

function inside(shape: readonly Point[], x: number, y: number): boolean {
  let within = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[i] as Point, [bx, by] = shape[j] as Point;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  }
  return within;
}

/** How far a dot is from the nearest side, and whether that side faces the light. */
function side(shape: readonly Point[], x: number, y: number): { far: number; lit: boolean } {
  let far = Infinity, lit = false;
  for (let i = 0; i < shape.length; i++) {
    const [ax, ay] = shape[i] as Point, [bx, by] = shape[(i + 1) % shape.length] as Point, dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
    // Corners run clockwise, so a side heading right or up is a top or a left one.
    if (d < far) { far = d; lit = dx - dy > 0; }
  }
  return { far, lit };
}

/** A ball tipped over: 1 for its lid, 2 for its base, 0 for the band and beyond the edge. */
function ball(x: number, y: number, size: number, tilt: number): number {
  const u = x * Math.cos(tilt) + y * Math.sin(tilt), v = y * Math.cos(tilt) - x * Math.sin(tilt), out = Math.hypot(u, v);
  if (out > size) return 0;
  if (out < size * 0.2) return 2;
  if (out < size * 0.36 || Math.abs(v) < size * 0.1) return 0;
  return v < 0 ? 1 : 2;
}

/** How strongly the emblem shows at a dot: 0 none, up to 1 for its brightest parts, below 0 for its shade. */
const EMBLEMS: Record<Emblem, (x: number, y: number, wide: number, tall: number) => number> = {
  clash: (x, y, wide, tall) => {
    const cx = wide - tall * 0.56, cy = tall * 0.52, size = tall * 0.6;
    for (const n of [-1, 0, 1]) {
      const along = (x - cx + (y - cy) * -0.72) / (tall * 1.02), across = (y - cy) * 0.82 + (x - cx) * 0.6 - n * tall * 0.27 + along * along * tall * 0.2, thick = tall * 0.085 * (1 - Math.min(1, Math.abs(along + n * 0.06)) ** 1.6);
      if (Math.abs(along) < 0.92 && Math.abs(across) < thick) return 0.86;
      if (Math.abs(along) < 0.96 && Math.abs(across) < thick + 1.5) return -0.3;
    }
    const part = ball(x - cx, y - cy, size, -0.42);
    return part === 1 ? 0.24 : part === 2 ? 0.46 : 0;
  },
  pack: (x, y, wide, tall) => {
    const u = x - (wide - 25), v = y - (tall - 49);
    if (Math.hypot((u - 13) / 6, (v - 3) / 5) < 1 && Math.hypot((u - 13) / 3.6, (v - 3.4) / 3) > 1 && v < 4) return 0.5;
    if (!inside(PACK, u, v)) return 0;
    if (v > 13 && v < 15) return -0.22;
    if (u > 10 && u < 16 && v > 11 && v < 18) return 0.75;
    if (v > 20 && u > 5 && u < 21) return v < 21.5 ? -0.22 : 0.26;
    return v < 14 ? 0.5 : 0.36;
  },
  shoe: (x, y, wide, tall) => {
    const u = x - (wide - 41), v = y - (tall / 2 - 12);
    if (u < 0) return (Math.abs(v - 5) < 1 && u > -14) || (Math.abs(v - 11) < 1 && u > -22) || (Math.abs(v - 17) < 1 && u > -11) ? 0.3 : 0;
    if (v >= 21 && v < 24 && u < 36) return 0.62;
    if (!inside(SHOE, u, v)) return 0;
    if (Math.abs(v - 16 + (u - 8) * 0.45) < 1.3 && u > 5 && u < 17) return -0.2;
    if (u > 14 && u < 24 && Math.abs((u + v) % 4) < 1.2 && v < 13) return -0.2;
    return 0.36;
  },
  ball: (x, y, wide, tall) => {
    const part = ball(x - wide + tall * 0.24, y - tall * 0.44, tall * 0.38, -0.3);
    return part === 1 ? 0.28 : part === 2 ? 0.52 : 0;
  },
};

export function plate(canvas: HTMLCanvasElement, width: number, height: number, { colour, cut, emblem, type, word, at }: Plate): void {
  const dense = window.devicePixelRatio || 1, dot = Math.max(1, Math.round(DOT * dense)) / dense, wide = Math.round(width / dot), tall = Math.round(height / dot), g = canvas.getContext('2d');
  if (!g || wide < 8 || tall < 8) return;
  canvas.width = wide;
  canvas.height = tall;
  const base = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)) as unknown as Rgb, shape = cut(wide, tall), image = g.createImageData(wide, tall), d = image.data;
  const set = (x: number, y: number, [r, gr, b]: Rgb) => { const i = (y * wide + x) * 4; d[i] = r; d[i + 1] = gr; d[i + 2] = b; d[i + 3] = 255; };
  const rim = mix(base, INK, 0.78), light = mix(base, CREAM, 0.5), dim = mix(base, INK, 0.42), seam = mix(base, INK, 0.3), low = mix(base, INK, 0.12);
  for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) {
    const px = x + 0.5, py = y + 0.5;
    if (!inside(shape, px, py)) continue;
    const { far, lit } = side(shape, px, py);
    if (far < 1) set(x, y, rim);
    else if (far < 2.6) set(x, y, lit ? light : dim);
    else if (far < 3.6) set(x, y, seam);
    else {
      const mark = emblem ? EMBLEMS[emblem](px, py, wide, tall) : type === undefined ? 0 : typeMark(TYPE_NAMES[type] ?? '', px, py, wide, tall), face = py > tall * 0.62 ? low : base;
      set(x, y, mark > 0 ? mix(face, CREAM, mark) : mark < 0 ? mix(face, INK, -mark) : face);
    }
  }
  if (word) {
    const letters = [...word].map((c) => LETTERS[c] ?? []), long = letters.reduce((n, l) => n + (l[0]?.length ?? 0) + 1, -1), top = at === 'low' ? tall - TALL - 6 : Math.round((tall - TALL) / 2);
    const left = at === 'left' ? 8 : Math.round((wide - long) / 2);
    const ink = (ox: number, oy: number, tone: (row: number) => Rgb) => { let from = left; for (const l of letters) { l.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#' && from + x + ox < wide) set(from + x + ox, top + y + oy, tone(y)); })); from += (l[0]?.length ?? 0) + 1; } };
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [-1, 1], [0, 2], [1, 2]] as const) ink(ox, oy, () => dim);
    ink(0, 0, (row) => (row < 5 ? [255, 250, 240] : mix(CREAM, base, 0.16)));
  }
  g.putImageData(image, 0, 0);
}
