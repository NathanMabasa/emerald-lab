/** The last step of every picture: glow, distance blur, mist, drifting cloud shade, and bringing bright light into the range a screen can show. */
import { Color, DepthTexture, GLSL3, HalfFloatType, LinearFilter, Matrix4, Mesh, NoBlending, type Object3D, OrthographicCamera, PlaneGeometry, type PerspectiveCamera, RawShaderMaterial, Scene, type Texture, UnsignedIntType, Vector2, Vector3, Vector4, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { shared } from './paint3d';

const VERTEX = 'precision highp float; in vec3 position; out vec2 at, seen; void main() { seen = at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = 'precision highp float; precision highp sampler2D; in vec2 at; out vec4 ink; uniform sampler2D from; uniform vec2 unit;\n';
const SHRINK = `${HEAD}void main() { vec3 c = texture(from, at).rgb * 4.0; for (int i = 0; i < 4; i++) c += texture(from, at + unit * vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0)).rgb; ink = vec4(min(c / 8.0, vec3(12.0)), 1.0); }`;
const GROW = `${HEAD}uniform sampler2D with; uniform float keep; void main() { vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 d = vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0); c += texture(from, at + unit * d).rgb * 2.0 + texture(from, at + unit * 2.0 * (i < 2 ? vec2(d.y, 0.0) : vec2(0.0, d.y))).rgb; } ink = vec4(mix(texture(with, at).rgb, c / 12.0, keep), 1.0); }`;
const JOIN = `${HEAD.replace('in vec2 at', 'in vec2 seen')}
uniform sampler2D depth, soft, glow; uniform mat4 back; uniform vec3 eye, mist; uniform vec4 focus; uniform vec4 air; uniform float time, bloom, shade, fade, ratio, white, rich, warm; uniform vec2 grid, origin;
float spot(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cloud(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(spot(i), spot(i + vec2(1, 0)), f.x), mix(spot(i + vec2(0, 1)), spot(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 at = (floor(seen * grid) + 0.5) / grid;
  float d = texture(depth, at).r;
  vec4 w = back * vec4(vec3(at, d) * 2.0 - 1.0, 1.0);
  vec3 spotted = w.xyz / w.w;
  float far = distance(spotted, eye), off = far - focus.x;
  float blur = clamp(max((off - focus.y) / focus.z, (-off - focus.y * 1.25) / (focus.z * 0.8)), 0.0, 1.0) * focus.w;
  vec3 c = mix(texture(from, at).rgb, texture(soft, at).rgb, smoothstep(0.0, 0.7, blur));
  c = mix(c, texture(glow, at).rgb, smoothstep(0.7, 1.0, blur) * 0.6);
  if (d < 1.0) {
    vec2 drift = (spotted.xz + origin) * 0.11 + vec2(time * 0.09, time * 0.05);
    c *= 1.0 - shade * smoothstep(0.42, 0.78, cloud(drift) * 0.7 + cloud(drift * 2.3) * 0.3);
    float thick = 1.0 - exp(-max(0.0, far - air.x) * air.y * (1.0 + air.z * exp(-max(0.0, spotted.y) * 0.4)));
    c = mix(c, mist, clamp(thick, 0.0, air.w));
  }
  vec3 halo = texture(glow, at).rgb;
  c += halo * halo / (halo + 0.6) * bloom;
  // Bright light rolls off towards white; everything darker keeps the colour the artist gave it.
  float peak = max(c.r, max(c.g, c.b)), start = 0.72;
  if (peak > start) { float to = 1.0 - (1.0 - start) * (1.0 - start) / (peak + 1.0 - 2.0 * start); c = mix(c * to / peak, vec3(to), 1.0 - 1.0 / (0.12 * (peak - to) + 1.0)); }
  // Leaves and lawn lean towards yellow in sunlight and go deep in shade.
  float leaf = smoothstep(0.04, 0.4, (c.g - max(c.r, c.b)) / max(0.001, c.g)) * (1.0 - 0.8 * smoothstep(0.5, 0.8, c.r / max(0.001, c.g))) * warm;
  c *= mix(vec3(1.0), vec3(0.92, 0.62, 0.36), leaf);
  c = mix(c, c * c * (3.0 - 2.0 * min(c, vec3(1.0))) * 1.04, 0.4 * warm);
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(vec3(0.0), mix(vec3(grey), c, rich));
  vec2 edge = (at - 0.5) * vec2(ratio, 1.0);
  c *= 1.0 - 0.34 * smoothstep(0.45, 1.25, length(edge));
  c = mix(vec3(white), c, fade);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  ink = vec4(c + (spot(at * 917.0 + time) - 0.5) / 255.0, 1.0);
}`;
/** The game fades the colours a screen is sent, and this picture is still in real light. Without this the first step out of the dark looks a third lit. */
const SCREEN = 2.2;
const LEVELS = 4;

export interface Finish { focus: number; clear: number; ease: number; blur: number; mist: Color; from: number; thick: number; low: number; most: number; bloom: number; shade: number; fade: number; time: number; rich: number; warm: number; lines: number }

export class Finisher {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly sheet = new Mesh(new PlaneGeometry(2, 2));
  private picture = new WebGLRenderTarget(1, 1);
  private down: WebGLRenderTarget[] = [];
  private up: WebGLRenderTarget[] = [];
  private readonly back = new Matrix4();
  private readonly shrink = this.pass(SHRINK, { from: { value: null }, unit: { value: new Vector2() } });
  private readonly grow = this.pass(GROW, { from: { value: null }, with: { value: null }, unit: { value: new Vector2() }, keep: { value: 0.5 } });
  private readonly join = this.pass(JOIN, {
    from: { value: null }, depth: { value: null }, soft: { value: null }, glow: { value: null }, unit: { value: new Vector2() }, back: { value: this.back }, eye: { value: new Vector3() }, focus: { value: new Vector4() }, mist: { value: new Color() }, air: { value: new Vector4() },
    time: { value: 0 }, bloom: { value: 0 }, shade: { value: 0 }, fade: { value: 1 }, ratio: { value: 1 }, white: { value: 0 }, rich: { value: 1.1 }, warm: { value: 0 }, grid: { value: new Vector2(1, 1) }, origin: shared.origin,
  });

  constructor() { this.sheet.frustumCulled = false; this.scene.add(this.sheet); }

  private pass(fragmentShader: string, uniforms: RawShaderMaterial['uniforms']): RawShaderMaterial {
    return new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
  }

  resize(width: number, height: number, smooth: boolean): void {
    this.dispose();
    const kind = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false } as const;
    this.picture = new WebGLRenderTarget(width, height, { ...kind, depthBuffer: true, samples: smooth ? 4 : 0, depthTexture: new DepthTexture(width, height, UnsignedIntType) });
    const level = (n: number) => new WebGLRenderTarget(Math.max(1, width >> (n + 1)), Math.max(1, height >> (n + 1)), kind);
    this.down = Array.from({ length: LEVELS }, (_, n) => level(n + 1));
    this.up = Array.from({ length: LEVELS - 1 }, (_, n) => level(n + 1));
  }

  private run(renderer: WebGLRenderer, material: RawShaderMaterial, to: WebGLRenderTarget | null): void {
    this.sheet.material = material as never;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
  }

  /** Prepares everything in a group to be drawn in `scene`. It is asked for under the same target as the real picture, or the programs would not match. */
  ready(renderer: WebGLRenderer, group: Object3D, camera: PerspectiveCamera, scene: Scene): void {
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(this.picture);
    renderer.compile(group, camera, scene);
    renderer.setRenderTarget(was);
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, f: Finish): void {
    renderer.setRenderTarget(this.picture);
    renderer.render(scene, camera);
    // The shadow map was refreshed for the scene; the flat passes below must not touch it.
    const set = (m: RawShaderMaterial, values: Record<string, unknown>) => { for (const [k, v] of Object.entries(values)) { const u = m.uniforms[k]; if (u) u.value = v; } };
    let from: Texture = this.picture.texture;
    for (const to of this.down) {
      const image = from.image as { width: number; height: number };
      set(this.shrink, { from });
      (this.shrink.uniforms.unit?.value as Vector2).set(1 / image.width, 1 / image.height);
      this.run(renderer, this.shrink, to);
      from = to.texture;
    }
    for (let n = LEVELS - 2; n >= 0; n--) {
      const to = this.up[n], beside = this.down[n];
      if (!to || !beside) continue;
      const image = from.image as { width: number; height: number };
      set(this.grow, { from, with: beside.texture, keep: n ? 0.7 : 0.35 });
      (this.grow.uniforms.unit?.value as Vector2).set(0.5 / image.width, 0.5 / image.height);
      this.run(renderer, this.grow, to);
      from = to.texture;
    }
    this.back.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    set(this.join, { from: this.picture.texture, depth: this.picture.depthTexture, soft: this.up[0]?.texture, glow: this.up[1]?.texture, mist: f.mist, time: f.time % 4096, rich: f.rich, warm: f.warm, bloom: f.bloom, shade: f.shade, fade: f.fade > 1 ? Math.max(0, 1 - (f.fade - 1) * 2) : f.fade ** SCREEN, white: f.fade > 1 ? 1 : 0, ratio: this.picture.width / this.picture.height });
    // Whole blocks of the screen's dots, so the scenery is as chunky as the Pokemon standing in it.
    const block = f.lines ? Math.max(1, Math.round(this.picture.height / f.lines)) : 1;
    (this.join.uniforms.grid?.value as Vector2).set(this.picture.width / block, this.picture.height / block);
    (this.join.uniforms.eye?.value as Vector3).setFromMatrixPosition(camera.matrixWorld);
    (this.join.uniforms.focus?.value as Vector4).set(f.focus, f.clear, f.ease, f.blur);
    (this.join.uniforms.air?.value as Vector4).set(f.from, f.thick, f.low, f.most);
    this.run(renderer, this.join, null);
  }

  dispose(): void { for (const t of [this.picture, ...this.down, ...this.up]) { t.depthTexture?.dispose(); t.dispose(); } }
}
