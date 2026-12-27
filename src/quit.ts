/** Adds QUIT under EXIT in Emerald's own START menu. Only the running copy changes, never the ROM file. */
const ITEMS = 0x510540, ITEM_SIZE = 8, ITEM_COUNT = 13, EXIT = 7, ROM = 0x08000000;
const ADDS_ROW = 0x09f4b0, ROW_COUNT = 0x0203760f, ROWS = 0x02037610;
/** The game keeps its list of menu items here instead, with one more on the end. */
export const SPARE_MENU = 0xf00800;
export const QUIT = ITEM_COUNT;
const LIST = SPARE_MENU, WORD = LIST + (ITEM_COUNT + 1) * ITEM_SIZE, CODE = WORD + 8;
const halves = (n: number) => [n & 0xffff, n >>> 16];
/** Adds the row it is given, and QUIT straight after EXIT. */
const ADD = [0x0600, 0x0e00, 0x4905, 0x4a06, 0x780b, 0x54d0, 0x3301, 0x700b, 0x2800 | EXIT, 0xd101, 0x2000 | QUIT, 0xe7f7, 0x4770, 0, ...halves(ROW_COUNT), ...halves(ROWS)];
const JUMP = [0x4900, 0x4708, ...halves(ROM + CODE + 1)];
/** Nine rows only fit the screen when the menu gives up the space above and below them. */
const CHANGES: [at: number, was: number[], now: number[]][] = [
  [0x09f818, halves(ROM + ITEMS), halves(ROM + LIST)], [0x09fb78, halves(ROM + ITEMS), halves(ROM + LIST)],
  [0x09f808, [0x3309], [0x3301]], [0x09f83e, [0x3109], [0x3101]], [0x09f968, [0x2309], [0x2301]], [0x1979d6, [0x2180], [0x2100]],
  [ADDS_ROW, [0xb500, 0x1c02, 0x0612, 0x0e12], JUMP],
];

export function addQuit(u16: Uint16Array, rom: number): void {
  const has = (at: number, codes: number[]) => codes.every((code, i) => u16[((rom + at) >> 1) + i] === code), put = (at: number, codes: number[]) => u16.set(codes, (rom + at) >> 1);
  if (has(ADDS_ROW, JUMP) || !CHANGES.every(([at, was]) => has(at, was))) return;
  put(LIST, [...u16.subarray((rom + ITEMS) >> 1, (rom + ITEMS + ITEM_COUNT * ITEM_SIZE) >> 1)]);
  put(LIST + QUIT * ITEM_SIZE, [...halves(ROM + WORD), ...u16.subarray((rom + ITEMS + EXIT * ITEM_SIZE + 4) >> 1, (rom + ITEMS + (EXIT + 1) * ITEM_SIZE) >> 1)]);
  put(WORD, [0xcfcb, 0xcec3, 0xffff]);
  put(CODE, ADD);
  for (const [at, , now] of CHANGES) put(at, now);
}
