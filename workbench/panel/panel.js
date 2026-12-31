/*
 * The Workbench's panel: the tools, the note and its two ways out. It is a page of the extension: what a person writes
 * here never passes through the website. ?tab=<id> names the tab it marks.
 */
(function () {
    'use strict';
    const ext = self.browser || self.chrome;
    const { create, KINDS } = self.OVWbNote, icon = self.OVWbIcon, keep = self.OVWbKeep.open();
    const query = new URLSearchParams(location.search), tabId = Number(query.get('tab')), own = query.get('own') === '1';
    const $ = (id) => document.getElementById(id);
    const FILES = ['/workbench/lib/scrub.js', '/workbench/page/describe.js', '/workbench/page/motion.js', '/workbench/page/problems.js', '/workbench/page/place.js', '/workbench/page/overlay.js'];   // from the root: Firefox reads a plain path from this page's folder
    const TOOLS = [['element', 'target', 'Pick', 'Press what you mean. Arrow up takes what is round it, Enter marks without a press.'], ['box', 'box', 'Box', 'Drag a box round it.'], ['arrow', 'arrow', 'Arrow', 'Drag from where you like to what you mean.'], ['draw', 'draw', 'Draw', 'Draw a line by hand.'], ['pin', 'pin', 'Pin', 'Press the exact point.'], ['words', 'text', 'Words', 'Press where the words go, then type them here.']];

    /** h('button', { class, onclick, … }, child, …): elements, never markup. */
    function h(name, attrs, ...kids) {
        const e = document.createElement(name);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v == null || v === false) continue;
            if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
        }
        e.append(...kids.flat().filter((x) => x != null && x !== false));
        return e;
    }
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

    let port = null, waiting = new Map(), asked = 0, draft = null, page = null, tool = null, covers = [], view = 'note', picked = new Set(), full = true, busy = false, trouble = null, hot = null;

    let quiet = 0;
    function say(text, stay) { clearTimeout(quiet); $('say').textContent = text || ''; if (text && !stay) quiet = setTimeout(() => { $('say').textContent = ''; }, 6000); }

    // ── The page ────────────────────────────────────────────────────────────────────────────────────────────────────
    function ask(what, more) {
        return new Promise((ok, no) => {
            if (!port) { no(new Error('The page is not open for marking.')); return; }
            const id = ++asked, timer = setTimeout(() => { waiting.delete(id); no(new Error('The page did not answer.')); }, 15000);
            waiting.set(id, (m) => { clearTimeout(timer); if (m.ok) ok(m); else no(new Error(m.why || 'That did not work on this page.')); });
            port.postMessage({ id, do: what, ...more });
        });
    }
    const shoot = self.OVWbShoot.create({ ext, ask });
    const motion = self.OVWbMotionPanel.create({ h, ask, draw, say, picture });

    async function connect() {
        const put = await ext.scripting.executeScript({ target: { tabId }, files: FILES });
        if (put && put[0] && put[0].error) throw put[0].error;
        const p = ext.tabs.connect(tabId, { name: 'ov-workbench', frameId: 0 });
        port = p;
        p.onMessage.addListener((m) => { if (m.re) { const w = waiting.get(m.re); waiting.delete(m.re); if (w) w(m); } else heard(m); });
        p.onDisconnect.addListener(() => { void ext.runtime.lastError; if (port !== p) return; port = null; tool = null; motion.forget(); lost(); });
        const r = await ask('hello');
        page = r.page; covers = r.covers; trouble = null;
        live.seen();
    }
    /** The tab went to another page. The extension may still be let in (same site); otherwise the person presses the
     *  shortcut on it, which lets it in (the background tells this panel `again` then, instead of closing it). */
    async function lost() {
        for (let i = 0; i < (going ? 15 : 1); i++) {
            await new Promise((r) => setTimeout(r, 700));
            if (port) return;
            try { await connect(); tell('in'); await start(); return; } catch (e) { if (SHUT.test(String(e && e.message))) break; }
        }
        trouble = 'moved'; tell('out'); draw();
    }
    const SHUT = /chrome:|about:|extension|Cannot access|Missing host|not allowed|gallery|cannot be scripted/i;
    /** The note is about the page that is open in the tab: only then may the page add to it. */
    const onThisPage = () => !!port && !!draft && same(draft.note.page || page, page);
    function putDown() { tool = null; draw(); ask('tool', { tool: null }).catch(() => {}); }
    function heard(m) {
        if ((m.ev === 'mark' || m.ev === 'shotbox') && !onThisPage()) { putDown(); sync(); say('This note is about another page. Press "New note here" to mark this one.'); return; }
        if (m.ev === 'mark') {
            const mark = draft.add(m.mark.kind, m.mark.on, { id: m.mark.id, geo: m.mark.geo });
            if (!mark) { say(`A note holds ${self.OVWbNote.MAX_MARKS} marks. Start another one.`); sync(); return; }
            if (!draft.note.page) draft.note.page = page;
            changed(); shared.look(draft.note); draw();
            const f = document.querySelector(`[data-mark="${CSS.escape(mark.id)}"] textarea`);
            if (f) { f.scrollIntoView({ block: 'nearest' }); if (mark.kind === 'words') { window.focus(); f.focus(); } }
        } else if (m.ev === 'tool') { tool = m.tool; draw(); }
        else if (m.ev === 'gone') { draft.change(m.id, { gone: m.gone }); changed(); draw(); }
        else if (m.ev === 'shotbox') { tool = null; picture('box', m.rect); }
        else if (m.ev === 'page') { if (m.moved) motion.reset(true); page = m.page; if (m.moved && draft.empty()) draft.note.page = page; head(); draw(); live.seen(); }
    }
    /** The marks the page shows: those of the note somebody else wrote while it is read here, else the note's own. */
    const shown = () => { const o = view === 'list' && shared.opened; return o && same(o.note.page || { url: o.url }, page) ? o.note.marks : draft.note.marks; };
    const sync = () => { if (port) ask('set', { hot, marks: shown().map((x) => ({ id: x.id, n: x.n, words: x.kind === 'words' ? x.words : '' })) }).catch(() => {}); };
    async function use(t) { tool = tool === t ? null : t; draw(); try { await ask('tool', { tool }); } catch (e) { say(e.message); } }

    // ── The note ────────────────────────────────────────────────────────────────────────────────────────────────────
    let saving = 0;
    function changed() { sync(); live.seen(); if (shared && !draft.empty()) shared.changed(draft.note); clearTimeout(saving); saving = setTimeout(save, 400); }
    async function save() { clearTimeout(saving); if (draft && !draft.empty()) await keep.put(draft.note).catch(() => say('This note could not be kept on this device.')); }
    const same = (a, b) => a && b && a.url === b.url;

    /** The unfinished note of this very page, if there is one, with its marks put back; otherwise a new one. The note
     *  the tab was sent to (go) stays the one in the panel. */
    async function start(fresh) {
        if (fresh) { motion.reset(true); going = null; }
        const to = going && same(going.page, page) ? going : null;
        if (going && !to) { head(); draw(); return; }   // still the page it is leaving: the note waits for its own
        going = null;
        const old = fresh || (to && draft && draft.note.id === to.id) ? null : (await keep.list().catch(() => [])).find((n) => same(n.page, page) && Date.now() - Date.parse(n.touched) < 86400000 && !n.copied);
        if (!to || draft.note.id !== to.id) draft = create(page, old || undefined);
        sync(); head(); draw();
        if (to || (old && old.marks.length)) await putBack(to || draft.note);
    }
    async function openNote(id) {
        const n = await keep.get(id); if (!n) return;
        await save();
        motion.reset(true);
        view = 'note'; shared.leave(); draft = create(n.page, n);
        if (tool) putDown();
        sync(); draw();
        await go(n);
    }

    // ── A note's page, with its marks back ──────────────────────────────────────────────────────────────────────────
    let going = null;   // the note the tab is on its way to: { id?, page, marks }
    const placed = new Map();   // mark id → how it was put back: { how: same | words | changed | gone, at }
    /** Opens the note's page in this tab, by the page's own address: nothing of the note is in it, the marks come from here. */
    async function go(note) {
        if (!note || !note.page || !/^https?:\/\//.test(note.page.url || '')) return;
        if (port && same(note.page, page)) { await putBack(note); return; }
        await save();
        going = note; trouble = null; draw(); say('Opening its page…', true);
        const loaded = new Promise((ok) => {
            const on = (id, info) => { if (id === tabId && info.status === 'complete') done(); }, done = () => { ext.tabs.onUpdated.removeListener(on); clearTimeout(late); ok(); }, late = setTimeout(done, 20000);
            ext.tabs.onUpdated.addListener(on);
        });
        try { await ext.tabs.update(tabId, { url: note.page.url }); } catch { going = null; say('This tab cannot go there. Open the page yourself.'); return; }
        await loaded;
        // Firefox keeps the page it left in its cache, and the port to it open: it is let go here, and the new page joined.
        if (going === note && port && !same(page, note.page)) { const old = port; port = null; try { old.disconnect(); } catch { /* gone already */ } lost(); }
    }
    async function putBack(note) {
        if (!port || !note.marks.length) return;
        say('Putting the marks back…', true);
        let r;
        try { r = await ask('restore', { marks: note.marks.map((m) => ({ id: m.id, kind: m.kind, n: m.n, words: m.kind === 'words' ? m.words : '', selector: m.on && m.on.selector, name: m.on && m.on.name, text: m.on && m.on.text, rect: m.on && m.on.rect, geo: m.geo })) }); } catch (e) { say(e.message); return; }
        for (const [id, p] of Object.entries(r.placed)) placed.set(id, p);
        if (draft.note === note) note.marks.forEach((m) => draft.change(m.id, { gone: (r.placed[m.id] || {}).how === 'gone' }));
        say(Object.values(r.placed).some((p) => p.how === 'changed' || p.how === 'gone') ? 'Some places have changed. Each mark says so.' : '');
        sync(); draw();
    }
    /** What a mark's row says about where it is now. */
    const where = (m) => { const p = placed.get(m.id); return p && p.how === 'changed' ? h('p', { class: 'wb-gone' }, 'This place has changed. The mark is where it was.') : null; };

    async function picture(want, rect) {
        if (busy) return;
        const note = draft.note, originalPort = port, generation = motion.generation, marked = want === 'strip' ? note.marks.find(m => m.id === rect && m.kind === 'element' && !m.gone) : null;
        if (!onThisPage() || (want === 'strip' && !marked)) return;
        const moved = () => draft.note !== note || !onThisPage() || (marked && (port !== originalPort || motion.generation !== generation || !note.marks.includes(marked)));
        busy = want; draw(); say(want === 'strip' ? 'Taking the strip…' : 'Taking the picture…', true);
        try {
            const p = await (marked ? shoot.strip(tabId, marked.id, () => !moved()) : shoot.take(tabId, want, rect)), id = `pic_${crypto.randomUUID()}`;
            if (!marked) covers = p.covers;
            if (moved()) throw new Error('Another note was opened while the picture was taken, so it was not kept.');
            await keep.addPicture(id, p.blob);
            if (moved()) { await keep.removePicture(id).catch(() => {}); throw new Error('Another note was opened while the picture was taken, so it was not kept.'); }
            const what = marked ? `Strip of mark ${marked.n}` : { page: 'The whole page', box: 'A part of the page', marks: 'What is marked' }[want];
            if (marked) draft.change(marked.id, { on: { ...marked.on, motion: p.facts } });
            draft.note.pictures.push({ id, name: what, width: p.width, height: p.height });
            changed();
            const hid = p.covers.filter((c) => c.covered).length;
            say(`${p.cut ? 'The page goes on: the picture shows its first part. ' : ''}${hid ? `${plural(hid, 'thing')} covered.` : 'Nothing had to be covered.'}`);
        } catch (e) { if (marked) motion.reset(); say(e.message); }
        busy = false; draw();
    }

    async function copy(notes) {
        const text = self.OVWbPrompt.make(notes, { full });
        try { await navigator.clipboard.writeText(text); } catch {
            const t = h('textarea', { value: text, style: 'position:fixed;opacity:0' }); document.body.append(t); t.select();
            const ok = document.execCommand('copy'); t.remove();
            if (!ok) { say('The clipboard did not take it. Press the button once more.'); return; }
        }
        for (const n of notes) if (await keep.get(n.id)) { n.copied = new Date().toISOString(); await keep.put(n); }
        say(notes.length > 1 ? `${notes.length} notes are on the clipboard as one prompt.` : 'The prompt is on the clipboard. Paste it into any agent.');
    }

    // ── Drawing ─────────────────────────────────────────────────────────────────────────────────────────────────────
    function head() {
        const s = page && self.OVWbSites.of(page.url);
        $('site').textContent = s ? s.host : '';
        $('site').title = s && s.repository ? `${s.host}, drawn by ${s.repository}` : '';
    }
    const iconButton = (name, label, onclick, more) => h('button', { type: 'button', class: 'wb-icon', 'aria-label': label, title: label, onclick, ...more }, icon(name, 18));

    function markRow(m) {
        return h('li', { class: 'wb-mark', 'data-mark': m.id },
            h('button', { type: 'button', class: 'wb-n', 'aria-label': `Show mark ${m.n} on the page`, title: 'Show it on the page', onclick: () => { hot = m.id; sync(); ask('focus', { id: m.id }).catch(() => say('That page is not open.')); } }, String(m.n)),
            h('span', { class: 'wb-on', title: (placed.get(m.id) || {}).at || (m.on && m.on.selector) }, `${KINDS[m.kind]} · ${(m.on && m.on.name) || 'the page'}`),
            iconButton('trash', `Delete mark ${m.n}`, () => { draft.remove(m.id); changed(); draw(); }),
            h('textarea', { rows: 1, 'aria-label': `What about mark ${m.n}`, placeholder: m.kind === 'words' ? 'The words on the page' : 'What is wrong here? (optional)', value: m.words, oninput: (e) => { draft.change(m.id, { words: e.target.value }); changed(); }, onfocus: () => { hot = m.id; sync(); }, onblur: () => { hot = null; sync(); } }),
            m.gone ? h('p', { class: 'wb-gone' }, 'What it pointed at is not on the page now. The note keeps it.') : where(m));
    }
    const field = (id, label, hint, name, holder) => h('div', { class: 'wb-field' }, h('label', { for: id }, label, hint ? h('small', {}, ` ${hint}`) : null), h('textarea', { id, rows: 2, placeholder: holder, value: draft.note[name], oninput: (e) => { draft.write(name, e.target.value); changed(); foot(); } }));

    function noteView() {
        const n = draft.note, here = !!port && same(n.page || page, page), site = self.OVWbSites.of((n.page || page || {}).url), current = TOOLS.find((t) => t[0] === tool);
        const out = [];
        if (trouble) {
            out.push(h('section', { class: 'wb-stop' }, h('p', {}, h('b', {}, trouble === 'moved' ? 'This tab moved on.' : 'This page cannot be marked.')),
                h('p', {}, trouble === 'moved' ? (going ? 'To put the marks back on it, press ' : 'Your note is kept. To mark the page that is open now, go to it and press ') : `${trouble} On any other page, press `, h('kbd', {}, 'Alt+Shift+M'), '.')));
        } else {
            out.push(h('div', { class: 'wb-tools', role: 'group', 'aria-label': 'Marks' }, TOOLS.map(([id, ic, name, hint]) => h('button', { type: 'button', class: 'wb-tool', 'aria-pressed': String(tool === id), title: hint, disabled: !here, onclick: () => use(id) }, icon(ic), name))));
            out.push(h('div', { class: 'wb-row' }, h('p', { class: 'wb-hint' }, !here ? 'This note is about another page.' : tool === 'shot' ? 'Drag a box round the part you want.' : current ? `${current[3]} Esc puts it down.` : 'Choose a tool, then mark the page.'),
                iconButton('undo', 'Undo', () => { draft.undo(); changed(); draw(); }, { disabled: !draft.canUndo }), h('span', { class: 'wb-flip' }, iconButton('undo', 'Redo', () => { draft.redo(); changed(); draw(); }, { disabled: !draft.canRedo }))));
        }
        if (!here && n.page) out.push(h('div', { class: 'wb-shots' }, h('button', { type: 'button', class: 'wb-btn', onclick: () => go(n) }, icon('link', 16), 'Open its page'), h('button', { type: 'button', class: 'wb-btn', onclick: async () => { await save(); await start(true); } }, icon('plus', 16), 'New note here')));
        const listed = /^https:\/\/openvibe\.codes\/workbench\/(nt_[a-z0-9]{6,40})\/?$/.exec((page && page.url) || '');
        if (listed) out.unshift(h('p', { class: 'wb-ref' }, 'This is a note of the staff. ', h('button', { type: 'button', class: 'wb-link', onclick: () => { view = 'list'; shared.open(listed[1]); } }, 'Open its page with the marks')));
        if (!site.ours && site.host) out.push(h('p', { class: 'wb-ref' }, `${site.host} is not our site, so this note is a reference: it says what you noticed there and asks for no change by itself.`));
        out.push(field('text', site.ours ? 'What is wrong?' : 'What did you notice?', '', 'text', site.ours ? 'The box covers the timeline' : 'I like how this menu opens'));
        out.push(shared.already());
        if (n.marks.length) out.push(h('ol', { class: 'wb-list', 'aria-label': 'Marks' }, n.marks.map(markRow)));
        out.push(field('want', site.ours ? 'What should it be instead?' : 'What should we do with it?', '(optional)', site.ours ? 'want' : 'use', site.ours ? 'Off the timeline, small, in the corner' : 'Leave empty for a reference only'));

        out.push(motion.render(here, n.marks, busy));
        const shot = (want, ic, name, off) => h('button', { type: 'button', class: 'wb-btn', disabled: !!busy || !here || off, onclick: () => (want === 'box' ? use('shot') : picture(want)) }, icon(ic, 16), name);
        out.push(h('section', { class: 'wb-field' }, h('h2', { class: 'wb-title' }, 'Pictures'),
            h('div', { class: 'wb-shots' }, shot('page', 'window', 'Page'), shot('box', 'scissors', 'A part'), shot('marks', 'camera', 'The marks', !n.marks.length)),
            n.pictures.length ? h('ul', { class: 'wb-pics' }, n.pictures.map((p) => { const img = shared.image(n.id, p, true);
                return h('li', {}, img, iconButton('trash', `Delete the picture: ${p.name}`, async () => { try { await shared.removePicture(n, p); } catch (err) { say(err.message); return; } n.pictures = n.pictures.filter((x) => x.id !== p.id); changed(); draw(); await keep.removePicture(p.id).catch(() => say('The picture could not be deleted from this device.')); }), iconButton('copy', `Copy the picture: ${p.name}`, () => copyPicture(p.id)), h('span', {}, p.name)); })) : null));

        out.push(self.OVWbProblemsPanel.view({ h, note: n, page, here, busy, ask, say, draw, putDown, current: () => draft.note === n && onThisPage(), add: (m, words) => { if (draft.note !== n || !onThisPage()) return null; const mark = draft.add('element', m.on, { id: m.id, geo: m.geo }); if (mark) { if (!draft.note.page) draft.note.page = page; draft.change(mark.id, { words }); changed(); shared.look(draft.note); } return mark; } }));

        const hid = covers.filter((c) => c.covered).length;
        if (covers.length && here) {
            const box = h('details', { class: 'wb-fold', open: coversOpen || null, ontoggle: (e) => { coversOpen = e.target.open; } }, h('summary', {}, icon('shield', 18), 'Covered in pictures and words', h('small', {}, String(hid))),
                h('ul', { class: 'wb-covers' }, covers.slice(0, 60).map((c) => h('li', {}, h('span', {}, `${c.kind[0].toUpperCase()}${c.kind.slice(1)} `, h('small', {}, `in ${c.near}`)), h('button', { type: 'button', class: 'wb-btn', 'aria-pressed': String(!c.covered), onclick: async () => { covers = (await ask('uncover', { key: c.key, on: c.covered })).covers; await reread(); draw(); } }, icon(c.covered ? 'eye' : 'eye-off', 16), c.covered ? 'Show it' : 'Cover it')))));
            out.push(box);
        }
        out.push(live.view(n, shared.signedIn));
        out.push(shared.under(n));
        return out;
    }
    let coversOpen = false;
    /** After something was uncovered or covered, the marks' words are read again under the new rule. */
    async function reread() { const r = await ask('read'); for (const m of r.marks) { const old = draft.note.marks.find((x) => x.id === m.id); if (old) draft.change(m.id, { on: { ...old.on, text: m.on.text } }); } draft.note.page = { ...draft.note.page, title: r.page.title }; changed(); }
    async function copyPicture(id) {
        try {
            const b = await createImageBitmap(await keep.picture(id)), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0);
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise((r) => c.toBlob(r, 'image/png')) })]); say('The picture is on the clipboard.');
        } catch { say('This browser did not let the picture onto the clipboard.'); }
    }

    let listed = [], whose = 'all';
    function listView() {
        const line = (n) => n.text.trim().split('\n')[0] || (n.marks.find((m) => m.words) || {}).words || plural(n.marks.length, 'mark');
        if (shared.reading) return shared.other();
        const seg = h('div', { class: 'wb-seg', role: 'radiogroup', 'aria-label': 'Whose notes' }, [['all', 'Everybody'], ['here', 'This device']].map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(whose === v), onclick: () => { whose = v; picked.clear(); draw(); } }, t)));
        const top = h('div', { class: 'wb-row' }, iconButton('back', 'Back to the note', () => { view = 'note'; picked.clear(); draw(); }), h('h2', { class: 'wb-title' }, 'Notes'), h('span', { class: 'wb-push' }), seg);
        if (whose === 'all') return [top, ...shared.list()];
        return [top,
            listed.length ? h('ul', { class: 'wb-list' }, listed.map((n) => h('li', { class: 'wb-note' },
                h('button', { type: 'button', class: 'wb-tick', role: 'checkbox', 'aria-checked': String(picked.has(n.id)), 'aria-label': `Choose: ${line(n)}`, onclick: () => { if (!picked.delete(n.id)) picked.add(n.id); draw(); } }),
                h('button', { type: 'button', class: 'wb-open', onclick: () => openNote(n.id) }, h('b', {}, line(n)), h('small', {}, `${self.OVWbSites.of((n.page || {}).url).host} · ${plural(n.marks.length, 'mark')} · ${new Date(n.touched).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`)),
                iconButton('trash', `Delete: ${line(n)}`, async (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.style.color = 'var(--danger)'; say('Press again to delete it for good.'); setTimeout(() => { delete b.dataset.sure; b.style.color = ''; }, 4000); return; } try { await shared.remove(n); } catch (err) { say(err.message); return; } await keep.remove(n.id); picked.delete(n.id); if (draft.note.id === n.id) await start(true); listed = await keep.list(); view = 'list'; draw(); }))))
                : h('p', { class: 'wb-hint' }, 'No notes yet. What you mark is kept here by itself.'),
            h('p', { class: 'wb-hint' }, 'Kept only in this browser. A note nobody opened for 30 days goes by itself.')];
    }
    function foot() {
        const n = draft && draft.note, f = $('foot'), many = view === 'list';
        f.hidden = many ? whose === 'all' || !picked.size : !n || draft.empty();
        if (f.hidden) { f.replaceChildren(); return; }
        const seg = h('div', { class: 'wb-seg', role: 'radiogroup', 'aria-label': 'Length' }, [[false, 'Short'], [true, 'Full']].map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(full === v), onclick: () => { full = v; foot(); } }, t)));
        const go = h('button', { type: 'button', class: 'wb-btn is-main', id: 'copy', onclick: async () => { await save(); await copy(many ? listed.filter((x) => picked.has(x.id)) : [n]); } }, icon('copy', 18), many ? `Copy ${plural(picked.size, 'note')} as ${picked.size === 1 ? 'a' : 'one'} prompt` : 'Copy as a prompt');
        const next = many || trouble ? null : iconButton('plus', 'New note', async () => { await save(); await start(true); $('text').focus(); });
        f.replaceChildren(...[many ? null : shared.line(n), h('div', { class: 'wb-row' }, seg, go, next)].filter(Boolean));
    }
    /** The whole panel again; the field a person is in keeps its words, its place and the focus. */
    function draw() {
        const at = document.activeElement, li = at && at.closest && at.closest('[data-mark]'), key = at && (at.id ? `#${at.id}` : li ? `[data-mark="${CSS.escape(li.dataset.mark)}"] textarea` : ''), from = at && at.selectionStart, to = at && at.selectionEnd, y = document.scrollingElement.scrollTop;
        $('main').replaceChildren(...[live.bar(), ...(view === 'list' ? listView() : draft ? noteView() : [h('p', { class: 'wb-hint' }, 'Opening the page…')])].filter(Boolean));
        foot();
        const again = key && at.tagName === 'TEXTAREA' && document.querySelector(key);
        if (again) { again.focus({ preventScroll: true }); try { again.setSelectionRange(from, to); } catch { /* not a text field */ } }
        document.scrollingElement.scrollTop = y;
    }

    const shared = self.OVWbShared.create({ ext, h, icon, iconButton, plural, say, draw: () => draw(), keep, live: () => draft && draft.note, openOwn: openNote, go: (n) => go({ page: n.note.page || { url: n.url }, marks: n.note.marks }), shown: () => sync(), where });
    self.OVWbPanel = { copy };
    // An agent on this one tab, only while the person keeps it on: closing the tab or this panel ends it.
    const live = self.OVWbLive.create({ ext, h, cloud: shared.cloud, tabId, ask, shoot, say, draw: () => draw(), page: () => page, here: () => !!port, marks: (id) => (draft && draft.note.id === id && onThisPage() ? draft.note.marks : []) });
    ext.tabs.onRemoved.addListener((id) => { if (id === tabId) live.end('the tab was closed'); });
    // Firefox keeps the page a tab left, and the port to it, open: a page that came instead is joined anew.
    ext.tabs.onUpdated.addListener((id, info) => {
        if (id !== tabId) return;
        live.moved(info);
        if (info.status === 'complete' && port && !going) setTimeout(async () => { const t = await ext.tabs.get(tabId).catch(() => null); if (port && !going && t && t.url && page && self.OVWbScrub.url(t.url) !== page.url) { const old = port; port = null; try { old.disconnect(); } catch { /* gone already */ } lost(); } }, 800);
    });

    // ── Open and close ──────────────────────────────────────────────────────────────────────────────────────────────
    $('all').append(icon('list', 18)); $('own').append(icon('window', 18)); $('own').hidden = own;
    $('all').addEventListener('click', async () => { await save(); motion.reset(true); listed = await keep.list(); view = view === 'list' ? 'note' : 'list'; picked.clear(); draw(); sync(); });
    $('own').addEventListener('click', async () => { await save(); await ext.windows.create({ type: 'popup', url: ext.runtime.getURL(`workbench/panel/panel.html?tab=${tabId}&own=1`), width: 430, height: 820 }); window.close(); });
    addEventListener('pagehide', () => { live.end('the panel was closed', true); motion.reset(true); save(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !(e.target.tagName === 'TEXTAREA')) { if (tool) use(tool); if (motion.active || busy === 'strip') { motion.reset(); draw(); } } });
    // The shortcut pressed again closes it; the background holds this port to know the panel is open.
    let life = null;
    const tell = (m) => { try { life.postMessage(m); } catch { /* the background is waking: hold() says it again */ } };
    function hold() {
        life = ext.runtime.connect({ name: `ov-workbench-panel:${tabId}` });
        if (trouble === 'moved') tell('out');
        life.onDisconnect.addListener(() => { void ext.runtime.lastError; setTimeout(hold, 500); });   // the background slept: it wakes and holds on again
        life.onMessage.addListener((m) => {
            if (m === 'again') { connect().then(() => { tell('in'); if (going && !same(going.page, page)) going = null; return start(); }).catch(() => {}); return; }   // the shortcut, pressed on a page it may not enter yet, lets it in
            if (m === 'close') { save().finally(() => { ask('bye').catch(() => {}).finally(() => window.close()); }); }
        });
    }
    hold();

    draw();
    keep.clean().catch(() => {});
    shared.connect().catch(() => {});
    connect().then(() => start()).catch((e) => {
        trouble = SHUT.test(String(e && e.message)) ? 'The browser lets no extension onto this page, or it was not opened from here.' : `${String(e && e.message || e).slice(0, 160)}`;
        draft = create(null); draw();
    });
})();
