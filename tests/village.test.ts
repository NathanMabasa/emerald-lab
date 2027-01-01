import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standingHeight, steady } from '../src/treetops.ts';

const FORTREE = 0x3df7c4, CENTER = 0x3df8b4;

test('a plank dipping underfoot in Fortree is still the same map', () => {
  assert.equal(steady(FORTREE)(0x3257), steady(FORTREE)(0x3256));
  assert.equal(steady(FORTREE)(0x324f), steady(FORTREE)(0x324e));
});

test('any other change in Fortree is a new map', () => {
  assert.notEqual(steady(FORTREE)(0x3001), steady(FORTREE)(0x3002));
  assert.notEqual(steady(FORTREE)(0x324e), steady(FORTREE)(0x024e));
});

test('elsewhere the same numbers are ordinary squares', () => {
  assert.notEqual(steady(CENTER)(0x3257), steady(CENTER)(0x3256));
});

test('someone below a bridge stands on the ground, and someone on it does not', () => {
  assert.equal(standingHeight(FORTREE, 0x24e, 8, false), 0);
  assert.ok(standingHeight(FORTREE, 0x24e, 8, true) > 0);
});
