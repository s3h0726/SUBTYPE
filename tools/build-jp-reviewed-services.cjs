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
for(const rule of sources.patterns){
 const {id,template,legs,stops,forward,reverse}=rule;
 const pattern=original.get(template);
 const calls=stops.split(' ');
 const segments=legs.map(([lineCode,first,last])=>{
   const source=pattern.segments.find(s=>s.lineCode===lineCode);
   const a=source.stations.findIndex(x=>x[0]===first),b=source.stations.findIndex(x=>x[0]===last);
   assert(a>=0&&b>a,id+' '+lineCode);
   return {lineCode,stations:source.stations.slice(a,b+1).map(([n])=>[n,calls.includes(n)?0:1])};
 });
 const actual=segments.flatMap(s=>s.stations.filter(x=>x[1]===0).map(x=>x[0])).filter((n,i,a)=>!i||a[i-1]!==n);
 assert.deepEqual(actual,calls,id);
 const directions=[...(forward?['forward']:[]),...(reverse?['reverse']:[])];
 assert(directions.length);
 const type={...pattern.type,...rule.type,direction:directions.length===2?0:1};
 const entry={id,type,segments,directions,...(rule.color?{color:rule.color}:{}),evidence:[forward,reverse].filter(Boolean)};
 for(const {lineCode} of segments)lines[lineCode].patterns.push(entry);
}
// Use the passenger line of the selected card. Do not propagate a JR Central
// guide to a different operator even when the train name is the same.
const {typeColors}=require('../data/jp-route-color-evidence.json');
for(const [code,table] of Object.entries(typeColors)){
 for(const p of lines[code].patterns){
   const color=table[p.type.ja];
   if(color)p.type={...p.type,lineColors:{...p.type.lineColors,[code]:color}};
 }
}
const output=raw.split(marker)[0]+marker+JSON.stringify(data)+';\n';
if(process.argv.includes('--write'))fs.writeFileSync(filename,output);
else assert.equal(raw.replaceAll('\r\n','\n')===output.replaceAll('\r\n','\n'),true,'rebuild reviewed timetable');
