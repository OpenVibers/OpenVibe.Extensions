'use strict';
/** The Workbench in a real Chrome (scripts/check-workbench.js); says so when none is installed. */
const { main } = require('../scripts/check-workbench');

main().then((r) => {
    if (r.skipped) { console.log(`workbench in Chrome: skipped (${r.skipped})`); process.exit(0); }
    if (r.failures.length) { console.error(r.failures.join('\n')); process.exit(1); }
    console.log('workbench in Chrome: marked, photographed, copied; the page saw and heard nothing');
    process.exit(0);
}).catch((e) => { console.error(e); process.exit(1); });
