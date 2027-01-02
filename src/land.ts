/** Builds a solid model of one outdoor map: ground with real banks, houses with walls and roofs, trees, grass and signs. One square is one unit. */
import { Box3, BufferAttribute, BufferGeometry, CanvasTexture, type Color, DoubleSide, FrontSide, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, Object3D, SRGBColorSpace, Sphere, type Texture, Vector3 } from 'three';
import type { Join } from './ahead';
import { type Face, hedge, rail } from './fences';
import { FOUNTAIN_SIDE, fountain } from './fountain';
import { frontage, porch, unpave } from './frontage';
import { Sheet } from './sheet';
import type { Nature, Shape } from './nature';
import { paint, release, scatter, smooth, surface } from './paint3d';
import { Village } from './village';
import { BORDER, type Blueprint, CRAG, FLAT, WET } from './world';

const BUSY = 22, BANK = 0.7, RISE = 5, FINE = 3, CHUNK = 12, WALL = 2.45, STOREY = 1, REACH = 1.8, SIDING = 8, FAINT = 0.02, GHOST = 0.08,
  // The camera looks down at 41 degrees, so rock that climbs more gently than this never hides whoever is behind it.
  CLIMB = 0.66, PEAK = 1.9, LUMP = 0.24, FOOT = 0.06, LEAST = 2, HANGS = 5;
/** Pictures from the game always face the camera. */
export const CARDS = new Set(['tuft', 'flower']);
export interface Planting { shape: string; x: number; y: number; z: number; turn: number; wide: number; tall: number; tone: Color }
export interface Tones { light: Color; dark: Color; wood: Color }

/** The lightest and darkest greens of the game's own tree. */
export function tones(tree: HTMLCanvasElement | null): Tones {
  const px = tree?.getContext('2d')?.getImageData(0, 0, tree.width, tree.height).data, greens: [number, number, number][] = [];
  if (px) for (let i = 0; i < px.length; i += 16) { const r = px[i] ?? 0, g = px[i + 1] ?? 0, b = px[i + 2] ?? 0; if (px[i + 3] && g > r * 1.05 && g > b * 1.2) greens.push([r, g, b]); }
  greens.sort((a, b) => a[1] - b[1]);
  const at = (t: number) => greens[Math.floor((greens.length - 1) * t)] ?? [96, 160, 60];
  return { light: paint(...at(0.82)), dark: paint(...at(0.3)), wood: paint(104, 74, 52) };
}

/** Collects triangles by hand, for shapes cut to fit the map's own artwork. */
export class Shell {
  readonly position: number[] = []; readonly uv: number[] = []; readonly colour: number[] = []; readonly index: number[] = [];
  quad(points: readonly (readonly [number, number, number])[], uv: readonly (readonly [number, number])[], shade = 1): void {
    const at = this.position.length / 3;
    points.forEach((p, i) => { this.position.push(...p); this.uv.push(...(uv[i] ?? [0, 0])); this.colour.push(shade, shade, shade); });
    this.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(this.position), 3));
    g.setAttribute('uv', new BufferAttribute(Float32Array.from(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(Float32Array.from(this.colour), 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

/** Repeats every 20 squares, the size of a route, so a tree looks the same from both sides of a border between two maps. */
const own = (x: number, z: number) => { const m = (v: number) => ((Math.floor(v) % 20) + 20) % 20; return scatter(m(x) * 7919 + m(z) * 104729 + 13); };

export const texture = (from: HTMLCanvasElement, crisp: boolean): CanvasTexture => {
  const t = new CanvasTexture(from);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = crisp ? NearestFilter : LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
};

/** The game's own picture of a plant, standing up. */
function card(from: HTMLCanvasElement, rows: readonly number[]): Shape {
  const shell = new Shell();
  for (const z of rows) shell.quad([[-0.5, 0, z], [0.5, 0, z], [0.5, 1, z], [-0.5, 1, z]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const geometry = shell.geometry(), picture = texture(from, true);
  geometry.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: shell.position.length }, (_, i) => [0, 0.8, 0.6][i % 3] ?? 0), 3));
  picture.generateMipmaps = false;
  picture.minFilter = LinearFilter;
  return { kind: 'card', geometry, picture };
}

/** Gives a flat picture from the game thickness, pixel by pixel. */
function thicken(shell: Shell, px: Uint32Array, wide: number, tall: number, x: number, y: number, z: number, thick: number): void {
  const unit = 1 / 16, H = unit * 1.2, at = (c: number, r: number) => (c < 0 || c >= wide || r < 0 || r >= tall ? 0 : px[r * wide + c] ?? 0);
  for (let r = 0; r < tall; r++) for (let c = 0; c < wide; c++) {
    const ink = at(c, r);
    if (!(ink >>> 24)) continue;
    const X = x + c * unit, Y = y + (tall - r - 1) * H, tone = paint(ink & 255, (ink >> 8) & 255, (ink >> 16) & 255);
    const face = (points: [number, number, number][], shade: number) => { shell.quad(points, []); const { colour } = shell; for (let k = colour.length - 12; k < colour.length; k += 3) { colour[k] = tone.r * shade; colour[k + 1] = tone.g * shade; colour[k + 2] = tone.b * shade; } };
    face([[X, Y, z], [X + unit, Y, z], [X + unit, Y + H, z], [X, Y + H, z]], 1);
    if (!(at(c, r - 1) >>> 24)) face([[X, Y + H, z], [X + unit, Y + H, z], [X + unit, Y + H, z - thick], [X, Y + H, z - thick]], 1);
    if (!(at(c - 1, r) >>> 24)) face([[X, Y, z - thick], [X, Y, z], [X, Y + H, z], [X, Y + H, z - thick]], 0.8);
    if (!(at(c + 1, r) >>> 24)) face([[X + unit, Y, z], [X + unit, Y, z - thick], [X + unit, Y + H, z - thick], [X + unit, Y + H, z]], 0.8);
  }
}

/** Puts many copies of a few shapes on the ground, cut into blocks so only the ones in view are drawn. */
export function* plant(to: Group, list: Planting[], shapes: Map<string, Shape[]>, leaf: Texture, wood: Color): Generator<undefined, void, undefined> {
  const sets = new Map<string, Planting[]>(), spot = new Object3D(), at = new Matrix4(), up = new Vector3(0, 1, 0);
  for (const p of list) { const key = `${p.shape}:${Math.floor(p.x / CHUNK)}:${Math.floor(p.z / CHUNK)}`; const set = sets.get(key); if (set) set.push(p); else sets.set(key, [p]); }
  const looks = {
    leaf: surface({ map: leaf, alphaTest: 0.45, side: DoubleSide, sway: 'leaf', thins: true, leafy: true, vertexColors: true }),
    wood: surface({ color: wood, thins: true }),
  };
  let done = 0;
  for (const [key, group] of sets) {
    if (++done % 3 === 0) yield;
    for (const { kind, geometry, picture } of shapes.get(key.split(':')[0] ?? '') ?? []) {
      const look = kind === 'card' ? surface({ map: picture ?? null, alphaTest: 0.5, side: DoubleSide, sway: 'grass', leafy: true, lawn: true }) : kind === 'leaf' ? looks.leaf : looks.wood, mesh = new InstancedMesh(geometry, look, group.length);
      group.forEach((p, i) => {
        spot.position.set(p.x, p.y, p.z);
        spot.quaternion.setFromAxisAngle(up, p.turn);
        spot.scale.set(p.wide, p.tall, p.wide);
        spot.updateMatrix();
        mesh.setMatrixAt(i, at.copy(spot.matrix));
        if (kind !== 'wood') mesh.setColorAt(i, p.tone);
      });
      mesh.castShadow = kind !== 'card';
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      to.add(mesh);
    }
  }
}

/** Gives a leafy crown light tips and a deep underside, in the game's own greens. */
export function dress(nature: Nature, tones: Tones, plan: Blueprint): Map<string, Shape[]> { const work = dressing(nature, tones, plan); for (;;) { const step = work.next(); if (step.done) return step.value; } }

function* dressing(nature: Nature, { light, dark }: Tones, { tuft, flower }: Blueprint): Generator<undefined, Map<string, Shape[]>, undefined> {
  const shapes = new Map<string, Shape[]>();
  for (const [name, parts] of nature.models) { yield; shapes.set(name, parts.map(({ kind, geometry }) => {
    if (kind !== 'leaf') return { kind, geometry };
    const own = geometry.clone(), p = own.getAttribute('position') as BufferAttribute, n = own.getAttribute('normal') as BufferAttribute, c = own.getAttribute('color') as BufferAttribute, middle = new Vector3();
    own.computeBoundingBox();
    const box = own.boundingBox;
    if (!box) return { kind, geometry };
    box.getCenter(middle);
    const high = Math.max(0.01, box.max.y - box.min.y);
    for (let i = 0; i < p.count; i++) {
      const y = (p.getY(i) - box.min.y) / high, out = new Vector3(p.getX(i) - middle.x, (p.getY(i) - middle.y) * 1.1, p.getZ(i) - middle.z), deep = Math.min(1, out.length() / (high * 0.55)), t = smooth(0.1, 1, y * 0.75 + deep * 0.35);
      // The leaf picture is a flat green of its own, so its colour is divided out here.
      c.setXYZ(i, (dark.r + (light.r - dark.r) * t) / 0.095 * (0.55 + 0.45 * deep), (dark.g + (light.g - dark.g) * t) / 0.2 * (0.55 + 0.45 * deep), Math.min(8, (dark.b + (light.b - dark.b) * t) / 0.03) * (0.55 + 0.45 * deep));
      out.normalize();
      n.setXYZ(i, out.x, out.y, out.z);
    }
    return { kind, geometry: own };
  })); }
  yield;
  shapes.set('tuft', [card(tuft, [0.22])]);
  shapes.set('flower', [card(flower, [0.1])]);
  return shapes;
}

/** Props are handed over in parts of about this size, so no single one takes long. */
const MOST_CORNERS = 60000;

export class Land {
  readonly group = new Group();
  /** Where windows shine onto the ground after dark. */
  readonly lamps: Vector3[] = [];
  private readonly banks: Blueprint['ledges'];
  private readonly windows = surface({ side: DoubleSide, vertexColors: true, alphaTest: 0.5 });
  private readonly made: { dispose(): void }[] = [];

  private corners = new Float32Array(0);

  /** What stands on each joined area's squares, which is shown only until that area itself is there. The last one is the border no area owns. */
  private readonly rims: Group[];

  constructor(readonly plan: Blueprint, readonly joins: readonly Join[] = []) {
    this.banks = plan.ledges;
    this.rims = Array.from({ length: joins.length + 1 }, () => new Group());
    this.group.add(...this.rims);
  }

  /** The joined area that owns a spot, or -1 when it is this area's own. */
  private owner(x: number, z: number): number {
    const c = Math.floor(x) - BORDER, r = Math.floor(z) - BORDER, { width, height } = this.plan;
    if (c >= 0 && r >= 0 && c < width && r < height) return -1;
    const n = this.joins.findIndex((j) => c >= j.x && c < j.right && r >= j.z && r < j.bottom);
    return n < 0 ? this.joins.length : n;
  }

  private home(owner: number): Group { return this.rims[owner] ?? this.group; }

  /** Makes room for the joined areas that are there themselves. Beside another area, only this one's own squares show. */
  border(there: (join: Join) => boolean): void { this.rims.forEach((rim, n) => { const join = this.joins[n]; rim.visible = !join || !there(join); }); }
  alone(): void { for (const rim of this.rims) rim.visible = false; }

  /** The lamps on the squares that show. */
  get shining(): Vector3[] { return this.lamps.filter((l) => this.rims[this.owner(l.x, l.z)]?.visible !== false); }

  /** Builds everything, a little at a time. */
  *grow(nature: Nature): Generator<undefined, Land, undefined> {
    this.corners = yield* this.shape();
    const colour = tones(this.plan.tree), shapes = yield* dressing(nature, colour, this.plan);
    yield;
    this.sample = this.shrink();
    yield* this.lay();
    const pen = this.plan.upright.getContext('2d', { willReadFrequently: true });
    this.sheet = pen && new Sheet(pen);
    yield;
    yield* this.build();
    yield* this.stand();
    this.sheet = null;
    yield;
    for (const { x, z, art } of this.plan.fountains) { const { group, made } = fountain(art); group.position.set(x + FOUNTAIN_SIDE / 2, this.rise(x + FOUNTAIN_SIDE / 2, z + FOUNTAIN_SIDE), z + FOUNTAIN_SIDE / 2); this.home(this.owner(x, z)).add(group); this.made.push(...made); yield; }
    if (this.plan.village) { this.village = new Village(this.plan, this.plan.village, (x, z) => this.heightAt(x, z)); this.home(this.hung(this.plan.village.ids)).add(this.village.group); this.made.push(...this.village.made); yield; }
    const beds = new Map<number, Planting[]>();
    for (const p of this.scenery()) { const n = this.owner(p.x, p.z), bed = beds.get(n); if (bed) bed.push(p); else beds.set(n, [p]); }
    for (const [n, bed] of beds) yield* plant(this.home(n), bed, shapes, nature.leaf, colour.wood);
    for (const [name, parts] of shapes) for (const [i, part] of parts.entries()) if (part.geometry !== nature.models.get(name)?.[i]?.geometry) this.made.push(part.geometry, ...(part.picture ? [part.picture] : []));
    return this;
  }

  /** The owner of the houses in the trees. */
  private hung(ids: Uint16Array): number {
    const { left, top, wide } = this.plan, owners = new Set<number>();
    ids.forEach((id, i) => { if (id) owners.add(this.owner(left + (i % wide), top + Math.floor(i / wide))); });
    return owners.has(-1) ? -1 : Math.min(...owners);
  }

  /** The height of every corner between squares. Paths and shores lie flat, and everything between them slopes from one to the next. */
  private *shape(): Generator<undefined, Float32Array<ArrayBuffer>, undefined> {
    const { wide, tall, relief: { level, state } } = this.plan, W = wide + 1, H = tall + 1, out = new Float32Array(W * H), held = new Uint8Array(W * H), deep = new Float32Array(W * H);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      let sum = 0, n = 0, wet = -Infinity, crags = 0, cells = 0;
      for (const [x, y] of [[c - 1, r - 1], [c, r - 1], [c - 1, r], [c, r]] as const) {
        if (x < 0 || y < 0 || x >= wide || y >= tall) continue;
        const i = y * wide + x;
        cells++;
        if (state[i] === FLAT) { sum += level[i] ?? 0; n++; } else if (state[i] === WET) wet = Math.max(wet, level[i] ?? 0); else if (state[i] === CRAG) crags++;
      }
      const k = r * W + c;
      if (n || wet > -Infinity) { held[k] = 1; out[k] = n ? sum / n : wet; }
      deep[k] = crags === cells ? Infinity : 0;
    }
    for (let round = 0; round < 90; round++) for (let k = 0; k < W * H; k++) {
      if (!k && round % 15 === 14) yield;
      if (held[k]) continue;
      const c = k % W, l = c ? k - 1 : k, r = c < W - 1 ? k + 1 : k, a = k >= W ? k - W : k, b = k < W * (H - 1) ? k + W : k;
      out[k] = ((out[l] ?? 0) + (out[r] ?? 0) + (out[a] ?? 0) + (out[b] ?? 0)) / 4;
    }
    const near = (k: number, by: readonly (readonly [number, number])[]) => { for (const [step, far] of by) { const j = k + step; if (j >= 0 && j < W * H && Math.abs((j % W) - (k % W)) <= 1) deep[k] = Math.min(deep[k] ?? 0, (deep[j] ?? 0) + far); } };
    for (let k = 0; k < W * H; k++) near(k, [[-1, 1], [-W, 1], [-W - 1, 1.4], [-W + 1, 1.4]]);
    for (let k = W * H - 1; k >= 0; k--) near(k, [[1, 1], [W, 1], [W + 1, 1.4], [W - 1, 1.4]]);
    for (let k = 0; k < W * H; k++) out[k] = (out[k] ?? 0) + Math.min(PEAK, Math.min(6, deep[k] ?? 0) * CLIMB);
    return out;
  }

  private state(x: number, z: number): number { const { left, top, wide, tall, relief } = this.plan, c = Math.floor(x - left), r = Math.floor(z - top); return c < 0 || r < 0 || c >= wide || r >= tall ? 0 : relief.state[r * wide + c] ?? 0; }

  /** The land itself, without the small banks above ledges. */
  private rise(x: number, z: number): number {
    const { left, top, wide, tall } = this.plan, u = Math.max(0, Math.min(wide - 0.001, x - left)), v = Math.max(0, Math.min(tall - 0.001, z - top)), c = Math.floor(u), r = Math.floor(v), s = u - c, t = v - r, W = wide + 1, k = r * W + c, at = (i: number) => this.corners[i] ?? 0;
    const lump = this.state(x, z) === CRAG ? LUMP * Math.sqrt(Math.max(0, 16 * s * (1 - s) * t * (1 - t))) : 0;
    return (at(k) * (1 - s) + at(k + 1) * s) * (1 - t) + (at(k + W) * (1 - s) + at(k + W + 1) * s) * t + lump;
  }

  heightAt(x: number, z: number): number { return this.rise(x, z) + (this.banks.length ? this.bank(x, z) : 0); }

  private village: Village | null = null;
  /** Where someone's feet are, whether on the ground or up on a deck. `aloft` tells a bridge from the path beneath it. */
  footAt(x: number, z: number, aloft: boolean): number { return this.village?.heightAt(x, z, aloft) ?? this.heightAt(x, z - 0.2); }
  raised(x: number, z: number, aloft: boolean): boolean { return this.village ? this.village.heightAt(x, z, aloft) !== null : false; }

  /** Ground just above a ledge is a bank. It eases back down behind and to the sides, so every path still joins up. */
  private bank(x: number, z: number): number {
    if ([-0.02, 0.02].some((d) => this.state(x + d, z + d) === WET)) return 0;
    let high = 0;
    for (const { x: lx, z: lz, dx, dz } of this.banks) {
      const along = (lx + 0.5 - dx * 0.2 - x) * dx + (lz + 0.5 - dz * 0.2 - z) * dz, side = Math.max(0, Math.abs(dx ? z - lz - 0.5 : x - lx - 0.5) - 0.5);
      if (along > RISE || side > 1.6 || along < -2) continue;
      const fall = along < 0 ? 1 - smooth(0, 0.68 + side, -along) : 1 - smooth(0.2, RISE, along);
      high = Math.max(high, BANK * fall * (1 - smooth(0, 1.6, side)));
    }
    return high;
  }

  /** The colour of the ground here, a little lighter than it lies. */
  tint(x: number, z: number): Color | null {
    const { left, top, wide, tall } = this.plan, c = Math.floor(x - left), r = Math.floor(z - top), i = (r * wide + c) * 4, px = this.sample;
    return px && c >= 0 && r >= 0 && c < wide && r < tall ? paint((px[i] ?? 0) * 0.85 + 78, (px[i + 1] ?? 0) * 0.85 + 78, (px[i + 2] ?? 0) * 0.85 + 78) : null;
  }

  tufted(x: number, z: number): boolean { return this.plan.plants.some((p) => p.kind === 'tuft' && Math.abs(p.x - x) < 0.6 && Math.abs(p.z - z) < 0.6); }

  /** True when a tree nearer the camera stands over this spot. */
  hides(x: number, z: number): boolean {
    return this.plan.plants.some((p) => p.kind === 'tree' && Math.abs(p.x - x) < 1.25 && p.z > z + 0.3 && p.z < z + 3.2);
  }

  /** Lets go of the drawn ground once the graphics chip has its own copy. It is the largest thing the game keeps. */
  lighten(): void { this.plan.ground.width = this.plan.ground.height = 1; }

  get pictures(): Texture[] { return this.made.filter((m): m is Texture => m instanceof CanvasTexture); }

  set lit(lamp: number) { for (const look of [this.windows, ...this.bodies.map((h) => h.glass)]) look.emissiveIntensity = lamp * 2.6; }

  /** The artwork of everything that stands, held only while it is being built from. */
  private sheet: Sheet | null = null;
  private sample: Uint8ClampedArray | null = null;
  /** One dot for every square of ground. */
  private shrink(): Uint8ClampedArray | null {
    const { wide, tall, ground } = this.plan, g = Object.assign(document.createElement('canvas'), { width: wide, height: tall }).getContext('2d', { willReadFrequently: true });
    g?.drawImage(ground, 0, 0, wide, tall);
    return g?.getImageData(0, 0, wide, tall).data ?? null;
  }

  private *lay(): Generator<undefined, void, undefined> {
    const { left, top, wide, tall, ground } = this.plan, across = wide * FINE, down = tall * FINE, count = (across + 1) * (down + 1), position = new Float32Array(count * 3), uv = new Float32Array(count * 2), blocks = new Map<string, { owner: number; index: number[] }>();
    let block = { owner: -1, index: [] as number[] };
    for (let r = 0, i = 0; r <= down; r++) for (let c = 0; c <= across; c++, i++) {
      const x = left + c / FINE, z = top + r / FINE;
      position.set([x, this.heightAt(x, z), z], i * 3);
      uv.set([c / across, 1 - r / down], i * 2);
      if (c === across || r === down) continue;
      if (c % FINE === 0) {
        const owner = this.owner(x, z), key = `${owner}:${Math.floor(x / CHUNK)}:${Math.floor(z / CHUNK)}`;
        block = blocks.get(key) ?? { owner, index: [] };
        blocks.set(key, block);
      }
      block.index.push(i, i + across + 1, i + 1, i + 1, i + across + 1, i + across + 2);
      if (c === across - 1 && r % 8 === 0) yield;
    }
    // Neighbours on a grid give each corner its slope directly, a few rows at a time.
    const normal = new Float32Array(count * 3), high = (r: number, c: number) => position[(Math.max(0, Math.min(down, r)) * (across + 1) + Math.max(0, Math.min(across, c))) * 3 + 1] ?? 0;
    for (let r = 0, i = 0; r <= down; r++) {
      for (let c = 0; c <= across; c++, i += 3) {
        const x = (high(r, c - 1) - high(r, c + 1)) * FINE / 2, z = (high(r - 1, c) - high(r + 1, c)) * FINE / 2, long = Math.sqrt(x * x + 1 + z * z);
        normal[i] = x / long; normal[i + 1] = 1 / long; normal[i + 2] = z / long;
      }
      if (r % 24 === 23) yield;
    }
    const map = texture(ground, false), look = surface({ map, lawn: true, pools: true }), places = new BufferAttribute(position, 3), marks = new BufferAttribute(uv, 2), slopes = new BufferAttribute(normal, 3), corner = new Vector3();
    // The blocks share their corners, so cutting the ground up costs no memory and only what is in view is drawn.
    for (const { owner, index } of blocks.values()) {
      const g = new BufferGeometry(), box = new Box3();
      g.setAttribute('position', places);
      g.setAttribute('uv', marks);
      g.setAttribute('normal', slopes);
      g.setIndex(new BufferAttribute(Uint32Array.from(index), 1));
      for (const i of index) box.expandByPoint(corner.fromBufferAttribute(places, i));
      g.boundingSphere = box.getBoundingSphere(new Sphere());
      const mesh = new Mesh(g, look);
      mesh.receiveShadow = true;
      this.home(owner).add(mesh);
    }
    this.hem(look);
    this.made.push(map);
  }

  /** Two areas can disagree about how high their border lies. The ground hangs down at its edge, so no sky shows through the gap. The camera never sees the far side. */
  private hem(look: ReturnType<typeof surface>): void {
    const { left, top, wide, tall, width, height } = this.plan, position: number[] = [], uv: number[] = [], normal: number[] = [], index: number[] = [], right = BORDER + width, low = BORDER + height;
    const side = (x0: number, z0: number, x1: number, z1: number) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) * FINE, first = position.length / 3;
      for (let i = 0; i <= steps; i++) {
        const x = x0 + ((x1 - x0) * i) / steps, z = z0 + ((z1 - z0) * i) / steps, y = this.heightAt(x, z), at = first + i * 2;
        position.push(x, y, z, x, y - HANGS, z);
        normal.push(0, 1, 0, 0, 1, 0);
        const inside = [(Math.min(x, right - 0.1) - left) / wide, 1 - (Math.min(z, low - 0.1) - top) / tall] as const;
        uv.push(...inside, ...inside);
        if (i < steps) index.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
      }
    };
    side(BORDER, BORDER, BORDER, low);
    side(BORDER, low, right, low);
    side(right, low, right, BORDER);
    const g = new BufferGeometry();
    for (const [name, list, size] of [['position', position, 3], ['uv', uv, 2], ['normal', normal, 3]] as const) g.setAttribute(name, new BufferAttribute(Float32Array.from(list), size));
    g.setIndex(index);
    this.group.add(new Mesh(g, look));
  }

  /** Some houses have a smaller upper floor standing on a wide lower roof. Its edges are found in the artwork, in the game's pixels. */
  private storey(from: Sheet, column: number, row: number, wide: number, tall: number): { left: number; right: number; shoulder: number; roof: number; wall: number } | null {
    const px = from.getImageData(column, row, wide, tall).data, solid = (x: number, y: number) => (px[(y * wide + x) * 4 + 3] ?? 0) > 0, rows = Array.from({ length: tall }, (_, y) => y), across = Array.from({ length: wide }, (_, x) => x);
    const shoulder = rows.find((y) => across.filter((x) => solid(x, y)).length > wide * 0.94) ?? 0, above = across.filter((x) => solid(x, shoulder >> 1)), left = above[0] ?? 0, right = (above[above.length - 1] ?? 0) + 1;
    if (shoulder < 8 || left < 4 || wide - right < 4) return null;
    // A wall is pale from side to side. One white mark in the middle is the sign on a Pokemon Center.
    const light = (x: number, y: number) => { const i = (y * wide + Math.floor(x)) * 4, r = px[i] ?? 0, g = px[i + 1] ?? 0, b = px[i + 2] ?? 0; return Math.min(r, g, b) > 150 && Math.max(r, g, b) - Math.min(r, g, b) < 50; };
    const pale = rows.filter((y) => y > shoulder + 8 && [0.25, 0.5, 0.75].every((t) => light(left + (right - left) * t, y)));
    return pale.length > 1 ? { left, right, shoulder, roof: (pale[0] ?? 0) - 2, wall: (pale[pale.length - 1] ?? 0) + 2 } : null;
  }

  /** Roofs are drawn with an empty strip on top and with cut corners. Returns how many rows are empty, and carries the tiles out to both sides below that, so no one sees through the roof. */
  private tile(from: Sheet, column: number, row: number, wide: number, tall: number): number {
    const image = from.getImageData(column, row, wide, tall), px = new Uint32Array(image.data.buffer), filled = (y: number) => px.subarray(y * wide, (y + 1) * wide).filter((c) => c >>> 24).length;
    let empty = 0;
    while (empty < tall >> 1 && filled(empty) < wide * 0.6) empty++;
    if (empty >= tall >> 1) return 0;
    for (let y = empty; y < tall; y++) {
      const line = px.subarray(y * wide, (y + 1) * wide), first = line.findIndex((c) => c >>> 24 > 0);
      let last = wide - 1;
      if (first < 0) continue;
      while (!((line[last] ?? 0) >>> 24)) last--;
      line.fill(line[first] ?? 0, 0, first);
      line.fill(line[last] ?? 0, last + 1);
    }
    from.putImageData(image, column, row);
    return empty;
  }

  /** The stretch of a front wall nearest one end that changes least from side to side, for the walls round the corner. Doors, windows and cut corners change too much. */
  private plank(from: Sheet, column: number, row: number, tall: number, turn: number): { from: number; to: number } {
    const near = 16, across = SIDING, px = from.getImageData(turn > 0 ? column : column + 16 - near, row, near, tall).data, step = Array.from({ length: near }, (_, x) => {
      let sum = 0;
      for (let y = 2; y < tall - 2 && x + 1 < near; y++) for (let k = 0; k < 4; k++) sum += Math.abs((px[(y * near + x) * 4 + k] ?? 0) - (px[(y * near + x + 1) * 4 + k] ?? 0));
      return sum;
    });
    let best = 0, least = Infinity;
    for (let x = 1; x + across < near; x++) { const cost = step.slice(x, x + across).reduce((a, b) => a + b, 0) * (1 + (turn > 0 ? x : near - across - x) * 0.03); if (cost < least) { least = cost; best = x; } }
    // Where every stretch is busy, one line of dots carried along the wall reads as siding. The pattern itself would read as a smear.
    const width = least / (across * Math.max(1, tall)) > BUSY ? 0.5 : across, start = (turn > 0 ? 0 : 16 - near) + best;
    return turn > 0 ? { from: start / 16, to: (start + width) / 16 } : { from: (start + width) / 16, to: start / 16 };
  }

  /** Machinery painted on a big roof is lifted off to stand by itself, and the tiles beside it close the gap. */
  private unbolt(from: Sheet, column: number, row: number, wide: number, tall: number): { px: Uint32Array; wide: number; tall: number; at: number; down: number } | null {
    const image = from.getImageData(column, row, wide, tall), px = new Uint32Array(image.data.buffer), metal = (c: number) => { const r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255; return c >>> 24 && b >= r && b >= g && r + g + b > 300 && r + g + b < 740; };
    const spans = Array.from({ length: tall }, (_, y) => { const on = Array.from({ length: wide }, (_, x) => x).filter((x) => metal(px[y * wide + x] ?? 0) && x > 3 && x < wide - 3); return on.length > 5 ? [Math.max(0, (on[0] ?? 0) - 1), Math.min(wide - 1, (on[on.length - 1] ?? 0) + 1)] as const : null; }), used = spans.flatMap((s, y) => (s ? [y] : []));
    const first = Math.min(...spans.map((s) => s?.[0] ?? wide)), last = Math.max(...spans.map((s) => s?.[1] ?? 0)), down = used[0] ?? 0, high = (used[used.length - 1] ?? 0) - down + 2, across = last - first + 1;
    if (used.length < 20 || across > 52) return null;
    const cut = new Uint32Array(across * high), step = last + 48 < wide ? 48 : -48;
    for (let y = down; y < down + high && y < tall; y++) {
      const span = spans[y] ?? spans[y - 1];
      if (!span) continue;
      for (let x = span[0]; x <= span[1]; x++) { cut[(y - down) * across + x - first] = px[y * wide + x] ?? 0; px[y * wide + x] = px[y * wide + x + step] ?? 0; }
    }
    from.putImageData(image, column, row);
    return { px: cut, wide: across, tall: high, at: first, down: down + high };
  }

  /** A porch can begin partway across a square. Only what the artwork carries down in front of the wall comes forward, and the rest of the square stays in the wall. */
  private part(c: Blueprint['houses'][number][number], by: number, left: boolean, right: boolean, front: number): { c: typeof c; x: number; to: number; by: number }[] {
    const whole = { c, x: c.x, to: c.x + 1, by }, { plan, sheet } = this;
    if (!by || !sheet || !(left || right)) return [whole];
    const column = (c.x - plan.left) * 16, row = (front - plan.top) * 16, foot = sheet.getImageData(column, row, 16, by * 16), all = new Uint32Array(foot.data.buffer);
    // In a paved town the same squares carry the paving around the porch, which would stand up with it.
    if (all.every((v) => v >>> 24)) {
      const size = 16 * FINE, below = plan.ground.getContext('2d')?.getImageData(column * FINE, (c.end - plan.top) * size, size, size);
      // Stone walls share colours with the ground in front of them. Anything also found higher up belongs to the building.
      const own = new Set(new Uint32Array(sheet.getImageData(column, row - 16, 16, 16).data.buffer)), paving = new Set([...new Uint32Array(below ? below.data.buffer : new ArrayBuffer(0))].filter((v) => !own.has(v)));
      if (unpave(all, 16, paving)) sheet.putImageData(foot, column, row);
    }
    const px = all.subarray(8 * 16), { from, to } = porch(px, 16, left, right);
    // What is left beside the porch is the ledge along the foot of the wall. The rest of that ledge lies on the ground, so this joins it.
    const floor = plan.ground.getContext('2d');
    if (floor) all.forEach((v, i) => {
      const dot = i % 16;
      if (!(v >>> 24) || (dot >= from && dot < to)) return;
      floor.fillStyle = `rgb(${v & 255} ${(v >>> 8) & 255} ${(v >>> 16) & 255})`;
      floor.fillRect((column + dot) * FINE, (row + Math.floor(i / 16)) * FINE, FINE, FINE);
    });
    return [{ ...whole, to: c.x + from / 16, by: 0 }, { ...whole, x: c.x + from / 16, to: c.x + to / 16 }, { ...whole, x: c.x + to / 16, by: 0 }].filter((p) => p.to > p.x);
  }

  /** Where the artwork of a piece really ends. Some stop halfway down their last square, and would hang above the ground. */
  private sole(x: number, to: number, end: number): number {
    const { left, top } = this.plan, wide = Math.round((to - x) * 16), px = this.sheet?.getImageData(Math.round((x - left) * 16), (end - 1 - top) * 16, wide, 16).data;
    if (!px) return end;
    let last = 16;
    while (last > 1 && Array.from({ length: wide }, (_, c) => px[((last - 1) * wide + c) * 4 + 3]).every((a) => !a)) last--;
    return end - 1 + last / 16;
  }

  /** Every upright piece of a building's front: how far forward it stands, and the rows of artwork on it. `open` is how many rows under it are a way through. `npm run check:buildings` looks for faults in these. */
  faces(house: Blueprint['houses'][number]): { c: Blueprint['houses'][number][number]; x: number; to: number; by: number; sill: number; end: number; open: number }[] {
    const { front, out, brink } = frontage(house), stands = (c: typeof house[number]) => c.end >= front;
    return house.flatMap((c, n) => this.part(c, out(c), out(house[n - 1]) < out(c), out(house[n + 1]) < out(c), front))
      .map((p) => {
        const n = house.indexOf(p.c), arch = !stands(p.c) && house.slice(0, n).some(stands) && house.slice(n + 1).some(stands);
        const sill = p.by ? brink(p.c) : Math.min(brink(p.c), p.c.eaves), sole = p.by ? this.sole(p.x, p.to, p.c.end) : 0;
        // A short wall keeps its last row, or what is left of it would be stretched.
        return { ...p, sill, end: p.by ? sole - sill < LEAST ? p.c.end : sole : Math.min(p.c.end, front), open: arch ? front - p.c.end : 0 };
      });
  }

  private *build(): Generator<undefined, void, undefined> {
    const { left, top, wide, tall, upright, houses } = this.plan, map = texture(upright, true), glow = texture(yield* this.panes(), true), u = (x: number) => (x - left) / wide, v = (row: number) => 1 - (row - top) / tall;
    for (const house of houses) {
      yield;
      const first = house[0], last = house[house.length - 1], shell = new Shell();
      if (!first || !last) continue;
      const middle = (first.x + last.x + 1) / 2, start = Math.min(...house.map((c) => c.top)), { front, eaves, storeys, out, brink } = frontage(house), high = WALL + storeys * STOREY, deep = Math.max(1.5, front - start - 0.4), rows = Math.max(1, eaves - start), pen = this.sheet, upper = pen && this.storey(pen, (first.x - left) * 16, (start - top) * 16, house.length * 16, Math.floor(rows * 16)), empty = pen && !upper ? this.tile(pen, (first.x - left) * 16, (start - top) * 16, house.length * 16, Math.floor(rows * 16)) / 16 : 0, crest = start + (eaves - start < 1 ? 0.06 : upper ? upper.shoulder / 16 : empty), rise = upper ? 1.15 : Math.min(2, (rows - empty) * (house.length > 6 ? 0.42 : 0.56));
      const ridge = front - deep * 0.76, back = front - deep, lip = front + 0.34, eave = high - 0.12, spread = (x: number) => middle + (x - middle) * 1.06;
      const machine = pen && house.length > 6 && this.unbolt(pen, (first.x - left) * 16, (start - top) * 16, house.length * 16, Math.floor(rows * 16));
      yield;
      const body = new Group();
      if (machine) {
        const t = 1 - machine.down / (rows * 16), metal = new Shell();
        thicken(metal, machine.px, machine.wide, machine.tall, first.x + machine.at / 16, eave + (high + rise - eave) * t - 0.12, lip + (ridge - lip) * t, 0.9);
        body.add(new Mesh(metal.geometry(), surface({ vertexColors: true, side: FrontSide })));
      }
      const parts = this.faces(house);
      for (const [n, { x, to, by, sill, end, open }] of parts.entries()) {
        const face = front + by, edge = lip + by, foot = high * open / (end + open - sill);
        shell.quad([[x, foot, face], [to, foot, face], [to, high, face], [x, high, face]], [[u(x), v(end)], [u(to), v(end)], [u(to), v(sill)], [u(x), v(sill)]]);
        const a = spread(x), b = spread(to), under = v(sill + 0.02), over = v(crest);
        shell.quad([[a, eave, edge], [b, eave, edge], [b, high + rise, ridge], [a, high + rise, ridge]], [[u(x), under], [u(to), under], [u(to), over], [u(x), over]]);
        // Only as wide as the walls: past them its unlit underside would show as a black flap.
        shell.quad([[to, eave, back - 0.05], [x, eave, back - 0.05], [x, high + rise - 0.02, ridge], [to, high + rise - 0.02, ridge]], [[u(to), v(sill - by + 0.02)], [u(x), v(sill - by + 0.02)], [u(x), v(crest + 1)], [u(to), v(crest + 1)]], 0.8);
        // The edge of the roof, with a thin dark line of its own underneath.
        const dark = v(sill - 0.02), light = v(sill - 0.1);
        shell.quad([[a, eave - 0.14, edge], [b, eave - 0.14, edge], [b, eave, edge], [a, eave, edge]], [[u(x), dark], [u(to), dark], [u(to), light], [u(x), light]], 0.7);
        shell.quad([[a, eave - 0.14, edge], [a, eave - 0.14, face], [b, eave - 0.14, face], [b, eave - 0.14, edge]], [[u(x), dark], [u(x), dark], [u(to), dark], [u(to), dark]], 0.45);
        // A doorway that stands forward has walls and a roof of its own down both sides.
        for (const [beside, at, over2, inner] of [[parts[n - 1], x, a, x + Math.min(0.2, (to - x) / 2)], [parts[n + 1], to, b, to - Math.min(0.2, (to - x) / 2)]] as const) {
          const near = front + (beside?.by ?? 0);
          if (!beside || near >= face) continue;
          shell.quad([[at, 0, near], [at, 0, face], [at, high, face], [at, high, near]], [[u(inner), v(end)], [u(inner), v(end)], [u(inner), v(sill)], [u(inner), v(sill)]], 0.8);
          shell.quad([[over2, eave - 0.14, lip + (beside?.by ?? 0)], [over2, eave - 0.14, edge], [over2, high + rise, ridge], [over2, high + rise, ridge]], [[u(inner), light], [u(inner), light], [u(inner), light], [u(inner), light]], 0.75);
        }
      }
      for (const [edge, own, turn] of [[first.x + 0.08, first, 1], [last.x + 0.92, last, -1]] as const) {
        const brow = front + out(own), sill = brink(own), plank = pen ? this.plank(pen, (own.x - left) * 16, (sill - top) * 16, Math.max(8, Math.floor((own.end - sill) * 16)), turn) : { from: turn > 0 ? 0.2 : 0.8, to: 0.5 }, inner = own.x + plank.from, outer = own.x + plank.to, peak = high + rise - 0.08;
        const slope = (z: number) => (z > ridge ? high + (peak - high) * (brow - z) / (brow - ridge) : high + (peak - high) * (z - back) / (ridge - back));
        for (let z = brow; z > back + 0.01; z -= SIDING / 16) {
          const far = Math.max(back, z - SIDING / 16), points: [number, number, number][] = [[edge, 0, far], [edge, 0, z], [edge, high, z], [edge, high, far]], edges: [number, number][] = [[u(inner), v(own.end)], [u(outer), v(own.end)], [u(outer), v(sill)], [u(inner), v(sill)]];
          shell.quad(turn > 0 ? points : [...points].reverse(), turn > 0 ? edges : [...edges].reverse(), 0.86);
        }
        // The boards go on up to the roof, cut along its slope.
        const cuts = [brow, ...Array.from({ length: Math.ceil(deep + brow - front) }, (_, i) => brow - i - 1).filter((z) => z > back + 0.01), ridge, back].sort((m, n) => n - m), base = own.end - 0.45, topmost = (z: number) => v(Math.max(sill + 0.3, base - (slope(z) - high) * 0.7));
        cuts.slice(1).forEach((far, i) => {
          const z = cuts[i] ?? brow, points: [number, number, number][] = [[edge, high - 0.02, far], [edge, high - 0.02, z], [edge, slope(z), z], [edge, slope(far), far]], edges: [number, number][] = [[u(inner), v(base)], [u(outer), v(base)], [u(outer), topmost(z)], [u(inner), topmost(far)]];
          if (z - far > 0.01) shell.quad(turn > 0 ? points : [...points].reverse(), turn > 0 ? edges : [...edges].reverse(), 0.82);
        });
      }
      if (upper) {
        const col = (px: number) => first.x + px / 16, row = (px: number) => v(start + px / 16), climb = (rows * 16 - upper.wall) / (rows * 16 - upper.shoulder), z = lip + (ridge - lip) * climb, foot = eave + (high + rise - eave) * climb, head = foot + 0.42, peak = head + 0.95, a = spread(col(upper.left)), b = spread(col(upper.right)), l = u(col(upper.left)), r = u(col(upper.right)), over = z + 0.2, top2 = z - (z - back) * 0.72, w0 = a + 0.1, w1 = b - 0.1;
        shell.quad([[w0, foot - 0.05, z], [w1, foot - 0.05, z], [w1, head + 0.08, z], [w0, head + 0.08, z]], [[l, row(upper.wall)], [r, row(upper.wall)], [r, row(upper.roof)], [l, row(upper.roof)]]);
        shell.quad([[a, head, over], [b, head, over], [b, peak, top2], [a, peak, top2]], [[l, row(upper.roof)], [r, row(upper.roof)], [r, row(1)], [l, row(1)]]);
        shell.quad([[b, head, back - 0.2], [a, head, back - 0.2], [a, peak, top2], [b, peak, top2]], [[r, row(upper.shoulder - 1)], [l, row(upper.shoulder - 1)], [l, row(1)], [r, row(1)]], 0.8);
        shell.quad([[a, head - 0.12, over], [b, head - 0.12, over], [b, head, over], [a, head, over]], [[l, row(upper.roof - 0.2)], [r, row(upper.roof - 0.2)], [r, row(upper.roof - 1)], [l, row(upper.roof - 1)]], 0.7);
        for (const [edge, own, turn] of [[w0, first, 1], [w1, last, -1]] as const) {
          const inner = own.x + (turn > 0 ? 0.2 : 0.8), outer = own.x + 0.5, tip = v(eaves + 0.6), low = v(own.end - 0.5), pale: [number, number] = [u((inner + outer) / 2), v(eaves + 0.95)];
          for (let far = z; far > back + 0.01; far -= 1) {
            const next = Math.max(back, far - 1), points: [number, number, number][] = [[edge, eave, next], [edge, eave, far], [edge, head + 0.02, far], [edge, head + 0.02, next]], edges: [number, number][] = [[u(inner), low], [u(outer), low], [u(outer), tip], [u(inner), tip]];
            shell.quad(turn > 0 ? points : points.reverse(), turn > 0 ? edges : edges.reverse(), 0.86);
          }
          shell.quad([[edge, head, z], [edge, peak - 0.07, top2], [edge, head, back], [edge, head, back]], [pale, pale, pale, pale], 0.8);
        }
      }
      body.position.y = this.rise(middle, front + 0.2);
      this.lamps.push(new Vector3(middle, body.position.y + 1.1, front + 0.9));
      const walls = new Mesh(shell.geometry(), this.windows);
      body.add(walls);
      for (const part of body.children) part.castShadow = part.receiveShadow = true;
      this.home(this.owner(middle, front - 0.5)).add(body);
      const glass = surface({ side: DoubleSide, vertexColors: true, alphaTest: 0.01 });
      glass.transparent = true;
      this.made.push(glass);
      this.bodies.push({ body, walls, glass, left: first.x, right: last.x + 1, back: start, front, reach: high * REACH, seen: 1 });
    }
    for (const look of [this.windows, ...this.bodies.map((h) => h.glass)]) { look.map = map; look.emissiveMap = glow; look.emissive = paint(255, 206, 128); }
    this.made.push(map, glow);
  }

  /** A house between the hero and the camera turns to glass, and turns solid again behind them. From afar only a hint of it is left; close by it shows enough not to be walked into. */
  yield(x: number, z: number, dt: number): void {
    for (const h of this.bodies) {
      const hiding = x > h.left - 1.3 && x < h.right + 1.3 && z < h.front - 0.6 && z > h.back - h.reach, to = hiding ? GHOST + (FAINT - GHOST) * smooth(0.6, 2, h.back - z) : 1;
      if (h.seen === to) continue;
      h.seen += (to - h.seen) * (1 - Math.exp(-dt * 7));
      if (Math.abs(h.seen - to) < 0.01) h.seen = to;
      h.walls.material = h.seen < 1 ? h.glass : this.windows;
      if (h.seen < 1) h.glass.opacity = h.seen;
      // A faint house must not leave its shape behind in the shadows, or in the mist and blur.
      h.walls.castShadow = h.glass.depthWrite = h.seen > 0.5;
      for (const part of h.body.children) if (part !== h.walls) part.visible = h.seen > 0.7;
    }
  }
  private readonly bodies: { body: Group; walls: Mesh; /** What it wears while someone stands behind it. */ glass: ReturnType<typeof surface>; left: number; right: number; back: number; front: number; /** How far behind it someone can still be hidden. */ reach: number; seen: number }[] = [];

  /** The blue glass in the walls, white on black. */
  private *panes(): Generator<undefined, HTMLCanvasElement, undefined> {
    const { upright, houses, top, left } = this.plan, to = Object.assign(document.createElement('canvas'), { width: upright.width, height: upright.height }), g = to.getContext('2d', { willReadFrequently: true }), from = this.sheet;
    if (!g || !from) return to;
    g.fillStyle = '#000';
    g.fillRect(0, 0, to.width, to.height);
    for (const [n, { x, eaves, end }] of houses.flat().entries()) {
      if (n % 8 === 7) yield;
      const image = from.getImageData((x - left) * 16, (eaves - top) * 16, 16, (end - eaves) * 16), px = image.data;
      for (let i = 0; i < px.length; i += 4) { const r = px[i] ?? 0, gr = px[i + 1] ?? 0, b = px[i + 2] ?? 0, on = b > 130 && b > r * 1.35 && b > gr * 0.9 ? 255 : 0; px[i] = px[i + 1] = px[i + 2] = on; px[i + 3] = 255; }
      g.putImageData(image, (x - left) * 16, (eaves - top) * 16);
    }
    return to;
  }

  /** Signs, letterboxes and fences: the game's own pixels, given thickness. */
  private *stand(): Generator<undefined, void, undefined> {
    const { props, left, top } = this.plan, from = this.sheet;
    let shell = new Shell(), held = '';
    if (!from) return;
    const face: Face = (points, ink, shade) => {
      const tone = paint(ink & 255, (ink >> 8) & 255, (ink >> 16) & 255), { colour } = shell;
      shell.quad(points, []);
      for (let k = colour.length - 12; k < colour.length; k += 3) { colour[k] = tone.r * shade; colour[k + 1] = tone.g * shade; colour[k + 2] = tone.b * shade; }
    };
    const block = ({ x, end }: typeof props[number]) => `${this.owner(x, end - 1)}:${Math.floor(x / CHUNK)}:${Math.floor(end / CHUNK)}`;
    for (const [n, prop] of [...props].sort((a, b) => block(a).localeCompare(block(b))).entries()) {
      const { x, top: row, end, hedge: green, rail: bars } = prop, next = block(prop);
      if (next !== held) { this.raise(shell, held); shell = new Shell(); held = next; }
      if (green || n % 6 === 5) yield;
      if (shell.index.length > MOST_CORNERS) { this.raise(shell, held); shell = new Shell(); yield; }
      const floor = (z: number) => this.heightAt(x + 0.5, z);
      if (green) {
        const tall = (end - row) * 16, px = new Uint32Array(from.getImageData((x - left) * 16 - 1, (row - top) * 16, 18, tall).data.buffer);
        hedge(face, (c, r) => px[r * 18 + c] ?? 0, tall, x, row, floor);
        continue;
      }
      if (bars?.bar) {
        const px = new Uint32Array(from.getImageData((x - left) * 16, (row - top) * 16, 16, 16).data.buffer), tone = px[8 * 16 + ((bars.bar[0] + bars.bar[1]) >> 1)] ?? 0;
        if (bars.on || bars.alone) rail(face, bars.bar, tone, x, row, bars.on ? end + 0.65 : end, floor);
        if (bars.alone) continue;
      }
      const tall = (end - row) * 16, px = new Uint32Array(from.getImageData((x - left) * 16, (row - top) * 16, 16, tall).data.buffer);
      thicken(shell, px, 16, tall, x, this.heightAt(x + 0.5, end - 0.5), end - 0.35, 0.26);
    }
    yield;
    this.raise(shell, held);
  }

  private raise(shell: Shell, block: string): void {
    if (!shell.index.length) return;
    const mesh = new Mesh(shell.geometry(), surface({ vertexColors: true, side: FrontSide, thins: true }));
    mesh.castShadow = mesh.receiveShadow = true;
    this.home(parseInt(block, 10)).add(mesh);
  }

  private scenery(): Planting[] {
    const out: Planting[] = [], white = paint(255, 255, 255);
    let random = scatter(41);
    const warm = () => { const l = 0.86 + random() * 0.28; return white.clone().setRGB(l * (0.94 + random() * 0.14), l, l * 0.95); };
    const put = (shape: string, x: number, z: number, wide: number, tall: number, tone = warm(), sink = FOOT) => out.push({ shape, x, y: this.heightAt(x, z) - sink, z, turn: CARDS.has(shape) ? 0 : random() * 6.3, wide, tall, tone });
    for (const { kind, x, z } of this.plan.plants) {
      random = own(x, z);
      if (kind === 'tree') {
        const size = 0.52 + random() * 0.09;
        put(['CommonTree_1', 'CommonTree_2', 'CommonTree_5', 'CommonTree_3'][Math.floor(random() * 3.4)] ?? 'CommonTree_1', x, z, size, size * 0.86, undefined, 0.62);
      } else if (kind === 'sapling') put('CommonTree_5', x, z, 0.32, 0.32, undefined, 0.3);
      else if (kind === 'bush') put('Bush_Common', x, z, 0.62, 0.7);
      else put(kind, x, z + (kind === 'tuft' ? 0.1 : 0.2), 1, 1, white, 0.03);
    }
    return out;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => { if (o instanceof InstancedMesh) { release(o.material); o.dispose(); } else if (o instanceof Mesh) { o.geometry.dispose(); release(o.material); } });
    for (const m of this.made) m.dispose();
  }
}
