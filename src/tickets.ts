import { letters, pointer } from './swim.ts';

/**
 * Emerald holds four islands with legends on them, and its ferry checks for the ticket to each. Nintendo only gave the
 * tickets out at events, so a new Champion is sent them here. Each goes with the flag the ferry looks for.
 */
export const TICKETS = [
  { item: 275, flag: 0x8b3 }, // Eon Ticket: Southern Island, Latias or Latios
  { item: 370, flag: 0x8e0 }, // Mystic Ticket: Navel Rock, Ho-Oh and Lugia
  { item: 371, flag: 0x8d5 }, // Aurora Ticket: Birth Island, Deoxys
  { item: 376, flag: 0x8d6 }, // Old Sea Map: Faraway Island, Mew
] as const;
const CHAMPION = 0x864;
const LOCK = 0x69, SAY = 0x0f, CALL = 0x09, PLAIN = 4, OBTAIN = 0, COPY = 0x1a, WHAT = 0x8000, HOW_MANY = 0x8001, COMPARE = 0x21, RESULT = 0x800d, GO_IF = 0x06, EQUAL = 1, SET_FLAG = 0x29, CHECK_FLAG = 0x2b, RELEASE = 0x6b, END = 0x02;
const word = (v: number): number[] => [v & 255, v >> 8];

/** The tickets a Champion has not been sent yet. `has` reads one of the story's flags. */
export const owed = (has: (flag: number) => boolean): (typeof TICKETS)[number][] => (has(CHAMPION) ? TICKETS.filter(({ flag }) => !has(flag)) : []);

/**
 * Hands over every ticket that is still owed, in the game's own way, with its own jingle. A full pocket ends it, so
 * nothing is marked as given that was not. It is written to the same place each time the game starts: a save made
 * halfway through carries on from there, and the flags keep any ticket from being given twice. `at` is that place.
 */
export function deliver(at: number): Uint8Array {
  const steps = (text: number, end: number, start: number) => {
    const out = [LOCK, SAY, 0, ...pointer(text), CALL, PLAIN];
    for (const { item, flag } of TICKETS) {
      const give = [COPY, ...word(WHAT), ...word(item), COPY, ...word(HOW_MANY), ...word(1), CALL, OBTAIN, COMPARE, ...word(RESULT), 0, 0, GO_IF, EQUAL, ...pointer(end), SET_FLAG, ...word(flag)];
      out.push(CHECK_FLAG, ...word(flag), GO_IF, EQUAL, ...pointer(start + out.length + 9 + give.length), ...give);
    }
    return [...out, RELEASE, END];
  };
  const { length } = steps(0, 0, 0);
  return Uint8Array.from([...steps(at + length, at + length - 2, at), ...letters('A letter for the new CHAMPION!\fThere are tickets inside.\nThe ferry at LILYCOVE can take you.')]);
}
