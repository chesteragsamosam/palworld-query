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
const readyControls=['special-parents','preset-a','preset-b','owned-input','add-pal','target-input','find-route'];
const say=msg=>{$('notice').textContent=msg};
const getPal=f=>names.get(key(f.value));
function drawRoster(keepPair){
 $('roster').replaceChildren();
 for(const id of [...roster].sort((a,b)=>palById.get(a).name.localeCompare(palById.get(b).name))){
  const p=palById.get(id),li=document.createElement('li'),btn=document.createElement('button'),x=document.createElement('span');
  btn.type='button';btn.setAttribute('aria-label','Remove '+p.name);
  x.textContent='×';x.setAttribute('aria-hidden','true');btn.append(palFace(p,p.name),p.name,x);
  btn.addEventListener('click',()=>{roster.delete(id);clearResult();drawRoster();$('owned-input').focus()});li.append(btn);$('roster').append(li);
 }
 $('roster-count').textContent=roster.size+' selected';
 $('clear-pals').disabled=!roster.size;
 $('find-route').disabled=!initialized||busy;
 refreshParents(false,keepPair);
}
// Three result views: the family tree preview (default), the older network
// graph, and the plain Generation steps list. Each tree canvas has its own Fit.
let viewMode='binary';
const fitPref={'tree-canvas':null,'binary-canvas':null};
function autoFit(canvasId,fitId){
 const canvas=$(canvasId),natural=Number(canvas.querySelector('svg')?.getAttribute('width'));
 if(!(natural>0)||!canvas.clientWidth)return;
 const ratio=canvas.clientWidth/natural;
 const fit=fitPref[canvasId]??(ratio<1&&ratio>=0.74);
 canvas.classList.toggle('is-fit',fit);
 $(fitId).setAttribute('aria-pressed',String(fit));
 $(fitId).textContent=fit?'Actual size':'Fit width';
 $(fitId).hidden=ratio>=1;
}
const fitBoth=()=>{autoFit('tree-canvas','tree-fit');autoFit('binary-canvas','binary-fit')};
new ResizeObserver(fitBoth).observe($('tree-canvas'));
new ResizeObserver(fitBoth).observe($('binary-canvas'));
function centerFamilyRoot(){
 // Target is the top node: put it mid-width and at the top of the viewport.
 const canvas=$('binary-canvas'),svg=canvas.querySelector('svg');
 if(!svg?.btree||!canvas.clientWidth)return;
 canvas.scrollTo(0,0);svg.btree.centreRoot();canvas.scrollTop=0;
}
function switchView(mode){
 viewMode=mode;
 for(const [view,button,panel] of [['binary','view-binary','binary-view'],['graph','view-tree','tree-view'],['steps','view-steps','steps-view']]){
  $(button).setAttribute('aria-pressed',String(mode===view));
  $(panel).hidden=mode!==view;
 }
 fitBoth();
 if(mode==='binary')centerFamilyRoot();
}
$('view-binary').addEventListener('click',()=>switchView('binary'));
$('view-tree').addEventListener('click',()=>switchView('graph'));
$('view-steps').addEventListener('click',()=>switchView('steps'));
$('tree-fit').addEventListener('click',()=>{
 fitPref['tree-canvas']=!$('tree-canvas').classList.contains('is-fit');
 fitBoth();
 $('tree-canvas').scrollTo(0,0);
});
$('binary-fit').addEventListener('click',()=>{
 fitPref['binary-canvas']=!$('binary-canvas').classList.contains('is-fit');
 fitBoth();
 centerFamilyRoot();
});
$('binary-center').addEventListener('click',centerFamilyRoot);
// Every screen starts with the target plus two tiers of parents (at most four
// portraits across) so both immediate parents are visible beside the centred
// target. A fully expanded first view pushed them off screen on desktop for
// broad routes such as Helzephyr. The rest opens per node (+N chips) or all
// at once with the Show all button inside the canvas frame.
const FAMILY_LEVELS=2;
function syncLevels(){
 const svg=$('binary-canvas').querySelector('svg'),b=$('binary-levels');
 if(!svg?.btree||svg.btree.maxDepth<=FAMILY_LEVELS){b.hidden=true;return}
 b.hidden=false;
 const all=svg.btree.allOpen();
 b.textContent=all?'Show '+FAMILY_LEVELS+' tiers':'Show all';
 b.setAttribute('aria-expanded',String(all));
 b.setAttribute('aria-label',all?'Collapse the family tree to the target and '+FAMILY_LEVELS+' tiers of parents':'Show every tier of the family tree');
}
$('binary-levels').addEventListener('click',()=>{
 const svg=$('binary-canvas').querySelector('svg');if(!svg?.btree)return;
 if(svg.btree.allOpen())svg.btree.collapseTo(FAMILY_LEVELS);else svg.btree.expandAll();
 syncLevels();fitBoth();centerFamilyRoot();
});
$('tree-target').addEventListener('click',()=>{
 const canvas=$('tree-canvas'),target=canvas.querySelector('.pedigree-pal.target');
 if(!target)return;
 const a=target.getBoundingClientRect(),b=canvas.getBoundingClientRect();
 canvas.scrollTo(canvas.scrollLeft+a.left-b.left-(b.width-a.width)/2,
   canvas.scrollTop+a.bottom-b.bottom+16);
});
function clearResult(){
 if(busy)return;
 $('summary').textContent='Select your starting Pals and target to see the breeding tree here.';
 $('steps').replaceChildren();$('tree-canvas').replaceChildren();$('binary-canvas').replaceChildren();$('result-views').hidden=true;
 $('result-note').hidden=true;
}
function showTree(result,target){
 const canvas=$('tree-canvas'),family=$('binary-canvas'),label=id=>palById.get(id)?.name||id;
 try {
  canvas.replaceChildren(RouteGraph.render(result.steps,target.id,label,
    description=>{$('tree-selection').textContent=description}));
  $('view-tree').disabled=false;
 } catch {
  canvas.replaceChildren();
  $('view-tree').disabled=true;
 }
 try {
  family.replaceChildren(RouteTree.render(result.steps,target.id,label,
    {onSelect:description=>{$('binary-selection').textContent=description},
     openDepth:FAMILY_LEVELS}));
  $('binary-selection').textContent='Tap a portrait to see its full name.';
  family.querySelector('svg').addEventListener('btree-layout',()=>{syncLevels();fitBoth()});
  $('view-binary').disabled=false;
 } catch {
  family.replaceChildren();
  $('view-binary').disabled=true;
 }
 $('result-views').hidden=false;
 const ok={binary:!$('view-binary').disabled,graph:!$('view-tree').disabled,steps:true};
 switchView(ok[viewMode]?viewMode:ok.binary?'binary':ok.graph?'graph':'steps');
 syncLevels();
 canvas.scrollTo(0,0);
 // Re-centre once layout and auto-fit have settled (fonts, scrollbars).
 if(viewMode==='binary')requestAnimationFrame(()=>{fitBoth();centerFamilyRoot()});
}
function addOwned(){
 const field=$('owned-input'), pal=getPal(field);
 if(!pal){say(field.value.trim()?'Choose a Pal name from the suggestions.':'Type the name of a Pal first.');return}
 if(roster.has(pal.id)){say(pal.name+' is already in your list.');return}
 roster.add(pal.id);field.value='';clearResult();drawRoster();say(pal.name+' added.');field.focus();
}
$('add-pal').addEventListener('click',addOwned);
$('owned-input').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();addOwned()}});
$('target-input').addEventListener('input',()=>{clearResult();if(!busy)say('');refreshParents(true)});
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
  worker=new Worker('./route-worker.js?v=parents-1'); // worker unchanged: keep its precached URL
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
function plan(ownedIds,targetId,kind='plan'){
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
  worker.postMessage({kind,requestId:req,ownedIds,targetId});
 });
}
function palFace(pal,name,gender){
 const face=document.createElement('span'),fallback=document.createElement('span');
 face.className='step-face';fallback.className='step-initials';
 fallback.textContent=Array.from(name).slice(0,2).join('').toUpperCase();
 face.append(fallback);
 const url=pal&&globalThis.RouteGraph?.portraitUrl(name);
 if(url){
  const image=document.createElement('img');image.alt='';image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';
  image.addEventListener('load',()=>{fallback.hidden=true},{once:true});
  image.addEventListener('error',()=>image.remove(),{once:true});
  image.src=url;face.append(image);
 }
 if(gender){
  const mark=document.createElement('span'),male=/^m/i.test(gender);
  mark.className='sex-mark '+(male?'m':'f');mark.setAttribute('aria-hidden','true');
  mark.textContent=(male?'♂':'♀')+'︎';face.append(mark);
 }
 return face;
}
function stepPal(id,gender,disclosure,child=false){
 const pal=palById.get(id),name=pal?.name||id;
 const full=name+(gender?' ('+gender.toLowerCase()+')':'');
 const button=document.createElement('button'),face=palFace(pal,name,gender),tag=document.createElement('span');
 button.type='button';button.className='step-pal'+(child?' step-pal-child':'');
 button.title=full;button.setAttribute('aria-label',full);
 button.addEventListener('click',()=>{disclosure.hidden=false;disclosure.textContent=full});
 tag.className='step-tag';tag.textContent=globalThis.RouteGraph?.shortTag(name)??name;
 button.append(face,tag);
 return button;
}
const parentPanel=$('parent-panel'), parentList=$('parent-list'), pageSize=4;
let parentRevision=0, pairs=[], page=0;
const specialPair=p=>p.kind==='special'||p.specialA||p.specialB;
function parentButton(id,gender,special,pair){
 const pal=palById.get(id),selected=roster.has(id);
 const btn=document.createElement('button'),label=document.createElement('span'),action=document.createElement('small');
 btn.type='button';btn.className='parent-choice';
 const full=pal.name+(gender?' ('+gender.toLowerCase()+')':'');
 label.textContent=pal.name+(special?' *':'');
 action.textContent=(gender?gender+' / ':'')+(selected?'Selected':'+ Add');
 btn.setAttribute('aria-label',(selected?'Selected: ':'Add ')+full+(special?', unique parent':''));
 btn.disabled=selected;
 btn.append(palFace(pal,pal.name,gender),label,action);
 btn.addEventListener('click',()=>{
  if(busy||roster.has(id))return;
  roster.add(id);clearResult();drawRoster(pair);say(pal.name+' added.');
 });
 return btn;
}
function drawPairs(keepPair){
 const rows=$('special-only').checked?pairs.filter(specialPair):pairs;
 const pages=Math.ceil(rows.length/pageSize);
 // Keep the partner visible when a tap reorders the results across pages.
 const index=keepPair?rows.findIndex(p=>p.parentAId===keepPair.parentAId&&p.parentBId===keepPair.parentBId):-1;
 if(index>=0)page=Math.floor(index/pageSize);
 page=Math.min(page,Math.max(0,pages-1));
 parentList.replaceChildren();
 for(const p of rows.slice(page*pageSize,(page+1)*pageSize)){
  const li=document.createElement('li'),meta=document.createElement('small');
  meta.textContent=(p.kind==='special'?'Special recipe':'Ordinary prediction')+' / '+
    (p.missing? p.missing+' to add':'Both selected');
  li.append(meta,parentButton(p.parentAId,p.genderA,p.specialA,p),stepOperator('+'),parentButton(p.parentBId,p.genderB,p.specialB,p));
  parentList.append(li);
 }
 if(index>=0){
  const partner=parentList.children[index%pageSize].querySelector('button:not(:disabled)');
  (partner||$('find-route')).focus({preventScroll:true});
 }
 $('pair-nav').hidden=pages<=1;
 $('prev-pairs').disabled=page===0;
 $('next-pairs').disabled=page+1>=pages;
 $('pair-page').textContent=pages?(page+1)+' / '+pages:'';
}
async function refreshParents(reset=false,keepPair){
 const revision=++parentRevision;
 if(parentPanel.hidden||busy)return;
 const target=getPal($('target-input')),hint=$('parent-hint');
 if(reset){page=0;$('special-only').checked=false}
 $('parent-title').textContent=target?'Parents for '+target.name:'Special parents';
 $('special-filter').hidden=true;
 pairs=[];drawPairs();
 if(!target){hint.textContent='Pick a target above to see which parents you can add.';return}
 if(roster.has(target.id)){hint.textContent='Already selected. Remove '+target.name+' from Starting Pals to plan a route.';return}
 hint.textContent='Checking direct pairs...';
 try{
  await ensureWorker();
  if(revision!==parentRevision)return;
  const result=await plan([...roster],target.id,'parents');
  if(revision!==parentRevision)return;
  pairs=result.pairs;
  if(!pairs.length){
   hint.textContent=result.requiresTarget?'The only known pairs already need '+target.name+'. Get one outside breeding first.':'No verified direct pair. Try another target or check the Pal Database.';
   return;
  }
  const special=pairs.filter(specialPair).length;
  $('special-filter').hidden=!special||special===pairs.length;
  if(!special)$('special-only').checked=false;
  hint.textContent=words(pairs.length,'direct pair')+'. Add only Pals you own. '+
   (pairs[0].missing===0?'You have a one-generation pair. ':pairs[0].missing===1?'One more parent can make this a single generation. ':'')+
   (pairs.some(p=>p.specialA||p.specialB)?'* Unique: not in the ordinary egg pool.':'');
  drawPairs(keepPair);
 }catch{
  if(revision===parentRevision)hint.textContent='Could not load pairs. Close and reopen Special parents to retry.';
 }
}
function toggleParents(){
 parentPanel.hidden=!parentPanel.hidden;
 $('special-parents').setAttribute('aria-expanded',String(!parentPanel.hidden));
 refreshParents(true);
 if(parentPanel.hidden){$('special-parents').focus();return}
 if(!getPal($('target-input')))$('target-input').focus({preventScroll:true});
 $('finish').scrollIntoView({block:'start'});
}
$('special-parents').addEventListener('click',toggleParents);
$('hide-parents').addEventListener('click',toggleParents);
$('special-only').addEventListener('change',()=>{page=0;drawPairs()});
$('prev-pairs').addEventListener('click',()=>{page--;drawPairs()});
$('next-pairs').addEventListener('click',()=>{page++;drawPairs()});
function stepOperator(text){
 const el=document.createElement('span');el.className='step-operator';el.textContent=text;el.setAttribute('aria-hidden','true');return el;
}
function show(r,target,selectedOwned){
 $('steps').replaceChildren();
 $('result-note').hidden=true;
 if(r.status==='owned'){$('summary').textContent=target.name+' is already in your starting list.';showTree({steps:[]},target);
 const li=document.createElement("li");li.textContent="No breeding needed.";$("steps").append(li);return}
 if(r.status==='unreachable'||r.status==='limit'){
  $('summary').textContent=r.status==='limit'?'No route found within the search limit.':'No verified route to '+target.name+' from these '+words(selectedOwned,'Pal')+'. Add other Pals you own and try again.';
  return;
 }
 if(r.status!=='found'||!Array.isArray(r.steps))throw Error('Unexpected planner result');
 $('summary').textContent=target.name+' · '+words(r.depth,'generation')+' · '+words(r.steps.length,'breeding step');
 showTree(r,target);
 const format=(id,g)=>{const p=palById.get(id)?.name||id;return g?p+' ('+g.toLowerCase()+')':p};
 for(const step of r.steps){
  const li=document.createElement('li'),meta=document.createElement('p'),pair=document.createElement('div'),disclosure=document.createElement('p');
  if(step.kind==='special')li.className='special';
  meta.className='step-meta';meta.textContent='Generation '+step.generation+' \u00b7 '+(step.kind==='special'?'Special recipe':'Ordinary prediction');
  pair.className='step-portrait-row';pair.setAttribute('role','group');
  pair.setAttribute('aria-label',format(step.parentAId,step.genderA)+' + '+format(step.parentBId,step.genderB)+' \u2192 '+format(step.childId));
  disclosure.className='step-disclosure';disclosure.setAttribute('role','status');disclosure.hidden=true;
  pair.append(stepPal(step.parentAId,step.genderA,disclosure),stepOperator('+'),stepPal(step.parentBId,step.genderB,disclosure),
   stepOperator('\u2192'),stepPal(step.childId,null,disclosure,true));
  li.append(meta,pair,disclosure);$('steps').append(li);
 }
 $('result-note').hidden=false;
 $('result-note').textContent='Fewest generations from your selected Pals, assuming compatible parents. Extra eggs may be needed for the right sex or a second copy.';
}
$('route-form').addEventListener('submit',async ev=>{
 ev.preventDefault();if(busy||!initialized)return;
 const target=getPal($('target-input'));
 if(!target){say('Choose a target Pal name from the suggestions.');$('target-input').focus();return}
 if(!roster.size){say('Add at least one Pal you own, or start with a preset.');$('owned-input').focus();return}
 const owned=[...roster];
 clearResult();busy=true;parentRevision++;
 $('parent-panel').inert=true;
 for(const id of readyControls)$(id).disabled=true;
 $('clear-pals').disabled=true;
 $('roster').querySelectorAll('button').forEach(b=>b.disabled=true);
 $('output').setAttribute('aria-busy','true');
 $('summary').textContent='Finding a route to '+target.name+'…';say('');
 try{await ensureWorker();show(await plan(owned,target.id),target,owned.length)}
 catch(e){$('summary').textContent='Couldn’t finish the route. '+e.message+' Try again.'}
 finally{
  $('parent-panel').inert=false;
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
  const requested=new URL(location.href).searchParams.get('target');
  const requestedPal=requested&&names.get(key(requested));
  if(requestedPal)$('target-input').value=requestedPal.name;
  initialized=true;for(const id of readyControls)$(id).disabled=false;drawRoster();
 }catch(e){say('Pal names couldn’t load. Refresh the page and try again.')}
})();
