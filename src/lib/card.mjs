/**
 * What Avium's Discord bot (auroruse/avium-discord) shows of a page: its opening sentences, a few facts off its sidebar,
 * and what happened on each day of the year. Published in articles.json and on-this-day.json.
 */
import { renderInline, unesc } from './inline.mjs';

const plain = (s) => unesc(renderInline(String(s)).replace(/<sup>[\s\S]*?<\/sup>/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')).replace(/\s+/g, ' ').trim();

// The sidebar rows worth a card, by type, best first. A nation has room for six, everything else three.
const WANT = {
  character: ['Born', 'Nationality', 'Alma Mater', 'Occupation', 'Spouse'],
  overview: ['Capital', 'Population', 'Government', 'Largest City', 'Currency', 'Legislature'],
  subdivision: ['Country', 'Capital', 'Population', 'Area', 'Largest City'],
  city: ['Country', 'Population', 'Area', 'Mayor'],
  continent: ['Population', 'Land Area', 'Largest City'],
  event: ['Date', 'Location', 'Result', 'Outcome'],
  military: ['Founded', 'Headquarters', 'Active Personnel', 'Commander-in-Chief'],
  organization: ['Founded', 'Headquarters', 'Director', 'Leader'],
  company: ['Founded', 'Headquarters', 'Revenue', 'Founder'],
  celestial: ['Orbital Period', 'Mean Radius', 'Surface Gravity', 'Axial Tilt'],
  'national-team': ['Nickname', 'Home Stadium', 'Best Result', 'Manager'],
  league: ['Founded', 'Number of teams', 'Reigning champion'],
  cup: ['Founded', 'Teams', 'Current Champions'],
  racecourse: ['Location', 'Capacity', 'Founded'],
  'horse-race': ['Track', 'Distance', 'Purse'],
  religion: ['Founder', 'Founded', 'Followers', 'Type'],
  ideology: ['Founder', 'Founded', 'Type'],
};
// Never picked to fill a card up: a name's workings, and who holds which secret post, which gives a story away.
const NOT = /pillar|operatives|^heads? of|preceded|succeeded|kanji|rōmaji|meaning|motto|anthem|^total|^per capita/i;
const LONG = 44;   // a longer line does not fit a column
const titled = (s) => s.replace(/(^|\s)(\p{Ll})(\S*)/gu, (m, gap, a, rest) => (gap && /^(of|the|and|in|to|by|per)$/.test(a + rest) ? m : gap + a.toUpperCase() + rest));

/** A page's facts, [{ label, lines }]. */
export function factsOf(data) {
  const rows = (data.infobox || []).filter((r) => r.label != null && r.value != null)
    .map((r) => ({ label: plain(r.label), lines: [].concat(r.value).map(plain).filter(Boolean) }));
  // A row that only names its census takes its figure from the Total under it.
  rows.forEach((x, i) => {
    if (!/^(population|area)/i.test(x.label) || (x.lines[0] && /\d/.test(x.lines[0]) && !/census|estimate/i.test(x.lines[0]))) return;
    const total = rows.slice(i + 1, i + 4).find((y) => /^total/i.test(y.label));
    x.lines = total ? [total.lines[0], ...x.lines.slice(0, 1)] : [];
  });
  const good = (r) => r.lines.length && r.lines[0].length <= LONG;
  const shape = (r) => {
    // A birth opens with the full name when it is not the page's own; the card wants the day and the place.
    const lines = r.label === 'Born' && r.lines.length > 1 && !/\d{4}/.test(r.lines[0]) ? r.lines.slice(1) : r.lines;
    return { label: titled(r.label), lines: lines.map((l) => l.replace(/ \(\d+ years? ago\)/, '')).filter((l) => l.length <= LONG).slice(0, 2) };
  };
  const most = data.type === 'overview' ? 6 : 3, out = [];
  const add = (r) => { const f = shape(r); if (f.lines.length && !out.some((o) => o.label === f.label)) out.push(f); };
  for (const want of WANT[data.type] || []) {
    const r = rows.find((x) => x.label.replace(/ \(.*\)$/, '').toLowerCase() === want.toLowerCase() && good(x));
    if (r && out.length < most) add(r);
  }
  for (const r of rows) if (out.length < 3 && good(r) && !NOT.test(r.label)) add(r);
  return out.length > 3 && out.length < 6 ? out.slice(0, 3) : out;   // whole rows of three
}

const sentences = (text) => text.split(/(?<=[\p{Ll}\d)"%][.!?]"?) (?=[\p{Lu}"])/u);
const lines = (body) => (body || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^(?:[#|<>]|[-*+]\s|\d+\.\s|!\[)/.test(l));

/** A page's opening, in whole sentences. Its native name and how to say it are left out: the card has the name already. */
export function summaryOf(body, most = 380) {
  const first = lines(body)[0];
  if (!first) return '';
  const text = plain(first).replace(/^(.{0,90}?) \([^()]*(?:[^\x00-\u024F\u1E00-\u1EFF\u2010-\u2027]|lit\.|Routan|Aldrige|Alemannian|Mehrāni)[^()]*\)/, '$1').replace(/ \[[^\]]*\]/g, '');
  const [head, ...rest] = sentences(text);
  let out = head;
  for (const s of rest.slice(0, 2)) { if (out.length + s.length + 1 > most) break; out += ` ${s}`; }
  return out.length > 600 ? `${out.slice(0, 600).replace(/\s+\S*$/, '')}…` : out;
}

/* ---------- On this day ---------- */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const M = MONTHS.join('|'), DATE = new RegExp(`\\b(?:(${M}) (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})|(\\d{1,2}) (${M}) (\\d{4}))\\b`, 'g');
const dates = (s) => [...s.matchAll(DATE)].map((m) => ({ year: +(m[3] || m[6]), day: `${String(MONTHS.indexOf(m[1] || m[5]) + 1).padStart(2, '0')}-${(m[2] || m[4]).padStart(2, '0')}` }));
// Not something to be met by surprise in a chat.
const GRIM = /\b(rap(e|ed|ist)|sexual|molest|suicid|shot (him|her)self|hanged (him|her)self|took (his|her) own life|tortur)/i;
// A sentence that leans on the one before it says nothing alone.
const LEANS = /^(he|she|they|it|his|her|their|its|this|that|these|those|soon|then|there|however|by then|instead|both|the two|as such|afterwards?|later|though|but|and)\b/i;

/** What each day of the year has, by "MM-DD": { events: [{ year, text, slug, title }], born: [{ year, slug, title }] }. One event a year. */
export function onThisDay(entries) {
  const out = {}, at = (day) => (out[day] ||= { events: [], born: [] });
  for (const e of entries) {
    const d = e.data, link = { slug: e.id, title: d.title };
    if (e.id === 'home' || d.type === 'list') continue;
    const text = lines(e.body);
    if (d.type === 'character') {
      const born = plain(text[0] || '').match(/\bborn [^;)]*/)?.[0], when = born && dates(born)[0];
      if (when) at(when.day).born.push({ year: when.year, ...link });
    }
    if (d.type === 'event') {
      const span = dates(factsOf({ ...d, type: 'event' }).find((f) => f.label === 'Date')?.lines[0] || '');
      const many = /\b(wars|games|talks|reforms)$/i.test(d.title);
      if (span[0]) at(span[0].day).events.push({ year: span[0].year, text: `${d.title} ${span[1] ? (many ? 'begin' : 'begins') : many ? 'take place' : 'takes place'}.`, ...link, own: true });
      if (span[1]) at(span[1].day).events.push({ year: span[1].year, text: `${d.title} ${many ? 'end' : 'ends'}.`, ...link, own: true });
    }
    // What happened to a person, or inside a secret order, is somebody's story: only its births are told here.
    if (d.type === 'character' || d.type === 'organization') continue;
    for (const s of text.flatMap((l) => sentences(plain(l)))) {
      const when = dates(s);
      if (when.length !== 1 || when[0].year < 1000 || s.length < 40 || s.length > 210 || /\bborn\b/i.test(s) || GRIM.test(s) || !/[.!?]"?$/.test(s) || /\blit\.$/.test(s) || (s.match(/\(/g) || []).length !== (s.match(/\)/g) || []).length) continue;
      // The card gives the year, so a sentence that opens on its date starts after it.
      const told = s.replace(new RegExp(`^On ${DATE.source},? `), '').replace(/^\p{Ll}/u, (c) => c.toUpperCase());
      if (LEANS.test(told)) continue;
      at(when[0].day).events.push({ year: when[0].year, text: told, ...link, opens: told !== s });
    }
  }
  for (const day of Object.values(out)) {
    const best = (a, b) => (b.own || 0) - (a.own || 0) || (b.opens || 0) - (a.opens || 0) || a.text.length - b.text.length, by = new Map();
    for (const ev of day.events.sort(best)) if (!by.has(ev.year)) by.set(ev.year, { year: ev.year, text: ev.text, slug: ev.slug, title: ev.title });
    day.events = [...by.values()].sort((a, b) => a.year - b.year);
    day.born.sort((a, b) => a.year - b.year);
  }
  return Object.fromEntries(Object.entries(out).filter(([, d]) => d.events.length || d.born.length).sort());
}
