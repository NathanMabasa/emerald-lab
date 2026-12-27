import assert from 'node:assert/strict';
import test from 'node:test';
import { SPARE_MENU, addQuit } from '../src/quit.ts';

test('a cartridge that is not the one we know is left alone', () => {
  const u16 = new Uint16Array(0x1000000 >> 1);
  addQuit(u16, 0);
  assert.ok(u16.every((n) => n === 0));
});

test('QUIT joins the list after the game\'s own items, and closes the menu as EXIT does', () => {
  const u16 = new Uint16Array(0x1000000 >> 1), put = (at: number, ...codes: number[]) => u16.set(codes, at >> 1);
  for (const at of [0x09f818, 0x09fb78]) put(at, 0x0540, 0x0851);
  put(0x09f808, 0x3309); put(0x1979d6, 0x2180); put(0x09f4b0, 0xb500, 0x1c02, 0x0612, 0x0e12);
  put(0x09f83e, 0x3109); put(0x09f968, 0x2309);
  put(0x510540 + 7 * 8, 0xe6ee, 0x085e, 0xfd65, 0x0809);
  addQuit(u16, 0);
  const row = (SPARE_MENU + 13 * 8) >> 1;
  assert.deepEqual([...u16.subarray(row + 2, row + 4)], [0xfd65, 0x0809]);
  const label = ((u16[row] ?? 0) | ((u16[row + 1] ?? 0) << 16)) - 0x08000000;
  assert.deepEqual([...new Uint8Array(u16.buffer, label, 5)], [0xcb, 0xcf, 0xc3, 0xce, 0xff]);
});
