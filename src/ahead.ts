/** Works out what the next area looks like from the cartridge alone, the way the game itself will lay it out, so it can be built before the hero walks in. */
import type { MapView, Memory } from './world';

const HEADER = 0x37318, HEADER_SIZE = 0x1c, GROUPS = 0x486578, ROM_SIZE = 0x1000000, WORK = 0x40000, GRID = 0x10000, EDGE = 7, UNDEFINED = 0x3ff, NEAR = 22;
/** Towns, cities, routes and sea routes. */
const OPEN_AIR = new Set([1, 2, 3, 6]), TYPE = 0x17, GROUP_COUNT = 34;
const SOUTH = 1, NORTH = 2, WEST = 3, EAST = 4;
interface Link { way: number; shift: number; header: number }
/** A joined area: which one, where its corner lies, and the squares it owns. */
export interface Join { place: number; x: number; z: number; right: number; bottom: number }
export interface Next { memory: Memory; map: MapView; place: number }

export class Ahead {
  private copy: { u8: Uint8Array; u16: Uint16Array; u32: Uint32Array } | null = null;

  /** The areas joined to the one whose header is here. */
  private links({ u8, u32, rom }: Memory, header: number): Link[] {
    const host = (p: number) => p - 0x08000000 + rom, from = u32[(header + 12) >> 2] ?? 0;
    if (from < 0x08000000 || from >= 0x09000000) return [];
    const count = Math.min(8, u32[host(from) >> 2] ?? 0), list = host(u32[(host(from) >> 2) + 1] ?? 0);
    return Array.from({ length: count }, (_, n) => {
      const at = list + n * 12, group = u32[(rom + GROUPS + (u8[at + 8] ?? 0) * 4) >> 2] ?? 0;
      return { way: u8[at] ?? 0, shift: (u32[(at + 4) >> 2] ?? 0) | 0, header: host(u32[(host(group) >> 2) + (u8[at + 9] ?? 0)] ?? 0) };
    }).filter((l) => l.way >= SOUTH && l.way <= EAST);
  }

  size({ u32, rom }: Memory, header: number): { at: number; place: number; wide: number; tall: number; blocks: number } {
    const place = u32[header >> 2] ?? 0, at = place - 0x08000000 + rom;
    return { at, place, wide: u32[at >> 2] ?? 0, tall: u32[(at >> 2) + 1] ?? 0, blocks: (u32[(at >> 2) + 3] ?? 0) - 0x08000000 + rom };
  }

  /** How far the old area's squares are from the new one's, when the two are joined. */
  shift(memory: Memory, old: number): { x: number; z: number } | null {
    const here = memory.wram + HEADER, own = this.size(memory, here);
    if (own.place === old) return { x: 0, z: 0 };
    for (const { way, shift, header } of this.links(memory, here)) {
      const other = this.size(memory, header);
      if (other.place !== old) continue;
      return way === NORTH ? { x: -shift, z: other.tall } : way === SOUTH ? { x: -shift, z: -own.tall } : way === WEST ? { x: other.wide, z: -shift } : { x: -own.wide, z: -shift };
    }
    return null;
  }

  /** Every area joined to this one, in this one's squares counted from the first of its own. */
  joins(memory: Memory): Join[] {
    const here = memory.wram + HEADER, own = this.size(memory, here);
    return this.links(memory, here).map(({ way, shift, header }) => {
      const { place, wide, tall } = this.size(memory, header), x = way === WEST ? -wide : way === EAST ? own.wide : shift, z = way === NORTH ? -tall : way === SOUTH ? own.tall : shift;
      return { place, x, z, right: x + wide, bottom: z + tall };
    });
  }

  /** The joined areas the hero could soon walk into, the closest first. */
  nearest(memory: Memory, { heroX: x, heroY: y }: MapView): number[] {
    const here = memory.wram + HEADER, own = this.size(memory, here);
    return this.links(memory, here).map(({ way, shift, header }) => {
      const other = this.size(memory, header), beside = way <= NORTH ? x - shift : y - shift, long = way <= NORTH ? other.wide : other.tall;
      const far = (way === NORTH ? y : way === SOUTH ? own.tall - y : way === WEST ? x : own.wide - x) + Math.max(0, -beside, beside - long);
      return { far, header };
    }).filter(({ far }) => far < NEAR).sort((a, b) => a.far - b.far).map(({ header }) => header);
  }

  /** Where the cartridge keeps an area, by the two numbers the game knows it by. */
  header({ u8, u32, rom }: Memory, group: number, number: number): number | null {
    const host = (p: number) => p - 0x08000000 + rom, real = (p: number) => p >= 0x08000000 && p < 0x09000000, list = group < GROUP_COUNT ? u32[(rom + GROUPS + group * 4) >> 2] ?? 0 : 0;
    const at = real(list) ? u32[(host(list) >> 2) + number] ?? 0 : 0;
    return real(at) && OPEN_AIR.has(u8[host(at) + TYPE] ?? 0) ? host(at) : null;
  }

  /** The outdoor area behind the nearest door of a room or cave, or null when no door leads out. */
  outside(memory: Memory, { heroX: x, heroY: y }: MapView): number | null {
    const { u8, u16, u32, wram, rom } = memory, events = u32[(wram + HEADER + 4) >> 2] ?? 0;
    if (events < 0x08000000 || events >= 0x09000000) return null;
    const from = events - 0x08000000 + rom, doors = (u32[(from + 8) >> 2] ?? 0) - 0x08000000 + rom;
    let best: number | null = null, away = Infinity;
    for (let n = 0; n < (u8[from + 1] ?? 0); n++) {
      const door = doors + n * 8, far = Math.abs((u16[door >> 1] ?? 0) - x) + Math.abs((u16[(door >> 1) + 1] ?? 0) - y), to = far < away ? this.header(memory, u8[door + 7] ?? 255, u8[door + 6] ?? 255) : null;
      if (to !== null) { best = to; away = far; }
    }
    return best;
  }

  /** Lays the area out in a copy of the game's memory: its own squares, and a border from each neighbour. */
  layout(memory: Memory, header: number): Next {
    this.copy ??= (() => { const b = new ArrayBuffer(ROM_SIZE + WORK), u8 = new Uint8Array(b); u8.set(memory.u8.subarray(memory.rom, memory.rom + ROM_SIZE)); return { u8, u16: new Uint16Array(b), u32: new Uint32Array(b) }; })();
    const { u8, u16, u32 } = this.copy, wram = ROM_SIZE, own: Memory = { u8, u16, u32, wram, rom: 0, vram: 0 }, here = header - memory.rom;
    u8.copyWithin(wram + HEADER, here, here + HEADER_SIZE);
    const { place, wide, tall, blocks } = this.size(own, here), width = wide + EDGE * 2 + 1, height = tall + EDGE * 2, grid = (wram + GRID) >> 1;
    u16.fill(UNDEFINED, grid, grid + width * height);
    for (let r = 0; r < tall; r++) for (let c = 0; c < wide; c++) u16[grid + (r + EDGE) * width + c + EDGE] = u16[(blocks >> 1) + r * wide + c] ?? 0;
    for (const { way, shift, header: next } of this.links(own, here)) {
      const other = this.size(own, next), dx = way === WEST ? EDGE - other.wide : way === EAST ? EDGE + wide : EDGE + shift, dy = way === NORTH ? EDGE - other.tall : way === SOUTH ? EDGE + tall : EDGE + shift;
      const [x0, x1] = way === WEST ? [0, EDGE] : way === EAST ? [EDGE + wide, width] : [0, width], [y0, y1] = way === NORTH ? [0, EDGE] : way === SOUTH ? [EDGE + tall, height] : [0, height];
      for (let y = Math.max(y0, dy); y < Math.min(y1, dy + other.tall); y++) for (let x = Math.max(x0, dx); x < Math.min(x1, dx + other.wide); x++) u16[grid + y * width + x] = u16[(other.blocks >> 1) + (y - dy) * other.wide + x - dx] ?? 0;
    }
    return { memory: own, place, map: { data: GRID, width, height, heroX: 0, heroY: 0, left: 0, top: 0 } };
  }
}
