/* Made by scripts/workbench-sites.js from openvibe-contracts' service register: run it again when a site is added. */
/*
 *   OVWbSites.of(address)         → { host, ours, name, repository }   ours: a page our own code draws
 *   OVWbSites.fileOf(address, asset)  → { repository, file, sure }     where a script or stylesheet comes from
 *
 * Only a name in the register is ours. A member's own site (a name under openvibe.website, or their own domain) is not:
 * we host it, they write it. Nor is a name that only looks like one of ours.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbSites = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const SITES = /* SITES */ {};
    const SHARED = 'OpenVibers/OpenVibe.Shared';

    function of(address) {
        let host = '';
        try { const u = new URL(String(address)); if (/^https?:$/.test(u.protocol)) host = u.hostname.toLowerCase().replace(/^www\./, ''); } catch { /* not an address */ }
        const known = Object.prototype.hasOwnProperty.call(SITES, host) ? SITES[host] : null;
        return { host, ours: !!known, name: known ? known[0] : host, repository: known ? known[1] : null };
    }

    /** Our sites serve public/ as it lies in the repository, and /shared/ from the shared library. */
    function fileOf(address, asset) {
        const site = of(address);
        let u;
        try { u = new URL(String(asset), String(address)); } catch { return null; }
        const from = of(u.href);
        if (!site.ours || !from.ours) return null;
        const p = u.pathname.replace(/^\/+/, '').replace(/[^A-Za-z0-9._/@-]/g, '').slice(0, 200);
        if (!/\.(css|js|mjs)$/.test(p) || p.includes('..')) return null;
        if (p.startsWith('shared/')) return { repository: SHARED, file: p.slice('shared/'.length), sure: true };
        return from.repository ? { repository: from.repository, file: `public/${p}`, sure: false } : null;
    }

    return { of, fileOf, SITES };
});
