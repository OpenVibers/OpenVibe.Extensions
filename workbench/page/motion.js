/* Workbench motion: only Web Animations on the explicitly opened page. No script instrumentation or media playback. */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbMotion = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const STEP = 16.7, SPEEDS = [1, .5, .25, .1], NOTICE = 'CSS and Web Animations only; canvas and other script-drawn motion keep running.';
    const finite = Number.isFinite;
    const timing = a => { try { return a.effect.getComputedTiming(); } catch { return {}; } };
    const target = a => a.effect && a.effect.target;
    const media = el => !el || ['VIDEO', 'AUDIO', 'IFRAME', 'CANVAS'].includes(el.tagName);
    const snapshot = a => ({ rate: a.playbackRate, time: a.currentTime, start: a.startTime, state: a.playState });
    const clamp = (v, a) => Math.max(0, Math.min(finite(timing(a).endTime) ? timing(a).endTime : Infinity, v));
    /*
     * The last time a strip of this animation should show: the end of the iteration visible from time 0. A negative
     * delay starts part-way through, so the iteration ends sooner; a delay beyond one iteration lands in a later one.
     * Never past endTime, where clamping would hold the picture while the label still moved on.
     */
    function reach(t) {
        const d = finite(t.delay) ? t.delay : 0, dur = t.duration, n = finite(t.iterations) || t.iterations === Infinity ? t.iterations : 1;
        const k = d + dur > 0 ? 1 : Math.floor(-d / dur) + 1;
        const last = finite(t.endTime) ? t.endTime : Infinity;
        return Math.min(last, d + k * dur - (k < n ? 0.1 : 0));
    }
    /*
     * When a strip of this animation can show it moving: from the end of its delay (or 0, already running) to reach(),
     * on 0.1 ms steps and no later than one minute. Before the delay ends the element stands still, so frames there show
     * nothing; null when nothing of it moves within that minute.
     */
    function span(t) {
        const s = Math.ceil(Math.max(0, finite(t.delay) ? t.delay : 0) * 10) / 10, e = Math.floor(Math.min(60000, reach(t)) * 10) / 10;
        return e > s ? [s, e] : null;
    }
    /*
     * count times spread evenly over the moments some selected animation runs: the gaps where none of them runs (a
     * positive delay, one animation ending before the next begins) get no frame, so every frame can show movement.
     */
    function sample(spans, count) {
        const merged = [];
        for (const [s, e] of spans.slice().sort((a, b) => a[0] - b[0]))
            if (merged.length && s <= merged[merged.length - 1][1]) merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
            else merged.push([s, e]);
        const total = merged.reduce((sum, [s, e]) => sum + e - s, 0);
        return Array.from({ length: count }, (_, i) => {
            let u = total * i / (count - 1);
            for (const [s, e] of merged) {
                if (u <= e - s + 1e-9) return Math.min(e, Math.max(s, Math.round((s + u) * 10) / 10));
                u -= e - s;
            }
            return merged[merged.length - 1][1];
        });
    }
    function rate(a, v) {
        const t = a.currentTime;
        if (a.playbackRate !== v) { a.playbackRate = v; if (finite(t)) a.currentTime = t; }
    }
    function pause(a) {
        const t = a.currentTime;
        if (a.playState !== 'paused') a.pause();
        if (finite(t)) a.currentTime = t;
    }
    function restore(a, s, follow) {
        try {
            if (a.playState === 'idle') return;
            rate(a, s.rate);
            if (s.state === 'paused') { pause(a); if (finite(s.time)) a.currentTime = s.time; }
            else if (s.state === 'running') {
                if (finite(s.time)) a.currentTime = s.time;
                a.play();
                // Releasing the whole tool returns a running animation to its original natural timeline.
                if (follow && finite(s.start)) a.startTime = s.start;
            }
        } catch { /* a page can remove/cancel its own animation meanwhile */ }
    }

    function create(doc, { raf, caf, href, exclude = () => false, clean = s => String(s || '').slice(0, 120) } = {}) {
        const win = doc.defaultView;
        raf ||= fn => win.requestAnimationFrame(fn);
        caf ||= id => win.cancelAnimationFrame(id);
        href ||= () => doc.location.href;
        const records = new Map();
        let active = false, speed = 1, paused = false, address = '', next = 0, strip = null;
        const state = () => ({ active, speed, paused, notice: NOTICE });
        function eligible(a) {
            const el = target(a);
            return !!el && el.nodeType === 1 && el.isConnected && !media(el) && !exclude(el) &&
                finite(a.currentTime) && finite(a.playbackRate) && ['running', 'paused'].includes(a.playState);
        }
        function animations() {
            if (typeof doc.getAnimations !== 'function') return [];
            return doc.getAnimations({ subtree: true }).filter(eligible);
        }
        function apply(a, old) {
            rate(a, old.rate * speed);
            if (paused) pause(a);
            else if (old.state === 'running' && a.playState === 'paused') a.play();
        }
        function collect() {
            if (!active) return;
            if (href() !== address) { reset(); return; }
            for (const [a, old] of records) if (!target(a)?.isConnected || a.playState === 'idle') { restore(a, old, true); records.delete(a); }
            for (const a of animations()) if (!records.has(a)) {
                const old = snapshot(a); records.set(a, old); apply(a, old);
            }
        }
        function pulse() {
            next = 0;
            if (!active) return;
            try { collect(); if (active) next = raf(pulse); } catch { reset(); }
        }
        function start() {
            if (active && href() !== address) reset();
            if (active) return;
            if (!/^https?:/i.test(href())) throw new Error('Open an ordinary web page to test its motion.');
            if (typeof doc.getAnimations !== 'function') throw new Error('This browser does not expose page animations.');
            active = true; address = href(); collect(); next = raf(pulse);
        }
        function reset() {
            if (next) caf(next);
            next = 0; active = false; strip = null; speed = 1; paused = false;
            for (const [a, old] of records) restore(a, old, true);
            records.clear();
            return state();
        }
        function command(kind, value) {
            if (kind === 'reset') return reset();
            if (strip) throw new Error('Wait for the strip to finish.');
            try {
                start(); collect();
                if (kind === 'speed') {
                    if (!SPEEDS.includes(value)) throw new Error('Choose a listed speed.');
                    speed = value; for (const [a, old] of records) apply(a, old);
                } else if (kind === 'pause') {
                    paused = value === true; for (const [a, old] of records) apply(a, old);
                } else if (kind === 'step') {
                    if (!paused || ![-1, 1].includes(value)) throw new Error('Stop the motion before stepping.');
                    for (const a of records.keys()) if (finite(a.currentTime)) a.currentTime = clamp(a.currentTime + value * STEP, a);
                } else throw new Error('Unknown motion choice.');
                return state();
            } catch (e) { reset(); throw e; }
        }
        const inside = (a, el) => target(a) === el || el.contains(target(a));
        function facts(el) {
            try { return animations().filter(a => inside(a, el)).slice(0, 8).map(a => {
                const t = timing(a);
                return { name: clean(a.animationName || a.transitionProperty || 'Web animation'),
                    duration: finite(t.duration) ? t.duration : null, delay: finite(t.delay) ? t.delay : null,
                    easing: clean(t.easing || 'linear') };
            }); } catch { return []; }
        }
        function rectOf(el) {
            const r = el.getBoundingClientRect();
            if (!(r.width >= 1 && r.height >= 1) || r.left < 0 || r.top < 0 || r.right > win.innerWidth || r.bottom > win.innerHeight)
                throw new Error('Keep the whole moving mark in view for a strip.');
            return r;
        }
        // A cancelled animation keeps its connected element, but setting its time would revive it: refuse instead.
        function held() {
            if (!strip || !active || href() !== address || !strip.el.isConnected) throw new Error('The marked page changed.');
            collect();
            for (const a of strip.animations)
                if (!records.has(a) || a.playState === 'idle' || !target(a) || !target(a).isConnected) throw new Error('The marked animation went away.');
        }
        function seek(ms) {
            held();
            for (const a of strip.animations) a.currentTime = clamp(ms, a);
            return rectOf(strip.el);
        }
        function beginStrip(el, count = 8) {
            if (strip || !el || media(el) || !el.isConnected || !Number.isInteger(count) || count < 8 || count > 12)
                throw new Error('Choose one visible moving element, not a canvas, frame or media player.');
            const selected = animations().filter(a => inside(a, el) && finite(timing(a).duration) && timing(a).duration > 0 && span(timing(a)));
            if (!selected.length) throw new Error('No CSS or Web Animation on this mark; ' + NOTICE);
            const before = { active, speed, paused, times: new Map(animations().map(a => [a, snapshot(a)])) };
            try {
                start(); paused = true;
                for (const [a, old] of records) apply(a, old);
                // Only while the marked animations run: a delayed one stands still until its delay ends.
                const times = sample(selected.map(a => span(timing(a))), count);
                strip = { el, before, animations: selected, times };
                // Use one region for the entire run so a moving box visibly moves from frame to frame.
                const rs = times.map(seek), x = Math.floor(Math.min(...rs.map(r => r.left))), y = Math.floor(Math.min(...rs.map(r => r.top)));
                const right = Math.ceil(Math.max(...rs.map(r => r.right))), bottom = Math.ceil(Math.max(...rs.map(r => r.bottom)));
                strip.rect = { x: x + win.scrollX, y: y + win.scrollY, w: right - x, h: bottom - y };
                if (strip.rect.w > 1600 || strip.rect.h > 1000) throw new Error('The marked movement is too large for one strip.');
                seek(times[0]);
                return { times, facts: facts(el), rect: strip.rect };
            } catch (e) { reset(); throw e; }
        }
        function crop() {
            held();
            const b = strip.rect;
            if (b.x < win.scrollX || b.y < win.scrollY || b.x + b.w > win.scrollX + win.innerWidth ||
                b.y + b.h > win.scrollY + win.innerHeight) throw new Error('The marked area is no longer in view.');
            return b;
        }
        function frame(i) {
            try {
                if (!strip || !Number.isInteger(i) || i < 0 || i >= strip.times.length) throw new Error('No such frame of this strip.');
                crop();
                const r = seek(strip.times[i]), b = strip.rect;
                if (r.left + win.scrollX < b.x - 1 || r.top + win.scrollY < b.y - 1 ||
                    r.right + win.scrollX > b.x + b.w + 1 || r.bottom + win.scrollY > b.y + b.h + 1)
                    throw new Error('The marked movement changed during the strip.');
                return { time: strip.times[i], rect: b };
            } catch (e) { reset(); throw e; }
        }
        function endStrip() {
            if (!strip) return state();
            const before = strip.before; strip = null;
            if (!before.active || href() !== address) return reset();
            speed = before.speed; paused = before.paused;
            for (const [a, saved] of before.times) restore(a, saved, false);
            for (const [a, old] of records) apply(a, old);
            return state();
        }
        return { command, reset, state, facts, beginStrip, frame, crop, endStrip, get stripActive() { return !!strip; } };
    }
    return { create, STEP, SPEEDS, NOTICE };
});
