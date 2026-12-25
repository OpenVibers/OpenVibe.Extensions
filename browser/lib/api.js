/*
 * The OpenVibe.Coupons public API client — the only code in the extension that makes requests.
 *
 *   const api = createApiClient({ origin, fetch, getToken });
 *   await api.resolve('shop.example.com')      GET  /api/v1/merchants/resolve?host=…   → merchant | null
 *   await api.coupons('mer_…')                 GET  /api/v1/merchants/:id/coupons      → { merchant, coupons, left_out, total, complete }
 *                                              (follows `next` page by page, up to maxPages; see nextStep below)
 *   await api.report('cpn_…', 'worked')        POST /api/v1/coupons/:id/report         (needs a token)
 *   await api.check(token)                     is this install token accepted? (a lookup with it)
 *
 * What it sends: a hostname, a merchant id, a code id, "worked"/"failed" (+ an optional reason),
 * and — only if you connected the extension — your cpx_ install token. Never cookies
 * (credentials: 'omit'), never a Referer (referrerPolicy: 'no-referrer'), never a page URL.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVApi = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const MERCHANT_RE = /^mer_[0-9A-HJKMNP-TV-Z]{26}$/;
    const COUPON_RE = /^cpn_[0-9A-HJKMNP-TV-Z]{26}$/;
    const HOST_RE = /^[a-z0-9.-]{3,253}$/;
    const TOKEN_RE = /^cpx_[A-Za-z0-9_-]{43}$/;
    const OUTCOMES = ['worked', 'failed'];
    const REASONS = ['invalid', 'expired', 'min_spend_not_met', 'not_eligible', 'other'];

    class ApiError extends Error {
        constructor(status, code, detail) {
            super(detail || code || ('HTTP ' + status));
            this.name = 'ApiError';
            this.status = status;
            this.code = code || null;
        }
    }

    /**
     * The page a `next` link asks for, as { offset, limit }, or null when it is not one we follow. Only the offset and
     * limit are taken from it: the request goes to our own origin and this shop's path, never to the link itself, and
     * the offset must move forward, so a bad link cannot send the token elsewhere or loop.
     */
    function nextStep(next, path, offset) {
        let u;
        try { u = new URL(String(next), 'https://openvibe.coupons'); } catch (e) { return null; }
        if (u.pathname !== path) return null;
        const o = u.searchParams.get('offset');
        const l = u.searchParams.get('limit');
        if (!/^\d{1,9}$/.test(o || '') || !/^\d{1,3}$/.test(l || '')) return null;
        const step = { offset: Number(o), limit: Number(l) };
        if (step.offset <= offset || step.limit < 1 || step.limit > 200) return null;
        return step;
    }

    function createApiClient(opts) {
        const origin = String(opts.origin || '').replace(/\/+$/, '');
        if (!/^https:\/\/[a-z0-9.-]+$/.test(origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
            throw new TypeError('origin must be an https origin (http only for localhost development)');
        }
        const doFetch = opts.fetch;
        const getToken = opts.getToken || (async function () { return null; });
        const timeoutMs = opts.timeoutMs || 8000;
        const maxPages = opts.maxPages || 10;

        async function request(method, path, { body = null, token } = {}) {
            const headers = { Accept: 'application/json' };
            const t = token === undefined ? await getToken() : token;
            if (t) {
                if (!TOKEN_RE.test(t)) throw new ApiError(0, 'token.malformed', 'the saved token is not a cpx_ token');
                headers.Authorization = 'Bearer ' + t;
            }
            if (body) headers['Content-Type'] = 'application/json';
            const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
            const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs) : null;
            let res;
            try {
                res = await doFetch(origin + path, {
                    method: method,
                    headers: headers,
                    body: body ? JSON.stringify(body) : undefined,
                    credentials: 'omit',
                    referrerPolicy: 'no-referrer',
                    redirect: 'error',
                    signal: ctrl ? ctrl.signal : undefined,
                });
            } catch (err) {
                throw new ApiError(0, err && err.name === 'AbortError' ? 'network.timeout' : 'network.error', 'could not reach OpenVibe.Coupons');
            } finally {
                if (timer) clearTimeout(timer);
            }
            let data = null;
            try { data = await res.json(); } catch (e) { data = null; }
            if (!res.ok) throw new ApiError(res.status, data && data.code, data && (data.detail || data.error));
            return data;
        }

        return {
            async resolve(hostname) {
                if (!HOST_RE.test(String(hostname || ''))) throw new TypeError('a hostname is required');
                try {
                    const out = await request('GET', '/api/v1/merchants/resolve?host=' + encodeURIComponent(hostname));
                    return out && out.merchant ? out.merchant : null;
                } catch (err) {
                    if (err.status === 404) return null;
                    throw err;
                }
            },
            async coupons(merchantId) {
                if (!MERCHANT_RE.test(String(merchantId || ''))) throw new TypeError('a merchant id is required');
                const path = '/api/v1/merchants/' + merchantId + '/coupons';
                const first = await request('GET', path);
                const seen = new Set();
                const coupons = [];
                const add = function (list) {
                    for (const c of Array.isArray(list) ? list : []) {
                        if (!c || seen.has(c.id)) continue;   // a code added while we paged shifts the next page by one
                        seen.add(c.id);
                        coupons.push(c);
                    }
                };
                add(first && first.coupons);
                const out = Object.assign({}, first, { coupons: coupons, complete: true });
                let next = first && first.next;
                let offset = 0;
                let pages = 1;
                while (next) {
                    const step = nextStep(next, path, offset);
                    if (!step || pages >= maxPages) { out.complete = false; break; }
                    let page;
                    try {
                        page = await request('GET', path + '?offset=' + step.offset + '&limit=' + step.limit);
                    } catch (err) {
                        // Signed out, refused or the shop gone while we paged: the same answer as on the first page.
                        if (err.status === 401 || err.status === 403 || err.status === 404) throw err;
                        out.complete = false;   // busy or unreachable: keep the codes we have, and say the list is short
                        break;
                    }
                    if (!page || !Array.isArray(page.coupons)) { out.complete = false; break; }   // an answer with no list is not the end
                    // Not the page we asked for (a release that ignores ?offset= answers the first page again, with no
                    // next): that is not the end of the list either.
                    if (page.offset !== step.offset) { out.complete = false; break; }
                    pages += 1;
                    offset = step.offset;
                    add(page.coupons);
                    if (page.merchant) out.merchant = page.merchant;
                    if (typeof page.left_out === 'number') out.left_out = page.left_out;
                    if (typeof page.total === 'number') out.total = page.total;
                    next = page.next;
                }
                delete out.next; delete out.offset; delete out.limit;
                return out;
            },
            async report(couponId, outcome, reason) {
                if (!COUPON_RE.test(String(couponId || ''))) throw new TypeError('a code id is required');
                if (OUTCOMES.indexOf(outcome) === -1) throw new TypeError('outcome must be worked or failed');
                const body = { outcome: outcome };
                if (outcome === 'failed' && reason && REASONS.indexOf(reason) !== -1) body.reason = reason;
                const token = await getToken();
                if (!token) throw new ApiError(401, 'auth.required', 'connect the extension to report');
                return request('POST', '/api/v1/coupons/' + couponId + '/report', { body: body, token: token });
            },
            /** true when the token is accepted, false when it is refused (401/403); throws on other errors. */
            async check(token) {
                if (!TOKEN_RE.test(String(token || ''))) return false;
                try {
                    await request('GET', '/api/v1/merchants/resolve?host=openvibe.coupons', { token: token });
                    return true;
                } catch (err) {
                    if (err.status === 404) return true;
                    if (err.status === 401 || err.status === 403) return false;
                    throw err;
                }
            },
        };
    }

    return { createApiClient, ApiError, TOKEN_RE, OUTCOMES, REASONS };
});
