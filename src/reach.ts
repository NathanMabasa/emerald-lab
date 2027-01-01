import type { Press } from './taps';

/** Finding the way about the PC's boxes with the game's own cursor, which is in the box, in the party, on the box's name or on the buttons. */
export const IN_BOX = 0, IN_PARTY = 1, ON_TITLE = 2, ON_BUTTONS = 3, ACROSS = 6, DOWN = 5, EACH = ACROSS * DOWN;

/** Which button brings the game's cursor nearer to a square of the box. */
export function toSquare(area: number, place: number, to: number): Press {
  if (area === ON_BUTTONS) return 'Up';
  if (area === ON_TITLE) return 'Down';
  const [row, column, r, c] = [Math.floor(place / ACROSS), place % ACROSS, Math.floor(to / ACROSS), to % ACROSS];
  return row < r ? 'Down' : row > r ? 'Up' : column < c ? 'Right' : column > c ? 'Left' : 'A';
}
/** The same for the box's name, which also turns the page to the box before or after it. */
export function toTitle(area: number, then: Press): Press { return area === ON_TITLE ? then : area === ON_BUTTONS ? 'Down' : 'Up'; }
/** And for the two buttons at the foot: 0 for the party, 1 to close. */
export function toButton(area: number, place: number, to: 0 | 1): Press {
  if (area !== ON_BUTTONS) return area === ON_TITLE ? 'Up' : 'Down';
  return place === to ? 'A' : place < to ? 'Right' : 'Left';
}

/** Across the map the long way first, so the cursor draws a path the eye can follow. */
export function toPlace(x: number, y: number, column: number, row: number): Press {
  return x < column ? 'Right' : x > column ? 'Left' : y < row ? 'Down' : y > row ? 'Up' : 'A';
}
