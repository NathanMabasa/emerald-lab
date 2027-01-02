/** What can be wrong with the front of a building. Every rule here is a fault that once reached the phone. */
const SQUARE = 16, WALL_ROWS = 2, LOOSE = 3, FOOT = 8, GROWN = 0.6, BARE = 0.3;

/**
 * Buildings drawn on the ground: a door nobody put a wall round, or squares that stand up in at least a quarter of the places they are used.
 * Each area has its width, and for every square a `key` naming its artwork, whether it stands `up`, and whether it is a `door`.
 */
export function lying(areas) {
  const uses = new Map(), found = [];
  for (const { key, up } of areas) for (const [i, k] of key.entries()) { if (!k) continue; const n = uses.get(k) ?? [0, 0]; n[up[i] ? 0 : 1]++; uses.set(k, n); }
  for (const { name, wide, key, up, door } of areas) {
    const flat = new Set(key.keys().filter((i) => { const [stands, lies] = uses.get(key[i]) ?? [0, 0]; return key[i] && !up[i] && (door[i] && !up[i - wide] || stands && stands * 3 >= lies); }));
    while (flat.size) {
      const group = [flat.values().next().value];
      for (const i of group) for (const j of [i, i - 1, i + 1, i - wide, i + wide]) if (flat.delete(j) && j !== i) group.push(j);
      if (group.length > 1 || door[group[0]]) found.push({ name, squares: group.sort((a, b) => a - b) });
    }
  }
  return found;
}

/**
 * `columns` are the building's columns on the map and `faces` the upright pieces made from them, left to right.
 * `dot(x, y)` is the artwork's colour at a dot, measured in squares, and `ground` holds the colours lying in front of a square.
 */
export function faults({ columns, faces, storeys, dot, ground }) {
  const found = new Set(), rows = faces.map((f) => Math.ceil(f.end) - f.sill + (f.open ?? 0)), dots = (from, to) => Array.from({ length: Math.round((to - from) * SQUARE) }, (_, i) => from + (i + 0.5) / SQUARE);
  if (Math.min(...rows) < WALL_ROWS) found.add('a wall is stretched from too little artwork');
  // A post or the end of a fence often closes off a building, and is shorter than its wall.
  if (new Set(rows.slice(1, -1)).size > 1) found.add('parts of the front show different amounts of artwork');
  if (storeys > Math.max(0, ...columns.map((c) => Math.max(c.front, c.end) - c.eaves - WALL_ROWS))) found.add('it is taller than its artwork');
  if (columns.some((c, n) => n && c.x !== columns[n - 1].x + 1)) found.add('a whole column is missing');
  const top = Math.min(...columns.map((c) => c.top)), leaves = (row) => {
    const inks = columns.filter((c) => c.top <= row).flatMap((c) => dots(c.x, c.x + 1).flatMap((x) => dots(row, row + 1).map((z) => dot(x, z)))).filter((v) => v >>> 24), green = (v) => ((v >> 8) & 255) > (v & 255) * 1.1 && ((v >> 8) & 255) > ((v >> 16) & 255) * 1.1;
    return inks.length ? inks.filter(green).length / inks.length : 0;
  };
  if (leaves(top) > GROWN && leaves(top + 1) < BARE) found.add('plants grow on its roof');
  for (const [n, f] of faces.entries()) {
    for (let y = f.sill; y < f.end; y++) if (dots(f.x, f.to).every((x) => dots(y, y + 1).every((z) => !(dot(x, z) >>> 24)))) found.add('there is a hole in a wall');
    if (!f.by) continue;
    const across = dots(f.x, f.to), foot = dots(f.end - FOOT / SQUARE, f.end);
    // Stone walls share colours with the ground in front of them, so those prove nothing.
    const own = new Set(dots(f.end - f.by - 1, f.end - f.by).flatMap((z) => across.map((x) => dot(x, z)))), paving = new Set([...ground(f.c)].filter((v) => !own.has(v)));
    for (const [beside, side] of [[faces[n - 1], across], [faces[n + 1], [...across].reverse()]]) {
      if (!beside || beside.by >= f.by) continue;
      const edge = side.slice(0, LOOSE);
      // A strip is empty to the same height all along. The corner of a slanted wall climbs from dot to dot.
      const gaps = new Set(edge.map((x) => dots(f.end - f.by, f.end).reverse().findIndex((z) => dot(x, z) >>> 24)));
      if (gaps.size === 1 && edge.every((x) => foot.every((z) => !(dot(x, z) >>> 24)))) found.add('a loose strip stands beside a doorway');
      if (edge.every((x) => paving.has(dot(x, foot.at(-1))))) found.add('paving stands up beside a doorway');
    }
  }
  return [...found];
}
