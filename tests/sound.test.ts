import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Sound } from '../src/sound.ts';

function speaker(state: string, obeysAfter = 0) {
  const c = { state, currentTime: 5, stuck: false, resumes: 0, suspends: 0,
    resume() { c.resumes++; if (c.resumes > obeysAfter) { c.state = 'running'; if (c.suspends) c.stuck = false; } return obeysAfter && c.resumes <= obeysAfter ? new Promise<void>(() => undefined) : Promise.resolve(); },
    suspend() { c.suspends++; c.state = 'suspended'; return Promise.resolve(); } };
  const wait = async () => { await Promise.resolve(); await Promise.resolve(); if (c.state === 'running' && !c.stuck) c.currentTime += 0.4; };
  return { c, wait };
}
const wakes = async (c: unknown, wait: () => Promise<void>, away = () => false) => new Sound(() => c as AudioContext, away, wait).wake();

test('sound that iOS interrupted plays again', async () => {
  const { c, wait } = speaker('interrupted');
  await wakes(c, wait);
  assert.equal(c.state, 'running');
});

test('it keeps trying while iOS still holds the speaker, even when iOS never answers', async () => {
  const { c, wait } = speaker('interrupted', 4);
  await wakes(c, wait);
  assert.equal(c.state, 'running');
  assert.equal(c.resumes, 5);
});

test('sound that only claims to play is restarted', async () => {
  const { c, wait } = speaker('running');
  c.stuck = true;
  await wakes(c, wait);
  assert.equal(c.suspends, 1);
  assert.ok(!c.stuck);
});

test('healthy sound is left alone, and a locked phone stays quiet', async () => {
  const well = speaker('running'), locked = speaker('interrupted');
  await wakes(well.c, well.wait);
  await wakes(locked.c, locked.wait, () => true);
  assert.deepEqual([well.c.suspends, well.c.resumes, locked.c.resumes], [0, 0, 0]);
});
