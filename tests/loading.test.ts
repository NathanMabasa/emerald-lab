import assert from 'node:assert/strict';
import test from 'node:test';
import { Ahead } from '../src/ahead.ts';
import { Sheet } from '../src/sheet.ts';

class Picture { data: Uint8ClampedArray; width: number; height: number; constructor(width: number, height: number) { this.width = width; this.height = height; this.data = new Uint8ClampedArray(width * height * 4); } }
Object.assign(globalThis, { ImageData: Picture });

function pen(wide: number, tall: number) {
  const whole = new Picture(wide, tall), puts: number[][] = [];
  new Uint32Array(whole.data.buffer).forEach((_, i, px) => { px[i] = i + 1; });
  return { puts, pen: { canvas: { width: wide, height: tall }, getImageData: () => whole, putImageData: (_: unknown, x: number, y: number) => { puts.push([x, y]); } } as unknown as CanvasRenderingContext2D };
}
const ink = (image: ImageData) => [...new Uint32Array(image.data.buffer)];

test('a piece of a picture is the same piece the canvas would give', () => {
  assert.deepEqual(ink(new Sheet(pen(4, 3).pen).getImageData(1, 1, 2, 2)), [6, 7, 10, 11]);
});

test('past any edge a picture is see-through', () => {
  const sheet = new Sheet(pen(4, 3).pen);
  assert.deepEqual(ink(sheet.getImageData(-1, -1, 2, 2)), [0, 0, 0, 1]);
  assert.deepEqual(ink(sheet.getImageData(3, 2, 2, 2)), [12, 0, 0, 0]);
  assert.deepEqual(ink(sheet.getImageData(9, 9, 1, 1)), [0]);
});

test('what is written is read back, and reaches the canvas too', () => {
  const { puts, pen: to } = pen(4, 3), sheet = new Sheet(to), patch = sheet.getImageData(0, 0, 2, 1);
  new Uint32Array(patch.data.buffer).fill(99);
  sheet.putImageData(patch, 3, 1);
  assert.deepEqual(ink(sheet.getImageData(2, 1, 2, 1)), [7, 99]);
  assert.deepEqual(puts, [[3, 1]]);
});

const ROM = 0x08000000, GROUPS = 0x486578, LIST = 0x1000, TOWN = 0x2000, CAVE = 0x3000, EVENTS = 0x4000, DOORS = 0x5000, WORK = 0x500000, HEADER = 0x37318;
function cartridge(doors: number[][]) {
  const b = new ArrayBuffer(WORK + 0x40000), u8 = new Uint8Array(b), u16 = new Uint16Array(b), u32 = new Uint32Array(b);
  u32[GROUPS >> 2] = ROM + LIST;
  u32[LIST >> 2] = ROM + TOWN;
  u32[(LIST >> 2) + 1] = ROM + CAVE;
  u8[TOWN + 0x17] = 1;
  u8[CAVE + 0x17] = 4;
  u32[(WORK + HEADER + 4) >> 2] = ROM + EVENTS;
  u8[EVENTS + 1] = doors.length;
  u32[(EVENTS + 8) >> 2] = ROM + DOORS;
  doors.forEach(([x = 0, y = 0, number = 0, group = 0], n) => { const at = DOORS + n * 8; u16[at >> 1] = x; u16[(at >> 1) + 1] = y; u8[at + 6] = number; u8[at + 7] = group; });
  return { u8, u16, u32, wram: WORK, rom: 0, vram: 0 };
}
const at = { data: 0, width: 0, height: 0, heroX: 5, heroY: 5, left: 0, top: 0 };

test('a door to a town is found past a nearer one that stays inside', () => {
  assert.equal(new Ahead().outside(cartridge([[5, 5, 1, 0], [9, 9, 0, 0]]), at), TOWN);
});

test('doors that lead nowhere known are left alone', () => {
  assert.equal(new Ahead().outside(cartridge([[5, 5, 0x7f, 0x7f], [6, 6, 200, 0]]), at), null);
  assert.equal(new Ahead().outside(cartridge([]), at), null);
});
