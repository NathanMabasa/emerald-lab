import pathlib
r = (pathlib.Path(__file__).resolve().parent.parent / 'roms/original.gba').read_bytes()
def find(p):
    out, i = [], r.find(p)
    while i >= 0:
        out.append(i); i = r.find(p, i + 1)
    return out
print('code near 0x11A1E8:', r[0x11A1D0:0x11A210].hex(' ', 2))
for i in find(bytes([8, 4, 1])):
    refs = [x for x in find((0x08000000 + i).to_bytes(4, 'little')) if x % 4 == 0]
    if refs: print('delay table candidate', hex(i), r[i-4:i+12].hex(' '), 'refs', [hex(x) for x in refs])
