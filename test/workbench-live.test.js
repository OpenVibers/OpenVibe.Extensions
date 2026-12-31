'use strict';
/**
 * The live link (workbench/panel/live.js) without a browser: the real module with stubs for Codes, the tab, the page
 * and the camera, each answered by hand, so a press, a late answer and a site change land exactly in between.
 */
const assert = require('assert');
const { check, done } = require('./helpers/harness');

globalThis.self = globalThis;
self.OVWbScrub = require('../workbench/lib/scrub');
require('../workbench/panel/live.js');

const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)); };
const later = () => { let ok, no; const p = new Promise((a, b) => { ok = a; no = b; }); return { p, ok, no }; };
const h = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter((k) => k != null && k !== false) });
const all = (n, out = []) => { if (n && typeof n === 'object') { out.push(n); n.kids.forEach((k) => all(k, out)); } return out; };
const text = (n) => (typeof n === 'string' ? n : n && n.kids ? n.kids.map(text).join('') : '');
const blob = (what) => new Blob([what], { type: 'image/webp' });

/** One panel with a live link on a tab that shows `url`; every answer from Codes, the camera and the page waits for the test. */
async function rig(url) {
    const tab = { url }, calls = [], polls = [], shots = [], describes = [];
    let page = { url: self.OVWbScrub.url(url) };
    const cloud = {
        link: async () => ({ id: 'lv_1', expires_at: new Date(Date.now() + 30 * 60000).toISOString(), beat_ms: 20000, joined: true }),
        beat: async () => ({}),
        unlink: async () => ({}),
        asks: () => { const d = later(); polls.push(d); return d.p; },
        reply: async (id, ask, body) => { calls.push({ what: 'reply', ask, body }); return { ask }; },
        showPicture: async (id, ask, b) => { calls.push({ what: 'picture', ask, sent: await b.text() }); return { ask }; },
    };
    const ext = { tabs: { get: async () => ({ url: tab.url }) } };
    const shoot = { take: () => { const d = later(); shots.push(d); return d.p; } };
    const ask = (what) => { if (what !== 'describe') return Promise.resolve({ list: [] }); const d = later(); describes.push(d); return d.p; };
    const marks = () => [{ n: 1, id: 'm1' }];
    const live = self.OVWbLive.create({ ext, h, cloud, tabId: 7, ask, shoot, say: () => {}, draw: () => {}, page: () => page, here: () => true, marks });
    const note = { id: 'nt_1', revision: 1 };
    const view = () => all(live.view(note, true));
    const press = async (label) => { const b = view().find((n) => n.tag === 'button' && text(n) === label); assert.ok(b, `a "${label}" button is there`); b.attrs.onclick(); await flush(); };
    const asks = async (...events) => { polls.shift().ok({ events, after: events.length }); await flush(); };
    /** The tab goes to another address: it begins to load, then the panel is joined to the new page. */
    const go = async (to) => { tab.url = to; await live.moved({ status: 'loading', url: to }); page = { url: self.OVWbScrub.url(to) }; live.seen(); await flush(); };
    await press('Let an agent join this tab'); await flush();
    assert.ok(live.on, 'the link runs');
    return { live, calls, shots, describes, view, press, asks, go, pictures: () => calls.filter((c) => c.what === 'picture') };
}

(async () => {
    await check('a picture of the first site that waited for "Send this" is not offered, nor sent, once the agent may see another site', async () => {
        const r = await rig('https://a.example/one');
        await r.asks({ kind: 'ask', ask: { id: 'ask_1', kind: 'picture' } });
        r.shots.shift().ok({ blob: blob('site A') }); await flush();
        assert.ok(r.view().some((n) => n.tag === 'img'), 'the first picture waits for a press');
        await r.go('https://b.example/two');
        await r.press('Let it see this site');
        assert.ok(!r.view().some((n) => n.tag === 'img'), 'the picture of site A is not shown as the one the agent gets');
        assert.strictEqual(r.shots.length, 1, 'a fresh picture of site B is taken for the open ask');
        r.shots.shift().ok({ blob: blob('site B') }); await flush();
        assert.strictEqual(r.pictures().length, 0, 'the first picture of site B waits for a press too');
        await r.press('Send this');
        assert.deepStrictEqual(r.pictures().map((c) => c.sent), ['site B'], 'what goes is the picture of site B the person saw');
        r.live.end('done');
    });

    await check('a picture taken while the tab went to another site and was let in there does not count as that site\'s first press', async () => {
        const r = await rig('https://a.example/one');
        await r.asks({ kind: 'ask', ask: { id: 'ask_1', kind: 'picture' } });
        r.shots.shift().ok({ blob: blob('A 1') }); await flush();
        await r.press('Send this');                                  // site A: later pictures go by themselves
        await r.asks({ kind: 'ask', ask: { id: 'ask_2', kind: 'picture' } });
        const slow = r.shots.shift();                                // the camera is slow...
        await r.go('https://b.example/two');                         // ...the tab goes to B and the person lets the agent see it
        await r.press('Let it see this site');
        slow.ok({ blob: blob('A 2') }); await flush();
        assert.ok(!r.view().some((n) => n.tag === 'img' && n.attrs.alt === 'The picture the agent would get'), 'the late picture of A is not offered as B\'s first');
        assert.deepStrictEqual(r.pictures().map((c) => c.sent), ['A 1'], 'nothing more went');
        r.live.end('done');
    });

    await check('"Do not send" while the picture is still being taken: the picture does not go after all', async () => {
        const r = await rig('https://a.example/one');
        await r.asks({ kind: 'ask', ask: { id: 'ask_1', kind: 'picture' } });
        r.shots.shift().ok({ blob: blob('first') }); await flush();
        await r.press('Send this');
        await r.asks({ kind: 'ask', ask: { id: 'ask_2', kind: 'picture' } });
        const slow = r.shots.shift();
        await r.press('Do not send');
        slow.ok({ blob: blob('second') }); await flush();
        assert.deepStrictEqual(r.pictures().map((c) => c.ask), ['ask_1'], 'only the first picture went');
        assert.deepStrictEqual(r.calls.filter((c) => c.what === 'reply').map((c) => [c.ask, c.body]), [['ask_2', { declined: true }]]);
        r.live.end('done');
    });

    await check('"Do not show it" while the mark is being read: the description does not go after all', async () => {
        const r = await rig('https://a.example/one');
        await r.asks({ kind: 'ask', ask: { id: 'ask_1', kind: 'element', mark: 1 } });
        assert.strictEqual(r.describes.length, 1);
        await r.press('Do not show it');
        r.describes.shift().ok({ on: { tag: 'button', text: 'Pay' } }); await flush();
        assert.deepStrictEqual(r.calls.map((c) => c.body), [{ declined: true }], 'one answer: no');
        r.live.end('done');
    });

    await check('a double press sends one picture and one answer', async () => {
        const r = await rig('https://a.example/one');
        await r.asks({ kind: 'ask', ask: { id: 'ask_1', kind: 'picture' } }, { kind: 'ask', ask: { id: 'ask_2', kind: 'question', text: 'Which one?' } });
        r.shots.shift().ok({ blob: blob('first') }); await flush();
        const send = r.view().find((n) => n.tag === 'button' && text(n) === 'Send this'), box = r.view().find((n) => n.tag === 'textarea');
        box.attrs.oninput({ target: { value: 'The red one' } });
        const answer = r.view().find((n) => n.tag === 'button' && text(n) === 'Answer');
        send.attrs.onclick(); send.attrs.onclick(); answer.attrs.onclick(); answer.attrs.onclick(); await flush();
        assert.strictEqual(r.pictures().length, 1, 'one picture');
        assert.strictEqual(r.calls.filter((c) => c.what === 'reply').length, 1, 'one answer');
        r.live.end('done');
    });

    done();
})();
