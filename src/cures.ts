/** Mends mistakes in Emerald's own code. Only the running copy changes, and a game with different code there is left alone. */
const HEALTH = 0x68fd0, SEED = 0x5d80;
/**
 * Losing maximum health takes the same amount off current health, which could reach 0 or wrap round to a huge number (the
 * Pomeg Berry glitch, and the start of Glitzer Popping and Bad Eggs). The same sums in the same space, never below 1.
 */
const HEALTH_WAS = [0x9907, 0x2900, 0xd104, 0x4640, 0x2800, 0xd10b, 0x9801, 0xe003, 0x9801, 0x4642, 0x1a80, 0x1808];
const HEALTH_NOW = [0x9907, 0x4642, 0x9801, 0x2900, 0xd102, 0x2a00, 0xd10a, 0xe003, 0x1a80, 0x1808, 0xddeb, 0x46c0];
/** The Battle Frontier saves the party but not the PC boxes, so a Pokemon or its item could be kept in both. Each place now asks for a full save. */
const FRONTIER_SAVES = [[0x1a4c6e, 0xf7ae, 0xfb62], [0x1a7444, 0xf7ab, 0xff77], [0x1a9160, 0xf7aa, 0xf8e9]] as const;
const PART = 0x2001, FULL = 0x2000;

export function cure(u16: Uint16Array, rom: number): void {
  const has = (at: number, codes: readonly number[]) => codes.every((code, i) => u16[((rom + at) >> 1) + i] === code);
  if (has(HEALTH, HEALTH_WAS)) u16.set(HEALTH_NOW, (rom + HEALTH) >> 1);
  for (const [at, ...call] of FRONTIER_SAVES) if (has(at, [PART, ...call])) u16[(rom + at) >> 1] = FULL;
}

/** Emerald starts its dice from the same number every time it is switched on, so the same steps meet the same Pokemon. */
export function shake(u32: Uint32Array, iwram: number): void {
  u32[(iwram + SEED) >> 2] = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}
