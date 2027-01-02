import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { NAME } from '../scripts/saves.mjs';

const swift = readFileSync(new URL('../ios/Emerald/App/GameFiles.swift', import.meta.url), 'utf8').match(/wholeMatch\(of: #\/(.+)\/#\)/)?.[1];
const stores = [NAME, new RegExp(`^(${swift})$`)];
const taken = (name: string) => stores.map((rule) => rule.test(name));

test('the app and the development server keep every save the game writes', () => {
  for (const story of ['', '-online']) for (const end of ['_auto.ss', '_last.ss', '_lost.ss', '.sav']) assert.deepEqual(taken(`BPEE-f3ae0881${story}${end}`), [true, true], story + end);
  for (const name of ['BPEE-f3ae0881.ss3', 'emerald-modded.sav', 'emerald-online.sav', 'hero.json']) assert.deepEqual(taken(name), [true, true], name);
});

test('no other name gets in', () => {
  for (const name of ['../BPEE-f3ae0881_last.ss', 'BPEE-f3ae0881_last.ss.old', 'BPEE-f3ae0881_best.ss', 'emerald.gba', 'BPEE-f3ae088_last.ss', '']) assert.deepEqual(taken(name), [false, false], name);
});
