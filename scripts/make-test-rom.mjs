// Original homebrew test ROM: fills the screen with a colour derived from the pressed buttons.
import { mkdirSync, writeFileSync } from 'node:fs';

const rom = Buffer.alloc(0x400);
rom.writeUInt32LE(0xea00002e, 0);
rom.write('LABTEST', 0xa0, 'latin1');
rom.write('ZZZZ', 0xac, 'latin1');
rom[0xb2] = 0x96;
let sum = 0;
for (let i = 0xa0; i < 0xbd; i++) sum = (sum - rom[i]) & 0xff;
rom[0xbd] = (sum - 0x19) & 0xff;
const program = [
  0xe3a00301, 0xe3a01b01, 0xe2811003, 0xe1c010b0, 0xe2805e13, 0xe1d540b0,
  0xe3a02406, 0xe3a03c96, 0xe0c240b2, 0xe2533001, 0x1afffffc, 0xeafffff8,
];
program.forEach((op, i) => rom.writeUInt32LE(op, 0xc0 + i * 4));
const dir = new URL('../tests/homebrew/', import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('labtest.rom', dir), rom);
