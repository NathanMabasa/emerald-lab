import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Taps } from '../src/taps.ts';

test('a tab brings the page round one way or the other, and the open one does nothing', () => {
  const taps = new Taps();
  [0, 1, 2].forEach((n) => taps.tab(`t${n}`, n, 1, n * 10, 0, 9, 9));
  assert.deepEqual([taps.at(4, 4)?.next, taps.at(14, 4), taps.at(24, 4)?.next], ['Left', undefined, 'Right']);
});

test('whatever opens in front takes the taps of the page behind it', () => {
  const taps = new Taps();
  taps.line('behind', 0, 0, 0, 0, 100, 100);
  taps.front();
  taps.add('front', 0, 0, 10, 10, 'A');
  assert.equal(taps.at(50, 50), undefined);
  assert.equal(taps.at(5, 5)?.key, 'front');
});

test('the mark changes when the cursor moves, which is how a press is known to have landed', () => {
  const taps = new Taps(), draw = (cursor: number) => { taps.clear(); [0, 1, 2].forEach((n) => taps.line(`l${n}`, n, cursor, 0, n * 10, 9, 9)); return taps.mark; };
  assert.notEqual(draw(0), draw(1));
  assert.equal(draw(2), draw(2));
});
