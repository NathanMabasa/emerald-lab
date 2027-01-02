import assert from 'node:assert/strict';
import test from 'node:test';
import { type Column, frontage } from '../src/frontage.ts';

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
