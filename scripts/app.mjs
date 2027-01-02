// Gathers the built game, the player's own cartridge copy and artwork into the folder the iPhone and Mac app carries.
// --from <folder>  where roms/ and saves/ are, when not in this project
// --without-games  leave the cartridge copy and artwork out, for TestFlight. Each player adds those files on their own device
// --with-saves     take the player's saves along, for their own device only
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { icon } from './icon.mjs';
import { NAME } from './saves.mjs';

const { values } = parseArgs({ options: { from: { type: 'string' }, 'with-saves': { type: 'boolean', default: false }, 'without-games': { type: 'boolean', default: false } } });
const project = fileURLToPath(new URL('..', import.meta.url)), from = resolve(values.from ?? project), game = join(project, 'ios/Emerald/Game');
const rom = join(from, 'roms/emerald-modded.gba'), art = [project, from].map((f) => join(f, 'roms/black/black.pack')).find(existsSync) ?? join(from, 'roms/black/black.pack'), saves = join(from, 'saves');
for (const file of [join(project, 'dist/index.html'), rom, art]) if (!existsSync(file)) throw new Error(`Missing ${file}`);

const share = values['without-games'], phones = join(project, 'ios/Emerald/ForPhones');
if (share && values['with-saves']) throw new Error('A build to share cannot carry saves.');

rmSync(game, { recursive: true, force: true });
cpSync(join(project, 'dist'), game, { recursive: true });
// The app is the game itself, so nothing in its page may offer to open one.
const front = join(game, 'index.html'), page = readFileSync(front, 'utf8').replace(/<!-- only in a browser -->.*?<!-- end -->/s, '');
if (/\broms?\b|\.gba|emulator/i.test(page)) throw new Error('The page still offers to open a game file, so the app was not built.');
writeFileSync(front, page);
const cartridge = readFileSync(rom), own = { 'emerald.gba': cartridge, 'black.pack': gunzipSync(readFileSync(art)) }, place = share ? phones : join(game, 'art');
rmSync(phones, { recursive: true, force: true });
mkdirSync(place, { recursive: true });
for (const [name, data] of Object.entries(own)) writeFileSync(join(place, name), data);
writeFileSync(join(game, 'needs.json'), JSON.stringify({ inside: !share, files: Object.entries(own).map(([name, data]) => ({ name, size: data.length, sha256: createHash('sha256').update(data).digest('hex') })) }));
writeFileSync(join(game, 'icon.png'), icon(cartridge, 256));
writeFileSync(join(project, 'ios/Emerald/App/Assets.xcassets/AppIcon.appiconset/icon.png'), icon(cartridge, 1024));
const kept = values['with-saves'] && existsSync(saves) ? readdirSync(saves).filter((name) => NAME.test(name)) : [];
if (kept.length) mkdirSync(join(game, 'start'));
for (const name of kept) cpSync(join(saves, name), join(game, 'start', name), { preserveTimestamps: true });
console.log(kept.length ? `The app is ready to build, with ${kept.length} of your saves.` : 'The app is ready to build, with a new story.');
