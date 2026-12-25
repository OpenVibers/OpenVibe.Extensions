'use strict';
/**
 * api.coupons() follows `next`: a shop with more than one page of codes (the Coupons API pages by 200, with
 * ?offset=, ?limit=, total and next) comes back whole, each code once. A `next` that points elsewhere, goes
 * backwards or never ends is not followed; a later page that fails keeps the codes already read and says the list
 * is short (complete: false), except sign-in and a shop that is gone, which fail as the first page would.
 */
const assert = require('assert');
const http = require('http');
const { createApiClient } = require('../browser/lib/api');
const { check, done, recordingFetch, MERCHANT, COUPON, GOOD_TOKEN, REVOKED_TOKEN } = require('./helpers/harness');

const PATH = `/api/v1/merchants/${MERCHANT.id}/coupons`;
const ID_CHARS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const idOf = (n) => 'cpn_' + String(n).split('').map((d) => ID_CHARS[Number(d) + 10]).join('').padStart(26, '0');
const codes = (n) => Array.from({ length: n }, (_, i) => ({ ...COUPON, id: idOf(i + 1), code: `CODE${i + 1}` }));

/** The Coupons API's paging, as in its /api/v1/merchants/:id/coupons; `hook(u, auth)` can answer a request itself. */
function pagingStub(list, { hook = null, base = null } = {}) {
    const requests = [];
    const server = http.createServer((req, res) => {
        const u = new URL(req.url, 'http://x');
        requests.push({ url: req.url, headers: req.headers });
        const send = (status, obj, delay = 0) => setTimeout(() => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }, delay);
        const custom = hook && hook(u, req.headers.authorization || '', requests.length);
        if (custom) return send(custom.status, custom.body, custom.delay || 0);
        if (u.pathname !== PATH) return send(404, { code: 'route.not_found' });
        const offset = Number(u.searchParams.get('offset') || 0);
        const limit = Number(u.searchParams.get('limit') || 200);
        const rows = list.slice(offset, offset + limit);
        const next = offset + rows.length < list.length ? `${base || origin}${PATH}?offset=${offset + limit}&limit=${limit}` : null;
        send(200, { merchant: MERCHANT, coupons: rows, left_out: 3, total: list.length, offset, limit, next });
    });
    let origin = '';
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
        origin = `http://127.0.0.1:${server.address().port}`;
        resolve({ origin, requests, close: () => new Promise((r) => server.close(r)) });
    }));
}

const client = (stub, extra = {}) => {
    const f = recordingFetch();
    return { f, api: createApiClient({ origin: stub.origin, fetch: f, getToken: async () => GOOD_TOKEN, ...extra }) };
};

(async () => {
    await check('a shop with 450 codes: every code once, in order, over three pages', async () => {
        const all = codes(450);
        const stub = await pagingStub(all);
        const { f, api } = client(stub);
        const out = await api.coupons(MERCHANT.id);
        assert.deepStrictEqual(out.coupons.map((c) => c.id), all.map((c) => c.id));
        assert.deepStrictEqual([out.total, out.left_out, out.complete], [450, 3, true]);
        assert.deepStrictEqual(stub.requests.map((r) => r.url), [PATH, `${PATH}?offset=200&limit=200`, `${PATH}?offset=400&limit=200`]);
        for (const r of stub.requests) assert.strictEqual(r.headers.authorization, `Bearer ${GOOD_TOKEN}`);
        for (const c of f.calls) { assert.strictEqual(c.opts.credentials, 'omit'); assert.strictEqual(c.opts.referrerPolicy, 'no-referrer'); assert.strictEqual(c.opts.redirect, 'error'); }
        assert.ok(!('next' in out) && !('offset' in out) && !('limit' in out), 'one list, not a page');
        await stub.close();
    });

    await check('a server that does not page yet (no next): one request, the same answer as before', async () => {
        const stub = await pagingStub([], { hook: () => ({ status: 200, body: { merchant: MERCHANT, coupons: [COUPON], left_out: 0 } }) });
        const out = await client(stub).api.coupons(MERCHANT.id);
        assert.deepStrictEqual([out.coupons, out.left_out, out.complete, stub.requests.length], [[COUPON], 0, true, 1]);
        await stub.close();
    });

    await check('a next on another origin is read for its offset only: nothing is sent there', async () => {
        const all = codes(250);
        const stub = await pagingStub(all, { base: 'https://elsewhere.example' });
        const { f, api } = client(stub);
        const out = await api.coupons(MERCHANT.id);
        assert.deepStrictEqual([out.coupons.length, out.complete], [250, true]);
        for (const c of f.calls) assert.ok(c.url.startsWith(stub.origin + PATH), c.url);
        await stub.close();
    });

    await check('a next to another path, backwards, in place or malformed is not followed, and the list says it is short', async () => {
        const bad = [
            `/api/v1/merchants/mer_01K5ZK3M9P2Q4R6S8T0V2W4X60/coupons?offset=200&limit=200`,
            `/api/v1/coupons/report?offset=200&limit=200`,
            `${PATH}?offset=0&limit=200`,
            `${PATH}?offset=-5&limit=200`,
            `${PATH}?offset=200&limit=5000`,
            `${PATH}?offset=abc&limit=200`,
            `${PATH}?limit=200`,
            'http://[bad',
            42,
        ];
        for (const next of bad) {
            const stub = await pagingStub([], { hook: () => ({ status: 200, body: { merchant: MERCHANT, coupons: [COUPON], left_out: 0, total: 900, next } }) });
            const out = await client(stub).api.coupons(MERCHANT.id);
            assert.deepStrictEqual([out.coupons.length, out.complete, stub.requests.length], [1, false, 1], String(next));
            await stub.close();
        }
    });

    await check('a next that never ends stops at maxPages and says the list is short', async () => {
        const stub = await pagingStub([], { hook: (u, a, n) => ({ status: 200, body: { merchant: MERCHANT, coupons: [{ ...COUPON, id: idOf(n) }], total: 99999, offset: Number(u.searchParams.get('offset') || 0), next: `${PATH}?offset=${n * 200}&limit=200` } }) });
        const out = await client(stub, { maxPages: 4 }).api.coupons(MERCHANT.id);
        assert.deepStrictEqual([stub.requests.length, out.coupons.length, out.complete], [4, 4, false]);
        await stub.close();
    });

    await check('a later page busy, down, too slow or with no list: the codes already read stay, complete is false', async () => {
        for (const later of [{ status: 503, body: { code: 'unavailable' } }, { status: 429, body: { code: 'lookup.rate_limited' } }, { status: 200, body: {}, delay: 300 }, { status: 200, body: {} }, { status: 200, body: { coupons: 'x', next: null } }]) {
            const stub = await pagingStub(codes(300), { hook: (u) => (u.searchParams.get('offset') ? later : null) });
            const out = await client(stub, { timeoutMs: 100 }).api.coupons(MERCHANT.id);
            assert.deepStrictEqual([out.coupons.length, out.complete, out.total], [200, false, 300], JSON.stringify(later));
            await stub.close();
        }
    });

    await check('signed out, refused or the shop gone while paging: it fails as the first page would', async () => {
        for (const [status, code] of [[401, 'token.revoked'], [403, 'token.scope'], [404, 'merchant.not_found']]) {
            const stub = await pagingStub(codes(300), { hook: (u) => (u.searchParams.get('offset') ? { status, body: { code } } : null) });
            await assert.rejects(client(stub).api.coupons(MERCHANT.id), (e) => e.status === status && e.code === code);
            await stub.close();
        }
        const stub = await pagingStub(codes(300), { hook: (u, auth) => (auth === `Bearer ${REVOKED_TOKEN}` ? { status: 401, body: { code: 'token.revoked' } } : null) });
        let token = GOOD_TOKEN;
        const f = recordingFetch();
        const api = createApiClient({ origin: stub.origin, fetch: (url, o) => { const p = f(url, o); token = REVOKED_TOKEN; return p; }, getToken: async () => token });
        await assert.rejects(api.coupons(MERCHANT.id), (e) => e.code === 'token.revoked', 'the token is read again for each page');
        await stub.close();
    });

    await check('a code added while paging shifts the next page by one: no code shows twice', async () => {
        const all = codes(400);
        const later = [{ ...COUPON, id: idOf(9999), code: 'NEW' }, ...all];
        const stub = await pagingStub([], { hook: (u) => {
            const offset = Number(u.searchParams.get('offset') || 0);
            const list = offset ? later : all;
            const rows = list.slice(offset, offset + 200);
            return { status: 200, body: { merchant: MERCHANT, coupons: rows, total: list.length, offset, next: offset + rows.length < list.length ? `${PATH}?offset=${offset + 200}&limit=200` : null } };
        } });
        const out = await client(stub).api.coupons(MERCHANT.id);
        const ids = out.coupons.map((c) => c.id);
        assert.strictEqual(new Set(ids).size, ids.length);
        assert.deepStrictEqual(ids, all.map((c) => c.id), 'the code at the shifted edge once, every earlier code still there');
        assert.deepStrictEqual([out.total, out.complete], [401, true]);
        await stub.close();
    });

    await check('the previous release answers a later page (it ignores ?offset=, gives the first page again): the list says it is short', async () => {
        const all = codes(450);
        const stub = await pagingStub(all, { hook: (u) => (u.searchParams.get('offset')
            ? { status: 200, body: { merchant: MERCHANT, coupons: all.slice(0, 200), left_out: 0 } } : null) });
        const out = await client(stub).api.coupons(MERCHANT.id);
        assert.deepStrictEqual(out.coupons.map((c) => c.id), all.slice(0, 200).map((c) => c.id));
        assert.deepStrictEqual([out.total, out.complete, stub.requests.length], [450, false, 2]);
        await stub.close();
    });

    await check('two lookups at once each get the whole list, on their own', async () => {
        const stub = await pagingStub(codes(450));
        const { api } = client(stub);
        const [a, b] = await Promise.all([api.coupons(MERCHANT.id), api.coupons(MERCHANT.id)]);
        assert.deepStrictEqual([a.coupons.length, b.coupons.length, a.complete, b.complete], [450, 450, true, true]);
        assert.notStrictEqual(a.coupons, b.coupons);
        assert.strictEqual(stub.requests.length, 6);
        await stub.close();
    });

    done();
})();
