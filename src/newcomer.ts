/** Everything a new online player starts with, and the two scripts that hand it over in Emerald's own words. */
export const STARTERS = [
  { species: 277, dex: 252, name: 'TREECKO', type: 12 },
  { species: 280, dex: 255, name: 'TORCHIC', type: 10 },
  { species: 283, dex: 258, name: 'MUDKIP', type: 11 },
] as const;
export const KIT = [{ id: 4, count: 10 }, { id: 13, count: 5 }, { id: 14, count: 3 }] as const;
export const LEVEL = 5;

const END = 0x02, SETVAR = 0x16, WAIT = 0x27, SETFLAG = 0x29, CLEARFLAG = 0x2a, WARP = 0x3a, ADD_ITEM = 0x44, LOCK = 0x69, RELEASE = 0x6b, GIVE_POKEMON = 0x79, RESPAWN = 0x9f;
const LITTLEROOT = [0, 9] as const, ANY_DOOR = 0xff;
const word = (v: number): number[] => [v & 255, (v >> 8) & 255];

/** What the story remembers once Professor Birch is safe and the player has their first Pokemon. */
const VARS: readonly (readonly [number, number])[] = [
  [0x4092, 7], // moved in, and told to meet the neighbour
  [0x4050, 2], // the way out of town is open
  [0x4060, 3], // Birch is rescued
  [0x4084, 3], // the starter is theirs, and the rival waits on Route 103
  [0x408d, 3], // the rival has been met
];
const DONE = [0x51, 0x52, 0x57, 0x2bc, 0x2d0, 0x2ee, 0x2f2, 0x2f3, 0x2f9, 0x2fa, 0x860, 0x890, 0x895, 0x8c0];
const UNDONE = [0x2d1, 0x364, 0x3df, 0x4000];
const OWN_HOME = {
  boy: { house: 0x408c, respawn: 1, door: [5, 9], away: [0x2f7, 0x310, 0x2df, 0x331, 0x332, 0x2d2] },
  girl: { house: 0x4082, respawn: 2, door: [14, 9], away: [0x2f6, 0x311, 0x2e0, 0x332, 0x331, 0x2f8] },
} as const;

/** Moves the story on and takes them home. The game forgets a script when it changes map, so this one ends with the journey. */
export function bringHome(starter: number, slot: 'boy' | 'girl'): Uint8Array {
  const home = OWN_HOME[slot], pick = STARTERS[starter] ?? STARTERS[0];
  return Uint8Array.from([
    LOCK,
    ...[...VARS, [home.house, 2], [0x4023, STARTERS.indexOf(pick)]].flatMap(([at, to]) => [SETVAR, ...word(at ?? 0), ...word(to ?? 0)]),
    ...[...DONE, ...home.away].flatMap((flag) => [SETFLAG, ...word(flag)]),
    ...UNDONE.flatMap((flag) => [CLEARFLAG, ...word(flag)]),
    RESPAWN, ...word(home.respawn),
    WARP, ...LITTLEROOT, ANY_DOOR, ...word(home.door[0]), ...word(home.door[1]),
    WAIT, RELEASE, END,
  ]);
}

/** Their Pokemon and kit, given at home because a Pokemon remembers where it was met. */
export function handOver(starter: number): Uint8Array {
  const pick = STARTERS[starter] ?? STARTERS[0];
  return Uint8Array.from([
    LOCK,
    GIVE_POKEMON, ...word(pick.species), LEVEL, ...word(0), 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ...KIT.flatMap(({ id, count }) => [ADD_ITEM, ...word(id), ...word(count)]),
    RELEASE, END,
  ]);
}
