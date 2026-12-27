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
console.log('workbench motion: speeds, late animation, pause and step, strip geometry, restoration, and scrubbed prompt facts passed');
