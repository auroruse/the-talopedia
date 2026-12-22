// A real Chrome driven with real keys and clicks, for the editor's input tests. Events
// made in the page are not trusted, so the browser never moves the caret or edits for
// them, and a box the mouse cannot get into passes any test that focuses it by script.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEYS = {
  Enter: [13, '\r'], Backspace: [8], Delete: [46], Tab: [9], Escape: [27],
  ArrowLeft: [37], ArrowUp: [38], ArrowRight: [39], ArrowDown: [40], Home: [36], End: [35],
};
// On a Mac these come from the system's key bindings, which a driven Chrome has not got.
const COMMANDS = {
  ArrowLeft: 'moveLeft', ArrowRight: 'moveRight', ArrowUp: 'moveUp', ArrowDown: 'moveDown',
  Backspace: 'deleteBackward', Delete: 'deleteForward',
};

/** Serves dist/, opens Chrome, and gives back what a test drives it with. */
export async function drive({ port = 8797, debug = 9397, width = 1300, height = 900 } = {}) {
  const dist = process.env.DIST || new URL('../dist', import.meta.url).pathname;
  const server = spawn('python3', ['-m', 'http.server', String(port), '-d', dist], { stdio: 'ignore' });
  const profile = mkdtempSync(join(tmpdir(), 'editor-drive-'));
  const chrome = spawn(CHROME, ['--headless', '--disable-gpu', `--remote-debugging-port=${debug}`,
    `--window-size=${width},${height}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let targets;
  for (let i = 0; i < 100 && !targets; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json(); } catch { await sleep(100); }
  }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const waiting = new Map(), thrown = [];
  ws.addEventListener('message', (m) => {
    const msg = JSON.parse(m.data);
    if (waiting.has(msg.id)) { waiting.get(msg.id)(msg.result ?? msg); waiting.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') {
      const x = msg.params.exceptionDetails;
      thrown.push(`${x.exception?.description?.split('\n').slice(0, 3).join(' ') ?? x.text}`);
    }
    if (msg.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
  });
  const send = (method, params = {}) => new Promise((res) => {
    const n = ++id; waiting.set(n, res); ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  // Off Chrome's own clipboard permission prompts.
  await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });

  const page = {
    send, sleep, thrown,
    async eval(fn, ...args) {
      const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    /** Opens a page of the editor and waits for it to have been read in. */
    async open(key) {
      await send('Page.navigate', { url: `http://127.0.0.1:${port}/edit/${key ? `?a=${key}` : ''}` });
      await sleep(400);
      for (let i = 0; i < 100; i++) {
        if (await page.eval((k) => document.readyState === 'complete' && !!document.querySelector('#open-file-input')?.onchange && (!k || /Opened|New/.test(document.querySelector('#status')?.textContent || '')), key || '').catch(() => false)) break;
        await sleep(100);
      }
      await sleep(250);
    },
    async click(x, y, { shift = false, count = 1, button = 'left' } = {}) {
      const at = { x, y, button, modifiers: shift ? 8 : 0 };
      await send('Input.dispatchMouseEvent', { ...at, type: 'mouseMoved', button: 'none' });
      for (let n = 1; n <= count; n++) {
        await send('Input.dispatchMouseEvent', { ...at, type: 'mousePressed', buttons: button === 'right' ? 2 : 1, clickCount: n });
        await send('Input.dispatchMouseEvent', { ...at, type: 'mouseReleased', clickCount: n });
      }
    },
    async drag(x0, y0, x1, y1) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0 });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= 6; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + (x1 - x0) * i / 6, y: y0 + (y1 - y0) * i / 6, button: 'left', buttons: 1 });
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', clickCount: 1 });
    },
    async key(name, { shift = false, meta = false, alt = false } = {}) {
      const modifiers = (alt ? 1 : 0) + (meta ? 4 : 0) + (shift ? 8 : 0);
      const [code, text] = KEYS[name] || [name.toUpperCase().charCodeAt(0)];
      const cmd = !meta && COMMANDS[name] && COMMANDS[name] + (shift && name.startsWith('Arrow') ? 'AndModifySelection' : '');
      const all = meta && { a: 'selectAll', c: 'copy', x: 'cut', v: 'paste' }[name];
      const at = { key: name, code: KEYS[name] ? name : /\d/.test(name) ? `Digit${name}` : `Key${name.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers };
      await send('Input.dispatchKeyEvent', { ...at, type: text && !meta ? 'keyDown' : 'rawKeyDown', ...(text && !meta && { text }), ...((cmd || all) && { commands: [cmd || all] }) });
      await send('Input.dispatchKeyEvent', { ...at, type: 'keyUp' });
    },
    async type(text) {
      for (const ch of text) {
        const code = ch === ' ' ? 32 : ch.toUpperCase().charCodeAt(0);
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, windowsVirtualKeyCode: code });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, windowsVirtualKeyCode: code });
      }
    },
    async shot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      (await import('node:fs')).writeFileSync(file, Buffer.from(data, 'base64'));
    },
    async close() {
      ws.close(); chrome.kill(); server.kill();
      await sleep(300);
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
    },
  };
  return page;
}
