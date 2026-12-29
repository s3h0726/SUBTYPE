'use strict';
const fs=require('fs'),path=require('path'),dir=process.argv[2],decoder=new TextDecoder('euc-kr'),table=new Map();
fs.mkdirSync(dir,{recursive:true});
for(let a=0x81;a<=0xfe;a++)for(let b=0x41;b<=0xfe;b++){const c=decoder.decode(Uint8Array.of(a,b));if(c.length===1&&!c.includes('\ufffd'))table.set(c,'%'+a.toString(16)+'%'+b.toString(16))}
const encode=s=>[...s].map(c=>table.get(c)||encodeURIComponent(c)).join('');
const districts='강서구 금정구 기장군 남구 동구 동래구 부산진구 북구 사상구 사하구 서구 수영구 연제구 영도구 중구 해운대구'.split(' ');
const base='https://bus.busan.go.kr/busanBIMS/';
async function get(file,rel){
 const target=path.join(dir,file);
 if(fs.existsSync(target))return fs.readFileSync(target,'utf8');
 await new Promise(r=>setTimeout(r,220));
 const r=await fetch(base+rel,{signal:AbortSignal.timeout(18000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 const s=decoder.decode(await r.arrayBuffer());fs.writeFileSync(target,s);return s;
}
(async()=>{
 const all=new Map,known=new Set(require('../data/kr/generated/index.json').routes.map(x=>x.id)),codes=new Map;
 const xml=await get('numbers.xml','bus_map/BLineTypeList.asp?btype=G');
 for(const [,code,name] of xml.matchAll(/<lineno val1=['"]([^'"]+)['"] val2=['"]([^'"]+)['"]/g))codes.set(name,code);
 for(const k of [...'0123456789',...districts]){
 const t=await get('search-'+k+'.html','bus_map/frm_busRoute.asp?key='+encode(k));
 for(const [,id,n] of t.matchAll(/value="(\d+)_([^"]+)"/g))all.set(id,n);
 }
 const results=[];
 for(const [id,name] of all){
 const record={id,name};results.push(record);
 if(known.has('kr-bus-busan-'+id)){record.status='existing';continue}
 if(/임시|DRT|수요응답/.test(name)){record.status='excluded';continue}
 try{
 const key=encode(codes.get(name)||name),rel='Ajax/busLineCoordList.asp?busLineid='+key;
 record.source=base+rel;
 const shape=await get('shape-'+id+'.xml',rel);
 if(!shape.includes('value1="'+id+'"')||shape.split('<coord ').length<4)throw Error('missing or mismatched shape');
 await get('detail-'+id+'.xml','Ajax/busLineList.asp?optBusNum='+id);
 await get('operator-'+id+'.xml','Ajax/busCoInfo2.asp?optCoID='+id);
 record.status='fetched';
 }catch(e){record.status=e.message}
 }
 fs.writeFileSync(path.join(dir,'inventory.json'),JSON.stringify(results));
 console.log(results.reduce((o,r)=>(o[r.status]=(o[r.status]||0)+1,o),{}));
})().catch(e=>{console.error(e);process.exitCode=1});
