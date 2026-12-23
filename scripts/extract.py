import hashlib, pathlib, zipfile
root = pathlib.Path(__file__).resolve().parent.parent
with zipfile.ZipFile(root / 'roms/zip/original.zip') as z:
    games = [i for i in z.infolist() if i.filename.lower().endswith('.gba')]
    assert len(games) == 1 and games[0].file_size <= 32 << 20, 'expected exactly one GBA game'
    data = z.read(games[0])
(root / 'roms/original.gba').write_bytes(data)
print(len(data), data[0xa0:0xb0], hashlib.sha1(data).hexdigest())
