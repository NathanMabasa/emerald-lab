/** What the phone says about itself. Heat runs from 0, cool, to 3, where iOS begins to protect the phone. */
export interface Phone { heat: number; saving: boolean }
/** The most pictures a second, and the best quality step the drawing may use. */
export interface Effort { fps: number; step: number }

const EFFORTS: readonly Effort[] = [{ fps: 60, step: 0 }, { fps: 30, step: 1 }, { fps: 30, step: 2 }, { fps: 30, step: 3 }];
export const PAUSED_FPS = 10;
/** A page to read, or a place where nobody is moving, looks the same at this rate and lets the phone rest. */
export const CALM_FPS = 30;
const CALM_MS = 1500;
const SAVING: Effort = { fps: 30, step: 1 }, COOLING_MS = 45_000, EARLY_MS = 4;

/** What is going on in the game. `solid` is the 3D world, and `asks` means a fight is waiting for the player. */
export interface Scene { solid: boolean; fighting: boolean; asks: boolean; pressing: boolean; x: number; y: number }

/** Notices when nothing on the screen needs the full rate. Anything the player does brings it straight back. */
export class Calm {
  private stirred = -Infinity;
  private where = '';

  stir(now: number): void { this.stirred = now; }

  rests(scene: Scene, now: number): boolean {
    const where = `${scene.x} ${scene.y}`;
    if (scene.pressing || where !== this.where || (scene.fighting && !scene.asks)) this.stirred = now;
    this.where = where;
    return !scene.solid || now - this.stirred > CALM_MS;
  }
}

/** Decides how hard the phone may work. It eases off at once when the phone warms up and comes back one step at a time, so a phone on the edge does not keep changing its picture. */
export class Comfort {
  private heat = 0;
  private coolSince: number | null = null;
  private last = -Infinity;

  effort(phone: Phone | undefined, paused: boolean, now: number): Effort {
    const told = Math.trunc(phone?.heat ?? 0), heat = Math.max(0, Math.min(EFFORTS.length - 1, Number.isFinite(told) ? told : 0));
    if (heat >= this.heat) { this.heat = heat; this.coolSince = null; }
    else if (this.coolSince === null) this.coolSince = now;
    else if (now - this.coolSince >= COOLING_MS) { this.heat--; this.coolSince = now; }
    const warm = EFFORTS[this.heat] ?? SAVING, own = phone?.saving === true ? { fps: Math.min(warm.fps, SAVING.fps), step: Math.max(warm.step, SAVING.step) } : warm;
    return paused ? { ...own, fps: PAUSED_FPS } : own;
  }

  /** True when it is time for another picture. Screens never tick exactly on time, so one that comes a moment early still counts. */
  due(fps: number, now: number): boolean {
    const slot = this.last + 1000 / fps;
    if (now < slot - EARLY_MS) return false;
    this.last = now - slot > 1000 / fps ? now : Math.min(now, slot);
    return true;
  }
}
