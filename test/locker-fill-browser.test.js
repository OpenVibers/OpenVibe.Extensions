'use strict';
/**
 * Locker fill in a real browser: the injected `fill` runs in headless Chrome's isolated world of the top
 * frame, the way `platform.scripting.fillLogin` runs it, on login forms a page can hide from the person
 * (off screen, under another element, clipped, nearly transparent, a few pixels wide, in a frame).
 * It must type into a form the person can see and into nothing else. Skips without Chrome.
 */
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { check, done } = require('./helpers/harness');
const { fill } = require('../browser/lib/locker-fill');

const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const FORM = (style = '', extra = '') => `<form id="f" style="${style}" onsubmit="return false">${extra}
  <input id="user" name="username" autocomplete="username" style="width:200px;height:32px">
  <input id="pass" type="password" name="password" style="width:200px;height:32px"></form>`;
const PAGES = {
    plain: FORM(),
    offscreen: FORM('position:absolute;left:-10000px;top:0'),
    // The visible form has an email box; a trap with autocomplete=username sits off screen in the same form.
    decoy: `<form id="f" onsubmit="return false"><input id="trap" autocomplete="username" style="position:absolute;left:-10000px">
  <input id="email" type="email" style="width:200px;height:32px"><input id="pass" type="password" style="width:200px;height:32px"></form>`,
    covered: FORM() + '<div style="position:fixed;inset:0;background:#fff;z-index:10"></div>',
    clipped: `<div style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">${FORM()}</div>`,
    clippath: FORM('clip-path:inset(50%)'),
    faint: FORM('opacity:0.05'),
    tiny: `<form id="f" onsubmit="return false"><input id="user" autocomplete="username" style="width:2px;height:2px;padding:0;border:0">
  <input id="pass" type="password" style="width:2px;height:2px;padding:0;border:0"></form>`,
    below: '<div style="height:3000px"></div>' + FORM(),
    // A floating label over the box is ordinary design, not a cover.
    labelled: `<form id="f" onsubmit="return false"><div style="position:relative"><label for="user" style="position:absolute;left:4px;top:4px;width:190px;background:#fff">Email</label>
  <input id="user" autocomplete="username" style="width:200px;height:32px"></div><input id="pass" type="password" style="width:200px;height:32px"></form>`,
    // Typing the username makes the page move the password box off screen before the password is typed.
    moves: FORM() + `<script>document.getElementById('user').addEventListener('input', () => { document.getElementById('pass').style.cssText = 'position:absolute;left:-10000px'; });</script>`,
    frame: '<p>Sign in below</p><iframe id="fr" src="FRAME" style="width:400px;height:200px"></iframe>',
    form: FORM(),
};

function cdp(url) {
    const ws = new WebSocket(url); let id = 0; const waiting = new Map();
    ws.addEventListener('message', (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result); }
    });
    const ready = new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
    return { ready, send(method, params = {}) { return new Promise((resolve, reject) => { const n = ++id; waiting.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })); }); }, close() { ws.close(); } };
}

async function evaluate(page, expression, contextId) {
    const r = await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, ...(contextId ? { contextId } : {}) });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
    return r.result.value;
}

(async () => {
    if (!CHROME) { console.log('Locker fill in Chrome: skipped (no Chrome or Chromium installed, set CHROME)'); return; }
    // Two ports are two origins of one site, so Chrome keeps the frame in the page's process and frame tree.
    const serve = (req, res) => {
        const name = req.url.slice(1);
        const body = (PAGES[name] || '').replace('FRAME', `http://127.0.0.1:${other.address().port}/form`);
        res.writeHead(PAGES[name] ? 200 : 404, { 'content-type': 'text/html' });
        res.end(`<!doctype html><html><body style="margin:8px">${body}</body></html>`);
    };
    const server = http.createServer(serve), other = http.createServer(serve);
    await Promise.all([server, other].map((s) => new Promise((ok) => s.listen(0, '127.0.0.1', ok))));
    const site = `http://127.0.0.1:${server.address().port}`;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-fill-'));
    const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-sandbox',
        '--window-size=1280,800', `--user-data-dir=${dir}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
    let page = null;
    try {
        let port = null;
        for (let i = 0; i < 100 && !port; i++) { await pause(100); try { port = fs.readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not yet */ } }
        if (!port) throw new Error('Chrome did not start');
        const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
        page = cdp(target.webSocketDebuggerUrl); await page.ready;
        await page.send('Page.enable'); await page.send('Runtime.enable');

        /** Open a page, run fill in the top frame's isolated world, and read every box of every frame. */
        async function run(name, { before = '' } = {}) {
            await page.send('Page.navigate', { url: `${site}/${name}` });
            for (let i = 0; i < 100; i++) {
                await pause(30);
                const ready = await evaluate(page, `document.readyState === 'complete' && location.pathname === '/${name}' && [...document.querySelectorAll('iframe')].every((f) => { try { return f.contentDocument === null || f.contentDocument.readyState === 'complete'; } catch { return true; } })`).catch(() => false);
                if (ready) break;
            }
            await pause(name === 'frame' ? 300 : 0);
            if (before) await evaluate(page, before);
            const { frameTree } = await page.send('Page.getFrameTree');
            const world = async (frameId) => (await page.send('Page.createIsolatedWorld', { frameId, worldName: 'ov-locker-test', grantUniveralAccess: false })).executionContextId;
            const login = { site, username: 'alice', password: 'fixture password' };
            const result = await evaluate(page, `(${fill.toString()})(${JSON.stringify(login)}, false, true)`, await world(frameTree.frame.id));
            const values = {};
            for (const f of [frameTree, ...(frameTree.childFrames || [])]) {
                const read = await evaluate(page, `Object.fromEntries([...document.querySelectorAll('input')].map((i) => [i.id, i.value]))`, await world(f.frame.id));
                Object.assign(values, f === frameTree ? read : Object.fromEntries(Object.entries(read).map(([k, v]) => ['frame:' + k, v])));
            }
            return { result, values };
        }

        await check('a visible login form on screen is filled', async () => {
            assert.deepStrictEqual(await run('plain'), { result: { ok: true }, values: { user: 'alice', pass: 'fixture password' } });
        });
        await check('a floating label over the username box does not stop the fill', async () => {
            assert.deepStrictEqual(await run('labelled'), { result: { ok: true }, values: { user: 'alice', pass: 'fixture password' } });
        });
        for (const [name, why] of [['offscreen', 'placed off screen'], ['covered', 'under another element'], ['clipped', 'clipped to one pixel'],
            ['clippath', 'cut away by clip-path'], ['faint', 'nearly transparent'], ['tiny', 'a few pixels wide'], ['below', 'below the visible part of the page']]) {
            await check(`a login form ${why} gets nothing`, async () => {
                assert.deepStrictEqual(await run(name), { result: { ok: false }, values: { user: '', pass: '' } });
            });
        }
        await check('the same form scrolled into view is filled', async () => {
            const out = await run('below', { before: `document.getElementById('pass').scrollIntoView({ block: 'center' }); true` });
            assert.deepStrictEqual(out, { result: { ok: true }, values: { user: 'alice', pass: 'fixture password' } });
        });
        await check('a hidden username trap in a visible form gets nothing; the visible email box gets the username', async () => {
            assert.deepStrictEqual(await run('decoy'), { result: { ok: true }, values: { trap: '', email: 'alice', pass: 'fixture password' } });
        });
        await check('a page that moves the password box off screen while the username is typed gets no password', async () => {
            assert.deepStrictEqual(await run('moves'), { result: { ok: false }, values: { user: 'alice', pass: '' } });
        });
        await check('a login form inside a frame from another origin gets nothing', async () => {
            const out = await run('frame');
            assert.ok(Object.keys(out.values).length === 2, 'the frame\'s boxes were read');
            assert.deepStrictEqual(out, { result: { ok: false }, values: { 'frame:user': '', 'frame:pass': '' } });
        });
    } finally {
        if (page) page.close();
        proc.kill(); server.close(); other.close();
        await pause(200);
        fs.rmSync(dir, { recursive: true, force: true });
    }
    done();
})().catch((e) => { console.error(e); process.exit(1); });
