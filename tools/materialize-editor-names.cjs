#!/usr/bin/env node
'use strict';
// Write published name-editor overrides into actual playable data, in addition
// to the browser's existing runtime fallbacks. Never alter geometry or IDs.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'..'),clean=x=>typeof x==='string'?x.normalize('NFC').trim():'';
const overrides=JSON.parse(fs.readFileSync(path.join(root,'data/editor-overrides.json'),'utf8'));
const stats={indexes:0,routeFiles:0,stationFields:0,lineFields:0,operatorFields:0,serviceFields:0,skippedCompressed:0};
const read=relative=>fs.readFileSync(path.join(root,relative),'utf8');
const write=(relative,text)=>fs.writeFileSync(path.join(root,relative),text);
const {patchRoute,entityNames,patchStation,patchService,stationPatch}=require('./lib/editor-route-overrides.cjs')(overrides,stats);
const sources=[
 ['data/generated/line-index.json','js/line-workspace-data.js'],
 ['data/kr/generated/index.json','js/korea-index-data.js'],
 ['data/hk/generated/index.json','js/hong-kong-index-data.js'],
 ['data/uk/generated/index.json',null],
 ['data/fr/generated/index.json',null],
 ['data/th/generated/index.json',null],
 ['data/tw/generated/network.json',null]
];
const routeFiles=new Set();
function stringifyLike(before,value){
 return JSON.stringify(value,null,(before.startsWith('{\n')||before.startsWith('[\n'))?2:0)+(before.endsWith('\n')?'\n':'');
}
function writeIfChanged(file,content){
 const current=read(file);if(current===content)return false;
 write(file,content);return true;
}
for(const [file,embedded] of sources){
 if(!fs.existsSync(path.join(root,file)))continue;
 const before=read(file),catalog=JSON.parse(before);
 const initial=JSON.stringify(catalog);
 for(const op of catalog.operators||[]){
  const want=clean(overrides.operators?.[op.id]);
  if(want){if(op.names)entityNames(op,want,'operatorFields');else entityNames(op,want,'operatorFields')}
 }
 for(const route of [...(catalog.routes||[]),...(catalog.lines||[])]) {
  patchRoute(route);
  const src=String(route.lazySource||route.generatedSource||'').replace(/^\.\//,'');
  if(/^data\/(?:generated|(?:kr|hk|uk|fr|th|tw)\/generated)\/routes\/[\w.-]+\.json$/.test(src)&&fs.existsSync(path.join(root,src)))routeFiles.add(src);
 }
 for(const pat of catalog.patterns||[])patchService(pat);
 if(file==='data/tw/generated/network.json'){
  for(const route of catalog.lines||[])for(const station of route.stations||[])patchStation(station,stationPatch(route.id));
 }
 if(JSON.stringify(catalog)!==initial){
  write(file,stringifyLike(before,catalog));stats.indexes++;
  if(embedded&&fs.existsSync(path.join(root,embedded))){
   const src=read(embedded);
   const marker=file.includes('/kr/')?'window.TRT_KOREA_INDEX=':file.includes('/hk/')?'window.TRT_HONG_KONG_INDEX=':null;
   if(marker){
    const at=src.indexOf(marker),end=src.lastIndexOf(';\n');
    if(at<0||end<at)throw Error('Cannot synchronize embedded catalog: '+embedded);
    const next=src.slice(0,at+marker.length)+JSON.stringify(catalog)+src.slice(end);
    writeIfChanged(embedded,next);
    if(file.includes('/hk/')){
      const html=read('index.html');
      const hash=crypto.createHash('sha256').update(next).digest('hex').slice(0,12);
      const refreshed=html.replace(/(\.\/js\/hong-kong-index-data\.js)(?:\?v=[^"']*)?/g,'$1?v='+hash);
      if(refreshed!==html)write('index.html',refreshed);
    }
   }
  }
 }
}
const specialFiles=[
 'data/route-overrides/meitetsu-mikawa-yama.json',
 'data/route-overrides/meitetsu-mikawa-umi.json',
 'data/route-overrides/hakodate-west.json',
 'data/route-overrides/hakodate-east.json'
];
for(const file of specialFiles)if(fs.existsSync(path.join(root,file)))routeFiles.add(file);
for(const routeId of Object.keys(overrides.stations||{})){
 // Some rail routes (notably Matsuyama loop directions) are generated outside
 // the canonical index but still have playable route JSON files.
 if(!/^[a-zA-Z0-9._-]+$/.test(routeId))continue;
 const file='data/generated/routes/'+routeId+'.json';
 if(fs.existsSync(path.join(root,file)))routeFiles.add(file);
}
// Catch station overrides that appear in a service data shard, not in the index.
const serviceIds=Object.keys(overrides.services||{});
const krRoutes=path.join(root,'data/kr/generated/routes');
if(fs.existsSync(krRoutes))for(const name of fs.readdirSync(krRoutes)){
 if(!name.endsWith('.json'))continue;
 const file='data/kr/generated/routes/'+name;
 if(routeFiles.has(file))continue;
 // Only high-speed rail shards contain the currently edited named services.
 if(!/(rail|highspeed|ktx|srt)/.test(name))continue;
 const raw=read(file);
 if(serviceIds.some(id=>raw.includes(id)))routeFiles.add(file);
}
for(const file of routeFiles){
 const before=read(file);
 let source;try{source=JSON.parse(before)}catch{continue}
 if(source.encoding&&source.data){
  if(!['subtype-route-gzip-v1','subtype-thailand-gzip-v1'].includes(source.encoding)){
   stats.skippedCompressed++;continue;
  }
  let plain;try{plain=zlib.gunzipSync(Buffer.from(source.data,'base64')).toString('utf8')}catch(error){
   throw Error('Cannot decode source route '+file+': '+error.message);
  }
  const decoded=JSON.parse(plain),initial=JSON.stringify(decoded);
  if(decoded.route)patchRoute(decoded.route);
  else if(decoded.id)patchRoute(decoded);
  if(JSON.stringify(decoded)!==initial){
   const next=Buffer.from(JSON.stringify(decoded));
   source.data=zlib.gzipSync(next,{level:9,mtime:0}).toString('base64');
   if(source.sha256)source.sha256=crypto.createHash('sha256').update(next).digest('hex');
   write(file,stringifyLike(before,source));stats.routeFiles++;
  }
  continue;
 }
 const initial=JSON.stringify(source);
 if(source.route)patchRoute(source.route);
 else if(source.id)patchRoute(source);
 else if(Array.isArray(source.routes))for(const route of source.routes)patchRoute(route);
 if(JSON.stringify(source)!==initial){
  write(file,stringifyLike(before,source));
  stats.routeFiles++;
 }
}
console.log(JSON.stringify({status:'MATERIALIZED',...stats}));
