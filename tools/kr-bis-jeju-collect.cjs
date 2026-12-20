'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {client}=require('./kr-bis-append-collect.cjs'),{parseAllocations}=require('./kr-jeju-build.cjs');
const root='https://bus.jeju.go.kr';
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function collect(base,cache){
 const c=client(cache),numbers=new Set(),rows=new Map(),pages=[],failures=[],selected=[],inactive=[],unresolvedOperator=[];
 for(let category=0;category<=9;category++)try{
  const {data,source}=await c.read('jeju-category-'+category,root+'/publicTrafficInformation/getBusRouteNum',{GROUTE_TYPE:String(category)});
  if(!Array.isArray(data))throw Error('INVALID_OFFICIAL_CATEGORY');
  for(const row of data)for(const match of String(row.GSCHEDULE_NM||'').matchAll(/(?<![0-9])[0-9]{1,4}(?:-[0-9]+)?(?![0-9])/g))numbers.add(match[0]);
  pages.push(source);
 }catch(e){failures.push({category,reason:e.message});}
 for(const number of numbers)try{
  const {data,source}=await c.read('jeju-number-'+number,root+'/data/search/searchSimpleLineListByLineNumAndType',{keyword:number,type:'2'});
  if(!Array.isArray(data))throw Error('INVALID_OFFICIAL_INVENTORY');
  for(const row of data){if(!row.routeId||!row.routeNum)throw Error('INVALID_OFFICIAL_ROUTE_ROW');rows.set(String(row.routeId),row);}
  pages.push(source);
 }catch(e){failures.push({number,reason:e.message});}
 const index=JSON.parse(fs.readFileSync(path.join(base,'data/kr/generated/index.json'))),registered=new Set(index.routes.filter(r=>r.regionId==='jeju'&&r.id.startsWith('kr-bus-jeju-')).flatMap(r=>(r.sourceRouteIds||[]).map(String)));
 const missing=[...rows.values()].filter(r=>!registered.has(String(r.routeId)));
 console.log('Jeju inventory',rows.size,'missing',missing.length);
 let allocations=new Map(),operatorTable=null;
 try{
  const url=root+'/publicTrafficInformation/generalBusSchedule',r=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);
  const bytes=Buffer.from(await r.arrayBuffer());allocations=parseAllocations(bytes.toString('utf8'));
  fs.writeFileSync(path.join(cache,'jeju-current-operator-schedule.html'),bytes);
  operatorTable={url,retrievedAt:new Date().toISOString(),sha256:sha(bytes),file:'jeju-current-operator-schedule.html'};
 }catch(e){failures.push({kind:'operator-schedule',reason:e.message});}
 for(const row of missing){
  const id=String(row.routeId);
  if(row.useYn==='N'||/가상/.test([row.routeNm,row.routeSubNm].join(' '))){inactive.push(id);continue;}
  if(!allocations.has(String(row.routeNum))){unresolvedOperator.push(id);continue;}
  try{
   const {data}=await c.read('jeju-'+id+'-info',root+'/data/search/getLineInfoByLineId',{lineId:id});
   if(data.useYn==='N'||/가상/.test([data.routeNm,data.routeSubNm].join(' '))){inactive.push(id);continue;}
   await c.read('jeju-'+id+'-shape',root+'/data/search/getLinkInfoByLineId',{lineId:id});selected.push(id);
   if(selected.length%25===0)console.log('Jeju detail',selected.length);
  }catch(e){failures.push({id,reason:e.message});}
 }
 const report={checkedAt:new Date().toISOString(),routes:[...rows.values()],pages,missing,selected,inactive,unresolvedOperator,operatorTable,failures};
 fs.writeFileSync(path.join(cache,'jeju-report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({inventory:rows.size,missing:missing.length,selected:selected.length,inactive:inactive.length,unresolvedOperator:unresolvedOperator.length,failures:failures.length}));
}
if(require.main===module){const a=process.argv.slice(2),get=k=>{let i=a.indexOf(k);if(i<0)throw Error('Missing '+k);return path.resolve(a[i+1])};collect(get('--base'),get('--cache')).catch(e=>{console.error(e.message);process.exitCode=1});}
module.exports={collect};
