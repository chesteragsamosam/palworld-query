'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {layout,nodeWidth,nodeHeight}=require('../route-graph.js');
const createPlanner=require('../route-worker.js');
const pals=require('../pals.json');
const rules=require('../json/Pals/combis.json');
const {eligible}=require('../json/Pals/ordinary-breeding.json');
const plan=createPlanner({pals,rules,eligible});
const id=name=>pals.find(p=>p.name===name).id;
const route=(owned,target)=>plan({ownedIds:owned.map(id),targetId:id(target)});

test('Helzephyr has two connected parents for each recipe',()=>{
 const result=route(['Tanzee','Nitewing','Tetroise Primo'],'Helzephyr');
 assert.equal(result.status,'found');
 assert.equal(result.depth,3);
 const target=id('Helzephyr'), graph=layout(result.steps,target);
 assert.equal(graph.depth,3);
 assert.equal(graph.recipes.length,result.steps.length);
 assert.equal(graph.nodes.filter(n=>n.role==='target').length,1);
 const map=new Map(graph.nodes.map(n=>[n.id,n]));
 assert.equal(map.get(target).role,'target');
 for(const [i,r] of graph.recipes.entries()) {
  const s=result.steps[i];
  assert.equal(r.childId,s.childId);
  assert.deepEqual(r.inputs.map(x=>x.id),[s.parentAId,s.parentBId]);
  assert(r.inputs.every(x=>x.d.startsWith('M')&&map.get(x.id).y<map.get(r.childId).y));
  assert(r.y<map.get(r.childId).y);
 }
});

test('shared intermediate remains one graph node with multiple real outgoing edges',()=>{
 const step=(parentAId,parentBId,childId,generation)=>({parentAId,parentBId,childId,generation,kind:'ordinary'});
 const graph=layout([
  step('A','B','M',1),step('A','M','N',2),step('M','B','O',2),step('N','O','R',3)
 ],'R');
 assert.equal(graph.nodes.filter(n=>n.id==='M').length,1);
 assert.deepEqual(graph.recipes.filter(r=>r.inputs.some(i=>i.id==='M')).map(r=>r.childId),['N','O']);
 assert(graph.nodes.every(n=>n.x>=0&&n.y>=0&&n.x+nodeWidth<=graph.width&&n.y+nodeHeight<=graph.height));
});

test('both required genders remain labeled and a same-species pairing has distinct lines',()=>{
 const graph=layout([{parentAId:'A',parentBId:'A',childId:'B',generation:1,genderA:'Female',genderB:'Male',kind:'special'}],'B');
 assert.equal(graph.nodes.length,2);
 assert.equal(graph.recipes[0].kind,'special');
 assert.deepEqual(graph.recipes[0].inputs.map(x=>x.gender),['Female','Male']);
 assert.notEqual(graph.recipes[0].inputs[0].d,graph.recipes[0].inputs[1].d);
});

test('already owned shows just the target and no invented route',()=>{
 const graph=layout([],'Owned');
 assert.equal(graph.nodes.length,1);
 assert.equal(graph.nodes[0].role,'target');
 assert.equal(graph.recipes.length,0);
 assert.equal(graph.depth,0);
});
test('Pal portrait paths stay on the app’s existing Wiki source',()=>{
 const {portraitUrl}=require('../route-graph.js');
 assert.equal(portraitUrl('Amione'),'https://palworld.wiki.gg/images/Amione_icon.png');
 assert.equal(portraitUrl('  Helzephyr Lux  '),'https://palworld.wiki.gg/images/Helzephyr_Lux_icon.png');
 assert.equal(portraitUrl(''), '');
 assert.equal(new URL(portraitUrl('https://example.org/test')).hostname,'palworld.wiki.gg');
});

test('compact portrait tree leaves both direct Amione parents in one narrow row',()=>{
 const {nodeWidth,nodeHeight,shortTag}=require('../route-graph.js');
 assert(nodeWidth<=64);
 assert(nodeHeight>=56);
 assert.equal(shortTag('Amione'),'Amione');
 assert.equal(shortTag('Killamari Primo'),'Killama P.');
 const result=route(['Direhowl','Tombat'],'Amione');
 const graph=layout(result.steps,id('Amione'));
 assert.equal(result.depth,1);
 assert.equal(graph.nodes.length,3);
 assert(graph.width<200);
 for(const n of graph.nodes)assert(n.x+nodeWidth<=graph.width&&n.y+nodeHeight<=graph.height);
});

test('reused parents get separate exit ports and overlapping long legs get separate rails',()=>{
 const step=(parentAId,parentBId,childId,generation)=>({parentAId,parentBId,childId,generation,kind:'ordinary'});
 const graph=layout([step('A','B','C',1),step('C','A','D',2),step('C','B','E',2),step('D','E','F',3)],'F');
 const legs=graph.recipes.flatMap(r=>r.inputs);
 const fromA=legs.filter(x=>x.id==='A');
 assert.equal(fromA.length,2);
 assert.notEqual(fromA[0].port,fromA[1].port);
 const rails=legs.filter(x=>x.lane!==undefined).map(x=>x.lane);
 assert.equal(rails.length,2);
 assert.equal(new Set(rails).size,2);
});

test('all connector points stay within compact render bounds',()=>{
 for(const goal of ['Amione','Helzephyr']){
  const r=route(['Lamball','Cattiva','Chikipi','Lifmunk','Foxparks','Tanzee','Pengullet','Fuack','Vixy'],goal);
  assert.equal(r.status,'found');
  const l=layout(r.steps,id(goal));
  assert(l.width<670);
  for(const edge of l.recipes.flatMap(x=>x.inputs)){
   let x=0,y=0;
   for(const part of edge.d.matchAll(/([MQCVH])([^MQCVH]+)/g)){
    const nums=part[2].trim().split(/[\s,]+/).map(Number);
    for(let i=0;i<nums.length;i++){
     if(part[1]==='V')y=nums[i];
     else if(part[1]==='H'||i%2===0)x=nums[i];
     else y=nums[i];
     assert(x>=0&&x<=l.width&&y>=0&&y<=l.height,edge.d);
    }
   }
  }
 }
});