import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Friend, readPlace } from '../src/friend.ts';

const good = { name: 'MAY', art: 'black', slot: 'girl', map: [0, 9], x: 5, y: 8, way: 'down', gait: 'walk', mon: 0 };
const read = (change: object) => readPlace(JSON.stringify({ ...good, ...change }));

test('a real place is accepted and nothing extra is passed on', () => {
  assert.deepEqual(read({ id: 'someone-else', extra: '<b>' }), good);
});
test('anything unexpected is refused', () => {
  for (const change of [{ name: '' }, { name: 'TOOLONGNAME' }, { name: '<img>' }, { art: 'x' }, { slot: 'cat' }, { map: [0] }, { map: [0, 999] }, { x: 1.5 }, { x: '5' }, { y: 99999 }, { way: 'north' }, { gait: '__proto__' }, { mon: -1 }, { mon: 9999 }]) assert.equal(read(change), null, JSON.stringify(change));
  for (const text of ['', '{', 'null', '[]', '5', 'x'.repeat(400), new ArrayBuffer(4), undefined]) assert.equal(readPlace(text), null);
});
test('they glide between squares and jump when far away or on another map', () => {
  const place = readPlace(JSON.stringify(good));
  assert.ok(place);
  const friend = new Friend(place);
  friend.move({ ...place, x: 6 }, 1000);
  const half = friend.at(1000 + 193);
  assert.ok(half.x > 5.4 && half.x < 5.6 && half.step > 0);
  assert.deepEqual(friend.at(1400), { x: 6, y: 8, step: 0 });
  friend.move({ ...place, x: 60 }, 2000);
  assert.equal(friend.at(2000).x, 60);
  friend.move({ ...place, map: [1, 1], x: 61 }, 3000);
  assert.equal(friend.at(3000).x, 61);
});
test('someone walking on never stops or falls behind when their messages come unevenly', () => {
  const place = readPlace(JSON.stringify(good));
  assert.ok(place);
  const friend = new Friend(place), late = [0, 40, -30, 55, 10, -45, 50, 0, 35, -20];
  let now = 0;
  for (let square = 1; square <= 60; square++) {
    const heard = square * 267 + (late[square % late.length] ?? 0);
    for (let last = friend.at(now).x; square > 1 && now < heard; now += 16) { const { x } = friend.at(Math.min(now + 16, heard)); assert.ok(x > last, `stopped at square ${square}`); last = x; }
    now = heard;
    friend.move({ ...place, x: place.x + square, way: 'right' }, now);
    assert.ok(place.x + square - friend.at(now).x < 2);
  }
});
test('someone moving much faster than usual is followed without jumping', () => {
  for (const [gait, every] of [['walk', 133], ['walk', 67], ['run', 67], ['bike', 67]] as const) {
    const place = readPlace(JSON.stringify({ ...good, gait }));
    assert.ok(place);
    const friend = new Friend(place);
    for (let square = 1; square <= 200; square++) {
      const now = 1000 + square * every + ((square * 7) % 5) * 5, before = friend.at(now).x;
      friend.move({ ...place, x: place.x + square }, now);
      assert.ok(Math.abs(friend.at(now).x - before) < 0.01, `${gait} every ${every} ms jumped at square ${square}`);
    }
  }
});
