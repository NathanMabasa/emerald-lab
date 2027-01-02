/** Soft outdoor scenery made from the game's own colours: ground without a tile grid, whole trees and standing grass. */
export type Paints = Uint32Array;
type Square = (id: number) => Uint16Array;
type Colour = [number, number, number];

export const FINE = 3;
const LAWN = 1, PATH = 473, REACH = 7, REPEAT = 4, SMOOTH = 4;
// Emerald's shared outdoor tile set. Every town and route uses these numbers for the same pictures.
const TREE_LEFT = new Set([476, 484, 486, 499]), TREE_RIGHT = new Set([477, 485, 487, 498]), CROWN_LEFT = new Set([468, 470, 508]), CROWN_RIGHT = new Set([469, 471, 509]), TIP = [462, 463], CROWN = [468, 469], TRUNK = [484, 485], TUFT = 13;
/** Jagged Pass has its own copy of the round tree. */
const LAVARIDGE_SET = 0x3df794, HIGHLAND = new Map([[728, 468], [729, 469], [738, 484], [739, 485], [726, 499], [727, 498]]);
/** The twisted trees of the ash country. Every trunk stands on the left edge of one of the `ASH_TRUNKS`. */
const ASH_SET = 0x3df7ac, ASH_TRUNKS = new Set([0x20d, 0x20f, 0x26b, 0x26d, 0x274, 0x276, 0x2ce]), ASH_TREES = new Set([...ASH_TRUNKS, 0x204, 0x205, 0x206, 0x207, 0x20c, 0x20e, 0x26c, 0x26e, 0x273, 0x275, 0x2cd, 0x2cf]);
/** Cliffs behind Fallarbor, and bare ground there that the game only marks as out of reach. Neither stands up by itself. */
const ASH_CLIFFS = new Set([0x269, 0x26a, 0x27a]), ASH_GROUND = new Set([0x271, 0x279, 0x315]);
export const isAshCliff = (artwork: number, id: number): boolean => artwork === ASH_SET && ASH_CLIFFS.has(id);
export const liesFlat = (artwork: number, id: number): boolean => artwork === ASH_SET && (ASH_CLIFFS.has(id) || ASH_GROUND.has(id));
/** Lava blocks the way like rock does, but it is a surface and not a slope. Groudon's cave has its own squares for it. */
const TERRA_SET = 0x3df8cc, LAVA = new Map([[LAVARIDGE_SET, new Set([0x21c, 0x2bd, 0x31e, 0x333])], [TERRA_SET, new Set([0x35f, 0x364])]]);
export const isLava = (artwork: number, id: number): boolean => LAVA.get(artwork)?.has(id) ?? false;
export const isHighlandTree = (artwork: number, id: number) => (artwork === LAVARIDGE_SET && HIGHLAND.has(id)) || (artwork === ASH_SET && ASH_TREES.has(id));
/** Trees right below a ledge or a pond, whose squares have the bank painted behind them. */
const BANKED = new Set([508, 509]), BANK = 2;
const TIPS = new Set([462, 463]), EDGES = [464, 465, 466, 472, 474, 480, 481, 482], FLOWERS = new Set([4]), TUFTS = new Set([13, 454, 455]), LEDGE_ENDS = new Set([110]);
// Numbers from 512 up mean something else in every area: these are grass around Littleroot but open sea on Route 124.
const LITTLEROOT_SET = 0x3df71c, LITTLEROOT_EDGE = 519, LITTLEROOT_TIP = 632;
/** The small forest tree: its leaves over open ground, its leaves over more trees, and the square with its stump. */
const LEAVES = 0x00e, DEEP_LEAVES = 0x0c6, STUMP = 0x017, SAPLING_W = 19, SAPLING_H = 25, ALIKE = 0.9;
const TIP_ROWS = 5, TREE_HEIGHT = 0.86, SPECK = 40, SAND: Colour = [222, 200, 150], HIDDEN = -1;

const canvas = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height });
const split = (c: number): Colour => [c & 255, (c >> 8) & 255, (c >> 16) & 255];
const join = ([r, g, b]: Colour) => (0xff000000 | (clamp(b) << 16) | (clamp(g) << 8) | clamp(r)) >>> 0;
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const mix = (a: Colour, b: Colour, t: number): Colour => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const step = (from: number, to: number, v: number) => { const t = Math.max(0, Math.min(1, (v - from) / (to - from))); return t * t * (3 - 2 * t); };

/** Smooth noise from 0 to 1 that repeats exactly, so neighbouring squares always meet. */
function noise(size: number, cells: number, seed: number): Float32Array {
  const spot = (x: number, y: number) => { const n = Math.sin((x % cells) * 127.1 + (y % cells) * 311.7 + seed * 74.7) * 43758.5453; return n - Math.floor(n); };
  const out = new Float32Array(size * size), unit = size / cells;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const cx = Math.floor(x / unit), cy = Math.floor(y / unit), u = step(0, 1, x / unit - cx), v = step(0, 1, y / unit - cy);
    const top = spot(cx, cy) * (1 - u) + spot(cx + 1, cy) * u, low = spot(cx, cy + 1) * (1 - u) + spot(cx + 1, cy + 1) * u;
    out[y * size + x] = top * (1 - v) + low * v;
  }
  return out;
}

/** Doubles a small picture while rounding off its staircase edges. */
function rounder(from: Uint32Array, w: number, h: number): Uint32Array {
  const out = new Uint32Array(w * h * 4), at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : from[y * w + x] ?? 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = at(x, y), up = at(x, y - 1), right = at(x + 1, y), down = at(x, y + 1), left = at(x - 1, y), i = y * 2 * w * 2 + x * 2;
    const free = up !== down && left !== right;
    out[i] = free && left === up ? left : p;
    out[i + 1] = free && up === right ? right : p;
    out[i + w * 2] = free && left === down ? left : p;
    out[i + w * 2 + 1] = free && down === right ? right : p;
  }
  return out;
}

/** A round brush over the 48 pixel wide neighbourhood: where each of its pixels sits, and how much it counts. */
const BRUSH = (() => {
  const spots = Array.from({ length: (REACH * 2) ** 2 }, (_, n) => [(n % (REACH * 2)) - REACH, Math.floor(n / (REACH * 2)) - REACH] as const)
    .map(([x, y]) => ({ at: y * 48 + x, weight: 1 - Math.hypot(x + 0.5, y + 0.5) / REACH })).filter(({ weight }) => weight > 0);
  return { at: Int16Array.from(spots, (s) => s.at), weight: Float32Array.from(spots, (s) => s.weight) };
})();

interface Standing { image: HTMLCanvasElement; w: number; h: number }

export class Meadow {
  /** Colours that belong to the ground, so pictures standing on it can leave them out. */
  readonly ground = new Uint8Array(512);
  /** Only the lawn's colours. The path has specks of leaf green in it, which plants need to keep. */
  readonly mint = new Uint8Array(512);
  /** The same, with the dotted line the game draws between grass and path. */
  readonly trim = new Uint8Array(512);
  tree: Standing | null = null;
  tuft: Standing | null = null;
  sapling: Standing | null = null;
  private signature = 0;
  private base = 0;
  private littleroot = false;
  private highland = false;
  private ashen = false;
  private readonly material = new Int8Array(512);
  private readonly plain = new Map<number, boolean>();
  private readonly saplings = new Map<number, boolean>();
  /** Where the pictures of the small tree have leaves or bark, and in which colour. */
  private likenesses: [number, number][][] = [];
  private readonly squares = new Map<string, HTMLCanvasElement>();
  /** Which squares have any path in them. */
  private readonly paths = new Map<number, boolean>();
  private lawn: Paints = new Uint32Array(0);
  private path: Paints = new Uint32Array(0);
  private ragged: Float32Array = new Float32Array(0);

  /** Repaints everything when the map brings different artwork or colours with it. */
  prepare(square: Square, colours: Uint32Array, artwork: number): void { const work = this.preparing(square, colours, artwork); while (!work.next().done); }

  /** The same in short steps. The artwork only counts as painted once every step is done. */
  *preparing(square: Square, colours: Uint32Array, artwork: number): Generator<undefined, void, undefined> {
    let sum = artwork;
    for (let i = 0; i < 208; i++) sum = (Math.imul(sum, 31) + (colours[i] ?? 0)) | 0;
    if (sum === this.signature) return;
    this.signature = 0;
    this.littleroot = artwork === LITTLEROOT_SET;
    this.highland = artwork === LAVARIDGE_SET;
    this.ashen = artwork === ASH_SET;
    this.squares.clear();
    this.paths.clear();
    this.ground.fill(0);
    this.material.fill(HIDDEN);
    const count = (id: number) => { const n = new Map<number, number>(); for (const c of square(id)) n.set(c, (n.get(c) ?? 0) + 1); return n; };
    const lawn = count(LAWN), path = count(PATH), most = (n: Map<number, number>) => [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    this.plain.clear();
    for (const c of [...lawn.keys(), ...path.keys()]) this.ground[c] = 1;
    this.mint.fill(0);
    for (const c of lawn.keys()) this.mint[c] = 1;
    this.base = most(lawn);
    this.material[this.base] = 0;
    this.material[most(path)] = 1;
    this.trim.set(this.ground);
    for (const id of this.littleroot ? [...EDGES, LITTLEROOT_EDGE] : EDGES) for (const c of square(id)) this.trim[c] = 1;
    yield* this.weave(split(colours[this.base] ?? 0), split(colours[most(path)] ?? 0));
    yield;
    this.tree = this.stand([[TIP[0] ?? 0, TIP[1] ?? 0], [CROWN[0] ?? 0, CROWN[1] ?? 0], [TRUNK[0] ?? 0, TRUNK[1] ?? 0]], 16 - TIP_ROWS, square, colours, true);
    yield;
    this.sapling = { ...this.stand([[LEAVES], [STUMP]], 0, square, colours, true), w: SAPLING_W, h: SAPLING_H };
    yield;
    this.tuft = this.stand([[TUFT]], 0, square, colours, false);
    this.signature = sum;
  }

  /**
   * Where a tree grows from this square: its middle and its foot, in squares. Most trees are found by their trunk.
   * Some have the trunk hidden behind a building, or one half on the next map, so those are found by what is left.
   */
  rooted(square: number, beside: number, under: number): { middle: 0 | 1; foot: 1 | 2 } | null {
    if (this.ashen && ASH_TREES.has(square)) return ASH_TRUNKS.has(square) ? { middle: 0, foot: 1 } : null;
    const [id, left, below] = [this.shared(square), this.shared(beside), this.shared(under)];
    if (TREE_LEFT.has(id)) return { middle: 1, foot: 1 };
    if (TREE_RIGHT.has(id)) return TREE_LEFT.has(left) ? null : { middle: 0, foot: 1 };
    if (CROWN_LEFT.has(id)) return TREE_LEFT.has(below) ? null : { middle: 1, foot: 2 };
    if (CROWN_RIGHT.has(id)) return TREE_RIGHT.has(below) || CROWN_LEFT.has(left) ? null : { middle: 0, foot: 2 };
    return null;
  }
  /** Maps have dozens of copies of the small forest tree, each in front of different ground, so it is known by its own pixels. */
  isSapling(id: number, square: Square): boolean {
    const known = this.saplings.get(id);
    if (known !== undefined) return known;
    if (!this.likenesses.length) {
      const ground = new Set([...square(LAWN), ...square(PATH), 0]);
      this.likenesses = [LEAVES, DEEP_LEAVES, STUMP].map((like) => [...square(like)].map((c, at): [number, number] => [at, c]).filter(([, c]) => !ground.has(c)));
    }
    const px = square(id), is = this.likenesses.some((own) => own.length > 0 && own.filter(([at, c]) => px[at] === c).length >= own.length * ALIKE);
    this.saplings.set(id, is);
    return is;
  }
  forgetSaplings(): void { this.saplings.clear(); this.likenesses = []; }
  /** A patch of ground, four squares wide, that repeats without a seam. */
  swatch(of: 'lawn' | 'path'): HTMLCanvasElement {
    const size = 16 * REPEAT * FINE, made = canvas(size, size), image = new ImageData(size, size);
    new Uint32Array(image.data.buffer).set(this[of]);
    made.getContext('2d')?.putImageData(image, 0, 0);
    return made;
  }
  private shared(id: number): number { return (this.highland && HIGHLAND.get(id)) || id; }
  isTreePart(square: number): boolean { if (this.ashen && ASH_TREES.has(square)) return true; const id = this.shared(square); return TREE_LEFT.has(id) || TREE_RIGHT.has(id) || CROWN_LEFT.has(id) || CROWN_RIGHT.has(id); }
  /** The ground this square's own picture shows behind the tree, if it is not simply more of what is around it. */
  behindTree(id: number): number { return BANKED.has(id) ? BANK : 0; }
  isTuft(id: number): boolean { return TUFTS.has(id); }
  isFlower(id: number): boolean { return FLOWERS.has(id); }
  /** True when a square shows nothing but grass and path, so the soft ground replaces all of it. */
  isPlain(id: number, square: Square): boolean {
    const known = this.plain.get(id);
    if (known !== undefined) return known;
    const is = TIPS.has(id) || (this.littleroot && id === LITTLEROOT_TIP) || TUFTS.has(id) || square(id).every((c) => this.trim[c] === 1);
    this.plain.set(id, is);
    return is;
  }
  isLedge(id: number): boolean { return LEDGE_ENDS.has(id); }

  /** How far the game has faded this scene, as a colour to multiply by. */
  fade(live: Uint32Array, unfaded: Uint32Array): Colour {
    const now = split(live[this.base] ?? 0), full = split(unfaded[this.base] ?? 0);
    return [0, 1, 2].map((k) => Math.min(1, (now[k] ?? 0) / Math.max(1, full[k] ?? 1))) as Colour;
  }

  /** One square of ground. `near` holds the three by three squares around it, with -1 where something stands on the ground. */
  square(near: number[], x: number, y: number, pixels: Square): HTMLCanvasElement {
    const px = ((x % REPEAT) + REPEAT) % REPEAT, py = ((y % REPEAT) + REPEAT) % REPEAT, open = !near.some((id) => id >= 0 && this.pathed(id, pixels)), key = `${open ? '' : near.join()}:${px}:${py}`, known = this.squares.get(key);
    if (known) return known;
    if (this.squares.size > 3000) this.squares.clear();
    const size = 16 * FINE, image = new ImageData(size, size), out = new Uint32Array(image.data.buffer), across = 16 * REPEAT * FINE, cover = open ? null : this.spread(near, pixels), all = cover?.every((v) => v === 1) ? this.path : cover ? null : this.lawn;
    if (all) for (let v = 0; v < size; v++) { const from = (py * size + v) * across + px * size; out.set(all.subarray(from, from + size), v * size); }
    else if (cover) for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) {
      const at = (py * size + v) * across + px * size + u, mx = u / FINE, my = v / FINE, cx = Math.floor(mx), cy = Math.floor(my), fx = mx - cx, fy = my - cy;
      const c = (dx: number, dy: number) => cover[(cy + dy) * 17 + cx + dx] ?? 0;
      const amount = (c(0, 0) * (1 - fx) + c(1, 0) * fx) * (1 - fy) + (c(0, 1) * (1 - fx) + c(1, 1) * fx) * fy;
      const edge = amount + ((this.ragged[at] ?? 0.5) - 0.5) * 0.5 * (amount > 0.02 && amount < 0.98 ? 1 : 0), t = step(0.36, 0.64, edge);
      const grass = this.lawn[at] ?? 0, soil = this.path[at] ?? 0;
      if (t <= 0) { out[v * size + u] = grass; continue; }
      const lip = 1 - 0.16 * (1 - step(0.5, 0.95, edge)) * t, [r, g, b] = mix(split(grass), split(soil), t);
      out[v * size + u] = join([r * lip, g * lip, b * lip]);
    }
    const made = canvas(size, size);
    made.getContext('2d')?.putImageData(image, 0, 0);
    this.squares.set(key, made);
    return made;
  }

  private pathed(id: number, pixels: Square): boolean {
    const known = this.paths.get(id);
    if (known !== undefined) return known;
    const is = pixels(id).some((c) => this.material[c] === 1);
    this.paths.set(id, is);
    return is;
  }

  /** Path coverage from 0 to 1 at each corner of each map pixel, averaged over its surroundings. */
  private spread(near: number[], pixels: Square): Float32Array {
    const kinds = new Int8Array(48 * 48).fill(HIDDEN), out = new Float32Array(17 * 17);
    let paths = 0;
    near.forEach((id, n) => {
      if (id < 0) return;
      const from = pixels(id), ox = (n % 3) * 16, oy = Math.floor(n / 3) * 16;
      for (let i = 0; i < 256; i++) { const k = this.material[from[i] ?? 0] ?? HIDDEN; kinds[(oy + (i >> 4)) * 48 + ox + (i & 15)] = k; if (k === 1) paths++; }
    });
    if (!paths) return out;
    for (let y = 0; y <= 16; y++) for (let x = 0; x <= 16; x++) {
      let total = 0, weight = 0;
      const centre = (16 + y) * 48 + 16 + x;
      for (let n = 0; n < BRUSH.at.length; n++) {
        const k = kinds[centre + (BRUSH.at[n] as number)] as number, near = BRUSH.weight[n] as number;
        if (k === HIDDEN) continue;
        weight += near;
        total += k * near;
      }
      out[y * 17 + x] = weight ? total / weight : 0;
    }
    return out;
  }

  private *weave(lawn: Colour, path: Colour): Generator<undefined, void, undefined> {
    const size = 16 * REPEAT * FINE, broad = noise(size, 4, 1), middle = noise(size, 12, 2);
    yield;
    const fine = noise(size, 48, 3), grain = noise(size, 96, 4);
    yield;
    const grey = (lawn[0] + lawn[1] + lawn[2]) / 3, rich = lawn.map((v) => grey + (v - grey) * 1.45) as Colour, soil = mix(path, SAND, 0.72);
    this.lawn = new Uint32Array(size * size);
    this.path = new Uint32Array(size * size);
    this.ragged = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) {
      const b = broad[i] ?? 0, m = middle[i] ?? 0, f = fine[i] ?? 0, n = grain[i] ?? 0, grassy = 0.88 + b * 0.1 + m * 0.09 + f * 0.05, earthy = 0.87 + b * 0.09 + m * 0.07 + n * 0.07;
      this.lawn[i] = join([rich[0] * grassy + b * 9, rich[1] * grassy, rich[2] * grassy - b * 8]);
      this.path[i] = join([soil[0] * earthy, soil[1] * earthy, soil[2] * earthy]);
      this.ragged[i] = m * 0.65 + f * 0.35;
    }
    yield;
    this.blades(size, lawn);
  }

  /** Short strokes of lighter and darker grass, wrapped round the edges of the repeating patch. */
  private blades(size: number, lawn: Colour): void {
    let seed = 7;
    const next = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let n = 0; n < 420; n++) {
      const x = next() * size, y = next() * size, long = 3 + next() * 5, lean = next() - 0.5, light = next() > 0.42;
      for (let k = 0; k < long; k++) {
        const i = (Math.floor(y - k + size) % size) * size + (Math.floor(x + lean * k + size) % size), under = split(this.lawn[i] ?? 0);
        this.lawn[i] = join(mix(under, light ? [Math.min(255, lawn[0] + 46), Math.min(255, lawn[1] + 34), lawn[2] - 10] : [lawn[0] * 0.55, lawn[1] * 0.74, lawn[2] * 0.66], 0.34 * (0.4 + k / long)));
      }
    }
  }

  /** Lifts a plant out of its squares, rounds its edges, and lights it from above. */
  private stand(ids: number[][], skip: number, square: Square, colours: Uint32Array, shaped: boolean): Standing {
    const w = (ids[0]?.length ?? 1) * 16, tall = ids.length * 16, h = tall - skip, whole = new Uint32Array(w * tall);
    ids.forEach((row, r) => row.forEach((id, c) => square(id).forEach((k, i) => { whole[(r * 16 + (i >> 4)) * w + c * 16 + (i & 15)] = k && (shaped || !this.ground[k]) ? colours[k] ?? 0 : 0; })));
    let px = whole.slice(skip * w);
    if (shaped) { this.clearAround(px, w, h); this.dropSpecks(px, w, h); }
    for (let size = 1; size < SMOOTH; size *= 2) px = rounder(px, w * size, h * size) as Uint32Array<ArrayBuffer>;
    const W = w * SMOOTH, H = h * SMOOTH, image = new ImageData(W, H), out = new Uint32Array(image.data.buffer);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = px[y * W + x] ?? 0;
      if (!p) continue;
      const nx = (x / W - 0.5) * 2, ny = (y / H - 0.42) * 2, lit = shaped ? 1.16 - 0.3 * step(-0.7, 1, ny + nx * 0.25) - 0.16 * step(0.55, 1, Math.hypot(nx, ny * 0.8)) : 1.08 - 0.25 * (y / H);
      const [r, g, b] = split(p);
      out[y * W + x] = join([r * lit, g * lit, b * lit]);
    }
    const made = canvas(W, H);
    made.getContext('2d', { willReadFrequently: true })?.putImageData(image, 0, 0);
    return { image: made, w, h: shaped ? h * TREE_HEIGHT : h };
  }

  /** Removes the minty ground and the halo painted round each plant. Leaves have far less blue in them. */
  private clearAround(px: Uint32Array, w: number, h: number): void {
    const queue: number[] = [];
    for (let i = 0; i < w * h; i++) if (i < w || i >= w * (h - 1) || i % w === 0 || i % w === w - 1) queue.push(i);
    while (queue.length) {
      const i = queue.pop() as number, c = px[i] ?? 0, [r, g, b] = split(c);
      if (!c || !(b > g * 0.55 && g > r * 1.08)) continue;
      px[i] = 0;
      if (i % w) queue.push(i - 1);
      if (i % w < w - 1) queue.push(i + 1);
      if (i >= w) queue.push(i - w);
      if (i < w * (h - 1)) queue.push(i + w);
    }
  }

  /** Leaves only the plant itself. The halo is dotted, so parts of it survive on their own. */
  private dropSpecks(px: Uint32Array, w: number, h: number): void {
    const seen = new Uint8Array(w * h);
    for (let start = 0; start < w * h; start++) {
      if (seen[start] || !px[start]) continue;
      const group = [start];
      seen[start] = 1;
      for (let n = 0; n < group.length; n++) {
        const i = group[n] as number, x = i % w;
        for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && px[j] && !seen[j]) { seen[j] = 1; group.push(j); }
      }
      if (group.length < SPECK) for (const i of group) px[i] = 0;
    }
  }
}
