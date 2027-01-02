/** Who the player is about to face, when it is someone worth an entrance, and the mood of the places where legends wait. */
import { SPECIES_BLOCK, words } from './party';

export type Rgb = readonly [number, number, number];
/** Light for a place: what colour it leans towards and how far, what floats in its air, and what lies at the back of a battle there. */
export interface Mood { tint: Rgb; lean: number; glow: Rgb; pool?: 'lava' | 'water'; summit?: true; storm?: true; island?: 'woods' | 'shore' }
export interface Moment { kind: 'legend' | 'trainer'; name: string; title: string; dark: Rgb; bright: Rgb; dex: number; portrait: number }
export interface MomentMemory { u8: Uint8Array; u16: Uint16Array; u32: Uint32Array; wram: number; rom: number }

const ICE: Mood = { tint: [120, 190, 255], lean: 0.75, glow: [170, 225, 255] }, MAGMA: Mood = { tint: [255, 120, 60], lean: 0.6, glow: [255, 130, 50], pool: 'lava' };
const ABYSS: Mood = { tint: [70, 130, 255], lean: 0.72, glow: [90, 190, 255], pool: 'water' };
/** By map group and number. */
const MOODS: Readonly<Record<string, Mood>> = {
  '24,6': { tint: [255, 190, 110], lean: 0.6, glow: [255, 200, 120] }, // Desert Ruins
  '24,67': ICE, // Island Cave
  '24,68': { tint: [170, 190, 215], lean: 0.8, glow: [225, 238, 255] }, // Ancient Tomb
  '24,85': { tint: [120, 220, 180], lean: 0.25, glow: [150, 255, 200], summit: true, storm: true }, // Sky Pillar, top
  '24,103': ABYSS, // Marine Cave
  '24,105': MAGMA, // Terra Cave
  '26,75': { tint: [255, 214, 120], lean: 0.5, glow: [255, 220, 130], summit: true }, // Navel Rock, top
  '26,87': { tint: [130, 170, 255], lean: 0.6, glow: [200, 220, 255], pool: 'water' }, // Navel Rock, bottom
  '26,58': { tint: [110, 130, 255], lean: 0.35, glow: [255, 150, 110], island: 'shore' }, // Birth Island
  '26,57': { tint: [255, 190, 220], lean: 0.2, glow: [255, 180, 220], island: 'woods' }, // Faraway Island
};
/** Places where the only one waiting is a legend. */
const LAIRS = new Set(['24,6', '24,67', '24,68', '24,85', '24,103', '24,105', '26,10', '26,57', '26,58', '26,75', '26,87']);
export const isLair = (group: number, map: number): boolean => LAIRS.has(`${group},${map}`);
export const moodAt = (group: number, map: number): Mood | null => MOODS[`${group},${map}`] ?? null;

/** National numbers, each with the dark and the bright colour of its entrance. */
const LEGENDS: Readonly<Record<number, readonly [Rgb, Rgb]>> = {
  151: [[70, 20, 70], [255, 170, 220]], 249: [[16, 26, 74], [200, 220, 255]], 250: [[90, 24, 10], [255, 200, 90]],
  377: [[64, 38, 18], [240, 180, 110]], 378: [[14, 50, 92], [190, 240, 255]], 379: [[36, 42, 54], [214, 226, 240]],
  380: [[84, 14, 24], [255, 170, 170]], 381: [[14, 28, 92], [160, 200, 255]], 382: [[6, 20, 78], [110, 190, 255]], 383: [[88, 14, 6], [255, 150, 60]], 384: [[6, 54, 40], [150, 255, 170]],
  385: [[60, 50, 14], [255, 240, 150]], 386: [[60, 16, 40], [255, 160, 120]],
};
export const isLegend = (dex: number): boolean => dex in LEGENDS;

const KIND = 0x22fec, OPPONENT = 0x38bca, THEIRS = 0x24744, TRAINERS = 0x310030, TRAINER_SIZE = 0x28, TRAINER_COUNT = 855, CLASSES = 0x30fcd4, CLASS_NAME = 13, SPECIES_NAMES = 0x3185c8, NATIONAL = 0x31dc82, LAST_SPECIES = 411, NOTES = 0x56b5b0, NOTE_SIZE = 32;
/** A battle against a trainer, and the kinds that use the opponent's number for something else: links, the Battle Frontier and cards. */
const AGAINST_TRAINER = 8, ELSEWHERE = 0x2 | 0x800 | 0x3f0100 | 0xf800000, TEACHING = 0x200 | 0x80;
const LEADER = 32, ELITE = 31, CHAMPION = 38, BOSSES = new Set([13, 53]), FRIENDS = new Set([70, 71, 72, 81]);
/** Gym Leaders, the Elite Four and the Champion, by portrait, in the colour of what they train. */
const COLOURS: Readonly<Record<number, Rgb>> = {
  40: [176, 146, 84], 41: [214, 84, 52], 42: [240, 190, 30], 43: [244, 100, 34], 44: [176, 172, 148], 45: [124, 156, 236], 46: [232, 90, 150], 47: [50, 140, 236],
  36: [120, 84, 110], 37: [128, 90, 200], 38: [110, 210, 236], 39: [96, 84, 244], 54: [40, 170, 210], 70: [90, 190, 120], 71: [232, 70, 60], 72: [240, 90, 70], 81: [140, 160, 190], 76: [226, 50, 34],
};

/** The national number of the first Pokemon on the other side. The game keeps it scrambled. */
function wild({ u32, u16, wram, rom }: MomentMemory): { species: number; dex: number } | null {
  const at = (wram + THEIRS) >> 2, id = u32[at] ?? 0, owner = u32[at + 1] ?? 0;
  if (!id) return null;
  const species = ((u32[at + 8 + (SPECIES_BLOCK[id % 24] ?? 0) * 3] ?? 0) ^ id ^ owner) & 0xffff;
  return species > 0 && species <= LAST_SPECIES ? { species, dex: u16[(rom + NATIONAL + (species - 1) * 2) >> 1] ?? 0 } : null;
}

/** Null for an ordinary battle. */
export function momentOf(m: MomentMemory): Moment | null {
  const { u8, u16, u32, wram, rom } = m, kind = u32[(wram + KIND) >> 2] ?? 0;
  if (kind & (ELSEWHERE | TEACHING)) return null;
  if (!(kind & AGAINST_TRAINER)) {
    const found = wild(m), colours = found && LEGENDS[found.dex];
    if (!found || !colours) return null;
    return { kind: 'legend', name: words(u8, rom + SPECIES_NAMES + found.species * 11, 11), title: `${words(u8, rom + NOTES + found.dex * NOTE_SIZE, 12)} POKéMON`, dark: colours[0], bright: colours[1], dex: found.dex, portrait: 0 };
  }
  const who = u16[(wram + OPPONENT) >> 1] ?? 0, at = rom + TRAINERS + who * TRAINER_SIZE, type = u8[at + 1] ?? 0, portrait = u8[at + 3] ?? 0;
  if (!who || who >= TRAINER_COUNT || !(type === LEADER || type === ELITE || type === CHAMPION || BOSSES.has(type) || FRIENDS.has(portrait))) return null;
  const bright = COLOURS[portrait] ?? (type === 13 ? [40, 110, 220] as const : [220, 80, 70] as const);
  return { kind: 'trainer', name: words(u8, at + 4, 12), title: words(u8, rom + CLASSES + type * CLASS_NAME, CLASS_NAME), dark: [bright[0] * 0.22, bright[1] * 0.2, bright[2] * 0.28], bright, dex: 0, portrait };
}
