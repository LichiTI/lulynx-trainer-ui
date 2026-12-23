// Run from ui/: node tools/syncTrainerSchema.mjs [trainer root]
// Only the pinned local Evolution V2 data modules are used, never scripts from HTTP.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
const root = path.resolve(process.argv[2] || '../../lulynx-trainer');
const assets = path.join(root, 'plugin/Lulynx-evolution-V2-ui/ui/dist/assets');
const entry = path.join(assets, 'schema-core-C4ccYx9F.js');
const banner = '// Generated from Lulynx Evolution V2 schema-core-C4ccYx9F (PolyForm Noncommercial 1.0.0) by tools/syncTrainerSchema.mjs';
// Convert the lazy data loaders to synchronous local imports so draft restoration
// and the existing synchronous plugin API see the same fields on first render.
await build({entryPoints:[entry], bundle:true, format:'esm', charset:'utf8', banner:{js:banner},
  outfile:'src/generated/evolution.js', plugins:[{name:'schema-only',setup(b){
    b.onLoad({filter:/schema-core-C4ccYx9F\.js$/},()=>{
      const src=fs.readFileSync(entry,'utf8');
      const start=src.indexOf('Fs={sdxl:');
      const end=src.indexOf('function Hr(',start);
      if(start<0 || end<0) throw Error('Schema loader changed');
      const loaders=src.slice(start,end).replaceAll('async()=>','()=>').replace(/await z\(\(\)=>import\(("\.\/schema-[^"]+")\),__vite__mapDeps\(\[[\d,]+\]\),import.meta.url\)/g,'require($1)');
      if(loaders.includes('await ')) throw Error('Unrecognized loader');
      return {contents:src.slice(0,start)+loaders+src.slice(end)+'\nfor(const load of Object.values(Fs)) oe.registerTypeSections(load());',resolveDir:assets};
    });
  }}]});
const classic=fs.readFileSync(path.join(root,'plugin/lulynx-trainer-classic-ui/ui/dist/assets/index-CqXmoSMT.js'),'utf8');
const from=classic.indexOf('const Dm="lulynx-optimization-preferences');
const to=classic.indexOf('function QA(',from);
if(from<0||to<0) throw Error('Classic release changed');
await build({stdin:{contents:classic.slice(from,to)+'\nexport {to as types,Tn as sections,Ga as schemas};'},bundle:true,format:'esm',charset:'utf8',banner:{js:'// Lulynx Trainer Classic index-CqXmoSMT schema definitions, PolyForm Noncommercial 1.0.0'},outfile:'src/generated/classic.js'});
const native=await import('../src/generated/classic.js');
for(const id of Object.keys(native.schemas)) native.sections(id);
const {bN:types,bQ:sections}=await import('../src/generated/evolution.js');
if(!types.some(t=>t.id==='moss-image-lora') || !sections('moss-image-lora').some(s=>s.id==='moss-memory-settings')) throw Error('Invalid release');
const cwd=path.join(root,'backend');
const backend=JSON.parse(execFileSync(path.join(cwd,'env/python-flashattention/python.exe'),['-B','-X','utf8','-'],{cwd,encoding:'utf8',maxBuffer:32e6,input:`
import sys,json,dataclasses
sys.path.insert(0,'.')
from core.training_models.training_registry import LulynxTrainingRegistry
print(json.dumps([dataclasses.asdict(s) for s in LulynxTrainingRegistry.default().get_all()],default=lambda a:a.value))
`}));
const gaps=[];
for(const model of backend){
  const known=new Set(types.some(t=>t.id===model.id)?sections(model.id).flatMap(s=>s.fields.map(f=>f.key)):[]);
  const extra=[];
  for(const s of model.sections){
    const fields=[];
    for(const f of s.fields){
      if(known.has(f.key)||f.type==='hidden') continue;
      known.add(f.key);
      fields.push({key:f.key,type:f.type,label:f.label_zh||f.key,desc:f.description_zh||undefined,defaultValue:f.default_value??undefined,
        min:f.min??undefined,max:f.max??undefined,step:f.step??undefined,options:f.options.length?f.options:undefined,conditions:f.visible_when.length?f.visible_when:undefined});
    }
    if(fields.length) extra.push({id:'registry-'+s.id,title:s.title_zh,tab:s.tab,fields});
  }
  if(extra.length) gaps.push({id:model.id,label:model.label_zh,group:model.group,sections:extra});
}
fs.writeFileSync('src/generated/registry.json',JSON.stringify(gaps,null,2)+'\n');
console.log(types.length,'UI types;',gaps.map(g=>g.id+':'+g.sections.flatMap(s=>s.fields).length).join(' '));
