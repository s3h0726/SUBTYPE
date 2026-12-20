'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const GBIS='https://www.gbis.go.kr/gbis2014/schBusAPI.action';
const INCHEON='https://bus.incheon.go.kr/inq/';
const TSBIS='https://tsbis.kr/api/';
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const put=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(value,null,2)+'\n');fs.renameSync(temp,file)};
function options(argv){
 const get=name=>{const i=argv.indexOf(name);if(i<0||!argv[i+1])throw Error('Missing '+name);return argv[i+1]};
 return{mode:get('--mode'),cache:path.resolve(get('--cache')),index:path.resolve(get('--index')),base:argv.includes('--base')?path.resolve(get('--base')):null};
}
function client(root){
 const last=new Map();
 async function read(key,url,form,options={}){
  if(!/^[a-z0-9_-]+$/i.test(key))throw Error('Unsafe cache key');
  const file=path.join(root,key+'.json.gz'),evidence=file+'.source.json',method=form?'POST':'GET';
  if(fs.existsSync(file)&&fs.existsSync(evidence)){
   const bytes=zlib.gunzipSync(fs.readFileSync(file)),source=json(evidence);
   if(source.sha256!==sha(bytes)||source.url!==url||source.method!==method||JSON.stringify(source.form||null)!==JSON.stringify(form||null))throw Error('CACHE_EVIDENCE_MISMATCH:'+key);
   return{data:JSON.parse(bytes),source,file};
  }
  const host=new URL(url).host;
  let error;
  for(let attempt=0;attempt<3;attempt++){
   const delay=Math.max(0,400-(Date.now()-(last.get(host)||0)));if(delay)await wait(delay);
   last.set(host,Date.now());
   try{
    const r=await fetch(url,{method,body:form?(options.rawBody?form:options.jsonBody?JSON.stringify(form):new URLSearchParams(form)):undefined,headers:options.jsonBody?{...options.headers,'Content-Type':'application/json'}:options.headers,signal:AbortSignal.timeout(30000)});
    if(!r.ok){
     const e=Error('HTTP '+r.status);e.retryable=r.status===429||r.status>=500;throw e;
    }
    const bytes=Buffer.from(await r.arrayBuffer()),data=JSON.parse(bytes);
    const source={url,method,form:form||null,...(options.jsonBody?{jsonBody:true}:{}),retrievedAt:new Date().toISOString(),sha256:sha(bytes)};
    fs.mkdirSync(root,{recursive:true});
    fs.writeFileSync(file+'.tmp',zlib.gzipSync(bytes));fs.renameSync(file+'.tmp',file);
    put(evidence,source);
    return{data,source,file};
   }catch(e){error=e;if(e.retryable===false||attempt===2)break;await wait(500*2**attempt);}
  }
  throw error;
 }
 return{read};
}
const keywords=['0','1','2','3','4','5','6','7','8','9','M','G','P','A','B','C','H','N'];
const gbisForm=(keyword,page)=>({cmd:'searchAllJson',searchKeyword:keyword,pageOfRoute:String(page),pageOfBus:'1',pageOfSubway:'1',pageOfPOI:'1',searchGubun:'route',routeNameType:/^\d$/.test(keyword)?'number':'string'});
async function collectInventory(c){
 const gbis=new Map(),pages=[],failures=[];
 for(const keyword of keywords){
  let page=1,totalPages=1,total=null,seen=0;
  do{
   try{
    const {data,source}=await c.read('gbis-inventory-'+keyword+'-'+page,GBIS,gbisForm(keyword,page));
    const result=data?.result?.busRoute;
    if(!data.success||!result||!Number.isInteger(Number(result.totalCount))||!Array.isArray(result.list))throw Error('INVALID_OFFICIAL_INVENTORY');
    const reported=Number(result.totalCount);
    if(total===null){total=reported;totalPages=Math.max(1,Math.ceil(total/10));}
    else if(reported!==total)throw Error('INVENTORY_COUNT_CHANGED');
    if(result.list.length>10||!result.list.every(row=>typeof row.routeId==='string'&&row.routeId&&row.routeNm&&row.adminNm))throw Error('INVALID_OFFICIAL_ROUTE_ROW');
    for(const row of result.list){
     if(gbis.has(row.routeId)&&JSON.stringify(gbis.get(row.routeId))!==JSON.stringify(row))throw Error('CONFLICTING_OFFICIAL_ROUTE_ID:'+row.routeId);
     gbis.set(row.routeId,row);
    }
    seen+=result.list.length;
    pages.push({keyword,page,rows:result.list.length,total:reported,...source});
   }catch(error){failures.push({source:'gbis',keyword,page,reason:error.message});break}
   page++;
  }while(page<=totalPages);
  if(total!==null&&seen!==total)failures.push({source:'gbis',keyword,reason:'INVENTORY_ROW_COUNT_MISMATCH',expected:total,actual:seen});
  console.log('GBIS',keyword,gbis.size);
 }
 let incheon=[],incheonSource=null;
 try{
  const {data,source}=await c.read('incheon-inventory',INCHEON+'selectRouteSearchList.do',{searchWord:'',routeid:''});
  if(!Array.isArray(data.routeList)||!data.routeList.length||!data.routeList.every(row=>row.routeid&&row.routeno))throw Error('INVALID_OFFICIAL_INVENTORY');
  if(new Set(data.routeList.map(r=>r.routeid)).size!==data.routeList.length)throw Error('DUPLICATE_OFFICIAL_INVENTORY_ID');
  incheon=data.routeList;incheonSource=source;
 }catch(error){failures.push({source:'incheon',reason:error.message});}
 return{checkedAt:new Date().toISOString(),gbis:{routes:[...gbis.values()],queryCoverage:keywords,complete:!failures.some(e=>e.source==='gbis'),pages},incheon:{routes:incheon,complete:!failures.some(e=>e.source==='incheon'),source:incheonSource},failures};
}
function existingIds(index,source){
 const result=new Set(),prefix='kr-bus-'+(source==='tsbis'?'ts-bis':source)+'-';
 for(const route of index.routes||[]){
  if(route.id.startsWith(prefix))result.add(route.id.slice(prefix.length));
  const match=source==='gbis'?/gbis\.go\.kr/:source==='tsbis'?/tsbis\.kr/:source==='busan'?/bus\.busan\.go\.kr/:/bus\.incheon\.go\.kr/;
  if((route.sourceRefs||[]).some(ref=>match.test(ref.url||''))){
   for(const id of route.sourceRouteIds||[])result.add(String(id));
   for(const ref of route.sourceRefs||[])if(match.test(ref.url||'')&&ref.routeId)result.add(String(ref.routeId));
   if(route.operationalEvidence?.routeId)result.add(String(route.operationalEvidence.routeId));
  }
 }
 return result;
}
async function collectTsbisInventory(c){
 const records=new Map(),pages=[],failures=[];
 let total=null,pageCount=1;
 for(let page=0;page<pageCount;page++){
  try{
   const {data,source}=await c.read('tsbis-inventory-'+page,TSBIS+'routes?page='+page+'&size=100');
   const result=data?.data;
   if(data.success!==true||!Array.isArray(result?.content)||!Number.isInteger(result.totalElements)||!Number.isInteger(result.totalPages)||result.page!==page)throw Error('INVALID_OFFICIAL_INVENTORY');
   if(total===null){total=result.totalElements;pageCount=result.totalPages}
   else if(total!==result.totalElements||pageCount!==result.totalPages)throw Error('INVENTORY_COUNT_CHANGED');
   for(const route of result.content){
    if(!route.routeId||!route.adminId||!route.routeNm||!route.adminNm1||!route.adminNm2)throw Error('INVALID_OFFICIAL_ROUTE_ROW');
    if(records.has(route.routeId))throw Error('DUPLICATE_OFFICIAL_ROUTE_ID:'+route.routeId);
    records.set(route.routeId,route);
   }
   pages.push({page,rows:result.content.length,total:result.totalElements,...source});
   if(page%10===0)console.log('TS-BIS inventory',page+1,'/',pageCount);
  }catch(error){failures.push({page,reason:error.message});break;}
 }
 if(records.size!==total)failures.push({reason:'INVENTORY_ROW_COUNT_MISMATCH',expected:total,actual:records.size});
 return{checkedAt:new Date().toISOString(),routes:[...records.values()],total,complete:!failures.length,pages,failures};
}
async function collectTsbisDetails(c,inventory,index,operatorEvidence){
 const existing=existingIds(index,'tsbis'),missing=inventory.routes.filter(row=>!existing.has(String(row.routeId)));
 const selected=missing.filter(row=>operatorEvidence[String(row.routeId)]);
 const failures=[];
 console.log(JSON.stringify({missing:missing.length,officialOperatorEvidence:selected.length}));
 let done=0;
 for(const row of selected){
  const id=String(row.routeId);
  for(const kind of ['stations','line','timetables']){
   try{const {data}=await c.read('tsbis-'+id+'-'+kind,TSBIS+'routes/'+encodeURIComponent(id)+'/'+kind);if(data.success!==true||!Array.isArray(data.data))throw Error('OFFICIAL_RESPONSE_UNAVAILABLE');}
   catch(error){failures.push({source:'tsbis',id,kind,reason:error.message});}
  }
  if(++done%25===0)console.log('TS-BIS detail',done,'/',selected.length);
 }
 return{checkedAt:new Date().toISOString(),missing,selected: selected.map(r=>r.routeId),unresolvedOperator:missing.filter(r=>!operatorEvidence[String(r.routeId)]).map(r=>r.routeId),failures};
}
function tsbisOperatorEvidence(inventory,root){
 const dir=path.join(root,'data/kr/canonical/tsbis-source'),old=json(path.join(dir,'inventory.json')).routes;
 const operators=json(path.join(dir,'operators.json')).operators;
 const byId=new Map(old.map(r=>[String(r.route_id),r])),result={};
 for(const current of inventory.routes){
  const raw=byId.get(String(current.routeId)),operator=raw&&operators[raw.company_id];
  if(!operator?.name||!operator.url||!operator.retrievedAt)continue;
  if(raw.use_yn!=='Y'||String(raw.route_nm)!==String(current.routeNm)||String(raw.admin_id)!==String(current.adminId)||
    String(raw.st_sta_id)!==String(current.stStaId)||String(raw.ed_sta_id)!==String(current.edStaId))continue;
  result[current.routeId]={companyId:raw.company_id,name:operator.name,url:operator.url,retrievedAt:operator.retrievedAt,sourceRouteId:current.routeId,identityFields:['routeId','routeNumber','adminId','originId','destinationId']};
 }
 return result;
}
async function collectDetails(c,inventory,index){
 const missing={gbis:[],incheon:[]},failures=[];
 const gbisIds=existingIds(index,'gbis'),incheonIds=existingIds(index,'incheon');
 for(const row of inventory.gbis.routes)if(row.adminNm.startsWith('경기도')&&!gbisIds.has(row.routeId))missing.gbis.push(row);
 for(const row of inventory.incheon.routes)if(!incheonIds.has(String(row.routeid)))missing.incheon.push(row);
 console.log(JSON.stringify({missingGbis:missing.gbis.length,missingIncheon:missing.incheon.length}));
 let completed=0;
 for(const row of missing.gbis){
  const id=row.routeId;
  for(const [kind,cmd] of [['detail','searchRouteJson'],['geometry','searchMapLineJson']]){
   try{const {data}=await c.read('gbis-'+id+'-'+kind,GBIS,{cmd,routeId:id});if(!data.success)throw Error('OFFICIAL_RESPONSE_UNAVAILABLE');}
   catch(error){failures.push({source:'gbis',id,kind,reason:error.message});}
  }
  if(++completed%25===0)console.log('GBIS detail',completed,'/',missing.gbis.length);
 }
 for(const row of missing.incheon){
  const id=String(row.routeid);
  try{await c.read('incheon-'+id+'-detail',INCHEON+'selectRouteDetailInfo.do?routeid='+encodeURIComponent(id)+'&isPc=true');}
  catch(error){failures.push({source:'incheon',id,kind:'detail',reason:error.message});}
 }
 return{checkedAt:new Date().toISOString(),missing,failures};
}
async function main(){
 const o=options(process.argv.slice(2)),c=client(o.cache);
 if(o.mode==='inventory'){
  const result=await collectInventory(c);put(path.join(o.cache,'inventory.json'),result);
  console.log(JSON.stringify({gbis:result.gbis.routes.length,incheon:result.incheon.routes.length,failures:result.failures}));
 }else if(o.mode==='details'){
  const result=await collectDetails(c,json(path.join(o.cache,'inventory.json')),json(o.index));put(path.join(o.cache,'details-report.json'),result);
  console.log(JSON.stringify({gbis:result.missing.gbis.length,incheon:result.missing.incheon.length,failures:result.failures.length}));
 }else if(o.mode==='tsbis-inventory'){
  const result=await collectTsbisInventory(c);put(path.join(o.cache,'tsbis-inventory.json'),result);
  console.log(JSON.stringify({tsbis:result.routes.length,total:result.total,failures:result.failures}));
 }else if(o.mode==='tsbis-details'){
  if(!o.base)throw Error('Missing --base for verified historical operator evidence');
  const inventory=json(path.join(o.cache,'tsbis-inventory.json')),evidence=tsbisOperatorEvidence(inventory,o.base);
  put(path.join(o.cache,'tsbis-operator-evidence.json'),evidence);
  const result=await collectTsbisDetails(c,inventory,json(o.index),evidence);
  put(path.join(o.cache,'tsbis-details-report.json'),result);
  console.log(JSON.stringify({missing:result.missing.length,selected:result.selected.length,failures:result.failures.length}));
 }else throw Error('Unknown mode');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={client,collectInventory,collectDetails,collectTsbisInventory,collectTsbisDetails,tsbisOperatorEvidence,existingIds,gbisForm};
