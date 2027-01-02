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

/**
 * Everyone in the team who can still fight earns the full experience, whoever fought. The game used to split it between
 * those who fought. The room left by the Exp. Share check holds a few lines that keep the message to those who did fight.
 */
const SHARING = 0x4a442, EARNED = 0x4a802;
const SHARING_WAS = [0x4641, 0x4008, 0x2800, 0xd000, 0x3501], EARNED_WAS = [0xf7f5, 0xf8af];
const SHARING_NOW = [
  0x4641, 0x4308, 0x4680, 0x2501, 0xe01c, 0x4a29, 0x7812, 0x2302, 0x401a, 0x0852, 0x4b08,
  0x5c9a, 0x4b52, 0x681b, 0x7c1b, 0x40da, 0x07d2, 0xd006, 0xe003, 0x44ec, 0x0202, 0xa328,
  0x0832, 0x4a02, 0x4710, 0x4770, 0x46c0, 0x43fe, 0x0202, 0xf965, 0x0803,
];
const EARNED_NOW = [0xf7ff, 0xfe23];

export function cure(u16: Uint16Array, rom: number): void {
  const has = (at: number, codes: readonly number[]) => codes.every((code, i) => u16[((rom + at) >> 1) + i] === code);
  if (has(HEALTH, HEALTH_WAS)) u16.set(HEALTH_NOW, (rom + HEALTH) >> 1);
  if (has(SHARING, SHARING_WAS) && has(EARNED, EARNED_WAS)) { u16.set(SHARING_NOW, (rom + SHARING) >> 1); u16.set(EARNED_NOW, (rom + EARNED) >> 1); }
  for (const [at, ...call] of FRONTIER_SAVES) if (has(at, [PART, ...call])) u16[(rom + at) >> 1] = FULL;
}

/** Emerald starts its dice from the same number every time it is switched on, so the same steps meet the same Pokemon. */
export function shake(u32: Uint32Array, iwram: number): void {
  u32[(iwram + SEED) >> 2] = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}
