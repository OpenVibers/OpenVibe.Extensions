/* The network's own glyphs the panel uses (openvibe-shared glyphs.js; arrow and draw are in the same hand). Drawn as elements, never as markup. */
(function (root) {
    'use strict';
    const G = {
        target: [["circle",{"cx":"12","cy":"12","r":"8.5"}],["circle",{"cx":"12","cy":"12","r":"5"}],["circle",{"cx":"12","cy":"12","r":"1.5"}]],
        box: [["rect",{"x":"3.5","y":"3.5","width":"17","height":"17","rx":"2.7"}]],
        pin: [["path",{"d":"M12 20.7s-6.2-5.4-6.2-10.5a6.2 6.2 0 0 1 12.4 0C18.2 15.2 12 20.7 12 20.7Z"}],["circle",{"cx":"12","cy":"10","r":"2.3"}]],
        text: [["path",{"d":"M5.2 20.3L10.9 3.6h2.1l5.7 16.7M7.4 14h9.2"}]],
        undo: [["path",{"d":"M9.2 14.2L4 8.9l5.2-5.2"}],["path",{"d":"M4 8.9h11a5.8 5.8 0 0 1 0 11.5H11.3"}]],
        trash: [["path",{"d":"M4.1 6.7h15.8M10 10.6v5.9M14 10.6v5.9M6.1 6.7l1 11.8a2 2 0 0 0 2 2h5.9a2 2 0 0 0 2-2l1-11.8M9 6.7V3.7h5.9v3"}]],
        camera: [["path",{"d":"M3.5 8h3.4l1.8-2.8h6.6L17.1 8h3.4v11.5h-17Z"}],["circle",{"cx":"12","cy":"13.3","r":"3.4"}]],
        image: [["rect",{"x":"3.5","y":"5.4","width":"16.7","height":"13","rx":"2.8"}],["circle",{"cx":"9.1","cy":"10","r":"1.5"}],["path",{"d":"M20.3 15.6l-4.7-4.7l-7.4 7.4"}]],
        copy: [["rect",{"x":"8","y":"8","width":"12.5","height":"12.5","rx":"2.1"}],["path",{"d":"M16.3 8V5.8a2.1 2.1 0 0 0-2.1-2.1H5.8a2.1 2.1 0 0 0-2.1 2.1v8.4a2.1 2.1 0 0 0 2.1 2.1h2.1"}]],
        check: [["path",{"d":"M3.7 12.1l5.4 5.4L20.4 6.1"}]],
        eye: [["path",{"d":"M3.5 12S6.6 6.2 12 6.2S20.5 12 20.5 12S17.4 17.8 12 17.8S3.5 12 3.5 12Z"}],["circle",{"cx":"12","cy":"12","r":"2.7"}]],
        "eye-off": [["path",{"d":"M3.7 12s3.2-6.1 8.3-6.1c1.5 0 2.7 0.5 4 1.1M20.5 12s-3.2 6.1-8.3 6.1c-1.5 0-2.7-0.5-4-1.1"}],["path",{"d":"M10.1 9.9a2.7 2.7 0 0 0 3.9 3.9M4.6 4.5l14.9 14.9"}]],
        plus: [["path",{"d":"M12 3.5v17M3.5 12h17"}]],
        close: [["path",{"d":"M3.7 3.7l16.7 16.7M20.4 3.7L3.7 20.4"}]],
        window: [["rect",{"x":"3.5","y":"4.5","width":"17","height":"15","rx":"2"}],["path",{"d":"M3.5 9h17"}]],
        list: [["path",{"d":"M8.2 5.5h11.9M8.2 12h11.9M8.2 18.5h11.9M3.3 5.5h0M3.3 12h0M3.3 18.5h0"}]],
        back: [["path",{"d":"M20.8 12H4M10.3 5.7l-6.3 6.3l6.3 6.3"}]],
        link: [["path",{"d":"M9.9 14.1a4.3 4.3 0 0 0 6.1 0l3.2-3.2a4.3 4.3 0 0 0-6.1-6.1l-1.1 1.1M14.1 9.9a4.3 4.3 0 0 0-6.1 0l-3.2 3.2a4.3 4.3 0 0 0 6.1 6.1l1.1-1.1"}]],
        alert: [["path",{"d":"M12 4.5L3.6 18.8h16.9Z"}],["path",{"d":"M12 10v3.7M12 16.5h0"}]],
        scissors: [["circle",{"cx":"6","cy":"7","r":"2.6"}],["circle",{"cx":"6","cy":"17","r":"2.6"}],["path",{"d":"M8.2 8.6 20 18M8.2 15.4 20 6"}]],
        shield: [["path",{"d":"M12 3.7L5.5 6.6v5.6c0 4.1 2.8 7.1 6.5 8.4c3.7-1.3 6.5-4.2 6.5-8.4V6.6Z"}]],
        arrow: [["path",{"d":"M5.2 18.8L18.4 5.6M9.4 5.2h9.4v9.4"}]],
        draw: [["path",{"d":"M3.8 16.6c2.2-6.6 5-9.8 7-8.8 2.4 1.2-3.4 8 -0.6 9 2.6 0.9 4.4-5.4 6.6-4.6 1.6 0.6-0.4 3.4 1 4.2 0.8 0.4 1.6 0 2.4-0.8"}]],
    };
    const NS = 'http://www.w3.org/2000/svg';
    const make = (n, a) => { const e = document.createElementNS(NS, n); for (const k of Object.keys(a)) e.setAttribute(k, a[k]); return e; };
    root.OVWbIcon = function (name, size) {
        const s = make('svg', { viewBox: '0 0 24 24', width: size || 20, height: size || 20, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
        for (const [n, a] of G[name] || []) s.append(make(n, a));
        return s;
    };
})(self);
