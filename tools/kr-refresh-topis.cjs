'use strict';
const {topisPost,getLiveOrCached}=require('./kr-seoul-bus-update.cjs');
const fs=require('fs'),path=require('path'),z=require('zlib'),dir=process.argv[2];
fs.mkdirSync(dir,{recursive:true});
(async()=>{
 const current=new Set(require('../data/kr/generated/index.json').routes.map(r=>r.id));
 const rows=(await topisPost('selectBusList.do',{})).filter(r=>!['경기','인천','한강'].includes(r.routType)).map(({routId,routName,rtCd,routType,companyNm,timeFirst,timeLast,stnFirst,stnLast,turnPlaceStationId})=>({routId,routName,rtCd,routType,companyNm,timeFirst,timeLast,stnFirst,stnLast,turnPlaceStationId}));
 fs.writeFileSync(path.join(dir,'inventory.json'),JSON.stringify(rows));
 for(const r of rows){
 if(current.has('kr-bus-seoul-'+r.routId))continue;
 for(const kind of ['geometry','stops']){
 const file=path.join(dir,r.routId+'-'+kind+'.json.gz');
 if(fs.existsSync(file))continue;
 const source=await getLiveOrCached(r.routId,kind);
 if(source?.source==='live-topis')fs.writeFileSync(file,z.gzipSync(JSON.stringify(source)));
 }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
