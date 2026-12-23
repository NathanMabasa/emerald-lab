import type { Air } from './sky';

/** Who can carry the hero over water, and what the sea is doing. */
export interface Surfer { dex: number; shiny: boolean; name: string; metres: number }
export type Water = 'calm' | 'choppy' | 'rough';
/** Smallest Pokemon, in metres, that can set out from the shore. */
export const NEEDS: Record<Water, number> = { calm: 0, choppy: 0.5, rough: 1 };

const COUNT = 0x244e9, PARTY = 0x244ec, MEMBER = 100, NATIONAL_NUMBER = 0x31dc82, HEIGHTS = 0x56b5b0 + 12, LAST_SPECIES = 411, SURF = 57, EGG = 4;
// Each Pokemon's data is four shuffled blocks. Its own number, modulo 24, gives the place of the species block and the moves block.
const SPECIES_BLOCK = [0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 2, 3, 1, 1, 2, 3, 2, 3, 1, 1, 2, 3, 2, 3];
const MOVES_BLOCK = [1, 1, 2, 3, 2, 3, 0, 0, 0, 0, 0, 0, 2, 3, 1, 1, 3, 2, 2, 3, 1, 1, 3, 2];
const letter = (c: number): string => (c >= 0xbb && c <= 0xd4 ? String.fromCharCode(65 + c - 0xbb) : c >= 0xd5 && c <= 0xee ? String.fromCharCode(97 + c - 0xd5) : c >= 0xa1 && c <= 0xaa ? String(c - 0xa1) : ({ 0: ' ', 0x1b: 'é', 0xad: '.', 0xae: '-', 0xb4: "'", 0xb5: '♂', 0xb6: '♀' })[c] ?? '');

export function waterFor({ rain, snow }: Pick<Air, 'rain' | 'snow'>): Water { return rain > 0.5 ? 'rough' : snow > 0.5 ? 'choppy' : 'calm'; }

/** The biggest party member that knows Surf. */
export function findSurfer(u8: Uint8Array, wram: number, rom: number): Surfer | null {
  const view = new DataView(u8.buffer);
  let best: Surfer | null = null;
  for (let n = 0; n < Math.min(6, u8[wram + COUNT] ?? 0); n++) {
    const at = wram + PARTY + n * MEMBER, id = view.getUint32(at, true), owner = view.getUint32(at + 4, true);
    if ((u8[at + 0x13] ?? 0) & EGG) continue;
    const word = (block: number, i: number) => (view.getUint32(at + 32 + block * 12 + i * 4, true) ^ id ^ owner) >>> 0;
    const moves = MOVES_BLOCK[id % 24] ?? 0, known = [0, 1].flatMap((i) => [word(moves, i) & 0xffff, word(moves, i) >>> 16]);
    const species = word(SPECIES_BLOCK[id % 24] ?? 0, 0) & 0xffff;
    if (!known.includes(SURF) || species < 1 || species > LAST_SPECIES) continue;
    const dex = view.getUint16(rom + NATIONAL_NUMBER + (species - 1) * 2, true), metres = view.getUint16(rom + HEIGHTS + dex * 32, true) / 10;
    if (best && best.metres >= metres) continue;
    let name = '';
    for (let i = 0; i < 10 && u8[at + 8 + i] !== 0xff; i++) name += letter(u8[at + 8 + i] ?? 0);
    best = { dex, name, metres, shiny: ((id >>> 16) ^ (id & 0xffff) ^ (owner >>> 16) ^ (owner & 0xffff)) < 8 };
  }
  return best;
}
