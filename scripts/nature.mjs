// Slims the free "Stylized Nature MegaKit" by Quaternius (CC0, quaternius.com) down to what a phone can draw by the hundred.
// node scripts/nature.mjs <folder with the pack's glTF files>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from 'meshoptimizer';

const pack = process.argv[2];
if (!pack) throw new Error('Say where the pack is: node scripts/nature.mjs <folder>');
const out = fileURLToPath(new URL('../public/nature', import.meta.url));
/** Name, triangles to keep in the wood, share of the leaf cards to keep, and how much bigger the kept ones grow to cover the gaps. */
const WANTED = [
  ['CommonTree_1', 190, 0.3, 1.75], ['CommonTree_2', 190, 0.38, 1.65], ['CommonTree_3', 170, 0.32, 1.75], ['CommonTree_5', 160, 0.4, 1.65],
  ['Bush_Common', 0, 0.5, 1.4],
  ['Flower_3_Group', 260, 1, 1], ['Flower_4_Single', 260, 1, 1], ['Rock_Medium_1', 0, 1, 1], ['Rock_Medium_2', 0, 1, 1], ['Fern_1', 0, 1, 1],
];
const LEAFY = new Set(['Leaves_NormalTree', 'Leaves_TwistedTree']);
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, TYPE = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array };

const pictures = new Map();
function picture(file) {
  if (!pictures.has(file)) pictures.set(file, execFileSync('ffmpeg', ['-v', 'error', '-i', join(pack, file), '-vf', 'scale=128:128:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 24 }));
  return pictures.get(file);
}
let seed = 11;
const chance = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

/** Leaf cards are separate islands. Dropping whole islands keeps the crown's outline, which simplifying would tear. */
function thin(index, position, keep, grow) {
  if (keep >= 1) return index;
  const parent = new Map(), spot = (i) => `${position[i * 3]},${position[i * 3 + 1]},${position[i * 3 + 2]}`, root = (k) => { while (parent.get(k) !== k) k = parent.get(k); return k; };
  for (const i of index) if (!parent.has(spot(i))) parent.set(spot(i), spot(i));
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) { const a = root(spot(index[t])), b = root(spot(index[t + k])); if (a !== b) parent.set(a, b); }
  const islands = new Map();
  for (let t = 0; t < index.length; t += 3) { const r = root(spot(index[t])); islands.set(r, [...(islands.get(r) ?? []), index[t], index[t + 1], index[t + 2]]); }
  const kept = [];
  for (const island of islands.values()) {
    if (chance() > keep) continue;
    const own = [...new Set(island)], middle = [0, 1, 2].map((k) => own.reduce((sum, i) => sum + position[i * 3 + k], 0) / own.length);
    for (const i of own) for (const k of [0, 1, 2]) position[i * 3 + k] = middle[k] + (position[i * 3 + k] - middle[k]) * grow;
    kept.push(...island);
  }
  return Uint32Array.from(kept);
}

await MeshoptSimplifier.ready;
const models = [], blobs = [];
let length = 0;
const add = (array) => { const at = length, bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]); blobs.push(padded); length += padded.length; return at; };
for (const [name, wood, keep, grow] of WANTED) {
  const g = JSON.parse(readFileSync(join(pack, `${name}.gltf`), 'utf8')), bin = readFileSync(join(pack, g.buffers[0].uri));
  const read = (n) => { const a = g.accessors[n], v = g.bufferViews[a.bufferView], T = TYPE[a.componentType], count = a.count * SIZE[a.type]; return new T(bin.buffer.slice(bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + count * T.BYTES_PER_ELEMENT)); };
  const parts = g.meshes[0].primitives.map((p) => {
    const material = g.materials[p.material], leaf = LEAFY.has(material.name), position = read(p.attributes.POSITION), normal = read(p.attributes.NORMAL), uv = read(p.attributes.TEXCOORD_0);
    let index = Uint32Array.from(read(p.indices));
    if (leaf) index = thin(index, position, keep, grow);
    else if (wood && index.length > wood * 3) [index] = MeshoptSimplifier.simplifySloppy(index, position, 3, null, wood * 3, 0.2);
    const used = new Map(), order = [];
    for (const i of index) if (!used.has(i)) { used.set(i, order.length); order.push(i); }
    const image = leaf ? null : picture(g.images[g.textures[material.pbrMetallicRoughness.baseColorTexture.index].source].uri);
    const wrap = (v) => Math.min(127, Math.floor((v - Math.floor(v)) * 128));
    const colour = Uint8Array.from(order.flatMap((i) => { if (!image) return [255, 255, 255, 255]; const at = (wrap(uv[i * 2 + 1]) * 128 + wrap(uv[i * 2])) * 4; return [image[at], image[at + 1], image[at + 2], 255]; }));
    return {
      kind: leaf ? 'leaf' : material.name.startsWith('Bark') ? 'wood' : 'solid', vertices: order.length, triangles: index.length / 3,
      position: add(Float32Array.from(order.flatMap((i) => [...position.subarray(i * 3, i * 3 + 3)]))),
      normal: add(Int8Array.from(order.flatMap((i) => [...[...normal.subarray(i * 3, i * 3 + 3)].map((v) => Math.round(v * 127)), 0]))),
      uv: add(Float32Array.from(order.flatMap((i) => [uv[i * 2], uv[i * 2 + 1]]))), colour: add(colour), index: add(Uint16Array.from([...index].map((i) => used.get(i)))),
    };
  });
  models.push({ name, parts });
  console.log(name, parts.map((p) => `${p.kind} ${p.triangles}`).join(', '));
}
const head = Buffer.from(JSON.stringify(models)), pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32), size = Buffer.alloc(4);
size.writeUInt32LE(head.length + pad.length);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'nature.bin'), Buffer.concat([size, head, pad, ...blobs]));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(pack, 'Leaves_NormalTree_C.png'), '-vf', 'scale=256:256:flags=area', '-frames:v', '1', join(out, 'leaf.png')]);
