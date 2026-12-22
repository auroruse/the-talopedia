/**
 * GitHub and the registry, as far as the server asks anything of them, kept in a copy of this repository: what a save
 * commits can be looked at with git, and nothing leaves this machine. Used by local.mjs and test.mjs.
 */
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import worker from './worker.js';

const HERE = fileURLToPath(new URL('..', import.meta.url));
const REPO = 'auroruse/the-talopedia';

/** A copy of the repository at `dir` (made if it is not there), and the environment a Worker would have. */
export async function standIn(dir) {
  if (!existsSync(dir)) {
    execFileSync('git', ['clone', '-q', '--bare', '--single-branch', '--branch', 'main', HERE, dir]);
    execFileSync('git', ['-C', dir, 'update-ref', 'refs/heads/main', execFileSync('git', ['-C', HERE, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()]);
  }
  const run = (args, input, env) => execFileSync('git', ['-C', dir, ...args], { input, maxBuffer: 1 << 28, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  const git = (...args) => run(args).toString().trim();
  const has = (spec) => { try { return git('rev-parse', '--verify', '-q', spec); } catch { return null; } };
  // The accounts as they are here, where main does not have them yet.
  if (!has('main:src/lib/accounts.json')) {
    const env = { GIT_INDEX_FILE: `${dir}/stand-in-first`, GIT_AUTHOR_NAME: 'stand-in', GIT_AUTHOR_EMAIL: 'x@x', GIT_COMMITTER_NAME: 'stand-in', GIT_COMMITTER_EMAIL: 'x@x' };
    run(['read-tree', 'main'], null, env);
    run(['update-index', '--add', '--cacheinfo', `100644,${run(['hash-object', '-w', '--stdin'], readFileSync(`${HERE}src/lib/accounts.json`)).toString().trim()},src/lib/accounts.json`], null, env);
    git('update-ref', 'refs/heads/main', run(['commit-tree', run(['write-tree'], null, env).toString().trim(), '-p', 'main'], 'accounts', env).toString().trim());
  }
  const asked = [];                              // every request made of GitHub, for the tests to count
  const commitOf = (sha) => {
    const [tree, parent, name, email, date, done, message] = git('log', '-1', '--format=%T%x00%P%x00%an%x00%ae%x00%aI%x00%cI%x00%B', sha).split('\0');
    return { sha, tree: { sha: tree }, parents: parent.split(' ').filter(Boolean).map((p) => ({ sha: p })), author: { name, email, date }, committer: { date: done }, message: message.trimEnd() };
  };

  function answer(method, path, q, b) {
    const at = path.replace(`/repos/${REPO}`, '');
    if (at === '/installation') return [200, { id: 1 }];
    if (path === '/app/installations/1/access_tokens') return [201, { token: 'local', expires_at: new Date(Date.now() + 3_600_000).toISOString() }];
    if (path === '/graphql') {
      const repository = {};
      for (const m of b.query.matchAll(/(f\d+): object\(expression: ("(?:[^"\\]|\\.)*")\) \{ \.\.\. on Blob \{ ([a-zA-Z ]*)\}/g)) {
        const oid = has(JSON.parse(m[2]));
        repository[m[1]] = oid ? { oid, isTruncated: false, ...(/text/.test(m[3]) ? { text: run(['cat-file', 'blob', oid]).toString() } : null) } : null;
      }
      return [200, { data: { repository } }];
    }
    let m;
    if ((m = path.match(/^\/users\/(.+)$/))) return [200, { login: decodeURIComponent(m[1]), id: 1000 + m[1].length }];
    if ((m = at.match(/^\/git\/ref\/(heads\/.+)$/))) { const sha = has(`refs/${m[1]}`); return sha ? [200, { ref: `refs/${m[1]}`, object: { sha } }] : [404, { message: 'Not Found' }]; }
    if ((m = at.match(/^\/git\/matching-refs\/(.+)$/))) {
      return [200, git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads').split('\n').map((l) => l.split(' ')).filter(([r]) => r.startsWith(`refs/${m[1]}`)).map(([ref, sha]) => ({ ref, object: { sha } }))];
    }
    if (at === '/git/refs' && method === 'POST') { git('update-ref', b.ref, b.sha); return [201, {}]; }
    if ((m = at.match(/^\/git\/refs\/(heads\/.+)$/))) {
      const ref = `refs/${m[1]}`, now = has(ref);
      if (!now) return [422, { message: 'Reference does not exist' }];
      if (method === 'DELETE') { git('update-ref', '-d', ref); return [204, null]; }
      if (git('merge-base', now, b.sha) !== now) return [422, { message: 'Update is not a fast forward' }];
      git('update-ref', ref, b.sha, now);
      return [200, {}];
    }
    if (at === '/git/blobs') return [201, { sha: run(['hash-object', '-w', '--stdin'], Buffer.from(b.content, b.encoding)).toString().trim() }];
    if ((m = at.match(/^\/git\/commits\/(\w+)$/))) return [200, commitOf(m[1])];
    if (at === '/git/trees') {
      const env = { GIT_INDEX_FILE: `${dir}/stand-in-${process.pid}-${asked.length}` };
      run(['read-tree', b.base_tree], null, env);
      for (const e of b.tree) {
        if (e.sha === null) run(['update-index', '--index-info'], `0 ${'0'.repeat(40)}\t${e.path}\n`, env);
        else {
          const sha = e.sha || run(['hash-object', '-w', '--stdin'], e.content).toString().trim();
          run(['update-index', '--add', '--cacheinfo', `${e.mode},${sha},${e.path}`], null, env);
        }
      }
      return [201, { sha: run(['write-tree'], null, env).toString().trim() }];
    }
    if (at === '/git/commits') {
      const env = { GIT_AUTHOR_NAME: b.author.name, GIT_AUTHOR_EMAIL: b.author.email, ...(b.author.date ? { GIT_AUTHOR_DATE: b.author.date } : null), GIT_COMMITTER_NAME: b.committer.name, GIT_COMMITTER_EMAIL: b.committer.email };
      return [201, { sha: run(['commit-tree', b.tree, ...b.parents.flatMap((p) => ['-p', p])], b.message, env).toString().trim() }];
    }
    if ((m = at.match(/^\/commits\/(\w+)$/))) {
      const c = commitOf(m[1]), KIND = { A: 'added', M: 'modified', D: 'removed', R: 'renamed' };
      const files = git('diff-tree', '-r', '-M', '--no-commit-id', '--name-status', m[1]).split('\n').filter(Boolean).map((l) => {
        const [s, a, to] = l.split('\t'), filename = to || a;
        return { status: KIND[s[0]], filename, patch: git('diff-tree', '-p', '--no-commit-id', m[1], '--', filename), ...(to ? { previous_filename: a } : null), sha: has(`${s[0] === 'D' ? `${m[1]}^` : m[1]}:${filename}`) };
      });
      return [200, { sha: m[1], commit: c, parents: c.parents, files }];
    }
    if (at === '/commits') return [200, git('log', `-${q.get('per_page')}`, '--format=%H', ...(q.get('author') ? [`--author=${q.get('author')}`] : []), q.get('sha'), '--', ...(q.get('path') ? [q.get('path')] : [])).split('\n').filter(Boolean).map((sha) => ({ sha, commit: commitOf(sha) }))];
    return [404, { message: `The stand-in has no ${method} ${path}` }];
  }

  const hub = createServer(async (req, res) => {
    const parts = [];
    for await (const c of req) parts.push(c);
    const url = new URL(req.url, 'http://x'), raw = Buffer.concat(parts).toString();
    asked.push(`${req.method} ${url.pathname}`);
    let out;
    try { out = answer(req.method, url.pathname, url.searchParams, raw ? JSON.parse(raw) : null); }
    catch (e) { out = [500, { message: String(e.stderr || e.message) }]; }
    res.writeHead(out[0], { 'content-type': 'application/json' });
    res.end(out[1] == null ? '' : JSON.stringify(out[1]));
  });
  await new Promise((r) => hub.listen(0, '127.0.0.1', r));

  // The registry: a session made here names its login and is good for a day. Nothing signs it, and nothing but this takes it.
  const session = (login) => `${Buffer.from(JSON.stringify({ login, exp: Math.floor(Date.now() / 1000) + 86400 })).toString('base64url')}.local`;
  const REGISTRY = { fetch: async (_, { headers }) => new Response('{}', { status: /\.local$/.test(headers.Authorization) ? 200 : 401 }) };
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const env = { REPO, APP_ID: '1', ADMIN: 'auroruse', APP_ORIGINS: 'http://localhost:4332', PRIVATE_KEY: privateKey, REGISTRY,
    GITHUB_API: `http://127.0.0.1:${hub.address().port}` };
  return { env, git, session, asked, dir, fetch: (req) => worker.fetch(req, env), close: () => hub.close() };
}
