/*
 * The Workbench's part of the background: the keyboard shortcut. The first press opens it on the tab a person looks at
 * (which also lets the extension onto that one tab: activeTab), the second closes it. It holds no note and no key.
 */
import './lib/open.js';

const ext = self.browser || self.chrome;
const panels = new Map();   // tab id → the panel's port while it is open

ext.runtime.onConnect.addListener((port) => {
    const m = /^ov-workbench-panel:(\d+)$/.exec(port.name);
    // Only our own panel: a website cannot connect at all (no externally_connectable), a page layer has another name.
    if (!m || !port.sender || port.sender.id !== ext.runtime.id || !String(port.sender.url || '').startsWith(ext.runtime.getURL('workbench/panel/'))) return;
    const id = Number(m[1]);
    panels.set(id, port);
    port.onDisconnect.addListener(() => { if (panels.get(id) === port) panels.delete(id); });
});

ext.commands.onCommand.addListener((command, tab) => {
    if (command !== 'open-workbench' || !tab || !Number.isInteger(tab.id)) return;
    const open = panels.get(tab.id);
    if (!open) { self.OVWbOpen.show(ext, tab.id); return; }
    open.postMessage('close');
    if (ext.sidebarAction) ext.sidebarAction.close();
    self.OVWbOpen.reset(ext, tab.id);
});
