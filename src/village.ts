/** Builds Fortree's decks, bridges, ladders and huts up in the trees, from the game's own artwork. */
import { DoubleSide, Group, Mesh } from 'three';
import { Shell, texture } from './land';
import { PITCH, paint, surface } from './paint3d';
import { BRIDGE, DECK_EDGE, DECK_H, DECK_TOP, FORTREE_SET, HUT_DOOR_LEFT, HUT_ROWS, INDOORS, isTreetop, LADDER, LADDER_TOP, LIP, LIP_H, PALM_LEFT, POSTS, SHORT_TRUNK, standingHeight } from './treetops';
import type { Blueprint } from './world';

const RISE = Math.cos(PITCH), LEAN = Math.sin(PITCH), HIGH = DECK_H / 16, THICK = 3 / 16, UNDER = 0.55,
  /** How far in front of the deck a ladder's feet stand, and where its rails and rungs are in the artwork, in the game's pixels. */
  FEET = 1.25, RAILS = [1, 12] as const, RAIL = 3, RUNGS = [5, 13, 21], RUNG = 3, LADDER_ROWS = [3, 24] as const, DEEP = 2.2 / 16, CLEAR = 0.42, isPalm = (id: number) => id >= PALM_LEFT && id <= PALM_LEFT + 2;

export class Village {
  readonly group = new Group();
  readonly made: { dispose(): void }[] = [];
  /** How high the ground lies under each run of joined decks, by square. */
  private readonly base: Float32Array;
  private readonly ids: Uint16Array;

  constructor(private readonly plan: Blueprint, village: NonNullable<Blueprint['village']>, private readonly ground: (x: number, z: number) => number) {
    this.ids = village.ids;
    this.base = this.level();
    this.build(village);
  }

  private id(c: number, r: number): number { return c < 0 || r < 0 || c >= this.plan.wide || r >= this.plan.tall ? 0 : this.ids[r * this.plan.wide + c] ?? 0; }
  private isDeck(id: number): boolean { return BRIDGE.has(id) || (standingHeight(FORTREE_SET, id, 0, true) > 0); }

  /** Decks joined by bridges share one height, measured where their ladders touch the ground. */
  private level(): Float32Array {
    const { wide, tall, left, top } = this.plan, out = new Float32Array(wide * tall), seen = new Uint8Array(wide * tall);
    for (let start = 0; start < wide * tall; start++) {
      if (seen[start] || !this.isDeck(this.ids[start] ?? 0)) continue;
      const run = [start], feet: number[] = [];
      seen[start] = 1;
      for (const i of run) {
        const c = i % wide, r = Math.floor(i / wide);
        if (this.ids[i] === LADDER_TOP) feet.push(this.ground(left + c + 0.5, top + r + 2.1));
        for (const [x, y] of [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]] as const) { const j = y * wide + x; if (this.isDeck(this.id(x, y)) && !seen[j]) { seen[j] = 1; run.push(j); } }
      }
      const first = run[0] ?? 0, high = feet.length ? Math.max(...feet) : this.ground(left + (first % wide) + 0.5, top + Math.floor(first / wide) + 0.5);
      for (const i of run) out[i] = high;
    }
    return out;
  }

  /** How high a person's feet are here, or null when they are on the ground. */
  heightAt(x: number, z: number, aloft: boolean): number | null {
    const { left, top, wide } = this.plan, c = Math.floor(x - left), at = z - top - 1 / 16, r = Math.floor(at), id = this.id(c, r), up = standingHeight(FORTREE_SET, id, (at - r) * 16, aloft) / 16;
    if (LADDER.has(id)) {
      // Halfway up, a climber stands off the rungs, or their legs would go through them.
      const t = Math.max(0, 1 - (at - r + (id === LADDER_TOP ? 0 : 1)) / FEET), low = this.ground(x, z);
      return low + ((this.base[r * wide + c] ?? 0) + HIGH - low) * t + CLEAR * Math.sin(Math.PI * t);
    }
    if (!up) return null;
    const base = this.base[r * wide + c] ?? 0;
    // Near the foot of a ladder the ground may lie lower or higher than the deck's own.
    const low = this.ground(x, z), t = Math.min(1, up / HIGH);
    return low * (1 - t) + (base + HIGH) * t;
  }

  /** Two solid rails and thick rungs. The artwork colours their faces, and its dark outline their sides. */
  private ladder(to: Shell, c: number, r: number, high: number, u: (c: number) => number, v: (r: number) => number): void {
    const x = this.plan.left + c, z = this.plan.top + r, low = this.ground(x + 0.5, z + FEET) - 0.05, rise = high - low, long = Math.hypot(rise, FEET), up = FEET / long, out = rise / long, [first, last] = LADDER_ROWS;
    const at = (px: number, row: number, thick: number): [number, number, number] => { const t = (row - first) / (last - first); return [x + px / 16, high - rise * t - up * thick, z + 0.05 + FEET * t - out * thick]; };
    const beam = (left: number, right: number, over: number, under: number, sides: boolean) => {
      const face: [number, number][] = [[u(c + left / 16), v(r + under / 16)], [u(c + right / 16), v(r + under / 16)], [u(c + right / 16), v(r + over / 16)], [u(c + left / 16), v(r + over / 16)]];
      const ink: [number, number] = sides ? [u(c + (left + 0.5) / 16), v(r + 12.5 / 16)] : [u(c + 7.5 / 16), v(r + (over + 0.5) / 16)], dark = [ink, ink, ink, ink];
      to.quad([at(left, under, 0), at(right, under, 0), at(right, over, 0), at(left, over, 0)], face);
      if (sides) {
        to.quad([at(left, under, DEEP), at(left, under, 0), at(left, over, 0), at(left, over, DEEP)], dark);
        to.quad([at(right, under, 0), at(right, under, DEEP), at(right, over, DEEP), at(right, over, 0)], dark);
      } else to.quad([at(left, under, DEEP), at(right, under, DEEP), at(right, under, 0), at(left, under, 0)], dark);
    };
    for (const row of RUNGS) beam(RAILS[0] + RAIL, RAILS[1], row, row + RUNG, false);
    for (const left of RAILS) beam(left, left + RAIL, first, last, true);
  }

  private build({ sheet, wood }: NonNullable<Blueprint['village']>): void {
    const { left, top, wide, tall } = this.plan, map = texture(sheet, true), u = (c: number) => c / wide, v = (r: number) => 1 - r / tall;
    this.made.push(map);
    const look = (card: boolean) => surface({ map, alphaTest: 0.5, side: DoubleSide, vertexColors: true, thins: true, card });
    const flat = new Shell(), ladders = new Shell(), posts = new Shell(), stood = new Map<number, Shell>();
    const show = (c: number, across: number, from: number, end: number, foot: number) => {
      const shell = stood.get(foot) ?? new Shell(), x = left + c, h = (end - from) * RISE, z = top + end - 0.04, back = z - (end - from) * LEAN;
      stood.set(foot, shell);
      shell.quad([[x, 0, z], [x + across, 0, z], [x + across, h, back], [x, h, back]], [[u(c), v(end)], [u(c + across), v(end)], [u(c + across), v(from)], [u(c), v(from)]]);
    };
    const post = (x: number, z: number, low: number, high: number) => {
      const w = THICK, tone = paint(wood & 255, (wood >> 8) & 255, (wood >> 16) & 255);
      for (const [points, shade] of [[[[x, low, z], [x + w, low, z], [x + w, high, z], [x, high, z]], 1], [[[x, low, z - w], [x, low, z], [x, high, z], [x, high, z - w]], 0.7], [[[x + w, low, z], [x + w, low, z - w], [x + w, high, z - w], [x + w, high, z]], 0.7]] as [[number, number, number][], number][]) {
        posts.quad(points, []);
        for (let k = posts.colour.length - 12; k < posts.colour.length; k += 3) { posts.colour[k] = tone.r * shade; posts.colour[k + 1] = tone.g * shade; posts.colour[k + 2] = tone.b * shade; }
      }
    };
    for (let r = 0; r < tall; r++) for (let c = 0; c < wide; c++) {
      const id = this.id(c, r), x = left + c, z = top + r;
      if (!isTreetop(FORTREE_SET, id)) continue;
      const high = (this.base[r * wide + c] ?? 0) + HIGH;
      if (isPalm(id)) {
        if (id !== PALM_LEFT) continue;
        const rows = this.id(c + 1, r + 2) === SHORT_TRUNK ? 3 : 4;
        show(c, 3, r, r + rows, Math.round(this.ground(x + 1.5, z + rows) * 64) / 64);
        continue;
      }
      if (BRIDGE.has(id)) {
        flat.quad([[x, high, z + 1], [x + 1, high, z + 1], [x + 1, high, z], [x, high, z]], [[u(c), v(r + 1)], [u(c + 1), v(r + 1)], [u(c + 1), v(r)], [u(c), v(r)]]);
        flat.quad([[x, high - 0.12, z + 0.9], [x + 1, high - 0.12, z + 0.9], [x + 1, high, z + 0.9], [x, high, z + 0.9]], [[u(c), v(r + 0.86)], [u(c + 1), v(r + 0.86)], [u(c + 1), v(r + 0.82)], [u(c), v(r + 0.82)]], UNDER);
        continue;
      }
      if (LIP.has(id)) {
        const strip = LIP_H / 16;
        flat.quad([[x, high - strip, z], [x + 1, high - strip, z], [x + 1, high, z], [x, high, z]], [[u(c), v(r + strip)], [u(c + 1), v(r + strip)], [u(c + 1), v(r + 0.01)], [u(c), v(r + 0.01)]], 0.8);
        if (POSTS.has(id)) { const px = x + (id === 0x243 ? 9 : 4) / 16; for (const [pz, end] of [[z - 0.02, high - strip], [z - 2.4, high - 0.05]] as const) post(px, pz, this.ground(px, pz) - 0.1, end); }
        if (id === LADDER_TOP) this.ladder(ladders, c, r, high, u, v);
        continue;
      }
      if (LADDER.has(id) || standingHeight(FORTREE_SET, id, 0, true) === 0) continue;
      let from = r;
      while (INDOORS.has(this.id(c, from))) from++;
      const first = DECK_TOP.has(id) ? DECK_EDGE / 16 : 0;
      flat.quad([[x, high, z + 1], [x + 1, high, z + 1], [x + 1, high, z + first], [x, high, z + first]], [[u(c), v(from + 1)], [u(c + 1), v(from + 1)], [u(c + 1), v(from + first)], [u(c), v(from + first)]]);
      if (id === HUT_DOOR_LEFT) show(c, 3, r + 1 - HUT_ROWS / 16, r + 1, high);
    }
    const add = (shell: Shell, material: ReturnType<typeof surface>, y = 0, shaded = true) => {
      if (!shell.index.length) return;
      const mesh = new Mesh(shell.geometry(), material);
      mesh.position.y = y;
      mesh.castShadow = true;
      mesh.receiveShadow = shaded;
      this.group.add(mesh);
    };
    add(flat, look(false));
    // The deck's own shadow would cut a ladder in two.
    add(ladders, look(false), 0, false);
    add(posts, surface({ vertexColors: true, side: DoubleSide, thins: true }));
    for (const [foot, shell] of stood) add(shell, look(true), foot);
  }
}
