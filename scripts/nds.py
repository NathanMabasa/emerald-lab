"""Reads files out of a DS cartridge image: the file table, NARC archives and Nintendo's compression."""
import mmap, struct

class Cart:
    def __init__(self, path):
        self.f = open(path, 'rb')
        self.d = mmap.mmap(self.f.fileno(), 0, access=mmap.ACCESS_READ)
        fnt, _, fat, size = struct.unpack_from('<4I', self.d, 0x40)
        self.fat = [struct.unpack_from('<2I', self.d, fat + i * 8) for i in range(size // 8)]
        self.names = {}
        self._walk(fnt, 0xF000, '')

    def _walk(self, fnt, folder, prefix):
        at, first = struct.unpack_from('<IH', self.d, fnt + (folder & 0xFFF) * 8)
        p = fnt + at
        while self.d[p]:
            n, sub = self.d[p] & 0x7F, self.d[p] & 0x80
            name = prefix + self.d[p + 1:p + 1 + n].decode('ascii')
            p += 1 + n
            if sub:
                self._walk(fnt, struct.unpack_from('<H', self.d, p)[0], name + '/')
                p += 2
            else:
                self.names[name] = first
                first += 1

    def read(self, name):
        a, b = self.fat[self.names[name]]
        return self.d[a:b]

def narc(d):
    if d[:4] != b'NARC':
        return None
    p = struct.unpack_from('<H', d, 12)[0]
    size, count = struct.unpack_from('<IH', d, p + 4)
    entries = [struct.unpack_from('<2I', d, p + 12 + i * 8) for i in range(count)]
    p += size
    p += struct.unpack_from('<I', d, p + 4)[0] + 8
    return [d[p + a:p + b] for a, b in entries]

def unpack(d):
    if len(d) < 4 or d[0] not in (0x10, 0x11):
        return d
    size, p, out = int.from_bytes(d[1:4], 'little'), 4, bytearray()
    if size > 1 << 22:
        return d
    while len(out) < size and p < len(d):
        flags = d[p]; p += 1
        for bit in range(7, -1, -1):
            if len(out) >= size or p >= len(d):
                break
            if not flags >> bit & 1:
                out.append(d[p]); p += 1
                continue
            a = d[p] >> 4
            if d[0] == 0x10 or a > 1:
                n, back = a + (3 if d[0] == 0x10 else 1), (d[p] & 15) << 8 | d[p + 1]; p += 2
            elif a == 0:
                n, back = ((d[p] & 15) << 4 | d[p + 1] >> 4) + 0x11, (d[p + 1] & 15) << 8 | d[p + 2]; p += 3
            else:
                n, back = ((d[p] & 15) << 12 | d[p + 1] << 4 | d[p + 2] >> 4) + 0x111, (d[p + 2] & 15) << 8 | d[p + 3]; p += 4
            if back >= len(out):
                return d
            for _ in range(n):
                out.append(out[-back - 1])
    return bytes(out[:size])

def rgb(v):
    return tuple(((v >> s & 31) * 255 + 15) // 31 for s in (0, 5, 10))

def palette(d):
    """Colours from an NCLR file."""
    n = struct.unpack_from('<I', d, 16 + 16)[0] // 2
    return [rgb(v) for v in struct.unpack_from(f'<{min(n, (len(d) - 40) // 2)}H', d, 40)]

def tiles(d):
    """Pixels of an NCGR file as (tiles wide or None, list of 64-value tiles)."""
    high, wide, depth = struct.unpack_from('<HHI', d, 24)
    size = struct.unpack_from('<I', d, 16 + 24)[0]
    raw = d[48:48 + size]
    if depth == 4:
        px = raw
    else:
        px = bytes(v for b in raw for v in (b & 15, b >> 4))
    return (None if wide == 0xFFFF else wide), (None if high == 0xFFFF else high), [px[i:i + 64] for i in range(0, len(px), 64)], struct.unpack_from('<I', d, 16 + 20)[0] & 1, px

def textures(d):
    """Every texture in a BTX0 or BMD0 file: (name, width, height, RGBA bytes)."""
    n = struct.unpack_from('<H', d, 14)[0]
    t = next((a for a in struct.unpack_from(f'<{n}I', d, 16) if d[a:a + 4] == b'TEX0'), None)
    if t is None:
        return []
    def table(off):
        p = t + off; count = d[p + 1]; q = p + struct.unpack_from('<H', d, p + 6)[0]
        each = struct.unpack_from('<H', d, q)[0]
        names = q + 4 + count * each
        return [(d[names + i * 16:names + i * 16 + 16].rstrip(b'\0').decode('latin1'), q + 4 + i * each) for i in range(count)]
    pics, data = struct.unpack_from('<H', d, t + 14)[0], t + struct.unpack_from('<I', d, t + 20)[0]
    pals, colours = struct.unpack_from('<I', d, t + 0x34)[0], t + struct.unpack_from('<I', d, t + 0x38)[0]
    pal = {k: colours + struct.unpack_from('<H', d, at)[0] * 8 for k, at in table(pals)}
    out = []
    for name, at in table(pics):
        v = struct.unpack_from('<I', d, at)[0]
        a, w, h, kind, clear = data + (v & 0xFFFF) * 8, 8 << (v >> 20 & 7), 8 << (v >> 23 & 7), v >> 26 & 7, v >> 29 & 1
        bits = {2: 2, 3: 4, 4: 8}.get(kind)
        if not bits or not pal:
            continue
        base = pal.get(name + '_pl', pal.get(name, next(iter(pal.values()))))
        px = bytearray()
        for i in range(w * h):
            c = d[a + i * bits // 8] >> (i * bits % 8) & ((1 << bits) - 1)
            px += bytes((*rgb(struct.unpack_from('<H', d, base + c * 2)[0]), 0 if clear and not c else 255))
        out.append((name, w, h, bytes(px)))
    return out

def walker(d, frames):
    """A walking Pokemon: (side, normal colours, shiny colours, 4-bit pixels for each frame)."""
    n = struct.unpack_from('<H', d, 14)[0]
    t = next(a for a in struct.unpack_from(f'<{n}I', d, 16) if d[a:a + 4] == b'TEX0')
    def entries(p):
        q = p + struct.unpack_from('<H', d, p + 6)[0]
        return [q + 4 + i * struct.unpack_from('<H', d, q)[0] for i in range(d[p + 1])]
    data, shades = t + struct.unpack_from('<I', d, t + 20)[0], t + struct.unpack_from('<I', d, t + 0x38)[0]
    paints = [[rgb(v) for v in struct.unpack_from('<16H', d, shades + struct.unpack_from('<H', d, at)[0] * 8)] for at in entries(t + struct.unpack_from('<I', d, t + 0x34)[0])]
    out, side = [], 0
    for at in entries(t + struct.unpack_from('<H', d, t + 14)[0])[:frames]:
        v = struct.unpack_from('<I', d, at)[0]
        a, side = data + (v & 0xFFFF) * 8, 8 << (v >> 20 & 7)
        assert v >> 26 & 7 == 3 and side == 8 << (v >> 23 & 7)
        out.append(d[a:a + side * side // 2])
    return side, paints[0], paints[-1], out

def png(path, w, h, px):
    import zlib
    chunk = lambda k, b: struct.pack('>I', len(b)) + k + b + struct.pack('>I', zlib.crc32(k + b))
    rows = b''.join(b'\0' + bytes(px[y * w * 4:(y + 1) * w * 4]) for y in range(h))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>2I5B', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))

def paste(sheet, sw, px, w, h, x0, y0):
    for y in range(h):
        for x in range(w):
            i = (y * w + x) * 4
            if px[i + 3] and x0 + x < sw and ((y0 + y) * sw + x0 + x + 1) * 4 <= len(sheet):
                sheet[((y0 + y) * sw + x0 + x) * 4:((y0 + y) * sw + x0 + x + 1) * 4] = px[i:i + 4]

SIZES = [[(8, 8), (16, 16), (32, 32), (64, 64)], [(16, 8), (32, 8), (32, 16), (64, 32)], [(8, 16), (8, 32), (16, 32), (32, 64)]]

def poses(ncgr, ncer, nanr, nmcr, nclr, wide, tall, left):
    """Battle poses built from loose parts, each as RGBA bytes. left is how far the picture reaches to the left of the middle."""
    sheet, colours, cells, anims, sets = tiles(unpack(ncgr))[4], palette(unpack(nclr)), unpack(ncer), unpack(nanr), unpack(nmcr)
    count, kind, at = struct.unpack_from('<HHI', cells, 24)
    each = 16 if kind & 1 else 8
    def first(anim):
        frames, values = struct.unpack_from('<2I', anims, 24 + 8)
        start = struct.unpack_from('<I', anims, 24 + struct.unpack_from('<I', anims, 24 + 4)[0] + anim * 16 + 12)[0]
        return struct.unpack_from('<H', anims, 24 + values + struct.unpack_from('<I', anims, 24 + frames + start)[0])[0]
    out = []
    n, _, table, parts = struct.unpack_from('<HHII', sets, 24)
    for i in range(n):
        px = bytearray(wide * tall * 4)
        used, _, begin = struct.unpack_from('<HHI', sets, 24 + table + i * 8)
        # The first part listed is the one in front.
        for k in reversed(range(used)):
            anim, dx, dy, _ = struct.unpack_from('<HhhH', sets, 24 + parts + begin + k * 8)
            cell = first(anim)
            objects, _, start = struct.unpack_from('<HHI', cells, 24 + at + cell * each)
            for q in reversed(range(objects)):
                a, b, c = struct.unpack_from('<3H', cells, 24 + at + count * each + start + q * 6)
                (w, h), tile = SIZES[a >> 14][b >> 14], c & 1023
                x0, y0 = (b & 511) - (512 if b & 256 else 0), (a & 255) - (256 if a & 128 else 0)
                if a & 0x300 == 0x300:
                    x0, y0 = x0 + w // 2, y0 + h // 2
                for y in range(h):
                    for x in range(w):
                        v, X, Y = sheet[(tile // 32 * 8 + y) * 256 + tile % 32 * 8 + x], left + dx + x0 + x, 128 + dy + y0 + y
                        if v and 0 <= X < wide and 0 <= Y < tall:
                            px[(Y * wide + X) * 4:(Y * wide + X + 1) * 4] = bytes((*colours[v], 255))
        out.append(bytes(px))
    return out

# Battle pictures are stored as the hardware sprites that make them up: x, y, width, height.
PIECES = {
    12: [(0, 0, 64, 64), (64, 0, 32, 64), (0, 64, 64, 32), (64, 64, 32, 32)],
    10: [(0, 0, 64, 64), (64, 0, 16, 32), (64, 32, 16, 32), (0, 64, 32, 16), (32, 64, 32, 16), (64, 64, 16, 16)],
}

def picture(ncgr, nclr):
    """A still battle picture as (size, RGBA bytes)."""
    wide, _, cells, _, _ = tiles(unpack(ncgr))
    colours, size, n = palette(unpack(nclr)), wide * 8, 0
    out = bytearray(size * size * 4)
    for x0, y0, w, h in PIECES[wide]:
        for ty in range(0, h, 8):
            for tx in range(0, w, 8):
                for j, v in enumerate(cells[n]):
                    if v:
                        at = ((y0 + ty + j // 8) * size + x0 + tx + j % 8) * 4
                        out[at:at + 4] = bytes((*colours[v], 255))
                n += 1
    return size, out

def cell(ncer, ncgr, nclr, n, wide, tall, flat=False):
    """One picture made of hardware sprites, centred in wide by tall, as RGBA bytes. flat ignores which row of colours it asks for."""
    d, sheet, colours = unpack(ncer), tiles(unpack(ncgr))[2], palette(unpack(nclr))
    count, kind, at = struct.unpack_from('<HHI', d, 24)
    each, spots, step = 16 if kind & 1 else 8, {}, 1 << struct.unpack_from('<I', d, 32)[0]
    objects, _, start = struct.unpack_from('<HHI', d, 24 + at + n * each)
    for q in reversed(range(objects)):
        a, b, c = struct.unpack_from('<3H', d, 24 + at + count * each + start + q * 6)
        w, h = SIZES[a >> 14][b >> 14]
        x0, y0 = (b & 511) - (512 if b & 256 else 0), (a & 255) - (256 if a & 128 else 0)
        if a & 0x300 == 0x300:
            x0, y0 = x0 + w // 2, y0 + h // 2
        for y in range(h):
            for x in range(w):
                v = sheet[(c & 1023) * step + y // 8 * (w // 8) + x // 8][y % 8 * 8 + x % 8]
                if v:
                    spots[x0 + x, y0 + y] = colours[v + (0 if flat else (c >> 12) * 16)]
    left, top = min(x for x, _ in spots), min(y for _, y in spots)
    dx, dy = (wide - 1 - max(x for x, _ in spots) + left) // 2 - left, (tall - 1 - max(y for _, y in spots) + top) // 2 - top
    out = bytearray(wide * tall * 4)
    for (x, y), colour in spots.items():
        if 0 <= x + dx < wide and 0 <= y + dy < tall:
            i = ((y + dy) * wide + x + dx) * 4
            out[i:i + 4] = bytes((*colour, 255))
    return bytes(out)

def screen(nscr, ncgr, nclr):
    """A whole background as RGBA bytes."""
    d, sheet, colours = unpack(nscr), tiles(unpack(ncgr))[2], palette(unpack(nclr))
    w, h = struct.unpack_from('<2H', d, 24)
    out = bytearray(w * h * 4)
    for n, e in enumerate(struct.unpack_from(f'<{w * h // 64}H', d, 36)):
        for q in range(64):
            x, y = q % 8, q // 8
            v = sheet[e & 1023][(7 - y if e & 2048 else y) * 8 + (7 - x if e & 1024 else x)]
            if v:
                i = ((n // (w // 8) * 8 + y) * w + n % (w // 8) * 8 + x) * 4
                out[i:i + 4] = bytes((*colours[(e >> 12) * 16 + v], 255))
    return bytes(out)
