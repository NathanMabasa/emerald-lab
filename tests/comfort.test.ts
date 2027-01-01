import assert from 'node:assert/strict';
import test from 'node:test';
import { Calm, Comfort } from '../src/comfort.ts';

const drawn = (hertz: number, fps: number, seconds = 20): number => {
  const comfort = new Comfort();
  let count = 0;
  for (let tick = 0; tick < hertz * seconds; tick++) if (comfort.due(fps, 5000 + (tick * 1000) / hertz + (tick % 3) - 1)) count++;
  return count / seconds;
};

test('a normal screen loses no pictures, whatever its exact rate', () => {
  for (const hertz of [59.94, 60, 60.1]) assert.ok(Math.abs(drawn(hertz, 60) - hertz) < 0.3, `${hertz}: ${drawn(hertz, 60)}`);
});

test('a fast screen and a warm phone are held to their limit', () => {
  assert.ok(Math.abs(drawn(120, 60) - 60) < 1, `${drawn(120, 60)}`);
  assert.ok(Math.abs(drawn(60, 30) - 30) < 1, `${drawn(60, 30)}`);
  assert.ok(Math.abs(drawn(60, 10) - 10) < 1, `${drawn(60, 10)}`);
  assert.ok(Math.abs(drawn(30, 30) - 30) < 1, `${drawn(30, 30)}`);
});

test('leaving a pause draws again at once', () => {
  const comfort = new Comfort();
  assert.equal(comfort.due(10, 1000), true);
  assert.equal(comfort.due(10, 1017), false);
  assert.equal(comfort.due(60, 1017), true);
});

test('a hot phone eases off at once and comes back one step at a time', () => {
  const comfort = new Comfort(), hot = { heat: 3, saving: false }, cool = { heat: 0, saving: false };
  assert.deepEqual(comfort.effort(cool, false, 0), { fps: 60, step: 0 });
  assert.deepEqual(comfort.effort(hot, false, 10), { fps: 30, step: 3 });
  assert.deepEqual(comfort.effort(cool, false, 20), { fps: 30, step: 3 });
  assert.deepEqual(comfort.effort(cool, false, 45_100), { fps: 30, step: 2 });
  assert.deepEqual(comfort.effort(cool, false, 90_200), { fps: 30, step: 1 });
  assert.deepEqual(comfort.effort(hot, false, 90_300), { fps: 30, step: 3 });
});

test('Low Power Mode counts even on a cool phone, and never undoes what heat asked for', () => {
  const comfort = new Comfort();
  assert.deepEqual(comfort.effort({ heat: 0, saving: true }, false, 0), { fps: 30, step: 1 });
  assert.deepEqual(comfort.effort({ heat: 0, saving: false }, false, 1), { fps: 60, step: 0 });
  assert.deepEqual(comfort.effort({ heat: 3, saving: true }, false, 2), { fps: 30, step: 3 });
});

test('a paused game barely draws, and a browser that says nothing gets the best picture', () => {
  assert.equal(new Comfort().effort({ heat: 0, saving: false }, true, 0).fps, 10);
  assert.deepEqual(new Comfort().effort(undefined, false, 0), { fps: 60, step: 0 });
  assert.deepEqual(new Comfort().effort({ heat: Number.NaN, saving: false }, false, 0), { fps: 60, step: 0 });
});

const still = { solid: true, fighting: false, asks: false, pressing: false, x: 5, y: 5 };
test('the phone rests once nobody has moved for a moment, and wakes with the first press', () => {
  const calm = new Calm();
  assert.equal(calm.rests(still, 0), false);
  assert.equal(calm.rests(still, 1400), false);
  assert.equal(calm.rests(still, 1600), true);
  assert.equal(calm.rests({ ...still, pressing: true }, 1700), false);
  assert.equal(calm.rests(still, 3000), false);
});
test('a story scene that walks the player keeps the full rate', () => {
  const calm = new Calm();
  for (let n = 0; n < 20; n++) assert.equal(calm.rests({ ...still, x: n }, n * 260), false);
});
test('a fight rests only while it waits for an answer', () => {
  const calm = new Calm();
  for (let n = 0; n < 10; n++) assert.equal(calm.rests({ ...still, fighting: true }, n * 1000), false);
  assert.equal(calm.rests({ ...still, fighting: true, asks: true }, 12_000), true);
});
test('a page without the 3D world always rests', () => { assert.equal(new Calm().rests({ ...still, solid: false }, 0), true); });
test('a phone on the edge of warm does not flip between two rates', () => {
  const comfort = new Comfort(), rates = [0, 1, 0, 1, 0].map((heat, n) => comfort.effort({ heat, saving: false }, false, n * 2000).fps);
  assert.deepEqual(rates, [60, 30, 30, 30, 30]);
});
