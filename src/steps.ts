/** Kicks up a little of the ground behind the hero: grass from a lawn, dust from a path, sand from a beach. */
import { BufferAttribute, BufferGeometry, type Color, Points, PointsMaterial } from 'three';

const MOST = 40, LIFE = 0.55, FALL = 5.5, AWAY = -99;

export class Steps {
  readonly points: Points<BufferGeometry, PointsMaterial>;
  private readonly at = new BufferAttribute(new Float32Array(MOST * 3).fill(AWAY), 3);
  private readonly tone = new BufferAttribute(new Float32Array(MOST * 3), 3);
  private readonly speed = new Float32Array(MOST * 3);
  private readonly left = new Float32Array(MOST);
  private next = 0;

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', this.at);
    g.setAttribute('color', this.tone);
    this.points = new Points(g, new PointsMaterial({ size: 0.13, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }));
    this.points.frustumCulled = false;
  }

  kick(x: number, y: number, z: number, tone: Color, count: number): void {
    for (let i = 0; i < count; i++) {
      const n = this.next = (this.next + 1) % MOST, turn = Math.random() * Math.PI * 2, pace = 0.4 + Math.random() * 0.8, light = 0.85 + Math.random() * 0.5;
      this.at.setXYZ(n, x + (Math.random() - 0.5) * 0.4, y + 0.06, z + 0.06);
      this.tone.setXYZ(n, tone.r * light, tone.g * light, tone.b * light);
      this.speed.set([Math.cos(turn) * pace, 0.9 + Math.random() * 1.1, Math.sin(turn) * pace * 0.6], n * 3);
      this.left[n] = LIFE;
    }
    this.tone.needsUpdate = true;
  }

  update(dt: number): void {
    for (let n = 0; n < MOST; n++) {
      const left = this.left[n] ?? 0;
      if (left <= 0) continue;
      this.left[n] = left - dt;
      if (left <= dt) { this.at.setXYZ(n, 0, AWAY, 0); continue; }
      const i = n * 3, rise = (this.speed[i + 1] ?? 0) - FALL * dt;
      this.speed[i + 1] = rise;
      this.at.setXYZ(n, this.at.getX(n) + (this.speed[i] ?? 0) * dt, this.at.getY(n) + rise * dt, this.at.getZ(n) + (this.speed[i + 2] ?? 0) * dt);
    }
    this.at.needsUpdate = true;
  }

  clear(): void { this.left.fill(0); this.at.array.fill(AWAY); this.at.needsUpdate = true; }
}
