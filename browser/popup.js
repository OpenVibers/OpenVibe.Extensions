/*
 * OpenVibe Companion popup wiring: DOM only (no innerHTML — every value is set as text), clipboard, and the calls to
 * the controller. All logic lives in lib/controller.js.
 */
(function () {
    'use strict';
    const ext = typeof browser !== 'undefined' ? browser : chrome;
    const config = self.OVConfig;
    const platform = self.OVPlatform.createPlatform(ext, config);
    const api = self.OVApi.createApiClient({ origin: config.API_ORIGIN, fetch: self.fetch.bind(self), getToken: platform.storage.getToken, timeoutMs: config.TIMEOUT_MS });
    const handoff = self.OVHandoff.createHandoff(config);
    const controller = self.OVController.createController({ api: api, platform: platform, host: self.OVHost, handoff: handoff, isRental: self.OVHandoff.isRental });
    const fmt = self.OVFormat;
    const content = document.getElementById('content');
    const site = document.getElementById('site');
    const masksSection = document.getElementById('masks');
    const masksBody = document.getElementById('masks-body');
    const rules = self.OVMask;
    const panel = self.OVMaskPanel;

    /** Ask the background worker (the only holder of the person's sign-in). */
    function askWorker(message) {
        return new Promise(function (resolve) {
            try {
                ext.runtime.sendMessage(message, function (answer) { resolve(answer || null); });
            } catch (e) {
                resolve(null);
            }
        });
    }

    self.OVLockerPanel.mount({ container: document.getElementById('locker'), ask: askWorker, platform });

    function el(tag, attrs) {
        const node = document.createElement(tag);
        const props = attrs || {};
        Object.keys(props).forEach(function (k) {
            if (k === 'text') node.textContent = props[k];
            else if (k === 'className') node.className = props[k];
            else if (k === 'onclick') node.addEventListener('click', props[k]);
            else node.setAttribute(k, props[k]);
        });
        for (let i = 2; i < arguments.length; i++) {
            const child = arguments[i];
            if (child == null || child === false) continue;
            node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
        }
        return node;
    }

    function show() {
        while (content.firstChild) content.removeChild(content.firstChild);
        for (let i = 0; i < arguments.length; i++) if (arguments[i]) content.appendChild(arguments[i]);
    }

    function link(text, path) {
        return el('a', { href: config.API_ORIGIN + path, target: '_blank', rel: 'noopener noreferrer', text: text });
    }

    async function copy(code, button) {
        try {
            await navigator.clipboard.writeText(code);
            button.textContent = 'Copied';
        } catch (e) {
            button.textContent = 'Select the code to copy';
        }
    }

    function couponNode(c, connected) {
        const note = el('p', { className: 'note muted' });
        const copyBtn = el('button', { type: 'button', text: 'Copy', onclick: function () { copy(c.code, copyBtn); } });
        let actions = null;
        if (connected) {
            const reason = el('select', { 'aria-label': 'Why it did not work' },
                el('option', { value: '', text: '(reason)' }),
                el('option', { value: 'invalid', text: 'Code not accepted' }),
                el('option', { value: 'expired', text: 'Said it has expired' }),
                el('option', { value: 'min_spend_not_met', text: 'Minimum spend not met' }),
                el('option', { value: 'not_eligible', text: 'Not eligible' }),
                el('option', { value: 'other', text: 'Other' }));
            const send = async function (outcome) {
                note.textContent = 'Sending…';
                const r = await controller.report(c.id, outcome, outcome === 'failed' ? reason.value : null);
                note.textContent = r.message;
            };
            actions = el('div', { className: 'row' },
                el('button', { type: 'button', text: 'It worked', onclick: function () { send('worked'); } }),
                el('button', { type: 'button', text: 'It didn’t work', onclick: function () { send('failed'); } }),
                reason);
        } else {
            actions = el('p', { className: 'note muted' }, 'To report whether it worked, ', el('a', { href: 'options.html', target: '_blank', text: 'connect the extension' }), '.');
        }
        // Same public item as OpenVibe.Coupons' card (server/render/views.js).
        // A display marker only: do not change what the extension sends or reads.
        const attrs = { className: 'coupon' };
        if (c.active === true && /^[A-Za-z0-9_-]{1,120}$/.test(String(c.id || ''))) {
            attrs['data-ov-view'] = 'coupons:coupon:' + c.id;
        }
        return el('article', attrs,
            el('h3', { text: c.title }),
            el('div', { className: 'row' }, el('span', { className: 'code', text: c.code }), copyBtn, el('span', { className: 'status ' + c.status, text: fmt.status(c.status) })),
            el('p', { className: 'muted', text: fmt.confidence(c) }),
            el('p', { className: 'muted', text: fmt.expiry(c.expiry) }),
            el('ul', null, ...fmt.restrictions(c.restrictions).map(function (t) { return el('li', { text: t }); })),
            ...(c.hints || []).map(function (h) { return el('p', { className: 'muted', text: 'How to apply: ' + h.text }); }),
            actions,
            note);
    }

    /** The hand-off buttons: the rating leads on a review site, the comparison on a delivery app, the board on a rental listing, Watch everywhere else. */
    function renderActions() {
        const p = controller.page();
        const section = document.getElementById('actions');
        if (!p.handoff) return;
        const keep = document.getElementById('keep');
        const watch = document.getElementById('watch');
        const delivery = document.getElementById('delivery');
        const rating = document.getElementById('rating');
        const note = document.getElementById('actions-note');
        document.getElementById('actions-lede').textContent = p.review
            ? 'A review site? Bring the rating this page shows to OpenVibe Reviews: it appears beside this site’s link there, with the date. You check the numbers before saving.'
            : p.delivery
            ? 'Ordering delivery? See the same restaurant on every delivery app, with each app’s own prices and fees.'
            : p.rental
                ? 'A rental listing? Keep it on your board with your notes, or check its rent against what the city usually costs.'
                : 'Keep this page on your Rent board, or have OpenVibe.Watch tell you when it changes.';
        delivery.hidden = !p.delivery;
        rating.hidden = !p.review;
        // On a rental listing: is its rent fair for the city? (openvibe.rent/fair reads the rent, size and city.)
        const fair = document.getElementById('fair');
        fair.hidden = !p.rental;
        (p.review ? rating : p.delivery ? delivery : p.rental ? keep : watch).classList.add('primary');
        const go = function (fn) {
            return async function () {
                const r = await fn();
                if (r.ok) window.close();
                else note.textContent = r.message;
            };
        };
        keep.addEventListener('click', go(controller.keepOnBoard));
        fair.addEventListener('click', go(controller.checkRent));
        watch.addEventListener('click', go(controller.watchPage));
        delivery.addEventListener('click', go(controller.compareDelivery));
        rating.addEventListener('click', go(controller.saveRating));
        section.hidden = false;
    }

    const OUTCOME = { worked: 'lowered the total', failed: 'not accepted', unknown: 'no change seen' };

    /** "Try these codes on this page": the button, what it does, and what happened to each code. */
    function tester(coupons, connected) {
        const list = el('ol');
        const note = el('p', { className: 'note muted', text: 'Types each code into this page’s coupon box and presses its Apply button: never checkout or pay. It stops at the first code that lowers the total and leaves it applied.' });
        const status = el('p', { className: 'note', 'aria-live': 'polite' });
        const send = el('button', { type: 'button', hidden: 'hidden', text: 'Send these results to OpenVibe.Coupons' });
        const run = el('button', { type: 'button', className: 'btn primary', text: 'Try these codes on this page' });
        let done = [];
        run.addEventListener('click', async function () {
            run.disabled = true;
            status.textContent = 'Trying codes…';
            while (list.firstChild) list.removeChild(list.firstChild);
            const r = await controller.tryCodes(coupons);
            status.textContent = r.message;
            done = r.results.filter(function (x) { return x.outcome !== 'unknown' && x.id; });
            r.results.forEach(function (x) {
                list.appendChild(el('li', { className: x.outcome, text: x.code + ': ' + OUTCOME[x.outcome] + (x.saved ? ' (−' + x.saved.toFixed(2) + ')' : '') }));
            });
            send.hidden = !(connected && done.length);
            run.disabled = false;
            run.textContent = 'Try again';
        });
        send.addEventListener('click', async function () {
            send.disabled = true;
            let ok = 0;
            for (const x of done) {
                const r = await controller.report(x.id, x.outcome === 'worked' ? 'worked' : 'failed', x.outcome === 'failed' ? 'invalid' : null);
                if (r.ok) ok++;
            }
            status.textContent = ok ? 'Thanks: ' + ok + ' result' + (ok === 1 ? '' : 's') + ' sent.' : 'The results could not be sent.';
            send.hidden = true;
        });
        return el('section', { className: 'try', 'aria-label': 'Try the codes on this page' }, run, note, status, list, send);
    }

    /**
     * The masks for this site: the addresses the person already has for it, with Copy and Turn off, and
     * the per-site switch that stops the Companion offering a mask here.
     *
     * Opening the popup also puts the "Use a mask for <site>" button in the tab's email fields: the
     * page is touched only after the person opened the Companion on it (activeTab), and only in the
     * fields of a form worth offering a mask on.
     */
    async function renderMasks() {
        const info = controller.tabInfo();
        const label = rules.siteLabel(self.OVHost.hostnameOf(info.url));
        if (!label || rules.isOpenVibeSite(label)) return;
        masksSection.hidden = false;
        const data = await askWorker({ type: 'mask:list', site: label });
        if (!data || !data.site) { masksSection.hidden = true; return; }
        const draw = function () { panel.render(masksBody, data, actions); };
        const actions = {
            onCopy: function (address) {
                navigator.clipboard.writeText(address).then(
                    function () { masksBody.querySelectorAll('button').forEach(function (b) { if (b.textContent === 'Copy') b.textContent = 'Copied'; }); },
                    function () { /* the address stays on screen to copy by hand */ }
                );
            },
            onDisable: async function (mask) {
                await askWorker({ type: 'mask:disable', id: mask.id });
                const fresh = await askWorker({ type: 'mask:list', site: label });
                if (fresh && fresh.site) { data.masks = fresh.masks; data.muted = fresh.muted; }
                draw();
            },
            onMute: async function (muted) {
                await askWorker({ type: muted ? 'mask:mute' : 'mask:unmute', site: label });
                data.muted = muted;
                draw();
            },
        };
        draw();
        try {
            await platform.scripting.installMaskFill(info.id);
        } catch (e) {
            // The browser would not let us touch that tab: the popup still lists the masks.
        }
    }

    async function render() {
        const vm = await controller.open();
        if (vm.host) site.textContent = vm.host;
        renderActions();
        renderMasks();
        if (vm.state === 'not_a_site') return show(el('p', { text: 'Open this on a website: a shop for its coupon codes, a delivery app to compare with the others, a rental listing for your board, any page to watch.' }));
        if (vm.state === 'no_merchant') return show(el('p', { className: 'muted', text: 'No coupon codes for ' + vm.host + ' on OpenVibe.Coupons. ' }, link('Submit one', '/submit')));
        if (vm.state === 'error') return show(el('p', { text: vm.message }));
        const header = el('h2', { text: 'Coupon codes for ' + vm.merchant.name });
        if (!vm.coupons.length) return show(header, el('p', { text: 'No active codes right now.' }), el('p', null, link('See the shop page', '/m/' + encodeURIComponent(vm.merchant.slug))));
        return show(header, tester(vm.coupons, vm.connected), ...vm.coupons.map(function (c) { return couponNode(c, vm.connected); }), el('p', { className: 'muted' }, link('All codes and details', '/m/' + encodeURIComponent(vm.merchant.slug))));
    }

    document.getElementById('settings').addEventListener('click', function (ev) {
        if (ext.runtime && ext.runtime.openOptionsPage) { ev.preventDefault(); ext.runtime.openOptionsPage(); }
    });
    render().catch(function () { show(el('p', { text: 'Something went wrong. Try again later.' })); });
})();
