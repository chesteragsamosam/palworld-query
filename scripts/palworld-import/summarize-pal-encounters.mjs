import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const text=(x)=>String(x??'').replace(/^.*::/,'');
const fields=['Pal_1','Pal_2','Pal_3'];
const scope={ placementType:'Field', spawnerType:'Common', positiveWeightRequired:true, idMatch:'exact', poolCounting:'unique SpawnerName per time/weather/level bucket', dungeon:'not audited', missing:'No audited ordinary field data; not proof the Pal never spawns.' };
function rows(data) {const obj=Array.isArray(data)?data[0]:data;if(!obj?.Rows||Array.isArray(obj.Rows)||typeof obj.Rows!=='object')throw new TypeError('Invalid FModel Rows dictionary');return Object.values(obj.Rows);}
export function summarize(roster, definitions, placements){
 if(!Array.isArray(roster)||roster.some(p=>typeof p?.id!=='string'||!p.id))throw new TypeError('Expected roster array with exact id fields');
 const ids=new Set(roster.map(p=>p.id));
 if(ids.size!==roster.length)throw new Error('Duplicate roster ID');
 const ds=rows(definitions), ps=rows(placements);
 const names=new Set(ds.map(r=>r.SpawnerName).filter(Boolean));
 const eligible=new Set(ps.filter(p=>text(p.PlacementType)==='Field'&&text(p.SpawnerType)==='Common').map(p=>p.SpawnerName).filter(Boolean));
 const byPal=new Map();let rejectedLevelSlots=0, definitionSlotsOutsideRoster=0, eligibleDefinitions=0;
 for(const r of ds){
  if(text(r.SpawnerType)!=='Common'||!eligible.has(r.SpawnerName)||!Number.isFinite(r.Weight)||r.Weight<=0)continue;
  eligibleDefinitions++;
  for(let i=1;i<=fields.length;i++){
   const id=r[fields[i-1]];
   if(!ids.has(id)){if(id&&id!=='None'&&id!=='RowName')definitionSlotsOutsideRoster++;continue;}
   const minLevel=r['LvMin_'+i],maxLevel=r['LvMax_'+i];
   if(!Number.isInteger(minLevel)||!Number.isInteger(maxLevel)||minLevel<1||maxLevel<minLevel){rejectedLevelSlots++;continue;}
   const enumValue=(x)=>{const a=text(x);return !a||a==='Undefined'?null:a};
   const time=enumValue(r.OnlyTime),weather=enumValue(r.OnlyWeather);
   const bucket=JSON.stringify([time,weather,minLevel,maxLevel]);
   if(!byPal.has(id))byPal.set(id,new Map());
   const pal=byPal.get(id);
   if(!pal.has(bucket))pal.set(bucket,{time,weather,minLevel,maxLevel,names:new Set()});
   pal.get(bucket).names.add(r.SpawnerName);
  }
 }
 const encounters=Object.fromEntries([...byPal].sort(([a],[b])=>a.localeCompare(b,'en')).map(([id, buckets])=>[id,{field:[...buckets.values()].sort((a,b)=>(a.time??'').localeCompare(b.time??'','en')||(a.weather??'').localeCompare(b.weather??'','en')||a.minLevel-b.minLevel||a.maxLevel-b.maxLevel).map(({names,...data})=>({...data,poolCount:names.size}))}]));
 return {scope,counts:{roster:ids.size,withField:byPal.size,withoutField:ids.size-byPal.size,definitionRows:ds.length,placementRows:ps.length,unjoinedPlacements:ps.filter(p=>!names.has(p.SpawnerName)).length,unjoinedDistinctPoolNames:new Set(ps.filter(p=>!names.has(p.SpawnerName)).map(p=>p.SpawnerName)).size,fieldCommonPoolNames:eligible.size,eligibleDefinitions,rejectedLevelSlots,definitionSlotsOutsideRoster,fieldBuckets:Object.values(encounters).reduce((acc,x)=>acc+x.field.length,0)},encounters};
}
export function run(rosterFile,defFile,placeFile,steamBuildId) {
 if(!/^\d+$/.test(steamBuildId??''))throw new Error('Pass the verified numeric Steam build ID');
 const files={roster:rosterFile,definitions:defFile,placements:placeFile};
 const sources={}; const data={};
 for(const [key,file] of Object.entries(files)){const b=fs.readFileSync(file);sources[key]={file:path.basename(file),sha256:sha(b)};data[key]=JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''));}
 return {schemaVersion:1,steamBuildId,sources,...summarize(data.roster,data.definitions,data.placements)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
 const [_node,_script,...args]=process.argv;
 if(args.length!==4)throw new Error('Usage: node summarize-pal-encounters.mjs <roster.json> <DT_PalWildSpawner.json> <DT_PalSpawnerPlacement.json> <steam-build-id>');
 console.log(JSON.stringify(run(...args),null,2));
}
