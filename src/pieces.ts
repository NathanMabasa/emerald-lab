/** Trucks, ferries and people on stairs reach the screen as strips. This puts the strips of one thing back together. */
export interface Strip { x: number; y: number; w: number; h: number; tile: number; bank: number; image: ImageData }

const whole = ({ w, h }: Strip) => h === 32 && w <= 32;
const touching = (a: Strip, b: Strip) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

/** Lists the strips of each thing, given them in the game's order. They follow each other, share their colours, and take up where the last one's artwork ended. */
export function gather(strips: Strip[]): Strip[][] {
  const groups: Strip[][] = [];
  for (const s of strips) {
    const group = groups[groups.length - 1], last = group?.[group.length - 1];
    if (group && last && !whole(s) && !whole(last) && last.bank === s.bank && last.tile + (last.w * last.h) / 64 === s.tile && group.some((g) => touching(g, s))) group.push(s);
    else groups.push([s]);
  }
  return groups;
}

/** One picture out of many, at least 64 pixels each way. */
export function join(strips: Strip[]): { image: ImageData; x: number; y: number; w: number; h: number } {
  const x = Math.min(...strips.map((s) => s.x)), y = Math.min(...strips.map((s) => s.y)), w = Math.max(...strips.map((s) => s.x + s.w)) - x, h = Math.max(...strips.map((s) => s.y + s.h)) - y;
  const size = Math.max(w, h) > 64 ? 128 : 64, image = new ImageData(size, size), to = new Uint32Array(image.data.buffer);
  for (const s of [...strips].reverse()) {
    const from = new Uint32Array(s.image.data.buffer);
    for (let r = 0; r < s.h; r++) for (let c = 0; c < s.w; c++) { const ink = from[r * s.image.width + c] ?? 0, at = (s.y - y + r) * size + s.x - x + c; if (ink && s.x - x + c < size && s.y - y + r < size) to[at] = ink; }
  }
  return { image, x, y, w: Math.min(w, size), h: Math.min(h, size) };
}
