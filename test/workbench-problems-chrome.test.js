'use strict';
const { problemsOnly } = require('../scripts/check-workbench');
problemsOnly().then(r=>{
    if(r.skipped){console.log(`workbench problems Chrome: skipped (${r.skipped})`);return;}
    if(r.failures.length)throw Error(r.failures.join('\n'));
    console.log('workbench problems Chrome: real local layout and panel decisions passed');
}).catch(e=>{console.error(e);process.exit(1)});
