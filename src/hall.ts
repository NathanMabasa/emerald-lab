/** Builds a solid model of one room: a floor, walls that stand up, and furniture with a front, a top and sides, all from the game's own artwork. */
import { DoubleSide, Group, Mesh, Vector3 } from 'three';
import { Shell, texture } from './land';
import { PITCH, release, surface } from './paint3d';
import type { Interior } from './world';

const TALL = 1.12, SILL = 10, THICK = 0.22, LEAN = Math.sin(PITCH), RISE = Math.cos(PITCH), STACKED = 1.15, PILLOW = 0.5, INSET = 7, STRAIGHT = 0.9;

export class Hall {
  readonly group = new Group();
  readonly lamps: Vector3[] = [];
  readonly lit = 0;
  private readonly made: { dispose(): void }[] = [];

  constructor(readonly plan: Interior) {
    const { left, top, wide, tall, ground, upright, props, walls, pieces, sides, high } = plan;
    const floor = new Shell(), wall = new Shell(), thing = new Shell(), card = new Shell(), plain = new Shell(), u = (x: number) => (x - left) / wide, v = (z: number) => 1 - (z - top) / tall;
    floor.quad([[left, 0, top + tall], [left + wide, 0, top + tall], [left + wide, 0, top], [left, 0, top]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (const { x, top: from, end } of walls) {
      const h = plan.boxes.length ? high : (end - from) * TALL;
      wall.quad([[x, 0, end], [x + 1, 0, end], [x + 1, h, end], [x, h, end]], [[u(x), v(end)], [u(x + 1), v(end)], [u(x + 1), v(from)], [u(x), v(from)]]);
      plain.quad([[x, h, end], [x + 1, h, end], [x + 1, h, end - THICK], [x, h, end - THICK]], [], 0.5);
    }
    for (const { x, z, turn } of sides) {
      const h = high * TALL, out = x - turn * THICK, ends: [number, number, number][] = [[x, 0, z], [x, 0, z + 1], [x, h, z + 1], [x, h, z]], cap: [number, number, number][] = [[out, h, z], [out, h, z + 1], [x, h, z + 1], [x, h, z]], skirt = ends.map(([, y, d]): [number, number, number] => [x + turn * 0.02, Math.min(y, 0.2), d]);
      for (const [points, shade] of [[ends, 1.5], [cap, 0.5], [skirt, 0.7]] as const) plain.quad(turn > 0 ? [...points].reverse() : points, [], shade);
    }
    const paint = plan.tone;
    for (let i = 0; i < plain.colour.length; i += 3) { plain.colour[i] = (plain.colour[i] ?? 0) * paint.r; plain.colour[i + 1] = (plain.colour[i + 1] ?? 0) * paint.g; plain.colour[i + 2] = (plain.colour[i + 2] ?? 0) * paint.b; }
    const px = props.getContext('2d', { willReadFrequently: true });
    /** Where a thing's straight side really begins, counting in from the edge of its square, and the usual colour there. Null for round things, which have no side to show. */
    const sideOf = (x: number, way: 1 | -1, from: number, to: number): { at: number; tone: readonly [number, number, number] } | null => {
      const y = Math.round((from - top) * 16), tall = Math.max(1, Math.round((to - from) * 16)), start = Math.round((x - left) * 16);
      for (let k = 0; k < INSET; k++) {
        const d = px?.getImageData(way > 0 ? start + k : start - 1 - k, y, 1, tall).data ?? [], sum = [0, 0, 0];
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { n++; for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + ((d[i + c] ?? 0) / 255) ** 2.2; }
        if (n >= tall * STRAIGHT) return { at: x + (way * (k + 0.3)) / 16, tone: [(sum[0] ?? 0) / n, (sum[1] ?? 0) / n, (sum[2] ?? 0) / n] };
      }
      return null;
    };
    const flank = (points: [number, number, number][], tone: readonly [number, number, number]) => { plain.quad(points, []); plain.colour.splice(-12, 12, ...[0, 1, 2, 3].flatMap(() => tone.map((v) => v * 0.55))); };
    const show = (x: number, front: number, from: number, end: number) => {
      const h = (end - from) * RISE, back = front - (end - from) * LEAN;
      card.quad([[x, 0, front], [x + 1, 0, front], [x + 1, h, back], [x, h, back]], [[u(x), v(end)], [u(x + 1), v(end)], [u(x + 1), v(from)], [u(x), v(from)]]);
    };
    for (const { x, top: from, start, end, openLeft, openRight, upstanding, holds = [] } of pieces) {
      const front = end - 0.06;
      if (upstanding) { show(x, front, from, end); continue; }
      const far = from < start ? start - PILLOW : start + 0.04, sill = SILL / 16, h = sill * TALL, seam = end - sill, back = start + 0.04;
      thing.quad([[x, 0, front], [x + 1, 0, front], [x + 1, h, front], [x, h, front]], [[u(x), v(end)], [u(x + 1), v(end)], [u(x + 1), v(seam)], [u(x), v(seam)]]);
      thing.quad([[x, h, front], [x + 1, h, front], [x + 1, h, far], [x, h, far]], [[u(x), v(seam)], [u(x + 1), v(seam)], [u(x + 1), v(from)], [u(x), v(from)]]);
      for (const t of holds) {
        const z = far + (t.foot / (seam - from)) * (front - far), rise = h + t.artEnd * RISE, over = z - t.artEnd * LEAN, r = t.x + t.wide;
        card.quad([[t.x, h, z], [r, h, z], [r, rise, over], [t.x, rise, over]], [[u(left + t.artX), v(top + t.artEnd)], [u(left + t.artX + t.wide), v(top + t.artEnd)], [u(left + t.artX + t.wide), v(top)], [u(left + t.artX), v(top)]]);
      }
      for (const [open, edge, way] of [[openLeft, x, 1], [openRight, x + 1, -1]] as const) {
        const side = open ? sideOf(edge, way, from, end) : null;
        if (!side) continue;
        const points: [number, number, number][] = [[side.at, 0, back], [side.at, 0, front], [side.at, h, front], [side.at, h, back]];
        flank(way > 0 ? points : points.reverse(), side.tone);
      }
    }
    for (const { x, z } of plan.seats) {
      show(x, z + 0.94, z, z + 1);
    }
    for (const b of plan.boxes) {
      const h = (b.end - b.seam) * STACKED, over = b.end - (b.seam - b.top), l = b.left + 0.01, r = b.right - 0.01, tone = sideOf(b.left + 3 / 16, 1, b.seam, b.end)?.tone ?? [0.2, 0.2, 0.24];
      thing.quad([[l, 0, b.end], [r, 0, b.end], [r, h, b.end], [l, h, b.end]], [[u(b.left), v(b.end)], [u(b.right), v(b.end)], [u(b.right), v(b.seam)], [u(b.left), v(b.seam)]]);
      thing.quad([[l, h, b.end], [r, h, b.end], [r, h, over], [l, h, over]], [[u(b.left), v(b.seam)], [u(b.right), v(b.seam)], [u(b.right), v(b.top)], [u(b.left), v(b.top)]]);
      flank([[l, 0, over], [l, 0, b.end], [l, h, b.end], [l, h, over]], tone);
      flank([[r, 0, b.end], [r, 0, over], [r, h, over], [r, h, b.end]], tone);
    }
    const add = (shell: Shell, from: HTMLCanvasElement | null, casts: boolean, stood = false) => {
      if (!shell.index.length) return;
      const map = from && texture(from, true), mesh = new Mesh(shell.geometry(), surface({ map, vertexColors: true, side: DoubleSide, ...(map ? { alphaTest: 0.5 } : {}), thins: casts, card: stood }));
      mesh.castShadow = casts;
      mesh.receiveShadow = true;
      if (map) this.made.push(map);
      this.group.add(mesh);
    };
    add(floor, ground, false);
    add(wall, upright, false);
    add(plain, null, false);
    add(thing, props, true);
    add(card, props, true, true);
  }

  heightAt(_x: number, _z: number): number { return 0; }

  /** True when a tall piece of furniture nearer the camera stands over this spot. */
  hides(x: number, z: number): boolean {
    return this.plan.pieces.some((p) => x > p.x - 0.3 && x < p.x + 1.3 && p.end > z + 0.2 && p.end < z + 1 + (p.end - p.top) && p.upstanding);
  }

  dispose(): void {
    this.group.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); release(o.material); } });
    for (const m of this.made) m.dispose();
  }
}
