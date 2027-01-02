/** What every redrawn menu shares: lifting the game's own text windows, and our slanted panels. */
import { type Press, taps } from './taps.ts';

export type BackgroundPixel = (bg: number, x: number, y: number) => number;
type G = CanvasRenderingContext2D;

export const W = 240, H = 160, SCALE = 4, WIDE = W * SCALE, TALL = H * SCALE;
export const INK = '#f2f6fa', FAINT = '#9fb0c6', DARK_INK = '#172036', DARK_FAINT = '#5a6883', ON_LIGHT = 'rgba(23, 32, 54, 0.18)', PANEL = '#25304a', NIGHT = '#141b2b', ACCENT = '#4aa8ff';
export const TYPE_NAMES = ['NORMAL', 'FIGHTING', 'FLYING', 'POISON', 'GROUND', 'ROCK', 'BUG', 'GHOST', 'STEEL', '???', 'FIRE', 'WATER', 'GRASS', 'ELECTRIC', 'PSYCHIC', 'ICE', 'DRAGON', 'DARK'];
export const TYPE_COLOURS = ['#8d8f7c', '#b5432f', '#7a8fd6', '#94499b', '#b8904a', '#a08a4c', '#8a9a24', '#64549a', '#7f8ea3', '#5f8a80', '#dd6a2c', '#3f82dc', '#4c9f45', '#c99a16', '#d9527f', '#4aa9b8', '#5a55cf', '#5b4a42'];
export const TEXT = 0xfffaf6f2, TEXT_SHADOW = 0xff5c4636;
const COLUMNS = W / 8, ROWS = H / 8, ARROW_TALL = 8, ARROW_WIDE = 8, GAP = 11, LEAN = 0.13;
const MAP_WINDOW_BANK = 15, FRAME_COLOURS = 10, INSIDE = 1, OTHER = 2, HOLE = 4, SPEECH_COLUMNS = 24, LINE = 16, MENU_LEFT = 19, MENU_TOP = 4;
// The game's coloured words come in pairs: the letters, then their shadow.
const WORD_COLOURS: Record<number, number> = { 2: TEXT, 4: 0xff7ab8ff, 6: 0xff9be08a, 8: 0xffffc48a };
const letter = (v: number): number => WORD_COLOURS[v] ?? (v < FRAME_COLOURS ? TEXT_SHADOW : TEXT);
// Measured from the top of the game's own sign: where its lettering starts and how many lines that takes.
const SIGN_BANK = 14, SIGN = { wide: 104, tall: 36, words: 14, letters: 12 }, SIGN_DROP = 64;

/** Every page is laid out on 960 dots. A wide screen shows more on each side, and `list` is how much of that a page's right column may use. */
export const room = { left: 0, right: 0, list: 0 };
const NOTCH = 78;
/** Pages keep their picture near the left edge and give the rest to the list. Anything else stays in the middle. */
export function lay(g: G, extra: number, page: boolean): void {
  room.left = extra / 2 - (page ? Math.max(0, extra / 2 - NOTCH - 30) : 0);
  room.right = extra - room.left;
  room.list = page ? Math.max(0, room.right - NOTCH) : 0;
  taps.from = room.left;
  g.setTransform(1, 0, 0, 1, room.left, 0);
}
/** Fills the whole picture, past the page's own edges. */
export function flood(g: G, colour: string | CanvasGradient): void { g.fillStyle = colour; g.fillRect(-room.left, 0, WIDE + room.left + room.right, TALL); }

export function slab(g: G, x: number, y: number, w: number, h: number): void {
  g.beginPath();
  g.moveTo(x + h * LEAN, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h);
  g.fill();
}

/** The coloured strip down a panel's slanted side. */
export function edge(g: G, x: number, y: number, w: number, h: number): void {
  g.beginPath();
  g.moveTo(x + h * LEAN, y); g.lineTo(x + h * LEAN + w, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h);
  g.fill();
}

/** The slanted stage on the left, with stripes drifting behind whatever stands on it. */
export function stage(g: G, colour: string, split: number, floor: number, now: number): void {
  if (split > WIDE) split += room.right;
  const from = -room.left;
  flood(g, NIGHT);
  g.save();
  g.beginPath();
  g.moveTo(from, 0); g.lineTo(split + 34, 0); g.lineTo(split - 34, floor); g.lineTo(from, floor);
  g.clip();
  g.fillStyle = colour;
  g.fillRect(from, 0, split + 40 - from, floor);
  g.fillStyle = 'rgba(255, 255, 255, 0.07)';
  const drift = (now / 60) % 96;
  for (let x = -floor - 96 * (1 + Math.ceil(room.left / 96)) + drift; x < split + 40; x += 96) { g.beginPath(); g.moveTo(x, floor); g.lineTo(x + 130, 0); g.lineTo(x + 170, 0); g.lineTo(x + 40, floor); g.fill(); }
  const depth = g.createLinearGradient(0, 180, 0, floor);
  depth.addColorStop(0, 'rgba(13, 18, 31, 0)');
  depth.addColorStop(0.45, 'rgba(13, 18, 31, 0.72)');
  depth.addColorStop(1, 'rgba(13, 18, 31, 0.86)');
  g.fillStyle = depth;
  g.fillRect(from, 0, split + 40 - from, floor);
  g.restore();
}

const COUNT = { x: 420, w: 92, h: 92, gap: 10 };
const MARKS = { less: '......###......', more: '....#.###.#....', one: '.#.##..#..#.###', nought: '####.##.##.####', k: '#.##.###.#.##.#' };
const PAIR_COLUMNS = 10, PAIR = { x: 620, y: 236, w: 316, h: 100, gap: 14 };

export class Windows {
  /** Whether any of the game's windows were showing in the last picture. */
  open = false;
  private readonly words = Object.assign(document.createElement('canvas'), { width: W, height: H });

  /** Whether a small window was open, and whether it held a list to pick from. */
  private box = false;
  private boxTop = 0;
  private pointed = false;
  private careful = false;
  /** Whether the window in front holds a list to pick from. */
  get listing(): boolean { return this.pointed; }

  /** Lifts every window the game has open on one layer, keeping its words and giving them our frame. With `asks`, a small window without a list is a number to set, so the page behind it cannot be tapped. With `careful`, a tap on YES or NO points at it and a second tap chooses, for questions that cannot be taken back. */
  draw(g: G, pixel: BackgroundPixel, bg: number, firstBank: number, asks: boolean | 'number' = false, careful = false): void {
    this.careful = careful;
    const image = new ImageData(W, H), px = new Uint32Array(image.data.buffer), tiles = new Uint8Array(COLUMNS * ROWS);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = pixel(bg, x, y), v = c & 15, bank = c >> 4;
      if (bank < firstBank || !v) continue;
      tiles[(y >> 3) * COLUMNS + (x >> 3)] = bank;
      if (v !== 1) px[y * W + x] = letter(v);
    }
    this.panels(g, px, tiles, 1);
    if (asks && this.box && !this.pointed) { taps.front(); if (asks === 'number') this.counter(g); }
  }

  /** The same for the map, where windows have the game's own frames around them. Whatever is not a window is kept as it is. */
  drawOnMap(g: G, pixel: BackgroundPixel, colours: Uint32Array, menu: boolean): void {
    const image = new ImageData(W, H), px = new Uint32Array(image.data.buffer), tiles = new Uint8Array(COLUMNS * ROWS), used = new Uint8Array(tiles.length), read = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = pixel(0, x, y), at = (y >> 3) * COLUMNS + (x >> 3);
      read[y * W + x] = c;
      if (!c) { used[at] = (used[at] ?? 0) | HOLE; continue; }
      used[at] = (used[at] ?? 0) | (c >> 4 === MAP_WINDOW_BANK && (c & 15) < FRAME_COLOURS ? INSIDE : OTHER);
    }
    this.careful = false;
    const spread: number[] = [], frame = new Uint8Array(tiles.length);
    used.forEach((kind, at) => { if (kind === INSIDE) { tiles[at] = MAP_WINDOW_BANK; spread.push(at); } });
    for (let at = spread.pop(); at !== undefined; at = spread.pop()) {
      const column = at % COLUMNS;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const next = at + dy * COLUMNS + dx;
        if (column + dx < 0 || column + dx >= COLUMNS || next < 0 || next >= tiles.length || tiles[next] || frame[next] || !((used[next] ?? 0) & (INSIDE | OTHER))) continue;
        frame[next] = 1;
        spread.push(next);
      }
    }
    const sign = this.sign(read, tiles, frame);
    g.save();
    // The corners belong to the buttons, so the sign slides in from the side underneath them.
    if (sign && !spread.length && !tiles.some(Boolean)) g.translate(-room.left - (1 - sign / SIGN.tall) * SIGN.wide * SCALE, (SIGN.tall - sign) * SCALE + SIGN_DROP);
    if (sign) this.plate(g, sign - SIGN.tall);
    for (let i = 0; i < read.length; i++) {
      const y = Math.floor(i / W);
      if (sign && y < sign && i % W < SIGN.wide) {
        const v = (read[i] ?? 0) & 15, from = sign - SIGN.tall + SIGN.words;
        if (y >= from && y < from + SIGN.letters && (v === 2 || v === 3)) px[i] = v === 2 ? TEXT : TEXT_SHADOW;
        continue;
      }
      const c = read[i] ?? 0, v = c & 15, at = (Math.floor(i / W) >> 3) * COLUMNS + ((i % W) >> 3);
      if (!c || frame[at]) continue;
      if (!tiles[at]) px[i] = colours[c] ?? 0;
      else if (v !== 1) px[i] = letter(v);
    }
    // The game darkens its own white paper when a scene fades, so our panels follow it.
    this.panels(g, px, tiles, ((colours[MAP_WINDOW_BANK * 16 + 1] ?? 0) & 255) / 255, menu);
    g.restore();
  }

  /** The sign that slides in with the name of a place. Returns the line under it, or 0 when there is none. */
  private sign(read: Uint8Array, tiles: Uint8Array, frame: Uint8Array): number {
    let bottom = 0, painted = 0;
    for (let y = 0; y < SIGN.tall; y++) for (let x = 0; x < SIGN.wide; x++) {
      const c = read[y * W + x] ?? 0, at = (y >> 3) * COLUMNS + (x >> 3);
      if (!c) continue;
      if (c >> 4 !== SIGN_BANK || tiles[at] || frame[at]) return 0;
      painted++;
      bottom = y + 1;
    }
    return painted > bottom * SIGN.wide * 0.5 ? bottom : 0;
  }

  private plate(g: G, top: number): void {
    const y = (top + 7) * SCALE, w = SIGN.wide * SCALE, h = 24 * SCALE, shape = (dx: number, right: number) => {
      g.beginPath();
      g.moveTo(dx, y + dx); g.lineTo(right + dx, y + dx); g.lineTo(right - h * LEAN * 2 + dx, y + h + dx); g.lineTo(dx, y + h + dx);
      g.fill();
    };
    g.fillStyle = 'rgba(9, 13, 24, 0.45)';
    shape(6, w);
    g.fillStyle = ACCENT;
    shape(0, w);
    g.fillStyle = '#1a2338';
    shape(0, w - 8);
  }

  /** `menu` leaves out the game's START menu, which has a page of its own. */
  private panels(g: G, px: Uint32Array, tiles: Uint8Array, lit: number, menu = false): void {
    const image = new ImageData(W, H), boxes: [number, number, number, number][] = [];
    this.open = this.box = this.pointed = false;
    const taken = new Uint8Array(tiles.length);
    for (let at = 0; at < tiles.length; at++) {
      if (!tiles[at] || taken[at]) continue;
      const left = at % COLUMNS, top = Math.floor(at / COLUMNS), bank = tiles[at];
      let right = left, bottom = top;
      while (right + 1 < COLUMNS && tiles[top * COLUMNS + right + 1] === bank) right++;
      while (bottom + 1 < ROWS && tiles[(bottom + 1) * COLUMNS + left] === bank) bottom++;
      for (let y = top; y <= bottom; y++) taken.fill(1, y * COLUMNS + left, y * COLUMNS + right + 1);
      if (menu && left >= MENU_LEFT && top < MENU_TOP) { for (let y = top * 8; y < (bottom + 1) * 8; y++) px.fill(0, y * W + left * 8, y * W + (right + 1) * 8); continue; }
      this.open = true;
      if (bottom - top === 3 && right - left < PAIR_COLUMNS && this.pair(px, left * 8, top * 8, (right + 1) * 8, (bottom + 1) * 8)) { this.box = true; continue; }
      const speech = right - left >= SPEECH_COLUMNS, x = speech ? 24 : left * 32 - 20, y = top * 32 - 16, w = speech ? WIDE - 48 : (right - left + 1) * 32 + 40, h = (bottom - top + 1) * 32 + 32;
      g.fillStyle = 'rgba(9, 13, 24, 0.55)';
      g.fillRect(x + 6, y + 6, w, h);
      g.fillStyle = '#1a2338';
      g.fillRect(x, y, w, h);
      g.fillStyle = ACCENT;
      g.fillRect(x, y, w, 4);
      if (speech) taps.add('words', x, y, w, h, 'A'); else { this.box = true; this.boxTop = y; }
      this.pointer(g, px, left * 8, top * 8, (right + 1) * 8, (bottom + 1) * 8);
      boxes.push([x, y, w + 6, h + 6]);
    }
    // While there is a choice to make, the question is only there to be read.
    if (this.pointed) taps.drop('words');
    new Uint32Array(image.data.buffer).set(px);
    this.words.getContext('2d')?.putImageData(image, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.words, 0, 0, WIDE, TALL);
    for (const draw of this.pairs.splice(0)) draw(g);
    if (lit > 0.97) return;
    g.fillStyle = `rgba(0, 0, 0, ${1 - lit})`;
    for (const box of boxes) g.fillRect(...box);
  }

  /** Buttons for setting a number: ten less, one less, one more, ten more, and done. */
  private counter(g: G): void {
    const { x: from, w: broad, gap } = COUNT;
    const button = (key: string, x: number, w: number, next: Press, marks: readonly string[], colour: string): void => {
      const { h } = COUNT, y = this.boxTop - h - gap, high = y + (h - 30) / 2, wide = marks.length * 24 - 6;
      g.fillStyle = 'rgba(9, 13, 24, 0.55)';
      g.fillRect(x + 6, y + 6, w, h);
      g.fillStyle = colour;
      g.fillRect(x, y, w, h);
      g.fillStyle = ACCENT;
      g.fillRect(x, y, w, 4);
      g.fillStyle = '#f2f6fa';
      marks.forEach((rows, n) => [...rows].forEach((dot, i) => { if (dot === '#') g.fillRect(x + (w - wide) / 2 + n * 24 + (i % 3) * 6, high + Math.floor(i / 3) * 6, 6, 6); }));
      taps.key(key, x, y, w, h, next);
    };
    ([['less 10', 'Left', [MARKS.less, MARKS.one, MARKS.nought]], ['less', 'Down', [MARKS.less]], ['more', 'Up', [MARKS.more]], ['more 10', 'Right', [MARKS.more, MARKS.one, MARKS.nought]]] as const)
      .forEach(([key, next, marks], n) => button(key, from + n * (broad + gap), broad, next, marks, '#1a2338'));
    button('done', from + 4 * (broad + gap), broad + 20, 'A', [MARKS.nought, MARKS.k], '#2c5c94');
  }

  private readonly pairs: ((g: G) => void)[] = [];
  /** A question with two answers becomes two large buttons, easy to hit with a thumb. Returns false for a window that is not one. */
  private pair(px: Uint32Array, left: number, top: number, right: number, bottom: number): boolean {
    const arrow = this.arrow(px, left, top, right, bottom);
    if (!arrow || (arrow.x - left) > ARROW_WIDE) return false;
    const on = arrow.y - 4 - top >= LINE - 2 ? 1 : 0, first = arrow.y - 4 - on * LINE, answers: { x: number; w: number; dots: [number, number, number][] }[] = [];
    for (const n of [0, 1]) {
      const dots: [number, number, number][] = [];
      for (let y = Math.max(top, first + n * LINE); y < Math.min(bottom, first + (n + 1) * LINE); y++) for (let x = left; x < right; x++) {
        const c = px[y * W + x];
        if (c && !(n === on && x < arrow.x + ARROW_WIDE - 1)) dots.push([x, y - first - n * LINE, c]);
      }
      if (!dots.length) return false;
      const x = Math.min(...dots.map(([at]) => at));
      answers.push({ x, w: Math.max(...dots.map(([at]) => at)) + 1 - x, dots });
    }
    for (let y = top; y < bottom; y++) px.fill(0, y * W + left, y * W + right);
    const size = Math.min(5, Math.floor((PAIR.w - 40) / Math.max(...answers.map(({ w }) => w))));
    this.pointed = true;
    taps.front();
    answers.forEach((_, n) => taps.line(`answer ${n}`, n, on, PAIR.x, PAIR.y + n * (PAIR.h + PAIR.gap), PAIR.w, PAIR.h, this.careful && n === 0));
    this.pairs.push((g) => answers.forEach(({ x, w, dots }, n) => {
      const by = PAIR.y + n * (PAIR.h + PAIR.gap), chosen = n === on;
      g.fillStyle = 'rgba(9, 13, 24, 0.55)';
      g.fillRect(PAIR.x + 6, by + 6, PAIR.w, PAIR.h);
      g.fillStyle = chosen ? '#2c5c94' : '#1a2338';
      g.fillRect(PAIR.x, by, PAIR.w, PAIR.h);
      g.fillStyle = ACCENT;
      g.fillRect(PAIR.x, by, chosen ? 10 : 4, PAIR.h);
      const from = PAIR.x + Math.round((PAIR.w - w * size) / 2), high = by + Math.round((PAIR.h - LINE * size) / 2);
      for (const [dx, dy, c] of dots) { g.fillStyle = `rgb(${c & 255}, ${(c >> 8) & 255}, ${(c >> 16) & 255})`; g.fillRect(from + (dx - x) * size, high + dy * size, size, size); }
    }));
    return true;
  }

  /** Every choice in the window can be tapped. Some windows set theirs out in columns, so a line is split wherever there is a wide gap. */
  private lines(px: Uint32Array, arrow: number, from: number, left: number, top: number, right: number, bottom: number): void {
    taps.front();
    this.pointed = true;
    const careful = this.careful && bottom - top === LINE * 2;
    const met = new Map<number, number>();
    for (let n = -Math.ceil((from - top) / LINE); from + n * LINE < bottom - LINE / 2; n++) {
      const y = from + n * LINE, starts: number[] = [];
      // A long list scrolls under a still arrow, so a line is known by its words and not by where it is.
      let words = 0, last = -GAP;
      for (let x = left; x < right; x++) {
        if (!n && x >= arrow && x < arrow + ARROW_WIDE - 1) continue;
        for (let dy = Math.max(4, top - y); dy < 12 && y + dy < bottom; dy++) if (px[(y + dy) * W + x]) {
          if (x - last >= GAP) starts.push(x);
          last = x;
          words = (Math.imul(words, 31) + dy * W + x + 1) | 0;
        }
      }
      if (!starts.length) continue;
      const same = met.get(words) ?? 0, name = `${left} ${top} ${words} ${same}`, main = Math.max(0, starts.findIndex((x) => x >= arrow));
      met.set(words, same + 1);
      // A line may have nothing under the arrow's own column. The arrow will not go there, so it has to cross over first.
      const beyond = (starts[0] ?? 0) > arrow + ARROW_WIDE + GAP;
      starts.forEach((x, k) => {
        const begin = k ? x - ARROW_WIDE : left - 5, end = (starts[k + 1] ?? right + 5 + ARROW_WIDE) - ARROW_WIDE, next = n ? beyond ? 'Right' : n < 0 ? 'Up' : 'Down' : k === main ? 'A' : k < main ? 'Left' : 'Right';
        // It may be a price and not a choice of its own. Then the arrow will not go there, and the line itself is meant.
        taps.add(`${name} ${k}`, begin * SCALE, y * SCALE - 4, (end - begin) * SCALE, LINE * SCALE, next, careful, k === main ? undefined : `${name} ${main}`);
      });
    }
  }

  /** The game's arrow is the only shape that loses a row at each end, column by column. */
  private arrow(px: Uint32Array, left: number, top: number, right: number, bottom: number): { x: number; y: number; tall: number } | null {
    const run = (x: number, y: number) => { let n = 0; while (y + n < bottom && px[(y + n) * W + x] === TEXT) n++; return n; };
    for (let y = top; y < bottom - ARROW_TALL; y++) for (let x = left; x < right - 4; x++) {
      const tall = run(x, y);
      if (tall >= ARROW_TALL && !(y > top && px[(y - 1) * W + x] === TEXT) && run(x + 1, y + 1) === tall - 2 && run(x + 2, y + 2) === tall - 4) return { x, y, tall };
    }
    return null;
  }

  /** Lights up the choice the game's arrow is pointing at. */
  private pointer(g: G, px: Uint32Array, left: number, top: number, right: number, bottom: number): void {
    const at = this.arrow(px, left, top, right, bottom);
    if (!at) return;
    const { x, y, tall } = at;
    let end = right, gap = 0, seen = false;
    for (let k = x + 6; k < right; k++) {
      let any = false;
      for (let dy = -2; dy < tall + 2; dy++) if (px[(y + dy) * W + k]) any = true;
      if (any) { seen = true; gap = 0; } else if (seen && ++gap > 10) { end = k - 6; break; }
    }
    this.lines(px, x, y - 4, left, top, right, bottom);
    g.fillStyle = 'rgba(74, 168, 255, 0.28)';
    g.fillRect(x * SCALE - 12, (y + tall / 2 - 8) * SCALE, (end - x) * SCALE + 24, 16 * SCALE);
  }
}
