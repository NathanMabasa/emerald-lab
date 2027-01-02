// Looks over the front of every building in every outdoor area, with the game's own map code and the player's own cartridge copy.
// --from <folder>  where roms/ is, when not in this project
// --accept         remember the buildings as they are now, after looking at the ones that changed
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { standIn } from './canvas.mjs';
import { faults, lying } from './faults.mjs';

const project = fileURLToPath(new URL('..', import.meta.url)), known = join(project, 'tests/buildings.json');
const ROM_SIZE = 0x1000000, GROUPS = 0x486578, GROUP_COUNT = 34, MOST_WORKERS = 6, BUILDING = 3, BORDER = 7, NO_SQUARE = 0x3ff, FRONT_DOOR = 0x69;

/** Every building in this worker's share of the areas: its name, its faults, and a mark that changes whenever its front does. */
async function look({ rom, share, of }) {
  standIn();
  const { createServer } = await import('vite');
  const vite = await createServer({ root: project, configFile: false, logLevel: 'error', appType: 'custom', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const [{ World, drawnSquares }, { Ahead }, { Land }, { Sheet }, { frontage }] = await Promise.all(['world', 'ahead', 'land', 'sheet', 'frontage'].map((name) => vite.ssrLoadModule(`/src/${name}.ts`)));
    const b = new ArrayBuffer(ROM_SIZE), u8 = new Uint8Array(b), u32 = new Uint32Array(b), memory = { u8, u16: new Uint16Array(b), u32, wram: 0, rom: 0, vram: 0 }, world = new World(), ahead = new Ahead(), seen = [], squares = [];
    u8.set(readFileSync(rom));
    const lists = [...Array.from({ length: GROUP_COUNT }, (_, g) => u32[(GROUPS >> 2) + g] - 0x08000000), GROUPS], areas = [];
    for (let g = 0; g < GROUP_COUNT; g++) for (let n = 0; n < (lists[g + 1] - lists[g]) / 4; n++) { const header = ahead.header(memory, g, n); if (header !== null) areas.push({ name: `${g}.${n}`, header }); }
    for (const { name, header } of areas.filter((_, i) => i % of === share)) {
      const next = ahead.layout(memory, header), work = world.draft(next.memory, next.map);
      let step;
      do step = work.next(); while (!step.done);
      const { width, height, data } = next.map, { kind } = world.survey(next.map, false), values = next.memory.u16.subarray((next.memory.wram + data) >> 1).subarray(0, width * height), ids = [...values].map((v) => v & 0x3ff);
      squares.push({ name, wide: width, up: [...kind].map((k) => k === BUILDING), door: ids.map((id) => world.behaviour(id) === FRONT_DOOR), key: ids.map((id, i) => (values[i] === NO_SQUARE ? null : `${world.tileset(id).set}:${id}`)) });
      // The game weighs an area before it is drawn. Too low a guess would have it build and throw away areas without end.
      const guess = drawnSquares(next.map.width - BORDER * 2 - 1, next.map.height - BORDER * 2);
      if (step.value.wide * step.value.tall !== guess) throw new Error(`${name} takes ${step.value.wide * step.value.tall} squares and not ${guess}`);
      const plan = step.value, { left, top, upright, ground } = plan, fine = ground.width / upright.width, land = new Land(plan);
      land.sheet = new Sheet(upright.getContext('2d'));
      const at = (sheet, size) => (x, y) => sheet.px[Math.floor((y - top) * size) * sheet.width + Math.floor((x - left) * size)], dot = at(upright, 16);
      const paving = (c) => new Set(new Uint32Array(ground.getContext('2d').getImageData((c.x - left) * 16 * fine, (c.end - top) * 16 * fine, 16 * fine, 16 * fine).data.buffer));
      for (const [i, columns] of plan.houses.entries()) {
        const faces = land.faces(columns), { storeys } = frontage(columns), mark = createHash('sha256').update(JSON.stringify([storeys, faces.map(({ x, to, by, sill, end }) => [x, to, by, sill, end])]));
        for (const c of columns) { mark.update(JSON.stringify([c.x, c.top, c.end])); for (let y = c.top; y < c.end; y += 1 / 16) for (let x = c.x; x < c.x + 1; x += 1 / 16) mark.update(String(dot(x, y))); }
        for (const f of faces) for (let y = f.sill; y < f.end; y += 1 / 16) for (let x = f.x; x < f.to; x += 1 / 16) mark.update(String(dot(x, y)));
        seen.push({ name: `${name}#${i}`, from: columns[0].x, to: columns.at(-1).x, mark: mark.digest('hex').slice(0, 12), faults: faults({ columns, faces, storeys, dot, ground: paving }) });
      }
    }
    return { areas: areas.length, seen, squares };
  } finally { await vite.close(); }
}

async function main() {
  const { values } = parseArgs({ options: { from: { type: 'string' }, accept: { type: 'boolean', default: false } } }), rom = join(resolve(values.from ?? project), 'roms/emerald-modded.gba');
  if (!existsSync(rom)) throw new Error(`Missing ${rom}. Add --from with the folder that holds roms/.`);
  const of = Math.max(1, Math.min(MOST_WORKERS, availableParallelism() - 2));
  const shares = await Promise.all(Array.from({ length: of }, (_, share) => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { rom, share, of } });
    worker.once('message', done).once('error', fail).once('exit', (code) => fail(new Error(`A worker stopped early (${code})`)));
  })));
  const flat = lying(shares.flatMap((s) => s.squares)).map(({ name, squares }) => {
    const { wide } = shares.flatMap((s) => s.squares).find((a) => a.name === name), x = squares.map((i) => (i % wide) - BORDER), y = squares.map((i) => Math.floor(i / wide) - BORDER);
    return { name: `${name} flat ${Math.min(...x)},${Math.min(...y)}`, from: Math.min(...x), to: Math.max(...x), flat: true, mark: String(squares.length), faults: [] };
  });
  const seen = [...shares.flatMap((s) => s.seen), ...flat].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })), was = existsSync(known) ? JSON.parse(readFileSync(known, 'utf8')) : {}, now = Object.fromEntries(seen.map((s) => [s.name, s.mark]));
  const where = (s) => `${s.name} (squares ${s.from} to ${s.to})`, broken = seen.filter((s) => s.faults.length), changed = seen.filter((s) => was[s.name] !== s.mark), gone = Object.keys(was).filter((name) => !now[name]);
  if (!seen.length) throw new Error('No buildings were found, so nothing was checked.');
  console.log(`${seen.length - flat.length} buildings in ${shares[0].areas} areas.`);
  for (const s of broken) console.log(`FAULT    ${where(s)}: ${s.faults.join(', ')}`);
  if (values.accept && !broken.length) { writeFileSync(known, `${JSON.stringify(now, null, 1)}\n`); console.log(`Remembered. ${changed.length + gone.length} had changed.`); return; }
  for (const s of changed) console.log(`${s.flat ? 'FLAT    ' : 'CHANGED '} ${where(s)}`);
  for (const name of gone) console.log(`GONE     ${name}`);
  const fine = !broken.length && !changed.length && !gone.length;
  console.log(fine ? 'No faults, and nothing has changed.' : broken.length ? 'Fix the faults first.' : 'Look at these in the game. If they are right, run this again with --accept.');
  process.exitCode = fine ? 0 : 1;
}

if (isMainThread) await main();
else parentPort.postMessage(await look(workerData));
