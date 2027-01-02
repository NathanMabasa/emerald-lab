/** Rough stones, shared by the battlefields in caves and on bare ground. */
import { type BufferAttribute, type BufferGeometry, type Color, ConeGeometry, IcosahedronGeometry, Mesh } from 'three';
import { surface } from './paint3d';

export interface Rock { shape: 'cliff' | 'stone' | 'tooth'; x: number; y: number; z: number; wide: number; tall: number; turn: number }
const SHAPES = { cliff: () => new IcosahedronGeometry(1, 2), stone: () => new IcosahedronGeometry(1, 1), tooth: () => new ConeGeometry(0.5, 1, 7, 3) };

export function rock({ shape, x, y, z, wide, tall, turn }: Rock, color: Color): Mesh {
  const g: BufferGeometry = SHAPES[shape](), p = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) { const k = 1 + Math.sin(p.getX(i) * 5.1 + x) * Math.sin(p.getY(i) * 4.3 + z) * 0.16; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
  g.computeVertexNormals();
  const m = new Mesh(g, surface({ color, flatShading: true }));
  m.position.set(x, y, z);
  m.scale.set(wide, tall, wide);
  m.rotation.y = turn;
  m.castShadow = m.receiveShadow = true;
  return m;
}
