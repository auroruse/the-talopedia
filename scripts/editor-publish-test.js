// Drives the built editor headless against the local server: edits a page, publishes it, settles a conflict, sends
// another nation's page for review and accepts it. Run through scripts/editor-publish-test.sh.
(async () => {
  const out = [], AT = 'http://localhost:8790', $ = (s) => document.querySelector(s);
  const ok = (name, cond, got) => out.push(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond ? '' : `  got ${JSON.stringify(got)}`}`);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms = 15000) => { for (let t = 0; t < ms; t += 100) { const v = await f(); if (v) return v; await sleep(100); } return null; };
  const session = (login) => `${btoa(JSON.stringify({ login, exp: Math.floor(Date.now() / 1000) + 9999 })).replace(/=+$/, '')}.local`;
  const ask = async (login, path, body) => (await fetch(AT + path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${session(login)}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
  const paras = () => [...document.querySelectorAll('#body .ce')].filter((p) => p.textContent.length > 80);
  const type = (box, text) => {
    box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); box.focus();
    const r = document.createRange(); r.selectNodeContents(box); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    document.execCommand('insertText', false, text);
  };
  const publish = async () => { $('#publish').click(); await until(() => $('#pub-list').children.length); await sleep(300); };
  const status = () => $('#status').textContent + $('#pub-status').textContent;
  const open = async (slug, title) => {
    $('#pub-x').click(); $('#file').click();
    const b = await until(() => [...document.querySelectorAll('#file-menu button')].find((x) => x.textContent.trim().startsWith(title)), 3000);
    if (!b) return false;
    b.click();
    return until(() => $('#canvas-title').textContent === title && paras().length);
  };
  try {
    const key = 'skjarnish-armed-forces', me = 'SwiftorArrow';
    await until(() => paras().length);
    ok('the session in the address is kept, and taken out of it', localStorage.getItem('avium-session') && !location.hash, location.href);
    await publish();
    ok('opening a page is not an edit', !$('#pub-list').children.length || [...$('#pub-list').children].length === 0, $('#pub-list').textContent);
    ok('signed in as the writer, in the top bar', $('#acct .me')?.getAttribute('aria-label') === me && $('#pub-token-row').hidden, $('#acct').textContent);
    $('#pub-x').click();
    type(paras()[0], ' Added by the test.'); await sleep(700);
    await publish();
    ok('the edit is listed as Live', $('#pub-list .pr-tag').textContent === 'Live', $('#pub-list').textContent);
    $('#pub-go').click();
    await until(() => /1 Live/.test(status()));
    ok('it publishes', /1 Live/.test(status()), status());
    const now = await ask(me, `/page?key=${key}`);
    ok('main has it', now.body.includes('Added by the test.'));
    await sleep(300);
    ok('nothing is left to send', !$('#pub-list').children.length, $('#pub-list').textContent);
    ok('it is under Sent', $('#pub-sent').children.length === 1 && /Live/.test($('#pub-sent').textContent), $('#pub-sent').textContent);

    // Somebody else changes the same sentence.
    await ask('auroruse', '/save', { pages: [{ key, from: now.commit, text: $('#preview').textContent.replace('Added by the test.', 'Changed by the admin.') }] });
    $('#pub-x').click();
    type(paras()[0], ' And again.'); await sleep(700);
    await publish(); $('#pub-go').click();
    await until(() => !$('#pick-panel').hidden || /[a-z]/.test($('#pub-status').textContent) && !/Publishing/.test($('#pub-status').textContent));
    ok('the same paragraph asks which stands', !$('#pick-panel').hidden && document.querySelectorAll('.pick-pair').length === 1, status());
    ok('no choice, no publishing', $('#pick-go').disabled);
    document.querySelectorAll('.pick-side')[1].click(); $('#pick-go').click();
    await until(() => !$('#pub-list').children.length);
    ok('the edit stands', (await ask(me, `/page?key=${key}`)).body.includes('Added by the test. And again.'), status());

    // Another nation's page.
    const other = await open('nichirin', 'Nichirin');
    ok('another page opens', other, $('#canvas-title').textContent);
    type(paras()[0], ' From another nation.'); await sleep(700);
    await publish();
    ok('it is listed as Review', $('#pub-list .pr-tag').textContent === 'Review', $('#pub-list').textContent);
    $('#pub-go').click();
    await until(() => /1 For Review/.test(status()));
    ok('it waits for review', /1 For Review/.test(status()), status());
    ok('the writer is not shown the list', $('#pub-review-box').hidden);
    $('#pub-x').click();
    localStorage.setItem('avium-session', session('auroruse'));
    $('#publish').click();
    await until(() => !$('#pub-review-box').hidden);
    ok('the admin is', $('#pub-review').children.length === 1 && $('#pub-review').textContent.includes(me), $('#pub-review').textContent);
    const accept = [...$('#pub-review').querySelectorAll('button')][0];
    accept.click(); ok('accepting is confirmed first', accept.textContent === 'Confirm Accept', accept.textContent); accept.click();
    await until(() => $('#pub-review-box').hidden);
    ok('accepted, it is on main', (await ask(me, '/page?key=nichirin')).body.includes('From another nation.'), status());
    $('#pub-x').click(); localStorage.setItem('avium-session', session(me)); $('#publish').click();
    await until(() => /Live/.test($('#pub-sent').firstChild?.textContent));
    ok('and its writer sees it Live', /Live/.test($('#pub-sent').firstChild.textContent), $('#pub-sent').textContent);
    $('#pub-x').click(); $('#acct .me').click(); $('#acct-menu, .acct-menu button').click();
    ok('signing out', !!$('#acct .signin') && !localStorage.getItem('avium-session'), $('#acct').textContent);
  } catch (e) { out.push(`FAIL ${e.stack}`); }
  const pre = document.createElement('pre'); pre.id = 'undo-results'; pre.textContent = out.join('\n'); document.body.append(pre);
})();
