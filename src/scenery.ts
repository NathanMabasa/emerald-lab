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
const LOGO = { tiles: 0xdde690, map: 0xde0644, colours: 0xdde258 };
const SIGNAL = { tiles: 0x2ed24c, colours: 0x2ed22c, first: 1, count: 4, adapter: [1, 2, 3, 4], waves: [5, 6] };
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

export function logo(rom: Bytes): HTMLCanvasElement {
  const tiles = unpack(rom, LOGO.tiles, 0x4000), map = unpack(rom, LOGO.map, 0x400), paint = colours(rom, LOGO.colours, 240);
  return picture(176, 60, (x, y) => {
    const n = large(tiles, map[(y >> 3) * 32 + ((x + 3) >> 3)] ?? 0, (x + 3) & 7, y & 7);
    return n && n < 240 ? paint[n] : undefined;
  });
}

/** The game's own picture of a wireless link, from no waves to all of them, lifted off its card. The waves turn white to show against the sky. */
export function signal(rom: Bytes): HTMLCanvasElement[] {
  const tiles = unpack(rom, SIGNAL.tiles, 0x400), paint = colours(rom, SIGNAL.colours, 16);
  return Array.from({ length: SIGNAL.count }, (_, n) => picture(16, 16, (x, y) => {
    if (x < 2 || x > 13 || y < 1 || y > 14) return undefined;
    const v = small(tiles, (SIGNAL.first + n) * 4 + (y >> 3) * 2 + (x >> 3), x & 7, y & 7);
    return SIGNAL.waves.includes(v) ? [255, 255, 255] : SIGNAL.adapter.includes(v) ? paint[v] : undefined;
  }));
}
