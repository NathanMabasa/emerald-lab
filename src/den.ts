/** Where battles indoors, in caves and under the sea take place: the floor and walls of the place itself, seen from the fighters' own height. */
import { CanvasTexture, CircleGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry, RepeatWrapping, RingGeometry, SRGBColorSpace, ShaderMaterial } from 'three';
import type { Place } from './arena';
import { FIGHTERS, worn } from './glade';
import type { Mood } from './moments';
import { paint, release, scatter, shared, surface } from './paint3d';
import { type Rock, rock } from './rocks';

const WIDE = 64, DEEP = 34, BACK = -18, HIGH = 6.6;

export class Den {
  readonly group = new Group();
  readonly tone: Color;
  private readonly made: CanvasTexture[] = [];

  constructor({ floor: plain, wall, terrain }: Place, mood: Mood | null = null) {
    const floor = mood ? this.steeped(plain, mood) : plain;
    this.tone = this.average(floor);
    if (mood) this.tone.lerp(paint(...mood.tint), mood.lean * 0.45);
    const ground = new Mesh(new PlaneGeometry(WIDE, DEEP), terrain === 'cave' ? worn(this.tiled(floor, WIDE, DEEP)) : surface({ map: this.tiled(floor, WIDE, DEEP) }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, BACK + DEEP / 2);
    ground.receiveShadow = true;
    this.group.add(ground);
    if (terrain === 'room') this.wall(wall); else this.rocks();
    if (mood?.pool) this.pool(mood.pool === 'lava');
    this.rings(terrain === 'room');
  }


  /** Molten rock or dark water: a pool round the back and one side of the field, fed by falls down the far wall. */
  private pool(hot: boolean): void {
    const look = new ShaderMaterial({
      transparent: true, side: DoubleSide, uniforms: { time: shared.time, hot: { value: hot ? 1 : 0 } },
      vertexShader: 'varying vec3 at; void main() { vec4 w = modelMatrix * vec4(position, 1.0); at = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 at; uniform float time, hot;
        float spot(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float puff(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(spot(i), spot(i + vec2(1, 0)), f.x), mix(spot(i + vec2(0, 1)), spot(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          bool falls = at.y > 0.05; vec2 p = floor((falls ? vec2(at.x, at.y) : at.xz) * 10.0) / 10.0;
          float back = min(p.y + 17.8, -11.4 - p.y), side = min(-4.6 - p.x, min(p.y + 17.8, -5.4 - p.y)), edge = falls ? 1.0 : max(back, side) + (puff(p * 0.9) - 0.5) * 2.0;
          if (edge < 0.0) discard;
          vec2 run = falls ? p * vec2(3.2, 0.7) + vec2(0.0, time * 0.9) : p * vec2(0.7, 1.4) + vec2(time * 0.12, time * 0.05);
          float flow = puff(run) * 0.6 + puff(run * 2.7 + 4.0) * 0.4;
          vec3 molten = mix(vec3(0.5, 0.04, 0.0), vec3(3.2, 0.9, 0.08), smoothstep(0.32, 0.68, flow)), wet = mix(vec3(0.01, 0.06, 0.24), vec3(0.08, 0.34, 0.8), flow) + vec3(0.5, 0.8, 1.0) * smoothstep(0.68, 0.74, flow);
          gl_FragColor = vec4(mix(wet, molten, hot) * mix(0.25, 1.0, smoothstep(0.0, 0.25, edge)), 1.0); }`,
    });
    const flat = new Mesh(new PlaneGeometry(WIDE, 14), look);
    flat.rotation.x = -Math.PI / 2;
    flat.position.set(0, 0.02, -11.6);
    this.group.add(flat);
    for (const [x, wide] of [[-8.4, 2.1], [-1.2, 0.9], [9.6, 1.5]] as const) {
      const fall = new Mesh(new PlaneGeometry(wide, 9), look);
      fall.position.set(x, 4.5, -13.6);
      this.group.add(fall);
    }
  }

  /** The floor as it looks in coloured light. Light alone would only turn a brown floor grey. */
  private steeped(from: HTMLCanvasElement, { tint, lean }: Mood): HTMLCanvasElement {
    const to = Object.assign(document.createElement('canvas'), { width: from.width, height: from.height }), g = to.getContext('2d', { willReadFrequently: true });
    if (!g) return from;
    g.drawImage(from, 0, 0);
    g.globalCompositeOperation = 'color';
    g.globalAlpha = lean;
    g.fillStyle = `rgb(${tint.join(',')})`;
    g.fillRect(0, 0, to.width, to.height);
    return to;
  }

  private tiled(from: HTMLCanvasElement, across: number, down: number): CanvasTexture {
    const t = new CanvasTexture(from);
    t.colorSpace = SRGBColorSpace;
    t.magFilter = NearestFilter;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(across, down);
    t.anisotropy = 8;
    this.made.push(t);
    return t;
  }

  private average(from: HTMLCanvasElement): Color {
    const d = from.getContext('2d')?.getImageData(0, 0, from.width, from.height).data ?? [], sum = [0, 0, 0], n = Math.max(1, d.length / 4);
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] = (sum[k] ?? 0) + (d[i + k] ?? 0);
    return new Color().setRGB((sum[0] ?? 0) / n / 255, (sum[1] ?? 0) / n / 255, (sum[2] ?? 0) / n / 255, 'srgb');
  }

  private wall(from: HTMLCanvasElement | null): void {
    const tall = from ? from.height / 16 : 1, wide = from ? (from.width / 16) * (HIGH / tall) : 1;
    const back = new Mesh(new PlaneGeometry(WIDE, HIGH), surface(from ? { map: this.tiled(from, WIDE / wide, 1) } : { color: this.tone.clone().multiplyScalar(0.8) }));
    back.position.set(0, HIGH / 2, BACK);
    back.receiveShadow = true;
    const skirting = new Mesh(new PlaneGeometry(WIDE, 0.22), surface({ color: this.tone.clone().multiplyScalar(0.35) }));
    skirting.position.set(0, 0.11, BACK + 0.02);
    this.group.add(back, skirting);
  }

  /** Lumps of rock along the back, and stone teeth above and below. */
  private rocks(): void {
    const random = scatter(41), put = (shape: Rock['shape'], x: number, y: number, z: number, wide: number, tall: number, shade: number) => this.group.add(rock({ shape, x, y, z, wide, tall, turn: random() * 6 }, this.tone.clone().multiplyScalar(shade)));
    for (let n = 0; n < 26; n++) put('cliff', (n - 12.5) * 1.75 + random(), 1.2 + random() * 1.4, BACK + 1 + random() * 1.6, 2.1 + random() * 1.2, 3 + random() * 2.2, 0.55 + random() * 0.25);
    for (let n = 0; n < 16; n++) { const side = n % 2 ? 1 : -1, x = side * (7 + random() * 12); put('stone', x, 0.1, -7 - random() * 9, 0.4 + random() * 0.8, 0.3 + random() * 0.7, 0.7 + random() * 0.25); }
    for (let n = 0; n < 12; n++) { const x = (random() - 0.5) * 34; if (Math.abs(x - 2) > 5) put('tooth', x, 0.7, -12 - random() * 4, 0.8 + random() * 0.6, 1.4 + random() * 1.2, 0.72); }
  }

  /** The marks each side stands on. */
  private rings(painted: boolean): void {
    for (const { x, z, wide } of FIGHTERS) for (const [shape, colour, opacity, up] of [[new CircleGeometry(1, 48), '#0b1020', painted ? 0.2 : 0.3, 0.01], [new RingGeometry(0.9, 1, 48), '#ffffff', painted ? 0.55 : 0.12, 0.015]] as const) {
      const m = new Mesh(shape, new MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.scale.set(wide * 1.15, wide * 0.85, 1);
      m.position.set(x, up, z);
      this.group.add(m);
    }
  }

  dispose(): void {
    this.group.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); release(o.material); } });
    for (const t of this.made) t.dispose();
  }
}
