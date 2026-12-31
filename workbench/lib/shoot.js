/*
 * Pictures of the marked tab, put together from what the browser shows: the page (scrolled through), the part a person
 * drew a box round, or what is marked. The page layer (page/overlay.js) covers what must not be seen before each one.
 *
 *   OVWbShoot.create({ ext, ask }).take(tabId, want, rect)   → { blob, width, height, covers, cut }
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbShoot = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const MOST = 14, GAP = 560;   // screens in one picture; Chrome allows two captures a second

    /** Where each screen starts, so that together they show area without a gap. */
    function stops(area, view, page) {
        const end = Math.min(page.h, area.y + area.h), out = [];
        for (let y = area.y; y < end && out.length < MOST; y += view.h) out.push(Math.max(0, Math.min(y, page.h - view.h)));
        return { at: [...new Set(out)], cut: area.y + MOST * view.h < end };
    }
    function bytes(dataUrl) {
        const raw = atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), b = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
        return new Blob([b], { type: 'image/png' });
    }

    function create({ ext, ask }) {
        let last = 0;
        async function waitGap() {
            const wait = last + GAP - Date.now();
            if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        }
        async function grab(tabId, expected) {
            await waitGap();
            const tab = await ext.tabs.get(tabId);
            if (expected && tab.url !== expected) throw new Error('The marked page changed.');
            if (!tab.active) throw new Error('Show the marked tab first: a picture is of the tab you see.');
            const url = await ext.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
            last = Date.now();
            const after = await ext.tabs.get(tabId);   // somebody changed tabs meanwhile: it could be another page
            if (!after.active || after.windowId !== tab.windowId || after.url !== tab.url) throw new Error('The tab changed while the picture was taken. Try again.');
            return createImageBitmap(bytes(url));
        }
        async function take(tabId, want, rect, { strict = false, expected, live = false } = {}) {
            // Wait before scanning/painting covers on each strip frame, rather than leaving an old cover in place.
            if (strict) await waitGap();
            try {
                const plan = await ask('shot', { phase: 'begin', want, rect, strict, live });
                const { area, view, page } = plan;
                let canvas = null, pen = null, scale = 1, cut = false;
                const start = (bitmap, h) => {
                    scale = bitmap.width / view.w;
                    scale = Math.min(scale, 16000 / h);
                    canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.round(area.w * scale)); canvas.height = Math.max(1, Math.round(h * scale));
                    pen = canvas.getContext('2d');
                };
                if (!plan.scrolls) {
                    const b = await grab(tabId, expected), k = b.width / view.w;
                    start(b, area.h);
                    try { pen.drawImage(b, area.x * k, area.y * k, area.w * k, area.h * k, 0, 0, canvas.width, canvas.height); }
                    finally { b.close?.(); }
                } else {
                    const s = stops(area, view, page); cut = s.cut;
                    const h = cut ? s.at[s.at.length - 1] + view.h - area.y : area.h;
                    for (let i = 0; i < s.at.length; i++) {
                        const at = await ask('shot', { phase: 'at', y: s.at[i], first: i === 0, last: i === s.at.length - 1 });
                        const b = await grab(tabId, expected), k = b.width / view.w;
                        if (!canvas) start(b, h);
                        const top = Math.max(at.y, area.y), bottom = Math.min(at.y + view.h, area.y + h);
                        try { if (bottom > top) pen.drawImage(b, area.x * k, (top - at.y) * k, area.w * k, (bottom - top) * k, 0, (top - area.y) * scale, canvas.width, (bottom - top) * scale); }
                        finally { b.close?.(); }
                    }
                }
                const blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.92));
                if (!blob) throw new Error('The picture could not be made.');
                return { blob, width: canvas.width, height: canvas.height, covers: plan.covers, cut };
            } finally { await ask('shot', { phase: 'end' }).catch(() => {}); }
        }
        async function strip(tabId, mark, stillHere = () => true) {
            const tab = await ext.tabs.get(tabId);
            if (!tab.active || typeof tab.url !== 'string' || !/^https?:/.test(tab.url) || !stillHere())
                throw new Error('Show the marked web page first.');
            const expected = tab.url;
            let plan, canvas, pen, w, h;
            try {
                plan = await ask('motion', { action: 'strip', mark });
                if (!Array.isArray(plan.times) || plan.times.length < 8 || plan.times.length > 12) throw new Error('The strip has no frames.');
                let covers = [];
                for (let i = 0; i < plan.times.length; i++) {
                    if (!stillHere()) throw new Error('The marked note changed while taking the strip.');
                    await waitGap();
                    const frame = await ask('motion', { action: 'frame', index: i });
                    if (frame.time !== plan.times[i]) throw new Error('The page did not hold that frame.');
                    const p = await take(tabId, 'box', frame.rect, { strict: true, expected });
                    if (!stillHere() || p.cut || p.covers.some(c => !c.covered)) throw new Error('The strip frame was not kept.');
                    const b = await createImageBitmap(p.blob);
                    try {
                        if (!canvas) {
                            const scale = Math.min(1, 512 / b.width, 900 / b.height);
                            w = Math.max(1, Math.round(b.width * scale)); h = Math.max(1, Math.round(b.height * scale));
                            canvas = document.createElement('canvas'); canvas.width = w * plan.times.length; canvas.height = h + 24;
                            pen = canvas.getContext('2d'); pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height);
                            pen.font = '12px sans-serif'; pen.textAlign = 'center';
                        }
                        pen.drawImage(b, i * w, 0, w, h);
                        pen.fillStyle = '#111'; pen.fillText(frame.time + ' ms', i * w + w / 2, h + 16, w - 4);
                    } finally { b.close?.(); }
                    covers = p.covers;
                }
                const blob = await new Promise(r => canvas.toBlob(r, 'image/webp', 0.92));
                if (!blob) throw new Error('The strip could not be made.');
                return { blob, width: canvas.width, height: canvas.height, covers, facts: plan.facts || [], times: plan.times };
            } finally { await ask('motion', { action: 'finish' }).catch(() => {}); }
        }
        return { take, strip };
    }
    return { create, stops, MOST };
});
