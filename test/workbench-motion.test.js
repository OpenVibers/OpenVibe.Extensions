'use strict';
const assert = require('node:assert/strict');
const { create, STEP } = require('../workbench/page/motion');
const prompt = require('../workbench/lib/prompt');
const { create: note } = require('../workbench/lib/note');
function fixture() {
    let address='http://127.0.0.1/fixture', time=0, next=0, callback;
    const animations=[];
    const target = (tagName='DIV') => ({ tagName, nodeType:1, isConnected:true, contains(el) { return this===el; }, getBoundingClientRect() { const x=20+(this.animation?.currentTime||0)*.08; return {left:x,top:20,right:x+80,bottom:70,width:80,height:50}; } });
    const add=(el,over={}) => { const a={effect:{target:el,getComputedTiming:()=>({duration:2000,delay:0,easing:'linear',iterations:Infinity,endTime:Infinity})}, playbackRate:1,currentTime:400,startTime:100,playState:'running',animationName:'slide',pause(){this.playState='paused';},play(){this.playState='running';},...over}; el.animation=a; animations.push(a);return a; };
    const el=target(), a=add(el), media=add(target('VIDEO')), canvas=add(target('CANVAS'));
    const doc={defaultView:{innerWidth:800,innerHeight:600,scrollX:0,scrollY:0},getAnimations:()=>animations};
    const m=create(doc,{href:()=>address,raf:fn=>(callback=fn,++next),caf:()=>{callback=null;},clean:s=>'safe '+s});
    return { m, a, el, media, canvas, add, target, tick:()=>{const f=callback;callback=null;f?.(++time);}, navigate:()=>{address+='?new';}, get armed(){return !!callback;} };
}
{
    const f=fixture(),{m,a,media,canvas}=f;
    for (const v of [.5,.25,.1]) { assert.equal(m.command('speed',v).speed,v); assert.equal(a.playbackRate,v); }
    const late=f.add(f.target(),{playbackRate:2}); f.tick(); assert.equal(late.playbackRate,.2);
    assert.equal(media.playbackRate,1); assert.equal(canvas.playbackRate,1);
    m.command('pause',true); assert.equal(a.playState,'paused'); assert.equal(late.playState,'paused');
    m.command('step',1);assert.equal(a.currentTime,400+STEP);m.command('step',-1);assert.equal(a.currentTime,400);
    assert.equal(media.playState,'running');assert.equal(canvas.playState,'running');
    m.command('pause',false); assert.equal(a.playState,'running');
    f.navigate(); f.tick(); assert.equal(a.playbackRate,1); assert.equal(late.playbackRate,2); assert.equal(m.state().active,false); assert.equal(f.armed,false);
}
{
    const {m,a,el}=fixture(); m.command('speed',.25);m.command('pause',true);
    const p=m.beginStrip(el); assert.equal(p.times.length,8);assert.equal(p.rect.x,20);assert.ok(p.rect.w>=239);assert.ok(p.times.every((t,i)=>!i||t>p.times[i-1]));
    for (let i=0;i<p.times.length;i++) {const frame=m.frame(i);assert.equal(a.currentTime,p.times[i]);assert.deepEqual(frame.rect,p.rect);assert.equal(a.playState,'paused');}
    assert.equal(p.facts[0].duration,2000);assert.equal(p.facts[0].easing,'safe linear');
    m.endStrip(); assert.equal(a.currentTime,400);assert.equal(a.playbackRate,.25);assert.equal(a.playState,'paused');
    m.beginStrip(el);el.isConnected=false;assert.throws(()=>m.frame(1),/marked page changed/);assert.equal(m.state().active,false);assert.equal(a.playbackRate,1);
}
{
    const {m,a,el}=fixture();assert.throws(()=>m.beginStrip({...el,tagName:'CANVAS'}),/visible moving element/);assert.equal(m.state().active,false);
    m.command('speed',.5);assert.throws(()=>m.command('step',1),/Stop the motion/);assert.equal(a.playbackRate,1);assert.equal(a.playState,'running');
    m.command('pause',true);m.reset();assert.equal(a.startTime,100);assert.equal(a.currentTime,400);assert.equal(a.playState,'running');
}
{
    const {m,el}=fixture(),d=note({url:'http://127.0.0.1/fixture'});
    d.add('element',{name:'div.box',motion:m.facts(el)});assert.match(prompt.make(d.note),/Motion:.*safe slide.*duration 2000 ms.*delay 0 ms.*easing.*safe linear/);
}
// negative-delay-strip: a finite animation that starts half-way (delay −1000 ms, duration 2000 ms, end 1000 ms) is
// sampled over the 1000 ms it can still show: eight evenly spaced times, each one the animation's actual time.
{
    const f=fixture(),el=f.target(),b=f.add(el,{currentTime:300});
    b.effect.getComputedTiming=()=>({duration:2000,delay:-1000,easing:'linear',iterations:1,endTime:1000});
    const p=f.m.beginStrip(el);
    assert.deepEqual(p.times,[0,142.9,285.7,428.6,571.4,714.3,857.1,1000]);
    const xs=[];
    for (let i=0;i<p.times.length;i++) {const frame=f.m.frame(i);assert.equal(frame.time,p.times[i]);assert.equal(b.currentTime,p.times[i]);xs.push(el.getBoundingClientRect().left);}
    assert.equal(new Set(xs).size,8);
    for (let i=2;i<xs.length;i++) assert.ok(Math.abs((xs[i]-xs[i-1])-(xs[1]-xs[0]))<.01,'evenly spaced positions '+xs);
    f.m.endStrip();assert.equal(b.currentTime,300);
}
// cancelled-animation-stops-strip: the page cancels the marked animation but keeps its element; the next frame (or the
// crop for the picture) is refused instead of reviving it, and everything else returns to how it was.
{
    const f=fixture(),{m,a,el}=f,other=f.add(f.target());
    m.command('speed',.5);
    m.beginStrip(el);m.frame(0);
    a.playState='idle';a.currentTime=null;
    assert.throws(()=>m.crop(),/animation went away/);
    assert.throws(()=>m.frame(1),/animation went away/);
    assert.equal(a.playState,'idle');assert.equal(a.currentTime,null);
    assert.equal(m.state().active,false);assert.equal(m.stripActive,false);
    assert.equal(other.playbackRate,1);assert.equal(other.playState,'running');assert.equal(other.currentTime,400);
}
// positive-delay-strip: a 100 ms out-and-back slide after an 800 ms delay (x 10 → 110 at 850 ms → 10) is sampled while it
// runs, 800–900 ms, so the frames show it moving; before, seven frames fell in the delay and the last after it returned.
{
    const f=fixture(),el=f.target(),b=f.add(el,{currentTime:0});
    b.effect.getComputedTiming=()=>({duration:100,delay:800,easing:'linear',iterations:1,endTime:900});
    el.getBoundingClientRect=()=>{const p=(b.currentTime-800)/100,x=p>=0&&p<1?10+200*Math.min(p,1-p):10;return {left:x,top:20,right:x+80,bottom:70,width:80,height:50};};
    const p=f.m.beginStrip(el);
    assert.deepEqual(p.times,[800,814.3,828.6,842.9,857.1,871.4,885.7,900]);
    const xs=p.times.map((t,i)=>{f.m.frame(i);return el.getBoundingClientRect().left;});
    assert.ok(Math.max(...xs)>90,'the strip shows the slide '+xs);assert.ok(new Set(xs).size>=4,'the frames differ '+xs);
    f.m.endStrip();assert.equal(b.currentTime,0);
}
// gap-between-animations-strip: two parts of the mark run at 0–100 ms and 800–900 ms; no frame lands in the still gap.
{
    const f=fixture(),el=f.target(),kid=f.target(),c=f.add(kid,{currentTime:0}),d=f.add(kid,{currentTime:0});
    el.contains=x=>x===el||x===kid;
    c.effect.getComputedTiming=()=>({duration:100,delay:0,easing:'linear',iterations:1,endTime:100});
    d.effect.getComputedTiming=()=>({duration:100,delay:800,easing:'linear',iterations:1,endTime:900});
    const p=f.m.beginStrip(el);
    assert.equal(p.times[0],0);assert.equal(p.times[7],900);assert.ok(p.times.every(t=>t<=100||t>=800),'no frame in the gap '+p.times);
    assert.equal(p.times.filter(t=>t<=100).length,4);
    f.m.endStrip();
}
console.log('workbench motion: speeds, late animation, pause and step, strip geometry, negative and positive delay, gaps, cancelled animation, restoration, and scrubbed prompt facts passed');
