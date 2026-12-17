/**
 * Every label, notice and refusal on the site, held to the rule the Football Engine and the Anthology keep: the term for
 * the thing, in Title Case, in one to five words, never a sentence. What follows a colon is a name and is left alone.
 *
 *   npm run check-labels      exit 1 on a breach
 *
 * scripts/labels-allow.txt holds reviewed exceptions, one string a line. Articles are written text and are not read here;
 * nor is the Manual of Style, which is a page of prose, nor the pick'em, whose cups are closed.
 */
import fs from 'node:fs';
import path from 'node:path';

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const FILES = [...walk('src/pages'), ...walk('src/layouts'), ...walk('src/components')]
  .filter((f) => f.endsWith('.astro') && !/manual-of-style|pickem/.test(f))
  .concat(['src/lib/saving.mjs', 'server/worker.js', 'astro.config.mjs']);
const allow = new Set(fs.readFileSync('scripts/labels-allow.txt', 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#')));
const SMALL = /^(of|and|or|to|in|on|at|by|for|a|an|the|with|from|as|vs)$/;

// Where words are said: text in the markup, the attributes a person reads, and what a script puts on screen or refuses with.
const PLACES = [
  />([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g,
  /(?:title|placeholder|aria-label|data-ph)="([^"{}]+)"/g,
  /(?:textContent|innerHTML|\.title|\.placeholder|dataset\.ph)\s*=\s*(['`])((?:(?!\1).)+)\1/g,
  /(?:\bflash|\bask|errors\.push|\binvalid|\bfail|\bpubSay|errors:|error:|label:|e\.errors \|\|)\s*\(?\[?\s*(?:\$\([^)]*\),\s*|\d+,\s*)?(?:raw \? |[a-z.]+ \|\| )?(['`])((?:(?!\1).)+)\1/g,
  /\breturn\s+(['`])([A-Z][^'`]*)\1/g,
  /\bel\('[a-z0-9]+',\s*(?:'[^']*'|null),\s*(['`])((?:(?!\1).)+)\1/g,
  /\?\s*'([A-Z][^']+)'\s*:\s*'([A-Z][^']+)'/g,
];

const out = [];
let read = 0;
for (const f of FILES) {
  let off = false;
  fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
    // A stretch marked labels-off is the old token route, kept until it goes.
    if (/labels-(off|on)/.test(l)) { off = /labels-off/.test(l); return; }
    if (off || /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)) return;
    for (const re of PLACES) for (const m of l.matchAll(re)) for (const g of m.slice(1)) {
      if (!g || g === "'" || g === '`') continue;
      const raw = g.trim();
      if (allow.has(raw)) continue;
      const s = raw.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\$\{[^}]*\}+/g, 'N').split(': ')[0].trim();
      // Code, addresses and keys are not words a person reads.
      if (!/[a-z]/.test(s) || /^[a-z0-9_.-]+$/.test(s) || /=>|\(\)|&&|\|\||[{}=\\`]|\?\s*'|^\W|\.(md|png|json|mjs)\b|\.(replace|join)\(|\('|'\s*\+|\w\(\w/.test(s)) continue;
      read++;
      const words = s.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
      const why = [words.length > 5 && 'a sentence', /[a-z][.!?]$/.test(s) && 'ends in a stop',
        /\b(That|This|Your|You|Is|Are|Was|Could|Please|First)\b|^(Drag|Click|Tap) /.test(s) && 'narrates',
        words.some((w, k) => /^[a-z]/.test(w.replace(/^[("“'[]+/, '')) && !(k && SMALL.test(w))) && 'not Title Case'].filter(Boolean);
      if (why.length) out.push(`${f}:${i + 1}  "${raw}"  (${why.join(', ')})`);
    }
  });
}
if (out.length) { console.log(out.join('\n')); console.log(`\n${out.length} to fix (or review into scripts/labels-allow.txt)`); process.exit(1); }
console.log(`labels: ${read} read, all clean`);
