/** Builds a 3D scene from the running game's own map: ground, standing trees and signs, and solid buildings. */
import type { Water } from './surf';
import { Arena, type Place, type Terrain } from './arena';
import type { Air, Light } from './sky';

export interface Memory { u8: Uint8Array; u16: Uint16Array; u32: Uint32Array; wram: number; rom: number; vram: number; stored?: Stored }
/** Map artwork read from the cartridge, for when the game has replaced it in video memory. */
interface Stored { place: number; tiles: Uint8Array; colours: Uint32Array }
export interface MapView { data: number; width: number; height: number; heroX: number; heroY: number; left: number; top: number }
export interface Actor { image: ImageData; x: number; y: number; w: number; h: number; shadow: boolean; size?: number }

// Buildings peek in from below before their doors do, so read far enough down to know where each one ends.
const LEFT = 13, RIGHT = 14, UP = 15, DOWN = 14;
const COLS = LEFT + RIGHT, ROWS = UP + DOWN, TW = COLS * 16, TH = ROWS * 16;
const UNDEFINED = 0x3ff, MAP_HEADER = 0x37318, UNFADED_COLOURS = 0x37714, SETTLE_MS = 1500, BORDER = 7, DOORS = new Set([0x60, 0x69]);
const NEARBY = 26;
const TALL_GRASS = new Set([0x02, 0x03, 0x24]), WATER = new Set([0x10, 0x11, 0x12, 0x13, 0x14, 0x15]);
const WALL = 2, WALL_H = WALL * 16, TALLEST_BUILDING = 8;
const DISTANCE = 420, SCALE = 4.4;
// Looking down shortens upright things; this gives them back most of their drawn height.
const STAND = 1.5;

type Kind = 0 | 1 | 2 | 3 | 4 | 5 | 6; // flat, foliage, small object, building, room wall, furniture, empty space outside a room
const BUILDING = 3, ROOM_WALL = 4, FURNITURE = 5, VOID = 6, TALLEST_WALL = 3, TOP = 1, SIDE = 2, EVERYWHERE = 24, RARE = 4, HOT_SPRING = 0x28;
const ROOM_LIGHT = { sx: 2, sy: 3, shadow: 0.24 };
interface Plan { key: string; settled: boolean; kind: Uint8Array; floor: number; wall: number; lifted: Uint8Array; afloat: Uint8Array; sea: number; lawn: number; front: Int16Array; leafy: (id: number) => boolean }
interface Item { foot: number; draw: (g: CanvasRenderingContext2D) => void; shade?: (g: CanvasRenderingContext2D) => void }

interface Artwork { ground: HTMLCanvasElement; solid: HTMLCanvasElement; props: HTMLCanvasElement; dark: HTMLCanvasElement }
interface Scene { room: boolean; art: Artwork; items: Item[]; originX: number; originY: number }
interface Lens { sin: number; cos: number; stand: number; scale: number; x: number; y: number; panX: number }

const lens = (degrees: number, stand: number, scale: number, y: number): Lens => ({ sin: Math.sin((degrees * Math.PI) / 180), cos: Math.cos((degrees * Math.PI) / 180), stand, scale, x: 480, y, panX: 0 });
const WALKING = lens(54, STAND, SCALE, 350);
const PRIMARY_COLOURS = 6 * 16, MAP_COLOURS = 13 * 16;
/** The console's own compression: a run of literal bytes and copies of earlier ones. */
export function unpack(from: Uint8Array, at: number, limit: number): Uint8Array {
  const size = Math.min(limit, (from[at + 1] ?? 0) | ((from[at + 2] ?? 0) << 8) | ((from[at + 3] ?? 0) << 16)), out = new Uint8Array(size);
  let read = at + 4, write = 0;
  while (write < size && read < from.length) {
    const flags = from[read++] ?? 0;
    for (let bit = 7; bit >= 0 && write < size; bit--) {
      if (!((flags >> bit) & 1)) { out[write++] = from[read++] ?? 0; continue; }
      const pair = ((from[read] ?? 0) << 8) | (from[read + 1] ?? 0);
      read += 2;
      for (let n = (pair >> 12) + 3; n > 0 && write < size; n--, write++) out[write] = out[write - (pair & 0xfff) - 1] ?? 0;
    }
  }
  return out;
}
const canvas = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height });
const artwork = (): Artwork => ({ ground: canvas(TW, TH), solid: canvas(TW, TH), props: canvas(TW, TH), dark: canvas(TW, TH) });

export class World {
  private art = artwork();
  private stored: Stored | null = null;
  private readonly arena = new Arena();
  private place: Place | null = null;
  private lens: Lens = WALKING;
  private readonly sprite = canvas(64, 64);
  private readonly shadows = canvas(960, 640);
  private plan: Plan | null = null;
  private arrived = { key: '', at: 0 };
  private m!: Memory;
  private colours: Uint32Array = new Uint32Array(512);

  /** Map pixels, measured from the hero's feet, to picture pixels. */
  private at(x: number, y: number, z: number): [number, number, number] {
    const { sin, cos, stand, scale, panX, x: cx, y: cy } = this.lens, s = (scale * DISTANCE) / Math.max(40, DISTANCE - y * cos - z * sin);
    return [cx + (x - panX) * s, cy + (y * sin - z * cos * stand) * s, s];
  }

  private tileset(id: number): { set: number; index: number } {
    const { u32, wram, rom } = this.m, host = (p: number) => p - 0x08000000 + rom;
    const layout = host(u32[(wram + MAP_HEADER) >> 2] ?? 0);
    return { set: host(u32[(layout + (id < 512 ? 16 : 20)) >> 2] ?? 0), index: id < 512 ? id : id - 512 };
  }

  private behaviour(id: number): number {
    const { set, index } = this.tileset(id);
    return (this.m.u16[((this.m.u32[(set + 16) >> 2] ?? 0) - 0x08000000 + this.m.rom + index * 2) >> 1] ?? 0) & 0xff;
  }

  /** True when the square's upper half is drawn in front of people, such as a roof edge they can walk behind. */
  private overhead(id: number): boolean {
    const { set, index } = this.tileset(id);
    return (this.m.u16[((this.m.u32[(set + 16) >> 2] ?? 0) - 0x08000000 + this.m.rom + index * 2) >> 1] ?? 0) >> 12 === 0;
  }

  /** Draws one 16 by 16 map square; layer 0 is the ground half, layer 1 the half drawn above it. */
  private square(id: number, layer: 0 | 1, out: Uint32Array, ox: number, oy: number): number {
    const { u8, u16, u32, rom, vram, stored } = this.m, { set, index } = this.tileset(id), art = stored?.tiles ?? u8, first = stored ? 0 : vram;
    const table = (u32[(set + 12) >> 2] ?? 0) - 0x08000000 + rom + index * 16 + layer * 8;
    let drawn = 0;
    for (let q = 0; q < 4; q++) {
      const entry = u16[(table + q * 2) >> 1] ?? 0, tile = first + (entry & 0x3ff) * 32, bank = (entry >> 12) << 4;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const tx = entry & 0x400 ? 7 - x : x, ty = entry & 0x800 ? 7 - y : y, pair = art[tile + ty * 4 + (tx >> 1)] ?? 0, c = tx & 1 ? pair >> 4 : pair & 15;
        if (!c) continue;
        out[(oy + (q >> 1) * 8 + y) * TW + ox + (q & 1) * 8 + x] = this.colours[bank | c] ?? 0;
        drawn++;
      }
    }
    return drawn;
  }

  private cell(map: MapView, x: number, y: number): number {
    const { u16, u32, wram, rom } = this.m, inside = x >= 0 && y >= 0 && x < map.width && y < map.height;
    const v = inside ? u16[(wram + map.data + (y * map.width + x) * 2) >> 1] ?? 0 : UNDEFINED;
    if ((v & 0x3ff) !== UNDEFINED) return v;
    // Past the map's edge the game repeats a two by two pattern, usually trees or water.
    const layout = (u32[(wram + MAP_HEADER) >> 2] ?? 0) - 0x08000000 + rom, border = (u32[(layout + 8) >> 2] ?? 0) - 0x08000000 + rom;
    return (u16[(border >> 1) + ((x + 1) & 1) + ((y + 1) & 1) * 2] ?? 0) | 0xc00;
  }

  /** Sorts the whole map once, so nothing changes shape as it scrolls into view. */
  private survey(map: MapView, room: boolean): Plan {
    let sum = 0;
    for (let i = 0; i < map.width * map.height; i += 3) sum = (sum * 31 + (this.m.u16[(this.m.wram + map.data + i * 2) >> 1] ?? 0)) | 0;
    const key = `${this.m.u32[(this.m.wram + MAP_HEADER) >> 2]}:${sum}`;
    const now = performance.now();
    if (this.arrived.key !== key) this.arrived = { key, at: now };
    else if (this.plan?.key === key && this.plan.settled) return this.plan;
    // Doors fade in from black, so sort the map by the game's unfaded colours and keep checking until it has finished loading.
    const shown = this.colours;
    this.colours = this.unfaded();
    this.plan = { ...this.sort(map, room, key), settled: now - this.arrived.at > SETTLE_MS };
    this.colours = shown;
    return this.plan;
  }

  /** Drops everything worked out from the last game's memory. */
  forget(): void { this.plan = null; this.place = null; this.arrived = { key: '', at: 0 }; }

  private unfaded(): Uint32Array {
    if (this.m.stored) return this.m.stored.colours;
    const out = new Uint32Array(512), at = (this.m.wram + UNFADED_COLOURS) >> 1;
    for (let i = 0; i < 512; i++) {
      const c = this.m.u16[at + i] ?? 0;
      out[i] = 0xff000000 | (((c >> 10) & 31) << 19) | (((c >> 5) & 31) << 11) | ((c & 31) << 3);
    }
    return out;
  }

  private sort(map: MapView, room: boolean, key: string): Omit<Plan, 'settled'> {
    const { width: w, height: h } = map, kind = new Uint8Array(w * h), solid = new Uint8Array(w * h), door = new Uint8Array(w * h), walkable = new Map<number, number>(), waters = new Map<number, number>();
    const green = new Map<number, boolean>(), scratch = new Uint32Array(TW * 16);
    const leafy = (id: number) => {
      const known = green.get(id);
      if (known !== undefined) return known;
      scratch.fill(0);
      this.square(id, 0, scratch, 0, 0);
      this.square(id, 1, scratch, 0, 0);
      let r = 0, g = 0, b = 0;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const c = scratch[y * TW + x] ?? 0; r += c & 255; g += (c >> 8) & 255; b += (c >> 16) & 255; }
      const is = g > r * 1.1 && g > b * 1.1;
      green.set(id, is);
      return is;
    };
    if (room) return { key, leafy, afloat: new Uint8Array(w * h), sea: 0, lawn: 0, front: new Int16Array(w * h), ...this.surveyRoom(map) };
    for (let i = 0; i < w * h; i++) {
      const v = this.cell(map, i % w, Math.floor(i / w)), id = v & 0x3ff, b = this.behaviour(id);
      door[i] = DOORS.has(b) ? 1 : 0;
      solid[i] = door[i] || (v & 0xc00 && !(b >= 0x38 && b <= 0x3f)) ? 1 : 0;
      if (!solid[i]) { const seen = WATER.has(b) ? waters : walkable; seen.set(id, (seen.get(id) ?? 0) + 1); }
      else kind[i] = !door[i] && leafy(id) ? 1 : 0;
    }
    const seen = new Uint8Array(w * h), groups: { group: number[]; hasDoor: boolean }[] = [], idAt = (i: number) => this.cell(map, i % w, Math.floor(i / w)) & 0x3ff;
    for (let start = 0; start < w * h; start++) {
      if (!solid[start] || kind[start] === 1 || seen[start]) continue;
      const group = [start];
      seen[start] = 1;
      let hasDoor = false;
      for (let n = 0; n < group.length; n++) {
        const i = group[n] as number, x = i % w;
        if (door[i]) hasDoor = true;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
          if (j >= 0 && j < w * h && solid[j] && kind[j] !== 1 && !seen[j]) { seen[j] = 1; group.push(j); }
        }
      }
      groups.push({ group, hasDoor });
    }
    // Cliffs and fences often touch a building. Their squares also turn up away from any door, or all over the map.
    const scenery = new Set<number>(), uses = new Map<number, number>(), apart = new Map<number, number>();
    for (let i = 0; i < w * h; i++) if (solid[i] && kind[i] === 1) uses.set(idAt(i), (uses.get(idAt(i)) ?? 0) + 1);
    for (const { group, hasDoor } of groups) for (const i of group) {
      const id = idAt(i);
      uses.set(id, (uses.get(id) ?? 0) + 1);
      if (!hasDoor) apart.set(id, (apart.get(id) ?? 0) + 1);
    }
    for (const [id, n] of uses) if (n >= EVERYWHERE || (apart.get(id) ?? 0) * 2 > n) scenery.add(id);
    for (const { group, hasDoor } of groups) {
      // The building ends at its door; a sign or fence in front of it stays separate.
      const own = new Set(group), members = new Set<number>();
      const column = (from: number, base: number) => {
        const run: number[] = [];
        for (let i = from; own.has(i) && !scenery.has(idAt(i)); i -= w) run.push(i);
        for (let i = from + w; own.has(i) && Math.floor(i / w) <= base && !scenery.has(idAt(i)); i += w) run.unshift(i);
        return run;
      };
      const queue = group.filter((i) => door[i]).map((i) => ({ base: Math.floor(i / w), run: column(i, Math.floor(i / w)) }));
      for (const { run, base } of queue) {
        if (!run.length || members.has(run[0] as number)) continue;
        for (const i of run) members.add(i);
        for (let k = (run[0] as number) + w; Math.floor(k / w) <= base && kind[k] === 1 && (uses.get(idAt(k)) ?? 0) <= RARE; k += w) { kind[k] = 0; members.add(k); }
        for (const step of [-1, 1]) for (const i of run) {
          const x = (i % w) + step, foot = run[0] as number;
          if (x < 0 || x >= w || !own.has(i + step) || members.has(i + step) || scenery.has(idAt(i + step))) continue;
          const next = column(i + step, base), end = next[0] as number;
          // A cliff or hot spring beside a building is not part of it. The cliff runs on past the building's front.
          const onward = own.has(end + w) && own.has(end + 2 * w) && own.has(end + 3 * w) && scenery.has(idAt(end + 2 * w));
          const spring = next.some((k) => (k % w) + step >= 0 && (k % w) + step < w && this.behaviour(idAt(k + step)) === HOT_SPRING);
          if (!onward && !spring && Math.abs(Math.floor(end / w) - Math.floor(foot / w)) <= 3) queue.push({ base, run: next });
        }
      }
      // A green roof looks like foliage. It belongs to the walls below it when they would have no roof without it.
      for (const i of [...members]) {
        if (members.has(i - w) || (members.has(i + w) && members.has(i + 2 * w))) continue;
        for (let k = i - w; k >= 0 && kind[k] === 1 && (uses.get(idAt(k)) ?? 0) <= RARE; k -= w) { kind[k] = 0; members.add(k); }
      }
      // Green doors, windows and signs belong to the building when it has walls on both sides of them.
      for (const i of members) {
        let j = i + 1;
        while (j % w && kind[j] === 1 && j - i <= 4) j++;
        if (j > i + 1 && j % w && members.has(j)) for (let k = i + 1; k < j; k++) { kind[k] = 0; members.add(k); }
      }
      for (const part of [members, new Set(group.filter((i) => !members.has(i)))]) for (const i of part) {
        if (part.has(i - w)) continue;
        let tall = 1;
        while (part.has(i + tall * w)) tall++;
        const built = hasDoor && part === members, cave = built && own.has(i - w);
        const type: Kind = built && tall > WALL && tall <= TALLEST_BUILDING ? 3 : tall <= 2 && !cave ? 2 : 0;
        for (let k = 0; k < tall; k++) kind[i + k * w] = type;
      }
    }
    const floor = [...walkable].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
    const lawn = [...walkable].filter(([id, n]) => n >= 30 && leafy(id) && !TALL_GRASS.has(this.behaviour(id))).sort((a, b) => b[1] - a[1])[0]?.[0] ?? floor;
    const sea = [...waters].sort((a, b) => b[1] - a[1])[0]?.[0] ?? floor;
    // Rocks with sea in their own picture stand in water; the rest take whatever is nearest. Trees always stand on land.
    const afloat = new Uint8Array(w * h), reached = new Uint8Array(w * h), queue: number[] = [];
    for (let i = 0; i < w * h; i++) if (!solid[i]) { reached[i] = 1; afloat[i] = WATER.has(this.behaviour(this.cell(map, i % w, Math.floor(i / w)) & 0x3ff)) ? 1 : 0; queue.push(i); }
    for (let n = 0; n < queue.length; n++) {
      const i = queue[n] as number, x = i % w;
      for (const j of [i - w, i + w, x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1]) if (j >= 0 && j < w * h && !reached[j]) { reached[j] = 1; afloat[j] = afloat[i] ?? 0; queue.push(j); }
    }
    const pixels = (id: number) => { scratch.fill(0); this.square(id, 0, scratch, 0, 0); this.square(id, 1, scratch, 0, 0); return Array.from({ length: 256 }, (_, n) => scratch[(n >> 4) * TW + (n & 15)] ?? 0); };
    const blues = new Set(waters.size ? pixels(sea) : []), splashed = new Map<number, boolean>();
    for (let i = 0; i < w * h; i++) {
      if (kind[i] === 1) { afloat[i] = 0; continue; }
      if (!solid[i] || !waters.size) continue;
      const id = this.cell(map, i % w, Math.floor(i / w)) & 0x3ff;
      if (!splashed.has(id)) splashed.set(id, pixels(id).filter((c) => blues.has(c)).length > 20);
      if (splashed.get(id)) afloat[i] = 1;
    }
    // Roof edges people can walk behind are walkable squares, so add them back onto the building below them.
    const scrap = new Uint32Array(TW * 16);
    for (let i = w * (h - 1) - 1; i >= 0; i--) {
      const id = this.cell(map, i % w, Math.floor(i / w)) & 0x3ff;
      if (!solid[i] && kind[i + w] === BUILDING && this.overhead(id) && this.square(id, 1, scrap, 0, 0) > 0) kind[i] = BUILDING;
    }
    return { key, kind, floor, leafy, wall: 0, lifted: new Uint8Array(w * h), afloat, sea, lawn, front: this.fronts(kind, w, h) };
  }

  /** The row where each building column meets its front wall. A doorway that sticks out shares the wall beside it, so the building stays in one piece. */
  private fronts(kind: Uint8Array, w: number, h: number): Int16Array {
    const front = new Int16Array(w * h), is = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h && kind[y * w + x] === BUILDING;
    const beside = (x: number, end: number) => (is(x, end - 1) ? 0 : is(x, end - 2) ? end - 1 : is(x, end - 3) ? end - 2 : 0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!is(x, y) || is(x, y + 1)) continue;
      const end = y + 1;
      let left = x, right = x, top = y;
      while (is(left - 1, y) && !is(left - 1, end)) left--;
      while (is(right + 1, y) && !is(right + 1, end)) right++;
      while (is(x, top - 1)) top--;
      const wall = Math.max(beside(left - 1, end), beside(right + 1, end)), at = wall - top > WALL ? wall : end;
      for (let k = top; k <= y; k++) front[k * w + x] = at;
    }
    return front;
  }

  /** In a room, the blocked squares along the top are the back wall and the other blocked squares are furniture. */
  private surveyRoom(map: MapView): { kind: Uint8Array; floor: number; wall: number; lifted: Uint8Array } {
    const { width: w, height: h } = map, kind = new Uint8Array(w * h), walkable = new Map<number, number>(), empty = new Map<number, boolean>();
    const scratch = new Uint32Array(TW * 16);
    const isEmpty = (id: number) => {
      let known = empty.get(id);
      if (known === undefined) {
        scratch.fill(0);
        this.square(id, 0, scratch, 0, 0);
        this.square(id, 1, scratch, 0, 0);
        known = true;
        for (let y = 0; y < 16 && known; y++) for (let x = 0; x < 16; x++) if ((scratch[y * TW + x] ?? 0) & 0xf0f0f0) { known = false; break; }
        empty.set(id, known);
      }
      return known;
    };
    for (let i = 0; i < w * h; i++) {
      const x = i % w, y = Math.floor(i / w), v = this.m.u16[(this.m.wram + map.data + i * 2) >> 1] ?? 0, id = v & 0x3ff;
      const outside = x < BORDER || y < BORDER || x >= w - BORDER - 1 || y >= h - BORDER;
      if (outside || id === UNDEFINED || isEmpty(id)) kind[i] = VOID;
      else if (v & 0xc00) kind[i] = FURNITURE;
      else walkable.set(id, (walkable.get(id) ?? 0) + 1);
    }
    const tops: [number, number][] = [];
    for (let i = w; i < w * h; i++) {
      if (kind[i] !== FURNITURE || kind[i - w] !== VOID) continue;
      let run = 1;
      while (kind[i + run * w] === FURNITURE) run++;
      if (kind[i + run * w] !== VOID) tops.push([i, run]);
    }
    // Neighbouring columns form one wall. It meets the floor where its shortest column does; anything lower is furniture.
    tops.sort(([a], [b]) => (a % w) - (b % w) || a - b);
    const spans: [number, number][][] = [];
    for (const top of tops) {
      const row = Math.floor(top[0] / w), near = spans.find((s) => { const last = s[s.length - 1]; return last && (last[0] % w) + 1 === top[0] % w && Math.abs(Math.floor(last[0] / w) - row) <= 2; });
      if (near) near.push(top);
      else spans.push([top]);
    }
    let wall = 0;
    for (const span of spans) {
      const base = Math.min(...span.map(([i, run]) => Math.floor(i / w) + Math.min(run, TALLEST_WALL)));
      for (const [i] of span) {
        for (let k = i; Math.floor(k / w) < base; k += w) kind[k] = ROOM_WALL;
        wall = Math.max(wall, base - Math.floor(i / w));
      }
    }
    const floor = [...walkable].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
    // The top of a shelf or plant is often painted onto the wall or floor square above it. Give it back to the object it belongs to.
    const lifted = new Uint8Array(w * h), edges = new Map<number, boolean[][]>();
    const edge = (i: number, side: 0 | 1) => {
      const id = this.cell(map, i % w, Math.floor(i / w)) & 0x3ff;
      if (!edges.has(id)) {
        scratch.fill(0);
        this.square(id, 1, scratch, 0, 0);
        edges.set(id, [0, 15].map((x) => Array.from({ length: 16 }, (_, y) => (scratch[y * TW + x] ?? 0) !== 0)));
      }
      return edges.get(id)?.[side] ?? [];
    };
    const reach = (from: number, step: 1 | -1) => {
      for (let i = from + step; kind[i] === 0 && !lifted[i]; i += step) {
        const near = edge(i - step, step === 1 ? 1 : 0), far = edge(i, step === 1 ? 0 : 1);
        if (near.filter((on, y) => on && far[y]).length < 3) return;
        lifted[i] = SIDE;
      }
    };
    for (let i = w * (h - 1) - 1; i >= 0; i--) {
      // Beds and wide tables have sides people can stand on. They join when the painted object runs on across the line between the squares.
      if (i % w === w - 1) for (let k = i - w + 1; k <= i; k++) if (kind[k] === FURNITURE) { reach(k, 1); reach(k, -1); }
      if (lifted[i]) continue;
      if (kind[i] !== 0 && kind[i] !== ROOM_WALL) continue;
      if (kind[i + w] !== FURNITURE && !lifted[i + w]) continue;
      const id = this.cell(map, i % w, Math.floor(i / w)) & 0x3ff;
      if ((kind[i] === ROOM_WALL || this.overhead(id)) && this.square(id, 1, scratch, 0, 0) > 0) lifted[i] = TOP;
    }
    return { kind, floor, wall, lifted };
  }

  render(g: CanvasRenderingContext2D, memory: Memory, colours: Uint32Array, map: MapView, actors: Actor[], sun: Light, room: boolean, sea: { water: Water; now: number } | null): void {
    this.m = memory;
    this.colours = colours;
    this.lens = WALKING;
    const light = room ? { ...sun, ...ROOM_LIGHT } : sun;
    this.paint(g, this.build(this.art, map, light, room), actors, light, sea && sea.water !== 'calm' ? () => this.whitecaps(g, map, sea.water, sea.now) : null);
  }

  isWater(memory: Memory, map: MapView, x: number, y: number): boolean {
    this.m = memory;
    return WATER.has(this.behaviour(this.cell(map, x + BORDER, y + BORDER) & 0x3ff));
  }

  /** Breaking waves on every visible water square. Each square keeps its own rhythm so the sea does not pulse as one. */
  private whitecaps(g: CanvasRenderingContext2D, map: MapView, water: Water, now: number): void {
    const strong = water === 'rough' ? 1 : 0.55;
    g.lineCap = 'round';
    for (let r = -8; r <= 7; r++) for (let c = -10; c <= 10; c++) {
      const mx = map.heroX + c + BORDER, my = map.heroY + r + BORDER, seed = ((mx * 73) ^ (my * 151)) & 255;
      if (seed / 255 > 0.3 + strong * 0.4 || !WATER.has(this.behaviour(this.cell(map, mx, my) & 0x3ff))) continue;
      const life = (now / (water === 'rough' ? 1500 : 2300) + seed / 37) % 1, rise = Math.sin(life * Math.PI);
      const [x, y, s] = this.at(map.left + c * 16 - 120 + 8 + life * 7 - 3, map.top + r * 16 - 88 + 6 + (seed % 7), 0), wide = (2.5 + rise * 4) * s;
      g.strokeStyle = `rgba(240, 248, 255, ${rise * 0.85 * strong})`;
      g.lineWidth = (0.6 + rise * 0.7) * s;
      g.beginPath();
      g.moveTo(x - wide, y);
      g.quadraticCurveTo(x, y - rise * 3.4 * s * strong, x + wide, y);
      g.stroke();
    }
  }

  /** Draws the place where a battle broke out, at eye level. */
  stage(g: CanvasRenderingContext2D, memory: Memory, map: MapView, terrain: Terrain, air: Air, pan: number, zoom: number, now: number): void {
    this.m = memory;
    const stored = this.fromCartridge(), key = `${stored.place}:${map.heroX}:${map.heroY}`;
    if (this.place?.key !== key) {
      this.m = { ...memory, stored };
      this.colours = stored.colours;
      this.place = this.sample(map, terrain, key);
    }
    this.arena.paint(g, this.place, air, pan, zoom, now);
  }

  shine(g: CanvasRenderingContext2D, air: Air, now: number): void { this.arena.shine(g, air, now); }

  /** Picks out the ground, a tree and the grass around the hero, each as its own picture. */
  private sample(map: MapView, terrain: Terrain, key: string): Place {
    const { width: w } = map, kind = this.survey(map, terrain === 'room').kind, hx = map.heroX + BORDER, hy = map.heroY + BORDER, votes = new Map<number, number>();
    const idAt = (x: number, y: number) => this.cell(map, x, y) & 0x3ff, kindAt = (x: number, y: number) => (x >= 0 && x < w && y >= 0 && y < map.height ? kind[y * w + x] : -1);
    const water = WATER.has(this.behaviour(idAt(hx, hy)));
    let grass = -1;
    for (let y = hy - 6; y <= hy + 6; y++) for (let x = hx - 6; x <= hx + 6; x++) {
      const id = idAt(x, y), b = this.behaviour(id);
      if (TALL_GRASS.has(b)) { if (grass < 0 || b === 0x02) grass = id; continue; }
      if (water !== WATER.has(b) || (!water && this.cell(map, x, y) & 0xc00)) continue;
      votes.set(id, (votes.get(id) ?? 0) + 1);
    }
    const ground = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1, floor = this.picture([[ground]]);
    let tree: HTMLCanvasElement | null = null, nearest = NEARBY, wet = 0;
    for (let y = hy - 9; y <= hy + 9; y++) for (let x = hx - 9; x <= hx + 9; x++) if (WATER.has(this.behaviour(idAt(x, y)))) wet++;
    const consider = (ids: number[][], away: number) => {
      const found = this.cutOut(this.picture(ids), floor), px = found.getContext('2d')?.getImageData(0, 0, found.width, found.height).data;
      if (!px) return;
      let clear = 0;
      for (let i = 3; i < px.length; i += 4) if (!px[i]) clear++;
      // A whole tree has open ground around its crown. Anything squarer is a piece of something bigger.
      if (clear / (px.length / 4) < 0.1 || px[3] || px[found.width * 4 - 1]) return;
      nearest = away;
      tree = found;
    };
    if (terrain === 'field' && !water) {
      for (let y = 1; y < map.height - 4; y++) for (let x = 1; x < w - 2; x++) {
        const away = Math.hypot(x - hx, y - hy);
        if (away >= nearest || kindAt(x, y) !== 1 || kindAt(x + 1, y) !== 1 || kindAt(x, y - 1) === 1 || kindAt(x + 1, y - 1) === 1) continue;
        let tall = 1;
        while (tall < 4 && kindAt(x, y + tall) === 1 && kindAt(x + 1, y + tall) === 1) tall++;
        if (tall < 2 || tall > 3 || kindAt(x, y + tall) === 1 || kindAt(x + 1, y + tall) === 1) continue;
        if (Array.from({ length: tall }, (_, k) => kindAt(x - 1, y + k) === 1 || kindAt(x + 2, y + k) === 1).some(Boolean)) continue;
        consider(Array.from({ length: tall }, (_, k) => [idAt(x, y + k), idAt(x + 1, y + k)]), away);
      }
      const edge = [[idAt(-1, -1), idAt(-2, -1)], [idAt(-1, -2), idAt(-2, -2)]];
      if (!tree && edge.flat().every((id) => id !== ground && !WATER.has(this.behaviour(id)) && this.leafy(id))) consider(edge, 0);
    }
    return { key, floor, water, terrain, shore: wet > 60, wall: terrain === 'room' ? this.backWall(map, kind, hx, hy) : null, tree, grass: grass >= 0 ? this.cutOut(this.picture([[grass]]), floor) : null };
  }

  /** The longest stretch of back wall near the hero, copied whole so it keeps its windows and trim. */
  private backWall(map: MapView, kind: Uint8Array, hx: number, hy: number): HTMLCanvasElement | null {
    const { width: w, height: h } = map, isWall = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h && kind[y * w + x] === ROOM_WALL;
    let best: { x: number; y: number; wide: number; tall: number } | null = null, score = -Infinity;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!isWall(x, y) || isWall(x, y - 1) || (isWall(x - 1, y) && !isWall(x - 1, y - 1))) continue;
      let tall = 1, wide = 1;
      while (isWall(x, y + tall)) tall++;
      const matches = (at: number) => { for (let k = 0; k < tall; k++) if (!isWall(at, y + k)) return false; return !isWall(at, y - 1) && !isWall(at, y + tall); };
      while (wide < 15 && matches(x + wide)) wide++;
      const value = Math.min(wide, 8) * 2 + tall * 3 - Math.hypot(x + wide / 2 - hx, y - hy) * 0.6;
      if (value > score) { score = value; best = { x, y, wide, tall }; }
    }
    if (!best) return null;
    const { x, y, wide, tall } = best;
    return this.picture(Array.from({ length: tall }, (_, r) => Array.from({ length: wide }, (_, c) => this.cell(map, x + c, y + r) & 0x3ff)));
  }

  private leafy(id: number): boolean {
    return this.plan?.leafy(id) ?? false;
  }

  private picture(ids: number[][]): HTMLCanvasElement {
    const image = new ImageData(TW, ids.length * 16), out = new Uint32Array(image.data.buffer), to = canvas((ids[0]?.length ?? 1) * 16, ids.length * 16);
    ids.forEach((row, r) => row.forEach((id, c) => { this.square(id, 0, out, c * 16, r * 16); this.square(id, 1, out, c * 16, r * 16); }));
    to.getContext('2d')?.putImageData(image, 0, 0);
    return to;
  }

  /** Clears the ground around a plant, working inwards from the edges so matching colours inside it stay. */
  private cutOut(from: HTMLCanvasElement, floor: HTMLCanvasElement): HTMLCanvasElement {
    const g = from.getContext('2d'), f = floor.getContext('2d');
    if (!g || !f) return from;
    const { width: w, height: h } = from, image = g.getImageData(0, 0, w, h), px = new Uint32Array(image.data.buffer), ground = new Set(new Uint32Array(f.getImageData(0, 0, 16, 16).data.buffer));
    const queue: number[] = [];
    for (let i = 0; i < w * h; i++) if (i < w || i >= w * (h - 1) || i % w === 0 || i % w === w - 1) queue.push(i);
    while (queue.length) {
      const i = queue.pop() as number, c = px[i] ?? 0;
      if (!c || !ground.has(c)) continue;
      px[i] = 0;
      if (i % w) queue.push(i - 1);
      if (i % w < w - 1) queue.push(i + 1);
      if (i >= w) queue.push(i - w);
      if (i < w * (h - 1)) queue.push(i + w);
    }
    g.putImageData(image, 0, 0);
    return from;
  }

  private fromCartridge(): Stored {
    const { u8, u16, u32, wram, rom } = this.m, host = (p: number) => p - 0x08000000 + rom, place = u32[(wram + MAP_HEADER) >> 2] ?? 0;
    if (this.stored?.place === place) return this.stored;
    const tiles = new Uint8Array(0x8000), colours = new Uint32Array(512);
    for (const [part, first] of [[0, 0], [1, 512]] as const) {
      const { set } = this.tileset(first), from = host(u32[(set + 4) >> 2] ?? 0), paints = host(u32[(set + 8) >> 2] ?? 0);
      tiles.set(u8[set] ? unpack(u8, from, 0x4000) : u8.slice(from, from + 0x4000), part * 0x4000);
      for (let i = part * PRIMARY_COLOURS; i < (part ? MAP_COLOURS : PRIMARY_COLOURS); i++) {
        const c = u16[(paints >> 1) + i] ?? 0;
        colours[i] = 0xff000000 | (((c >> 10) & 31) << 19) | (((c >> 5) & 31) << 11) | ((c & 31) << 3);
      }
    }
    this.stored = { place, tiles, colours };
    return this.stored;
  }

  private build(art: Artwork, map: MapView, light: Light, room: boolean): Scene {
    const plan = this.survey(map, room), firstX = map.heroX + BORDER - LEFT, firstY = map.heroY + BORDER - UP;
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height;
    const kindAt = (c: number, r: number): number => {
      const x = firstX + c, y = firstY + r;
      return inside(x, y) ? plan.kind[y * map.width + x] ?? 0 : room ? VOID : plan.leafy(this.cell(map, x, y) & 0x3ff) ? 1 : 0;
    };
    const liftedAt = (c: number, r: number) => (inside(firstX + c, firstY + r) ? plan.lifted[(firstY + r) * map.width + firstX + c] ?? 0 : 0);
    const stands = (c: number, r: number) => kindAt(c, r) === FURNITURE || liftedAt(c, r) === SIDE;
    const sheets = [0, 1, 2].map(() => new ImageData(TW, TH)) as [ImageData, ImageData, ImageData];
    const [flatPx, upPx, propPx] = sheets.map((i) => new Uint32Array(i.data.buffer)) as [Uint32Array, Uint32Array, Uint32Array];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const v = this.cell(map, firstX + c, firstY + r), id = v & 0x3ff, kind = kindAt(c, r), x = c * 16, y = r * 16;
      if (kind === VOID) continue;
      if (liftedAt(c, r)) {
        this.square(id, 1, propPx, x, y);
        this.square(id, 0, kind === ROOM_WALL ? upPx : flatPx, x, y);
        if (kind === ROOM_WALL) this.square(plan.floor, 0, flatPx, x, y);
        continue;
      }
      if (!kind) { this.square(id, 0, flatPx, x, y); this.square(id, 1, flatPx, x, y); continue; }
      const out = kind === FURNITURE ? propPx : upPx;
      const raised = this.square(id, 1, out, x, y), whole = kind === ROOM_WALL || raised < 48 || (kind === BUILDING && (v & 0xc00) !== 0);
      // Furniture stands on the rug or boards drawn beneath it, so keep those on the floor.
      const wet = inside(firstX + c, firstY + r) && plan.afloat[(firstY + r) * map.width + firstX + c] === 1, under = kind === FURNITURE && !whole ? id : wet ? plan.sea : kind === 1 ? plan.lawn : plan.floor;
      this.square(under, 0, flatPx, x, y);
      if (under !== id) this.square(under, 1, flatPx, x, y);
      if (whole) { this.square(id, 0, out, x, y); this.square(id, 1, out, x, y); }
    }
    [art.ground, art.solid, art.props].forEach((to, i) => to.getContext('2d')?.putImageData(sheets[i] as ImageData, 0, 0));
    this.silhouette(art.solid, art.dark);

    const originX = map.left - 120 - LEFT * 16, originY = map.top - 88 - UP * 16;
    const kx = light.sx / 9, ky = Math.max(0.25, light.sy / 9), items: Item[] = [];
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      const kind = kindAt(c, r);
      if (!kind || kind === VOID || kind === FURNITURE) continue;
      let end = r + 1;
      while (end < ROWS && kindAt(c, end) === kind) end++;
      const x = originX + c * 16;
      if (kind === ROOM_WALL) {
        const { foot, draw } = this.card(art.solid, art.dark, c * 16, r * 16, 16, (end - r) * 16, x, originY + end * 16, kx, ky);
        items.push({ foot, draw });
      } else if (kind === BUILDING) {
        const front = Math.min(end, Math.max(r + 1, (plan.front[(firstY + end - 1) * map.width + firstX + c] ?? 0) - firstY || end));
        items.push(this.building(art.solid, x, originY, c, r, end, front, kindAt(c - 1, front - 1) !== BUILDING, kindAt(c + 1, front - 1) !== BUILDING, kx, ky));
      }
      else for (let bottom = kind === 1 ? this.treeBase(map, plan, firstX + c, firstY + end) - firstY : end; bottom > r; bottom -= 2) {
        const top = Math.max(0, r, bottom - 2);
        if (top >= ROWS) continue;
        const card = this.card(art.solid, art.dark, c * 16, top * 16, 16, (bottom - top) * 16, x, originY + bottom * 16, kx, ky);
        items.push(kind === 1 ? { ...card, shade: (s) => this.canopy(s, x + 8, originY + bottom * 16, kx, ky) } : card);
      }
      r = end - 1;
    }
    if (room) {
      items.push(this.sideWalls(kindAt, originX, originY, plan.wall * 16, upPx));
      items.push(...this.furniture(art.props, (c, r) => liftedAt(c, r) > 0 || stands(c, r), stands, originX, originY));
    }
    return { room, art, items, originX, originY };
  }

  private paint(g: CanvasRenderingContext2D, scene: Scene, actors: Actor[], light: Light, sea: (() => void) | null): void {
    const { originX, originY } = scene, { sin, cos, scale, y: cy } = this.lens, W = 960, H = 640;
    g.imageSmoothingEnabled = false;
    g.fillStyle = scene.room ? '#000' : '#10142a';
    g.fillRect(0, 0, W, H);
    for (let sy = 0; sy < H; sy++) {
      const v = (sy + 0.5 - cy) / (scale * DISTANCE), y = (v * DISTANCE) / (sin + v * cos), row = Math.floor(y - originY);
      if (row < 0 || row >= TH) continue;
      const [x, , s] = this.at(originX, y, 0);
      g.drawImage(scene.art.ground, 0, row, TW, 1, x, sy, TW * s, 1);
    }
    sea?.();
    const kx = light.sx / 9, ky = Math.max(0.25, light.sy / 9), items = [...scene.items, ...actors.map((a) => this.actor(a, kx, ky))].sort((a, b) => a.foot - b.foot);
    const s = this.shadows.getContext('2d');
    if (s && light.shadow > 0.01) {
      s.clearRect(0, 0, W, H);
      s.imageSmoothingEnabled = false;
      s.fillStyle = '#0b1230';
      for (const i of items) i.shade?.(s);
      g.globalAlpha = Math.min(0.5, light.shadow * 1.15);
      g.drawImage(this.shadows, 0, 0);
      g.globalAlpha = 1;
    }
    for (const i of items) i.draw(g);
  }

  /**
   * Touching pieces of furniture stand up together at one scale, which keeps their artwork in one piece.
   * A top painted onto the square above belongs only to the piece below it. Joining it to anything else would merge
   * furniture on both sides of a gap, and hide whoever walks between them.
   */
  private furniture(art: HTMLCanvasElement, part: (c: number, r: number) => boolean, solid: (c: number, r: number) => boolean, originX: number, originY: number): Item[] {
    const seen = new Set<number>(), items: Item[] = [];
    for (let start = 0; start < COLS * ROWS; start++) {
      if (seen.has(start) || !part(start % COLS, Math.floor(start / COLS))) continue;
      const group = [start];
      seen.add(start);
      for (let n = 0; n < group.length; n++) {
        const i = group[n] as number, c = i % COLS, r = Math.floor(i / COLS);
        for (const [x, y] of [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]] as const) {
          const j = y * COLS + x;
          if (x < 0 || x >= COLS || y < 0 || y >= ROWS || seen.has(j) || !part(x, y)) continue;
          const joined = y === r ? solid(c, r) && solid(x, y) : solid(c, Math.max(y, r)) || !solid(c, Math.min(y, r));
          if (joined) { seen.add(j); group.push(j); }
        }
      }
      const rows = group.map((i) => Math.floor(i / COLS)), base = Math.max(...rows) + 1, foot = originY + base * 16;
      items.push({
        foot,
        draw: (g) => {
          const { sin } = this.lens;
          for (const i of group) {
            const c = i % COLS, r = Math.floor(i / COLS), [x, y, s] = this.at(originX + c * 16, foot, 0);
            g.drawImage(art, c * 16, r * 16, 16, 16, x, y - (base - r) * 16 * sin * s, 16 * s + 0.6, 16 * sin * s + 0.6);
          }
        },
        shade: (g) => {
          for (const i of group) {
            const c = i % COLS, r = Math.floor(i / COLS), x = originX + c * 16, y = originY + (r + 1) * 16;
            if (solid(c, r) && !solid(c, r + 1)) this.quad(g, [[x, y - 3, 0], [x + 16, y - 3, 0], [x + 19, y + 5, 0], [x + 3, y + 5, 0]]);
          }
        },
      });
    }
    return items;
  }

  /** Trees are two squares tall. Count from where the row of trees really ends, not from the edge of the view. */
  private treeBase(map: MapView, plan: Plan, x: number, from: number): number {
    let y = from;
    while (y < map.height && x >= 0 && x < map.width && plan.kind[y * map.width + x] === 1) y++;
    const inside = x >= 0 && x < map.width && y >= 0 && y < map.height;
    const undefinedAt = inside && (this.m.u16[(this.m.wram + map.data + (Math.max(0, y - 1) * map.width + x) * 2) >> 1] ?? 0) % 1024 === UNDEFINED;
    // The border pattern starts on odd rows, so its trees always end on odd rows too.
    return inside && !undefinedAt ? y : y & 1 ? y : y + 1;
  }

  /** The side walls of a room, in the colour of its back wall. Only the face turned towards us is drawn. */
  private sideWalls(kindAt: (c: number, r: number) => number, originX: number, originY: number, height: number, art: Uint32Array): Item {
    const total = [0, 0, 0];
    let count = 0;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (kindAt(c, r) !== ROOM_WALL) continue;
      const p = art[(r * 16 + 8) * TW + c * 16 + 8] ?? 0;
      for (let k = 0; k < 3; k++) total[k] = (total[k] ?? 0) + ((p >> (k * 8)) & 255);
      count++;
    }
    const paint = (level: number) => `rgb(${total.map((t) => Math.round((t / Math.max(1, count)) * level)).join(',')})`;
    return {
      foot: -Infinity,
      draw: (g) => {
        if (!height || !count) return;
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
          const kind = kindAt(c, r);
          if (kind === VOID || kind === ROOM_WALL) continue;
          const x = originX + c * 16, back = originY + r * 16, front = back + 16.3;
          for (const [edge, open] of [[x, kindAt(c - 1, r) === VOID && x < 0], [x + 16, kindAt(c + 1, r) === VOID && x + 16 > 0]] as const) {
            if (!open) continue;
            g.fillStyle = paint(0.72);
            this.quad(g, [[edge, back, 0], [edge, back, height], [edge, front, height], [edge, front, 0]]);
            g.fillStyle = paint(0.45);
            this.quad(g, [[edge, back, 0], [edge, back, 4], [edge, front, 4], [edge, front, 0]]);
          }
        }
      },
    };
  }

  private silhouette(from: HTMLCanvasElement, to: HTMLCanvasElement): void {
    const g = to.getContext('2d');
    if (!g) return;
    g.globalCompositeOperation = 'copy';
    g.drawImage(from, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#0b1230';
    g.fillRect(0, 0, to.width, to.height);
  }

  /** Paints picture rows one at a time; each row sits at a single depth. Upright pictures take their width from the ground they stand on, so walls do not lean outwards. */
  private rows(g: CanvasRenderingContext2D, image: HTMLCanvasElement, u: number, v: number, w: number, count: number, x: number, place: (row: number) => [number, number, number], upright = false): void {
    const { cos, stand } = this.lens, spot = (px: number, y: number, z: number): [number, number, number] => {
      if (!upright) return this.at(px, y, z);
      const [sx, sy, s] = this.at(px, y, 0);
      return [sx, sy - z * cos * stand * s, s];
    };
    for (let i = 0; i < count; i++) {
      const [ax, ay, az] = place(i), [bx, by, bz] = place(i + 1), [x0, y0, s] = spot(x + ax, ay, az), [, y1] = spot(x + bx, by, bz);
      const top = Math.min(y0, y1);
      if (top > 640 || Math.max(y0, y1) < 0) continue;
      g.drawImage(image, u, v + i, w, 1, x0, top, w * s + 0.6, Math.abs(y1 - y0) + 0.7);
    }
  }

  private card(image: HTMLCanvasElement, dark: HTMLCanvasElement, u: number, v: number, w: number, h: number, x: number, foot: number, kx: number, ky: number): Item {
    return {
      foot,
      draw: (g) => this.rows(g, image, u, v, w, h, x, (i) => [0, foot, h - i]),
      shade: (g) => this.rows(g, dark, u, v, w, h, x, (i) => [(h - i) * kx, foot + (h - i) * ky, 0]),
    };
  }

  /** Foliage squares are drawn with grass in their corners, so a copied outline would be a box. */
  private canopy(g: CanvasRenderingContext2D, x: number, foot: number, kx: number, ky: number): void {
    const [cx, cy, s] = this.at(x + kx * 12, foot - 5 + ky * 12, 0);
    g.beginPath();
    g.ellipse(cx, cy, 12 * s, 8 * s * this.lens.sin, 0, 0, Math.PI * 2);
    g.fill();
  }

  private quad(g: CanvasRenderingContext2D, points: [number, number, number][]): void {
    g.beginPath();
    points.forEach((p, i) => { const [x, y] = this.at(...p); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath();
    g.fill();
  }

  /** One column of a building: the lowest rows are its front wall and the rest is the roof, sloping up and back. */
  private building(art: HTMLCanvasElement, x: number, originY: number, c: number, r: number, end: number, meets: number, openLeft: boolean, openRight: boolean, kx: number, ky: number): Item {
    const front = originY + meets * 16, roof = Math.max(16, (meets - r - WALL) * 16), wall = Math.max(WALL_H, (end - r) * 16 - roof), back = front - roof, u = c * 16, v = r * 16, rise = 10;
    const ridge = (t: number) => WALL_H + Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) * rise;
    return {
      foot: front,
      draw: (g) => {
        this.rows(g, art, u, v, 16, roof, x, (i) => [0, back + ((front - back) * i) / roof, ridge(1 - i / roof)], true);
        this.rows(g, art, u, v + roof, 16, wall, x, (i) => [0, front, WALL_H - i], true);
      },
      shade: (g) => {
        const dx = WALL_H * kx, dy = WALL_H * ky;
        this.quad(g, [[x, front, 0], [x + 16, front, 0], [x + 16 + dx, front + dy, 0], [x + dx, front + dy, 0]]);
        const edge = kx > 0 ? (openRight ? x + 16 : null) : openLeft ? x : null;
        if (edge !== null) this.quad(g, [[edge, front, 0], [edge, back, 0], [edge + dx, back + dy, 0], [edge + dx, front + dy, 0]]);
      },
    };
  }

  private actor({ image, x, y, w, h, shadow, size = 1 }: Actor, kx: number, ky: number): Item {
    const foot = y + h - 88, left = x - 120, paint = (g: CanvasRenderingContext2D, dark: boolean) => {
      const s = this.sprite.getContext('2d');
      if (!s) return;
      s.globalCompositeOperation = 'source-over';
      s.putImageData(image, 0, 0);
      if (dark) {
        s.globalCompositeOperation = 'source-in';
        s.fillStyle = '#0b1230';
        s.fillRect(0, 0, 64, 64);
        // The lowest sprite rows are empty, so start the shadow under the feet instead of below them.
        this.rows(g, this.sprite, 0, 0, w, h, left, (i) => [(h - 3 - i) * kx, foot - 4 + (h - 3 - i) * ky, 0]);
        const [cx, cy, z] = this.at(left + w / 2, foot - 2, 0);
        g.beginPath();
        g.ellipse(cx, cy, 6 * z, 2.5 * z, 0, 0, Math.PI * 2);
        g.fill();
      } else this.rows(g, this.sprite, 0, 0, w, h, left, (i) => [0, foot, h - i]);
    };
    const sized = (g: CanvasRenderingContext2D, dark: boolean) => {
      if (size === 1) { paint(g, dark); return; }
      const [cx, cy] = this.at(left + w / 2, foot, 0);
      g.save();
      g.translate(cx, cy);
      g.scale(size, size);
      g.translate(-cx, -cy);
      paint(g, dark);
      g.restore();
    };
    return { foot: foot + 0.5, draw: (g) => sized(g, false), ...(shadow ? { shade: (g: CanvasRenderingContext2D) => sized(g, true) } : {}) };
  }
}
