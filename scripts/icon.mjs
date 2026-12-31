// The app and tab icon: Emerald's own Rayquaza, read from the player's cartridge copy. The picture stays out of git.
import { deflateSync, inflateSync } from 'node:zlib';

const PICTURE = 0xd37af8, COLOURS = 0xd382e4, SPRITE = 64;
const MIDDLE = [22, 112, 82], EDGE = [3, 38, 34];

function unpack(rom, at) {
  const out = Buffer.alloc(rom.readUInt32LE(at) >>> 8);
  let from = at + 4, to = 0;
  while (to < out.length) {
    const flags = rom[from++];
    for (let bit = 7; bit >= 0 && to < out.length; bit--) {
      if (!(flags & (1 << bit))) { out[to++] = rom[from++]; continue; }
      const word = (rom[from] << 8) | rom[from + 1];
      from += 2;
      for (let n = (word >> 12) + 3; n > 0 && to < out.length; n--, to++) out[to] = out[to - (word & 0xfff) - 1];
    }
  }
  return out;
}

function png(size, colour) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) raw.set(colour(x, y), y * (size * 3 + 1) + 1 + x * 3);
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((body.reduce((c, b) => table[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const backdrop = (x, y, size) => {
  const far = Math.min(1, Math.hypot(x - size / 2, y - size * 0.42) / (size * 0.72));
  return MIDDLE.map((v, k) => Math.round(v + (EDGE[k] - v) * far));
};

export function icon(rom, size) {
  const tiles = unpack(rom, PICTURE), paints = unpack(rom, COLOURS);
  const dot = (x, y) => { const at = ((y >> 3) * 8 + (x >> 3)) * 32 + (y & 7) * 4 + ((x & 7) >> 1); return x < 0 || y < 0 || x >= SPRITE || y >= SPRITE ? 0 : (tiles[at] >> ((x & 1) * 4)) & 15; };
  const used = [];
  for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) if (dot(x, y)) used.push([x, y]);
  const xs = used.map(([x]) => x), ys = used.map(([, y]) => y), left = Math.min(...xs), top = Math.min(...ys), wide = Math.max(...xs) - left + 1, tall = Math.max(...ys) - top + 1;
  const scale = Math.max(1, Math.floor((size * 0.84) / Math.max(wide, tall))), across = Math.round((size - wide * scale) / 2), down = Math.round((size - tall * scale) / 2);
  return png(size, (x, y) => {
    const c = dot(left + Math.floor((x - across) / scale), top + Math.floor((y - down) / scale));
    if (c) { const word = paints.readUInt16LE(c * 2); return [0, 5, 10].map((shift) => Math.round((((word >> shift) & 31) * 255) / 31)); }
    return backdrop(x, y, size);
  });
}

/** Reads a plain 8-bit PNG with transparency. */
function unpng(file) {
  const parts = [];
  let wide = 0, tall = 0;
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at), name = file.toString('latin1', at + 4, at + 8), body = file.subarray(at + 8, at + 8 + size);
    if (name === 'IHDR') { wide = body.readUInt32BE(0); tall = body.readUInt32BE(4); if (body[8] !== 8 || body[9] !== 6 || body[12]) throw new Error('This picture is not a plain RGBA PNG.'); }
    if (name === 'IDAT') parts.push(body);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)), row = wide * 4, dots = Buffer.alloc(row * tall);
  for (let y = 0; y < tall; y++) for (let i = 0, how = raw[y * (row + 1)]; i < row; i++) {
    const a = i < 4 ? 0 : dots[y * row + i - 4], b = y ? dots[(y - 1) * row + i] : 0, c = i < 4 || !y ? 0 : dots[(y - 1) * row + i - 4], p = a + b - c;
    const near = [a, b, c].reduce((best, v) => (Math.abs(p - v) < Math.abs(p - best) ? v : best));
    dots[y * row + i] = raw[y * (row + 1) + 1 + i] + [0, a, b, (a + b) >> 1, near][how];
  }
  return { wide, tall, dots };
}

/** An icon with nothing from the games in it: the free leaves the trees are made of. */
export function leaves(file, size) {
  const { wide, tall, dots } = unpng(file);
  return png(size, (x, y) => {
    const at = (Math.floor((y / size) * tall) * wide + Math.floor((x / size) * wide)) * 4, solid = dots[at + 3] / 255;
    return backdrop(x, y, size).map((v, k) => Math.round(v + (Math.min(255, dots[at + k] * 1.5 + 30) - v) * solid));
  });
}
