/* The Motion fold in the extension's panel. The controls are explicit and never start a picture by themselves. */
(function (root) {
    'use strict';
    function create({ h, ask, draw, say, picture }) {
        let open = false, busy = false, generation = 0, state = { speed: 1, paused: false, active: false };
        const forget = () => { generation++; busy = false; state = { speed: 1, paused: false, active: false }; };
        function reset(close = false) {
            if (close) open = false;
            forget();
            ask('motion', { action: 'reset' }).catch(() => {});
        }
        async function operate(action, value) {
            if (busy) return;
            const g = ++generation; busy = true; draw();
            try {
                const next = await ask('motion', { action, value });
                if (g === generation) state = next;
            } catch (e) { if (g === generation) { reset(); say(e.message); } }
            finally { if (g === generation) { busy = false; draw(); } else if (!busy) draw(); }
        }
        function render(here, marks, taking) {
            const disabled = !here || busy || !!taking;
            const button = (label, fn, more = {}) => h('button', { type: 'button', class: 'wb-btn', disabled, onclick: fn, ...more }, label);
            const speeds = [[1, '1×'], [.5, '½×'], [.25, '¼×'], [.1, '⅒×']];
            return h('details', { class: 'wb-fold', open: open || null, ontoggle: e => {
                if (!e.target.isConnected || e.target.open === open) return;
                open = e.target.open; if (!open) { reset(); draw(); }
            } }, h('summary', {}, 'Motion'),
            h('div', { class: 'wb-shots', role: 'radiogroup', 'aria-label': 'Animation speed' },
                speeds.map(([v, label]) => button(label, () => operate('speed', v), { role: 'radio', 'aria-checked': String(state.speed === v), 'aria-label': 'Animation speed ' + v }))),
            h('div', { class: 'wb-shots' },
                button(state.paused ? 'Go on' : 'Stop', () => operate('pause', !state.paused), { 'aria-pressed': String(state.paused) }),
                button('Back one step', () => operate('step', -1), { disabled: disabled || !state.paused }),
                button('Forward one step', () => operate('step', 1), { disabled: disabled || !state.paused }),
                button('Restore', () => { reset(); draw(); }, { disabled: disabled || !state.active })),
            h('p', { class: 'wb-hint' }, 'CSS and Web Animations only; canvas and other script-drawn motion keep running.'),
            h('div', { class: 'wb-shots' }, marks.filter(m => m.kind === 'element' && !m.gone).map(m =>
                button('Strip of mark ' + m.n, () => picture('strip', m.id)))));
        }
        return { render, reset, forget, get generation() { return generation; }, get active() { return state.active || busy; } };
    }
    root.OVWbMotionPanel = { create };
})(globalThis);
