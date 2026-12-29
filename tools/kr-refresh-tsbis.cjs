'use strict';
const fs=require('fs'),path=require('path'),z=require('zlib'),dir=process.argv[2];
fs.mkdirSync(dir,{recursive:true});
const url='https://tsbis.kr/api/routes';
async function get(suffix,file){
 const target=path.join(dir,file+'.json.gz');
 if(fs.existsSync(target))return JSON.parse(z.gunzipSync(fs.readFileSync(target)));
 for(let i=0;i<3;i++)try{
  await new Promise(r=>setTimeout(r,300));
  const response=await fetch(url+suffix,{signal:AbortSignal.timeout(16000)});
  const {data,success}=await response.json();
  if(!response.ok||!success)throw Error('HTTP '+response.status);
  fs.writeFileSync(target,z.gzipSync(JSON.stringify(data)));return data;
 }catch(e){if(i===2)throw e;await new Promise(r=>setTimeout(r,2000))}
}
(async()=>{
 const all=new Map;
 let pages=1,total;
 for(let p=0;p<pages;p++){
  const batch=await get('?page='+p+'&size=100','list-'+p);
  pages=batch.totalPages;total=batch.totalElements;
  for(const row of batch.content)all.set(row.routeId,row);
 }
 const list=[...all.values()];
 fs.writeFileSync(path.join(dir,'inventory.json'),JSON.stringify(list));
 if(list.length!==total)throw Error('page consistency '+list.length+'/'+total);
 const registered=new Set(require('../data/kr/generated/index.json').routes.filter(r=>r.id.startsWith('kr-bus-ts-bis-')).flatMap(r=>r.sourceRouteIds));
 const todo=list.filter(r=>!registered.has(r.routeId));console.log(list.length,todo.length);
 const errors=[];let next=0;
 await Promise.all([0,1].map(async()=>{while(next<todo.length){
 const {routeId:id}=todo[next++];
 try{
  const times=await get('/'+id+'/timetables','times-'+id);
  if(!times.some(t=>t.operCnt>0||t.stFirstTm))continue;
  await get('/'+id+'/stations','stations-'+id);
  await get('/'+id+'/line','line-'+id);
 }catch(e){errors.push([id,e.message])}
 }}));
 fs.writeFileSync(path.join(dir,'errors.json'),JSON.stringify(errors));console.log(errors.length);
})().catch(e=>{console.error(e);process.exitCode=1});
