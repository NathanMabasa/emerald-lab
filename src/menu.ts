/** The START menu as a page for thumbs, built from the menu of Pokemon Black: its paper, its buttons and its pictures, the team at a glance, and where and when the player is. The game's own menu keeps running underneath and still does every job. */
import type { Black, Sign } from './black';
import type { Member } from './party';

export interface Rest { rows: number[]; cursor: number; place: string; clock: string; weather: string; team: Member[]; girl: boolean }

const ITEMS: Record<number, [string, Sign]> = {
  0: ['POKéDEX', 'dex'], 1: ['POKéMON', 'ball'], 2: ['BAG', 'bag'], 12: ['BAG', 'bag'], 3: ['POKéNAV', 'gadget'], 4: ['TRAINER', 'card'], 9: ['TRAINER', 'card'], 5: ['SAVE', 'save'], 10: ['REST', 'save'],
  8: ['RETIRE', 'back'], 11: ['RETIRE', 'back'], 6: ['OPTIONS', 'options'], 7: ['CLOSE', 'back'], 13: ['QUIT', 'close'],
};
const WEATHER: Record<string, Sign> = { sun: 'sun', rain: 'rain', sand: 'sand', ash: 'fog', snow: 'snow', fog: 'fog', cloud: 'fog' };
/** These two leave, so they stand apart from the pages. */
const LEAVING = new Set([7, 13]);

export class PauseMenu {
  private readonly bar = document.createElement('header');
  private readonly team = document.createElement('ol');
  private readonly grid = document.createElement('div');
  private readonly corners = document.createElement('footer');
  private shown = '';
  private told = '';
  private readonly buttons = new Map<number, HTMLButtonElement>();

  constructor(private readonly root: HTMLElement, private readonly black: Black, private readonly choose: (row: number) => void) {
    this.grid.className = 'grid';
    root.append(this.bar, this.team, this.grid, this.corners);
    // Anywhere empty closes it, as it would in any phone app.
    root.addEventListener('click', (e) => { if (!(e.target as Element).closest('button')) choose(-1); });
  }

  show(rest: Rest | null): void {
    this.root.hidden = !rest;
    if (!rest) { this.shown = ''; return; }
    const { rows, cursor, place, clock, weather, team, girl } = rest, key = JSON.stringify([rows, team, girl]), told = `${place}|${clock}|${weather}`;
    if (key !== this.shown) { this.shown = key; this.told = ''; this.fill(rows, team, girl); }
    if (told !== this.told) {
      this.told = told;
      this.bar.replaceChildren(...[place, clock].map((text) => Object.assign(document.createElement('b'), { textContent: text })), ...(WEATHER[weather] ? [this.black.sign(WEATHER[weather])] : []));
    }
    for (const [n, b] of this.buttons) b.toggleAttribute('data-here', n === cursor);
  }

  private fill(rows: number[], team: Member[], girl: boolean): void {
    this.buttons.clear();
    this.grid.replaceChildren();
    this.corners.replaceChildren();
    this.root.style.setProperty('--button', `url(${this.black.sign('button').toDataURL()})`);
    this.root.style.setProperty('--paper', `url(${this.black.sign('paper').toDataURL()})`);
    rows.forEach((item, n) => {
      const about = ITEMS[item];
      if (!about) return;
      const [words, sign] = about, b = Object.assign(document.createElement('button'), { type: 'button', tabIndex: -1 }), name = Object.assign(document.createElement('b'), { textContent: words });
      b.append(this.black.sign(sign === 'bag' && girl ? 'purse' : sign), name);
      b.addEventListener('click', () => this.choose(n));
      this.buttons.set(n, b);
      (LEAVING.has(item) ? this.corners : this.grid).append(b);
    });
    this.team.hidden = !team.length;
    this.team.replaceChildren(...team.map((m) => {
      const row = document.createElement('li'), picture = document.createElement('canvas'), name = document.createElement('b'), level = document.createElement('small'), bar = document.createElement('i'), figure = m.egg ? null : this.black.swimmer(m.dex, m.shiny, 'down', 0);
      if (figure) {
        const image = new ImageData(figure.wide, figure.tall);
        picture.width = figure.wide; picture.height = figure.tall;
        new Uint32Array(image.data.buffer).set(figure.px);
        picture.getContext('2d')?.putImageData(image, 0, 0);
      } else picture.width = picture.height = 32;
      name.textContent = m.egg ? 'EGG' : m.name;
      level.textContent = m.egg ? '' : `Lv ${m.level}`;
      const part = m.max ? m.hp / m.max : 0;
      bar.style.setProperty('--part', String(part));
      bar.className = part > 0.5 ? 'good' : part > 0.2 ? 'low' : 'bad';
      row.append(picture, name, level, bar);
      return row;
    }));
  }
}
