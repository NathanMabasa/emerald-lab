export interface RomInfo { title: string; code: string; revision: number; headerOk: boolean; sha1: string; label: string }
type Bytes = Uint8Array<ArrayBuffer>;

const MAX_ROM = 32 * 1024 * 1024;
// Hash the pret/pokeemerald project publishes for the unmodified US release.
const CLEAN_EMERALD_US = 'f3ae088181bf583e55daf962a92bb46f4f1d07b7';

export async function readRom(file: File): Promise<Bytes> {
  if (file.size > MAX_ROM * 2) throw new Error('That file is too large to be a GBA game.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const rom = bytes[0] === 0x50 && bytes[1] === 0x4b ? await unzipRom(bytes) : bytes;
  if (rom.length < 0xc0 || rom.length > MAX_ROM || rom[0xb2] !== 0x96) throw new Error('That does not look like a GBA game.');
  return rom;
}

async function unzipRom(zip: Bytes): Promise<Bytes> {
  const v = new DataView(zip.buffer);
  let end = zip.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('That zip file is damaged.');
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error('That zip file is damaged.');
    const method = v.getUint16(at + 10, true), packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true);
    const nameLength = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    if (/\.gba$/i.test(name)) {
      if (size > MAX_ROM) throw new Error('The game inside that zip is too large.');
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = zip.slice(start, start + packed);
      if (method === 0) return data;
      if (method !== 8) throw new Error('That zip uses an unsupported compression method.');
      return inflate(data, size);
    }
    at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw new Error('There is no .gba file inside that zip.');
}

async function inflate(data: Bytes, size: number): Promise<Bytes> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = new Uint8Array(size);
  let at = 0;
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    if (at + r.value.length > size) {
      await reader.cancel();
      throw new Error('That zip file is damaged.');
    }
    out.set(r.value, at);
    at += r.value.length;
  }
  if (at !== size) throw new Error('That zip file is damaged.');
  return out;
}

export async function identify(rom: Bytes): Promise<RomInfo> {
  const text = (a: number, b: number) => new TextDecoder('latin1').decode(rom.subarray(a, b)).replace(/[^\x20-\x7e]/g, '').trim();
  let sum = 0;
  for (let i = 0xa0; i < 0xbd; i++) sum = (sum - (rom[i] ?? 0)) & 0xff;
  const sha1 = [...new Uint8Array(await crypto.subtle.digest('SHA-1', rom))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const title = text(0xa0, 0xac), code = text(0xac, 0xb0);
  const label = sha1 === CLEAN_EMERALD_US ? 'Emerald (US), unmodified' : code === 'BPEE' ? 'Emerald (US), modified or a different dump' : title || 'Unknown game';
  return { title, code, revision: rom[0xbc] ?? 0, headerOk: ((sum - 0x19) & 0xff) === rom[0xbd], sha1, label };
}
