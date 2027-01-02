import { type Black, type Figure, THROW } from './black';
import { buzz } from './buzz';
import { Glory } from './glory';
import { type Look, battleColour } from './hero';
import { Panels } from './panels';
import { taps } from './taps';
import { ACCENT, TALL, TEXT, TEXT_SHADOW, WIDE, Windows, room, stage } from './windows';
import { unpack } from './world';

/** Draws the running battle over the 3D map: everything the game shows except its own flat backdrop. */
export interface BattleMemory { u8: Uint8Array; u16: Uint16Array; io: number; wram: number; palette: number; vram: number; oam: number; rom: number }
type BackgroundPixel = (bg: number, x: number, y: number) => number;

const W = 240, H = 160, SCALE = 4, BACKDROP = 3;
const UNFADED_COLOURS = 0x37714, FIGHTERS = 0x24084, FIGHTER_SIZE = 0x58, HP = 0x28, MAX_HP = 0x2c;
const SIZES = [[[8, 8], [16, 16], [32, 32], [64, 64]], [[16, 8], [32, 8], [32, 16], [64, 32]], [[8, 16], [8, 32], [16, 32], [32, 64]]] as const;
const SPRITES = 0x20630, SPRITE_SIZE = 0x44, SPRITE_COUNT = 64, STATUS = 0x4c;
/** Emerald lifts these off the ground because its own pictures of them fly. Black's stand, so they come back down by as much. */
const PLANTED = new Map([[16, 16], [18, 4], [100, 10], [101, 12], [149, 6], [166, 8], [201, 8], [279, 8], [330, 7], [343, 4], [354, 8], [386, 8]]);
/** The introduction's text box, and the rows of it that hold words. */
const ASKED_BANK = 15, SPOKEN = { top: 114, first: 6, last: 38 };
const MON_COLOURS = 0x303678, SHINY_COLOURS = 0x304438, NATIONAL_NUMBER = 0x31dc82, LAST_SPECIES = 411;
const TEXT_TOP = 112, FAR_SIDE = [1, 3];
/** Where the game is in its battle script, and the stretch of it that follows "Gotcha!". The battle's result is only written after the nickname. */
const SCRIPT = 0x24214, GOTCHA = [0x082dbd95, 0x082dbdc2] as const;
const SLIDES = 3600, LOW_HEALTH = 0.25, NEARER = 1.4, THROW_STEPS = [2, 22, 48, 74], FIGHTER_TINT = 0.55;

interface Fighter { species: number; hp: number; max: number; asleep: boolean }
interface Place { x: number; y: number; pa: number; pb: number; pc: number; pd: number; flip: boolean; tile: number; bank: number; alpha: number; caught: boolean }
interface Stand { key: string; bottom: number }

/** Where the game's small box with YES and NO begins, in its own pixels. */
const ANSWERS_LEFT = 180;
export const asksYesNo = (arrow: { left: number; top: number } | null): boolean => arrow !== null && arrow.left >= ANSWERS_LEFT && arrow.top < TEXT_TOP;

/** The box that lists what a new level brought, in the game's own pixels, and its colours: letters, paper and their shadow. */
const GROWN = { left: 152, right: 232, top: 64, bottom: 152, ink: 0x5d, paper: 0x5e, shadow: 0x5f }, GROWN_AT = { x: 600, y: 172, size: 3 };

export class Battle {
  private readonly picture = Object.assign(document.createElement('canvas'), { width: W, height: H });
  private image = new ImageData(W, H);
  private fighters: Fighter[] = [];
  private began = 0;
  private seen = 0;
  private hitAt = -Infinity;
  private hitPower = 0;
  private struck = 0;
  private readonly panels = new Panels();
  private hovering: number[] = [];
  private planted: number[] = [];
  private readonly stands: Stand[] = [];
  private readonly paints = new Map<number, Uint16Array>();
  private readonly figure = Object.assign(document.createElement('canvas'), { width: THROW.wide, height: 96 });

  /** Set on touch screens, where the health boxes and the words are drawn away from the fighters. */
  apart: { theirs: HTMLCanvasElement; ours: HTMLCanvasElement; words: HTMLCanvasElement } | null = null;
  /** The Pokemon before and after, while one evolves. */
  changing: number[] = [];
  /** How far that evolution is, by the game's own count. */
  step = 0;
  readonly glory = new Glory();
  private caughtAt = -Infinity;
  private gotcha = false;
  /** Set after an entrance of ours. The game's own opening, drawn only as wide as its small screen, would spoil it. */
  grand = false;
  private readonly spare = Object.assign(document.createElement('canvas'), { width: W, height: TEXT_TOP });
  private readonly asked = new Windows();
  private readonly aside = Object.assign(document.createElement('canvas'), { width: W, height: H });
  private hud: Uint32Array | null = null;
  get arrow(): { left: number; top: number } | null { return this.panels.arrow; }

  constructor(private readonly black: Black, private readonly look: Look) {}

  /** Camera for this frame: a swoop in at the start, a slow drift, and a push towards whoever was just hit. */
  camera(now: number): { pan: number; zoom: number; shakeX: number; shakeY: number } {
    if (now - this.seen > 1000) { this.began = now; this.fighters = []; this.hitAt = -Infinity; }
    this.seen = now;
    const arrive = Math.min(1, (now - this.began) / 1800), ease = 1 - (1 - arrive) ** 3, since = now - this.hitAt, prize = Math.max(0, 1 - (now - this.caughtAt) / 2200), near = Math.sin(Math.min(1, prize * 1.6) * Math.PI / 2);
    const punch = since < 450 ? (1 - since / 450) * this.hitPower : 0, side = this.struck % 2 ? 1 : -1;
    return {
      pan: Math.sin(now / 3600) * 7 + (1 - ease) * 46 + punch * side * 5 + near * 8,
      zoom: 0.86 + ease * 0.14 + Math.sin(now / 5200) * 0.012 + punch * 0.03 + near * 0.05,
      shakeX: Math.sin(now / 17) * punch * 7,
      shakeY: Math.cos(now / 13) * punch * 5,
    };
  }

  /** How far the game has faded the scene: below 1 is towards black, above 1 towards white. */
  fade({ u16, palette, wram }: BattleMemory, from = 32, to = 80): number {
    let shown = 0, full = 0;
    for (let i = from; i < to; i++) {
      const a = u16[(palette >> 1) + i] ?? 0, b = u16[((wram + UNFADED_COLOURS) >> 1) + i] ?? 0;
      shown += (a & 31) + ((a >> 5) & 31) + ((a >> 10) & 31);
      full += (b & 31) + ((b >> 5) & 31) + ((b >> 10) & 31);
    }
    return full ? shown / full : 1;
  }

  draw(g: CanvasRenderingContext2D, m: BattleMemory, colours: Uint32Array, pixel: BackgroundPixel, tint: readonly number[], now: number): void {
    this.watch(m, now);
    const lit = colours.map((c) => [0, 8, 16].reduce((out, shift, k) => out | (Math.round(((c >> shift) & 255) * (1 + ((tint[k] ?? 255) / 255 - 1) * FIGHTER_TINT)) << shift), 0xff000000));
    this.image = new ImageData(W, H);
    const px = new Uint32Array(this.image.data.buffer), io = m.io >> 1, display = m.u16[io] ?? 0;
    const allowed = this.windows(m, display), blend = m.u16[io + 40] ?? 0, amounts = m.u16[io + 41] ?? 0;
    const soft = ((blend >> 6) & 3) === 1, front = Math.min(16, amounts & 31) / 16;
    // The light a Pokemon evolves in was drawn for a small screen, so it is stretched over all of this one.
    const light = this.changing.length ? new ImageData(W, TEXT_TOP) : null, glow = light && new Uint32Array(light.data.buffer);
    const shining = this.glory.follow(this.changing.length ? this.step : 0, now);
    if (shining) this.glory.shine(g, now);
    this.panels.begin();
    this.panels.light = this.apart !== null;
    const beside = this.apart ? new ImageData(W, H) : null, hud = this.hud = beside && new Uint32Array(beside.data.buffer);
    if (now - this.began >= SLIDES) this.grand = false;
    const sliding = this.grand, grown = beside !== null && this.grew(pixel);
    const covered: [number, number, number][] = [];
    const layers = (sliding ? [0] : [0, 1, 2]).filter((bg) => display & (0x100 << bg) && !(grown && bg === 1)).map((bg) => ({ bg, priority: (m.u16[io + 4 + bg] ?? 0) & 3 }));
    for (let priority = 3; priority >= 0; priority--) {
      for (const { bg } of layers.filter((l) => l.priority === priority).reverse()) {
        const alpha = soft && blend & (1 << bg) ? front : 1;
        if (bg === 0) { this.panels.text((x, y) => pixel(0, x, y), allowed, colours, (i, c) => {
          if (!c) return;
          const before = px[i] ?? 0;
          this.put(hud && i >= TEXT_TOP * W ? hud : px, i, c, c >>> 24 === 255 ? alpha : 0.92);
          if (beside && i < TEXT_TOP * W && i % W >= ANSWERS_LEFT) covered.push([i, before, px[i] ?? 0]);
        }); continue; }
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (!((allowed[i] ?? 0) & (1 << bg))) continue;
          const c = pixel(bg, x, y);
          if (c) this.put(glow ?? px, i, colours[c] ?? 0, alpha);
        }
      }
      if (display & 0x1000) this.sprites(g, px, m, colours, lit, priority, allowed, front, tint, now);
    }
    if (display & 0xe000 && !glow && !sliding) for (let i = 0; i < W * H; i++) if (!((allowed[i] ?? 0) & (1 << BACKDROP))) px[i] = (px[i] ?? 0) >>> 24 ? px[i] ?? 0 : 0xff000000;
    if (light && !shining) {
      const wide = WIDE + room.left + room.right;
      this.spare.getContext('2d')?.putImageData(light, 0, 0);
      g.imageSmoothingEnabled = true;
      g.drawImage(this.spare, 0, 0, W, TEXT_TOP, -room.left, -(wide * TEXT_TOP / W - TALL) / 2 - 60, wide, wide * TEXT_TOP / W);
    }
    // Our own YES and NO buttons stand where the game opens its small box.
    if (beside && asksYesNo(this.panels.arrow)) for (const [i, before, drawn] of covered) if (px[i] === drawn) px[i] = before;
    this.panels.draw(g, now, this.fade(m), beside !== null);
    if (beside && this.apart) this.settle(beside, this.apart);
    this.picture.getContext('2d')?.putImageData(this.image, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.picture, 0, 0, W * SCALE, H * SCALE);
    if (display & 0xe000 && !glow && !sliding) this.widen(g, allowed);
    if (grown) this.growth(g, pixel);
    this.glory.draw(g, now);
    this.drawDanger(g, now);
  }

  private grew(pixel: BackgroundPixel): boolean {
    return [GROWN.left, GROWN.right - 1].every((x) => [GROWN.top, GROWN.bottom - 1].every((y) => pixel(1, x, y) === GROWN.paper));
  }

  /** The game hangs this box over its words, which would hide half of it behind ours. It goes on a panel of ours, clear of the words and of both health plates. */
  private growth(g: CanvasRenderingContext2D, pixel: BackgroundPixel): void {
    const w = GROWN.right - GROWN.left, h = GROWN.bottom - GROWN.top, words = new ImageData(w, h), px = new Uint32Array(words.data.buffer), pen = this.spare.getContext('2d'), { x, y, size } = GROWN_AT, wide = w * size, tall = h * size;
    for (let i = 0; i < w * h; i++) { const c = pixel(1, GROWN.left + (i % w), GROWN.top + Math.floor(i / w)); if (c === GROWN.ink || c === GROWN.shadow) px[i] = c === GROWN.ink ? TEXT : TEXT_SHADOW; }
    g.fillStyle = 'rgba(9, 13, 24, 0.55)'; g.fillRect(x - 10, y - 2, wide + 32, tall + 16);
    g.fillStyle = '#1a2338'; g.fillRect(x - 16, y - 8, wide + 32, tall + 16);
    g.fillStyle = ACCENT; g.fillRect(x - 16, y - 8, wide + 32, 4);
    pen?.clearRect(0, 0, W, TEXT_TOP);
    pen?.putImageData(words, 0, 0);
    g.drawImage(this.spare, 0, 0, w, h, x, y, wide, tall);
  }

  /** The game shuts its picture away with black at the start of a battle. On a wide screen the black goes on to both edges. */
  private widen(g: CanvasRenderingContext2D, allowed: Uint8Array): void {
    g.fillStyle = '#000';
    for (const [column, x, wide] of [[0, -room.left, room.left], [W - 1, WIDE, room.right]] as const) for (let y = 0, from = -1; y <= H; y++) {
      const hidden = y < H && !((allowed[y * W + column] ?? 0) & (1 << BACKDROP));
      if (hidden && from < 0) from = y;
      if (!hidden && from >= 0) { g.fillRect(x - 1, from * SCALE, wide + 2, (y - from) * SCALE); from = -1; }
    }
  }

  private settle(beside: ImageData, { theirs, ours, words }: NonNullable<Battle['apart']>): void {
    this.aside.getContext('2d')?.putImageData(beside, 0, 0);
    this.panels.lift(theirs, this.aside, false);
    this.panels.lift(ours, this.aside, true);
    if (words.width !== W * SCALE) { words.width = W * SCALE; words.height = (H - TEXT_TOP) * SCALE; }
    const g = words.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, words.width, words.height);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.aside, 0, TEXT_TOP, W, H - TEXT_TOP, 0, 0, words.width, words.height);
  }

  /** Draws a plain game screen in full, so the chosen hero can stand in it. Only used while that hero is showing. */
  introduce(g: CanvasRenderingContext2D, m: BattleMemory, colours: Uint32Array, pixel: BackgroundPixel, now: number): boolean {
    const { u8, u16, oam, wram, rom } = m, display = u16[m.io >> 1] ?? 0, shown = colours.slice(), black = this.look.art === 'black' && this.black.ready;
    const bank = black ? Array.from({ length: 16 }, (_, n) => n).find((n) => Array.from({ length: 15 }, (_, i) => i + 1).every((i) => {
      const at = rom + battleColour(this.look.slot, i);
      return u16[((wram + UNFADED_COLOURS) >> 1) + 256 + n * 16 + i] === ((u8[at] ?? 0) | ((u8[at + 1] ?? 0) << 8));
    })) : undefined;
    if (bank !== undefined) shown.fill(0, 256 + bank * 16, 272 + bank * 16);
    stage(g, '#2f8f5a', WIDE + 40, TALL, now);
    this.image = new ImageData(W, H);
    const px = new Uint32Array(this.image.data.buffer), allowed = this.windows(m, display), soft = Math.min(16, (u16[(m.io >> 1) + 41] ?? 0) & 31) / 16;
    if (display & 0x1000) for (const priority of [3, 2, 1, 0]) this.sprites(g, px, m, shown, shown, priority, allowed, soft, [0, 0, 0], now);
    this.picture.getContext('2d')?.putImageData(this.image, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.picture, 0, 0, W * SCALE, H * SCALE);
    for (let n = 0; n < 128 && bank !== undefined; n++) {
      const at = (oam >> 1) + n * 4, a = u16[at] ?? 0, b = u16[at + 1] ?? 0, c = u16[at + 2] ?? 0;
      if ((a & 0x300) === 0x200 || a >> 14 || b >> 14 !== 3 || c >> 12 !== bank) continue;
      const pose = this.black.pose(this.look.slot), x = (b & 0x1ff) >= W ? (b & 0x1ff) - 512 : b & 0x1ff, y = (a & 255) >= H ? (a & 255) - 256 : a & 255;
      if (!pose || x <= -64 || y <= -64) break;
      this.show(pose);
      g.globalAlpha = (a & 0xc00) === 0x400 ? soft : 1;
      g.drawImage(this.figure, 0, 0, 80, 80, (x - 8) * SCALE, (y - 14 + Math.sin(now / 700) * 0.4) * SCALE, 80 * SCALE, 80 * SCALE);
      g.globalAlpha = 1;
      break;
    }
    if (display & 0x100) { this.speak(g, pixel); this.asked.draw(g, (_, x, y) => (y < SPOKEN.top - 2 ? pixel(0, x, y) : 0), 0, ASKED_BANK); }
    return true;
  }

  /** While a Pokemon evolves the game may ask yes or no, with its own arrow in the box on the right. */
  answers(): void {
    const { arrow } = this;
    if (!arrow || !asksYesNo(arrow)) return;
    const now = arrow.top >= 80 ? 1 : 0;
    ['yes', 'no'].forEach((name, n) => taps.line(name, n, now, 740, 264 + n * 64, 220, 64));
  }

  /** What Professor Birch is saying, on a panel of ours. */
  private speak(g: CanvasRenderingContext2D, pixel: BackgroundPixel): void {
    const words = new ImageData(W, H - SPOKEN.top), px = new Uint32Array(words.data.buffer);
    for (let y = SPOKEN.first; y < SPOKEN.last; y++) for (let x = 16; x < W - 16; x++) {
      const c = pixel(0, x, y + SPOKEN.top) & 15;
      if (c === 2 || c === 3) px[y * W + x] = c === 2 ? 0xfffaf6f2 : 0xff5c4636;
    }
    const top = SPOKEN.top * SCALE;
    g.fillStyle = 'rgba(9, 13, 24, 0.55)'; g.fillRect(30, top + 6, WIDE - 48, 176);
    g.fillStyle = '#1a2338'; g.fillRect(24, top, WIDE - 48, 176);
    g.fillStyle = ACCENT; g.fillRect(24, top, WIDE - 48, 4);
    const lettering = this.picture.getContext('2d');
    lettering?.clearRect(0, 0, W, H);
    lettering?.putImageData(words, 0, SPOKEN.top);
    g.drawImage(this.picture, 0, 0, W * SCALE, H * SCALE);
    taps.add('words', 24, top, WIDE - 48, 176, 'A');
  }

  private put(px: Uint32Array, i: number, colour: number, alpha: number): void {
    const under = px[i] ?? 0;
    if (alpha >= 1) { px[i] = colour; return; }
    const below = (under >>> 24) / 255, total = alpha + below * (1 - alpha);
    if (total <= 0) return;
    let out = Math.round(total * 255) << 24;
    for (const shift of [0, 8, 16]) out |= Math.round((((colour >> shift) & 255) * alpha + ((under >> shift) & 255) * below * (1 - alpha)) / total) << shift;
    px[i] = out >>> 0;
  }

  private windows({ u16, io }: BattleMemory, display: number): Uint8Array {
    const at = io >> 1, out = new Uint8Array(W * H);
    if (!(display & 0xe000)) return out.fill(0x3f);
    const inside = u16[at + 36] ?? 0, outside = (u16[at + 37] ?? 0) & 0x3f;
    out.fill(outside);
    for (const n of [1, 0]) {
      if (!(display & (0x2000 << n))) continue;
      const across = u16[at + 32 + n] ?? 0, down = u16[at + 34 + n] ?? 0;
      const left = across >> 8, right = (across & 255) > W || (across & 255) < left ? W : across & 255;
      const top = down >> 8, bottom = (down & 255) > H || (down & 255) < top ? H : down & 255;
      for (let y = top; y < bottom; y++) out.fill((inside >> (n * 8)) & 0x3f, y * W + left, y * W + right);
    }
    return out;
  }

  private sprites(g: CanvasRenderingContext2D, px: Uint32Array, { u8, u16, oam, vram, wram, rom }: BattleMemory, colours: Uint32Array, lit: Uint32Array, wanted: number, allowed: Uint8Array, front: number, tint: readonly number[], now: number): void {
    const word = (i: number) => u16[(oam >> 1) + i] ?? 0, signed = (v: number) => (v << 16) >> 16;
    if (wanted === 3) this.hovering = [];
    if (wanted === 2) this.planted = [];
    for (let n = 127; n >= 0; n--) {
      const a = word(n * 4), b = word(n * 4 + 1), c = word(n * 4 + 2), affine = a & 0x100;
      if (((c >> 10) & 3) !== wanted || (!affine && a & 0x200) || (a & 0xc00) === 0x800) continue;
      const shape = SIZES[a >> 14]?.[b >> 14];
      if (!shape) continue;
      const [w, h] = shape, grow = affine && a & 0x200 ? 2 : 1, boxW = w * grow, boxH = h * grow;
      const x0 = (b & 0x1ff) >= W ? (b & 0x1ff) - 512 : b & 0x1ff, y0 = (a & 255) >= H ? (a & 255) - 256 : a & 255;
      if (x0 <= -boxW || y0 <= -boxH) continue;
      // The game marks the ground below a Pokemon that hovers. Ours is soft, and stands in for the one at its feet.
      if (wanted === 3 && w === 32 && h === 8 && !affine) {
        if (this.planted.some((x) => Math.abs(x - x0 - 16) < 24)) continue;
        this.hovering.push(x0 + 16);
        g.fillStyle = 'rgba(11, 18, 48, 0.3)';
        g.beginPath();
        g.ellipse((x0 + 16) * SCALE, (y0 + 4) * SCALE, 17 * SCALE, 3.6 * SCALE, 0, 0, Math.PI * 2);
        g.fill();
        continue;
      }
      const k = ((b >> 9) & 31) * 16, pa = affine ? signed(word(k + 3)) : 256, pb = affine ? signed(word(k + 7)) : 0, pc = affine ? signed(word(k + 11)) : 0, pd = affine ? signed(word(k + 15)) : 256;
      const alpha = (a & 0xc00) === 0x400 ? front : 1;
      const fighter = wanted === 2 && w === 64 && h === 64, paints = fighter ? lit : colours;
      if ((fighter || (wanted === 0 && w === 64 && h === 64)) && this.black.ready) {
        const place = { x: x0 + boxW / 2, y: y0 + boxH / 2, pa, pb, pc, pd, flip: !affine && (b & 0x1000) !== 0, tile: c & 0x3ff, bank: c >> 12, alpha, caught: !fighter };
        if (this.swap(g, { u8, u16, wram, rom, vram }, colours, place, tint, now)) continue;
      }
      const skin = wanted < 2 ? this.panels.skin(u16, ((wram + UNFADED_COLOURS) >> 1) + 256 + (c >> 12) * 16) : null;
      let lowest = -1, from = W, to = 0;
      for (let y = 0; y < boxH; y++) for (let x = 0; x < boxW; x++) {
        const dx = x0 + x, dy = y0 + y;
        if (dx < 0 || dx >= W || dy < 0 || dy >= H) continue;
        const ox = x - boxW / 2, oy = y - boxH / 2;
        let sx = ((pa * ox + pb * oy) >> 8) + w / 2, sy = ((pc * ox + pd * oy) >> 8) + h / 2;
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
        if (!affine && b & 0x1000) sx = w - 1 - sx;
        if (!affine && b & 0x2000) sy = h - 1 - sy;
        const tile = ((c & 0x3ff) + (sy >> 3) * (w >> 3) + (sx >> 3)) & 0x3ff;
        const pair = u8[vram + 0x10000 + tile * 32 + (sy & 7) * 4 + ((sx & 7) >> 1)] ?? 0, v = sx & 1 ? pair >> 4 : pair & 15;
        if (!v || !((allowed[dy * W + dx] ?? 0) & 0x10)) continue;
        const shown = paints[256 + ((c >> 12) << 4) + v] ?? 0, colour = skin ? this.panels.health(skin, v, shown, dx, dy, x0, y0) : shown;
        if (colour) this.put(skin && this.hud ? this.hud : px, dy * W + dx, colour, alpha);
        lowest = dy;
        from = Math.min(from, dx);
        to = Math.max(to, dx);
      }
      // Fighters are the big sprites behind the health boxes. Ours is cut off by the text box, so only theirs shows its feet.
      if (fighter && lowest > 40 && lowest < 100 && to - from > 14) {
        g.fillStyle = 'rgba(11, 18, 48, 0.34)';
        g.beginPath();
        g.ellipse(((from + to) / 2 + 3) * SCALE, (lowest - 1) * SCALE, (to - from) * 0.46 * SCALE, 5 * SCALE, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  /** Draws Black's artwork where the game has put one of its own fighters. Returns false to keep the original. */
  private swap(g: CanvasRenderingContext2D, m: Pick<BattleMemory, 'u8' | 'u16' | 'wram' | 'rom' | 'vram'>, colours: Uint32Array, at: Place, tint: readonly number[], now: number): boolean {
    const { u8, u16, wram, rom, vram } = m, row = 256 + at.bank * 16, full = Array.from({ length: 16 }, (_, i) => u16[((wram + UNFADED_COLOURS) >> 1) + row + i] ?? 0);
    const colour = (i: number) => (u8[rom + battleColour(this.look.slot, i)] ?? 0) | ((u8[rom + battleColour(this.look.slot, i) + 1] ?? 0) << 8);
    let left = 64, right = 0, bottom = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const pair = u8[vram + 0x10000 + ((at.tile + (y >> 3) * 8 + (x >> 3)) & 0x3ff) * 32 + (y & 7) * 4 + ((x & 7) >> 1)] ?? 0;
      if (!(x & 1 ? pair >> 4 : pair & 15)) continue;
      left = Math.min(left, x); right = Math.max(right, x + 1); bottom = y + 1;
    }
    if (!bottom) return false;
    const det = at.pa * at.pd - at.pb * at.pc;
    if (!det) return true;
    const back = !at.caught && !this.changing.length && (at.bank === 0 || at.bank === 2), middle = (left + right) / 2 - 32;
    g.save();
    g.globalAlpha = at.alpha;
    g.imageSmoothingEnabled = false;
    // The rival wears the same colours, but always stands on the other side.
    if (!at.caught && at.bank % 2 === 0 && this.look.art === 'black' && full.every((c, i) => !i || c === colour(i))) {
      const slid = this.slid(m, at), pose = this.black.thrower(this.look.slot, THROW_STEPS.filter((step) => slid >= step).length);
      if (pose) {
        this.show(pose);
        g.drawImage(this.figure, 0, 0, THROW.wide, THROW.tall, (at.x - THROW.middle) * SCALE, (TEXT_TOP - THROW.tall) * SCALE, THROW.wide * SCALE, THROW.tall * SCALE);
        g.restore();
        return true;
      }
    }
    const found = this.identify(m, full, at);
    const figure = found && this.black.mon(found.dex, back, found.shiny);
    if (!figure) { g.restore(); return false; }
    const key = `${found.dex}${found.shiny}`, stand = this.stands[at.bank];
    if (stand?.key !== key || bottom > stand.bottom) this.stands[at.bank] = { key, bottom };
    const feet = (this.stands[at.bank]?.bottom ?? bottom) - 32, wide = figure.right - figure.left, tall = figure.bottom - figure.top;
    const down = back || at.caught ? 0 : PLANTED.get(found.dex) ?? 0;
    if (down) this.planted.push(at.x);
    const near = back && this.apart, size = Math.min(1, 74 / tall) * (near ? NEARER : 1), lift = near ? -7 : back ? 3 : -down;
    const f = at.caught || this.changing.length ? undefined : this.fighters[at.bank], weak = f && f.max && f.hp / f.max <= LOW_HEALTH, pace = f?.asleep ? 1100 : weak ? 260 : 520;
    const breath = f?.hp === 0 ? 0 : Math.sin(now / pace + at.bank * 1.9), sway = f?.asleep || f?.hp === 0 ? 0 : Math.sin(now / (pace * 2.3) + at.bank) * 0.02;
    const lit = this.effects(full, colours.subarray(row, row + 16), figure, tint);
    this.show(lit);
    g.translate(at.x * SCALE, at.y * SCALE);
    g.transform((at.pd * 256) / det, (-at.pc * 256) / det, (-at.pb * 256) / det, (at.pa * 256) / det, 0, 0);
    g.scale(at.flip ? -SCALE : SCALE, SCALE);
    if (bottom - 32 >= feet - 2 && f?.hp !== 0 && (back || !this.hovering.some((x) => Math.abs(x - at.x) < 24))) {
      g.fillStyle = 'rgba(11, 18, 48, 0.34)';
      g.beginPath();
      g.ellipse(middle + 3, feet - 1 - lift, wide * size * 0.5, 4 + wide * 0.03, 0, 0, Math.PI * 2);
      g.fill();
    }
    // A fainting fighter is wiped away from the feet up, so hide whatever the game has already removed.
    if (bottom - 32 < feet - 2) { g.beginPath(); g.rect(-96, -160, 192, 160 + feet - lift - (feet - bottom + 32) * (near ? NEARER : 1)); g.clip(); }
    g.translate(middle, feet - lift);
    g.transform(1, 0, sway, 1 + breath * 0.022, 0, 0);
    g.scale(size, size);
    g.drawImage(this.figure, -(figure.left + figure.right) / 2, -figure.bottom);
    g.restore();
    return true;
  }

  /** How far the game has slid a fighter to the left of its place. The hero throws while sliding away. */
  private slid({ u16, wram }: Pick<BattleMemory, 'u16' | 'wram'>, at: Place): number {
    for (let n = 0; n < SPRITE_COUNT; n++) {
      const s = (wram + SPRITES + n * SPRITE_SIZE) >> 1, look = u16[s + 2] ?? 0;
      if ((look & 0x3ff) === at.tile && look >> 12 === at.bank && (u16[s + 0x3e / 2] ?? 0) & 1) return -(((u16[s + 0x24 / 2] ?? 0) << 16) >> 16);
    }
    return 0;
  }

  private show(image: ImageData): void {
    const f = this.figure.getContext('2d');
    f?.clearRect(0, 0, THROW.wide, 96);
    f?.putImageData(image, 0, 0);
  }

  /** Works out which Pokemon a picture shows by checking its colours against the cartridge. A doll or a disguise matches nothing. */
  private identify({ u8, u16, wram, rom }: Pick<BattleMemory, 'u8' | 'u16' | 'wram' | 'rom'>, full: number[], at: Place): { dex: number; shiny: boolean } | null {
    // The game shows a newly caught Pokemon in front of everything else while it asks for a name. It is whoever stood on the far side.
    const candidates = (at.caught ? FAR_SIDE : [at.bank]).map((n) => u16[(wram + FIGHTERS + n * FIGHTER_SIZE) >> 1] ?? 0);
    for (let n = 0; n < SPRITE_COUNT && !at.caught; n++) {
      const s = (wram + SPRITES + n * SPRITE_SIZE) >> 1;
      if (((u16[s + 2] ?? 0) & 0x3ff) === at.tile && (u16[s + 2] ?? 0) >> 12 === at.bank) candidates.unshift(u16[s + 0x32 / 2] ?? 0);
    }
    for (const species of [...this.changing, ...candidates]) {
      if (species < 1 || species > LAST_SPECIES) continue;
      for (const shiny of [false, true]) {
        const paint = this.paint(u8, rom, species, shiny);
        if (full.every((c, i) => !i || c === paint[i])) return { dex: u16[(rom + NATIONAL_NUMBER + (species - 1) * 2) >> 1] ?? 0, shiny };
      }
    }
    return null;
  }

  private paint(u8: Uint8Array, rom: number, species: number, shiny: boolean): Uint16Array {
    const key = species * 2 + (shiny ? 1 : 0), known = this.paints.get(key);
    if (known) return known;
    const entry = rom + (shiny ? SHINY_COLOURS : MON_COLOURS) + species * 8;
    const from = rom + ((u8[entry] ?? 0) | ((u8[entry + 1] ?? 0) << 8) | ((u8[entry + 2] ?? 0) << 16));
    const paint = new Uint16Array(unpack(u8, from, 32).slice(0, 32).buffer);
    this.paints.set(key, paint);
    return paint;
  }

  /** Copies the game's flashes and fades: how far its palette has moved from normal, and towards which colour. */
  private effects(full: number[], shown: Uint32Array, figure: Figure, tint: readonly number[]): ImageData {
    const image = new ImageData(96, 96), px = new Uint32Array(image.data.buffer), table = new Uint32Array(16), channel = (c: number, k: number) => ((c >> (k * 5)) & 31) * 8.226;
    const mixes = [0, 1, 2].map((k) => {
      let low = 1, high = 1;
      for (let i = 1; i < 16; i++) { if (channel(full[i] ?? 0, k) < channel(full[low] ?? 0, k)) low = i; if (channel(full[i] ?? 0, k) > channel(full[high] ?? 0, k)) high = i; }
      const now = (i: number) => ((shown[i] ?? 0) >> (k * 8)) & 255, a = channel(full[low] ?? 0, k), b = channel(full[high] ?? 0, k);
      const scale = b - a > 24 ? Math.max(0, Math.min(1, (now(high) - now(low)) / (b - a))) : 1;
      return { scale, add: now(low) - a * scale };
    });
    for (let i = 1; i < 16; i++) table[i] = mixes.reduce((c, { scale, add }, k) => {
      const night = 1 + ((tint[k] ?? 255) / 255 - 1) * FIGHTER_TINT;
      return (c | (Math.max(0, Math.min(255, Math.round(((figure.colours[i * 4 + k] ?? 0) * scale + add) * night))) << (k * 8))) >>> 0;
    }, 0xff000000);
    figure.px.forEach((v, i) => { if (v) px[i] = table[v] ?? 0; });
    return image;
  }

  /** Compares health with the last frame to spot hits. */
  private watch({ u16, wram }: BattleMemory, now: number): void {
    const at = (((u16[((wram + SCRIPT) >> 1) + 1] ?? 0) << 16) | (u16[(wram + SCRIPT) >> 1] ?? 0)) >>> 0, gotcha = !this.changing.length && at >= GOTCHA[0] && at < GOTCHA[1];
    if (gotcha && !this.gotcha) { this.caughtAt = now; this.glory.begin('caught', now); }
    this.gotcha = gotcha;
    const next = [0, 1, 2, 3].map((i) => {
      const at = (wram + FIGHTERS + i * FIGHTER_SIZE) >> 1;
      return { asleep: ((u16[at + STATUS / 2] ?? 0) & 7) > 0, species: u16[at] ?? 0, hp: u16[at + HP / 2] ?? 0, max: u16[at + MAX_HP / 2] ?? 0 };
    });
    next.forEach((f, i) => {
      const old = this.fighters[i];
      if (!old || !f.species || old.species !== f.species || old.max !== f.max || f.hp >= old.hp) return;
      this.hitAt = now;
      this.hitPower = 0.45 + Math.min(1, ((old.hp - f.hp) / f.max) * 1.6);
      this.struck = i;
      buzz(this.hitPower > 0.9 || !f.hp ? 'heavy' : 'medium');
    });
    this.fighters = next;
  }

  private drawDanger(g: CanvasRenderingContext2D, now: number): void {
    const ours = this.fighters[0];
    if (!ours?.max || !ours.hp || ours.hp / ours.max > LOW_HEALTH) return;
    const glow = g.createRadialGradient(480, 260, 260, 480, 260, 620 + room.left);
    glow.addColorStop(0, 'rgba(210, 20, 40, 0)');
    glow.addColorStop(1, `rgba(210, 20, 40, ${0.28 + Math.sin(now / 260) * 0.12})`);
    g.fillStyle = glow;
    g.fillRect(-room.left, 0, W * SCALE + room.left + room.right, 112 * SCALE);
  }
}
