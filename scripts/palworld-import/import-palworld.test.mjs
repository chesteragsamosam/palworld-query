import {test} from 'node:test';
import {deepEqual,equal,throws,ok} from 'node:assert/strict';
import {prepare} from './import-palworld.mjs';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const box=Rows=>[{Type:'DataTable',Rows}];
const id=(s)=>'EPalTribeID::'+s;
const el=(s)=>'EPalElementType::'+s;
const sex=(s)=>'EPalGenderType::'+s;
const loc=LocalizedString=>({TextData:{LocalizedString}});
const pal=(id,name=id)=>({id,name,stats:{hp:20,meleeAttack:21,rangedAttack:22,defense:23,custom:true},
  work:{mining:1,oilExtraction:0},breeding:{combiRank:200,duplicatePriority:1000,ignoreCombi:false,maleProbability:50},
  isBoss:false,description:'Existing app text (must be retained)',elements:['Grass'],
  spawnLocations:{nightTime:{totalSpawns:2}},icon:'provided.png',paldexSuffix:null});
const r=(Tribe)=>({Tribe:id(Tribe),Hp:20,MeleeAttack:21,ShotAttack:22,Defense:23,WorkSuitability_Mining:1,
  CombiRank:200,CombiDuplicatePriority:1000,IgnoreCombi:false,IsBoss:false});
const rawCombo=(a,b,c,ga='None',gb='None')=>({ParentTribeA:id(a),ParentTribeB:id(b),
  ChildCharacterID:c,ParentGenderA:sex(ga),ParentGenderB:sex(gb)});
const combo=(parentTribeA,parentTribeB,childCharacterId)=>({parentTribeA,parentTribeB,childCharacterId});
const build='27199634';
const defaults=()=>({base:[pal('Alpha','Al'),pal('Beta','Be'),pal('Delta','De'),pal('Gamma','Ga')],
  monsters:box({Alpha:r('Alpha'),BeTA:r('beta'),Delta:r('Delta'),Gamma:r('Gamma')}),
  names:box({pal_name_alpha:loc('Al'),PAL_NAME_BETA:loc('Be'),PAL_NAME_DELTA:loc('De'),PAL_NAME_GAMMA:loc('Ga')}),
  build, hashes:{base:'test'}});
const go=extra=>prepare({...defaults(),...extra});

test('verified fields only, zeros are valid, preserve app extensions',()=>{
  const inputs=defaults();
  inputs.monsters[0].Rows.Alpha={
    ...r('Alpha'), Hp:40, WorkSuitability_Mining:0, ElementType1:el('Earth'), ElementType2:el('None'),
    OverrideNameTextID:'NICE_NAME', description:'Do not import me', Stamina:120, FakeField:200
  };
  inputs.names[0].Rows.nice_name=loc('New Al');
  const {files,report}=prepare(inputs);
  const p=files['pals.json'][0];
  equal(p.name,'New Al');equal(p.stats.hp,40);equal(p.stats.stamina,120);equal(p.stats.custom,true);
  equal(p.work.mining,0);deepEqual(p.elements,['Ground']);
  equal(p.breeding.maleProbability,50);equal(p.description,inputs.base[0].description);
  deepEqual(p.spawnLocations,inputs.base[0].spawnLocations);equal(p.icon,'provided.png');
  equal(inputs.base[0].stats.hp,20);equal(inputs.base[0].work.mining,1);equal(p.FakeField,undefined);
  equal(report.counts.matched,4);equal(report.warnings['matched-case-variant'].count,1);
});

test('missing, invalid, explicit none and absent normalizations differ',()=>{
  const inputs=defaults();
  inputs.monsters[0].Rows.Alpha={...r('Alpha'),Hp:-1,ElementType1:el('None'),ElementType2:el('None')};
  delete inputs.monsters[0].Rows.Alpha.WorkSuitability_Mining;
  inputs.names[0].Rows.pal_name_alpha=loc('en_text');
  const {files,report}=prepare(inputs);
  deepEqual(files['pals.json'][0].elements,[]);
  equal(files['pals.json'][0].work.mining,1);
  equal(files['pals.json'][0].stats.hp,20);
  equal(files['pals.json'][0].name,'Al');
  for(const issue of ['explicitly-empty-elements','missing-WorkSuitability_Mining','invalid-Hp','missing-english-name']){
    equal(report.warnings[issue].count,1);
  }
});

test('new named rows need Dex review; exact case aliases preserve original public ID',()=>{
  const x=defaults();
  x.monsters[0].Rows.NewCreature={ZukanIndex:1};
  x.monsters[0].Rows.ALPHA_GYM={...r('Alpha'),ZukanIndex:0};
  x.names[0].Rows.PAL_NAME_NEWCREATURE=loc('New Pal');
  const {files,report}=prepare(x);
  equal(files['pals.json'].length,4);
  equal(files['pals.json'][1].id,'Beta');
  deepEqual(report.warnings['unreviewed-dex-row'].examples,['NewCreature']);
});

test('rejects duplicate source IDs or names, which would make lookups non-deterministic',()=>{
  const a=defaults();a.monsters[0].Rows.ALPHA=r('Alpha');throws(()=>prepare(a),/duplicate identity/);
  const b=defaults();b.names[0].Rows.PAL_NAME_GAMMA=loc('al');throws(()=>prepare(b),/Ambiguous Pal name/);
});

test('recognizes both documented orientations and removes only exact duplicates',()=>{
  const raw=box({one:rawCombo('alpha','beta','Gamma','Male','Female'),
    two:rawCombo('BetA','ALPHA','Delta','Male','Female'),
    three:rawCombo('Gamma','Gamma','Gamma')});
  const prior=combo('Gamma','Gamma','Gamma');
  const {files,report}=go({baseCombos:[prior,prior],combos:raw});
  equal(report.counts.duplicateCombosRemoved,1);equal(report.counts.combosAdded,2);
  deepEqual(files['combis.json'],[prior,
    {...combo('Alpha','Beta','Gamma'),parentGenderA:'Male',parentGenderB:'Female'},
    {...combo('Alpha','Beta','Delta'),parentGenderA:'Female',parentGenderB:'Male'}]);
});

test('does not guess numeric, unknown, conflicting, or multiply-mapped tribes',()=>{
  const prior=combo('Alpha','Gamma','Delta');
  const opts=defaults();
  opts.monsters[0].Rows.Gamma.Tribe=id('Alpha'); // ambiguous
  const invalid=rawCombo('Delta','Beta','Gamma'); delete invalid.ParentGenderA;
  opts.baseCombos=[prior,combo('Beta','Delta','Gamma')];
  opts.combos=box({one:rawCombo('alpha','beta','Gamma'),two:rawCombo('415','beta','Gamma'),
    three:rawCombo('Beta','Delta','Alpha','Female','Male'),four:invalid});
  const {files,report}=prepare(opts);
  deepEqual(files['combis.json'],opts.baseCombos);
  equal(report.warnings['unresolved-source-combo'].count,2);
  equal(report.warnings['conflicting-source-combo'].count,1);
  equal(report.warnings['unknown-source-combo-sex'].count,1);
});

test('separate ordinary model blocks breeding changes until independently supplied',()=>{
  const opts=defaults();opts.monsters[0].Rows.Alpha.CombiRank=230;
  const preserved=prepare(opts);
  equal(preserved.files['pals.json'][0].breeding.combiRank,200);
  equal(preserved.report.warnings['breeding-model-refresh-needed:CombiRank'].count,1);
  const model={steamBuild:build,basis:'Reviewed eligibility, fixture',eligible:[{id:'Alpha',rank:230,priority:1000}]};
  const open=prepare({...opts,ordinary:model});
  equal(open.files['pals.json'][0].breeding.combiRank,230);
  deepEqual(open.files['ordinary-breeding.json'],model);
  throws(()=>prepare({...opts,ordinary:{...model,eligible:[{id:'Alpha',rank:229,priority:1000}]}}),/inconsistent/);
  throws(()=>prepare({...opts,ordinary:{...model,steamBuild:3}}),/Steam build/);
});

test('known optional facts preserve existing text/icons and refuse incomplete replacements',()=>{
  const data=defaults();
  const orig={id:'AirCanon',level:1,name:'Air Cannon',description:'Previously published prose',icon:'provided.png',element:'Neutral',power:25,cooldown:5};
  data.base[0].activeSkills=[orig];
  data.details=[
    {id:'alpha',activeSkills:[{...orig,description:'Raw prose not allowed',power:40,cooldown:2}]},
    {id:'Beta',partnerSkill:{name:'Sample Partner',description:'Raw prose not allowed'},drops:[{itemId:'Cloth',name:'Cloth',rate:0,min:0,max:1}]},
    {id:'UnknownPal',partnerSkill:{name:'No'}}
  ];
  const {files,report}=prepare(data);
  deepEqual(files['pals.json'][0].activeSkills,[{...orig,power:40,cooldown:2}]);
  deepEqual(files['pals.json'][1].partnerSkill,{name:'Sample Partner'});
  deepEqual(files['pals.json'][1].drops,[{itemId:'Cloth',name:'Cloth',rate:0,min:0,max:1}]);
  equal(report.warnings['unknown-detail-id'].count,1);
  data.details[0].activeSkills[0].id='WaterGun';
  const missing=prepare(data);
  deepEqual(missing.files['pals.json'][0].activeSkills,[orig]);
  equal(missing.report.warnings['incomplete-detail-activeSkills'].count,1);
});

test('dry-run deterministic; explicit reviewed staging cannot overwrite a checkout',t=>{
  const opts=defaults(),dir=mkdtempSync(join(tmpdir(),'palworld-importer-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const stage=join(dir,'candidate'),hashes={};
  const argv=[];
  for(const k of ['base','monsters','names']) {
    const body=JSON.stringify(opts[k]),path=join(dir,k+'.json');
    writeFileSync(path,body);hashes[k]=createHash('sha256').update(body).digest('hex');
    argv.push('--'+k,path);
  }
  const manifest=join(dir,'manifest.json');
  writeFileSync(manifest,JSON.stringify({steamBuild:build,inputSha256:hashes}));
  const cli=fileURLToPath(new URL('./import-palworld.mjs',import.meta.url));
  function run(...args){return execFileSync(process.execPath,[cli,...argv,'--build',build,'--manifest',manifest,...args],{encoding:'utf8'})}
  const dry=run();
  equal(dry,run());equal(JSON.parse(dry).mode,'dry run; no files written');
  equal(existsSync(stage),false);
  const refused=spawnSync(process.execPath,[cli,...argv,'--build',build,'--stage',stage]);
  equal(refused.status,2);equal(existsSync(stage),false);
  const staged=JSON.parse(run('--stage',stage,'--accept-warnings'));
  const bytes=readFileSync(join(stage,'pals.json'));
  equal(createHash('sha256').update(bytes).digest('hex'),staged.outputSha256['pals.json']);
  ok(staged.source.inputSha256.names);
  const rerun=spawnSync(process.execPath,[cli,...argv,'--build',build,'--stage',stage,'--accept-warnings']);
  equal(rerun.status,1);equal(existsSync(join(stage,'import-report.json')),true);
  writeFileSync(manifest,JSON.stringify({steamBuild:12,inputSha256:hashes}));
  const wrong=spawnSync(process.execPath,[cli,...argv,'--build',build,'--manifest',manifest]);
  equal(wrong.status,1);ok(wrong.stderr.toString().includes('mismatch'));
});

const wazaID=s=>'EPalWazaID::'+s;
const learned=(PalId,WazaID,Level)=>({PalId,WazaID:wazaID(WazaID),Level});
const move=(id,power=40)=>({WazaType:wazaID(id),Element:el('Normal'),Category:'EPalWazaCategory::Shot',DisplayPower:power,
  Power:999,CoolTime:2,MaxRange:4000,DisabledData:false});

test('verified Waza joins use values and exact Pal IDs, not boss variants/row labels',()=>{
  const opts=defaults();
  opts.base[0].activeSkills=[{id:'AirCanon',name:'Air Cannon',level:1,description:'Preserve previous prose for exact ID'}];
  opts.waza=box({NewRow_7:move('AirCanon'),NewRow_47:move('OtherShot',55),NewRow_99:{...move('DisabledMove'),DisabledData:true}});
  opts.learnset=box({Learn01:learned('ALPHA','AirCanon',1), Learn02:learned('Alpha','OtherShot',7),
    Learn03:learned('Beta','OtherShot',3),Learn04:learned('BOSS_Gamma','OtherShot',7),
    Learn05:learned('Beta','DisabledMove',2)});
  opts.skillNames=box({ACTION_SKILL_AirCanon:loc('Air Cannon'),ACTION_SKILL_OtherShot:loc('Other Shot'),
    PARTNERSKILL_ALPHA:loc('Partner A'),PARTNERSKILL_BETA:loc('Partner B'),
    OVERRIDE_GAMMA:loc('Alternate Partner G'),'PASSIVE_CraftSpeed*3':loc('Unrelated literal row')});
  opts.monsters[0].Rows.Gamma.OverridePartnerSkillNameTextID='OVERRIDE_GAMMA';
  const {files,report}=prepare(opts);
  const [a,b,,g]=files['pals.json'];
  equal(a.activeSkills.length,2);
  equal(a.activeSkills[0].power,40);equal(a.activeSkills[0].range,4000);equal(a.activeSkills[0].category,'Shot');
  equal(a.activeSkills[0].description,opts.base[0].activeSkills[0].description);
  equal(a.activeSkills[1].name,'Other Shot');equal(a.activeSkills[1].description,undefined);
  equal(b.activeSkills.length,1);
  equal(g.activeSkills,undefined);equal(g.partnerSkill.name,'Alternate Partner G');
  equal(report.warnings['no-exact-learnset'].count,2);
  equal(report.warnings['no-exact-learnset'].examples.includes('Gamma'),true);
  delete opts.skillNames[0].Rows.ACTION_SKILL_OtherShot;
  const partial=prepare(opts);
  equal(partial.files['pals.json'][0].activeSkills.length,1);
  equal(partial.files['pals.json'][0].activeSkills[0].power,40);
  equal(partial.files['pals.json'][1].activeSkills,undefined);
});

test('without verified English Waza names only patch old numeric values for exact matches',()=>{
  const input=defaults();
  input.base[0].activeSkills=[{id:'AirCanon',name:'Air Cannon',level:1,power:25},{id:'KeepOld',name:'Keep this',level:7,power:40}];
  input.waza=box({NewRow_7:move('AirCanon')});
  input.learnset=box({Learn01:learned('Alpha','AirCanon',1),Learn02:learned('Beta','AirCanon',1)});
  const {files}=prepare(input);
  equal(files['pals.json'][0].activeSkills[0].power,40);
  equal(files['pals.json'][0].activeSkills.length,2);
  equal(files['pals.json'][1].activeSkills,undefined);
  input.waza[0].Rows.NewRow_8=move('AirCanon');
  throws(()=>prepare(input),/Duplicate WazaType/);
});

test('normal Level 0 drop rates are percentages; area fields and variants excluded',()=>{
  const opts=defaults();
  opts.dropTable=box({
    Normal:{CharacterId:'Alpha',Level:0,ItemId1:'Leather',Rate1:100,min1:1,Max1:2,
      ItemId2:'PalUpgradeStone',Rate2:1,min2:1,Max2:1,ItemId3:'None',Rate3:0,min3:0,Max3:0,
      AreaType:'EPalDropItemAreaType::WorldTree',AreaItemId1:'Unknown',AreaRate1:100,AreaMin1:1,AreaMax1:1},
    OtherLevel:{CharacterId:'Alpha',Level:30,ItemId1:'Leather',Rate1:20,min1:9,Max1:10},
    NotBase:{CharacterId:'BOSS_Beta',Level:0,ItemId1:'Leather',Rate1:50,min1:0,Max1:1},
    WrongData:{CharacterId:'Delta',Level:0,ItemId1:'Leather',Rate1:1000,min1:1,Max1:2},
  });
  opts.itemNames=box({ITEM_NAME_Leather:loc('Leather'),ITEM_NAME_PalUpgradeStone:loc('Small Pal Soul')});
  const {files,report}=prepare(opts);
  deepEqual(files['pals.json'][0].drops,[
    {itemId:'Leather',name:'Leather',min:1,max:2,rate:100},
    {itemId:'PalUpgradeStone',name:'Small Pal Soul',min:1,max:1,rate:1}]);
  equal(files['pals.json'][1].drops,undefined);equal(files['pals.json'][2].drops,undefined);
  equal(report.warnings['unvalidated-base-drop-slot'].count,1);
  opts.dropTable[0].Rows.Duplicate={...opts.dropTable[0].Rows.Normal,Rate1:90};
  const merged=prepare(opts);
  equal(merged.files['pals.json'][0].drops,undefined);
  equal(merged.report.warnings['nonunique-base-drop-table'].count,1);
});
