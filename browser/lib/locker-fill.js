(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api; else root.OVLockerFill = api;
})(globalThis, function () {
    'use strict';
    // Self-contained: Chrome serializes this function into the isolated world of frame 0.
    function fill(login, submit, clicked) {
        if (clicked !== true || window !== window.top || location.origin !== login.site) return { ok: false };
        // A box the person can see right now: shown, not faint, at least 8 px, inside the viewport, and the topmost
        // element at one of three points across its middle (a label for this box may lie over it). This refuses boxes
        // placed off screen, scrolled out of view, covered by another element, clipped by overflow/clip/clip-path,
        // or shrunk to a few pixels.
        function visible(input) {
            let opacity = 1;
            for (let ancestor = input; ancestor; ancestor = ancestor.parentElement) {
                const style = getComputedStyle(ancestor);
                opacity *= Number(style.opacity);
                if (style.display === 'none' || style.visibility !== 'visible' || !(opacity >= 0.1)) return false;
            }
            if (input.disabled || input.readOnly || input.type === 'hidden' || input.closest('[inert]')) return false;
            const box = input.getBoundingClientRect();
            if (!(box.width >= 8 && box.height >= 8)) return false;
            const width = document.documentElement.clientWidth || window.innerWidth, height = document.documentElement.clientHeight || window.innerHeight;
            return [0.2, 0.5, 0.8].some((at) => {
                const x = box.left + box.width * at, y = box.top + box.height / 2;
                if (x < 0 || y < 0 || x >= width || y >= height) return false;
                const hit = document.elementFromPoint(x, y);
                return hit === input || (!!hit && !!hit.closest('label') && hit.closest('label').control === input);
            });
        }
        const passwords = Array.from(document.querySelectorAll('input[type="password"]')).filter(visible);
        if (passwords.length !== 1) return { ok: false }; // Ambiguous signup / change-password forms need the person.
        const password = passwords[0];
        const fields = Array.from((password.form || document).querySelectorAll('input')).filter(visible);
        const textFields = fields.filter((el) => el.type === 'text');
        const username = fields.find((el) => el.autocomplete === 'username')
            || fields.find((el) => el.type === 'email')
            || fields.find((el) => el.type === 'text' && /user|login|email/i.test(el.name + ' ' + el.id))
            || (password.form && textFields.length === 1 ? textFields[0] : null);
        if (!username || (submit && !password.form)) return { ok: false };
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        for (const [input, value] of [[username, login.username], [password, login.password]]) {
            // Page event handlers may navigate, remove a field, or replace the form between writes.
            if (window !== window.top || location.origin !== login.site || !input.isConnected || !visible(input)) return { ok: false };
            setter.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (submit) {
            if (location.origin !== login.site || window !== window.top || !password.isConnected) return { ok: false };
            HTMLFormElement.prototype.requestSubmit.call(password.form);
        }
        return { ok: true };
    }
    return { fill };
});
