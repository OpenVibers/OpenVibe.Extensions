/*
 * Notes go out by themselves: kept on this device first, sent when the person is signed in and Codes answers, tried again
 * later when not. A note counts its edits; the count that was sent is written beside it, so an edit made while a note is
 * on its way goes out next, and nothing is sent twice for nothing.
 *
 *   OVWbSync.create({ cloud, get, all, patch, picture, wait }) → { push(id), later(id), all(), remove(id), removePicture(id, pic) }
 *     get(id) → the note as it is now · all() → every note · patch(id, fn) changes it where it lives · picture(id) → a Blob
 *   OVWbSync.unsent(note)  → is there something of it that nobody else has (and that can still go out)?
 *   OVWbSync.lost(note)    → its pictures that are gone from this device before they went out (marked `lost`, never `sent`)
 *   OVWbSync.unconfirmed(note) → its pictures that were on their way, with no answer, when they went from this device:
 *                            Codes may or may not have them, so nobody can say either way
 *
 * A note kept before notes went out (it has no count of edits) stays on this device until it is changed. A note belongs
 * to the account it was written or first sent for (`by`, kept before the first request leaves, so a lost answer does not
 * leave it unbound) and goes out for no other; while nobody can say which account is signed in, a note that has no writer
 * yet does not go out at all (`unbound`). Deleted here, nothing more of it goes
 * out, and what is on its way is let arrive and then deleted at Codes too.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbSync = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const unsent = (n) => !n.foreign && n.edit !== undefined && (!n.revision || n.edit !== n.sentEdit || (n.pictures || []).some((p) => !p.sent && !p.lost));
    /** Pictures of the note that are no longer on this device and never arrived at Codes: nobody else can see them. */
    const lost = (n) => (n.pictures || []).filter((p) => p.lost && !p.sent && !p.out);
    /** Pictures that were asked of Codes once, whose answer never came, and that are gone from this device since. */
    const unconfirmed = (n) => (n.pictures || []).filter((p) => p.lost && !p.sent && p.out);
    /** What Codes keeps of a note: the note, not this device's bookkeeping. */
    const outgoing = (n) => ({ at: n.at, text: n.text, want: n.want, use: n.use, page: n.page, marks: n.marks });
    const missing = (e) => e && e.code === 'refused' && e.status === 404;

    function create({ cloud, get, all, patch, picture, wait = (fn, ms) => setTimeout(fn, ms) }) {
        const busy = new Map(), again = new Set(), timers = new Set(), gone = new Set();
        const account = async () => (cloud.account ? await cloud.account() : null);
        /** The note and the picture as they are now, unless they were deleted meanwhile. */
        async function still(id, pic) {
            if (gone.has(id) || (pic && gone.has(`${id}/${pic}`))) return null;
            const n = await get(id);
            return n && (!pic || (n.pictures || []).some((q) => q.id === pic)) ? n : null;
        }
        async function send(id) {
            const n = await still(id);
            if (!n || !unsent(n) || !n.page) return 'nothing';
            const as = await account();
            if (n.by && as && n.by !== as) return 'nothing';   // written for another account: it waits here for its writer
            const by = n.by || as || undefined;
            // No writer yet and no verified account to bind it to: nothing leaves, or Codes keeps it for nobody in particular.
            if (!by) return 'unbound';
            if (!n.revision || n.edit !== n.sentEdit) {
                const edit = n.edit;
                // Asked once: Codes may have it even if no answer came, so the writer is kept before the request leaves.
                if ((!n.revision && !n.out) || (by && !n.by)) await patch(id, (x) => { if (!x.revision) x.out = true; if (by && !x.by) x.by = by; });
                const now = await still(id);
                if (!now || (now.by && now.by !== by)) return 'nothing';
                const r = await cloud.save(id, outgoing(n), n.revision, by);
                await patch(id, (x) => { x.revision = r.revision; x.sentEdit = edit; delete x.conflict; });
            }
            for (const p of n.pictures || []) {
                if (p.sent || !await still(id, p.id)) continue;
                const blob = await picture(p.id);
                const pic = (fn) => patch(id, (x) => { const y = (x.pictures || []).find((q) => q.id === p.id); if (y) fn(y); });
                // Gone from this device before it went out: nothing arrived, so it is not "sent"; found again, it goes out.
                if (!blob) { if (!p.lost) await pic((y) => { y.lost = true; }); continue; }
                await pic((y) => { y.out = true; delete y.lost; });
                if (!await still(id, p.id)) continue;
                await cloud.addPicture(id, p.id, p.name, blob, by);
                await pic((y) => { y.sent = true; });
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
        /** Whatever of it is on its way arrives first, so that what is deleted at Codes is all of it. */
        async function settled(id) { while (busy.has(id)) await busy.get(id).catch(() => {}); }
        /** Deleted on this device: nothing more of it goes out, and Codes deletes what it has. Throws when Codes could not. */
        async function remove(id) {
            gone.add(id);
            try {
                await settled(id);
                const n = await get(id);
                if (n && (n.revision || n.out)) await cloud.remove(id).catch((e) => { if (!missing(e)) throw e; });
            } catch (e) { gone.delete(id); throw e; }
        }
        async function removePicture(id, pic) {
            const key = `${id}/${pic}`;
            gone.add(key);
            try {
                await settled(id);
                const n = await get(id), p = n && (n.pictures || []).find((q) => q.id === pic);
                if (p && (p.sent || p.out) && (n.revision || n.out)) await cloud.removePicture(id, pic).catch((e) => { if (!missing(e)) throw e; });
            } catch (e) { gone.delete(key); throw e; }
        }
        return { push, later, all: everything, remove, removePicture };
    }
    return { create, unsent, lost, unconfirmed, outgoing };
});
