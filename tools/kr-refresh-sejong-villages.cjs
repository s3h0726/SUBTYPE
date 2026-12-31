'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const [dir,date]=process.argv.slice(2);
const root='https://www.sctc.kr/www/',bis='https://bis.sejong.go.kr/web/traffic/searchBusRouteDetail.do';
const inventory=require('../data/kr/canonical/sejong-source/inventory.json');
fs.mkdirSync(dir,{recursive:true});
const entries=new Map();
async function get(url,opts){
 await new Promise(resolve=>setTimeout(resolve,450));
 const r=await fetch(url,{...opts,signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 return r.text();
}
(async()=>{
 for(const menu of [158,160,161,162,163]){
  const html=await get(root+'page.do?mnucd='+menu);
  for(const m of html.matchAll(/href\s*=\s*"(\/www\/conts\/view\.do\?mnucd=(\d+))"[^>]{0,180}title\s*=\s*"(\d+)번 이동"/g)){
   if(+m[2]>=351&&+m[2]<=376)entries.set(m[3],new URL(m[1],root).href);
  }
 }
 assert(entries.size);
 for(const [number,url] of entries){
  const file=path.join(dir,number+'.json');
  if(fs.existsSync(file))continue;
  try{
   const text=(await get(url)).replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi,' ').replace(/\s+/g,' ');
   const description=text.split('운행개요').at(-1).split('실시간 운행정보')[0].trim();
   assert(description.length<500&&description.includes('운행구간')&&/\d:\d\d/.test(description),number+' 운행표 미확인');
   const records=[];
   for(const row of inventory.filter(x=>x.route_name===number)){
    const detail=JSON.parse(await get(bis,{method:'POST',body:new URLSearchParams({busRouteId:row.route_id})}));
    records.push({row,calls:detail.busRouteDetailList,shape:detail.busRouteDetailMapVoList});
   }
   fs.writeFileSync(file,JSON.stringify({date,number,url,bis,description,records}));
   console.log(number,description.slice(0,58),records.map(x=>x.calls?.length));
  }catch(e){console.error(number,e.message.slice(0,100));process.exitCode=1}
 }
})().catch(e=>{console.error(e.message);process.exitCode=1});
