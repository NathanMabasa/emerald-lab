import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLava } from '../src/meadow.ts';

test("lava in the crater and in Groudon's cave is a surface", () => {
  assert.equal(isLava(0x3df794, 0x2bd), true);
  assert.equal(isLava(0x3df8cc, 0x35f), true);
});

test('the same numbers mean something else in every other area', () => {
  assert.equal(isLava(0x3df7f4, 0x2bd), false);
  assert.equal(isLava(0x3df794, 0x35f), false);
});
