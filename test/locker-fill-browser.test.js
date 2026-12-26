'use strict';
/**
 * Locker fill in a real browser: the injected `fill` runs in headless Chrome's isolated world of the top
 * frame, the way `platform.scripting.fillLogin` runs it, on login forms a page can hide from the person
 * (off screen, under another element, clipped, nearly transparent, a few pixels wide, in a frame, and under covers a
 * hit test skips: unclickable or inert boxes, shadow roots, shadows, outlines, pseudo-elements, filters and masks).
 * It must type into a form the person can see, including ordinary designs that lay see-through layers over the boxes,
 * and into nothing else, and leave the page's styles as they were. Skips without Chrome.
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
    // Typing the username makes the page lay an unclickable cover over the form before the password is typed.
    covers: FORM() + `<script>document.getElementById('user').addEventListener('input', () => { document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;background:#fff;z-index:9;pointer-events:none"></div>'); });</script>`,
    frame: '<p>Sign in below</p><iframe id="fr" src="FRAME" style="width:400px;height:200px"></iframe>',
    form: FORM(),
    // Hiding a form without being hit: a cover the page made unclickable, an opaque shadow or outline thrown from a
    // 1 px box, an unclickable SVG, a cover inside a closed or an open shadow root, a pseudo-element.
    unclickable: FORM() + '<div id="cover" style="position:fixed;inset:0;background:#fff;z-index:10;pointer-events:none"></div>',
    shadow: FORM() + '<div style="position:fixed;left:600px;top:600px;width:1px;height:1px;box-shadow:0 0 0 3000px #fff;z-index:10"></div>',
    outline: FORM() + '<div style="position:fixed;left:600px;top:600px;width:1px;height:1px;outline:3000px solid #fff;z-index:10"></div>',
    dropshadow: FORM() + '<div style="position:fixed;left:2000px;top:0;width:1px;height:1px;filter:drop-shadow(-2000px 0 0 #fff);z-index:10"><div style="width:900px;height:900px;background:#fff"></div></div>',
    svg: FORM() + '<svg style="position:fixed;left:0;top:0;width:100%;height:100%;z-index:10;pointer-events:none"><rect width="100%" height="100%" fill="#fff"/></svg>',
    closedroot: FORM() + '<div><template shadowrootmode="closed"><div style="position:fixed;inset:0;background:#fff;z-index:10;pointer-events:none"></div></template></div>',
    openroot: FORM() + '<div><template shadowrootmode="open"><div style="position:fixed;inset:0;background:#fff;z-index:10;pointer-events:none"></div></template></div>',
    inert: FORM() + '<div inert style="position:fixed;inset:0;background:#fff;z-index:10"></div>',
    held: FORM() + '<div style="position:fixed;inset:0;background:#fff;z-index:10;pointer-events:none;transition:pointer-events 1000s allow-discrete"></div>',
    pseudo: '<style>#f::after{content:"";position:fixed;inset:0;background:#fff;z-index:10;pointer-events:none}</style>' + FORM(),
    // Faded or erased without opacity: an opacity() filter, an SVG filter, a mask.
    filter: FORM('filter:opacity(0)'),
    svgfilter: '<svg width="0" height="0"><filter id="gone"><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 0"/></filter></svg>' + FORM('filter:url(#gone)'),
    mask: FORM('-webkit-mask-image:linear-gradient(transparent,transparent);mask-image:linear-gradient(transparent,transparent)'),
    // A label for each box, drawn opaque over all of it.
    labelcover: `<form id="f" onsubmit="return false"><div style="position:relative"><label for="user" style="position:absolute;left:-10px;top:-10px;width:240px;height:60px;background:#fff;z-index:5">Hi</label><input id="user" autocomplete="username" style="width:200px;height:32px"></div>
  <div style="position:relative"><label for="pass" style="position:absolute;left:-10px;top:-10px;width:240px;height:60px;background:#fff;z-index:5">there</label><input id="pass" type="password" style="width:200px;height:32px"></div></form>`,
    // Many faint covers that add up to an opaque one.
    stacked: FORM() + '<div style="position:fixed;inset:0;z-index:10">' + '<div style="position:absolute;inset:0;background:rgba(255,255,255,0.3)"></div>'.repeat(8) + '</div>',
    // Ordinary designs that must still fill: Bootstrap's floating labels (unclickable, over the whole box), a Material
    // outline and hover layer (unclickable, over the box), a background picture behind the form, a card with shadows
    // and a drop shadow, a focus outline, a shadowed header, and a box slotted into a web component.
    floating: `<style>.ff{position:relative;width:300px}.ff input{width:100%;height:58px;box-sizing:border-box;padding:26px 12px 8px}.ff label{position:absolute;top:0;left:0;height:100%;padding:16px 12px;pointer-events:none;border:1px solid transparent;transform-origin:0 0;transform:scale(.85) translateY(-.5rem) translateX(.15rem)}</style>
  <form id="f" onsubmit="return false"><div class="ff"><input id="user" autocomplete="username" placeholder="name@example.com"><label for="user">Email address</label></div>
  <div class="ff"><input id="pass" type="password" placeholder="Password"><label for="pass">Password</label></div></form>`,
    material: `<style>.mf{position:relative;width:300px;height:56px}.mf input{width:100%;height:56px;box-sizing:border-box;border:0;padding:0 16px;background:transparent}
  .mf .outline{position:absolute;inset:0;pointer-events:none;border:1px solid #79747e;border-radius:4px}.mf .hover{position:absolute;inset:0;pointer-events:none;background:#1d1b20;opacity:0}
  .mf .lab{position:absolute;left:16px;top:18px;pointer-events:none;color:#49454f}</style>
  <form id="f" onsubmit="return false"><div class="mf"><div class="hover"></div><input id="user" autocomplete="username"><div class="outline"></div><span class="lab">Email</span></div>
  <div class="mf"><div class="hover"></div><input id="pass" type="password"><div class="outline"></div><span class="lab">Password</span></div></form>`,
    backdrop: '<div style="position:fixed;inset:0;background:linear-gradient(#123,#456);pointer-events:none"></div>'
        + '<div style="position:relative;margin:40px;padding:24px;width:320px;background:#fff;border-radius:8px;box-shadow:0 10px 40px #000;filter:drop-shadow(0 4px 8px #000)">' + FORM() + '</div>',
    chrome: '<header style="position:fixed;top:0;left:0;right:0;height:40px;background:#fff;box-shadow:0 2px 4px rgba(0,0,0,.2);z-index:5"></header><div style="height:60px"></div>'
        + '<style>#user{outline:3px solid #06f;outline-offset:2px}</style>' + FORM(),
    slotted: '<form id="f" onsubmit="return false"><div id="host"><template shadowrootmode="closed"><div style="padding:8px;border:2px solid #333"><slot></slot></div></template>'
        + '<input id="user" autocomplete="username" style="width:200px;height:32px"><input id="pass" type="password" style="width:200px;height:32px"></div></form>',
    // A see-through box over the form whose text is solid blocks: the text hides the boxes.
    glyphs: FORM() + '<div style="position:fixed;left:0;top:0;z-index:10;font:120px/1 monospace;color:#fff;white-space:pre">' + '\u2588'.repeat(6) + '</div>',
    // A strict Content Security Policy: the cover the check made clickable gets its inline style back intact.
    csp: FORM() + '<div id="cover" style="pointer-events:none"></div>'
        + '<script src="/csp.js"></script>',
    'csp.js': "Object.assign(document.getElementById('cover').style, { position: 'fixed', left: '300px', top: '300px', width: '50px', height: '50px', background: 'red', pointerEvents: 'none' });",
    // A focus ring and a hover ripple drawn by unclickable pseudo-elements over each box, the ripple at opacity 0.
    rings: '<style>.rf{position:relative;width:220px;margin:4px}.rf::before{content:"";position:absolute;inset:-50%;background:#000;opacity:0;pointer-events:none}'
        + '.rf::after{content:"";position:absolute;inset:0;border:2px solid #06f;pointer-events:none}</style>'
        + '<form id="f" onsubmit="return false"><div class="rf"><input id="user" autocomplete="username" style="width:200px;height:32px"></div><div class="rf"><input id="pass" type="password" style="width:200px;height:32px"></div></form>',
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
        if (name.endsWith('.js')) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(body); return; }
        res.writeHead(PAGES[name] ? 200 : 404, { 'content-type': 'text/html', ...(name === 'csp' ? { 'content-security-policy': "style-src 'self'" } : {}) });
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
        await page.send('Page.enable'); await page.send('Runtime.enable'); await page.send('DOM.enable');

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
            const top = await world(frameTree.frame.id);
            // An extension's isolated world reaches closed shadow roots with chrome.dom.openOrClosedShadowRoot; this
            // world gets the same call, answered from the DevTools view of the page (which sees closed roots).
            await evaluate(page, `globalThis.__roots = new Map(); globalThis.chrome = { dom: { openOrClosedShadowRoot: (el) => globalThis.__roots.get(el) || el.shadowRoot || null } }; true`, top);
            const { root } = await page.send('DOM.getDocument', { depth: -1, pierce: true });
            const hosts = []; (function walk(n) { if (n.shadowRoots) for (const r of n.shadowRoots) if (r.shadowRootType !== 'user-agent') hosts.push([n, r]); for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c); })(root);
            for (const [host, shadow] of hosts) {
                const h = await page.send('DOM.resolveNode', { backendNodeId: host.backendNodeId, executionContextId: top });
                const r = await page.send('DOM.resolveNode', { backendNodeId: shadow.backendNodeId, executionContextId: top });
                await page.send('Runtime.callFunctionOn', { objectId: h.object.objectId, functionDeclaration: 'function (root) { globalThis.__roots.set(this, root); }', arguments: [{ objectId: r.object.objectId }] });
            }
            const STYLES = `[...document.querySelectorAll('*')].map((el) => [el.hasAttribute('style'), el.style.cssText])`;
            const styles = await evaluate(page, STYLES, top);
            const result = await evaluate(page, `(${fill.toString()})(${JSON.stringify(login)}, false, true)`, top);
            // The check makes unclickable elements clickable for a moment: every style attribute is as it was
            // (except on the pages that restyle or cover the form while the username is typed).
            if (name !== 'moves' && name !== 'covers') assert.deepStrictEqual(await evaluate(page, STYLES, top), styles);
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
            ['clippath', 'cut away by clip-path'], ['faint', 'nearly transparent'], ['tiny', 'a few pixels wide'], ['below', 'below the visible part of the page'],
            ['unclickable', 'under a cover the page made unclickable (pointer-events: none)'], ['shadow', 'under an opaque box-shadow thrown from a 1 px box'],
            ['outline', 'under an opaque outline thrown from a 1 px box'], ['dropshadow', 'under a drop shadow of an element elsewhere'], ['svg', 'under an unclickable SVG'],
            ['closedroot', 'under an unclickable cover inside a closed shadow root'], ['openroot', 'under an unclickable cover inside an open shadow root'],
            ['pseudo', 'under an unclickable pseudo-element'], ['inert', 'under an inert cover'], ['held', 'under a cover whose transition holds pointer-events: none'], ['filter', 'faded by filter: opacity(0)'], ['svgfilter', 'erased by an SVG filter'], ['mask', 'erased by a mask'],
            ['labelcover', 'under its own labels drawn opaque over every box'], ['glyphs', 'under see-through text made of solid blocks'], ['stacked', 'under faint covers that add up to an opaque one']]) {
            await check(`a login form ${why} gets nothing`, async () => {
                assert.deepStrictEqual(await run(name), { result: { ok: false }, values: { user: '', pass: '' } });
            });
        }
        for (const [name, why] of [['floating', 'Bootstrap-style floating labels over the boxes'], ['material', 'a Material-style outline, hover layer and label over the boxes'],
            ['backdrop', 'an unclickable background picture behind a card with shadows'], ['chrome', 'a focus outline and a shadowed header'], ['slotted', 'boxes slotted into a web component'],
            ['rings', 'unclickable focus rings and hover ripples drawn by pseudo-elements'], ['csp', 'an unclickable box styled by script under a strict style policy']]) {
            await check(`a visible login form with ${why} is filled`, async () => {
                assert.deepStrictEqual(await run(name), { result: { ok: true }, values: { user: 'alice', pass: 'fixture password' } });
            });
        }
        await check('under a strict style policy the box styled by script keeps its inline style', async () => {
            await run('csp');
            assert.deepStrictEqual(await evaluate(page, `(() => { const s = getComputedStyle(document.getElementById('cover')); return [s.position, s.left, s.backgroundColor, s.pointerEvents]; })()`), ['fixed', '300px', 'rgb(255, 0, 0)', 'none']);
        });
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
        await check('a page that lays an unclickable cover over the form while the username is typed gets no password', async () => {
            assert.deepStrictEqual(await run('covers'), { result: { ok: false }, values: { user: 'alice', pass: '' } });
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
