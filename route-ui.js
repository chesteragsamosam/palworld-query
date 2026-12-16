'use strict';
const $=id=>document.getElementById(id);
const roster=new Set();
const starters={
 'preset-a':['Lamball','Cattiva','Chikipi','Lifmunk','Foxparks','Tanzee','Pengullet','Fuack','Vixy'],
 'preset-b':['Lamball','Cattiva','Chikipi','Lifmunk','Foxparks','Tanzee','Pengullet','Fuack','Vixy','Melpaca','Direhowl','Nitewing','Tombat','Rushoar','Rooby']
};
const key=s=>s.normalize('NFKC').trim().toLocaleLowerCase('en');
const words=(n,s)=>n+' '+s+(n===1?'':'s');
const names=new Map(),palById=new Map(); let pals=[],worker,workerReady,requestId=0,busy=false,initialized=false;
const readyControls=['preset-a','preset-b','owned-input','add-pal','target-input','find-route'];
const say=msg=>{$('notice').textContent=msg};
const getPal=f=>names.get(key(f.value));
function drawRoster(){
 $('roster').replaceChildren();
 for(const id of [...roster].sort((a,b)=>palById.get(a).name.localeCompare(palById.get(b).name))){
  const p=palById.get(id),li=document.createElement('li'),btn=document.createElement('button'),x=document.createElement('span');
  btn.type='button';btn.textContent=p.name;btn.setAttribute('aria-label','Remove '+p.name);
  x.textContent='×';x.setAttribute('aria-hidden','true');btn.append(x);
  btn.addEventListener('click',()=>{roster.delete(id);clearResult();drawRoster();$('owned-input').focus()});li.append(btn);$('roster').append(li);
 }
 $('roster-count').textContent=roster.size+' selected';
 $('clear-pals').disabled=!roster.size;
 $('find-route').disabled=!initialized||busy;
}
function clearResult(){if(busy)return; $('summary').textContent='Select your starting Pals and target to see the breeding steps here.';$('steps').replaceChildren();$('result-note').hidden=true}
function addOwned(){
 const field=$('owned-input'), pal=getPal(field);
 if(!pal){say(field.value.trim()?'Choose a Pal name from the suggestions.':'Type the name of a Pal first.');return}
 if(roster.has(pal.id)){say(pal.name+' is already in your list.');return}
 roster.add(pal.id);field.value='';clearResult();drawRoster();say(pal.name+' added.');field.focus();
}
$('add-pal').addEventListener('click',addOwned);
$('owned-input').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();addOwned()}});
$('target-input').addEventListener('input',()=>{clearResult();if(!busy)say('')});
$('clear-pals').addEventListener('click',()=>{roster.clear();clearResult();drawRoster();say('Starting list cleared.');$('owned-input').focus()});
for(const [id,list] of Object.entries(starters))$(id).addEventListener('click',()=>{
 const avail=list.map(n=>names.get(key(n))).filter(Boolean);let add=0;
 for(const p of avail){if(!roster.has(p.id)){roster.add(p.id);add++}}
 clearResult();drawRoster();say(add?words(add,'Pal')+' added. Remove any you don’t own.':'These starter Pals are already in your list.');
});
async function json(path){const r=await fetch(path);if(!r.ok)throw Error('Could not load '+path);return r.json()}
function ensureWorker(){
 if(workerReady)return workerReady;
 workerReady=(async()=>{
  const [rules,model]=await Promise.all([json('./json/Pals/combis.json'),json('./json/Pals/ordinary-breeding.json')]);
  if(!Array.isArray(rules)||!Array.isArray(model.eligible))throw Error('The breeding tables are unavailable.');
  worker=new Worker('./route-worker.js');
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>fail({message:'The route planner took too long to start.'}),12000);
   const clean=()=>{clearTimeout(timer);worker.removeEventListener('message',init);worker.removeEventListener('error',fail)};
   const fail=e=>{clean();reject(Error(e?.message||'The route planner could not start'))};
   const init=e=>{
    const m=e.data;
    if(m?.kind==='ready'){clean();resolve()}
    else if(m?.kind==='error')fail(m);
   };
   worker.addEventListener('error',fail,{once:true});
   worker.addEventListener('message',init);
   worker.postMessage({kind:'init',pals:pals.map(({id,name,breeding})=>({id,name,breeding})),rules,eligible:model.eligible});
  });
 })().catch(e=>{worker?.terminate();worker=null;workerReady=null;throw e});
 return workerReady;
}
function plan(ownedIds,targetId){
 const req=++requestId;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{
   clean();worker?.terminate();workerReady=null;worker=null;
   reject(Error('Route search timed out.'));
  },12000);
  const clean=()=>{clearTimeout(timer);worker?.removeEventListener('message',handle);worker?.removeEventListener('error',fail)};
  const fail=e=>{clean();worker?.terminate();workerReady=null;worker=null;reject(Error(e?.message||'The search stopped.'))};
  const handle=e=>{
   const m=e.data;if(m?.requestId!==req)return;
   if(m.kind==='error'){clean();reject(Error(m.message||'The search stopped.'))}
   else if(m.kind==='result'){clean();resolve(m)}
  };
  worker.addEventListener('message',handle);
  worker.addEventListener('error',fail,{once:true});
  worker.postMessage({kind:'plan',requestId:req,ownedIds,targetId});
 });
}
function show(r,target,selectedOwned){
 $('steps').replaceChildren();
 $('result-note').hidden=true;
 if(r.status==='owned'){$('summary').textContent=target.name+' is already in your starting list.';return}
 if(r.status==='unreachable'||r.status==='limit'){
  $('summary').textContent=r.status==='limit'?'No route found within the search limit.':'No verified route to '+target.name+' from these '+words(selectedOwned,'Pal')+'. Add other Pals you own and try again.';
  return;
 }
 if(r.status!=='found'||!Array.isArray(r.steps))throw Error('Unexpected planner result');
 $('summary').textContent=target.name+' · '+words(r.depth,'generation')+' · '+words(r.steps.length,'breeding step');
 const format=(id,g)=>{const p=palById.get(id)?.name||id;return g?p+' ('+g.toLowerCase()+')':p};
 for(const step of r.steps){
  const li=document.createElement('li'),meta=document.createElement('p'),pair=document.createElement('p'),child=document.createElement('span');
  meta.className='step-meta';meta.textContent='Generation '+step.generation+' · '+(step.kind==='special'?'Special recipe':'Ordinary prediction');
  pair.textContent=format(step.parentAId,step.genderA)+' + '+format(step.parentBId,step.genderB)+' → ';
  child.className='step-result';child.textContent=format(step.childId);pair.append(child);
  li.append(meta,pair);$('steps').append(li);
 }
 $('result-note').hidden=false;
 $('result-note').textContent='Generation count assumes compatible parents are available. You may need to hatch extras to get the right sex or a second copy. This route is not a guarantee of minimum eggs.';
}
$('route-form').addEventListener('submit',async ev=>{
 ev.preventDefault();if(busy||!initialized)return;
 const target=getPal($('target-input'));
 if(!target){say('Choose a target Pal name from the suggestions.');$('target-input').focus();return}
 if(!roster.size){say('Add at least one Pal you own, or start with a preset.');$('owned-input').focus();return}
 const owned=[...roster];
 clearResult();busy=true;
 for(const id of readyControls)$(id).disabled=true;
 $('clear-pals').disabled=true;
 $('roster').querySelectorAll('button').forEach(b=>b.disabled=true);
 $('output').setAttribute('aria-busy','true');
 $('summary').textContent='Finding a route to '+target.name+'…';say('');
 try{await ensureWorker();show(await plan(owned,target.id),target,owned.length)}
 catch(e){$('summary').textContent='Couldn’t finish the route. '+e.message+' Try again.'}
 finally{
  busy=false;for(const id of readyControls)$(id).disabled=false;drawRoster();
  $('output').removeAttribute('aria-busy');
  if (matchMedia('(max-width: 750px)').matches) $('output').scrollIntoView({block:'start'});
 }
});
(async()=>{
 try{
  pals=await json('./pals.json');
  if(!Array.isArray(pals)||!pals.length)throw Error('Empty Pal list');
  for(const p of pals){if(typeof p.id!=='string'||typeof p.name!=='string')continue;palById.set(p.id,p);if(!names.has(key(p.name)))names.set(key(p.name),p)}
  $('pal-options').replaceChildren(...[...names.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(p=>{const o=document.createElement('option');o.value=p.name;return o}));
  initialized=true;for(const id of readyControls)$(id).disabled=false;drawRoster();
 }catch(e){say('Pal names couldn’t load. Refresh the page and try again.')}
})();
