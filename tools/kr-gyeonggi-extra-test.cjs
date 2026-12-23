const assert=require('node:assert/strict'),fs=require('node:fs'),z=require('node:zlib');
const {validateRoute}=require('./lib/kr-canonical.cjs');
const {koreanVerifiedChoices,resolveKoreanVerifiedChoice}=require('../js/korean-service-resolver.js');
global.window={};
require('../js/korea-index-data.js');
const idx=window.TRT_KOREA_INDEX;
const batch=require('../data/kr/canonical/zz-gyeonggi-loop-ddok-batch.json');
const ids=new Set(batch.routes.map(r=>r.id));
const extra=idx.routes.filter(r=>ids.has(r.id));
assert.equal(extra.length,80);
assert.equal(new Set(idx.routes.map(r=>r.id)).size,idx.routes.length);
assert.deepEqual(idx,require('../data/kr/generated/index.json'));
assert.equal(extra.filter(c=>c.simulation).length,76);
assert.deepEqual(extra.filter(c=>!c.simulation).map(c=>c.routeNumber).sort(),['8109','8401','8407','8409']);
const seen=new Set();
for(const card of extra){
 const payload=JSON.parse(fs.readFileSync(card.lazySource));
 const {route}=JSON.parse(z.gunzipSync(Buffer.from(payload.data,'base64')));
 assert.equal(route.id,card.id);
 assert.deepEqual(validateRoute(route),[]);
 const choices=koreanVerifiedChoices(route);
 assert.equal(choices.length,card.simulation?1:2);
 for(const c of choices){
  const {route:r}=resolveKoreanVerifiedChoice(c,route);
  const signature=r.stations.map(s=>s.id).join('/');
  assert(!seen.has(signature));seen.add(signature);
  assert.equal(r.directedSegments.length,r.stations.length-1);
 }
}
console.log({existing:idx.routes.length-extra.length,added:extra.length,directions:seen.size,municipalities:new Set(extra.filter(r=>r.simulation).map(r=>r.municipalityKo)).size});
