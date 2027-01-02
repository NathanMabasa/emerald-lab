import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSurfer } from '../src/surf.ts';

const WRAM = 0, ROM = 0x40000, WATER = 11, FIRE = 10, SURF = 57;
const u8 = new Uint8Array(ROM + 0x600000), view = new DataView(u8.buffer);

/** Puts one Pokemon in the team. A number that divides by 24 keeps its four blocks in the order the game lists them. */
function member(slot: number, species: number, type: number, decimetres: number, move: number): void {
  const at = WRAM + 0x244ec + slot * 100, id = 24 * (slot + 1);
  view.setUint32(at, id, true);
  view.setUint16(at + 32, species ^ id, true);
  view.setUint16(at + 44, move ^ id, true);
  view.setUint16(at + 88, 50, true);
  view.setUint16(ROM + 0x31dc82 + (species - 1) * 2, species, true);
  u8.set([type, type], ROM + 0x3203cc + species * 28 + 6);
  view.setUint16(ROM + 0x56b5b0 + 12 + species * 32, decimetres, true);
  u8[WRAM + 0x244e9] = slot + 1;
}

test('a Pokemon that is not a Water type never carries anyone, even when it knows Surf', () => {
  member(0, 20, FIRE, 30, SURF);
  assert.equal(findSurfer(u8, WRAM, ROM), null);
});

test('the biggest Water type that knows Surf carries the hero', () => {
  member(1, 21, WATER, 12, SURF);
  member(2, 22, WATER, 65, SURF);
  member(3, 23, WATER, 90, 1);
  assert.equal(findSurfer(u8, WRAM, ROM)?.metres, 6.5);
});
