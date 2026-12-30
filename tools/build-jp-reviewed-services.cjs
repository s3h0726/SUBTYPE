'use strict';
const fs=require('fs'),assert=require('node:assert/strict');
const filename='js/nationwide-service-catalog.js';
const raw=fs.readFileSync(filename,'utf8'),marker='window.TRT_NATIONWIDE_SERVICE_CATALOG=';
const data=JSON.parse(raw.split(marker)[1].trim().replace(/;$/,''));
const {lines}=data;
const sources=require('../data/jp-verified-services.json');
const original=new Map(Object.values(lines).flatMap(l=>l.patterns.map(p=>[p.id,p])));
for(const [id,old] of Object.entries(sources.previous))original.set(id,old);
for(const [id,[,en]] of Object.entries(require('../reports/jp-rebuild/english-lines.json'))){
 const l=lines[id.slice(5)];if(l)l.en=en;
}
const keys=new Set(sources.patterns.map(p=>p.id));
for(const line of Object.values(lines))line.patterns=line.patterns.filter(p=>!keys.has(p.id));
assert.equal(keys.size,sources.patterns.length,'duplicate reviewed pattern ID');
const trainRefs=new Set();
for(const rule of sources.patterns){
 const {id,template,legs,stops,forward,reverse}=rule;
 const pattern=original.get(template);
 const calls=Array.isArray(stops)?stops:stops.split(' ');
 const segments=legs.map(([lineCode,first,last])=>{
   // Some raw feeds split shared tracks into single-station fragments.
   // For reviewed legs use only the specified physical line and endpoints.
   const source=rule.trackSource==='workspace'
     ? {stations:require('../data/generated/routes/line-'+lineCode+'.json').route.stations.map(s=>[s.ja])}
     : pattern.segments.find(s=>s.lineCode===lineCode);
   const a=source.stations.findIndex(x=>x[0]===first),b=source.stations.findIndex((x,i)=>i>a&&x[0]===last);
   assert(a>=0&&b>a,id+' '+lineCode);
   return {lineCode,stations:source.stations.slice(a,b+1).map(([n])=>[n,calls.includes(n)?0:1])};
 });
 const actual=segments.flatMap(s=>s.stations.filter(x=>x[1]===0).map(x=>x[0])).filter((n,i,a)=>!i||a[i-1]!==n);
 assert.deepEqual(actual,calls,id);
 const directions=[...(forward?['forward']:[]),...(reverse?['reverse']:[])];
 assert(directions.length);
 if(rule.trains){
   assert.deepEqual(Object.keys(rule.trains).sort(),directions,id+' train directions');
   for(const direction of directions){
     assert(rule.trains[direction].includes(rule[direction]),id+' reference train');
     for(const ref of rule.trains[direction]){
       assert(!trainRefs.has(ref),id+' duplicate train '+ref);
       trainRefs.add(ref);
       if(template==='300'){
         const number=Number(ref.match(/^kounotori(\d+)$/)?.[1]);
         assert(Number.isInteger(number)&&number>=1&&number<=28,ref);
         assert.equal(direction,number%2?'forward':'reverse',ref);
       }
     }
   }
 }
 const type={...pattern.type,...rule.type,direction:directions.length===2?0:1};
 const evidence=rule.trains?Object.values(rule.trains).flat():[forward,reverse].filter(Boolean);
 for(const ref of evidence)assert(sources.sources[ref.split(':')[0]],id+' '+ref);
 const entry={id,type,segments,directions,...(rule.color?{color:rule.color}:{}),evidence,...(rule.trains?{trains:rule.trains}:{})};
 // Keep editor service IDs from the former physical card even when its current
 // section no longer carries the train; card bindings below hide stale choices.
 for(const lineCode of new Set([...segments.map(s=>s.lineCode),...(rule.legacyCardCodes||[])]))lines[lineCode].patterns.push(entry);
}
for(let n=1;n<=28;n++)assert(trainRefs.has('kounotori'+n),'missing Kounotori '+n);
// Use the passenger line of the selected card. Do not propagate a JR Central
// guide to a different operator even when the train name is the same.
const {typeColors}=require('../data/jp-route-color-evidence.json');
for(const [code,table] of Object.entries(typeColors)){
 for(const p of lines[code].patterns){
   const color=table[p.type.ja];
   if(color)p.type={...p.type,lineColors:{...p.type.lineColors,[code]:color}};
 }
}
data.cards=sources.cards;
for(const line of Object.values(lines))for(const p of line.patterns){
 if(sources.retired[p.id])p.lastService=sources.retired[p.id].lastService;
}
for(const [card,{code,ids}] of Object.entries(data.cards))
 for(const id of ids)assert(lines[code].patterns.some(p=>p.id===id),card+' '+id);
const output=raw.split(marker)[0]+marker+JSON.stringify(data)+';\n';
if(process.argv.includes('--write'))fs.writeFileSync(filename,output);
else assert.equal(raw.replaceAll('\r\n','\n')===output.replaceAll('\r\n','\n'),true,'rebuild reviewed timetable');
