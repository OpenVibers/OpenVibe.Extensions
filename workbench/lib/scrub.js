/*
 * What never leaves a page in a note: e-mail addresses, phone numbers, street addresses, card numbers, keys, IP
 * addresses, and whatever an address (URL) carries that opens something. One rule for the words of a note, the prompt
 * made from it and the patches over a picture.
 *
 *   OVWbScrub.find(text)          → [{ start, end, kind }], in order, never overlapping
 *   OVWbScrub.text(text, allow)   → the text with each find as "[covered: email]"; `allow` is a Set of exact strings the
 *                                   writer uncovered on purpose
 *   OVWbScrub.url(address)        → the address without a sign-in, a key or a code in it
 *   OVWbScrub.line(text, max)     → one plain line: no control or direction characters, cut at max
 *
 * Every pattern has an upper bound, so a page of 100,000 characters takes milliseconds.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbScrub = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const luhn = function (digits) {
        let sum = 0;
        for (let i = 0; i < digits.length; i++) {
            let d = Number(digits[digits.length - 1 - i]);
            if (i % 2) { d *= 2; if (d > 9) d -= 9; }
            sum += d;
        }
        return sum % 10 === 0;
    };
    const STREET = 'Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Terrace|Circle|Cir|Parkway|Pkwy|Highway|Hwy|Square|Sq|Way';
    const RULES = [
        { kind: 'key', re: /\b(?:sk|pk|rk|gh[opsu]|github_pat|xox[abprs]|glpat|npm|cpx|hbt|wbt|whsec|AKIA|AIza|eyJ|Bearer )[-_A-Za-z0-9.]{12,600}/g },
        { kind: 'key', re: /\b[A-Za-z0-9_-]{36,600}\b/g, ok: (s) => /\d/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s) || /^[0-9a-f]{40,}$/i.test(s) },
        { kind: 'email', re: /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,4}/g },
        { kind: 'card number', re: /\b\d(?:[ -]?\d){12,18}\b/g, ok: (s) => { const d = s.replace(/\D/g, ''); return (d.length !== 13 || d[0] === '4') && luhn(d); } },
        { kind: 'phone number', re: /(?<![\w.])(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\) ?|\d{2,4}[ .-])\d{3}[ .-]\d{4}\b/g },
        { kind: 'phone number', re: /(?<![\w.])\+\d(?:[ .-]?\d){7,13}\b/g },
        { kind: 'address', re: new RegExp(`\\b\\d{1,6} (?:[NSEW]\\.? )?(?:[A-Z0-9][A-Za-z0-9'.-]{0,20} ){1,4}(?:${STREET})\\b\\.?(?:,? (?:Apt|Unit|Suite|#) ?[A-Za-z0-9-]{1,8})?`, 'g') },
        { kind: 'IP address', re: /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\w.])/g },
    ];

    function find(text) {
        const s = String(text == null ? '' : text);
        const hits = [];
        for (const rule of RULES) {
            rule.re.lastIndex = 0;
            for (let m; (m = rule.re.exec(s));) {
                if (!m[0]) { rule.re.lastIndex++; continue; }
                if (!rule.ok || rule.ok(m[0])) hits.push({ start: m.index, end: m.index + m[0].length, kind: rule.kind });
            }
        }
        hits.sort((a, b) => a.start - b.start || b.end - a.end);
        const out = [];
        for (const h of hits) if (!out.length || h.start >= out[out.length - 1].end) out.push(h);
        return out;
    }

    function text(value, allow) {
        const s = String(value == null ? '' : value);
        let out = '', at = 0;
        for (const h of find(s)) {
            const word = s.slice(h.start, h.end);
            out += s.slice(at, h.start) + (allow && allow.has(word) ? word : `[covered: ${h.kind}]`);
            at = h.end;
        }
        return out + s.slice(at);
    }

    // What an address may carry that opens something for whoever holds it.
    const SECRET_PARAM = /(^|[_-])(token|key|secret|code|state|sig|signature|auth|session|sid|ticket|vt|pass|password|pwd|otp|nonce|jwt|credential|email|phone)([_-]|$)/i;
    function url(address) {
        let u;
        try { u = new URL(String(address)); } catch { return ''; }
        if (!/^https?:$/.test(u.protocol)) return `${u.protocol}//…`;
        u.username = ''; u.password = '';
        const cover = (params) => {
            let touched = false;
            for (const [k, v] of [...params]) if (SECRET_PARAM.test(k) || find(v).length || v.length > 200) { params.set(k, 'covered'); touched = true; }
            return touched;
        };
        cover(u.searchParams);
        if (/=/.test(u.hash)) { const p = new URLSearchParams(u.hash.slice(1)); if (cover(p)) u.hash = p.toString(); }
        return u.origin + text(u.pathname) + u.search + text(u.hash);
    }

    // Control characters, and the ones that turn the direction of text round or are not seen at all.
    const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]|[\u{e0000}-\u{e007f}]/gu;
    function line(value, max) {
        const s = String(value == null ? '' : value).replace(/[\t\n\r]+/g, ' ').replace(UNSEEN, '').replace(/ {2,}/g, ' ').trim();
        const n = max || 300;
        return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
    }

    return { find, text, url, line };
});
