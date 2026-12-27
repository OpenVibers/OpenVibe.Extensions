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
    const SITES = {
        'admin.openvibe.network': ['OpenVibe.Network', 'OpenVibers/OpenVibe.Network'],
        'ai.openvibe.services': ['OpenVibe.AI', 'OpenVibers/OpenVibe.AI'],
        'api.openvibe.network': ['OpenVibe.Network', 'OpenVibers/OpenVibe.Network'],
        'api.openvibe.zone': ['OpenVibe.Zone', 'OpenVibers/OpenVibe.Zone'],
        'auth.openvibe.network': ['OpenVibe.Network', 'OpenVibers/OpenVibe.Network'],
        'bench.openvibe.services': ['OpenVibe.Bench', 'OpenVibers/OpenVibe.Bench'],
        'billing.openvibe.network': ['OpenVibe.Billing', 'OpenVibers/OpenVibe.Billing'],
        'connect.openvibe.link': ['OpenVibe Connect', 'OpenVibers/OpenVibe.Connect'],
        'connect.openvibe.website': ['OpenVibe Connect', 'OpenVibers/OpenVibe.Connect'],
        'git.openvibe.codes': ['OpenVibe.Git', 'OpenVibers/OpenVibe-Git'],
        'ingest.openre.stream': ['OpenRe.Stream', 'OpenVibers/OpenRestream'],
        'ingest.openvibe.live': ['OpenVibe.Live', 'OpenVibers/OpenVibe.Live'],
        'inventory.openvibe.network': ['OpenVibe.Inventory', 'OpenVibers/OpenVibe.Inventory'],
        'my.openvibe.network': ['OpenVibe.Network', 'OpenVibers/OpenVibe.Network'],
        'open.shoes': ['OpenVibe.Shoes', 'OpenVibers/OpenVibe.Shoes'],
        'openre.stream': ['OpenRe.Stream', 'OpenVibers/OpenRestream'],
        'openvibe.actor': ['OpenVibe.Actor', 'OpenVibers/OpenVibe.Actor'],
        'openvibe.blog': ['OpenVibe.Blog', 'OpenVibers/OpenVibe.Blog'],
        'openvibe.bot': ['OpenVibe.Bot', 'OpenVibers/OpenVibe.Bot'],
        'openvibe.cam': ['OpenVibe.Cam', 'OpenVibers/OpenVibe.Cam'],
        'openvibe.casino': ['OpenVibe.Casino', 'OpenVibers/OpenVibe.Casino'],
        'openvibe.chat': ['OpenVibe.Chat', 'OpenVibers/OpenVibe.Chat'],
        'openvibe.codes': ['OpenVibe.Codes', 'OpenVibers/OpenVibe.Codes'],
        'openvibe.community': ['OpenVibe.Community', 'OpenVibers/OpenVibe.Community'],
        'openvibe.compare': ['OpenVibe.Compare', 'OpenVibers/OpenVibe.Compare'],
        'openvibe.computer': ['OpenVibe.Computer', 'OpenVibers/OpenVibe.Computer'],
        'openvibe.coupons': ['OpenVibe.Coupons', 'OpenVibers/OpenVibe.Coupons'],
        'openvibe.deals': ['OpenVibe.Deals', 'OpenVibers/OpenVibe.Deals'],
        'openvibe.design': ['OpenVibe.Design', 'OpenVibers/OpenVibe.Design'],
        'openvibe.directory': ['OpenVibe.Directory', 'OpenVibers/OpenVibe.Directory'],
        'openvibe.domains': ['OpenVibe.Domains', 'OpenVibers/OpenVibe.Domains'],
        'openvibe.download': ['OpenVibe.MediaHub', 'OpenVibers/OpenVibe.MediaHub'],
        'openvibe.email': ['OpenVibe.Mail', 'OpenVibers/OpenVibe.Mail'],
        'openvibe.events': ['OpenVibe.Events', 'OpenVibers/OpenVibe.Events'],
        'openvibe.exchange': ['OpenVibe.Exchange', 'OpenVibers/OpenVibe.Exchange'],
        'openvibe.expert': ['OpenVibe.Actor', 'OpenVibers/OpenVibe.Actor'],
        'openvibe.finance': ['OpenVibe.Finance', 'OpenVibers/OpenVibe.Finance'],
        'openvibe.food': ['OpenVibe.Food', 'OpenVibers/OpenVibe.Food'],
        'openvibe.fun': ['OpenVibe.Fun', 'OpenVibers/OpenVibe.Fun'],
        'openvibe.games': ['OpenVibe.Games', 'OpenVibers/OpenVibe.Games'],
        'openvibe.help': ['OpenVibe.Help', 'OpenVibers/OpenVibe.Help'],
        'openvibe.homes': ['OpenVibe.Rent', 'OpenVibers/OpenVibe.Rent'],
        'openvibe.host': ['OpenVibe.Host', 'OpenVibers/OpenVibe.Host'],
        'openvibe.link': ['OpenVibe.Network', 'OpenVibers/OpenVibe.Network'],
        'openvibe.live': ['OpenVibe.Live', 'OpenVibers/OpenVibe.Live'],
        'openvibe.locker': ['OpenVibe.Locker', 'OpenVibers/OpenVibe.Locker'],
        'openvibe.markets': ['OpenVibe.Markets', 'OpenVibers/OpenVibe.Markets'],
        'openvibe.media': ['OpenVibe.Media', 'OpenVibers/OpenVibe.Media'],
        'openvibe.meme': ['OpenVibe.Meme', 'OpenVibers/OpenVibe.Meme'],
        'openvibe.my': ['OpenVibe.Network', 'OpenVibers/OpenVibe.Network'],
        'openvibe.network': ['OpenVibe.Network', 'OpenVibers/OpenVibe.Network'],
        'openvibe.news': ['OpenVibe.News', 'OpenVibers/OpenVibe.News'],
        'openvibe.party': ['OpenVibe.Chat', 'OpenVibers/OpenVibe.Chat'],
        'openvibe.pics': ['OpenVibe.MediaHub', 'OpenVibers/OpenVibe.MediaHub'],
        'openvibe.quest': ['OpenVibe.Quest', 'OpenVibers/OpenVibe.Quest'],
        'openvibe.rent': ['OpenVibe.Rent', 'OpenVibers/OpenVibe.Rent'],
        'openvibe.report': ['OpenVibe.Report', 'OpenVibers/OpenVibe.Report'],
        'openvibe.reviews': ['OpenVibe.Reviews', 'OpenVibers/OpenVibe.Reviews'],
        'openvibe.run': ['OpenVibe.Run', 'OpenVibers/OpenVibe.Run'],
        'openvibe.services': ['OpenVibe.Services', 'OpenVibers/OpenVibe.Services'],
        'openvibe.space': ['OpenVibe.Space', 'OpenVibers/OpenVibe.Space'],
        'openvibe.studio': ['OpenVibe.Studio', 'OpenVibers/OpenVibe.Studio'],
        'openvibe.surf': ['OpenVibe.Surf', 'OpenVibers/OpenVibe.Surf'],
        'openvibe.tips': ['OpenVibe.Tips', 'OpenVibers/OpenVibe.Tips'],
        'openvibe.today': ['OpenVibe.Today', 'OpenVibers/OpenVibe.Today'],
        'openvibe.tools': ['OpenVibe.Tools', 'OpenVibers/OpenVibe.Tools'],
        'openvibe.tours': ['OpenVibe.Tours', 'OpenVibers/OpenVibe.Tours'],
        'openvibe.trade': ['OpenVibe.Trade', 'OpenVibers/OpenVibe.Trade'],
        'openvibe.video': ['OpenVibe.MediaHub', 'OpenVibers/OpenVibe.MediaHub'],
        'openvibe.vip': ['OpenVibe.VIP', 'OpenVibers/OpenVibe.VIP'],
        'openvibe.vision': ['OpenVibe.Vision', 'OpenVibers/OpenVibe.Vision'],
        'openvibe.watch': ['OpenVibe.Watch', 'OpenVibers/OpenVibe.Watch'],
        'openvibe.website': ['OpenVibe.Space', 'OpenVibers/OpenVibe.Space'],
        'openvibe.wiki': ['OpenVibe.Wiki', 'OpenVibers/OpenVibe.Wiki'],
        'openvibe.work': ['OpenVibe.Work', 'OpenVibers/OpenVibe.Work'],
        'openvibe.zone': ['OpenVibe.Zone', 'OpenVibers/OpenVibe.Zone'],
        'play.openvibe.games': ['OpenVibe.Games', 'OpenVibers/OpenVibe.Games'],
        'play.openvibe.network': ['OpenVibe.Play', 'OpenVibers/OpenVibe.Play'],
        's3.openvibe.media': ['OpenVibe.Media', 'OpenVibers/OpenVibe.Media'],
        'search.openvibe.network': ['OpenVibe.Search', 'OpenVibers/OpenVibe.Search'],
        'sources.openvibe.network': ['OpenVibe.Sources', 'OpenVibers/OpenVibe.Sources'],
        'themes.openvibe.network': ['OpenVibe.Network', 'OpenVibers/OpenVibe.Network'],
    };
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
