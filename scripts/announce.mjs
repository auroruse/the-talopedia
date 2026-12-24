// Tells the Discord channel behind the DISCORD_WEBHOOK secret about every article that is new on the live site: one
// message each, with its nation, its category, its length, its opening lines, its picture and a link to it.
//
//   node scripts/announce.mjs <site address> --from <commit> [--dry]
//   node scripts/announce.mjs <site address> --only <article> [--dry]
//
// .github/workflows/announce.yml runs it after each deploy that goes through, from the commit of the deploy before it.
// An article is new when it first reaches LEAST words, so a page saved as a stub is told of when it is filled in, and an
// edit or a move never is. More than MOST in one go is an import, and nothing is posted. What the message says is read
// off the live site's own articles.json. A webhook cannot react, so Little Bird (the bot behind DISCORD_BOT_TOKEN) puts the
// first REACTION on each message; without the token, or if Discord refuses, the message stands without one. --only posts one article whatever the history says; --dry prints and posts nothing.
import { execFileSync } from 'node:child_process';

const LEAST = 150, MOST = 12, COLOUR = 0x6485d1, DIR = 'src/content/articles/', REACTION = 'talofire:1585670463554592878';
const argv = process.argv.slice(2), flag = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const dry = argv.includes('--dry'), only = flag('--only'), from = flag('--from');
const site = (argv.find((a) => /^https?:\/\//.test(a)) || '').replace(/\/?$/, '/');
const hook = process.env.DISCORD_WEBHOOK, bot = process.env.DISCORD_BOT_TOKEN;
if (site === '/') { console.error('announce: give the site address'); process.exit(1); }
if (!hook && !dry) { console.log('announce: no DISCORD_WEBHOOK secret, nothing posted'); process.exit(0); }

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The words in a page's text, its sidebar and its links' addresses left out. */
const wordsAt = (commit, path) => {
  const body = git('show', `${commit}:${path}`).replace(/^---\n[\s\S]*?\n---\n?/, '');
  return body.replace(/<[^>]+>/g, ' ').replace(/\]\([^)]*\)/g, ' ').replace(/\[\[[^\]|]*\|/g, ' ')
    .split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
};

/** The articles that reached LEAST words since `from`. */
function added() {
  if (only) return [only];
  if (!from) { console.log('announce: no earlier deploy to compare with, nothing posted'); return []; }
  try { git('cat-file', '-e', `${from}^{commit}`); } catch { console.log(`announce: ${from} is not in the history, nothing posted`); return []; }
  const out = [];
  // Each line: a letter (A added, M changed, R moved, D gone), then the path, or for a move the old path and the new one.
  for (const line of git('diff', '--find-renames', '--name-status', from, 'HEAD', '--', DIR).split('\n').filter(Boolean)) {
    const [how, ...paths] = line.split('\t'), now = paths.at(-1);
    if (how === 'D' || !now.endsWith('.md') || now === `${DIR}home.md`) continue;
    const before = how === 'A' ? 0 : wordsAt(from, paths[0]);
    if (before < LEAST && wordsAt('HEAD', now) >= LEAST) out.push(now.slice(DIR.length, -3));
  }
  return out;
}

/** The live site's record of these articles, asked for until it has them all: Pages can serve the last build for a while. */
async function records(slugs) {
  let found = new Map();
  for (let i = 0; i < 24; i++) {
    try {
      const r = await fetch(new URL(`articles.json?${Date.now()}`, site));
      if (r.ok) found = new Map((await r.json()).map((a) => [a.slug, a]));
      if (slugs.every((s) => found.get(s)?.category)) break;
    } catch { /* not yet */ }
    await sleep(5000);
  }
  return found;
}

function message(a, words) {
  const at = (path) => new URL(path, site).href;
  return {
    username: 'The Talopedia',
    avatar_url: at('apple-touch-icon.png'),
    allowed_mentions: { parse: [] },
    embeds: [{
      ...(a.nations ? { author: { name: a.nations.join(', ').slice(0, 256), ...(a.flag ? { icon_url: at(a.flag) } : {}) } } : {}),
      title: a.title.slice(0, 256),
      url: at(a.slug),
      ...(a.lede ? { description: a.lede } : {}),
      color: COLOUR,
      fields: [
        { name: 'Category', value: a.category, inline: true },
        { name: 'Length', value: `${words.toLocaleString('en')} words`, inline: true },
      ],
      ...(a.picture ? { image: { url: at(a.picture) } } : {}),
      footer: { text: 'New on the Talopedia', icon_url: at('apple-touch-icon.png') },
      timestamp: new Date().toISOString(),
    }],
  };
}

/** Posts a message and gives back Discord's record of it. */
async function post(payload) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`${hook}?wait=true`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (r.ok) return r.json();
    if (r.status === 429) { await sleep(Math.ceil(((await r.json().catch(() => ({}))).retry_after || 2) * 1000)); continue; }
    throw new Error(`Discord ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
  throw new Error('Discord kept refusing for too many requests');
}

/** Puts the first reaction on a message. A failure is said and passed over: the message is already up. */
async function react({ id, channel_id }) {
  if (!bot) { console.log('announce: no DISCORD_BOT_TOKEN secret, no reaction added'); return; }
  try {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`https://discord.com/api/v10/channels/${channel_id}/messages/${id}/reactions/${encodeURIComponent(REACTION)}/@me`, {
        method: 'PUT', headers: { Authorization: `Bot ${bot}`, 'User-Agent': 'DiscordBot (https://discord.com, 1)' },
      });
      if (r.ok) return;
      if (r.status !== 429) throw new Error(`Discord ${r.status}: ${(await r.text()).slice(0, 300)}`);
      await sleep(Math.ceil(((await r.json().catch(() => ({}))).retry_after || 2) * 1000));
    }
    throw new Error('too many requests');
  } catch (e) { console.log(`::warning::announce: no reaction added: ${e.message}`); }
}

const slugs = added();
if (slugs.length > MOST) { console.log(`announce: ${slugs.length} articles in one go is an import, nothing posted:\n  ${slugs.join('\n  ')}`); process.exit(0); }
if (!slugs.length) { console.log('announce: no new articles'); process.exit(0); }
const live = await records(slugs);
let missed = 0;
for (const slug of slugs) {
  const a = live.get(slug);
  if (!a?.category) { console.error(`announce: ${slug} is not on the site`); missed++; continue; }
  const payload = message(a, wordsAt('HEAD', `${DIR}${slug}.md`));
  if (dry) { console.log(JSON.stringify(payload, null, 2)); continue; }
  await react(await post(payload));
  console.log(`announce: posted ${slug}`);
  await sleep(1500);
}
if (missed) process.exit(1);
