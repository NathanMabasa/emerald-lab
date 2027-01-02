/** Reads the hero's team out of the running game. */
const COUNT = 0x244e9, PARTY = 0x244ec, MEMBER = 100, NATIONAL_NUMBER = 0x31dc82, LAST_SPECIES = 411, EGG = 4;
const SPECIES = 0x3203cc, SPECIES_SIZE = 28, TYPES = 6, GENDER = 16, ALWAYS_MALE = 0, ALWAYS_FEMALE = 254, NO_GENDER = 255;
export const MOVES = 0x31c898, MOVE_SIZE = 12, MOVE_NAMES = 0x31977c, MOVE_NAME = 13, ITEMS = 0x5839a0, ITEM_SIZE = 44, LAST_ITEM = 376;
// Each Pokemon's data is four shuffled blocks. Its own number, modulo 24, gives the place of the species block and the moves block.
export const SPECIES_BLOCK = [0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 2, 3, 1, 1, 2, 3, 2, 3, 1, 1, 2, 3, 2, 3];
const MOVES_BLOCK = [1, 1, 2, 3, 2, 3, 0, 0, 0, 0, 0, 0, 2, 3, 1, 1, 3, 2, 2, 3, 1, 1, 3, 2];
const letter = (c: number): string => (c >= 0xbb && c <= 0xd4 ? String.fromCharCode(65 + c - 0xbb) : c >= 0xd5 && c <= 0xee ? String.fromCharCode(97 + c - 0xd5) : c >= 0xa1 && c <= 0xaa ? String(c - 0xa1) : ({ 0: ' ', 0x1b: 'é', 0xfe: '\n', 0xb8: ',', 0xab: '!', 0xac: '?', 0xad: '.', 0xae: '-', 0xb4: "'", 0xb5: '♂', 0xb6: '♀' })[c] ?? '');

/** Text as the game stores it, ending at the first 0xff. */
export function words(u8: Uint8Array, at: number, limit: number): string {
  let out = '';
  for (let i = 0; i < limit && u8[at + i] !== 0xff; i++) out += letter(u8[at + i] ?? 0);
  return out;
}

export interface Move { id: number; name: string; type: number; pp: number }
export type Status = 'SLP' | 'PSN' | 'BRN' | 'FRZ' | 'PAR' | 'FNT' | null;
export interface Member {
  dex: number; shiny: boolean; egg: boolean; name: string; level: number; hp: number; max: number; status: Status;
  gender: '♂' | '♀' | ''; types: number[]; stats: number[]; moves: Move[]; item: string;
}

/** Someone kept in a box. The game stores less about them than about the team. */
export interface Stored { dex: number; shiny: boolean; egg: boolean; name: string; gender: Member['gender']; types: number[]; item: string }
export const STORED_SIZE = 80;

export function readStored(u8: Uint8Array, at: number, rom: number): Stored | null {
  const view = new DataView(u8.buffer), id = view.getUint32(at, true), owner = view.getUint32(at + 4, true);
  if (!id && !owner) return null;
  const growth = (view.getUint32(at + 32 + (SPECIES_BLOCK[id % 24] ?? 0) * 12, true) ^ id ^ owner) >>> 0, species = growth & 0xffff, item = growth >>> 16;
  if (species < 1 || species > LAST_SPECIES) return null;
  const about = rom + SPECIES + species * SPECIES_SIZE, ratio = u8[about + GENDER] ?? NO_GENDER;
  return {
    dex: view.getUint16(rom + NATIONAL_NUMBER + (species - 1) * 2, true),
    shiny: ((id >>> 16) ^ (id & 0xffff) ^ (owner >>> 16) ^ (owner & 0xffff)) < 8,
    egg: ((u8[at + 0x13] ?? 0) & EGG) !== 0,
    name: words(u8, at + 8, 10),
    gender: ratio === NO_GENDER ? '' : ratio === ALWAYS_MALE ? '♂' : ratio === ALWAYS_FEMALE || (id & 0xff) < ratio ? '♀' : '♂',
    types: [...new Set([u8[about + TYPES] ?? 0, u8[about + TYPES + 1] ?? 0])],
    item: item && item <= LAST_ITEM ? words(u8, rom + ITEMS + item * ITEM_SIZE, 14) : '',
  };
}

export function readParty(u8: Uint8Array, wram: number, rom: number): Member[] {
  const view = new DataView(u8.buffer), team: Member[] = [];
  const text = (at: number, limit: number) => words(u8, at, limit);
  for (let n = 0; n < Math.min(6, u8[wram + COUNT] ?? 0); n++) {
    const at = wram + PARTY + n * MEMBER, id = view.getUint32(at, true), owner = view.getUint32(at + 4, true);
    const word = (block: number, i: number) => (view.getUint32(at + 32 + block * 12 + i * 4, true) ^ id ^ owner) >>> 0;
    const growth = word(SPECIES_BLOCK[id % 24] ?? 0, 0), species = growth & 0xffff, item = growth >>> 16, block = MOVES_BLOCK[id % 24] ?? 0;
    if (species < 1 || species > LAST_SPECIES) continue;
    const about = rom + SPECIES + species * SPECIES_SIZE, ratio = u8[about + GENDER] ?? NO_GENDER, points = word(block, 2);
    const known = [word(block, 0) & 0xffff, word(block, 0) >>> 16, word(block, 1) & 0xffff, word(block, 1) >>> 16];
    const s = view.getUint32(at + 0x50, true), hp = view.getUint16(at + 0x56, true);
    team.push({
      dex: view.getUint16(rom + NATIONAL_NUMBER + (species - 1) * 2, true),
      shiny: ((id >>> 16) ^ (id & 0xffff) ^ (owner >>> 16) ^ (owner & 0xffff)) < 8,
      egg: ((u8[at + 0x13] ?? 0) & EGG) !== 0,
      name: text(at + 8, 10), level: u8[at + 0x54] ?? 0, hp, max: view.getUint16(at + 0x58, true),
      status: !hp ? 'FNT' : s & 7 ? 'SLP' : s & 0x88 ? 'PSN' : s & 0x10 ? 'BRN' : s & 0x20 ? 'FRZ' : s & 0x40 ? 'PAR' : null,
      gender: ratio === NO_GENDER ? '' : ratio === ALWAYS_MALE ? '♂' : ratio === ALWAYS_FEMALE || (id & 0xff) < ratio ? '♀' : '♂',
      types: [...new Set([u8[about + TYPES] ?? 0, u8[about + TYPES + 1] ?? 0])],
      stats: [0x5a, 0x5c, 0x60, 0x62, 0x5e].map((k) => view.getUint16(at + k, true)),
      moves: known.flatMap((m, i) => (m ? [{ id: m, name: text(rom + MOVE_NAMES + m * MOVE_NAME, MOVE_NAME), type: u8[rom + MOVES + m * MOVE_SIZE + 2] ?? 0, pp: (points >>> (i * 8)) & 255 }] : [])),
      item: item && item <= LAST_ITEM ? text(rom + ITEMS + item * ITEM_SIZE, 14) : '',
    });
  }
  return team;
}
