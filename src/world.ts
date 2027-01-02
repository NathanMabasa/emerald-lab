/** Builds a 3D scene from the running game's own map: ground, standing trees and signs, and solid buildings. */
import { type Place as Spot, drawFall } from './falls';
import type { Water } from './surf';
import { Arena, type Place, type Terrain } from './arena';
import { FOUNTAIN_FIRST, isFountain } from './fountain';
import { FINE, Meadow, isAshCliff, isHighlandTree, isLava, liesFlat } from './meadow';
import { type Piece, beforeTree, fence, isHedge, shapeOf } from './rails';
import type { Air, Light } from './sky';
import { hasForest, isTreetop, layOut, standingHeight, steady, treetops } from './treetops';

export interface Memory { u8: Uint8Array; u16: Uint16Array; u32: Uint32Array; wram: number; rom: number; vram: number; stored?: Stored }
/** Map artwork read from the cartridge, for when the game has replaced it in video memory. */
interface Stored { place: number; tiles: Uint8Array; colours: Uint32Array }
export interface MapView { data: number; width: number; height: number; heroX: number; heroY: number; left: number; top: number }
export interface Actor { image: ImageData; x: number; y: number; w: number; h: number; shadow: boolean; size?: number; behind?: boolean; person?: boolean; hero?: boolean; flat?: boolean; z?: number;
  /** Part of a machine or a screen, such as the balls on the healing machine, not something on the floor. */
  fixed?: boolean }

// Buildings peek in from below before their doors do, so read far enough down to know where each one ends.
const LEFT = 13, RIGHT = 14, UP = 15, DOWN = 14;
const COLS = LEFT + RIGHT, ROWS = UP + DOWN, TW = COLS * 16, TH = ROWS * 16;
/** How many squares of its neighbours the game keeps around every area. */
export const BORDER = 7;
/** How much further than that border every area is drawn. */
export const MARGIN = 6;
/** How many squares an area of this size takes once it is drawn. */
export const drawnSquares = (wide: number, tall: number): number => (wide + (BORDER + MARGIN) * 2 + 1) * (tall + (BORDER + MARGIN) * 2);
const ISLAND_EDGES = 9, UNDEFINED = 0x3ff, MAP_HEADER = 0x37318, UNFADED_COLOURS = 0x37714, SETTLE_MS = 1500,
  // The last is a door the story keeps locked, as in Sootopolis.
  DOORS = new Set([0x60, 0x69, 0x8b]);
const NEARBY = 26, LAYOUT_ID = 0x12, FLAT_TOP = 32, HOLED = 0.2;
/** Buildings with more than one storey, by map layout: left, right, top and bottom squares, then the row where the roof ends and the wall begins. */
const TOWERS: Record<number, readonly (readonly [number, number, number, number, number])[]> = {
  2: [[24, 31, 32, 38, 36]], // Slateport: shipyard
  4: [[7, 16, 7, 15, 9], [9, 17, 25, 30, 28], [3, 9, 43, 51, 46], [31, 34, 39, 46, 42]], // Rustboro
  27: [[29, 33, 106, 110, 109]], // Route 111: Trainer Hill
  6: [[23, 31, 0, 6, 0]], // Lilycove: department store, whose roof is off the map
  7: [[60, 68, 8, 15, 11]], // Mossdeep: space centre
  9: [[13, 23, 0, 5, 0]], // Ever Grande: Pokemon League, whose roof is off the map
  265: [[13, 25, 4, 17, 14]], // Battle Frontier: the Dome
  345: [[8, 24, 0, 15, 0], [36, 42, 36, 40, 38]], // Battle Frontier: the Tower, whose roof is off the map, and the gate to the Palace
};
/** Buildings the doors do not find, by map layout: the squares of the building itself, then the last row of any cliff in front of it. */
const DOORLESS: Record<number, readonly (readonly [number, number, number, number, number])[]> = {
  6: [[7, 10, 2, 6, 6], [13, 16, 2, 6, 6]], // Lilycove: museum
  // Sootopolis: houses seen from behind, then the towers and the tips of their roofs
  8: [[2, 4, 6, 9, 9], [52, 54, 25, 28, 28], [4, 6, 18, 21, 21], [1, 3, 24, 27, 27], [56, 58, 17, 20, 20], [30, 32, 1, 4, 4], [22, 24, 2, 5, 5], [27, 29, 1, 4, 4], [51, 53, 1, 4, 4], [54, 56, 2, 5, 5], [52, 54, 9, 12, 12], [53, 55, 16, 19, 19], [0, 2, 17, 20, 20], [53, 55, 34, 37, 37],
    [23, 23, 1, 2, 2], [28, 28, 0, 1, 1], [52, 52, 0, 1, 1], [55, 55, 1, 2, 2], [53, 53, 8, 9, 9], [54, 54, 15, 16, 16], [1, 1, 16, 17, 17], [54, 54, 33, 34, 34]],
  27: [[29, 33, 106, 110, 113]], // Route 111: Trainer Hill
  29: [[32, 35, 2, 5, 5]], // Route 113: the glass workshop, which has a gap in its wall
  3: [[36, 39, 11, 15, 15], [40, 43, 14, 17, 17]], // Mauville: the two houses by the sea
  // Beside a town, a route shows the edge of it, often without the doors
  34: [[-6, -2, 2, 5, 5], [-7, -5, 11, 14, 14], [-4, -1, 11, 15, 15], [0, 3, 14, 17, 17]], // Route 118
  33: [[65, 67, 1, 5, 5], [65, 67, 10, 13, 13]], // Route 117
  238: [[28, 31, 44, 46, 46]], // Safari Zone: the rest house
  265: [[16, 22, 6, 17, 17], [17, 21, 5, 5, 5], [19, 19, 4, 4, 4]], // Battle Frontier: the Dome
  345: [[8, 24, 0, 14, 14], [9, 10, 15, 15, 15], [22, 23, 15, 15, 15], [36, 42, 36, 38, 38], [36, 37, 39, 40, 40], [41, 42, 39, 40, 40]], // Battle Frontier: the Tower, and the gate to the Palace with its open middle
};
/** Nobody can walk on a berry patch, but it is earth, not a thing that stands up. */
const BERRY_SOIL = 0xa0;
/** Doors on the row above the one the game marks as a door. Left out, they split their house in two. */
const DOOR_TOPS = 0x3df77c, DOOR_TOP = 0x281;
const TALL_GRASS = new Set([0x02, 0x03, 0x24]), CURRENTS = [0x50, 0x51, 0x52, 0x53], WATER = new Set([0x10, 0x11, 0x12, 0x13, 0x14, 0x15, ...CURRENTS]);
const FALLING = 0x13, FALLS_NEAR = 16, FOAM = 11;
const APART = 2, WALL = 2, WALL_H = WALL * 16, TALLEST_BUILDING = 9;
// The game draws people taller than doorways, and tilting the view flattens house fronts further. Outdoors, people shrink and fronts grow until they fit.
// The tilted camera squashes the floor, so people at full height would hide whoever stands one step behind them.
export const PEOPLE = 0.86;
const FRONT_H = WALL_H * 1.2, PERSON_H = 32, SEE_THROUGH = 0.36, CLEARING = 180;
/** The tiles with a round tree's tip, by the quarter of a square they fill. Every outdoor map uses the same two. */
const TREE_TIP = [0, 0, 0x20cd, 0x20cc].map((tile) => tile || -1);
/** Towns draw parts of their gym with their own squares, but all eight share this door. A gym's wide flat roof needs a taller front than a house to look its size. */
const GYM_DOOR = 0x1cd, LOCKED_GYM = 0x250, SOOTOPOLIS_SET = 0x3df83c, GYM_LIFT = 1.4, STANDING = new Set([0x003, 0x130, 0x131]), STEP = 3, GYM_ROOF = 48;
const CLIFF = [0x064, 0x0a3] as const, isRock = (id: number) => id >= CLIFF[0] && id <= CLIFF[1];
/** The plain rock around a cave mouth, which would pass for the wall beside a door. Small rocks in the sea are drawn together with the water around them, so they can only lie flat on it. */
const CAVE_MOUTH_ROCK = 0xa9, SEA_ROCKS = [0x150, 0x184] as const, SHARED_SQUARES = 512, isStone = (id: number) => isRock(id) || (id >= SEA_ROCKS[0] && id <= SEA_ROCKS[1]);
const raised = (z: number) => (z > 0 ? (z * FRONT_H) / WALL_H : z);
const DISTANCE = 420, SCALE = 4.4;
// Looking down shortens upright things; this gives them back most of their drawn height.
const STAND = 1.5;

type Kind = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; // flat, foliage, small object, building, room wall, furniture, empty space outside a room, fence, hedge
const OBJECT = 2, BUILDING = 3, ROOM_WALL = 4, FURNITURE = 5, VOID = 6, RAIL = 7, RAIL_H = 15, POST_GAP = 8, HEDGE = 8, HEDGE_H = 9, TALLEST_WALL = 3, TOP = 1, SIDE = 2, EVERYWHERE = 24, RARE = 4, HOT_SPRING = 0x28, ESCALATORS = new Set([0x6a, 0x6b]), DARK_CORNER = 24, SLANT = 6;
const ROOM_LIGHT = { sx: 2, sy: 3, shadow: 0.24 };
/** A map as a solid model needs it, measured in squares. The model reaches MARGIN squares past the map on every side. */
export interface Blueprint {
  key: string; left: number; top: number; wide: number; tall: number;
  /** The squares of the area itself, without the border it borrows from its neighbours. */
  width: number; height: number;
  /** The soft ground, FINE times as sharp as the game's, and everything that stands up, at the game's own size. */
  ground: HTMLCanvasElement; upright: HTMLCanvasElement;
  plants: { kind: 'tree' | 'sapling' | 'tuft' | 'flower' | 'bush'; x: number; z: number }[];
  houses: { x: number; top: number; end: number; front: number; eaves: number }[][];
  /** Signs and lamps stand as one picture. A hedge is one strip however far it runs, and a fence comes square by square. */
  props: { x: number; top: number; end: number; hedge?: boolean; rail?: { bar: readonly [number, number] | null; alone: boolean; on: boolean } }[];
  ledges: { x: number; z: number; dx: number; dz: number }[];
  /** How high the game says each square lies, and whether it is flat, free to slope, bare rock or water. */
  relief: { level: Float32Array; state: Uint8Array };
  swatches: Record<'lawn' | 'path', HTMLCanvasElement>;
  tree: HTMLCanvasElement | null;
  /** The game's own tall grass and flowers, without the ground behind them. */
  tuft: HTMLCanvasElement; flower: HTMLCanvasElement;
  /** A village up in the trees: its artwork alone, and the number of every square. */
  village: { sheet: HTMLCanvasElement; ids: Uint16Array; wood: number } | null;
  fountains: { x: number; z: number; art: HTMLCanvasElement }[];
}
/** A room as a solid model needs it. Every sheet is the whole map at the game's own size. */
export interface Interior {
  key: string; left: number; top: number; wide: number; tall: number;
  ground: HTMLCanvasElement; upright: HTMLCanvasElement; props: HTMLCanvasElement;
  walls: { x: number; top: number; end: number }[];
  /** A column of furniture: painted from `top`, standing on the squares from `start` to `end`. */
  pieces: { x: number; top: number; start: number; end: number; openLeft: boolean; openRight: boolean; upstanding: boolean; /** It stands on something as high as a desk. */ raised?: boolean; /** What stands on top of it, and where its picture is kept. */ holds?: { x: number; wide: number; foot: number; artX: number; artEnd: number }[] }[];
  /** Edges where the floor stops with nothing drawn beyond it. `turn` is 1 for a wall on the left. */
  sides: { x: number; z: number; turn: 1 | -1 }[];
  /** The squares with anything on them. */
  bounds: { left: number; right: number; top: number; bottom: number };
  high: number; tone: { r: number; g: number; b: number };
  /** Boxes measured by hand from the artwork: where each one's top begins, where its front begins, and where it meets the floor. */
  boxes: { left: number; right: number; top: number; seam: number; end: number }[];
  /** Squares holding a seat, a planter or a headboard, cut out of the floor they were painted on. */
  seats: { x: number; z: number }[];
}
/** What a square's height may do. */
export const FLAT = 1, SLOPES = 0, CRAG = 2, WET = 3;
/** The game counts heights from the sea at 1 and open ground at 3. */
const GROUND = 3, STEP_UP = 0.72, HIGHEST = 8, SEA_DROP = 0.12, TOWNS = new Set([1, 2]), MAP_KIND = 0x17;
/** The moving truck, in the artwork's own pixels. */
const TRUCK_LAYOUT = 237, TRUCK_BOXES = [[0, 16, 3, 14, 23], [16, 32, 8, 19, 24], [32, 64, 0, 12, 24], [0, 16, 24, 62, 71], [16, 32, 40, 52, 56], [16, 32, 56, 67, 71], [32, 48, 40, 62, 71], [48, 64, 56, 67, 71]] as const;
/** Beds and tables, which were painted from above. Nothing in the cartridge tells them from cupboards, so they are named here: the art each room is laid out with, then the front squares of each. */
const LYING: Record<number, readonly number[]> = {
  0x83df944: [0x232, 0x233, 0x234], 0x83dfaf4: [0x28b, 0x28c, 0x28d, 0x290, 0x291, 0x292], 0x83dfb6c: [0x2da, 0x2db], 0x83dfb84: [0x254, 0x255, 0x256, 0x257], 0x83dfb9c: [0x228, 0x229],
  0x83dfbfc: [0x223, 0x224, 0x22a], 0x83dfc2c: [0x219, 0x21a], 0x83dfc44: [0x258, 0x259, 0x25c, 0x25d, 0x279], 0x83dfd54: [0x220, 0x221], 0x83dfdcc: [0x269, 0x26e],
  0x83df8b4: [0x205, 0x221, 0x258, 0x259],
};
/** Squares behind a counter whose picture holds the thing by the wall and, half a square on, the counter itself. */
const BEHIND: Record<number, readonly number[]> = { 0x83df8b4: [0x207, 0x22a, 0x22b, 0x25b] }, ON_A_STAND: Record<number, readonly number[]> = { 0x83df8b4: [0x22a, 0x22b] };
/** The dark lines things are drawn with. Floors have none. */
const isInk = (c: number): boolean => c >>> 24 > 0 && (c & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + ((c >> 16) & 255) * 0.11 < 112, MOST_FEET = 12;
/** An open shelf can be the very colour of the wall behind it. Anything with straight sides keeps all that lies between them. Returns how many loose parts there are. */
function closeBoxes(own: Uint32Array, open: Uint8Array, wide: number): number {
  let parts = 0;
  const seen = new Uint8Array(open), tall = own.length / wide;
  for (let start = 0; start < own.length; start++) {
    if (seen[start]) continue;
    const part = [start];
    let left = wide, right = 0, top = tall, bottom = 0;
    seen[start] = 1;
    parts++;
    for (const k of part) {
      const x = k % wide, y = Math.floor(k / wide);
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const n = k + dy * wide + dx; if (x + dx >= 0 && x + dx < wide && n >= 0 && n < own.length && !seen[n]) { seen[n] = 1; part.push(n); } }
    }
    const inked = (x: number) => { let n = 0; for (let y = top; y <= bottom; y++) if (isInk(own[y * wide + x] ?? 0)) n++; return n >= (bottom - top + 1) * 0.6; };
    if (right - left < 11 || bottom - top < 11 || !(inked(left) || inked(left + 1)) || !(inked(right) || inked(right - 1))) continue;
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) open[y * wide + x] = 0;
  }
  return parts;
}
/** The nearest square of books, boxes, plants and machines that stand up though they are packed close behind one another, by room art. */
const PACKED: Record<number, readonly number[]> = {
  0x83dfb0c: [0x21c, 0x21d, 0x221, 0x228, 0x22e, 0x232, 0x242, 0x248, 0x24a, 0x258, 0x259, 0x29a], 0x83df8b4: [0x4, 0x2e2, 0x2e3], 0x83df89c: [0x22d], 0x83dfb6c: [0x29c, 0x2b3, 0x2c5, 0x34e, 0x3b7], 0x83dfc14: [0x22f],
};
/** Laptops, mugs and balls painted on desks and counters: left, right, top and bottom in the desk's picture, by the desk's far square. */
const ON_DESKS: Record<number, Record<number, readonly (readonly [number, number, number, number])[]>> = { 0x83dfb0c: { 0x230: [[2, 14, 0, 19], [5, 15, 27, 36]], 0x23b: [[2, 14, 0, 19], [1, 11, 27, 36]] }, 0x83df8b4: { 0x250: [[3, 15, 24, 36]], 0x251: [[1, 13, 24, 36]] } }, DESK_TOP = 23, WING_TOP = 14, CRUMBS = 4;
/** Seats, planters and headboards that are part of the floor's own picture, by the art each room is laid out with. */
const SEATS: Record<number, readonly number[]> = {
  0x83df89c: [0x2ba, 0x2c8], 0x83df8b4: [0x226, 0x234], 0x83df95c: [0x213, 0x216], 0x83df98c: [0x23d, 0x245], 0x83df9a4: [0x228, 0x230], 0x83df9bc: [0x21d, 0x225, 0x336, 0x361, 0x3a7],
  0x83dfaf4: [0x219, 0x21c, 0x221, 0x224, 0x261, 0x262, 0x2c0, 0x2c3], 0x83dfb0c: [0x239, 0x241, 0x249, 0x256, 0x257, 0x25e],
  0x83dfb6c: [0x22b, 0x22c, 0x234, 0x23c, 0x2dd, 0x2de, 0x2e1, 0x2e2, 0x344, 0x345, 0x3ae, 0x3af], 0x83dfb84: [0x226, 0x227], 0x83dfc44: [0x260, 0x261, 0x27c], 0x83dfc94: [0x228, 0x2bd, 0x2c5, 0x38e, 0x396],
  0x83dfcc4: [0x35d, 0x364, 0x36d], 0x83dfd0c: [0x2a3, 0x2a4, 0x2a5, 0x2a6], 0x83dfdb4: [0x22b, 0x233, 0x234, 0x235, 0x236, 0x237, 0x243], 0x83dfde4: [0x210, 0x211],
};
const TALL_GRASS_ID = 13, FLOWER_ID = 4, LEDGES = new Map([[0x38, [1, 0]], [0x39, [-1, 0]], [0x3a, [0, -1]], [0x3b, [0, 1]]] as const);
/** Fills a corner painted black beyond a slant with the plain wall: whatever colour each row has most of. */
function squareCorners(wall: CanvasRenderingContext2D, walls: Interior['walls']): void {
  for (const { x, top, end } of walls) {
    const tall = (end - top) * 16, art = wall.getImageData(x * 16, top * 16, 16, tall), dark = (i: number) => art.data[i + 3] === 255 && (art.data[i] ?? 0) + (art.data[i + 1] ?? 0) + (art.data[i + 2] ?? 0) < 24;
    if (walls.some((o) => o.x === x - 1) === walls.some((o) => o.x === x + 1) || (!dark(0) && !dark(60))) continue;
    const row = walls.filter((o) => o.top === top && o.end === end).map((o) => o.x), from = Math.min(...row) * 16, wide = (Math.max(...row) + 1) * 16 - from, whole = new Uint32Array(wall.getImageData(from, top * 16, wide, tall).data.buffer), out = new Uint32Array(art.data.buffer);
    for (let y = 0; y < tall; y++) {
      const seen = new Map<number, number>();
      for (const c of whole.subarray(y * wide, (y + 1) * wide)) seen.set(c, (seen.get(c) ?? 0) + 1);
      out.fill([...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0, y * 16, (y + 1) * 16);
    }
    wall.putImageData(art, x * 16, top * 16);
  }
}
/** Doorways and stairwells leave holes in a wall, which would repeat along the whole backdrop of a battle. Keeps the longest stretch without one. */
function wholeWall(from: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = from, px = new Uint32Array(from.getContext('2d')?.getImageData(0, 0, w, h).data.buffer ?? new ArrayBuffer(w * h * 4)), empty = (x: number, y: number) => { const c = px[y * w + x] ?? 0; return !(c >>> 24) || !(c & 0xe0e0e0); };
  // Where a dividing wall meets this one, the game paints only its plain white top.
  const blank = Array.from({ length: w }, (_, x) => { let y = 1; while (y < h && px[y * w + x] === px[x]) y++; return y > h * 0.5; }), divided = blank.filter(Boolean).length < w * 0.4;
  let best = { at: 0, wide: 0 };
  for (let x = 0, at = 0; x < w; x++) {
    let holes = 0;
    for (let y = 0; y < h; y++) if (empty(x, y)) holes++;
    if (holes > h * HOLED || (divided && blank[x])) at = x + 1;
    else if (x + 1 - at > best.wide) best = { at, wide: x + 1 - at };
  }
  if (best.wide === w || best.wide < 24) return from;
  const to = canvas(best.wide, h);
  to.getContext('2d')?.drawImage(from, -best.at, 0);
  return to;
}

/** True for a square of wall the game left black. */
function unpainted(wall: CanvasRenderingContext2D, x: number, y: number): boolean {
  const d = wall.getImageData(x * 16, y * 16, 16, 16).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 0 || (d[i] ?? 0) + (d[i + 1] ?? 0) + (d[i + 2] ?? 0) < 24) n++;
  return n > 60;
}
function steadySquares({ u32, wram, rom }: Memory): (v: number) => number {
  const layout = (u32[(wram + MAP_HEADER) >> 2] ?? 0) - 0x08000000 + rom;
  return steady((u32[(layout + 20) >> 2] ?? 0) - 0x08000000);
}
interface Plan { village: boolean; key: string; settled: boolean; kind: Uint8Array; floor: number; wall: number; cornered: boolean; lifted: Uint8Array; gym: Uint8Array; afloat: Uint8Array; sea: number; lawn: number; front: Int16Array; eaves: Int16Array; beneath: Uint16Array; leafy: (id: number) => boolean }
interface Item { foot: number; draw: (g: CanvasRenderingContext2D) => void; shade?: (g: CanvasRenderingContext2D) => void; hides?: (x: number, y: number) => boolean; house?: { c: number; from: number; to: number }; body?: () => [number, number] }

interface Artwork { ground: HTMLCanvasElement; solid: HTMLCanvasElement; props: HTMLCanvasElement; dark: HTMLCanvasElement }
interface Glow { x: number; y: number; z: number }
interface Scene { soft: boolean; room: boolean; art: Artwork; items: Item[]; originX: number; originY: number }
interface Lens { sin: number; cos: number; stand: number; scale: number; x: number; y: number; panX: number; distance: number }

const lens = (degrees: number, stand: number, scale: number, y: number, distance = DISTANCE): Lens => ({ sin: Math.sin((degrees * Math.PI) / 180), cos: Math.cos((degrees * Math.PI) / 180), stand, scale, x: 480, y, panX: 0, distance });
const WALKING = lens(54, STAND, SCALE, 350), STROLLING = lens(46, 1.34, 4.7, 372, 310);
const WOOD = 0xa6, OBJECTS = 0x37350, OBJECT_SIZE = 0x24, OBJECT_COUNT = 16, PLAYER = 0x10000, ALOFT = 4;
const SHADE = 4, HAZE = 0.32;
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
/** Pieces of ground held on to while a map is drawn. Phones have little room for pictures, but a piece let go at once may not have been copied yet. */
const PIECES_KEPT = 2;
const canvas = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height });
const artwork = (): Artwork => ({ ground: canvas(TW, TH), solid: canvas(TW, TH), props: canvas(TW, TH), dark: canvas(TW, TH) });

const SHALLOWS = 0x17, DIVES = [0x11, 0x12];
export class World {
  private art = artwork();
  private stored: Stored | null = null;
  private readonly arena = new Arena();
  private place: Place | null = null;
  private lens: Lens = WALKING;
  private readonly sprite = canvas(64, 64);
  private readonly shadows = canvas(960, 640);
  private readonly softShadows = canvas(960 / SHADE, 640 / SHADE);
  private readonly meadow = new Meadow();
  private turf = canvas(TW * FINE, TH * FINE);
  private turfKey = '';
  private glows: Glow[] = [];
  private readonly indexes = new Map<number, Uint16Array>();
  private readonly clear = new Map<number, boolean>();
  private indexed = 0;
  private readonly veil = canvas(960, 640);
  private hiddenAt = 0;
  private plan: Plan | null = null;
  private arrived = { key: '', at: 0 };
  private m!: Memory;
  private colours: Uint32Array = new Uint32Array(512);

  /** Map pixels, measured from the hero's feet, to picture pixels. */
  private at(x: number, y: number, z: number): [number, number, number] {
    const { sin, cos, stand, scale, panX, x: cx, y: cy, distance } = this.lens, s = (scale * distance) / Math.max(40, distance - y * cos - z * sin);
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

  private fountain(id: number): boolean { return isFountain(this.tileset(id).set - this.m.rom, id); }

  /** True when the square's upper half is drawn in front of people, such as a roof edge they can walk behind. */
  private overhead(id: number): boolean {
    const { set, index } = this.tileset(id);
    return (this.m.u16[((this.m.u32[(set + 16) >> 2] ?? 0) - 0x08000000 + this.m.rom + index * 2) >> 1] ?? 0) >> 12 === 0;
  }

  /** Draws one 16 by 16 map square; layer 0 is the ground half, layer 1 the half drawn above it. */
  private square(id: number, layer: 0 | 1, out: Uint32Array, ox: number, oy: number, without?: Uint8Array): number {
    const { u8, u16, u32, rom, vram, stored } = this.m, { set, index } = this.tileset(id), art = stored?.tiles ?? u8, first = stored ? 0 : vram;
    const table = (u32[(set + 12) >> 2] ?? 0) - 0x08000000 + rom + index * 16 + layer * 8;
    const kind = this.shoal.size ? this.behaviour(id) : 0, shoal = kind === SHALLOWS || (WATER.has(kind) && !DIVES.includes(kind));
    let drawn = 0;
    for (let q = 0; q < 4; q++) {
      const entry = u16[(table + q * 2) >> 1] ?? 0;
      if (this.tipless && layer && entry === TREE_TIP[q]) continue;
      const tile = first + (entry & 0x3ff) * 32, bank = (entry >> 12) << 4;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const tx = entry & 0x400 ? 7 - x : x, ty = entry & 0x800 ? 7 - y : y, pair = art[tile + ty * 4 + (tx >> 1)] ?? 0, c = tx & 1 ? pair >> 4 : pair & 15;
        if (!c || without?.[bank | c]) continue;
        out[(oy + (q >> 1) * 8 + y) * TW + ox + (q & 1) * 8 + x] = (shoal && this.shoal.get(this.colours[bank | c] ?? 0)) || (this.colours[bank | c] ?? 0);
        drawn++;
      }
    }
    return drawn;
  }

  /** The game paints shallow sea a flat grey, which looks like concrete from the side. While painting, those greys become clear water over sand. Everything that judges a square by its colours still sees the game's own. */
  private shoal = new Map<number, number>();

  private clearShoals(plan: Plan, map: MapView): void {
    const counts = new Map<number, number>(), px = new Uint32Array(TW * 16);
    for (let i = 0; i < plan.kind.length; i++) {
      const v = this.cell(map, i % map.width, Math.floor(i / map.width)), id = v & 0x3ff;
      if (!(v & 0xc00) && this.behaviour(id) === SHALLOWS) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const usual = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (usual === undefined) return;
    this.square(usual, 0, px, 0, 0);
    this.square(usual, 1, px, 0, 0);
    for (const c of new Set(px)) {
      const r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
      if (c && Math.max(r, g, b) - Math.min(r, g, b) <= 70 && r + g + b >= 330) this.shoal.set(c, ((c & 0xff000000) | (Math.min(255, Math.round(b * 1.08)) << 16) | (Math.min(255, Math.round(g * 1.12)) << 8) | Math.round(r * 0.44)) >>> 0);
    }
  }

  /** Set while drawing trees whole, so the squares behind them leave out the tips painted over them. */
  private tipless = false;

  /** True when a small tree is painted over ground of its own, not over more trees. */
  private standsClear(id: number): boolean {
    const known = this.clear.get(id);
    if (known !== undefined) return known;
    const above = new Uint32Array(TW * 16), below = new Uint32Array(TW * 16), leaves = new Set<number>();
    let clear = this.square(id, 1, above, 0, 0) > 0;
    this.square(id, 0, below, 0, 0);
    for (const c of above) if (c) leaves.add(c);
    clear &&= below.filter((c) => leaves.has(c)).length < 24;
    this.clear.set(id, clear);
    return clear;
  }

  /** The colour numbers of a whole square, which stay the same while the game fades. */
  private numbers = (id: number): Uint16Array => {
    const known = this.indexes.get(id);
    if (known) return known;
    const { u8, u16, u32, rom, vram, stored } = this.m, { set, index } = this.tileset(id), art = stored?.tiles ?? u8, first = stored ? 0 : vram, out = new Uint16Array(256);
    for (let n = 0; n < 8; n++) {
      const entry = u16[((u32[(set + 12) >> 2] ?? 0) - 0x08000000 + rom + index * 16 + n * 2) >> 1] ?? 0, tile = first + (entry & 0x3ff) * 32, bank = (entry >> 12) << 4, q = n & 3;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const tx = entry & 0x400 ? 7 - x : x, ty = entry & 0x800 ? 7 - y : y, pair = art[tile + ty * 4 + (tx >> 1)] ?? 0, c = tx & 1 ? pair >> 4 : pair & 15;
        if (c) out[((q >> 1) * 8 + y) * 16 + (q & 1) * 8 + x] = bank | c;
      }
    }
    this.indexes.set(id, out);
    return out;
  };

  private cell(map: MapView, x: number, y: number): number {
    const { u16, u32, wram, rom } = this.m, inside = x >= 0 && y >= 0 && x < map.width && y < map.height;
    const v = inside ? u16[(wram + map.data + (y * map.width + x) * 2) >> 1] ?? 0 : UNDEFINED;
    // The whole value counts. Sootopolis has a real floor whose number is the same as the mark for no square at all.
    if (v !== UNDEFINED) return v;
    // Past the map's edge the game repeats a two by two pattern, usually trees or water.
    const layout = (u32[(wram + MAP_HEADER) >> 2] ?? 0) - 0x08000000 + rom, border = (u32[(layout + 8) >> 2] ?? 0) - 0x08000000 + rom;
    return (u16[(border >> 1) + ((x + 1) & 1) + ((y + 1) & 1) * 2] ?? 0) | 0xc00;
  }

  /** Sorts the whole map once, so nothing changes shape as it scrolls into view. */
  private survey(map: MapView, room: boolean): Plan { const work = this.surveying(map, room); for (;;) { const step = work.next(); if (step.done) return step.value; } }

  private *surveying(map: MapView, room: boolean): Generator<undefined, Plan, undefined> {
    const steady = steadySquares(this.m);
    let sum = 0;
    for (let i = 0; i < map.width * map.height; i += 3) sum = (sum * 31 + steady(this.m.u16[(this.m.wram + map.data + i * 2) >> 1] ?? 0)) | 0;
    const key = `${this.m.u32[(this.m.wram + MAP_HEADER) >> 2]}:${sum}`;
    const now = performance.now();
    if (this.arrived.key !== key) this.arrived = { key, at: now };
    else if (this.plan?.key === key && this.plan.settled) return this.plan;
    // Doors fade in from black, so sort the map by the game's unfaded colours and keep checking until it has finished loading.
    const shown = this.colours;
    this.colours = this.unfaded();
    this.pieces.clear();
    this.indexes.clear();
    this.clear.clear();
    this.meadow.forgetSaplings();
    const sorted = yield* this.sort(map, room, key);
    this.plan = { ...sorted, settled: now - this.arrived.at > SETTLE_MS };
    this.colours = shown;
    return this.plan;
  }

  private sapling(id: number): boolean { return this.meadow.isSapling(id, this.numbers) || (id >= 512 && hasForest(this.tileset(id).set - this.m.rom, id)); }
  private treetop(id: number): boolean { return id >= 512 && isTreetop(this.tileset(id).set - this.m.rom, id); }

  /** Drops everything worked out from the last game's memory. */
  forget(): void { this.pieces.clear(); this.plan = null; this.place = null; this.arrived = { key: '', at: 0 }; }

  private unfaded(): Uint32Array {
    if (this.m.stored) return this.m.stored.colours;
    const out = new Uint32Array(512), at = (this.m.wram + UNFADED_COLOURS) >> 1;
    for (let i = 0; i < 512; i++) {
      const c = this.m.u16[at + i] ?? 0;
      out[i] = 0xff000000 | (((c >> 10) & 31) << 19) | (((c >> 5) & 31) << 11) | ((c & 31) << 3);
    }
    return out;
  }

  private *sort(map: MapView, room: boolean, key: string): Generator<undefined, Omit<Plan, 'settled'>, undefined> {
    const { width: w, height: h } = map, kind = new Uint8Array(w * h), solid = new Uint8Array(w * h), door = new Uint8Array(w * h), walkable = new Map<number, number>(), waters = new Map<number, number>();
    let village = false;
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
    if (room) return { village: false, key, leafy, gym: new Uint8Array(w * h), afloat: new Uint8Array(w * h), sea: 0, lawn: 0, front: new Int16Array(w * h), eaves: new Int16Array(w * h), beneath: new Uint16Array(w * h), ...this.surveyRoom(map) };
    for (let i = 0; i < w * h; i++) {
      if (i % 400 === 399) yield;
      const v = this.cell(map, i % w, Math.floor(i / w)), id = v & 0x3ff, b = this.behaviour(id), sapling = this.sapling(id);
      // Worked out now, while the map has its unfaded colours.
      if (sapling) this.standsClear(id);
      if (this.treetop(id)) { village = true; continue; }
      door[i] = DOORS.has(b) ? 1 : 0;
      solid[i] = door[i] || (v & 0xc00 && b !== BERRY_SOIL && !(b >= 0x38 && b <= 0x3f)) || (id === DOOR_TOP && this.tileset(id).set - this.m.rom === DOOR_TOPS) ? 1 : 0;
      if (!solid[i] && !CURRENTS.includes(b)) { const seen = WATER.has(b) ? waters : walkable; seen.set(id, (seen.get(id) ?? 0) + 1); }
      else kind[i] = !door[i] && (sapling || isHighlandTree(this.tileset(id).set - this.m.rom, id) || (leafy(id) && !isRock(id))) ? 1 : 0;
    }
    yield;
    for (let i = 0; i < w * h; i++) {
      const id = this.cell(map, i % w, Math.floor(i / w)) & 0x3ff;
      if (isHedge(this.tileset(id).set - this.m.rom, id)) kind[i] = HEDGE;
      else if (solid[i] && !door[i] && this.railing(id)) kind[i] = RAIL;
    }
    const seen = new Uint8Array(w * h), groups: { group: number[]; hasDoor: boolean }[] = [], idAt = (i: number) => this.cell(map, i % w, Math.floor(i / w)) & 0x3ff;
    for (let start = 0; start < w * h; start++) {
      if (!solid[start] || kind[start] === 1 || (kind[start] ?? 0) >= RAIL || seen[start]) continue;
      const group = [start];
      seen[start] = 1;
      let hasDoor = false;
      for (let n = 0; n < group.length; n++) {
        const i = group[n] as number, x = i % w;
        if (door[i]) hasDoor = true;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
          if (j >= 0 && j < w * h && solid[j] && kind[j] !== 1 && (kind[j] ?? 0) < RAIL && !seen[j]) { seen[j] = 1; group.push(j); }
        }
      }
      groups.push({ group, hasDoor });
    }
    yield;
    // Cliffs and fences often touch a building. Their squares also turn up away from any door, or all over the map.
    const scenery = new Set<number>(), uses = new Map<number, number>(), apart = new Map<number, number>();
    for (let i = 0; i < w * h; i++) if (solid[i] && kind[i] === 1) uses.set(idAt(i), (uses.get(idAt(i)) ?? 0) + 1);
    for (const { group, hasDoor } of groups) for (const i of group) {
      const id = idAt(i);
      uses.set(id, (uses.get(id) ?? 0) + 1);
      if (!hasDoor) apart.set(id, (apart.get(id) ?? 0) + 1);
    }
    scenery.add(CAVE_MOUTH_ROCK);
    // The game walls off some stretches of sea. Those must never be built up with the houses on the shore.
    for (const [id, n] of uses) if ((id < SHARED_SQUARES && WATER.has(this.behaviour(id))) || isRock(id) || n >= EVERYWHERE || (apart.get(id) ?? 0) * 2 > n) scenery.add(id);
    const bricks = new Set<number>(), gym = new Uint8Array(w * h);
    for (const { group, hasDoor } of groups.sort((a, b) => Number(b.hasDoor) - Number(a.hasDoor))) {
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
          // When the cliff runs under both columns, the building simply stands on it.
          const below = (k: number) => own.has(k + w) && own.has(k + 2 * w) && scenery.has(idAt(k + 2 * w)), onward = below(end) && own.has(end + 3 * w) && !below(foot);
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
      // A wall running up behind one edge of a building is not part of its roof.
      for (const i of [...members]) {
        if (members.has(i - w)) continue;
        for (const [inner, outer] of [[1, -1], [-1, 1]] as const) {
          let k = i;
          while (members.has(k) && !members.has(k + inner)) k += w;
          if (!members.has(k) || (k - i) / w < STEP || Array.from({ length: (k - i) / w }, (_, n) => members.has(i + n * w + outer)).some(Boolean)) continue;
          for (let j = i; j < k; j += w) members.delete(j);
          break;
        }
      }
      const lifted = [...members].filter((i) => idAt(i) === GYM_DOOR || (idAt(i) === LOCKED_GYM && this.tileset(LOCKED_GYM).set - this.m.rom === SOOTOPOLIS_SET));
      for (const i of lifted) {
        if (gym[i]) continue;
        gym[i] = 1;
        for (const j of [i - 1, i + 1, i - w, i + w]) if (members.has(j)) lifted.push(j);
      }
      for (const i of members) bricks.add(idAt(i));
      // A block nobody can enter is still a building when it is made of the same bricks as its neighbours.
      if (!hasDoor && group.filter((i) => bricks.has(idAt(i))).length > group.length * 0.8) for (const i of group) members.add(i);
      for (const part of [members, new Set(group.filter((i) => !members.has(i)))]) for (const i of part) {
        if (part.has(i - w)) continue;
        let tall = 1;
        while (part.has(i + tall * w)) tall++;
        const built = part === members, cave = built && own.has(i - w);
        const type: Kind = built && tall > WALL && tall <= TALLEST_BUILDING ? 3 : tall <= 2 && !cave ? 2 : 0;
        for (let k = 0; k < tall; k++) kind[i + k * w] = type;
      }
      this.settleSteps(kind, new Set(group.filter((i) => !members.has(i))), w, idAt);
    }
    // A single file of green squares is no building, whatever it is made of.
    for (let i = 0; i < w * h; i++) {
      let end = i;
      if (kind[i - w] !== BUILDING) while (kind[end] === BUILDING && kind[end - 1] !== BUILDING && kind[end + 1] !== BUILDING && leafy(idAt(end))) end += w;
      if (kind[end] !== BUILDING) for (let k = i; k < end; k += w) kind[k] = 1;
    }
    for (const [left, right, top, bottom, cliff] of DOORLESS[this.m.u16[(this.m.wram + MAP_HEADER + LAYOUT_ID) >> 1] ?? 0] ?? []) {
      for (let y = top; y <= cliff; y++) kind.fill(y <= bottom ? BUILDING : 0, (y + BORDER) * w + left + BORDER, (y + BORDER) * w + right + BORDER + 1);
    }
    const floor = [...walkable].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
    yield;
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
    yield;
    // Roof edges people can walk behind are walkable squares, so add them back onto the building below them.
    const scrap = new Uint32Array(TW * 16), roofs = new Map<number, boolean>();
    // Leaves hang over the squares behind them too, and would grow on the roof.
    const roofed = (id: number) => {
      let known = roofs.get(id);
      if (known !== undefined) return known;
      scrap.fill(0);
      const drawn = this.overhead(id) && this.square(id, 1, scrap, 0, 0) > 0, own = scrap.filter((c) => c >>> 24), green = own.filter((c) => ((c >> 8) & 255) > (c & 255) * 1.1 && ((c >> 8) & 255) > ((c >> 16) & 255) * 1.1).length;
      known = drawn && green < own.length * 0.6;
      roofs.set(id, known);
      return known;
    };
    for (let i = w * (h - 1) - 1; i >= 0; i--) {
      const id = this.cell(map, i % w, Math.floor(i / w)) & 0x3ff;
      if (!solid[i] && kind[i + w] === BUILDING && roofed(id)) kind[i] = BUILDING;
      // Lamp heads and tall signs overhang the square behind them.
      if (!solid[i] && !this.treetop(id) && kind[i] === 0 && kind[i + w] === OBJECT && solid[i + w] && !this.meadow.isFlower(id) && this.overhead(id) && this.square(id, 1, scrap, 0, 0) > 0) kind[i] = OBJECT;
    }
    // A doorway two squares tall is open all the way down, which would leave a hole in the front of its building.
    const walled = (i: number) => (kind[i] === 0 || kind[i] === OBJECT) && i % w > 0 && i % w < w - 1 && kind[i - 1] === BUILDING && kind[i + 1] === BUILDING;
    for (let i = w; i < w * (h - 1); i++) if (kind[i - w] === BUILDING && walled(i) && walled(i + w) && kind[i + 2 * w] !== BUILDING) kind[i] = kind[i + w] = BUILDING;
    // Water lies flat, unless a roof behind is drawn over it. The tip of a rock lies flat with the rock.
    const sunken = (i: number) => WATER.has(this.behaviour(idAt(i))) && (idAt(i) < SHARED_SQUARES || !this.overhead(idAt(i))), tip = (i: number) => !solid[i] && isStone(idAt(i + w));
    for (let i = 0; i < w * h; i++) if (kind[i] === OBJECT && (liesFlat(this.tileset(idAt(i)).set - this.m.rom, idAt(i)) || sunken(i) || tip(i) || isStone(idAt(i)))) kind[i] = 0;
    return { village, key, kind, floor, leafy, wall: 0, cornered: false, lifted: new Uint8Array(w * h), gym, afloat, sea, lawn, front: this.fronts(kind, w, h), eaves: this.eaves(w, h), beneath: new Uint16Array(w * h) };
  }

  /** Short steps in a tall cliff lie with the rest of it. Stood up on their own they would look like boxes. */
  private settleSteps(kind: Uint8Array, part: Set<number>, w: number, idAt: (i: number) => number): void {
    const step = (i: number) => part.has(i) && kind[i] === OBJECT && !STANDING.has(idAt(i)), cliff = (i: number) => part.has(i) && kind[i] === 0, rock = (i: number) => isRock(idAt(i));
    for (let changed = true; changed;) {
      changed = false;
      for (const i of part) {
        if (!step(i) || step(i - 1)) continue;
        let end = i + 1;
        while (step(end)) end++;
        if (end - i > STEP || !(cliff(i - 1) || cliff(end) || rock(i))) continue;
        for (let j = i; j < end; j++) for (const by of [-w, w]) for (let k = j; k === j || step(k); k += by) kind[k] = 0;
        changed = true;
      }
    }
  }

  /** Where the wall of a tall building starts, for its squares, or 0 for the usual two rows of wall. */
  private eaves(w: number, h: number): Int16Array {
    const out = new Int16Array(w * h), header = (this.m.wram + MAP_HEADER + LAYOUT_ID) >> 1;
    for (const [left, right, top, bottom, wall] of TOWERS[this.m.u16[header] ?? 0] ?? []) {
      for (let y = top; y <= bottom; y++) out.fill(wall + BORDER, (y + BORDER) * w + left + BORDER, (y + BORDER) * w + right + BORDER + 1);
    }
    return out;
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
  private surveyRoom(map: MapView): { kind: Uint8Array; floor: number; wall: number; cornered: boolean; lifted: Uint8Array } {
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
      if (outside || v === UNDEFINED || isEmpty(id)) kind[i] = VOID;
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
      // A stairway cuts a gap in the wall, so its short column does not count when most of the wall is taller.
      const taller = span.filter(([, run]) => run > 1), measured = taller.length * 2 > span.length ? taller : span;
      const base = Math.min(...measured.map(([i, run]) => Math.floor(i / w) + Math.min(run, TALLEST_WALL)));
      for (const [i] of span) {
        for (let k = i; Math.floor(k / w) < base; k += w) kind[k] = ROOM_WALL;
        wall = Math.max(wall, base - Math.floor(i / w));
      }
    }
    // Where nobody can reach the back wall, the game leaves it open to walk on. Its squares are never used again on the floor below.
    if (tops.length < 3) {
      wall = 0;
      const first = kind.findIndex((k) => k !== VOID), top = Math.floor(first / w), rowIds = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => y * w + x).filter((i) => kind[i] !== VOID).map((i) => this.cell(map, i % w, y) & 0x3ff));
      for (let rows = TALLEST_WALL; rows > 1 && first >= 0 && !wall; rows--) {
        const back = new Set(rowIds.slice(top, top + rows).flat());
        if ((rowIds[top + rows]?.length ?? 0) < 4 || rowIds.slice(top + rows).some((ids) => ids.some((id) => back.has(id)))) continue;
        for (let i = top * w; i < (top + rows) * w; i++) if (kind[i] !== VOID) kind[i] = ROOM_WALL;
        wall = rows;
      }
    }
    const floor = [...walkable].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
    /** How much of a square is black, and how much more of its outer edge is than its inner one. */
    const darkness = (i: number, outerLeft: boolean) => {
      scratch.fill(0);
      for (const layer of [0, 1] as const) this.square(this.cell(map, i % w, Math.floor(i / w)) & 0x3ff, layer, scratch, 0, 0);
      const column = (x: number) => Array.from({ length: 16 }, (_, y) => ((scratch[y * TW + x] ?? 0) & 0xf0f0f0 ? 0 : 1)).reduce<number>((a, b) => a + b, 0);
      const across = Array.from({ length: 16 }, (_, x) => column(x)), first = across[0] ?? 0, last = across[15] ?? 0;
      return { total: across.reduce((a, b) => a + b, 0), slant: outerLeft ? first - last : last - first };
    };
    // Some rooms paint slanted side walls into their corners, with black beyond the slant. Those need no walls of ours.
    const columns = Array.from({ length: w * h }, (_, i) => i).filter((i) => kind[i] !== VOID).map((i) => i % w), slants = new Set<number>();
    const west = Math.min(...columns), east = Math.max(...columns);
    for (let i = 0; i < w * h; i++) {
      const outer = kind[i - 1] === VOID || kind[i + 1] === VOID;
      if (!outer || (kind[i] !== ROOM_WALL && kind[i] !== FURNITURE)) continue;
      const { total, slant } = darkness(i, kind[i - 1] === VOID);
      if (total <= DARK_CORNER || slant < SLANT) continue;
      if (kind[i] === ROOM_WALL && kind[i - w] === VOID) slants.add(i % w);
      if (kind[i] === FURNITURE && kind[i + w] === VOID) kind[i] = 0;
    }
    const cornered = slants.has(west) && slants.has(east);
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
    // Only one square of an escalator is solid, so standing it up would tear it apart. People ride it lying flat.
    for (let i = 0; i < w * h; i++) {
      if (!ESCALATORS.has(this.behaviour(this.cell(map, i % w, Math.floor(i / w)) & 0x3ff))) continue;
      for (const j of [i - w - 1, i - w, i - w + 1, i - 1, i, i + 1, i + w - 1, i + w, i + w + 1]) { if (kind[j] === FURNITURE) kind[j] = 0; if (kind[j] === 0) lifted[j] = 0; }
    }
    return { kind, floor, wall, cornered, lifted };
  }

  render(g: CanvasRenderingContext2D, memory: Memory, colours: Uint32Array, map: MapView, actors: Actor[], sun: Light, room: boolean, sea: { water: Water; lit: number; now: number } | null, soft = false): void {
    this.m = memory;
    this.colours = colours;
    this.lens = soft ? STROLLING : WALKING;
    const light = room ? { ...sun, ...ROOM_LIGHT } : sun;
    const scene = this.build(this.art, map, light, room, soft), climbed = soft && this.plan?.village ? this.climb(map, actors) : actors, high = climbed.find((a) => a.hero)?.z ?? 0;
    // The camera climbs with the hero, so the deck underfoot stays where the ground was.
    if (high) this.lens = { ...this.lens, y: this.lens.y + high * this.lens.cos * this.lens.stand * this.lens.scale };
    this.paint(g, scene, climbed, light, sea && (() => {
      if (sea.water !== 'calm') this.whitecaps(g, map, sea.water, sea.now);
      this.falls(g, memory, colours, map, (x, y) => this.at(x - 120, y - 88, 0), sea.lit, sea.now);
    }));
  }

  /** Changes whenever the map or anything on it does. */
  mapKey(memory: Memory, map: MapView): string {
    const steady = steadySquares(memory);
    let sum = 0;
    for (let i = 0; i < map.width * map.height; i++) sum = (Math.imul(sum, 31) + steady(memory.u16[(memory.wram + map.data + i * 2) >> 1] ?? 0)) | 0;
    return `${memory.u32[(memory.wram + MAP_HEADER) >> 2]}:${sum}`;
  }

  /** Sorts a whole outdoor map into ground, plants, houses and objects, using the cartridge's own artwork so a fading screen changes nothing. */
  blueprint(memory: Memory, map: MapView): Blueprint {
    const work = this.draft(memory, map);
    for (;;) { const step = work.next(); if (step.done) return step.value; }
  }

  /** The same in short steps, so it can be spread over many pictures. */
  *draft(memory: Memory, map: MapView): Generator<undefined, Blueprint, undefined> {
    const sheets: HTMLCanvasElement[] = [];
    let made: Blueprint | null = null;
    try { return made = yield* this.drafting(memory, map, sheets); } finally {
      // The player may turn round before it is done. Phones allow only so much picture memory and are slow to take it back by themselves.
      for (const c of sheets) if (c !== made?.ground && c !== made?.upright) c.width = c.height = 0;
      if (!made) { this.turf = canvas(TW * FINE, TH * FINE); this.turfKey = ''; this.unlit = false; }
    }
  }

  private *drafting(memory: Memory, map: MapView, sheets: HTMLCanvasElement[]): Generator<undefined, Blueprint, undefined> {
    this.m = memory;
    const stored = this.fromCartridge();
    this.m = { ...memory, stored };
    this.colours = stored.colours;
    yield;
    const plan = yield* this.surveying(map, false), { width: w, height: h } = map, left = -MARGIN, top = -MARGIN, wide = w + MARGIN * 2, tall = h + MARGIN * 2;
    plan.settled = true;
    const ground = canvas(wide * 16 * FINE, tall * 16 * FINE), upright = canvas(wide * 16, tall * 16), g = ground.getContext('2d'), u = upright.getContext('2d', { willReadFrequently: true });
    if (g) g.imageSmoothingEnabled = false;
    this.unlit = true;
    sheets.push(ground, upright);
    for (let y = 0; y < tall; y += ROWS) for (let x = 0; x < wide; x += COLS) {
      // An iPhone copies one canvas to another a little later than it is asked to. A piece painted over in the meantime would leave the next piece's ground here, so each has canvases of its own.
      const here = { ...map, heroX: left + x - BORDER + LEFT, heroY: top + y - BORDER + UP }, art = artwork();
      this.turf = canvas(TW * FINE, TH * FINE);
      this.turfKey = '';
      sheets.push(this.turf, art.ground, art.solid, art.props, art.dark);
      yield* this.tilling(here, plan);
      yield;
      this.build(art, here, { tint: [255, 255, 255], dark: 0, shadow: 0, sx: 0, sy: 0, lamp: 0 }, false, true);
      yield;
      g?.drawImage(this.turf, x * 16 * FINE, y * 16 * FINE);
      g?.drawImage(art.ground, x * 16 * FINE, y * 16 * FINE, TW * FINE, TH * FINE);
      u?.drawImage(art.solid, x * 16, y * 16);
      yield;
      if (sheets.length > 2 + PIECES_KEPT * 5) for (const c of sheets.splice(2, 5)) c.width = c.height = 0;
    }
    this.turf = canvas(TW * FINE, TH * FINE);
    this.unlit = false;
    const id = (x: number, y: number) => this.cell(map, x, y) & 0x3ff, inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h, kind = (x: number, y: number): number => (inside(x, y) ? plan.kind[y * w + x] ?? 0 : plan.leafy(id(x, y)) ? 1 : 0);
    const plants: Blueprint['plants'] = [], props: Blueprint['props'] = [], ledges: Blueprint['ledges'] = [], houses: Blueprint['houses'] = [], { meadow } = this;
    for (let y = top; y < top + tall; y++) for (let x = left; x < left + wide; x++) {
      if (x === left && (y - top) % 12 === 11) yield;
      const own = id(x, y), root = meadow.rooted(own, id(x - 1, y), id(x, y + 1)), wooded = kind(x, y) === 1, way = LEDGES.get(this.behaviour(own) as 0x38);
      if (way) ledges.push({ x, z: y, dx: way[0], dz: way[1] });
      if (root) plants.push({ kind: 'tree', x: x + root.middle, z: y + root.foot - 0.5 });
      else if (this.sapling(own)) { if (wooded || !(this.sapling(id(x, y + 1)) && kind(x, y + 1) === 1)) plants.push({ kind: 'sapling', x: x + 0.5, z: y + 0.6 }); }
      else if (meadow.isTuft(own)) plants.push({ kind: 'tuft', x: x + 0.5, z: y + 0.5 });
      else if (meadow.isFlower(own)) plants.push({ kind: 'flower', x: x + 0.5, z: y + 0.5 });
      else if (wooded && !meadow.isTreePart(own) && !meadow.isLedge(own) && !meadow.isPlain(own, this.numbers)) plants.push({ kind: 'bush', x: x + 0.5, z: y + 0.5 });
      if (kind(x, y) === RAIL) {
        const piece = this.railing(own), below = kind(x, y + 1) === RAIL;
        props.push({ x, top: y, end: y + 1, rail: { bar: piece?.style === 'panel' ? piece.bar : null, alone: piece?.alone ?? false, on: below } });
        continue;
      }
      if (![OBJECT, HEDGE].includes(kind(x, y)) || kind(x, y - 1) === kind(x, y)) continue;
      let end = y + 1;
      while (kind(x, end) === kind(x, y)) end++;
      props.push({ x, top: y, end, ...(kind(x, y) === HEDGE ? { hedge: true } : {}) });
    }
    const fountains: Blueprint['fountains'] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (id(x, y) === FOUNTAIN_FIRST && this.fountain(id(x, y))) fountains.push({ x, z: y, art: this.picture([0, 1, 2].map((r) => [0, 1, 2].map((c) => id(x + c, y + r)))) });
    yield;
    const relief = this.heights(map, plan, left, top, wide, tall, kind);
    yield;
    const seen = new Uint8Array(w * h);
    for (let start = 0; start < w * h; start++) {
      if (seen[start] || plan.kind[start] !== BUILDING) continue;
      const squares = [start];
      seen[start] = 1;
      for (const i of squares) for (const j of [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w]) if (plan.kind[j] === BUILDING && !seen[j]) { seen[j] = 1; squares.push(j); }
      const columns = [...new Set(squares.map((i) => i % w))].sort((a, b) => a - b).map((x) => {
        const rows = squares.filter((i) => i % w === x).map((i) => Math.floor(i / w)), end = Math.max(...rows) + 1, front = plan.front[(end - 1) * w + x] || end;
        return { x, top: Math.min(...rows), end, front, eaves: plan.eaves[(end - 1) * w + x] || front - WALL };
      });
      // Two houses can touch. Where the roof and the foot both step the same way, another house begins.
      let from = 0;
      columns.forEach((c, n) => {
        const before = columns[n - 1], top = before ? c.top - before.top : 0, foot = before ? c.end - before.end : 0;
        if (Math.min(Math.abs(top), Math.abs(foot)) >= APART && top * foot > 0) { houses.push(columns.slice(from, n)); from = n; }
      });
      houses.push(columns.slice(from));
    }
    yield;
    const village = plan.village ? this.hang(id, left, top, wide, tall) : null;
    yield;
    const lifted = (from: number) => {
      const image = new ImageData(16, 16), to = canvas(16, 16), px = new Uint32Array(image.data.buffer);
      const paints = this.numbers(from), open = [...paints.keys()].filter((i) => i < 16 || i % 16 === 0 || i % 16 === 15), outside = new Set<number>();
      // Light leaves share a colour with the lawn, so only lawn that reaches in from the edge is left out.
      while (open.length) {
        const i = open.pop() as number;
        if (i < 0 || i > 255 || outside.has(i) || !(meadow.ground[paints[i] ?? 0] || !paints[i])) continue;
        outside.add(i);
        open.push(i - 16, i + 16, ...(i % 16 ? [i - 1] : []), ...(i % 16 < 15 ? [i + 1] : []));
      }
      paints.forEach((c, i) => { if (c && !outside.has(i)) px[i] = this.colours[c] ?? 0; });
      to.getContext('2d')?.putImageData(image, 0, 0);
      return to;
    };
    return { key: this.mapKey(memory, map), tuft: lifted(TALL_GRASS_ID), flower: lifted(FLOWER_ID), village, left, top, wide, tall, width: map.width - BORDER * 2 - 1, height: map.height - BORDER * 2, ground, upright, fountains, plants, houses, props, ledges, relief, swatches: { lawn: meadow.swatch('lawn'), path: meadow.swatch('path') }, tree: meadow.tree?.image ?? null };
  }

  private hang(id: (x: number, y: number) => number, left: number, top: number, wide: number, tall: number): Blueprint['village'] {
    const sheet = canvas(wide * 16, tall * 16), image = new ImageData(wide * 16, tall * 16), px = new Uint32Array(image.data.buffer), one = new Uint32Array(TW * 16), ids = new Uint16Array(wide * tall);
    for (let r = 0; r < tall; r++) for (let c = 0; c < wide; c++) { const n = id(left + c, top + r); if (this.treetop(n)) ids[r * wide + c] = n; }
    layOut((c, r) => ids[r * wide + c] ?? 0, wide, tall, (n, layer, x, y) => {
      if (!n) return;
      one.fill(0);
      this.square(n, layer, one, 0, 0);
      for (let row = 0; row < 16; row++) for (let k = 0; k < 16; k++) { const ink = one[row * TW + k] ?? 0; if (ink) px[(y + row) * wide * 16 + x + k] = ink; }
    }, (x, y, across) => { if (y >= 0) px.fill(0, y * wide * 16 + Math.max(0, x), y * wide * 16 + Math.min(wide * 16, x + across)); });
    sheet.getContext('2d')?.putImageData(image, 0, 0);
    return { sheet, ids, wood: this.colours[WOOD] ?? 0 };
  }

  /** Reads how high every square lies. Water takes the height of the lowest shore around it, and a house that of its doorstep. */
  private heights(map: MapView, plan: Plan, left: number, top: number, wide: number, tall: number, kind: (x: number, y: number) => number): Blueprint['relief'] {
    const level = new Float32Array(wide * tall), state = new Uint8Array(wide * tall), { width: w, height: h } = map, town = TOWNS.has(this.m.u8[this.m.wram + MAP_HEADER + MAP_KIND] ?? 0);
    for (let r = 0; r < tall; r++) for (let c = 0; c < wide; c++) {
      const x = left + c, y = top + r, i = r * wide + c, v = this.cell(map, x, y), id = v & 0x3ff, up = v >> 12, solid = (v & 0xc00) !== 0 && this.behaviour(id) !== BERRY_SOIL, what = kind(x, y);
      if (WATER.has(this.behaviour(id)) || isLava(this.tileset(id).set - this.m.rom, id)) state[i] = WET;
      else if (what === BUILDING) {
        const front = x >= 0 && x < w && y >= 0 && y < h ? plan.front[y * w + x] ?? y : y, below = this.cell(map, x, Math.max(y + 1, front)), stand = below >> 12;
        if (!(below & 0xc00) && stand >= GROUND && stand < 15) { state[i] = FLAT; level[i] = (Math.min(HIGHEST, stand) - GROUND) * STEP_UP; }
      } else if (!solid && up >= GROUND && up < 15) { state[i] = FLAT; level[i] = (Math.min(HIGHEST, up) - GROUND) * STEP_UP; }
      else if (solid && !what && (isRock(id) || (id >= 512 && (!town || isAshCliff(this.tileset(id).set - this.m.rom, id)))) && !this.treetop(id)) state[i] = CRAG;
    }
    const seen = new Uint8Array(wide * tall);
    for (let start = 0; start < wide * tall; start++) {
      if (state[start] !== WET || seen[start]) continue;
      const body = [start];
      let low = Infinity;
      seen[start] = 1;
      for (const i of body) for (const j of [i % wide ? i - 1 : -1, i % wide < wide - 1 ? i + 1 : -1, i - wide, i + wide]) {
        if (j < 0 || j >= wide * tall) continue;
        if (state[j] === FLAT) low = Math.min(low, level[j] ?? 0);
        else if (state[j] === WET && !seen[j]) { seen[j] = 1; body.push(j); }
      }
      for (const i of body) level[i] = (low === Infinity ? 0 : low) - SEA_DROP;
    }
    return { level, state };
  }

  /** Sorts a whole room into floor, walls and furniture. */
  interior(memory: Memory, map: MapView): Interior {
    this.m = memory;
    const stored = this.fromCartridge();
    this.m = { ...memory, stored };
    this.colours = stored.colours;
    const plan = this.survey(map, true), { width: w, height: h } = map, sheets = [canvas(w * 16, h * 16), canvas(w * 16, h * 16), canvas(w * 16, h * 16)] as const, pens = sheets.map((s) => s.getContext('2d', { willReadFrequently: true }));
    plan.settled = true;
    for (let y = 0; y < h; y += ROWS) for (let x = 0; x < w; x += COLS) {
      const art = artwork();
      this.build(art, { ...map, heroX: x - BORDER + LEFT, heroY: y - BORDER + UP }, { tint: [255, 255, 255], dark: 0, shadow: 0, sx: 0, sy: 0, lamp: 0 }, true, false);
      [art.ground, art.solid, art.props].forEach((from, i) => pens[i]?.drawImage(from, x * 16, y * 16));
    }
    const kind = (x: number, y: number): number => (x >= 0 && y >= 0 && x < w && y < h ? plan.kind[y * w + x] ?? 0 : VOID), lifted = (x: number, y: number) => (kind(x, y) === VOID ? 0 : plan.lifted[y * w + x] ?? 0), [floor, upright] = pens;
    if (floor && pens[2]) this.fillFronts(floor, pens[2], plan, w, h);
    const walls: Interior['walls'] = [], pieces: Interior['pieces'] = [], sides: Interior['sides'] = [];
    const stands = (x: number, y: number) => kind(x, y) === FURNITURE || (lifted(x, y) === SIDE && (this.overhead(this.cell(map, x, y) & 0x3ff) || lifted(x, y - 1) === TOP));
    // Pokemon Centers paint their side walls as slants with black beyond them. Here the side walls are real, so those pictures stay down.
    const slanted = (x: number, y: number) => plan.cornered && kind(x, y - 1) === ROOM_WALL && (kind(x - 1, y) === VOID || kind(x + 1, y) === VOID) && lifted(x, y - 1) === TOP;
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      // People walk over the near half of a bed, so the whole bed lies as low as they stand.
      if (lifted(x, y) === SIDE && !stands(x, y)) floor?.drawImage(sheets[2], x * 16, y * 16, 16, 16, x * 16, y * 16, 16, 16);
      if (kind(x, y) === ROOM_WALL) {
        floor?.clearRect(x * 16, y * 16, 16, 16);
        if (kind(x, y - 1) !== ROOM_WALL) { let end = y + 1; while (kind(x, end) === ROOM_WALL) end++; walls.push({ x, top: y, end }); }
      }
      if (stands(x, y) && !stands(x, y - 1) && !slanted(x, y)) {
        let end = y + 1, top = y;
        while (stands(x, end)) end++;
        while (lifted(x, top - 1) === TOP) top--;
        const rows = Array.from({ length: end - y }, (_, k) => y + k), flat = (at: number) => rows.some((r) => lifted(at, r) === SIDE && !stands(at, r));
        if (flat(x - 1) || flat(x + 1)) { floor?.drawImage(sheets[2], x * 16, top * 16, 16, (end - top) * 16, x * 16, top * 16, 16, (end - top) * 16); }
        else {
          const beside = (at: number) => Array.from({ length: end - y }, (_, k) => stands(at, y + k)).every(Boolean);
          pieces.push({ x, top, start: y, end, openLeft: !beside(x - 1), openRight: !beside(x + 1), upstanding: false });
        }
      }
      if (kind(x, y) !== VOID && kind(x, y) !== ROOM_WALL) {
        if (kind(x - 1, y) === VOID) sides.push({ x, z: y, turn: 1 });
        if (kind(x + 1, y) === VOID) sides.push({ x: x + 1, z: y, turn: -1 });
      }
    }
    // The wall around a stairway stands a square further forward than the rest, with nothing painted above it.
    const hollow = (o: Interior['walls'][number]) => o.end - o.top > 1 && upright !== null && upright !== undefined && unpainted(upright, o.x, o.top) && !unpainted(upright, o.x, o.top + 1), short = (o: Interior['walls'][number]) => o.end - o.top === 1 && walls.some((b) => b.end === o.end && b.top === o.top - 1), forward = walls.filter((o) => hollow(o) || short(o));
    if (floor && upright && forward.length > 1 && forward.filter((o) => pieces.some((p) => p.x === o.x && p.start === o.end && p.end === o.end + 1)).length * 2 >= forward.length) {
      const [least, most] = [Math.min(...forward.map((o) => o.x)), Math.max(...forward.map((o) => o.x))];
      for (const o of forward) {
        for (const from of [sheets[0], sheets[2]]) upright.drawImage(from, o.x * 16, o.end * 16, 16, 16, o.x * 16, o.end * 16, 16, 16);
        floor.clearRect(o.x * 16, o.end * 16, 16, 16);
        const at = pieces.findIndex((p) => p.x === o.x && p.start === o.end);
        if (at >= 0) pieces.splice(at, 1);
        if (o.x === least && walls.some((b) => b.x === o.x - 1)) sides.push({ x: o.x, z: o.end, turn: -1 });
        if (o.x === most && walls.some((b) => b.x === o.x + 1)) sides.push({ x: o.x + 1, z: o.end, turn: 1 });
        if (hollow(o)) o.top++;
        o.end++;
      }
    }
    // Most things were painted from the front and stand up. Only something long, or with no painted top, is a table or a bed seen from above.
    const set = this.m.u32[((this.m.u32[(this.m.wram + MAP_HEADER) >> 2] ?? 0) - 0x08000000 + this.m.rom + 20) >> 2] ?? 0, lying = LYING[set] ?? [], standing = PACKED[set] ?? [], stood = new Set<Interior['pieces'][number]>();
    for (const p of [...pieces]) {
      const last = p.end;
      if (BEHIND[set]?.includes(this.cell(map, p.x, p.start) & 0x3ff)) {
        pieces.push({ ...p, top: p.start + 0.5, start: p.start + 1 });
        p.raised = ON_A_STAND[set]?.includes(this.cell(map, p.x, p.start) & 0x3ff) ?? false;
        p.end = p.start + 0.5;
        stood.add(p);
        continue;
      }
      let here = p;
      for (let z = p.start; z < last; z++) if (standing.includes(this.cell(map, p.x, z) & 0x3ff)) {
        here.end = z + 1;
        stood.add(here);
        if (z + 1 < last) pieces.push((here = { ...p, top: z + 1, start: z + 1, end: last }));
      }
    }
    const low = new Set(pieces.filter((p) => !stood.has(p) && (lying.includes(this.cell(map, p.x, p.end - 1) & 0x3ff) || p.end - p.start > 2 || (p.end - p.start === 2 && p.top === p.start)))), queue = [...low];
    for (const a of queue) for (const b of pieces) if (!low.has(b) && !stood.has(b) && Math.abs(a.x - b.x) === 1 && a.end === b.end && a.start === b.start && !(a.x < b.x ? a.openRight && b.openLeft : a.openLeft && b.openRight)) { low.add(b); queue.push(b); }
    for (const p of pieces) p.upstanding = !low.has(p);
    const things = pens[2];
    let kept = 0;
    for (const p of pieces) {
      const boxes = ON_DESKS[set]?.[this.cell(map, p.x, p.start) & 0x3ff];
      if (p.upstanding || !boxes || !things) continue;
      const left = p.x * 16, top = p.top * 16, whole = boxes.some(([, , t]) => t === 0), clean = whole ? DESK_TOP : WING_TOP, bare = things.getImageData(left, top + clean, 16, 4), edge = things.getImageData(left, top + DESK_TOP, 1, 1).data;
      p.holds = boxes.map(([l, r, t, b]) => {
        const art = things.getImageData(left + l, top + t, r - l, b - t), artX = kept++;
        things.clearRect(artX * 16, 0, 16, 32);
        things.putImageData(art, artX * 16, 0);
        return { x: p.x + l / 16, wide: (r - l) / 16, foot: b / 16, artX, artEnd: (b - t) / 16 };
      });
      for (const [l, r, t, b] of boxes) for (let y = t; y < b + 2; y++) things.putImageData(bare, left, top + y - ((y - clean) & 3), whole ? 0 : l, (y - clean) & 3, whole ? 16 : r - l, 1);
      if (!whole) continue;
      things.fillStyle = `rgb(${edge[0]},${edge[1]},${edge[2]})`;
      things.fillRect(left, top, 16, 1);
    }
    if (upright) squareCorners(upright, walls);
    const bounds = { left: w, right: 0, top: h, bottom: 0 };
    for (let i = 0; i < w * h; i++) if (plan.kind[i] !== VOID) { const x = i % w, y = Math.floor(i / w); bounds.left = Math.min(bounds.left, x); bounds.right = Math.max(bounds.right, x + 1); bounds.top = Math.min(bounds.top, y); bounds.bottom = Math.max(bounds.bottom, y + 1); }
    const boxes = (this.m.u16[(this.m.wram + MAP_HEADER + LAYOUT_ID) >> 1] ?? 0) === TRUCK_LAYOUT ? TRUCK_BOXES.map(([l, r, t, seam, end]) => ({ left: BORDER + l / 16, right: BORDER + r / 16, top: BORDER + t / 16, seam: BORDER + seam / 16, end: BORDER + end / 16 })) : [];
    if (boxes.length) this.unload(pens, plan, map, pieces, walls);
    const tone = { r: 0, g: 0, b: 0 };
    for (const { x, top, end } of walls) { const p = upright?.getImageData(x * 16 + 8, (top + end) * 8, 1, 1).data; tone.r += ((p?.[0] ?? 0) / 255) ** 2.2 / walls.length; tone.g += ((p?.[1] ?? 0) / 255) ** 2.2 / walls.length; tone.b += ((p?.[2] ?? 0) / 255) ** 2.2 / walls.length; }
    // Mossdeep's gym is islands over darkness. A wall on every ragged edge would only hide whoever walks there.
    const islands = ([1, -1] as const).every((turn) => new Set(sides.filter((o) => o.turn === turn).map((o) => o.x)).size > ISLAND_EDGES);
    return { key: this.mapKey(memory, map), left: 0, top: 0, wide: w, tall: h, ground: sheets[0], upright: sheets[1], props: sheets[2], walls, pieces, sides: walls.length && !islands ? sides : [], bounds, high: boxes.length ? 2 : plan.wall, tone, boxes, seats: boxes.length ? [] : this.seats(SEATS[set] ?? [], map, plan, pens, pieces, walls) };
  }

  /** Tells things from the floor they were painted on: whatever cannot be reached from the edge of the square through colours the bare floor has. */
  private cutter(map: MapView, plan: Plan, ids: readonly number[]): (id: number) => { under: ImageData; thing: ImageData; ink: Uint32Array } {
    const { width: w, height: h } = map, counts = new Map<number, number>(), scratch = new Uint32Array(TW * 16), known = new Map<number, { under: ImageData; thing: ImageData; ink: Uint32Array }>();
    const face = (id: number): Uint32Array => {
      const out = new Uint32Array(256);
      scratch.fill(0);
      for (const layer of [0, 1] as const) this.square(id, layer, scratch, 0, 0);
      for (let y = 0; y < 16; y++) out.set(scratch.subarray(y * TW, y * TW + 16), y * 16);
      return out;
    };
    for (let i = 0; i < w * h; i++) if (!plan.kind[i] && !plan.lifted[i]) { const id = this.cell(map, i % w, Math.floor(i / w)) & 0x3ff; if (!ids.includes(id)) counts.set(id, (counts.get(id) ?? 0) + 1); }
    const bare = [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => face(id)).filter((f) => f.filter(isInk).length < 40), floor = new Set(bare.flatMap((f) => [...f]));
    return (id) => {
      const old = known.get(id);
      if (old) return old;
      const own = face(id), same = (from: Uint32Array) => own.reduce((n, c, k) => n + (c === from[k] ? 1 : 0), 0), nearest = bare.reduce((a, b) => (same(b) > same(a) ? b : a), bare[0] ?? own);
      const open = new Uint8Array(256), queue: number[] = [], reach = (k: number) => { if (!open[k] && !isInk(own[k] ?? 0) && floor.has(own[k] ?? 0)) { open[k] = 1; queue.push(k); } };
      for (let k = 0; k < 256; k++) if (k < 16 || k >= 240 || k % 16 === 0 || k % 16 === 15 || own[k] === nearest[k]) reach(k);
      for (const k of queue) { if (k % 16) reach(k - 1); if (k % 16 < 15) reach(k + 1); if (k > 15) reach(k - 16); if (k < 240) reach(k + 16); }
      const tally = new Map<number, number>();
      let shown = 0;
      own.forEach((c, k) => { if (!open[k]) return; tally.set(c, (tally.get(c) ?? 0) + 1); if (c === nearest[k]) shown++; });
      const plain = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? nearest[0] ?? 0, fits = shown > queue.length * 0.7, whole = shown > queue.length * 0.85, ink = own.map((c, k) => (open[k] ? 0 : c)), made = { under: new ImageData(16, 16), thing: new ImageData(16, 16), ink };
      new Uint32Array(made.under.data.buffer).set(own.map((c, k) => (open[k] && !whole ? c : fits ? nearest[k] ?? plain : plain)));
      new Uint32Array(made.thing.data.buffer).set(ink);
      known.set(id, made);
      return made;
    };
  }

  /** Some furniture has its front painted on the floor, which would leave a hole in it once it stands up. Whatever its outline closes in belongs to it. */
  private fillFronts(floor: CanvasRenderingContext2D, things: CanvasRenderingContext2D, plan: Plan, w: number, h: number): void {
    const wide = w * 16, tall = h * 16, art = things.getImageData(0, 0, wide, tall), px = new Uint32Array(art.data.buffer), ground = floor.getImageData(0, 0, wide, tall), under = new Uint32Array(ground.data.buffer), seen = new Uint8Array(px.length), tile = new Uint32Array(TW * 16);
    this.square(plan.floor, 0, tile, 0, 0);
    let filled = false;
    for (let start = 0; start < px.length; start++) {
      if (seen[start] || (px[start] ?? 0) >>> 24) continue;
      const patch = [start];
      let closed = true;
      seen[start] = 1;
      for (const i of patch) {
        const x = i % wide, y = Math.floor(i / wide);
        if (!x || !y || x === wide - 1 || y === tall - 1 || plan.kind[(y >> 4) * w + (x >> 4)] !== FURNITURE) closed = false;
        for (const j of [x ? i - 1 : -1, x < wide - 1 ? i + 1 : -1, i - wide, i + wide]) if (j >= 0 && j < px.length && !seen[j] && !((px[j] ?? 0) >>> 24)) { seen[j] = 1; patch.push(j); }
      }
      if (!closed || patch.length > 700) continue;
      filled = true;
      for (const i of patch) { px[i] = under[i] ?? 0; under[i] = tile[(Math.floor(i / wide) & 15) * TW + ((i % wide) & 15)] ?? 0; }
    }
    // The near end of a low wall is open at its foot, so nothing closes it in. There the picture on the floor carries on from the piece to its right, which is how every such wall in the game is drawn.
    const inFurniture = (i: number) => plan.kind[(Math.floor(i / wide) >> 4) * w + ((i % wide) >> 4)] === FURNITURE, done = new Uint8Array(px.length);
    const open = [...plan.kind.keys()].filter((at) => plan.kind[at] === 0), isFloor = (patch: number[]) => open.some((at) => {
      const from = Math.floor(at / w) * 16 * wide + (at % w) * 16;
      let missed = 0;
      for (const i of patch) if (under[i] !== under[from + (Math.floor(i / wide) & 15) * wide + ((i % wide) & 15)] && ++missed > patch.length * 0.3) return false;
      return true;
    });
    for (let start = 0; start < px.length; start++) {
      if (done[start] || (px[start] ?? 0) >>> 24 || !inFurniture(start)) continue;
      const patch = [start], seams = [0, 0];
      done[start] = 1;
      for (const i of patch) for (const j of [i - 1, i + 1, i - wide, i + wide]) if (j >= 0 && j < px.length && !done[j] && !((px[j] ?? 0) >>> 24) && inFurniture(j)) { done[j] = 1; patch.push(j); }
      for (const i of patch) { const beside = px[i + 1] ?? 0; if (beside >>> 24 && inFurniture(i + 1)) { seams[0] = (seams[0] ?? 0) + 1; if (beside === under[i]) seams[1] = (seams[1] ?? 0) + 1; } }
      if (patch.length > 700 || (seams[1] ?? 0) < 20 || (seams[1] ?? 0) < (seams[0] ?? 0) * 0.7 || isFloor(patch)) continue;
      filled = true;
      for (const i of patch) { px[i] = under[i] ?? 0; under[i] = tile[(Math.floor(i / wide) & 15) * TW + ((i % wide) & 15)] ?? 0; }
    }
    if (filled) { things.putImageData(art, 0, 0); floor.putImageData(ground, 0, 0); }
  }

  /** Lifts seats off the floor, and gives furniture back the feet that were painted on the square in front of it. */
  private seats(ids: readonly number[], map: MapView, plan: Plan, pens: (CanvasRenderingContext2D | null)[], pieces: Interior['pieces'], walls: Interior['walls']): Interior['seats'] {
    const found: Interior['seats'] = [], { width: w, height: h } = map, [floor, upright, things] = pens, cut = this.cutter(map, plan, ids);
    if (!floor || !upright || !things) return found;
    const at = (x: number, z: number) => this.cell(map, x, z) & 0x3ff;
    const feetAt = (x: number, z: number): number => {
      const i = z * w + x, id = at(x, z);
      if (z >= h || plan.kind[i] || plan.lifted[i] || ids.includes(id)) return 0;
      const { ink } = cut(id);
      let feet = 0;
      for (let y = 0; y < MOST_FEET; y++) if (ink.subarray(y * 16, y * 16 + 16).filter(isInk).length >= 8) feet = y + 1;
      return feet < 2 ? 0 : feet;
    };
    const lift = (x: number, z: number, feet: number) => {
      const { under, thing } = cut(at(x, z));
      floor.putImageData(under, x * 16, z * 16, 0, 0, 16, feet);
      things.putImageData(thing, x * 16, z * 16, 0, 0, 16, feet);
    };
    const shelves = walls.map((wall) => ({ wall, feet: feetAt(wall.x, wall.end) })), feet = shelves.filter((o) => o.feet), under = new Map<number, number>();
    for (const { wall } of feet) { const id = at(wall.x, wall.end); under.set(id, (under.get(id) ?? 0) + 1); }
    // Where nearly every square along the wall seems to have feet, the commonest is only a line drawn on the floor.
    const line = [...under].sort((a, b) => b[1] - a[1])[0];
    if (line && line[1] > 1 && feet.length > shelves.length * 0.75) for (const o of shelves) if (at(o.wall.x, o.wall.end) === line[0]) o.feet = 0;
    for (let from = 0; from < shelves.length; from++) {
      const first = shelves[from];
      if (!first?.feet) continue;
      const { x, top, end } = first.wall, level = (s: (typeof shelves)[number] | undefined) => s?.wall.top === top && s.wall.end === end, run = [first];
      for (let next = shelves[from + 1]; next?.feet && level(next) && next.wall.x === x + run.length; next = shelves[from + run.length]) run.push(next);
      from += run.length - 1;
      const tall = (end - top) * 16, wide = run.length * 16, read = (at: number) => new Uint32Array(upright.getImageData(at * 16, top * 16, 16, tall).data.buffer), plain = shelves.filter((s) => !s.feet && level(s)).map((s) => read(s.wall.x));
      if (!plain.length) continue;
      const own = new Uint32Array(upright.getImageData(x * 16, top * 16, wide, tall).data.buffer), nearest = run.map((s) => { const c = read(s.wall.x), same = (p: Uint32Array) => c.reduce((n, v, k) => n + (v === p[k] ? 1 : 0), 0); return plain.reduce((a, b) => (same(b) > same(a) ? b : a)); });
      const wallAt = (k: number) => nearest[(k % wide) >> 4]?.[Math.floor(k / wide) * 16 + (k & 15)] ?? 0, open = new Uint8Array(own.length), queue: number[] = [], colours = Array.from({ length: tall }, (_, y) => new Set(plain.flatMap((p) => [...p.subarray(y * 16, y * 16 + 16)])));
      const reach = (k: number) => { const c = own[k] ?? 0; if (!open[k] && (c === wallAt(k) || (!isInk(c) && colours[Math.floor(k / wide)]?.has(c)))) { open[k] = 1; queue.push(k); } };
      for (let k = 0; k < own.length; k++) if (k < wide || k % wide === 0 || k % wide === wide - 1) reach(k);
      for (const k of queue) { if (k % wide) reach(k - 1); if (k % wide < wide - 1) reach(k + 1); if (k >= wide) reach(k - wide); if (k < own.length - wide) reach(k + wide); }
      if (closeBoxes(own, open, wide) > run.length * CRUMBS) continue;
      const thing = new ImageData(wide, tall), behind = new ImageData(wide, tall);
      new Uint32Array(thing.data.buffer).set(own.map((c, k) => (open[k] ? 0 : c)));
      new Uint32Array(behind.data.buffer).set(own.map((_, k) => wallAt(k)));
      upright.putImageData(behind, x * 16, top * 16);
      things.putImageData(thing, x * 16, top * 16);
      for (const { wall, feet } of run) {
        lift(wall.x, end, feet);
        pieces.push({ x: wall.x, top, start: end, end: end + feet / 16, openLeft: false, openRight: false, upstanding: true });
      }
    }
    for (const p of pieces) {
      const feet = Number.isInteger(p.end) ? feetAt(p.x, p.end) : 0;
      if (!feet) continue;
      lift(p.x, p.end, feet);
      p.end += feet / 16;
    }
    for (let i = 0; i < w * h; i++) {
      const x = i % w, z = Math.floor(i / w), id = at(x, z);
      if (plan.kind[i] || !ids.includes(id)) continue;
      const { under, thing } = cut(id);
      floor.putImageData(under, x * 16, z * 16);
      things.putImageData(thing, x * 16, z * 16);
      found.push({ x, z });
    }
    return found;
  }

  /** Clears the truck's floor and walls of the boxes painted on them. The boxes keep the whole picture to be cut from. */
  private unload(pens: (CanvasRenderingContext2D | null)[], plan: Plan, map: MapView, pieces: Interior['pieces'], walls: Interior['walls']): void {
    const [floor, upright, things] = pens, wide = 5, tall = 5, at = BORDER * 16;
    if (!floor || !upright || !things) return;
    things.drawImage(this.picture(Array.from({ length: tall }, (_, y) => Array.from({ length: wide }, (_, x) => this.cell(map, BORDER + x, BORDER + y) & 0x3ff))), at, at);
    const plank = canvas(16, 16), side = canvas(12, 14);
    plank.getContext('2d')?.drawImage(things.canvas, at + 32, at + 24, 16, 16, 0, 0, 16, 16);
    side.getContext('2d')?.drawImage(things.canvas, at + 65, at + 1, 12, 14, 0, 0, 12, 14);
    for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) if (x < 4 || y === tall - 1) floor.drawImage(plank, at + x * 16, at + y * 16);
    upright.drawImage(side, 0, 0, 12, 14, at, at, wide * 16, 16);
    pieces.length = walls.length = 0;
    for (let x = 0; x < wide; x++) { walls.push({ x: BORDER + x, top: BORDER, end: BORDER + 1 }); plan.kind[BORDER * map.width + BORDER + x] = ROOM_WALL; }
  }

  /** Set while drawing for a solid model, which casts real light of its own. */
  private unlit = false;

  /** True while the hero is up on a bridge that can also be walked beneath. */
  aloft(memory: Memory): boolean {
    const { u8, u32, wram } = memory;
    for (let n = 0, at = wram + OBJECTS; n < OBJECT_COUNT; n++, at += OBJECT_SIZE) if ((u32[at >> 2] ?? 0) & PLAYER) return (u8[at + 11] ?? 0) >> 4 === ALOFT;
    return false;
  }

  /** Lifts everyone who is on a deck, a bridge or a ladder. */
  private climb(map: MapView, actors: Actor[]): Actor[] {
    const set = this.tileset(512).set - this.m.rom, aloft = this.aloft(this.m);
    return actors.map((a) => {
      const x = Math.floor((a.x + a.w / 2 - map.left) / 16), down = a.y + a.h - 1 - map.top, y = Math.floor(down / 16);
      const z = standingHeight(set, this.cell(map, map.heroX + BORDER + x, map.heroY + BORDER + y) & 0x3ff, down + 1 - y * 16, aloft && a.hero === true);
      return z ? { ...a, z } : a;
    });
  }

  /** What a square of the map is to someone on foot. `level` is the game's own height: 1 for water, 3 for ordinary ground. */
  footing(memory: Memory, map: MapView, x: number, y: number): { solid: boolean; water: boolean; level: number } {
    this.m = memory;
    const v = this.cell(map, x + BORDER, y + BORDER);
    return { solid: (v & 0xc00) !== 0, water: WATER.has(this.behaviour(v & 0x3ff)), level: v >> 12 };
  }

  isWater(memory: Memory, map: MapView, x: number, y: number): boolean {
    this.m = memory;
    return WATER.has(this.behaviour(this.cell(map, x + BORDER, y + BORDER) & 0x3ff));
  }

  /** In caves the game paints a flat white band on the pool below a waterfall. */
  private foamy(id: number): boolean {
    const px = new Uint32Array(TW * 16);
    this.square(id, 0, px, 0, 0);
    this.square(id, 1, px, 0, 0);
    const level = (c: number) => (c & 255) + ((c >> 8) & 255) + ((c >> 16) & 255);
    let white = 0, brightest = 1;
    for (const c of this.colours) brightest = Math.max(brightest, level(c));
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) if (level(px[y * TW + x] ?? 0) > brightest * 0.75) white++;
    return white > 64;
  }

  /** Every waterfall near the hero. `place` takes the game's own screen pixels. */
  falls(g: CanvasRenderingContext2D, memory: Memory, colours: Uint32Array, map: MapView, place: Spot, lit: number, now: number): void {
    this.m = memory;
    this.colours = colours;
    const falling = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height && this.behaviour(this.cell(map, x, y) & 0x3ff) === FALLING;
    for (let r = -FALLS_NEAR; r <= FALLS_NEAR; r++) for (let c = -FALLS_NEAR; c <= FALLS_NEAR; c++) {
      const x = map.heroX + c + BORDER, y = map.heroY + r + BORDER;
      if (!falling(x, y) || falling(x - 1, y) || falling(x, y - 1)) continue;
      let wide = 1, tall = 1;
      while (falling(x + wide, y)) wide++;
      while (falling(x, y + tall)) tall++;
      const left = map.left + c * 16, top = map.top + r * 16;
      drawFall(g, { left, right: left + wide * 16, top, bottom: top + tall * 16 + (this.foamy(this.cell(map, x, y + tall) & 0x3ff) ? FOAM : 0), seed: x * 31 + y }, place, lit, now);
    }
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
  stage(g: CanvasRenderingContext2D, memory: Memory, map: MapView, terrain: Terrain, air: Air, pan: number, zoom: number, now: number): void { this.arena.paint(g, this.corner(memory, map, terrain), air, pan, zoom, now); }

  /** The ground and walls around the hero, for a battle to be fought on. */
  corner(memory: Memory, map: MapView, terrain: Terrain): Place {
    this.m = memory;
    const stored = this.fromCartridge(), key = `${stored.place}:${map.heroX}:${map.heroY}`;
    if (this.place?.key !== key) {
      this.m = { ...memory, stored };
      this.colours = stored.colours;
      this.place = this.sample(map, terrain, key);
    }
    return this.place;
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
    const seas = new Map<number, number>();
    let tree: HTMLCanvasElement | null = null, nearest = NEARBY, wet = 0;
    for (let y = hy - 9; y <= hy + 9; y++) for (let x = hx - 9; x <= hx + 9; x++) { const id = idAt(x, y); if (WATER.has(this.behaviour(id))) { wet++; seas.set(id, (seas.get(id) ?? 0) + 1); } }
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
    const lawn = [...votes].reduce((n, [id, k]) => n + (this.grassy(id) ? k : 0), 0) / Math.max(1, [...votes.values()].reduce((n, k) => n + k, 0));
    return { key, floor, water, lawn, terrain, shore: wet > 60, surf: wet > 60 ? this.picture([[[...seas].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ground]]) : null, wall: terrain === 'room' ? this.backWall(map, kind, hx, hy) : null, tree, grass: grass >= 0 ? this.cutOut(this.picture([[grass]]), floor) : null };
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
    return wholeWall(this.picture(Array.from({ length: tall }, (_, r) => Array.from({ length: wide }, (_, c) => this.cell(map, x + c, y + r) & 0x3ff))));
  }

  private leafy(id: number): boolean {
    return this.plan?.leafy(id) ?? false;
  }

  /** True for a square that is mostly green, whatever green this place uses for its grass. */
  private grassy(id: number): boolean {
    const px = new Uint32Array(TW * 16);
    this.square(id, 0, px, 0, 0);
    this.square(id, 1, px, 0, 0);
    let r = 0, g = 0, b = 0;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const c = px[y * TW + x] ?? 0; r += c & 255; g += (c >> 8) & 255; b += (c >> 16) & 255; }
    return g > Math.max(r, b) + 20 * 256;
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

  private build(art: Artwork, map: MapView, light: Light, room: boolean, soft: boolean): Scene {
    const plan = this.survey(map, room), bare = soft ? this.till(map, plan) : undefined, firstX = map.heroX + BORDER - LEFT, firstY = map.heroY + BORDER - UP;
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height;
    const kindAt = (c: number, r: number): number => {
      const x = firstX + c, y = firstY + r;
      return inside(x, y) ? plan.kind[y * map.width + x] ?? 0 : room ? VOID : plan.leafy(this.cell(map, x, y) & 0x3ff) ? 1 : 0;
    };
    const liftedAt = (c: number, r: number) => (inside(firstX + c, firstY + r) ? plan.lifted[(firstY + r) * map.width + firstX + c] ?? 0 : 0);
    const stands = (c: number, r: number) => kindAt(c, r) === FURNITURE || liftedAt(c, r) === SIDE;
    this.tipless = soft;
    if (soft) this.clearShoals(plan, map);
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
      if (kind === RAIL || kind === HEDGE) { this.square(kind === HEDGE && beforeTree(id) ? plan.lawn : id, 0, flatPx, x, y, bare); this.square(id, 1, upPx, x, y); continue; }
      const sapling = soft && kind < OBJECT && this.sapling(id), planted = sapling || (soft && kind === 1 && this.meadow.isTreePart(id)), fallen = soft && kind === 1 && this.meadow.isLedge(id);
      if (soft && this.treetop(id)) continue;
      if (sapling && this.standsClear(id)) { this.square(id, 0, flatPx, x, y, bare); continue; }
      if (soft && !kind && (sapling || this.meadow.isPlain(id, this.numbers))) continue;
      if (soft && !kind && this.meadow.isFlower(id)) { this.square(id, 0, upPx, x, y, bare); this.square(id, 1, upPx, x, y, bare); continue; }
      if (!kind && this.unlit && this.fountain(id)) { this.square(this.beneath(map, plan, firstX + c, firstY + r), 0, flatPx, x, y, bare); continue; }
      if (!kind || fallen) { this.square(id, 0, flatPx, x, y, bare); this.square(id, 1, flatPx, x, y, bare); continue; }
      const out = kind === FURNITURE ? propPx : upPx;
      const cut = !soft ? undefined : kind === 1 ? this.meadow.mint : this.meadow.trim, raised = planted ? 0 : this.square(id, 1, out, x, y, cut), overhang = kind === OBJECT && !(v & 0xc00), whole = !overhang && (kind === ROOM_WALL || raised < 48 || (kind === BUILDING && (v & 0xc00) !== 0));
      // Furniture stands on the rug or boards drawn beneath it, so keep those on the floor.
      const wet = inside(firstX + c, firstY + r) && plan.afloat[(firstY + r) * map.width + firstX + c] === 1, under = overhang || (kind === FURNITURE && !whole) ? id : wet ? plan.sea : soft ? (planted && this.meadow.behindTree(id)) || this.beneath(map, plan, firstX + c, firstY + r) : kind === 1 ? plan.lawn : plan.floor;
      this.square(under, 0, flatPx, x, y, bare);
      if (under !== id) this.square(under, 1, flatPx, x, y, bare);
      if (planted) continue;
      if (whole) { this.square(id, 0, out, x, y, cut); this.square(id, 1, out, x, y, cut); }
    }
    const originX = map.left - 120 - LEFT * 16, originY = map.top - 88 - UP * 16, idAt = (c: number, r: number) => this.cell(map, firstX + c, firstY + r) & 0x3ff, hung = (c: number, r: number) => { const id = idAt(c, r); return this.treetop(id) ? id : 0; };
    const village = soft && plan.village;
    if (village) layOut(hung, COLS, ROWS, (id, layer, x, y) => { if (id) this.square(id, layer, propPx, x, y); }, (x, y, wide) => { if (y >= 0) propPx.fill(0, y * TW + Math.max(0, x), y * TW + Math.min(TW, x + wide)); });
    const frontOf = (c: number, r: number, end: number) => Math.min(end, Math.max(r + 1, (plan.front[(firstY + end - 1) * map.width + firstX + c] ?? 0) - firstY || end));
    const eavesOf = (c: number, r: number, end: number) => { const row = plan.eaves[(firstY + Math.min(end - 1, r + 1)) * map.width + firstX + c] ?? 0; return row ? row - firstY : null; };
    const liftOf = (c: number, end: number) => (plan.gym[(firstY + end - 1) * map.width + firstX + c] ? GYM_LIFT : 1);
    this.glows = [];
    if (soft && !this.unlit) for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      if (kindAt(c, r) !== BUILDING) continue;
      let end = r + 1;
      while (end < ROWS && kindAt(c, end) === BUILDING) end++;
      this.relief(upPx, c, r, end, frontOf(c, r, end), eavesOf(c, r, end), originX, originY, light.lamp, liftOf(c, end));
      r = end - 1;
    }
    this.tipless = false;
    this.shoal.clear();
    [art.ground, art.solid, art.props].forEach((to, i) => to.getContext('2d')?.putImageData(sheets[i] as ImageData, 0, 0));
    this.silhouette(art.solid, art.dark);

    const kx = light.sx / 9, ky = Math.max(0.25, light.sy / 9), items: Item[] = [];
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      const kind = kindAt(c, r);
      if (!kind || kind === VOID || kind === FURNITURE) continue;
      let end = r + 1;
      while (end < ROWS && kindAt(c, end) === kind) end++;
      const x = originX + c * 16;
      if (kind === HEDGE) {
        for (let row = r; row < end; row++) {
          const u = c * 16, v = row * 16, y = originY + row * 16, open = row === end - 1;
          items.push({
            foot: y + 17,
            draw: (g) => {
              if (open) for (let z = 0; z < HEDGE_H; z++) this.rows(g, art.solid, u, v + 12, 16, 1, x, (i) => [0, y + 16, z + 1 - i]);
              this.rows(g, art.solid, u, v, 16, 16, x, (i) => [0, y + i, HEDGE_H]);
            },
            shade: (g) => this.rows(g, art.dark, u, v, 16, 16, x, (i) => [HEDGE_H * kx, y + i + HEDGE_H * ky, 0]),
          });
        }
      } else if (kind === RAIL) {
        for (let row = r; row < end; row++) {
          const above = row > 0 && kindAt(c, row - 1) === RAIL ? this.railing(this.cell(map, firstX + c, firstY + row - 1) & 0x3ff) : null;
          items.push(...this.rail(art, this.railing(this.cell(map, firstX + c, firstY + row) & 0x3ff), above?.bar != null, c * 16, row * 16, x, originY + row * 16, kx, ky));
        }
      } else if (kind === ROOM_WALL) {
        const { foot, draw } = this.card(art.solid, art.dark, c * 16, r * 16, 16, (end - r) * 16, x, originY + end * 16, kx, ky);
        items.push({ foot, draw });
      } else if (kind === BUILDING) {
        const front = frontOf(c, r, end);
        items.push(this.building(art.solid, x, originY, c, r, end, front, eavesOf(c, r, end), kindAt(c - 1, front - 1) !== BUILDING, kindAt(c + 1, front - 1) !== BUILDING, kx, ky, soft ? upPx : null, liftOf(c, end)));
      }
      else for (let bottom = kind === 1 ? this.treeBase(map, plan, firstX + c, firstY + end) - firstY : end; bottom > r; bottom -= kind === OBJECT ? end - r : 2) {
        const top = Math.max(0, r, kind === OBJECT ? r : bottom - 2);
        if (top >= ROWS) continue;
        if (soft && kind === 1 && Array.from({ length: Math.min(ROWS, bottom) - top }, (_, k) => this.cell(map, firstX + c, firstY + top + k) & 0x3ff).every((id) => this.sapling(id) || this.meadow.isTreePart(id) || this.meadow.isLedge(id))) continue;
        const card = this.card(art.solid, art.dark, c * 16, top * 16, 16, (bottom - top) * 16, x, originY + bottom * 16, kx, ky);
        const swimming = soft && inside(firstX + c, firstY + bottom - 1) && plan.afloat[(firstY + bottom - 1) * map.width + firstX + c] === 1;
        items.push(swimming ? { foot: card.foot, draw: card.draw } : kind === 1 ? { ...card, shade: (s) => this.canopy(s, x + 8, originY + bottom * 16, kx, ky) } : card);
      }
      r = end - 1;
    }
    if (room) {
      if (!plan.cornered) items.push(this.sideWalls(kindAt, originX, originY, plan.wall * 16, upPx));
      items.push(...this.furniture(art.props, (c, r) => liftedAt(c, r) > 0 || stands(c, r), stands, (c, r) => liftedAt(c, r) === SIDE && !this.overhead(this.cell(map, firstX + c, firstY + r) & 0x3ff), originX, originY));
    }
    if (village) {
      const wood = this.colours[WOOD] ?? 0, tone = `rgb(${wood & 255}, ${(wood >> 8) & 255}, ${(wood >> 16) & 255})`;
      items.push(...treetops(hung, COLS, ROWS, originX, originY, kx, ky, tone, { at: (x, y, z) => this.at(x, y, z), rows: (g, u, v, w, n, x, place) => this.rows(g, art.props, u, v, w, n, x, place), quad: (g, points) => this.quad(g, points) }));
    }
    if (soft) items.push(...this.plants(art.solid, map, (c, r) => kindAt(c, r) === 1, firstX, firstY, originX, originY, kx, ky));
    return { soft, room, art, items, originX, originY };
  }

  /** Lays the soft ground for the squares around the hero. It only changes when the hero's square or the map does. */
  private till(map: MapView, plan: Plan): Uint8Array { const work = this.tilling(map, plan); for (;;) { const step = work.next(); if (step.done) return step.value; } }

  private *tilling(map: MapView, plan: Plan): Generator<undefined, Uint8Array, undefined> {
    const full = this.unfaded(), { set } = this.tileset(512);
    if (this.indexed !== set || !plan.settled) { this.indexes.clear(); this.indexed = set; this.turfKey = ''; }
    yield* this.meadow.preparing(this.numbers, full, set - this.m.rom);
    const key = `${plan.key}:${map.heroX}:${map.heroY}`, g = this.turf.getContext('2d');
    if (key === this.turfKey || !g) return this.meadow.ground;
    this.turfKey = '';
    const firstX = map.heroX + BORDER - LEFT, firstY = map.heroY + BORDER - UP, wide = COLS + 2, ids: number[] = [];
    for (let r = -1; r <= ROWS; r++) for (let c = -1; c <= COLS; c++) {
      const x = firstX + c, y = firstY + r, inside = x >= 0 && y >= 0 && x < map.width && y < map.height, id = this.cell(map, x, y) & 0x3ff;
      ids.push((inside ? plan.kind[y * map.width + x] : plan.leafy(id)) ? -1 : id);
    }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const near = [0, 1, 2].flatMap((dy) => ids.slice((r + dy) * wide + c, (r + dy) * wide + c + 3));
      g.drawImage(this.meadow.square(near, firstX + c, firstY + r, this.numbers), c * 16 * FINE, r * 16 * FINE);
      if (c === COLS - 1) yield;
    }
    this.turfKey = plan.settled ? key : '';
    return this.meadow.ground;
  }

  /** The ground most of the squares around something stand on, so sand carries on under a cactus and paving under a lamp. */
  private beneath(map: MapView, plan: Plan, x: number, y: number): number {
    const at = y * map.width + x, inside = x >= 0 && y >= 0 && x < map.width && y < map.height, known = inside ? plan.beneath[at] ?? 0 : 0;
    if (known) return known;
    const votes = new Map<number, number>(), feet = new Map<number, number>(), wet = (i: number, j: number) => WATER.has(this.behaviour(this.cell(map, i, j) & 0x3ff)), shore = (i: number, j: number) => wet(i - 1, j) || wet(i + 1, j) || wet(i, j - 1) || wet(i, j + 1);
    for (let reach = 1; reach <= 3 && !votes.size; reach++) for (let j = y - reach; j <= y + reach; j++) for (let i = x - reach; i <= x + reach; i++) {
      if (i < 0 || j < 0 || i >= map.width || j >= map.height || plan.kind[j * map.width + i]) continue;
      const v = this.cell(map, i, j), id = v & 0x3ff, b = this.behaviour(id);
      if (v & 0xc00 || WATER.has(b) || this.treetop(id) || shore(i, j)) continue;
      const own = this.meadow.isTuft(id) || this.meadow.isFlower(id) ? plan.lawn : id;
      // The first square in front of a house often shows the ledge along its wall, which belongs nowhere else.
      const to = j && plan.kind[(j - 1) * map.width + i] === BUILDING ? feet : votes;
      to.set(own, (to.get(own) ?? 0) + 1);
    }
    const found = [...(votes.size ? votes : feet)].sort((a, b) => b[1] - a[1])[0]?.[0] ?? plan.lawn;
    if (inside) plan.beneath[at] = found;
    return found;
  }

  private plants(art: HTMLCanvasElement, map: MapView, wooded: (c: number, r: number) => boolean, firstX: number, firstY: number, originX: number, originY: number, kx: number, ky: number): Item[] {
    const items: Item[] = [], { tree, tuft, sapling } = this.meadow, now = performance.now() / 1000, idAt = (c: number, r: number) => this.cell(map, firstX + c, firstY + r) & 0x3ff;
    for (let r = 0; r < ROWS; r++) for (let c = -1; c <= COLS; c++) {
      const id = idAt(c, r), root = tree && this.meadow.rooted(id, idAt(c - 1, r), idAt(c, r + 1)), x = originX + c * 16, y = originY + r * 16, wind = Math.sin(now * 1.3 + (firstX + c) * 0.9 + (firstY + r) * 0.6);
      if (tree && root) {
        const middle = x + root.middle * 16, ground = y + root.foot * 16 - 1;
        items.push({ foot: y + 15, draw: (g) => this.billboard(g, tree.image, middle, ground, tree.w, tree.h, wind * 0.012), shade: (g) => this.pool(g, middle + kx * 9, ground - 3 + ky * 8, 17, 11) });
      } else if (sapling && this.sapling(id) && (wooded(c, r) || this.treetop(id) || !(this.sapling(idAt(c, r + 1)) && wooded(c, r + 1)))) {
        items.push({ foot: y + 16, draw: (g) => this.billboard(g, sapling.image, x + 8, y + 15, sapling.w, sapling.h, wind * 0.015), shade: (g) => this.pool(g, x + 8 + kx * 5, y + 12 + ky * 4, 10, 7) });
      } else if (tuft && this.meadow.isTuft(id)) {
        items.push({ foot: y + 15, draw: (g) => this.billboard(g, tuft.image, x + 8, y + 15, tuft.w + 1, tuft.h, wind * 0.07), shade: (g) => this.pool(g, x + 8, y + 13, 7, 4) });
      } else if (c >= 0 && this.meadow.isFlower(id)) {
        items.push({ foot: y + 14, draw: (g) => this.billboard(g, art, x + 8, y + 14, 16, 16, wind * 0.05, [c * 16, r * 16]), shade: (g) => this.pool(g, x + 8, y + 13, 7, 4) });
      }
    }
    return items;
  }

  /** An upright picture that leans a little from its foot. */
  private billboard(g: CanvasRenderingContext2D, image: HTMLCanvasElement, x: number, foot: number, w: number, h: number, lean: number, from?: [number, number]): void {
    const [sx, sy, s] = this.at(x, foot, 0), high = h * this.lens.cos * this.lens.stand * s;
    if (sx < -w * s || sx > 960 + w * s || sy < 0 || sy - high > 640) return;
    g.save();
    g.transform(1, 0, -lean, 1, sx, sy);
    g.imageSmoothingEnabled = !from;
    if (from) g.drawImage(image, from[0], from[1], w, h, (-w / 2) * s, -high, w * s, high);
    else g.drawImage(image, (-w / 2) * s, -high, w * s, high);
    g.restore();
  }

  private pool(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
    const [cx, cy, s] = this.at(x, y, 0);
    g.beginPath();
    g.ellipse(cx, cy, rx * s, ry * s * this.lens.sin, 0, 0, Math.PI * 2);
    g.fill();
  }

  private paint(g: CanvasRenderingContext2D, scene: Scene, actors: Actor[], light: Light, sea: (() => void) | null): void {
    const { originX, originY } = scene, { sin, cos, scale, y: cy, distance } = this.lens, W = 960, H = 640;
    g.imageSmoothingEnabled = false;
    g.fillStyle = scene.room ? '#000' : '#10142a';
    g.fillRect(0, 0, W, H);
    if (scene.soft) this.layTurf(g, originX, originY);
    for (let sy = 0; sy < H; sy++) {
      const v = (sy + 0.5 - cy) / (scale * distance), y = (v * distance) / (sin + v * cos), row = Math.floor(y - originY);
      if (row < 0 || row >= TH) continue;
      const [x, , s] = this.at(originX, y, 0);
      g.drawImage(scene.art.ground, 0, row, TW, 1, x, sy, TW * s, 1);
    }
    sea?.();
    for (const a of actors) if (a.flat) this.reflection(g, a);
    const kx = light.sx / 9, ky = Math.max(0.25, light.sy / 9), people = actors.filter((a) => !a.flat).map((a) => { const person = a.person || (a.h === PERSON_H && a.w <= PERSON_H); return this.actor(person ? { ...a, size: (a.size ?? 1) * PEOPLE } : a, kx, ky); }), items = [...scene.items, ...people].sort((a, b) => a.foot - b.foot);
    const s = this.shadows.getContext('2d');
    if (scene.soft) this.softShade(g, items, light.shadow);
    else if (s && light.shadow > 0.01) {
      s.clearRect(0, 0, W, H);
      s.imageSmoothingEnabled = false;
      s.fillStyle = '#0b1230';
      for (const i of items) i.shade?.(s);
      g.globalAlpha = Math.min(0.5, light.shadow * 1.15);
      g.drawImage(this.shadows, 0, 0);
      g.globalAlpha = 1;
    }
    const veiled = this.hiding(items, people), last = items.filter((i) => veiled.has(i)).at(-1), v = this.veil.getContext('2d'), now = performance.now();
    if (!last) this.hiddenAt = now;
    else v?.clearRect(0, 0, W, H);
    for (const i of items) {
      if (!v || !veiled.has(i)) { i.draw(g); continue; }
      v.imageSmoothingEnabled = false;
      i.draw(v);
      if (i !== last) continue;
      g.globalAlpha = Math.max(SEE_THROUGH, 1 - ((now - this.hiddenAt) / CLEARING) * (1 - SEE_THROUGH));
      g.drawImage(this.veil, 0, 0);
      g.globalAlpha = 1;
    }
    if (scene.soft) this.haze(g);
  }

  /** Every column of the house standing between the hero and the camera, so it can turn see-through as one piece. */
  private hiding(items: Item[], people: Item[]): Set<Item> {
    const hero = people.find((p) => p.body), found = new Set<Item>();
    if (!hero?.body) return found;
    const [x, y] = hero.body(), houses = items.filter((i) => i.house), queue = houses.filter((i) => i.foot > hero.foot && i.hides?.(x, y));
    for (const i of queue) {
      if (found.has(i)) continue;
      found.add(i);
      const a = i.house;
      if (a) queue.push(...houses.filter(({ house: b }) => b && Math.abs(b.c - a.c) === 1 && b.from < a.to && a.from < b.to));
    }
    return found;
  }

  private layTurf(g: CanvasRenderingContext2D, originX: number, originY: number): void {
    const { sin, cos, scale, y: cy, distance } = this.lens;
    g.imageSmoothingEnabled = true;
    for (let sy = 0; sy < 640; sy++) {
      const v = (sy + 0.5 - cy) / (scale * distance), y = (v * distance) / (sin + v * cos), row = Math.floor((y - originY) * FINE);
      if (row < 0 || row >= TH * FINE) continue;
      const [x, , s] = this.at(originX, y, 0);
      g.drawImage(this.turf, 0, row, TW * FINE, 1, x, sy, TW * s, 1);
    }
    g.imageSmoothingEnabled = false;
    const tint = this.meadow.fade(this.colours, this.unfaded());
    if (Math.min(...tint) > 0.98) return;
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = `rgb(${tint.map((t) => Math.round(t * 255)).join(',')})`;
    g.fillRect(0, 0, 960, 640);
    g.globalCompositeOperation = 'source-over';
  }

  /** Shadows drawn small and stretched back up come out with soft edges. */
  private softShade(g: CanvasRenderingContext2D, items: Item[], strength: number): void {
    const s = this.softShadows.getContext('2d');
    if (!s || strength <= 0.01) return;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.clearRect(0, 0, this.softShadows.width, this.softShadows.height);
    s.scale(1 / SHADE, 1 / SHADE);
    s.fillStyle = '#0b2a3a';
    for (const i of items) i.shade?.(s);
    g.imageSmoothingEnabled = true;
    g.globalAlpha = Math.min(0.5, strength * 1.15);
    g.drawImage(this.softShadows, 0, 0, 960, 640);
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = false;
  }

  /** Cool mist over the distance. The day's light is multiplied over it afterwards, so it follows the hour. */
  private haze(g: CanvasRenderingContext2D): void {
    const lit = Math.min(...this.meadow.fade(this.colours, this.unfaded())), mist = g.createLinearGradient(0, 0, 0, 300);
    mist.addColorStop(0, `rgba(150, 214, 214, ${HAZE * lit})`);
    mist.addColorStop(0.5, `rgba(150, 214, 206, ${HAZE * 0.36 * lit})`);
    mist.addColorStop(1, 'rgba(150, 214, 200, 0)');
    g.fillStyle = mist;
    g.fillRect(0, 0, 960, 300);
  }

  /**
   * Touching pieces of furniture stand up together at one scale, which keeps their artwork in one piece.
   * A top painted onto the square above belongs only to the piece below it. Joining it to anything else would merge
   * furniture on both sides of a gap, and hide whoever walks between them.
   */
  private furniture(art: HTMLCanvasElement, part: (c: number, r: number) => boolean, solid: (c: number, r: number) => boolean, underfoot: (c: number, r: number) => boolean, originX: number, originY: number): Item[] {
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
      // Paint that people walk over must not cover them, even when it belongs to furniture reaching nearer the camera.
      const order = (i: number) => {
        const c = i % COLS;
        let r = Math.floor(i / COLS);
        while (part(c, r) && !solid(c, r)) r++;
        return underfoot(c, r) ? originY + (r + 1) * 16 : foot;
      };
      const layers = new Map<number, number[]>();
      for (const i of group) layers.set(order(i), [...(layers.get(order(i)) ?? []), i]);
      for (const [depth, squares] of layers) items.push({
        foot: depth,
        draw: (g) => {
          const { sin } = this.lens;
          for (const i of squares) {
            const c = i % COLS, r = Math.floor(i / COLS), [x, y, s] = this.at(originX + c * 16, foot, 0);
            g.drawImage(art, c * 16, r * 16, 16, 16, x, y - (base - r) * 16 * sin * s, 16 * s + 0.6, 16 * sin * s + 0.6);
          }
        },
        shade: (g) => {
          for (const i of squares) {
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
    const undefinedAt = inside && (this.m.u16[(this.m.wram + map.data + (Math.max(0, y - 1) * map.width + x) * 2) >> 1] ?? 0) === UNDEFINED;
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

  private readonly pieces = new Map<string, Piece | null>();
  private railing(id: number): Piece | null {
    const set = this.tileset(id).set - this.m.rom, key = `${set}:${id}`, known = this.pieces.get(key);
    if (known !== undefined) return known;
    const style = fence(set, id), px = new Uint32Array(TW * 16), blank = !style || !this.square(id, 1, px, 0, 0);
    const piece = blank ? null : shapeOf(px, TW, style);
    if (!style || !blank) this.pieces.set(key, piece);
    return piece;
  }

  /** One square of fence. A rail running away from the camera is built from posts and rails so it joins the ones running across. */
  private rail(art: Artwork, piece: Piece | null, joined: boolean, u: number, v: number, x: number, y: number, kx: number, ky: number): Item[] {
    if (!piece) return [];
    const items: Item[] = [], { bar, alone, style } = piece;
    if (!alone) items.push(this.card(art.solid, art.dark, u, v, 16, 16, x, y + 16, kx, ky));
    if (!bar || !(alone || joined)) return items;
    const [from, to] = bar, wide = to - from, left = x + from, high = RAIL_H;
    for (let foot = y + POST_GAP; foot <= y + 16 - (alone ? 0 : POST_GAP); foot += POST_GAP) {
      const top = v + (foot - y - POST_GAP), row = (i: number) => top + (i < 4 ? i : 4 + ((i - 4) % 4));
      const stack = (g: CanvasRenderingContext2D, image: HTMLCanvasElement, place: (z: number) => [number, number, number]) => { for (let i = 0; i < high; i++) this.rows(g, image, u + from, row(i), wide, 1, left, (k) => place(high - i - k)); };
      items.push({ foot, draw: (g) => stack(g, art.solid, (z) => [0, foot, z]), shade: (g) => stack(g, art.dark, (z) => [z * kx, foot + z * ky, 0]) });
    }
    if (style === 'posts') return items;
    const beam = (g: CanvasRenderingContext2D, image: HTMLCanvasElement, place: (at: number) => [number, number, number]) => this.rows(g, image, u + from, v, wide, 16, left, place);
    items.push({
      foot: y + 16.1,
      draw: (g) => { beam(g, art.solid, (i) => [0, y + i, 3]); beam(g, art.solid, (i) => [0, y + i, high]); },
      shade: (g) => beam(g, art.dark, (i) => [high * kx, y + i + high * ky, 0]),
    });
    return items;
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
  private building(art: HTMLCanvasElement, x: number, originY: number, c: number, r: number, end: number, meets: number, eaves: number | null, openLeft: boolean, openRight: boolean, kx: number, ky: number, paint: Uint32Array | null, lift: number): Item {
    const front = originY + meets * 16, { roof, wall, storeys } = this.shape(r, end, meets, eaves), back = front - (roof || FLAT_TOP), u = c * 16, v = r * 16, rise = roof ? 10 * lift : 0, high = raised(storeys) * lift;
    const ridge = (t: number) => high + Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) * rise;
    return {
      foot: front,
      house: { c, from: r, to: end },
      hides: (px, py) => {
        const [near, low, s] = this.at(x, front, 0), [far, deep, t] = this.at(x, back, 0);
        return px >= Math.min(near, far) && px <= Math.max(near + 16 * s, far + 16 * t) && py < low && py > deep - ridge(1) * this.lens.cos * this.lens.stand * t;
      },
      draw: (g) => {
        if (paint) {
          for (const [deep, dark] of [[3.5, 0.14], [1.8, 0.2]] as const) { g.fillStyle = `rgba(8, 20, 36, ${dark})`; this.quad(g, [[x + (openLeft ? 4 : 0), front - 1, 0], [x + (openRight ? 12 : 16), front - 1, 0], [x + (openRight ? 12 : 16), front + deep, 0], [x + (openLeft ? 4 : 0), front + deep, 0]]); }
          if (openRight && x + 16 < 0) this.flank(g, x + 14, front, back, high, ridge, this.average(paint, u + 8, v + roof + 8));
          if (openLeft && x > 0) this.flank(g, x + 2, front, back, high, ridge, this.average(paint, u, v + roof + 8));
        }
        if (!roof) this.rows(g, art, u, v, 16, 1, x, (i) => [0, back + (front - back) * i, high], true);
        this.rows(g, art, u, v, 16, roof, x, (i) => [0, back + ((front - back) * i) / roof, ridge(1 - i / roof)], true);
        this.rows(g, art, u, v + roof, 16, wall, x, (i) => [0, front, storeys > i ? raised(storeys - i) * lift : storeys - i], true);
      },
      shade: (g) => {
        const long = Math.min(high, FRONT_H * 2), dx = long * kx, dy = long * ky;
        this.quad(g, [[x, front, 0], [x + 16, front, 0], [x + 16 + dx, front + dy, 0], [x + dx, front + dy, 0]]);
        const edge = kx > 0 ? (openRight ? x + 16 : null) : openLeft ? x : null;
        if (edge !== null) this.quad(g, [[edge, front, 0], [edge, back, 0], [edge + dx, back + dy, 0], [edge + dx, front + dy, 0]]);
      },
    };
  }

  private shape(r: number, end: number, meets: number, eaves: number | null): { roof: number; wall: number; storeys: number } {
    const roof = eaves === null ? Math.max(16, (meets - r - WALL) * 16) : Math.max(0, (eaves - r) * 16);
    return { roof, wall: Math.max(WALL_H, (end - r) * 16 - roof), storeys: eaves === null ? WALL_H : (meets - Math.max(r, eaves)) * 16 };
  }

  /** The side of a house, seen when it stands left or right of the middle. */
  private flank(g: CanvasRenderingContext2D, x: number, front: number, back: number, high: number, ridge: (t: number) => number, [r, gr, b]: [number, number, number]): void {
    const { cos, stand } = this.lens, spot = (y: number, z: number): [number, number] => { const [sx, sy, s] = this.at(x, y, 0); return [sx, sy - z * cos * stand * s]; };
    const shape = (points: [number, number][], level: number) => {
      g.fillStyle = `rgb(${Math.round(r * level)}, ${Math.round(gr * level)}, ${Math.round(b * level)})`;
      g.beginPath();
      points.forEach(([y, z], i) => { const [px, py] = spot(y, z); if (i) g.lineTo(px, py); else g.moveTo(px, py); });
      g.closePath();
      g.fill();
    };
    const deep = front + (back - front) * 0.88, steps = [0, 0.2, 0.4, 0.6, 0.8], under = steps.map((t): [number, number] => [front + (deep - front) * t, ridge(t) - 2]);
    under.push([deep, ridge(0.8) - 8]);
    shape([[front, 0], ...under, [deep, 0]], 0.68);
    shape([[front, high - 7], ...under, [deep, ridge(0.8) - 12]], 0.5);
    for (const z of [8, 16]) shape([[front, z], [front, z + 1], [deep, z + 1], [deep, z]], 0.58);
    shape([[front, 0], [front, 4], [deep, 4], [deep, 0]], 0.46);
  }

  private average(px: Uint32Array, u: number, v: number): [number, number, number] {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = v; y < v + 16; y += 3) for (let x = u; x < u + 8; x++) { const c = px[y * TW + x] ?? 0; if (!c) continue; r += c & 255; g += (c >> 8) & 255; b += (c >> 16) & 255; n++; }
    return n ? [r / n, g / n, b / n] : [120, 120, 130];
  }

  /** Shades a column of a house where its shape would catch less light, and lights its windows after dark. */
  private relief(px: Uint32Array, c: number, r: number, end: number, meets: number, eaves: number | null, originX: number, originY: number, lamp: number, lift: number): void {
    const { roof, wall } = this.shape(r, end, meets, eaves), top = r * 16, tall = (end - r) * 16, floors = new Map<number, { panes: number; height: number }>();
    for (let y = 0; y < tall; y++) {
      const down = y - roof, level = down < 0 ? 1.08 - 0.2 * Math.min(1, y / (lift > 1 ? GYM_ROOF : roof)) : down < 7 ? 0.76 + down * 0.034 : wall - down < 5 ? 0.84 : 1;
      for (let x = 0; x < 16; x++) {
        const i = (top + y) * TW + c * 16 + x, p = px[i] ?? 0;
        if (!p) continue;
        let red = p & 255, green = (p >> 8) & 255, blue = (p >> 16) & 255;
        if (down >= 3 && blue > 130 && blue > red * 1.35 && blue > green * 0.9) {
          const up = wall - down, floor = floors.get(up >> 5) ?? { panes: 0, height: 0 };
          floor.panes++;
          floor.height += up;
          floors.set(up >> 5, floor);
          red += (255 - red) * lamp; green += (226 - green) * lamp; blue += (140 - blue) * lamp;
        } else { red *= level; green *= level; blue *= level; }
        px[i] = 0xff000000 | (Math.min(255, blue) << 16) | (Math.min(255, green) << 8) | Math.min(255, red);
      }
    }
    for (const { panes, height } of floors.values()) if (panes > 14) this.glows.push({ x: originX + c * 16 + 8, y: originY + meets * 16, z: raised(height / panes) * lift });
  }

  /** Light from the windows, added after the night has darkened everything else. */
  glow(g: CanvasRenderingContext2D, lamp: number): void {
    if (lamp < 0.05 || !this.glows.length) return;
    const { cos, stand } = this.lens;
    g.globalCompositeOperation = 'lighter';
    for (const { x, y, z } of this.glows) {
      const [sx, sy, s] = this.at(x, y, 0), pane = sy - z * cos * stand * s;
      for (const [cy, size, strength] of [[pane, 17, 0.42], [sy + 9 * s, 20, 0.16]] as const) {
        const warm = g.createRadialGradient(sx, cy, 0, sx, cy, size * s);
        warm.addColorStop(0, `rgba(255, 176, 84, ${strength * lamp})`);
        warm.addColorStop(1, 'rgba(255, 150, 60, 0)');
        g.fillStyle = warm;
        g.fillRect(sx - size * s, cy - size * s, size * s * 2, size * s * 2);
      }
    }
    g.globalCompositeOperation = 'source-over';
  }

  /** A reflection lies on the water itself, so it is laid down with the ground instead of standing on it. */
  private reflection(g: CanvasRenderingContext2D, { image, x, y, w, h }: Actor): void {
    const s = this.sprite.getContext('2d');
    if (!s) return;
    s.globalCompositeOperation = 'source-over';
    s.putImageData(image, 0, 0);
    this.rows(g, this.sprite, 0, 0, w, h, x - 120, (i) => [0, y - 88 + i, 0]);
  }

  /** A small shadow on the boards. The big soft one falls on the ground, far below. */
  private footprint(g: CanvasRenderingContext2D, x: number, foot: number, up: number): void {
    const [cx, cy, s] = this.at(x, foot - 2, up);
    g.fillStyle = 'rgba(11, 18, 48, 0.3)';
    g.beginPath();
    g.ellipse(cx, cy, 6 * s, 2.5 * s, 0, 0, Math.PI * 2);
    g.fill();
  }

  private actor({ image, x, y, w, h, shadow, size = 1, behind, hero, z: up = 0 }: Actor, kx: number, ky: number): Item {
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
      } else this.rows(g, this.sprite, 0, 0, w, h, left, (i) => [0, foot, up + h - i]);
    };
    const sized = (g: CanvasRenderingContext2D, dark: boolean) => {
      if (size === 1) { paint(g, dark); return; }
      const [cx, cy] = this.at(left + w / 2, foot, dark ? 0 : up);
      g.save();
      g.translate(cx, cy);
      g.scale(size, size);
      g.translate(-cx, -cy);
      paint(g, dark);
      g.restore();
    };
    return { ...(hero ? { body: (): [number, number] => { const [cx, cy, s] = this.at(left + w / 2, foot, up); return [cx, cy - 8 * s]; } } : {}), foot: foot + (behind ? -24 : up ? 1.7 : 0.5), draw: (g) => { if (up) this.footprint(g, left + w / 2, foot, up); sized(g, false); }, ...(shadow && !up ? { shade: (g: CanvasRenderingContext2D) => sized(g, true) } : {}) };
  }
}
