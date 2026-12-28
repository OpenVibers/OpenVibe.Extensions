/*
 * Where a mark of a note written earlier goes on the page as it is now. It reads the page and changes nothing: it never
 * presses, scrolls or opens anything to look for what a mark was on.
 *
 *   OVWbPlace.find(mark)    → { el, how: 'same' | 'words' } or null: by its selector when that still names one element
 *                             with the same tag and similar words, else by its words (the same tag, nearest the kept place)
 *   OVWbPlace.kept(mark)    → its shape at the kept place, in page coordinates ({ x, y, w, h } or { pts }), or null
 *   OVWbPlace.similar(a, b) → do two texts say about the same? (also in Node, for the tests)
 *
 * mark: { kind, selector, name, text, rect, geo } as the note keeps it (`on.selector`, `on.name`, `on.text`, `on.rect`).
 */
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbPlace = api;
})(globalThis, function (root) {
    'use strict';
    const MOST = 3000;   // elements of one tag read for words, at most
    const words = (s) => String(s || '').toLowerCase().replace(/\[covered: [^\]]*\]/g, ' ').match(/[\p{L}\p{N}]+/gu) || [];
    /** 1 for the same words, 0 for nothing in common: the share of words both have. */
    function likeness(a, b) {
        const x = new Set(words(a)), y = new Set(words(b));
        if (!x.size && !y.size) return 1;
        let both = 0; for (const w of x) if (y.has(w)) both++;
        return both / (x.size + y.size - both || 1);
    }
    const similar = (a, b) => likeness(a, b) >= 0.6;
    const tagOf = (name) => (/^[a-z][a-z0-9-]*/i.exec(String(name || '')) || [''])[0].toLowerCase();

    function find(m) {
        const D = root.OVWbDescribe, tag = tagOf(m.name), want = String(m.text || '');
        if (!tag || tag === 'the') return null;   // "the page": nothing to look for
        const el = D.find(m.selector, true);
        if (el && el.localName === tag && similar(D.words(el), want)) return { el, how: 'same' };
        if (!words(want).length) return null;
        const at = m.rect || { x: 0, y: 0 }, far = (e) => { const r = e.getBoundingClientRect(); return Math.hypot(r.left + root.scrollX - at.x, r.top + root.scrollY - at.y); };
        let best = null, score = 0;
        for (const e of [...document.getElementsByTagName(tag)].slice(0, MOST)) {
            if ((D.ours && D.ours.contains(e)) || e.textContent.length > want.length * 4 + 200 || likeness(e.textContent, want) < 0.4) continue;   // a quick look first, then the words as a note keeps them
            const s = likeness(D.words(e), want);
            if (s >= 0.6 && (s > score || (s === score && far(e) < far(best)))) { best = e; score = s; }
        }
        return best ? { el: best, how: 'words' } : null;
    }

    function kept(m) {
        const r = m.rect, g = (m.geo && m.geo.g) || {};
        if (!r) return null;
        if (m.kind === 'element' || m.kind === 'box') return { x: r.x, y: r.y, w: r.width, h: r.height };
        if (g.pts) return { pts: g.pts.map((p) => [p[0] + r.x, p[1] + r.y]) };
        return { x: (g.x || 0) + r.x, y: (g.y || 0) + r.y, w: g.w || 0, h: g.h || 0 };
    }
    return { find, kept, similar, likeness };
});
