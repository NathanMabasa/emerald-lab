/** Rustboro's fountain, which the game paints flat on the paving: a stone basin with water, a bowl and a spray, all in the painting's own colours. */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh } from 'three';
import { Shell, texture } from './land';
import { paint, surface } from './paint3d';

type Spot = readonly [number, number];
type Point = [number, number, number];

/** The painting covers three squares each way. */
export const FOUNTAIN_SIDE = 3, FOUNTAIN_SET = 0x3df734, FOUNTAIN_FIRST = 0x338, FOUNTAIN_ROW = 8;
export const isFountain = (set: number, id: number): boolean => set === FOUNTAIN_SET && id >= FOUNTAIN_FIRST && id < FOUNTAIN_FIRST + FOUNTAIN_SIDE * FOUNTAIN_ROW && (id - FOUNTAIN_FIRST) % FOUNTAIN_ROW < FOUNTAIN_SIDE;

const SIZE = FOUNTAIN_SIDE * 16, RIM = 0.46, WATER = 0.3, BOWL = 0.74, FAR = 1.42, CUT = 0.6, NEAR = 1.06, BOWL_WIDE = 0.52, BOWL_FOOT = 0.3, SIDES = 16, DROPS = 54, DROP = 0.055;
/** Corners in the painting, in its own pixels, clockwise from the left end of the far side: the outside of the rim, then the inside. */
const OUTER: readonly Spot[] = [[11, 3], [37, 3], [46, 12], [46, 29], [35, 40.5], [13, 40.5], [2, 29], [2, 12]], INNER: readonly Spot[] = [[14, 5], [33, 5], [39.5, 12], [39.5, 27], [32, 34.5], [16, 34.5], [7.5, 27], [7.5, 12]];
/** Plain stretches of the painting: stone in shade, still water, and the bowl with the spray painted over its far edge. */
const STONE: Spot = [24, 43.5], STILL: Spot = [11, 21], HOLLOW: Spot = [24, 20], BOWL_AT: Spot = [24, 16.5], BOWL_ART: Spot = [8, 7], SPRAY = { left: 20, right: 29, top: 7, bottom: 19 };

/** The eight corners of a basin, in the same order as the painting's. */
const corners = (far: number): Spot[] => { const cut = (far / FAR) * CUT; return [[-cut, -far], [cut, -far], [far, -cut], [far, cut], [cut, far], [-cut, far], [-far, cut], [-far, -cut]]; };

export function fountain(art: HTMLCanvasElement): { group: Group; made: { dispose(): void }[] } {
  const group = new Group(), pen = art.getContext('2d', { willReadFrequently: true }), dot = ([x, y]: Spot) => pen?.getImageData(Math.floor(x), Math.floor(y), 1, 1).data ?? new Uint8ClampedArray(4);
  const spray = [[24, 10], [24, 8], [21, 12], [24, 17]].map((at) => dot([at[0] ?? 0, at[1] ?? 0]));
  if (pen) { const [r = 0, g = 0, b = 0] = dot(HOLLOW); pen.fillStyle = `rgb(${r},${g},${b})`; pen.fillRect(SPRAY.left, SPRAY.top + 3, SPRAY.right - SPRAY.left, SPRAY.bottom - SPRAY.top - 3); }
  const map = texture(art, true), stone = new Shell(), water = new Shell(), uv = ([x, y]: Spot): [number, number] => [x / SIZE, 1 - y / SIZE], plain = (at: Spot) => [uv(at), uv(at), uv(at), uv(at)];
  const outside = corners(FAR), inside = corners(NEAR), up = ([x, z]: Spot, y: number): Point => [x, y, z];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, a = outside[i] as Spot, b = outside[j] as Spot, c = inside[j] as Spot, d = inside[i] as Spot;
    stone.quad([up(b, RIM), up(a, RIM), up(d, RIM), up(c, RIM)], [OUTER[j], OUTER[i], INNER[i], INNER[j]].map((at) => uv(at as Spot)));
    stone.quad([up(b, 0), up(a, 0), up(a, RIM), up(b, RIM)], plain(STONE));
    stone.quad([up(d, WATER - 0.02), up(c, WATER - 0.02), up(c, RIM), up(d, RIM)], plain(STONE), 0.62);
    water.quad([[0, WATER, 0], up(d, WATER), up(c, WATER), [0, WATER, 0]], plain(STILL));
  }
  for (let i = 0; i < SIDES; i++) {
    const round = (n: number): Spot => [Math.sin((n / SIDES) * Math.PI * 2), Math.cos((n / SIDES) * Math.PI * 2)], a = round(i), b = round(i + 1), ring = ([x, z]: Spot, wide: number, y: number): Point => [x * wide, y, z * wide], face = ([x, z]: Spot): [number, number] => uv([BOWL_AT[0] + x * BOWL_ART[0], BOWL_AT[1] + z * BOWL_ART[1]]);
    stone.quad([ring(a, BOWL_FOOT, WATER - 0.02), ring(b, BOWL_FOOT, WATER - 0.02), ring(b, BOWL_WIDE, BOWL), ring(a, BOWL_WIDE, BOWL)], plain(STONE), 0.9);
    stone.quad([[0, BOWL, 0], ring(a, BOWL_WIDE, BOWL), ring(b, BOWL_WIDE, BOWL), [0, BOWL, 0]], [uv(BOWL_AT), face(a), face(b), uv(BOWL_AT)]);
  }
  const basin = new Mesh(stone.geometry(), surface({ map, vertexColors: true, side: DoubleSide, thins: true }));
  basin.castShadow = basin.receiveShadow = true;
  const pool = new Mesh(water.geometry(), surface({ map, side: DoubleSide, ripples: true }));
  pool.receiveShadow = true;
  group.add(basin, pool, drops(spray));
  return { group, made: [map] };
}

/** Square drops that rise from the bowl and fall around it. The shader moves them, so they cost nothing while the game runs. */
function drops(tones: Uint8ClampedArray[]): Mesh {
  const position: number[] = [], colour: number[] = [], flight: number[] = [], index: number[] = [];
  for (let n = 0; n < DROPS; n++) {
    const at = position.length / 3, [r = 255, g = 255, b = 255] = tones[n % tones.length] ?? [], tone = paint(r, g, b), turn = n * 2.4, far = 0.08 + ((n * 0.618) % 1) * 0.62, size = DROP * (0.7 + ((n * 0.37) % 1) * 0.7);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { position.push(x * size, y * size, 0); colour.push(tone.r, tone.g, tone.b); flight.push(Math.cos(turn) * far, Math.sin(turn) * far, (n * 0.737) % 1); }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(position, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('color', new BufferAttribute(Float32Array.from(colour), 3));
  g.setAttribute('flight', new BufferAttribute(Float32Array.from(flight), 3));
  g.setIndex(index);
  const mesh = new Mesh(g, surface({ vertexColors: true, side: DoubleSide, spray: { from: BOWL, to: WATER, rise: 0.95 } }));
  mesh.frustumCulled = false;
  return mesh;
}
