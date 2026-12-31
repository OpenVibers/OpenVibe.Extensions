/*
 * The marks on a page. Put there by the panel when a person opens the Workbench on this tab, gone when they close it.
 *
 * It draws in a closed shadow root in the extension's own world, so the page can see that something is there and
 * nothing else: not the marks' words, not the note (that is written in the panel, never here), no key. It obeys only
 * the panel's port and real input: a script on the page can neither open it nor press anything in it.
 * Tools live in the panel, so nothing here lies over what a person wants to mark but the marks themselves.
 * In a live link the agent's pointers are drawn here too, in their own colour, as a letter only: their words stay in the panel.
 */
(function (root) {
    'use strict';
    if (root.__ovWorkbench) return;
    root.__ovWorkbench = true;
    const ext = root.browser || root.chrome, D = root.OVWbDescribe, P = root.OVWbPlace;
    const WAIT = 10000;   // what comes later (a menu, a tab, an endless list) is waited for this long
    const INK = '#e11d48', AGENT = '#2563eb', HALO = 'rgba(255,255,255,.92)', PATCH = '#1f2937';
    const SVG = 'http://www.w3.org/2000/svg';
    const style = (el, o) => { for (const k of Object.keys(o)) el.style.setProperty(k, o[k], 'important'); return el; };
    const div = (o) => style(document.createElement('div'), { all: 'initial', ...o });

    // ── The place it draws in ───────────────────────────────────────────────────────────────────────────────────────
    const host = document.createElement('div');
    host.setAttribute('popover', 'manual');
    host.setAttribute('aria-hidden', 'true');
    style(host, { all: 'initial', position: 'fixed', inset: '0', width: '100vw', height: '100vh', 'max-width': 'none', 'max-height': 'none', margin: '0', padding: '0', border: '0', background: 'transparent', overflow: 'hidden', 'pointer-events': 'none', 'z-index': '2147483647', 'color-scheme': 'light', display: 'block' });
    const shadow = host.attachShadow({ mode: 'closed' });
    D.ours = host;
    const movement = root.OVWbMotion && root.OVWbMotion.create(document, {
        exclude: el => el === host || host.contains(el),
        clean: v => root.OVWbScrub.line(root.OVWbScrub.text(v), 100),
    });
    const resetMotion = () => { if (movement) movement.reset(); };
    addEventListener('pagehide', resetMotion);
    const patches = div({ display: 'block' }), svg = document.createElementNS(SVG, 'svg'), tags = div({ display: 'block' });
    style(svg, { position: 'fixed', inset: '0', width: '100%', height: '100%', 'pointer-events': 'none', overflow: 'visible' });
    const layer = div({ position: 'fixed', inset: '0', display: 'none', 'pointer-events': 'auto', 'touch-action': 'none', cursor: 'crosshair', 'user-select': 'none', '-webkit-user-select': 'none' });
    shadow.append(patches, layer, svg, tags);
    const shape = (name, attrs) => { const e = document.createElementNS(SVG, name); for (const k of Object.keys(attrs)) e.setAttribute(k, attrs[k]); svg.append(e); return e; };
    const chip = (o) => { const e = div({ position: 'fixed', left: '0', top: '0', display: 'none', font: '600 12px/1.35 system-ui, sans-serif', color: '#fff', background: INK, 'border-radius': '999px', 'white-space': 'nowrap', 'box-shadow': `0 0 0 2px ${HALO}, 0 2px 8px rgba(0,0,0,.35)`, ...o }); tags.append(e); return e; };

    /** In the top layer, inside the topmost modal dialog when there is one: everything outside that takes no press. */
    function settle() {
        const modals = [...document.querySelectorAll('dialog:modal')], home = modals.pop() || document.documentElement;
        if (host.parentNode !== home) home.append(host);
        if (!host.showPopover) return;
        try {
            const open = [...document.querySelectorAll(':popover-open')];
            if (!host.matches(':popover-open')) host.showPopover();
            else if (open.some((e) => e !== host && !known.has(e))) { host.hidePopover(); host.showPopover(); }
            known = new Set(open);
        } catch { /* no popovers here: the z-index holds */ }
    }
    let known = new Set();

    // ── Marks ───────────────────────────────────────────────────────────────────────────────────────────────────────
    const marks = new Map();   // id → { id, kind, el, selector, g, aw, ah, n, words, on, parts }
    const allow = { words: new Set(), els: new WeakSet() };
    let port = null, tool = null, hover = null, draft = null, hot = null, shooting = null, last = new Map(), count = 0, dead = false, lifted = null, spot = [0, 0];
    const say = (m) => { try { if (port) port.postMessage(m); } catch { /* the panel is gone */ } };

    /** Where a mark is in the window now: it hangs on its element, so it goes where that goes. */
    function where(m) {
        const r = m.el.getBoundingClientRect();
        if (m.kind === 'element' && !m.kept) return { x: r.left, y: r.top, w: r.width, h: r.height, at: r };
        const kx = m.aw > 1 ? r.width / m.aw : 1, ky = m.ah > 1 ? r.height / m.ah : 1, p = (q) => [r.left + q[0] * kx, r.top + q[1] * ky];
        if (m.g.pts) { const pts = m.g.pts.map(p), xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]); const x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, pts, at: r }; }
        const [x, y] = p([m.g.x, m.g.y]);
        return { x, y, w: (m.g.w || 0) * kx, h: (m.g.h || 0) * ky, at: r };
    }
    /** Scrolled out of the box it lies in: then its mark is out of sight too. */
    function hidden(m, x, y) {
        for (let n = m.el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
            const s = getComputedStyle(n);
            if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
            const r = n.getBoundingClientRect();
            if (x < r.left - 1 || x > r.right + 1 || y < r.top - 1 || y > r.bottom + 1) return true;
        }
        return false;
    }
    const pathOf = (pts) => `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`;
    function headOf(a, b) {   // the two strokes of an arrow's head at b
        const t = Math.atan2(b[1] - a[1], b[0] - a[0]), l = Math.min(16, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
        return [t + 2.6, t - 2.6].map((k) => `M${b[0].toFixed(1)} ${b[1].toFixed(1)}L${(b[0] + l * Math.cos(k)).toFixed(1)} ${(b[1] + l * Math.sin(k)).toFixed(1)}`).join('');
    }
    function outline(kind, w) {
        if (kind === 'arrow') return pathOf(w.pts) + headOf(w.pts[0], w.pts[1]);
        if (kind === 'draw') return pathOf(w.pts);
        if (kind === 'pin' || kind === 'words') return '';
        const o = kind === 'element' ? 2 : 0;
        return `M${w.x - o} ${w.y - o}h${w.w + 2 * o}v${w.h + 2 * o}h${-w.w - 2 * o}Z`;
    }
    function partsOf(m) {
        if (m.parts) return m.parts;
        const base = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
        m.parts = { halo: shape('path', { ...base, stroke: HALO, 'stroke-width': 5.5 }), ink: shape('path', { ...base, stroke: INK, 'stroke-width': 2.5 }), badge: chip({ 'min-width': '22px', height: '22px', 'line-height': '22px', 'text-align': 'center', 'box-sizing': 'border-box', padding: '0 5px' }), words: null };
        if (m.kind === 'words') m.parts.words = chip({ 'border-radius': '8px', padding: '6px 9px', 'max-width': '280px', 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere', font: '600 14px/1.35 system-ui, sans-serif' });
        return m.parts;
    }
    function erase(m) { if (m.parts) { Object.values(m.parts).forEach((e) => e && e.remove()); m.parts = null; } }
    const put = (e, x, y) => style(e, { display: 'block', transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)` });
    const gone = (e) => { if (e) style(e, { display: 'none' }); };

    function draw(m) {
        const p = partsOf(m);
        if (!m.shown || m.lost) { p.halo.setAttribute('d', ''); p.ink.setAttribute('d', ''); gone(p.badge); gone(p.words); return; }
        const w = where(m), out = w.y + w.h < 0 || w.y > innerHeight || w.x + w.w < 0 || w.x > innerWidth || hidden(m, w.x + w.w / 2, w.y + w.h / 2);
        const d = out ? '' : outline(m.kind, w);
        p.halo.setAttribute('d', d); p.ink.setAttribute('d', d);
        p.ink.setAttribute('stroke-width', hot === m.id ? 4 : 2.5);
        if (out) { gone(p.badge); gone(p.words); return; }
        p.badge.textContent = m.n || '';
        // The number stands outside the corner: at an arrow's tail, a line's start, on a pin's point.
        const at = w.pts ? w.pts[0] : m.kind === 'pin' || m.kind === 'words' ? [w.x, w.y] : [w.x - 2, w.y - 2];
        put(p.badge, Math.min(innerWidth - 26, Math.max(4, at[0] - (m.kind === 'pin' ? 11 : 20))), Math.min(innerHeight - 26, Math.max(4, at[1] - (m.kind === 'pin' ? 11 : 20))));
        if (p.words) { p.words.textContent = m.words || '…'; put(p.words, Math.min(innerWidth - 60, w.x + 6), w.y + 6); }
    }

    // ── The agent's pointers (live link): a letter at a mark, or where it pointed in its last picture ───────────────────
    let pointers = [], view = null;   // view: where the last picture for the agent was, so a point in it stays on the page
    function drawPointer(p) {
        if (!p.chip) p.chip = chip({ background: AGENT, 'min-width': '26px', height: '26px', 'line-height': '26px', 'text-align': 'center', 'box-sizing': 'border-box', padding: '0 6px', font: '700 13px/26px system-ui, sans-serif' });
        const m = p.mark ? marks.get(p.mark) : null, w = m && m.shown && !m.lost ? where(m) : null;
        const x = p.mark ? w && w.x + w.w : p.x - scrollX, y = p.mark ? w && w.y : p.y - scrollY;
        p.chip.textContent = p.label;
        if (x == null || x < -13 || y < -13 || x > innerWidth + 13 || y > innerHeight + 13) gone(p.chip); else put(p.chip, x - 13, y - 13);
    }

    // ── The outline under the pointer, and what is being drawn ──────────────────────────────────────────────────────
    const over = shape('path', { fill: 'rgba(225,29,72,.10)', stroke: INK, 'stroke-width': 1.5, 'stroke-dasharray': '5 3' });
    const label = chip({ background: '#111827', 'border-radius': '6px', padding: '3px 7px', font: '600 11px/1.35 ui-monospace, monospace' });
    const pencil = { halo: shape('path', { fill: 'none', stroke: HALO, 'stroke-width': 5.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }), ink: shape('path', { fill: 'none', stroke: INK, 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }) };
    let problemPreview = null, problemRows = [], problemAddress = null;
    function drawTools() {
        const d = draft && draft.pts.length > 1 ? outline(draft.kind, draft.kind === 'box' ? boxOf(draft.pts) : { pts: draft.kind === 'arrow' ? [draft.pts[0], draft.pts[draft.pts.length - 1]] : draft.pts }) : '';
        pencil.halo.setAttribute('d', d); pencil.ink.setAttribute('d', d);
        const shown = tool === 'element' ? hover : !tool && problemAddress === location.href ? problemPreview : null;
        if (!shown || !shown.isConnected || shooting) { over.setAttribute('d', ''); gone(label); return; }
        const r = shown.getBoundingClientRect();
        over.setAttribute('d', `M${r.left} ${r.top}h${r.width}v${r.height}h${-r.width}Z`);
        label.textContent = problemPreview === shown && !tool ? 'Layout problem' : `${D.nameOf(shown).slice(0, 60)}  ${Math.round(r.width)} x ${Math.round(r.height)}`;
        put(label, Math.max(4, Math.min(innerWidth - label.offsetWidth - 4, r.left)), r.top > 30 ? r.top - 26 : Math.min(innerHeight - 26, r.bottom + 6));
    }
    const boxOf = (pts) => { const a = pts[0], b = pts[pts.length - 1]; return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }; };

    // ── Patches over what a picture must not show ───────────────────────────────────────────────────────────────────
    let secrets = [];
    const covered = (s) => !(s.words ? allow.words.has(s.words) : allow.els.has(s.el));
    function scan() { secrets = D.secrets(); last = new Map(secrets.map((s) => [s.key, s])); return secrets.map((s) => ({ key: s.key, kind: s.kind, near: s.near, covered: covered(s) })); }
    function drawPatches() {
        patches.replaceChildren();
        if (!shooting) return;
        for (const s of secrets) {
            if (!shooting.strict && !covered(s)) continue;
            for (const r of s.rects()) {
                if (r.width < 1 || r.height < 1 || r.bottom < -4 || r.top > innerHeight + 4) continue;
                patches.append(div({ position: 'fixed', display: 'block', left: `${r.left - 2}px`, top: `${r.top - 1}px`, width: `${r.width + 4}px`, height: `${r.height + 2}px`, background: PATCH, 'border-radius': '4px' }));
            }
        }
    }

    let beat = 0, address = location.href, size = '';
    function frame() {
        if (dead) return;
        if (beat++ % 30 === 0) {
            settle();
            for (const m of marks.values()) {
                if (m.el.isConnected) { if (m.lost) { m.lost = false; say({ ev: 'gone', id: m.id, gone: false }); } continue; }
                const el = D.find(m.selector);
                if (el) { m.el = el; m.lost = false; } else if (!m.lost) { m.lost = true; say({ ev: 'gone', id: m.id, gone: true }); }
            }
            const now = `${innerWidth} ${innerHeight}`;
            if (address !== location.href || size !== now) { const moved = address !== location.href; if (moved) resetMotion(); address = location.href; if (size) say({ ev: 'page', moved, page: D.page(allow.words) }); size = now; }
        }
        for (const m of marks.values()) draw(m);
        pointers.forEach(drawPointer);
        drawTools();
        requestAnimationFrame(frame);
    }

    // ── Marking ─────────────────────────────────────────────────────────────────────────────────────────────────────
    const under = (x, y) => { style(layer, { 'pointer-events': 'none' }); const el = D.at(x, y, host); style(layer, { 'pointer-events': 'auto' }); return el; };
    /** The smallest element a box lies in. */
    function holds(b) {
        let el = under(b.x + b.w / 2, b.y + b.h / 2);
        while (el.parentElement) { const r = el.getBoundingClientRect(); if (r.left <= b.x + 8 && r.top <= b.y + 8 && r.right >= b.x + b.w - 8 && r.bottom >= b.y + b.h - 8) break; el = el.parentElement; }
        return el;
    }
    function within(b) {
        const found = new Map();
        for (let i = 0; i < 49; i++) {
            const el = under(b.x + b.w * ((i % 7) + 0.5) / 7, b.y + b.h * (Math.floor(i / 7) + 0.5) / 7), r = el.getBoundingClientRect();
            if (r.left >= b.x - 6 && r.right <= b.x + b.w + 6 && r.top >= b.y - 6 && r.bottom <= b.y + b.h + 6) found.set(el, 1);
        }
        return [...found.keys()].slice(0, 8).map((el) => ({ name: D.nameOf(el), selector: D.selectorOf(el) }));
    }
    function add(kind, el, g, notify = true) {
        const r = el.getBoundingClientRect(), rel = (p) => [p[0] - r.left, p[1] - r.top];
        const m = { id: `m${Date.now().toString(36)}${++count}`, kind, el, selector: D.selectorOf(el), aw: r.width, ah: r.height, n: 0, words: '', shown: false, lost: false,
            g: !g ? {} : g.pts ? { pts: g.pts.map(rel) } : { x: g.x - r.left, y: g.y - r.top, w: g.w, h: g.h } };
        marks.set(m.id, m);
        const on = D.element(el, allow.words, allow.els);
        if (movement) { const observed = movement.facts(el); if (observed.length) on.motion = observed; }
        if (kind === 'box') { on.inside = within(g); const r2 = g; on.drawn = { x: Math.round(r2.x + scrollX), y: Math.round(r2.y + scrollY), width: Math.round(r2.w), height: Math.round(r2.h) }; on.rect = on.drawn; }
        const mark = { id: m.id, kind, on, geo: { g: m.g, aw: r.width, ah: r.height } };
        if (notify) say({ ev: 'mark', mark });
        return mark;
    }

    const mine = (e) => e.isTrusted && !dead;
    layer.addEventListener('pointerdown', (e) => {
        if (!mine(e) || !tool || e.button) return;
        e.preventDefault();
        draft = { kind: tool === 'shot' ? 'box' : tool, pts: [[e.clientX, e.clientY]] };
        try { layer.setPointerCapture(e.pointerId); } catch { /* a pointer that is gone */ }
    });
    layer.addEventListener('pointermove', (e) => {
        if (!mine(e)) return;
        if (!draft) {
            if (lifted && Math.hypot(e.clientX - lifted[0], e.clientY - lifted[1]) < 12) return;   // a parent chosen with the arrow key holds while the hand rests
            lifted = null; spot = [e.clientX, e.clientY]; hover = tool === 'element' ? under(e.clientX, e.clientY) : null; return;
        }
        const p = [e.clientX, e.clientY], q = draft.pts[draft.pts.length - 1];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 2) { if (draft.kind === 'draw') { if (draft.pts.length < 600) draft.pts.push(p); } else draft.pts[1] = p; }
    });
    const finish = (e) => {
        if (!mine(e) || !draft) return;
        const d = draft, a = d.pts[0], b = d.pts[d.pts.length - 1], long = Math.hypot(a[0] - b[0], a[1] - b[1]) > 6 || d.pts.length > 5;
        draft = null;
        if (e.type === 'pointercancel') return;
        if (tool === 'shot') { const r = boxOf(d.pts); use(null); if (long) say({ ev: 'shotbox', rect: { x: r.x + scrollX, y: r.y + scrollY, w: r.w, h: r.h } }); return; }
        if (d.kind === 'element') return add('element', lifted && hover ? hover : under(a[0], a[1]));
        if (d.kind === 'pin' || d.kind === 'words' || !long) return add(d.kind === 'words' ? 'words' : 'pin', under(a[0], a[1]), { x: a[0], y: a[1], w: 0, h: 0 });
        if (d.kind === 'box') { const r = boxOf(d.pts); return add('box', holds(r), r); }
        if (d.kind === 'arrow') return add('arrow', under(b[0], b[1]), { pts: [a, b] });
        const xs = d.pts.map((p) => p[0]), ys = d.pts.map((p) => p[1]), r = { x: Math.min(...xs), y: Math.min(...ys) }; r.w = Math.max(...xs) - r.x; r.h = Math.max(...ys) - r.y;
        return add('draw', holds(r), { pts: d.pts });
    };
    layer.addEventListener('pointerup', finish);
    layer.addEventListener('pointercancel', finish);
    layer.addEventListener('contextmenu', (e) => e.preventDefault());
    // The page still scrolls while a tool is in hand, also a list inside it.
    layer.addEventListener('wheel', (e) => {
        if (!mine(e) || e.ctrlKey) return;
        for (let n = under(e.clientX, e.clientY); n && n !== document.documentElement; n = n.parentElement) {
            const s = getComputedStyle(n), k = e.deltaMode === 1 ? 32 : 1;
            if (/auto|scroll/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1 && (e.deltaY < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1)) { n.scrollTop += e.deltaY * k; e.preventDefault(); return; }
        }
    }, { passive: false });
    // Enter marks what the outline shows, without a press: so a menu that closes on a press can be marked. The arrow keys
    // walk from what is under the pointer to what holds it, and back.
    function keys(e) {
        const picks = tool === 'element' && hover && /^(Enter|ArrowUp|ArrowDown)$/.test(e.key);
        if (!mine(e) || !tool || (e.key !== 'Escape' && !picks)) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.type !== 'keydown') return;
        if (e.key === 'Escape') { if (draft) draft = null; else { use(null); say({ ev: 'tool', tool: null }); } } else if (e.key === 'Enter') add('element', hover);
        else {   // up: what it lies in; down: back towards the point
            const to = e.key === 'ArrowUp' ? hover.parentElement : (() => { let n = under(...spot), was = null; while (n && n !== hover) { was = n; n = n.parentElement; } return was; })();
            if (to && to !== document.documentElement) { hover = to; lifted = spot; }
        }
    }
    addEventListener('keydown', keys, true);
    addEventListener('keyup', keys, true);
    function use(t) { tool = t; hover = null; problemPreview = null; draft = null; lifted = null; style(layer, { display: t ? 'block' : 'none' }); if (t) settle(); }

    // ── Pictures ────────────────────────────────────────────────────────────────────────────────────────────────────
    const still = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))); });
    async function shot(c) {
        if (c.phase === 'begin') {
            // The extra strip path cannot choose an arbitrary crop: the current, user-marked moving element owns it.
            const strict = c.strict === true, all = strict || c.live === true;   // for an agent everything on the list is covered, also what the writer showed
            if (strict && (!movement || !movement.stripActive || c.want !== 'box')) throw new Error('There is no marked strip to photograph.');
            const rect = strict ? movement.crop() : c.rect;
            const h = document.documentElement, list = scan().map(s => all ? { ...s, covered: true } : s), shown = [...marks.values()].filter((m) => m.shown && !m.lost).map(where);
            if (c.live === true) view = { x: scrollX, y: scrollY, w: h.clientWidth, h: innerHeight };   // as wide as the picture
            shooting = { was: tool, x: scrollX, y: scrollY, stuck: [], strict: all };
            style(layer, { display: 'none' });
            const page = { w: h.clientWidth, h: Math.max(h.scrollHeight, innerHeight) };
            let area = { x: 0, y: 0, w: page.w, h: innerHeight }, scrolls = false;
            if (c.want === 'page') { area = { x: 0, y: 0, w: page.w, h: page.h }; scrolls = page.h > innerHeight + 1; }
            if (c.want === 'box') { area = { x: rect.x - scrollX, y: rect.y - scrollY, w: rect.w, h: rect.h }; }
            if (c.want === 'marks' && shown.length) {
                const x = Math.min(...shown.map((r) => r.x)) - 40, y = Math.min(...shown.map((r) => r.y)) - 40, r = Math.max(...shown.map((s) => s.x + s.w)) + 40, b = Math.max(...shown.map((s) => s.y + s.h)) + 40;
                if (y >= -40 && b <= innerHeight + 40) area = { x: Math.max(0, x), y: Math.max(0, y), w: Math.min(page.w, r) - Math.max(0, x), h: Math.min(innerHeight, b) - Math.max(0, y) };
                else { scrolls = true; area = { x: Math.max(0, x), y: Math.max(0, y + scrollY), w: Math.min(page.w, r) - Math.max(0, x), h: 0 }; area.h = Math.min(page.h, b + scrollY) - area.y; }
            }
            if (scrolls) {
                for (const el of document.querySelectorAll('body *')) {
                    const p = getComputedStyle(el).position;
                    if (p !== 'fixed' && p !== 'sticky') continue;
                    const r = el.getBoundingClientRect();
                    if (r.width && r.height && r.height < innerHeight * 0.6) shooting.stuck.push({ el, top: r.top + r.height / 2 < innerHeight / 2, value: el.style.getPropertyValue('visibility'), rank: el.style.getPropertyPriority('visibility') });
                }
            }
            drawPatches(); await still();
            return { area, scrolls, view: { w: innerWidth, h: innerHeight }, page, covers: list };
        }
        if (!shooting) return {};
        if (c.phase === 'at') {
            // A bar that sticks to the top is in the first picture only, one at the bottom in the last.
            for (const s of shooting.stuck) if (s.top ? !c.first : !c.last) s.el.style.setProperty('visibility', 'hidden', 'important'); else restore(s);
            scrollTo({ left: 0, top: c.y, behavior: 'instant' });
            await still(); drawPatches(); await still();
            return { y: scrollY };
        }
        shooting.stuck.forEach(restore);
        scrollTo({ left: shooting.x, top: shooting.y, behavior: 'instant' });
        const was = shooting.was; shooting = null; drawPatches(); use(was);
        return {};
    }
    function restore(s) { if (s.value) s.el.style.setProperty('visibility', s.value, s.rank); else s.el.style.removeProperty('visibility'); }

    function problemAt(c) {
        const found = problemAddress === location.href && problemRows.find(x => x.kind === c.kind && x.selector === c.selector);
        if (!found || !found.el?.isConnected || D.find(found.selector) !== found.el) throw new Error('That place has changed. Find problems again.');
        return found;
    }

    // ── What the panel may ask ──────────────────────────────────────────────────────────────────────────────────────
    const asks = {
        hello: () => ({ page: D.page(allow.words), covers: scan() }),
        problems: () => {
            problemPreview = null;
            const rows = root.OVWbProblems.find();
            problemAddress = location.href;
            problemRows = rows.map(row => ({ ...row, el: D.find(row.selector) }));
            return { problems: rows };
        },
        problemShow: (c) => {
            const p = problemAt(c);
            problemPreview = p.el;
            p.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
            return {};
        },
        problemMark: (c) => {
            const p = problemAt(c);
            problemPreview = null;
            return { mark: add('element', p.el, null, false), words: p.words };
        },
        tool: (c) => { use(['element', 'box', 'arrow', 'draw', 'pin', 'words', 'shot'].includes(c.tool) ? c.tool : null); return {}; },
        set: (c) => {
            const want = new Map((c.marks || []).map((m) => [m.id, m]));
            for (const m of marks.values()) { const w = want.get(m.id); m.shown = !!w; if (w) { m.n = w.n; m.words = String(w.words || ''); } }
            hot = c.hot || null;
            return {};
        },
        /** Marks of a note written earlier, each where it belongs now (OVWbPlace): what is not there yet is waited for, up
         *  to WAIT, and never pressed for. The answer says per mark how it was put back: same, words, changed (at the kept
         *  place: that place has changed) or gone (nothing kept to show it by). */
        restore: async (c) => {
            const placed = {}, left = [];
            const put = (o, el, how, g) => {
                marks.set(o.id, { id: o.id, kind: o.kind, el, selector: g ? o.selector : D.selectorOf(el), aw: g ? 0 : o.geo.aw, ah: g ? 0 : o.geo.ah, g: g || o.geo.g || {}, kept: !!g, n: o.n, words: o.words || '', shown: true, lost: false });
                placed[o.id] = { how, at: g ? '' : D.selectorOf(el) };
            };
            for (const o of c.marks || []) if (marks.has(o.id)) placed[o.id] = { how: marks.get(o.id).kept ? 'changed' : 'same' }; else if (o.geo) left.push(o); else placed[o.id] = { how: 'gone' };
            for (const end = Date.now() + WAIT; ;) {
                for (const o of left.slice()) { const f = P.find(o); if (f) { put(o, f.el, f.how); left.splice(left.indexOf(o), 1); } }
                if (!left.length || dead || Date.now() >= end) break;
                await new Promise((r) => setTimeout(r, 250));
            }
            for (const o of left) { const g = !dead && P.kept(o); if (g) put(o, document.documentElement, 'changed', g); else placed[o.id] = { how: 'gone' }; }
            return { placed };
        },
        focus: (c) => { const m = marks.get(c.id), smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'; if (m && m.kept) { scrollTo({ top: Math.max(0, (m.g.y ?? m.g.pts[0][1]) - innerHeight / 3), behavior: smooth }); hot = m.id; } else if (m && m.el.isConnected) { m.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: smooth }); hot = m.id; } return { there: !!m && !m.lost }; },
        read: () => ({ page: D.page(allow.words), marks: [...marks.values()].filter((m) => m.el.isConnected && !m.kept).map((m) => ({ id: m.id, on: { ...D.element(m.el, allow.words, allow.els), ...(m.kind === 'box' ? { rect: undefined } : {}) } })) }),
        /** One marked element for the agent, with nothing on the covered list shown. */
        describe: (c) => { const m = marks.get(c.mark); if (!m || m.kept || !m.el.isConnected) throw new Error('That mark is not on the page now.'); return { on: D.element(m.el, new Set(), new WeakSet()) }; },
        /** The agent's pointers, [{ label, mark } | { label, x, y } | { label, fx, fy }]: fx, fy are parts of its last picture. */
        pointers: (c) => {
            pointers.forEach((p) => p.chip && p.chip.remove());
            const v = view || { x: scrollX, y: scrollY, w: document.documentElement.clientWidth, h: innerHeight }, part = (n) => Math.min(1, Math.max(0, Number(n) || 0));
            pointers = (Array.isArray(c.list) ? c.list : []).slice(0, 30).map((p) => ({ label: String(p.label || '').slice(0, 3), mark: typeof p.mark === 'string' ? p.mark : null,
                x: Number.isFinite(p.x) ? p.x : v.x + part(p.fx) * v.w, y: Number.isFinite(p.y) ? p.y : v.y + part(p.fy) * v.h }));
            return { list: pointers.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })) };
        },
        uncover: (c) => { const s = last.get(c.key); if (s) { const set = s.words ? allow.words : allow.els, v = s.words || s.el; if (c.on) set.add(v); else set.delete(v); } return { covers: secrets.map((x) => ({ key: x.key, kind: x.kind, near: x.near, covered: covered(x) })) }; },
        shot,
        motion: (c) => {
            if (!movement) throw new Error('Motion is unavailable on this page.');
            try {
                if (c.action === 'strip') {
                    const m = marks.get(c.mark);
                    if (!m || m.kind !== 'element' || m.kept || !m.shown || m.lost || !m.el.isConnected) throw new Error('Choose one visible marked element.');
                    return movement.beginStrip(m.el, 8);
                }
                if (c.action === 'frame') return movement.frame(c.index);
                if (c.action === 'finish') return movement.endStrip();
                return movement.command(c.action, c.value);
            } catch (e) { resetMotion(); throw e; }
        },
        bye: () => { end(); return {}; },
    };
    function end() {
        dead = true;
        resetMotion();
        removeEventListener('pagehide', resetMotion);
        if (shooting) shooting.stuck.forEach(restore);
        removeEventListener('keydown', keys, true); removeEventListener('keyup', keys, true);
        marks.forEach(erase); marks.clear(); host.remove();
        ext.runtime.onConnect.removeListener(connect);
        root.__ovWorkbench = false;
    }
    function connect(p) {
        if (p.name !== 'ov-workbench' || !p.sender || p.sender.id !== ext.runtime.id) return;
        port = p;
        p.onMessage.addListener(async (c) => {
            if (!c || !Object.prototype.hasOwnProperty.call(asks, c.do)) return;
            let answer; try { answer = { ok: true, ...await asks[c.do](c) }; } catch (e) { answer = { ok: false, why: String(e && e.message || e).slice(0, 200) }; }
            try { p.postMessage({ re: c.id, ...answer }); } catch { /* closed meanwhile */ }
        });
        // The panel closed: nothing of ours stays on the page.
        p.onDisconnect.addListener(() => { if (port === p) { port = null; resetMotion(); setTimeout(() => { if (!port && !dead) end(); }, 1500); } });
    }
    ext.runtime.onConnect.addListener(connect);
    settle();
    requestAnimationFrame(frame);
})(globalThis);
