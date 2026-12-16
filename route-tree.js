'use strict';

/*
 * Binary breeding tree (preview). The target sits at the top; every Pal that
 * has to be bred splits into exactly two parent nodes below it, joined by a
 * vertical stem, one horizontal crossbar and two separate vertical drops.
 *
 * Layout is the classic "disjoint subtree widths" tree: a subtree owns a
 * horizontal slot no neighbour can enter, so connectors never meet. A Pal
 * that has already been expanded elsewhere is drawn again as a labelled
 * reference leaf (no children, no connector) that jumps to its first copy.
 * This keeps the tree from growing exponentially and keeps both parents of
 * every recipe visible. The layout is separate from route-graph.js on purpose.
 */
(function() {
 const nodeW=68,nodeH=74,gapX=20,stem=30,drop=26,pad=16,top=18,bottom=36;
 const rowPitch=nodeH+stem+drop;
 const NS='http://www.w3.org/2000/svg';
 const graphApi=()=>typeof module!=='undefined'&&module.exports?require('./route-graph.js'):globalThis.RouteGraph;

 // Full expansion model: first occurrence of each bred Pal (breadth first,
 // left to right) keeps its two parents; later occurrences become references.
 function build(steps,targetId){
  const recipe=new Map();
  for(const s of [...steps].sort((a,b)=>a.generation-b.generation)) if(!recipe.has(s.childId))recipe.set(s.childId,s);
  const root={key:'R',id:targetId,depth:0,gender:null,parent:null,kids:[],role:'target'};
  const all=[root],first=new Map(),queue=[root],byKey=new Map([['R',root]]);
  for(let i=0;i<queue.length;i++){
   const n=queue[i],s=recipe.get(n.id);
   if(!s){if(n.depth)n.role='owned';continue}
   if(first.has(n.id)){n.role='ref';n.ref=first.get(n.id);continue}
   first.set(n.id,n);n.step=s;if(n.depth)n.role='made';
   n.kids=[[s.parentAId,s.genderA,'0'],[s.parentBId,s.genderB,'1']].map(([id,gender,k])=>({
    key:n.key+k,id,depth:n.depth+1,gender:gender||null,parent:n,kids:[],role:'owned'}));
   for(const k of n.kids){all.push(k);queue.push(k);byKey.set(k.key,k)}
  }
  const count=n=>n.kids.reduce((sum,k)=>sum+1+count(k),0);
  for(const n of all)n.hidden=count(n);
  return {root,all,byKey,maxDepth:Math.max(...all.map(n=>n.depth))};
 }
 function openByDepth(model,levels){
  return new Set(model.all.filter(n=>n.kids.length&&n.depth<levels).map(n=>n.key));
 }

 // opts.open: Set of node keys whose two parents are shown (default: all).
 function layout(steps,targetId,opts={}){
  const model=opts.model||build(steps,targetId);
  const open=opts.open||openByDepth(model,Infinity);
  const shown=n=>n.kids.length&&open.has(n.key)?n.kids:[];
  const measure=n=>{
   const kids=shown(n);
   n.w=kids.length?kids.reduce((sum,k)=>sum+measure(k),gapX*(kids.length-1)):nodeW;
   return n.w;
  };
  const placed=[];
  const place=(n,left)=>{
   const kids=shown(n);let at=left;
   for(const k of kids){place(k,at);at+=k.w+gapX}
   n.cx=kids.length?(kids[0].cx+kids.at(-1).cx)/2:left+nodeW/2;
   n.y=top+n.depth*rowPitch;placed.push(n);
  };
  measure(model.root);place(model.root,0);
  // Keep the target on the vertical centre line of the picture: pad the
  // lighter side so the root is centred however lopsided the tree is.
  const rootCx=model.root.cx;
  const half=Math.max(rootCx-Math.min(...placed.map(n=>n.cx-nodeW/2)),
   Math.max(...placed.map(n=>n.cx+nodeW/2))-rootCx)+pad;
  const shift=half-rootCx,width=Math.ceil(half*2);
  const depth=Math.max(...placed.map(n=>n.depth));
  const nodes=placed.sort((a,b)=>a.depth-b.depth||a.cx-b.cx).map(n=>{
   const cx=n.cx+shift;
   return {key:n.key,id:n.id,role:n.role,depth:n.depth,gender:n.gender,cx,x:cx-nodeW/2,y:n.y,
    kind:n.step?.kind,generation:n.step?.generation,refKey:n.ref?.key,
    hasKids:n.kids.length>0,open:shown(n).length>0,hidden:shown(n).length?0:n.hidden};
  });
  const at=new Map(nodes.map(n=>[n.key,n]));
  const recipes=[];
  for(const n of placed){
   const kids=shown(n);
   if(!kids.length)continue;
   const p=at.get(n.key),y1=p.y+nodeH,bar=y1+stem,y2=bar+drop;
   const xs=kids.map(k=>at.get(k.key).cx);
   recipes.push({key:n.key,childId:n.id,kind:n.step.kind,
    stem:{x:p.cx,y1,y2:bar+1},
    bar:{x1:Math.min(...xs),x2:Math.max(...xs),y:bar},
    drops:kids.map((k,i)=>({x:xs[i],y1:bar-1,y2,gender:k.gender,parentId:k.id,childKey:k.key})),
    label:n.step.kind==='special'?{x:p.cx,y:y1+stem/2}:null});
  }
  return {nodes,recipes,width,height:top+depth*rowPitch+nodeH+bottom,depth,rootX:half,
   maxDepth:model.maxDepth,model,nodeWidth:nodeW,nodeHeight:nodeH};
 }

 function el(tag,atts={},text){
  const item=document.createElementNS(NS,tag);
  for(const [k,v] of Object.entries(atts))item.setAttribute(k,v);
  if(text!==undefined)item.textContent=text;
  return item;
 }
 function portrait(full){
  const url=graphApi().portraitUrl(full);
  const group=el('g',{'aria-hidden':'true'});
  const fallback=el('g',{class:'btree-avatar-fallback'});
  const initials=full.split(/\s+/).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase();
  fallback.append(el('circle',{cx:nodeW/2,cy:25,r:19}),el('text',{x:nodeW/2,y:29},initials||'?'));
  group.append(el('circle',{cx:nodeW/2,cy:25,r:21.5,class:'btree-avatar-frame'}),fallback);
  if(!url)return group;
  const image=el('image',{x:nodeW/2-20,y:5,width:40,height:40,preserveAspectRatio:'xMidYMid meet',class:'btree-portrait'});
  image.addEventListener('load',()=>fallback.setAttribute('visibility','hidden'),{once:true});
  image.addEventListener('error',()=>image.remove(),{once:true});
  image.setAttribute('href',url);
  group.append(image);
  return group;
 }
 const sexWord=g=>g?g.toLowerCase()+' parent':'';
 const tagFor=n=>n.role==='target'?'TARGET':n.role==='owned'?'START':n.role==='ref'?'REPEAT':'GEN '+n.generation;

 // options: onSelect(text), openDepth (levels of parents shown at first;
 // default 2 = target, its parents and grandparents on every screen).
 function render(steps,targetId,name,options={}){
  const {onSelect=()=>{},openDepth=2}=options;
  const model=build(steps,targetId);
  const open=openByDepth(model,openDepth);
  const root=el('svg',{class:'btree',role:'group'});
  root.setAttribute('aria-label','Breeding tree for '+name(targetId)+
   '. The target is at the top and each bred Pal splits into its two parents below. Use Generation steps for a plain list.');
  const idle='Tap a portrait to see its full name.';
  let selectedKey=null,flashTimer=0;
  const scroller=()=>root.closest('.tree-canvas');
  const find=key=>root.querySelector('[data-key="'+key+'"]');

  function detail(n){
   const full=name(n.id),sex=n.gender?', required '+sexWord(n.gender):'';
   if(n.role==='target')return full+' - Target'+(n.hasKids?'':' (already owned, no breeding needed)');
   if(n.role==='owned')return full+' - Starting Pal'+sex;
   if(n.role==='ref')return full+' - Repeat'+sex+'. Same Pal as the first copy at generation '+model.byKey.get(n.refKey).step.generation+'; jumping there.';
   return full+' - Generation '+n.generation+(n.kind==='special'?', special recipe':'')+sex;
  }
  function centre(item){
   const sc=scroller();if(!sc||!item)return;
   const a=item.getBoundingClientRect(),b=sc.getBoundingClientRect();
   sc.scrollTo({left:sc.scrollLeft+a.left-b.left-(b.width-a.width)/2,top:sc.scrollTop+a.top-b.top-(b.height-a.height)/2});
  }
  function flash(item){
   clearTimeout(flashTimer);
   for(const old of root.querySelectorAll('.is-flash'))old.classList.remove('is-flash');
   item.classList.add('is-flash');
   flashTimer=setTimeout(()=>item.classList.remove('is-flash'),1800);
  }
  function reveal(key){
   let changed=false;
   for(let n=model.byKey.get(key).parent;n;n=n.parent)if(!open.has(n.key)){open.add(n.key);changed=true}
   return changed;
  }
  function choose(n,item){
   const again=selectedKey===n.key&&n.role!=='ref';
   selectedKey=again?null:n.key;
   for(const other of root.querySelectorAll('.btree-node'))other.setAttribute('aria-pressed',String(other.dataset.key===selectedKey));
   onSelect(again?idle:detail(n));
   // Tapping a Pal whose parents are folded away opens them in place.
   if(n.role!=='ref'&&n.hasKids&&!n.open){open.add(n.key);draw(n.key,n.key);return}
   if(n.role==='ref'){
    const redraw=reveal(n.refKey);
    if(redraw)draw();
    const target=find(n.refKey);centre(target);flash(target);target.focus({preventScroll:true});
   }
  }
  // Redraw in place. anchorKey keeps that node where the reader's finger is.
  function draw(anchorKey,focusKey){
   const sc=scroller(),before=anchorKey&&find(anchorKey)?.getBoundingClientRect();
   const g=layout(steps,targetId,{model,open});
   root.replaceChildren();
   root.setAttribute('width',g.width);root.setAttribute('height',g.height);
   root.setAttribute('viewBox','0 0 '+g.width+' '+g.height);
   // Alternating generation bands make each tier read as one row.
   const bands=el('g',{'aria-hidden':'true'}),lines=el('g'),cards=el('g');
   for(let d=0;d<=g.depth;d++)bands.append(el('rect',{class:'btree-band'+(d%2?' alt':''),x:0,y:Math.max(0,top+d*rowPitch-10),width:g.width,height:rowPitch}));
   // Neighbouring families in a tier take different inks (lane-0..3) so
   // adjacent forks never read as one line. Special recipes stay gold.
   const laneAt=new Map();
   for(const r of g.recipes){
    const depth=at(r.key).depth,used=laneAt.get(depth)||0;
    laneAt.set(depth,used+1);r.lane=(used+depth)%4;
   }
   function at(key){return g.nodes.find(n=>n.key===key)}
   for(const r of g.recipes){
    const group=el('g',{class:'btree-recipe '+r.kind+' lane-'+r.lane,'data-recipe':r.key});
    const line=(cls,d)=>group.append(el('path',{d,class:'btree-line '+cls}));
    // One stem from the child, one rounded fork down to its two parents.
    const [xl,xr]=[r.bar.x1,r.bar.x2],y2=r.drops[0].y2,bend=Math.min(8,(xr-xl)/2);
    line('btree-stem','M'+r.stem.x+' '+r.stem.y1+' V'+r.bar.y);
    line('btree-fork','M'+xl+' '+y2+' V'+(r.bar.y+bend)+' Q'+xl+' '+r.bar.y+' '+(xl+bend)+' '+r.bar.y+
     ' H'+(xr-bend)+' Q'+xr+' '+r.bar.y+' '+xr+' '+(r.bar.y+bend)+' V'+y2);
    group.append(el('circle',{class:'btree-join',cx:r.stem.x,cy:r.bar.y,r:4.5,'aria-hidden':'true'}));
    for(const d of r.drops){
     if(!d.gender)continue;
     const m=d.gender[0].toUpperCase(),badge=el('g',{class:'btree-sex '+m.toLowerCase(),'data-sex':d.gender,transform:'translate('+d.x+' '+(d.y2-10)+')'});
     badge.append(el('title',{},'Required '+sexWord(d.gender)),el('circle',{r:8.5}),el('text',{y:4},(m==='M'?'♂':'♀')+'︎'));
     group.append(badge);
    }
    if(r.label){
     const tag=el('g',{class:'btree-special-label',transform:'translate('+r.label.x+' '+r.label.y+')'});
     tag.append(el('rect',{x:-26,y:-7.5,width:52,height:15,rx:3}),el('text',{y:3},'SPECIAL'));
     group.append(tag);
    }
    lines.append(group);
   }
   for(const n of g.nodes){
    const full=name(n.id),text=detail(n);
    const item=el('g',{class:'btree-node '+n.role+(n.kind==='special'?' special':''),transform:'translate('+n.x+' '+n.y+')',
     'data-key':n.key,'data-pal':n.id,'data-depth':n.depth,role:'button',tabindex:0,
     'aria-label':text.replace(/; jumping there\.$/,'; activate to jump to the first copy.')+
      (n.hasKids&&!n.open?'. Activate to show its two parents.':''),
     'aria-pressed':String(n.key===selectedKey)});
    if(n.refKey)item.dataset.ref=n.refKey;
    item.append(el('title',{},full),el('rect',{class:'btree-frame',width:nodeW,height:nodeH,rx:7}),portrait(full),
     el('text',{class:'btree-name',x:nodeW/2,y:59,'aria-hidden':'true'},graphApi().shortTag(full)),
     el('text',{class:'btree-tag',x:nodeW/2,y:70,'aria-hidden':'true'},tagFor(n)));
    item.addEventListener('click',()=>choose(n,item));
    item.addEventListener('keydown',e=>{
     if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(n,item)}
     else if(e.key==='Escape'&&selectedKey===n.key){e.preventDefault();choose(n,item)}
    });
    cards.append(item);
    if(n.hasKids&&!n.open){
     const chip=el('g',{class:'btree-more',transform:'translate('+(n.cx-30)+' '+(n.y+nodeH+4)+')',role:'button',tabindex:0,
      'data-more':n.key,'aria-label':'Show the two parents of '+full+' and '+(n.hidden-2)+' more'});
     chip.append(el('rect',{width:60,height:26,rx:13}),el('text',{x:30,y:17.5},'+'+n.hidden+' ▾'));
     const expand=()=>{open.add(n.key);draw(n.key,n.key)};
     chip.addEventListener('click',expand);
     chip.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();expand()}});
     cards.append(chip);
    }
   }
   root.append(bands,lines,cards);
   if(sc&&before){
    const after=find(anchorKey).getBoundingClientRect();
    sc.scrollLeft+=after.left-before.left;sc.scrollTop+=after.top-before.top;
   }
   if(focusKey)find(focusKey)?.focus({preventScroll:true});
   root.dispatchEvent(new CustomEvent('btree-layout',{detail:{width:g.width,height:g.height,rootX:g.rootX}}));
  }
  draw();
  const everyLevel=()=>model.all.every(n=>!n.kids.length||open.has(n.key));
  root.btree={
   maxDepth:model.maxDepth,
   allOpen:everyLevel,
   expandAll(){for(const n of model.all)if(n.kids.length)open.add(n.key);draw()},
   collapseTo(levels){open.clear();for(const k of openByDepth(model,levels))open.add(k);selectedKey=null;onSelect(idle);draw()},
   centreRoot(){const r=root.querySelector('.btree-node.target');if(r)centre(r)}
  };
  return root;
 }

 const api={build,layout,render,nodeWidth:nodeW,nodeHeight:nodeH,rowPitch,gapX};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(typeof window!=='undefined')window.RouteTree=api;
})();
