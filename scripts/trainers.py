"""Read trainer teams from a US Emerald ROM."""
import struct
from dataclasses import dataclass

TABLE, COUNT, SIZE = 0x310030, 855, 40
ROM_BASE = 0x08000000
MON_SIZE = {0: 8, 1: 16, 2: 8, 3: 16}  # keyed by party flags: bit 0 custom moves, bit 1 held items


@dataclass(frozen=True)
class Mon:
    at: int
    iv: int
    level: int
    species: int


@dataclass(frozen=True)
class Trainer:
    id: int
    at: int
    name: str
    ai: int
    party_at: int
    party: tuple[Mon, ...]


def text(raw: bytes) -> str:
    out = ''
    for b in raw:
        if b == 0xFF:
            break
        out += chr(ord('A') + b - 0xBB) if 0xBB <= b <= 0xD4 else chr(ord('a') + b - 0xD5) if 0xD5 <= b <= 0xEE else ' ' if b == 0 else '&' if b == 0x2D else '?'
    return out


def read(rom: bytes) -> list[Trainer]:
    found = []
    for i in range(1, COUNT):
        at = TABLE + i * SIZE
        flags, size, pointer = rom[at], rom[at + 32], struct.unpack_from('<I', rom, at + 36)[0]
        ai = struct.unpack_from('<I', rom, at + 28)[0]
        party_at = pointer - ROM_BASE
        if flags not in MON_SIZE or not 1 <= size <= 6 or not 0 < party_at < len(rom) - 96:
            raise ValueError(f'trainer {i} at {at:#x} does not look right')
        party = []
        for k in range(size):
            m = party_at + k * MON_SIZE[flags]
            iv, level, _, species = struct.unpack_from('<HBBH', rom, m)
            if iv > 255 or not 1 <= level <= 100 or not 1 <= species <= 411:
                raise ValueError(f'trainer {i} party member {k} at {m:#x} does not look right')
            party.append(Mon(m, iv, level, species))
        found.append(Trainer(i, at, text(rom[at + 4:at + 16]), ai, party_at, tuple(party)))
    return found
