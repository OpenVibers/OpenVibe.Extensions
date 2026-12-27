'use strict';
/** How a note goes out (workbench/lib/sync.js): once, with what was written while it was on its way, and later when it could not. */
const assert = require('assert');
const { create, unsent, outgoing } = require('../workbench/lib/sync');
const { check, done } = require('./helpers/harness');

function world() {
    const notes = new Map(), sent = [], w = { notes, sent, fail: null, during: null };
    const cloud = {
        save: async (id, note, revision) => { sent.push(['save', id, note.text, revision]); if (w.during) await w.during(); if (w.fail) throw w.fail; return { id, revision: (revision || 0) + 1 }; },
        addPicture: async (id, pic) => { sent.push(['picture', id, pic]); if (w.fail) throw w.fail; },
    };
    w.sync = create({ cloud, get: async (id) => notes.get(id), all: async () => [...notes.values()], patch: async (id, fn) => fn(notes.get(id)), picture: async (id) => ({ id }), wait: (fn) => { w.waiting = fn; } });
    w.add = (id, more) => { notes.set(id, { id, text: 'a', want: '', use: '', page: { url: 'https://openvibe.live/' }, marks: [], pictures: [], edit: 1, ...more }); return notes.get(id); };
    return w;
}
const err = (code, more) => Object.assign(new Error(code), { code }, more);

(async () => {
    await check('a new note goes out with its pictures, and only once', async () => {
        const w = world(), n = w.add('a', { pictures: [{ id: 'p1', name: 'x' }, { id: 'p2', name: 'y' }] });
        assert.ok(unsent(n)); await w.sync.push('a');
        assert.deepStrictEqual(w.sent, [['save', 'a', 'a', undefined], ['picture', 'a', 'p1'], ['picture', 'a', 'p2']]);
        assert.ok(!unsent(n)); assert.strictEqual(await w.sync.push('a'), 'nothing'); assert.strictEqual(w.sent.length, 3);
    });
    await check('what is written while it is on its way goes out next', async () => {
        const w = world(), n = w.add('a');
        w.during = async () => { w.during = null; n.text = 'b'; n.edit++; w.sync.push('a').catch(() => {}); };
        await w.sync.push('a'); assert.ok(unsent(n), 'the later words are not marked as sent');
        await w.waiting(); await new Promise((r) => setImmediate(r));
        assert.deepStrictEqual(w.sent.map((s) => [s[2], s[3]]), [['a', undefined], ['b', 1]]); assert.ok(!unsent(n));
    });
    await check('no answer or no sign-in: everything stays, the rest is not tried, and it goes out later', async () => {
        const w = world(); w.add('a'); w.add('b'); w.fail = err('offline');
        assert.strictEqual(await w.sync.all(), 'offline'); assert.strictEqual(w.sent.length, 1);
        w.fail = null; assert.strictEqual(await w.sync.all(), 'sent'); assert.ok(![...w.notes.values()].some(unsent));
    });
    await check('a picture that did not arrive is sent again, the note is not', async () => {
        const w = world(), n = w.add('a', { pictures: [{ id: 'p1', name: 'x' }], revision: 1, sentEdit: 1 });
        w.fail = err('offline'); await assert.rejects(w.sync.push('a')); w.fail = null; await w.sync.push('a');
        assert.deepStrictEqual(w.sent.map((s) => s[0]), ['picture', 'picture']); assert.ok(!unsent(n));
    });
    await check('changed somewhere else: it waits for its writer and is not sent over the other one', async () => {
        const w = world(), n = w.add('a', { revision: 2, sentEdit: 0 }); w.fail = err('changed', { revision: 5 });
        await assert.rejects(w.sync.push('a')); assert.strictEqual(n.conflict, 5); w.fail = null;
        await w.sync.all(); assert.strictEqual(w.sent.length, 1);
    });
    await check("only the note goes out, not this device's bookkeeping", () => {
        assert.deepStrictEqual(Object.keys(outgoing({ at: 1, text: 'a', want: '', use: '', page: {}, marks: [], id: 'x', edit: 3, high: 2, copied: 'now', pictures: [] })), ['at', 'text', 'want', 'use', 'page', 'marks']);
    });
    done();
})();
