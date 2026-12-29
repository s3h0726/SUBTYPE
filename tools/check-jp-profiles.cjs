'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
global.window={};
require('../js/japan-lite-index.js');
require('../js/nationwide-service-catalog.js');
const {routes}=window.TRT_JAPAN_LITE_INDEX;
const {lines}=window.TRT_NATIONWIDE_SERVICE_CATALOG;
const {patterns,sources}=require('../data/jp-verified-services.json');
const edits=require('../data/editor-overrides.json');
const colors=require('../data/jp-route-color-evidence.json');
const run=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const rgb=(v,key)=>assert(/^#[0-9A-F]{6}$/i.test(v),key+' invalid RGB '+v);
const roman=/\b(?:sen|honsen|futsu|kakuekiteisha|kaisoku|shinkaisoku|tokkyu|kyuko|junkyu)\b/i;
const summary={routes:routes.length,cards:run.count,choices:run.rows.length,jr:{},sources:{},centralConflicts:[],unexposed:[],duplicateCandidates:[],englishReview:[]};
const unique=new Set(),catalog=new Map(),seen=new Map(),reviewed=new Map(patterns.map(p=>[p.id,p]));
const count=(map,key)=>map[key]=(map[key]||0)+1;
const effective=(id,color)=>{
 rgb(color,id);
 const override=edits.lines[id]?.color;
 if(override)assert.equal(color.toUpperCase(),override.toUpperCase(),id);
};
const csv=new Map(fs.readFileSync('reports/korean-names/lines.csv','utf8').split(/\r?\n/).map(line=>{
 const row=line.split('","');return [row[2],row];
}));
const history=require('../reports/jp-rebuild/english-lines.json');
summary.indirectEditorRows=[];
for(const r of routes){
 const row=csv.get(r.id);
 if(!row)summary.indirectEditorRows.push(r.id);
 else {
   rgb(row[6],r.id);
   assert.equal((edits.lines[r.id]?.color||row[6]).toUpperCase(),r.lineColor.toUpperCase(),r.id);
   if(history[r.id])assert.equal(row[5],r.line.en,r.id);
 }
 if(history[r.id])assert.equal(history[r.id][1],r.line.en,r.id);
 effective(r.id,r.lineColor);
 assert(r.line.en&&!/sen\b/i.test(r.line.en.split(' (')[0].replace(/Shinkansen/gi,'')),r.id+' '+r.line.en);
}
assert.deepEqual(summary.indirectEditorRows.sort(),['line-11103','line-30005','line-99601']);
for(const [sample,,, ...codes] of [...colors.central,...colors.west,...colors.shikoku,...colors.north])for(const code of codes){
 const id='line-'+code,current=routes.find(r=>r.id===id).lineColor;
 if(edits.lines[id]?.color&&current!==sample)summary.centralConflicts.push({id,current,sample});
 else assert.equal(current,sample,id);
}
for(const [code,line] of Object.entries(lines)){
 const ids=new Set();
 for(const p of line.patterns){
  const key='catalog:'+code+':'+p.id;
  assert(!ids.has(p.id),key);ids.add(p.id);
  for(const v of [edits.services[key]?.color,p.color,p.type.lineColors?.[code]])if(v!=null&&v!=='')rgb(v,key);
  assert(!roman.test(p.type.en),key);
  const signature=JSON.stringify([p.type.ja,p.segments,p.directions||p.type.direction]);
  if(seen.has(signature)&&seen.get(signature)!==p.id)summary.duplicateCandidates.push([seen.get(signature),p.id]);
  seen.set(signature,p.id);catalog.set(p.id,p);
 }
}
assert.equal(run.services.length,run.rows.length);
const offered=new Set();
for(const s of run.services){
 const key=s.route+' '+s.choice;
 assert(!unique.has(key),key);unique.add(key);
 effective(s.route,s.lineColor);
 rgb(s.paint.color,key);count(summary.sources,s.paint.source);
 if(s.serviceColor)assert.equal(s.paint.color,s.serviceColor.toUpperCase(),key);
 assert(['forward','reverse'].includes(s.direction),key);
 assert(s.ids.length>=2&&s.ids.every(Boolean)&&s.stops.every(Boolean)&&s.ids.length===s.stops.length,key);
 assert(!roman.test(s.english),key);
 if(!s.english||/[^\x00-\x7f]/.test(s.english)&&/[ぁ-龯가-힣]/.test(s.english))summary.englishReview.push(key);
 if(s.operator?.startsWith('jr-'))count(summary.jr,s.operator);
 if(['line-99814','line-99815'].includes(s.route)&&s.kind==='legacy')
  assert.equal(s.paint.color,edits.services['legacy:'+s.route+':local']?.color||'#231F20',key);
 if(!s.pattern)continue;
 const [,code,id]=s.choice.split(':'),entry=edits.services['catalog:'+code+':'+id],edit=entry?.color;
 const p=lines[code].patterns.find(p=>p.id===id);
 assert.equal(s.pattern,id,key);
 const followsRoute=/^#[0-9A-F]{6}$/i.test(entry?.routeFallbackColor||'')&&String(edit||'').toUpperCase()===entry.routeFallbackColor.toUpperCase();
 const expected=followsRoute?s.lineColor:edit||p.color||p.type.lineColors?.[code]||s.lineColor;
 assert.equal(s.paint.color,expected.toUpperCase(),key);
 offered.add(id);
 const rule=reviewed.get(id);
 if(!rule)continue;
 assert(rule[s.direction]&&sources[rule[s.direction].split(':')[0]],key);
 const stops=Array.isArray(rule.stops)?rule.stops.slice():rule.stops.split(' ');
 if(s.direction==='reverse')stops.reverse();
 assert.deepEqual(s.stops,stops,key);
}
for(const p of patterns)for(const [code] of p.legs)for(const direction of ['forward','reverse']){
 if(p[direction])assert(run.services.some(s=>s.choice==='catalog:'+code+':'+p.id+':'+direction),p.id+' '+code+' '+direction);
}
summary.catalog=catalog.size;summary.offered=offered.size;
summary.retired=[];
summary.unexposed=[];
const retired=require('../data/jp-verified-services.json').retired;
for(const [id,p] of catalog){
 if(p.lastService){
  assert(!offered.has(id)&&retired[id]?.lastService===p.lastService&&retired[id].source,id);
  summary.retired.push(id);
 }else if(!offered.has(id))summary.unexposed.push(id);
}
assert.deepEqual(summary.retired.sort(),Object.keys(retired).sort());
summary.active=summary.catalog-summary.retired.length;
summary.duplicateCandidates=[...new Set(summary.duplicateCandidates.map(pair=>pair.sort().join('/')))];
summary.reviewed=patterns.length;
assert.deepEqual(summary.englishReview,[],'missing or untranslated game service names');
const baseline=require('../reports/jp-rebuild/service-patterns.json');
for(const field of ['duplicateCandidates','unexposed'])
 for(const id of summary[field])assert(baseline[field].includes(id),field+' '+id);
console.log({...summary,centralConflicts:summary.centralConflicts.length,duplicateCandidates:summary.duplicateCandidates.length,englishReview:summary.englishReview.length});
if(process.argv.includes('--record'))fs.writeFileSync('reports/jp-rebuild/service-patterns.json',JSON.stringify(summary,null,2)+'\n');
