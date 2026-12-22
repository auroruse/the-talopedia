/** The editor's server against a copy of this repository: `npm run test-server`. Nothing is sent anywhere. */
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { faultOf, merge, rawOf } from '../src/lib/saving.mjs';
import { standIn } from './stand-in.mjs';

const dir = mkdtempSync(join(tmpdir(), 'talopedia-server-')), s = await standIn(join(dir, 'repo'));
const call = async (login, path, body, headers = {}) => {
  const r = await s.fetch(new Request(`https://server${path}`, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(login ? { Authorization: `Bearer ${s.session(login)}` } : null), ...headers } }));
  return { status: r.status, headers: r.headers, ...(await r.json()) };
};
const list = async (login) => { const r = await s.fetch(new Request('https://server/review', { headers: { Authorization: `Bearer ${s.session(login)}` } })); return r.json(); };
const main = () => s.git('rev-parse', 'main');
const on = (path, ref = 'main') => { try { return s.git('show', `${ref}:${path}`); } catch { return null; } };
const A = (slug) => `src/content/articles/${slug}.md`;
const page = (title, nation, ...paras) => `---\ntitle: "${title}"\ntype: character\n${nation ? `nation: ${nation}\n` : ''}---\n\n${paras.join('\n\n')}\n`;
const save = (login, pages, more = {}) => call(login, '/save', { pages, ...more });
let n = 0;
const test = async (name, run) => { try { await run(); n++; console.log(`  ok    ${name}`); } catch (e) { console.log(`  FAIL  ${name}\n${e.stack}`); process.exitCode = 1; } };
const SKJ = 'SwiftorArrow', ESU = 'that1sealguy', ADMIN = 'auroruse', P = ['The army crossed the river in the spring.', 'The navy held the bay all winter.', 'The treaty was signed in autumn.'];

await test('every page on the site passes, and opens as it was written', () => {
  for (const [kind, at] of [['article', 'articles'], ['portal', 'portals'], ['navbox', 'data/navboxes']]) {
    for (const f of readdirSync(`src/content/${at}`).filter((x) => /\.(md|yaml)$/.test(x))) {
      const slug = f.replace(/\.\w+$/, ''), text = readFileSync(`src/content/${at}/${f}`, 'utf8');
      assert.equal(faultOf(kind, slug, text), null);
      assert.ok(rawOf(kind, slug, text, 'x').data.title != null);
    }
  }
});
await test('no session, no save', async () => {
  assert.equal((await save(null, [])).status, 401);
  assert.equal((await call(null, '/page?key=skjarnland', undefined, { Authorization: 'Bearer forged.signature' })).status, 401);
});
await test('only the site may ask from a browser', async () => {
  assert.equal((await call(null, '/page', undefined, { Origin: 'https://elsewhere.example' })).headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await call(null, '/page', undefined, { Origin: 'http://localhost:4332' })).headers.get('Access-Control-Allow-Origin'), 'http://localhost:4332');
});
let first;
await test('a new page goes live under the writer\'s name, credited to their nation', async () => {
  const before = main(), r = await save(SKJ, [{ key: 'server-test', text: page('T', '', ...P), title: 'T', summary: 'first', from: before, fresh: true }]);
  assert.equal(r.status, 200); assert.equal(r.review, null); assert.equal(r.live.sha, main()); first = r.live.sha;
  assert.match(on(A('server-test')), /^nation: skjarnland$/m);
  assert.equal(s.git('log', '-1', '--format=%an|%s|%P', 'main'), `${SKJ}|server-test: first|${before}`);
  assert.deepEqual(s.git('diff', '--name-only', before, 'main').split('\n'), [A('server-test')]);
});
await test('it is read back as it stands, before any deploy', async () => {
  const r = await call(SKJ, '/page?key=server-test');
  assert.equal(r.commit, first); assert.equal(r.data.nation, 'skjarnland'); assert.equal(r.body, P.join('\n\n'));
});
await test('a second new page cannot take its address', async () => {
  const r = await save(SKJ, [{ key: 'server-test', text: page('Other', 'skjarnland', 'x'), from: first, fresh: true }]);
  assert.equal(r.status, 422); assert.deepEqual(r.errors, ['URL Taken: T']);
});
await test('changes to different paragraphs both stand', async () => {
  const mine = page('T', 'skjarnland', P[0].replace('spring', 'summer'), P[1], P[2]), theirs = page('T', 'skjarnland', P[0], P[1], P[2].replace('autumn', 'May'));
  assert.equal((await save(ADMIN, [{ key: 'server-test', text: theirs, from: first }])).status, 200);
  const r = await save(SKJ, [{ key: 'server-test', text: mine, from: first }]);
  assert.equal(r.status, 200); assert.equal(r.live.pages[0].same, false);
  assert.match(on(A('server-test')), /in the summer\.[^]*in May\./);
});
await test('the same paragraph changed twice is the writer\'s to choose', async () => {
  const from = main(), edit = (w) => on(A('server-test')).replace('all winter', w);
  const [a, b] = [edit('all year'), edit('for a month')];
  await save(ADMIN, [{ key: 'server-test', text: a, from }]);
  const head = main(), r = await save(SKJ, [{ key: 'server-test', text: b, from }]);
  assert.equal(r.status, 409); assert.equal(main(), head);
  assert.deepEqual(r.conflicts[0].parts.map((p) => [p.main, p.yours]), [['The navy held the bay all year.', 'The navy held the bay for a month.']]);
  const key = r.conflicts[0].parts[0].key;
  assert.equal((await save(SKJ, [{ key: 'server-test', text: b, from }], { choices: { [key]: 'main' } })).status, 200);
  assert.match(on(A('server-test')), /all year/);
  assert.equal((await save(SKJ, [{ key: 'server-test', text: b, from }], { choices: { [key]: 'yours' } })).status, 200);
  assert.match(on(A('server-test')), /for a month/);
});
await test('a page saved again from an old copy that holds the last save stands as sent', async () => {
  const from = main(), one = on(A('server-test')).replace('for a month', 'for a month, in the cold'), two = one.replace('in the cold', 'in the cold and the dark');
  await save(SKJ, [{ key: 'server-test', text: one, from }]);
  assert.equal((await save(SKJ, [{ key: 'server-test', text: two, from }])).status, 200);
  assert.match(on(A('server-test')), /in the cold and the dark/);
});
await test('nothing new is said to be live, and nothing is committed', async () => {
  const head = main(), r = await save(SKJ, [{ key: 'server-test', text: on(A('server-test')), from: head }]);
  assert.equal(r.status, 200); assert.equal(r.live.sha, head); assert.equal(main(), head);
});
await test('a page the site could not be built with is refused', async () => {
  const head = main(), bad = (text) => save(SKJ, [{ key: 'server-bad', text, from: head, fresh: true }]);
  assert.match((await bad(page('T', 'skjarnland', 'x').replace('character', 'wizard'))).errors[0], /^Type Invalid: server-bad$/);
  assert.equal((await bad('no details')).status, 422);
  assert.equal((await bad('---\ntitle: "T\ntype: character\n---\n')).status, 422);
  assert.equal((await save(SKJ, [{ key: 'navbox:skjarnland', text: 'title: "x"\n', from: head }])).errors[0], 'Empty Navbox: skjarnland');
  assert.equal(main(), head);
});
await test('addresses and pictures outside the content are refused', async () => {
  for (const key of ['../x', 'portal:../../x', 'A', '', 'x/y']) assert.equal((await save(ADMIN, [{ key, text: page('T', '', 'x') }])).status, 422);
  for (const path of ['/assets/media/x.html', '/assets/../../.github/x.png', '/assets/media/x.svg', 'assets/x.png']) {
    assert.equal((await save(ADMIN, [{ key: 'server-test', text: page('T', '', 'x') }], { pictures: [{ path, sha: first }] })).status, 422);
  }
});
let id;
await test('another nation\'s page waits for review, and the writer\'s own in the same save goes live', async () => {
  const from = main(), r = await save(ESU, [{ key: 'server-test', text: on(A('server-test')).replace('The army', 'The host'), title: 'T', from },
    { key: 'server-esu', text: page('E', 'esu', 'One.'), from, fresh: true }]);
  assert.equal(r.status, 200); id = r.review.id;
  assert.deepEqual([r.live.pages.map((p) => p.key), r.review.pages.map((p) => p.key)], [['server-esu'], ['server-test']]);
  assert.match(on(A('server-test')), /The army/); assert.ok(on(A('server-esu')));
  assert.deepEqual(s.git('diff', '--name-only', `${id}^`, id).split('\n'), [A('server-test')]);
  assert.deepEqual((await list(ESU)).map((x) => x.id), [id]); assert.deepEqual((await list(ADMIN)).map((x) => [x.login, x.title]), [[ESU, 'server-test: edit from the wiki editor']]);
  assert.deepEqual(await list(SKJ), []);
});
await test('a writer can neither accept it nor hand a page over', async () => {
  assert.equal((await call(ESU, '/review/accept', { id })).status, 403);
  assert.equal((await call(SKJ, '/review/decline', { id })).status, 403);
  const r = await save(SKJ, [{ key: 'server-test', text: on(A('server-test')).replace('nation: skjarnland', 'nation: esu'), from: main() }]);
  assert.equal(r.live, null); await call(ADMIN, '/review/decline', { id: r.review.id });
  assert.equal((await call(SKJ, '/sent', { items: [{ id: r.review.id, path: A('server-test') }] }))[r.review.id], 'declined');
});
await test('accepting lands it on main as it is by then, under its writer', async () => {
  await save(SKJ, [{ key: 'server-test', text: on(A('server-test')).replace('in May', 'in June'), from: main() }]);
  assert.equal((await call(ESU, '/sent', { items: [{ id, path: A('server-test') }] }))[id], 'review');
  assert.equal((await call(ADMIN, '/review/accept', { id })).status, 200);
  assert.match(on(A('server-test')), /The host[^]*in June/); assert.equal(s.git('log', '-1', '--format=%an', 'main'), ESU);
  assert.deepEqual(await list(ADMIN), []);
  assert.equal((await call(ESU, '/sent', { items: [{ id, path: A('server-test') }] }))[id], 'live');
  assert.equal((await call(ADMIN, '/review/accept', { id })).status, 404);
});
await test('accepting over the same paragraph asks, and a page on no list may be sent by anyone', async () => {
  const from = main(), r = await save('nobody-at-all', [{ key: 'server-test', text: on(A('server-test')).replace('The host', 'The horde'), from }]);
  await save(SKJ, [{ key: 'server-test', text: on(A('server-test')).replace('The host', 'The levy'), from }]);
  const c = await call(ADMIN, '/review/accept', { id: r.review.id });
  assert.equal(c.status, 409);
  assert.equal((await call(ADMIN, '/review/accept', { id: r.review.id, choices: { [c.conflicts[0].parts[0].key]: 'yours' } })).status, 200);
  assert.match(on(A('server-test')), /The horde/);
});
await test('a picture goes in with the page that shows it, and cannot replace one', async () => {
  const up = (b) => call(SKJ, '/picture', { encoding: 'base64', content: Buffer.from(b).toString('base64') });
  const pic = await up('png'), path = '/assets/media/server-test.png', text = `${on(A('server-test'))}\n\n:img[${path}]`;
  const r = await save(SKJ, [{ key: 'server-test', text, from: main() }], { pictures: [{ path, sha: pic.sha }, { path: '/assets/media/unused.png', sha: pic.sha }] });
  assert.equal(r.status, 200); assert.equal(on(`public${path}`), 'png'); assert.equal(on('public/assets/media/unused.png'), null);
  const other = await up('other'), again = await save(SKJ, [{ key: 'server-test', text: `${text} x`, from: main() }], { pictures: [{ path, sha: other.sha }] });
  assert.deepEqual(again.errors, ['Image Name Taken: server-test.png']);
});
await test('a moved page takes its links along', async () => {
  await save(SKJ, [{ key: 'server-links', text: page('L', 'skjarnland', 'See [[server-test|the test]] and :icon[server-test].'), from: main(), fresh: true }]);
  const r = await save(SKJ, [{ key: 'server-moved', moved: 'server-test', text: on(A('server-test')), from: main() }], { links: ['server-links'] });
  assert.equal(r.status, 200); assert.equal(on(A('server-test')), null); assert.ok(on(A('server-moved')));
  assert.match(on(A('server-links')), /\[\[server-moved\|the test\]\] and :icon\[server-moved\]/);
});
await test('a move that touches another nation\'s page waits whole, and is accepted whole', async () => {
  await save(ESU, [{ key: 'server-esu', text: page('E', 'esu', 'See [[server-moved]].'), from: main() }]);
  const r = await save(SKJ, [{ key: 'server-again', moved: 'server-moved', text: on(A('server-moved')), from: main() }], { links: ['server-links', 'server-esu'] });
  assert.equal(r.live, null); assert.ok(on(A('server-moved')));
  assert.equal((await call(ADMIN, '/review/accept', { id: r.review.id })).status, 200);
  assert.equal(on(A('server-moved')), null); assert.ok(on(A('server-again'))); assert.match(on(A('server-esu')), /\[\[server-again\]\]/);
});
await test('a portal is its nation\'s by its address, and a page cannot be refiled under another nation', async () => {
  const portal = (nation) => `---\ntitle: "Portal:X"\nnation: ${nation}\n---\n`, from = main();
  const r = await save(SKJ, [{ key: 'portal:server-land', text: portal('skjarnland'), from, fresh: true }]);
  assert.equal(r.live, null); assert.deepEqual(r.review.pages.map((p) => p.key), ['portal:server-land']);
  const own = await save(SKJ, [{ key: 'portal:skjarnland', text: on('src/content/portals/skjarnland.md').replace(/^welcome:.*$/m, 'welcome: "x"'), from }]);
  assert.ok(own.live, JSON.stringify(own));
  const page = `---\ntitle: "Filed"\ntype: character\nauthors: [skjarnland]\nnation: skjarnland\n---\n\nx\n`;
  await save(SKJ, [{ key: 'server-filed', text: page, from: main(), fresh: true }]);
  const moved = await save(SKJ, [{ key: 'server-filed', text: page.replace('nation: skjarnland', 'nation: esu'), from: main() }]);
  assert.equal(moved.live, null); assert.ok(moved.review);
  assert.ok((await save(ADMIN, [{ key: 'server-filed', text: page.replace('nation: skjarnland', 'nation: esu'), from: main() }])).live);
});
await test('only writers add pictures, and a reader may only have a few pages waiting', async () => {
  const pic = (who) => call(who, '/picture', { encoding: 'base64', content: Buffer.from('x').toString('base64') });
  assert.equal((await pic('nobody-else')).status, 403); assert.equal((await pic(SKJ)).status, 200); assert.equal((await pic(ADMIN)).status, 200);
  for (let i = 0; i < 3; i++) assert.ok((await save('nobody-else', [{ key: 'server-test', text: `${on(A('server-again'))}\n${i}`, from: main() }])).review);
  assert.deepEqual((await save('nobody-else', [{ key: 'server-test', text: `${on(A('server-again'))}\n9`, from: main() }])).errors, ['Review Limit: 3']);
});
await test('a change is read page by page, by its writer and the admin alone', async () => {
  await save(SKJ, [{ key: 'server-seen', text: page('Seen', 'skjarnland', ...P), from: main(), fresh: true }]);
  const from = main(), was = on(A('server-seen')), r = await save(ESU, [{ key: 'server-seen', text: was.replace('The navy', 'The fleet'), summary: 'fleet', from }]);
  await save(SKJ, [{ key: 'server-seen', text: was.replace('in autumn', 'in winter'), from }]);
  const at = `/review/change?id=${r.review.id}`, c = await call(ADMIN, at), [p] = c.pages;
  assert.equal(c.summary, 'fleet'); assert.deepEqual([p.key, p.state, p.credit, c.nations, p.conflicts], ['server-seen', 'edited', ['skjarnland'], ['esu'], []]);
  // As it would be on main now, with what landed since kept.
  assert.match(p.before, /The navy[^]*in winter/); assert.match(p.after, /The fleet[^]*in winter/);
  assert.equal((await call(ESU, at)).status, 200); assert.equal((await call(SKJ, at)).status, 403);
  assert.ok((await call(ADMIN, '/review/count')).waiting > (await call(SKJ, '/review/count')).waiting);
  await call(ADMIN, '/review/decline', { id: r.review.id, reason: '  Keep\n"navy"  ' });
  const d = await call(ESU, at);
  assert.deepEqual([d.state, d.reason, d.summary], ['declined', 'Keep "navy"', 'fleet']); assert.match(d.pages[0].after, /The fleet/);
  const done = async (who) => { const x = await call(who, '/review/done'); return Object.keys(x).filter((k) => /^\d+$/.test(k)).map((k) => x[k]); };
  assert.deepEqual((await done(ESU)).filter((x) => x.pages[0] === 'server-seen').map((x) => [x.state, x.reason]), [['declined', 'Keep "navy"']]);
  assert.ok((await done(ESU)).some((x) => x.state === 'live')); assert.ok(!(await done(SKJ)).some((x) => x.login !== SKJ));
});
await test('a clash is shown before it is accepted, and one taken back leaves nothing', async () => {
  const from = main(), was = on(A('server-seen')), r = await save(ESU, [{ key: 'server-seen', text: was.replace('The army', 'The host'), from }]);
  await save(SKJ, [{ key: 'server-seen', text: was.replace('The army', 'The levy'), from }]);
  assert.equal((await call(ADMIN, `/review/change?id=${r.review.id}`)).pages[0].conflicts.length, 1);
  assert.equal((await call(ESU, '/review/decline', { id: r.review.id })).status, 200);
  assert.equal((await call(ESU, `/review/change?id=${r.review.id}`)).status, 404);
});
await test('a move is read as one page', async () => {
  const r = await save(ESU, [{ key: 'server-seen-again', moved: 'server-seen', text: on(A('server-seen')), from: main() }]);
  const c = await call(ADMIN, `/review/change?id=${r.review.id}`);
  assert.deepEqual(c.pages.map((p) => [p.key, p.was, p.state]), [['server-seen-again', 'server-seen', 'moved']]); assert.ok(c.pages[0].before);
  await call(ADMIN, '/review/decline', { id: r.review.id });
});
await test('a new page is listed by its title', async () => {
  const r = await save(ESU, [{ key: 'server-named', text: page('Battle of the Gate', 'skjarnland', 'x'), from: main(), fresh: true }]);
  assert.equal((await list(ESU)).find((x) => x.id === r.review.id).name, 'Battle of the Gate'); await call(ESU, '/review/decline', { id: r.review.id });
});
await test('ten declined are kept for each writer', async () => {
  for (let i = 0; i < 12; i++) { const r = await save(ESU, [{ key: 'server-seen', text: `${on(A('server-seen'))}\n${i}`, from: main() }]); await call(ADMIN, '/review/decline', { id: r.review.id }); }
  assert.equal(s.git('for-each-ref', `refs/heads/declined/${ESU}`).split('\n').length, 10);
});
await test('two saves at once both land', async () => {
  const from = main(), r = await Promise.all([save(SKJ, [{ key: 'server-one', text: page('1', 'skjarnland', 'x'), from, fresh: true }]), save(ESU, [{ key: 'server-two', text: page('2', 'esu', 'x'), from, fresh: true }])]);
  assert.deepEqual(r.map((x) => x.status), [200, 200]); assert.ok(on(A('server-one')) && on(A('server-two')));
});
await test('forty pages are sent within a Worker\'s fifty requests', async () => {
  const at = s.asked.length, pages = Array.from({ length: 40 }, (_, i) => ({ key: `server-many-${i}`, text: page(`M${i}`, 'skjarnland', 'x'), from: main(), fresh: true }));
  assert.equal((await save(SKJ, pages)).status, 200); assert.ok(s.asked.length - at < 20, `${s.asked.length - at} requests`);
});
await test('a merge gives back every text it was given', () => {
  // Random edits to distinct lines: the result is each side's own edits and nothing else.
  let seed = 7; const rnd = (k) => { seed = (seed * 48271) % 2147483647; return seed % k; };
  for (let t = 0; t < 400; t++) {
    const base = Array.from({ length: 30 }, (_, i) => [`p${rnd(9)} ${i}`, '']).flat(), ours = [...base], theirs = [...base], want = [...base];
    for (let i = 0; i < base.length; i += 2) {
      const k = rnd(6);
      if (k === 0) want[i] = ours[i] = `ours ${i}`; else if (k === 1) want[i] = theirs[i] = `theirs ${i}`; else if (k === 2) want[i] = ours[i] = theirs[i] = `both ${i}`;
    }
    const r = merge('x', base.join('\n'), ours.join('\n'), theirs.join('\n'));
    assert.equal(r.conflicts.length, 0); assert.equal(r.text, want.join('\n'));
  }
});
console.log(`${n} hold`);
s.close();
rmSync(dir, { recursive: true, force: true });
