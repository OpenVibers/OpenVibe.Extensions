'use strict';
// Inert layout fixture; no accounts, data, network calls or permissions.
const ADDRESS = 'https://example.invalid/' + 'a'.repeat(79);
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Layout examples</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:16px;font:16px/1.35 system-ui;color:#182334;background:#f4f5f8}
h1{font-size:22px;margin:0 0 12px}.examples{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;max-width:340px}.row{display:flex;align-items:center;gap:16px;height:58px}
.clip{width:98px;overflow:hidden;white-space:nowrap;background:#dce5f9;padding:4px}.clip-short{max-height:21px;overflow:hidden;line-height:18px;background:#dce5f9}
#ellipsis{text-overflow:ellipsis}#clamp{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;white-space:normal;width:98px;overflow:hidden}
.marquee{width:98px;height:30px;overflow:hidden;white-space:nowrap}.marquee span{display:inline-block;animation:shift 10s linear infinite}@keyframes shift{to{transform:translateX(-100px)}}
#decor{width:98px;overflow:hidden;position:relative;height:26px}#decor::after{content:"";position:absolute;width:120px;height:10px;left:90px;top:0;background:orange}
#tiny,#big-hit,#covered,#hidden-button{position:relative;min-width:0;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:1px solid #365;background:#cfe6ec}
#big-hit::after{content:"";position:absolute;inset:-13px}
#cover-box{position:relative;display:inline-grid;place-items:center;width:50px;height:50px}#cover-box i{position:absolute;inset:0;background:#a8b2bf}
#hidden-button{visibility:hidden}#pad-label{display:inline-flex;align-items:center;justify-content:center;min-width:52px;min-height:48px;background:#dbe4f0}#pad-label input{width:16px;height:16px}
#sentence{margin:0}#scroller{width:240px;overflow-x:auto;height:42px}#table-wide{width:540px;height:30px;background:#dce5f9}
#address-wrap{min-width:0}.address{width:100%;margin:0;font:10px/16px monospace;letter-spacing:.02px;white-space:nowrap;overflow:visible}
#left-decor{position:absolute;left:-40px;width:20px;height:12px;background:orange}#wide-parent{width:100%;display:block}#too-wide{width:calc(100vw + 120px);height:32px;background:#f5cfce}#wide-child{width:100%;height:100%}
#shadow-surface{display:block;width:170px}
#many{display:flex;flex-wrap:wrap;gap:1px;width:min(100%,320px);min-height:0}#many span{display:inline-block;width:7px;height:4px;background:#e1e5ec}
</style></head><body><h1>Layout examples</h1><section class="examples">
<div class="row"><div id="cut" class="clip">Text clearly too long for the box</div><div id="ellipsis" class="clip">Intentional ellipsis on the end</div></div>
<div class="row"><div id="vertical" class="clip-short">One line here<br>second line below</div><div id="clamp">One line deliberately clamped and another line</div></div>
<div class="row"><div class="marquee" id="marquee" role="marquee"><span>Moving ticker content</span></div><div id="decor">Okay</div></div>
<div class="row"><button id="tiny">+</button><button id="big-hit">+</button><label id="pad-label"><input id="small-field" type="checkbox"></label><span id="cover-box"><button id="covered">+</button><i></i></span><button id="hidden-button">+</button></div>
<p id="sentence">A link <a id="inline-link" href="#sentence">in a sentence</a> and <span><a id="nested-link" href="#sentence">another</a></span> are not buttons.</p>
<div id="scroller"><div id="table-wide">A wide table inside its own scroller</div><p id="scrolled-address" class="address">${ADDRESS}</p></div>
<div id="address-wrap"><p id="overflow-address" class="address">${ADDRESS}</p></div>
<i id="left-decor"></i><div id="wide-parent"><div id="too-wide"><div id="wide-child">Too wide for the page</div></div></div>
<div id="shadow-surface"></div><div id="many"></div></section>
<script>
const shadow=document.querySelector('#shadow-surface').attachShadow({mode:'open'});const s=document.createElement('style');s.textContent='#shadow-cut{width:80px;white-space:nowrap;overflow:hidden;font:16px system-ui;background:#dce5f9}';const p=document.createElement('div');p.id='shadow-cut';p.textContent='Another cut off text, in open shadow';shadow.append(s,p);
const frag=document.createDocumentFragment();for(let i=0;i<5000;i++)frag.append(document.createElement('span'));document.querySelector('#many').append(frag);
</script></body></html>`;
module.exports = { PAGE };
