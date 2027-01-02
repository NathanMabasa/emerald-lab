import { type Hour, type Setting, hourly, setting } from './scenery';

/** The scenery of Emerald's ending, rushing by. It runs behind the first menu and the loading screen, so one leads straight into the other. */
const EDGE = 64, SOIL = 80, FRAME_MS = 1000 / 60, SCROLL = 34, RAYS = 5;
const GLOW: Record<Hour, string> = { sea: '255, 226, 170', forest: '255, 248, 214', sunset: '255, 150, 84', city: '120, 150, 255' };
const LEAVES = 26, LEAF: Record<Hour, string[]> = { sea: ['#ffffff', '#d9f3ff'], forest: ['#e8f27a', '#8fd14f', '#f6fbd0'], sunset: ['#ffd27a', '#ff9d5c'], city: ['#fff3b0', '#bfe0ff'] };
type G = CanvasRenderingContext2D;
/** The time in South Africa, which everyone who plays shares, so the same hour shows on every phone. */
export const SHARED_ZONE = 2;
export const sharedTime = (): string => new Date(Date.now() + SHARED_ZONE * 3_600_000).toISOString().slice(11, 16);

export class Ride {
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private place: Setting | null = null;
  private hour: Hour | null = null;

  /** Picks the scenery for the time of day, from `clock` as HH:MM. */
  set(rom: Uint8Array, clock: string): void {
    const hour = hourly(Number(clock.slice(0, 2)));
    if (hour === this.hour) return;
    this.hour = hour;
    this.place = setting(rom, hour);
  }

  /** `near` holds what passes in front. It may be the same picture as `back`. */
  draw(back: G, near: G, w: number, h: number, now: number): void {
    const { place, hour } = this;
    if (!place || !hour) return;
    const ticks = this.still.matches ? 0 : (now * 1.6) / FRAME_MS, ground = Math.round(h * 0.76), top = ground - EDGE - SCROLL;
    const across = (g: G, image: HTMLCanvasElement, speed: number, y: number, tall: number) => { for (let x = Math.floor((ticks * speed) % 256) - 256; x < w; x += 256) g.drawImage(image, 0, 0, 256, tall, x, y, 256, tall); };
    for (let x = 0; x < w; x += 256) back.drawImage(place.back.image, 0, 0, 256, 1, x, 0, 256, Math.max(0, top));
    across(back, place.back.image, place.back.speed, top, SCROLL + SOIL);
    for (const d of place.drifts) for (const start of d.every) for (let x = Math.floor((start + ticks * d.speed) % 256) - 256; x < w; x += 256) back.drawImage(d.image, x, top + d.y);
    this.shine(back, hour, w, h, top, ticks);
    across(back, place.middle.image, place.middle.speed, top, SCROLL + SOIL);

    if (near !== back) near.clearRect(0, 0, w, h);
    across(near, place.grass.image, place.grass.speed, top, SCROLL + SOIL);
    for (let x = 0; x < w; x += 256) near.drawImage(place.grass.image, 0, SCROLL + SOIL - 1, 256, 1, x, ground + SOIL - EDGE, 256, Math.max(0, h - ground));
    const shade = near.createLinearGradient(0, ground, 0, h);
    shade.addColorStop(0, 'rgba(8, 20, 30, 0)');
    shade.addColorStop(1, 'rgba(8, 20, 30, 0.6)');
    near.fillStyle = shade;
    near.fillRect(0, ground, w, h - ground);
    this.blow(near, hour, w, h, ticks);
  }

  /** Slow beams of light from beyond the hills. */
  private shine(g: G, hour: Hour, w: number, h: number, top: number, ticks: number): void {
    const x = w * 0.72, y = top + 12, sun = g.createRadialGradient(x, y, 4, x, y, w * 0.55), tone = GLOW[hour];
    sun.addColorStop(0, `rgba(${tone}, 0.8)`);
    sun.addColorStop(1, `rgba(${tone}, 0)`);
    g.fillStyle = sun;
    g.fillRect(0, 0, w, h);
    for (let n = 0; n < RAYS; n++) {
      const turn = Math.PI * (1.08 + n * 0.21) + Math.sin(ticks / 900 + n * 2) * 0.09, spread = 0.045 + 0.02 * Math.sin(ticks / 500 + n), far = w, beam = g.createRadialGradient(x, y, 8, x, y, w * 0.6);
      beam.addColorStop(0, `rgba(${tone}, 0.34)`);
      beam.addColorStop(1, `rgba(${tone}, 0)`);
      g.fillStyle = beam;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(turn - spread) * far, y + Math.sin(turn - spread) * far);
      g.lineTo(x + Math.cos(turn + spread) * far, y + Math.sin(turn + spread) * far);
      g.fill();
    }
  }

  private blow(g: G, hour: Hour, w: number, h: number, ticks: number): void {
    const tones = LEAF[hour];
    for (let n = 0; n < LEAVES; n++) {
      const own = (n * 0.618) % 1, pace = 1.4 + own * 2.4, x = ((n * 97 + ticks * pace) % (w + 20)) - 10, y = (own * h * 0.9 + Math.sin(ticks / (34 + n) + n) * 9 + ticks * 0.12 * (0.5 + own)) % h, flat = Math.sin(ticks / 9 + n * 1.7) > 0;
      g.fillStyle = tones[n % tones.length] ?? '#fff';
      g.globalAlpha = 0.55 + own * 0.45;
      g.fillRect(Math.round(x), Math.round(y), flat ? 3 : 1, flat ? 1 : 2);
    }
    g.globalAlpha = 1;
  }
}
