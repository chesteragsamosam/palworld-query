import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve, join} from 'node:path';
import {parseArgs} from 'node:util';

const rec = o => !!o && typeof o === 'object' && !Array.isArray(o);
const fold = x => typeof x === 'string' ? x.trim().toLowerCase() : '';
const tail = x => typeof x === 'string' ? x.trim().split('::').at(-1) : null;
const int = v => Number.isSafeInteger(v) && v >= 0;
const count = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const pct = v => count(v) && v <= 100;
const bool = v => typeof v === 'boolean';
const properName = v => typeof v === 'string' && !!v.trim() && v.length <= 160 &&
  !/[<>\u0000-\u001f]/u.test(v) && !/^en[_ ]text$/i.test(v.trim());
const safeId = v => typeof v === 'string' && /^[A-Za-z0-9_]+$/u.test(v);
const sha = s => createHash('sha256').update(s).digest('hex');
const json = obj => JSON.stringify(obj, null, 2) + '\n';
const sortedEntries = m => [...m].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);

// Import only independently established field spellings (FModel exports).
const scalar = {
  stats: {Hp:'hp', MeleeAttack:'meleeAttack', ShotAttack:'rangedAttack', Defense:'defense',
    Support:'support', CraftSpeed:'craftSpeed', Stamina:'stamina'},
  work: Object.fromEntries(Object.entries({
    EmitFlame:'kindling', Watering:'watering', Seeding:'planting', GenerateElectricity:'electricity',
    Handcraft:'handiwork', Collection:'gathering', Deforest:'lumbering', Mining:'mining',
    ProductMedicine:'medicine', Cool:'cooling', Transport:'transporting', MonsterFarm:'farming'
  }).map(([k,v])=>['WorkSuitability_'+k,v])),
};
const breedingFields={CombiRank:['combiRank',v=>int(v)&&v>0], CombiDuplicatePriority:['duplicatePriority',int], IgnoreCombi:['ignoreCombi',bool]};
const elements = {
  Normal:'Neutral', Leaf:'Grass', Earth:'Ground', Electricity:'Electric',
  Fire:'Fire', Water:'Water', Dark:'Dark', Dragon:'Dragon', Ice:'Ice', None:null,
};

function canonical(entries, label, validKey=safeId) {
  const index = new Map();
  for (const [key,value] of entries) {
    if (!validKey(key) || index.has(fold(key)) || !rec(value)) {
      throw Error(label + ': invalid or duplicate identity ' + String(key));
    }
    index.set(fold(key), {key,value});
  }
  return index;
}
function table(from,label) {
  const exports = (Array.isArray(from) ? from : [from]).filter(x=>rec(x?.Rows) && Object.keys(x.Rows).length);
  if (exports.length !== 1) throw Error(label + ': expected one nonempty FModel export with Rows.');
  // FModel row names may contain literal punctuation (e.g. PASSIVE_CraftSpeed*3).
  // They are lookup keys only; every exposed normalized Pal/skill/item ID stays strict.
  return canonical(Object.entries(exports[0].Rows), label, properName);
}
function normalized(raw,label) {
  if(!Array.isArray(raw)) throw Error(label + ': expected an array.');
  return canonical(raw.map(r=>[r?.id,r]),label);
}
const getId = (index,x) => index.get(fold(x))?.key;

function comboKey(a,b) {
  return JSON.stringify(a < b ? [a,b] : [b,a]);
}
function comboPair(row) {return comboKey(row.parentTribeA,row.parentTribeB)}
function orientMatches(row,male) {
  const first = male===row.parentTribeA;
  return (!row.parentGenderA||row.parentGenderA===(first?'Male':'Female')) &&
    (!row.parentGenderB||row.parentGenderB===(first?'Female':'Male'));
}
function conflicts(rows) {
  return [...new Set(rows.flatMap(r=>[r.parentTribeA,r.parentTribeB]))].some(male=>
    new Set(rows.filter(r=>orientMatches(r,male)).map(r=>r.childCharacterId)).size>1
  );
}
function gender(v) {
  const g=fold(tail(v));
  if (g==='male') return 'Male';
  if (g==='female') return 'Female';
  return g==='none'||g==='' ? null : undefined;
}
function combo(a,b,c,ga,gb) {
  if (a>b || (a===b && ga==='Female')) [a,b,ga,gb]=[b,a,gb,ga];
  // If one sex is explicit the other is necessarily opposite.
  if (ga&&!gb) gb=ga==='Female'?'Male':'Female';
  if (gb&&!ga) ga=gb==='Female'?'Male':'Female';
  return {parentTribeA:a,parentTribeB:b,childCharacterId:c,...(ga?{parentGenderA:ga}:{}),...(gb?{parentGenderB:gb}:{})};
}
function selfDuplicate(row) {
  return row.parentTribeA===row.parentTribeB && row.parentGenderA && row.parentGenderB;
}
function groupRows(rows) {
  const out=new Map();
  for (const row of rows) {
    const k=comboPair(row), list=out.get(k)??[];
    list.push(row);
    out.set(k,list);
  }
  return out;
}

function buildCombos(baseline,raw,monsters,catalog,note) {
  if (!Array.isArray(baseline)) throw Error('Provide --base-combos alongside --combos.');
  const tribeIds=new Map();
  for (const [k,{value}] of monsters) {
    const tribe=fold(tail(value.Tribe));
    if (!catalog.has(k) || !tribe || /^\d+$/.test(tribe)) continue;
    const ids=tribeIds.get(tribe)??new Set();
    ids.add(catalog.get(k).key);
    tribeIds.set(tribe,ids);
  }
  function parent(v) {
    const t=fold(tail(v));
    if (/^\d+$/.test(t)) return null;
    const ids=tribeIds.get(t);
    return ids?.size===1?[...ids][0]:null; // no display-name or best-effort join
  }
  const original=[], knownKeys=new Set();
  for (const r of baseline) {
    const a=getId(catalog,r.parentTribeA),b=getId(catalog,r.parentTribeB),c=getId(catalog,r.childCharacterId);
    const ga=gender(r.parentGenderA),gb=gender(r.parentGenderB);
    if(!a||!b||!c||ga===undefined||gb===undefined||ga&&ga===gb) throw Error('Invalid baseline combo; resolve it before importing.');
    const key=JSON.stringify(combo(a,b,c,ga,gb));
    if (knownKeys.has(key)) {note('duplicate-baseline-combo',comboPair(r));continue}
    knownKeys.add(key);original.push(r); // preserve row orientation and metadata
  }
  const existing=groupRows(original.map(r=>combo(
    getId(catalog,r.parentTribeA),getId(catalog,r.parentTribeB),getId(catalog,r.childCharacterId),
    gender(r.parentGenderA),gender(r.parentGenderB)
  )));
  for (const [k,rows] of existing) if(conflicts(rows)) throw Error('Conflicting baseline combos for '+k);
  const offered=[];
  for (const [, {key,value:r}] of sortedEntries(table(raw,'combos'))) {
    const a=parent(r.ParentTribeA),b=parent(r.ParentTribeB),c=getId(catalog,r.ChildCharacterID);
    const ga=gender(r.ParentGenderA),gb=gender(r.ParentGenderB);
    if (!a||!b||!c) {note('unresolved-source-combo',key);continue}
    if (!Object.hasOwn(r,'ParentGenderA') || !Object.hasOwn(r,'ParentGenderB') ||
        !fold(tail(r.ParentGenderA)) || !fold(tail(r.ParentGenderB)) ||
        ga===undefined || gb===undefined || ga&&ga===gb) {note('unknown-source-combo-sex',key);continue}
    const row=combo(a,b,c,ga,gb);
    if (selfDuplicate(row)) {note('same-species-qualified-combo',key);continue}
    offered.push(row);
  }
  const appended=[];
  for (const [k,rows] of sortedEntries(groupRows(offered))) {
    const prior=existing.get(k)??[];
    if (conflicts(prior.concat(rows))) {note('conflicting-source-combo',k);continue}
    for (const row of rows) {
      const key=JSON.stringify(row);
      if (knownKeys.has(key)) continue;
      knownKeys.add(key);appended.push(row);
    }
  }
  return {data:original.concat(appended),added:appended.length,duplicates:baseline.length-original.length};
}

function englishLookup(file,label) {
  const rows=table(file,label);
  return id=>{
    const text=rows.get(fold(id))?.value?.TextData;
    // This has already been scoped to an English-localized export by the caller.
    return properName(text?.LocalizedString)?text.LocalizedString.trim()
      : properName(text?.SourceString)?text.SourceString.trim():null;
  };
}
function learnsets(waza,learnset,catalog,resolveName,note) {
  const skillTable = new Map();
  for (const [, {value:r}] of table(waza,'Waza stats')) {
    const id=tail(r.WazaType),k=fold(id);
    if (!safeId(id)||k==='none') continue;
    if (skillTable.has(k)) throw Error('Duplicate WazaType: '+id);
    skillTable.set(k,{id,r});
  }
  const byPal=new Map();
  for (const [, {value:r}] of table(learnset,'learnset')) {
    const k=fold(tail(r.PalId));
    // Do not join by RowName or drop GYM_, BOSS_ or any other prefix.
    if (!catalog.has(k)) continue;
    const list=byPal.get(k)??[];
    list.push(r);
    byPal.set(k,list);
  }
  return p=>{
    const rows=byPal.get(fold(p.id))??[];
    if(!rows.length) {note('no-exact-learnset',p.id);return null}
    const existing=p.activeSkills??[];
    const fields=new Map(),learned=new Set();
    let complete=true;
    for (const row of rows) {
      const sk=fold(tail(row.WazaID));
      const def=skillTable.get(sk);
      if (def?.r.DisabledData===true||sk==='none') continue;
      const level=row.Level,key=JSON.stringify([sk,level]),r=def?.r;
      const e=tail(r?.Element),cat=tail(r?.Category);
      if (!r||r.DisabledData!==false||!int(level)||!count(r.DisplayPower)||!count(r.CoolTime)||
          !count(r.MaxRange)||!Object.hasOwn(elements,e)||!elements[e]||!['Melee','Shot'].includes(cat)) {
        note('unvalidated-learnset-row',p.id+'/'+(def?.id??sk));complete=false;continue;
      }
      if (learned.has(key)) {note('duplicate-learnset-row',p.id+'/'+def.id+'/'+level);continue}
      learned.add(key);
      const sameSkill=existing.find(x=>fold(x.id)===sk);
      const name=resolveName?.('ACTION_SKILL_'+def.id)??sameSkill?.name;
      if (!properName(name)) {note('missing-skill-name',p.id+'/'+def.id);complete=false;continue}
      fields.set(key,{...(sameSkill??{}),id:sameSkill?.id??def.id,name:name.trim(),level,
        power:r.DisplayPower,cooldown:r.CoolTime,range:r.MaxRange,element:elements[e],category:cat});
    }
    const ordered=[...fields].sort(([a,x],[b,y])=>x.level-y.level||(a<b?-1:a>b?1:0));
    if (complete&&resolveName&&ordered.length) return ordered.map(([,v])=>v);
    // In a partial extract preserve the existing list and update only exact
    // ID+level matches. Never equate an unresolved skill with an empty list.
    return existing.length?existing.map(x=>fields.get(JSON.stringify([fold(x.id),x.level]))??x):null;
  };
}
function drops(dropTable,itemNames,catalog,note) {
  const label=englishLookup(itemNames,'English item names'),byPal=new Map();
  for (const [, {value:r}] of table(dropTable,'drop table')) {
    const k=fold(tail(r.CharacterId));
    // The base row is Level 0; no area-specific / BOSS / conditional slots.
    if (!catalog.has(k)||r.Level!==0) continue;
    const list=byPal.get(k)??[];
    list.push(r);
    byPal.set(k,list);
  }
  return p=>{
    const rows=byPal.get(fold(p.id))??[];
    if(rows.length!==1) {
      note(rows.length?'nonunique-base-drop-table':'no-exact-base-drops',p.id);return null;
    }
    const next=[],r=rows[0];
    for(let i=1;i<=10;i++){
      const id=tail(r['ItemId'+i]);
      if(!id||fold(id)==='none') continue;
      const rate=r['Rate'+i],min=r['min'+i],max=r['Max'+i];
      const existing=p.drops?.find(d=>fold(d.itemId)===fold(id));
      const name=label('ITEM_NAME_'+id)??existing?.name;
      if (!safeId(id)||!properName(name)||!pct(rate)||!int(min)||!int(max)||min>max) {
        note('unvalidated-base-drop-slot',p.id+'/'+i);return null;
      }
      next.push({itemId:existing?.itemId??id,name,rate,min,max});
    }
    if (!next.length) note('empty-base-drop-table',p.id);
    return next.length?next:null;
  };
}

export function prepare({base, monsters, names, baseCombos, combos, details, ordinary, waza, learnset, skillNames, dropTable, itemNames, build, hashes={}}) {
  if(!/^[0-9]+$/.test(build??'')) throw Error('--build must be a Steam build ID.');
  const catalog=normalized(base,'pals.json');
  if (!catalog.size) throw Error('Empty base roster.');
  const raw=table(monsters,'monster'),en=table(names,'English names');
  const extracted=details===undefined?new Map():normalized(details,'reviewed detail rows');
  const canSync=ordinary!==undefined;
  let eligibility;
  if(canSync) {
    if (!rec(ordinary)||String(ordinary.steamBuild)!==build||
        !properName(ordinary.basis)||!Array.isArray(ordinary.eligible)||!ordinary.eligible.length) {
      throw Error('Refreshed ordinary model needs this Steam build, a provenance basis, and nonempty eligible list.');
    }
    eligibility=normalized(ordinary.eligible,'reviewed ordinary eligibility');
    for (const [k, {value:v}] of eligibility)
      if (!catalog.has(k)||!(int(v.rank)&&v.rank>0)||!int(v.priority)) throw Error('Invalid ordinary entry: '+v.id);
  }
  const changeList=[],warnings={}, counts={matched:0, base:base.length, monsterRows:raw.size, nameRows:en.size};
  const note=(code,id)=>{(warnings[code]??=[]).push(id)};
  const locale=k=>{
    const s=en.get(fold(k))?.value?.TextData?.LocalizedString;
    return properName(s)?s.trim():null;
  };
  const english=(ref,r)=>locale(r.OverrideNameTextID)??locale('PAL_NAME_'+ref);
  for (const [k,{key,value:r}] of raw) {
    if (!catalog.has(k)&&int(r.ZukanIndex)&&r.ZukanIndex>0&&english(key,r)) note('unreviewed-dex-row',key);
  }
  for (const [k,{key}] of extracted) if(!catalog.has(k)) note('unknown-detail-id',key);
  if ((waza===undefined)!==(learnset===undefined)) throw Error('Provide both Waza stats and learnset tables.');
  if ((dropTable===undefined)!==(itemNames===undefined)) throw Error('Provide both drop and English item name tables.');
  const resolveSkills=skillNames===undefined?null:englishLookup(skillNames,'English skill names');
  const extractSkills=waza===undefined?null:learnsets(waza,learnset,catalog,resolveSkills,note);
  const extractDrops=dropTable===undefined?null:drops(dropTable,itemNames,catalog,note);

  const pals=base.map(p=>{
    const found=raw.get(fold(p.id));
    if(!found){note('pal-missing-in-source',p.id);return p}
    counts.matched++;
    const {key:ref,value:r}=found,out={...p};
    if(ref!==p.id) note('matched-case-variant',p.id+' ↔ '+ref);
    function set(path,value) {
      const parts=path.split('.');
      let node=out;
      for(const k of parts.slice(0,-1)) {node[k]=rec(node[k])?{...node[k]}:{};node=node[k]}
      const k=parts.at(-1);
      if(JSON.stringify(node[k])===JSON.stringify(value)) return;
      node[k]=value;
      changeList.push({id:p.id,path});
    }
    function update(src,path,check,{required=false}={}) {
      if(!Object.hasOwn(r,src)) {if(required) note('missing-'+src,p.id);return}
      if(!check(r[src])) {note('invalid-'+src,p.id);return}
      set(path,r[src]);
    }
    const name=english(ref,r);
    if(name) set('name',name);
    else note('missing-english-name',p.id);
    for(const [prefix,spec] of Object.entries(scalar)){
      for(const [src,dest] of Object.entries(spec)){
        update(src,prefix+'.'+dest,int,{required:['Hp','MeleeAttack','ShotAttack','Defense','WorkSuitability_Mining'].includes(src)});
      }
    }
    update('ZukanIndex','paldexNumber',v=>int(v)&&v>0);
    if(Object.hasOwn(r,'ZukanIndexSuffix')) {
      const suffix=r.ZukanIndexSuffix;
      if (suffix==='None'||suffix==='') set('paldexSuffix',null);
      else if(typeof suffix==='string'&&/^[A-Z]+$/.test(suffix)) set('paldexSuffix',suffix);
      else note('unverified-dex-suffix',p.id);
    }
    for(const [src,[dest,check]] of Object.entries(breedingFields)){
      if(!Object.hasOwn(r,src)) {note('missing-'+src,p.id);continue}
      if(!check(r[src])) {note('invalid-'+src,p.id);continue}
      if(r[src]!==p.breeding?.[dest]&&!canSync) {note('breeding-model-refresh-needed:'+src,p.id);continue}
      set('breeding.'+dest,r[src]);
    }
    if (Object.hasOwn(r,'IsBoss') && bool(r.IsBoss)) {
      if (!canSync && p.isBoss!==undefined && p.isBoss!==r.IsBoss) note('breeding-model-refresh-needed:IsBoss',p.id);
      else if (canSync || r.IsBoss===false) set('isBoss',r.IsBoss);
      else note('breeding-model-refresh-needed:IsBoss',p.id);
    }
    if(Object.hasOwn(r,'ElementType1')&&Object.hasOwn(r,'ElementType2')) {
      const e1=tail(r.ElementType1),e2=tail(r.ElementType2);
      if (Object.hasOwn(elements,e1)&&Object.hasOwn(elements,e2)) {
        set('elements',[...new Set([elements[e1],elements[e2]].filter(Boolean))]);
        if(!out.elements.length) note('explicitly-empty-elements',p.id);
      } else note('unknown-element',p.id);
    } else if (!p.elements?.length) note('no-verified-elements',p.id);
    const detail=extracted.get(fold(p.id))?.value;
    if(detail) applyDetails(p,detail,set,note);
    if(extractSkills&&!Object.hasOwn(detail??{},'activeSkills')) {
      const active=extractSkills(out);
      if(active) set('activeSkills',active);
    }
    if(resolveSkills&&!Object.hasOwn(detail??{},'partnerSkill')) {
      const name=resolveSkills(r.OverridePartnerSkillNameTextID)??resolveSkills('PARTNERSKILL_'+ref);
      if (name) applyDetails(out,{partnerSkill:{name}},set,note);
      else if(!out.partnerSkill?.name) note('unknown-partner-skill',out.id);
    }
    if(extractDrops&&!Object.hasOwn(detail??{},'drops')) {
      const facts=extractDrops(out);
      if(facts) applyDetails(out,{drops:facts},set,note);
    }
    return out;
  });
  const namesToIds=new Map();
  for (const p of pals) {
    const k=fold(p.name), previous=namesToIds.get(k);
    if (!properName(p.name)||previous) throw Error('Ambiguous Pal name; review '+p.id+' and '+(previous??'(empty)')+'.');
    namesToIds.set(k,p.id);
  }
  if (canSync) {
    const next=normalized(pals,'pals.json candidate');
    for(const [k,{value:e}] of eligibility) {
      const p=next.get(k).value;
      if (e.id!==p.id||p.breeding?.combiRank!==e.rank||p.breeding?.duplicatePriority!==e.priority||
        p.breeding?.ignoreCombi!==false||p.isBoss!==false) throw Error('Ordinary model inconsistent with candidate: '+e.id);
    }
  }
  const combo=combos===undefined?null:buildCombos(baseCombos,combos,raw,catalog,note);
  const files={'pals.json':pals,...(combo?{'combis.json':combo.data}:{}),...(canSync?{'ordinary-breeding.json':ordinary}:{})};
  const report={status:Object.keys(warnings).length?'review-required':'clean',
    source:{steamBuild:build,inputSha256:hashes}, outputSha256:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,sha(json(v))])),
    counts:{...counts,changedFields:changeList.length,combosAdded:combo?.added??0,duplicateCombosRemoved:combo?.duplicates??0},
    warnings:Object.fromEntries(Object.entries(warnings).map(([k,v])=>[k,{count:v.length,examples:v.slice(0,10)}])),
    coverage:{missingPortrait:pals.filter(p=>!p.icon).length,missingPartnerSkill:pals.filter(p=>!p.partnerSkill?.name).length,
      missingActiveSkills:pals.filter(p=>!p.activeSkills?.length).length,missingDropData:pals.filter(p=>!p.drops?.length).length,
      missingSpawnData:pals.filter(p=>!p.spawnLocations).length,emptyElements:pals.filter(p=>!p.elements?.length).length},
    changes:changeList};
  return {files,report};
}

function applyDetails(p, d, set, note) {
  // Reviewed detail records are factual only. Preserve existing localized
  // descriptions/icons for the same skill; never add prose or game assets.
  const validElement=x=>x!==null&&typeof x==='string'&&Object.values(elements).includes(x);
  if (Object.hasOwn(d,'partnerSkill')) {
    const name=d.partnerSkill?.name;
    if (!properName(name)) note('invalid-partner-skill',p.id);
    else if(!p.partnerSkill?.name) set('partnerSkill',{name:name.trim()});
    else if(fold(p.partnerSkill.name)!==fold(name)) note('partner-name-differs',p.id);
  }
  for(const option of ['activeSkills','drops']) {
    if(!Object.hasOwn(d,option)) continue;
    const skills=option==='activeSkills';
    const field=skills?'id':'itemId';
    const supplied=d[option];
    const valid=r=>rec(r)&&safeId(r[field])&&properName(r.name)&&(skills?
      int(r.level)&&count(r.power)&&count(r.cooldown)&&validElement(r.element)
      :pct(r.rate)&&int(r.min)&&int(r.max)&&r.max>=r.min);
    if(!Array.isArray(supplied)||!supplied.length||supplied.some(r=>!valid(r))) {
      note('invalid-'+option,p.id);continue;
    }
    const previous=p[option]??[];
    const identity=r=>JSON.stringify(skills?[fold(r[field]),r.level]:[fold(r[field])]);
    const extra=new Set();
    if(supplied.some(r=>{const key=identity(r);if(extra.has(key))return true;extra.add(key);return false})) {
      note('duplicate-detail-'+option,p.id);continue;
    }
    if (previous.some(r=>!extra.has(identity(r)))) {note('incomplete-detail-'+option,p.id);continue}
    const candidate=supplied.map(r=>{
      const old=previous.find(x=>identity(x)===identity(r));
      const keep=old?{...old}:{};
      if(skills) {
        return {...keep,id:old?.id??r.id,name:r.name.trim(),level:r.level,power:r.power,cooldown:r.cooldown,element:r.element,
          ...(count(r.range)?{range:r.range}:{}),...(['Melee','Shot'].includes(r.category)?{category:r.category}:{})};
      }
      return {...keep,itemId:old?.itemId??r.itemId,name:r.name.trim(),min:r.min,max:r.max,rate:r.rate};
    });
    set(option,candidate);
  }
}

function main(args) {
  const opts=['base','monsters','names','build','combos','base-combos','ordinary','details','waza','learnset','skill-names','drop-table','item-names','manifest','stage'];
  const {values:v}=parseArgs({args, options:{
    ...Object.fromEntries(opts.map(k=>[k,{type:'string'}])),
    'accept-warnings':{type:'boolean'},help:{type:'boolean'}
  }});
  if (v.help) return console.log('See README for source and staging conventions. Required: --base --monsters --names --build. Dry run by default.');
  for (const k of ['base','monsters','names','build']) if(!v[k]) throw Error('Provide --'+k);
  if(!!v.combos!==!!v['base-combos']) throw Error('--combos and --base-combos must be supplied together.');
  const hashes={};
  function load(k) {
    if(!v[k]) return;
    const raw=readFileSync(v[k]);
    if (k!=='manifest') hashes[k]=sha(raw);
    return JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,''));
  }
  const inputs={base:load('base'),monsters:load('monsters'),names:load('names'),
    baseCombos:load('base-combos'),combos:load('combos'),ordinary:load('ordinary'),details:load('details'),
    waza:load('waza'),learnset:load('learnset'),skillNames:load('skill-names'),
    dropTable:load('drop-table'),itemNames:load('item-names')};
  const manifest=load('manifest');
  if (manifest) {
    if (String(manifest.steamBuild)!==v.build || Object.entries(hashes).some(([k,h])=>manifest.inputSha256?.[k]!==h))
      throw Error('Manifest/input hash or Steam build mismatch; recheck the extraction.');
  }
  const {files,report}=prepare({...inputs,build:v.build,hashes});
  const canStage=!!v.stage&&(report.status==='clean'||v['accept-warnings']);
  report.mode=canStage?'candidate staged; no repository changes':'dry run; no files written';
  if (canStage) {
    const out=resolve(v.stage);
    mkdirSync(out); // require a new directory; no accidental in-place update
    for(const [name,value] of Object.entries(files)) writeFileSync(join(out,name),json(value),{flag:'wx'});
    writeFileSync(join(out,'import-report.json'),json(report),{flag:'wx'});
  }
  console.log(json(report));
  if(v.stage&&!canStage) process.exitCode=2;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try {main(process.argv.slice(2))} catch(e){console.error(e.message);process.exitCode=1}
}
