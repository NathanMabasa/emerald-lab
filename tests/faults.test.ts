import assert from 'node:assert/strict';
import test from 'node:test';
import { faults, lying } from '../scripts/faults.mjs';

const WALL = 0xff884422, PAVING = 0xffcccccc;
/** A plain building four columns wide, with its wall on rows 2 and 3. */
const building = (change = {}) => {
  const columns = [0, 1, 2, 3].map((x) => ({ x, top: 0, front: 4, end: 4, eaves: 2 }));
  return { columns, faces: columns.map((c) => ({ c, x: c.x, to: c.x + 1, by: 0, sill: 2, end: 4 })), storeys: 0, dot: () => WALL, ground: () => new Set([PAVING]), ...change };
};
const faces = (change: (x: number) => object) => building().faces.map((f) => ({ ...f, ...change(f.x) }));

test('a sound building has no faults', () => assert.deepEqual(faults(building()), []));

test('the shipyard: one row of artwork stretched over a whole wall', () => {
  assert.deepEqual(faults(building({ faces: faces((x) => (x === 1 ? { end: 3 } : {})) })), ['a wall is stretched from too little artwork', 'parts of the front show different amounts of artwork']);
});

test('the long building: a storey its artwork does not have', () => assert.deepEqual(faults(building({ storeys: 1 })), ['it is taller than its artwork']));

test('a doorway left out of a wall', () => {
  assert.deepEqual(faults(building({ dot: (x: number, y: number) => (x >= 1 && x < 2 && y < 3 ? 0 : WALL) })), ['there is a hole in a wall']);
  const { columns } = building();
  assert.deepEqual(faults(building({ columns: columns.filter((c) => c.x !== 2) })), ['a whole column is missing']);
});

test('the seaside Gym: bushes behind it taken for its roof', () => assert.deepEqual(faults(building({ dot: (_x: number, y: number) => (y < 1 ? 0xff40c060 : WALL) })), ['plants grow on its roof']));

test('the Gym: strips and paving standing up beside the door', () => {
  const porch = faces((x) => (x === 1 || x === 2 ? { by: 1, sill: 3, end: 5 } : {})), beside = (colour: number) => (x: number, y: number) => (y >= 4.5 && (x < 1.5 || x > 2.5) ? colour : WALL);
  assert.deepEqual(faults(building({ faces: porch, dot: beside(0) })), ['a loose strip stands beside a doorway']);
  assert.deepEqual(faults(building({ faces: porch, dot: beside(PAVING) })), ['paving stands up beside a doorway']);
  assert.deepEqual(faults(building({ faces: porch })), []);
});

test('a building lying on the ground is found by its door or by its bricks', () => {
  const area = (name: string, up: number[], door: number[] = []) => ({ name, wide: 4, key: Array.from({ length: 12 }, (_, i) => (i === 5 || i === 6 ? `${name === 'den' ? 'odd' : 'brick'}:${i}` : 'lawn')), up: Array.from({ length: 12 }, (_, i) => up.includes(i)), door: Array.from({ length: 12 }, (_, i) => door.includes(i)) });
  assert.deepEqual(lying([area('town', [5, 6]), area('route', [])]), [{ name: 'route', squares: [5, 6] }]);
  assert.deepEqual(lying([area('den', [], [6])]), [{ name: 'den', squares: [6] }]);
  assert.deepEqual(lying([area('town', [5, 6])]), []);
});
