/*
 * A note: a short text, the marks on one page and the pictures taken of it. Plain data, so the same note is drawn by the
 * panel, kept on this device, and turned into a prompt (lib/prompt.js).
 *
 *   OVWbNote.create(page)                        → a draft with undo and redo
 *   draft.add(kind, on) · change(id, patch) · remove(id) · undo() · redo() · canUndo · canRedo
 *   draft.note                                   → { id, at, text, want, use, page, marks, pictures, covered }
 *
 * A mark keeps its number for good: the pictures already taken say "3", so deleting 2 does not make it 2.
 * Undo and redo are about marks (added, removed); the words a person types have the field's own undo.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbNote = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const KINDS = Object.freeze({ element: 'Element', box: 'Box', arrow: 'Arrow', draw: 'Line', pin: 'Pin', words: 'Words' });
    const MAX_MARKS = 60, MAX_TEXT = 4000, MAX_WORDS = 1000;

    const id = function () {
        const b = new Uint8Array(12);
        (globalThis.crypto || require('crypto').webcrypto).getRandomValues(b);
        return 'nt_' + [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 20);
    };

    function create(page, saved) {
        const note = saved || { id: id(), at: new Date().toISOString(), text: '', want: '', use: '', page: page || null, marks: [], pictures: [], last: 0 };
        const back = [], forth = [];
        const step = (undo, redo) => { back.push({ undo, redo }); if (back.length > 200) back.shift(); forth.length = 0; redo(); };
        const put = (m) => { note.marks.push(m); note.marks.sort((a, b) => a.n - b.n); };
        const drop = (m) => { note.marks = note.marks.filter((x) => x.id !== m.id); };
        return {
            note,
            get canUndo() { return back.length > 0; },
            get canRedo() { return forth.length > 0; },
            add(kind, on, more) {
                if (!KINDS[kind]) throw new TypeError('not a kind of mark');
                if (note.marks.length >= MAX_MARKS) return null;
                const m = { id: more && more.id || `m${++note.last}`, n: 0, kind, words: '', on: on || null, geo: more && more.geo || null };
                m.n = Math.max(0, ...note.marks.map((x) => x.n), ...back.map((s) => s.n || 0), note.high || 0) + 1;
                note.high = m.n;
                step(() => drop(m), () => put(m));
                return m;
            },
            change(markId, patch) {
                const m = note.marks.find((x) => x.id === markId);
                if (!m) return null;
                if (patch.words !== undefined) m.words = String(patch.words).slice(0, MAX_WORDS);
                if (patch.on !== undefined) m.on = patch.on;
                if (patch.gone !== undefined) m.gone = !!patch.gone;
                return m;
            },
            remove(markId) {
                const m = note.marks.find((x) => x.id === markId);
                if (m) step(() => put(m), () => drop(m));
                return !!m;
            },
            undo() { const s = back.pop(); if (s) { s.undo(); forth.push(s); } return !!s; },
            redo() { const s = forth.pop(); if (s) { s.redo(); back.push(s); } return !!s; },
            write(field, value) { if (['text', 'want', 'use'].includes(field)) note[field] = String(value).slice(0, MAX_TEXT); },
            empty() { return !note.text.trim() && !note.want.trim() && !note.use.trim() && !note.marks.length && !note.pictures.length; },
        };
    }

    return { create, KINDS, MAX_MARKS, MAX_TEXT, MAX_WORDS };
});
