'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const root='http://bus.busan.go.kr/busanBIMS/',decoder=new TextDecoder('euc-kr');
const parse=(text,tag)=>[...text.matchAll(new RegExp('<'+tag+'\\s+([^>]+)/>','g'))].map(m=>Object.fromEntries([...m[1].matchAll(/(\w+)=["']([^"']*)["']/g)].map(x=>[x[1],x[2].replaceAll('&amp;','&').replaceAll('&quot;','"')])));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const districts=['강서구','금정구','기장군','남구','동구','동래구','부산진구','북구','사상구','사하구','서구','수영구','연제구','영도구','중구','해운대구'];
function koreanEncoder(){
 const table=new Map();
 for(let a=0x81;a<=0xfe;a++)for(let b=0x41;b<=0xfe;b++){const c=decoder.decode(Uint8Array.of(a,b));if(c.length===1&&!c.includes('\ufffd'))table.set(c,'%'+a.toString(16)+'%'+b.toString(16))}
 return s=>[...s].map(c=>c.charCodeAt(0)<128?encodeURIComponent(c):table.get(c)||(()=>{throw Error('공식 검색어 인코딩 불가')})()).join('');
}
function readCached(cache,key){
 const file=path.join(cache,key+'.xml.gz'),source=JSON.parse(fs.readFileSync(file+'.source.json')),bytes=zlib.gunzipSync(fs.readFileSync(file));
 if(sha(bytes)!==source.sha256)throw Error('SOURCE_HASH_MISMATCH');
 return{key,text:decoder.decode(bytes),bytes,source};
}
async function collect(base,cache){
 const encode=koreanEncoder(),registered=new Set(JSON.parse(fs.readFileSync(path.join(base,'data/kr/generated/index.json'))).routes.filter(r=>r.regionId==='busan'&&r.id.startsWith('kr-bus-busan-')).map(r=>r.id.slice('kr-bus-busan-'.length))),failures=[],rows=[],selected=[],sourcePages=[];
 let last=0;
 async function get(key,relative){
  const url=root+relative,file=path.join(cache,key+'.xml.gz');
  if(fs.existsSync(file)&&fs.existsSync(file+'.source.json')){const r=readCached(cache,key);if(r.source.url!==url)throw Error('CACHE_REQUEST_MISMATCH');return r;}
  await wait(Math.max(0,400-(Date.now()-last)));last=Date.now();
  const r=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);
  const bytes=Buffer.from(await r.arrayBuffer()),source={url,method:'GET',retrievedAt:new Date().toISOString(),sha256:sha(bytes)};
  fs.writeFileSync(file,zlib.gzipSync(bytes));fs.writeFileSync(file+'.source.json',JSON.stringify(source)+'\n');
  return{key,text:decoder.decode(bytes),bytes,source};
 }
 const general=await get('busan-general-inventory','bus_map/BLineTypeList.asp?btype=G');sourcePages.push(general.source);
 const generalRows=parse(general.text,'lineno');
 const villages=new Map();
 for(const district of districts)try{
  const r=await get('busan-village-inventory-'+district,'bus_map/frm_busRoute.asp?key='+encode(district));sourcePages.push(r.source);
  for(const m of r.text.matchAll(/value="(\d+)_([^"]+)"/g))if(m[2].includes(district))villages.set(m[1],{id:m[1],key:m[2],number:m[2],village:true});
 }catch(e){failures.push({district,reason:e.message});}
 console.log('Busan inventory general',generalRows.length,'village',villages.size);
 for(const row of generalRows.map(r=>({key:r.val1,number:r.val2,village:false})).concat([...villages.values()])){
  try{
   let id=row.id,shape=null;
   if(!id||!registered.has(id)){
    shape=await get('busan-shape-'+Buffer.from(row.key).toString('hex'),'Ajax/busLineCoordList.asp?busLineid='+encode(row.key));
    const coords=parse(shape.text,'coord'),actualId=coords[0]?.value1;
    if(!/^\d+$/.test(actualId||'')||id&&id!==actualId)throw Error('OFFICIAL_ROUTE_ID_UNAVAILABLE');
    id=actualId;
   }
   rows.push({...row,id});
   if(registered.has(id))continue;
   const detail=await get('busan-detail-'+id,'Ajax/busLineList.asp?optBusNum='+id),operator=await get('busan-operator-'+id,'Ajax/busCoInfo2.asp?optCoID='+id);
   selected.push({id,key:row.key,number:row.number,village:row.village,shapeKey:shape.key,detailKey:detail.key,operatorKey:operator.key});
   if(selected.length%20===0)console.log('Busan detail',selected.length);
  }catch(e){failures.push({key:row.key,id:row.id||null,number:row.number,village:row.village,reason:e.message});}
 }
 const report={checkedAt:new Date().toISOString(),generalCount:generalRows.length,villageCount:villages.size,sourcePages,rows,selected,failures};
 fs.writeFileSync(path.join(cache,'busan-report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({inventory:generalRows.length+villages.size,identified:rows.length,selected:selected.length,failures:failures.length}));
}
if(require.main===module){const a=process.argv.slice(2),get=k=>{const i=a.indexOf(k);if(i<0)throw Error('Missing '+k);return path.resolve(a[i+1])};collect(get('--base'),get('--cache')).catch(e=>{console.error(e.message);process.exitCode=1});}
module.exports={parse,readCached,collect};
