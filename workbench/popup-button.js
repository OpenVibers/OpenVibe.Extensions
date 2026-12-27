/* The extension's button opens the popup; this puts "Mark up this page" first in it. */
(function () {
    'use strict';
    const ext = self.browser || self.chrome;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'workbench'; b.className = 'btn'; b.textContent = 'Mark up this page';
    b.title = 'Open the Workbench on this tab (Alt+Shift+M)';
    b.disabled = true;
    const s = document.createElement('section');
    s.className = 'actions'; s.setAttribute('aria-label', 'Workbench'); s.append(b);
    document.querySelector('header').after(s);
    // The tab is asked for before the press: the browser opens a panel only in the same turn as it.
    ext.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
        if (!tab) return;
        b.disabled = false;
        b.addEventListener('click', () => { self.OVWbOpen.show(ext, tab.id); setTimeout(() => window.close(), 150); });
    });
})();
