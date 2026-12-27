'use strict';
// Resolve descriptive endpoint fields to stable IDs without changing their labels.
// Run after Japanese workspace generation, before the browser bundle is published.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),source=path.join(root,'js/rail-system-data.js');
const context={window:{}};
vm.runInNewContext(fs.readFileSync(source,'utf8'),context);
const system=context.window.TRT_RAIL_SYSTEM;
const aliases=require('../data/japan-duplicate-route-aliases.json').aliases;
const key=value=>String(value||'').normalize('NFKC').replace(/[〈〉]/g,c=>c==='〈'?'(':')');
let bound=0;
for(const spec of system.throughServices){
  for(const field of ['routeIds','participatingLineIds'])if(spec[field])spec[field]=spec[field].map(id=>aliases[id]||id);
  for(const part of Object.values(spec.directionVariants||{}).flat()){
    part.routeId=aliases[part.routeId]||part.routeId;
    if(!/^[\w-]+$/.test(part.routeId))throw Error('Invalid route ID');
    const route=require('../data/generated/routes/'+part.routeId+'.json').route;
    for(const end of ['start','end']){
      const field=end+'StationId',label=part[end+'StationJa'];
      if(!label&&!part[field])continue;
      const matches=route.stations.filter(s=>part[field]?s.id===part[field]:
        [s.ja,s.canonicalStationNames?.ja].some(name=>key(name)===key(label)));
      if(matches.length!==1)throw Error([spec.id,part.routeId,end,label,matches.length].join(' / '));
      part[field]=matches[0].id;
      bound++;
    }
  }
}
const output='window.TRT_RAIL_SYSTEM='+JSON.stringify(system)+';\n';
if(process.argv.includes('--write'))fs.writeFileSync(source,output);
else if(fs.readFileSync(source,'utf8').replace(/\r/g,'')!==output)throw Error('Through route IDs need regeneration with --write');
console.log('Bound',bound,'through service endpoints');
