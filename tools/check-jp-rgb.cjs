'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const audit=require('../data/jp-rgb-20261228.json');
const edits=require('../data/editor-overrides.json');
const corrected=require('../data/jr-section-rgb-corrections.json').lines;
const run=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const lines=new Map(run.editor.lines),services=new Map(run.editor.services);
const parents=new Map(run.editor.services.map(([id,,parent])=>[id,parent]));
const equal=(value,expected,id)=>{
 assert.match(value||'',/^#[0-9A-F]{6}$/i,id);
 assert.equal(value.toUpperCase(),expected.toUpperCase(),id);
};
assert.equal(Object.keys(audit.lines).length,226);
assert.equal(Object.keys(audit.services).length,3030);
assert.equal(Object.keys(audit.mismatches).length,572);
for(const [id,[rgb,previous,,file]] of Object.entries(audit.lines)){
 const target=edits.lines[id]?.color||rgb||previous;
 equal(lines.get(id),target,id);
 if(rgb||corrected[id]){
   const raw=JSON.parse(fs.readFileSync(file,'utf8'));
   const expected=corrected[id]?.color||rgb;
   equal(raw.route?.lineColor||raw.color,expected,id);
   if(process.argv.includes('--snapshot'))equal(target,expected,id);
 }
}
for(const [id,[rgb]] of Object.entries(audit.services)){
 const target=edits.services[id]?.color;
 equal(services.get(id),target,id);
 if(process.argv.includes('--snapshot'))equal(target,rgb,id);
}
const actual=new Map();
let checks=0;
for(const s of run.services){
 const id=s.choice.replace(/:(forward|reverse)$/,'');
 const key=s.kind==='catalog'||s.kind==='journey'||s.kind==='through'?id:
 s.kind==='pattern'?id.replace(/^pattern:/,'servicePatterns:'):
 s.kind==='legacy'?'legacy:'+s.route+':'+id.replace(/^service:/,''):
 s.kind==='famousExpress'?'famous:'+s.route.replace(/^famous-express-/,'')+':'+id:null;
 if(s.pattern){if(!actual.has(id))actual.set(id,new Set());actual.get(id).add(s.route);}
 equal(s.cardPaint.color,s.paint.color,s.choice);
 if(key&&services.has(key)){
   equal(s.paint.color,edits.services[key]?.routeFallbackColor===edits.services[key]?.color?s.lineColor:services.get(key),key);
   equal(s.serviceColor,s.paint.color,key);
   equal(s.gameColor,s.paint.color,key);
   checks++;
 }
}
// Prefer the actual selected passenger card over a numeric code for branches.
// For non-selectable physical sections verify station order against the track.
global.window={};
require('../js/nationwide-service-catalog.js');
for(const [id,candidate] of Object.entries(audit.mismatches)){
 const parent=parents.get(id);
 if(actual.has(id))assert(actual.get(id).has(parent),id+' editor parent does not match any actual card');
 else assert.equal(parent,candidate,id);
 if(actual.has(id))continue;
 const [,code,pid]=id.split(':');
 const pattern=window.TRT_NATIONWIDE_SERVICE_CATALOG.lines[code].patterns.find(p=>p.id===pid);
 const track=require('../data/generated/routes/'+candidate+'.json').route.stations.map(s=>s.ja);
 const segment=pattern.segments.find(s=>s.lineCode===code);
 const binding=window.TRT_NATIONWIDE_SERVICE_CATALOG.cards?.[candidate];
 // Historical editor keys remain editable, but a moved physical boundary
 // explicitly excludes trains which only reach (rather than traverse) it.
 if(binding?.code===code&&!binding.ids.includes(pid)){
   assert(!segment||!segment.stations.every(([name])=>track.includes(name)),id+' still traverses the excluded physical card');
   continue;
 }
 assert(segment?.stations.length>=2,id);
 const names=segment.stations.map(([name])=>name);
 const fits=path=>path.some((name,i)=>name===names[0]&&names.every((n,j)=>n===path[i+j]));
 assert(fits(track)||fits(track.reverse()),id);
}
console.log({editorLines:lines.size,editorServices:services.size,matchedChoices:checks,totalChoices:run.services.length});
