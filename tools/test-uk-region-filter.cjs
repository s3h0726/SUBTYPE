'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.join(__dirname,'..');
(async()=>{
 const source=fs.readFileSync(path.join(root,'js/uk-network.js'));
 const {UK_REGIONS,ukRouteRegions,ukRegionMatches,ukRegionTabs,ukRegionLabel,ukCategory}=await import('data:text/javascript;base64,'+source.toString('base64'));
 const playable=JSON.parse(fs.readFileSync(path.join(root,'data/uk/generated/index.json'))).routes.filter(r=>r.playable&&r.geometryReady&&r.serviceCount>0);
 assert.ok(playable.length,'UK playable routes exist');
 assert.equal(new Set(playable.map(r=>r.id)).size,playable.length,'Physical cards must remain distinct');
 const known=new Set(UK_REGIONS.map(([id])=>id));
 const byId=new Map(playable.map(r=>[r.id,r]));
 for(const route of playable){
   const actual=ukRouteRegions(route);
   assert.ok(actual.length&&actual.every(id=>known.has(id)),route.id+' must have recognized region membership');
   assert.ok(!actual.includes('uk-unclassified'),route.id+' requires a geographical audit: run tools/build-uk-region-membership.py');
   assert.ok(ukRegionLabel(route),route.id+' must expose geographic label');
   assert.equal(actual.includes('uk-interregional'),actual.filter(id=>!['uk-interregional','uk-international'].includes(id)).length>1,route.id);
   assert.equal(actual.includes('uk-international'),route.category==='international'||route.international===true,route.id);
   for(const [id] of UK_REGIONS)assert.equal(ukRegionMatches(route,id),id==='all'||actual.includes(id),route.id+' / '+id);
 }
 const check=(routeId,yes,no)=>{
   const route=byId.get(routeId);assert.ok(route,routeId);
   for(const id of yes)assert.equal(ukRegionMatches(route,id),true,routeId+' should appear in '+id);
   for(const id of no)assert.equal(ukRegionMatches(route,id),false,routeId+' should not appear in '+id);
 };
 check('uk-bakerloo',['uk-london'],['uk-scotland','uk-east','uk-interregional']);
 check('uk-central',['uk-london','uk-east','uk-interregional'],['uk-wales']);
 check('uk-elizabeth',['uk-london','uk-east','uk-south-east','uk-interregional'],['uk-scotland']);
 check('uk-glasgow-subway',['uk-scotland'],['uk-london','uk-interregional']);
 check('uk-metrolink',['uk-north-west'],['uk-london','uk-scotland']);
 check('uk-sheffield-tram-train',['uk-yorkshire-humber'],['uk-london','uk-south-east']);
 check('uk-tfw-cardiff-bay',['uk-wales'],['uk-london','uk-interregional']);
 check('uk-lner-east-coast',['uk-london','uk-east','uk-east-midlands','uk-yorkshire-humber','uk-north-east','uk-scotland','uk-interregional'],['uk-wales','uk-international']);
 check('uk-eurostar-london-paris',['uk-london','uk-international'],['uk-wales','uk-interregional']);
 assert.equal(ukCategory(byId.get('uk-bakerloo')),'uk-underground');
 assert.equal(ukCategory(byId.get('uk-lner-east-coast')),'rail');
 const tabs=ukRegionTabs(playable);
 assert.deepEqual(tabs.map(([id])=>id),UK_REGIONS.filter(([id])=>id==='all'||playable.some(r=>ukRegionMatches(r,id))).map(([id])=>id));
 const future={countryId:'uk',id:'uk-new-northern-ireland',category:'rail',regionCodes:['UKN']};
 assert.ok(ukRegionMatches(future,'uk-northern-ireland'));
 assert.ok(ukRegionTabs([...playable,future]).some(([id])=>id==='uk-northern-ireland'));
 assert.ok(!ukRegionMatches({countryId:'uk',category:'custom',regionCodes:['UKI']},'uk-london'));
 assert.ok(!ukRegionMatches({countryId:'fr',regionCodes:['UKI']},'uk-london'));
 console.log('UK region filters: '+playable.length+' playable routes checked');
 console.log(tabs.map(([id,label])=>label+': '+playable.filter(r=>ukRegionMatches(r,id)).length).join('\n'));
})().catch(error=>{console.error(error);process.exitCode=1});
