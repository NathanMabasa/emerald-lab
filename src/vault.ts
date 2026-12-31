import type { mGBAEmulator } from '@thenick775/mgba-wasm';

/** Copies saves to files in the project folder and brings them back when the browser has lost them. */
const HEADERS = { 'x-rom-lab': '1' };
const placeOf = (m: mGBAEmulator, name: string) => {
  const { autosave, savePath, saveStatePath } = m.filePaths();
  return `${name.endsWith('_auto.ss') ? autosave : name.endsWith('.sav') ? savePath : saveStatePath}/${name}`;
};

export async function keep(name: string, data: Uint8Array | string): Promise<boolean> {
  try { return (await fetch(`/saves/${name}`, { method: 'PUT', headers: HEADERS, body: typeof data === 'string' ? data : new Uint8Array(data) })).ok; } catch { return false; }
}

export async function recall(name: string): Promise<Response | null> {
  try { const r = await fetch(`/saves/${name}`, { headers: HEADERS }); return r.ok ? r : null; } catch { return null; }
}

export function keepFile(m: mGBAEmulator, name: string): Promise<boolean> {
  return keep(name, m.FS.readFile(placeOf(m, name)) as Uint8Array);
}

/** Deletes saves here and in the folder. Returns false when the folder still has one. */
export async function erase(m: mGBAEmulator, which: (name: string) => boolean): Promise<boolean> {
  let names: string[];
  try { names = (await (await fetch('/saves/', { headers: HEADERS })).json() as { name: string }[]).map((k) => k.name).filter(which); } catch { return false; }
  for (const name of names) if (!(await fetch(`/saves/${name}`, { method: 'DELETE', headers: HEADERS }).catch(() => null))?.ok) return false;
  const { autosave, savePath, saveStatePath } = m.filePaths();
  for (const folder of new Set([autosave, savePath, saveStatePath])) for (const name of (m.FS.readdir(folder) as string[]).filter((n) => n !== '.' && n !== '..' && which(n))) m.FS.unlink(`${folder}/${name}`);
  await m.FSSync();
  return true;
}

/** The newer copy wins, whichever side it is on. Returns what could not be read, because that is not the same as having no save. */
export async function restore(m: mGBAEmulator): Promise<string[]> {
  const missed: string[] = [];
  let kept: { name: string; at: number }[];
  try { kept = await (await fetch('/saves/', { headers: HEADERS })).json() as typeof kept; } catch { return ['everything']; }
  for (const { name, at } of kept.filter((k) => !k.name.endsWith('.json'))) {
    const path = placeOf(m, name), here = m.FS.analyzePath(path).exists ? Number(m.FS.stat(path).mtime) : 0;
    if (here >= at - 1000) continue;
    const r = await recall(name);
    if (!r) { missed.push(name); continue; }
    m.FS.writeFile(path, new Uint8Array(await r.arrayBuffer()));
    m.FS.utime(path, at, at);
  }
  await m.FSSync();
  return missed;
}
