import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

registerHooks({ resolve: (name, context, next) => next(name === './friend' ? './friend.ts' : name, context) });
const { Online } = await import('../src/online.ts');

const place = { name: 'MAY', art: 'black', slot: 'girl', map: [0, 9], x: 5, y: 8, way: 'down', gait: 'walk', mon: 0 } as const;
let asked: { do: string; text?: string }[] = [], told: string[] = [];
const page = { webkit: { messageHandlers: { online: { postMessage: (a: { do: string }) => asked.push(a) } } }, emeraldOnline: undefined as unknown as (news: object) => void };
Object.assign(globalThis, { window: page });
const make = () => new Online((text) => told.push(text));
beforeEach(() => { asked = []; told = []; });

test('joining, meeting and parting', async () => {
  const online = make(), joined = online.join();
  page.emeraldOnline({ t: 'in' });
  assert.equal(await joined, null);
  online.share({ ...place, map: [0, 9] }, 0);
  assert.deepEqual(asked.map((a) => a.do), ['join']);
  page.emeraldOnline({ t: 'here' });
  online.share({ ...place, map: [0, 9] }, 10);
  online.share({ ...place, map: [0, 9] }, 20);
  assert.equal(asked.filter((a) => a.do === 'say').length, 1);
  page.emeraldOnline({ t: 'said', text: JSON.stringify(place) });
  assert.equal(online.friend?.place.name, 'MAY');
  page.emeraldOnline({ t: 'left' });
  assert.equal(online.friend, null);
  assert.deepEqual(told, ['MAY is online!', 'MAY went offline.']);
});
test('an answer that arrives after cancelling changes nothing', async () => {
  const online = make(), joined = online.join();
  online.leave();
  assert.equal(await joined, '');
  page.emeraldOnline({ t: 'in' });
  page.emeraldOnline({ t: 'said', text: JSON.stringify(place) });
  assert.equal(online.on, false);
  assert.equal(online.friend, null);
});
test('leaving yourself does not say the friend left, and forgets the old spot', async () => {
  const online = make();
  void online.join();
  for (const t of ['in', 'here']) page.emeraldOnline({ t });
  online.share({ ...place, map: [0, 9] }, 0);
  page.emeraldOnline({ t: 'said', text: JSON.stringify(place) });
  online.leave();
  page.emeraldOnline({ t: 'left' });
  assert.deepEqual(told, ['MAY is online!']);
  void online.join();
  for (const t of ['in', 'here']) page.emeraldOnline({ t });
  asked = [];
  online.share(null, 5000);
  assert.equal(asked.length, 0);
});
