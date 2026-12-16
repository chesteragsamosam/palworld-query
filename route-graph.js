'use strict';

(function() {
 const nodeWidth=64,nodeHeight=62,gap=8,side=12,rowHeight=110,top=34;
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
  const trunks=new Map();let maxLanes=0;
  for(const s of list){
   const child=nodes.get(s.childId);
   const x=child.x+nodeWidth/2,y=child.y-19;
   const inputs=[[s.parentAId,s.genderA,-1],[s.parentBId,s.genderB,1]].map(([id,gender,index])=>{
    const n=nodes.get(id),fromX=n.x+nodeWidth/2+(s.parentAId===s.parentBId?index*13:0),fromY=n.y+nodeHeight;
    const late=n.generation<child.generation-1;
    let d, markX, markY;
    if(late){
     const trunk=JSON.stringify([id,fromX]);
     if(!trunks.has(trunk))trunks.set(trunk,trunks.size);
     const lane=trunks.get(trunk)%12; maxLanes=Math.max(maxLanes,lane+1);
     const track=mainWidth+5+lane*3,bend=12+lane*2,toX=x+index*13;
     d='M'+fromX+','+fromY+' V'+(fromY+bend)+' H'+track+' V'+(y-11)+' H'+toX+
       ' Q'+x+','+(y-11)+' '+x+','+y;
     markX=toX;markY=y-15;
    }else{
     const toX=x+index*13;
     d='M'+fromX+','+fromY+' C'+fromX+','+(fromY+16)+' '+toX+','+(y-22)+' '+toX+','+(y-10)+
       ' Q'+toX+','+y+' '+x+','+y;
     markX=fromX+index*9;markY=fromY+14;
    }
    return {id,d,gender,markX,markY};
   });
   recipes.push({childId:s.childId,kind:s.kind,x,y,inputs});
  }
  return {nodes:[...nodes.values()],recipes,width:mainWidth+(maxLanes?maxLanes*3+12:0),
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
  for(const recipe of g.recipes){
   const {x,y,kind,childId}=recipe, group=svg('g',{class:'pedigree-recipe '+kind,'data-offspring':childId});
   for(const input of recipe.inputs){
    group.append(svg('path',{d:input.d,class:'pedigree-parent','data-parent':input.id}));
    if(input.gender)points.append(svg('text',{x:input.markX,y:input.markY,class:'pedigree-sex'},input.gender[0]));
   }
   group.append(svg('path',{d:'M'+x+' '+y+' v15',class:'pedigree-child'}));
   points.append(svg('circle',{cx:x,cy:y,r:4,class:'pedigree-junction '+kind}));
   points.append(svg('path',{d:'M'+(x-3)+' '+(y+14)+' h6 l-3 4 Z',class:'pedigree-arrow '+kind}));
   lines.append(group);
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
    if(selected)selected.setAttribute('aria-pressed','false');
    selected=item;
    item.setAttribute('aria-pressed','true');
    onSelect(detail);
   };
   item.addEventListener('click',choose);
   item.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose()}});
   cards.append(item);
  }
  root.append(lines,points,cards);
  return root;
 }
 const api={layout,render,portraitUrl,shortTag,nodeWidth,nodeHeight};
 if(typeof module!=='undefined')module.exports=api;
 if(typeof window!=='undefined')window.RouteGraph=api;
})();