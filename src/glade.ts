/** The battlefield: a clearing in the woods with a real sky, seen from the fighters' own height. */
import { BackSide, BufferAttribute, CanvasTexture, CircleGeometry, Color, Group, Mesh, type MeshLambertMaterial, NearestFilter, PlaneGeometry, RepeatWrapping, SRGBColorSpace, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { Place } from './arena';
import { CARDS, type Planting, dress, plant, tones } from './land';
import type { Nature } from './nature';
import { LAWN, SPOTS, paint, release, scatter, shared, smooth, surface } from './paint3d';
import { rock } from './rocks';
import type { Blueprint } from './world';

/** Where the game stands the two Pokemon, on this ground. */
export const FIGHTERS = [{ x: -0.87, z: -3.2, wide: 1.45 }, { x: 3.29, z: -9.94, wide: 2.3 }] as const;
const SIZE = 60, OCEAN = 180, DISC = 10.5, BELOW = -5.2;
/** Ground with no lawn. `summit` is the top of a tower or a peak, with clouds below it. */
export interface Bare { kind: 'open' | 'shore' | 'summit'; place: Place }
/** The game's own square laid at two sizes and broken up by worn patches, so it does not read as a pattern. */
const WORN = `vec2 where = floor(vSpot * 18.0) / 18.0;
float worn = leafy(where * vec2(0.55, 0.8)) * 0.6 + leafy(where * 2.3) * 0.4;
vec3 near = texture2D(map, vMapUv).rgb, broad = texture2D(map, vMapUv * 0.27 + 0.31).rgb;
diffuseColor.rgb = mix(near, broad, smoothstep(0.35, 0.65, worn)) * mix(0.6, 1.0, smoothstep(0.25, 0.6, worn)) * 0.76;`;
/** The game's own water, drifting, with slow swells across it and crests that catch the light. */
const SEA = `vec2 where = floor(vSpot * 16.0) / 16.0;
vec4 tile = texture2D(map, vMapUv + vec2(sin(time * 0.5 + where.y * 0.7) * 0.18, time * 0.12));
float swell = leafy(where * vec2(0.22, 0.6) + vec2(time * 0.16, time * 0.3)), crest = leafy(where * vec2(0.9, 3.4) + vec2(-time * 0.3, time * 0.55));
diffuseColor.rgb = tile.rgb * mix(0.5, 1.08, swell) + vec3(0.3, 0.5, 0.62) * smoothstep(0.74, 0.86, crest) * swell;`;
const SOIL = `#include <map_fragment>
vec2 where = floor(vSpot * 22.0) / 22.0;
float grain = leafy(where * 7.0), edge = vBare + (grain - 0.5) * 0.3;
vec3 grass = sunlit(diffuseColor.rgb) * vec3(0.98, 0.7, 0.3), earth = texture2D(soil, vMapUv).rgb * vec3(0.6, 0.41, 0.22);
diffuseColor.rgb = mix(grass, earth, smoothstep(0.46, 0.54, edge)) * (1.0 - 0.6 * smoothstep(0.3, 0.44, edge) * (1.0 - smoothstep(0.5, 0.6, edge)));
float pool = leafy(where * vec2(0.42, 0.62) + 3.7) * 0.62 + leafy(where * vec2(1.3, 1.9)) * 0.26 + grain * 0.12;
diffuseColor.rgb *= mix(1.0, mix(0.2, 1.0, smoothstep(0.42, 0.54, pool)), dapple);`;

/** Bare ground. The pattern comes from where each point lies, so the ground may be any shape. */
export function worn(map: CanvasTexture): MeshLambertMaterial {
  const look = surface({ map });
  look.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vSpot;\n${SPOTS}`).replace('#include <map_fragment>', WORN);
  };
  look.customProgramCacheKey = () => 'worn ground';
  return look;
}

export class Glade {
  readonly group = new Group();
  readonly sky = { high: { value: new Color() }, low: { value: new Color() }, sun: { value: new Vector3() }, glow: { value: new Color() }, time: { value: 0 }, clouds: { value: 1 }, night: { value: 0 } };
  /** How strongly sun and leaf shade break up the ground. */
  readonly dapple = { value: 1 };
  private readonly made: { dispose(): void }[] = [];

  /** With `sea`, a picture of the water the hero is swimming in, the fight is out on open water. */
  constructor(plan: Blueprint | null, nature: Nature, sea: HTMLCanvasElement | null = null, private readonly bare: Bare | null = null) {
    if (sea) { this.heavens(); this.water(sea); return; }
    if (bare) { this.open(bare); if (!bare.place.tree || bare.kind === 'summit') return; }
    if (!plan) return;
    const colour = tones(plan.tree), shapes = dress(nature, colour, plan);
    if (!bare) { this.heavens(); this.floor(plan); }
    // Planting pauses between blocks for the outdoors. A battle needs it all at once.
    Array.from(plant(this.group, this.growth(), shapes, nature.leaf, colour.wood));
    for (const [name, parts] of shapes) for (const [i, p] of parts.entries()) if (p.geometry !== nature.models.get(name)?.[i]?.geometry) this.made.push(p.geometry, ...(p.picture ? [p.picture] : []));
  }

  private rise(x: number, z: number): number { return smooth(13, 27, Math.hypot(x, z)) * (3.2 + Math.sin(x * 0.31) * 1.3 + Math.sin(z * 0.27 + x * 0.12)) + Math.sin(x * 0.7) * Math.sin(z * 0.6) * 0.05; }

  private worn(x: number, z: number): number { return Math.max(...FIGHTERS.map((f) => 1 - smooth(0.62, 1.12, Math.hypot((x - f.x) / f.wide, (z - f.z) / (f.wide * 0.72)) + Math.sin(x * 5 + z * 3) * 0.06))); }

  /** Sand, rock or ash under the same sky, with stones of the place's own colour around it. */
  private open({ kind, place: { floor, surf } }: Bare): void {
    this.heavens();
    const map = new CanvasTexture(floor), high = kind === 'summit', g = high ? new CircleGeometry(DISC, 48) : new PlaneGeometry(SIZE, SIZE, 120, 120), random = scatter(61), tone = this.average(floor);
    map.colorSpace = SRGBColorSpace;
    map.magFilter = NearestFilter;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(high ? DISC * 2 : SIZE, high ? DISC * 2 : SIZE);
    map.anisotropy = 8;
    this.made.push(map);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, high ? BELOW : -SIZE / 2 + 6);
    const p = g.getAttribute('position') as BufferAttribute;
    if (!high) for (let i = 0; i < p.count; i++) p.setY(i, this.lie(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const mesh = new Mesh(g, worn(map)), put = (shape: 'cliff' | 'stone' | 'tooth', x: number, y: number, z: number, wide: number, tall: number, shade: number) => this.group.add(rock({ shape, x, y, z, wide, tall, turn: random() * 6 }, tone.clone().multiplyScalar(shade)));
    mesh.receiveShadow = true;
    this.group.add(mesh);
    if (high) {
      for (let n = 0; n < 24; n++) { const a = (n / 24) * Math.PI * 2, tall = 0.3 + random() ** 2 * 0.7; put('stone', Math.cos(a) * (DISC - 0.3), tall * 0.3, BELOW + Math.sin(a) * (DISC - 0.3), 0.7 + random() * 0.7, tall, 0.55 + random() * 0.3); }
      this.cloudSea();
      return;
    }
    if (surf) this.water(surf, -0.34);
    for (let n = 0; n < 30 && kind === 'open'; n++) { const x = (n - 14.5) * 2.1 + random(); put('cliff', x, 0.2 + random(), -23 - random() * 5, 2.2 + random() * 1.6, 1.6 + random() * 2.6, 0.5 + random() * 0.25); }
    for (let n = 0; n < 22; n++) { const x = (n % 2 ? 1 : -1) * (6.5 + random() * 11), z = -5 - random() * 11; put('stone', x, this.lie(x, z) + 0.05, z, 0.25 + random() * 0.7, 0.2 + random() * 0.55, 0.65 + random() * 0.25); }
  }

  /** Low dunes, which sink into the sea on a beach. */
  private lie(x: number, z: number): number {
    const calm = smooth(4, 11, Math.hypot(x - 1, z + 6)), dune = (Math.sin(x * 0.42 + z * 0.25) + Math.sin(z * 0.55 - x * 0.14)) * 0.16 * calm;
    return this.bare?.kind === 'shore' ? dune - smooth(-13, -17, z) * 1.2 : dune + smooth(15, 27, Math.hypot(x, z)) * 1.6;
  }

  private average(from: HTMLCanvasElement): Color {
    const d = from.getContext('2d')?.getImageData(0, 0, from.width, from.height).data ?? [], sum = [0, 0, 0], n = Math.max(1, d.length / 4);
    for (let i = 0; i < d.length; i++) if (i % 4 < 3) sum[i % 4] = (sum[i % 4] ?? 0) + (d[i] ?? 0);
    return paint((sum[0] ?? 0) / n, (sum[1] ?? 0) / n, (sum[2] ?? 0) / n);
  }

  /** The tops of clouds, far below a tower. */
  private cloudSea(): void {
    const g = new PlaneGeometry(OCEAN, OCEAN);
    g.rotateX(-Math.PI / 2);
    const m = new Mesh(g, new ShaderMaterial({
      uniforms: this.sky,
      vertexShader: 'varying vec3 at; void main() { vec4 w = modelMatrix * vec4(position, 1.0); at = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 at; uniform vec3 high, low, glow; uniform float time;
        float spot(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float puff(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(spot(i), spot(i + vec2(1, 0)), f.x), mix(spot(i + vec2(0, 1)), spot(i + vec2(1, 1)), f.x), f.y); }
        void main() { vec2 p = at.xz * 0.16 + vec2(time * 0.05, time * 0.012); float n = puff(p) * 0.5 + puff(p * 2.3) * 0.3 + puff(p * 5.1) * 0.2;
          vec3 c = mix(high * 0.55, mix(low, glow, 0.4) * 1.05, smoothstep(0.3, 0.7, n)); gl_FragColor = vec4(mix(c, low, smoothstep(30.0, 85.0, length(at.xz))), 1.0); }`,
    }));
    m.position.y = -3.4;
    this.group.add(m);
    const random = scatter(13), white = surface({ color: '#dfeaf2', emissive: '#5c7488' });
    for (let n = 0; n < 46; n++) {
      const a = Math.PI * (1.02 + (n / 46) * 0.96), far = 24 + random() * 34, puff = new Mesh(new SphereGeometry(1, 10, 8), white), wide = 3 + random() * 5;
      puff.position.set(Math.cos(a) * far, -3.6 + random() * 1.4, Math.sin(a) * far);
      puff.scale.set(wide, 1 + random() * 2.2, wide * 0.7);
      this.group.add(puff);
    }
  }

  private heavens(): void {
    const dome = new Mesh(new SphereGeometry(80, 24, 16), new ShaderMaterial({
      side: BackSide, depthWrite: false, uniforms: this.sky,
      vertexShader: 'varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }',
      fragmentShader: `varying vec3 way; uniform vec3 high, low, sun, glow; uniform float time, clouds, night;
        float spot(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float puff(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(spot(i), spot(i + vec2(1, 0)), f.x), mix(spot(i + vec2(0, 1)), spot(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec3 w = normalize(way); float up = max(0.0, w.y); vec3 c = mix(low, high, pow(min(1.0, up * 2.2), 0.7));
          float near = max(0.0, dot(w, normalize(sun))); c += glow * (pow(near, 700.0) * 9.0 + pow(near, 9.0) * 0.22);
          vec2 p = w.xz / (up + 0.16) * 1.1 + vec2(time * 0.012, 0.0); float n = puff(p) * 0.5 + puff(p * 2.1) * 0.27 + puff(p * 4.3) * 0.15 + puff(p * 9.0) * 0.08;
          float cover = smoothstep(0.5, 0.72, n) * smoothstep(0.01, 0.12, up) * clouds; c = mix(c, mix(low, glow + low * 0.35, 0.5 + 0.3 * smoothstep(0.55, 0.8, n)), cover * 0.85);
          vec2 cell = floor(w.xy / max(0.2, abs(w.z)) * 70.0); c += step(0.985, spot(cell)) * night * smoothstep(0.03, 0.2, up) * (1.0 - cover) * (0.5 + 0.5 * sin(time * 2.0 + spot(cell + 3.0) * 40.0)) * 1.4;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    dome.renderOrder = -1;
    dome.frustumCulled = false;
    this.group.add(dome);
  }

  private water(from: HTMLCanvasElement, level = 0): void {
    const map = new CanvasTexture(from), g = new PlaneGeometry(OCEAN, OCEAN);
    map.colorSpace = SRGBColorSpace;
    map.magFilter = NearestFilter;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(OCEAN, OCEAN);
    map.anisotropy = 8;
    this.made.push(map);
    g.rotateX(-Math.PI / 2);
    const look = surface({ map });
    look.onBeforeCompile = (shader) => {
      shader.uniforms.time = shared.time;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position.xz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nuniform float time; varying vec2 vSpot;\n${SPOTS}`).replace('#include <map_fragment>', SEA);
    };
    look.customProgramCacheKey = () => 'open sea';
    const mesh = new Mesh(g, look);
    mesh.position.y = level;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private floor({ swatches }: Blueprint): void {
    const maps = [swatches.lawn, swatches.path].map((from) => { const t = new CanvasTexture(from); t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(SIZE / 4, SIZE / 4); t.anisotropy = 8; this.made.push(t); return t; }), g = new PlaneGeometry(SIZE, SIZE, 180, 180);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -SIZE / 2 + 6);
    const p = g.getAttribute('position') as BufferAttribute, bare = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) { p.setY(i, this.rise(p.getX(i), p.getZ(i))); bare[i] = this.worn(p.getX(i), p.getZ(i)); }
    g.setAttribute('bare', new BufferAttribute(bare, 1));
    g.computeVertexNormals();
    const look = surface({ map: maps[0] ?? null });
    look.onBeforeCompile = (shader) => {
      shader.uniforms.soil = { value: maps[1] };
      shader.uniforms.dapple = this.dapple;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float bare; varying float vBare; varying vec2 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBare = bare; vSpot = position.xz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D soil; uniform float dapple; varying float vBare; varying vec2 vSpot;\n${LAWN}\n${SPOTS}`).replace('#include <map_fragment>', SOIL);
    };
    look.customProgramCacheKey = () => 'glade';
    const mesh = new Mesh(g, look);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private growth(): Planting[] {
    const out: Planting[] = [], random = scatter(97), white = paint(255, 255, 255);
    const put = (shape: string, x: number, z: number, wide: number, tall: number, tone?: Color, sink = 0.05) => { const l = 0.84 + random() * 0.3; out.push({ shape, x, z, y: (this.bare ? this.lie(x, z) : this.rise(x, z)) - sink, turn: CARDS.has(shape) ? 0 : random() * 6.3, wide, tall, tone: tone ?? white.clone().setRGB(l * 1.02, l, l * 0.94) }); };
    const trees = ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_5'];
    for (let n = 0; n < 190; n++) {
      const a = -0.06 + (n / 190) * (Math.PI + 0.12), far = 15.5 + random() * 11, x = Math.cos(a) * far * 1.15, z = -Math.sin(a) * far - 0.5, size = 0.46 + random() * 0.16;
      if (Math.hypot(x, z) > 14.8) put(trees[n % 4] ?? 'CommonTree_1', x, z, size * 1.25, size, undefined, 0.5);
    }
    for (const [x, z, s] of [[-9.5, -12, 0.62], [12, -14, 0.6], [-9, -7, 0.7]] as const) put('CommonTree_1', x, z, s, s, undefined, 0.2);
    if (this.bare) return out;
    for (let n = 0; n < 260; n++) {
      const x = (random() - 0.5) * 30, z = -1.6 - random() * 18, kind = random(), edge = smooth(5, 11, Math.hypot(x * 0.8, z + 3));
      // The middle of the clearing stays open, so both fighters stand clear of the undergrowth.
      if (Math.hypot((x - 1) / 5.6, (z + 7) / 6.4) < 1) continue;
      if (this.worn(x, z) > 0.02 || FIGHTERS.some((f) => z > f.z - 0.4 && z < f.z + 4 && Math.abs(x - f.x) < f.wide + 0.6)) continue;
      if (kind < 0.05 + edge * 0.12) put('Bush_Common', x, z, 0.5 + random() * 0.4, 0.5 + random() * 0.35);
      else if (kind < 0.3) put('flower', x, z, 0.62, 0.62, white);
      else if (kind < 0.72) for (const [dx, dz] of [[0, 0], [0.6, 0.04], [0.28, 0.4]] as const) put('tuft', x + dx, z + dz, 0.66, 0.6, white);
    }
    return out;
  }

  dispose(): void {
    this.group.traverse((o) => { if (o instanceof Mesh) { if (!('isInstancedMesh' in o)) o.geometry.dispose(); release(o.material); if ('isInstancedMesh' in o) (o as unknown as { dispose(): void }).dispose(); } });
    for (const m of this.made) m.dispose();
  }
}
