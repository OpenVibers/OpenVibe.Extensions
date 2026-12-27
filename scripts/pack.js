#!/usr/bin/env node
'use strict';
/**
 * Packs browser/ into a zip for loading or store review. It never uploads anything anywhere.
 *
 *   node scripts/pack.js                          → dist/openvibe-companion-<version>.zip
 *   node scripts/pack.js --stores                 → dist/openvibe-companion-<version>-chrome.zip and
 *                                                   dist/openvibe-companion-<version>-firefox.zip, the store uploads:
 *     the Chrome zip drops browser_specific_settings (Chrome warns on it), the Firefox zip drops
 *     minimum_chrome_version; nothing else differs from browser/.
 *   node scripts/pack.js --api http://localhost:4850
 *                                                 → dist/openvibe-companion-<version>-dev.zip,
 *     a development build whose API origin (lib/config.js), host permission and CSP connect-src
 *     are rewritten together. Only https origins, or http://localhost / http://127.0.0.1.
 *
 *   node scripts/pack.js --staff                  → dist/openvibe-companion-staff-<version>-chrome.zip and -firefox.zip, and
 *                                                   the same unpacked in dist/staff-chrome and dist/staff-firefox: the
 *     Companion with the Workbench (workbench/, for our staff). The store zips never hold it: they are made of browser/
 *     alone, and a store build that finds any of it stops.
 *
 * The permission audit (scripts/audit.js) runs on the files that go into the zip; a failure stops
 * the build. Entries are sorted and dated 1980-01-01 so the same tree gives the same bytes.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { auditDir, auditStaff } = require('./audit');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'browser');
const WORKBENCH = path.join(ROOT, 'workbench');
const DEFAULT_ORIGIN = 'https://openvibe.coupons';

const CRC_TABLE = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** entries: [{ name, data }] → zip Buffer (deflate, fixed DOS date 1980-01-01 00:00). */
function zip(entries) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const { name, data } of entries) {
        const nameBuf = Buffer.from(name, 'utf8');
        const deflated = zlib.deflateRawSync(data, { level: 9 });
        const useDeflate = deflated.length < data.length;
        const body = useDeflate ? deflated : data;
        const crc = crc32(data);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
        local.writeUInt16LE(useDeflate ? 8 : 0, 8); local.writeUInt16LE(0, 10); local.writeUInt16LE(0x21, 12);
        local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
        locals.push(local, nameBuf, body);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
        central.writeUInt16LE(useDeflate ? 8 : 0, 10); central.writeUInt16LE(0, 12); central.writeUInt16LE(0x21, 14);
        central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(nameBuf.length, 28); central.writeUInt16LE(0, 30); central.writeUInt16LE(0, 32);
        central.writeUInt16LE(0, 34); central.writeUInt16LE(0, 36); central.writeUInt32LE(0, 38); central.writeUInt32LE(offset, 42);
        centrals.push(central, nameBuf);
        offset += local.length + nameBuf.length + body.length;
    }
    const cd = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, cd, end]);
}

function listFiles(dir, base = dir) {
    const out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name.startsWith('.')) continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...listFiles(p, base)); else out.push(path.relative(base, p).split(path.sep).join('/'));
    }
    return out.sort();
}

/** Copy of browser/ with the API origin rewritten (dev builds), as { name → Buffer }. */
/** The store manifest for one browser: drops the other browser's key and gives Firefox its background page (the audit runs on the full one). */
function forTarget(files, target) {
    const m = JSON.parse(files.get('manifest.json'));
    if (target === 'chrome') {
        delete m.browser_specific_settings;
        delete m.sidebar_action;
        m.permissions = (m.permissions || []).filter((p) => p !== 'sidebarAction');
        m.permissions.push('sidePanel');
        m.side_panel = { default_path: 'panel.html' };
    } else if (target === 'firefox') {
        delete m.minimum_chrome_version;
        delete m.side_panel;
        delete m.key;   // Chrome's public key is not a Firefox manifest field
        m.permissions = (m.permissions || []).filter((p) => p !== 'sidePanel' && p !== 'offscreen');
        // Firefox has no background service worker: it runs the same file as a background page.
        m.background = { scripts: ['background.js'], type: 'module' };
    } else throw new Error('target must be chrome or firefox');
    files.set('manifest.json', Buffer.from(JSON.stringify(m, null, 2) + '\n'));
}

function sourceFiles(apiOrigin) {
    const files = new Map(listFiles(SRC).map((f) => [f, fs.readFileSync(path.join(SRC, f))]));
    if (apiOrigin !== DEFAULT_ORIGIN) {
        const swap = (name) => files.set(name, Buffer.from(files.get(name).toString('utf8').split(DEFAULT_ORIGIN).join(apiOrigin)));
        swap('manifest.json');
        swap('lib/config.js');
        const m = JSON.parse(files.get('manifest.json'));
        m.name += ' (development)';
        files.set('manifest.json', Buffer.from(JSON.stringify(m, null, 2) + '\n'));
    }
    return files;
}

/** The Workbench put into the Companion: its files, its shortcut, its button in the popup, its part of the background. */
function addWorkbench(files) {
    for (const f of listFiles(WORKBENCH)) files.set(`workbench/${f}`, fs.readFileSync(path.join(WORKBENCH, f)));
    files.set('background-staff.js', Buffer.from("import './background.js';\nimport './workbench/background.js';\n"));
    const m = JSON.parse(files.get('manifest.json'));
    m.name = 'OpenVibe Companion (staff)';
    m.commands = { 'open-workbench': { suggested_key: { default: 'Alt+Shift+M' }, description: 'Open or close the Workbench on this tab' } };
    if (m.background.service_worker) m.background.service_worker = 'background-staff.js'; else m.background.scripts = ['background-staff.js'];
    files.set('manifest.json', Buffer.from(JSON.stringify(m, null, 2) + '\n'));
    // The staff build signs in for one thing more: the staff's shared notes on OpenVibe.Codes.
    const config = files.get('lib/config.js').toString('utf8'), scoped = config.replace(/(OAUTH_SCOPES: Object\.freeze\(\[[^\]]*)\]/, "$1, 'workbench']");
    if (scoped === config) throw new Error('lib/config.js has no OAUTH_SCOPES to add to');
    files.set('lib/config.js', Buffer.from(scoped));
    const popup = files.get('popup.html').toString('utf8');
    files.set('popup.html', Buffer.from(popup.replace('</body>', '<script src="workbench/lib/open.js"></script>\n<script src="workbench/popup-button.js"></script>\n</body>')));
}

function build({ api = DEFAULT_ORIGIN, outDir = path.join(ROOT, 'dist'), target = null, staff = false, testAccess = false } = {}) {
    if (staff && !target) throw new Error('a staff build is for one browser');
    if (testAccess && (!staff || path.resolve(outDir).startsWith(ROOT))) throw new Error('test access is for a staff build in a test folder');
    if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(api) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api)) {
        throw new Error('--api must be an https origin, or http://localhost / http://127.0.0.1 for development');
    }
    if (target && api !== DEFAULT_ORIGIN) throw new Error('store builds use the release API origin only');
    const files = sourceFiles(api);
    const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ov-ext-pack-'));
    try {
        for (const [name, data] of files) { fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true }); fs.writeFileSync(path.join(tmp, name), data); }
        const audit = auditDir(tmp);
        if (audit.problems.length) throw new Error(`permission audit failed:\n  - ${audit.problems.join('\n  - ')}`);
        const version = audit.manifest.version;
        if (target) forTarget(files, target);
        if (staff) {
            addWorkbench(files);
            const problems = auditStaff(files);
            if (problems.length) throw new Error(`the staff build failed its audit:\n  - ${problems.join('\n  - ')}`);
            if (testAccess) {   // a test has no person to press the shortcut, which is what lets a real build onto a tab
                const m = JSON.parse(files.get('manifest.json')); m.host_permissions.push('<all_urls>'); m.name += ' TEST'; files.set('manifest.json', Buffer.from(JSON.stringify(m, null, 2) + '\n'));
            }
            const dir = path.join(outDir, `staff-${target}`);
            fs.rmSync(dir, { recursive: true, force: true });
            for (const [name, data] of files) { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), data); }
        } else if ([...files.keys()].some((f) => /workbench|staff/i.test(f)) || /workbench/i.test(files.get('manifest.json'))) throw new Error('the Workbench is for staff: it must not be in this build');
        fs.mkdirSync(outDir, { recursive: true });
        const out = path.join(outDir, `openvibe-companion-${staff ? 'staff-' : ''}${version}${api === DEFAULT_ORIGIN ? '' : '-dev'}${target ? '-' + target : ''}.zip`);
        fs.writeFileSync(out, zip([...files].map(([name, data]) => ({ name, data }))));
        return { out, files: [...files.keys()], origin: api, target };
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
}

if (require.main === module) {
    const i = process.argv.indexOf('--api');
    try {
        const runs = process.argv.includes('--staff') ? [{ target: 'chrome', staff: true }, { target: 'firefox', staff: true }] : process.argv.includes('--stores') ? [{ target: 'chrome' }, { target: 'firefox' }]
            : [{ api: i > -1 ? String(process.argv[i + 1] || '').replace(/\/+$/, '') : DEFAULT_ORIGIN }];
        for (const opts of runs) {
            const r = build(opts);
            console.log(`wrote ${path.relative(process.cwd(), r.out)} (${r.files.length} files, API ${r.origin}${r.target ? ', ' + r.target : ''})`);
        }
    } catch (err) {
        console.error(err.message);
        process.exit(1);
    }
}

module.exports = { build, zip, crc32, forTarget, sourceFiles, addWorkbench };
