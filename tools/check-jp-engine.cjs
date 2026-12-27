'use strict';
// Pin identities as well as totals. A newly failing choice cannot be offset
// by fixing an unrelated one. Update the evidence only after reviewing diffs.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const dir=path.join(__dirname,'../reports/jp-rebuild');
const network=read(process.argv[2]),run=read(process.argv[3]);
const key=row=>JSON.stringify(row.slice(0,3));
assert.equal(network.stats.fatal,0);
assert.deepEqual(run.noChoices,[]);
assert.deepEqual(run.endpoints,[]);
assert(run.count>=network.stats.routes);
assert(run.rows.length>0);
const choices=new Set(run.rows.map(key));
assert.equal(choices.size,run.rows.length,'duplicate choices');
for(const row of run.failures)assert(row.length===4&&choices.has(key(row)),JSON.stringify(row));
// A stopped train can change ends. Keep these for review separately from
// passing trains that should take a connecting curve without reversing.
assert(run.junctions?.length,'junction audit missing');
const sharp=new Map();
for(const [,choice,,from,to,station,angle,stops] of run.junctions){
 assert(Number.isFinite(angle),choice+' invalid geometry at '+station);
 if(angle<75)continue;
 assert(stops,choice+' sharp turn at a passing point '+station);
 const key=JSON.stringify([from,to,station]);
 const previous=sharp.get(key);
 if(!previous||angle>previous.angle)sharp.set(key,{from,to,station,angle,choice});
}
const review=path.join(dir,'junction-review.json');
if(process.argv.includes('--record-junctions'))
 fs.writeFileSync(review,JSON.stringify([...sharp.values()],null,2)+'\n');
const accepted=new Map(read(review).map(x=>[JSON.stringify([x.from,x.to,x.station]),x.angle]));
for(const [key,row] of sharp)assert(row.angle<=accepted.get(key),'new or sharper turn '+key);
console.log('Junction visits:',run.junctions.length,'stopped turns for review:',sharp.size);
const snapshot={
 routes:network.stats.routes,
 issues:network.issues,
 choices:run.rows,
 failures:run.failures
};
const file=path.join(dir,'known.json');
if(process.argv.includes('--record')){
 fs.mkdirSync(dir,{recursive:true});
 const rows=list=>'[\n'+list.map(row=>'    '+JSON.stringify(row)).join(',\n')+'\n  ]';
 fs.writeFileSync(file,'{\n  "routes": '+snapshot.routes+',\n  "issues": '+JSON.stringify(snapshot.issues,null,2)+
   ',\n  "choices": '+rows(snapshot.choices)+',\n  "failures": '+rows(snapshot.failures)+'\n}\n');
}
const known=read(file);
assert(snapshot.routes>=known.routes,'lost routes');
for(const [type,ids] of Object.entries(snapshot.issues)){
 const existing=[...(known.issues[type]||[])];
 for(const id of ids){
   const i=existing.indexOf(id);
   assert(i>=0,type+' '+id);
   existing.splice(i,1);
 }
}
for(const row of known.choices)assert(choices.has(key(row)),'missing '+key(row));
const allowed=new Set(known.failures.map(JSON.stringify));
const unexpected=run.failures.filter(row=>!allowed.has(JSON.stringify(row)));
assert.deepEqual(unexpected,[]);
console.log('Japanese choices:',choices.size,'known failures remaining:',run.failures.length);
