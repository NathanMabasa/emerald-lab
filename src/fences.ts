/** Fences and hedges as solid shapes. The game paints one that runs away from us as a long strip, seen from above. */
export type Point = [number, number, number];
/** Adds one flat face in a colour of the artwork. */
export type Face = (points: Point[], ink: number, shade: number) => void;

const UNIT = 1 / 16, UP = UNIT * 1.2, FRONT = 9, BACK = 0.35, HIGH = 15 * UP, THICK = 3 * UP, LOW = 5 * UP, POST = 2 / 16;

/** `part` says what each dot of the strip is: nothing, the top of the hedge, or its front. */
export function parts(ink: (c: number, r: number) => number, wide: number, tall: number): Uint8Array {
  const part = new Uint8Array(wide * tall);
  for (let c = 0; c < wide; c++) for (let r = tall - 1, left = 0; r >= 0; r--) {
    if (!(ink(c, r) >>> 24)) { left = 0; continue; }
    part[r * wide + c] = left++ < FRONT ? 2 : 1;
  }
  return part;
}

/** A clipped hedge: as high as its painted front, with the rest of the picture lying on top. `ink` reads the picture from one dot left of the square to one dot right of it. */
export function hedge(face: Face, ink: (c: number, r: number) => number, tall: number, x: number, top: number, floor: (z: number) => number): void {
  const part = parts(ink, 18, tall), high = FRONT * UP;
  for (let r = 0; r < tall; r++) {
    const above = top + (r + FRONT) * UNIT, y = floor(Math.min(above, top + tall * UNIT - 0.5));
    for (let c = 1; c < 17; c++) {
      const what = part[r * 18 + c], tone = ink(c, r), l = x + (c - 1) * UNIT;
      if (!what) continue;
      if (what === 2) {
        let foot = r;
        while (part[(foot + 1) * 18 + c] === 2) foot++;
        const z = top + (foot + 1) * UNIT, low = floor(z - 0.5) + (foot - r) * UP;
        face([[l, low, z], [l + UNIT, low, z], [l + UNIT, low + UP, z], [l, low + UP, z]], tone, 1);
        continue;
      }
      let end = c;
      while (end < 16 && part[r * 18 + end + 1] === 1 && ink(end + 1, r) === tone) end++;
      const right = x + end * UNIT, far = above, near = above + UNIT;
      face([[l, y + high, near], [right, y + high, near], [right, y + high, far], [l, y + high, far]], tone, 1);
      if (part[r * 18 + c - 1] !== 1) face([[l, y, far], [l, y, near], [l, y + high, near], [l, y + high, far]], tone, 0.62);
      if (part[r * 18 + end + 1] !== 1) face([[right, y, near], [right, y, far], [right, y + high, far], [right, y + high, near]], tone, 0.62);
      c = end;
    }
  }
}

/** A rail running away from us for one square, on posts. It starts where the panel or post behind it stands. */
export function rail(face: Face, [from, to]: readonly [number, number], tone: number, x: number, z: number, near: number, floor: (z: number) => number): void {
  const l = x + from * UNIT, r = x + to * UNIT, far = z + 1 - BACK;
  const box = (low: number, high: number, back: number, front: number) => {
    const y = floor(front) + low, t = floor(front) + high;
    face([[l, y, front], [r, y, front], [r, t, front], [l, t, front]], tone, 0.85);
    face([[l, t, front], [r, t, front], [r, t, back], [l, t, back]], tone, 1.15);
    face([[l, y, back], [l, y, front], [l, t, front], [l, t, back]], tone, 0.7);
    face([[r, y, front], [r, y, back], [r, t, back], [r, t, front]], tone, 0.7);
  };
  for (const back of [far, far + 0.5]) if (back < near) box(0, HIGH - THICK, back - POST, back);
  box(HIGH - THICK, HIGH, far - POST, near);
  box(LOW, LOW + THICK * 0.7, far - POST, near);
}
