import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drown, goSwimming, shore, spent } from '../src/swim.ts';

test('the swimming script points at its own words and its own ending', () => {
  const at = 0x08f00000, script = goSwimming(at), look = (o: number) => ((script[o] ?? 0) | ((script[o + 1] ?? 0) << 8) | ((script[o + 2] ?? 0) << 16) | ((script[o + 3] ?? 0) << 24)) >>> 0;
  const words = look(3) - at, release = look(16) - at;
  assert.equal(script[release], 0x6b);
  assert.equal(script[release + 1], 0x02);
  assert.equal(words, release + 2);
  assert.equal(script[words], 0xce);
  assert.equal(script.at(-1), 0xff);
});

test('only the side the swimmer came from counts as their shore', () => {
  const map = ['..~..', '..~..', '..~#.'].join(''), found = shore(5, 3, 0, (i) => map[i] === '.', new Set());
  assert.deepEqual([...found], [1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0]);
});

test('a part of the story in the way still has to be walked through', () => {
  const found = shore(5, 1, 0, () => true, new Set([2]));
  assert.deepEqual([...found], [1, 1, 0, 0, 0]);
});

test('running out of breath says so and hands over to the game', () => {
  const at = 0x08f00000, script = drown(at), look = (o: number) => ((script[o] ?? 0) | ((script[o + 1] ?? 0) << 8) | ((script[o + 2] ?? 0) << 16) | ((script[o + 3] ?? 0) << 24)) >>> 0;
  assert.equal(script[look(2) - at], 0xd3);
  assert.equal(look(9), 0x082736e0);
  assert.equal(look(2) - at, 13);
});

test('rough water tires a swimmer faster than calm water', () => {
  assert.ok(spent(60, 'calm') < spent(60, 'choppy') && spent(60, 'choppy') < spent(60, 'rough'));
});
