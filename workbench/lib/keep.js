/*
 * The notes on this device: the text in one place, each picture beside it. IndexedDB of the extension, so no website can
 * read it and nothing here leaves the computer. A note nobody touched for 30 days goes by itself, and 200 are kept.
 *
 *   OVWbKeep.open(indexedDB?) → { put(note), get(id), list(), remove(id), picture(id), addPicture(id, blob), removePicture(id), clean(now) }
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbKeep = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const DAYS = 30, MOST = 200;
    const done = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

    /** Which notes go: older than DAYS, and the oldest over MOST. */
    function stale(notes, now) {
        const list = notes.slice().sort((a, b) => (a.touched < b.touched ? 1 : -1));
        return list.filter((n, i) => i >= MOST || now - Date.parse(n.touched) > DAYS * 86400000).map((n) => n.id);
    }

    function open(idb) {
        const db = new Promise((ok, no) => {
            const r = (idb || indexedDB).open('openvibe-workbench', 1);
            r.onupgradeneeded = () => { r.result.createObjectStore('notes', { keyPath: 'id' }); r.result.createObjectStore('pictures'); };
            r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
        });
        const on = async (name, mode, fn) => done(fn((await db).transaction(name, mode).objectStore(name)));
        const api = {
            put: (note) => on('notes', 'readwrite', (s) => s.put({ ...note, touched: new Date().toISOString() })),
            get: (id) => on('notes', 'readonly', (s) => s.get(id)),
            list: async () => (await on('notes', 'readonly', (s) => s.getAll())).sort((a, b) => (a.touched < b.touched ? 1 : -1)),
            addPicture: (id, blob) => on('pictures', 'readwrite', (s) => s.put(blob, id)),
            picture: (id) => on('pictures', 'readonly', (s) => s.get(id)),
            removePicture: (id) => on('pictures', 'readwrite', (s) => s.delete(id)),
            async remove(id) {
                const n = await api.get(id);
                for (const p of (n && n.pictures) || []) await api.removePicture(p.id);
                await on('notes', 'readwrite', (s) => s.delete(id));
            },
            async clean(now) { for (const id of stale(await api.list(), now || Date.now())) await api.remove(id); },
        };
        return api;
    }
    return { open, stale, DAYS, MOST };
});
