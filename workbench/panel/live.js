/*
 * The live link (the Workbench's step 7): an agent joins this one tab, for the person who turns it on, while they keep it
 * on. It is off each time the panel opens. One press starts it at OpenVibe.Codes, which checks the staff role and the
 * owner's switch on every call; a second press, closing the tab or closing the panel ends it, and Codes ends it after
 * 30 minutes or when the tab stops beating (the browser closed).
 *
 * It answers the agent for this tab only: the note's marks (with each beat), a covered picture of the visible part (the
 * first one of a site only after "Send this"), the scrubbed description of one marked element. The agent's pointers are
 * drawn by the overlay as a letter in their own colour; their words and its questions are plain text here, never on the
 * page. When the tab goes to another site the link pauses until the person lets the agent see that one too.
 */
(function (root) {
    'use strict';
    const MOST = 2 * 1024 * 1024, COLOUR = '#2563eb';   // Codes takes a picture up to 2 MB; the pointers' blue
    const letter = (n) => (n <= 26 ? String.fromCharCode(64 + n) : `Z${n - 26}`);
    const hostOf = (u) => { try { return new URL(u).host; } catch { return ''; } };
    const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    /** An answer that says the link itself is gone, not only one ask. */
    const over = (e) => ['signed_out', 'not_staff'].includes(e.code) || [403, 404, 410].includes(e.status);

    function create({ ext, h, cloud, tabId, ask, shoot, say, draw, page, here, marks }) {
        let s = null, starting = false, soon = 0;
        const button = (label, onclick, more) => h('button', { type: 'button', class: 'wb-btn', onclick, ...more }, label);
        const left = () => `${Math.max(0, Math.ceil((s.until - Date.now()) / 60000))} min left · this tab only`;
        const markOf = (n) => marks(s.note).find((m) => m.n === Number(n));
        const log = (text) => { s.said.unshift({ at: Date.now(), text }); s.said.splice(30); };
        const tabUrl = async () => { try { return (await ext.tabs.get(tabId)).url || ''; } catch { return ''; } };
        const onSite = async () => hostOf(await tabUrl()) === s.host;
        /** The panel is joined to the page the tab really shows, so what it covers is on what is photographed. */
        const current = async () => { const u = await tabUrl(), p = page(); return !!(u && p && here() && root.OVWbScrub.url(u) === p.url); };

        /** The coloured dot on the extension's button for this tab, with the minutes left. */
        function badge() {
            const a = ext.action;
            if (!a) return;
            if (s) Promise.resolve(a.setBadgeBackgroundColor({ tabId, color: COLOUR })).catch(() => {});
            Promise.resolve(a.setBadgeText({ tabId, text: s ? `${Math.max(0, Math.ceil((s.until - Date.now()) / 60000))}m` : '' })).catch(() => {});
        }

        async function start(note) {
            if (s || starting) return;
            starting = true; draw();
            try {
                const r = await cloud.link(note.id, String(tabId)), p = page();
                s = { id: r.id, note: note.id, until: Date.parse(r.expires_at), host: hostOf(p && p.url), round: 0, after: 0, paused: false, away: '', sure: false, joined: !!r.joined, open: new Map(), pointers: [], pics: [], said: [] };
                s.beat = setInterval(beat, Math.min(8000, (r.beat_ms || 20000) / 2.5));
                s.tick = setInterval(() => { badge(); const e = document.querySelector('[data-live-left]'); if (e) e.textContent = left(); }, 15000);
                listen(s); beat(); badge();
                say('An agent may join this tab now. Press again to end it.');
            } catch (e) { say(e.message); }
            starting = false; draw();
        }
        /** The tab is still there; with what it shows, while it shows the site the link was started on. */
        function beat() {
            if (!s) return;
            const was = s, p = page(), body = { tab: String(tabId) };
            if (!s.paused && here() && p && hostOf(p.url) === s.host) Object.assign(body, { page: p, marks: marks(s.note) });
            cloud.beat(s.id, body).catch((e) => { if (was === s && over(e)) finish(e.message); });
        }
        async function listen(was) {
            while (s === was) {
                let r;
                try { r = await cloud.asks(was.id, was.after); } catch (e) {
                    if (s !== was) return;
                    if (over(e)) { finish(e.message); return; }
                    await new Promise((ok) => setTimeout(ok, 2000)); continue;
                }
                if (s !== was) return;
                was.after = r.after;
                for (const e of r.events || []) if (s === was) heard(e);
                if (r.ended && s === was) finish(r.ended);
            }
        }
        function heard(e) {
            if (e.kind === 'joined') { s.joined = true; log('An agent joined.'); }
            if (e.kind === 'ended') { finish(e.why); return; }
            if (e.kind === 'ask' && e.ask && e.ask.kind === 'point') { const p = page(); s.pointers.push({ n: e.ask.n, text: String(e.ask.text || ''), on: e.ask.on || {}, url: s.paused ? null : p && p.url }); place(); }
            else if (e.kind === 'ask' && e.ask && ['picture', 'element', 'question'].includes(e.ask.kind)) { s.open.set(e.ask.id, { ...e.ask }); act(s.open.get(e.ask.id)); }
            draw();
        }
        function act(a) {
            if (!s || s.paused || a.busy) return;
            if (a.kind === 'picture' && !a.blob && !a.trouble) take(a);
            if (a.kind === 'element') show(a);
        }
        /** The agent's pointers that belong on the page that is open now, for the overlay: letters only, never words. */
        async function place() {
            if (!s || s.paused) return;
            const url = (page() || {}).url, list = s.pointers.filter((p) => p.on.mark || p.url === url);
            try {
                const r = await ask('pointers', { list: list.map((p) => { const m = p.on.mark && markOf(p.on.mark); return { label: letter(p.n), ...(p.on.mark ? { mark: m ? m.id : '-' } : p.x != null ? { x: p.x, y: p.y } : { fx: p.on.x, fy: p.on.y }) }; }) });
                list.forEach((p, i) => { if (!p.on.mark && p.x == null) { p.x = r.list[i].x; p.y = r.list[i].y; } });
            } catch { /* the page is not open now: they come back with it */ }
        }

        async function take(a) {
            const was = s, round = s.round;   // a pause between here and the picture makes it one of the site before
            a.busy = true; a.trouble = ''; draw();
            try {
                for (let i = 0; s === was && !await current(); i++) { if (i > 5) throw new Error('The page is still loading.'); await new Promise((ok) => setTimeout(ok, 500)); }
                const p = await shoot.take(tabId, 'view', null, { live: true });
                if (a.done) { a.busy = false; return; }   // answered meanwhile ("Do not send"): it does not go after all
                if (s !== was || s.paused || s.round !== round || !await onSite()) throw new Error('The tab moved on while the picture was taken.');
                if (p.blob.size > MOST) throw new Error('The picture is too big to send.');
                a.blob = p.blob; a.url = URL.createObjectURL(p.blob); a.round = round;
                if (s.sure) await send(a);
            } catch (e) { a.trouble = e.message || 'The picture could not be taken.'; }
            a.busy = false; draw();
        }
        /** The picture goes; the first of a site only after "Send this". */
        async function send(a) {
            const was = s;
            if (!s || a.done) return;
            if (!await onSite() || s !== was || s.paused || a.round !== s.round) { a.trouble = 'The tab is on another site now.'; draw(); return; }
            if (a.done) return;
            a.done = true;   // one press, one picture: a second press or a late "Do not send" finds it answered
            try { await cloud.showPicture(s.id, a.id, a.blob); } catch (e) { if (s === was) { s.open.delete(a.id); say(e.message); draw(); } return; }
            if (s !== was) return;
            if (s.round === a.round) s.sure = true;   // a press for this site, not for one let in while it went
            s.open.delete(a.id); s.pics.unshift({ url: a.url, at: Date.now() });
            s.pics.splice(12).forEach((x) => URL.revokeObjectURL(x.url));
            draw();
        }
        async function show(a) {
            const m = markOf(a.mark);
            a.busy = true;
            let on = null;
            try { on = m && (await ask('describe', { mark: m.id })).on; } catch { /* not on the page now: then nothing is sent */ }
            if (on) await reply(a, { on }, `Showed mark ${a.mark} to the agent.`);
            else await reply(a, { declined: true }, `Mark ${a.mark} is not on the page now, so the agent was told no.`);
        }
        async function reply(a, body, said) {
            const was = s;
            if (!s || a.done) return;   // answered already: the second press, or the mark read after "Do not show it"
            a.done = true;
            try { await cloud.reply(s.id, a.id, body); } catch (e) { if (s === was) { s.open.delete(a.id); say(e.message); draw(); } return; }
            if (s !== was) return;
            s.open.delete(a.id); if (a.url) URL.revokeObjectURL(a.url); if (said) log(said);
            draw();
        }
        const no = (a) => reply(a, { declined: true }, { picture: 'You did not send the picture.', question: 'You did not answer.', element: 'You did not show the mark.' }[a.kind]);

        function finish(why) {
            if (!s) return;
            const was = s;
            s = null;
            clearInterval(was.beat); clearInterval(was.tick);
            [...was.open.values(), ...was.pics].forEach((x) => x.url && URL.revokeObjectURL(x.url));
            ask('pointers', { list: [] }).catch(() => {});
            badge();
            say(`The agent's link has ended${why ? `: ${String(why).slice(0, 160)}` : '.'}`, true);
            draw();
        }
        function end(why, keepalive) { if (!s) return; cloud.unlink(s.id, keepalive).catch(() => {}); finish(why); }
        function pause(away) {
            if (!s || s.paused) return;
            Object.assign(s, { paused: true, away: away || 'another site', round: s.round + 1 });
            // A picture of the site before that waited for "Send this" is not offered for the next one: a new one is taken there.
            s.open.forEach((a) => { if (a.blob && !a.done) { URL.revokeObjectURL(a.url); a.blob = a.url = null; a.trouble = ''; } });
            ask('pointers', { list: [] }).catch(() => {}); draw();
        }
        /** The tab begins to load a page: one of another site (or one the extension may not read) pauses the link. */
        async function moved(info) {
            if (!s || s.paused || info.status !== 'loading') return;
            const u = info.url || await tabUrl();
            if (s && hostOf(u) !== s.host) pause(hostOf(u));
        }
        /** The page or its marks changed: on another site the link pauses, on this one the agent sees it soon. */
        function seen() {
            if (!s) return;
            const p = page();
            if (!s.paused && p && here() && hostOf(p.url) !== s.host) { pause(hostOf(p.url)); return; }
            if (s.paused || !here()) return;
            clearTimeout(soon); soon = setTimeout(beat, 600);
            place(); s.open.forEach(act);
        }
        async function goOn() {
            const u = await tabUrl(), p = page();
            if (!s) return;
            if (!u) { say('Press Alt+Shift+M on this page first, so the Workbench may look at it.'); return; }
            if (!await current()) { say('The page is still loading. Press again in a moment.'); return; }
            Object.assign(s, { host: hostOf(p.url), paused: false, away: '', sure: false });
            say('The agent sees this site now. Its first picture here waits for you again.');
            seen(); draw();
        }

        // ── Drawing ─────────────────────────────────────────────────────────────────────────────────────────────────
        const bar = () => (s ? h('section', { class: 'wb-live-bar', role: 'status', 'aria-label': 'Agent link' }, h('span', { class: 'wb-live-dot', 'aria-hidden': 'true' }),
            h('p', {}, h('b', {}, s.paused ? 'Agent link paused' : s.joined ? 'An agent is on this tab' : 'Agent link on, waiting for the agent'), h('small', { 'data-live-left': '' }, left())),
            button('End it', () => end('you ended it'))) : null);
        function askView(a) {
            const words = (t) => h('p', { class: 'wb-said' }, t), wait = s.paused ? ' It waits until you let the agent see this site.' : '';
            if (a.kind === 'question') {
                const id = `live-${a.id}`, go = () => { const t = String(a.draft || '').trim(); if (t) reply(a, { text: t }, 'You answered the agent.'); else document.getElementById(id).focus(); };
                return h('div', { class: 'wb-live-ask' }, h('label', { for: id }, 'The agent asks'), words(a.text),
                    h('textarea', { id, rows: 2, value: a.draft || '', oninput: (e) => { a.draft = e.target.value; } }), h('div', { class: 'wb-shots' }, button('Answer', go, { class: 'wb-btn is-main' }), button('Do not answer', () => no(a))));
            }
            if (a.kind === 'element') return h('div', { class: 'wb-live-ask' }, words(`The agent asks to see mark ${a.mark}.${wait || ' Reading it…'}`), h('div', { class: 'wb-shots' }, button('Do not show it', () => no(a))));
            if (a.blob && !s.sure) return h('div', { class: 'wb-live-ask' }, words('The agent asks for a picture of what you see. This is what it gets, with what is on the covered list covered:'),
                h('img', { src: a.url, alt: 'The picture the agent would get' }), h('div', { class: 'wb-shots' }, button('Send this', () => send(a), { class: 'wb-btn is-main' }), button('Do not send', () => no(a))));
            return h('div', { class: 'wb-live-ask' }, words(`The agent asks for a picture of what you see.${wait || (a.trouble ? ` ${a.trouble}` : ' Taking it…')}`),
                h('div', { class: 'wb-shots' }, a.trouble && !s.paused ? button('Try again', () => { a.trouble = ''; act(a); }) : null, button('Do not send', () => no(a))));
        }
        function view(note, signedIn) {
            if (!s && (!signedIn || !note || !note.revision)) return null;
            const toggle = h('button', { type: 'button', class: 'wb-btn', 'aria-pressed': String(!!s), disabled: starting, onclick: () => (s ? end('you ended it') : start(note)) }, starting ? 'One moment…' : s ? 'End the agent\'s link' : 'Let an agent join this tab');
            if (!s) return h('section', { class: 'wb-field' }, h('h2', { class: 'wb-title' }, 'Agent link'), h('div', { class: 'wb-shots' }, toggle),
                h('p', { class: 'wb-hint' }, 'Off until you press it, for this tab only. The agent sees your marks, points at things and asks. You see its first picture before it goes.'));
            return h('section', { class: 'wb-field' }, h('h2', { class: 'wb-title' }, 'Agent link'),
                s.paused ? h('div', { class: 'wb-stop' }, h('p', {}, `This tab is on ${s.away} now. Should the agent see this site too?`), h('div', { class: 'wb-shots' }, button('Let it see this site', goOn, { class: 'wb-btn is-main' }), button('End it', () => end('you ended it')))) : null,
                [...s.open.values()].map(askView),
                s.pointers.length ? h('ol', { class: 'wb-live-points', 'aria-label': 'Where the agent points' }, s.pointers.map((p) => h('li', {}, h('span', { class: 'wb-live-n' }, letter(p.n)), h('span', { class: 'wb-said' }, p.text), h('small', {}, p.on.mark ? `at mark ${p.on.mark}` : 'on its picture')))) : null,
                s.pics.length ? h('ul', { class: 'wb-pics', 'aria-label': 'Pictures the agent got' }, s.pics.map((p) => h('li', {}, h('img', { src: p.url, alt: `Sent at ${time(p.at)}` }), h('span', {}, time(p.at))))) : null,
                s.said.length ? h('ul', { class: 'wb-live-said' }, s.said.map((x) => h('li', {}, h('small', {}, time(x.at)), ' ', x.text))) : null,
                h('div', { class: 'wb-shots' }, toggle));
        }

        return { view, bar, seen, moved, end, get on() { return !!s; } };
    }

    root.OVWbLive = { create, letter };
})(self);
