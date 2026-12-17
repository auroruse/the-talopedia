/**
 * The editor's server on this machine, with a copy of the repository for GitHub: `npm run server`, then the dev server
 * (PUBLIC_TALOPEDIA_SERVER=http://localhost:8790 in .env.development.local). Publishing lands in .local-server/ and
 * nowhere else; `git -C .local-server log -p main` shows it. Delete that folder to start over.
 */
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { standIn } from './stand-in.mjs';

const PORT = 8790, s = await standIn(process.argv[2] || fileURLToPath(new URL('../.local-server', import.meta.url)));
createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  // Signing in as anybody, which only this has: the editor's Sign In comes here when it is pointed at this machine.
  if (url.pathname === '/login') {
    const back = new URL(url.searchParams.get('return') || 'http://localhost:4332/edit');
    if (back.hostname !== 'localhost') { res.writeHead(400); res.end(); return; }
    res.writeHead(302, { location: `${back.href.split('#')[0]}#avium_session=${s.session(back.searchParams.get('as') || 'auroruse')}` });
    res.end();
    return;
  }
  const parts = [];
  for await (const c of req) parts.push(c);
  const r = await s.fetch(new Request(url, { method: req.method, headers: req.headers, body: parts.length ? Buffer.concat(parts) : undefined }));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
  console.log(`${r.status} ${req.method} ${url.pathname}`);
}).listen(PORT, 'localhost', () => console.log(`The Talopedia's server is at http://localhost:${PORT}, saving to ${s.dir}`));
