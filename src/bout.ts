/** Battles on a touch screen: health in the corners, the words along the bottom, and buttons for whatever the game is asking. */
import { type Plate, plate } from './plates';
import { TYPE_NAMES } from './windows';

/** What the game is waiting for. 'pad' is anything rare enough that the ordinary buttons should come back for it. */
export type Ask = 'action' | 'moves' | 'safari' | 'target' | 'yesno' | 'tap' | 'pad';
/** One place in a party: ready to fight, fainted, or empty. */
export type Ball = 'ready' | 'out' | 'none';
export interface MoveCard { name: string; type: number; pp: number; most: number; note?: string }
export interface Turn { ask: Ask; cursor: number; moves: MoveCard[]; drawn: boolean; who: string; undo: boolean; balls: { ours: Ball[]; theirs: Ball[] } }
export interface Reply { button: 'A' | 'B'; cursor?: number; up?: boolean }

/** What the Safari Zone offers instead, in the order of the game's own cursor. */
export const SAFARI: readonly MoveCard[] = [['BALL', 10, 'Throw'], ['POKéBLOCK', 12, 'Offer'], ['GO NEAR', 11, 'Easier to catch'], ['RUN', 15, 'Leave']].map(([name, type, note]) => ({ name: String(name), type: Number(type), pp: 1, most: 1, note: String(note) }));
/** Who stands where when choosing a target, as the buttons are laid out: theirs above, ours below. */
export const PLACES = [3, 1, 0, 2] as const;

const ACTIONS = ['Fight', 'Bag', 'Pokémon', 'Run'] as const;
const corners = (c: number) => (w: number, t: number) => [[c, 0], [w - c, 0], [w, c], [w, t - c], [w - c, t], [c, t], [0, t - c], [0, c]] as [number, number][];
/** Brighter than the type colours in the menus, to stand with the rest of the battle screen. Same order as the names. */
const VIVID = ['#a89b62', '#e23c26', '#4f84f7', '#b53fd0', '#e59a22', '#c4922a', '#8fbf12', '#7a4fe0', '#5f98cf', '#3fa892', '#ff6512', '#1f86ff', '#2fb535', '#f7b500', '#ff3f86', '#1fc0d8', '#5a48ff', '#74465e'];
const FACES: Plate[] = [
  { colour: '#ee1a30', word: 'FIGHT!', at: 'left', emblem: 'clash', cut: (w, t) => [[7, 0], [w, 0], [w, t * 0.62], [w - t * 0.38, t], [7, t], [0, t - 7], [0, 7]] },
  { colour: '#f4860c', word: 'BAG', at: 'low', emblem: 'pack', cut: (w, t) => [[w, 0], [w, t], [3, t], [0, t - 3], [0, t * 0.66]] },
  { colour: '#36a21c', word: 'PKMN', at: 'low', emblem: 'ball', cut: (w, t) => [[w, 0], [w, t - 3], [w - 3, t], [3, t], [0, t - 3], [0, t * 0.36], [w * 0.5, t * 0.36]] },
  { colour: '#2c57dc', word: 'RUN', at: 'left', emblem: 'shoe', cut: corners(3) },
];

export class Bout {
  readonly theirs = document.createElement('canvas');
  readonly ours = document.createElement('canvas');
  readonly words = document.createElement('canvas');
  private readonly actions: HTMLButtonElement[];
  private readonly moves: HTMLButtonElement[];
  private readonly rows: { ours: HTMLElement; theirs: HTMLElement };
  private readonly undo: HTMLButtonElement;
  private readonly ask: HTMLButtonElement[];
  private readonly faces = new Map<HTMLElement, Plate>();
  private shown = '';

  constructor(private readonly root: HTMLElement, reply: (r: Reply) => void) {
    const group = (name: string, label: string) => { const d = document.createElement('div'); d.className = name; d.setAttribute('role', 'group'); d.setAttribute('aria-label', label); return d; };
    const button = (to: HTMLElement, name: string, words: string, r: Reply) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: name, tabIndex: -1 });
      const label = document.createElement('b');
      label.textContent = words;
      b.append(label);
      b.addEventListener('click', (e) => { e.stopPropagation(); reply(r); });
      to.append(b);
      return b;
    };
    const says = group('says', 'Battle message'), act = group('actions', 'Battle choices'), pick = group('moves', 'Moves'), ask = group('yesno', 'Yes or no');
    says.append(this.words);
    const plate = (name: string, words: string, c: HTMLCanvasElement) => { const d = group(name, words), p = document.createElement('div'); p.className = 'plate'; p.append(c); d.append(p); return d; }, row = (name: string) => { const d = document.createElement('div'); d.className = `balls ${name}`; d.setAttribute('aria-hidden', 'true'); d.append(...Array.from({ length: 6 }, () => document.createElement('i'))); return d; };
    const theirs = plate('theirs', 'Their health', this.theirs), ours = plate('ours', 'Your health', this.ours);
    this.rows = { ours: row('own'), theirs: row('foe') };
    theirs.append(this.rows.theirs);
    act.append(this.rows.ours);
    this.actions = ACTIONS.map((words, cursor) => { const b = button(act, `do-${cursor}`, '', { button: 'A', cursor }); b.setAttribute('aria-label', words); return b; });
    this.moves = [0, 1, 2, 3].map((cursor) => { const b = button(pick, 'move', '', { button: 'A', cursor }); b.append(document.createElement('small')); return b; });
    button(pick, 'back', '', { button: 'B' }).setAttribute('aria-label', 'Back');
    this.undo = button(act, 'undo', '', { button: 'B' });
    this.undo.setAttribute('aria-label', 'Back');
    this.ask = [button(ask, 'yes', 'YES', { button: 'A', up: true }), button(ask, 'no', 'NO', { button: 'B' })];
    const sizes = new ResizeObserver((all) => { for (const { target } of all) this.paint(target as HTMLElement); });
    for (const b of [act, pick, ask].flatMap((g) => [...g.querySelectorAll('button')])) {
      b.prepend(Object.assign(document.createElement('canvas'), { className: 'face' }));
      this.faces.set(b, FACES[this.actions.indexOf(b)] ?? { colour: b.className === 'yes' ? '#2f8a4e' : b.className === 'no' ? '#c21626' : '#2f3f6e', cut: corners(3), ...(b.className === 'back' || b === this.undo ? { emblem: 'back' as const } : this.moves.includes(b) ? { emblem: 'orb' as const } : {}) });
      sizes.observe(b);
    }
    root.append(theirs, ours, says, act, pick, ask);
    root.addEventListener('click', () => { if (root.dataset.ask === 'tap') reply({ button: 'A' }); });
  }

  private paint(b: HTMLElement): void {
    const face = this.faces.get(b), canvas = b.querySelector<HTMLCanvasElement>('.face');
    if (face && canvas) plate(canvas, b.offsetWidth, b.offsetHeight, face);
  }

  show(turn: Turn | null): void {
    this.root.hidden = !turn || turn.ask === 'pad';
    if (!turn || turn.ask === 'pad') return;
    const { ask, cursor, moves, drawn, balls, who, undo } = turn, now = JSON.stringify(turn);
    if (now === this.shown) return;
    this.shown = now;
    const cards = ask === 'moves' || ask === 'safari' || ask === 'target';
    this.root.dataset.ask = cards ? 'moves' : ask;
    this.root.toggleAttribute('data-fixed', ask === 'safari');
    this.root.toggleAttribute('data-bare', !drawn);
    for (const side of ['ours', 'theirs'] as const) {
      this.rows[side].hidden = !balls[side].length;
      [...this.rows[side].children].forEach((b, i) => b.setAttribute('class', balls[side][i] ?? 'none'));
    }
    if (who) this.rows.ours.dataset.who = who; else delete this.rows.ours.dataset.who;
    this.undo.hidden = !undo;
    this.ask.forEach((b, i) => b.toggleAttribute('data-here', ask === 'yesno' && i === cursor));
    this.actions.forEach((b, i) => b.toggleAttribute('data-here', ask === 'action' && i === cursor));
    this.moves.forEach((b, i) => {
      const m = moves[i]?.name ? moves[i] : undefined, [name, note] = [b.querySelector('b'), b.querySelector('small')], words = m ? m.note ?? `${TYPE_NAMES[m.type] ?? ''} ${m.pp}/${m.most}` : '';
      b.classList.toggle('none', !m);
      b.disabled = !m;
      b.toggleAttribute('data-here', cards && i === cursor);
      b.toggleAttribute('data-spent', m?.pp === 0);
      const colour = VIVID[m?.type ?? -1] ?? '#5a6883', face = this.faces.get(b);
      if (m && face && face.colour !== colour) { face.colour = colour; this.paint(b); }
      if (name && b.dataset.name !== (m?.name ?? '')) { b.dataset.name = m?.name ?? ''; name.textContent = m?.name ?? ''; }
      if (note && b.dataset.note !== words) { b.dataset.note = words; note.textContent = words; }
    });
  }
}
