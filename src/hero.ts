type Bytes = Uint8Array;
type Rgb = [number, number, number];
export type Slot = 'boy' | 'girl';
/** The hero from Emerald, or the one from the player's copy of Black. */
export type Art = 'game' | 'black';
export interface Look { art: Art; slot: Slot }

const FRONT_PICS = 0x305654, PICTURE = 0x800, SIDE = 64;
const SLOTS = { boy: { battle: 0xd61a30, picture: 71 }, girl: { battle: 0xd61d58, picture: 72 } } as const;

const packed = (at: number, i: number) => at + 5 + i * 2 + (i >> 2);
const word = (rom: Bytes, at: number) => ((rom[at] ?? 0) | ((rom[at + 1] ?? 0) << 8) | ((rom[at + 2] ?? 0) << 16) | ((rom[at + 3] ?? 0) << 24)) >>> 0;

export function supportsHero(rom: Bytes): boolean {
  return rom.length === 0x1000000 && Object.values(SLOTS).every((s) => rom[s.battle] === 0x10 && rom[s.battle + 1] === 0x20
    && [4, 13, 22, 31].every((i) => rom[s.battle + i] === 0) && word(rom, FRONT_PICS + s.picture * 8 + 4) === (PICTURE | (s.picture << 16)));
}

/** The hero's battle colours as the cartridge copy holds them, to recognise their picture on screen. */
export const battleColour = (slot: Slot, i: number): number => packed(SLOTS[slot].battle, i);

const colour = (rom: Bytes, at: number): Rgb => {
  const c = (rom[at] ?? 0) | ((rom[at + 1] ?? 0) << 8);
  return [(c & 31) * 8.226, ((c >> 5) & 31) * 8.226, ((c >> 10) & 31) * 8.226];
};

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

/** Emerald's own full picture of the hero, facing us. */
export function portrait(rom: Bytes, slot: Slot): ImageData {
  const { battle, picture } = SLOTS[slot], tiles = unpack(rom, word(rom, FRONT_PICS + picture * 8) - 0x08000000), image = new ImageData(SIDE, SIDE), across = SIDE / 8;
  for (let i = 0; i < tiles.length * 2; i++) {
    const tile = i >> 6, x = (tile % across) * 8 + (i & 7), y = Math.floor(tile / across) * 8 + ((i & 63) >> 3), v = ((tiles[i >> 1] ?? 0) >> (i & 1 ? 4 : 0)) & 15;
    if (v) image.data.set([...colour(rom, packed(battle, v)), 255], (y * SIDE + x) * 4);
  }
  return image;
}

export function loadLook(): Look {
  try {
    const v = JSON.parse(localStorage.getItem('hero-4') ?? 'null') as Look | null;
    // Looks saved while colours could be changed have an art of their own. They were the original hero underneath.
    if (v && v.slot in SLOTS) return { art: v.art === 'black' ? 'black' : 'game', slot: v.slot };
  } catch { /* unreadable settings: fall back to the starting look */ }
  return { art: 'game', slot: 'boy' };
}
export const saveLook = (look: Look): void => localStorage.setItem('hero-4', JSON.stringify(look));
