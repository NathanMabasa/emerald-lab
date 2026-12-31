import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { saves } from './scripts/saves.mjs';

const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };

export default defineConfig({
  plugins: [saves(fileURLToPath(new URL('saves', import.meta.url)), fileURLToPath(new URL('roms/black/black.pack', import.meta.url)))],
  server: { headers, cors: false, watch: { ignored: ['**/saves/**'] }, fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/roms/**', '*.gba', '*.sav'] } },
  preview: { headers },
});
