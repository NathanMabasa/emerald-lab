import type { Black } from './black';

type Bytes = Uint8Array<ArrayBuffer>;
type Rgb = [number, number, number];
interface Sheet { px: Uint8Array; w: number; h: number }
export type Slot = 'boy' | 'girl';
export type Part = 'skin' | 'hair' | 'outfit' | 'shirt' | 'trim';
export type Colours = Record<Part, string>;
export type Art = 'game' | 'recolour' | 'black';
export interface Look { art: Art; slot: Slot; colours: Colours }

const ROM_BASE = 0x08000000, FRONT_PICS = 0x305654, PICTURE = 0x800;
const SLOTS = {
  boy: { walk: 0x4987f8, reflection: 0x499c18, battle: 0xd61a30, frames: 0x4975f8, picture: 71 },
  girl: { walk: 0x4a4278, reflection: 0x4a4298, battle: 0xd61d58, frames: 0x4a3078, picture: 72 },
} as const;

export const PRESETS: Record<string, Pick<Look, 'colours'>> = {
  Ember: { colours: { skin: '#b57a50', hair: '#b5562f', outfit: '#4a78b8', shirt: '#e0592f', trim: '#ffd05a' } },
  Tide: { colours: { skin: '#f2c9a5', hair: '#d9873c', outfit: '#38a8b8', shirt: '#f4f1e4', trim: '#d7f06a' } },
  Dusk: { colours: { skin: '#9a6444', hair: '#7a55a8', outfit: '#5b78c0', shirt: '#b56be0', trim: '#ffb45e' } },
  Grove: { colours: { skin: '#e0a878', hair: '#4cc46c', outfit: '#a8784c', shirt: '#efe2bd', trim: '#e2703a' } },
};
export const newLook = (): Look => ({ art: 'game', slot: 'boy', ...structuredClone(PRESETS.Ember as Pick<Look, 'colours'>) });

const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

const packed = (at: number, i: number) => at + 5 + i * 2 + (i >> 2);
const put = (rom: Bytes, at: number, rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => Math.max(0, Math.min(31, Math.round(v / 8.226)))) as Rgb;
  const c = r | (g << 5) | (b << 10);
  rom[at] = c & 255;
  rom[at + 1] = c >> 8;
};

export function supportsHero(rom: Bytes): boolean {
  if (rom.length !== 0x1000000) return false;
  const view = new DataView(rom.buffer);
  const art = Object.values(SLOTS).every((s) => rom[s.battle] === 0x10 && rom[s.battle + 1] === 0x20
    && [4, 13, 22, 31].every((i) => rom[s.battle + i] === 0) && view.getUint32(FRONT_PICS + s.picture * 8 + 4, true) === (PICTURE | (s.picture << 16)));
  return art;
}

// Which of the game hero's 16 colours belong to which part, lightest first.
const GAME_PARTS: Record<Slot, Record<Part, number[]>> = {
  boy: { skin: [1, 2, 3, 4], outfit: [5, 6, 7, 8], hair: [9], trim: [10, 11], shirt: [12, 13] },
  girl: { skin: [1, 2, 3, 4], outfit: [5, 6], hair: [7, 8], trim: [10, 11], shirt: [12, 13] },
};
const get = (rom: Bytes, at: number): Rgb => {
  const c = (rom[at] ?? 0) | ((rom[at + 1] ?? 0) << 8);
  return [(c & 31) * 8.226, ((c >> 5) & 31) * 8.226, ((c >> 10) & 31) * 8.226];
};
const luma = ([r, g, b]: Rgb) => r * 0.3 + g * 0.59 + b * 0.11;

/** Keeps the artist's own shading steps and changes only the hue they are applied to. */
function recolour(rom: Bytes, look: Look): void {
  const slot = SLOTS[look.slot], places = [(i: number) => slot.walk + i * 2, (i: number) => packed(slot.battle, i), (i: number) => slot.reflection + i * 2];
  for (const [part, indexes] of Object.entries(GAME_PARTS[look.slot]) as [Part, number[]][]) {
    places.forEach((at, n) => {
      const top = luma(get(rom, at(indexes[0] ?? 0))) || 1;
      for (const i of indexes) {
        const by = Math.min(1, luma(get(rom, at(i))) / top), c = parse(look.colours[part]).map((v) => v * by) as Rgb;
        put(rom, at(i), n === 2 ? (c.map((v) => v + (255 - v) * 0.4) as Rgb) : c);
      }
    });
  }
}

/** The hero's battle colours as the cartridge copy holds them now, to recognise their picture on screen. */
export const battleColour = (slot: Slot, i: number): number => packed(SLOTS[slot].battle, i);

/** Where each hero palette sits in the cartridge, and how to find one of its 16 colours. */
export function heroPalettes(): { at: number; size: number; colour: (i: number) => number }[] {
  return Object.values(SLOTS).flatMap((s) => [
    { at: s.walk, size: 32, colour: (i: number) => s.walk + i * 2 },
    { at: s.reflection, size: 32, colour: (i: number) => s.reflection + i * 2 },
    { at: s.battle, size: packed(0, 15) + 2, colour: (i: number) => packed(s.battle, i) },
  ]);
}

export function dress(source: Bytes, look: Look): Bytes {
  const rom = source.slice();
  if (look.art === 'recolour') recolour(rom, look);
  return rom;
}

function paint(g: CanvasRenderingContext2D, sheet: Sheet, colours: Rgb[], x: number, y: number, mirror = false): void {
  const image = g.getImageData(x, y, sheet.w, sheet.h);
  sheet.px.forEach((c, i) => {
    const at = mirror ? i - (i % sheet.w) + sheet.w - 1 - (i % sheet.w) : i;
    if (c) image.data.set([...(colours[c] as Rgb), 255], at * 4);
  });
  g.putImageData(image, x, y);
}

function unpack(rom: Bytes, at: number): Bytes {
  const out = new Uint8Array(PICTURE);
  let from = at + 4, to = 0;
  while (to < out.length && from < rom.length) {
    const flags = rom[from++] ?? 0;
    for (let bit = 7; bit >= 0 && to < out.length; bit--) {
      if (!((flags >> bit) & 1)) { out[to++] = rom[from++] ?? 0; continue; }
      const pair = ((rom[from] ?? 0) << 8) | (rom[from + 1] ?? 0);
      from += 2;
      for (let n = (pair >> 12) + 3; n > 0 && to < out.length; n--, to++) out[to] = out[to - (pair & 0xfff) - 1] ?? 0;
    }
  }
  return out;
}

function fromTiles(data: Uint8Array, w: number, h: number): Sheet {
  const sheet: Sheet = { px: new Uint8Array(w * h), w, h };
  for (let i = 0; i < (w * h) / 2; i++) {
    const tile = i >> 5, x = (tile % (w / 8)) * 8 + (i & 3) * 2, y = Math.floor(tile / (w / 8)) * 8 + ((i & 31) >> 2), v = data[i] ?? 0;
    sheet.px[y * w + x] = v & 15;
    sheet.px[y * w + x + 1] = v >> 4;
  }
  return sheet;
}

/** Shows the hero exactly as the game will: artwork and colours are read back from the dressed ROM. */
function previewGame(g: CanvasRenderingContext2D, rom: Bytes, look: Look, tick: number): void {
  const slot = SLOTS[look.slot], colours = Array.from({ length: 16 }, (_, i) => get(rom, slot.walk + i * 2));
  const battle = colours.map((_, i) => get(rom, packed(slot.battle, i)));
  const picture = new DataView(rom.buffer).getUint32(FRONT_PICS + slot.picture * 8, true) - ROM_BASE;
  const frame = (still: number, step: number) => {
    const n = tick % 2 ? step + (tick % 4 === 3 ? 1 : 0) : still;
    return fromTiles(rom.subarray(slot.frames + n * 0x100, slot.frames + (n + 1) * 0x100), 16, 32);
  };
  paint(g, fromTiles(unpack(rom, picture), 64, 64), battle, 0, 0);
  paint(g, frame(0, 3), colours, 66, 0);
  paint(g, frame(1, 5), colours, 82, 0);
  paint(g, frame(2, 7), colours, 66, 32);
  paint(g, frame(2, 7), colours, 82, 32, true);
}

export function preview(canvas: HTMLCanvasElement, look: Look, tick: number, dressed: Bytes | null, black: Black): void {
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  const pose = look.art === 'black' ? black.pose(look.slot, false) : null;
  if (!pose) { if (dressed) previewGame(g, dressed, look, tick); return; }
  g.putImageData(pose, -8, 0);
  const step = [0, 1, 0, 2][tick % 4] ?? 0;
  (['down', 'up', 'left', 'right'] as const).forEach((way, i) => { const f = black.walker(look.slot, 'walk', way, step); if (f) g.putImageData(f, 66 + (i & 1) * 32, 6 + (i >> 1) * 36); });
}

export function loadLook(): Look {
  try {
    const v = JSON.parse(localStorage.getItem('hero-4') ?? 'null') as Look | null, fresh = newLook();
    const ok = v && ['game', 'recolour', 'black'].includes(v.art) && v.slot in SLOTS && (Object.keys(fresh.colours) as Part[]).every((p) => /^#[0-9a-f]{6}$/i.test(v.colours[p]));
    if (ok) return v;
  } catch { /* unreadable settings: fall back to the starting look */ }
  return newLook();
}
export const saveLook = (look: Look): void => localStorage.setItem('hero-4', JSON.stringify(look));
