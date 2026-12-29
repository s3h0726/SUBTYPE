'use strict';
const fs=require('fs'),path=require('path'),z=require('zlib');
const dir=process.argv[2];if(!dir)throw Error('Pass a dated cache directory');
fs.mkdirSync(dir,{recursive:true});
const url='https://www.gbis.go.kr/gbis2014/schBusAPI.action';
async function read(name,body){
 const file=path.join(dir,name+'.json.gz');
 if(fs.existsSync(file))return JSON.parse(z.gunzipSync(fs.readFileSync(file)));
 for(let i=0;i<3;i++)try{
 const res=await fetch(url,{method:'POST',body:new URLSearchParams(body),signal:AbortSignal.timeout(16000)});
 const raw=await res.text(),obj=JSON.parse(raw);if(!res.ok||!obj.success)throw Error('GBIS '+res.status);
 fs.writeFileSync(file,z.gzipSync(raw));return obj;
 }catch(e){if(i===2)throw e;await new Promise(r=>setTimeout(r,1200*(i+1)))}
}
const errors=[];
async function each(rows,fn){
 let cursor=0;
 await Promise.all(Array.from({length:3},async()=>{while(cursor<rows.length){
 const row=rows[cursor++];try{await fn(row)}catch(e){errors.push([row,e.message])}
 await new Promise(r=>setTimeout(r,180));
 }}));
}
(async()=>{
 const inventory=new Map,keys=[...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
 await each(keys,async key=>{
 let pages=1;
 for(let page=1;page<=pages;page++){
 const r=await read('inventory-'+key+'-'+page,{cmd:'searchAllJson',searchKeyword:key,pageOfRoute:page,pageOfBus:1,pageOfSubway:1,pageOfPOI:1,searchGubun:'route',routeNameType:/\d/.test(key)?'number':'string'});
 const t=r.result.busRoute;pages=Math.ceil(Number(t.totalCount)/10);
 for(const row of t.list||[])if(row.adminNm?.startsWith('경기도'))inventory.set(row.routeId,row);
 }
 console.log(key,inventory.size);
 });
 const rows=[...inventory.values()].sort((a,b)=>a.routeId.localeCompare(b.routeId));
 fs.writeFileSync(path.join(dir,'inventory.json'),JSON.stringify(rows));
 const previous=new Map(require('../data/kr/generated/index.json').routes.map(r=>[r.id,r]));
 const todo=rows.filter(r=>(previous.get('kr-bus-gbis-'+r.routeId)?.serviceCount||0)<2);
 console.log('unmatched or single direction',todo.length);
 await each(todo,async({routeId})=>{
 await read(routeId+'-detail',{cmd:'searchRouteJson',routeId});
 await read(routeId+'-geometry',{cmd:'searchMapLineJson',routeId});
 });
 fs.writeFileSync(path.join(dir,'errors.json'),JSON.stringify(errors));
 console.log('failed',errors.length);
})().catch(e=>{console.error(e);process.exitCode=1});
