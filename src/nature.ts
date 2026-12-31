/** Trees and plants from the free "Stylized Nature MegaKit" by Quaternius (CC0), slimmed down by scripts/nature.mjs. */
import { BufferAttribute, BufferGeometry, SRGBColorSpace, Texture, TextureLoader } from 'three';

interface Part { kind: 'leaf' | 'wood' | 'solid'; vertices: number; triangles: number; position: number; normal: number; uv: number; colour: number; index: number }
/** A 'card' is a flat picture from the game standing upright, which brings its own picture. */
export interface Shape { kind: Part['kind'] | 'card'; geometry: BufferGeometry; picture?: Texture }
export interface Nature { leaf: Texture; models: Map<string, Shape[]> }

const linear = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

export async function loadNature(): Promise<Nature> {
  const base = `${import.meta.env.BASE_URL}nature/`, [reply, leaf] = await Promise.all([fetch(`${base}nature.bin`), new TextureLoader().loadAsync(`${base}leaf.png`)]);
  if (!reply.ok) throw new Error('The scenery is missing.');
  const file = await reply.arrayBuffer(), head = new DataView(file).getUint32(0, true), start = 4 + head;
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, head))) as { name: string; parts: Part[] }[];
  leaf.colorSpace = SRGBColorSpace;
  return {
    leaf,
    models: new Map(list.map(({ name, parts }) => [name, parts.map((p) => {
      const geometry = new BufferGeometry(), paint = new Uint8Array(file, start + p.colour, p.vertices * 4), colour = new Float32Array(p.vertices * 3);
      for (let i = 0; i < p.vertices; i++) for (let k = 0; k < 3; k++) colour[i * 3 + k] = linear(paint[i * 4 + k] ?? 0);
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(file, start + p.position, p.vertices * 3), 3));
      geometry.setAttribute('normal', new BufferAttribute(new Int8Array(file, start + p.normal, p.vertices * 4), 4, true));
      geometry.setAttribute('uv', new BufferAttribute(new Float32Array(file, start + p.uv, p.vertices * 2), 2));
      geometry.setAttribute('color', new BufferAttribute(colour, 3));
      geometry.setIndex(new BufferAttribute(new Uint16Array(file, start + p.index, p.triangles * 3), 1));
      return { kind: p.kind, geometry };
    })])),
  };
}
