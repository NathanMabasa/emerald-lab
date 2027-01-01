import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Press } from '../src/taps.ts';
import { toButton, toPlace, toSquare, toTitle } from '../src/reach.ts';

const IN_BOX = 0, TITLE = 2, BUTTONS = 3;
/** How the game itself moves its cursor about the boxes. */
function press(area: number, place: number, way: Press): [number, number] {
  if (area === BUTTONS) return way === 'Up' ? [IN_BOX, 24] : way === 'Down' ? [TITLE, 0] : [BUTTONS, 1 - place];
  if (area === TITLE) return way === 'Down' ? [IN_BOX, 2] : way === 'Up' ? [BUTTONS, 0] : [TITLE, 0];
  if (way === 'Down') return place >= 24 ? [BUTTONS, Math.floor((place - 24) / 3)] : [IN_BOX, place + 6];
  if (way === 'Up') return place < 6 ? [TITLE, 0] : [IN_BOX, place - 6];
  return way === 'Right' ? [IN_BOX, place % 6 === 5 ? place - 5 : place + 1] : [IN_BOX, place % 6 === 0 ? place + 5 : place - 1];
}
function walk(next: (area: number, place: number) => Press): void {
  const starts: [number, number][] = [...Array.from({ length: 30 }, (_, n): [number, number] => [IN_BOX, n]), [TITLE, 0], [BUTTONS, 0], [BUTTONS, 1]];
  for (const start of starts) {
    let [area, place] = start, steps = 0;
    for (let way = next(area, place); way !== 'A'; way = next(area, place)) {
      [area, place] = press(area, place, way);
      assert.ok(++steps < 20, `never arrives from ${start.join()}`);
    }
  }
}

test('a tap on any square is reached from anywhere', () => { for (let to = 0; to < 30; to++) walk((area, place) => toSquare(area, place, to)); });
test('so is the name of the box', () => { walk((area) => toTitle(area, 'A')); });
test('and both buttons', () => { for (const to of [0, 1] as const) walk((area, place) => toButton(area, place, to)); });
test('a tap on the map walks the cursor there and stops', () => {
  for (const [fromX, fromY, toX, toY] of [[0, 0, 27, 14], [27, 14, 0, 0], [5, 9, 5, 2], [3, 3, 3, 3]] as const) {
    let x: number = fromX, y: number = fromY, steps = 0;
    for (let way = toPlace(x, y, toX, toY); way !== 'A'; way = toPlace(x, y, toX, toY)) {
      if (way === 'Right') x++; else if (way === 'Left') x--; else if (way === 'Down') y++; else y--;
      assert.ok(++steps <= 41);
    }
    assert.deepEqual([x, y], [toX, toY]);
  }
});
