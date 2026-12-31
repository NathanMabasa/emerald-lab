"""Packs the artwork the player needs from your own copy of Pokemon Black. Run: python3 scripts/black.py [folder of black.nds] [folder for black.pack]"""
import gzip, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from nds import Cart, PIECES, cell, narc, palette, picture, poses, screen, textures, tiles, unpack, walker

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent.parent / 'roms' / 'black'
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT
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
    out += picture(fronts[who * 8], fronts[who * 8 + 7])[1]
    throw = poses(*(backs[who * 8 + n] for n in (1, 2, 3, 4, 7)), 112, 80, 60)
    assert len(throw) == 5
    out += b''.join(throw)
at = WALKING
for n in range(1, SPECIES + 1):
    side, normal, shiny, frames = walker(walkers[at], 6)
    assert len(frames) == 6 and side in (32, 64)
    out += bytes([side]) + b''.join(bytes((*c, 255)) for c in normal + shiny) + b''.join(frames)
    at += 1 + FORMS.get(n, 0)
# The menu's own pictures, each centred in 48 by 32, then one of its buttons and a square of its paper.
menu, bar, sky, items = (narc(cart.read(n)) for n in ('a/0/7/1', 'a/0/2/8', 'a/0/1/1', 'a/0/2/5'))
gadget = [i for i, f in enumerate(items) if unpack(f)[:4] == b'RGCN'][330 + 117]
for cells, sheet, paint, n in [
    *((menu[a], menu[b], menu[1], n) for a, b, n in ((26, 11, 1), (23, 8, 1), (22, 7, 1), (21, 6, 1), (25, 10, 1), (24, 9, 1), (20, 5, 1))),
    (menu[27], items[gadget], None, items[gadget + 1]), (bar[10], bar[8], bar[4], 1), (bar[10], bar[8], bar[4], 0),
    *((sky[117], sky[115], sky[116], n) for n in (11, 12, 14, 16, 17)),
]:
    out += cell(cells, sheet, paint or n, 0 if paint is None else n, 48, 32, flat=paint is None)
paper, panels = screen(menu[14], menu[2], menu[0]), screen(menu[16], menu[2], menu[0])
crop = lambda px, x, y, w, h: b''.join(px[(row * 256 + x) * 4:(row * 256 + x + w) * 4] for row in range(y, y + h))
out += crop(panels, 3, 24, 123, 43) + crop(paper, 64, 64, 16, 16)
(OUT / 'black.pack').write_bytes(gzip.compress(bytes(out), 9, mtime=0))
print(len(out), 'bytes,', (OUT / 'black.pack').stat().st_size, 'packed')
