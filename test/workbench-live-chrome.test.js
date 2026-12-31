'use strict';
/** The live link in a real Chrome (scripts/check-workbench-live.js): an agent joins the owner's one tab through a stand-in
 *  for OpenVibe.Codes, asks and points; the page is hostile. Says so when no Chrome is installed. */
const r = require('../scripts/check-workbench-live');

r.chrome(process.env.OV_SHOTS).then((out) => {
    if (out.failures && out.failures.length) { console.error(out.failures.join('\n')); process.exit(1); }
    console.log(r.say('Chrome', out)); process.exit(0);
}).catch((e) => { console.error(e); process.exit(1); });
