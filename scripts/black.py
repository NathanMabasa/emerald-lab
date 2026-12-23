"""Packs the artwork the player needs from your own copy of Pokemon Black. Run: python3 scripts/black.py"""
import gzip, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from nds import Cart, PIECES, narc, palette, picture, textures, tiles, unpack, walker

ROOT = Path(__file__).parent.parent / 'roms' / 'black'
# Walking Pokemon sit in dex order, with extra pictures after those whose females or forms look different.
WALKING, FORMS = 198, {3: 1, 25: 1, 154: 1, 172: 1, 201: 27, 202: 1, 208: 1, 214: 1}
SPECIES, MON, HEROES = 386, 20, ((6, 7, 8), (9, 10, 11))

def indexed(ncgr):
    wide, _, cells, _, _ = tiles(unpack(ncgr))
    px, n = bytearray(96 * 96), 0
    for x0, y0, w, h in PIECES[wide]:
        for ty in range(0, h, 8):
            for tx in range(0, w, 8):
                for j, v in enumerate(cells[n]):
                    px[(y0 + ty + j // 8) * 96 + x0 + tx + j % 8] = v
                n += 1
    return bytes(px[i] | px[i + 1] << 4 for i in range(0, len(px), 2))

def colours(nclr):
    return b''.join(bytes((*c, 255)) for c in (palette(unpack(nclr)) + [(0, 0, 0)] * 16)[:16])

cart = Cart(ROOT / 'black.nds')
if cart.d[12:15] != b'IRB':
    sys.exit('That is not Pokemon Black.')
mons, fronts, backs, walkers = (narc(cart.read(n)) for n in ('a/0/0/4', 'a/0/7/2', 'a/0/6/4', 'a/0/4/9'))
out = bytearray()
for n in range(1, SPECIES + 1):
    at = n * MON
    out += indexed(mons[at]) + indexed(mons[at + 9]) + colours(mons[at + 18]) + colours(mons[at + 19])
for who, files in enumerate(HEROES):
    frames = [t for f, count in zip(files, (24, 16, 4)) for t in textures(walkers[f])[:count]]
    assert len(frames) == 44 and all(t[1:3] == (32, 32) for t in frames)
    out += b''.join(t[3] for t in frames)
    for art in (fronts, backs):
        size, px = picture(art[who * 8], art[who * 8 + 7])
        if art is backs:
            for y in range(size):
                px[(y * size + 63) * 4:(y + 1) * size * 4] = bytes((size - 63) * 4)
        out += px
at = WALKING
for n in range(1, SPECIES + 1):
    side, normal, shiny, frames = walker(walkers[at], 6)
    assert len(frames) == 6 and side in (32, 64)
    out += bytes([side]) + b''.join(bytes((*c, 255)) for c in normal + shiny) + b''.join(frames)
    at += 1 + FORMS.get(n, 0)
(ROOT / 'black.pack').write_bytes(gzip.compress(bytes(out), 9, mtime=0))
print(len(out), 'bytes,', (ROOT / 'black.pack').stat().st_size, 'packed')
