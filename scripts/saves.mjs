import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const NAME = /^(BPEE-[0-9a-f]{8}(\.ss[0-9]|(-online)?(_auto\.ss|\.sav)|-online_(lost|last)\.ss)|emerald-(modded|online)\.sav|hero\.json)$/;
const LIMIT = 1024 * 1024, KEEP_OLD_AFTER = 10 * 60_000;

/** Keeps the game's saves as files in this project, so clearing the browser cannot lose them. Development server only. */
export function saves(folder, art) {
  const read = async (req) => {
    const parts = [];
    let size = 0;
    for await (const part of req) {
      size += part.length;
      if (size > LIMIT) return null;
      parts.push(part);
    }
    return Buffer.concat(parts);
  };
  const handle = async (req, res) => {
    const end = (code, body = '') => { res.statusCode = code; res.setHeader('Cache-Control', 'no-store'); res.end(body); };
    // Another website can send plain requests to localhost, but it cannot add this header without permission.
    if (req.headers['x-rom-lab'] !== '1') return end(403);
    const name = (req.url ?? '').split('?')[0].slice(1);
    if (!name && req.method === 'GET') {
      const names = (await readdir(folder).catch(() => [])).filter((n) => NAME.test(n));
      return end(200, JSON.stringify(await Promise.all(names.map(async (n) => ({ name: n, at: (await stat(join(folder, n))).mtimeMs })))));
    }
    if (!NAME.test(name)) return end(400);
    const path = join(folder, name);
    if (req.method === 'GET') {
      const data = await readFile(path).catch(() => null);
      return data ? end(200, data) : end(404);
    }
    if (req.method === 'DELETE') {
      if (!name.includes('online')) return end(403);
      await Promise.all([path, `${path}.old`].map((p) => rm(p, { force: true })));
      return end(204);
    }
    if (req.method !== 'PUT') return end(405);
    const data = await read(req);
    if (!data?.length) return end(413);
    await mkdir(folder, { recursive: true });
    const before = await stat(path).catch(() => null);
    if (before && Date.now() - before.mtimeMs > KEEP_OLD_AFTER) await rename(path, `${path}.old`);
    await writeFile(`${path}.part`, data);
    await rename(`${path}.part`, path);
    return end(204);
  };
  return {
    name: 'rom-lab-saves',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/art/black.pack', async (req, res) => {
        const data = req.headers['x-rom-lab'] === '1' ? await readFile(art).catch(() => null) : null;
        res.statusCode = data ? 200 : 404;
        res.end(data ?? '');
      });
      server.middlewares.use('/saves', (req, res) => { handle(req, res).catch((e) => { server.config.logger.error(`saves: ${e.message}`); res.statusCode = 500; res.end(); }); });
    },
  };
}
