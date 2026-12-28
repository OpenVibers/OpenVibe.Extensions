'use strict';
/**
 * How a note goes out (workbench/lib/sync.js and the panel's side of it, workbench/panel/shared.js): once, with what was
 * written while it was on its way, later when it could not, never after it was deleted, never for another account.
 */
const assert = require('assert');
const { create, unsent, lost, unconfirmed, outgoing } = require('../workbench/lib/sync');
const { check, done } = require('./helpers/harness');

function world() {
    const notes = new Map(), sent = [], w = { notes, sent, as: [], account: 'usr_ada', fail: null, during: null };
    const cloud = {
        account: async () => w.account,
        save: async (id, note, revision, as) => { sent.push(['save', id, note.text, revision]); w.as.push(as); if (w.during) await w.during(); if (w.fail) throw w.fail; return { id, revision: (revision || 0) + 1 }; },
        addPicture: async (id, pic) => { sent.push(['picture', id, pic]); if (w.fail) throw w.fail; },
        remove: async (id) => { sent.push(['remove', id]); },
    };
    w.sync = create({ cloud, get: async (id) => notes.get(id), all: async () => [...notes.values()], patch: async (id, fn) => fn(notes.get(id)), picture: async (id) => (w.missing && w.missing.has(id) ? undefined : { id }), wait: (fn) => { w.waiting = fn; } });
    w.add = (id, more) => { notes.set(id, { id, text: 'a', want: '', use: '', page: { url: 'https://openvibe.live/' }, marks: [], pictures: [], edit: 1, ...more }); return notes.get(id); };
    return w;
}
const err = (code, more) => Object.assign(new Error(code), { code }, more);
const tick = () => new Promise((r) => setImmediate(r));
async function until(what, fn) { for (let i = 0; i < 200; i++) { if (await fn()) return; await tick(); } throw new Error(`never: ${what}`); }

/** Codes as far as keeping goes: what it has, and every answer held until the test lets it go. */
function codes() {
    const c = { notes: new Map(), comments: new Map(), held: [], asked: [], hold: false, account: 'usr_ada' };
    const later = (what) => (c.hold === true || c.hold === what ? new Promise((r) => c.held.push(r)) : null);
    c.api = {
        account: async () => c.account || null,
        me: async () => { if (c.me) throw c.me; return { subject: 'usr_ada', name: 'Ada', owner: !!c.owner }; },
        save: async (id, note, revision, as) => { c.asked.push(['save', id, as]); await later('save'); const old = c.notes.get(id); c.notes.set(id, { note, pictures: old ? old.pictures : new Set(), revision: (old ? old.revision : 0) + 1 }); if (c.lose) { c.lose = false; throw err('offline'); } return { id, revision: c.notes.get(id).revision }; },
        addPicture: async (id, pic) => { c.asked.push(['picture', id, pic]); await later('picture'); c.notes.get(id).pictures.add(pic); },
        remove: async (id) => { c.asked.push(['remove', id]); if (!c.notes.delete(id)) throw err('refused', { status: 404 }); },
        removePicture: async (id, pic) => { c.asked.push(['removePicture', id, pic]); if (!c.notes.has(id)) throw err('refused', { status: 404 }); c.notes.get(id).pictures.delete(pic); },
        comment: async (id, text) => { c.asked.push(['comment', id, text]); await later('comment'); c.comments.set(id, [...(c.comments.get(id) || []), { author: { name: 'Ada' }, at: '2026-12-26T20:00:00.000Z', text }]); return {}; },
        read: async (id) => ({ id, status: 'open', comments: c.comments.get(id) || [], ...((c.notes.get(id) || {}).revision ? { revision: c.notes.get(id).revision } : {}), ...c.more }),
        send: async (id, read, text) => { c.asked.push(['send', id, read, text]); await later('send'); if (c.moved) throw err('changed', { revision: 9 }); return { id, status: c.goes || 'sent' }; },
        approve: async (id, read) => { c.asked.push(['approve', id, read]); return { id, status: 'sent' }; },
        list: async () => ({ notes: [{ ...c.more, id: 'b', marks: 0, comments: 0 }], next: null }), filters: async () => ({ sites: [], people: [] }),
        back: async (id) => { c.asked.push(['back', id]); return { id, status: 'open' }; },
    };
    c.go = () => { while (c.held.length) c.held.shift()(); };
    return c;
}
/** The panel's shared side (workbench/panel/shared.js) on a stand-in for Codes and for this device's keeping. */
function panel(c, kept, missing = new Set(), said = [], went = []) {
    const root = { OVWbFiles: require('../workbench/lib/files'), OVPlatform: { createPlatform: () => ({}) }, OVConfig: {}, OVAuth: { createAuth: () => ({}) }, OVWbCloud: { create: () => c.api }, OVWbSync: require('../workbench/lib/sync'), fetch: () => { throw new Error('nothing is asked here but the stand-in'); } };
    globalThis.self = root; delete require.cache[require.resolve('../workbench/panel/shared.js')]; require('../workbench/panel/shared.js');
    const h = (tag, attrs, ...kids) => ({ tag, attrs, kids: kids.flat(Infinity) });
    const keep = { get: async (id) => kept.get(id), list: async () => [...kept.values()], put: async (n) => { kept.set(n.id, n); }, picture: async (id) => (missing.has(id) ? undefined : { id }) };
    return root.OVWbShared.create({ ext: {}, h, icon: () => null, iconButton: () => null, plural: (n, one) => `${n} ${one}`, say: (t) => said.push(t), draw: () => {}, keep, live: () => null, openOwn: async () => {}, go: async (n) => { went.push(n); }, shown: () => {}, where: () => null });
}
const find = (v, ok) => { if (!v || typeof v !== 'object') return null; if (Array.isArray(v)) { for (const x of v) { const f = find(x, ok); if (f) return f; } return null; } return ok(v) ? v : find(v.kids, ok); };
const words = (v) => (v == null || typeof v !== 'object' ? (v == null || v === false ? '' : String(v)) : Array.isArray(v) ? v.map(words).join('') : words(v.kids));
const note = (id, more) => ({ id, at: '2026-12-26T20:00:00.000Z', text: 'a', want: '', use: '', page: { url: 'https://openvibe.live/' }, marks: [], pictures: [], edit: 1, ...more });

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

    // Sending to our agents: what goes is what the person had before them, and one press is one press.
    const OURS = { may_send: true, may_change: true, sends_at_once: true, started: false, repository: 'OpenVibers/OpenVibe.MediaHub', pictures_version: 'v1' };
    const press = (v, label) => { const b = find(v, (x) => x.tag === 'button' && words(x) === label); assert.ok(b, `no "${label}" in: ${words(v)}`); return b.attrs.onclick(); };
    await check('one\'s own note goes to the agents only after its last words and pictures are out, and once', async () => {
        const c = codes(), n = note('a', { pictures: [{ id: 'p1', name: 'x' }] }), kept = new Map([['a', n]]), said = [], shared = panel(c, kept, new Set(), said);
        c.more = OURS; await shared.connect(); await until('it is out', () => n.revision && !unsent(n));
        shared.under(n); await until('it was read', () => /Send to our agents/.test(words(shared.under(n))));
        n.text = 'b'; n.edit++; c.hold = 'send';
        press(shared.under(n), 'Send to our agents'); press(shared.under(n), 'One moment…');
        await until('it is asked', () => c.held.length); assert.ok(!unsent(n), 'the last words went first');
        c.hold = false; c.go(); await until('it is said', () => said.length);
        assert.deepStrictEqual(c.asked.filter((x) => x[0] === 'send'), [['send', 'a', { revision: 2, comments: 0, pictures: 'v1' }, '']]);
        assert.match(said[0], /^Sent\./);
        // Words that could not go out: nothing is sent to the agents without them.
        n.text = 'c'; n.edit++; const save = c.api.save; c.api.save = async () => { throw err('offline'); };
        await until('free again', () => /Send to our agents/.test(words(shared.under(n)))); await press(shared.under(n), 'Send to our agents');
        assert.strictEqual(c.asked.filter((x) => x[0] === 'send').length, 1); c.api.save = save;
    });
    await check('the owner lets somebody else\'s note go as they read it; changed meanwhile, it is read again', async () => {
        const c = codes(), said = [], shared = panel(c, new Map(), new Set(), said); c.owner = true; await shared.connect();
        c.notes.set('b', { revision: 3 }); c.more = { ...OURS, may_change: true, status: 'waiting', title: 'B', site: 'openvibe.live', url: 'https://openvibe.live/', created_at: '2026-12-26T20:00:00.000Z', author: { subject: 'usr_bob', name: 'Bob' }, note: note('b'), pictures: [] };
        const open = async () => { shared.leave(); shared.list(); await until('the list', () => find(shared.list(), (x) => x.attrs && x.attrs.class === 'wb-open')); await find(shared.list(), (x) => x.attrs && x.attrs.class === 'wb-open').attrs.onclick(); };
        await open(); await press(shared.other(), 'Let it go to our agents');
        assert.deepStrictEqual(c.asked.pop(), ['approve', 'b', { revision: 3, comments: 0, pictures: 'v1' }]);
        await press(shared.other(), 'Do not send it'); assert.deepStrictEqual(c.asked.pop(), ['back', 'b']);
        c.more = { ...c.more, status: 'open' }; await open(); c.moved = true; await press(shared.other(), 'Send to our agents');
        assert.match(said.pop(), /changed since you opened it/);
        for (const [more, has, not] of [[{ status: 'working' }, 'An agent is working on it', 'Send'], [{ repository: null }, 'is not ours', 'Send'], [{ status: 'question', started: true }, 'Your answer to the agents', 'Let it go'], [{ status: 'question' }, 'Send the answer', 'Send to our agents'], [{ may_send: undefined }, 'Comments', 'Our agents'],
            [{ pull_request: 'https://github.com/OpenVibers/OpenVibe.Live/pull/1' }, 'The pull request', 'x x'], [{ pull_request: 'https://evil.example/pull/1' }, 'Our agents', 'The pull request']]) {
            const was = c.more; c.more = { ...was, ...more }; await open(); const t = words(shared.other()); c.more = was;
            assert.ok(t.includes(has) && !t.includes(not), `${JSON.stringify(more)}: ${t}`);
        }
    });

    await check("somebody else's note opens its page, and shows the files it most likely comes from only when Codes sends them", async () => {
        const c = codes(), went = [], shared = panel(c, new Map(), new Set(), [], went); await shared.connect();
        const page = { url: 'https://openvibe.live/channel/ada' }, marks = [{ id: 'm1', n: 1, kind: 'element', words: '', on: { name: 'span.live-tab-uptime', selector: 'span.live-tab-uptime' } }];
        c.more = { ...OURS, title: 'B', site: 'openvibe.live', url: page.url, created_at: '2026-12-26T20:00:00.000Z', author: { subject: 'usr_bob', name: 'Bob' }, note: { text: 'B', page, marks }, pictures: [] };
        const open = async () => { shared.leave(); await until('the list', () => find(shared.list(), (x) => x.attrs && x.attrs.class === 'wb-open')); await find(shared.list(), (x) => x.attrs && x.attrs.class === 'wb-open').attrs.onclick(); };
        await open();
        assert.strictEqual(went.length, 1); assert.deepStrictEqual(went[0].note, { text: 'B', page, marks }, 'its page and its marks, as Codes keeps them');
        assert.ok(!find(shared.other(), (x) => x.attrs && x.attrs.class === 'wb-files'), 'no files sent, none shown');
        c.more = { ...c.more, found: { repository: 'OpenVibers/OpenVibe.Live', files: [{ repository: 'OpenVibers/OpenVibe.Live', file: 'public/js/app-channel.js', line: 3, why: 'class "live-tab-uptime"' }] } };
        await open();
        const link = find(shared.other(), (x) => x.tag === 'a' && /git\.openvibe\.codes/.test(x.attrs.href));
        assert.strictEqual(link.attrs.href, 'https://git.openvibe.codes/OpenVibers/OpenVibe.Live/blob?path=public%2Fjs%2Fapp-channel.js#L3');
        assert.ok(words(link).includes('OpenVibe.Live public/js/app-channel.js:3') && words(link).includes('class "live-tab-uptime"'));
    });

    // Deleted here while it was on its way: it does not stay at Codes for the whole staff.
    await check('a note deleted while its first save is on its way is deleted at Codes too', async () => {
        const c = codes(), kept = new Map([['a', note('a')]]), shared = panel(c, kept);
        c.hold = true; const connected = shared.connect();
        await until('the save is asked', () => c.held.length === 1);
        const listed = { ...kept.get('a') };   // the list was read before the answer came
        const gone = shared.remove(listed); c.hold = false; c.go(); await gone; kept.delete('a'); await connected;
        assert.ok(!c.notes.has('a'), 'the deleted note is still at Codes');
    });
    await check('pictures deleted while one of them is on its way do not stay at Codes', async () => {
        const c = codes(), n = note('a', { pictures: [{ id: 'p1', name: 'x' }, { id: 'p2', name: 'y' }] }), kept = new Map([['a', n]]), shared = panel(c, kept);
        c.hold = 'picture'; const connected = shared.connect();
        await until('the first picture is on its way', () => c.held.length === 1);
        const all = [...n.pictures].map(async (p) => { await shared.removePicture(n, p); n.pictures = n.pictures.filter((x) => x.id !== p.id); });
        c.hold = false; c.go(); await Promise.all(all); await connected;
        assert.deepStrictEqual([...c.notes.get('a').pictures], [], 'a deleted picture is still at Codes');
        assert.ok(!c.asked.some((x) => x[0] === 'picture' && x[2] === 'p2'), 'a picture deleted before its turn was sent');
    });
    await check('kept by Codes but its answer lost: deleted here, it is deleted at Codes too', async () => {
        const c = codes(), kept = new Map([['a', note('a', { pictures: [{ id: 'p1', name: 'x' }] })]]), shared = panel(c, kept);
        c.lose = true; await shared.connect();
        assert.ok(c.notes.has('a') && !kept.get('a').revision, 'the stand-in kept it and the answer was lost');
        await shared.remove(kept.get('a'));
        assert.ok(!c.notes.has('a'), 'the note whose answer was lost is still at Codes');
        await shared.remove(note('never'));
        assert.ok(!c.asked.some((x) => x[1] === 'never'), 'a note that never went out is asked of Codes');
    });
    await check('a deleted note is not sent again by a later push', async () => {
        const w = world(); w.add('a', { revision: 1, sentEdit: 0 });
        await w.sync.remove('a'); w.notes.delete('a'); w.add('a', { revision: 1, sentEdit: 0 });
        assert.strictEqual(await w.sync.push('a'), 'nothing'); assert.deepStrictEqual(w.sent, [['remove', 'a']]);
    });

    // Born before this change: the notes of step 1 were kept "only in this browser".
    await check('a note kept before notes were shared stays on this device until it is changed', async () => {
        const c = codes(), old = note('old', { edit: undefined }), kept = new Map([['old', old]]), shared = panel(c, kept);
        await shared.connect();
        assert.deepStrictEqual(c.asked, [], 'an old note went out by itself');
        assert.ok(!/The staff can see it/.test(words(shared.line(old))), 'an old note is said to be shared');
        shared.changed(old); assert.ok(unsent(old), 'changed, it goes out');
    });

    // Another account signed in on this browser: a note goes out only for the account it was written for.
    await check("a note written for one account does not go out as another's", async () => {
        const c = codes(); c.account = 'usr_bob';
        const kept = new Map([['a', note('a', { by: 'usr_ada' })], ['b', note('b')]]), shared = panel(c, kept);
        await shared.connect();
        assert.deepStrictEqual(c.asked.map((x) => x[1]), ['b'], "Ada's note went out as Bob's");
        assert.strictEqual(kept.get('b').by, 'usr_bob');
        assert.ok(/another account/.test(words(shared.line(kept.get('a')))));
    });
    await check('the token that would carry it is checked: for another account nothing is asked', async () => {
        const { create: cloudOf } = require('../workbench/lib/cloud');
        const token = (sub) => `x.${Buffer.from(JSON.stringify({ sub, scope: 'dock workbench' })).toString('base64url')}.y`;
        let now = token('usr_bob'), asked = 0;
        const cloud = cloudOf({ auth: { accessToken: async () => now }, fetch: async () => { asked++; return { ok: true, json: async () => ({ id: 'a', revision: 1 }) }; } });
        assert.strictEqual(await cloud.account(), 'usr_bob');
        await assert.rejects(cloud.save('a', {}, undefined, 'usr_ada'), (e) => e.code === 'other_account');
        await assert.rejects(cloud.addPicture('a', 'p1', 'x', new Blob(['x'], { type: 'image/webp' }), 'usr_ada'), (e) => e.code === 'other_account');
        assert.strictEqual(asked, 0);
        now = token('usr_ada'); await cloud.save('a', {}, undefined, 'usr_ada'); assert.strictEqual(asked, 1);
    });

    // An answer that comes late: what was typed meanwhile is not lost, and what is on its way is not sent twice.
    await check('a comment typed while the first one is on its way stays in the field when the first answer comes', async () => {
        const c = codes(), own = note('a', { revision: 1, sentEdit: 1, by: 'usr_ada' }), shared = panel(c, new Map([['a', own]]));
        c.account = 'usr_ada'; await shared.connect();
        const field = () => find(shared.under(own), (x) => x.tag === 'textarea'), knob = () => find(shared.under(own), (x) => x.tag === 'button' && /Comment|Sending/.test(words(x)));
        const type = (t) => field().attrs.oninput({ target: { value: t } }), press = () => knob().attrs.onclick({ currentTarget: {} });
        c.hold = 'comment'; type('first'); const first = press();
        await until('the first comment is on its way', () => c.held.length === 1);
        const twice = press();   // the panel was drawn again meanwhile: a new button under the same hands
        type('second');
        c.hold = false; c.go(); await first; await twice;
        assert.deepStrictEqual(c.asked.filter((x) => x[0] === 'comment'), [['comment', 'a', 'first']], 'the comment went out twice');
        assert.strictEqual(field().attrs.value, 'second', 'the newer words were cleared by the first answer');
        assert.ok(/first/.test(words(shared.under(own))) && !knob().attrs.disabled);
    });

    // An error or an absence read as "done": a picture that is not on this device never arrived anywhere.
    await check('a picture gone from this device is not marked as sent, and goes out when it is found again', async () => {
        const w = world(); w.missing = new Set(['p1']);
        const n = w.add('a', { pictures: [{ id: 'p1', name: 'x' }, { id: 'p2', name: 'y' }] });
        await w.sync.push('a');
        assert.deepStrictEqual(w.sent.filter((s) => s[0] === 'picture').map((s) => s[2]), ['p2']);
        assert.ok(!n.pictures[0].sent, 'a picture that was never uploaded is marked as sent');
        assert.deepStrictEqual(lost(n).map((p) => p.id), ['p1']); assert.ok(!unsent(n), 'it waits forever for a picture that is not there');
        w.missing.clear(); n.edit++; await w.sync.push('a');
        assert.ok(n.pictures[0].sent && !n.pictures[0].lost && !lost(n).length);
        const c = codes(), m = note('b', { pictures: [{ id: 'p1', name: 'x' }] }), shared = panel(c, new Map([['b', m]]), new Set(['p1']));
        await shared.connect();
        assert.ok(!c.asked.some((x) => x[0] === 'picture'), 'a missing picture was asked of Codes');
        const said = words(shared.line(m)); assert.ok(/not 1 picture/.test(said) && !/^The staff can see it\.$/.test(said), said);
    });

    // An answer lost on the first save: Codes may have it for this account, so it is this account's for good.
    await check('a first save whose answer was lost keeps its writer, and does not go out for the next account', async () => {
        const c = codes(); c.account = 'usr_ada'; c.lose = true;
        const kept = new Map([['a', note('a')]]), shared = panel(c, kept);
        await shared.connect();
        assert.ok(c.notes.has('a') && !kept.get('a').revision, 'the stand-in kept it and the answer was lost');
        assert.strictEqual(kept.get('a').by, 'usr_ada', 'the writer was not kept when the answer was lost');
        c.account = 'usr_bob'; await shared.connect();
        assert.deepStrictEqual(c.asked.filter((x) => x[0] === 'save'), [['save', 'a', 'usr_ada']], "Ada's note went out as Bob's");
        assert.ok(/another account/.test(words(shared.line(kept.get('a')))));
    });

    // Nobody can say which account is signed in: a note with no writer yet waits for one, it does not go out for nobody.
    await check('unverified-first-writer-refused: without a verified account a first save is not asked', async () => {
        const w = world(); w.account = null; const n = w.add('a', { pictures: [{ id: 'p1', name: 'x' }] });
        assert.strictEqual(await w.sync.push('a'), 'unbound');
        assert.deepStrictEqual(w.sent, [], 'a note went out with no writer');
        assert.ok(!n.by && !n.out && !n.revision && unsent(n), 'it is not kept here for the next account');
        w.account = 'usr_ada'; await w.sync.push('a');
        assert.deepStrictEqual(w.as, ['usr_ada']); assert.strictEqual(n.by, 'usr_ada'); assert.ok(!unsent(n));
        const c = codes(); c.account = null;
        const kept = new Map([['b', note('b')]]), shared = panel(c, kept);
        await shared.connect();
        assert.deepStrictEqual(c.asked, [], 'the panel sent a note with no writer');
        const said = words(shared.line(kept.get('b'))); assert.ok(/which account/.test(said) && !/Going out|staff can see/.test(said), said);
    });

    // Asked of Codes, no answer, then gone from here: whether the staff can see it is not known, and not said either way.
    await check('a picture on its way when it went from this device is unconfirmed, not "not seen"', async () => {
        const w = world(); w.missing = new Set(['p1']);
        const n = w.add('a', { revision: 1, sentEdit: 1, by: 'usr_ada', pictures: [{ id: 'p1', name: 'x', out: true }, { id: 'p2', name: 'y' }] });
        await w.sync.push('a');
        assert.ok(!n.pictures[0].sent && !unsent(n));
        assert.deepStrictEqual(lost(n), [], 'a picture that may have arrived is said to be lost');
        assert.deepStrictEqual(unconfirmed(n).map((p) => p.id), ['p1']);
        const c = codes(), m = note('b', { revision: 1, sentEdit: 1, by: 'usr_ada', pictures: [{ id: 'p1', name: 'x', out: true }] });
        c.notes.set('b', { note: {}, pictures: new Set(), revision: 1 });
        const shared = panel(c, new Map([['b', m]]), new Set(['p1']));
        await shared.connect();
        const said = words(shared.line(m)); assert.ok(/may or may not have arrived/.test(said) && !/but not 1 picture/.test(said), said);
        const both = note('d', { revision: 1, sentEdit: 1, by: 'usr_ada', pictures: [{ id: 'p1', name: 'x', out: true, lost: true }, { id: 'p3', name: 'z', lost: true }] });
        const two = words(shared.line(both)); assert.ok(/but not 1 picture/.test(two) && /1 more picture may or may not/.test(two), two);
    });

    // An answer that is not one of the known troubles is said, not taken for "still asking".
    await check('Codes without the shared notes yet: the panel says so and offers to try again', async () => {
        const c = codes(); c.me = err('refused', { status: 404 }); c.me.message = 'OpenVibe.Codes refused it (404).';
        const shared = panel(c, new Map());
        assert.strictEqual(await shared.connect(), false);
        const said = words(shared.list());
        assert.ok(/refused it \(404\)/.test(said) && /Try again/.test(said) && !/Asking who you are/.test(said), said);
    });
    done();
})();
