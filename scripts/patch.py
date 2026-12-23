"""Build roms/emerald-modded.gba from an unmodified US Emerald. The original is never written to."""
import hashlib
import pathlib
import struct
import sys
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import trainers
import wild

ROMS = pathlib.Path(__file__).resolve().parent.parent / 'roms'
CLEAN_SHA1 = 'f3ae088181bf583e55daf962a92bb46f4f1d07b7'

# (name, offset, bytes expected in the clean ROM, replacement)
PATCHES = [
    # "ands r0, r1" tests the map's running flag; "ands r0, r0" makes that test always pass.
    # The separate check for tiles that forbid running stays in place.
    ('Run indoors', 0x11A1E8, bytes.fromhex('0840'), bytes.fromhex('0040')),
    # Drop the branch that walks when the Running Shoes flag is unset.
    ('Run from the start', 0x8AF84, bytes.fromhex('14d0'), bytes.fromhex('c046')),
    # Frames per letter for the Slow, Mid and Fast options. Zero would skip button prompts, so 1 is the floor.
    ('Faster text', 0x60F094, bytes([8, 4, 1]), bytes([4, 1, 1])),
]


LEADERS = [265, 266, 267, 268, 269, 270, 271, 272, 261, 262, 263, 264, 335]
SMART_AI = 0b111  # avoid useless moves, go for knockouts, prefer moves that suit the situation


def harder_level(level: int, boss: bool) -> int:
    if level <= 5:
        return level  # the opening battles are already even
    return min(100, level + max(1, round(level * (0.16 if boss else 0.12))))


def iv_floor(level: int) -> int:
    return 0 if level <= 5 else 60 if level < 15 else 120 if level < 30 else 200


def make_harder(rom: bytearray) -> None:
    changed = 0
    for t in trainers.read(bytes(rom)):
        boss = t.ai & SMART_AI == SMART_AI
        for m in t.party:
            struct.pack_into('<HB', rom, m.at, max(m.iv, iv_floor(m.level)), harder_level(m.level, boss))
        if max(m.level for m in t.party) > 5:
            struct.pack_into('<I', rom, t.at + 28, t.ai | SMART_AI)
            changed += 1
    print(f'Harder trainers: {changed} teams')


def level_caps(rom: bytes) -> list[tuple[str, int]]:
    teams = {t.id: t for t in trainers.read(rom)}
    return [(teams[i].name.title(), max(m.level for m in teams[i].party)) for i in LEADERS]


def apply(clean: bytes) -> bytes:
    if hashlib.sha1(clean).hexdigest() != CLEAN_SHA1:
        raise SystemExit('Stopped: this is not the unmodified US ROM.')
    rom = bytearray(clean)
    for name, at, old, new in PATCHES:
        if len(old) != len(new) or rom[at:at + len(old)] != old:
            raise SystemExit(f'Stopped: unexpected bytes at {at:#x} for "{name}".')
        rom[at:at + len(new)] = new
        print(f'{name}: {at:#x} {old.hex(" ")} -> {new.hex(" ")}')
    make_harder(rom)
    print(f'Solo evolutions: {wild.solo_evolutions(rom)}')
    wild.rework(rom)
    return bytes(rom)


if __name__ == '__main__':
    clean = (ROMS / 'original.gba').read_bytes()
    modded = apply(clean)
    (ROMS / 'emerald-modded.gba').write_bytes(modded)
    with zipfile.ZipFile(ROMS / 'emerald-modded.zip', 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        z.writestr('emerald-modded.gba', modded)
    changed = [i for i, (a, b) in enumerate(zip(clean, modded)) if a != b]
    print(f'{len(changed)} bytes changed')
    print('Level caps:', ', '.join(f'{name} {level}' for name, level in level_caps(modded)))
    print('sha1', hashlib.sha1(modded).hexdigest())
