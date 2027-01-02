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
