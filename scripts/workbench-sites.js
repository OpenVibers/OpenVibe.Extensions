#!/usr/bin/env node
'use strict';
/**
 * workbench/lib/sites.js from openvibe-contracts' service register: which repository draws which site.
 *
 *   node scripts/workbench-sites.js <openvibe-contracts folder>            writes it
 *   node scripts/workbench-sites.js <openvibe-contracts folder> --check    fails when it is out of date
 */
const fs = require('fs');
const path = require('path');

// Sites a service serves beside the ones its manifest names (their /release.json says which).
const ALSO = {
    'openvibe.expert': ['OpenVibe.Actor', 'OpenVibers/OpenVibe.Actor'],
    'openvibe.finance': ['OpenVibe.Finance', 'OpenVibers/OpenVibe.Finance'],
    'openvibe.markets': ['OpenVibe.Markets', 'OpenVibers/OpenVibe.Markets'],
};
const OUT = path.join(__dirname, '..', 'workbench', 'lib', 'sites.js');

function read(contracts) {
    const dir = path.join(contracts, 'manifests', 'services');
    const sites = { ...ALSO };
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
        const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        for (const host of d.domains || []) if (d.repository) sites[host] = [d.name, d.repository];
    }
    return Object.fromEntries(Object.entries(sites).sort(([a], [b]) => (a < b ? -1 : 1)));
}

function render(sites) {
    const head = fs.readFileSync(path.join(__dirname, 'workbench-sites.tpl.js'), 'utf8');
    return head.replace('/* SITES */ {}', `{\n${Object.entries(sites).map(([h, [n, r]]) => `        '${h}': ['${n}', '${r}'],`).join('\n')}\n    }`);
}

if (require.main === module) {
    const dir = process.argv[2];
    if (!dir) { console.error('name the openvibe-contracts folder'); process.exit(1); }
    const want = render(read(dir));
    if (process.argv.includes('--check')) {
        if (fs.readFileSync(OUT, 'utf8') !== want) { console.error('workbench/lib/sites.js is out of date: run node scripts/workbench-sites.js <contracts>'); process.exit(1); }
    } else { fs.writeFileSync(OUT, want); console.log(`wrote ${path.relative(process.cwd(), OUT)}`); }
}
module.exports = { read, render };
