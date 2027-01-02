/** What the air carries, as one cloud of points that follows the camera: rain, snow and ash, sand, leaves, fireflies, sunlit dust, cave glints and bubbles, and streaks of wind. */
import { BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector3 } from 'three';
import { scatter } from './paint3d';

export type Surroundings = 'field' | 'room' | 'cave' | 'deep';
export interface Weathered { rain: number; snow: number; ash: number; sand: number; lamp: number; calm: number }
const COUNT = [900, 420, 420, 70, 40, 60, 46, 70, 90] as const, WISPS = 9;
const enum Kind { Rain, Flakes, Sand, Leaves, Fireflies, Dust, Glints, Bubbles, Splashes }

export class Motes {
  private readonly uniforms = { time: { value: 0 }, middle: { value: new Vector3() }, amount: { value: new Float32Array(COUNT.length) }, tall: { value: 1 }, grey: { value: 0 }, wind: { value: 0 }, glint: { value: new Vector3(0.8, 1.1, 1.8) }, rising: { value: 0 } };
  /** The colour of what glitters in a place with a mood of its own. */
  spark: { glow: readonly [number, number, number]; pool?: 'lava' | 'water' } | null = null;
  readonly points: Points;
  readonly wisps: Mesh;

  constructor() {
    const random = scatter(23), spots: number[] = [], kinds: number[] = [];
    COUNT.forEach((n, kind) => { for (let i = 0; i < n; i++) { spots.push(random(), random(), random()); kinds.push(kind); } });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(spots), 3));
    g.setAttribute('kind', new BufferAttribute(Float32Array.from(kinds), 1));
    this.points = new Points(g, new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true,
      vertexShader: `attribute float kind; uniform float time, tall, grey, rising; uniform vec3 glint; uniform vec3 middle; uniform float amount[${COUNT.length}]; varying vec4 tint; varying float form, spin;
        void main() {
          int k = int(kind + 0.5); float own = fract(position.x * 91.7 + position.y * 37.3), strength = amount[k];
          vec3 box = k < 3 ? vec3(28.0, 11.0, 22.0) : k == 8 ? vec3(26.0, 0.0, 18.0) : vec3(24.0, 4.8, 16.0), p = position * box;
          float gust = 0.75 + 0.5 * sin(time * 0.8 + position.z * 3.0);
          if (k == 0) p += vec3(-2.4, -17.0, 0.0) * time * (0.85 + own * 0.3);
          else if (k == 1) p += vec3(sin(time * 0.8 + own * 20.0) * 0.6 + time * 0.25, -mix(1.7, 0.95, grey) * time * (0.7 + own * 0.6), cos(time * 0.6 + own * 9.0) * 0.4);
          else if (k == 2) p += vec3(9.0 * time * (0.8 + own * 0.5), sin(time * 2.0 + own * 20.0) * 0.3, 1.2 * time);
          else if (k == 3) p += vec3(2.5 * time * (0.7 + own * 0.7), -0.38 * time + sin(time * 1.9 + own * 20.0) * 0.45, 0.6 * time + cos(time * 1.3 + own * 14.0) * 0.4);
          else if (k == 6) p += vec3(sin(time * 0.2 + own * 30.0) * 0.4, mix(-0.12, 0.9 + own * 0.8, rising) * time, 0.0);
          else if (k == 7) p += vec3(sin(time * 1.6 + own * 30.0) * 0.25, 1.1 * time * (0.6 + own * 0.8), 0.0);
          else if (k == 8) p += vec3(floor(time * 1.7 + own) * 7.31, 0.0, floor(time * 1.7 + own) * 3.77);
          else p += vec3(sin(time * 0.4 + own * 30.0), sin(time * 0.7 + own * 11.0) * 0.4, cos(time * 0.33 + own * 17.0));
          vec3 low = middle - vec3(box.x * 0.5, k < 2 ? 0.5 : -0.05, box.z * 0.62), at = low + mod(p - low, max(box, vec3(0.001)));
          if (k == 8) at.y = middle.y - 0.5;
          vec4 seen = viewMatrix * vec4(at, 1.0);
          float life = fract(time * 1.7 + own), pulse = k == 4 ? pow(max(0.0, sin(time * 1.6 * (0.6 + own) + own * 40.0)), 2.0) : k == 6 ? pow(max(0.0, sin(time * 0.9 + own * 50.0)), 6.0) : k == 8 ? 1.0 - life : 1.0;
          vec3 leaf = own < 0.4 ? vec3(0.3, 0.56, 0.1) : own < 0.7 ? vec3(0.62, 0.72, 0.16) : own < 0.88 ? vec3(0.85, 0.56, 0.12) : vec3(1.0, 0.72, 0.8);
          vec4 c = k == 0 ? vec4(0.62, 0.74, 0.95, 0.34) : k == 1 ? vec4(mix(vec3(1.0), vec3(0.46, 0.44, 0.45), grey), 0.9) : k == 2 ? vec4(0.86, 0.68, 0.4, 0.55) : k == 3 ? vec4(leaf, 1.0) : k == 4 ? vec4(3.6, 4.4, 1.0, 0.0) * pulse : k == 5 ? vec4(0.9, 0.8, 0.55, 0.0) * 0.5 : k == 6 ? vec4(glint, 0.0) * pulse : k == 7 ? vec4(0.5, 0.78, 0.95, 0.35) : vec4(0.75, 0.86, 1.0, 0.5) * pulse;
          float a = clamp(strength * 1.6 - own * 0.6, 0.0, 1.0);
          tint = vec4(c.rgb * (c.a == 0.0 ? a : c.a * a), c.a * a);
          form = kind; spin = time * (2.0 + own * 4.0) + own * 20.0; gl_Position = projectionMatrix * seen;
          float size = k == 0 ? 0.55 : k == 1 ? mix(0.085, 0.07, grey) : k == 2 ? 0.16 : k == 3 ? 0.17 : k == 4 ? 0.2 : k == 5 ? 0.045 : k == 6 ? 0.12 : k == 7 ? 0.06 + own * 0.09 : 0.08 + life * 0.22;
          gl_PointSize = a <= 0.0 ? 0.0 : size * projectionMatrix[1][1] * tall * 0.5 / -seen.z;
        }`,
      fragmentShader: `varying vec4 tint; varying float form, spin;
        void main() { vec2 p = gl_PointCoord - 0.5; float on; int k = int(form + 0.5);
          if (k == 0) on = smoothstep(0.035, 0.0, abs(p.x - p.y * -0.14)) * (0.5 - abs(p.y)) * 2.0;
          else if (k == 1) on = smoothstep(0.5, 0.3, length(p));
          else if (k == 2) on = smoothstep(0.09, 0.0, abs(p.y)) * (0.5 - abs(p.x)) * 2.0;
          else if (k == 3) { float s = sin(spin * 0.6), c = cos(spin * 0.6); vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c); q.y *= 1.5 + 1.8 * abs(sin(spin)); on = step(length(vec2(q.x, abs(q.y) + 0.22)), 0.42); }
          else if (k == 7) { float r = length(p); on = smoothstep(0.5, 0.44, r) * (0.25 + smoothstep(0.28, 0.44, r)) + step(length(p + vec2(0.14, 0.16)), 0.08); }
          else if (k == 8) { float r = length(vec2(p.x, p.y * 2.2)); on = smoothstep(0.5, 0.42, r) * smoothstep(0.28, 0.4, r); }
          else on = pow(max(0.0, 1.0 - length(p) * 2.0), 2.0);
          if (on <= 0.0) discard; gl_FragColor = tint * on; }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.wisps = this.streaks(random);
  }

  /** Thin white strokes that curl through the air when the wind picks up. */
  private streaks(random: () => number): Mesh {
    const g = new InstancedBufferGeometry(), steps = 72, along: number[] = [], index: number[] = [];
    for (let i = 0; i <= steps; i++) for (const side of [-1, 1]) along.push(i / steps, side, 0);
    for (let i = 0; i < steps; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', new BufferAttribute(Float32Array.from(along), 3));
    g.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: WISPS * 4 }, random), 4));
    g.setIndex(index);
    g.instanceCount = WISPS;
    const mesh = new Mesh(g, new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: `attribute vec4 seed; uniform float time, wind; uniform vec3 middle; varying float on;
        vec3 path(float u) {
          float loop = step(0.55, seed.w) * smoothstep(0.25, 0.85, u) * 6.283;
          return vec3(u * 6.0 + sin(loop) * 0.55, sin(u * 5.0 + seed.x * 9.0) * 0.22 + (1.0 - cos(loop)) * 0.45, sin(u * 3.0 + seed.y * 7.0) * 0.3);
        }
        void main() {
          float span = 3.4 + seed.z * 3.0, turn = floor(time / span + seed.x), t = fract(time / span + seed.x), u = position.x;
          vec3 base = middle + vec3((fract(seed.y * 7.0 + turn * 0.37) - 0.62) * 20.0, 0.7 + seed.z * 2.6, (fract(seed.w * 5.0 + turn * 0.61) - 0.62) * 13.0);
          vec3 a = base + path(u), b = base + path(u + 0.02);
          vec4 p = viewMatrix * vec4(a, 1.0), q = viewMatrix * vec4(b, 1.0); vec2 way = normalize(q.xy - p.xy + 0.0001);
          float head = t * 1.7, trail = smoothstep(head - 0.62, head - 0.2, u) * (1.0 - smoothstep(head - 0.04, head, u));
          p.xy += vec2(-way.y, way.x) * position.y * 0.026 * trail;
          on = trail * wind; gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: 'varying float on; void main() { if (on < 0.01) discard; gl_FragColor = vec4(vec3(1.0), on * 0.62); }',
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    return mesh;
  }

  /** `leafy` is false where nothing grows, so no leaves blow through a desert or a crater. */
  update(time: number, middle: Vector3, tall: number, air: Weathered, place: Surroundings, leafy = true, calmer = false): void {
    const { uniforms: u } = this, out = place === 'field', day = 1 - air.lamp, set = (kind: Kind, v: number) => { u.amount.value[kind] = v; };
    u.time.value = time;
    u.middle.value.copy(middle);
    u.tall.value = tall;
    u.grey.value = air.ash > air.snow ? 1 : 0;
    set(Kind.Rain, out ? air.rain : 0);
    set(Kind.Splashes, out ? air.rain * 0.8 : 0);
    set(Kind.Flakes, out ? Math.max(air.snow, air.ash) : 0);
    set(Kind.Sand, out ? air.sand : 0);
    set(Kind.Leaves, out && leafy ? (0.45 + 0.55 * day) * (1 - air.sand) * (0.5 + air.calm * 0.5) : 0);
    set(Kind.Fireflies, out && leafy ? Math.max(0, air.lamp - 0.35) * 1.5 * air.calm : 0);
    set(Kind.Dust, out ? air.calm * day : place === 'room' ? 0.4 : 0);
    set(Kind.Glints, place === 'cave' || this.spark ? 1 : 0);
    const [r, g, b] = this.spark?.glow ?? [88, 120, 200];
    u.glint.value.set((r / 110) ** 1.6, (g / 110) ** 1.6, (b / 110) ** 1.6);
    u.rising.value = this.spark?.pool === 'lava' ? 1 : 0;
    set(Kind.Bubbles, place === 'deep' ? 1 : 0);
    u.wind.value = out ? Math.min(1, 0.55 + air.rain * 0.3 + air.sand * 0.45) * (0.5 + day * 0.5) : 0;
    if (calmer) u.wind.value *= 0.5;
    this.wisps.visible = u.wind.value > 0;
  }
}
