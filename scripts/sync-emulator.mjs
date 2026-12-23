import { copyFileSync, mkdirSync } from 'node:fs';

const from = new URL('../node_modules/@thenick775/mgba-wasm/dist/', import.meta.url);
const to = new URL('../public/emulator/', import.meta.url);
mkdirSync(to, { recursive: true });
for (const f of ['mgba.wrapper.js', 'mgba.js', 'mgba.wasm', 'mgba.data']) copyFileSync(new URL(f, from), new URL(f, to));
