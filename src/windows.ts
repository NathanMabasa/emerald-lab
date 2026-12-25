/** What every redrawn menu shares: lifting the game's own text windows, and our slanted panels. */
export type BackgroundPixel = (bg: number, x: number, y: number) => number;
type G = CanvasRenderingContext2D;

export const W = 240, H = 160, SCALE = 4, WIDE = W * SCALE, TALL = H * SCALE;
export const INK = '#f2f6fa', FAINT = '#9fb0c6', DARK_INK = '#172036', DARK_FAINT = '#5a6883', ON_LIGHT = 'rgba(23, 32, 54, 0.18)', PANEL = '#25304a', NIGHT = '#141b2b', ACCENT = '#4aa8ff';
export const TYPE_NAMES = ['NORMAL', 'FIGHTING', 'FLYING', 'POISON', 'GROUND', 'ROCK', 'BUG', 'GHOST', 'STEEL', '???', 'FIRE', 'WATER', 'GRASS', 'ELECTRIC', 'PSYCHIC', 'ICE', 'DRAGON', 'DARK'];
export const TYPE_COLOURS = ['#8d8f7c', '#b5432f', '#7a8fd6', '#94499b', '#b8904a', '#a08a4c', '#8a9a24', '#64549a', '#7f8ea3', '#5f8a80', '#dd6a2c', '#3f82dc', '#4c9f45', '#c99a16', '#d9527f', '#4aa9b8', '#5a55cf', '#5b4a42'];
const COLUMNS = W / 8, ROWS = H / 8, TEXT = 0xfffaf6f2, TEXT_SHADOW = 0xff5c4636,  ARROW_TALL = 8, LEAN = 0.13;
const MAP_WINDOW_BANK = 15, FRAME_COLOURS = 10, INSIDE = 1, OTHER = 2, HOLE = 4, SPEECH_COLUMNS = 24;
// The game's coloured words come in pairs: the letters, then their shadow.
const WORD_COLOURS: Record<number, number> = { 2: TEXT, 4: 0xff7ab8ff, 6: 0xff9be08a, 8: 0xffffc48a };
const letter = (v: number): number => WORD_COLOURS[v] ?? (v < FRAME_COLOURS ? TEXT_SHADOW : TEXT);
// Measured from the top of the game's own sign: where its lettering starts and how many lines that takes.
const SIGN_BANK = 14, SIGN = { wide: 104, tall: 36, words: 14, letters: 12 };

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
  g.fillStyle = NIGHT;
  g.fillRect(0, 0, WIDE, TALL);
  g.save();
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(split + 34, 0); g.lineTo(split - 34, floor); g.lineTo(0, floor);
  g.clip();
  g.fillStyle = colour;
  g.fillRect(0, 0, split + 40, floor);
  g.fillStyle = 'rgba(255, 255, 255, 0.07)';
  const drift = (now / 60) % 96;
  for (let x = -floor - 96 + drift; x < split + 40; x += 96) { g.beginPath(); g.moveTo(x, floor); g.lineTo(x + 130, 0); g.lineTo(x + 170, 0); g.lineTo(x + 40, floor); g.fill(); }
  const depth = g.createLinearGradient(0, 180, 0, floor);
  depth.addColorStop(0, 'rgba(13, 18, 31, 0)');
  depth.addColorStop(0.45, 'rgba(13, 18, 31, 0.72)');
  depth.addColorStop(1, 'rgba(13, 18, 31, 0.86)');
  g.fillStyle = depth;
  g.fillRect(0, 0, split + 40, floor);
  g.restore();
}

export class Windows {
  private readonly words = Object.assign(document.createElement('canvas'), { width: W, height: H });

  /** Lifts every window the game has open on one layer, keeping its words and giving them our frame. */
  draw(g: G, pixel: BackgroundPixel, bg: number, firstBank: number): void {
    const image = new ImageData(W, H), px = new Uint32Array(image.data.buffer), tiles = new Uint8Array(COLUMNS * ROWS);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = pixel(bg, x, y), v = c & 15, bank = c >> 4;
      if (bank < firstBank || !v) continue;
      tiles[(y >> 3) * COLUMNS + (x >> 3)] = bank;
      if (v !== 1) px[y * W + x] = letter(v);
    }
    this.panels(g, px, tiles, 1);
  }

  /** The same for the map, where windows have the game's own frames around them. Whatever is not a window is kept as it is. */
  drawOnMap(g: G, pixel: BackgroundPixel, colours: Uint32Array): void {
    const image = new ImageData(W, H), px = new Uint32Array(image.data.buffer), tiles = new Uint8Array(COLUMNS * ROWS), used = new Uint8Array(tiles.length), read = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = pixel(0, x, y), at = (y >> 3) * COLUMNS + (x >> 3);
      read[y * W + x] = c;
      if (!c) { used[at] = (used[at] ?? 0) | HOLE; continue; }
      used[at] = (used[at] ?? 0) | (c >> 4 === MAP_WINDOW_BANK && (c & 15) < FRAME_COLOURS ? INSIDE : OTHER);
    }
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
    this.panels(g, px, tiles, ((colours[MAP_WINDOW_BANK * 16 + 1] ?? 0) & 255) / 255);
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

  private panels(g: G, px: Uint32Array, tiles: Uint8Array, lit: number): void {
    const image = new ImageData(W, H), boxes: [number, number, number, number][] = [];
    new Uint32Array(image.data.buffer).set(px);
    const taken = new Uint8Array(tiles.length);
    for (let at = 0; at < tiles.length; at++) {
      if (!tiles[at] || taken[at]) continue;
      const left = at % COLUMNS, top = Math.floor(at / COLUMNS), bank = tiles[at];
      let right = left, bottom = top;
      while (right + 1 < COLUMNS && tiles[top * COLUMNS + right + 1] === bank) right++;
      while (bottom + 1 < ROWS && tiles[(bottom + 1) * COLUMNS + left] === bank) bottom++;
      for (let y = top; y <= bottom; y++) taken.fill(1, y * COLUMNS + left, y * COLUMNS + right + 1);
      const speech = right - left >= SPEECH_COLUMNS, x = speech ? 24 : left * 32 - 20, y = top * 32 - 16, w = speech ? WIDE - 48 : (right - left + 1) * 32 + 40, h = (bottom - top + 1) * 32 + 32;
      g.fillStyle = 'rgba(9, 13, 24, 0.55)';
      g.fillRect(x + 6, y + 6, w, h);
      g.fillStyle = '#1a2338';
      g.fillRect(x, y, w, h);
      g.fillStyle = ACCENT;
      g.fillRect(x, y, w, 4);
      this.pointer(g, px, left * 8, top * 8, (right + 1) * 8, (bottom + 1) * 8);
      boxes.push([x, y, w + 6, h + 6]);
    }
    this.words.getContext('2d')?.putImageData(image, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.words, 0, 0, WIDE, TALL);
    if (lit > 0.97) return;
    g.fillStyle = `rgba(0, 0, 0, ${1 - lit})`;
    for (const box of boxes) g.fillRect(...box);
  }

  /** Lights up the choice the game's arrow is pointing at. The arrow is the only shape that loses a row at each end, column by column. */
  private pointer(g: G, px: Uint32Array, left: number, top: number, right: number, bottom: number): void {
    const run = (x: number, y: number) => { let n = 0; while (y + n < bottom && px[(y + n) * W + x] === TEXT) n++; return n; };
    for (let y = top; y < bottom - ARROW_TALL; y++) for (let x = left; x < right - 4; x++) {
      const tall = run(x, y);
      if (tall < ARROW_TALL || (y > top && px[(y - 1) * W + x] === TEXT) || run(x + 1, y + 1) !== tall - 2 || run(x + 2, y + 2) !== tall - 4) continue;
      let end = right, gap = 0, seen = false;
      for (let k = x + 6; k < right; k++) {
        let any = false;
        for (let dy = -2; dy < tall + 2; dy++) if (px[(y + dy) * W + k]) any = true;
        if (any) { seen = true; gap = 0; } else if (seen && ++gap > 10) { end = k - 6; break; }
      }
      g.fillStyle = 'rgba(74, 168, 255, 0.28)';
      g.fillRect(x * SCALE - 12, (y + tall / 2 - 8) * SCALE, (end - x) * SCALE + 24, 16 * SCALE);
      return;
    }
  }
}
