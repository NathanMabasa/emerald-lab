import { unpack } from './world';

/** The scenery from Emerald's own ending and its title logo, read from the player's cartridge. */
type Bytes = Uint8Array;
type Rgb = [number, number, number];
interface Passer { tile: number; wide: number; tall: number; every: number[]; y: number; speed: number }
interface Scene { tiles: number; map: number; colours: number; banks: number; grass: number; speeds: [number, number]; sheet: number; paint: number; passers: Passer[] }
export interface Layer { image: HTMLCanvasElement; speed: number }
export interface Drift { image: HTMLCanvasElement; every: number[]; y: number; speed: number }
export interface Setting { back: Layer; middle: Layer; grass: Layer; drifts: Drift[] }

const SPAN = 256, GRASS = { tiles: 0x5f0740, map: 0x5f0bc0 };
const LOGO = { tiles: 0xdde690, map: 0xde0644, colours: 0xdde258, banner: 0xddfd94, bannerColours: 0xdde438 };
const BAR = { tiles: 0xc11bdc, colours: 0xc11bbc, cap: 2, empty: 3, full: 11 };
const POKEDEX = 0x56b5b0, ENTRY = 32, HEIGHT = 12;
const slow = 0x80 / 0x10000, brisk = 0x2000 / 0x10000;
const CLOUDS: Passer[] = [
  { tile: 22, wide: 16, tall: 8, every: [8, 56, 240], y: 46, speed: 0x100 / 0x10000 },
  { tile: 20, wide: 16, tall: 8, every: [100, 152], y: 44, speed: 0x400 / 0x10000 },
  { tile: 16, wide: 16, tall: 16, every: [192, 56], y: 40, speed: 0x800 / 0x10000 },
  { tile: 0, wide: 32, tall: 32, every: [72, 158], y: 32, speed: 0xc00 / 0x10000 },
];
const TREES: Passer[] = [
  { tile: 24, wide: 16, tall: 32, every: [56, 120, 184, 248], y: 88, speed: 0x800 / 0x10000 },
  { tile: 16, wide: 16, tall: 32, every: [40, 104, 168, 232], y: 88, speed: 0x1000 / 0x10000 },
  { tile: 0, wide: 32, tall: 32, every: [16, 80, 144, 208], y: 88, speed: 0x2000 / 0x10000 },
];
const HOUSES: Passer[] = [{ tile: 0, wide: 32, tall: 32, every: [24, 64, 104, 144, 184, 224], y: 88, speed: 0x1000 / 0x10000 }];
const SEA = { tiles: 0x5f0dbc, map: 0x5f1398, banks: 3, speeds: [slow / 4, slow] as [number, number], sheet: 0x5f16a8, passers: CLOUDS };
const SCENES = {
  sea: { ...SEA, colours: 0x5f0cfc, grass: 0x5f06e0, paint: 0x5f1668 },
  sunset: { ...SEA, colours: 0x5f0d5c, grass: 0x5f0700, paint: 0x5f1688 },
  forest: { tiles: 0x5f1824, map: 0x5f1eac, colours: 0x5f17e4, banks: 1, grass: 0x5f06e0, speeds: [slow / 4, brisk], sheet: 0x5f21d0, paint: 0x5f21b0, passers: TREES },
  city: { tiles: 0x5f235c, map: 0x5f2568, colours: 0x5f231c, banks: 2, grass: 0x5f0720, speeds: [slow / 4, brisk], sheet: 0x5f2814, paint: 0x5f2548, passers: HOUSES },
} satisfies Record<string, Scene>;
export type Hour = keyof typeof SCENES;
export const hourly = (hour: number): Hour => (hour >= 5 && hour < 10 ? 'sea' : hour >= 10 && hour < 17 ? 'forest' : hour >= 17 && hour < 20 ? 'sunset' : 'city');

const colours = (rom: Bytes, at: number, count: number): Rgb[] => Array.from({ length: count }, (_, i) => {
  const c = (rom[at + i * 2] ?? 0) | ((rom[at + i * 2 + 1] ?? 0) << 8);
  return [(c & 31) * 8.226, ((c >> 5) & 31) * 8.226, ((c >> 10) & 31) * 8.226];
});

function picture(wide: number, tall: number, at: (x: number, y: number) => Rgb | undefined): HTMLCanvasElement {
  const out = Object.assign(document.createElement('canvas'), { width: wide, height: tall }), image = new ImageData(wide, tall);
  for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) { const c = at(x, y); if (c) image.data.set([...c, 255], (y * wide + x) * 4); }
  out.getContext('2d')?.putImageData(image, 0, 0);
  return out;
}

const small = (tiles: Bytes, tile: number, x: number, y: number) => ((tiles[tile * 32 + y * 4 + (x >> 1)] ?? 0) >> (x & 1 ? 4 : 0)) & 15;
const large = (tiles: Bytes, tile: number, x: number, y: number) => tiles[tile * 64 + y * 8 + x] ?? 0;

const sprite = (tiles: Bytes, first: number, wide: number, tall: number, paint: Rgb[]) =>
  picture(wide, tall, (x, y) => { const v = small(tiles, first + (y >> 3) * (wide >> 3) + (x >> 3), x & 7, y & 7); return v ? paint[v] : undefined; });

/** solid fills the see-through colour, for the layer with nothing behind it. */
function layer(tiles: Bytes, map: Bytes, paint: Rgb[], bank: number, solid: boolean): HTMLCanvasElement {
  return picture(SPAN, SPAN, (x, y) => {
    const at = ((y >> 3) * 32 + (x >> 3)) * 2, entry = (map[at] ?? 0) | ((map[at + 1] ?? 0) << 8);
    const v = small(tiles, entry & 1023, entry & 0x400 ? 7 - (x & 7) : x & 7, entry & 0x800 ? 7 - (y & 7) : y & 7);
    return v ? paint[((entry >> 12) - bank) * 16 + v] : solid ? paint[0] : undefined;
  });
}

export function setting(rom: Bytes, hour: Hour): Setting {
  const s = SCENES[hour], tiles = unpack(rom, s.tiles, 0x4000), map = unpack(rom, s.map, 0x1000), paint = colours(rom, s.colours, s.banks * 16);
  const sheet = unpack(rom, s.sheet, 0x400), tint = colours(rom, s.paint, 16);
  return {
    back: { image: layer(tiles, map.subarray(0, 0x800), paint, 0, true), speed: s.speeds[0] },
    middle: { image: layer(tiles, map.subarray(0x800), paint, 0, false), speed: s.speeds[1] },
    grass: { image: layer(unpack(rom, GRASS.tiles, 0x4000), unpack(rom, GRASS.map, 0x800), colours(rom, s.grass, 16), 15, false), speed: 2 },
    drifts: s.passers.map((p) => ({ image: sprite(sheet, p.tile, p.wide, p.tall, tint), every: p.every.map((x) => x - p.wide / 2), y: p.y - p.tall / 2, speed: p.speed })),
  };
}

/** The game's green health bar, empty and full, so any amount can be shown by drawing part of each. */
export function bar(rom: Bytes, cells: number): { empty: HTMLCanvasElement; full: HTMLCanvasElement } {
  const paint = colours(rom, BAR.colours, 16), tiles = rom.subarray(BAR.tiles);
  const made = (tile: number) => picture(cells * 8 + 2, 8, (x, y) => { const edge = x === 0 || x === cells * 8 + 1, v = edge ? small(tiles, BAR.cap, 7, y) : small(tiles, tile, (x - 1) & 7, y); return v ? paint[v] : undefined; });
  return { empty: made(BAR.empty), full: made(BAR.full) };
}

/** How tall the Pokedex says a Pokemon is, in metres. */
export const metres = (rom: Bytes, dex: number): number => ((rom[POKEDEX + dex * ENTRY + HEIGHT] ?? 0) | ((rom[POKEDEX + dex * ENTRY + HEIGHT + 1] ?? 0) << 8)) / 10;

export function logo(rom: Bytes): HTMLCanvasElement {
  const tiles = unpack(rom, LOGO.tiles, 0x4000), map = unpack(rom, LOGO.map, 0x400), paint = colours(rom, LOGO.colours, 240), banner = unpack(rom, LOGO.banner, 0x1000), tint = colours(rom, LOGO.bannerColours, 16);
  return picture(176, 84, (x, y) => {
    const u = x - 34, v = y - 50;
    if (u >= 0 && u < 128 && v >= 0 && v < 32) { const n = large(banner, (u >> 6) * 32 + (v >> 3) * 8 + ((u & 63) >> 3), u & 7, v & 7); if (n) return tint[n]; }
    const n = large(tiles, map[(y >> 3) * 32 + ((x + 3) >> 3)] ?? 0, (x + 3) & 7, y & 7);
    return n && n < 240 ? paint[n] : undefined;
  });
}
