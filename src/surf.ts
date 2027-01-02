import { readParty } from './party.ts';
import type { Air } from './sky';

/** Who can carry the hero over water, and what the sea is doing. */
export interface Surfer { dex: number; shiny: boolean; name: string; metres: number }
export type Water = 'calm' | 'choppy' | 'rough';
/** Smallest Pokemon, in metres, that can set out from the shore. */
export const NEEDS: Record<Water, number> = { calm: 0, choppy: 0.5, rough: 1 };

const HEIGHTS = 0x56b5b0 + 12, SURF = 57, WATER_TYPE = 11;

export function waterFor({ rain, snow }: Pick<Air, 'rain' | 'snow'>): Water { return rain > 0.5 ? 'rough' : snow > 0.5 ? 'choppy' : 'calm'; }

/** The biggest Water type in the party that knows Surf. Emerald lets others learn it, but only these can carry someone. */
export function findSurfer(u8: Uint8Array, wram: number, rom: number): Surfer | null {
  let best: Surfer | null = null;
  for (const { dex, shiny, name, egg, moves, types } of readParty(u8, wram, rom)) {
    if (egg || !types.includes(WATER_TYPE) || !moves.some((m) => m.id === SURF)) continue;
    const at = rom + HEIGHTS + dex * 32, metres = ((u8[at] ?? 0) | ((u8[at + 1] ?? 0) << 8)) / 10;
    if (!best || best.metres < metres) best = { dex, shiny, name, metres };
  }
  return best;
}
