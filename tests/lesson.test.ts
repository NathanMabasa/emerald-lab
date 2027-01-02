import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLesson, lessonShows } from '../src/lesson.ts';

test("only Wally's battle plays itself", () => {
  assert.equal(isLesson(0x200), true);
  for (const kind of [0, 1, 4, 8, 9, 0x10, 0x80]) assert.equal(isLesson(kind), false);
});
test('the touch design follows what the lesson shows, and never falls back to the old one', () => {
  assert.equal(lessonShows(0), 'tap');
  assert.equal(lessonShows(160), 'action');
  assert.equal(lessonShows(320), 'moves');
  assert.equal(lessonShows(512 + 160), 'action');
  assert.equal(lessonShows(80), 'tap');
});
