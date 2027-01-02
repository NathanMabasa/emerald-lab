/** Aims the sun's shadows at what the camera sees. Shadows drawn for the country behind it cost as much as the ones on the screen. */
import { type DirectionalLight, type PerspectiveCamera, Vector3 } from 'three';

/** How far below and above the middle of the picture there may be something for a shadow to fall on. */
const BELOW = 1.5, ABOVE = 5, UNDER_LENS = 1;
const MARGIN = 0.5, SPARE = 2.5, AWAY = 30, UP = new Vector3(0, 1, 0);
export interface Bounds { left: number; right: number; top: number; bottom: number }

/** The ends of everything in view between those two heights, counted from `middle`. */
export function inView(camera: PerspectiveCamera, middle: Vector3): Vector3[] {
  const high = Math.min(ABOVE, camera.position.y - middle.y - UNDER_LENS);
  return [[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([x = 0, y = 0]) => {
    const ray = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position);
    return [-BELOW, high].map((level) => camera.position.clone().addScaledVector(ray, (middle.y + level - camera.position.y) / ray.y).sub(middle));
  });
}

/** The old bounds while they still fit well, or new ones. Bounds that changed with every step would make the edges of shadows crawl. */
export function fitted(old: Bounds, points: readonly (readonly [number, number])[]): Bounds {
  const across = points.map(([x]) => x), along = points.map(([, y]) => y), left = Math.min(...across), right = Math.max(...across), bottom = Math.min(...along), top = Math.max(...along);
  const spare = [left - old.left, old.right - right, bottom - old.bottom, old.top - top];
  return spare.every((s) => s >= 0 && s <= SPARE) ? old : { left: left - MARGIN, right: right + MARGIN, top: top + MARGIN, bottom: bottom - MARGIN };
}

/** Points the light along `way` so its shadows cover `points`, which are counted from `middle`. */
export function aim(sun: DirectionalLight, way: Vector3, middle: Vector3, points: readonly Vector3[]): void {
  const { camera, mapSize } = sun.shadow, right = new Vector3().crossVectors(UP, way).normalize(), up = new Vector3().crossVectors(way, right);
  const bounds = fitted(camera, points.map((p) => [p.dot(right), p.dot(up)] as const));
  if (bounds !== camera) { Object.assign(camera, bounds, { near: 4, far: 60 }); camera.updateProjectionMatrix(); }
  // Moving in whole shadow pixels keeps the edges from crawling while the hero walks.
  const whole = (v: number, pixel: number) => Math.round(v / pixel) * pixel;
  sun.target.position.copy(right).multiplyScalar(whole(middle.dot(right), (bounds.right - bounds.left) / mapSize.x)).addScaledVector(up, whole(middle.dot(up), (bounds.top - bounds.bottom) / mapSize.y)).addScaledVector(way, middle.dot(way));
  sun.position.copy(sun.target.position).addScaledVector(way, AWAY);
}
