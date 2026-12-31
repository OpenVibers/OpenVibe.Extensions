/*
 * The staff's shared notes on OpenVibe.Codes: the one place in the Workbench that asks the network, and the only address
 * it asks. The person is signed in by the Companion (lib/auth.js); Codes decides who is staff, on every call.
 *
 *   OVWbCloud.create({ auth, fetch }) → { ready(), account(), me(), save(), read(), list(), filters(), same(), comment(), status(), send(), approve(), back(), remove(), addPicture(), picture() }
 *   and the live link of one tab (panel/live.js): link(), beat(), unlink(), asks(), reply(), showPicture()
 *
 * What goes wrong is an error with a plain `code`: signed_out, not_staff, changed (with `revision`), offline (try later),
 * other_account (the note was written for another account), refused.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbCloud = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const BASE = 'https://openvibe.codes/api/v1/workbench', SCOPE = 'workbench';
    const fail = (code, message, more) => Object.assign(new Error(message), { code }, more);

    const claimsOf = (token) => { try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) || {}; } catch { return {}; } };
    const scopesOf = (token) => String(claimsOf(token).scope || '').split(/\s+/);
    /** Which account a token is for; only ever compared with another token's answer on this device. */
    const accountOf = (token) => { const c = claimsOf(token); return String(c.sub || c.subject_id || '') || null; };

    function create({ auth, fetch: ask }) {
        let last = null;   // the token of the last call: the one request that leaves as the panel closes cannot wait for one
        async function tokenOf() {
            let t = null;
            try { t = await auth.accessToken(); } catch { /* signed out, or Network is away */ }
            if (!t || !scopesOf(t).includes(SCOPE)) throw fail('signed_out', 'Sign in to share notes with the staff.');
            return (last = t);
        }
        /** Sent now, without waiting for anything, and let go on after this page is gone. */
        function leave(method, path) {
            if (!last) return;
            try { ask(BASE + path, { method, headers: { Authorization: `Bearer ${last}` }, keepalive: true, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer' }).catch(() => {}); } catch { /* the page is going */ }
        }
        async function call(method, path, o = {}) {
            const token = await tokenOf();
            // A note goes out only for the account it was written for, checked on the token that carries it.
            if (o.as && accountOf(token) !== o.as) throw fail('other_account', 'This note was written while another account was signed in, so it stays on this device.');
            const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
            if (o.json !== undefined) headers['Content-Type'] = 'application/json';
            if (o.blob) headers['Content-Type'] = o.blob.type;
            let res;
            try {
                res = await ask(BASE + path, { method, headers, body: o.json !== undefined ? JSON.stringify(o.json) : o.blob, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(o.wait || (o.blob ? 60000 : 20000)) });
            } catch { throw fail('offline', 'OpenVibe.Codes does not answer. The note is kept here and goes out later.'); }
            if (res.ok) return o.raw ? await res.blob() : await res.json();
            const p = await res.json().catch(() => ({})), said = String(p.detail || p.title || '').slice(0, 200);
            if (res.status === 401 || p.code === 'auth.scope') throw fail('signed_out', 'Sign in to share notes with the staff.');
            if (p.code === 'workbench.staff_only') throw fail('not_staff', 'Your account is not on the staff list, so notes stay on this device.');
            if (res.status === 409 && p.code === 'workbench.changed') throw fail('changed', 'This note was changed somewhere else meanwhile.', { revision: (p.extensions || p).revision });
            if (res.status === 429 || res.status >= 500) throw fail('offline', said || 'OpenVibe.Codes is busy. The note goes out later.');
            throw fail('refused', said || `OpenVibe.Codes refused it (${res.status}).`, { status: res.status });
        }
        const at = (id) => `/notes/${encodeURIComponent(id)}`, link = (id) => `/link/${encodeURIComponent(id)}`;
        return {
            ready: async () => { try { await tokenOf(); return true; } catch { return false; } },
            account: async () => { try { return accountOf(await tokenOf()); } catch { return null; } },
            me: () => call('GET', '/me'),
            save: (id, note, revision, as) => call('PUT', at(id), { json: revision ? { note, revision } : { note }, as }),
            read: (id) => call('GET', at(id)),
            list: (q) => call('GET', `/notes?${new URLSearchParams(Object.entries(q || {}).filter(([, v]) => v))}`),
            filters: () => call('GET', '/filters'),
            same: (url, selectors, except) => call('POST', '/same', { json: { url, selectors, except } }),
            comment: (id, text) => call('POST', `${at(id)}/comments`, { json: { text } }),
            status: (id, status) => call('POST', `${at(id)}/status`, { json: { status } }),
            // `read`: the note as the person had it before them ({ revision, comments, pictures }); Codes sends nothing else.
            send: (id, read, text) => call('POST', `${at(id)}/send`, { json: { ...read, ...(text ? { text } : {}) } }),
            approve: (id, read) => call('POST', `${at(id)}/approve`, { json: read }),
            back: (id) => call('POST', `${at(id)}/back`, { json: {} }),
            remove: (id) => call('DELETE', at(id)),
            addPicture: (id, pic, name, blob, as) => call('PUT', `${at(id)}/pictures/${encodeURIComponent(pic)}?name=${encodeURIComponent(name)}`, { blob, as }),
            removePicture: (id, pic) => call('DELETE', `${at(id)}/pictures/${encodeURIComponent(pic)}`),
            picture: (id, pic) => call('GET', `${at(id)}/pictures/${encodeURIComponent(pic)}`, { raw: true }),
            // The live link: started from the extension only, for one tab; Codes waits up to 25 s before it answers `asks`.
            link: (note, tab) => call('POST', '/link', { json: { note, tab } }),
            beat: (id, body) => call('PUT', link(id), { json: body }),
            unlink: (id, now) => (now ? Promise.resolve(leave('DELETE', link(id))) : call('DELETE', link(id))),
            asks: (id, after) => call('GET', `${link(id)}/asks?after=${Number(after) || 0}`, { wait: 35000 }),
            reply: (id, ask, body) => call('POST', `${link(id)}/asks/${encodeURIComponent(ask)}`, { json: body }),
            showPicture: (id, ask, blob) => call('PUT', `${link(id)}/asks/${encodeURIComponent(ask)}/picture`, { blob }),
        };
    }
    return { create, scopesOf, accountOf, BASE, SCOPE };
});
