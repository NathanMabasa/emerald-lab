/** Works out the shape of a building's front from its columns of artwork, in map rows. */
export interface Column { front: number; end: number; eaves: number }
export interface Frontage { front: number; eaves: number; storeys: number; out(c: Column | undefined): number; brink(c: Column): number }

const WALL_ROWS = 2;

export function frontage(house: readonly Column[]): Frontage {
  const foremost = Math.max(...house.map((c) => c.front)), nearest = Math.min(...house.map((c) => c.end)), ends = [...new Set(house.map((c) => c.end))];
  const among = (row: number) => house.filter((c) => c.end === row).length, usual = ends.reduce((a, b) => (among(b) > among(a) ? b : a));
  // A doorway stands out by one row. When most of a building reaches further than that, it is the wall itself, and the rest is set back.
  const near = Math.max(foremost, nearest), front = usual > near + 1 ? usual : near;
  const lowest = Math.min(...house.filter((c) => c.front === foremost).map((c) => c.eaves)), level = house.filter((c) => c.eaves >= lowest - 1), eaves = Math.min(...level.map((c) => c.eaves));
  const out = (c: Column | undefined) => (c ? Math.max(0, c.end - front) : 0);
  return {
    front, eaves, out,
    // Each column is measured by itself, or two wings a row apart would count as another storey.
    storeys: Math.max(0, ...level.map((c) => Math.min(c.front, front) - c.eaves - WALL_ROWS)),
    // One that ends higher up than the rest keeps its own line.
    brink: (c) => (c.end - eaves - out(c) < 1 ? c.eaves : eaves + out(c)),
  };
}

/** Slivers this thin are only the outline of what stands beside them. */
const SLIVER = 3;

/** The dots across a square that reach down in front of the wall. `px` holds the artwork below the foot of the wall, and only an open side can be cut. */
export function porch(px: Uint32Array, wide: number, left: boolean, right: boolean): { from: number; to: number } {
  const reaches = Array.from({ length: wide }, (_, x) => { for (let i = x; i < px.length; i += wide) if ((px[i] ?? 0) >>> 24) return true; return false; });
  const first = reaches.indexOf(true), last = reaches.lastIndexOf(true) + 1, from = left && first >= SLIVER ? first : 0, to = right && last && wide - last >= SLIVER ? last : wide;
  return first < 0 ? { from: 0, to: wide } : { from, to };
}

/** Clears the ground painted around the foot of a building, working in from the bottom and the open sides so nothing on the building itself is touched. */
export function unpave(px: Uint32Array, wide: number, ground: ReadonlySet<number>, left: boolean, right: boolean): boolean {
  const queue: number[] = [], tall = px.length / wide, take = (i: number) => { const v = px[i] ?? 0; if (v && ground.has(v)) { px[i] = 0; queue.push(i); } };
  for (let x = 0; x < wide; x++) take((tall - 1) * wide + x);
  for (let y = 0; y < tall; y++) { if (left) take(y * wide); if (right) take(y * wide + wide - 1); }
  for (const i of queue) {
    if (i % wide) take(i - 1);
    if (i % wide < wide - 1) take(i + 1);
    take(i - wide);
    take(i + wide);
  }
  return queue.length > 0;
}
