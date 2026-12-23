import { bodyImage } from './featured.mjs';
import { titleFor } from './registry.mjs';

/**
 * Facts read off a page's sidebar for the category views. Labels are matched loosely
 * ("Capital" finds "Capital and Largest City"), so a page is listed with what it
 * already says, and a category page changes the moment a sidebar does.
 */

/** A row's value as one string, a list joined. */
const joined = (v) => [].concat(v ?? []).map(String).join(' / ');

/** The first row whose label starts with any of these, case aside. */
export function field(e, ...labels) {
  const want = labels.map((l) => l.toLowerCase());
  const row = (e.data.infobox || []).find((r) => r.label
    && want.some((l) => r.label.trim().toLowerCase().startsWith(l)));
  return row ? joined(row.value) : '';
}

/** Markup down to the words a reader sees: link titles, no tokens or marks. */
export function plain(v) {
  return String(v || '')
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]|#]+)[^\]]*\]\]/g, (_, s) => titleFor(s.trim()))
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))+\)/g, '$1')
    .replace(/:date\[(\d{4})[^\]]*\]/g, '$1')
    .replace(/:(?:img|icon|flag)\[[^\]]*\]/g, '')
    .replace(/:(?:up|down)\d*/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\*+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first figure in a value: "371,758,000" out of ":up 371,758,000 (2024)". A year
    standing alone, as in "1930 Census", is not a figure. */
export function figure(v) {
  const t = plain(v);
  if (/census/i.test(t)) return '';
  return (t.match(/~?\d{1,3}(?:,\d{3})+(?:\.\d+)?|~?\d+(?:\.\d+)?/) || [''])[0];
}

/** The year a value names, or the first of two. */
export function yearOf(v) {
  return (String(v || '').match(/\d{4}/) || [''])[0];
}

/** Every year a value names, in order: a war's start and end. */
export const yearsOf = (v) => String(v || '').match(/\d{4}/g) || [];

const ERA = String.raw`\s*(BCE|BC|CE|AD)?`;
const RANGE = new RegExp(String.raw`(?:approximately|circa|c\.)?\s*(\d{1,3}(?:,\d{3})+|\d{1,5})` + ERA
  + String.raw`\s*(?:to|until|–|-)\s*(?:approximately|circa|c\.)?\s*(\d{1,3}(?:,\d{3})+|\d{1,5})` + ERA, 'i');
const TOKEN = /(AD|CE)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\s*(BCE|BC|CE|AD)\b)?/gi;
const num = (s) => +String(s).replace(/,/g, '');
const bce = (era) => /^BC/i.test(era || '');

/**
 * When something began and ended, as signed years (BCE below zero), read from a date as
 * written: "1914 – 1918", "14,000 to 800 BCE", "c. 300 BC – AD 250". A start with no era
 * of its own takes the end's when it is the larger number, as "14,000 to 800 BCE" means.
 * `loose` is for running text, where a bare number is only a year in a range or with an era.
 */
export function spanOf(v, loose = false) {
  const t = String(v || '');
  if (loose) {
    const r = t.match(RANGE);
    if (!r || !(r[2] || r[4] || (r[1].length === 4 && r[3].length === 4))) {
      // No span, but a year given with its era ("dated the descent to 2399 BCE") is a start.
      const one = [...t.matchAll(TOKEN)].find((m) => m[1] || m[3]);
      return one ? { from: bce(one[3] || one[1]) ? -num(one[2]) : num(one[2]), to: null } : null;
    }
    let [a, b] = [num(r[1]), num(r[3])];
    if (r[2] ? bce(r[2]) : bce(r[4]) && a > b) a = -a;
    if (bce(r[4])) b = -b;
    return { from: a, to: b };
  }
  // A year is a number with an era, four digits, or thousands: never a day of the month.
  const ys = [...t.matchAll(TOKEN)].map((m) => ({ n: num(m[2]), era: m[3] || m[1] || '', raw: m[2] }))
    .filter((y) => y.era || y.raw.length === 4 || y.raw.includes(','));
  if (!ys.length) return null;
  const signed = ys.map((y, k) => (bce(y.era) || (!y.era && ys.slice(k + 1).some((z) => bce(z.era) && y.n > z.n)) ? -y.n : y.n));
  return { from: signed[0], to: signed.length > 1 ? signed.at(-1) : null };
}

/** A signed year as written: 14,000 BCE, 2399 BCE, or 1914. */
export const yearLabel = (y) => (y < 0 ? `${-y >= 10000 ? (-y).toLocaleString('en-US') : -y} BCE` : String(y));

/** The page a "Part of [[x]]" row names, for a theatre of a larger war. */
export function partOf(e) {
  for (const r of e.data.infobox || []) {
    const m = joined(r.value).match(/^\s*Part of \[\[([^\]|#]+)/i);
    if (!r.label && m) return m[1].trim();
  }
  return null;
}

/** The first picture in the sidebar. */
export function imageOf(e) {
  for (const r of e.data.infobox || []) {
    if (r.image) return r.image;
    const first = r.images?.find((i) => i.src || i.image);
    if (first) return first.src || first.image;
  }
  return bodyImage(e.body) || null;
}

/** The nation a page belongs to: its own, or its first author's. */
export const ownerOf = (e) => e.data.nation || e.data.authors?.[0] || null;

/** The lede's first sentence. A full stop after "lit." or "c." does not end it. */
export function firstSentence(text) {
  const m = [...String(text || '').matchAll(/(\S+)\.\s/g)]
    .find((x) => !/^\(?(lit|c|ca|e\.g|i\.e|abbr|approx|st|mt|dr|mr|mrs|no)$/i.test(x[1]));
  return m ? text.slice(0, m.index + m[0].length - 1) : text;
}
