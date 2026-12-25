'use strict';
const fs=require('fs'),{isDeepStrictEqual}=require('util');
const lib=require('../tools/lib/kr-canonical.cjs'),{decode}=require('../tools/lib/kr-payload.cjs');
const rows=lib.assembleCanonicalRoutes(lib.readBatches(process.cwd()));
const index=require('../data/kr/generated/index.json');
const next=new Map(rows.routes.map(r=>[r.id,r]));
const bad=[],onlyOrder=[];
for(const row of index.routes){
 const r=decode(JSON.parse(fs.readFileSync(row.lazySource))).route;
 const x=next.get(row.id);
 for(const j of r.verifiedJourneys){
  const match=x?.verifiedJourneys.find(q=>q.id===j.id);
  if(JSON.stringify(j)===JSON.stringify(match))continue;
  if(isDeepStrictEqual(j,match))onlyOrder.push([row.id,j.id]);
  else bad.push([row.id,j.id,!match?'missing':Object.keys({...j,...match}).filter(k=>!isDeepStrictEqual(j[k],match[k]))]);
 }
}
console.log('Main baseline / order only',onlyOrder.length,onlyOrder.slice(0,3),'value differences',bad.length,bad.slice(0,5));
fs.writeFileSync('evidence/baseline.json',JSON.stringify({onlyOrder,bad},null,2));