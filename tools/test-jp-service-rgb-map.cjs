'use strict';
// Runtime-only RGB tests use deliberately synthetic service paint. The route
// palette audit is independent; these assertions do not endorse any RGB value.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const source=p=>read(p).replace(/^import[^\n]*\n/gm,'').replace(/\bexport\s+/g,'');
const loadJson=p=>JSON.parse(read(p));
const makePoint=(n)=>[35+n*.02,139+n*.02];
function testRoute({countryId='jp',serviceColor=undefined,renderKey='test',lineColor='#123456'}={}){
 const segment={id:'track-branch',code:'B',countryId,lineColor:'#004499'};
 const stations=[0,1,2,3].map(i=>({id:'station-'+i,ja:'Station '+i,ko:'station '+i,latitude:makePoint(i)[0],longitude:makePoint(i)[1],geometryIndex:i,...(i>=2?{segment}: {})}));
 return {id:'jp-fixture-line',countryId,lineColor,category:'rail',mode:'rail',line:{ko:'Fixture Rail'},stations,geometry:stations.map((_,i)=>makePoint(i)),segments:[{fromStation:0,toStation:1,lineColor},{fromStation:1,toStation:3,lineColor:segment.lineColor}],geometryReady:true,serviceColor,renderKey};
}
function fakeMap(){
 let layerId=0; const groups=[], maps=[];
 const group=()=>({id:++layerId,children:[],addTo(parent){parent.children?.push(this);return this},clearLayers(){this.children.length=0}});
 const L={
  map(){const m={children:[],stop(){},setView(){},invalidateSize(){}};maps.push(m);return m},
  layerGroup(){const x=group();groups.push(x);return x},
  tileLayer(_,options){return {options,addTo(p){p.children.push(this);return this},on(){}}},
  polyline(points,options){return {kind:'polyline',points,options,addTo(p){p.children.push(this);return this},setLatLngs(p){this.points=p;return this},bindTooltip(){return this},on(){return this},setStyle(v){Object.assign(this.options,v);return this}}},
  marker(point,options){return {kind:'marker',point,options,addTo(p){p.children.push(this);return this},setIcon(icon){this.options.icon=icon;return this},setZIndexOffset(v){this.options.zIndexOffset=v;return this},setLatLng(p){this.point=p;return this},getLatLng(){return {lat:this.point[0],lng:this.point[1]}}}},
  divIcon(properties){return properties}
 };
 return {L,groups,maps};
}
function mapHarness(){
 const {L,groups,maps}=fakeMap();
 const target={dataset:{},parentElement:{querySelector(){return null}}},status={};
 const context=vm.createContext({
   console, performance:{now:()=>0},requestAnimationFrame(fn){fn(0);return 1},cancelAnimationFrame(){},addEventListener(){},clearTimeout,setTimeout,
   $:selector=>selector==='#provider-basemap'?target:selector==='#basemap-status'?status:null,
   ensureLeaflet:async()=>L, isRoadBus:r=>r?.mode==='bus',escapeHtml:x=>String(x??''),
   koreanStationDisplayName:v=>v,customStationNames:(s,countryId)=>({local:s?.ja,korean:s?.ko,countryId}),
   thailandNameMarkup:s=>s?.ko||'',taiwanNameMarkup:s=>s?.ko||'',lineBadgeMeta:r=>({code:r.code||''}),
   pointAtTrackDistance:(p,d)=> d>=p.total?p.segment.at(-1):p.segment[0],
   advanceTrackDistance:(_,target)=>target
 });
 vm.runInContext(source('js/dual-shapes.js'),context);
 vm.runInContext(source('js/route-renderer.js')+'\nObject.assign(globalThis,{renderGameMap,gameMapDebug,renderSvg,jpDisplayServiceColor,routeDisplayPaint,vehicleIcon});',context);
 return {ctx:context, groups, maps, status};
}
const paint=(marker,key)=>new RegExp('--'+key+'-color:(#[0-9a-f]+)','i').exec(marker.options.icon.html)?.[1];
const polyColors=group=>group.children.filter(x=>x.kind==='polyline').map(x=>x.options.color);
test('JP service overlay preserves physical route data throughout real geographic renderer progress',async()=>{
 const {ctx,groups,maps,status}=mapHarness();
 const route=testRoute({serviceColor:'#abc123',renderKey:'first-session'});
 const identity=JSON.stringify(route);
 assert.equal(ctx.jpDisplayServiceColor(route),'#ABC123');
 assert.equal(ctx.routeDisplayPaint(route),'#ABC123');
 await ctx.renderGameMap(route,0,{motion:false});
 assert.equal(status.textContent,'OPENSTREETMAP · LIVE');
 const [railLayer,stationLayer,trainLayer]=groups;
 assert.equal(maps.length,1);
 assert.deepEqual(polyColors(railLayer),['#182923','#ABC123','#ABC123']);
 assert.equal(paint(trainLayer.children[0],'train'),'#ABC123');
 assert(stationLayer.children.every(marker=>paint(marker,'marker')==='#ABC123'));
 await ctx.renderGameMap(route,2,{motion:false,nextRouteIndex:3});
 assert.equal(ctx.gameMapDebug().currentIndex,2);
 assert.equal(ctx.gameMapDebug().servicePaint,'#ABC123');
 assert.equal(paint(trainLayer.children[0],'train'),'#ABC123','service remains painted when vehicle enters another physical segment');
 const icon=trainLayer.children[0].options.icon.html;
 assert.match(icon,/<b>B<\/b>/,'physical segment badge remains active');
 assert(stationLayer.children.every(marker=>paint(marker,'marker')==='#ABC123'));
 assert.equal(JSON.stringify(route),identity,'rendering must not mutate selected route or canonical physical line colors');
 // Re-enter another session with another RGB and the same route identity.
 const changed={...route,serviceColor:'#FDB987',renderKey:'second-session'};
 await ctx.renderGameMap(changed,0,{motion:false});
 assert.equal(maps.length,1);
 assert.deepEqual(polyColors(railLayer),['#182923','#FDB987','#FDB987']);
 assert.equal(paint(trainLayer.children[0],'train'),'#FDB987');
 assert(stationLayer.children.every(marker=>paint(marker,'marker')==='#FDB987'));
 assert.equal(route.lineColor,'#123456');
});
test('non-JP and JP free-drive stay on physical rails after a service overlay',async()=>{
 const {ctx,groups}=mapHarness();
 const jp=testRoute({serviceColor:'#CC55AA',renderKey:'service'});
 await ctx.renderGameMap(jp,0,{motion:false});
 const [railLayer,stationLayer,trainLayer]=groups;
 const free={...jp,serviceColor:undefined,renderKey:jp.id+'::free-drive'};
 await ctx.renderGameMap(free,0,{motion:false});
 assert.deepEqual(polyColors(railLayer),['#182923','#123456','#004499','#123456','#123456']);
 assert.equal(paint(trainLayer.children[0],'train'),'#123456');
 assert(stationLayer.children.every(marker=>paint(marker,'marker')==='#123456'));
 await ctx.renderGameMap(free,2,{motion:false});
 assert.equal(paint(trainLayer.children[0],'train'),'#004499','free drive vehicle follows actual physical segment');
 const foreign=testRoute({countryId:'hk',serviceColor:'#CC55AA',renderKey:'foreign'});
 await ctx.renderGameMap(foreign,0,{motion:false});
 assert.equal(ctx.jpDisplayServiceColor(foreign),'');
 assert.deepEqual(polyColors(railLayer),['#182923','#123456','#004499','#123456','#123456']);
 assert.equal(paint(trainLayer.children[0],'train'),'#123456');
 assert(stationLayer.children.every(marker=>paint(marker,'marker')==='#123456'));
 assert.equal(ctx.routeDisplayPaint({...jp,serviceColor:'red'}),'#123456','unvalidated values do not replace physical paint');
});
test('schematic map honors JP service color while foreign maps retain route color',()=>{
 const {ctx}=mapHarness(),container={};
 ctx.renderSvg(container,testRoute({serviceColor:'#aBc123'}));
 assert.match(container.innerHTML,/stroke="#ABC123"/);
 assert.doesNotMatch(container.innerHTML,/stroke="#123456"/);
 ctx.renderSvg(container,testRoute({countryId:'hk',serviceColor:'#aBc123'}));
 assert.match(container.innerHTML,/stroke="#123456"/);
 assert.doesNotMatch(container.innerHTML,/stroke="#ABC123"/);
});
test('NEX editor RGB changes service only, not parent line/theme or original input',()=>{
 const base=loadJson('data/generated/routes/line-11328.json').route;
 const fixture={...base,countryId:'jp',lineColor:'#ABCDEF',lineTheme:{color:'#102030'}};
 const id='nex:nex-5-shinjuku',serviceColor='#DD3344';
 const sandbox={console,TRT_EDITOR_OVERRIDES:{services:{[id]:{color:serviceColor}}}};
 sandbox.window=sandbox;
 const ctx=vm.createContext(sandbox);
 vm.runInContext(read('js/service-data.js'),ctx);
 vm.runInContext(source('js/nex-route-resolver.js')+'\nObject.assign(globalThis,{nexOperatingChoices,resolveNexOperatingChoice});',ctx);
 const choice=ctx.nexOperatingChoices(fixture).find(c=>c.nexExampleId==='nex-5-shinjuku');
 assert(choice,'representative service choice should exist');
 assert.equal(choice.serviceColor,serviceColor);
 const result=ctx.resolveNexOperatingChoice(fixture,choice);
 assert.equal(result.route.serviceColor,serviceColor);
 assert.equal(result.service.color,serviceColor);
 assert.equal(result.route.lineColor,fixture.lineColor);
 assert.equal(result.route.lineTheme.color,fixture.lineTheme.color);
 assert.equal(fixture.serviceColor,undefined);
 assert.equal(fixture.lineTheme.color,'#102030');
 assert.equal(result.route.geometry.length,result.route.stations.at(-1).geometryIndex+1);
});
test('famous limited-express pattern colors resolve independently of parent rail identity',()=>{
 const route={...testRoute({lineColor:'#13579B'}),famousExpress:true,lineTheme:{color:'#3579BD'},
  famousVariants:[{id:'express-x',nameJa:'Express X',nameEn:'Express X',nameKo:'특급 X',color:'#EEFF33',directions:['forward','reverse'],stopIds:['station-0','station-2','station-3']}]};
 const ctx=vm.createContext({console});
 vm.runInContext(source('js/famous-limited-express.js')+'\nObject.assign(globalThis,{famousLimitedExpressChoices,resolveFamousLimitedExpressChoice});',ctx);
 const original=JSON.stringify(route), choices=ctx.famousLimitedExpressChoices(route);
 for (const choice of choices) {
   const result=ctx.resolveFamousLimitedExpressChoice(route,choice);
   assert.equal(result.route.lineColor,'#13579B');
   assert.equal(result.route.lineTheme.color,'#3579BD');
   assert.equal(result.service.color,'#EEFF33');
   assert.equal(result.route.serviceColor,'#EEFF33');
   assert.equal(result.route.geometry.length,result.route.stations.at(-1).geometryIndex+1);
 }
 assert.equal(JSON.stringify(route),original);
});
test('dual RGB preserves both exact colors, casing follows game progress and single-color clears the old pair',async()=>{
 const {ctx,groups}=mapHarness(),route={...testRoute({renderKey:'dual',serviceColor:'#B01822'}),serviceColor2:'#D9BB81',lineColor2:'#010203'};
 await ctx.renderGameMap(route,0,{motion:false});
 const [rail,,train]=groups;assert.deepEqual(polyColors(rail),['#182923','#B01822','#D9BB81','#B01822','#D9BB81'],'RGB1 wide casing then RGB2 narrow center for both progress layers');
  const lines=rail.children.filter(x=>x.kind==='polyline');
  assert(lines[1].options.weight>lines[2].options.weight&&lines[3].options.weight>lines[4].options.weight);
  assert.equal(ctx.gameMapDebug().servicePaint,'#B01822');
  assert.equal(ctx.gameMapDebug().servicePaint2,'#D9BB81');
 assert.match(train.children[0].options.icon.html,/--train-color2:#D9BB81/);
 await ctx.renderGameMap(route,2,{motion:false});assert.match(train.children[0].options.icon.html,/--train-color2:#D9BB81/);
  assert.deepEqual(lines[1].points,lines[2].points,'remaining outer and center share identical geometry');
  assert.deepEqual(lines[3].points,lines[4].points,'completed outer and center share identical geometry');
 const box={};ctx.renderSvg(box,route);
  assert.match(box.innerHTML,/<path[^>]*stroke="#B01822" stroke-width="11"[^>]*\/><path[^>]*stroke="#D9BB81" stroke-width="5"/,'schematic draws outer RGB1 before inner RGB2');
 await ctx.renderGameMap({...route,serviceColor2:'',renderKey:'single' },0,{motion:false});
 assert.deepEqual(polyColors(rail),['#182923','#B01822','#B01822']);
 assert.doesNotMatch(train.children[0].options.icon.html,/--train-color2:/);
  assert.equal(ctx.gameMapDebug().servicePaint2,null);
});

test('physical and non-Japanese dual RGB preserve wide/center order',async()=>{
 const {ctx,groups}=mapHarness();
 const route={...testRoute({countryId:'uk',lineColor:'#D0CA94',renderKey:'physical'}),lineColor2:'#C84323',segments:[]};
 await ctx.renderGameMap(route,0,{motion:false});
 assert.deepEqual(polyColors(groups[0]),['#182923','#D0CA94','#C84323','#D0CA94','#C84323']);
 const box={};ctx.renderSvg(box,route);
 assert.match(box.innerHTML,/<path[^>]*stroke="#D0CA94" stroke-width="11"[^>]*\/><path[^>]*stroke="#C84323" stroke-width="5"/);
});
test('network map physical routes draw primary outside secondary center at either zoom state',()=>{
 const {L}=fakeMap();
 const ctx=vm.createContext({console,isRoadBus:r=>r.mode==='bus',escapeHtml:x=>String(x??'')});
 vm.runInContext(source('js/network-map.js')+'\nObject.assign(globalThis,{NetworkMap});',ctx);
 const route={...testRoute({lineColor:'#D0CA94'}),lineColor2:'#C84323',operator:{ja:'Operator'}};
 const map=new ctx.NetworkMap({}, {}, {});map.routes=[route];map.L=L;map.lineLayer=L.layerGroup();
 for(const active of [false,true]){
  map.activeRouteId=active?route.id:null;map.drawLines();
  assert.deepEqual(polyColors(map.lineLayer),['#D0CA94','#C84323']);
  const [casing,center]=map.lineLayer.children;
  assert.equal(casing.options.weight,center.options.weight+4);
  assert.deepEqual(casing.points,center.points);
 }
 map.routes=[{...route,lineColor2:''}];map.drawLines();
 assert.deepEqual(polyColors(map.lineLayer),['#D0CA94']);
});
test('completed journey map applies dual RGB only to verified rail segments',()=>{
 const {L}=fakeMap(), doc={addEventListener(){},getElementById(){return null}};
 const ctx=vm.createContext({console,document:doc});
 vm.runInContext(source('js/result-journey-map.js')+'\nObject.assign(globalThis,{drawCompletedJourneyPaths});',ctx);
 const parts=[{points:[[0,0],[1,1]],verified:true},{points:[[1,1],[2,2]],verified:false},{points:[[2,2],[3,3]],verified:true}];
 const layer=L.layerGroup();
 ctx.drawCompletedJourneyPaths(L,layer,parts,'#D0CA94','#C84323');
 assert.deepEqual(polyColors(layer),['#D0CA94','#D0CA94','#C84323','#9aa6a2','#C84323']);
 assert.equal(layer.children[0].options.weight,11);
 assert.equal(layer.children[2].options.weight,7);
 assert.equal(layer.children[3].options.dashArray,'6 8');
 layer.clearLayers();ctx.drawCompletedJourneyPaths(L,layer,parts,'#D0CA94','');
 assert.deepEqual(polyColors(layer),['#D0CA94','#9aa6a2','#D0CA94']);
});

test('2-color shape presets preserve the screenshot RGB1-RGB2-RGB1 thirds and five-band stripes',async()=>{const {ctx,groups}=mapHarness();for(const name of ['thirds','narrow','wide','dash','five']){const route={...testRoute({renderKey:'shape-'+name,serviceColor:'#B01822'}),serviceColor2:'#D9BB81',serviceColorShape:name};await ctx.renderGameMap(route,0,{motion:false});const strokes=groups[0].children.filter(x=>x.kind==='polyline');assert.equal(strokes[1].options.color,'#B01822');assert.equal(strokes[2].options.color,'#D9BB81');const widths=ctx.TRTDualShapes.widths(name,strokes[1].options.weight,5);assert.equal(strokes[2].options.weight,widths.center);if(name==='thirds')assert.equal(strokes[2].options.weight,strokes[1].options.weight/3);if(name==='five'){assert.equal(strokes[3].options.color,'#B01822');assert.equal(strokes[3].options.weight,widths.inner)}if(name==='dash')assert.equal(strokes[2].options.dashArray,'10 10');const container={};ctx.renderSvg(container,route);assert.match(container.innerHTML,/stroke="#D9BB81"/);if(name==='dash')assert.match(container.innerHTML,/stroke-dasharray="10 10"/);}});
