import type { Slot } from './hero';

/** Artwork packed from the player's own copy of Pokemon Black by scripts/black.py. Missing pack means the original art is used. */
const SPECIES = 386, SIDE = 96, HALF = (SIDE * SIDE) / 2, PALETTE = 64, MON = HALF * 2 + PALETTE * 2;
const FRAMES = 44, FRAME = 32 * 32 * 4, POSE = 80 * 80 * 4;
export const THROW = { wide: 112, tall: 80, middle: 60, beats: 5 };
const BEAT = THROW.wide * THROW.tall * 4, HERO = FRAMES * FRAME + POSE + BEAT * THROW.beats;
export interface Figure { px: Uint8Array; colours: Uint8Array; left: number; right: number; top: number; bottom: number }
/** One frame of a Pokemon seen from the map's height, trimmed to its edges. */
export interface Swimmer { px: Uint32Array; wide: number; tall: number }
export type Way = 'up' | 'down' | 'left' | 'right';
const WAYS: Way[] = ['up', 'down', 'left', 'right'];
const CARRIES = 24, RUN = 12, BIKE = 24, SWIM = 40;
/** The menu's own pictures, in the order they are packed. */
const SIGNS = ['dex', 'ball', 'bag', 'purse', 'card', 'save', 'options', 'gadget', 'back', 'close', 'sun', 'rain', 'sand', 'snow', 'fog'] as const, SIGN = { wide: 48, tall: 32 }, BUTTON = { wide: 123, tall: 43 }, PAPER = 16;
export type Sign = typeof SIGNS[number] | 'button' | 'paper';
export type Gait = 'walk' | 'run' | 'bike' | 'swim';

export class Black {
  private data: Uint8Array | null = null;
  private readonly figures = new Map<string, Figure>();
  private readonly swimmers = new Map<string, Swimmer>();
  private readonly starts: number[] = [];

  get ready(): boolean { return this.data !== null; }

  /** A second go covers a phone that was busy the first time. */
  async load(): Promise<void> {
    for (let go = 0; go < 2 && !this.data; go++) await this.fetch();
  }

  private async fetch(): Promise<void> {
    try {
      const r = await fetch('/art/black.pack', { headers: { 'x-rom-lab': '1' }, signal: AbortSignal.timeout(12_000) });
      if (!r.ok) return;
      const raw = new Uint8Array(await r.arrayBuffer()), packed = raw[0] === 0x1f && raw[1] === 0x8b;
      // The app carries it unpacked. Only the browser version still has to unpack it.
      const data = packed ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : raw;
      let at = SPECIES * MON + HERO * 2;
      this.starts.length = 0;
      for (let n = 0; n < SPECIES; n++) { this.starts.push(at); at += 1 + PALETTE * 2 + 3 * (data[at] ?? 0) ** 2; }
      if (data.length === at + SIGNS.length * SIGN.wide * SIGN.tall * 4 + BUTTON.wide * BUTTON.tall * 4 + PAPER * PAPER * 4) this.data = data;
    } catch (e) { console.error('New artwork did not load', e); }
  }

  mon(dex: number, back: boolean, shiny: boolean): Figure | null {
    if (!this.data || dex < 1 || dex > SPECIES) return null;
    const key = `${dex}${back}${shiny}`, known = this.figures.get(key);
    if (known) return known;
    const at = (dex - 1) * MON, from = at + (back ? HALF : 0), px = new Uint8Array(SIDE * SIDE), paint = at + HALF * 2 + (shiny ? PALETTE : 0);
    let left = SIDE, right = 0, top = SIDE, bottom = 0;
    for (let i = 0; i < px.length; i++) {
      const v = (this.data[from + (i >> 1)] ?? 0) >> (i & 1 ? 4 : 0) & 15, x = i % SIDE, y = Math.floor(i / SIDE);
      if (!v) continue;
      px[i] = v;
      left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
    }
    const figure = { px, colours: this.data.subarray(paint, paint + PALETTE), left, right, top, bottom };
    this.figures.set(key, figure);
    return figure;
  }

  /** beat is 0 or 1, the two halves of a stroke. size is how much larger to make them, instead of enough to ride. */
  swimmer(dex: number, shiny: boolean, way: Way, beat: number, size?: number): Swimmer | null {
    const start = this.starts[dex - 1], key = `${dex}${shiny}${way}${beat}:${size ?? ''}`, known = this.swimmers.get(key);
    if (known) return known;
    if (!this.data || start === undefined) return null;
    const { data } = this, side = data[start] ?? 32, paint = start + 1 + (shiny ? PALETTE : 0), frame = (way === 'up' ? 0 : way === 'down' ? 2 : 4) + beat, from = start + 1 + PALETTE * 2 + (frame * side * side) / 2;
    const at = (x: number, y: number) => { const i = y * side + (way === 'right' ? side - 1 - x : x); return ((data[from + (i >> 1)] ?? 0) >> (i & 1 ? 4 : 0)) & 15; };
    let left = side, right = 0, top = side, bottom = 0;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (at(x, y)) { left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }
    const w = right - left, h = bottom - top, get = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? at(left + x, top + y) : 0);
    // Small Pokemon grow enough to carry someone. Doubling along the edges first keeps their outline clean.
    const grow = size ?? Math.max(1, Math.min(1.6, CARRIES / w)), wide = Math.round(w * grow), tall = Math.round(h * grow), px = new Uint32Array(wide * tall);
    for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) {
      const u = Math.floor(((x + 0.5) / wide) * w * 2), v = Math.floor(((y + 0.5) / tall) * h * 2), cx = u >> 1, cy = v >> 1;
      const beside = get(cx + (u & 1 ? 1 : -1), cy), above = get(cx, cy + (v & 1 ? 1 : -1)), across = get(cx + (u & 1 ? -1 : 1), cy), below = get(cx, cy + (v & 1 ? -1 : 1));
      const c = grow > 1 && beside === above && beside !== below && above !== across ? beside : get(cx, cy);
      if (c) px[y * wide + x] = (0xff000000 | ((data[paint + c * 4 + 2] ?? 0) << 16) | ((data[paint + c * 4 + 1] ?? 0) << 8) | (data[paint + c * 4] ?? 0)) >>> 0;
    }
    const swimmer = { px, wide, tall };
    this.swimmers.set(key, swimmer);
    return swimmer;
  }

  /** step is 0 standing, 1 and 2 for each foot. */
  walker(slot: Slot, gait: Gait, way: Way, step: number): ImageData | null {
    const facing = WAYS.indexOf(way);
    return this.image(slot, (gait === 'swim' ? SWIM + facing : (gait === 'run' ? RUN : gait === 'bike' ? BIKE : 0) + facing * 3 + step) * FRAME, 32);
  }

  sign(name: Sign): HTMLCanvasElement {
    const c = document.createElement('canvas'), { data } = this, size = name === 'button' ? BUTTON : name === 'paper' ? { wide: PAPER, tall: PAPER } : SIGN;
    c.width = size.wide; c.height = size.tall;
    if (!data) return c;
    const end = data.length, each = SIGN.wide * SIGN.tall * 4, paper = end - PAPER * PAPER * 4, button = paper - BUTTON.wide * BUTTON.tall * 4;
    const at = name === 'paper' ? paper : name === 'button' ? button : button - (SIGNS.length - SIGNS.indexOf(name)) * each;
    c.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(data.slice(at, at + size.wide * size.tall * 4)), size.wide, size.tall), 0, 0);
    return c;
  }

  pose(slot: Slot): ImageData | null { return this.image(slot, FRAMES * FRAME, 80); }

  /** The hero from behind: beat 0 waits, 1 to 4 throw the ball. */
  thrower(slot: Slot, beat: number): ImageData | null { return this.image(slot, FRAMES * FRAME + POSE + beat * BEAT, THROW.wide, THROW.tall); }

  private image(slot: Slot, offset: number, wide: number, tall = wide): ImageData | null {
    if (!this.data) return null;
    const at = SPECIES * MON + (slot === 'girl' ? HERO : 0) + offset;
    return new ImageData(new Uint8ClampedArray(this.data.slice(at, at + wide * tall * 4)), wide, tall);
  }
}
