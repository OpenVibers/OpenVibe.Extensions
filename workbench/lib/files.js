/*
 * The files a note most likely comes from, as OpenVibe.Codes worked them out from its marks: each opens on OpenVibe Git.
 * Codes sends them as `files: [{ repo, path, line, why }]` (or `found.files` with `repository` and `file`); a note
 * without them shows nothing. What Codes sends is checked, never trusted to name another place to open.
 *
 *   OVWbFiles.of(note) → [{ repo, path, line, why, href }], at most five
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OVWbFiles = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const GIT = 'https://git.openvibe.codes', MOST = 5;
    const REPO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
    const plainPath = (p) => typeof p === 'string' && p.length <= 300 && /^[^/\\\u0000-\u001f]/.test(p) && !/[\\\u0000-\u001f]/.test(p) && !p.split('/').some((x) => x === '..' || x === '.' || x === '');

    function of(n) {
        const list = n && (Array.isArray(n.files) ? n.files : n.found && Array.isArray(n.found.files) ? n.found.files : null);
        if (!list) return [];
        const out = [];
        for (const f of list) {
            const repo = f && String(f.repo || f.repository || ''), path = f && (f.path || f.file), line = f && Number(f.line);
            if (!REPO.test(repo) || !plainPath(path) || repo.split('/').some((x) => x === '.' || x === '..')) continue;
            const at = Number.isInteger(line) && line > 0 && line < 1e7 ? line : null;
            out.push({ repo, path, line: at, why: String((f && f.why) || '').slice(0, 200), href: `${GIT}/${repo}/blob?path=${encodeURIComponent(path)}${at ? `#L${at}` : ''}` });
            if (out.length === MOST) break;
        }
        return out;
    }
    return { of, GIT };
});
