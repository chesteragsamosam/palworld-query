'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {build,layout,nodeWidth,nodeHeight,gapX}=require('../route-tree.js');
const createPlanner=require('../route-worker.js');
const pals=require('../pals.json');
const rules=require('../json/Pals/combis.json');
const {eligible}=require('../json/Pals/ordinary-breeding.json');
const plan=createPlanner({pals,rules,eligible});
const id=name=>pals.find(p=>p.name===name).id;
const route=(owned,target)=>plan({ownedIds:owned.map(id),targetId:id(target)});
const camp=['Lamball','Cattiva','Chikipi','Lifmunk','Foxparks','Tanzee','Pengullet','Fuack','Vixy'];
const step=(parentAId,parentBId,childId,generation,extra={})=>({parentAId,parentBId,childId,generation,kind:'ordinary',...extra});

const segments=g=>g.recipes.flatMap(r=>[
 {r:r.key,x1:r.stem.x,x2:r.stem.x,y1:r.stem.y1,y2:r.stem.y2},
 {r:r.key,x1:r.bar.x1,x2:r.bar.x2,y1:r.bar.y,y2:r.bar.y},
 ...r.drops.map(d=>({r:r.key,x1:d.x,x2:d.x,y1:d.y1,y2:d.y2}))]);
const touch=(a,b)=>a.x1<=b.x2&&b.x1<=a.x2&&a.y1<=b.y2&&b.y1<=a.y2;

// Everything a conventional binary tree promises, checked on any layout.
function assertTree(g,{refsAllowed=true}={}){
 const at=new Map(g.nodes.map(n=>[n.key,n]));
 assert.equal(at.size,g.nodes.length,'unique node keys');
 // Target centred at the top.
 const root=at.get('R');
 assert.equal(root.depth,0);
 assert(Math.abs(root.cx-g.width/2)<=0.5,'root centred');
 assert.equal(root.y,Math.min(...g.nodes.map(n=>n.y)));
 // Every drawn recipe has one stem, one crossbar and exactly two distinct drops.
 for(const r of g.recipes){
  assert.equal(r.drops.length,2);
  assert.notEqual(r.drops[0].childKey,r.drops[1].childKey);
  const p=at.get(r.key);
  assert.equal(r.stem.x,p.cx);
  assert.equal(r.bar.x1,Math.min(r.drops[0].x,r.drops[1].x));
  assert.equal(r.bar.x2,Math.max(r.drops[0].x,r.drops[1].x));
  assert.equal((r.bar.x1+r.bar.x2)/2,p.cx,'parent centred over its two parents');
  for(const d of r.drops){
   const c=at.get(d.childKey);
   assert.equal(d.x,c.cx);
   assert.equal(c.depth,p.depth+1);
   assert.equal(d.y2,c.y,'drop lands on the portrait top');
  }
 }
 // Non-leaves split in two; references and starters are leaves.
 for(const n of g.nodes){
  const drawn=g.recipes.some(r=>r.key===n.key);
  assert.equal(drawn,n.open);
  if(n.role==='ref'||n.role==='owned')assert(!n.hasKids);
  if(n.role==='ref'){assert(refsAllowed);assert(at.has(n.refKey)||g.model.byKey.has(n.refKey))}
 }
 // Same-row portraits keep a clear gutter.
 for(const a of g.nodes)for(const b of g.nodes){
  if(a===b||a.depth!==b.depth)continue;
  assert(a.x+nodeWidth+gapX<=b.x||b.x+nodeWidth+gapX<=a.x,'row gutter');
 }
 // No two connectors touch unless they belong to the same recipe, and no
 // connector crosses a portrait.
 const lines=segments(g);
 for(const [i,a] of lines.entries()){
  for(const b of lines.slice(i+1))if(a.r!==b.r)assert(!touch(a,b),'connectors '+a.r+' and '+b.r+' meet');
  for(const n of g.nodes)assert(!(a.x2>n.x&&a.x1<n.x+nodeWidth&&a.y2>n.y&&a.y1<n.y+nodeHeight),'line crosses '+n.key);
 }
 for(const n of g.nodes)assert(n.x>=0&&n.x+nodeWidth<=g.width&&n.y>=0&&n.y+nodeHeight<=g.height);
 for(const s of lines)assert(s.x1>=0&&s.x2<=g.width&&s.y1>=0&&s.y2<=g.height);
 // Each bred Pal is expanded once; every other occurrence is a reference.
 const expanded=g.model.all.filter(n=>n.step);
 assert.equal(new Set(expanded.map(n=>n.id)).size,expanded.length);
}

test('Amione from Direhowl and Tombat is a three-portrait tree with two separate drops',()=>{
 const r=route(['Direhowl','Tombat'],'Amione');
 assert.equal(r.depth,1);
 const g=layout(r.steps,id('Amione'));
 assertTree(g);
 assert.equal(g.nodes.length,3);
 assert.equal(g.recipes.length,1);
 assert(g.width<200,'fits a phone without panning');
 assert.deepEqual(g.nodes.filter(n=>n.depth===1).map(n=>n.id).sort(),[id('Direhowl'),id('Tombat')].sort());
});

test('Starting camp trees for Amione and Helzephyr keep every connector disjoint',()=>{
 for(const goal of ['Amione','Helzephyr']){
  const r=route(camp,goal);
  assert.equal(r.status,'found');
  const g=layout(r.steps,id(goal));
  assertTree(g);
  assert.equal(g.recipes.length,r.steps.length,'one split per recipe');
  assert(g.nodes.length<=2*r.steps.length+1);
  assert.equal(g.nodes.find(n=>n.key==='R').id,id(goal));
 }
});

test('a broad 13-generation tree with reused ancestors stays small and conventional',()=>{
 // A 13-link chain C1..C13 where a bred helper D (S1+S3) is reused three times.
 const steps=[step('S1','S2','C1',1),step('S1','S3','D',1)];
 for(let k=2;k<=13;k++)steps.push(step('C'+(k-1),[5,9,12].includes(k)?'D':'S'+(k+2),'C'+k,k));
 const g=layout(steps,'C13');
 assertTree(g);
 assert.equal(g.depth,13);
 assert(g.nodes.length<=2*steps.length+1);
 const refs=g.nodes.filter(n=>n.role==='ref');
 assert.equal(refs.length,2,'D is expanded once and referenced by its other two uses');
 for(const ref of refs){
  assert(!ref.hasKids);
  const first=g.model.byKey.get(ref.refKey);
  assert.equal(first.id,ref.id);
  assert(first.depth<=ref.depth,'first occurrence is not deeper');
  assert(first.step,'reference points at an expanded copy');
 }
 // Each reference leaf still sits under a parent that shows both parents.
 for(const r of g.recipes)assert.equal(r.drops.length,2);
});

test('a real broad route also renders as a disjoint tree',()=>{
 for(const owned of [['Lamball'],camp]){
  const r=route(owned,'Helzephyr');
  if(r.status!=='found')continue;
  assertTree(layout(r.steps,id('Helzephyr')));
 }
});

test('sex-specific recipes keep dashes, a SPECIAL label and M/F on the right drops',()=>{
 const g=layout([step('Cat','Fox','Noct',1,{kind:'special',genderA:'Male',genderB:'Female'})],'Noct');
 assertTree(g);
 const r=g.recipes[0];
 assert.equal(r.kind,'special');
 assert(r.label&&r.label.x===r.stem.x);
 assert.deepEqual(r.drops.map(d=>[d.parentId,d.gender]),[['Cat','Male'],['Fox','Female']]);
 // Real data: whatever the planner picks, drops carry exactly the step's sexes.
 const real=route(['Katress','Wixen'],'Wixen Noct');
 assert.equal(real.status,'found');
 const lg=layout(real.steps,id('Wixen Noct'));
 assertTree(lg);
 const first=real.steps.find(s=>s.childId===id('Wixen Noct'));
 const top=lg.recipes.find(x=>x.key==='R');
 assert.deepEqual(top.drops.map(d=>d.gender||null),[first.genderA||null,first.genderB||null]);
 assert.equal(!!top.label,first.kind==='special');
});

test('the same Pal as both parents still shows two separate child portraits',()=>{
 const g=layout([step('A','A','B',1,{kind:'special',genderA:'Female',genderB:'Male'})],'B');
 assertTree(g);
 assert.equal(g.nodes.length,3);
 const kids=g.nodes.filter(n=>n.depth===1);
 assert.deepEqual(kids.map(n=>n.id),['A','A']);
 assert.notEqual(kids[0].key,kids[1].key);
 assert.notEqual(kids[0].x,kids[1].x);
 assert.deepEqual(g.recipes[0].drops.map(d=>d.gender),['Female','Male']);
 // If that Pal is itself bred, the second copy is a reference, not a missing branch.
 const deep=layout([step('S','T','A',1),step('A','A','B',2)],'B');
 assertTree(deep);
 assert.deepEqual(deep.nodes.filter(n=>n.depth===1).map(n=>n.role).sort(),['made','ref']);
 assert.equal(deep.nodes.filter(n=>n.role==='ref')[0].refKey,'R0');
 assert.equal(deep.nodes.filter(n=>n.depth===2).length,2);
});

test('already owned renders only the centred target',()=>{
 const r=route(['Lamball','Tombat'],'Lamball');
 assert.equal(r.status,'owned');
 const g=layout(r.steps,id('Lamball'));
 assertTree(g);
 assert.equal(g.nodes.length,1);
 assert.equal(g.nodes[0].role,'target');
 assert.equal(g.recipes.length,0);
 assert(Math.abs(g.nodes[0].cx-g.width/2)<=0.5);
});

test('lopsided trees keep the target centred without overlapping subtrees',()=>{
 const g=layout([step('a','b','c',1),step('c','d','e',2),step('e','f','g',3),step('g','h','i',4)],'i');
 assertTree(g);
 assert.equal(g.nodes.length,9);
});

test('first view: Helzephyr opens on the target plus two tiers with both parents near the centre',()=>{
 const r=route(camp,'Helzephyr');
 assert.equal(r.status,'found');
 const model=build(r.steps,id('Helzephyr'));
 // Same rule render() uses for its first view (openDepth 2).
 const open=new Set(model.all.filter(n=>n.kids.length&&n.depth<2).map(n=>n.key));
 const g=layout(r.steps,id('Helzephyr'),{model,open});
 assertTree(g);
 assert(Math.max(...g.nodes.map(n=>n.depth))<=2,'no deeper than grandparents');
 const root=g.nodes.find(n=>n.key==='R'),parents=g.nodes.filter(n=>n.depth===1);
 assert.equal(parents.length,2,'both immediate parents drawn');
 // Both parents fit in a 320px viewport centred on the target.
 for(const p of parents)assert(Math.abs(p.cx-root.cx)+nodeWidth/2<=160,'parent '+p.id+' visible beside the target');
 assert(g.nodes.filter(n=>n.depth===2).length<=4);
 if(r.depth>2)assert(g.nodes.some(n=>n.hasKids&&!n.open),'deeper tiers wait behind +N chips');
});

test('collapsing hides deeper parents but counts them and keeps the layout valid',()=>{
 const steps=[step('a','b','c',1),step('c','d','e',2),step('e','f','g',3)];
 const model=build(steps,'g');
 const open=new Set(['R']);
 const g=layout(steps,'g',{model,open});
 assertTree(g);
 assert.equal(g.nodes.length,3);
 const more=g.nodes.find(n=>n.id==='e');
 assert(more.hasKids&&!more.open);
 assert.equal(more.hidden,4);
 const full=layout(steps,'g',{model});
 assertTree(full);
 assert.equal(full.nodes.length,7);
});
