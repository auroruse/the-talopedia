// Drives the built Reviews page headless against the local server. Run through scripts/editor-publish-test.sh.
(async () => {
  const out = [], AT = 'http://localhost:8790', $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
  const ok = (name, cond, got) => out.push(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond ? '' : `  got ${JSON.stringify(got)}`}`);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms = 15000) => { for (let t = 0; t < ms; t += 100) { const v = await f(); if (v) return v; await sleep(100); } return null; };
  const session = (login) => `${btoa(JSON.stringify({ login, exp: Math.floor(Date.now() / 1000) + 9999 })).replace(/=+$/, '')}.local`;
  const ask = async (login, path, body) => (await fetch(AT + path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${session(login)}` }, body: body && JSON.stringify(body) })).json();
  const send = async (login, key, change, summary) => { const p = await ask('auroruse', `/page?key=${key}`), raw = await textOf(key); return (await ask(login, '/save', { pages: [{ key, title: key, text: change(raw), summary, from: p.commit }] })).review?.id; };
  // The page's own file, as the review of a change to it gives it.
  const textOf = async (key) => { const p = await ask('auroruse', `/page?key=${key}`); return `---\n${Object.entries(p.data).filter(([, v]) => v !== false && v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n')}\n---\n\n${p.body}\n`; };
  const row = (name) => all('.rv-row').find((r) => r.querySelector('b').textContent === name);
  const said = () => $('#notices').textContent, title = () => $('.rv-title')?.firstChild.textContent;
  const as = (login) => { localStorage.setItem('avium-session', session(login)); dispatchEvent(new Event('avium-session')); };
  const click = async (name) => { const b = all('.rv-bar button').find((x) => x.textContent === name), w = b.offsetWidth; b.click(); const armed = b.textContent, still = b.offsetWidth === w; b.click(); return { armed, still }; };
  const ESU = 'that1sealguy';
  try {
    await until(() => $('.rv-none') || $('.rv-row'));
    ok('nothing waits', all('.rv-list h2')[0].textContent === 'For Review0' && $('.rv-empty')?.textContent === 'None', $('#rv-list').textContent);
    ok('and the bar says nothing of it', $('#rv-link').hidden);
    ok('the last one settled is under Reviewed', /Live/.test(row('Nichirin')?.textContent), $('#rv-list').textContent);

    // A page made to do harm to whoever reads it.
    const bad = `---\ntitle: "Trap"\ntype: character\nnation: nichirin\ninfobox:\n  - { label: "<img src=x onerror=window.HACKED=1>", value: "[x](javascript:window.HACKED=1)" }\n---\n\n<img src=x onerror="window.HACKED=1"><script>window.HACKED=1</script>\n\n<table><tr><td><img src=x onerror="window.HACKED=1">cell</td></tr></table>\n\n<figure><img src="javascript:window.HACKED=1" onerror="window.HACKED=1"><figcaption><svg onload="window.HACKED=1"></figcaption></figure>\n\n:img[javascript:window.HACKED=1] [[x" onclick="window.HACKED=1|y]]\n`;
    const trap = (await ask(ESU, '/save', { pages: [{ key: 'review-trap', title: 'Trap', text: bad, fresh: true }] })).review.id;
    const pela = await send(ESU, 'pelagonia', (t) => t.replace('second-most populated', 'third-most populated').replace('5 countries', '6 countries'), 'Counts');
    dispatchEvent(new Event('avium-session')); dispatchEvent(new Event('avium-reviewed'));
    await until(() => row('Trap') && title() === 'Trap');
    ok('the oldest opens by itself, named by its title', title() === 'Trap', title());
    await until(() => !$('#rv-link').hidden);
    ok('the bar counts them', $('#rv-link b').textContent === '2' && $('#rv-link').title === 'Reviews: 2', $('#rv-link').outerHTML);
    all('.rv-tabs .tab')[1].click(); await sleep(400); all('.rv-tabs .tab')[0].click(); await sleep(400);
    const live = all('.rv-main *').filter((n) => [...n.attributes].some((a) => /^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) || n.tagName === 'SCRIPT');
    ok('nothing sent runs or could', !window.HACKED && !live.length, live.map((n) => n.outerHTML));

    row('Pelagonia').click(); await until(() => title() === 'Pelagonia');
    ok('the address names it', new URLSearchParams(location.search).get('id') === pela, location.search);
    ok('what changed is marked', all('.rv-doc p del').map((n) => n.textContent).join() === 'second' && all('.rv-doc p ins').map((n) => n.textContent).join() === 'third', $('.rv-doc').textContent.slice(0, 300));
    const cells = all('.rv-fields tbody tr').map((r) => [...r.cells].map((c) => c.innerText.replace(/\n/g, ' ')).join('|'));
    ok('and in the sidebar, field by field', cells.length === 1 && cells[0].includes('Entities') && all('.rv-fields del').map((n) => n.textContent).join() === '5' && all('.rv-fields ins').map((n) => n.textContent).join() === '6', cells);
    const n = parseInt($('.rv-fold').textContent, 10), before = $('.rv-doc').children.length;
    $('.rv-fold').click();
    ok('the rest unfolds', $('.rv-doc').children.length === before - 1 + n, [n, before, $('.rv-doc').children.length]);
    all('.rv-tabs .tab')[1].click();
    ok('Result is the page with nothing marked', $('.rv-doc .infobox') && !$('.rv-doc ins, .rv-doc del') && /third-most/.test($('.rv-doc').textContent), $('.rv-doc').textContent.slice(0, 200));
    all('.rv-tabs .tab')[0].click();

    $('.rv-bar input').value = 'Second by the 1926 census';
    const no = await click('Decline');
    ok('declining is confirmed first, and moves nothing', no.armed === 'Confirm Decline' && no.still, no);
    await until(() => title() === 'Trap' && row('Pelagonia')?.textContent.includes('Declined'));
    ok('the next one opens', title() === 'Trap' && /Declined/.test(said()), [title(), said()]);
    await click('Decline'); await until(() => $('.rv-empty'));
    ok('with none left it says so', $('.rv-empty')?.textContent === 'None' && $('#rv-link').hidden, $('#rv-main').textContent);

    // Both sides changed one paragraph.
    const was = await textOf('pelagonia'), from = (await ask('auroruse', '/page?key=pelagonia')).commit, first = was.match(/^\*\*Pelagonia\*\*.*$/m)[0];
    await ask(ESU, '/save', { pages: [{ key: 'pelagonia', title: 'Pelagonia', text: was.replace(first, `${first} It is hot.`), from }] });
    await ask('auroruse', '/save', { pages: [{ key: 'pelagonia', title: 'Pelagonia', text: was.replace(first, `${first} It is dry.`), from }] });
    dispatchEvent(new Event('avium-session')); await until(() => $('.rv-pair'));
    await click('Accept'); await sleep(300);
    ok('a clash is not accepted without a choice', /Version Required/.test(said()), said());
    all('.rv-side')[1].click(); await click('Accept'); await until(() => $('.rv-empty'));
    ok('with one it goes live', (await ask(ESU, '/page?key=pelagonia')).body.includes('It is hot.'), said());

    // The writer's side of it.
    as(ESU);
    ok('nothing of the admin\'s stays while it loads', !$('.rv-row') && !$('.rv-title'), $('#rv-list').textContent);
    await until(() => row('Trap'));
    ok('a writer sees their own alone', all('.rv-by').every((x) => x.textContent === ESU) && $('#rv-link').hidden, $('#rv-list').textContent);
    all('.rv-row').find((r) => /PelagoniaDec.*Declined/.test(r.textContent)).click(); await until(() => /census/.test($('.rv-facts')?.textContent));
    ok('with the reason, and nothing to press', /ReasonSecond by the 1926 census/.test($('.rv-facts').textContent) && !$('.rv-bar'), $('.rv-facts').textContent);
    await send(ESU, 'evria', (t) => t.replace('third-most', 'fourth-most'), ''); history.replaceState(null, '', location.pathname);
    dispatchEvent(new Event('avium-session')); await until(() => title() === 'Evria');
    ok('what waits can be taken back, and only that', all('.rv-bar button').map((b) => b.textContent).join() === 'Withdraw', $('.rv-bar')?.textContent);
    await click('Withdraw'); await until(() => /Withdrawn/.test(said()) && all('.rv-list h2')[0]?.textContent === 'For Review0');
    ok('and is gone', /Withdrawn/.test(said()) && all('.rv-list h2')[0].textContent === 'For Review0', $('#rv-list').textContent);
    localStorage.removeItem('avium-session'); dispatchEvent(new Event('avium-session')); await sleep(200);
    ok('signed out, it shows nothing', $('.rv-empty').textContent === 'Sign In Required' && !$('.rv-row'), $('#rv-main').textContent);
  } catch (e) { out.push(`FAIL ${e.stack}`); }
  const pre = document.createElement('pre'); pre.id = 'undo-results'; pre.textContent = out.join('\n'); document.body.append(pre);
})();
