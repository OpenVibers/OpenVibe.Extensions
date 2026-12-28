#!/usr/bin/env node
'use strict';
/**
 * Opening a note puts its marks back, in a real Chrome and a real Firefox (headless, no dependencies). A note kept on this
 * device has three marks: one on a button that moved (its old selector now names another button), one on a price that is
 * gone, one on a menu item the page adds 2.5 s after it loads. The panel is on another page; the note is opened from its
 * list. The tab goes to the note's page, and:
 *
 *   - the moved one is found by its words, not on the button its old selector names now
 *   - the late one is waited for and found, and nothing on the page was pressed, clicked or focused to get it
 *   - the gone one is waited for ten seconds and then shown where it was, with "This place has changed"
 *   - the page, which watches for the overlay (every change of its DOM, messages, its address, attachShadow), learns
 *     nothing of the note: no id, no words, and its address is the page's own
 *
 *   node scripts/check-workbench-restore.js [chrome|firefox]    (CHROME=…, FIREFOX=…; OV_SHOTS=a folder keeps pictures)
 */
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { build } = require('./pack');
const { cdp, run, until, CHROME } = require('./check-workbench');
const { marionette, FIREFOX } = require('./check-workbench-firefox');

const HOST = 'openvibe.video', ID = 'nt_putbackq7x2mz0c4kfa', WORDS = ['Quiet words of the note', 'Words of mark one', 'Words of mark two'];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const START = '<!doctype html><html lang="en"><title>Start</title><p>Another page</p></html>';
const PAGE = `<!doctype html><html lang="en"><head><title>Player</title><style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#0a0f1c;color:#e6edf7}main{padding:24px}
.row{display:flex;gap:12px}button{min-height:44px;padding:0 16px;border:1px solid #33415c;border-radius:999px;background:#16213a;color:inherit;font:inherit}#menu{margin:28px 0 0;padding:0;list-style:none}#menu li{padding:10px 14px;border-radius:10px;background:#16213a;width:160px}</style></head>
<body><main><h1>Player</h1><div class="row"><button>Delete everything</button><button>Play</button><button id="share-now">Share this video</button></div><div style="height:120px"></div></main>
<script>
window.seen = []; window.pressed = 0;
const keep = (x) => { seen.push(String(x).slice(0, 4000)); };
keep(location.href); keep(document.referrer); keep(history.length);
new MutationObserver((rs) => { for (const r of rs) { keep(r.type + ' ' + (r.attributeName || '')); if (r.attributeName) keep(r.target.getAttribute(r.attributeName)); for (const n of r.addedNodes) keep(n.outerHTML || n.textContent); } })
  .observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
for (const t of ['message', 'hashchange', 'popstate', 'storage']) addEventListener(t, (e) => keep(t + ' ' + JSON.stringify(e.data || e.newURL || e.key || '')));
for (const t of ['click', 'pointerdown', 'mousedown', 'focusin', 'keydown']) addEventListener(t, () => { pressed++; }, true);
const shadow = Element.prototype.attachShadow; Element.prototype.attachShadow = function (o) { keep('attachShadow ' + JSON.stringify(o)); return shadow.call(this, o); };
setInterval(() => { keep(location.href); keep(document.title); const h = document.querySelector('[popover]'); if (h) keep([String(h.shadowRoot), h.innerHTML, h.textContent, h.getAttributeNames().join()].join('|')); }, 200);
setTimeout(() => { const u = document.createElement('ul'); u.id = 'menu'; const li = document.createElement('li'); li.className = 'item'; li.textContent = 'Settings'; u.append(li); document.querySelector('main').append(u); }, 2500);
</script></body></html>`;

/** The note as the panel keeps it: written on this page before it changed. */
const note = (url) => ({ id: ID, at: '2026-12-28T09:00:00.000Z', touched: new Date().toISOString(), text: WORDS[0], want: '', use: '', page: { url, title: 'Player' }, pictures: [], last: 3, high: 3, marks: [
    { id: 'm_moved', n: 1, kind: 'element', words: WORDS[1], on: { name: 'button', selector: 'div.row > button:nth-of-type(1)', text: 'Share this video', rect: { x: 24, y: 90, width: 150, height: 44 } }, geo: { g: {}, aw: 150, ah: 44 } },
    { id: 'm_gone', n: 2, kind: 'pin', words: WORDS[2], on: { name: 'p#price', selector: '#price', text: 'Price 12 dollars', rect: { x: 300, y: 200, width: 200, height: 30 } }, geo: { g: { x: 10, y: 8, w: 0, h: 0 }, aw: 200, ah: 30 } },
    { id: 'm_late', n: 3, kind: 'element', words: '', on: { name: 'li.item', selector: '#menu > li.item', text: 'Settings', rect: { x: 24, y: 330, width: 160, height: 44 } }, geo: { g: {}, aw: 160, ah: 44 } },
] });

/** The same steps in both browsers: panel(expr) and page(expr) evaluate there and return the value. */
async function exercise({ panel, page, url }) {
    const failures = [], expect = (ok, why) => { if (!ok) failures.push(why); };
    const wait = async (what, fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error(`waited in vain: ${what}`); await pause(100); } };
    await wait('the tools', () => panel('document.querySelectorAll(".wb-tool:not(:disabled)").length === 6'));
    await panel(`new Promise((r) => { const q = indexedDB.open('openvibe-workbench'); q.onsuccess = () => { const t = q.result.transaction('notes', 'readwrite'); t.objectStore('notes').put(${JSON.stringify(note(url))}); t.oncomplete = () => r(true); }; })`);
    await panel('document.querySelector("#all").click(), true');
    await wait('the list', () => panel('!!document.querySelector(".wb-seg [role=radio]")'));
    await panel('[...document.querySelectorAll(".wb-seg [role=radio]")].find((b) => b.textContent === "This device").click(), true');
    await wait('the note in the list', () => panel(`!!document.querySelector(".wb-open") && document.querySelector(".wb-open").textContent.includes(${JSON.stringify(WORDS[0])})`));
    await panel('document.querySelector(".wb-open").click(), true');
    await wait("the note's page", () => page(`location.href === ${JSON.stringify(url)} && Array.isArray(window.seen)`));
    const loaded = Date.now();
    const title = (id) => panel(`(document.querySelector('[data-mark="${id}"] .wb-on') || {}).title || ''`);
    const hint = (id) => panel(`(document.querySelector('[data-mark="${id}"] .wb-gone') || {}).textContent || ''`);
    // The panel hears how each one went once the page has waited for the last of them.
    await wait('the gone mark, at its place', async () => (await hint('m_gone')).includes('This place has changed'), 16000).catch((e) => failures.push(e.message));
    const waited = Date.now() - loaded;
    if (failures.length) failures.push(`the panel said: ${await panel('document.querySelector("#say").textContent + " | " + document.querySelector("#main").innerText.slice(0, 400)')}`);
    expect(waited >= 9000, `the gone mark was given up after ${waited} ms, not ten seconds`);
    const moved = await title('m_moved'), late = await title('m_late');
    expect(moved === '#share-now', `the moved mark is not on the button with its words: ${moved}`);
    expect(late === 'li.item', `the late mark was not found when it came: ${late}`);
    expect(!await hint('m_late') && !await hint('m_moved'), 'a mark that was found says its place changed');
    expect(await panel('document.querySelectorAll(".wb-mark").length') === 3, 'the panel lost a mark');
    const watched = await page('JSON.stringify({ seen, pressed, href: location.href, hash: location.hash, search: location.search })'), w = JSON.parse(watched);
    expect(w.pressed === 0, `something on the page was pressed or focused to find a mark: ${w.pressed}`);
    expect(w.href === url && !w.hash && !w.search, `the page's address carries more than its own: ${w.href}`);
    for (const s of [ID, 'nt_', ...WORDS, 'm_moved', 'm_gone']) expect(!watched.includes(s), `the page learnt "${s}"`);
    expect(w.seen.some((s) => /popover/.test(s)), 'the page did not even see the layer come: the watcher does not watch');
    return { failures, waited };
}

async function chrome(shots) {
    if (!CHROME) return { skipped: 'no Chrome or Chromium installed (set CHROME)' };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-wb-restore-')), open = [];
    const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(req.url === '/restore' ? PAGE : START); });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    build({ staff: true, target: 'chrome', outDir: tmp, testAccess: true });
    const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-sandbox', '--no-proxy-server', '--disable-background-networking', '--enable-unsafe-extension-debugging', '--window-size=1280,860', '--disable-features=HttpsUpgrades,HttpsFirstBalancedMode,HttpsFirstBalancedModeAutoEnable,HttpsFirstModeV2',
        `--host-resolver-rules=MAP ${HOST} 127.0.0.1:${server.address().port}, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`, `--user-data-dir=${path.join(tmp, 'profile')}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
    try {
        const dev = await until('Chrome', () => { try { return fs.readFileSync(path.join(tmp, 'profile', 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { return null; } }, 15000);
        const get = async (p) => (await fetch(`http://127.0.0.1:${dev}${p}`)).json();
        const browser = cdp((await get('/json/version')).webSocketDebuggerUrl); await browser.ready; open.push(browser);
        let ext;
        try { ext = (await browser.send('Extensions.loadUnpacked', { path: path.join(tmp, 'staff-chrome') })).id; } catch (e) { return { skipped: `this Chrome cannot load an unpacked extension over CDP (${e.message})` }; }
        const attach = async (id) => { const t = (await get('/json/list')).find((x) => x.id === id), c = cdp(t.webSocketDebuggerUrl); await c.ready; open.push(c); await c.send('Runtime.enable'); return c; };
        const page = await attach((await browser.send('Target.createTarget', { url: `http://${HOST}/start` })).targetId);
        const worker = await until('the background', async () => (await get('/json/list')).find((t) => t.type === 'service_worker' && t.url.includes(ext)));
        const sw = cdp(worker.webSocketDebuggerUrl); await sw.ready; open.push(sw);
        await until('the background to be ready', () => run(sw, 'typeof chrome === "object" && !!chrome.tabs'));
        const tab = await until('the tab', () => run(sw, `chrome.tabs.query({ url: 'http://${HOST}/*' }).then((t) => t[0] && t[0].id)`));
        const panel = await attach((await browser.send('Target.createTarget', { url: `chrome-extension://${ext}/workbench/panel/panel.html?tab=${tab}&own=1`, newWindow: true, width: 420, height: 860 })).targetId);
        const r = await exercise({ panel: (e) => run(panel, e), page: (e) => run(page, e), url: `http://${HOST}/restore` });
        if (shots) {
            fs.mkdirSync(shots, { recursive: true });
            await panel.send('Emulation.setDeviceMetricsOverride', { width: 420, height: 860, deviceScaleFactor: 1, mobile: false });
            for (const [c, name] of [[page, 'restore-page'], [panel, 'restore-panel']]) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
        }
        return r;
    } finally { open.forEach((c) => c.close()); proc.kill(); server.close(); await pause(300); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
}

async function firefox() {
    if (!FIREFOX) return { skipped: 'no Firefox installed (set FIREFOX)' };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-wb-restore-ff-')), profile = path.join(tmp, 'profile'), uuid = crypto.randomUUID();
    const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(req.url === '/restore' ? PAGE : START); });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port, free = await new Promise((r) => { const t = net.createServer().listen(0, '127.0.0.1', () => { const p = t.address().port; t.close(() => r(p)); }); });
    const { out } = build({ staff: true, target: 'firefox', outDir: tmp, testAccess: true });
    const xpi = path.join(tmp, 'staff.xpi'); fs.copyFileSync(out, xpi); fs.mkdirSync(profile);
    const prefs = { 'marionette.port': free, 'network.dns.forceResolve': '127.0.0.1', 'extensions.webextensions.uuids': JSON.stringify({ 'companion@openvibe.network': uuid }), 'dom.security.https_first': false, 'dom.security.https_only_mode': false, 'browser.shell.checkDefaultBrowser': false, 'datareporting.policy.dataSubmissionEnabled': false, 'app.update.enabled': false, 'browser.startup.homepage_override.mstone': 'ignore', 'extensions.autoDisableScopes': 0 };
    fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
    const proc = spawn(FIREFOX, ['-headless', '-marionette', '-remote-allow-system-access', '-no-remote', '-profile', profile], { stdio: 'ignore', env: { ...process.env, MOZ_HEADLESS: '1', MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1', HOME: tmp } });
    let m = null;
    try {
        for (let i = 0; i < 150 && !m; i++) { await pause(200); m = await marionette(free).catch(() => null); }
        if (!m) throw new Error('Firefox did not start');
        await pause(400);
        await m.send('WebDriver:NewSession', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
        await m.send('Addon:Install', { path: xpi, temporary: true });
        const js = async (expr) => { const r = (await m.send('WebDriver:ExecuteAsyncScript', { script: `const done = arguments[arguments.length - 1]; Promise.resolve().then(() => (${expr})).then((v) => done({ v }), (e) => done({ e: String(e) }));`, args: [] })).value; if (r.e) throw new Error(r.e); return r.v; };
        const pageTab = (await m.send('WebDriver:GetWindowHandle')).value, at = (h) => m.send('WebDriver:SwitchToWindow', { handle: h, focus: true });
        await m.send('WebDriver:Navigate', { url: `http://${HOST}:${port}/start` });
        const panelTab = (await m.send('WebDriver:NewWindow', { type: 'window' })).handle;
        await at(panelTab);
        const openPage = async (url) => {   // a web driver may not open an extension's page; the browser itself may
            await m.send('Marionette:SetContext', { value: 'chrome' });
            await js(`gBrowser.selectedBrowser.loadURI(Services.io.newURI(${JSON.stringify(url)}), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() })`);
            await m.send('Marionette:SetContext', { value: 'content' });
            for (let i = 0; i < 100 && !await js(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete' && typeof browser === 'object'`).catch(() => false); i++) await pause(80);
        };
        const base = `moz-extension://${uuid}/workbench/panel/panel.html`;
        await openPage(`${base}?tab=0&own=1`);
        let tab; for (let i = 0; i < 100 && tab === undefined; i++) { tab = await js(`browser.tabs.query({ url: 'http://${HOST}/*' }).then((t) => t[0] && t[0].id)`); if (tab === undefined) await pause(100); }
        await openPage(`${base}?tab=${tab}&own=1`);
        const there = (h) => async (e) => { await at(h); return js(e); };
        return await exercise({ panel: there(panelTab), page: there(pageTab), url: `http://${HOST}:${port}/restore` });
    } finally {
        if (m) { await Promise.race([m.send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {}), pause(2000)]); m.close(); }
        proc.kill(); server.close(); await pause(400); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
    }
}

const say = (name, r) => (r.skipped ? `marks put back in ${name}: skipped (${r.skipped})` : `marks put back in ${name}: by words, late, and at the kept place after ${r.waited} ms; the page learnt nothing`);
module.exports = { chrome, firefox, say };
if (require.main === module) {
    const which = process.argv[2] || 'chrome';
    (which === 'firefox' ? firefox() : chrome(process.env.OV_SHOTS)).then((r) => {
        if (r.failures && r.failures.length) { console.error(r.failures.join('\n')); process.exit(1); }
        console.log(say(which, r)); process.exit(0);
    }).catch((e) => { console.error(e); process.exit(1); });
}
