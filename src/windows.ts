/** What every redrawn menu shares: lifting the game's own text windows, and our slanted panels. */
export type BackgroundPixel = (bg: number, x: number, y: number) => number;
type G = CanvasRenderingContext2D;

export const W = 240, H = 160, SCALE = 4, WIDE = W * SCALE, TALL = H * SCALE;
export const INK = '#f2f6fa', FAINT = '#9fb0c6', DARK_INK = '#172036', DARK_FAINT = '#5a6883', ON_LIGHT = 'rgba(23, 32, 54, 0.18)', PANEL = '#25304a', NIGHT = '#141b2b', ACCENT = '#4aa8ff';
export const TYPE_NAMES = ['NORMAL', 'FIGHTING', 'FLYING', 'POISON', 'GROUND', 'ROCK', 'BUG', 'GHOST', 'STEEL', '???', 'FIRE', 'WATER', 'GRASS', 'ELECTRIC', 'PSYCHIC', 'ICE', 'DRAGON', 'DARK'];
export const TYPE_COLOURS = ['#8d8f7c', '#b5432f', '#7a8fd6', '#94499b', '#b8904a', '#a08a4c', '#8a9a24', '#64549a', '#7f8ea3', '#5f8a80', '#dd6a2c', '#3f82dc', '#4c9f45', '#c99a16', '#d9527f', '#4aa9b8', '#5a55cf', '#5b4a42'];
const COLUMNS = W / 8, ROWS = H / 8, TEXT = 0xfffaf6f2, TEXT_SHADOW = 0xff5c4636, OTHER_TEXT = 0xff7ab8ff, ARROW_TALL = 8, LEAN = 0.13;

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
      if (v !== 1) px[y * W + x] = v === 2 ? TEXT : v === 3 ? TEXT_SHADOW : OTHER_TEXT;
    }
    const taken = new Uint8Array(tiles.length);
    for (let at = 0; at < tiles.length; at++) {
      if (!tiles[at] || taken[at]) continue;
      const left = at % COLUMNS, top = Math.floor(at / COLUMNS), bank = tiles[at];
      let right = left, bottom = top;
      while (right + 1 < COLUMNS && tiles[top * COLUMNS + right + 1] === bank) right++;
      while (bottom + 1 < ROWS && tiles[(bottom + 1) * COLUMNS + left] === bank) bottom++;
      for (let y = top; y <= bottom; y++) taken.fill(1, y * COLUMNS + left, y * COLUMNS + right + 1);
      const x = left * 32 - 20, y = top * 32 - 16, w = (right - left + 1) * 32 + 40, h = (bottom - top + 1) * 32 + 32;
      g.fillStyle = 'rgba(9, 13, 24, 0.55)';
      g.fillRect(x + 6, y + 6, w, h);
      g.fillStyle = '#1a2338';
      g.fillRect(x, y, w, h);
      g.fillStyle = ACCENT;
      g.fillRect(x, y, w, 4);
      this.pointer(g, px, left * 8, top * 8, (right + 1) * 8, (bottom + 1) * 8);
    }
    this.words.getContext('2d')?.putImageData(image, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.words, 0, 0, WIDE, TALL);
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
