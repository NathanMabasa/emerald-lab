import assert from 'node:assert/strict';
import test from 'node:test';
import { DirectionalLight, PerspectiveCamera, Vector3 } from 'three';
import { aim, fitted, inView } from '../src/shade.ts';

const camera = () => { const c = new PerspectiveCamera(30, 2.16, 0.5, 90); c.position.set(3, 8, 12); c.lookAt(3, 0, 3); c.updateMatrixWorld(); return c; };
const way = new Vector3(-0.5, 1.45, 0.62).normalize(), middle = new Vector3(3, 0, 3);

test('shadows cover every end of the picture', () => {
  const sun = new DirectionalLight(), seen = inView(camera(), middle);
  sun.shadow.mapSize.set(1536, 1536);
  aim(sun, way, middle, seen);
  const { camera: lens } = sun.shadow;
  lens.position.copy(sun.position);
  lens.lookAt(sun.target.position);
  lens.updateMatrixWorld();
  for (const p of seen) { const at = p.clone().add(middle).project(lens); for (const v of [at.x, at.y, at.z]) assert.ok(Math.abs(v) <= 1, `${v} is outside`); }
  assert.ok((lens.right - lens.left) * (lens.top - lens.bottom) < 28 * 28 * 0.75);
});

test('bounds stay as they are until something no longer fits', () => {
  const old = { left: -5, right: 5, top: 5, bottom: -5 };
  assert.equal(fitted(old, [[-4, -4], [4, 4]]), old);
  assert.deepEqual(fitted(old, [[-6, -4], [4, 4]]), { left: -6.5, right: 4.5, top: 4.5, bottom: -4.5 });
  assert.notEqual(fitted(old, [[-1, -1], [1, 1]]), old);
});
