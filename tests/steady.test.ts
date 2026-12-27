import assert from 'node:assert/strict';
import test from 'node:test';
import { Steady } from '../src/steady.ts';

test('a character misread while the game moves its save is never believed', () => {
  const steady = new Steady(), seen = new Set<string>();
  for (let frame = 0; frame < 600; frame++) {
    const key = frame % 100 < 3 ? 'boy/none' : 'girl/black';
    if (steady.holds(key, frame * 16, 150)) seen.add(key);
  }
  assert.deepEqual([...seen], ['girl/black']);
});

test('one slow frame is not enough to believe a reading', () => {
  const steady = new Steady();
  assert.equal(steady.holds('boy', 0, 150), false);
  assert.equal(steady.holds('boy', 900, 150), false);
});
