(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api; else root.OVLockerFill = api;
})(globalThis, function () {
    'use strict';
    // Self-contained: Chrome serializes this function into the isolated world of frame 0.
    function fill(login, submit, clicked) {
        if (clicked !== true || window !== window.top || location.origin !== login.site) return { ok: false };
        // A box the person can see right now: shown, at least 8 px, not faded below 10% by opacity, an opacity()
        // filter or a mask (an SVG filter or any mask counts as hiding it), and at one of nine points across it (inside
        // the viewport) the box is hit and everything drawn over it there is see-through. "Drawn over it" includes what
        // a hit test skips: elements the page made unclickable (pointer-events: none, made clickable for the check and
        // restored at once), shadows, outlines, drop shadows, pseudo-elements and the contents of shadow roots. This
        // refuses boxes placed off screen, scrolled out of view, covered, clipped, cut away, masked or shrunk. When it
        // cannot tell, it refuses.
        const HTML = 'http://www.w3.org/1999/xhtml';
        const px = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
        const within = (r, x, y) => x >= r.left && x < r.right && y >= r.top && y < r.bottom;
        const grow = (r, by, dx = 0, dy = 0) => ({ left: r.left + dx - by, top: r.top + dy - by, right: r.right + dx + by, bottom: r.bottom + dy + by });
        const rectOf = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.left + b.width, bottom: b.top + b.height }; };
        // The alpha of a computed colour; a colour it cannot read counts as opaque.
        function alpha(color) {
            if (!color || color === 'transparent') return 0;
            const m = /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+%?)\s*\)$/.exec(color) || /\/\s*([\d.]+%?)\s*\)$/.exec(color);
            if (!m) return 1;
            const a = m[1].endsWith('%') ? parseFloat(m[1]) / 100 : Number(m[1]);
            return Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1;
        }
        // The share of an element a filter leaves visible: opacity() fades it, an SVG filter may erase it.
        function filtered(filter) {
            if (!filter || filter === 'none') return 1;
            if (/url\(/i.test(filter)) return 0;
            let left = 1;
            for (const m of filter.matchAll(/opacity\(\s*([\d.]+)(%?)\s*\)/g)) left *= m[2] ? Number(m[1]) / 100 : Number(m[1]);
            return left;
        }
        const masked = (s) => [s.maskImage, s.webkitMaskImage, s.webkitMaskBoxImageSource].some((v) => !!v && v !== 'none');
        // Open and closed shadow roots (the isolated world may see closed ones: Firefox and Chrome each have a call).
        function shadowOf(el) {
            try {
                if (typeof el.openOrClosedShadowRoot === 'function') return el.openOrClosedShadowRoot() || null;
                const dom = typeof chrome === 'object' && chrome ? chrome.dom : null;
                if (dom && typeof dom.openOrClosedShadowRoot === 'function') return dom.openOrClosedShadowRoot(el) || null;
                return el.shadowRoot || null;
            } catch { return null; }
        }
        // The parent as drawn: a slotted element sits in its slot inside the host's shadow root.
        function up(el) {
            const parent = el.parentElement, root = parent && shadowOf(parent);
            if (root) return Array.from(root.querySelectorAll('slot')).find((slot) => slot.assignedElements().includes(el)) || null;
            if (parent) return parent;
            return el.parentNode && el.parentNode.host ? el.parentNode.host : null;
        }
        function shown(el) {
            let left = 1;
            for (let at = el; at; at = up(at)) {
                const s = getComputedStyle(at);
                if (s.display === 'none' || masked(s)) return 0;
                left *= Number(s.opacity) * filtered(s.filter);
            }
            return Number.isFinite(left) ? left : 0;
        }
        function everything(root, out = []) {
            for (const el of root.querySelectorAll('*')) { out.push(el); const inner = shadowOf(el); if (inner) everything(inner, out); }
            return out;
        }
        // Shadows as [colour alpha, x, y, reach]; a shadow it cannot read reaches the whole page.
        function shadows(value, inset = false) {
            if (!value || value === 'none') return [];
            return value.split(/,(?![^(]*\))/).filter((one) => /inset/.test(one) === inset).map((one) => {
                const color = /(?:rgba?|hsla?|color|lab|lch|oklab|oklch)\([^)]*\)|transparent/.exec(one);
                const n = (color ? one.replace(color[0], '') : one).match(/-?[\d.]+px/g) || [];
                const [x = 0, y = 0, blur = 0, spread = 0] = n.map(px);
                return [color ? alpha(color[0]) : 1, x, y, n.length ? Math.abs(blur) + Math.max(0, spread) : 1e6];
            });
        }
        const textAt = (node, x, y) => {
            const range = document.createRange(); range.selectNodeContents(node);
            return Array.from(range.getClientRects()).map((t) => ({ left: t.left, top: t.top, right: t.left + t.width, bottom: t.top + t.height })).filter((t) => x === null || within(t, x, y));
        };
        // How much a box drawn with style s over rect r hides at (x, y): its background, picture, backdrop filter,
        // inset shadow and, at its edges, its border. Text is measured apart.
        function paint(s, r, x, y) {
            if (!within(r, x, y)) return 0;
            if (s.backgroundImage !== 'none' || (s.backdropFilter || 'none') !== 'none' || shadows(s.boxShadow, true).some(([a]) => a > 0)) return 1;
            let cover = alpha(s.backgroundColor);
            const edge = { Left: x < r.left + px(s.borderLeftWidth), Right: x >= r.right - px(s.borderRightWidth), Top: y < r.top + px(s.borderTopWidth), Bottom: y >= r.bottom - px(s.borderBottomWidth) };
            for (const side of Object.keys(edge)) if (edge[side] && !/none|hidden/.test(s['border' + side + 'Style'])) cover = Math.max(cover, alpha(s['border' + side + 'Color']));
            return cover;
        }
        // Where a pseudo-element of el is drawn, or null when it cannot tell (then it counts as drawn everywhere).
        function placed(el, ps) {
            if ((ps.transform || 'none') !== 'none') return null;
            const sides = ['Top', 'Right', 'Bottom', 'Left'];
            const out = shadows(ps.boxShadow).reduce((sum, [, dx, dy, far]) => sum + Math.abs(dx) + Math.abs(dy) + far, 0)
                + (ps.outlineStyle !== 'none' ? Math.max(0, px(ps.outlineWidth) + px(ps.outlineOffset)) : 0) + 1;
            // In the flow it lies in its element's box, moved by its offsets and margins.
            if (!/absolute|fixed/.test(ps.position)) return grow(rectOf(el), out + sides.reduce((sum, side) => sum + Math.abs(px(ps[side.toLowerCase()])) + Math.abs(px(ps['margin' + side])), 0));
            const [top, left, width, height] = ['top', 'left', 'width', 'height'].map((k) => parseFloat(ps[k]));
            if (![top, left, width, height].every(Number.isFinite)) return null;
            const holds = (s) => (s.transform || 'none') !== 'none' || (s.filter || 'none') !== 'none' || (s.perspective || 'none') !== 'none' || !/^(none|)$/.test(s.contain || '') || /transform|filter|perspective/.test(s.willChange || '');
            let x = -window.scrollX, y = -window.scrollY;
            for (let at = el; at; at = up(at)) {
                const s = getComputedStyle(at);
                if (holds(s)) return null;
                if (ps.position === 'absolute' && s.position !== 'static') { const c = rectOf(at); x = c.left + px(s.borderLeftWidth); y = c.top + px(s.borderTopWidth); break; }
            }
            if (ps.position === 'fixed') { x = 0; y = 0; }
            const extra = ps.boxSizing === 'border-box' ? [0, 0] : [px(ps.paddingLeft) + px(ps.paddingRight) + px(ps.borderLeftWidth) + px(ps.borderRightWidth), px(ps.paddingTop) + px(ps.paddingBottom) + px(ps.borderTopWidth) + px(ps.borderBottomWidth)];
            const l = x + left + px(ps.marginLeft), t = y + top + px(ps.marginTop);
            return grow({ left: l, top: t, right: l + width + extra[0], bottom: t + height + extra[1] }, out);
        }
        // How much a pseudo-element hides at (x, y): content other than "" (text, a picture) hides all its box.
        function pseudo(el, ps, x, y) {
            if (!ps || /^(none|normal)$/.test(ps.content || 'none') || ps.display === 'none' || ps.visibility !== 'visible') return 0;
            const fade = Number(ps.opacity) * filtered(ps.filter);
            if (!(fade > 0) || /^(?!none$)./.test(ps.maskImage || 'none')) return 0;
            const r = placed(el, ps);
            if (!r) return fade;
            if (!within(r, x, y)) return 0;
            return fade * (ps.content !== '""' || ps.boxShadow !== 'none' || ps.outlineStyle !== 'none' ? 1 : paint(ps, r, x, y));
        }
        // How much an element hit above the box at (x, y) hides there (0 = see-through, 1 = opaque): a picture, frame,
        // form control or shadow host hides; otherwise its background, border, text and pseudo-elements at that point.
        function hides(e, x, y) {
            const s = getComputedStyle(e);
            if (s.visibility !== 'visible') return 0;
            const amount = shown(e);
            if (!amount) return 0;
            if (e.namespaceURI !== HTML || /^(img|video|canvas|iframe|frame|object|embed|input|textarea|select|button|picture|audio|meter|progress)$/.test(e.localName) || shadowOf(e)) return amount;
            let cover = paint(s, rectOf(e), x, y);
            if (alpha(s.color) > 0) for (const node of e.childNodes) if (node.nodeType === 3 && node.data.trim() && textAt(node, x, y).length) cover = Math.max(cover, alpha(s.color));
            for (const which of ['::before', '::after']) {
                const ps = getComputedStyle(e, which);
                if (ps.pointerEvents !== 'none') cover = Math.max(cover, pseudo(e, ps, x, y));
            }
            return amount * Math.min(1, cover);
        }
        // What is drawn without being hit, as marks { el, kind, cover(x, y) }: outer box shadows, drop shadows, outlines
        // and text shadows; pseudo-elements the page made unclickable; boxes that stay unclickable (inert, or a
        // transition holding pointer-events: none). Their order against the box is unknown, so each counts as above it.
        function unhit(all, stuck) {
            const marks = [];
            for (const el of all) {
                const s = getComputedStyle(el);
                if (s.display === 'none' || s.visibility !== 'visible') continue;
                const r = rectOf(el);
                for (const [a, dx, dy, reach] of shadows(s.boxShadow)) if (a > 0) marks.push({ el, kind: 'shadow', cover: (x, y) => (within(grow(r, reach, dx, dy), x, y) && !within(r, x, y) ? a : 0) });
                if (/drop-shadow/.test(s.filter)) {
                    let area = r;
                    for (const child of el.querySelectorAll('*')) { const c = rectOf(child); area = { left: Math.min(area.left, c.left), top: Math.min(area.top, c.top), right: Math.max(area.right, c.right), bottom: Math.max(area.bottom, c.bottom) }; }
                    for (const [a, dx, dy, reach] of shadows(s.filter.match(/drop-shadow\((?:[^()]|\([^)]*\))*\)/g).join(','))) if (a > 0) marks.push({ el, kind: 'shadow', cover: (x, y) => (within(grow(area, reach, dx, dy), x, y) ? a : 0) });
                }
                if (s.outlineStyle !== 'none' && px(s.outlineWidth) > 0) {
                    const inner = grow(r, px(s.outlineOffset)), outer = grow(inner, px(s.outlineWidth)), a = alpha(s.outlineColor);
                    marks.push({ el, kind: 'outline', cover: (x, y) => (within(outer, x, y) && !within(inner, x, y) ? a : 0) });
                }
                if (s.textShadow !== 'none') for (const node of el.childNodes) {
                    if (node.nodeType !== 3 || !node.data.trim()) continue;
                    for (const t of textAt(node, null, null)) for (const [a, dx, dy, reach] of shadows(s.textShadow)) if (a > 0) marks.push({ el, kind: 'text', cover: (x, y) => (within(grow(t, reach, dx, dy), x, y) ? a : 0) });
                }
                for (const which of ['::before', '::after']) {
                    const ps = getComputedStyle(el, which);
                    if (ps.pointerEvents === 'none' && !/^(none|normal)$/.test(ps.content || 'none')) marks.push({ el, kind: 'pseudo', cover: (x, y) => pseudo(el, ps, x, y) });
                }
            }
            for (const el of stuck) marks.push({ el, kind: 'stuck', cover: (x, y) => (within(rectOf(el), x, y) ? hides(el, x, y) : 0) });
            return marks;
        }
        function visibleOnes(inputs) {
            const width = document.documentElement.clientWidth || window.innerWidth, height = document.documentElement.clientHeight || window.innerHeight;
            const points = new Map();
            for (const input of inputs) {
                let opacity = 1, ok = true;
                for (let ancestor = input; ancestor && ok; ancestor = up(ancestor)) {
                    const style = getComputedStyle(ancestor);
                    opacity *= Number(style.opacity) * filtered(style.filter);
                    if (style.display === 'none' || style.visibility !== 'visible' || masked(style) || !(opacity >= 0.1)) ok = false;
                }
                if (!ok || input.disabled || input.readOnly || input.type === 'hidden' || input.closest('[inert]')) continue;
                const box = input.getBoundingClientRect();
                if (!(box.width >= 8 && box.height >= 8)) continue;
                const at = [];
                for (const fy of [0.2, 0.5, 0.8]) for (const fx of [0.2, 0.5, 0.8]) at.push([box.left + box.width * fx, box.top + box.height * fy]);
                const inside = at.filter(([x, y]) => x >= 0 && y >= 0 && x < width && y < height);
                if (inside.length) points.set(input, inside);
            }
            if (!points.size) return [];
            const all = everything(document);
            // Elements the page made unclickable become clickable for the check, so a hit test sees them; restored below.
            const saved = [];
            try {
                for (const el of all) {
                    if (!el.style || getComputedStyle(el).pointerEvents !== 'none') continue;
                    saved.push([el, el.getAttribute('style'), el.style.getPropertyValue('pointer-events'), el.style.getPropertyPriority('pointer-events')]);
                    el.style.setProperty('pointer-events', 'auto', 'important');
                }
                // Still unclickable: a transition holds pointer-events, or the element is inert (inert hosts included).
                const stuck = new Set(saved.map(([el]) => el).filter((el) => getComputedStyle(el).pointerEvents === 'none'));
                for (const el of all) if (el.hasAttribute('inert') || getComputedStyle(el).interactivity === 'inert') for (const inner of [el, ...everything(el), ...(shadowOf(el) ? everything(shadowOf(el)) : [])]) stuck.add(inner);
                const marks = unhit(all, stuck);
                return Array.from(points.keys()).filter((input) => points.get(input).some(([x, y]) => {
                    const stack = document.elementsFromPoint(x, y), at = stack.indexOf(input);
                    if (at < 0) return false;
                    let through = 1;
                    for (const e of stack.slice(0, at)) through *= 1 - hides(e, x, y);
                    for (const mark of marks) {
                        // A box's own outline and shadows, and the shadows of what holds it, are not drawn over it.
                        if (mark.el === input || (mark.kind === 'shadow' && mark.el.contains(input)) || (mark.kind === 'stuck' && (stack.includes(mark.el) || mark.el.contains(input)))) continue;
                        const cover = mark.cover(x, y);
                        if (cover > 0) through *= 1 - Math.min(1, cover * (mark.kind === 'stuck' ? 1 : shown(mark.el)));
                    }
                    return through >= 0.5;
                }));
            } finally {
                // Through the style object, which a page's Content Security Policy cannot refuse. Reading the attribute
                // first settles Chrome's pending inline style, which would otherwise come back as style="".
                for (const [el, attribute, value, priority] of saved.reverse()) {
                    if (value) el.style.setProperty('pointer-events', value, priority); else el.style.removeProperty('pointer-events');
                    if (attribute === null) { el.getAttribute('style'); el.removeAttribute('style'); }
                }
            }
        }
        const visible = (input) => visibleOnes([input]).length === 1;
        // One look at every box on the page; the password and the fields are picked from it.
        const seen = new Set(visibleOnes(Array.from(document.querySelectorAll('input'))));
        const passwords = Array.from(document.querySelectorAll('input[type="password"]')).filter((input) => seen.has(input));
        if (passwords.length !== 1) return { ok: false }; // Ambiguous signup / change-password forms need the person.
        const password = passwords[0];
        const fields = Array.from((password.form || document).querySelectorAll('input')).filter((input) => seen.has(input));
        const textFields = fields.filter((el) => el.type === 'text');
        const username = fields.find((el) => el.autocomplete === 'username')
            || fields.find((el) => el.type === 'email')
            || fields.find((el) => el.type === 'text' && /user|login|email/i.test(el.name + ' ' + el.id))
            || (password.form && textFields.length === 1 ? textFields[0] : null);
        if (!username || (submit && !password.form)) return { ok: false };
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        for (const [input, value] of [[username, login.username], [password, login.password]]) {
            // Page event handlers may navigate, remove a field, or replace the form between writes.
            if (window !== window.top || location.origin !== login.site || !input.isConnected || !visible(input)) return { ok: false };
            setter.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (submit) {
            if (location.origin !== login.site || window !== window.top || !password.isConnected) return { ok: false };
            HTMLFormElement.prototype.requestSubmit.call(password.form);
        }
        return { ok: true };
    }
    return { fill };
});
