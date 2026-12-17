/**
 * What becomes of a save from the editor: whose pages they are, what they come to once
 * merged with main, and whether the site could be built from the result. No network and
 * no disk, so server/worker.js and its tests run the same thing.
 *
 * The rule on whose page is whose is the one .github/gate.mjs holds pull requests to.
 */
import { load } from 'js-yaml';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { fixEmphasis } from './emphasis.mjs';
import { pageSchemas } from './page-schema.mjs';

const SCHEMA = pageSchemas(z);
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
/** Only a picture: an .html or .svg here would be served from the same site as the editor. */
export const PICTURE = /^\/assets\/(?:[a-z0-9][a-z0-9_-]*\/)+[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp|gif)$/i;

/* ---------- names and places ---------- */
export const pathFor = (kind, slug) => (kind === 'portal' ? `src/content/portals/${slug}.md`
  : kind === 'navbox' ? `src/content/data/navboxes/${slug}.yaml` : `src/content/articles/${slug}.md`);
/** `slug`, `portal:slug` or `navbox:slug`, as the editor and the site's indexes name a page. */
export function parseKey(key) {
  const m = String(key ?? '').match(/^(?:(portal|navbox):)?(.*)$/);
  return m && SLUG.test(m[2]) ? { kind: m[1] || 'article', slug: m[2] } : null;
}
export const keyOf = (path) => {
  const m = path.match(/^src\/content\/(articles|portals|data\/navboxes)\/([a-z0-9][a-z0-9-]*)\.(?:md|yaml)$/);
  return m && (m[1] === 'articles' ? '' : m[1] === 'portals' ? 'portal:' : 'navbox:') + m[2];
};

/* ---------- whose page ---------- */
const clean = (s) => s.trim().replace(/^["']|["']$/g, '');
const headOf = (text) => { const end = text.indexOf('\n---', 3); return end < 0 ? text : text.slice(0, end); };
/** Who a page is credited to, or null for a page there is none of. */
export function creditOf(kind, slug, text) {
  if (text == null) return null;
  if (kind === 'navbox') return slug === 'site' ? [] : [slug];
  // A portal is its nation's by its address, whatever it says inside: /portal/esu is the E.S.U.'s. Read off the
  // `nation:` line, a portal at another nation's address could be made by anyone who put their own nation on it.
  if (kind === 'portal') { const n = headOf(text).match(/^nation:[ \t]*(\S.*)$/m); return n && clean(n[1]) === slug ? [slug] : []; }
  const fm = headOf(text);
  const list = fm.match(/^authors:[ \t]*\[([^\]]*)\]/m);
  if (list) return list[1].split(',').map(clean).filter(Boolean).sort();
  const one = fm.match(/^nation:[ \t]*(\S.*)$/m);
  return one ? [clean(one[1])] : [];
}
/** What a GitHub account may do here. */
export function scopeOf(login, accounts, admin) {
  const me = String(login).toLowerCase();
  return { login, admin: me === String(admin).toLowerCase(),
    nations: Object.keys(accounts).filter((n) => String(accounts[n]).toLowerCase() === me) };
}
const holds = (scope, credit) => scope.admin || (credit.length === 1 && scope.nations.includes(credit[0]));

/** A page with no nation on it is credited to its writer's, as though they had picked it. */
function credit(text, nation) {
  const end = text.indexOf('\n---', 3);
  if (!text.startsWith('---') || end < 0) return text;
  const kept = text.slice(0, end).split('\n')
    .filter((l) => !/^nation:/.test(l) && !/^authors:[ \t]*(?:\[[\s,]*\])?[ \t]*$/.test(l) && !/^navbox:[ \t]*site[ \t]*$/.test(l));
  const at = kept.findIndex((l) => /^type:/.test(l));
  kept.splice(at > 0 ? at + 1 : kept.length, 0, `nation: ${nation}`);
  return kept.join('\n') + text.slice(end);
}

/* ---------- merging ---------- */
/** For each line of `a`, the line of `b` it is, or -1: the most lines they share in order. */
function lines(a, b) {
  const at = new Array(a.length).fill(-1);
  let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) { at[s] = s; s++; }
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) at[--ea] = --eb;
  const n = ea - s, m = eb - s;
  if (!n || !m || n * m > 6_000_000) return at;         // nothing in common worth the search
  const w = m + 1, best = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      best[i * w + j] = a[s + i] === b[s + j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
    }
  }
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[s + i] === b[s + j]) at[s + i++] = s + j++;
    else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++; else j++;
  }
  return at;
}
const squash = (ls) => ls.join('\n').replace(/\s+/g, ' ').trim();
/** Words, and each mark of punctuation beside them, so a comma added after a word leaves the word as it was. */
const words = (ls) => ls.join('\n').match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || [];
/** How many words two passages differ by. */
function apart(a, b) {
  const x = words(a), y = words(b);
  return x.length + y.length - 2 * lines(x, y).filter((i) => i >= 0).length;
}
/** A short name for one collision, so a choice made about it is not taken for another's. */
function hash(s) {
  let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = ((a * 33) ^ c) >>> 0; b = ((b * 31) ^ c) >>> 0; }
  return a.toString(36) + b.toString(36);
}

/**
 * Main's text and the writer's, merged against the copy the writer opened. A paragraph is
 * one line of its file, so what only one side changed goes in from that side; where both
 * changed the same lines, `choices` says which stands, and one with no choice yet comes
 * back in `conflicts`. With no base to go by (a file opened from disk), every difference
 * is a choice.
 */
export function merge(path, base, ours, theirs, choices = {}) {
  if (ours === theirs) return { text: ours, conflicts: [] };
  if (base === ours) return { text: theirs, conflicts: [] };
  if (base === theirs) return { text: ours, conflicts: [] };
  const O = ours.split('\n'), T = theirs.split('\n'), known = base != null;
  const B = known ? base.split('\n') : O;
  const A = known ? lines(B, O) : B.map((_, i) => i), C = lines(B, T);
  const out = [], conflicts = [];
  const settle = (b, o, t) => {
    const same = (x, y) => x.length === y.length && x.every((l, i) => l === y[i]);
    if (same(o, t)) return out.push(...o);
    if (known) {
      if (same(o, b)) return out.push(...t);
      if (same(t, b)) return out.push(...o);
      if (squash(t) === squash(b)) return out.push(...o);       // the writer only respaced it
      if (squash(o) === squash(b)) return out.push(...t);       // main only respaced it
      // Everything main changed here is changed the same way in the writer's: one writer
      // saving again from text that already holds their last save.
      if (apart(b, o) + apart(o, t) === apart(b, t)) return out.push(...t);
    }
    const main = o.join('\n'), yours = t.join('\n'), key = hash(`${path}\0${main}\0${yours}`);
    if (choices[key] === 'yours') return out.push(...t);
    if (choices[key] === 'main') return out.push(...o);
    conflicts.push({ key, main, yours });
    return out.push(...o);
  };
  for (let i = 0, o = 0, t = 0; ;) {
    if (i < B.length && A[i] === o && C[i] === t) { out.push(B[i]); i++; o++; t++; continue; }
    let k = i;
    while (k < B.length && (A[k] < 0 || C[k] < 0)) k++;
    const eo = k < B.length ? A[k] : O.length, et = k < B.length ? C[k] : T.length;
    settle(B.slice(i, k), O.slice(o, eo), T.slice(t, et));
    i = k; o = eo; t = et;
    if (i >= B.length) break;
  }
  return { text: out.join('\n'), conflicts };
}

/* ---------- moving a page ---------- */
/**
 * A page's text with every link to `old` pointed at `now`: [[links]] and :icon[] tokens
 * anywhere, and a navbox's bare entries. A bare nation id in a navbox names the nation
 * rather than its article, and is left.
 */
export function relink(text, kind, old, now, nations = []) {
  const o = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let t = text.replace(new RegExp(`\\[\\[${o}(?=[\\]|#])`, 'g'), `[[${now}`)
    .replace(new RegExp(`:icon\\[${o}\\]`, 'g'), `:icon[${now}]`);
  if (kind === 'navbox' && !nations.includes(old)) {
    t = t.replace(new RegExp(`(^\\s*-\\s*["']?\\s*|[\\[,]\\s*["']?|^\\s+["']?)${o}(?=(?:\\|[^"'\\],\\n]*)?["']?\\s*(?:,|\\]|$))`, 'gm'), `$1${now}`);
  }
  return t;
}

/* ---------- reading a page ---------- */
/** A file split as the site splits it. */
function split(text) {
  const m = text.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  return m ? { head: m[1], body: text.slice(m[0].length).trim() } : null;
}
/** A page as the site's /raw/ addresses give it, which is what the editor opens. */
export function rawOf(kind, slug, text, commit) {
  if (kind === 'navbox') {
    const d = parseYaml(text) || {};
    return { slug: `navbox:${slug}`, commit, data: { title: d.title ?? '', crumb: d.crumb ?? '' }, groups: d.groups ?? [],
      lead: (text.match(/^(?:#[^\n]*\n)+/) || [''])[0] };
  }
  const s = split(text);
  return { slug: kind === 'portal' ? `portal:${slug}` : slug, data: SCHEMA[kind].parse(load(s.head) || {}), body: s.body, commit };
}
/** A page's details by the names the editor gives them. */
const FIELD = { title: 'Title', sidebarTitle: 'Sidebar Title', nativeTitle: 'Native Title', romaji: 'Romanisation', type: 'Type', nation: 'Nation',
  authors: 'Author', navbox: 'Navbox', coords: 'Coordinates', infobox: 'Sidebar', banner: 'Banner', welcome: 'Welcome Line' };
/** Why the site could not be built with this page in it, or null. */
export function faultOf(kind, slug, text) {
  if (text.length > 1_500_000) return `Too Large: ${slug}`;
  if (kind === 'navbox') {
    let d;
    try { d = parseYaml(text); } catch { return `Invalid Navbox: ${slug}`; }
    const list = (x) => x == null || Array.isArray(x);
    if (!d || typeof d !== 'object' || !Array.isArray(d.groups)) return `Empty Navbox: ${slug}`;
    for (const g of d.groups) {
      if (!g || typeof g !== 'object' || !list(g.rows) || !list(g.items)) return `Invalid Navbox: ${slug}`;
      for (const r of g.rows || []) if (!r || typeof r !== 'object' || !list(r.items)) return `Invalid Navbox: ${slug}`;
    }
    return null;
  }
  const s = split(text);
  if (!s) return `Details Required: ${slug}`;
  let data;
  try { data = load(s.head); } catch { return `Invalid Details: ${slug}`; }
  const got = SCHEMA[kind].safeParse(data || {});
  if (got.success) return null;
  const at = got.error.issues[0], field = FIELD[at.path[0]] || 'Details';
  return `${field} ${at.received === 'undefined' ? 'Required' : 'Invalid'}: ${slug}`;
}

/* ---------- the save itself ---------- */
const MAX_PAGES = 60, MAX_PICTURES = 120;
const line = (s, n = 300) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** The pages a save names, checked for shape, or { errors }. */
export function readSave(b) {
  const errors = [], pages = [], at = new Set();
  if (!b || !Array.isArray(b.pages) || !b.pages.length) return { errors: ['No Changes'] };
  if (b.pages.length > MAX_PAGES) return { errors: [`Page Limit: ${MAX_PAGES}`] };
  for (const p of b.pages) {
    const k = parseKey(p?.key);
    if (!k || typeof p.text !== 'string') { errors.push('Invalid Page'); continue; }
    const path = pathFor(k.kind, k.slug);
    if (at.has(path)) { errors.push(`Duplicate Page: ${k.slug}`); continue; }
    at.add(path);
    const moved = p.moved ? parseKey(p.moved) : null;
    if (p.moved && (!moved || moved.kind !== 'article' || k.kind !== 'article' || moved.slug === k.slug)) { errors.push(`Invalid Move: ${k.slug}`); continue; }
    pages.push({ ...k, path, text: p.text.replace(/\r\n/g, '\n'), title: line(p.title, 200) || k.slug, summary: line(p.summary), fresh: !!p.fresh,
      from: /^[0-9a-f]{40}$/.test(p.from || '') ? p.from : '', moved: moved && moved.slug, was: moved ? pathFor('article', moved.slug) : path });
  }
  const pictures = [];
  for (const i of Array.isArray(b.pictures) ? b.pictures : []) {
    if (!PICTURE.test(i?.path || '') || i.path.includes('..') || !/^[0-9a-f]{40}$/.test(i.sha || '')) errors.push('Invalid Image');
    else pictures.push({ path: i.path, sha: i.sha });
  }
  if (pictures.length > MAX_PICTURES) errors.push(`Image Limit: ${MAX_PICTURES}`);
  // The pages the site says link to one that moves, rewritten with it.
  const links = [];
  if (pages.some((p) => p.moved)) {
    for (const key of Array.isArray(b.links) ? b.links : []) {
      const k = parseKey(key), path = k && pathFor(k.kind, k.slug);
      if (k && !at.has(path) && !pages.some((p) => p.was === path)) { at.add(path); links.push({ ...k, path }); }
    }
  }
  const choices = b.choices && typeof b.choices === 'object' ? b.choices : {};
  return errors.length ? { errors } : { pages, pictures, links, choices };
}

/**
 * Works a save out against main. `read(list)` takes [{ ref, path }] and gives each file's
 * text, or null, in the same order; a ref of '' is main. `blob(paths)` gives what main has
 * at each of those paths, as an id or null.
 *
 * Comes back as { errors }, { conflicts }, or { live, review }: each a commit to be made,
 * { entries, pages }, or null. A page that is the writer's own goes live, one that is not
 * waits for review; a move takes its whole save one way, since its pages hang together.
 */
export async function plan(save, { scope, nations, read, blob }) {
  const { pages, pictures, links, choices } = save;
  const texts = await read([
    ...pages.flatMap((p) => [{ ref: '', path: p.path }, { ref: '', path: p.was }, p.from ? { ref: p.from, path: p.was } : null]),
    ...links.map((l) => ({ ref: '', path: l.path })),
  ].filter(Boolean));
  let n = 0;
  const errors = [], conflicts = [], done = [];
  const moves = pages.filter((p) => p.moved);
  const pointed = (kind, text) => moves.reduce((t, m) => relink(t, kind, m.moved, m.slug, nations), text);

  for (const p of pages) {
    const there = texts[n++], ours = texts[n++], base = p.from ? texts[n++] : null;
    const title = (t) => clean(headOf(t).match(/^title:[ \t]*(.*)$/m)?.[1] || p.slug);
    if (p.moved && there != null) { errors.push(`URL Taken: ${title(there)}`); continue; }
    if (p.moved && ours == null) { errors.push(`Page Not Found: ${p.moved}`); continue; }
    // A page started from nothing at an address main has since filled.
    if (p.fresh && there != null && p.kind === 'article') { errors.push(`URL Taken: ${title(there)}`); continue; }

    let text = pointed(p.kind, p.kind === 'navbox' ? p.text : fixEmphasis(p.text));
    const had = creditOf(p.kind, p.moved || p.slug, ours);
    // A page its writer left without a nation is theirs: a new one, or their own come back
    // without the line this wrote into it as it landed.
    if (p.kind === 'article' && !creditOf(p.kind, p.slug, text).length && !scope.admin && scope.nations.length === 1
      && (!had || (had.length === 1 && had[0] === scope.nations[0]))) text = credit(text, scope.nations[0]);
    // Deleted on main since it was opened, or never there: what was sent is the page.
    if (ours != null) {
      const m = merge(p.path, base, ours, text, choices);
      if (m.conflicts.length) { conflicts.push({ key: keyOf(p.path), title: p.title, parts: m.conflicts }); continue; }
      text = m.text;
    }
    const fault = faultOf(p.kind, p.slug, text);
    if (fault) { errors.push(fault); continue; }
    // Which nation a page files under is the byline's business too: where `authors` carries the byline, moving
    // `nation` would put the page under another nation's navbox without anyone's say.
    const filed = (t) => (t == null ? null : clean(headOf(t).match(/^nation:[ \t]*(.*)$/m)?.[1] || ''));
    const moves = p.kind === 'article' && ours != null && !scope.admin && filed(ours) !== filed(text);
    done.push({ key: keyOf(p.path), path: p.path, title: p.title, slug: p.slug, summary: p.summary, text, was: p.moved ? p.was : null,
      same: text === p.text, still: !p.moved && text === ours,
      mine: !moves && (!had || holds(scope, had)) && holds(scope, creditOf(p.kind, p.slug, text)) });
  }
  for (const l of links) {
    const ours = texts[n++];
    const text = ours == null ? null : pointed(l.kind, ours);
    if (text == null || text === ours) continue;
    done.push({ key: keyOf(l.path), path: l.path, slug: l.slug, title: l.slug, text, link: true, mine: holds(scope, creditOf(l.kind, l.slug, ours)) });
  }
  if (errors.length) return { errors };
  if (conflicts.length) return { conflicts };

  const change = done.filter((d) => !d.still);
  const all = moves.length && change.some((d) => !d.mine);
  const there = pictures.length ? await blob(pictures.map((i) => `public${i.path}`)) : [];
  const placed = new Set();
  const group = (list) => {
    if (!list.length) return null;
    const entries = [];
    for (const d of list) {
      entries.push({ path: d.path, text: d.text });
      if (d.was) entries.push({ path: d.was, gone: true });
    }
    pictures.forEach((i, at) => {
      if (placed.has(i.path) || there[at] === i.sha || !list.some((d) => d.text.includes(i.path))) return;
      if (there[at] && !scope.admin) { errors.push(`Image Name Taken: ${i.path.split('/').pop()}`); return; }
      placed.add(i.path);
      entries.push({ path: `public${i.path}`, sha: i.sha });
    });
    return { entries, pages: list };
  };
  const live = group(change.filter((d) => d.mine && !all)), review = group(change.filter((d) => !d.mine || all));
  if (errors.length) return { errors };
  return { live, review, still: done.filter((d) => d.still) };
}

/** The commit's message: what the History tab reads is its first line. */
export function messageFor(pages) {
  const own = pages.filter((p) => !p.link);
  if (own.length === 1) return `${own[0].slug}: ${own[0].summary || 'edit from the wiki editor'}`;
  return `${own.length} pages from the wiki editor\n\n${own.map((p) => `- ${p.slug}${p.summary ? `: ${p.summary}` : ''}`).join('\n')}`;
}
