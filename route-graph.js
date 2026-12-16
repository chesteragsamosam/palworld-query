'use strict';

(function() {
 const nodeWidth=156,nodeHeight=44,gap=16,side=18,rowHeight=110,top=34;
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
     const track=mainWidth+8+lane*5,bend=14+lane*2.5,toX=x+index*13;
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
  return {nodes:[...nodes.values()],recipes,width:mainWidth+(maxLanes?maxLanes*5+17:0),
   height:top+depth*rowHeight+nodeHeight+18,depth};
 }
 function svg(tag,atts={},content){
  const item=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [name,value] of Object.entries(atts)) item.setAttribute(name,value);
  if(content!==undefined)item.textContent=content;
  return item;
 }
 function render(steps,targetId,name){
  const g=layout(steps,targetId);
  const root=svg('svg',{width:g.width,height:g.height,viewBox:'0 0 '+g.width+' '+g.height,
   class:'pedigree',role:'img','aria-label':'Breeding tree for '+name(targetId)+'. Follow the lines from starting Pals at the top to the target at the bottom. Use Generation steps to read the same pairings.'});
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
  for(const n of g.nodes){
   const item=svg('g',{class:'pedigree-pal '+n.role,transform:'translate('+n.x+' '+n.y+')','data-pal':n.id});
   const full=name(n.id), chars=Array.from(full),label=chars.length>19?chars.slice(0,18).join('')+'…':full;
   item.append(svg('title',{},full));
   item.append(svg('rect',{width:nodeWidth,height:nodeHeight,rx:5}));
   item.append(svg('text',{x:nodeWidth/2,y:20,class:'pedigree-name'},label));
   item.append(svg('text',{x:nodeWidth/2,y:34,class:'pedigree-kind'},
    n.role==='target'?'TARGET':n.role==='owned'?'STARTER':n.role==='special'?'SPECIAL RECIPE':'OFFSPRING'));
   cards.append(item);
  }
  root.append(lines,points,cards);
  return root;
 }
 const api={layout,render};
 if(typeof module!=='undefined')module.exports=api;
 if(typeof window!=='undefined')window.RouteGraph=api;
})();