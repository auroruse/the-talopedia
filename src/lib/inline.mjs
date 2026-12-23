import { titleFor, iconFor, exists, url, hrefOf } from './registry.mjs';
import { icNow, longDate, yearsBetween } from './icclock.mjs';

const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ARROW = {
  up: '<svg class="tri up" viewBox="0 0 10 9" aria-hidden="true"><path d="M5 0 10 9H0z"/></svg>',
  down: '<svg class="tri down" viewBox="0 0 10 9" aria-hidden="true"><path d="M5 9 0 0h10z"/></svg>',
};

/**
 * Where a picture lives. A path inside the site is answered under its base; a link to
 * an image host is already whole and is left exactly as it was written.
 */
export const asset = (p) => {
  const whole = p.replace(/&(?:amp;|#x26;|#38;)/gi, '&');
  // A picture's address is written into attributes, some of them unescaped. A quote or a
  // bracket in one is never part of a real address, so it is encoded where it could close
  // the attribute, and an address that would run code is no picture at all.
  if (/^(?:javascript|vbscript|data:text\/html)/i.test(whole.replace(/[\s\u0000-\u001f]+/g, ''))) return '';
  const safe = (s) => s.replace(/["'<>`]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return safe(/^(https?:)?\/\//i.test(whole) ? whole : url(p));
};

export function icon(slug) {
  const src = iconFor(slug);
  // An emblem from the icons folder goes without the hairline a flag gets, as an :img of one does.
  const sym = src?.startsWith('/assets/icons/') ? ' sym' : '';
  return src ? `<img class="ico${sym}" src="${esc(asset(src))}" alt="" loading="lazy">` : '';
}

export function link(slug, display) {
  return linkHtml(slug, esc(display || titleFor(slug)));
}

/** The same, for words that are already HTML. */
export function linkHtml(slug, text) {
  const href = hrefOf(slug);
  const missing = !exists(slug) ? ' new' : '';
  return `<a class="wl${missing}" href="${esc(href)}">${text}</a>`;
}

// Custom syntax shared by article bodies, infobox values, navboxes and tables.
const CUSTOM = /\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]|:(icon|flag|img|date)\[([^\]]+?)\]|:(up|down)(?![A-Za-z])/g;
// Plus the two marks and the one link form the editor can produce, for strings
// that never pass through the markdown pipeline (infobox values, navbox labels). An
// address may hold brackets of its own, as Wikipedia's do: Wu_River_(Yangtze_tributary).
const MARKS = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\((https?:\/\/(?:[^()\s]|\((?:[^()\s]|\([^()\s]*\))*\))+|https?:\/\/[^)]+)\)/g;

/**
 * A date, written the one way the manual allows, and optionally what it works out to
 * now. The working-out is done at build time against the Avium clock rather than
 * written into the article, so "aged 38" is still right a year from now.
 *
 *   :date[1896-06-06]                 June 6, 1896
 *   :date[1914-07-28|ago]             July 28, 1914 (20 years ago)
 *   :date[1896-06-06|age]             June 6, 1896 (aged 38)
 *   :date[1933-05-11|age:1897-04-20]  May 11, 1933 (aged 36)
 */
function dateText(arg) {
  const [iso, mode = ''] = arg.replace(/%7C/gi, '|').split('|');
  const date = iso.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return esc(arg);
  const long = longDate(date);
  const [kind, from] = mode.trim().split(':');
  if (kind === 'ago') {
    const n = yearsBetween(date, icNow());
    return `${long} (${n === 0 ? 'this year' : `${n} year${n === 1 ? '' : 's'} ago`})`;
  }
  if (kind === 'age') {
    // A death date is given the birth date and counts to it; a birth date on its own
    // counts to now, which is how old the person is today.
    const n = /^\d{4}-\d{2}-\d{2}$/.test(from || '')
      ? yearsBetween(from, new Date(date))
      : yearsBetween(date, icNow());
    return `${long} (aged ${n})`;
  }
  return long;
}

/**
 * `defer` emits a placeholder instead of the finished HTML. Astro caches each
 * markdown file's render, so anything resolved here would freeze until that file
 * changed - a rename would not reach other articles. Deferred markers are resolved
 * on every page render instead. Arrows are static, so they are never deferred.
 */
function custom(m, defer = false) {
  if (m[1] !== undefined) {
    const slug = m[1].trim(), display = m[2]?.trim();
    return defer
      ? `<a data-wl="${esc(slug)}"${display ? ` data-d="${esc(display)}"` : ''}></a>`
      : link(slug, display);
  }
  if (m[3]) {
    const arg = m[4].trim();
    // :img takes a path straight through; :icon and :flag look the subject up.
    if (m[3] === 'img') {
      // :img[path] is an inline mark the size of the text beside it. :img[path|96]
      // is the same picture at 96px, which is what a rank insignia in a table needs.
      // Markdown turns a bare link into an anchor before this runs, so a pasted URL
      // arrives wrapped in one and has to be unwrapped again.
      // Markdown swallows the width into the link as %7C on the way, so it is put
      // back before the two halves are separated.
      const [path, ...opts] = arg
        .replace(/<a\b[^>]*href="([^"]*)"[^>]*>[\s\S]*?<\/a>/g, '$1')
        .replace(/%7C/gi, '|')
        .split('|')
        .map((x) => x.trim());
      const size = parseInt(opts.find((o) => /^\d+$/.test(o)), 10);
      const style = size > 0 ? ` style="width:${size}px;height:auto"` : '';
      // One from the icons folder is a symbol, a medal say, and goes without the hairline
      // a flag needs to hold its edge against a white page. |outline or |bare, written
      // when one is put in as an icon, says which outright.
      const bare = opts.includes('bare') || (!opts.includes('outline') && path.startsWith('/assets/icons/'));
      return `<img class="ico${size > 0 ? ' sized' : ''}${bare ? ' sym' : ''}" src="${esc(asset(path))}"${style} alt="" loading="lazy">`;
    }
    if (m[3] === 'date') return dateText(arg);
    return defer ? `<i data-ico="${esc(arg)}"></i>` : icon(arg);
  }
  if (m[5]) return ARROW[m[5]];
  return '';
}

// The markdown pass writes an apostrophe as &#x27; and an ampersand as &#x26;, so the
// numbered forms count too. One pass, so nothing is decoded twice.
const NAMED = { quot: '"', apos: "'", gt: '>', lt: '<', amp: '&' };
export const unesc = (s) =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(quot|apos|gt|lt|amp));/gi, (_, hex, dec, name) =>
    name ? NAMED[name.toLowerCase()] : String.fromCodePoint(parseInt(hex || dec, hex ? 16 : 10)));

/** Render a frontmatter/YAML string: custom syntax plus bold, italic and external links. */
export function renderInline(str) {
  if (str == null) return '';
  const both = new RegExp(`${CUSTOM.source}|${MARKS.source}`, 'g');
  let out = '', last = 0, m;
  while ((m = both.exec(String(str)))) {
    out += esc(String(str).slice(last, m.index));
    // Recurse so a link can sit inside bold or italics, not just plain text.
    if (m[6] !== undefined) out += `<strong>${renderInline(m[6])}</strong>`;
    else if (m[7] !== undefined) out += `<em>${renderInline(m[7])}</em>`;
    else if (m[8] !== undefined) out += `<a class="ext" href="${esc(m[9])}" target="_blank" rel="noopener">${esc(m[8])}</a>`;
    else out += custom(m);
    last = m.index + m[0].length;
  }
  // A flag must never be stranded at the end of a line without its name. A
  // non-breaking space is not enough on its own: a line may still break after an
  // inline image, so the pair is wrapped and told not to wrap. Covers :flag,
  // :icon and :img, and the placeholders resolveHtml() swaps in later.
  const ICON = '(?:<img class="ico"[^>]*>|<i data-ico="[^"]*"><\\/i>)';
  const NAME = '(?:<(?:strong|em)>)?(?:<a\\b[^>]*>[^<]*<\\/a>|[^\\s<]+)(?:<\\/(?:strong|em)>)?';
  // Nor a mark at the start of one, away from the name it follows, as a dagger after a
  // commander who fell. Only the space and the mark are wrapped: a line never breaks
  // between a letter and the no-break space after it, so the mark holds to the last
  // word of the name and the rest of the name wraps as it always did.
  const MARK = '<img class="ico(?: sym)?"[^>]*>';
  return (out + esc(String(str).slice(last)))
    // Superscript is the one HTML the editor emits; unescape just those tags.
    .replace(/&lt;(sup|sub)&gt;([\s\S]*?)&lt;\/\1&gt;/g, '<$1>$2</$1>')
    .replace(new RegExp(`(${ICON}) (${NAME})`, 'g'), '<span class="nw">$1&nbsp;$2</span>')
    .replace(new RegExp(`[ \\u00a0](${MARK})`, 'g'), '<span class="nw">&nbsp;$1</span>');
}

/**
 * An article's opening line as plain text, for search results and link previews. It
 * goes through the same renderer as the page, so a link reads as its title and a date
 * as a date, and then the tags come off.
 */
export function ledeOf(body = '', max = 230) {
  const first = body.split('\n').map((l) => l.trim())
    // Skip headings, tables, raw HTML and list items, but not a lede opening in bold.
    .find((l) => l && !/^(?:[#|<>]|[-*+]\s|\d+\.\s)/.test(l));
  if (!first) return '';
  const plain = unesc(renderInline(first).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' '))
    .replace(/\s+/g, ' ').trim();
  return plain.length > max ? plain.slice(0, max).replace(/\s+\S*$/, '') + '\u2026' : plain;
}

export { CUSTOM, custom, esc };
