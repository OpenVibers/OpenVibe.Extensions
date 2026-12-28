'use strict';
/** A note opened from the panel's list puts its marks back in a real Firefox (scripts/check-workbench-restore.js): a mark on
 *  what moved, on what is gone, on what comes late, and a page that watches for the overlay. Says so when none is installed. */
const r = require('../scripts/check-workbench-restore');

r.firefox().then((out) => {
    if (out.failures && out.failures.length) { console.error(out.failures.join('\n')); process.exit(1); }
    console.log(r.say('Firefox', out)); process.exit(0);
}).catch((e) => { console.error(e); process.exit(1); });
