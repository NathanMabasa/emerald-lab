/** Rain, snow, leaves on the wind, fireflies and sunlit dust, all as one cloud of points that follows the camera. */
import { BufferAttribute, BufferGeometry, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector3, Vector4 } from 'three';
import { scatter } from './paint3d';

const COUNT = [700, 420, 26, 40, 60] as const; // rain, snow, leaves, fireflies, dust
export class Motes {
  private readonly uniforms = { time: { value: 0 }, middle: { value: new Vector3() }, amount: { value: new Vector4() }, dust: { value: 0 }, tall: { value: 1 } };
  readonly points: Points;

  constructor() {
    const random = scatter(23), spots: number[] = [], kinds: number[] = [];
    COUNT.forEach((n, kind) => { for (let i = 0; i < n; i++) { spots.push(random(), random(), random()); kinds.push(kind); } });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(spots), 3));
    g.setAttribute('kind', new BufferAttribute(Float32Array.from(kinds), 1));
    this.points = new Points(g, new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true,
      vertexShader: `attribute float kind; uniform float time, dust, tall; uniform vec3 middle; uniform vec4 amount; varying vec4 tint; varying float form;
        void main() {
          int k = int(kind + 0.5); float own = fract(position.x * 91.7 + position.y * 37.3), strength = k == 0 ? amount.x : k == 1 ? amount.y : k == 2 ? amount.z : k == 3 ? amount.w : dust;
          vec3 box = k < 2 ? vec3(26.0, 11.0, 22.0) : vec3(22.0, 4.5, 16.0), p = position * box;
          if (k == 0) p += vec3(-1.6, -17.0, 0.0) * time * (0.85 + own * 0.3);
          else if (k == 1) p += vec3(sin(time * 0.8 + own * 20.0) * 0.6, -1.7 * time * (0.7 + own * 0.6), cos(time * 0.6 + own * 9.0) * 0.4);
          else if (k == 2) p += vec3(1.7 * time * (0.7 + own * 0.6), -0.4 * time + sin(time * 1.7 + own * 20.0) * 0.4, 0.5 * time);
          else p += vec3(sin(time * 0.4 + own * 30.0), sin(time * 0.7 + own * 11.0) * 0.4, cos(time * 0.33 + own * 17.0));
          vec3 low = middle - vec3(box.x * 0.5, k == 1 || k == 0 ? 0.5 : -0.1, box.z * 0.62);
          vec4 seen = viewMatrix * vec4(low + mod(p - low, box), 1.0);
          float pulse = k == 3 ? pow(max(0.0, sin(time * 1.6 * (0.6 + own) + own * 40.0)), 2.0) : 1.0;
          vec4 c = k == 0 ? vec4(0.62, 0.74, 0.95, 0.34) : k == 1 ? vec4(1.0, 1.0, 1.0, 0.9) : k == 2 ? vec4(mix(vec3(0.34, 0.55, 0.12), vec3(0.75, 0.5, 0.12), own), 1.0) : k == 3 ? vec4(3.6, 4.4, 1.0, 0.0) * pulse : vec4(0.9, 0.8, 0.55, 0.0) * 0.5;
          float a = clamp(strength * 1.6 - own * 0.6, 0.0, 1.0);
          tint = vec4(c.rgb * (k == 3 || k == 4 ? a : c.a * a), c.a * a);
          form = kind; gl_Position = projectionMatrix * seen;
          gl_PointSize = a <= 0.0 ? 0.0 : (k == 0 ? 0.55 : k == 1 ? 0.085 : k == 2 ? 0.11 : k == 3 ? 0.2 : 0.045) * projectionMatrix[1][1] * tall * 0.5 / -seen.z;
        }`,
      fragmentShader: `varying vec4 tint; varying float form;
        void main() { vec2 p = gl_PointCoord - 0.5; float on; if (form < 0.5) on = smoothstep(0.035, 0.0, abs(p.x - p.y * -0.09)) * (0.5 - abs(p.y)) * 2.0; else if (form > 2.5) on = pow(max(0.0, 1.0 - length(p) * 2.0), 2.0); else on = form > 1.5 ? step(abs(p.x) + abs(p.y) * 2.0, 0.5) : smoothstep(0.5, 0.3, length(p)); if (on <= 0.0) discard; gl_FragColor = tint * on; }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  update(time: number, middle: Vector3, tall: number, air: { rain: number; snow: number; lamp: number; calm: number }): void {
    const { uniforms: u } = this;
    u.time.value = time;
    u.middle.value.copy(middle);
    u.tall.value = tall;
    u.amount.value.set(air.rain, air.snow, air.calm * (1 - air.lamp), Math.max(0, air.lamp - 0.35) * 1.5 * air.calm);
    u.dust.value = air.calm * (1 - air.lamp);
  }
}
