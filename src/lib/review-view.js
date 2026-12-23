/**
 * A change to a page, drawn: what it takes out and puts in, or the page as it would be.
 *
 * What is drawn here is whatever somebody sent, and the reader is signed in as the admin. So nothing sent is ever
 * put on the page as HTML: every element below is made by this file, and what was written goes in as text, as a
 * picture's address or as a link's, each checked.
 */
import { load } from 'js-yaml';
import { lines } from './lcs.mjs';

export const el = (tag, cls, ...kids) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.append(...kids.filter((k) => k != null && k !== false));
  return n;
};
const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/* ---------- a line of writing, as words that carry their marks ---------- */
const INLINE = /\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]|:(icon|flag|img|date)\[([^\]]+?)\]|:(up|down)(?![A-Za-z])|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\((https?:(?:[^()\s]|\((?:[^()\s]|\([^()\s]*\))*\))+|https?:[^)\s]+)\)|<(sup|sub|small|b|strong|i|em)>([\s\S]*?)<\/\10>|<br\s*\/?>/g;
/** Markdown and the site's own marks as a flat list: words, breaks and pictures. `site` names pages and finds pictures. */
export function atoms(md, site, on = {}) {
  const out = [];
  const say = (text) => {
    for (const m of String(text).matchAll(/(\s*)([\p{L}\p{N}]+|[^\s\p{L}\p{N}]|$)/gu)) {
      if (m[2]) out.push({ t: m[2], sp: !!m[1], ...on }); else if (m[1]) out.push({ t: '', sp: true, ...on });
    }
  };
  const deeper = (text, more) => out.push(...atoms(text, site, { ...on, ...more }));
  let at = 0;
  for (const m of String(md ?? '').matchAll(INLINE)) {
    say(md.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) deeper(m[2] || site.titleOf(m[1].trim()), { slug: m[1].trim() });
    else if (m[3] === 'date') say(m[4].split('|')[0]);
    else if (m[3]) out.push({ img: m[3] === 'img' ? m[4].split('|')[0].trim() : site.iconOf(m[4].trim()), name: m[4].trim(), ...on });
    else if (m[5]) out.push({ tri: m[5], ...on });
    else if (m[6]) deeper(m[6], { b: true });
    else if (m[7]) deeper(m[7], { i: true });
    else if (m[8]) deeper(m[8], { href: m[9] });
    else if (m[10]) deeper(m[11], { [{ strong: 'b', em: 'i' }[m[10]] || m[10]]: true });
    else out.push({ br: true });
  }
  say(String(md ?? '').slice(at));
  return out;
}
const MARKS = ['b', 'i', 'sup', 'sub', 'small', 'slug', 'href'];
const same = (a) => (a.br ? '\n' : a.tri ? `^${a.tri}` : a.img !== undefined ? `!${a.name}` : a.t) + MARKS.map((k) => (a[k] ? `|${k}${a[k]}` : '')).join('');

/** Two lists of words as one, each marked kept, taken out or put in. */
export function weave(a, b) {
  const at = lines(a.map(same), b.map(same)), out = [];
  let j = 0;
  a.forEach((w, i) => {
    if (at[i] < 0) { out.push([w, 'del']); return; }
    while (j < at[i]) out.push([b[j++], 'ins']);
    out.push([b[j++], '']);
  });
  while (j < b.length) out.push([b[j++], 'ins']);
  // A word or two that happen to match in the middle of a rewritten passage are part of the rewriting.
  const runs = [];
  for (const x of out) { const last = runs[runs.length - 1]; if (last && !!last.s === !!x[1]) last.l.push(x); else runs.push({ s: x[1], l: [x] }); }
  const flat = runs.flatMap((r, i) => (r.s || !i || i === runs.length - 1 || r.l.some(([w]) => w.br) || r.l.filter(([w]) => /[\p{L}\p{N}]/u.test(w.t || '')).length > 2 ? r.l
    : r.l.flatMap(([w]) => [[w, 'del'], [w, 'ins']])));
  // Taken out before put in, passage by passage.
  const sorted = [];
  for (let i = 0; i < flat.length;) {
    if (!flat[i][1]) { sorted.push(flat[i++]); continue; }
    let k = i;
    while (k < flat.length && flat[k][1]) k++;
    const part = flat.slice(i, k);
    sorted.push(...part.filter((x) => x[1] === 'del'), ...part.filter((x) => x[1] === 'ins'));
    i = k;
  }
  return sorted;
}

const tri = (way) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 10 9'); s.setAttribute('class', `tri ${way}`); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', way === 'up' ? 'M5 0 10 9H0z' : 'M5 9 0 0h10z'); s.append(p);
  return s;
};
export const picture = (src, site, cls) => {
  const n = el('img', cls), from = site.assetOf(src);
  if (from) n.src = from;
  n.alt = ''; n.loading = 'lazy';
  return n;
};
/** The words, joined into as few elements as their marks allow, with one stroke over each passage taken out or put in. */
export function draw(list, site) {
  const out = document.createDocumentFragment();
  for (let i = 0; i < list.length;) {
    let k = i + 1;
    while (k < list.length && list[k][1] === list[i][1]) k++;
    const part = marked(list.slice(i, k).map(([a]) => a), site), s = list[i][1];
    if (list[i][0].sp && i) out.append(' ');
    out.append(s ? el(s, null, part) : part);
    i = k;
  }
  return out;
}
function marked(list, site) {
  const out = document.createDocumentFragment();
  let run = null;
  const close = () => {
    if (!run) return;
    let n = document.createTextNode(run.text);
    const { a } = run;
    for (const k of ['sup', 'sub', 'small', 'i', 'b']) if (a[k]) n = el(k, null, n);
    if (a.slug || a.href) {
      const l = el('a', a.slug ? `wl${site.has(a.slug) ? '' : ' new'}` : 'ext', n);
      l.href = a.slug ? site.hrefOf(a.slug) : a.href;
      l.target = '_blank'; l.rel = 'noopener';
      n = l;
    }
    out.append(n);
    run = null;
  };
  for (const a of list) {
    if (a.t === undefined) {
      close();
      const n = a.br ? el('br') : a.tri ? tri(a.tri) : a.img ? picture(a.img, site, 'ico') : null;
      if (n) out.append(n);
      continue;
    }
    const key = MARKS.map((k) => a[k] || '').join('|');
    if (run?.key !== key) { const sp = a.sp && (run || out.childNodes.length); close(); if (sp) out.append(' '); run = { key, a, text: a.t }; }
    else run.text += (a.sp ? ' ' : '') + a.t;
  }
  close();
  return out;
}
const plainly = (md, site, s = '') => draw(atoms(md, site).map((a) => [a, s]), site);
const between = (a, b, site) => draw(weave(atoms(a, site), atoms(b, site)), site);

/* ---------- a page's text as blocks ---------- */
const figureOf = (n) => ({ src: n.querySelector('img')?.getAttribute('src') || '', text: n.querySelector('figcaption')?.innerHTML.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') || '',
  side: n.classList.contains('float-left') ? 'left' : n.classList.contains('float-right') ? 'right' : '', width: parseInt(n.style.width, 10) || 0 });
export function blocksOf(body) {
  const out = [];
  for (const part of String(body || '').replace(/\r/g, '').split(/\n{2,}/)) {
    const src = part.trim();
    if (!src || /^<!--[\s\S]*-->$/.test(src)) continue;
    const h = src.match(/^(#{1,4}) +(.*)$/);
    if (h && !src.includes('\n')) { out.push({ kind: `h${Math.max(2, h[1].length)}`, text: h[2], src }); continue; }
    if (/^<(table|figure|div)\b/i.test(src)) {
      // Read as a document of its own, which runs nothing and fetches nothing.
      const root = new DOMParser().parseFromString(src, 'text/html').body, table = root.querySelector('table');
      if (table) {
        const text = (c) => c.innerHTML.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
        out.push({ kind: 'table', src, rows: [...table.rows].map((r) => [...r.cells].map((c) => ({ text: text(c), head: c.tagName === 'TH', cs: c.colSpan, rs: c.rowSpan }))) });
      } else out.push({ kind: 'figures', src, items: [...root.querySelectorAll('figure')].map(figureOf) });
      continue;
    }
    const ls = src.replace(/^<!--.*-->\n/, '').split('\n');
    if (ls.every((l) => /^\s*\|.*\|\s*$/.test(l))) {
      const cells = (l) => l.trim().slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
      out.push({ kind: 'table', src, rows: ls.filter((_, i) => i !== 1).map((l, i) => cells(l).map((text) => ({ text, head: i === 0, cs: 1, rs: 1 }))) });
    } else if (ls.every((l) => /^\s*(?:[-*]|\d+\.)\s/.test(l))) {
      out.push({ kind: 'list', src, ordered: /^\s*\d/.test(ls[0]), items: ls.map((l) => ({ text: l.replace(/^\s*(?:[-*]|\d+\.)\s+/, ''), deep: Math.floor(l.match(/^\s*/)[0].length / 2) })) });
    } else out.push({ kind: 'p', text: src.replace(/\n/g, ' '), src });
  }
  return out;
}

/** How much of two passages is the same words. */
function alike(a, b) {
  const x = squash(a).split(' '), y = squash(b).split(' ');
  return (2 * lines(x, y).filter((i) => i >= 0).length) / (x.length + y.length);
}
/** Two lists set against each other: [before, after] pairs in order, either side empty where there is none. */
function pairs(a, b, text, fits = () => true) {
  const at = lines(a.map((x) => squash(text(x))), b.map((x) => squash(text(x)))), out = [];
  let j = 0, gone = [];
  const settle = (to) => {
    const come = b.slice(j, to);
    j = to;
    for (const g of gone) {
      const k = come.findIndex((c) => fits(g, c) && alike(text(g), text(c)) > 0.35);
      if (k < 0) { out.push([g, null]); continue; }
      for (const c of come.splice(0, k)) out.push([null, c]);
      out.push([g, come.shift()]);
    }
    for (const c of come) out.push([null, c]);
    gone = [];
  };
  a.forEach((x, i) => { if (at[i] < 0) gone.push(x); else { settle(at[i]); out.push([x, b[j++]]); } });
  settle(b.length);
  return out;
}

const unchanged = (n, what) => `${n} Unchanged ${what}${n === 1 ? '' : 's'}`;

/* ---------- blocks, drawn ---------- */
const cell = (c, inside) => { const n = el(c.head ? 'th' : 'td', null, inside); if (c.cs > 1) n.colSpan = c.cs; if (c.rs > 1) n.rowSpan = c.rs; return n; };
const list = (items, ordered) => {
  const root = el(ordered ? 'ol' : 'ul'), at = [root];
  for (const { deep, inside, mark } of items) {
    while (at.length > deep + 1) at.pop();
    while (at.length < deep + 1) { const sub = el(ordered ? 'ol' : 'ul'); (at[at.length - 1].lastElementChild || at[at.length - 1]).append(sub); at.push(sub); }
    at[at.length - 1].append(el('li', mark && `is-${mark}`, inside));
  }
  return root;
};
const figure = (f, site, mark, caption) => {
  const n = el('figure', [f.side && `float float-${f.side}`, mark && `is-${mark}`].filter(Boolean).join(' '), picture(f.src, site), el('figcaption', null, caption ?? plainly(f.text, site)));
  if (f.width) n.style.width = `${f.width}px`;
  return n;
};
/** One block, whole: as it stands, or all of it taken out or put in. */
function whole(b, site, mark = '') {
  const cls = mark && `is-${mark}`;
  if (b.kind === 'table') return el('div', `dt-box ${cls}`, el('table', null, el('tbody', null, ...b.rows.map((r) => el('tr', null, ...r.map((c) => cell(c, plainly(c.text, site, mark))))))));
  if (b.kind === 'list') return list(b.items.map((i) => ({ deep: i.deep, inside: plainly(i.text, site, mark), mark: '' })), b.ordered);
  if (b.kind === 'figures') return b.items.length === 1 ? figure(b.items[0], site, mark) : el('div', `imgrid ${cls}`, ...b.items.map((f) => figure({ ...f, side: '', width: 0 }, site)));
  return el(b.kind, null, plainly(b.text, site, mark));
}
/** One block against what it was. */
function against(a, b, site) {
  if (b.kind === 'table') {
    const row = (r) => r.map((c) => c.text).join(' | ');
    const rows = pairs(a.rows, b.rows, row), still = ([x, y]) => x && y && squash(row(x)) === squash(row(y)), wide = Math.max(...b.rows.map((r) => r.reduce((n, c) => n + c.cs, 0)));
    // A cell that spans rows ties the rows it spans together, so a table with one is shown whole.
    const tied = b.rows.some((r) => r.some((c) => c.rs > 1)), body = el('tbody');
    let held = [];
    const line = ([, y]) => el('tr', null, ...y.map((c) => cell(c, plainly(c.text, site))));
    const put = () => {
      if (held.length < 3 || tied) body.append(...held.map(line));
      else {
        const kept = held, open = el('button', 'rv-fold', unchanged(kept.length, 'Row')), td = el('td', null, open), tr = el('tr', 'rv-more', td);
        open.type = 'button'; td.colSpan = wide;
        open.onclick = () => tr.replaceWith(...kept.map(line));
        body.append(tr);
      }
      held = [];
    };
    const drawn = ([x, y]) => {
      if (!x || !y) return [el('tr', null, ...(x || y).map((c) => cell(c, plainly(c.text, site, x ? 'del' : 'ins'))))];
      if (x.length !== y.length) return [el('tr', null, ...x.map((c) => cell(c, plainly(c.text, site, 'del')))), el('tr', null, ...y.map((c) => cell(c, plainly(c.text, site, 'ins'))))];
      return [el('tr', null, ...y.map((c, i) => cell(c, between(x[i].text, c.text, site))))];
    };
    rows.forEach((r, i) => {
      if (still(r) && !(i === 0 && r[1].every((c) => c.head))) { held.push(r); return; }
      put();
      body.append(...(still(r) ? [line(r)] : drawn(r)));
    });
    put();
    return el('div', 'dt-box', el('table', null, body));
  }
  if (b.kind === 'list') {
    return list(pairs(a.items, b.items, (i) => i.text).map(([x, y]) => ({ deep: (y || x).deep, inside: x && y ? between(x.text, y.text, site) : plainly((x || y).text, site, x ? 'del' : 'ins') })), b.ordered);
  }
  if (b.kind === 'figures') {
    const f = document.createDocumentFragment();
    for (const [x, y] of pairs(a.items, b.items, (i) => i.src)) {
      if (x && y) f.append(figure({ ...y, side: '', width: 0 }, site, '', between(x.text, y.text, site)));
      else f.append(figure({ ...(x || y), side: '', width: 0 }, site, x ? 'del' : 'ins'));
    }
    return f;
  }
  return el(b.kind, null, between(a.text, b.text, site));
}

/* ---------- the details and the sidebar, as a table of fields ---------- */
function split(text) {
  const m = String(text ?? '').match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!m) return { data: {}, body: String(text ?? '') };
  let data = {};
  try { data = load(m[1]) || {}; } catch { /* a page the site could not read shows as its text alone */ }
  return { data, body: String(text).slice(m[0].length) };
}
const DETAILS = [['title', 'Title'], ['sidebarTitle', 'Sidebar Title'], ['nativeTitle', 'Native Title'], ['romaji', 'Romanization'], ['type', 'Type'], ['nation', 'Nation'],
  ['authors', 'Written By'], ['navbox', 'Navbox'], ['coords', 'Coordinates'], ['ooc', 'OOC Notice'], ['banner', 'Banner'], ['welcome', 'Welcome Line']];
const many = (v) => [].concat(v ?? []).map((x) => (x instanceof Date ? x.toISOString().slice(0, 10) : String(x)));
/** Every field a page carries, in order, each named by the headings over it. */
function fieldsOf(kind, data) {
  const out = [];
  const put = (path, value, more) => out.push({ path, value: many(value).filter((x) => x !== ''), ...more });
  if (kind === 'navbox') {
    put(['Title'], data.title); put(['Breadcrumb'], data.crumb);
    for (const g of data.groups || []) {
      if (g.items) put([g.label || 'Group'], g.items, { links: true });
      for (const r of g.rows || []) put([g.label || 'Group', r.label || (r.note != null ? 'Note' : 'Articles')], r.note ?? r.items, { links: r.note == null });
    }
    return out;
  }
  for (const [k, name] of DETAILS) if (data[k] != null && data[k] !== false) put([name], data[k] === true ? 'On' : data[k], { code: { nation: 'nation', authors: 'nation', type: 'type' }[k] });
  let section = '', over = '';
  for (const r of data.infobox || []) {
    if (!r || typeof r !== 'object') continue;
    if (r.section != null) { section = r.section; over = ''; continue; }
    const under = section ? [section] : ['Sidebar'];
    if (r.image != null || r.images) for (const i of r.images || [{ src: r.image, caption: r.caption }]) put([...under, 'Image'], i.caption, { src: i.src });
    else if (r.office != null) put([...under, r.office || 'Office'], r.term);
    else if (r.pair) r.pair.forEach((c, i) => put([...under, i ? 'Right' : 'Left'], [c.heading, ...(c.items || [])].filter(Boolean)));
    else { if (!r.sub) over = r.label || ''; put([...under, ...(r.sub && over ? [over] : []), r.label || 'Value'], r.value ?? r.tree); }
  }
  return out;
}
const pathText = (f) => f.path.join(' / ');
const linked = (f, x, site) => (f.code ? site.codeOf(f.code, x) : f.links && !/\[/.test(x) ? `[[${x.trim()}]]` : x);
const said = (f) => `${f.src || ''}\n${f.value.map((x) => squash(x)).join('\n')}`;
/** The fields that differ, or nothing. */
function fieldTable(kind, was, now, site, open) {
  const a = fieldsOf(kind, was), b = fieldsOf(kind, now);
  const key = (f, i, all) => `${pathText(f)}#${all.slice(0, i).filter((x) => pathText(x) === pathText(f)).length}`;
  const ka = a.map(key), kb = b.map(key), at = new Map(kb.map((k, i) => [k, i])), rows = [];
  b.forEach((f, i) => { const j = ka.indexOf(kb[i]); rows.push([j < 0 ? null : a[j], f]); });
  a.forEach((f, i) => { if (!at.has(ka[i])) { const prev = rows.findLastIndex(([x]) => x && a.indexOf(x) < i); rows.splice(prev + 1, 0, [f, null]); } });
  const changed = rows.filter(([x, y]) => !x || !y || said(x) !== said(y));
  const moved = !changed.length && ka.join('\n') !== kb.join('\n');
  if (moved) return el('p', 'rv-note', 'Sidebar Reordered');
  const shown = open ? rows : changed;
  if (!shown.length) return null;
  const value = (f, list) => el('td', null, f?.src ? picture(f.src, site) : null, list ? draw(list, site) : null);
  const words = (f) => f.value.flatMap((x, i) => [...(i ? [{ br: true }] : []), ...atoms(linked(f, x, site), site)]);
  return el('table', 'rv-fields',
    el('colgroup', null, el('col', 'f'), el('col'), el('col')),
    el('thead', null, el('tr', null, el('th', null, 'Field'), el('th', null, 'Before'), el('th', null, 'After'))),
    el('tbody', null, ...shown.map(([x, y]) => {
      const f = y || x, name = el('th', null, ...f.path.flatMap((p, i) => (i < f.path.length - 1 ? [el('span', null, plainly(p, site))] : [plainly(p, site)])));
      const w = x && y ? weave(words(x), words(y)) : null;
      return el('tr', x && y && said(x) === said(y) ? 'same' : null, name,
        value(x, w ? w.filter(([, s]) => s !== 'ins') : x && words(x).map((q) => [q, 'del'])),
        value(y, w ? w.filter(([, s]) => s !== 'del') : y && words(y).map((q) => [q, 'ins'])));
    })));
}

/* ---------- the two ways to see a page ---------- */
const parts = (kind, text) => {
  if (kind !== 'navbox') return split(text);
  try { return { data: load(text ?? '') || {}, body: '' }; } catch { return { data: {}, body: String(text ?? '') }; }
};
/** What a page takes out and puts in, the rest folded away under the heading it sits in. */
export function changes(kind, before, after, site) {
  const a = parts(kind, before), b = parts(kind, after), out = el('div', 'article rv-doc');
  const table = fieldTable(kind, a.data, b.data, site);
  if (table) out.append(table);
  const rows = pairs(blocksOf(a.body), blocksOf(b.body), (x) => x.src, (x, y) => x.kind === y.kind);
  let held = [];
  const tuck = (hidden) => {
    if (!hidden.length) return;
    const open = el('button', 'rv-fold', unchanged(hidden.length, 'Paragraph'));
    open.type = 'button';
    open.onclick = () => open.replaceWith(...hidden.map((x) => whole(x, site)));
    out.append(open);
  };
  /** Puts away what has not changed, but for the headings the next change sits under, which say where in the page it is. */
  const fold = () => {
    let k = held.findLastIndex((x) => /^h/.test(x.kind)), top = k;
    while (top > 0 && /^h/.test(held[top - 1].kind)) top--;
    if (k < 0) tuck(held);
    else { tuck(held.slice(0, top)); out.append(...held.slice(top, k + 1).map((x) => whole(x, site))); tuck(held.slice(k + 1)); }
    held = [];
  };
  let any = !!table;
  for (const [x, y] of rows) {
    if (x && y && squash(x.src) === squash(y.src)) { held.push(y); continue; }
    fold(); any = true;
    out.append(x && y ? against(x, y, site) : whole(x || y, site, x ? 'del' : 'ins'));
  }
  if (any) tuck(held);
  if (!any) out.append(el('p', 'rv-note', before === after ? 'None' : 'Spacing Only'));
  return out;
}
/** The page as it would read. */
export function result(kind, text, site) {
  const p = parts(kind, text), out = el('div', 'article rv-doc rv-result');
  if (kind === 'navbox') { const t = fieldTable(kind, {}, p.data, site, true); if (t) { t.classList.add('one'); t.querySelectorAll('ins').forEach((n) => n.replaceWith(...n.childNodes)); out.append(t); } return out; }
  const rows = p.data.infobox || [];
  if (rows.length) out.append(sidebar(p.data, rows, site));
  for (const b of blocksOf(p.body)) out.append(whole(b, site));
  return out;
}
function sidebar(data, rows, site) {
  const wide = (cls, ...kids) => { const td = el('td', cls, ...kids); td.colSpan = 2; return el('tr', null, td); };
  const ls = (v) => many(v).map((x) => { const n = el('div', null, plainly(x.trim(), site)), d = Math.floor(x.match(/^\s*/)[0].length / 2); if (d) n.style.paddingLeft = `${d * 14}px`; return n; });
  return el('aside', 'infobox', el('table', 'ib', el('tbody', null,
    wide('ib-head', el('b', null, String(data.sidebarTitle || data.title || '')), ...many(data.nativeTitle).map((x) => el('span', 'native', plainly(x, site))), ...many(data.romaji).map((x) => el('span', 'romaji', plainly(x, site)))),
    ...rows.map((r) => {
      if (r.section != null) { const t = wide(null, plainly(r.section, site)); t.className = 'ib-section'; return t; }
      if (r.office != null) { const t = wide(null, el('b', null, plainly(r.office, site)), ...many(r.term).map((x) => el('span', null, plainly(x, site)))); t.className = 'ib-office'; return t; }
      if (r.image != null || r.images) return wide('ib-media', el('div', (r.images || []).length > 1 ? 'ib-media-row' : null, ...(r.images || [{ src: r.image, caption: r.caption }]).filter((i) => i.src).map((i) => el('figure', null, picture(i.src, site), el('figcaption', null, plainly(i.caption || '', site))))));
      if (r.pair) return el('tr', 'ib-pair', ...r.pair.map((c) => el('td', null, ...ls([c.heading && `**${c.heading}**`, ...(c.items || [])].filter(Boolean)))));
      if (!r.label) return wide('ib-full', ...ls(r.value));
      return el('tr', null, el('th', r.sub ? 'sub' : null, plainly(r.label, site)), el('td', null, ...ls(r.value ?? r.tree)));
    }))));
}
/** Words put in and taken out across a page, for its line in the list. */
export function counts(before, after) {
  const a = squash(before).split(' ').filter(Boolean), b = squash(after).split(' ').filter(Boolean), kept = lines(a, b).filter((i) => i >= 0).length;
  return { add: b.length - kept, del: a.length - kept };
}
