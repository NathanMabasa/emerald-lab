/** The bright moments: the light a Pokemon evolves in, and the sparks when it is done, when one is caught and when a badge is won. */
import { buzz } from './buzz.ts';
import { SCALE, TALL, WIDE, flood, room } from './windows.ts';

type G = CanvasRenderingContext2D;
export type Prize = 'evolved' | 'caught' | 'badge';
/** The game's own count of how far an evolution is: the dark falls, the light grows, the new shape is there, the scene returns. */
export const EVOLUTION = { dark: 5, sparkles: 6, growing: 7, done: 10, back: 12 } as const;
const LASTS = 1900, SPARKS = 54, GOLDEN = 2.39996, RAYS = 16;
const INKS: Record<Prize, readonly string[]> = { evolved: ['#ffffff', '#bfe6ff', '#ffe9a0'], caught: ['#ffffff', '#ffe07a', '#ff9d6b'], badge: ['#ffffff', '#ffd24a', '#ffb02e'] };
const CENTRES: Record<Prize, readonly [number, number]> = { evolved: [0.5, 0.42], caught: [0.73, 0.4], badge: [0.5, 0.46] };
const ease = (t: number): number => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;

/** How bright the light is at each step, from 0 to 1. */
export const brightness = (step: number, held: number): number => (step < EVOLUTION.dark || step >= EVOLUTION.back ? 0 : step === EVOLUTION.dark ? 0.12 * ease(held / 700) : step === EVOLUTION.sparkles ? 0.12 + 0.33 * ease(held / 2600) : step < EVOLUTION.done - 1 ? Math.min(1, 0.45 + 0.1 * (step - EVOLUTION.growing) + held / 16_000) : 1);

export class Glory {
  private prize: Prize | null = null;
  private since = -Infinity;
  private step = 0;
  private stepped = 0;
  private pulsed = 0;

  begin(prize: Prize, now: number): void { this.prize = prize; this.since = now; buzz('success'); }

  /** Follows an evolution along. Returns true while its light should fill the scene behind the Pokemon. */
  follow(step: number, now: number): boolean {
    if (step !== this.step) {
      if (this.step >= EVOLUTION.growing && this.step < EVOLUTION.done && step >= EVOLUTION.done && step <= EVOLUTION.back) this.begin('evolved', now);
      this.step = step;
      this.stepped = now;
    }
    const light = brightness(step, now - this.stepped);
    if (step >= EVOLUTION.growing && step < EVOLUTION.done && now - this.pulsed > 900 - light * 600) { this.pulsed = now; buzz('light'); }
    return light > 0;
  }

  /** The light itself: it turns slowly and grows until the new shape is there. */
  shine(g: G, now: number): void {
    const light = brightness(this.step, now - this.stepped), x = WIDE * CENTRES.evolved[0], y = TALL * CENTRES.evolved[1], far = WIDE + room.left + room.right;
    g.save();
    flood(g, '#060a1c');
    const glow = g.createRadialGradient(x, y, 10, x, y, far * 0.62);
    glow.addColorStop(0, `rgba(236, 248, 255, ${light})`);
    glow.addColorStop(0.16 + light * 0.1, `rgba(140, 205, 255, ${light * 0.85})`);
    glow.addColorStop(0.55, `rgba(52, 96, 214, ${light * 0.6})`);
    glow.addColorStop(1, 'rgba(18, 24, 80, 0)');
    flood(g, glow);
    g.translate(x, y);
    for (let i = 0; i < RAYS; i++) {
      const own = (i * 0.618) % 1, turn = (i / RAYS) * Math.PI * 2 + now / (i % 2 ? 5200 : -7600), half = 0.035 + own * 0.06;
      g.fillStyle = `rgba(214, 240, 255, ${light * (0.1 + own * 0.16)})`;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(turn - half) * far, Math.sin(turn - half) * far);
      g.lineTo(Math.cos(turn + half) * far, Math.sin(turn + half) * far);
      g.fill();
    }
    g.restore();
  }

  draw(g: G, now: number): void {
    const t = (now - this.since) / LASTS, { prize } = this;
    if (!prize) return;
    if (t >= 1) { this.prize = null; return; }
    const [cx, cy] = CENTRES[prize], x = WIDE * cx, y = TALL * cy, inks = INKS[prize], ring = ease(t * 1.7);
    g.save();
    if (t < 0.22 && prize !== 'badge') { g.globalAlpha = (1 - t / 0.22) * (prize === 'evolved' ? 0.9 : 0.35); flood(g, '#fff'); }
    g.globalAlpha = (1 - ring) * 0.8;
    g.strokeStyle = inks[1] ?? '#fff';
    g.lineWidth = 3 + (1 - ring) * 16;
    g.beginPath(); g.ellipse(x, y, 30 + ring * 330, 30 + ring * 330, 0, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < SPARKS; i++) {
      const own = (i * 0.7549) % 1, angle = i * GOLDEN, away = (70 + own * 330) * ease(t * 1.25), fall = t * t * 190, left = Math.max(0, 1 - t / (0.55 + own * 0.45)), side = Math.round((2 + own * 3) * left + 0.5) * SCALE / 2;
      if (!left) continue;
      g.globalAlpha = Math.min(1, left * 1.6) * (0.7 + 0.3 * Math.sin(now / 60 + i));
      g.fillStyle = inks[i % inks.length] ?? '#fff';
      const px = Math.round(x + Math.cos(angle) * away), py = Math.round(y + Math.sin(angle) * away * 0.8 + fall);
      g.fillRect(px - side * 1.5, py - side / 2, side * 3, side);
      g.fillRect(px - side / 2, py - side * 1.5, side, side * 3);
    }
    g.restore();
  }
}
