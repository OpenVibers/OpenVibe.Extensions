/*
 * Reads a page, in the extension's own world: what a mark is on, and what must be covered. It changes nothing and asks
 * the network for nothing. What a person typed into the page is never read: a field says only what kind it is.
 *
 *   OVWbDescribe.at(x, y, skip)      → the deepest element at a point of the window (open shadow roots included)
 *   OVWbDescribe.element(el, allow, open)  → { name, selector, text, rect, look, rules, beside, warnings }; allow: the words,
 *                                    open: the elements (private parts, messages) the writer uncovered
 *   OVWbDescribe.find(selector, one) → the element a selector names (with `one`: the only one), or null
 *   OVWbDescribe.words(el, allow)    → its words as a mark keeps them (`text` of element())
 *   OVWbDescribe.page(allow)         → { url, title, width, height, ratio, theme, … }
 *   OVWbDescribe.secrets()           → [{ key, kind, el, near, rects(), words }] what pictures and texts must not show
 */
(function (root) {
    'use strict';
    if (root.OVWbDescribe) return;
    const scrub = root.OVWbScrub;
    const css = (s) => root.CSS.escape(s);
    const round = (n) => Math.round(n * 100) / 100;
    const MADE_UP = /\d{4,}|[0-9a-f]{8,}|^:|^(css|sc|jsx|svelte)-/i;   // names a build or a list makes: they change
    const STATE = /^(is-|has-|active$|open$|hover$|focus|selected$|show$|hidden$)/;
    const TYPED = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
    const PRIVATE = '[data-ov-private]';
    // Our mail and message pages: there every longer text is somebody's message (secrets() covers it in pictures too).
    const MESSAGES = /^\/(dm|dms|messages|inbox|mail|me\/(messages|inbox|dms?))(\/|$)/;
    const messagesIn = (doc) => doc === document && /(^|\.)openvibe\.[a-z]+$/.test(location.hostname) && (location.hostname === 'openvibe.email' || MESSAGES.test(location.pathname));
    const isMessage = (n) => n.data.trim().length > 24 && !n.parentElement.closest('nav, header, footer, button, h1, h2, label');

    function at(x, y, skip) {
        let el = document.elementsFromPoint(x, y).find((e) => e !== skip) || document.documentElement;
        for (let i = 0; i < 12 && el.shadowRoot; i++) {
            const inner = el.shadowRoot.elementFromPoint(x, y);
            if (!inner || inner === el) break;
            el = inner;
        }
        // A stroke of an icon is nothing anybody means: the button it is in, or the whole icon.
        if (el.ownerSVGElement) { let svg = el.ownerSVGElement; while (svg.ownerSVGElement) svg = svg.ownerSVGElement; el = svg.closest('button, a, [role="button"], summary, label') || svg; }
        return el;
    }

    const classesOf = (el) => [...el.classList].filter((c) => !MADE_UP.test(c) && !STATE.test(c) && c.length < 60);
    function nameOf(el) {
        if (el === document.documentElement) return 'the page';
        const id = el.id && !MADE_UP.test(el.id) ? `#${el.id}` : '';
        return el.localName + (id || classesOf(el).slice(0, 2).map((c) => `.${c}`).join(''));
    }

    /** The shortest path that names exactly this element inside its document or shadow root; roots are joined by " >>> ". */
    function selectorOf(el) {
        const paths = [];
        for (let node = el; node;) {
            const scope = node.getRootNode();
            paths.unshift(inScope(node, scope));
            node = scope instanceof ShadowRoot ? scope.host : null;
        }
        return paths.join(' >>> ');
    }
    function inScope(el, scope) {
        const only = (s) => { try { const l = scope.querySelectorAll(s); return l.length === 1 && l[0] === el; } catch { return false; } };
        const parts = [];
        for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
            if (node.id && !MADE_UP.test(node.id)) {
                const s = [`#${css(node.id)}`, ...parts].join(' > ');
                if (only(s)) return s;
            }
            const cls = classesOf(node).slice(0, 2).map((c) => `.${css(c)}`).join('');
            let part = node.localName === 'html' || node.localName === 'body' ? node.localName : node.localName + cls;
            const same = node.parentElement ? [...node.parentElement.children].filter((s) => s.localName === node.localName) : [];
            if (same.length > 1 && !(cls && same.filter((s) => s.matches(node.localName + cls)).length === 1)) part += `:nth-of-type(${same.indexOf(node) + 1})`;
            parts.unshift(part);
            const s = parts.join(' > ');
            // "The first link" finds it but tells nobody where to look: then the part it is in is named too.
            if (only(s)) { const up = parts.length === 1 && s.includes(':nth-of-type') && node.parentElement; return up && up !== document.body && classesOf(up).length ? `${nameOf(up).split('.').map((c, i) => (i ? css(c) : c)).join('.')} > ${s}` : s; }
        }
        return parts.join(' > ');
    }
    /** `one`: only when the last part names exactly one element. */
    function find(selector, one) {
        let scope = document, el = null;
        const parts = String(selector || '').split(' >>> ');
        for (const [i, s] of parts.entries()) {
            try { el = scope.querySelector(s); if (el && one && i === parts.length - 1 && scope.querySelectorAll(s).length !== 1) return null; } catch { return null; }
            if (!el) return null;
            scope = el.shadowRoot || el;
        }
        return el;
    }

    const seen = (el) => (el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : el.getClientRects().length > 0);
    /** Every visible text node under el, but nothing a person typed and nothing that is code. An element `closed` says is
     *  given itself, in place of everything in it. */
    function* texts(el, limit, closed) {
        const shut = new Set();
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
            acceptNode: (n) => (shut.has(n.parentNode) ? NodeFilter.FILTER_REJECT : n.nodeType === 3 ? (n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)
                : /^(script|style|noscript|template|svg)$/i.test(n.localName) || n.matches(TYPED) || !seen(n) ? NodeFilter.FILTER_REJECT
                    : closed && closed(n) ? (shut.add(n), NodeFilter.FILTER_ACCEPT) : NodeFilter.FILTER_SKIP),
        });
        for (let i = 0, n; i < limit && (n = walk.nextNode()); i++) yield n;
    }
    /** The words of el as a note may hold them: what a picture covers (a private part, a message) is covered here too. */
    function textOf(el, allow, open) {
        if (el.matches(TYPED) || el.closest('[contenteditable]:not([contenteditable="false"])')) return '';
        const shut = (e) => !(open && open.has(e));
        for (let p = el.closest(PRIVATE); p; p = p.parentElement && p.parentElement.closest(PRIVATE)) if (shut(p)) return '[covered: private part]';
        const messages = messagesIn(el.ownerDocument);
        let s = '';
        for (const n of texts(el, 400, (e) => e.matches(PRIVATE) && shut(e))) {
            s += ` ${n.nodeType === 1 ? '[covered: private part]' : messages && isMessage(n) && shut(n.parentElement) ? '[covered: message]' : n.data}`;
            if (s.length > 1500) break;
        }
        return scrub.line(scrub.text(s, allow), 300);
    }

    /** A field says what it is, never what is in it; its label or its example can hold somebody's address too. */
    function field(el, allow) {
        const label = el.labels && el.labels[0] ? el.labels[0].textContent : el.getAttribute('aria-label') || el.placeholder || el.name || '';
        return `a ${el.localName === 'input' ? `${el.type} field` : el.localName === 'select' ? 'list' : 'text field'}${label ? ` "${scrub.line(scrub.text(label, allow), 60)}"` : ''}`;
    }

    const pen = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }); })();
    function rgba(value) {
        pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#000'; pen.fillStyle = value; pen.fillRect(0, 0, 1, 1);
        const d = pen.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2], d[3] / 255];
    }
    const hex = (c) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}${c[3] < 0.995 ? ` at ${Math.round(c[3] * 100)} %` : ''}`;
    const light = (c) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    /** The plain colour behind an element, or null where a picture makes it impossible to say. */
    function behind(el) {
        const stack = [];
        for (let n = el; n; n = n.parentElement || (n.getRootNode() instanceof ShadowRoot ? n.getRootNode().host : null)) {
            const s = getComputedStyle(n);
            if (s.backgroundImage !== 'none') return null;
            const c = rgba(s.backgroundColor);
            if (c[3] > 0) stack.push(c);
            if (c[3] > 0.995) break;
        }
        let base = matchMedia('(prefers-color-scheme: dark)').matches && getComputedStyle(document.documentElement).colorScheme.includes('dark') ? [18, 18, 18, 1] : [255, 255, 255, 1];
        for (const c of stack.reverse()) base = [0, 1, 2].map((i) => c[i] * c[3] + base[i] * (1 - c[3])).concat(1);
        return base;
    }

    function lookOf(el) {
        const s = getComputedStyle(el), sides = (p) => { const v = ['Top', 'Right', 'Bottom', 'Left'].map((k) => s[p + k]); return new Set(v).size === 1 ? v[0] : v[0] === v[2] && v[1] === v[3] ? `${v[0]} ${v[1]}` : v.join(' '); };
        const out = {}, words = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
        const box = el.getBoundingClientRect();
        out.box = `${round(box.width)} x ${round(box.height)}, ${s.display}${s.position !== 'static' ? `, ${s.position}` : ''}`;
        if (words) {
            out.font = `${s.fontSize} / ${s.lineHeight} ${s.fontFamily.split(',')[0].replace(/["']/g, '')} ${s.fontWeight}`;
            const fg = rgba(s.color), bg = behind(el);
            out.color = hex(fg);
            if (bg) {
                out.background = hex(bg);
                const on = [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])), a = light(on), b = light(bg);
                out.contrast = `${((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2)}:1`;
            }
        } else if (rgba(s.backgroundColor)[3] > 0) out.background = hex(rgba(s.backgroundColor));
        if (/flex|grid/.test(s.display)) out.layout = `${s.display}${/flex/.test(s.display) ? ` ${s.flexDirection}${s.flexWrap === 'wrap' ? ' wrap' : ''}` : ''}, gap ${s.gap}, align ${s.alignItems}, justify ${s.justifyContent}`;
        if (sides('padding') !== '0px') out.padding = sides('padding');
        if (sides('margin') !== '0px') out.margin = sides('margin');
        if (s.borderTopWidth !== '0px' || s.borderBottomWidth !== '0px') out.border = `${s.borderTopWidth !== '0px' ? s.borderTopWidth : s.borderBottomWidth} ${s.borderTopStyle} ${hex(rgba(s.borderTopColor))}`;
        if (s.borderTopLeftRadius !== '0px') out.radius = s.borderTopLeftRadius;
        if (s.overflow !== 'visible') out.overflow = s.overflow;
        if (s.zIndex !== 'auto') out.layer = s.zIndex;
        return out;
    }

    /** The stylesheet rules that shape the element, the strongest last, with the file each comes from. */
    function rulesOf(el) {
        const out = []; let left = 25000;
        const read = (list, asset) => {
            for (const r of list) {
                if (left-- <= 0) return;
                if (r.selectorText !== undefined) {
                    let hit = false;
                    try { hit = el.matches(r.selectorText); } catch { /* a selector of a pseudo element */ }
                    if (hit && r.style && r.style.length && !/^(\*|html|body|:root|:where\(body\))$/.test(r.selectorText)) out.push({ selector: r.selectorText.slice(0, 200), asset });
                    if (hit && r.cssRules && r.cssRules.length) read(r.cssRules, asset);
                } else if (r.cssRules) {
                    if (r.media && !matchMedia(r.media.mediaText).matches) continue;
                    read(r.cssRules, asset);
                } else if (r.styleSheet) sheet(r.styleSheet);
            }
        };
        const sheet = (s) => { if (s.disabled) return; let rules; try { rules = s.cssRules; } catch { return; } read(rules, s.href || ''); };
        const scope = el.getRootNode();
        [...(scope.styleSheets || []), ...(scope.adoptedStyleSheets || [])].forEach(sheet);
        return out.slice(-8);
    }

    /** What stands next to it on each side, and how far away. */
    function besideOf(el) {
        const a = el.getBoundingClientRect(), best = {};
        if (!a.width && !a.height) return [];
        const over = (p, q, r, s) => Math.min(q, s) - Math.max(p, r) > 1;
        for (let up = el, i = 0; up && up.parentElement && i < 4; up = up.parentElement, i++) {
            for (const n of [...up.parentElement.children].slice(0, 200)) {
                if (n === up || n === api.ours || n.contains(el)) continue;
                const b = n.getBoundingClientRect();
                if (!b.width || !b.height || !seen(n)) continue;
                const row = over(a.top, a.bottom, b.top, b.bottom), col = over(a.left, a.right, b.left, b.right);
                const side = row && b.right <= a.left + 1 ? ['left', a.left - b.right] : row && b.left >= a.right - 1 ? ['right', b.left - a.right] : col && b.bottom <= a.top + 1 ? ['above', a.top - b.bottom] : col && b.top >= a.bottom - 1 ? ['below', b.top - a.bottom] : row && col ? ['overlapping', 0] : null;
                if (side && (!best[side[0]] || side[1] < best[side[0]].gap)) best[side[0]] = { side: side[0], gap: Math.max(0, Math.round(side[1])), name: nameOf(n) };
            }
            if (['left', 'right', 'above', 'below'].every((k) => best[k])) break;
        }
        return Object.values(best);
    }

    // Both a picked element and Find problems use these same box/overflow/target measurements.
    function measureWarnings(el, s = getComputedStyle(el), r = el.getBoundingClientRect(), wide = document.documentElement.clientWidth, x = 0) {
        const cw = el.clientWidth, ch = el.clientHeight, sw = el.scrollWidth, sh = el.scrollHeight;
        return { r, s, cw, ch, sw, sh, xClip: /hidden|clip|auto|scroll/.test(s.overflowX) && cw && sw > cw + 1,
            yClip: /hidden|clip/.test(s.overflowY) && ch && sh > ch + 1,
            outside: Math.max(r.right + x - wide, -r.left - x, 0),
            target: el.matches('a[href], button, input, select, textarea, [role="button"], [role="link"], summary') && Math.min(r.width, r.height) < 44 && r.width > 0 };
    }
    function warningsOf(el) {
        const out = [], m = measureWarnings(el), r = m.r;
        if (m.xClip) out.push(`its content is ${m.sw} px wide in a box of ${m.cw} px`);
        if (m.yClip) out.push(`its content is ${m.sh} px high in a box of ${m.ch} px`);
        if (m.outside > 1) out.push(`it reaches ${Math.round(m.outside)} px past the edge of the screen`);
        if (m.target) out.push(`a finger's target of ${Math.round(r.width)} x ${Math.round(r.height)} px (44 is the least)`);
        return out;
    }

    function element(el, allow, open) {
        const r = el.getBoundingClientRect(), typed = el.matches(TYPED);
        const label = scrub.line(scrub.text(el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') || '', allow), 80);
        return {
            name: nameOf(el), selector: selectorOf(el), role: el.getAttribute('role') || '',
            text: typed ? field(el, allow) : textOf(el, allow, open) || label,
            rect: { x: round(r.left + scrollX), y: round(r.top + scrollY), width: round(r.width), height: round(r.height) },
            look: lookOf(el), rules: rulesOf(el), beside: besideOf(el), warnings: warningsOf(el),
        };
    }

    function page(allow) {
        const h = document.documentElement, said = h.getAttribute('data-theme') || h.getAttribute('data-ov-theme') || '';
        const bg = behind(document.body || h);
        const theme = bg ? (light(bg) > 0.35 ? 'light' : 'dark') : /light/.test(said) ? 'light' : /dark/.test(said) ? 'dark' : matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        const ua = navigator.userAgent, b = /Firefox\/(\d+)/.exec(ua) || /Edg\/(\d+)/.exec(ua) || /Chrome\/(\d+)/.exec(ua);
        return {
            url: scrub.url(location.href), title: scrub.line(scrub.text(document.title, allow), 140), width: innerWidth, height: innerHeight, ratio: round(devicePixelRatio), theme, themeName: scrub.line(said, 60),
            touch: matchMedia('(pointer: coarse)').matches, language: h.lang || '', browser: b ? `${b[0].replace('/', ' ').replace('Edg', 'Edge')}, ${navigator.platform || ''}` : '',
            page: { width: h.scrollWidth, height: h.scrollHeight, y: Math.round(scrollY) }, service: scrub.line(h.getAttribute('data-ov-service') || '', 40),
        };
    }

    // ── What must not be shown ──────────────────────────────────────────────────────────────────────────────────────
    // Frames of other sites that show a picture and nobody's words; every other frame we cannot read is covered.
    const SHOWS = /^(www\.)?(youtube(-nocookie)?\.com|player\.twitch\.tv|clips\.twitch\.tv|player\.vimeo\.com|player\.kick\.com|openvibe\.(live|video|media|bot|games|pics)|play\.openvibe\.games)$/;
    function secrets() {
        const out = [], count = {};
        const add = (kind, near, rects, words) => { count[kind] = (count[kind] || 0) + 1; out.push({ key: `${kind} ${count[kind]}`, kind, el: near, near: nameOf(near), rects, words: words || null }); };
        const whole = (el) => () => [el.getBoundingClientRect()];
        const walk = (doc, dx, dy) => {
            const shift = (rects) => () => [...rects()].map((r) => new DOMRect(r.left + dx(), r.top + dy(), r.width, r.height));
            for (const el of doc.querySelectorAll(TYPED)) {
                if (!seen(el)) continue;
                const type = el.localName === 'input' ? el.type : '';
                if (/^(button|submit|reset|checkbox|radio|range|color|image|hidden|file)$/.test(type)) continue;
                const auto = (el.getAttribute('autocomplete') || '') + ' ' + (el.name || '') + ' ' + (el.id || '');
                const card = /\bcc-|card|cvc|cvv|iban|expir/i.test(auto);
                const filled = el.localName === 'select' ? card || /bday|country|address|tel/i.test(auto) : el.isContentEditable ? !!el.textContent.trim() : !!el.value;
                if (type === 'password' || card || filled) add(type === 'password' ? 'password' : card ? 'card field' : 'typed text', el, shift(whole(el)));
            }
            for (const el of doc.querySelectorAll('[data-ov-private]')) if (seen(el)) add('private part', el, shift(whole(el)));
            for (const f of doc.querySelectorAll('iframe, frame, embed, object')) {
                if (!seen(f) || f.getBoundingClientRect().width < 8) continue;
                let inner = null;
                try { inner = f.contentDocument; } catch { /* another site's frame */ }
                if (inner && inner.body) { walk(inner, () => dx() + f.getBoundingClientRect().left + f.clientLeft, () => dy() + f.getBoundingClientRect().top + f.clientTop); continue; }
                let host = ''; try { host = new URL(f.src || f.data || '', location.href).hostname; } catch { /* no address */ }
                if (!SHOWS.test(host)) add('frame we cannot read', f, shift(whole(f)));
            }
            const messages = messagesIn(doc);
            for (const n of texts(doc.body || doc.documentElement, 40000)) {
                const range = () => { const r = doc.createRange(); r.selectNodeContents(n); return r; };
                if (messages && isMessage(n)) { add('message', n.parentElement, shift(() => range().getClientRects())); continue; }
                if (!/[@\d]/.test(n.data)) continue;
                for (const h of scrub.find(n.data)) {
                    const word = n.data.slice(h.start, h.end), r = doc.createRange();
                    r.setStart(n, h.start); r.setEnd(n, h.end);
                    add(h.kind, n.parentElement, shift(() => r.getClientRects()), word);
                }
            }
        };
        walk(document, () => 0, () => 0);
        return out;
    }

    const api = { at, element, find, words: textOf, page, secrets, nameOf, selectorOf, measureWarnings, ours: null };   // ours: the layer the marks are drawn in, no neighbour of anything
    root.OVWbDescribe = api;
})(globalThis);
