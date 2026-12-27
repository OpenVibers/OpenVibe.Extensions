'use strict';
/** The Workbench in a real Firefox (scripts/check-workbench-firefox.js); says so when none is installed. */
const { main } = require('../scripts/check-workbench-firefox');

main().then((r) => {
    if (r.skipped) { console.log(`workbench in Firefox: skipped (${r.skipped})`); process.exit(0); }
    if (r.failures.length) { console.error(r.failures.join('\n')); process.exit(1); }
    console.log('workbench in Firefox: marked, photographed, copied; the shortcut alone is enough');
    process.exit(0);
}).catch((e) => { console.error(e); process.exit(1); });
