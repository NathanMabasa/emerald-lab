/** Swimming without a Pokemon: the words and steps the game runs, and how long a breath lasts. */
const LOCK = 0x69, SAY = 0x0f, ASK = 0x09, YES_OR_NO = 5, COMPARE = 0x21, GO_IF = 0x06, EQUAL = 1, EFFECT = 0x9c, INTO_WATER = 9, RELEASE = 0x6b, END = 0x02;
const MESSAGE = 0x67, SHOWN = 0x66, BUTTON = 0x6d, GO = 0x05, BLACKS_OUT = 0x082736e0;
/** How long a swimmer lasts in calm water, in the game's own frames: half a minute. */
export const BREATH = 1800;
const ANSWER = [0x0d, 0x80] as const, LINE = 0xfe, STOP = 0xff;
export const pointer = (at: number): number[] => [at & 255, (at >> 8) & 255, (at >> 16) & 255, at >>> 24];

export function letters(text: string): number[] {
  return [...[...text].map((c) => {
    const code = c.charCodeAt(0);
    if (c >= 'A' && c <= 'Z') return code - 65 + 0xbb;
    if (c >= 'a' && c <= 'z') return code - 97 + 0xd5;
    return ({ '.': 0xad, '?': 0xac, '!': 0xab, ',': 0xb8, "'": 0xb4, '\n': LINE, '\f': 0xfb } as Record<string, number>)[c] ?? 0;
  }), STOP];
}

/** Asks in the game's own window, then has the hero hop in. `at` is where the running game will find it. */
export function goSwimming(at: number): Uint8Array {
  const words = letters('The water is calm.\nWould you like to swim?');
  const steps = (release: number, text: number) => [LOCK, SAY, 0, ...pointer(text), ASK, YES_OR_NO, COMPARE, ...ANSWER, 0, 0, GO_IF, EQUAL, ...pointer(release), EFFECT, INTO_WATER, 0, RELEASE, END];
  const length = steps(0, 0).length;
  return Uint8Array.from([...steps(at + length - 2, at + length), ...words]);
}

/** Tells the swimmer what happened, then carries on as the game does when a player blacks out: they wake at the last Pokemon Center. */
export function drown(at: number): Uint8Array {
  const steps = (text: number) => [LOCK, MESSAGE, ...pointer(text), SHOWN, BUTTON, GO, ...pointer(BLACKS_OUT)];
  return Uint8Array.from([...steps(at + steps(0).length), ...letters('You ran out of breath.\nEverything went dark.')]);
}

/** How much breath a stretch of swimming takes. Rough water takes it faster. */
export function spent(frames: number, water: 'calm' | 'choppy' | 'rough'): number { return frames * (water === 'rough' ? 3 : water === 'choppy' ? 2 : 1); }
