/** What a finger can choose on the picture. Every page says where its choices are each time it is drawn, and which button brings the game's own cursor nearer. */
export type Press = 'A' | 'B' | 'Start' | 'Select' | 'Up' | 'Down' | 'Left' | 'Right';
export interface Spot { key: string; x: number; y: number; w: number; h: number; next: Press; careful?: boolean; or?: string | undefined; once?: boolean }

const SLACK = 26;
const hit = (spots: readonly Spot[], x: number, y: number) => [...spots].reverse().find((s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h);

export class Taps {
  private spots: Spot[] = [];
  private behind: Spot[] = [];
  /** One of the team being carried by a finger, in dots of the picture. */
  held: { key: string; x: number; y: number } | null = null;
  /** Where the page being drawn starts, in dots from the left of the picture. */
  from = 0;
  /** Where the cursor is, for pages where it can rest on something that cannot be tapped. */
  rest = '';
  /** Set while the game would miss a press, because its cursor has only just arrived. */
  settling = false;

  clear(): void { this.spots = []; this.behind = []; this.rest = ''; this.settling = false; }

  drop(key: string): void { this.spots = this.spots.filter((s) => s.key !== key); }

  /** Whatever opens in front takes the taps of the page behind it. */
  front(): void { this.behind = this.spots.filter((s) => s.key !== 'words'); this.spots = []; }

  /** True while a list is open in front of a page. */
  get covered(): boolean { return this.behind.length > 0; }

  /** What a finger touched on the page behind an open list. */
  under(x: number, y: number): Spot | undefined { return hit(this.behind, x, y); }

  /** `careful` choices cannot be undone, so the first tap only points at one and a second tap takes it. `or` is what was meant if the cursor cannot get there. */
  add(key: string, x: number, y: number, w: number, h: number, next: Press, careful = false, or?: string): void { this.spots.push({ key, x: x + this.from, y, w, h, next, careful, or }); }

  /** A button that is one press of the game's own, such as adding one to a number. */
  key(key: string, x: number, y: number, w: number, h: number, next: Press): void { this.spots.push({ key, x: x + this.from, y, w, h, next, once: true }); }

  /** One line of a list, where the game's cursor moves up and down. */
  line(key: string, n: number, cursor: number, x: number, y: number, w: number, h: number, careful = false): void { this.add(key, x, y, w, h, n === cursor ? 'A' : n < cursor ? 'Up' : 'Down', careful); }

  /** One of a row of tabs. The open one has nothing to do. */
  tab(key: string, n: number, open: number, x: number, y: number, w: number, h: number): void { if (n !== open) this.add(key, x, y, w, h, n < open ? 'Left' : 'Right'); }

  get any(): boolean { return this.spots.length > 0; }

  /** Whether the player is picking from a list, not just reading. */
  get choosing(): boolean { return this.spots.some((s) => s.key !== 'words'); }

  /** Changes whenever the game's cursor or its page does. */
  get mark(): string { return this.rest + this.spots.map((s) => s.key + s.next).join(); }

  at(x: number, y: number): Spot | undefined { return hit(this.spots, x, y); }

  /** The same, forgiving a finger that lands just beside what it was meant for. */
  near(x: number, y: number): Spot | undefined {
    const exact = this.at(x, y);
    if (exact) return exact;
    const far = (s: Spot) => Math.hypot(Math.max(s.x - x, 0, x - s.x - s.w), Math.max(s.y - y, 0, y - s.y - s.h));
    return this.spots.filter((s) => far(s) <= SLACK).sort((a, b) => far(a) - far(b))[0];
  }

  /** The first choice on every line of the list in front, from the top. */
  get lines(): string[] { return this.spots.filter((s) => s.key.endsWith(' 0') && s.key.split(' ').length === 5).sort((a, b) => a.y - b.y).map((s) => s.key); }

  find(key: string): Spot | undefined { return this.spots.find((s) => s.key === key); }
}

export const taps = new Taps();
