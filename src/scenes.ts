import type { Black } from './black';
import { readParty } from './party';
import { type Paper, Pen } from './pen';
import { taps } from './taps';
import { ACCENT, type BackgroundPixel, DARK_INK, H, INK, ON_LIGHT, TALL, W, WIDE, Windows, edge, flood, room, slab, stage } from './windows';

/** The game's picture pages: its own artwork without the small screen around it. */
export interface SceneMemory extends Paper { io: number; oam: number }
type G = CanvasRenderingContext2D;

const TASKS = 0x5e00, TASK_SIZE = 0x28, CLOCK_CODE = 0x08134cc0, CLOCK_CODE_END = 0x08135200, SETTING_CLOCK = 0x08134ce9, VIEWING_CLOCK = 0x08134f41, HOURS = 12, MINUTES = 14;
const FACE = { x: 120, y: 80, r: 64 }, HATCHING = 0x375e0, EGG = { floor: 112, left: 8, top: 120, right: 232, bottom: 152, ink: 5, shadow: 6 }, WINDOW_BANK = 15, CLOCK_BANK = 14;
const SOFT = { wide: 24, tall: 16 };

export class Scenes {
  private readonly pen = new Pen();
  private readonly windows = new Windows();
  private readonly face = Object.assign(document.createElement('canvas'), { width: FACE.r * 2, height: FACE.r * 2 });
  private readonly soft = Object.assign(document.createElement('canvas'), { width: SOFT.wide, height: SOFT.tall });
  private readonly lit = Object.assign(document.createElement('canvas'), { width: W, height: EGG.floor });

  constructor(private readonly black: Black) {}

  /** Any page without one of its own. It fills the height, and its own colours carry on softly past its edges. */
  plain(g: G, picture: HTMLCanvasElement): void {
    const small = this.soft.getContext('2d');
    if (small) { small.imageSmoothingEnabled = true; small.drawImage(picture, 0, 0, SOFT.wide, SOFT.tall); }
    g.imageSmoothingEnabled = true;
    g.drawImage(this.soft, 0.5, 0.5, SOFT.wide - 1, SOFT.tall - 1, -room.left, 0, WIDE + room.left + room.right, TALL);
    flood(g, 'rgba(13, 18, 31, 0.45)');
    g.imageSmoothingEnabled = false;
    g.drawImage(picture, 0, 0, WIDE, TALL);
  }

  /** Returns whether the player is turning the hands, which takes the arrow buttons. */
  clock(g: G, m: SceneMemory, picture: HTMLCanvasElement, pixel: BackgroundPixel, fade: number, now: number): boolean {
    let step = 0, hours = 0, minutes = 0;
    for (let n = 0, at = m.iwram + TASKS; n < 16; n++, at += TASK_SIZE) {
      const code = m.u32[at >> 2] ?? 0;
      if (m.u8[at + 4] === 1 && code >= CLOCK_CODE && code < CLOCK_CODE_END) { step = code; hours = m.u16[(at + HOURS) >> 1] ?? 0; minutes = m.u16[(at + MINUTES) >> 1] ?? 0; }
    }
    const asking = Array.from({ length: W }, (_, x) => pixel(0, x, 144)).some((c) => c >> 4 === CLOCK_BANK), { x, y, r } = FACE, size = 560;
    // The question covers part of the clock, so the last whole one stays up behind it.
    if (!asking && fade > 0.97) this.face.getContext('2d')?.drawImage(picture, ((x - r) * picture.width) / W, ((y - r) * picture.height) / H, (r * 2 * picture.width) / W, (r * 2 * picture.height) / H, 0, 0, r * 2, r * 2);
    stage(g, '#2c6f8f', WIDE + 40, TALL, now);
    g.save();
    g.beginPath();
    g.arc(WIDE / 2, TALL / 2, size / 2 - 14, 0, Math.PI * 2);
    g.clip();
    g.imageSmoothingEnabled = false;
    g.drawImage(this.face, WIDE / 2 - size / 2, TALL / 2 - size / 2, size, size);
    g.restore();
    const time = `${hours % 12 || 12}:${String(minutes).padStart(2, '0')}`, setting = step === SETTING_CLOCK;
    if (!asking) {
      const side = WIDE / 2 + size / 2 + 20, middle = (side + WIDE + room.right) / 2;
      this.pen.middle(g, m, time, middle, 30, 4, INK);
      this.pen.middle(g, m, hours < 12 ? 'AM' : 'PM', middle, 96, 3, '#ffd489');
      if (setting || step === VIEWING_CLOCK) this.button(g, m, setting ? 'SET' : 'CLOSE', -room.left + 110, 30);
    }
    this.windows.draw(g, pixel, 0, CLOCK_BANK);
    this.pen.dim(g, fade);
    return setting;
  }

  egg(g: G, m: SceneMemory, picture: HTMLCanvasElement, pixel: BackgroundPixel, colours: Uint32Array, now: number): void {
    const back = colours[0] ?? 0, size = WIDE / W, star = this.hatched(m);
    flood(g, `rgb(${back & 255}, ${(back >> 8) & 255}, ${(back >> 16) & 255})`);
    g.imageSmoothingEnabled = false;
    if (!star) g.drawImage(picture, 0, 0, picture.width, (picture.height * EGG.floor) / H, 0, 30, WIDE, EGG.floor * size);
    else {
      const image = new ImageData(W, EGG.floor), px = new Uint32Array(image.data.buffer);
      for (let y = 0; y < EGG.floor; y++) for (let x = 0; x < W; x++) { const c = pixel(1, x, y); if (c) px[y * W + x] = colours[c] ?? 0; }
      this.lit.getContext('2d')?.putImageData(image, 0, 0);
      g.drawImage(this.lit, 0, 30, WIDE, EGG.floor * size);
      const figure = this.black.mon(star.dex, false, star.shiny);
      if (figure) this.pen.stand(g, `${star.dex}${star.shiny}`, figure, WIDE / 2, 30 + 94 * size, Math.min(4.5, 330 / (figure.bottom - figure.top)) * (1 + Math.sin(now / 560) * 0.01));
    }
    const text = this.spoken(pixel);
    this.windows.draw(g, (bg, x, y) => {
      if (y < EGG.floor) { const c = pixel(bg, x, y); return c >> 4 === WINDOW_BANK ? c : 0; }
      if (!text || x < EGG.left || x >= EGG.right || y < EGG.top || y >= EGG.bottom) return 0;
      const c = pixel(bg, x, y);
      return (WINDOW_BANK << 4) | (c === EGG.ink ? 2 : c === EGG.shadow ? 3 : 1);
    }, 0, WINDOW_BANK);
  }

  private spoken(pixel: BackgroundPixel): boolean {
    for (let y = EGG.top; y < EGG.bottom; y++) for (let x = EGG.left; x < EGG.right; x++) if (pixel(0, x, y) === EGG.ink) return true;
    return false;
  }

  /** Who has come out of the egg, once the game shows them with one large sprite. */
  private hatched(m: SceneMemory): { dex: number; shiny: boolean } | null {
    const at = m.oam >> 1, a = m.u16[at] ?? 0, b = m.u16[at + 1] ?? 0;
    if (!this.black.ready || (a & 0x300) === 0x200 || a >> 14 || b >> 14 !== 3) return null;
    return readParty(m.u8, m.wram, m.rom)[m.u16[(m.wram + HATCHING) >> 1] ?? 0] ?? null;
  }

  private button(g: G, m: SceneMemory, label: string, x: number, y: number): void {
    g.fillStyle = INK;
    slab(g, x, y, 200, 60);
    g.fillStyle = ACCENT;
    edge(g, x, y, 8, 60);
    this.pen.middle(g, m, label, x + 104, y + 6, 3, DARK_INK, ON_LIGHT);
    taps.add(label, x - 10, y - 10, 220, 80, 'A');
  }
}
