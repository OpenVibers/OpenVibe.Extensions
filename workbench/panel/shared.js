/*
 * The shared side of the panel: signing in, everybody's notes, the comments on one, sending one to our agents, and
 * "somebody marked this already".
 * What it knows comes from OpenVibe.Codes (lib/cloud.js); what a person writes goes out by itself (lib/sync.js).
 */
(function (root) {
    'use strict';
    const STATUS = { open: 'Open', waiting: 'Waiting for approval', sent: 'Sent', working: 'Being worked on', question: 'Needs an answer', done: 'Done' };

    root.OVWbShared = {
        create({ ext, h, icon, iconButton, plural, say, draw, keep, live, openOwn, go, shown, where }) {
            const platform = root.OVPlatform.createPlatform(ext, root.OVConfig), web = root.fetch.bind(root);
            const auth = root.OVAuth.createAuth({ platform, config: root.OVConfig, fetch: web }), cloud = root.OVWbCloud.create({ auth, fetch: web });
            let state = 'asking', me = null, account = null, why = '', rows = null, next = null, filters = null, opened = null, twins = [], loading = false;
            const q = { site: '', author: '', status: 'unfinished' };

            const get = async (id) => { const n = live(); return n && n.id === id ? n : await keep.get(id); };
            const patch = async (id, fn) => { const n = await get(id); if (n) { fn(n); await keep.put(n); draw(); } };
            const sync = root.OVWbSync.create({ cloud, get, all: () => keep.list(), patch, picture: (id) => keep.picture(id) });
            /** What went wrong, once, in the one place that says it. */
            function trouble(e, quiet) {
                if (['signed_out', 'not_staff', 'offline'].includes(e.code)) { state = e.code; why = e.message; draw(); } else if (!quiet) say(e.message);
            }

            async function connect() {
                try { me = await cloud.me(); account = await cloud.account(); state = 'in'; why = ''; } catch (e) {
                    // Any other answer (Codes without the shared notes yet, a page that is not JSON) is said too, not "asking" forever.
                    if (!['signed_out', 'not_staff', 'offline'].includes(e.code)) { state = 'away'; why = `${e.message || 'OpenVibe.Codes did not answer as expected.'} The note is kept here.`; draw(); } else trouble(e, true);
                    return false;
                }
                draw();
                await sync.all();
                return true;
            }
            async function signIn() {
                try { await auth.signIn(); } catch (e) { say(e && e.code === 'auth.cancelled' ? 'You closed the sign-in.' : 'The sign-in did not work. Try again.'); return; }
                if (await connect() && rows === null) await load();
            }
            /** The note changed on this device: it goes out a moment after the last word. */
            function changed(note) { note.edit = (note.edit || 0) + 1; if (state === 'in') { if (account && !note.by) note.by = account; sync.later(note.id); } }

            async function load(more) {
                loading = true; draw();
                try {
                    const r = await cloud.list({ ...q, status: q.status === 'all' ? '' : q.status, before: more ? next : '' });
                    rows = more ? rows.concat(r.notes) : r.notes; next = r.next;
                    if (!filters) filters = await cloud.filters();
                } catch (e) { trouble(e); }
                loading = false; draw();
            }
            let asking = 0;
            /** After a mark: did somebody mark the same thing, in a note that is not done? */
            function look(note) {
                clearTimeout(asking);
                if (state !== 'in' || !note.page) return;
                asking = setTimeout(async () => {
                    try { twins = (await cloud.same(note.page.url, note.marks.map((m) => m.on && m.on.selector).filter(Boolean), note.id)).notes; draw(); } catch { /* it only helps */ }
                }, 700);
            }

            async function open(id) {
                try { opened = await cloud.read(id); } catch (e) { trouble(e); return; }
                // One of the person's own, written on another device or gone from this one: it can be worked on here.
                if (me && opened.author.subject === me.subject && !await keep.get(id)) {
                    const last = Math.max(0, ...opened.note.marks.map((m) => m.n));
                    await keep.put({ id, ...opened.note, high: last, last, revision: opened.revision, edit: 0, sentEdit: 0, ...(account ? { by: account } : {}), pictures: opened.pictures.map((p) => ({ id: p.id, name: p.name, sent: true })) });
                }
                if (await keep.get(id)) { await openOwn(id); return; }
                draw(); shown();
                await go(opened);
            }
            const pictures = new Map();
            /** A picture from this device, or from Codes when it is there: one that never went out is asked of nobody. */
            function image(noteId, p, mine) {
                const img = h('img', { alt: p.name, loading: 'lazy' }), key = p.id;
                const show = (u) => { if (u) img.src = u; };
                if (!pictures.has(key)) pictures.set(key, keep.picture(p.id).then((b) => b || (mine && !p.sent ? Promise.reject(new Error('gone')) : cloud.picture(noteId, p.id))).then((b) => URL.createObjectURL(b)).catch(() => null));
                pictures.get(key).then(show);
                return img;
            }

            // ── Drawing ─────────────────────────────────────────────────────────────────────────────────────────────
            const button = (label, onclick, more) => h('button', { type: 'button', class: 'wb-btn', onclick, ...more }, label);
            const badge = (s) => h('span', { class: `wb-badge is-${s}` }, STATUS[s] || s);
            const when = (t) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

            /** One line under the note: where it is. */
            function line(note) {
                if (note.conflict) return h('p', { class: 'wb-where is-warn' }, 'Changed somewhere else meanwhile. ', button('Send mine', async () => { try { const s = await cloud.read(note.id); await patch(note.id, (x) => { x.revision = s.revision; delete x.conflict; x.edit = (x.edit || 0) + 1; }); await sync.push(note.id); say('Yours is the one everybody sees now.'); } catch (e) { trouble(e); } }));
                if (state === 'in' && note.edit === undefined) return h('p', { class: 'wb-where' }, 'Kept on this device from before notes were shared. It goes out once you change it.');
                if (state === 'in' && note.by && account && note.by !== account) return h('p', { class: 'wb-where' }, 'Written while another account was signed in, so it stays on this device.');
                if (state === 'in' && !note.by && !account && root.OVWbSync.unsent(note)) return h('p', { class: 'wb-where' }, 'Kept on this device: it goes out once it is clear which account is signed in.');
                if (state === 'in' && root.OVWbSync.unsent(note)) return h('p', { class: 'wb-where' }, 'Going out to the staff…');
                const gone = root.OVWbSync.lost(note).length, unsure = root.OVWbSync.unconfirmed(note).length;
                // Asked of Codes with no answer, then gone from here: it may have arrived or not, and neither is said for sure.
                const maybe = unsure ? `${gone ? ' And ' : ''}${plural(unsure, gone ? 'more picture' : 'picture')} may or may not have arrived: ${unsure > 1 ? 'they were' : 'it was'} gone from this device before OpenVibe.Codes answered.` : '';
                if (state === 'in' && gone) return h('p', { class: 'wb-where is-warn' }, `The staff can see it, but not ${plural(gone, 'picture')}: ${gone > 1 ? 'they were' : 'it was'} gone from this device before ${gone > 1 ? 'they' : 'it'} went out.${maybe}`);
                if (state === 'in' && unsure) return h('p', { class: 'wb-where is-warn' }, `The staff can see the note. ${maybe}`);
                if (state === 'in') return h('p', { class: 'wb-where' }, 'The staff can see it.');
                if (state === 'signed_out') return h('p', { class: 'wb-where' }, 'Only on this device. ', button('Sign in to share', signIn));
                return h('p', { class: 'wb-where' }, state === 'asking' ? 'Kept on this device.' : why);
            }
            /** The files the note most likely comes from, when Codes worked them out; each opens on OpenVibe Git. */
            function files(n) {
                const list = root.OVWbFiles.of(n);
                return list.length ? h('section', { class: 'wb-field' }, h('h3', { class: 'wb-title' }, 'Most likely from'), h('ul', { class: 'wb-files' }, list.map((f) => h('li', {},
                    h('a', { href: f.href, target: '_blank', rel: 'noopener noreferrer' }, h('code', {}, `${f.repo.split('/')[1]} ${f.path}${f.line ? `:${f.line}` : ''}`), f.why ? h('small', {}, f.why) : null))))) : null;
            }
            const already = () => (twins.length ? h('p', { class: 'wb-ref' }, `${twins[0].author.name} marked this already: `, h('button', { type: 'button', class: 'wb-link', onclick: () => open(twins[0].id) }, twins[0].title), twins.length > 1 ? ` and ${plural(twins.length - 1, 'more note')}.` : '.') : null);

            /** Everybody's notes, newest first. */
            function list() {
                if (state !== 'in') return [h('section', { class: 'wb-stop' }, h('p', {}, state === 'asking' ? 'Asking who you are…' : why || 'Sign in to see the notes of the whole staff.'), state === 'signed_out' ? button('Sign in', signIn, { class: 'wb-btn is-main' }) : state === 'asking' ? null : button('Try again', () => connect().then((ok) => ok && load())))];
                if (rows === null && !loading) { load(); }
                const pick = (name, label, options) => h('label', {}, label, h('select', { onchange: (e) => { q[name] = e.target.value; rows = null; load(); } }, options.map(([v, t]) => h('option', { value: v, selected: q[name] === v }, t))));
                const f = filters || { sites: [], people: [] };
                return [h('div', { class: 'wb-filters' }, pick('site', 'Site', [['', 'Every site'], ...f.sites.map((s) => [s.site, s.site])]), pick('author', 'Person', [['', 'Everybody'], ...f.people.map((p) => [p.subject, p.name])]), pick('status', 'Status', [['unfinished', 'Not done'], ['all', 'All'], ...Object.entries(STATUS)])),
                    !rows ? h('p', { class: 'wb-hint' }, 'Reading the notes…') : rows.length ? h('ul', { class: 'wb-list' }, rows.map((n) => h('li', { class: 'wb-note is-shared' }, h('button', { type: 'button', class: 'wb-open', onclick: () => open(n.id) }, h('b', {}, n.title), h('small', {}, `${n.author.name} · ${n.site} · ${plural(n.marks, 'mark')}${n.comments ? ` · ${plural(n.comments, 'comment')}` : ''} · ${when(n.updated_at)}`)), badge(n.status)))) : h('p', { class: 'wb-hint' }, 'No notes here.'),
                    next ? button(loading ? 'Reading…' : 'Older notes', () => load(true), { disabled: loading }) : null];
            }

            /** A note somebody else wrote: read, seen, talked about, not changed. */
            function other() {
                const n = opened, said = (t) => (t && t.trim() ? h('p', { class: 'wb-said' }, t) : null);
                return [h('div', { class: 'wb-row' }, iconButton('back', 'Back to the list', () => { opened = null; shown(); draw(); }), h('h2', { class: 'wb-title' }, n.title)),
                    h('p', { class: 'wb-hint' }, `${n.author.name} · ${n.site} · ${when(n.created_at)} `, badge(n.status)),
                    said(n.note.text), n.note.want ? h('section', { class: 'wb-field' }, h('h3', { class: 'wb-title' }, 'What it should be instead'), said(n.note.want)) : null, n.note.use ? h('section', { class: 'wb-field' }, h('h3', { class: 'wb-title' }, 'What to do with it'), said(n.note.use)) : null,
                    n.pictures.length ? h('ul', { class: 'wb-pics' }, n.pictures.map((p) => h('li', {}, image(n.id, p), h('span', {}, p.name)))) : null,
                    n.note.marks.length ? h('ol', { class: 'wb-list' }, n.note.marks.map((m) => h('li', { class: 'wb-mark is-read', 'data-mark': m.id }, h('span', { class: 'wb-n' }, String(m.n)), h('span', { class: 'wb-on' }, (m.on && m.on.name) || 'the page'), said(m.words), where(m)))) : null,
                    files(n),
                    h('div', { class: 'wb-shots' }, button('Open its page', () => go(n)), button('Copy as a prompt', () => root.OVWbPanel.copy([{ ...n.note, id: n.id }])), n.may_change ? button(n.status === 'done' ? 'Open it again' : 'Mark as done', () => close(n.id, n.status === 'done' ? 'open' : 'done')) : null),
                    agents(n, false), talk(n)];
            }
            async function close(id, status) { try { await cloud.status(id, status); say(status === 'done' ? 'Done.' : 'Open again.'); rows = null; await refresh(id); } catch (e) { trouble(e); } }
            const seen = new Map();   // note id → the comments last read
            async function refresh(id) { const n = await cloud.read(id); seen.set(id, n); if (opened && opened.id === id) opened = n; draw(); return n; }

            const written = new Map();   // note id → a comment not sent yet: the panel is drawn again under a person's hands
            const sending = new Set();   // note id → a comment on its way: one at a time, so a redrawn button does not send it twice
            /** What was said about a note, and a field to say something. */
            function talk(n) {
                const comments = (seen.get(n.id) || n).comments || [];
                const send = async () => {
                    if (sending.has(n.id)) return;
                    const draft = written.get(n.id) || '', text = draft.trim();
                    if (!text) { document.getElementById('comment').focus(); return; }
                    sending.add(n.id); draw();
                    try {
                        await cloud.comment(n.id, text);
                        // Only what was sent is cleared: words typed while it was on its way stay in the field.
                        if (written.get(n.id) === draft) written.delete(n.id);
                    } catch (err) { sending.delete(n.id); trouble(err); draw(); return; }
                    sending.delete(n.id);
                    try { await refresh(n.id); } catch (err) { trouble(err); draw(); }
                };
                return h('section', { class: 'wb-field' }, h('h3', { class: 'wb-title' }, 'Comments'),
                    comments.length ? h('ul', { class: 'wb-talk' }, comments.map((c) => h('li', {}, h('b', {}, c.author.name), ' ', h('small', {}, when(c.at)), h('p', { class: 'wb-said' }, c.text)))) : null,
                    h('div', { class: 'wb-say-it' }, h('textarea', { id: 'comment', rows: 2, 'aria-label': 'Your comment', placeholder: 'Say something about it', value: written.get(n.id) || '', oninput: (e) => { written.set(n.id, e.target.value); } }), button(sending.has(n.id) ? 'Sending…' : 'Comment', send, { disabled: sending.has(n.id) })));
            }
            const answers = new Map(), going = new Set();   // note id → an answer to the agents not sent yet; a press on its way
            const asRead = (n) => ({ revision: n.revision, comments: (n.comments || []).length, pictures: n.pictures_version });
            /** One's own note goes as it is on this device: all of it out first, and nothing of another device's in between. */
            async function allOut(id) {
                await sync.push(id);
                const here = await get(id);
                if (!here || here.conflict || root.OVWbSync.unsent(here)) throw Object.assign(new Error('Your last changes are not at OpenVibe.Codes yet. Try again in a moment.'), { code: 'refused' });
                const there = await cloud.read(id);
                if (there.revision !== here.revision) throw Object.assign(new Error('changed'), { code: 'changed' });
                return there;
            }
            /** What the buttons under a note do: send (or answer), approve, back. `mine`: written here, not only read. */
            async function press(n, what, mine) {
                const draft = answers.get(n.id) || '', text = draft.trim();
                if (going.has(n.id)) return;
                if (what === 'send' && (n.started || n.status === 'question') && !text) { document.getElementById('answer').focus(); return; }
                going.add(n.id); draw();
                try {
                    if (what === 'back') { await cloud.back(n.id); say('It stays here.'); } else {
                        const read = asRead(mine ? await allOut(n.id) : n);
                        const r = what === 'approve' ? await cloud.approve(n.id, read) : await cloud.send(n.id, read, text);
                        if (answers.get(n.id) === draft) answers.delete(n.id);
                        say(r.status === 'waiting' ? 'Asked. It goes once the owner lets it go.' : 'Sent. An agent takes it as soon as one is free.');
                    }
                    rows = null;
                } catch (e) { if (e.code === 'changed') say('It was changed since you opened it. Read it again, then send it.'); else trouble(e); }
                going.delete(n.id);
                try { await refresh(n.id); } catch (e) { trouble(e, true); draw(); }
            }
            /** Where a note stands with our agents, and what the person can do about it. `n` as Codes answered it. */
            function agents(n, mine) {
                if (n.may_send === undefined) return null;   // not read yet, or a Codes that cannot send
                const say1 = (t) => h('p', { class: 'wb-hint' }, t), busy = going.has(n.id);
                const act = (what, label) => button(busy ? 'One moment…' : label, () => press(n, what, mine), { disabled: busy });
                const words = (label, go) => [h('label', { for: 'answer' }, label), h('div', { class: 'wb-say-it' },
                    h('textarea', { id: 'answer', rows: 2, value: answers.get(n.id) || '', oninput: (e) => { answers.set(n.id, e.target.value); } }), act('send', go))];
                let body = null;
                if (!n.repository) body = n.may_change ? say1('This website is not ours: the note stays as a reference and is not sent.') : null;
                else if (n.status === 'waiting') body = me && me.owner ? h('div', { class: 'wb-shots' }, act('approve', 'Let it go to our agents'), act('back', 'Do not send it')) : [say1('It goes to our agents once the owner lets it go.'), n.may_change ? h('div', { class: 'wb-shots' }, act('back', 'Take it back')) : null];
                else if (n.status === 'sent') body = [say1('On its way: an agent takes it as soon as one is free.'), n.may_change ? h('div', { class: 'wb-shots' }, act('back', 'Take it back')) : null];
                else if (n.status === 'working') body = say1('An agent is working on it. What it finds or changes comes back here.');
                else if (n.may_send && (n.started || n.status === 'question')) body = n.status === 'question' ? words('Your answer to the agents', 'Send the answer') : words('Not right? Say what is wrong', 'Send it back');
                else if (n.may_send && n.status === 'open') body = h('div', { class: 'wb-shots' }, act('send', n.sends_at_once ? 'Send to our agents' : 'Ask to send it to our agents'));
                const pr = /^https:\/\/github\.com\//.test(n.pull_request || '') ? h('p', {}, h('a', { href: n.pull_request, target: '_blank', rel: 'noopener noreferrer' }, 'The pull request')) : null;
                return body || pr ? h('section', { class: 'wb-field' }, h('h3', { class: 'wb-title' }, 'Our agents'), pr, body) : null;
            }

            /** Under one's own note, once it is out: our agents, its comments and its end. */
            function under(note) {
                if (state !== 'in' || !note.revision) return null;
                if (!seen.has(note.id)) { seen.set(note.id, { id: note.id, comments: [], status: 'open' }); refresh(note.id).catch((e) => trouble(e, true)); }
                const s = seen.get(note.id);
                return h('section', { class: 'wb-field' }, files(s), agents(s, true), talk(s), h('div', { class: 'wb-shots' }, badge(s.status), button(s.status === 'done' ? 'Open it again' : 'Mark as done', () => close(note.id, s.status === 'done' ? 'open' : 'done'))));
            }

            return { cloud, connect, changed, look, line, already, list, under, other, image, open, get signedIn() { return state === 'in'; }, get reading() { return !!opened; }, get opened() { return opened; }, leave() { opened = null; }, async remove(note) { await sync.remove(note.id); rows = null; }, async removePicture(note, p) { await sync.removePicture(note.id, p.id); } };
        },
    };
})(self);
