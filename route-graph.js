'use strict';

(function() {
 const nodeWidth=64,nodeHeight=62,gap=8,side=12,rowHeight=140,top=34;
 const stepSort=(a,b)=>a.generation-b.generation;
 function layout(steps,targetId){
  const nodes=new Map(), rows=new Map(), roles=new Map(), recipes=[];
  const list=[...steps].sort(stepSort);
  for(const s of list){nodes.set(s.childId,{id:s.childId,generation:s.generation});roles.set(s.childId,s.kind)}
  for(const s of list){
   for(const id of [s.parentAId,s.parentBId]) if(!nodes.has(id))nodes.set(id,{id,generation:0});
  }
  if(!nodes.has(targetId))nodes.set(targetId,{id:targetId,generation:0});
  for(const node of nodes.values()){
   const row=rows.get(node.generation)||[];
   row.push(node);rows.set(node.generation,row);
  }
  const widest=Math.max(...[...rows.values()].map(row=>row.length));
  const mainWidth=side*2+widest*nodeWidth+(widest-1)*gap;
  const recipeByChild=new Map(list.map(s=>[s.childId,s]));
  const depth=Math.max(...rows.keys());
  for(let gen=0;gen<=depth;gen++){
   const row=rows.get(gen)||[];
   const ideal=(n)=>{
    const s=recipeByChild.get(n.id);
    return s?(nodes.get(s.parentAId).x+nodes.get(s.parentBId).x)/2:0;
   };
   row.sort((a,b)=>ideal(a)-ideal(b));
   const start=(mainWidth-row.length*nodeWidth-(row.length-1)*gap)/2;
   for(const [slot,n] of row.entries()){
    n.x=start+slot*(nodeWidth+gap); n.y=top+gen*rowHeight;
    n.role=n.id===targetId?'target':n.generation?roles.get(n.id):'owned';
   }
  }
  // Give every use of a parent a separate exit port, including two copies
  // of the same species. Allocate side rails by overlapping generation span
  // so a rail can be reused only after its previous leg has finished.
  const uses=new Map(), paths=[];
  for(const s of list){
   const child=nodes.get(s.childId);
   const legs=[[s.parentAId,s.genderA,-1],[s.parentBId,s.genderB,1]].map(([id,gender,sign])=>{
    const from=nodes.get(id),leg={id,gender,sign,from,child};
    const siblings=uses.get(id)||[];
    siblings.push(leg);uses.set(id,siblings);
    return leg;
   });
   paths.push({s,child,legs});
  }
  for(const siblings of uses.values()){
   siblings.sort((a,b)=>a.child.generation-b.child.generation||a.child.x-b.child.x||a.sign-b.sign);
   for(const [i,leg] of siblings.entries()){
    leg.port=leg.from.x+7+(nodeWidth-14)*(i+1)/(siblings.length+1);
    leg.portIndex=i;
   }
  }
  const railEnd=[];let maxLanes=0;
  const longLegs=paths.flatMap(r=>r.legs).filter(l=>l.from.generation<l.child.generation-1);
  longLegs.sort((a,b)=>a.from.generation-b.from.generation||a.child.generation-b.child.generation||a.child.x-b.child.x);
  for(const leg of longLegs){
   let lane=railEnd.findIndex(g=>g<=leg.from.generation);
   if(lane<0) lane=railEnd.length<12?railEnd.length:railEnd.indexOf(Math.min(...railEnd));
   leg.lane=lane;
   railEnd[lane]=Math.max(railEnd[lane]??0,leg.child.generation);
   maxLanes=Math.max(maxLanes,lane+1);
  }
  for(const {s,child,legs} of paths){
   const x=child.x+nodeWidth/2,y=child.y-23;
   const inputs=legs.map(({id,gender,sign,from,port,portIndex,lane})=>{
    const fromY=from.y+nodeHeight,toX=x+sign*13;
    let d,markX,markY;
    if(lane!==undefined){
     const track=mainWidth+5+lane*4;
     const exitY=fromY+14+(portIndex%7)*5,arriveY=y-15-((lane+(sign>0?1:0))%4)*6;
     d='M'+port+','+fromY+' V'+(exitY-4)+' Q'+port+','+exitY+' '+(port+4)+','+exitY+
       ' H'+(track-4)+' Q'+track+','+exitY+' '+track+','+(exitY+4)+' V'+(arriveY-4)+
       ' Q'+track+','+arriveY+' '+(track-4)+','+arriveY+' H'+(toX+4)+
       ' Q'+toX+','+arriveY+' '+toX+','+(arriveY+4)+' V'+(y-8)+' Q'+toX+','+y+' '+x+','+y;
     markX=toX+sign*3;markY=y-12;
    }else{
     d='M'+port+','+fromY+' C'+port+','+(fromY+23)+' '+toX+','+(y-35)+' '+toX+','+(y-12)+
       ' Q'+toX+','+y+' '+x+','+y;
     markX=port+sign*6;markY=fromY+16;
    }
    return {id,d,gender,markX,markY,port,lane};
   });
   recipes.push({childId:s.childId,kind:s.kind,x,y,inputs});
  }
  return {nodes:[...nodes.values()],recipes,width:mainWidth+(maxLanes?maxLanes*4+12:0),
   height:top+depth*rowHeight+nodeHeight+18,depth};
 }
 function svg(tag,atts={},content){
  const item=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [name,value] of Object.entries(atts)) item.setAttribute(name,value);
  if(content!==undefined)item.textContent=content;
  return item;
 }
 function portraitUrl(name){
  const slug=String(name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
   .replace(/[^\w\s-]/g,'').trim().replace(/[\s_]+/g,'_').replace(/^_+|_+$/g,'');
  return slug?'https://palworld.wiki.gg/images/'+encodeURIComponent(slug)+'_icon.png':'';
 }
 function portrait(text){
  const group=svg('g',{'aria-hidden':'true','data-portrait-state':'loading'});
  const fallback=svg('g',{class:'pedigree-avatar-fallback'});
  const initial=String(text).split(/\s+/).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase();
  fallback.append(svg('circle',{cx:32,cy:23,r:17}),svg('text',{x:32,y:26},initial||'?'));
  group.append(svg('circle',{cx:32,cy:23,r:18,class:'pedigree-avatar-frame'}),fallback);
  const url=portraitUrl(text);
  if(!url){group.dataset.portraitState='fallback';return group}
  const image=svg('image',{x:15,y:6,width:34,height:34,preserveAspectRatio:'xMidYMid meet',class:'pedigree-portrait'});
  image.addEventListener('load',()=>{
   group.dataset.portraitState='loaded';
   fallback.setAttribute('visibility','hidden');
  },{once:true});
  image.addEventListener('error',()=>{
   group.dataset.portraitState='fallback';
   image.remove();
  },{once:true});
  image.setAttribute('href',url);
  group.append(image);
  return group;
 }
 function shortTag(name){
  const parts=String(name).trim().split(/\s+/u);
  const letters=Array.from(name);
  if(letters.length<=10)return name;
  if(parts.length>1)return Array.from(parts[0]).slice(0,7).join('')+' '+Array.from(parts.at(-1))[0]+'.';
  return letters.slice(0,9).join('')+'\u2026';
 }
 function nodeDetail(n,name){
  if(n.role==='target')return name+' - Target';
  if(n.role==='owned')return name+' - Starter';
  return name+' - Generation '+n.generation+(n.role==='special'?', special recipe':'');
 }
 function render(steps,targetId,name,onSelect=()=>{}){
  const g=layout(steps,targetId);
  const root=svg('svg',{width:g.width,height:g.height,viewBox:'0 0 '+g.width+' '+g.height,
   class:'pedigree',role:'group','aria-label':'Breeding tree for '+name(targetId)+'. Follow the lines from starting Pals at the top to the target at the bottom. Use Generation steps to read the same pairings.'});
  const lines=svg('g'),points=svg('g'),cards=svg('g');
  for(let gen=0;gen<=g.depth;gen++){
   const y=top+gen*rowHeight-10,label=gen?'GENERATION '+gen:'STARTING PALS';
   lines.append(svg('path',{d:'M'+side+' '+(y+3)+' H'+(g.width-side),class:'pedigree-row'}));
   lines.append(svg('text',{x:side,y,class:'pedigree-row-label'},label));
  }
  const linked=new Map(), routeInk=new Map();
  function remember(pal,child){
   const children=linked.get(pal)||new Set();
   children.add(child);linked.set(pal,children);
  }
  for(const recipe of g.recipes){
   const {x,y,kind,childId}=recipe, group=svg('g',{class:'pedigree-recipe '+kind,'data-offspring':childId});
   const joint=svg('g',{class:'pedigree-joint '+kind,'aria-hidden':'true'});
   remember(childId,childId);
   for(const input of recipe.inputs){
    remember(input.id,childId);
    group.append(svg('path',{d:input.d,class:'pedigree-halo','aria-hidden':'true'}));
    group.append(svg('path',{d:input.d,class:'pedigree-parent','data-parent':input.id}));
    if(input.gender)joint.append(svg('text',{x:input.markX,y:input.markY,class:'pedigree-sex'},input.gender[0]));
   }
   const stem='M'+x+' '+y+' v18';
   group.append(svg('path',{d:stem,class:'pedigree-halo','aria-hidden':'true'}));
   group.append(svg('path',{d:stem,class:'pedigree-child'}));
   joint.append(svg('circle',{cx:x,cy:y,r:5.8,class:'pedigree-junction '+kind}));
   joint.append(svg('path',{d:'M'+(x-2.4)+' '+y+' h4.8 M'+x+' '+(y-2.4)+' v4.8',class:'pedigree-plus'}));
   joint.append(svg('path',{d:'M'+(x-3.8)+' '+(y+17)+' h7.6 l-3.8 5 Z',class:'pedigree-arrow '+kind}));
   points.append(joint);lines.append(group);routeInk.set(childId,[group,joint]);
  }
  function highlight(id){
   root.classList.toggle('has-highlight',!!id);
   for(const [child,elements] of routeInk){
    for(const element of elements)element.classList.toggle('is-related',!!linked.get(id)?.has(child));
   }
  }
  let selected=null;
  for(const n of [...g.nodes].sort((a,b)=>a.generation-b.generation||a.x-b.x)){
   const full=name(n.id),detail=nodeDetail(n,full);
   const item=svg('g',{class:'pedigree-pal '+n.role,transform:'translate('+n.x+' '+n.y+')',
    'data-pal':n.id,role:'button',tabindex:0,'aria-label':detail,'aria-pressed':'false'});
   item.append(svg('title',{},full));
   item.append(svg('rect',{class:'pedigree-node-frame',width:nodeWidth,height:nodeHeight,rx:6}));
   item.append(portrait(full));
   item.append(svg('text',{x:nodeWidth/2,y:54,class:'pedigree-name','aria-hidden':'true'},shortTag(full)));
   const choose=()=>{
    const again=selected===item;
    if(selected)selected.setAttribute('aria-pressed','false');
    selected=again?null:item;
    if(selected)selected.setAttribute('aria-pressed','true');
    highlight(selected?n.id:null);
    onSelect(selected?detail:'Tap a portrait to see its full name and trace its lines.');
   };
   item.addEventListener('click',choose);
   item.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' '||(e.key==='Escape'&&selected===item)){e.preventDefault();choose()}
   });
   cards.append(item);
  }
  root.append(lines,points,cards);
  return root;
 }
 const api={layout,render,portraitUrl,shortTag,nodeWidth,nodeHeight};
 if(typeof module!=='undefined')module.exports=api;
 if(typeof window!=='undefined')window.RouteGraph=api;
})();