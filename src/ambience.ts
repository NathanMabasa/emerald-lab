/** Small touches of life outdoors: leaves on the wind by day, fireflies after dark, and dust behind a running hero. */
const LEAVES = ['#7fb24a', '#a9c65a', '#d0a24a', '#5f9a48'];
const RUNNING = 90; // map pixels a second; walking is about 60
interface Puff { x: number; y: number; at: number; size: number }

export class Ambience {
  private readonly motes = Array.from({ length: 26 }, (_, i) => ({ x: Math.random(), y: Math.random(), phase: Math.random() * 6.3, pace: 0.6 + Math.random() * 0.8, colour: LEAVES[i % LEAVES.length] ?? '#7fb24a' }));
  private puffs: Puff[] = [];
  private last = { x: 0, y: 0, at: 0, puff: 0 };

  /** travelX and travelY say how far the map has scrolled, so everything stays attached to the ground. */
  draw(g: CanvasRenderingContext2D, now: number, travelX: number, travelY: number, night: number, calm: number): void {
    const dt = (now - this.last.at) / 1000, moved = Math.hypot(travelX - this.last.x, travelY - this.last.y);
    if (dt > 0 && dt < 0.3 && moved / dt > RUNNING && now - this.last.puff > 90) {
      this.puffs.push({ x: travelX + (Math.random() - 0.5) * 6, y: travelY, at: now, size: 1.6 + Math.random() * 1.4 });
      this.last.puff = now;
    }
    this.last = { ...this.last, x: travelX, y: travelY, at: now };
    this.puffs = this.puffs.filter((p) => now - p.at < 480);
    g.save();
    for (const p of this.puffs) {
      const t = (now - p.at) / 480, x = 480 + (p.x - travelX) * 4.4, y = 346 + (p.y - travelY) * 3.6 - t * 8;
      if (Math.hypot(x - 480, y - 346) < 14) continue;
      g.fillStyle = `rgba(236, 226, 196, ${0.5 * (1 - t)})`;
      g.beginPath();
      g.arc(x, y, p.size * 4 * (0.6 + t), 0, Math.PI * 2);
      g.fill();
    }
    const { width: w, height: h } = g.canvas, wrap = (v: number, size: number) => ((v % size) + size) % size, t = now / 1000;
    for (const m of this.motes) {
      const sway = Math.sin(t * m.pace + m.phase);
      if (night > 0.4) {
        const x = wrap(m.x * w + sway * 34 - travelX * 4.4, w), y = wrap(m.y * h + Math.cos(t * m.pace * 0.7 + m.phase) * 26 - travelY * 3.6, h), glow = Math.max(0, Math.sin(t * 1.7 * m.pace + m.phase * 2)) * night * calm;
        if (glow < 0.05) continue;
        g.fillStyle = `rgba(226, 255, 130, ${glow * 0.2})`;
        g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill();
        g.fillStyle = `rgba(244, 255, 190, ${glow})`;
        g.fillRect(x - 2, y - 2, 4, 4);
      } else if (m.x < 0.4) {
        const x = wrap(m.y * w * 2.5 + t * 46 * m.pace + sway * 20 - travelX * 4.4, w + 40) - 20, y = wrap(m.x * h * 2.5 + t * 26 * m.pace - travelY * 3.6, h + 40) - 20;
        g.save();
        g.translate(x, y);
        g.rotate(t * m.pace + m.phase);
        g.globalAlpha = 0.85 * calm;
        g.fillStyle = m.colour;
        g.fillRect(-5, -2.5, 10, 5 * Math.abs(sway) + 1);
        g.restore();
      }
    }
    g.restore();
  }
}
