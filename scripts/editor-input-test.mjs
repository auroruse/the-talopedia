// Writes in the built editor the way a person does, with real keys and clicks in a real
// Chrome, and checks after every one that nothing broke: every box can be clicked into and
// typed in, nothing written is lost or doubled, the caret is somewhere, undo gives back the
// page exactly, and what is saved opens again as the same page. Run after `npm run build`:
//
//   node scripts/editor-input-test.mjs            the set cases, then 12 seeded random writers
//   node scripts/editor-input-test.mjs 40 7       40 random writers, from seed 7
//
// A random run prints its seed and its last moves, so a failure can be run again.
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drive } from './editor-drive.mjs';

const RUNS = +(process.argv[2] ?? 12), SEED = +(process.argv[3] ?? 1), STEPS = +(process.argv[4] ?? 60);
const PAGE = `---
title: "Input Test"
type: overview
infobox:
  - { section: "Facts" }
  - { label: "Capital", value: "[[yatsugata]]" }
  - label: "Wars"
    value:
      - "[[koin-war]]"
      - "  Second line"
      - "Third"
  - pair:
      - items: ["[[nichirin]]", "ally"]
      - items: ["**Foe:**", "[[shivon]]"]
  - { value: "Full width" }
  - { office: "Shōgun", term: "1926-" }
---

[[nichirin]] opens this paragraph, which runs on to **bold words** and *italic ones* and ends in a link to [[shivon|Shivon]]

**All bold**

## Heading One

Plain paragraph with :flag[nichirin] inside it.

- [[nichirin|First link]]
- second item
  - [[shivon|Nested link]]
  - **bold item**
- last :up item

### Sub Heading

1. one
2. [[shivon|two]]
3. three

| Name | Count |
| --- | --- |
| [[nichirin]] | 1 |
| Beta | **2** |

#### Small Heading

Last paragraph.
`;
const dir = mkdtempSync(join(tmpdir(), 'editor-input-'));
const file = (text, name = 'input-test.md') => { const f = join(dir, name); writeFileSync(f, text); return f; };

let failed = 0;
async function window(slot, work) {
const p = await drive({ port: 8770 + slot, debug: 9370 + slot });
  const say = (ok, name, got) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  got ${JSON.stringify(got)}`}`); };

async function openText(text, name = 'input-test.md') {
  const f = file(text, `${slot}-${name}`);
  const { root } = await p.send('DOM.getDocument');
  const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#open-file-input' });
  await p.eval(() => { document.querySelector('#status').textContent = ''; });
  await p.send('DOM.setFileInputFiles', { nodeId, files: [f] });
  for (let i = 0; i < 60; i++) {
    await p.sleep(50);
    if (await p.eval(() => { const y = document.querySelector('#ask-panel'); if (y && !y.hidden) document.querySelector('#ask-yes').click(); return !!document.querySelector('#status').textContent; })) break;
  }
  await p.sleep(120);
}
const md = () => p.eval(() => document.querySelector('#preview').textContent);
/** Every letter on the page, as it is read. */
const words = () => p.eval(() => [...document.querySelectorAll('#body .ce, #ib .ce')].map((b) => b.textContent).join('').replace(/\s/g, ''));

/** What is wrong with the page as it stands. */
const faults = () => p.eval(() => {
  const out = [];
  const body = document.querySelector('#body');
  for (const n of body.childNodes) if (!n.classList?.contains('blk')) out.push(`loose in the body: ${n.nodeName} ${n.textContent.slice(0, 20)}`);
  if (!body.querySelector('.ce')) out.push('nothing to type into');
  for (const ce of document.querySelectorAll('#body .ce, #ib .ce')) {
    const tag = ce.outerHTML.slice(0, 160);
    if (ce.offsetParent && ce.offsetHeight < 12) out.push(`no height: ${tag}`);
    if (ce.parentElement.closest('.ce')) out.push(`box in a box: ${tag}`);
    for (const x of ce.querySelectorAll('a, b, i, strong, em, sup, sub, small, span:not([data-tok])')) {
      if (!x.closest('[data-tok]') && !x.textContent && !x.querySelector('img, br')) out.push(`empty shell: ${tag}`);
    }
    const odd = ce.querySelector('font, p, li, ul, h2, h3, h4, table, [style]:not([data-tok] *):not([data-tok]):not(.outline > div)');
    if (odd) out.push(`foreign markup: ${odd.outerHTML.slice(0, 120)}`);
  }
  for (const ul of body.querySelectorAll('.ed-list')) for (const n of ul.childNodes) {
    if (n.nodeName !== 'LI' || n.childNodes.length !== 1 || !n.firstChild.classList?.contains('ce')) out.push(`list shape: ${n.outerHTML?.slice(0, 120) ?? n.nodeValue}`);
  }
  for (const td of body.querySelectorAll('.ed-tbl td, .ed-tbl th')) {
    if (td.childNodes.length !== 1 || !td.firstChild.classList?.contains('ce')) out.push(`cell shape: ${td.outerHTML.slice(0, 120)}`);
  }
  for (const t of document.querySelectorAll('[data-tok]')) if (t.contentEditable !== 'false') out.push(`token unlocked: ${t.outerHTML.slice(0, 80)}`);
  const was = document.querySelector('#preview').textContent;
  if (/undefined|\[object|\bNaN\b/.test(was)) out.push('broken text saved');
  document.querySelector('#settings').dispatchEvent(new Event('change'));
  const now = document.querySelector('#preview').textContent;
  if (was !== now) out.push(`a change that was not kept: ${was.length} to ${now.length}`);
  return out;
});
/** Where the caret is: the box's number, or why there is none. */
const caret = () => p.eval(() => {
  const n = getSelection().focusNode;
  const ce = (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.ce');
  if (ce && document.activeElement?.isContentEditable) return [...document.querySelectorAll('#body .ce, #ib .ce')].indexOf(ce);
  if (document.querySelector('.blk.chosen, .cell-sel')) return 'blocks';
  return document.activeElement?.matches('input') ? 'field' : null;
});
const spot = (i, side = 'left') => p.eval((n, s) => {
  const ce = document.querySelectorAll('#body .ce, #ib .ce')[n];
  if (!ce?.offsetParent) return null;
  ce.scrollIntoView({ block: 'center' });
  document.querySelectorAll('#status > *').forEach((n) => n.remove());   // a notice over the sidebar takes the click
  const r = document.createRange(); r.selectNodeContents(ce);
  // The end aimed at, of a box taller than the window, clear of the toolbar.
  const ends = [...r.getClientRects()].filter((x) => x.width), aim = s === 'right' ? ends[ends.length - 1] : ends[0];
  if (aim && (aim.top < 130 || aim.bottom > innerHeight - 20)) scrollBy(0, aim.top - 300);
  const b = ce.getBoundingClientRect(), t = [...r.getClientRects()].filter((x) => x.width);
  // A wide table scrolls sideways, so the point has to be one that shows.
  const w = ce.closest('.tbl-wrap')?.getBoundingClientRect() || { left: 0, right: innerWidth };
  const inside = ([x, y]) => [Math.max(w.left + 3, Math.min(x, w.right - 3)), y];
  // An empty box runs on under the sidebar, so only its near end is there to click.
  if (!t.length) return inside([b.left + 3, b.top + b.height / 2]);
  const a = t[0], z = t[t.length - 1];
  return inside(s === 'left' ? [a.left + 1, a.top + a.height / 2] : s === 'right' ? [z.right - 1, z.top + z.height / 2]
    : [a.left + a.width / 2, a.top + Math.min(a.height / 2, 12)]);
}, i, side);
const count = () => p.eval(() => document.querySelectorAll('#body .ce, #ib .ce').length);
/** Every box, clicked: the caret has to land in the one that was clicked. */
async function clickAll() {
  const dead = [];
  for (let i = 0, n = await count(); i < n; i++) {
    const at = await spot(i);
    if (!at) continue;
    await p.click(...at);
    const got = await caret();
    if (got !== i) dead.push(`box ${i} (${await p.eval((k) => document.querySelectorAll('#body .ce, #ib .ce')[k].outerHTML.slice(0, 120), i)}) put the caret in ${got}`);
  }
  return dead;
}
async function whole(name) {
  const bad = [...await faults(), ...await clickAll(), ...p.thrown.splice(0)];
  say(!bad.length, name, bad.slice(0, 4));
}
/** The saved page opened again has to be the same page. */
async function reopened(name) {
  const was = await md();
  await openText(was);
  const now = await md();
  let at = 0; while (was[at] === now[at] && at < was.length) at++;
  say(was === now, name, [was.slice(Math.max(0, at - 60), at + 60), now.slice(Math.max(0, at - 60), at + 60)]);
}

/** The stretch where two texts part. */
function apart(a, b) { let at = 0; while (a[at] === b[at] && at < a.length) at++; return [a, b].map((t) => t.slice(Math.max(0, at - 50), at + 50)); }

/* ---------- the random writer ---------- */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
async function writer(seed) {
  await p.open('');
  await openText(PAGE);
  const start = await md();
  const r = rng(seed), any = (a) => a[Math.floor(r() * a.length)];
  const moves = [];
  const stop = async (why) => { if (process.env.SHOT) { await p.shot(`${process.env.SHOT}/writer-${seed}.png`); writeFileSync(`${process.env.SHOT}/writer-${seed}.json`, JSON.stringify(await p.eval(() => [trail.slice(-8), document.querySelector('#body').innerHTML]), null, 1)); } say(false, `writer ${seed}, move ${moves.length}`, { why, moves: moves.slice(-6) }); return false; };
  for (let k = 0; k < STEPS; k++) {
    if (r() < 0.45 || await caret() == null) {
      const i = Math.floor(r() * await count()), side = any(['left', 'right', 'middle']);
      const at = await spot(i, side);
      if (at) { await p.click(...at); moves.push(`click ${i} ${side}`); if (await caret() !== i) return stop([`the click landed in ${await caret()}`, at, await p.eval((x, y) => { const e = document.elementFromPoint(x, y); return `${e?.outerHTML.slice(0, 120)} in ${e?.parentElement?.className}`; }, ...at)]); }
    }
    const stood = await caret(), was = await md(), text = await words(), flat = await p.eval(() => getSelection().isCollapsed && !document.querySelector('.blk.chosen, .cell-sel'));
    const act = any(['Enter', 'Enter', 'Enter', 'Backspace', 'Backspace', 'Delete', 'type', 'type', 'Tab', 'ShiftTab', 'ShiftEnter', 'arrow',
      'shiftarrow', 'all', 'bold', 'italic', 'copypaste', 'cutpaste', 'dash', 'list', 'numbered', 'undo', 'drag']);
    moves.push(act);
    const before = moves.length;
    if (act === 'Enter') await p.key('Enter');
    else if (act === 'ShiftEnter') await p.key('Enter', { shift: true });
    else if (act === 'Backspace' || act === 'Delete') await p.key(act);
    else if (act === 'type') await p.type(any(['x', 'word ', 'q z']));
    else if (act === 'Tab') await p.key('Tab');
    else if (act === 'ShiftTab') await p.key('Tab', { shift: true });
    else if (act === 'arrow') { const d = any(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']); moves[before - 1] = d; await p.key(d); }
    else if (act === 'shiftarrow') { const d = any(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']); moves[before - 1] = `shift ${d}`; for (let n = 0; n < 3; n++) await p.key(d, { shift: true }); }
    else if (act === 'all') { await p.key('a', { meta: true }); if (r() < 0.5) { moves.push('all'); await p.key('a', { meta: true }); } }
    else if (act === 'bold') await p.key('b', { meta: true });
    else if (act === 'italic') await p.key('i', { meta: true });
    else if (act === 'copypaste') { await p.key('c', { meta: true }); await p.key('ArrowRight'); await p.key('v', { meta: true }); }
    else if (act === 'cutpaste') { await p.key('x', { meta: true }); await p.key('v', { meta: true }); }
    else if (act === 'dash') { await p.type('- '); }
    else if (act === 'list') await p.key('8', { meta: true, shift: true });
    else if (act === 'numbered') await p.key('7', { meta: true, shift: true });
    else if (act === 'undo') { await p.key('z', { meta: true }); }
    else if (act === 'drag') {
      const n = await count(), a = Math.floor(r() * n), b = Math.min(n - 1, a + Math.floor(r() * 3));
      await spot(a);
      const at = await p.eval((i, j) => [i, j].map((k2) => { const b2 = document.querySelectorAll('#body .ce, #ib .ce')[k2]?.getBoundingClientRect(); return b2 && b2.width ? [b2.left + b2.width / 3, b2.top + 8] : null; }), a, b);
      if (at[0] && at[1]) await p.drag(...at[0], ...at[1]);
    }
    if (process.env.SHOT) await p.eval((m) => { (window.trail ||= []).push([m, document.activeElement.className || document.activeElement.tagName, document.querySelectorAll('.blk.chosen, .cell-sel').length, document.querySelector('.ed-canvas').innerHTML.length, (getSelection().focusNode?.parentElement?.outerHTML || '').slice(0, 90)]); }, act);
    const now = await md();
    const bad = [...await faults(), ...p.thrown.splice(0)];
    if (bad.length) return stop(bad.slice(0, 3));
    if (stood != null && await caret() == null && !['Tab', 'ShiftTab', 'undo', 'drag'].includes(act)) return stop(['the caret is nowhere', stood, await p.eval(() => { const s = getSelection(), n = s.focusNode; return [n?.outerHTML?.slice(0, 150) ?? n?.nodeValue, s.focusOffset, document.activeElement?.outerHTML.slice(0, 80)]; })]);
    const read = await words();
    if (flat && ['Enter', 'ShiftEnter', 'bold', 'italic', 'list', 'numbered', 'arrow'].includes(act) && read !== text) return stop(`text changed, ${text.length} to ${read.length}`);
    if (flat && act === 'Backspace' && text.length - read.length > 1) return stop(`one Backspace took ${text.length - read.length} letters`);
    if (flat && act === 'Delete' && text.length - read.length > 1) return stop(`one Delete took ${text.length - read.length} letters`);
    if (now !== was && !['type', 'undo', 'dash', 'Backspace', 'Delete', 'copypaste', 'cutpaste'].includes(act) && r() < 0.5) {
      await p.key('z', { meta: true });
      if (await md() !== was) return stop(['undo did not give the page back', ...apart(was, await md())]);
      await p.key('z', { meta: true, shift: true });
      if (await md() !== now) return stop(['redo did not give the change back', ...apart(now, await md())]);
      moves.push('undo, redo');
    }
  }
  const dead = await clickAll();
  if (dead.length) return stop(dead.slice(0, 2));
  for (let i = 0; i < 300 && !await p.eval(() => document.querySelector('#redo').disabled); i++) await p.key('z', { meta: true, shift: true });
  const last = await md();
  for (let i = 0; i < 300 && !await p.eval(() => document.querySelector('#undo').disabled); i++) await p.key('z', { meta: true });
  if (await md() !== start && STEPS < 150) return stop(['undone all the way, the page is not the one opened', ...apart(start, await md())]);
  for (let i = 0; i < 300 && !await p.eval(() => document.querySelector('#redo').disabled); i++) await p.key('z', { meta: true, shift: true });
  if (await md() !== last) return stop(['redone all the way, the page is not the one left', ...apart(last, await md())]);
  await openText(last);
  const again = await md();
  if (again !== last) { let at = 0; while (again[at] === last[at]) at++; return stop(['saved and opened again it differs', last.slice(Math.max(0, at - 50), at + 50), again.slice(Math.max(0, at - 50), at + 50)]); }
  say(true, `writer ${seed}, ${moves.length} moves`);
  return true;
}

try { await work({ p, openText, md, whole, reopened, writer, caret, faults }); } finally { await p.close(); }
}

/* ---------- set cases ---------- */
async function set({ p, openText, md, whole, reopened, faults, caret }) {
  const say2 = (ok, name, got) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  got ${JSON.stringify(got)}`}`); };
  const body = async () => (await md()).split('\n---\n')[1].trim();
  const page = async (text) => { await openText(`---\ntitle: "T"\ntype: overview\n---\n\n${text}\n`); };
  /** A real click on the nth thing a selector finds, or on what holds the given words. */
  const at = (sel, n = 0, side = 'left') => p.eval((q, i, s) => {
    const all = [...document.querySelectorAll(q)].filter((x) => x.offsetParent);
    const e = typeof i === 'string' ? all.find((x) => x.textContent.includes(i)) : all[i];
    if (!e) throw new Error(`nothing to click: ${q} ${i}`);
    if (!e.closest('.drop-menu, .link-pop, .findbar, .ed-tools')) e.scrollIntoView({ block: 'center' });
    const r = document.createRange(); r.selectNodeContents(e);
    const t = [...r.getClientRects()].filter((x) => x.width), b = e.getBoundingClientRect();
    if (s !== 'mid' && e.closest('.ed-canvas') && t.length) return s === 'left' ? [t[0].left + 1, t[0].top + t[0].height / 2] : [t.at(-1).right - 1, t.at(-1).top + t.at(-1).height / 2];
    return s === 'mid' || e.matches('button, input, span') ? [b.left + b.width / 2, b.top + b.height / 2] : [b.left + 3, b.top + b.height / 2];
  }, sel, n, side);
  const hit = async (...a) => p.click(...await at(...a));
  const sound = async (name, want) => {
    const got = await body(), bad = [...await faults(), ...p.thrown.splice(0)];
    say2(got === want && !bad.length, name, bad.length ? bad : got);
  };
  const steps = async (name, start, moves, want) => {
    try { await page(start); await moves(); await sound(name, want); }
    catch (e) { say2(false, name, String(e.message).slice(0, 200)); }
  };
  const undone = async (name, want) => { await p.key('z', { meta: true }); await sound(`${name}, undone in one step`, want); };

  await p.open('');
  await openText(PAGE);
  await whole('every box on the page opens to a click');
  await reopened('the page saves and opens the same');

  // The report of 22 December 2026: Enter in front of a list item that is a link.
  await steps('Enter in front of a linked item leaves a bullet that can be written in', '- [[nichirin]]\n- [[shivon]]', async () => {
    await hit('.ed-list .ce', 0); await p.key('Home'); await p.key('ArrowLeft'); await p.key('Enter');
    await hit('.ed-list li', 0); await p.type('new');
  }, '- new\n- [[nichirin]]\n- [[shivon]]');
  await steps('and the same in the middle of the list', '- [[nichirin]]\n- [[shivon]]', async () => {
    await hit('.ed-list .ce', 1); await p.key('Enter'); await hit('.ed-list li', 1); await p.type('new');
  }, '- [[nichirin]]\n- new\n- [[shivon]]');
  await steps('Enter splits a paragraph', 'one two', async () => { await hit('.blk-para .ce', 0); for (let i = 0; i < 4; i++) await p.key('ArrowRight'); await p.key('Enter'); }, 'one\n\ntwo');
  await steps('Enter in front of a paragraph opens one above', '[[nichirin]] here', async () => { await hit('.blk-para .ce', 0); await p.key('Enter'); await hit('.blk-para .ce', 0); await p.type('up'); }, 'up\n\n[[nichirin]] here');
  await steps('Enter after a heading starts a paragraph', '## Head', async () => { await hit('.blk-section .ce', 0, 'right'); await p.key('ArrowRight'); await p.key('Enter'); await p.type('text'); }, '## Head\n\ntext');
  await steps('a bold word split and joined is one word again', '**home** run', async () => { await hit('.blk-para .ce', 0); await p.key('ArrowRight'); await p.key('ArrowRight'); await p.key('Enter'); await p.key('Backspace'); }, '**home** run');

  // The Text menu.
  await steps('Text > Heading turns the paragraph into one', 'one [[nichirin]]\n\ntwo', async () => { await hit('.blk-para .ce', 0); await hit('#style'); await hit('[data-add="section"]'); await p.type('x'); }, '## xone [[nichirin]]\n\ntwo');
  await steps('Text > Sub-heading on a list item takes it out of the list', '- one\n- two\n- three', async () => { await hit('.ed-list .ce', 1); await hit('#style'); await hit('[data-add="subsection"]'); }, '- one\n\n### two\n\n- three');
  await undone('that', '- one\n- two\n- three');
  await steps('Text > Paragraph turns a heading back', '## one', async () => { await hit('.blk-section .ce', 0); await hit('#style'); await hit('[data-add="para"]'); }, 'one');

  // Links.
  await steps('a link put on a selected word', 'see Nichirin now', async () => {
    await p.click(...(await at('.blk-para .ce', 0)).map((v, i) => v + (i ? 0 : 40)), { count: 2 });
    await hit('[data-cmd="link"]'); await p.type('nichirin'); await p.key('Enter');
  }, 'see [[nichirin]] now');
  await steps('a link put in a list item', '- see', async () => { await hit('.ed-list .ce', 0, 'right'); await p.key('ArrowRight'); await p.type(' '); await p.key('k', { meta: true }); await p.type('shivon'); await hit('#lp-text'); await p.type('x'); await p.key('Enter'); }, '- see [[shivon|x]]');
  await steps('a link put in a table cell', '| A | B |\n| --- | --- |\n| c | d |', async () => { await p.click(...await at('.ed-tbl .ce', 2), { count: 2 }); await p.key('k', { meta: true }); await p.type('shivon'); await p.key('Enter'); }, '<table>\n<tr><th>A</th><th>B</th></tr>\n<tr><td>[[shivon|c]]</td><td>d</td></tr>\n</table>');
  const WU = '[Wu](https://en.wikipedia.org/wiki/Wu_River_(Yangtze_tributary))';
  await steps('a link to an address with brackets opens whole', `the ${WU} river`, async () => { const t = await p.eval(() => document.querySelector('#body .ce').textContent); if (t !== 'the Wu river') throw new Error(t); await hit('.blk-para .ce', 0, 'right'); await p.type('s'); }, `the ${WU} rivers`);
  await steps('and one put on with the link box', 'Wu river', async () => { await p.click(...await at('.blk-para .ce', 0), { count: 2 }); await p.key('k', { meta: true }); await p.eval(() => document.execCommand('insertText', false, 'https://en.wikipedia.org/wiki/Wu_River_(Yangtze_tributary)')); await p.key('Enter'); }, `${WU} river`);
  await steps('and one missing its last bracket is given it', `the ${WU.slice(0, -1)} river`, async () => { await hit('.blk-para .ce', 0, 'right'); await p.type('s'); }, `the ${WU} rivers`);
  await steps('a link taken off', 'see [[nichirin|the realm]]', async () => { await hit('.blk-para a', 0, 'mid'); await hit('[data-cmd="link"]'); await hit('#lp-remove'); }, 'see the realm');

  // Tables.
  const T = '| A | B |\n| --- | --- |\n| c | d |';
  const menu = async (n, label) => { await p.click(...await at('.ed-tbl .ce', n), { button: 'right' }); await hit('.point-menu button', label); };
  await steps('a row above', T, async () => { await menu(2, 'Insert Row Above'); await p.type('n'); }, '| A | B |\n| --- | --- |\n| n |  |\n| c | d |');
  await steps('a column to the right', T, async () => { await menu(1, 'Insert Column Right'); await p.type('n'); }, '| A | B | n |\n| --- | --- | --- |\n| c | d |  |');
  await steps('a row deleted', T, async () => { await menu(2, 'Delete Row'); }, '| A | B |\n| --- | --- |');
  await steps('a column deleted', T, async () => { await menu(0, 'Delete Column'); }, '| B |\n| --- |\n| d |');
  await steps('cells merged and parted', T, async () => { await p.drag(...await at('.ed-tbl .ce', 2), ...await at('.ed-tbl .ce', 3)); await menu(2, 'Merge Cells'); await menu(2, 'Unmerge Cells'); }, '| A | B |\n| --- | --- |\n| c<br>d |  |');
  await steps('a table put in from the menu, and written in', 'one', async () => {
    await hit('.blk-para .ce', 0); await hit('#ins');
    await hit('[data-ins="table"] > button');
    await hit('#tbl-pick .tbl-cell', 9); await p.key('a', { meta: true }); await p.type('Head'); await p.key('Tab'); await p.key('Tab'); await p.type('v');
  }, 'one\n\n| Head | Column |\n| --- | --- |\n| v |  |');

  // Blocks.
  // The toolbar's menu for what the caret is in, which is all a phone has.
  const here = async (label) => { await hit('#style'); await hit('#style-menu button', label); };
  const named = async (want) => { await p.sleep(120); const got = await p.eval(() => document.querySelector('#style-name').textContent); if (got !== want) throw new Error(`the menu says ${got}, not ${want}`); };
  await steps('a block moved with ⌥↑', 'one\n\ntwo', async () => { await hit('.blk-para .ce', 1); await p.key('ArrowUp', { alt: true }); await p.type('x'); }, 'xtwo\n\none');
  await steps('a block moved twice from the menu, which stays open', 'one\n\ntwo\n\nthree', async () => { await hit('.blk-para .ce', 2); await here('Move Up'); await hit('#style-menu button', 'Move Up'); await p.type('x'); }, 'xthree\n\none\n\ntwo');
  await steps('a block removed', 'one\n\ntwo', async () => { await hit('.blk-para .ce', 0); await here('Remove'); }, 'two');
  await steps('the only block removed leaves one to write in', 'one', async () => { await hit('.blk-para .ce', 0); await here('Remove'); await p.type('new'); }, 'new');
  await steps('bold from the menu', 'one two', async () => { await p.click(...await at('.blk-para .ce', 0), { count: 2 }); await hit('#marks'); await hit('#marks-menu [data-cmd="bold"]'); }, '**one** two');
  const tall = () => p.eval(() => document.querySelector('#body .ce').getBoundingClientRect().height);
  for (const [key, tag] of [['.', 'sup'], [',', 'sub']]) {
    await steps(`${tag} from the keys, with the line no taller`, 'one two', async () => {
      await p.click(...await at('.blk-para .ce', 0), { count: 2 });
      const was = await tall(); await p.key(key, { meta: true }); const now = await tall();
      if (now !== was) throw new Error(`the line went from ${was} to ${now}`);
    }, `<${tag}>one</${tag}> two`);
    await steps(`${tag} taken off by the same keys`, `<${tag}>one</${tag}> two`, async () => { await p.click(...await at('.blk-para .ce', 0), { count: 2 }); await p.key(key, { meta: true }); }, 'one two');
  }
  const paste = (text, html) => p.eval(([t, h]) => {
    const dt = new DataTransfer(); dt.setData('text/plain', t); if (h) dt.setData('text/html', h);
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [text, html]);
  const raised = async (n) => { const got = await p.eval(() => [...document.querySelectorAll('#body sup, #body sub')].map((x) => x.textContent).join()); if (got !== n) throw new Error(`raised or lowered: ${got}`); };
  const W = 'x 10<sup>23</sup> kg, H<sub>2</sub>O, a < b';
  await steps('written-out sup and sub tags pasted as text', 'one', async () => { await hit('.blk-para .ce', 0, 'right'); await paste(W); await raised('23,2'); await p.type('z'); }, `one${W}z`);
  await steps('and as HTML', 'one', async () => { await hit('.blk-para .ce', 0, 'right'); await paste(W, '<p>x 10&lt;sup&gt;23&lt;/sup&gt; kg, H&lt;sub&gt;2&lt;/sub&gt;O, a &lt; b</p>'); await raised('23,2'); }, `one${W}`);
  await steps('and over two paragraphs', 'one', async () => { await hit('.blk-para .ce', 0, 'right'); await paste(`${W}\n\n${W}`); await raised('23,2,23,2'); }, `one${W}\n\n${W}`);
  await steps('and in a list item', '- one', async () => { await hit('.ed-list .ce', 0, 'right'); await paste(W); await raised('23,2'); }, `- one${W}`);
  await steps('and in a table cell', '| A | B |\n| --- | --- |\n| c | d |', async () => { await hit('.ed-tbl .ce', 2, 'right'); await paste('m/s<sup>2</sup>'); await raised('2'); }, '| A | B |\n| --- | --- |\n| cm/s<sup>2</sup> | d |');
  await steps('sup turned to sub', '<sup>one</sup> two', async () => { await p.click(...await at('.blk-para .ce', 0), { count: 2 }); await p.key(',', { meta: true }); }, '<sub>one</sub> two');
  await steps('a list numbered, then a paragraph again', '- one\n- two', async () => { await hit('.ed-list .ce', 0); await named('List'); await here('Numbered'); }, '1. one\n2. two');
  await steps('a table row from the toolbar', T, async () => { await hit('.ed-tbl .ce', 2); await named('Table'); await here('Insert Row Below'); await p.type('n'); }, '| A | B |\n| --- | --- |\n| c | d |\n| n |  |');
  await steps('two cells merged without a drag', T, async () => { await hit('.ed-tbl .ce', 2); await here('Merge Right'); }, '<table>\n<tr><th>A</th><th>B</th></tr>\n<tr><td colspan="2">c<br>d</td></tr>\n</table>');
  await steps('a table moved', `one\n\n${T}`, async () => { await hit('.ed-tbl .ce', 2); await here('Move Table Up'); }, `${T}\n\none`);
  await steps('two paragraphs chosen by a drag, and deleted', 'one\n\ntwo\n\nthree', async () => { await p.drag(...await at('.blk-para .ce', 0), ...await at('.blk-para .ce', 1)); await p.key('Backspace'); }, 'three');
  await steps('every block deleted leaves one to write in', 'one\n\n## two', async () => { await hit('.blk-para .ce', 0); await p.key('a', { meta: true }); await p.key('a', { meta: true }); await p.key('Backspace'); await p.type('new'); }, 'new');
  const G = '<div class="imgrid">\n<figure class="r-16x9" style="flex:1.500"><img src="/assets/none-a.png" alt="A"><figcaption>A</figcaption></figure>\n<figure style="flex:0.700"><img src="/assets/none-b.png" alt="B"><figcaption>B</figcaption></figure>\n</div>';
  await steps('a row of pictures keeps its shapes and widths before they load', G, async () => {}, G);
  await steps('a caption written', '<figure><img src="/assets/none.png" alt=""><figcaption></figcaption></figure>', async () => { await hit('figure .cap', 0); await p.type('Cap'); }, '<figure><img src="/assets/none.png" alt="Cap"><figcaption>Cap</figcaption></figure>');

  const one = '<figure><img src="/favicon.png" alt="Cap"><figcaption>Cap</figcaption></figure>';
  await steps('a picture picked by a click, and moved', `one\n\n${one}`, async () => { await p.sleep(200); await hit('.blk-image img', 0, 'mid'); await named('Picture'); await here('Move Up'); }, `${one}\n\none`);
  await steps('a picture picked, and deleted by the key', `one\n\n${one}`, async () => { await p.sleep(200); await hit('.blk-image img', 0, 'mid'); await p.sleep(30); await p.key('Backspace'); }, 'one');
  await steps('a picture dragged above the text', `one\n\n${one}`, async () => { await p.sleep(200); const [a, b] = await p.eval(() => { const i = document.querySelector('.blk-image img'), t = document.querySelector('.blk-para'); t.scrollIntoView({ block: 'center' }); const x = i.getBoundingClientRect(), y = t.getBoundingClientRect(); return [[x.left + 40, x.top + 20], [x.left + 60, y.top + 2]]; }); await p.drag(...a, ...b); }, `${one}\n\none`);

  // The sidebar.
  const S = `---\ntitle: "S"\ntype: overview\ninfobox:\n  - { label: "A", value: "1" }\n  - { label: "B", value: "2" }\n---\n\ntext\n`;
  const side = async (name, moves, want) => {
    try {
      await openText(S); await moves(); await p.sleep(60);
      const got = await p.eval(() => [...document.querySelectorAll('#ib tr[data-kind]')].map((r) => [...r.querySelectorAll('.ce')].map((c) => c.innerText.trim()).join('=') + (r.querySelector('th.sub') ? '*' : '')).join(' '));
      say2(got === want && !p.thrown.length, name, `${got} ${p.thrown.join(' ')}`);
    } catch (e) { say2(false, name, String(e.message).slice(0, 200)); }
  };
  await side('a sidebar row moved down', async () => { await hit('#ib tr[data-kind] td .ce', 0); await named('Field'); await here('Move Down'); }, 'B=2 A=1');
  await side('a sidebar row never above the heading', async () => { await hit('#ib tr[data-kind] td .ce', 0); await p.key('ArrowUp', { alt: true }); }, 'A=1 B=2');
  await side('a sidebar field added from the menu, and named', async () => { await hit('#ib tr[data-kind] td .ce', 0); await here('Add Field'); await p.type('N'); }, 'A=1 N= B=2');
  await side('a sidebar field added with the keys', async () => { await hit('#ib tr[data-kind] td .ce', 1); await p.key('Enter', { meta: true }); await p.type('N'); }, 'A=1 B=2 N=');
  await side('a sidebar heading from Insert', async () => { await hit('#ib tr[data-kind] td .ce', 0); await hit('#ins'); await hit('#ins-rows button', 'Heading'); await p.type('H'); }, 'A=1 H B=2');
  await side('a sub-field', async () => { await hit('#ib tr[data-kind] td .ce', 1); await here('Sub-field'); }, 'A=1 B=2*');
  await side('a sidebar row removed', async () => { await hit('#ib tr[data-kind] td .ce', 0); await here('Remove'); }, 'B=2');
  await side('a sidebar row removed by right-click', async () => { await p.click(...await at('#ib tr[data-kind] td .ce', 1), { button: 'right' }); await hit('.point-menu button', 'Remove'); }, 'A=1');
  await openText(PAGE);

  const B = '**bold *both* bold** and *it **both** it* and ***all***\n\n***a** b* and ***a* b**, 2 * 3 * 4';
  await steps('bold inside italics and italics inside bold', B, async () => {}, B);
  say2(await p.eval(() => [...document.querySelectorAll('#body .ce')].map((c) => c.textContent).join('|')) === 'bold both bold and it both it and all|a b and a b, 2 * 3 * 4', 'and no asterisks of theirs show', await p.eval(() => document.querySelector('#body').innerHTML.match(/<div class="ce"[^>]*>.*?<\/div>/g)));
  await steps('prose that begins like a list stays prose', '1934\\. The year.\n\n\\- and a dash', async () => {}, '1934\\. The year.\n\n\\- and a dash');

  // Find and replace.
  await steps('Replace All, in a list and a heading', '## old one\n\n- [[nichirin|old]]\n- old', async () => {
    await p.key('f', { meta: true }); await p.eval(() => { document.querySelector('#fb-expand').click(); document.querySelector('#fb-find').focus(); });
    await p.type('old'); await p.eval(() => document.querySelector('#fb-repl').focus()); await p.type('new'); await p.sleep(150); await hit('#fb-all'); await p.key('Escape');
  }, '## new one\n\n- [[nichirin|new]]\n- new');

  // A navbox and a portal, which are edited on the same page.
  for (const key of ['navbox:nichirin', 'nichirin']) {
    await p.open(key);
    const was = await md();
    await whole(`every box in ${key} opens to a click`);
    say2(await md() === was, `${key} is as it was after them all`, (await md()).length - was.length);
  }
  await p.open('navbox:nichirin');
  await p.click(...await at('.ed-list .ce', 'Metropolitan Nichirin')); await p.key('Enter');
  const dead = await p.eval(() => [...document.querySelectorAll('.ed-list .ce')].findIndex((c) => !c.textContent));
  await hit('.ed-list .ce', dead); await p.type('test-page');
  say2(/- "test-page"\n\s+- "metropolitan-nichirin"/.test(await md()), 'a bullet put in front of Metropolitan Nichirin in the navbox', (await md()).match(/.*\n.*metropolitan-nichirin.*/)?.[0]);
}

/* ---------- the run: a window for the set cases, and the writers shared among four ---------- */
const seeds = Array.from({ length: RUNS }, (_, i) => SEED + i);
await Promise.all([
  window(0, set),
  ...[1, 2, 3, 4].map((n) => window(n, async (w) => { while (seeds.length) await w.writer(seeds.shift()); })),
]);
rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} FAILED` : 'all hold');
process.exit(failed ? 1 : 0);
