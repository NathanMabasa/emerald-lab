/** Builds a solid model of one room: a floor, walls that stand up, and furniture with a front, a top and sides, all from the game's own artwork. */
import { DoubleSide, Group, Mesh, Vector3 } from 'three';
import { Shell, texture } from './land';
import { release, surface } from './paint3d';
import type { Interior } from './world';

const TALL = 1.12, SILL = 10, THICK = 0.22, DEEP = 0.62, EDGE = 0.5 / 16;

export class Hall {
  readonly group = new Group();
  readonly lamps: Vector3[] = [];
  readonly lit = 0;
  private readonly made: { dispose(): void }[] = [];

  constructor(readonly plan: Interior) {
    const { left, top, wide, tall, ground, upright, props, walls, pieces, sides, high } = plan;
    const floor = new Shell(), wall = new Shell(), thing = new Shell(), plain = new Shell(), u = (x: number) => (x - left) / wide, v = (z: number) => 1 - (z - top) / tall;
    floor.quad([[left, 0, top + tall], [left + wide, 0, top + tall], [left + wide, 0, top], [left, 0, top]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (const { x, top: from, end } of walls) {
      const h = (end - from) * TALL;
      wall.quad([[x, 0, end], [x + 1, 0, end], [x + 1, h, end], [x, h, end]], [[u(x), v(end)], [u(x + 1), v(end)], [u(x + 1), v(from)], [u(x), v(from)]]);
      plain.quad([[x, h, end], [x + 1, h, end], [x + 1, h, end - THICK], [x, h, end - THICK]], [], 0.5);
    }
    for (const { x, z, turn } of sides) {
      const h = high * TALL, out = x - turn * THICK, ends: [number, number, number][] = [[x, 0, z], [x, 0, z + 1], [x, h, z + 1], [x, h, z]], cap: [number, number, number][] = [[out, h, z], [out, h, z + 1], [x, h, z + 1], [x, h, z]], skirt = ends.map(([, y, d]): [number, number, number] => [x + turn * 0.02, Math.min(y, 0.2), d]);
      for (const [points, shade] of [[ends, 1.5], [cap, 0.5], [skirt, 0.7]] as const) plain.quad(turn > 0 ? [...points].reverse() : points, [], shade);
    }
    const paint = plan.tone;
    for (let i = 0; i < plain.colour.length; i += 3) { plain.colour[i] = (plain.colour[i] ?? 0) * paint.r; plain.colour[i + 1] = (plain.colour[i + 1] ?? 0) * paint.g; plain.colour[i + 2] = (plain.colour[i + 2] ?? 0) * paint.b; }
    for (const { x, top: from, start, end, openLeft, openRight, upstanding } of pieces) {
      const sill = upstanding ? end - from : SILL / 16, h = sill * TALL, front = end - 0.06, back = upstanding ? front - DEEP : start + 0.04, seam = end - sill;
      thing.quad([[x, 0, front], [x + 1, 0, front], [x + 1, h, front], [x, h, front]], [[u(x), v(end)], [u(x + 1), v(end)], [u(x + 1), v(seam)], [u(x), v(seam)]]);
      if (!upstanding) thing.quad([[x, h, front], [x + 1, h, front], [x + 1, h, back], [x, h, back]], [[u(x), v(seam)], [u(x + 1), v(seam)], [u(x + 1), v(from)], [u(x), v(from)]]);
      for (const [open, edge, at, turn] of [[openLeft, x + 0.02, u(x + EDGE * 3), -1], [openRight, x + 0.98, u(x + 1 - EDGE * 3), 1]] as const) {
        if (!open) continue;
        const points: [number, number, number][] = [[edge, 0, back], [edge, 0, front], [edge, h, front], [edge, h, back]], edges: [number, number][] = [[at, v(end)], [at, v(end)], [at, v(seam)], [at, v(seam)]];
        thing.quad(turn < 0 ? points : points.reverse(), turn < 0 ? edges : edges.reverse(), 0.62);
      }
    }
    const add = (shell: Shell, from: HTMLCanvasElement | null, casts: boolean) => {
      if (!shell.index.length) return;
      const map = from && texture(from, true), mesh = new Mesh(shell.geometry(), surface({ map, vertexColors: true, side: DoubleSide, ...(map ? { alphaTest: 0.5 } : {}), thins: casts }));
      mesh.castShadow = casts;
      mesh.receiveShadow = true;
      if (map) this.made.push(map);
      this.group.add(mesh);
    };
    add(floor, ground, false);
    add(wall, upright, false);
    add(plain, null, false);
    add(thing, props, true);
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
