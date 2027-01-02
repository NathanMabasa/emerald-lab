import { type Paper, Pen } from './pen';
import { taps } from './taps';
import { ACCENT, DARK_FAINT, DARK_INK, FAINT, INK, ON_LIGHT, PANEL, TALL, WIDE, edge, flood, slab } from './windows';
import { Ride } from './ride';

/** The first menu: where the player left off on a card of its own, and everything else beside it. The game's menu keeps running underneath and still opens each story. */
type G = CanvasRenderingContext2D;
/** What the game's menu is doing: how many of its rows exist, which one is lit, and whether it is listening. */
export interface Menu { kind: number; item: number; ready: boolean }
export type Choice = number | 'online' | 'settings' | 'resume' | 'back';
interface Row { choice: Choice; name: string; note: string }
interface Source { rom: Uint8Array; clock: string; /** The dots to the left of the page on a wide screen. */ left: number; paper: Paper; pixel: (x: number, y: number) => number; colours: Uint32Array }

const DOT = 4;
/** CONTINUE is a bar, taller when it has a save to tell of, and the rest stand in a row below it. */
const CARD = { x: 160, w: 640, h: 104, full: 208 }, LIST = { w: 204, h: 92, step: 218, gap: 16 };
/** The words the game writes about its own save, and the paper they are on. */
const SAID = { left: 16, top: 24, wide: 208, tall: 32 }, WHITE = 0xfa;

export class StartMenu {
  private readonly pen = new Pen();
  private readonly words = Object.assign(document.createElement('canvas'), { width: SAID.wide, height: SAID.tall });
  private readonly ride = new Ride();
  private readonly scene = document.createElement('canvas');
  private rows: Row[] = [];
  private saved = false;
  private at = 0;
  choice: Choice | null = null;
  open = false;

  /** resume is true when there is a place to go back to that the game's own save does not hold. */
  begin({ kind, item }: Menu, resume: boolean): void {
    this.saved = kind > 0;
    this.rows = [
      ...(kind || resume ? [{ choice: resume ? 'resume' as const : 0, name: 'CONTINUE', note: 'Back to where you left off' }] : []),
      { choice: kind ? 1 : 0, name: 'NEW GAME', note: 'A new story' }, { choice: 'online', name: 'ONLINE', note: 'Play together' }, { choice: 'settings', name: 'SETTINGS', note: 'Your saves' },
    ];
    const before = this.rows.findIndex((r) => r.choice === item);
    this.at = item && before > 0 ? before : 0;
    this.choice = null;
    this.open = true;
  }

  end(): void { this.open = false; this.choice = null; }

  press(button: string): void {
    if (!this.open || this.choice !== null) return;
    if (button === 'Up' || button === 'Left') this.at = Math.max(0, this.at - 1);
    if (button === 'Down' || button === 'Right') this.at = Math.min(this.rows.length - 1, this.at + 1);
    if (button === 'A' || button === 'Start') this.choice = this.rows[this.at]?.choice ?? null;
    if (button === 'B') this.choice = 'back';
  }

  /** A finger or click, in the dots this page is laid out on. */
  touch(x: number, y: number): void {
    const n = this.choice === null ? taps.at(x + taps.from, y)?.key : undefined;
    if (n === undefined) return;
    this.at = Number(n);
    this.press('A');
  }

  /** The scenery is small, like the game's own, and only its finished picture is made large. That costs a phone next to nothing. */
  private backdrop(g: G, { rom, clock, left }: Source, now: number): void {
    const { scene } = this, w = Math.ceil((WIDE + left * 2) / DOT), h = TALL / DOT, small = scene.getContext('2d');
    if (!small) return;
    if (scene.width !== w) { scene.width = w; scene.height = h; }
    this.ride.set(rom, clock);
    this.ride.draw(small, small, w, h, now);
    g.imageSmoothingEnabled = false;
    g.drawImage(scene, -left, 0, w * DOT, TALL);
  }

  draw(g: G, source: Source, now: number): void {
    const { paper, pixel, colours } = source;
    const { pen, rows } = this, card = rows[0]?.name === 'CONTINUE', list = card ? rows.slice(1) : rows, high = this.saved ? CARD.full : CARD.h, top = Math.round((TALL - LIST.h - (card ? high + LIST.gap : 0)) / 2), y = card ? top + high + LIST.gap : top;
    g.save();
    this.backdrop(g, source, now);
    if (card) {
      const here = this.at === 0;
      g.fillStyle = here ? INK : PANEL;
      slab(g, CARD.x, top, CARD.w, high);
      g.fillStyle = here ? '#ffc43d' : '#3fb57a';
      edge(g, CARD.x, top, 10, high);
      pen.say(g, paper, 'CONTINUE', CARD.x + 48, top + 10, 2, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
      if (this.saved) this.story(g, pixel, colours, here, top); else pen.say(g, paper, rows[0]?.note ?? '', CARD.x + 42, top + 52, 2, here ? DARK_FAINT : FAINT, here ? ON_LIGHT : undefined);
      taps.add('0', CARD.x, top, CARD.w, high, 'A');
    }
    list.forEach((row, k) => {
      const n = card ? k + 1 : k, here = n === this.at, x = CARD.x + k * LIST.step, under = here ? ON_LIGHT : undefined;
      g.fillStyle = here ? INK : PANEL;
      slab(g, x, y, LIST.w, LIST.h);
      g.fillStyle = here ? ACCENT : '#3fb57a';
      edge(g, x, y, 8, LIST.h);
      pen.say(g, paper, row.name, x + 38, y + 10, 2, here ? DARK_INK : INK, under);
      pen.say(g, paper, row.note, x + 32, y + 46, 2, here ? DARK_FAINT : FAINT, under);
      taps.add(String(n), x, y, LIST.w, LIST.h, 'A');
    });
    // The game fades its colours itself. White says how far along the fade is.
    const lit = ((colours[WHITE] ?? 0xffffffff) & 255) / 255;
    if (lit < 0.97) flood(g, `rgba(0, 0, 0, ${1 - lit})`);
    g.restore();
  }

  /** The name, time, badges and Pokedex the game shows for its save, lifted off its own paper. */
  private story(g: G, pixel: Source['pixel'], colours: Uint32Array, here: boolean, top: number): void {
    const image = new ImageData(SAID.wide, SAID.tall), px = new Uint32Array(image.data.buffer);
    for (let i = 0; i < px.length; i++) {
      const c = pixel(SAID.left + (i % SAID.wide), SAID.top + Math.floor(i / SAID.wide));
      if (c >> 4 === WHITE >> 4 && c !== WHITE) px[i] = here ? colours[c] ?? 0 : ((colours[c] ?? 0) & 255) > 150 ? 0xff3a2c20 : 0xfffaf6f2;
    }
    this.words.getContext('2d')?.putImageData(image, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.words, CARD.x + 30, top + 62, SAID.wide * 2.5, SAID.tall * 4);
  }
}
