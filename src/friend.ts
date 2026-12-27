/** The other player: what their phone may tell ours, and where they are between two of their messages. */
export const WAYS = ['up', 'down', 'left', 'right'] as const;
const GAITS = ['walk', 'run', 'bike', 'swim'] as const;
export interface Place {
  name: string;
  art: 'game' | 'black';
  slot: 'boy' | 'girl';
  map: [number, number];
  x: number;
  y: number;
  way: (typeof WAYS)[number];
  gait: (typeof GAITS)[number];
  /** The Pokemon they swim on, or 0. */
  mon: number;
}
const LONGEST = 300, POKEMON = 386;
const whole = (v: unknown, low: number, high: number): v is number => Number.isInteger(v) && (v as number) >= low && (v as number) <= high;
const one = <T extends string>(v: unknown, of: readonly T[]): v is T => of.includes(v as T);

/** Rebuilds a message piece by piece. Another phone could send anything, so nothing is used that has not been checked here. */
export function readPlace(text: unknown): Place | null {
  if (typeof text !== 'string' || text.length > LONGEST) return null;
  let v: Record<string, unknown>;
  try { v = JSON.parse(text) as Record<string, unknown>; } catch { return null; }
  if (!v || typeof v !== 'object' || !Array.isArray(v.map) || v.map.length !== 2) return null;
  const { name, art, slot, map, x, y, way, gait, mon } = v, [group, number] = map as unknown[];
  if (typeof name !== 'string' || !/^[A-Za-z0-9 .,!?'-]{1,7}$/.test(name)) return null;
  if (!one(art, ['game', 'black'] as const) || !one(slot, ['boy', 'girl'] as const) || !one(way, WAYS) || !one(gait, GAITS)) return null;
  if (!whole(group, 0, 255) || !whole(number, 0, 255) || !whole(x, -64, 1024) || !whole(y, -64, 1024) || !whole(mon, 0, POKEMON)) return null;
  return { name, art, slot, map: [group, number], x, y, way, gait, mon };
}

/** Milliseconds a square takes, as in the game. */
const PACE = { walk: 267, run: 133, bike: 100, swim: 133 } as const;
const JUMP = 5;
/** Messages never come perfectly evenly. Taking a little longer over each square keeps them walking until the next one. */
const LATE_MS = 120;

export class Friend {
  place: Place;
  private from: { x: number; y: number };
  private began = -Infinity;
  private takes = 1;
  private pace = 0;
  private heard = -Infinity;
  private steps = 0;

  constructor(place: Place) { this.place = place; this.from = { x: place.x, y: place.y }; }

  move(next: Place, now: number): void {
    const here = this.at(now), far = Math.abs(next.x - here.x) + Math.abs(next.y - here.y), same = next.map[0] === this.place.map[0] && next.map[1] === this.place.map[1];
    if (next.x !== this.place.x || next.y !== this.place.y || !same) {
      this.steps++;
      this.from = same && far <= JUMP ? { x: here.x, y: here.y } : { x: next.x, y: next.y };
      this.began = now;
      // Bikes speed up, and the other player may have set their game faster, so their own rhythm decides.
      const usual = PACE[next.gait], gap = Math.min(usual * 2, now - this.heard);
      this.pace = this.pace ? this.pace * 0.7 + gap * 0.3 : usual;
      this.heard = now;
      this.takes = Math.min(usual, this.pace) + LATE_MS;
    }
    this.place = next;
  }

  /** Where to draw them now. step is 0 standing, 1 and 2 for each foot. */
  at(now: number): { x: number; y: number; step: number } {
    const part = Math.min(1, (now - this.began) / this.takes), { x, y } = this.place;
    return { x: this.from.x + (x - this.from.x) * part, y: this.from.y + (y - this.from.y) * part, step: part < 1 && part > 0.2 && part < 0.8 ? 1 + (this.steps & 1) : 0 };
  }
}
