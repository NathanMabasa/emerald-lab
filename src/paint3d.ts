/** What every solid surface shares: leaves and grass that move in the wind, and scenery that thins out when it hides the hero. */
import { Color, type Material, MeshLambertMaterial, type MeshLambertMaterialParameters, Vector2, Vector4 } from 'three';

export const shared = {
  time: { value: 0 },
  wind: { value: 1 },
  /** How strongly sun and leaf shade break up open ground. */
  dapple: { value: 0 },
  /** How far the area's corner lies from the first one's, so shade and clouds stay where they are when the hero crosses into the next. */
  origin: { value: new Vector2(0, 0) },
  /** The hero in the picture: middle in pixels, reach in pixels, distance from the camera. */
  hero: { value: new Vector4(0, 0, 0, 0) },
  /** Where the hero's feet are, for grass to bend away from. */
  feet: { value: new Vector4(0, 0, 0, 0) },
};
const SWAY = { none: '', leaf: 'float push = 0.035 * max(0.0, transformed.y);', grass: 'float push = 0.1 * max(0.0, transformed.y);' } as const;
const THIN = `
  if (uHero.z > 0.0 && vViewPosition.z < uHero.w - 0.4) {
    float near = 1.0 - smoothstep(0.45, 1.0, distance(gl_FragCoord.xy, uHero.xy) / uHero.z);
    float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
    if (near * 0.82 > grain) discard;
  }`;

/** How far down the camera looks over the world. */
export const PITCH = (41 * Math.PI) / 180;
/** A card faces the camera squarely so its picture is never skewed, yet hides and is hidden as if it stood straight up from its front edge. */
const UPRIGHT = `{ const float lean = ${Math.tan(PITCH).toFixed(6)};
  vec4 stood = projectionMatrix * modelViewMatrix * vec4(position.x, position.y * (1.0 + lean * lean), position.z + position.y * lean, 1.0);
  gl_Position.z = stood.z / stood.w * gl_Position.w; }`;

export function surface(options: MeshLambertMaterialParameters & { sway?: keyof typeof SWAY; thins?: boolean; leafy?: boolean; lawn?: boolean; pools?: boolean; card?: boolean; ripples?: boolean; spray?: { from: number; to: number; rise: number } }): MeshLambertMaterial {
  const { sway = 'none', thins = false, leafy = false, lawn = false, pools = false, card = false, ripples = false, spray, ...rest } = options, material = new MeshLambertMaterial(rest);
  if (sway !== 'none' || thins || leafy || lawn || pools || card || ripples || spray) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uTime: shared.time, uWind: shared.wind, uHero: shared.hero, uFeet: shared.feet, uDapple: shared.dapple, uOrigin: shared.origin });
      if (sway !== 'none') {
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWind; uniform vec4 uFeet;').replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          { ${SWAY[sway]}
            vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            float gust = sin(uTime * 1.5 + root.x * 0.55 + root.z * 0.35) + 0.5 * sin(uTime * 3.7 + root.x * 1.9 + position.x * 2.0);
            gust *= 0.55 + 0.9 * smoothstep(0.1, 1.0, sin(uTime * 0.8 - root.x * 0.32 - root.z * 0.18));
            transformed.x += gust * push * uWind;
            transformed.z += gust * push * uWind * 0.4;
            ${sway === 'grass' ? 'vec2 away = root.xz - uFeet.xz; float close = 1.0 - smoothstep(0.25, 1.0, length(away)); transformed.xz += normalize(away + 0.001) * close * transformed.y * 0.55; transformed.y *= 1.0 - close * 0.45;' : ''}
          }
          #endif`);
      }
      if (spray) shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWind; attribute vec3 flight;').replace('#include <begin_vertex>', `#include <begin_vertex>
          { float t = fract(uTime * 0.85 + flight.z); transformed += vec3(flight.x * t + uWind * 0.05 * t * t, mix(${spray.from.toFixed(3)}, ${spray.to.toFixed(3)}, t * t) + ${(spray.rise * 4).toFixed(3)} * t * (1.0 - t) * (1.0 - length(flight.xy) * 0.7), flight.y * t); }`);
      if (ripples) {
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPool;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = position.xz;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec2 vPool;').replace('#include <map_fragment>', `#include <map_fragment>
          { vec2 dot16 = floor(vPool * 16.0) / 16.0; float far = length(dot16), wave = sin(far * 17.0 - uTime * 3.2 + sin(atan(dot16.y, dot16.x) * 3.0) * 0.7); diffuseColor.rgb *= 1.0 - 0.16 * step(wave, -0.62); diffuseColor.rgb += vec3(0.16, 0.2, 0.2) * step(0.8, wave); }`);
      }
      if (card) shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${UPRIGHT}`);
      if (leafy) shader.fragmentShader = shader.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal = normalize( vNormal );\n#endif');
      if (lawn) shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${LAWN}`).replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = sunlit(diffuseColor.rgb);');
      if (pools) {
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot; uniform vec2 uOrigin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xz + uOrigin;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uDapple; varying vec2 vSpot;\n${SPOTS}`).replace('#include <alphatest_fragment>', `{ vec2 where = floor(vSpot * 16.0) / 16.0; float pool = leafy(where * vec2(0.3, 0.42) + 5.3) * 0.62 + leafy(where * vec2(1.1, 1.5)) * 0.28 + leafy(where * 5.0) * 0.1; diffuseColor.rgb *= mix(1.0, mix(0.5, 1.0, smoothstep(0.4, 0.54, pool)), uDapple); }\n#include <alphatest_fragment>`);
      }
      if (thins) shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uHero;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${THIN}`);
    };
    material.customProgramCacheKey = () => `${sway}${thins}${leafy}${lawn}${pools}${card}${ripples}${spray ? `${spray.from},${spray.to},${spray.rise}` : ''}`;
  }
  return material;
}

/** Leaf shade over the ground: large pools of dark with patches of sun between, in steps so it looks painted. */
export const SPOTS = `float leafy(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 r = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + vec2(1, 1), vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(r.x, r.y, f.x), mix(r.z, r.w, f.x), f.y); }`;
/** The game's lawn was painted for a small dim screen. Bright sunlight would bleach it, so it is held back to look as it does in the game. */
export const LAWN = 'vec3 sunlit(vec3 c) { return mix(c, vec3(c.r * 0.9, c.g * 0.74, c.b * 0.56), smoothstep(0.02, 0.16, c.b - c.r) * step(c.b, c.g)); }';
export const paint = (r: number, g: number, b: number) => new Color().setRGB(r / 255, g / 255, b / 255, 'srgb');
export const scatter = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
export const smooth = (from: number, to: number, v: number) => { const t = Math.max(0, Math.min(1, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
export const release = (m: Material | Material[]) => { for (const one of Array.isArray(m) ? m : [m]) one.dispose(); };
