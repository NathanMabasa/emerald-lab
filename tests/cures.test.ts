import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cure, shake } from '../src/cures.ts';

const HEALTH = 0x68fd0, START = HEALTH - 0x12, END = 0x68ff4, SAVE_IT = 0x68fe8;
const WAS = [0x9907, 0x2900, 0xd104, 0x4640, 0x2800, 0xd10b, 0x9801, 0xe003, 0x9801, 0x4642, 0x1a80, 0x1808];

/** Runs just enough of the processor to follow the health sums. Returns the health saved, or null when none is. */
function health(code: Uint16Array, now: number, before: number, max: number): number | null {
  const r = [0, 0, 0, 0, 0, 0, 0, 0, before], sp = new Map([[7, now], [1, max]]);
  let pc = HEALTH, flag = 0;
  for (let steps = 0; steps < 60; steps++) {
    if (pc === SAVE_IT) return r[0] ?? 0;
    if (pc === END) return null;
    const op = code[pc >> 1] ?? 0, jump = (by: number) => { pc += 4 + by * 2; };
    if (op >> 11 === 0x13) r[(op >> 8) & 7] = sp.get(op & 0xff) ?? 0;
    else if (op === 0x4642) r[2] = r[8] ?? 0;
    else if (op === 0x4640) r[0] = r[8] ?? 0;
    else if (op >> 11 === 5) flag = (r[(op >> 8) & 7] ?? 0) - (op & 0xff);
    else if (op === 0x1a80) flag = r[0] = (r[0] ?? 0) - (r[2] ?? 0);
    else if (op === 0x1808) flag = r[0] = (r[1] ?? 0) + (r[0] ?? 0);
    else if (op >> 11 === 4) flag = r[(op >> 8) & 7] = op & 0xff;
    else if (op >> 11 === 0x1c) { jump(((op & 0x7ff) << 21) >> 21); continue; }
    else if (op >> 8 === 0xd1) { if (flag !== 0) { jump((op << 24) >> 24); continue; } }
    else if (op >> 8 === 0xdd) { if (flag <= 0) { jump((op << 24) >> 24); continue; } }
    else assert.equal(op, 0x46c0);
    pc += 2;
  }
  throw new Error('the sums never ended');
}

function game(): Uint16Array {
  const u16 = new Uint16Array(0x1b0000 >> 1);
  u16.set(WAS, HEALTH >> 1);
  u16.set([0x2001, 0xe012], START >> 1);
  u16.set([0x2001, 0xf7ae, 0xfb62], 0x1a4c6e >> 1);
  u16.set([0x2001, 0x1234, 0xff77], 0x1a7444 >> 1);
  return u16;
}

test('health is worked out as before, except that it never drops to nothing', () => {
  const before = game(), after = game();
  cure(after, 0);
  for (const [now, was, max] of [[20, 40, 42], [40, 40, 38], [0, 40, 42], [0, 0, 20], [7, 0, 20]] as const) assert.equal(health(after, now, was, max), health(before, now, was, max));
  assert.equal(health(before, 1, 42, 40), -1);
  assert.equal(health(after, 1, 42, 40), 1);
  assert.equal(health(after, 2, 42, 40), 1);
});

test('the Battle Frontier saves the boxes too, and unknown code is left alone', () => {
  const u16 = game();
  cure(u16, 0);
  assert.equal(u16[0x1a4c6e >> 1], 0x2000);
  assert.equal(u16[0x1a7444 >> 1], 0x2001);
  const other = game(); other[HEALTH >> 1] = 1;
  cure(other, 0);
  assert.equal(other[(HEALTH >> 1) + 1], WAS[1]);
});

test('the dice start somewhere new each time', () => {
  const u32 = new Uint32Array(0x6000 >> 2), seen = new Set<number>();
  for (let n = 0; n < 5; n++) { shake(u32, 0); seen.add(u32[0x5d80 >> 2] ?? 0); }
  assert.ok(seen.size > 3);
});
