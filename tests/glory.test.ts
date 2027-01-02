import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVOLUTION, brightness } from '../src/glory.ts';

test('the light of an evolution starts after the scene darkens and is gone when the scene returns', () => {
  assert.equal(brightness(EVOLUTION.dark - 1, 5000), 0);
  assert.equal(brightness(EVOLUTION.back, 0), 0);
});

test('it only ever grows until the new shape is there', () => {
  const lit = [[5, 0], [5, 900], [6, 0], [6, 2700], [7, 0], [7, 1600], [8, 0], [8, 7000], [9, 0], [10, 0], [11, 0]].map(([step, held]) => brightness(step ?? 0, held ?? 0));
  for (let i = 1; i < lit.length; i++) assert.ok((lit[i] ?? 0) >= (lit[i - 1] ?? 0) - 0.06, `step ${i}: ${lit.join(' ')}`);
  assert.equal(lit.at(-1), 1);
});
