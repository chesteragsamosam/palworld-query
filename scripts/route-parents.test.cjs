'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const createPlanner=require('../route-worker.js');
const pals=require('../pals.json');
const rules=require('../json/Pals/combis.json');
const {eligible}=require('../json/Pals/ordinary-breeding.json');
const plan=createPlanner({pals,rules,eligible});
const id=name=>pals.find(p=>p.name===name).id;
const pairFor=(target,owned=[])=>plan.parents({targetId:id(target),ownedIds:owned.map(id)});
const camp=['Lamball','Cattiva','Chikipi','Lifmunk','Foxparks','Tanzee','Pengullet','Fuack','Vixy'];

test('a special recipe offers only missing species and does not mutate the roster',()=>{
 const targetId=id('Frostallion Noct'),ownedIds=[id('Helzephyr')];
 const {pairs}=plan.parents({targetId,ownedIds});
 assert.equal(pairs.length,1);
 const pair=pairs[0];
 assert.equal(pair.kind,'special');
 assert.equal(pair.missing,1);
 assert.equal(pair.specialA||pair.specialB,true);
 assert.deepEqual(new Set([pair.parentAId,pair.parentBId]),new Set([id('Frostallion'),id('Helzephyr')]));
 assert.deepEqual(ownedIds,[id('Helzephyr')]);
 assert.equal(plan({ownedIds,targetId}).status,'unreachable');
 ownedIds.push(id('Frostallion'));
 assert.equal(plan.parents({ownedIds,targetId}).pairs[0].missing,0);
 assert.equal(plan({ownedIds,targetId}).depth,1);
});

test('opposite orientations yield exactly the documented offspring',()=>{
 for(const [target,katress,wixen] of [['Katress Ignis','Female','Male'],['Wixen Noct','Male','Female']]){
  const {pairs}=pairFor(target);
  assert.equal(pairs.length,1);
  const p=pairs[0],sexes=new Map([[p.parentAId,p.genderA],[p.parentBId,p.genderB]]);
  assert.equal(sexes.get(id('Katress')),katress);
  assert.equal(sexes.get(id('Wixen')),wixen);
  const r=plan({targetId:id(target),ownedIds:[id('Wixen'),id('Katress')]});
  assert.equal(r.depth,1);
  assert.equal(r.steps[0].genderA,wixen);
  assert.equal(r.steps[0].genderB,katress);
 }
});

test('Amione keeps ordinary predictions separate from unique parent status',()=>{
 const targetId=id('Amione'),ownedIds=camp.map(id);
 const {pairs}=plan.parents({targetId,ownedIds});
 assert(pairs.every(p=>p.kind==='ordinary' && p.parentAId!==targetId && p.parentBId!==targetId));
 assert(pairs.every((r,i)=>i===0||pairs[i-1].missing<=r.missing));
 const p=pairs.find(p=>[p.parentAId,p.parentBId].includes(id('Chillet Ignis'))&&[p.parentAId,p.parentBId].includes(id('Lamball')));
 assert(p&&(p.specialA||p.specialB)&&p.missing===1);
 const r=plan({ownedIds,targetId});
 assert.equal(r.depth,5);assert.equal(r.steps.length,6);
 assert.equal(plan({ownedIds:[...ownedIds,id('Chillet Ignis')],targetId}).depth,1);
 const ready=pairFor('Amione',['Tombat','Direhowl']).pairs[0];
 assert.equal(ready.missing,0);
 assert.equal(ready.kind,'ordinary');
});

test('a self-only recipe is never proposed to breed the first copy',()=>{
 assert.deepEqual(pairFor('Jetragon'),{pairs:[],requiresTarget:true});
});
