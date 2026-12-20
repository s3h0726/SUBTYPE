'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const {client}=require('./kr-bis-append-collect.cjs');
const {ko}=require('./lib/kr-city-model.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function zipFiles(bytes){
 let e=bytes.length-22;
 while(e>=Math.max(0,bytes.length-65557)&&bytes.readUInt32LE(e)!==0x06054b50)e--;
 if(e<Math.max(0,bytes.length-65557))throw Error('XLSX_ZIP_DIRECTORY_MISSING');
 const count=bytes.readUInt16LE(e+10),entries=new Map();let cursor=bytes.readUInt32LE(e+16);
 for(let i=0;i<count;i++){
  if(bytes.readUInt32LE(cursor)!==0x02014b50)throw Error('XLSX_ZIP_DIRECTORY_INVALID');
  const method=bytes.readUInt16LE(cursor+10),size=bytes.readUInt32LE(cursor+20),fileLen=bytes.readUInt16LE(cursor+28),extra=bytes.readUInt16LE(cursor+30),comment=bytes.readUInt16LE(cursor+32),local=bytes.readUInt32LE(cursor+42);
  const name=bytes.toString('utf8',cursor+46,cursor+46+fileLen);
  if(bytes.readUInt32LE(local)!==0x04034b50)throw Error('XLSX_ZIP_ENTRY_INVALID');
  const start=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28),data=bytes.subarray(start,start+size);
  if(/^xl\/(sharedStrings\.xml|worksheets\/sheet1\.xml)$/.test(name)){if(![0,8].includes(method))throw Error('XLSX_ZIP_METHOD_UNSUPPORTED');entries.set(name,(method===8?zlib.inflateRawSync(data):data).toString('utf8'));}
  cursor+=46+fileLen+extra+comment;
 }
 return entries;
}
const unescape=s=>String(s||'').replace(/&(?:amp|lt|gt|quot|apos|#[0-9]+|#x[0-9A-Fa-f]+);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"})[m]??String.fromCodePoint(m.startsWith('&#x')?parseInt(m.slice(3,-1),16):Number(m.slice(2,-1))));
const textNodes=s=>[...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>unescape(m[1])).join('');
function xlsxRows(bytes){
 const entries=zipFiles(bytes),shared=[...(entries.get('xl/sharedStrings.xml')||'').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>textNodes(m[1]));
 const sheet=entries.get('xl/worksheets/sheet1.xml');if(!sheet)throw Error('XLSX_SHEET_MISSING');
 const rows=[];
 for(const row of sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)){
  const cells=[];
  for(const c of row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)){
   const address=c[1].match(/\br="([A-Z]+)\d+"/)?.[1];if(!address)continue;
   const col=[...address].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1;
   const value=c[2].match(/<v>([\s\S]*?)<\/v>/)?.[1]||'';
   cells[col]=/\bt="s"/.test(c[1])?shared[Number(value)]:/\bt="inlineStr"/.test(c[1])?textNodes(c[2]):unescape(value);
  }rows.push(cells);
 }
 return rows;
}
async function latestFile(cache,dataset,kind,infSeq){
 const url=`https://data.seoul.go.kr/dataList/${dataset}/${kind}/1/datasetView.do`;
 const page=await fetch(url,{signal:AbortSignal.timeout(30000)});if(!page.ok)throw Error('HTTP '+page.status);
 const text=await page.text(),files=[...text.matchAll(/title="([^"]*?\((\d{8})\)\.xlsx)"[^>]*onclick="javascript:downloadFile\('(\d+)'\);"/g)].map(m=>({name:m[1],date:m[2],seq:m[3]})).sort((a,b)=>b.date.localeCompare(a.date));
 if(!files.length)throw Error('LATEST_OFFICIAL_FILE_MISSING');
 const latest=files[0],form={infId:dataset,seq:latest.seq,infSeq,seqNo:''},download='https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?useCache=false';
 const r=await fetch(download,{method:'POST',body:new URLSearchParams(form),signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('HTTP '+r.status);
 const bytes=Buffer.from(await r.arrayBuffer());if(bytes.subarray(0,2).toString()!=='PK')throw Error('OFFICIAL_XLSX_DOWNLOAD_INVALID');
 const file=path.join(cache,`seoul-${dataset}-${latest.date}.xlsx`);fs.writeFileSync(file,bytes);
 return{rows:xlsxRows(bytes),source:{url,download,form,sourceDate:latest.date,retrievedAt:new Date().toISOString(),sha256:sha(bytes),file:path.basename(file)}};
}
async function collect(base,cache){
 const c=client(cache),basics=await latestFile(cache,'OA-15066','F','1'),stops=await latestFile(cache,'OA-1095','S','2');
 const metadata=new Map(),byId=new Map(),failures=[];
 for(const row of basics.rows.slice(1))if(row.length>=5&&row[1]){const number=String(row[1]);if(!metadata.has(number))metadata.set(number,[]);metadata.get(number).push({operator:row[0],category:row[2],origin:row[3],destination:row[4]});}
 for(const row of stops.rows.slice(1)){const [id,number,sequence,stopId,ars,name,lng,lat]=row;if(!id||!number||!stopId||!Number.isFinite(Number(sequence))){failures.push({reason:'INVALID_SOURCE_STOP_ROW'});continue;}if(!byId.has(id))byId.set(id,{routeId:id,routeNumber:number,stops:[]});const target=byId.get(id);if(target.routeNumber!==number)throw Error('OFFICIAL_ROUTE_NUMBER_CONFLICT');target.stops.push({sequence:Number(sequence),stopId,name,latitude:Number(lat),longitude:Number(lng)});}
 const index=JSON.parse(fs.readFileSync(path.join(base,'data/kr/generated/index.json'))),registered=new Set(index.routes.filter(r=>r.id.startsWith('kr-bus-seoul-')).map(r=>r.id.slice('kr-bus-seoul-'.length)));
 const missing=[...byId.values()].filter(row=>!registered.has(row.routeId)),selected=[],unresolvedOperator=[];
 console.log('Seoul latest published inventory',byId.size,'missing',missing.length);
 for(const row of missing){
  row.stops.sort((a,b)=>a.sequence-b.sequence);
  const candidates=metadata.get(row.routeNumber)||[];
  const names=[...new Set(candidates.map(m=>ko(m.operator)).filter(Boolean))];
  if(names.length!==1){unresolvedOperator.push(row.routeId);continue;}
  const id=row.routeId;let good=true;
  for(const [kind,endpoint] of [['geometry','selectBusLineList.do'],['stops','selectBusLineStnXMLList.do']])try{
   const {data}=await c.read('seoul-'+id+'-'+kind,'https://topis.seoul.go.kr/map/busMap/'+endpoint,{routId:id,...kind==='stops'?{url:'/getBusPosByRtidDetourAt',url2:'/getStaionByRoute'}:{}});
   if(!Array.isArray(data.rows)||data.rows.length<2)throw Error('EMPTY_OFFICIAL_RESPONSE');
  }catch(e){good=false;failures.push({id,kind,reason:e.message});}
  if(good)selected.push({id,operator:names[0],metadata:candidates});
 }
 fs.writeFileSync(path.join(cache,'seoul-report.json'),JSON.stringify({checkedAt:new Date().toISOString(),routes:[...byId.values()].map(r=>({routeId:r.routeId,routeNumber:r.routeNumber})),missing,selected,unresolvedOperator,sources:[basics.source,stops.source],failures},null,2)+'\n');
 console.log(JSON.stringify({inventory:byId.size,missing:missing.length,selected:selected.length,unresolvedOperator:unresolvedOperator.length,failures:failures.length}));
}
if(require.main===module){const argv=process.argv.slice(2),get=k=>{const i=argv.indexOf(k);if(i<0)throw Error('Missing '+k);return path.resolve(argv[i+1])};collect(get('--base'),get('--cache')).catch(e=>{console.error(e.message);process.exitCode=1});}
module.exports={xlsxRows,collect};
