'use strict';
// Public line search forms for the four external systems referenced by Gwangju.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const dir=process.argv[2];
fs.mkdirSync(dir,{recursive:true});
async function collect(area,inventoryOnly=false){
 if(area==='gwangju'&&!inventoryOnly&&process.argv.includes('--local'))return;
 const base=area==='gwangju'?'https://bus.jeonnam-gwangju.go.kr/busmap/':(['naju','hwasun'].includes(area)?'https':'http')+'://bis.'+area+'.go.kr/busmap/';
 const page=await fetch(base+'lineSearch',{signal:AbortSignal.timeout(20000)});
 if(!page.ok)throw Error(String(page.status));
 const headers={Referer:base+'lineSearch',Cookie:page.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),'X-Requested-With':'XMLHttpRequest'};
 const html=await page.text(),token=html.match(/name="csrf-token" content="([^"]+)"/)?.[1];
 if(token)headers['X-CSRF-TOKEN']=token;
 async function post(kind,params,key){
  const file=path.join(dir,area+'-'+key+'.json.gz');
  if(fs.existsSync(file))return JSON.parse(z.gunzipSync(fs.readFileSync(file)));
  const r=await fetch(base+kind,{method:'POST',headers,body:new URLSearchParams(params),signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error(kind+' '+r.status);
  const data=await r.json();
  // Retain public transport facts only, including company names.
  if(data.detail)delete data.detail.TEL_NO;
  fs.writeFileSync(file,z.gzipSync(JSON.stringify(data)));return data;
 }
 const list=await post(area==='gwangju'?'lineSearchListTemp2?auth=null':'lineSearchList',{LINE_NAME:'',LINE_ID:''},'inventory');
 if(inventoryOnly)return;
 console.log(area,list.list.length);
 if(process.argv.includes('--details')){
  const candidates=area==='gwangju'?list.list.filter(l=>l.METRO_FLAG):list.list.filter(l=>{
   const external=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(dir,'gwangju-inventory.json.gz')))).list;
   return external.some(x=>x.METRO_URL?.includes(area)&&x.LINE_NAME.slice(2)===l.LINE_NAME.replace(/^\[\d+\]/,'').split('(')[0]);
  });
  const tasks=area==='gwangju'?['lineStationListTemp2','lineLinkListTemp2','lineDetailTemp2']:['lineStationList','lineLinkList',area==='naju'?'lineView':'lineDetail',...(area==='naju'?[]:['lineDetailStationList'])];
  let failures=0;
  for(const item of candidates){
   for(const [i,kind] of tasks.entries()){
    const key=item.LINE_ID+'-'+['stops','shape','info','ordered'][i];
    if(fs.existsSync(path.join(dir,area+'-'+key+'.json.gz')))continue;
    await new Promise(resolve=>setTimeout(resolve,420));
    try{await post(kind,{LINE_ID:item.LINE_ID},key)}
    catch(e){if(++failures<5)console.error(area,key,e.message)}
    if(failures>=10)throw Error(area+' collection interrupted');
   }
  }
  console.log(area,'incomplete requests',failures);
  if(failures)process.exitCode=1;
 }
 if(process.argv.includes('--sample')&&area!=='gwangju'){
  const item=list.list.find(x=>x.LINE_NAME.includes('200('))||list.list[0];
  const stops=await post('lineStationList',{LINE_ID:item.LINE_ID},item.LINE_ID+'-stops');
  console.log(area,JSON.stringify(stops).slice(0,200));
 }
}
(async()=>{
 if(!fs.existsSync(path.join(dir,'gwangju-inventory.json.gz')))await collect('gwangju',true);
 const results=await Promise.allSettled(['naju','damyang','hwasun','hampyeong','gwangju'].map(area=>collect(area)));
 for(const r of results)if(r.status==='rejected'){console.error(r.reason.message);process.exitCode=1}
})().catch(e=>{console.error(e.message);process.exitCode=1});
