// THE TALOPEDIA'S SERVER (Cloudflare Workers; wrangler.toml beside this). It takes the editor's saves and commits them to
// main as the registry's GitHub App, under the writer's own name, which redeploys the site. What a save comes to is
// worked out in src/lib/saving.mjs; this file is who is asking, and GitHub.
//
// It signs nobody in: the registry server does (avium-football-engine/server/worker.js), and is asked who a session is.
//
//   GET  /page?key=          a page as main has it now, as the site's /raw/ gives it
//   POST /picture            a picture, as GitHub takes a blob ({ content, encoding })    -> { sha }
//   POST /save               { pages, pictures, links, choices } (saving.mjs readSave)    -> { live, review }
//                              409 { conflicts }: main changed the same lines; sent again with `choices`
//                              422 { errors }
//   GET  /review             what is waiting: the admin's is everybody's, a writer's their own
//   GET  /review/count       how many of those there are                                  -> { waiting }
//   GET  /review/done        the last ones settled, with what became of each and why
//   GET  /review/change?id=  one of them: each of its pages as it is and as it would be
//   POST /review/accept      { id, choices }  admin                                       -> { sha } or 409, 422
//   POST /review/decline     { id, reason }   admin, or the writer taking their own back
//   POST /sent               { items: [{ id, path }] }                                    -> { id: state }
//
// What waits for review is a branch of the repository, review/<login>/<page>-<time>: one commit on main as it was then,
// which is the change itself, readable on GitHub. Accepting merges it into main as it is now; either way the branch goes.
// One declined is kept as declined/<login>/<page>-<time>, the same commit with the reason under its message, so its writer
// can read both; the last ten of each writer's are.
import { parse as parseYaml } from 'yaml';
import { creditOf, faultOf, keyOf, merge, messageFor, parseKey, pathFor, plan, rawOf, readSave, scopeOf } from '../src/lib/saving.mjs';

const UA = 'avium-talopedia', MAX_SAVE = 12_000_000, MAX_PICTURE = 30_000_000, MAX_WAITING = 20, MAX_WAITING_READER = 3, MAX_DECLINED = 10;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const fail = (status, ...errors) => Object.assign(new Error(errors.join(', ')), { status, errors });

/* ---------- who is asking ---------- */
/** The login a session is for. The registry checks its signature and its date; what it says is then read off it. */
async function loginOf(req, env) {
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer \S+$/.test(auth)) return null;
  const r = await env.REGISTRY.fetch('https://avium-registry.avium.workers.dev/me', { headers: { Authorization: auth } });
  if (r.status === 401) return null;
  if (!r.ok) throw fail(502, 'Sign-In Unavailable');
  try { return JSON.parse(dec.decode(unb64url(auth.slice(7).split('.')[0]))).login || null; } catch { return null; }
}

/* ---------- GitHub, as the App ---------- */
function pkcs8(pem) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  if (/BEGIN PRIVATE KEY/.test(pem)) return der;
  const len = (n) => (n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]);
  const alg = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const inner = [0x02, 0x01, 0x00, ...alg, 0x04, ...len(der.length), ...der];
  return new Uint8Array([0x30, ...len(inner.length), ...inner]);
}
async function appJwt(env) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const body = b64url(enc.encode(JSON.stringify({ iat: now - 60, exp: now + 540, iss: env.APP_ID })));
  const key = await crypto.subtle.importKey('pkcs8', pkcs8(env.PRIVATE_KEY), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return `${head}.${body}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${head}.${body}`)))}`;
}
const api = (env) => env.GITHUB_API || 'https://api.github.com';
async function ghRaw(env, path, token, opts = {}) {
  const r = await fetch(api(env) + path, { method: opts.method || 'GET', body: opts.body, headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28', Authorization: `Bearer ${token}`, ...(opts.body ? { 'Content-Type': 'application/json' } : null) } });
  if (r.status === 404 && opts.missing) return null;
  if (!r.ok) { let msg = ''; try { msg = (await r.json()).message || ''; } catch { /* no body */ } throw Object.assign(new Error(`GitHub ${r.status}${msg ? `: ${msg}` : ''}`), { status: 502, github: r.status }); }
  return r.status === 204 ? null : r.json();
}
let install = null;
async function appToken(env) {
  if (install && install.until > Date.now()) return install.token;
  const jwt = await appJwt(env), { id } = await ghRaw(env, `/repos/${env.REPO}/installation`, jwt);
  const t = await ghRaw(env, `/app/installations/${id}/access_tokens`, jwt, { method: 'POST' });
  install = { token: t.token, until: Date.parse(t.expires_at) - 120_000 };
  return install.token;
}
const gh = async (env, path, opts) => ghRaw(env, path, await appToken(env), opts);
const post = (env, path, body, method = 'POST') => gh(env, path, { method, body: JSON.stringify(body) });

/** Many files in one request, each as `{ oid, text }` or null. A Worker may make only fifty requests for one of its own. */
async function files(env, list) {
  const [owner, name] = env.REPO.split('/'), out = [];
  for (let i = 0; i < list.length; i += 60) {
    const part = list.slice(i, i + 60);
    const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${part.map((f, n) =>
      `f${n}: object(expression: ${JSON.stringify(`${f.ref}:${f.path}`)}) { ... on Blob { oid isTruncated ${f.id ? '' : 'text'} } }`).join(' ')} } }`;
    const r = await post(env, '/graphql', { query, variables: { owner, name } });
    if (!r.data?.repository) { console.error(JSON.stringify(r.errors)); throw fail(502, 'GitHub Unavailable'); }
    part.forEach((f, n) => {
      const o = r.data.repository[`f${n}`];
      // A page cut short would be written back short.
      if (o?.isTruncated && !f.id) throw fail(502, `Too Large: ${f.path.split('/').pop()}`);
      out.push(o?.oid ? o : null);
    });
  }
  return out;
}

const headOf = async (env) => (await gh(env, `/repos/${env.REPO}/git/ref/heads/main`)).object.sha;
/** The nations there are: the Avium Map's rows with a SLUG, the ones that no longer exist, and every nation with a writer. */
async function nationIds(accounts, formerText) {
  const ids = new Set(Object.keys(accounts));
  try {
    const r = await fetch('https://raw.githubusercontent.com/auroruse/avium-atlas/main/src/data/nations.tsv');
    if (r.ok) {
      const [head, ...lines] = (await r.text()).replace(/\r/g, '').trim().split('\n'), at = head.split('\t').indexOf('SLUG');
      if (at >= 0) for (const l of lines) { const v = (l.split('\t')[at] || '').trim(); if (v) ids.add(v); }
    }
  } catch { /* the writers' own nations still count */ }
  for (const n of (formerText ? parseYaml(formerText) : null) || []) if (n?.id) ids.add(n.id);
  return [...ids];
}
/** Main at one commit, as plan() asks for it, with the accounts that write for each nation and the nations there are. */
async function mainAt(env, head) {
  const [accounts, former] = await files(env, [{ ref: head, path: 'src/lib/accounts.json' }, { ref: head, path: 'src/content/data/former-nations.yaml' }]);
  if (!accounts) throw fail(502, 'Accounts Not Found');
  const parsed = JSON.parse(accounts.text);
  return {
    head, accounts: parsed, nations: await nationIds(parsed, former?.text),
    read: async (list) => (await files(env, list.map((f) => ({ ref: f.ref || head, path: f.path })))).map((o) => o?.text ?? null),
    blob: async (paths) => (await files(env, paths.map((path) => ({ ref: head, path, id: true })))).map((o) => o?.oid ?? null),
  };
}

/** The name a commit is under: the writer's, as GitHub credits an account. */
const people = new Map();
async function person(env, login) {
  if (!people.has(login)) people.set(login, await gh(env, `/users/${encodeURIComponent(login)}`));
  const u = people.get(login);
  return { name: u.login, email: `${u.id}+${u.login}@users.noreply.github.com` };
}
/** One commit on top of `head`, not yet on any branch. Entries are { path, text }, { path, sha } or { path, gone }. */
async function commit(env, head, entries, message, author) {
  const tree = entries.map((e) => ({ path: e.path, mode: '100644', type: 'blob', ...(e.gone ? { sha: null } : e.sha ? { sha: e.sha } : { content: e.text }) }));
  const base = (await gh(env, `/repos/${env.REPO}/git/commits/${head}`)).tree.sha;
  const t = await post(env, `/repos/${env.REPO}/git/trees`, { base_tree: base, tree });
  return (await post(env, `/repos/${env.REPO}/git/commits`, { message, tree: t.sha, parents: [head], author, committer: { name: 'The Talopedia', email: 'noreply@github.com' } })).sha;
}
/** Work a change out against main and put it there; if main moved underneath, read again and redo. */
async function onMain(env, work) {
  for (let i = 0; ; i++) {
    const out = await work(await mainAt(env, await headOf(env)));
    if (!out.sha) return out;
    try { await post(env, `/repos/${env.REPO}/git/refs/heads/main`, { sha: out.sha, force: false }, 'PATCH'); return out; }
    catch (e) { if (e.github !== 422 || i === 3) throw e; }
  }
}

/* ---------- what waits for review ---------- */
const REVIEW = /^review\/([A-Za-z0-9-]+)\/([a-z0-9][a-z0-9-]*)$/, DECLINED = /^declined\/([A-Za-z0-9-]+)\/([a-z0-9][a-z0-9-]*)$/;
async function branches(env, kind, shape, login) {
  const refs = await gh(env, `/repos/${env.REPO}/git/matching-refs/heads/${kind}/${login ? `${login}/` : ''}?per_page=100`);
  return refs.map((r) => ({ id: r.ref.replace('refs/heads/', ''), sha: r.object.sha })).filter((r) => shape.test(r.id));
}
const waiting = (env, login) => branches(env, 'review', REVIEW, login);
/** The declined ones, newest first: the time each was sent ends its name. */
const declined = async (env, login) => (await branches(env, 'declined', DECLINED, login))
  .sort((a, b) => parseInt(b.id.split('-').pop(), 36) - parseInt(a.id.split('-').pop(), 36));
/** What a commit's message says of the change: the writer's summary, the reason it was declined, the review it came through. */
function told(message) {
  const first = message.split('\n')[0], own = first.match(/^[a-z0-9-]+: (.*)$/)?.[1] ?? '';
  return { summary: own === 'edit from the wiki editor' ? '' : own, reason: message.match(/\n\nDeclined: ?(.*)$/)?.[1] ?? '', review: message.match(/\n\nReview: (review\/\S+)$/)?.[1] ?? null };
}
/** One of them as a list shows it. */
async function entry(env, { id, sha }) {
  const c = await gh(env, `/repos/${env.REPO}/commits/${sha}`), t = told(c.commit.message);
  return { id, sha, login: c.commit.author.name, at: c.commit.author.date, title: c.commit.message.split('\n')[0], summary: t.summary,
    pages: c.files.filter((f) => f.status !== 'removed').map((f) => keyOf(f.filename)).filter(Boolean),
    // A page the site does not have yet is named by its own title, which is in what it adds.
    name: c.files.map((f) => f.status === 'added' && keyOf(f.filename) && f.patch?.match(/^\+title:[ \t]*"?(.*?)"?[ \t]*$/m)?.[1]).find(Boolean) || '',
    ...(DECLINED.test(id) ? { state: 'declined', reason: t.reason, done: c.commit.committer.date } : { state: 'review' }) };
}
async function takeReview(env, id) {
  if (!REVIEW.test(id || '')) throw fail(422, 'Review Not Found');
  const ref = await gh(env, `/repos/${env.REPO}/git/ref/heads/${id}`, { missing: true });
  if (!ref) throw fail(404, 'Already Reviewed');
  return ref.object.sha;
}
const drop = (env, id) => gh(env, `/repos/${env.REPO}/git/refs/heads/${id}`, { method: 'DELETE', missing: true });

const changedIn = (c) => c.files.flatMap((f) => [{ path: f.filename, sha: f.sha, gone: f.status === 'removed', was: f.status === 'renamed' ? f.previous_filename : null },
  ...(f.status === 'renamed' ? [{ path: f.previous_filename, gone: true, moved: true }] : [])]);

/** A change page by page, as it is and as it would be: against main now while it waits, against what it was sent from once declined. */
async function change(env, id, login, admin) {
  const own = (String(id).match(REVIEW) || String(id).match(DECLINED))?.[1];
  if (!own) throw fail(404, 'Review Not Found');
  if (!admin && own !== login) throw fail(403, 'No Permission');
  // The link a writer kept from sending it still finds it once it is declined.
  let ref = null, at = id;
  for (at of [id, id.replace(/^review\//, 'declined/')]) if ((ref = await gh(env, `/repos/${env.REPO}/git/ref/heads/${at}`, { missing: true }))) break;
  if (!ref) throw fail(404, 'Already Reviewed');
  const sha = ref.object.sha, open = REVIEW.test(at);
  const [c, m] = await Promise.all([gh(env, `/repos/${env.REPO}/commits/${sha}`), headOf(env).then((h) => mainAt(env, h))]);
  const from = c.parents[0].sha, all = changedIn(c), list = all.filter((f) => keyOf(f.path) && !f.moved), t = told(c.commit.message);
  const read = await m.read(list.flatMap((f) => { const was = f.was || f.path; return [{ ref: from, path: was }, { ref: '', path: was }, { ref: sha, path: f.path }]; }));
  const pages = list.map((f, i) => {
    const [base, ours, theirs] = read.slice(i * 3, i * 3 + 3), k = parseKey(keyOf(f.path)), before = open ? ours : base;
    const got = !open || f.gone || before == null ? { text: f.gone ? null : theirs, conflicts: [] } : merge(f.path, base, ours, theirs);
    const credit = creditOf(k.kind, f.was ? parseKey(keyOf(f.was)).slug : k.slug, before) ?? creditOf(k.kind, k.slug, theirs) ?? [];
    return { key: keyOf(f.path), was: f.was ? keyOf(f.was) : null, state: f.gone ? 'removed' : f.was ? 'moved' : base == null ? 'new' : before == null ? 'missing' : 'edited',
      before, after: got.text, credit, conflicts: got.conflicts };
  });
  return { id: at, sha, state: open ? 'review' : 'declined', login: c.commit.author.name, at: c.commit.author.date, summary: t.summary, reason: t.reason,
    nations: scopeOf(own, m.accounts, env.ADMIN).nations, pages, pictures: all.filter((f) => !f.gone && /^public\//.test(f.path)).map((f) => f.path.slice(6)) };
}

/** Turned down: kept under its writer's name with the reason, where they can read it, and off the list. */
async function decline(env, id, reason) {
  const sha = await takeReview(env, id), c = await gh(env, `/repos/${env.REPO}/commits/${sha}`), kept = id.replace(/^review\//, 'declined/');
  const why = String(reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const made = await post(env, `/repos/${env.REPO}/git/commits`, { message: `${c.commit.message}\n\nDeclined: ${why}`, tree: c.commit.tree.sha, parents: [c.parents[0].sha],
    author: c.commit.author, committer: { name: 'The Talopedia', email: 'noreply@github.com' } });
  await post(env, `/repos/${env.REPO}/git/refs`, { ref: `refs/heads/${kept}`, sha: made.sha });
  await drop(env, id);
  for (const old of (await declined(env, id.match(REVIEW)[1])).slice(MAX_DECLINED)) await drop(env, old.id);
}

async function accept(env, id, choices) {
  const sha = await takeReview(env, id);
  const c = await gh(env, `/repos/${env.REPO}/commits/${sha}`), from = c.parents[0].sha;
  const changed = changedIn(c);
  const out = await onMain(env, async (m) => {
    const texts = changed.filter((f) => keyOf(f.path));
    const read = await m.read(texts.flatMap((f) => [{ ref: from, path: f.path }, { ref: '', path: f.path }, { ref: sha, path: f.path }]));
    const there = await m.blob(changed.filter((f) => !keyOf(f.path)).map((f) => f.path));
    const entries = [], conflicts = [], errors = [];
    texts.forEach((f, i) => {
      const [base, ours, theirs] = read.slice(i * 3, i * 3 + 3), key = keyOf(f.path), k = parseKey(key);
      if (f.gone) {
        if (ours == null) return;
        if (ours !== base) errors.push(`Page Changed: ${k.slug}`); else entries.push({ path: f.path, gone: true });
        return;
      }
      // Gone from main since it was sent: only a page the change itself made is put there.
      if (ours == null && base != null) { errors.push(`Page Not Found: ${k.slug}`); return; }
      const got = ours == null ? { text: theirs, conflicts: [] } : merge(f.path, base, ours, theirs, choices);
      if (got.conflicts.length) { conflicts.push({ key, title: k.slug, parts: got.conflicts }); return; }
      const fault = faultOf(k.kind, k.slug, got.text);
      if (fault) errors.push(fault); else if (got.text !== ours) entries.push({ path: f.path, text: got.text });
    });
    changed.filter((f) => !keyOf(f.path)).forEach((f, i) => { if (there[i] !== f.sha) entries.push({ path: f.path, sha: f.sha }); });
    if (errors.length) return { errors };
    if (conflicts.length) return { conflicts };
    if (!entries.length) return {};
    return { sha: await commit(env, m.head, entries, `${c.commit.message}\n\nReview: ${id}`, { name: c.commit.author.name, email: c.commit.author.email }) };
  });
  if (!out.errors && !out.conflicts) await drop(env, id);
  return out;
}

/* ---------- the addresses ---------- */
function cors(req, env, res) {
  const o = req.headers.get('Origin');
  if (o && String(env.APP_ORIGINS || '').split(',').map((s) => s.trim()).includes(o)) {
    res.headers.set('Access-Control-Allow-Origin', o);
    res.headers.set('Access-Control-Allow-Headers', 'authorization, content-type');
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.headers.set('Access-Control-Max-Age', '86400');
  }
  res.headers.set('Vary', 'Origin');
  return res;
}
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const answer = (out) => (out.errors ? json({ errors: out.errors }, 422) : out.conflicts ? json({ conflicts: out.conflicts }, 409) : json(out));
async function body(req, max) {
  if (Number(req.headers.get('Content-Length') || 0) > max) throw fail(413, 'Too Large');
  const text = await req.text();
  if (text.length > max) throw fail(413, 'Too Large');
  try { return JSON.parse(text || '{}'); } catch { throw fail(400, 'Invalid Request'); }
}

async function handle(req, env) {
  const url = new URL(req.url), at = `${req.method} ${url.pathname.replace(/\/+$/, '') || '/'}`;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  const login = await loginOf(req, env);
  if (!login) throw fail(401, 'Sign In Required');
  const admin = login.toLowerCase() === env.ADMIN.toLowerCase();

  if (at === 'GET /page') {
    const k = parseKey(url.searchParams.get('key'));
    if (!k) throw fail(404, 'Page Not Found');
    const head = await headOf(env), [f] = await files(env, [{ ref: head, path: pathFor(k.kind, k.slug) }]);
    if (!f) throw fail(404, 'Page Not Found');
    return json(rawOf(k.kind, k.slug, f.text, head));
  }

  if (at === 'POST /picture') {
    // Pictures go into the repository as they come, before any page holds them: only from writers.
    if (!admin) {
      const m = await mainAt(env, await headOf(env));
      if (!scopeOf(login, m.accounts, env.ADMIN).nations.length) throw fail(403, 'Writers Only');
    }
    if (Number(req.headers.get('Content-Length') || 0) > MAX_PICTURE) throw fail(413, 'Image Too Large');
    // Handed on as it came: reading a large picture here would use up the time a Worker is given.
    const bytes = await req.arrayBuffer();
    if (bytes.byteLength > MAX_PICTURE) throw fail(413, 'Image Too Large');
    return json({ sha: (await gh(env, `/repos/${env.REPO}/git/blobs`, { method: 'POST', body: bytes })).sha });
  }

  if (at === 'POST /save') {
    const save = readSave(await body(req, MAX_SAVE));
    if (save.errors) return answer(save);
    let review = null;
    const out = await onMain(env, async (m) => {
      const p = await plan(save, { scope: scopeOf(login, m.accounts, env.ADMIN), nations: m.nations, read: m.read, blob: m.blob });
      if (p.errors || p.conflicts) return p;
      // Anyone with a GitHub account may send a page for review; one who writes for no nation, only a few at a time.
      const cap = scopeOf(login, m.accounts, env.ADMIN).nations.length ? MAX_WAITING : MAX_WAITING_READER;
      if (p.review && !admin && (await waiting(env, login)).length >= cap) return { errors: [`Review Limit: ${cap}`] };
      review = p.review;
      const author = p.live || p.review ? await person(env, login) : null;
      const told = (list) => list.map((d) => ({ key: d.key, title: d.title, path: d.path, same: !!d.same, link: !!d.link }));
      return { head: m.head, author, pages: told([...(p.live?.pages || []), ...p.still]), ...(p.live ? { sha: await commit(env, m.head, p.live.entries, messageFor(p.live.pages), author) } : null) };
    });
    if (out.errors || out.conflicts) return answer(out);
    const reply = { live: out.pages.length ? { sha: out.sha || out.head, pages: out.pages } : null, review: null };
    if (review) {
      // On the main it was worked out against, so the commit is the change and nothing else.
      const first = review.pages.find((d) => !d.link), id = `review/${login}/${first.slug}-${Date.now().toString(36)}`;
      const sha = await commit(env, out.head, review.entries, messageFor(review.pages), out.author);
      await post(env, `/repos/${env.REPO}/git/refs`, { ref: `refs/heads/${id}`, sha });
      reply.review = { id, sha, pages: review.pages.filter((d) => !d.link).map((d) => ({ key: d.key, title: d.title, path: d.path })) };
    }
    return json(reply);
  }

  if (at === 'GET /review') {
    const list = (await waiting(env, admin ? '' : login)).slice(0, 30);
    return json(await Promise.all(list.map((r) => entry(env, r))));
  }
  if (at === 'GET /review/count') return json({ waiting: (await waiting(env, admin ? '' : login)).length });
  if (at === 'GET /review/done') {
    const who = admin ? '' : `&author=${encodeURIComponent(login)}`;
    const [gone, log] = await Promise.all([
      declined(env, admin ? '' : login).then((l) => Promise.all(l.slice(0, 15).map((r) => entry(env, r)))),
      gh(env, `/repos/${env.REPO}/commits?sha=main&per_page=100${who}`),
    ]);
    const live = log.map((c) => ({ c, t: told(c.commit.message) })).filter(({ t }) => t.review).map(({ c, t }) => ({
      id: t.review, sha: c.sha, login: c.commit.author.name, at: c.commit.author.date, done: c.commit.committer.date, title: c.commit.message.split('\n')[0],
      summary: t.summary, pages: [t.review.match(REVIEW)?.[2].replace(/-[a-z0-9]+$/, '')].filter(Boolean), state: 'live', reason: '' }));
    return json([...gone, ...live].sort((a, b) => Date.parse(b.done) - Date.parse(a.done)).slice(0, 20));
  }
  if (at === 'GET /review/change') return json(await change(env, url.searchParams.get('id') || '', login, admin));
  if (at === 'POST /review/accept') {
    if (!admin) throw fail(403, 'No Permission');
    const { id, choices } = await body(req, 1_000_000);
    return answer(await accept(env, id, choices && typeof choices === 'object' ? choices : {}));
  }
  if (at === 'POST /review/decline') {
    const { id, reason } = await body(req, 10_000), own = String(id).match(REVIEW)?.[1] === login;
    if (!admin && !own) throw fail(403, 'No Permission');
    // A writer taking their own back leaves nothing behind to explain.
    if (own) { await takeReview(env, id); await drop(env, id); } else await decline(env, id, reason);
    return json({});
  }
  if (at === 'POST /sent') {
    const { items } = await body(req, 20_000), out = {};
    const mine = (Array.isArray(items) ? items : []).filter((i) => REVIEW.test(i?.id || '') && keyOf(i.path || '')).slice(0, 8);
    const here = new Set((await waiting(env, admin ? '' : login)).map((r) => r.id));
    await Promise.all(mine.map(async ({ id, path }) => {
      if (here.has(id)) { out[id] = 'review'; return; }
      const log = await gh(env, `/repos/${env.REPO}/commits?sha=main&per_page=50&path=${encodeURIComponent(path)}`);
      out[id] = log.some((c) => c.commit.message.endsWith(`Review: ${id}`)) ? 'live' : 'declined';
    }));
    return json(out);
  }
  throw fail(404, 'Not Found');
}

export default {
  async fetch(req, env) {
    let res;
    try { res = await handle(req, env); }
    catch (e) {
      if (!e.errors) console.error(e.stack || e);
      res = json({ errors: e.errors || [e.github ? 'GitHub Unavailable' : 'Server Error'] }, e.status || 500);
    }
    return cors(req, env, res);
  },
};
