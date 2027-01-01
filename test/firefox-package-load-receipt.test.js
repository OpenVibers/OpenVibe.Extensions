'use strict';
// A recorded browser result is evidence for the exact packed artifact, not a substitute for a browser test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { build } = require('../scripts/pack');
const status = require('../STATUS.json');
const manifest = require('../browser/manifest.json');

const receipt = status.surfaces.browser.loadedInFirefox;
assert.match(receipt, /^yes: Firefox \d+(?:\.\d+)+ loaded and removed the packed /, 'a real Firefox temporary-load receipt is recorded');
assert.ok(receipt.includes(`openvibe-companion-${manifest.version}-firefox.zip`), 'the receipt names this store package');
assert.ok(receipt.includes(manifest.browser_specific_settings.gecko.id), 'the receipt identifies the loaded add-on');
assert.match(receipt, /no live sites or accounts/, 'the load is explicitly scoped');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-firefox-receipt-'));
try {
    const packed = build({ target: 'firefox', outDir: tmp });
    const hash = createHash('sha256').update(fs.readFileSync(packed.out)).digest('hex');
    assert.ok(receipt.includes(`SHA-256 ${hash}`), 'the recorded load belongs to these exact packed bytes');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
assert.ok(status.pending.some(s => s.includes('Firefox: functional browser testing remains')), 'package load alone does not establish extension functions');
assert.match(receipt, /store review remain unverified/, 'the receipt does not claim store review');
console.log('firefox-package-load-receipt: package identity and receipt agree; browser runtime not run by this test');
