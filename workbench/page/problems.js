/*
 * Read-only layout checks. Uses Describe's box warnings, never a field's value, page text, remote URL or network.
 * Findings are generic measurement words and existing mark selectors, not a copy of the page.
 */
(function (root) {
    'use strict';
    if (root.OVWbProblems) return;
    const D = root.OVWbDescribe, BAD = /^(script|style|noscript|template|svg|iframe|frame|embed|object)$/i;
    const hiddenOverflow = v => v === 'hidden' || v === 'clip';
    const clips = v => v !== 'visible';
    const finite = n => Math.round(n * 100) / 100;
    const box = (r, x = 0, y = 0) => ({ x: finite(r.left + x), y: finite(r.top + y), width: finite(r.width), height: finite(r.height) });
    const parent = el => el.assignedSlot || el.parentElement || (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
    const containing = (a,b) => { for (let n=b; n; n=parent(n)) if(n===a)return true; return false; };
    const overlap = (a,b) => ({ left:Math.max(a.left,b.left), right:Math.min(a.right,b.right), top:Math.max(a.top,b.top), bottom:Math.min(a.bottom,b.bottom) });
    const area = r => r.right > r.left+0.5 && r.bottom > r.top+0.5;
    const textNode = n => n.nodeType === Node.TEXT_NODE && /\S/.test(n.data);
    const deliberate = (el,s) => el.localName === 'marquee' || el.getAttribute('role') === 'marquee' ||
        s.textOverflow !== 'clip' || (parseInt(s.webkitLineClamp || s.lineClamp,10)>0) ||
        (s.animationName !== 'none' && (!el.getAnimations || el.getAnimations().some(a => a.effect?.getKeyframes?.().some(k =>
            ['transform','translate','left','right','top','bottom','marginLeft','marginRight'].some(p => p in k)))));
    function proseLink(el,s) {
        if(!el.matches('a[href]:not([role="button"])') || s.display!=='inline')return false;
        for(let n=el,up=parent(n);up;n=up,up=parent(n)) {
            if([...up.childNodes].some(q=>q!==n&&textNode(q)))return true;
            if(!/^inline/.test(getComputedStyle(up).display))break;
        }
        return false;
    }
    function inner(el,r) {
        // Scroll/client sizes are in layout pixels, while text ranges are in painted pixels (transformed boxes too).
        const sx=el.offsetWidth ? r.width/el.offsetWidth : 1, sy=el.offsetHeight ? r.height/el.offsetHeight : 1;
        const left=r.left+el.clientLeft*sx, top=r.top+el.clientTop*sy;
        return {left,top,right:left+el.clientWidth*sx,bottom:top+el.clientHeight*sy};
    }
    function textLoss(el, m, clipX, clipY) {
        const edge=inner(el,m.r), range=document.createRange();
        const work=[...el.childNodes], visited=new Set();
        if(el.shadowRoot) work.push(...el.shadowRoot.childNodes);
        let loss=0;
        while(work.length) {
            const node=work.pop();
            if(visited.has(node))continue; visited.add(node);
            if(textNode(node)) {
                range.selectNodeContents(node);
                for(const q of range.getClientRects()) {
                    if(!area(q))continue;
                    if(clipX)loss=Math.max(loss,edge.left-q.left,q.right-edge.right);
                    if(clipY)loss=Math.max(loss,edge.top-q.top,q.bottom-edge.bottom);
                }
            } else if(node.nodeType===Node.ELEMENT_NODE && !BAD.test(node.localName) && node!==D.ours &&
                !node.matches('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[data-ov-private]')) {
                const s=getComputedStyle(node);
                if(s.display==='none'||s.visibility!=='visible'||Number(s.opacity)===0||deliberate(node,s)||
                    clips(s.overflowX)||clips(s.overflowY))continue; // the inner box owns its own clipping
                if(node.localName==='slot')work.push(...node.assignedNodes({flatten:true}));
                if(node.shadowRoot)work.push(...node.shadowRoot.childNodes);
                work.push(...node.childNodes);
            }
        }
        return loss>1 ? loss : 0;
    }

    // A box can fit the page while its own unbroken text paints outside it. Use only direct text ranges:
    // a wrapping parent's scrollWidth also includes children, but the child that owns the text gets the mark.
    function textOutside(el,m,clip,wide,rtl) {
        if(m.s.overflowX!=='visible'||!m.cw||m.sw<=m.cw+1||el.matches('input,textarea,select'))return 0;
        const range=document.createRange();
        let by=0;
        for(const node of el.childNodes) {
            if(!textNode(node))continue;
            range.selectNodeContents(node);
            for(const q of range.getClientRects()) {
                const shown=overlap(q,clip); // a parent's own scroller or clipped area is not page overflow
                if(area(shown))by=Math.max(by,rtl ? -shown.left-scrollX : shown.right+scrollX-wide);
            }
        }
        return by;
    }

    const hits = (el,x,y,labels=[]) => {
        const at=D.at(x,y,D.ours);
        return containing(el,at)||labels.some(l=>containing(l,at));
    };
    function hitAny(el,r,labels=[]) {
        if(!area(r))return false;
        for(const a of [0.15,0.5,0.85])for(const b of [0.15,0.5,0.85])
            if(hits(el,r.left+(r.right-r.left)*a,r.top+(r.bottom-r.top)*b,labels))return true;
        return false;
    }
    function fullHit(el,r,view,labels) {
        if(r.left<view.left||r.right>view.right||r.top<view.top||r.bottom>view.bottom)return false;
        for(const a of [0.02,0.5,0.98])for(const b of [0.02,0.5,0.98])
            if(!hits(el,r.left+(r.right-r.left)*a,r.top+(r.bottom-r.top)*b,labels)) return false;
        return true;
    }
    function finger(el,m,visible,view) {
        if(el.matches(':disabled,[aria-disabled="true"],[inert]')||m.s.pointerEvents==='none')return false;
        // A text link surrounded by prose is not a standalone touch control.
        if(proseLink(el,m.s))return false;
        const labels=Array.from(el.labels||[]).filter(l=>getComputedStyle(l).visibility==='visible'&&l.getBoundingClientRect().width>0);
        if(!hitAny(el,overlap(visible,view),labels))return false; // offscreen, hidden by another element, or covered
        const r=m.r, centers=[r,...labels.map(l=>l.getBoundingClientRect())];
        // Probe the actual 44px hit area, not the CSS decoration's advertised size. Labels and pseudo-elements
        // participate in ordinary hit-testing. Nothing is clicked or dispatched.
        for(const q of centers) {
            const x=(q.left+q.right)/2,y=(q.top+q.bottom)/2,w=Math.max(44,Math.min(q.width,48)),h=Math.max(44,Math.min(q.height,48));
            if(fullHit(el,{left:x-w/2,right:x+w/2,top:y-h/2,bottom:y+h/2},view,labels))return false;
        }
        return true;
    }
    function find() {
        const wide=document.documentElement.clientWidth, high=document.documentElement.clientHeight;
        const view={left:0,right:wide,top:0,bottom:high}, all={left:-Infinity,right:Infinity,top:-Infinity,bottom:Infinity};
        const overPage=document.documentElement.scrollWidth>wide+1, rtl=getComputedStyle(document.documentElement).direction==='rtl', touch=innerWidth<700||matchMedia('(pointer: coarse)').matches;
        const work=[{el:document.documentElement,clip:all,fixed:false,moving:false}], visited=new Set(), found=[], outside=[];
        let order=0;
        const add=(el,m,kind,words,score)=>found.push({el,kind,words,score,order:order++,rect:box(m.r,scrollX,scrollY)});
        while(work.length) {
            const {el,clip,fixed,moving}=work.pop();
            if(visited.has(el)||el===D.ours||BAD.test(el.localName)||el.matches('[data-ov-private],[inert],[hidden], [contenteditable]:not([contenteditable="false"])'))continue;
            visited.add(el);
            const s=getComputedStyle(el),r=el.getBoundingClientRect();
            if(s.display==='none'||s.visibility!=='visible'||Number(s.opacity)===0||s.contentVisibility==='hidden')continue;
            const m=D.measureWarnings(el,s,r,wide,scrollX), visible=overlap(r,clip), isFixed=fixed||s.position==='fixed', isMoving=moving||deliberate(el,s);
            const visibleHere=area(visible), screen=overlap(visible,view);
            if(visibleHere&&el!==document.documentElement&&el!==document.body) {
                const cx=m.xClip&&hiddenOverflow(s.overflowX),cy=m.yClip&&hiddenOverflow(s.overflowY);
                if((cx||cy)&&!isMoving&&!el.matches('input,textarea,select')&&(!area(screen)||hitAny(el,screen))) {
                    const lost=textLoss(el,m,cx,cy);
                    if(lost)add(el,m,'cut-off',`Text is cut off by about ${Math.round(lost)} px inside its own box.`,lost+30);
                }
                if(overPage&&!isFixed&&!isMoving) {
                    const boxBy=m.outside>1 ? Math.max(rtl ? -visible.left-scrollX : visible.right+scrollX-wide,0) : 0;
                    const by=Math.max(boxBy,textOutside(el,m,clip,wide,rtl));
                    if(by>1&&(!area(screen)||hitAny(el,screen)))outside.push({el,m,by,order:order++});
                }
                if(touch&&m.target&&area(screen)&&finger(el,m,visible,view))add(el,m,'too-small',
                    `This touch target is ${Math.round(r.width)} × ${Math.round(r.height)} px; allow at least 44 × 44 px.`,44-Math.min(r.width,r.height));
            }
            let next=clip;
            if(el!==document.documentElement&&el!==document.body&&(clips(s.overflowX)||clips(s.overflowY))&&r.width&&r.height) {
                const inBox=inner(el,r);
                next=overlap(clip,{left:clips(s.overflowX)?inBox.left:all.left,right:clips(s.overflowX)?inBox.right:all.right,
                    top:clips(s.overflowY)?inBox.top:all.top,bottom:clips(s.overflowY)?inBox.bottom:all.bottom});
            }
            const kids=el.localName==='slot' ? el.assignedElements({flatten:true}) : el.shadowRoot ? [...el.shadowRoot.children] : [...el.children];
            for(let i=kids.length-1;i>=0;i--)work.push({el:kids[i],clip:next,fixed:isFixed,moving:isMoving});
        }
        // An outer box and its children can reach the same edge. Report the first box that owns that edge;
        // if a descendant sticks further out, it is the cause instead. Independent offenders remain separate.
        const chosen=[];
        for(const o of outside.sort((a,b)=>b.by-a.by||a.order-b.order)) {
            if(chosen.some(c=>containing(c.el,o.el)||containing(o.el,c.el)))continue;
            chosen.push(o);
            add(o.el,o.m,'too-wide',`This element makes the page ${Math.round(o.by)} px wider than the screen.`,o.by+80);
        }
        return found.sort((a,b)=>b.score-a.score||a.order-b.order).slice(0,30)
            .map(({el,kind,words,rect})=>({el,kind,selector:D.selectorOf(el),words,rect}))
            .filter(p=>D.find(p.selector)===p.el).map(({kind,selector,words,rect})=>({kind,selector,words,rect}));
    }
    root.OVWbProblems={find};
})(globalThis);
