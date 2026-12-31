'use strict';
// Mechanism-only contract: reconstruct the editor inventory from actual project
// sources, exercise every exact published ID in the choice color resolver,
// and round-trip editor publish/readback with a fake network. Never performs
// a real API write or changes data files.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const dataPath='data/editor-overrides.json',bytes=fs.readFileSync(path.join(root,dataPath)),base=JSON.parse(bytes.toString('utf8'));
const clone=x=>JSON.parse(JSON.stringify(x)),same=(a,b,m)=>assert.deepEqual(clone(a),clone(b),m);
const gitBlob=b=>crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b])).digest('hex');
const exactSnapshot=process.argv.includes('--assert-mechanism-baseline');
if(exactSnapshot)assert.equal(gitBlob(bytes),'7805aedbd833170ac0271cc6b83c314b96511171','Mechanism-only fix must keep published editor override bytes identical to reviewed baseline; do not apply previous RGB research.');
const editor=read('reports/korean-names/editor.html'),app=read('js/app.js'),loader=read('js/data-loader.js');
function between(s,a,b){const start=s.indexOf(a),end=s.indexOf(b,start);assert.ok(start>=0&&end>start,'missing source boundaries '+a+' / '+b);return s.slice(start,end);}
function makeStore(initial={}){const data=new Map(Object.entries(initial));return {get length(){return data.size},key:i=>Array.from(data.keys())[i]??null,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};}
const httpLocal=async relative=>{
 const rel=String(relative).split('?')[0],file=path.resolve(root,'reports/korean-names',rel);
 assert.ok(file.startsWith(root+path.sep),'unexpected external file read '+relative);
 const raw=fs.readFileSync(file,'utf8');return{ok:true,text:async()=>raw,json:async()=>JSON.parse(raw)};
};
const sourceFiles=['js/service-data.js','js/japan-extra-operating-patterns.js','js/japan-service-pattern-expansion-20261108.js','js/japan-timetable-audit-patterns.js','js/rail-system-data.js','js/nationwide-service-catalog.js'];
async function main(){
 const ctx=vm.createContext({console,fetch:httpLocal,URL,Date,TextDecoder,Uint8Array,atob,btoa,encodeURIComponent,unescape});
 ctx.window=ctx;ctx.localStorage=makeStore();ctx.EDIT_BRANCH='main';
 for(const f of sourceFiles)vm.runInContext(read(f),ctx,{filename:f});
 const [nexModule,famousModule]=await Promise.all(['js/nex-route-resolver.js','js/famous-limited-express.js'].map(f=>import(pathToFileURL(path.join(root,f)))));
 ctx.nexModule=nexModule;ctx.famousModule=famousModule;
 const serviceRows=between(editor,'async function serviceRows(){','async function koreaLineRows()').replace(/const \[nexModule,famousModule\]=await Promise\.all\(\[[\s\S]*?\]\);/,'const {nexModule,famousModule}=globalThis;');
 assert.ok(!serviceRows.includes('import('),'unexpected dynamic editor module boundary');
 const editorParts=[
  "let file='services',rows=[],heads=[],original=[],country='jp',remoteOverrides={}; let FRESH_DATA_QUERY='test';",
  between(editor,'const OHMI_NICKNAME_IDS=','let FRESH_DATA_QUERY='),
  between(editor,'const colorRE=','function parseCSV('),
  between(editor,'function parseCSV(','function makeCSV('),
  between(editor,'function normalizeBulkRgb(','function applyBulkRgb('),
  serviceRows
 ];
 vm.runInContext(editorParts.join('\n'),ctx,{filename:'editor-extracted-contract'});
 await vm.runInContext('(async()=>{await fetchOverrides();rows=(await serviceRows()).filter(row=>!String(row[2]).startsWith("tw-"));globalThis.baseEditorRows=rows.map(r=>r.slice());applyRemote();return rows})()',ctx);
 const originalRows=new Map(clone(ctx.baseEditorRows).map(r=>[r[0],r]));
 const rows=clone(vm.runInContext('rows',ctx)),ids=new Set(rows.map(r=>r[0]));
 if(exactSnapshot)assert.equal(rows.length,3077,'reviewed Japanese service inventory count');else assert.ok(rows.length>0,'Japanese editor inventory is empty');
 assert.equal(ids.size,rows.length,'editor has duplicate stable Japanese service IDs');
 const counts={};
 for(const r of rows){
  counts[r[1]]=(counts[r[1]]||0)+1;
  assert.equal(r.length,11,'service editor schema '+r[0]);
  assert.match(r[8],/^#[0-9A-F]{6}$/,'invalid rendered RGB '+r[0]);
  const prev=base.services?.[r[0]],published=typeof prev==='string'?{ko:prev}:prev||{};
  if(exactSnapshot)assert.ok(Object.hasOwn(base.services,r[0]),'service row missing published override '+r[0]);
  if(/^#[0-9a-f]{6}$/i.test(published.color||''))assert.equal(r[8],published.color.toUpperCase(),'editor rendered color differs from published value '+r[0]);
  assert.equal(r[4],typeof published.ko==='string'&&published.ko.trim()?published.ko.trim():originalRows.get(r[0])[4],'editor rendered fallback name changed '+r[0]);
 }
 if(exactSnapshot)same(counts,{'일반 운행계통':7,'열차종별':50,'직통·운행 패턴':171,'분기·운행계통':1,'개별 운행 여정':153,'JR 전국 운행계통':2636,'전국 직통 운행계통':36,'오미 철도 애칭 운행계통':3,'열차별 분기 운행계통':2,'나리타 익스프레스 운행계통':8,'주요 특급 운행계통':7},'editor category/ID coverage changed');
 // Validate exact isolated row keys and actual direct-choice hierarchy against
 // the final runtime color lookup (this is not a route playability test).
 vm.runInContext(between(app,'function jpChoicePaint(','function openSetup('),ctx,{filename:'app-color-contract'});
 const tokyo=ctx.TRT_TOKYO_SERVICE_PATTERNS||{},rail=ctx.TRT_RAIL_SYSTEM||{};
 const patternById=new Map((tokyo.servicePatterns||[]).map(p=>[p.id,p]));
 const journeyById=new Map((tokyo.serviceJourneys||[]).map(j=>[j.id,j]));
 const typeById=new Map((tokyo.trainTypes||[]).map(t=>[t.id,t]));
 let catalogChecks=0,isolatedChecks=0,publishedChecks=0,unlinkedTypes=0;
 const exactColor='#A1B2C3',allServices=clone(base.services);
 for(const row of rows){
   const id=row[0],p=id.split(':'),route={countryId:'jp',id:row[2]||'unscoped-jp',lineColor:'#010203',services:[]};
   let choice;
   switch(p[0]){
    case 'catalog': {
     const pattern=ctx.TRT_NATIONWIDE_SERVICE_CATALOG?.lines?.[p[1]]?.patterns?.find(x=>String(x.id)===p.slice(2).join(':'));
     assert.ok(pattern,'catalog editor ID missing actual pattern '+id);
     choice={kind:'catalog',id:id+':forward',catalogServiceKey:id,catalogPattern:pattern};
     break;
    }
    case 'legacy': choice={kind:'legacy',legacyServiceId:p.slice(2).join(':')};assert.ok(ctx.TRT_SERVICE_CATALOG?.[p[1]]?.some(x=>x.id===choice.legacyServiceId),'legacy editor ID missing source '+id);break;
    case 'journey':{
      const j=journeyById.get(p.slice(1).join(':'));assert.ok(j,'journey missing source '+id);
      choice={kind:'journey',journeyId:j.id,patternId:j.servicePatternId,branchId:j.branchId,throughServiceId:j.throughServiceId,trainType:typeById.get(j.trainTypeId)};break;
    }
    case 'servicePatterns':{
      const p0=patternById.get(p.slice(1).join(':'));assert.ok(p0,'pattern missing source '+id);
      choice={kind:'pattern',patternId:p0.id,branchId:p0.branchId,throughServiceId:p0.throughServiceId,trainType:typeById.get(p0.trainTypeId)};break;
    }
    case 'trainTypes':{
      const t=typeById.get(p.slice(1).join(':'));assert.ok(t,'train type missing source '+id);
      // Parent type is only a fallback when more-specific override exists.
      if(![...(tokyo.servicePatterns||[]),...(tokyo.serviceJourneys||[])].some(p=>p.trainTypeId===t.id))unlinkedTypes++;
      choice={kind:'fallback',trainType:t};break;
    }
    case 'branches':choice={kind:'pattern',branchId:p.slice(1).join(':')};assert.ok(tokyo.branches.some(b=>b.id===choice.branchId));break;
    case 'through':choice={kind:'through',throughSpecId:p.slice(1).join(':')};break;
    case 'trainService':choice={kind:'trainService',trainServiceId:p[1],trainServiceBranchId:p.slice(2).join(':')};assert.ok(rail.trainServices?.find(t=>t.id===choice.trainServiceId)?.branches?.find(b=>b.id===choice.trainServiceBranchId));break;
    case 'nex':choice={kind:'nex',nexExampleId:p.slice(1).join(':')};assert.ok(nexModule.nexEditorRows().some(x=>x.id===id));break;
    case 'famous':choice={kind:'famousExpress',legacyServiceId:p.slice(2).join(':')};route.id='famous-express-'+p[1];assert.ok(famousModule.famousLimitedExpressEditorRows().some(x=>x.id===id));break;
    default:assert.ok(id.startsWith('ohmi-'),'unknown service editor kind '+id);choice={kind:'legacy',legacyServiceId:id};break;
   }
   ctx.TRT_EDITOR_OVERRIDES={services:{[id]:{color:exactColor}}};
   const picked=ctx.jpChoicePaint(route,choice);
   assert.equal(picked.color,exactColor,'isolated exact editor row did not resolve '+id);
   assert.equal(picked.source,'editor','selected color not from editor '+id);isolatedChecks++;
   if(p[0]==='catalog'){
     const {catalogServiceKey,...other}=choice;
     assert.equal(ctx.jpChoicePaint(route,{...other,id:id+':reverse'}).color,exactColor,'direction-specific catalog ID suffix regression '+id);
     catalogChecks++;
   }
   ctx.TRT_EDITOR_OVERRIDES={services:allServices};
   if(/^#[0-9a-f]{6}$/i.test(allServices[id]?.color||'')){assert.equal(ctx.jpChoicePaint(route,choice).color,allServices[id]?.routeFallbackColor===allServices[id]?.color?route.lineColor:row[8],'published full-table color mismatch '+id);publishedChecks++;}
 }
 // Replay actual saveToGame implementation with mocked API/credential. Every
 // source row gets an in-memory sentinel; assert all names and unknown fields
 // remain untouched. No requests leave this process.
 const pending=rows.map((r,i)=>{const changed=r.slice();changed[8]='#'+((0xD00000+i).toString(16).padStart(6,'0')).toUpperCase();if(i===0){changed[9]='#D9BB81';changed[10]='five';}return {country:'jp',kind:'services',row:changed,fields:i===0?['color','color2','colorShape']:['color']};});
 let writes=[];
 ctx.pendingEditorRows=()=>({pending,keys:['test-draft']});ctx.persist=()=>{};ctx.refresh=()=>{};
 ctx.localStorage=makeStore();ctx.groupKey='test-group';ctx.EDIT_BRANCH='main';ctx.status={textContent:''};
 ctx.document={querySelector:()=>({value:'fake-test-token-not-real',disabled:false})};ctx.alert=()=>{};
 ctx.fetch=async (url,options={})=>{
  assert.ok(String(url).startsWith('https://api.github.com/repos/s3h0726/SUBTYPE/contents/data/editor-overrides.json'),'unexpected mock endpoint');
  if(options.method==='PUT'){
   const q=JSON.parse(options.body);writes.push(q);
   return{ok:true,status:200,text:async()=>''};
  }
  return{ok:true,json:async()=>({sha:'fake-blob',content:bytes.toString('base64')})};
 };
 vm.runInContext(between(editor,'async function saveToGame(){',"document.querySelector('#saveGame').addEventListener"),ctx);
 await ctx.saveToGame();
 assert.equal(writes.length,1,'mocked editor publish did not write; '+ctx.status.textContent);
 assert.equal(writes[0].sha,'fake-blob','editor should send read file sha as optimistic concurrency guard');
 const changed=JSON.parse(Buffer.from(writes[0].content,'base64').toString('utf8')),expected=clone(base);
 expected.services||={};
 for(const x of pending){const id=x.row[0],prev=expected.services[id];expected.services[id]={...(typeof prev==='string'?{ko:prev}:prev||{}),color:x.row[8]};delete expected.services[id].routeFallbackColor;if(x.fields.includes('color2'))expected.services[id].color2=x.row[9];if(x.fields.includes('colorShape'))expected.services[id].colorShape=x.row[10];}
 same(changed,expected,'editor full Japanese RGB write changed a non-color field or dropped an ID');
 // A stale shape-only line draft must not clobber newer published identity or colors.
 const lineId='shape-test-line',fresh={ko:'새 노선명',color:'#112233',color2:'#445566',label:'새 라벨',labelColor:'#778899'};
 changed.lines[lineId]=fresh;
 pending.splice(0,pending.length,{country:'jp',kind:'lines',row:['op','O',lineId,'오래된 이름','R','R','#000011','file','오래된 라벨','#223344','#556677','five'],fields:['colorShape'],lineFieldVersion:2});
 ctx.LABEL_LIMIT=30;
 ctx.fetch=async(url,options={})=>options.method==='PUT'?(writes.push(JSON.parse(options.body)),{ok:true,status:200,text:async()=>''}):{ok:true,json:async()=>({sha:'newer-blob',content:Buffer.from(JSON.stringify(changed)).toString('base64')})};
 await ctx.saveToGame();
 assert.equal(writes.length,2,'shape-only line publish did not write');
 const shapeSaved=JSON.parse(Buffer.from(writes[1].content,'base64').toString('utf8'));
 same(shapeSaved.lines[lineId],{...fresh,colorShape:'five'},'shape edit overwrote remote line fields');
 
 // Load runtime published and a local draft using the actual data-loader
 // implementation. The draft must alter only the selected identity.
 const loadCtx=vm.createContext({console,URL,Date,localStorage:makeStore(),document:{baseURI:'https://test.invalid/'},fetch:async()=>({ok:true,json:async()=>clone(base)})});
 vm.runInContext(between(loader,'let editorNameOverrides=','export function normalizeStation(').replace(/\bexport (?=(?:async )?function)/g,''),loadCtx);
 const published=await loadCtx.loadEditorNameOverrides();
 same(published.services,base.services,'runtime published read must preserve all service keys/values');
 const changedRow=rows[0].slice();changedRow[8]='#123ABC';changedRow[9]='#D9BB81';changedRow[10]='thirds';
 loadCtx.localStorage.setItem('metrot-korean-edit-20261102-nationwide-revalidated-jp-services',JSON.stringify({[changedRow[0]]:changedRow,__serviceFields:{[changedRow[0]]:['color','color2','colorShape']}}));
 const draft=await loadCtx.loadEditorNameOverrides(),draftExpected=clone(base.services||{}),prev=draftExpected[changedRow[0]];draftExpected[changedRow[0]]={...(typeof prev==='string'?{ko:prev}:prev||{}),color:'#123ABC',color2:'#D9BB81',colorShape:'thirds'};
 same(draft.services,draftExpected,'local editor draft alters wrong service or changes unrelated values');
 assert.equal(gitBlob(fs.readFileSync(path.join(root,dataPath))),gitBlob(bytes),'test must not mutate actual override file');
 console.log(JSON.stringify({status:'PASS',editorRows:rows.length,exactKeyChecks:isolatedChecks,publishedChecks,catalogReverseChecks:catalogChecks,unlinkedTrainTypeRows:unlinkedTypes,mockPublishRows:pending.length,localDraftRows:1,baselineBlob:gitBlob(bytes),note:'exact key contract only; separate runtime browser tests must check actual playable route and display targets'}));
}
main().catch(e=>{console.error(e);process.exitCode=1});

