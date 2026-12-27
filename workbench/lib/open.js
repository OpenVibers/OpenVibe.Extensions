/*
 * Opening the Workbench on a tab: the browser's side panel (Chrome) or sidebar (Firefox) shows its page for that tab.
 * Both browsers let an extension do this only in answer to a person, so everything here runs in the same turn as the
 * press: nothing is awaited before open().
 *
 *   OVWbOpen.show(ext, tabId)   OVWbOpen.reset(ext, tabId)
 */
(function (root) {
    'use strict';
    const page = (tabId) => `workbench/panel/panel.html?tab=${tabId}`;
    const quiet = (p) => { if (p && p.catch) p.catch(() => {}); };
    root.OVWbOpen = {
        show(ext, tabId) {
            if (!Number.isInteger(tabId)) return;
            if (ext.sidePanel) {
                quiet(ext.sidePanel.setOptions({ tabId, path: page(tabId), enabled: true }));
                quiet(ext.sidePanel.open({ tabId }));
            } else if (ext.sidebarAction) {
                quiet(ext.sidebarAction.setPanel({ tabId, panel: ext.runtime.getURL(page(tabId)) }));
                quiet(ext.sidebarAction.open());
            }
        },
        /** The Dock is what the panel shows again. */
        reset(ext, tabId) {
            if (ext.sidePanel) quiet(ext.sidePanel.setOptions({ tabId, path: 'panel.html', enabled: true }));
            else if (ext.sidebarAction) quiet(ext.sidebarAction.setPanel({ tabId, panel: null }));
        },
    };
})(self);
