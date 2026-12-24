/** A stretch of falling water, in map pixels. */
export interface Fall { left: number; right: number; top: number; bottom: number; seed: number }
/** Turns a map pixel into a place on screen and the size of one pixel there. */
export type Place = (x: number, y: number) => readonly [number, number, number];

const STRAND = 2, SPRAY = 1.6, POOL = 13;
const DEEP = [52, 104, 196], BODY = [84, 146, 226], PALE = [168, 214, 250], WHITE = [246, 252, 255];

const chance = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

/** Paints one waterfall over the game's own banded picture. `lit` dims it with the scene, from 0 to 1. */
export function drawFall(g: CanvasRenderingContext2D, { left, right, top, bottom, seed }: Fall, place: Place, lit: number, now: number): void {
  const t = now / 1000, wide = right - left, tall = bottom - top;
  const ink = (c: readonly number[], alpha: number) => `rgba(${c.map((v) => Math.round(v * lit)).join(',')},${alpha})`;
  const blob = (x: number, y: number, rx: number, ry: number) => { const [sx, sy, s] = place(x, y); g.beginPath(); g.ellipse(sx, sy, rx * s, ry * s, 0, 0, Math.PI * 2); g.fill(); };
  const strip = (x: number, w: number, from: number, to: number) => {
    const [ax, ay, a] = place(x, from), [bx, by, b] = place(x, to);
    g.beginPath();
    g.moveTo(ax, ay); g.lineTo(ax + w * a, ay); g.lineTo(bx + w * b, by); g.lineTo(bx, by);
    g.fill();
  };
  g.save();
  const [, y0] = place(left, top), [, y1] = place(left, bottom), sheet = g.createLinearGradient(0, y0, 0, y1);
  sheet.addColorStop(0, ink(PALE, 1));
  sheet.addColorStop(Math.min(0.3, 7 / tall), ink(BODY, 1));
  sheet.addColorStop(0.7, ink(DEEP, 1));
  sheet.addColorStop(1, ink(BODY, 1));
  g.fillStyle = sheet;
  strip(left, wide, top, bottom);

  // Each strand keeps its own speed, and falls faster the further it has dropped.
  for (let n = 0; n * STRAND < wide; n++) {
    const x = left + n * STRAND, a = chance(seed + n), b = chance(seed + n * 3 + 50), edge = Math.min(n * STRAND, wide - n * STRAND - STRAND) < 3;
    g.fillStyle = a < 0.5 ? ink(DEEP, 0.3 + a * 0.4) : ink(PALE, (a - 0.5) * 0.5);
    strip(x, STRAND, top + 3 + b * 3, bottom);
    const drops = 1 + Math.ceil(tall / 40);
    for (let k = 0; k < drops; k++) {
      const life = (t * (0.55 + b * 0.35) * (48 / Math.max(48, tall)) ** 0.5 + a + k / drops) % 1, head = top + tall * life ** 1.35, long = (7 + b * 13) * (0.5 + life);
      g.fillStyle = ink(WHITE, (edge ? 0.45 : 0.28 + b * 0.5) * Math.min(1, life * 6));
      strip(x + (a > 0.7 ? 0.5 : 0), a > 0.75 ? STRAND : 1, Math.max(top, head - long), Math.min(bottom, head));
    }
  }

  // The river swells and breaks white as it goes over the edge.
  for (let n = 0; n * 3 < wide; n++) {
    const x = left + n * 3, swell = Math.sin(t * 3.1 + n * 0.9 + seed);
    g.fillStyle = ink(WHITE, 0.72 + swell * 0.14);
    strip(x, 3, top - 0.5 + swell * 0.7, top + 2 + chance(seed + n) * 2.5 + swell * 0.7);
  }

  for (let n = 0; n < 3; n++) {
    const life = (t * 0.42 + n / 3) % 1, [cx, cy, s] = place((left + right) / 2, bottom + 1 + life * POOL * 0.7);
    g.strokeStyle = ink(WHITE, 0.55 * (1 - life));
    g.lineWidth = 1.1 * s;
    g.setLineDash([7 * s, 3 * s]);
    g.beginPath();
    g.ellipse(cx, cy, (wide / 2 + life * 5) * s, (2 + life * 4) * s, 0, 0.12, Math.PI - 0.12);
    g.stroke();
  }
  g.setLineDash([]);
  for (const [colour, spread, lift] of [[PALE, 4.6, 0], [WHITE, 3.4, 1]] as const) for (let n = 1; n * 4 < wide; n++) {
    const a = chance(seed + n * 7 + lift), puff = 0.75 + 0.25 * Math.sin(t * (4 + a * 3) + a * 20);
    g.fillStyle = ink(colour, 0.9);
    blob(Math.max(left + spread * 0.8, Math.min(right - spread * 0.8, left + n * 4 + (a - 0.5) * 3)), bottom - lift - a * 2, spread * puff, spread * 0.62 * puff);
  }
  for (let n = 0; n < wide / 3; n++) {
    const a = chance(seed + n * 11), life = (t * (1.1 + a * 0.7) + a * 9) % 1, side = chance(seed + n * 5) - 0.5;
    g.fillStyle = ink(WHITE, 0.9 * (1 - life));
    blob(left + a * wide + side * 12 * life, bottom - Math.sin(life * Math.PI) * (5 + a * 8), SPRAY * (1 - life * 0.5) * 0.6, SPRAY * (1 - life * 0.5) * 0.6);
  }
  for (let n = 0; n < wide / 14; n++) {
    const drift = Math.sin(t * 0.7 + n * 2 + seed), [x, y, s] = place(left + 7 + n * 14 + drift * 3, bottom - 5 - drift * 1.5), reach = 15 * s, mist = g.createRadialGradient(x, y, 0, x, y, reach);
    mist.addColorStop(0, ink(WHITE, 0.3));
    mist.addColorStop(1, ink(WHITE, 0));
    g.fillStyle = mist;
    g.fillRect(x - reach, y - reach, reach * 2, reach * 2);
  }
  g.restore();
}
