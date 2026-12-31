const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const {readReviewedSections,applyReviewedSections}=require('./jr-section-route-source.cjs');
const reviewed=readReviewedSections(root);
const stale=[{id:'line-11231',stations:[]},{id:'line-11104',stations:[]},{id:'line-11609',stations:[]},{id:'unrelated',name:'unchanged'}];
const merged=applyReviewedSections(stale,reviewed);
assert.equal(merged.length,reviewed.size+1);
assert.equal(merged.find(r=>r.id==='unrelated'),stale.at(-1));
const index={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'js/japan-lite-index.js'),'utf8'),index);
const cards=index.window.TRT_JAPAN_LITE_INDEX.routes;
for(const [id,expected] of reviewed){
 const card=cards.find(r=>r.id===id);assert.ok(card,'Missing reviewed lazy card '+id);
 assert.equal(card.stationCount,expected.stations.length,id);
 assert.ok(card.lazySource.startsWith('./data/generated/routes/'+id+'.json?v='),id);
 const [file,digest]=card.lazySource.split('?v=');
 const contents=fs.readFileSync(path.join(root,file),'utf8');
 assert.equal(digest,crypto.createHash('sha256').update(contents.replace(/\r\n/g,'\n')).digest('hex').slice(0,12),id);
 const actual=JSON.parse(contents).route;
 assert.deepEqual(actual.stations.map(s=>s.id),expected.stations.map(s=>s.id),id);
 assert.deepEqual(merged.find(r=>r.id===id),expected,id);
}
console.log('PASS reviewed JR canonical route regeneration and actual lazy payloads ('+reviewed.size+' routes)');