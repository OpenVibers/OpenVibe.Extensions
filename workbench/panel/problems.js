/* A view next to Pictures in the existing Workbench panel. Its scan is read-only; Show and Mark are explicit actions. */
(function (root) {
    'use strict';
    const labels = { 'cut-off': 'Text cut off', 'too-wide': 'Too wide for the page', 'too-small': 'Touch target too small' };
    let state = null;
    const signature = p => p ? [p.url,p.width,p.height].join('|') : '';
    const key = p => JSON.stringify([p.kind,p.selector]);
    function view(ctx) {
        const { h, note, page, here, busy, ask, say, draw, current, add, putDown } = ctx;
        const sig = signature(page);
        if (!state || state.note !== note || state.sig !== sig) state = { note, sig, rows: null, pending: false, marked: new Map() };
        const st = state, valid = () => state === st && current();
        const markCount = () => Math.max(0, root.OVWbNote.MAX_MARKS - note.marks.length);
        const marked = p => { const id=st.marked.get(key(p)); return note.marks.some(m=>m.id===id || (m.on?.selector===p.selector && m.words===p.words)); };
        const button = (words, attrs) => h('button',{ type:'button',class:'wb-btn',...attrs },words);
        async function scan() {
            if(st.pending||!valid())return;
            st.pending=true;st.rows=null;
            putDown();say('Looking at the page…',true);draw();
            try {
                const r=await ask('problems');
                if(!valid())return;
                st.rows=Array.isArray(r.problems)?r.problems.filter(p=>labels[p.kind]&&typeof p.selector==='string'&&typeof p.words==='string').slice(0,30):[];
                say(st.rows.length?`${st.rows.length} layout problem${st.rows.length===1?'':'s'} found.`:'No layout problems found.');
            } catch(e) { if(valid())say(e.message); }
            finally {st.pending=false;if(valid())draw();}
        }
        async function show(p) {
            if(!valid()||st.pending)return;
            try { putDown(); await ask('problemShow',{kind:p.kind,selector:p.selector}); }
            catch(e) { if(valid())say(e.message); }
        }
        async function mark(list) {
            if(!valid()||st.pending)return;
            st.pending=true;draw();
            try {
                for(const p of list) {
                    if(!valid()||!markCount())break;
                    if(marked(p))continue;
                    const r=await ask('problemMark',{kind:p.kind,selector:p.selector});
                    if(!valid()||!markCount())break;
                    const mark=add(r.mark,p.words);
                    if(mark)st.marked.set(key(p),mark.id);
                }
                if(valid())say(markCount()?'The selected problems are marked.':`A note holds ${root.OVWbNote.MAX_MARKS} marks. Start another one.`);
            }catch(e){if(valid())say(e.message);}
            finally {st.pending=false;if(valid())draw();}
        }
        const off=busy||st.pending||!here, remaining=(st.rows||[]).filter(p=>!marked(p));
        return h('section',{class:'wb-field wb-problems','aria-label':'Layout problems'},
            h('div',{class:'wb-shots'},button('Find problems',{id:'find-problems',disabled:off,onclick:scan}),
                st.rows?.length ? button('Mark all',{id:'mark-problems',disabled:off||!remaining.length||!markCount(),onclick:()=>mark(remaining)}) : null),
            st.pending ? h('p',{class:'wb-hint'},'Looking at the layout…') : null,
            st.rows && !st.rows.length ? h('p',{class:'wb-hint',role:'status'},'No layout problems found.') : null,
            st.rows?.length ? h('ol',{class:'wb-list','aria-label':'Found problems'},st.rows.map((p,i)=>h('li',{class:'wb-problem'},
                h('button',{type:'button',id:'problem-show-'+i,class:'wb-problem-show',disabled:off,onclick:()=>show(p)},h('b',{},labels[p.kind]),h('span',{},p.words)),
                button(marked(p)?'Marked':'Mark it',{id:'problem-mark-'+i,class:'wb-btn wb-problem-mark',disabled:off||marked(p)||!markCount(),onclick:()=>mark([p])})))) : null);
    }
    root.OVWbProblemsPanel={view};
})(globalThis);
