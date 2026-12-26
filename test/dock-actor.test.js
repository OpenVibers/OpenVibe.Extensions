'use strict';
/**
 * The Dock's Actor block, "Recent history": the bundled shared/dock-actor.js runs on a small fake DOM with a stubbed
 * Network, and the line it shows tells a paused history apart from the agent history setting being off.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { check, done } = require('./helpers/harness');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'browser', 'shared', 'dock-actor.js'), 'utf8');
const TOKEN = 'ov_token_' + 'x'.repeat(40);

/** The few DOM parts the block touches: elements, text nodes, a template, listeners. */
function fakeDocument() {
    const byId = {};
    const doc = {};
    const text = (value) => ({ nodeType: 3, value: String(value), get textContent() { return this.value; } });
    function el(tag) {
        const n = {
            nodeType: 1, tagName: String(tag).toUpperCase(), ownerDocument: doc, children: [], attrs: {}, listeners: {}, className: '',
            hidden: false, disabled: false, style: {},
            get id() { return this.attrs.id || ''; },
            set id(v) { this.attrs.id = v; byId[v] = this; },
            get textContent() { return this.children.map((c) => c.textContent).join(''); },
            set textContent(v) { this.children = v === '' ? [] : [text(v)]; },
            set innerHTML(v) { this.content = { firstChild: el('svg') }; this.raw = v; },
            classList: {
                add: (...c) => { n.className = [...new Set(n.className.split(' ').filter(Boolean).concat(c))].join(' '); },
                remove: (...c) => { n.className = n.className.split(' ').filter((x) => x && !c.includes(x)).join(' '); },
                toggle: (c, on) => { (on ? n.classList.add : n.classList.remove)(c); },
                contains: (c) => n.className.split(' ').includes(c),
            },
            setAttribute(k, v) { this.attrs[k] = String(v); },
            getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
            removeAttribute(k) { delete this.attrs[k]; },
            append(...kids) { kids.forEach((k) => this.children.push(typeof k === 'string' ? text(k) : k)); },
            appendChild(k) { this.children.push(k); return k; },
            replaceChildren(...kids) { this.children = []; this.append(...kids); },
            addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
            /** Runs every listener and waits for the async ones. */
            async fire(type, e = {}) { for (const fn of this.listeners[type] || []) await fn({ preventDefault() {}, ...e }); },
        };
        return n;
    }
    Object.assign(doc, {
        createElement: el, createTextNode: text, getElementById: (id) => byId[id] || null,
        head: el('head'), documentElement: el('html'), currentScript: null, defaultView: { open() {} },
    });
    return doc;
}

/** Every element under a node, depth first. */
function walk(node, out = []) {
    for (const c of node.children || []) { if (c.nodeType === 1) { out.push(c); walk(c, out); } }
    return out;
}

/** Loads dock-actor.js with `history` as Network's answer to GET /api/v1/history/agents/recent. */
function load(history) {
    const document = fakeDocument();
    const requests = [];
    const fetch = async (url, init) => {
        requests.push({ url: String(url), auth: init && init.headers && init.headers.authorization });
        const answer = /\/api\/v1\/history\/agents\/recent/.test(url) ? history
            : { status: 200, body: { id: 'act_1', agent_id: 'agt_1', name: 'Ada', status: 'working', now: {} } };
        return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, json: async () => answer.body };
    };
    const window = { document, fetch, setTimeout, clearTimeout, setInterval, clearInterval, URL };
    window.window = window;
    vm.runInNewContext(SRC, window, { filename: 'dock-actor.js' });
    return { window, document, requests };
}

/** Mounts the block, opens "Recent history" and returns what the list says. */
async function readHistory(history) {
    const { window, document, requests } = load(history);
    const container = document.createElement('div');
    const block = window.OpenVibeDockActor.mount(container, { token: TOKEN, base: 'https://actor.test', networkBase: 'https://network.test' });
    for (let i = 0; i < 20 && !container.children.length; i++) await new Promise((ok) => setImmediate(ok));
    try {
        const button = walk(container).find((n) => n.tagName === 'BUTTON' && n.textContent === 'Recent history');
        assert.ok(button, 'the block shows a "Recent history" button');
        await button.fire('click');
        const list = walk(container).find((n) => n.className === 'ovdac-hist');
        assert.ok(list && !list.hidden, 'the list opens');
        const asked = requests.find((r) => r.url.startsWith('https://network.test/api/v1/history/agents/recent'));
        assert.ok(asked, 'it asks Network for the recent agent history');
        assert.strictEqual(asked.auth, `Bearer ${TOKEN}`);
        return { text: list.textContent, items: list.children.length };
    } finally { block.destroy(); }
}

(async () => {
    await check('a paused history says it is paused, not that the setting is off', async () => {
        const { text } = await readHistory({ status: 403, body: { error: 'paused' } });
        assert.strictEqual(text, 'Your history is paused. Turn it back on in My settings to allow this read.');
        assert.ok(!/setting is off/.test(text), text);
    });
    await check('the agent setting off still says the setting is off', async () => {
        const { text } = await readHistory({ status: 403, body: { error: 'not_allowed' } });
        assert.strictEqual(text, 'Your agent history setting is off. Turn it on in My settings to allow this read.');
    });
    await check('a 403 without a reason keeps the setting line', async () => {
        const { text } = await readHistory({ status: 403, body: null });
        assert.strictEqual(text, 'Your agent history setting is off. Turn it on in My settings to allow this read.');
    });
    await check('an allowed read lists the visits', async () => {
        const { text, items } = await readHistory({ status: 200, body: { items: [{ type: 'watch', title: 'A stream' }, { type: 'chat', title: 'A room' }] } });
        assert.strictEqual(items, 2);
        assert.strictEqual(text, 'watchA streamchatA room');
    });
    done();
})();
