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
