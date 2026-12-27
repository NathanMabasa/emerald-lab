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
  const half = friend.at(1000 + 133);
  assert.ok(half.x > 5.4 && half.x < 5.6 && half.step > 0);
  assert.deepEqual(friend.at(1300), { x: 6, y: 8, step: 0 });
  friend.move({ ...place, x: 60 }, 2000);
  assert.equal(friend.at(2000).x, 60);
  friend.move({ ...place, map: [1, 1], x: 61 }, 3000);
  assert.equal(friend.at(3000).x, 61);
});
