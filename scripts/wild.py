"""Rework wild encounters and trade evolutions in a US Emerald ROM."""
import struct
from collections import Counter

HEADERS, HEADER_SIZE = 0x552D48, 20
STATS, STATS_SIZE = 0x3203CC, 28
EVOLUTIONS, NAMES = 0x32531C, 0x3185C8
ROM_BASE = 0x08000000
SLOTS = (12, 5, 5, 10)  # land, water, rock smash, fishing
RARE_SLOTS = range(8, 12)  # 4%, 4%, 1%, 1% of land encounters
UNUSED = set(range(252, 277))
UNOWN = 201
LEGENDARY = {144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251, *range(401, 411)}
FRIENDSHIP, FRIENDSHIP_DAY, FRIENDSHIP_NIGHT, LEVEL, TRADE, TRADE_ITEM = 1, 2, 3, 4, 5, 6
TRADE_LEVEL = 37
BRANCHES = {199: FRIENDSHIP, 374: FRIENDSHIP_DAY, 375: FRIENDSHIP_NIGHT}


def name(rom, species: int) -> str:
    out = ''
    for b in rom[NAMES + species * 11:NAMES + species * 11 + 11]:
        if b == 0xFF:
            break
        out += chr(65 + b - 0xBB) if 0xBB <= b <= 0xD4 else ' '
    return out.strip().title()


def evolutions(rom, species: int):
    for k in range(5):
        at = EVOLUTIONS + species * 40 + k * 8
        method, param, target = struct.unpack_from('<3H', rom, at)
        if method:
            yield at, method, param, target


def tables(rom) -> dict[int, int]:
    """Every encounter list as {offset: kind}; areas that share a list appear once."""
    found, at = {}, HEADERS
    while rom[at] != 0xFF:
        for kind in range(4):
            info = struct.unpack_from('<I', rom, at + 4 + kind * 4)[0]
            if info:
                found[struct.unpack_from('<I', rom, info - ROM_BASE + 4)[0] - ROM_BASE] = kind
        at += HEADER_SIZE
    return found


def slots(rom, table: int, kind: int):
    for i in range(SLOTS[kind]):
        at = table + i * 4
        low, high, species = struct.unpack_from('<BBH', rom, at)
        if not (1 <= low <= 100 and 1 <= high <= 100 and 1 <= species <= 411):
            raise ValueError(f'encounter at {at:#x} does not look right')
        yield i, at, low, high, species


def solo_evolutions(rom: bytearray) -> int:
    changed = 0
    for species in range(1, 412):
        for at, method, _, target in list(evolutions(rom, species)):
            if method in (TRADE, TRADE_ITEM):
                new = BRANCHES.get(target, LEVEL)
                struct.pack_into('<2H', rom, at, new, TRADE_LEVEL if new == LEVEL else 0)
                changed += 1
    return changed


def grown(rom, species: int, level: int) -> int:
    while True:
        ready = [t for _, m, p, t in evolutions(rom, species) if m == LEVEL and p <= level]
        if not ready:
            return species
        species = ready[0]


def rework(rom: bytearray) -> dict[int, list[tuple[int, str]]]:
    found = tables(rom)
    seen = Counter(s for t, kind in found.items() for *_, s in slots(rom, t, kind))
    evolved = {t for s in range(1, 412) for *_, t in evolutions(rom, s)}
    skip = UNUSED | LEGENDARY | evolved | {UNOWN}

    def family(species):
        out = {species}
        for *_, t in evolutions(rom, species):
            out |= family(t)
        return out

    def strength(species):
        return sum(rom[STATS + species * STATS_SIZE:STATS + species * STATS_SIZE + 6])

    fresh = sorted((s for s in range(1, 412) if s not in skip and not family(s) & set(seen)), key=strength)

    for t, kind in found.items():
        for _, at, low, high, _ in list(slots(rom, t, kind)):
            if high > 5:
                rom[at], rom[at + 1] = (min(100, v + max(1, round(v * 0.1))) for v in (low, high))

    land = [t for t, kind in found.items() if kind == 0]
    spots = []
    for t in land:
        for i, at, _, high, species in slots(rom, t, 0):
            if i in RARE_SLOTS and seen[species] > 1:
                seen[species] -= 1
                spots.append((high, i, t, at))
    spots.sort()
    placed = {}
    for n, (level, i, t, at) in enumerate(spots):
        species = grown(rom, fresh[n * len(fresh) // len(spots)], level)
        struct.pack_into('<H', rom, at + 2, species)
        placed.setdefault(t, []).append((level, name(rom, species)))
    print(f'Wild encounters: {len(fresh)} new families across {len(placed)} of {len(land)} grass and cave lists')
    return placed
