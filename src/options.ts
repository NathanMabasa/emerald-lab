import type { Black } from './black';
import { type Paper, Pen } from './pen';
import { taps } from './taps';
import { ACCENT, DARK_INK, INK, ON_LIGHT, PANEL, TALL, WIDE, edge, flood, room, slab } from './windows';

/** The game's own options. It still keeps every choice; this shows them on paper with a button for each. */
const TASK = 0x5e00 + 8, LEAVE = 6;
// Button layout and window borders are left out: this version has its own of both.
const ROWS: [name: string, about: string, choices: string[]][] = [
  ['TEXT SPEED', 'How fast people talk', ['SLOW', 'MID', 'FAST']],
  ['BATTLE SCENE', 'Show attacks moving', ['ON', 'OFF']],
  ['BATTLE STYLE', 'Swap after a knockout', ['SHIFT', 'SET']],
  ['SOUND', 'Stereo suits headphones', ['MONO', 'STEREO']],
];
const LEFT = 70, TOP = 104, STEP = 112, ROW = 96, CHOICE = 136, GAP = 10;

export class Options {
  private readonly pen = new Pen();
  private paper: CanvasPattern | null = null;
  private icon: HTMLCanvasElement | null = null;

  draw(g: CanvasRenderingContext2D, m: Paper, black: Black, fade: number): void {
    const { pen } = this, at = (m.iwram + TASK) >> 1, row = m.u16[at] ?? 0, right = WIDE - 30 + room.list;
    this.paper ??= g.createPattern(black.sign('paper'), 'repeat');
    this.icon ??= black.sign('options');
    flood(g, '#fff');
    if (this.paper) { this.paper.setTransform(new DOMMatrix([3, 0, 0, 3, 0, 0])); g.fillStyle = this.paper; g.fillRect(-room.left, 0, WIDE + room.left + room.right, TALL); }
    const wash = g.createLinearGradient(0, 0, 0, TALL);
    wash.addColorStop(0, '#5fe0a0d0'); wash.addColorStop(1, '#1aa274e0');
    flood(g, wash);
    g.fillStyle = '#1c1f26'; g.fillRect(-room.left, 0, WIDE + room.left + room.right, 76);
    g.fillStyle = '#46d27c'; g.fillRect(-room.left, 76, WIDE + room.left + room.right, 6);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.icon, LEFT, 6, 96, 64);
    pen.say(g, m, 'OPTIONS', LEFT + 104, 14, 3, INK);
    ROWS.forEach(([name, about, choices], n) => {
      const y = TOP + n * STEP, value = m.u16[at + 1 + n] ?? 0, here = n === row;
      g.fillStyle = PANEL; slab(g, LEFT, y, right - LEFT, ROW);
      g.fillStyle = here ? '#ffd84a' : ACCENT; edge(g, LEFT, y, 8, ROW);
      pen.say(g, m, name, LEFT + 40, y + 12, 2, INK);
      pen.say(g, m, about, LEFT + 34, y + 50, 2, '#9fb0c6');
      choices.forEach((choice, i) => {
        const x = right - 24 - (choices.length - i) * (CHOICE + GAP), on = i === value;
        g.fillStyle = on ? INK : '#3a4869'; slab(g, x, y + 18, CHOICE, 60);
        pen.middle(g, m, choice, x + CHOICE / 2, y + 31, 2, on ? DARK_INK : INK, on ? ON_LIGHT : undefined);
        if (!on || !here) taps.add(`option ${n} ${i}`, x, y + 8, CHOICE, 80, here ? i < value ? 'Left' : 'Right' : n < row ? 'Up' : 'Down');
      });
    });
    const y = TOP + ROWS.length * STEP, here = row === LEAVE;
    g.fillStyle = here ? INK : PANEL; slab(g, right - 220, y, 220, 60);
    g.fillStyle = here ? '#ffd84a' : ACCENT; edge(g, right - 220, y, 8, 60);
    pen.middle(g, m, 'DONE', right - 106, y + 13, 2, here ? DARK_INK : INK, here ? ON_LIGHT : undefined);
    taps.line('done', LEAVE, row, right - 220, y, 220, 60);
    pen.dim(g, fade);
  }
}
