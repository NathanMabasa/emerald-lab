// The game's own "is Mirage Island out today?" check. It rolls a number each day, then asks for an exact match with a
// hidden number of a party Pokemon, about 1 in 65,536. This keeps the daily roll and shows the island on a quarter of days.
const ANSWER = 0x137944, WAS = [0x2500, 0x2064, 0x1c29, 0x4341, 0x4808], NOW = [0x2001, 0x07b1, 0xd01a, 0x2000, 0xe018];

/** Changes the running game only. A game with different code there is left alone. */
export function openMirageIsland(u16: Uint16Array, rom: number): void {
  const at = (rom + ANSWER) >> 1;
  if (WAS.every((word, i) => u16[at + i] === word)) u16.set(NOW, at);
}
