import assert from 'node:assert/strict';
import test from 'node:test';
import { Pace } from '../src/pace.ts';

/** Plays a phone that needs `cost[step]` thousandths of a second for a picture. */
const play = (pace: Pace, cost: readonly number[], fps: number, pictures = 3000): void => { for (let i = 0; i < pictures; i++) pace.saw(Math.max(1000 / fps, cost[pace.step] ?? 0)); };
const even = (ms: number): number[] => Array<number>(5).fill(ms);

test('a phone that keeps up keeps the best picture, at 60 and at 30', () => {
  const pace = new Pace(5);
  play(pace, even(10), 60);
  assert.equal(pace.step, 0);
  pace.ease(30, 1);
  play(pace, even(10), 30);
  assert.equal(pace.step, 1);
  pace.ease(60, 0);
  assert.equal(pace.step, 0);
});

test('a slow phone settles on the first step it can keep up with', () => {
  const pace = new Pace(5);
  play(pace, [40, 30, 15, 12, 10], 60);
  assert.equal(pace.step, 2);
});

test('a hot phone that struggles is judged at its new rate, not against how it did when cool', () => {
  const pace = new Pace(5);
  pace.ease(60, 1);
  play(pace, even(22), 60, 75);
  pace.ease(30, 2);
  play(pace, [90, 80, 70, 56, 48], 30);
  assert.equal(pace.step, 4);
});

test('a phone that cools only part of the way gets its picture back', () => {
  const pace = new Pace(5);
  pace.ease(30, 2);
  play(pace, even(60), 30);
  pace.ease(60, 1);
  play(pace, even(10), 60);
  assert.equal(pace.step, 1);
  assert.equal(pace.adapts, true);
});

test('after running out of memory the picture never climbs above where it began', () => {
  const pace = new Pace(5);
  pace.begin(3);
  play(pace, [24, 24, 24, 24, 23], 60);
  assert.equal(pace.step, 3);
  pace.ease(30, 2);
  pace.ease(60, 0);
  assert.equal(pace.step, 3);
});

test('a phone that gave up looking for a lighter picture looks again when it grows hot', () => {
  const pace = new Pace(5);
  play(pace, even(22), 60);
  assert.equal(pace.adapts, false);
  pace.ease(30, 2);
  play(pace, [90, 80, 70, 56, 30], 30);
  assert.equal(pace.step, 4);
});

test('fewer pictures a second give a better picture another try, and a pause does not', () => {
  const pace = new Pace(5), cost = [40, 30, 28, 22, 14];
  pace.ease(60, 1);
  play(pace, cost, 60);
  assert.equal(pace.step, 4);
  pace.ease(10, 1);
  pace.ease(60, 1);
  assert.equal(pace.step, 4);
  pace.ease(30, 1);
  play(pace, cost, 30);
  assert.equal(pace.step, 1);
});
test('slowing down for a calm moment does not change the picture', () => {
  const pace = new Pace(5);
  play(pace, [40, 30, 15, 12, 10], 60);
  pace.ease(30, 0, true);
  play(pace, [40, 30, 15, 12, 10], 30);
  pace.ease(60, 0);
  assert.equal(pace.step, 2);
});
