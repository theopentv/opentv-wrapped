// node server.mjs: the page and its one lookup, for running it yourself. Writes no file and no log of what was asked.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequestPost } from './functions/api/wrapped.js';
const site = fileURLToPath(new URL('./site', import.meta.url)), port = Number(process.env.PORT ?? 8080);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.zip': 'application/zip' };
if (!process.env.TMDB_TOKEN) console.log('TMDB_TOKEN is not set: the cards still work, without posters and with estimated hours.');
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/api/wrapped') {
      if (req.method !== 'POST') return res.writeHead(405).end();
      let body = '';
      for await (const part of req) if ((body += part).length > 4000) return res.writeHead(413).end();
      const r = await onRequestPost({ request: { text: async () => body }, env: process.env });
      return res.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text());
    }
    if (path === '/') return res.writeHead(302, { location: '/wrapped/' }).end();
    const file = join(site, normalize(path.endsWith('/') ? `${path}index.html` : path));
    const data = file.startsWith(site) ? await readFile(file) : null;
    if (!data) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data);
  } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
}).listen(port, () => console.log(`Wrapped is on http://localhost:${port}`));
