import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KIT, STARTERS, bringHome, handOver } from '../src/newcomer.ts';

/** How long each of the game's commands is, with what follows it. */
const LONG: Record<number, number> = { 0x02: 1, 0x16: 5, 0x27: 1, 0x29: 3, 0x2a: 3, 0x3a: 8, 0x44: 5, 0x69: 1, 0x6b: 1, 0x79: 15, 0x9f: 3 };
function read(script: Uint8Array): number[][] {
  const lines: number[][] = [];
  for (let at = 0; at < script.length;) { const long = LONG[script[at] ?? 0]; assert.ok(long, `unknown command at ${at}`); lines.push([...script.subarray(at, at + long)]); at += long; }
  return lines;
}

test('the way home can be read to its end for every starter and both homes', () => {
  STARTERS.forEach((_, n) => {
    for (const slot of ['boy', 'girl'] as const) {
      const lines = read(bringHome(n, slot));
      assert.deepEqual(lines.slice(-4), [[0x3a, 0, 9, 255, slot === 'boy' ? 5 : 14, 0, 9, 0], [0x27], [0x6b], [0x02]]);
      assert.ok(lines.some((l) => l[0] === 0x16 && l[1] === 0x23 && l[2] === 0x40 && l[3] === n));
    }
  });
});
test('the chosen starter and the whole kit are handed over', () => {
  STARTERS.forEach(({ species }, n) => {
    const lines = read(handOver(n));
    assert.deepEqual(lines.filter((l) => l[0] === 0x79).map((l) => (l[1] ?? 0) | ((l[2] ?? 0) << 8)), [species]);
    assert.deepEqual(lines.filter((l) => l[0] === 0x44).map((l) => [l[1], l[3]]), KIT.map(({ id, count }) => [id, count]));
    assert.deepEqual(lines.at(-1), [0x02]);
  });
});
