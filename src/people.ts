import type { MapView } from './world';

/** People the original screen was too small to show: the game hides them or has not put them on the map yet, but our camera sees them. */
export interface Live { u8: Uint8Array; u16: Uint16Array; u32: Uint32Array; wram: number; rom: number; iwram: number; io: number }
/** `sprite` is set for someone the game already holds in video memory; `image` for someone drawn from the cartridge. */
export interface Stray { x: number; y: number; w: number; h: number; sprite?: { a: number; b: number; c: number }; image?: ImageData }

const HEADER = 0x37318, SAVE = 0x5d8c, OBJECTS = 0x37350, OBJECT_SIZE = 0x24, OBJECT_COUNT = 16, SPRITES = 0x20630, SPRITE_SIZE = 0x44, SCROLLED = 0x21bbc;
const TEMPLATES = 0xc70, TEMPLATE_SIZE = 24, MOST_TEMPLATES = 64, FLAGS = 0x1270, REAL_FLAGS = 0x960, SCRATCH_FLAGS = 0x20, VARS = 0x139c, FIRST_DISGUISE = 0x10, DISGUISED = 240;
const MAPS = 0x486578, GRAPHICS = 0x505620, KINDS = 239, PALETTES = 0x50bbc8, FACING = 0x5055cd, MOVES = 81;
const HIDING = new Set([12, 57, 58, 63, 76]); // berry plants, disguises, buried and unseen
/** People change over from the game's drawing to ours a little early, so nobody blinks while the two are a frame apart. */
const OVERLAP = 3;
const PLACED = 7;
const SCREEN_W = 240, SCREEN_H = 160, ACROSS = 10, UP = 11, DOWN = 6, INVISIBLE = 0x2000, PLAYER = 0x10000;
const SIZES = new Set([16, 32, 64]);
const signed = (v: number) => (v << 16) >> 16;

/** Boy and girl, on foot and on the bike. */
const HEROES = { boy: [0, 1], girl: [89, 90] } as const, FACINGS = { down: 1, up: 2, left: 3, right: 4 } as const, RUNNING = 9;

export class People {
  private readonly pictures = new Map<string, ImageData | null>();
  private m!: Live;

  /** Forgets every picture, for when a different game is loaded. */
  forget(): void { this.pictures.clear(); }

  beyond(memory: Live, map: MapView, size: (a: number, b: number) => readonly [number, number] | undefined): Stray[] {
    this.m = memory;
    const { u8, u16, u32, wram, iwram, io } = memory, found: Stray[] = [], here = new Set<string>(), save = (u32[(iwram + SAVE) >> 2] ?? 0) - 0x02000000 + wram;
    if (save < wram || save > wram + 0x3c000) return found;
    // The game works out where people go one frame before it scrolls the ground. In step, the two cancel out; what is left over is the head start.
    const inStep = (moved: number, shown: number) => moved - ((((moved + shown) % 16) + 24) % 16 - 8);
    const dx = inStep(signed(u16[(wram + SCROLLED) >> 1] ?? 0), u16[(io >> 1) + 10] ?? 0), dy = inStep(signed(u16[(wram + SCROLLED + 2) >> 1] ?? 0), u16[(io >> 1) + 11] ?? 0);
    for (let n = 0; n < OBJECT_COUNT; n++) {
      const at = wram + OBJECTS + n * OBJECT_SIZE, flags = u32[at >> 2] ?? 0;
      if (!(flags & 1) || flags & PLAYER) continue;
      here.add(`${u8[at + 10]}.${u8[at + 9]}.${u8[at + 8]}`);
      if (flags & INVISIBLE) continue;
      const s = wram + SPRITES + (u8[at + 4] ?? 0) * SPRITE_SIZE, part = (o: number) => u16[(s + o) >> 1] ?? 0, a = part(0), b = part(2), shape = size(a, b);
      const info = this.host(u32[(memory.rom + GRAPHICS + this.kind(u8[at + 5] ?? 0, save) * 4) >> 2] ?? 0);
      // Trucks and ferries are assembled from several pieces, and this would show only the first.
      if (!shape || !info || u16[(info + 8) >> 1] !== shape[0] || u16[(info + 10) >> 1] !== shape[1]) continue;
      const x = signed(part(0x20)) + signed(part(0x24)) + (((u8[s + 0x28] ?? 0) << 24) >> 24) + dx, y = signed(part(0x22)) + signed(part(0x26)) + (((u8[s + 0x29] ?? 0) << 24) >> 24) + dy, [w, h] = shape;
      if (x > OVERLAP - w && x < SCREEN_W - OVERLAP && y > OVERLAP - h && y < SCREEN_H - OVERLAP) continue;
      if (this.near(map, (x + w / 2 - map.left - 8) / 16, (y + h - map.top - 16) / 16)) found.push({ x, y, w, h, sprite: { a, b, c: part(4) } });
    }
    const group = u8[save + 4] ?? 0, number = u8[save + 5] ?? 0, header = wram + HEADER;
    this.place(found, here, map, save, header, group, number, 0, 0, save + TEMPLATES);
    for (const { group: g, number: i, other, ox, oy } of this.touching(map)) this.place(found, here, map, save, other, g, i, ox, oy, null);
    return found;
  }

  /** How far a map's corner is from this map's, in squares, when the two are the same or touch. */
  where(memory: Live, map: MapView, group: number, number: number): [number, number] | null {
    this.m = memory;
    const { u8, u32, wram, iwram } = memory, save = (u32[(iwram + SAVE) >> 2] ?? 0) - 0x02000000 + wram;
    if (save < wram || save > wram + 0x3c000) return null;
    if (u8[save + 4] === group && u8[save + 5] === number) return [0, 0];
    const next = this.touching(map).find((t) => t.group === group && t.number === number);
    return next ? [next.ox, next.oy] : null;
  }

  /** Emerald's own hero in any pose. */
  hero(memory: Live, slot: 'boy' | 'girl', gait: string, way: keyof typeof FACINGS, step: number): ImageData | null {
    this.m = memory;
    const facing = FACINGS[way], still = facing === 2 ? 1 : facing > 2 ? 2 : 0, run = gait === 'run' ? RUNNING : 0;
    return this.picture(HEROES[slot][gait === 'bike' ? 1 : 0], facing, run + (step ? 3 + still * 2 + step - 1 : still));
  }

  private touching(map: MapView): { group: number; number: number; other: number; ox: number; oy: number }[] {
    const { u8, u32, wram, rom } = this.m, header = wram + HEADER, joins = this.host(u32[(header + 12) >> 2] ?? 0), count = joins ? Math.min(8, u32[joins >> 2] ?? 0) : 0;
    const list = count ? this.host(u32[(joins + 4) >> 2] ?? 0) : 0, across = map.width - 15, down = map.height - 14, found = [];
    for (let n = 0; list && n < count; n++) {
      const at = list + n * 12, way = u8[at] ?? 0, slide = (u32[(at + 4) >> 2] ?? 0) | 0, group = u8[at + 8] ?? 0, number = u8[at + 9] ?? 0;
      if (way < 1 || way > 4) continue;
      const maps = this.host(u32[(rom + MAPS + group * 4) >> 2] ?? 0), other = maps && this.host(u32[(maps + number * 4) >> 2] ?? 0), layout = other && this.host(u32[other >> 2] ?? 0);
      if (!layout) continue;
      const wide = u32[layout >> 2] ?? 0, tall = u32[(layout + 4) >> 2] ?? 0;
      const [ox, oy] = way === 1 ? [slide, down] : way === 2 ? [slide, -tall] : way === 3 ? [-wide, slide] : [across, slide];
      found.push({ group, number, other, ox, oy });
    }
    return found;
  }

  /** The last few kinds are stand-ins whose real look the story decides. */
  private kind(named: number, save: number): number { return named >= DISGUISED ? this.m.u16[(save + VARS + (FIRST_DISGUISE + named - DISGUISED) * 2) >> 1] ?? 0 : named; }

  private host(p: number): number { return p >= 0x08000000 && p < 0x09000000 && !(p & 3) ? p - 0x08000000 + this.m.rom : 0; }

  private near(map: MapView, across: number, down: number): boolean { return Math.abs(across) <= ACROSS && down >= -UP && down <= DOWN && map.width > 0; }

  /** Everyone a map lists who should be standing there now. The current map's list is the copy in the save, which the story changes. */
  private place(found: Stray[], here: Set<string>, map: MapView, save: number, header: number, group: number, number: number, ox: number, oy: number, listed: number | null): void {
    const { u8, u16, u32 } = this.m, events = this.host(u32[(header + 4) >> 2] ?? 0), list = listed ?? (events && this.host(u32[(events + 4) >> 2] ?? 0));
    if (!events || !list) return;
    for (let n = 0; n < Math.min(MOST_TEMPLATES, u8[events] ?? 0); n++) {
      const at = list + n * TEMPLATE_SIZE, across = signed(u16[(at + 4) >> 1] ?? 0) + ox - map.heroX, down = signed(u16[(at + 6) >> 1] ?? 0) + oy - map.heroY;
      if (!this.near(map, across, down) || here.has(`${group}.${number}.${u8[at]}`)) continue;
      // The game has already placed everyone this close to its own screen. Someone missing here was sent away by the story.
      if (listed !== null && Math.abs(across) <= PLACED && down >= -PLACED + 2 && down <= PLACED) continue;
      const flag = u16[(at + 20) >> 1] ?? 0, move = u8[at + 9] ?? 0;
      // The first flags are scratch space for the map you are on, so they say nothing about its neighbours.
      if (HIDING.has(move) || (flag >= (listed === null ? SCRATCH_FLAGS : 1) && flag < REAL_FLAGS && ((u8[save + FLAGS + (flag >> 3)] ?? 0) >> (flag & 7)) & 1)) continue;
      const image = this.picture(this.kind(u8[at + 1] ?? 0, save), move < MOVES ? u8[this.m.rom + FACING + move] ?? 1 : 1);
      if (!image) continue;
      const { width: w, height: h } = image, x = map.left + across * 16 + 8 - w / 2, y = map.top + down * 16 + 16 - h;
      found.push({ x, y, w, h, image });
    }
  }

  private picture(kind: number, facing: number, pose?: number): ImageData | null {
    const key = `${kind}:${facing}:${pose ?? ''}`, known = this.pictures.get(key);
    if (known !== undefined) return known;
    const { u8, u16, u32, rom } = this.m, info = kind < KINDS ? this.host(u32[(rom + GRAPHICS + kind * 4) >> 2] ?? 0) : 0;
    let image: ImageData | null = null;
    const w = info ? u16[(info + 8) >> 1] ?? 0 : 0, h = info ? u16[(info + 10) >> 1] ?? 0 : 0, still = ((u8[info + 12] ?? 0) & 0x40) !== 0;
    const frames = info ? this.host(u32[(info + 28) >> 2] ?? 0) : 0, frame = pose ?? (still ? 0 : facing === 2 ? 1 : facing > 2 ? 2 : 0), art = frames ? this.host(u32[(frames + frame * 8) >> 2] ?? 0) : 0;
    if (art && SIZES.has(w) && SIZES.has(h)) {
      const tag = u16[(info + 2) >> 1] ?? 0;
      let paint = 0;
      for (let k = rom + PALETTES; u32[k >> 2]; k += 8) if (u16[(k + 4) >> 1] === tag) { paint = this.host(u32[k >> 2] ?? 0); break; }
      if (paint) {
        image = new ImageData(w, h);
        const px = new Uint32Array(image.data.buffer), flip = !still && facing === 4;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const sx = flip ? w - 1 - x : x, pair = u8[art + ((y >> 3) * (w >> 3) + (sx >> 3)) * 32 + (y & 7) * 4 + ((sx & 7) >> 1)] ?? 0, v = sx & 1 ? pair >> 4 : pair & 15, c = v ? u16[(paint >> 1) + v] ?? 0 : 0;
          if (v) px[y * w + x] = (0xff000000 | (((c >> 10) & 31) << 19) | (((c >> 5) & 31) << 11) | ((c & 31) << 3)) >>> 0;
        }
      }
    }
    this.pictures.set(key, image);
    return image;
  }
}
