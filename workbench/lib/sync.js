/*
 * Notes go out by themselves: kept on this device first, sent when the person is signed in and Codes answers, tried again
 * later when not. A note counts its edits; the count that was sent is written beside it, so an edit made while a note is
 * on its way goes out next, and nothing is sent twice for nothing.
 *
 *   OVWbSync.create({ cloud, get, all, patch, picture, wait }) → { push(id), later(id), all() }
 *     get(id) → the note as it is now · all() → every note · patch(id, fn) changes it where it lives · picture(id) → a Blob
 *   OVWbSync.unsent(note)  → is there something of it that nobody else has?
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbSync = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const unsent = (n) => !n.foreign && (!n.revision || (n.edit || 0) !== n.sentEdit || (n.pictures || []).some((p) => !p.sent));
    /** What Codes keeps of a note: the note, not this device's bookkeeping. */
    const outgoing = (n) => ({ at: n.at, text: n.text, want: n.want, use: n.use, page: n.page, marks: n.marks });

    function create({ cloud, get, all, patch, picture, wait = (fn, ms) => setTimeout(fn, ms) }) {
        const busy = new Map(), again = new Set(), timers = new Set();
        async function send(id) {
            const n = await get(id);
            if (!n || !unsent(n) || !n.page) return 'nothing';
            if (!n.revision || (n.edit || 0) !== n.sentEdit) {
                const edit = n.edit || 0, r = await cloud.save(id, outgoing(n), n.revision);
                await patch(id, (x) => { x.revision = r.revision; x.sentEdit = edit; delete x.conflict; });
            }
            for (const p of n.pictures || []) {
                if (p.sent) continue;
                const blob = await picture(p.id);
                if (blob) await cloud.addPicture(id, p.id, p.name, blob);
                await patch(id, (x) => { const y = (x.pictures || []).find((q) => q.id === p.id); if (y) y.sent = true; });
            }
            return 'sent';
        }
        /** One at a time for a note; asked for again meanwhile, it runs once more. */
        function push(id) {
            if (busy.has(id)) { again.add(id); return busy.get(id); }
            const p = send(id).catch(async (e) => { if (e.code === 'changed') await patch(id, (x) => { x.conflict = e.revision || true; }); throw e; })
                .finally(() => { busy.delete(id); if (again.delete(id)) later(id); });
            busy.set(id, p);
            return p;
        }
        function later(id, ms = 1500) { if (timers.has(id)) return; timers.add(id); wait(() => { timers.delete(id); push(id).catch(() => {}); }, ms); }
        async function everything() {
            for (const n of await all()) {
                if (!unsent(n) || n.conflict) continue;
                try { await push(n.id); } catch (e) { if (['signed_out', 'not_staff', 'offline'].includes(e.code)) return e.code; }
            }
            return 'sent';
        }
        return { push, later, all: everything };
    }
    return { create, unsent, outgoing };
});
