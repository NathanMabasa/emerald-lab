import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TICKETS, deliver, owed } from '../src/tickets.ts';

const story = (...set: number[]) => (flag: number) => set.includes(flag);

test('nobody is sent a ticket before they are the Champion', () => {
  assert.deepEqual(owed(story()), []);
});

test('a new Champion is sent all four, and later only what is still missing', () => {
  assert.deepEqual(owed(story(0x864)).map((t) => t.item), [275, 370, 371, 376]);
  assert.deepEqual(owed(story(0x864, 0x8b3, 0x8d5)).map((t) => t.item), [370, 376]);
  assert.deepEqual(owed(story(0x864, ...TICKETS.map((t) => t.flag))), []);
});

/** Follows the script as the game would. `room` is how many more items fit. */
function play(given: number[], room: number): { got: number[]; flags: number[]; released: boolean } {
  const at = 0x08f00800, code = deliver(at), view = new DataView(code.buffer), flags = new Set(given), got: number[] = [], vars = new Map<number, number>();
  let pc = 0, equal = false;
  for (let n = 0; n < 200; n++) {
    const op = code[pc];
    if (op === 0x02) return { got, flags: [...flags], released: code[pc - 1] === 0x6b };
    if (op === 0x69 || op === 0x6b) pc += 1;
    else if (op === 0x0f) pc += 6;
    else if (op === 0x09) { if (code[pc + 1] === 0) { const fits = got.length < room; vars.set(0x800d, fits ? 1 : 0); if (fits) got.push(vars.get(0x8000) ?? 0); } pc += 2; }
    else if (op === 0x1a) { vars.set(view.getUint16(pc + 1, true), view.getUint16(pc + 3, true)); pc += 5; }
    else if (op === 0x21) { equal = vars.get(view.getUint16(pc + 1, true)) === view.getUint16(pc + 3, true); pc += 5; }
    else if (op === 0x2b) { equal = flags.has(view.getUint16(pc + 1, true)); pc += 3; }
    else if (op === 0x29) { flags.add(view.getUint16(pc + 1, true)); pc += 3; }
    else if (op === 0x06) pc = equal ? view.getUint32(pc + 2, true) - at : pc + 6;
    else throw new Error(`unknown step ${op} at ${pc}`);
  }
  throw new Error('the script never ended');
}

test('every ticket is given once, and ones already given are passed over', () => {
  assert.deepEqual(play([], 9), { got: [275, 370, 371, 376], flags: [0x8b3, 0x8e0, 0x8d5, 0x8d6], released: true });
  assert.deepEqual(play([0x8b3, 0x8d5], 9).got, [370, 376]);
});

test('a full pocket stops the letter without marking what did not fit', () => {
  assert.deepEqual(play([], 1), { got: [275], flags: [0x8b3], released: true });
});
