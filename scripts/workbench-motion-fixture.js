'use strict';
// One inert, loopback-only UI fixture shared by the actual Chromium and Firefox checks.
const assert = require('node:assert/strict');
const pause = ms => new Promise(r => setTimeout(r, ms));
const CSS = `body{margin:0;background:#102030;color:white;font:16px system-ui}
main{padding:20px}h1{margin:0 0 20px}.track{position:relative;width:400px;height:90px;background:#223344;margin:8px 0}
.box{position:absolute;top:12px;left:16px;width:80px;height:50px;background:#32db85;border-radius:4px}
#motion-css{animation:wb-slide 2000ms linear infinite}
@keyframes wb-slide{from{transform:translateX(0)}to{transform:translateX(160px)}}
#motion-transition{transition:transform 2000ms linear}#motion-transition.go{transform:translateX(160px)}
#motion-private{position:absolute;top:5px;left:5px;width:20px;height:20px;background:#ff00ff}
canvas{width:80px;height:40px}`;
const PAGE = `<!doctype html><html><head><title>Motion fixture</title><link rel="stylesheet" href="/motion.css"></head>
<body><main><h1>Motion fixture</h1><div class="track"><div id="motion-css" class="box"><span id="motion-private" data-ov-private></span></div></div>
<div class="track"><div id="motion-js" class="box"></div></div><div class="track"><div id="motion-transition" class="box"></div></div>
<canvas id="motion-canvas" width="80" height="40"></canvas></main>
<script>
document.querySelector('#motion-js').animate([{transform:'translateX(0)'},{transform:'translateX(160px)'}],{duration:2000,iterations:Infinity});
window.startMotionTransition=()=>{const t=document.querySelector('#motion-transition');t.getBoundingClientRect();t.classList.add('go');return true;};
let drawn=0;const g=document.querySelector('canvas').getContext('2d');function frame(){drawn++;g.fillStyle=drawn%2?'#aaa':'#666';g.fillRect(0,0,80,40);requestAnimationFrame(frame)}requestAnimationFrame(frame);
window.motionStatus=()=>({drawn, animations:document.getAnimations().filter(a=>a.effect.target?.id?.startsWith('motion-')).map(a=>({id:a.effect.target.id,rate:a.playbackRate,time:a.currentTime,state:a.playState,x:a.effect.target.getBoundingClientRect().left})).sort((a,b)=>a.id.localeCompare(b.id))});
</script></body></html>`;
async function until(what, fn, ms = 8000) {
    const end = Date.now() + ms;
    for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('waited in vain: ' + what); await pause(50); }
}
const near = (a,b,t = 1) => Math.abs(a-b) <= t;
async function exercise({ page, panel, press, closePanel, writePicture }) {
    const status = () => page('window.motionStatus()');
    const btn = text => panel(`(() => {const b=[...document.querySelectorAll('.wb-fold button,.wb-tool, #copy')].find(x=>x.textContent.trim()===${JSON.stringify(text)});if(!b||b.disabled)return false;b.click();return true})()`);
    await until('the motion panel', () => panel('document.querySelectorAll(".wb-tool:not(:disabled)").length===6'));
    await panel(`(() => {const box=[...document.querySelectorAll('details.wb-fold')].find(d=>d.querySelector('summary').textContent==='Motion');if(!box)return false;box.open=true;return true})()`);
    for (const [label, rate] of [['½×',.5],['¼×',.25],['⅒×',.1]]) {
        await until(label + ' ready', () => btn(label));
        await until('both kinds at ' + rate, async () => { const a=(await status()).animations; return a.length===2 && a.every(x=>near(x.rate,rate,.001)); });
    }
    // The transition was not there when slow was selected.
    await page('window.startMotionTransition()');
    await until('the late transition also slowed', async () => (await status()).animations.some(a=>a.id==='motion-transition' && near(a.rate,.1,.001)));
    await until('Stop ready', () => btn('Stop'));
    await until('all three stopped', async () => {const a=(await status()).animations;return a.length===3 && a.every(x=>x.state==='paused')});
    // Give every fixture the same time to make the measured step independent of browser start timing.
    await page(`(() => {document.getAnimations().filter(a=>a.effect.target?.id?.startsWith('motion-')).forEach(a=>{a.currentTime=400});return true})()`);
    const before = await status();
    await pause(200);
    const held = await status();
    assert.ok(held.animations.every((a,i)=>near(a.time,before.animations[i].time,.2)), 'stopped times do not run');
    assert.ok(held.drawn > before.drawn,'script-drawn canvas continues');
    await until('Forward ready', () => btn('Forward one step'));
    const advanced = await until('one step forward', async () => {const s=await status();return s.animations.every(a=>near(a.time,416.7,.2)) && s});
    assert.ok(advanced.animations.every((a,i)=>near(a.x-before.animations[i].x,160*16.7/2000)), 'one step moves each box by its own time (within 1px)');
    await until('Back ready', () => btn('Back one step'));
    await until('one step back', async () => {const s=await status();return s.animations.every((a,i)=>near(a.time,400,.2)&&near(a.x,before.animations[i].x))});
    assert.ok(await panel(`[...document.querySelectorAll('.wb-fold')].some(d=>d.textContent.includes('script-drawn motion keep running'))`),'canvas limitation is shown');
    await until('Pick ready', () => btn('Pick'));
    await pause(200);
    const xy = await page(`(() => {const r=document.querySelector('#motion-css').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
    await press(xy);
    await until('the marked box', () => panel('document.querySelectorAll(".wb-mark").length===1'));
    await until('Strip ready', () => btn('Strip of mark 1'));
    await until('the one strip picture', () => panel('document.querySelectorAll(".wb-pics li").length===1 && document.querySelector(".wb-pics img").complete && document.querySelector(".wb-pics img").naturalWidth>0'),25000);
    const picture = await panel(`(() => {const im=document.querySelector('.wb-pics img'), c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const g=c.getContext('2d');g.drawImage(im,0,0);
        const w=c.width/8,h=c.height-24, centers=[], privatePixels=[];for(let i=0;i<8;i++){const p=g.getImageData(i*w,0,w,h).data;let n=0,sum=0,priv=0;for(let k=0;k<p.length;k+=4){const r=p[k],gr=p[k+1],b=p[k+2];if(gr>130&&gr>r+55&&gr>b+35){n++;sum+=(k/4)%w;}if(r>220&&b>220&&gr<80)priv++;}centers.push(n?sum/n:null);privatePixels.push(priv)}
        return {centers, privatePixels, size:[c.width,c.height], data:c.toDataURL('image/webp',.90)} })()`);
    assert.ok(picture.centers.every(Number.isFinite) && picture.centers.every((x,i)=>!i||x>picture.centers[i-1]+2), 'strip frames differ, in movement order: '+JSON.stringify(picture.centers));
    assert.deepEqual(picture.privatePixels,Array(8).fill(0),'the synthetic private swatch stays covered in every frame');
    assert.ok((await status()).animations.every(a=>near(a.time,400,.2)&&a.state==='paused'),'the strip restores each pre-strip time and stopped state');
    if (writePicture) writePicture(picture.data);
    // The note contains one scrubbed facts line; no page code is executed or uploaded.
    const prompt = await panel(`(async()=>{let got='';navigator.clipboard.writeText=async t=>{got=t};document.querySelector('#copy').click();for(let i=0;i<40&&!got;i++)await new Promise(r=>setTimeout(r,50));return got})()`);
    assert.match(prompt,/Motion:.*wb-slide.*duration 2000 ms.*delay 0 ms.*easing/);
    await until('Go on ready', () => btn('Go on'));
    await until('go on at the chosen speed',async()=>{const a=(await status()).animations;return a.every(x=>x.state==='running'&&near(x.rate,.1,.001))});
    await until('Restore ready', () => btn('Restore'));
    await until('original speeds',async()=>{const a=(await status()).animations;return a.filter(x=>x.id!=='motion-transition').length===2 && a.every(x=>near(x.rate,1,.001))});
    await until('Stop ready', () => btn('Stop'));
    await until('stopped before closing',async()=> (await status()).animations.some(x=>x.state==='paused'));
    await closePanel();
    await until('motion restored on close',async()=>{const a=(await status()).animations.filter(x=>x.id!=='motion-transition');return a.length===2 && a.every(x=>x.state==='running'&&near(x.rate,1,.001))},6000);
    return { frames: 8, size: picture.size, centers: picture.centers };
}
module.exports = { PAGE, CSS, exercise };
