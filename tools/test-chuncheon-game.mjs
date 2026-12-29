import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import '../js/chuncheon-game-index.js';
import {chuncheonGameChoices,resolveChuncheonGame,koreanVerifiedChoices} from '../js/korean-service-resolver.js';
import {resolvePlayableRoute} from '../js/route-integrity.js';
let count=0;
const ids=new Set();
for(const row of globalThis.TRT_CHUNCHEON_GAME){
  const payload=JSON.parse(fs.readFileSync(row.lazySource));
  const {route}=JSON.parse(gunzipSync(Buffer.from(payload.data,'base64')));
  assert.equal(route.id,row.id);
  assert(!ids.has(row.id));
  ids.add(row.id);
  assert.equal(row.regionId,'gangwon');
  assert.equal(koreanVerifiedChoices(route).length,0);
  const choices=chuncheonGameChoices(route);
  assert.equal(choices.length,route.draftJourneys.length);
  for(const choice of choices){
    const game=resolveChuncheonGame(choice,route);
    const played=resolvePlayableRoute(game.route,game);
    assert.equal(played.stations.length,game.service.stops.length);
    assert(!played.fallbackGeometry);
    count++;
  }
}
console.log({routes:ids.size,directions:count});
const counts={},operatorNamesById={};
for(const row of globalThis.TRT_CHUNCHEON_GAME){
  assert(row.operatorId && row.operator.ko);
  counts[row.operator.ko]=(counts[row.operator.ko]||0)+1;
  operatorNamesById[row.operatorId]=row.operator.ko;
}
assert.deepEqual(counts,{'춘천시민버스':73,'매일관광':54,'한일여행사':49,'뉴코리아고속관광':47,'운영사 미확인':2});
console.log(counts);
const editorOverrides=JSON.parse(fs.readFileSync('data/editor-overrides.json','utf8'));
const operatorCsv=fs.readFileSync('reports/korean-names/operators.csv','utf8');
const lineCsv=fs.readFileSync('reports/korean-names/lines.csv','utf8');
const editorHtml=fs.readFileSync('reports/korean-names/editor.html','utf8');
assert(editorHtml.includes('chuncheon-game-index.js'));
assert(editorHtml.includes('globalThis.TRT_CHUNCHEON_GAME'));
assert(editorHtml.includes("if(requestedCountry==='kr'){"));
assert(editorHtml.includes('data.routes.push(...additions);'));
for(const [id,ko] of Object.entries(operatorNamesById)){
  assert.equal(editorOverrides.operators[id],ko);
  assert(!operatorCsv.includes('"'+id+'"'));
}
for(const row of globalThis.TRT_CHUNCHEON_GAME){
  assert.equal(editorOverrides.lines[row.id]?.ko,row.line.ko);
  assert(!lineCsv.includes('"'+row.id+'"'));
}
// Other regions can add rows independently of the Chuncheon editor.
assert.match(lineCsv,/노선ID/);
assert(lineCsv.trim().split(/\r?\n/).length>1);
