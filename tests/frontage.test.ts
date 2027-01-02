import assert from 'node:assert/strict';
import test from 'node:test';
import { type Column, frontage, porch, unpave } from '../src/frontage.ts';

/** Columns as the game's maps have them: front, end and eaves, repeated. */
const house = (...runs: [number, number, number, number][]): Column[] => runs.flatMap(([n, front, end, eaves]) => Array.from({ length: n }, () => ({ front, end, eaves })));

test('a doorway one row out stands forward and keeps its own picture', () => {
  const columns = house([2, 22, 22, 20], [4, 22, 23, 20]), { front, out, brink, storeys } = frontage(columns);
  assert.deepEqual([front, storeys, columns.map(out), columns.map(brink)], [22, 0, [0, 0, 1, 1, 1, 1], [20, 20, 21, 21, 21, 21]]);
});

test('the front of the Slateport shipyard is a wall, not seven doorways', () => {
  const columns = house([2, 44, 46, 43], [1, 44, 44, 43], [5, 44, 46, 43]), { front, out, brink } = frontage(columns);
  assert.equal(front, 46);
  assert.ok(columns.every((c) => out(c) === 0 && brink(c) === 43));
});

test('two wings a row apart are not another storey', () => {
  assert.equal(frontage(house([1, 44, 44, 42], [5, 44, 45, 42], [3, 45, 46, 43], [5, 45, 45, 43])).storeys, 0);
});

test('every row of wall past the second is a storey', () => {
  assert.equal(frontage(house([4, 48, 48, 42])).storeys, 4);
});

test('a porch that begins halfway across a square is cut there, on its open side only', () => {
  const row = (from: number, to: number) => Uint32Array.from({ length: 32 }, (_, i) => (i >= 16 && i % 16 >= from && i % 16 < to ? 0xff000000 : 0));
  assert.deepEqual(porch(row(8, 16), 16, true, false), { from: 8, to: 16 });
  assert.deepEqual(porch(row(0, 7), 16, false, true), { from: 0, to: 7 });
  assert.deepEqual(porch(row(8, 16), 16, false, false), { from: 0, to: 16 });
  assert.deepEqual(porch(row(1, 16), 16, true, false), { from: 0, to: 16 });
  assert.deepEqual(porch(new Uint32Array(32), 16, true, true), { from: 0, to: 16 });
});

test('paving around a porch is cleared, and the same colour inside the porch is kept', () => {
  const P = 0xffaaaaaa, W = 0xff112233, px = Uint32Array.from([W, W, W, W, P, W, P, W, P, P, W, W]);
  assert.ok(unpave(px, 4, new Set([P])));
  assert.deepEqual([...px], [W, W, W, W, 0, W, P, W, 0, 0, W, W]);
  assert.ok(!unpave(px, 4, new Set([0xff999999])));
});

test('a white wall on white paving keeps its colour, even where it runs off the side of the square', () => {
  const P = 0xffffffff, O = 0xff112233, px = Uint32Array.from([P, P, P, P, O, P, P, P, P, O, O, O]);
  unpave(px, 4, new Set([P]));
  assert.deepEqual([...px], [P, P, P, P, O, P, P, P, 0, O, O, O]);
});
