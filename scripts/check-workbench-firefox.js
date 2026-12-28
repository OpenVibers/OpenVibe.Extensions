#!/usr/bin/env node
'use strict';
/**
 * The Workbench in a real Firefox (headless, over Marionette, no dependencies): the staff build is loaded as a temporary
 * add-on, a made-up OpenVibe.Video page is marked with real pointer events, the pictures are taken and the prompt is made.
 *
 * Then once more with the build staff really get, which holds no right to any page: the shortcut is pressed like a person
 * does, the sidebar opens, and the press alone lets it mark and photograph this one tab.
 *
 *   node scripts/check-workbench-firefox.js      (FIREFOX=/path/to/firefox)
 */
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { build } = require('./pack');
const motionFixture = require('./workbench-motion-fixture');

const FIREFOX = process.env.FIREFOX || ['/usr/bin/firefox', '/usr/bin/firefox-esr'].find((p) => fs.existsSync(p));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const HOST = 'openvibe.video';
const PAGE = `<!doctype html><html data-theme="light"><title>ROBOT</title><link rel="stylesheet" href="/css/video.css"><body><div class="ovv-player-wrap"><div class="ovv-agent-overlay">AI agent</div></div>
<p>Write to ada@example.com</p><input value="my typed secret"><div style="height:1500px"></div></body></html>`;
const CSS = 'body{margin:0;background:#fff;color:#111}.ovv-player-wrap{position:relative;width:500px;height:300px;background:#ccd}.ovv-agent-overlay{position:absolute;left:10px;right:10px;bottom:40px;height:60px;background:#334;color:#fff}';

/** Marionette's own protocol: "<length>:[0, id, command, parameters]". */
async function marionette(port) {
    const s = net.connect(port, '127.0.0.1');
    await new Promise((ok, no) => { s.once('connect', ok); s.once('error', no); });
    let buf = Buffer.alloc(0), id = 0; const waiting = new Map();
    s.on('data', (d) => {
        buf = Buffer.concat([buf, d]);
        for (let i; (i = buf.indexOf(58)) > 0;) {
            const n = Number(buf.subarray(0, i)); if (buf.length < i + 1 + n) return;
            const m = JSON.parse(buf.subarray(i + 1, i + 1 + n)); buf = buf.subarray(i + 1 + n);
            if (Array.isArray(m) && waiting.has(m[1])) { const w = waiting.get(m[1]); waiting.delete(m[1]); if (m[2]) w.no(new Error(m[2].message)); else w.ok(m[3]); }
        }
    });
    return { send: (name, p = {}) => new Promise((ok, no) => { const n = ++id; waiting.set(n, { ok, no }); const t = Buffer.from(JSON.stringify([0, n, name, p])); s.write(`${t.length}:`); s.write(t); }), close: () => s.destroy() };
}

async function session(testAccess) {
    if (!FIREFOX) return { skipped: 'no Firefox installed (set FIREFOX)' };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-workbench-ff-')), profile = path.join(tmp, 'profile'), uuid = crypto.randomUUID();
    const server = http.createServer((req, res) => {
        if (req.url === '/motion.css') { res.writeHead(200, { 'Content-Type': 'text/css' }); return res.end(motionFixture.CSS); }
        if (req.url === '/motion') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(motionFixture.PAGE); }
        const css = req.url.startsWith('/css/'); res.writeHead(200, { 'Content-Type': css ? 'text/css' : 'text/html' }); res.end(css ? CSS : PAGE);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const free = await new Promise((r) => { const t = net.createServer().listen(0, '127.0.0.1', () => { const p = t.address().port; t.close(() => r(p)); }); });
    const { out } = build({ staff: true, target: 'firefox', outDir: tmp, testAccess });
    const xpi = path.join(tmp, 'staff.xpi'); fs.copyFileSync(out, xpi);
    fs.mkdirSync(profile);
    const prefs = { 'marionette.port': free, 'network.dns.forceResolve': '127.0.0.1', 'extensions.webextensions.uuids': JSON.stringify({ 'companion@openvibe.network': uuid }), 'dom.security.https_first': false, 'dom.security.https_only_mode': false, 'browser.shell.checkDefaultBrowser': false, 'datareporting.policy.dataSubmissionEnabled': false, 'app.update.enabled': false, 'browser.startup.homepage_override.mstone': 'ignore', 'extensions.autoDisableScopes': 0 };
    fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
    const proc = spawn(FIREFOX, ['-headless', '-marionette', '-remote-allow-system-access', '-no-remote', '-profile', profile], { stdio: 'ignore', env: { ...process.env, MOZ_HEADLESS: '1', MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1', HOME: tmp } });
    const failures = [], expect = (ok, why) => { if (!ok) failures.push(why); };
    let m = null;
    try {
        for (let i = 0; i < 150 && !m; i++) { await pause(200); m = await marionette(free).catch(() => null); }
        if (!m) throw new Error('Firefox did not start');
        await pause(400);
        await m.send('WebDriver:NewSession', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
        await m.send('Addon:Install', { path: xpi, temporary: true });
        const js = async (script, args = []) => (await m.send('WebDriver:ExecuteAsyncScript', { script: `const done = arguments[arguments.length - 1]; (async () => { ${script} })().then((v) => done({ v }), (e) => done({ e: String(e) }));`, args })).value;
        const run = async (s) => { const r = await js(s); if (r.e) throw new Error(r.e); return r.v; };
        const until = async (what, s, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await run(s).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error(`waited in vain: ${what}`); await pause(80); } };
        const [pageTab] = [await m.send('WebDriver:GetWindowHandle')].map((r) => r.value);
        await m.send('WebDriver:SetWindowRect', { width: 1100, height: 800 });
        await m.send('WebDriver:Navigate', { url: `http://${HOST}:${server.address().port}/watch?v=1` });
        // A web driver may not open an extension's page; the browser itself may.
        const openPage = async (url) => {
            await m.send('Marionette:SetContext', { value: 'chrome' });
            await run(`gBrowser.selectedBrowser.loadURI(Services.io.newURI(${JSON.stringify(url)}), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`);
            await m.send('Marionette:SetContext', { value: 'content' });
            await until('the panel page', `return location.href === ${JSON.stringify(url)} && document.readyState === 'complete' && typeof browser === 'object'`);
        };
        if (!testAccess) {
            const helper = (await m.send('WebDriver:NewWindow', { type: 'window' })).handle, to = (h) => m.send('WebDriver:SwitchToWindow', { handle: h, focus: true });
            await to(helper); await openPage(`moz-extension://${uuid}/options.html`);
            const view = 'const w = browser.extension.getViews({ type: "sidebar" }).find((v) => v.location.pathname.startsWith("/workbench/")); const d = w && w.document; const all = (s) => [...d.querySelectorAll(s)];';
            const none = await run(`${view} const seen = await browser.tabs.query({ url: 'http://${HOST}/*' }); return !w && !seen.length;`);
            expect(none, 'before the press there is a panel, or the extension already sees the page');
            await to(pageTab); await m.send('Marionette:SetContext', { value: 'chrome' });
            const key = (value, type) => ({ type, value }), ALT = '\uE00A', SHIFT = '\uE008';
            await m.send('WebDriver:PerformActions', { actions: [{ type: 'key', id: 'keys', actions: [key(ALT, 'keyDown'), key(SHIFT, 'keyDown'), key('m', 'keyDown'), key('m', 'keyUp'), key(SHIFT, 'keyUp'), key(ALT, 'keyUp')] }] });
            await m.send('Marionette:SetContext', { value: 'content' });
            await to(helper);
            await until('the sidebar with its tools', `${view} return !!w && all('.wb-tool:not(:disabled)').length === 6`, 10000).catch(async (e) => { throw new Error(`${e.message}: ${await run(`${view} return w ? d.body.innerText : 'no sidebar'`)}`); });
            await run(`${view} all('.wb-tool')[0].click()`); await pause(300); await to(pageTab);
            await m.send('WebDriver:PerformActions', { actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerMove', x: 200, y: 230, duration: 50 }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] }] });
            await to(helper); await until('a mark', `${view} return all('.wb-mark').length === 1`);
            await run(`${view} all('.wb-shots .wb-btn').find((b) => b.textContent.trim() === 'The marks').click()`);
            await until('a picture', `${view} return all('.wb-pics li').length === 1`).catch(async (e) => { throw new Error(`${e.message}: ${await run(`${view} return d.querySelector('#say').textContent`)}`); });
            return { failures };
        }
        const base = `moz-extension://${uuid}/workbench/panel/panel.html`;
        const panelTab = (await m.send('WebDriver:NewWindow', { type: 'window' })).handle;
        const at = (h) => m.send('WebDriver:SwitchToWindow', { handle: h, focus: true });
        await at(panelTab); await openPage(`${base}?tab=0&own=1`);
        const tab = await until('the tab', `return (await browser.tabs.query({ url: 'http://${HOST}/*' })).map((t) => t.id)[0]`);
        await openPage(`${base}?tab=${tab}&own=1`);
        await until('the tools', 'return document.querySelectorAll(".wb-tool:not(:disabled)").length === 6', 8000).catch(async (e) => { throw new Error(`${e.message}: ${await run('return document.querySelector("#main").innerText + " / " + document.querySelector("#say").textContent')}`); });
        await run(`[...document.querySelectorAll('.wb-tool')].find((b) => b.textContent === 'Pick').click()`);
        await pause(300); await at(pageTab);
        const act = (steps) => m.send('WebDriver:PerformActions', { actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: steps }] });
        await act([{ type: 'pointerMove', x: 200, y: 230, duration: 50 }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }]);
        await at(panelTab); await until('the mark', 'return document.querySelectorAll(".wb-mark").length === 1');
        await run(`[...document.querySelectorAll('.wb-tool')].find((b) => b.textContent === 'Pick').click()`);
        await run(`[...document.querySelectorAll('.wb-tool')].find((b) => b.textContent === 'Box').click()`);
        await pause(300); await at(pageTab);
        await act([{ type: 'pointerMove', x: 20, y: 20, duration: 50 }, { type: 'pointerDown', button: 0 }, { type: 'pointerMove', x: 200, y: 120, duration: 100 }, { type: 'pointerUp', button: 0 }]);
        await at(panelTab); await until('the box', 'return document.querySelectorAll(".wb-mark").length === 2');
        const shot = async (name, n) => { await run(`[...document.querySelectorAll('.wb-shots .wb-btn')].find((b) => b.textContent.trim() === '${name}').click()`); await until(`the picture: ${name}`, `return document.querySelectorAll('.wb-pics li').length === ${n}`, 20000).catch(async (e) => { throw new Error(`${e.message}: ${await run('return document.querySelector("#say").textContent')}`); }); };
        await shot('The marks', 1); await shot('Page', 2);
        const text = await run(`const t = document.querySelector('#text'); t.value = 'The box is in the way'; t.dispatchEvent(new Event('input', { bubbles: true })); let got = ''; navigator.clipboard.writeText = async (s) => { got = s; }; document.querySelector('#copy').click(); for (let i = 0; i < 50 && !got; i++) await new Promise((r) => setTimeout(r, 50)); return got;`);
        expect(text.includes('OpenVibers/OpenVibe.MediaHub') && text.includes('`.ovv-agent-overlay`') && text.includes('The box is in the way'), `the prompt is not whole:\n${text}`);
        expect(!text.includes('ada@example.com') && !text.includes('my typed secret'), 'the prompt holds what must be covered');
        const covers = await run('return [...document.querySelectorAll(".wb-covers li span")].map((s) => s.textContent)');
        expect(covers.some((c) => c.startsWith('Email')) && covers.some((c) => c.startsWith('Typed text')), `covered: ${covers}`);
        await at(pageTab); expect(await run('const h = document.querySelector("[popover]"); return h && h.shadowRoot === null && h.innerHTML === ""'), 'the page can look into the layer');
        await at(panelTab); await m.send('WebDriver:CloseWindow'); await at(pageTab);
        const url = `http://127.0.0.1:${server.address().port}/motion`;
        await m.send('WebDriver:Navigate', { url });
        await until('the motion fixture', 'return typeof motionStatus === "function"');
        const motionPanel = (await m.send('WebDriver:NewWindow', { type: 'window' })).handle;
        await at(motionPanel); await openPage(`${base}?tab=0&own=1`);
        // A match pattern names no port (Firefox refuses one); without it, it matches every port.
        const motionTab = await until('the motion tab', `return (await browser.tabs.query({ url: 'http://127.0.0.1/motion' }))[0]?.id`);
        await openPage(`${base}?tab=${motionTab}&own=1`);
        const motion = await motionFixture.exercise({
            page: async expr => { await at(pageTab); return run('return (' + expr + ');'); },
            panel: async expr => { await at(motionPanel); return run('return (' + expr + ');'); },
            press: async ([x, y]) => { await at(pageTab); await act([{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), duration: 50 }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }]); },
            closePanel: async () => { await at(motionPanel); await m.send('WebDriver:CloseWindow'); await at(pageTab); }
        });
        return { failures, covers, motion };
    } finally {
        if (m) { await Promise.race([m.send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {}), pause(2000)]); m.close(); }
        proc.kill(); server.close(); await pause(400); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
    }
}

async function main() {
    const whole = await session(true);
    if (whole.skipped || whole.failures.length) return whole;
    const press = await session(false);
    return { ...whole, failures: press.failures };
}

module.exports = { main, marionette, FIREFOX };
if (require.main === module) {
    main().then((r) => {
        if (r.skipped) { console.log(`workbench in Firefox: skipped (${r.skipped})`); return; }
        if (r.failures.length) { console.error(r.failures.join('\n')); process.exit(1); }
        console.log(`workbench in Firefox: two marks, two pictures (${r.covers.length} things covered) and the prompt; ${r.motion.frames} motion frames, redacted and restored; and with nothing but the shortcut, a mark and a picture`);
        process.exit(0);
    }).catch((e) => { console.error(e); process.exit(1); });
}
