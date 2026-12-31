'use strict';
const fs=require('fs'),assert=require('assert/strict'),dir='reports/kr-rebuild/national-bus/',base='data/kr/canonical/';
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const table=(f,rows)=>fs.writeFileSync(dir+f+'.csv','\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""').replace(/[\r\n]/g,' ')+'"').join(',')).join('\n')+'\n');
const all=json('data/kr/generated/index.json').routes.filter(r=>['bus','express_bus','village_bus','brt'].includes(r.mode));
require('../js/chuncheon-game-index.js');
const regions=[...new Set(all.map(r=>r.regionKo))].sort();
const rows=[],newIds=new Set,added=new Map;
const addedSources=new Set();
for(const {row:route} of require('./lib/kr-coverage-batches.cjs').coverageRows()){
 for(const source of route.sourceRouteIds||[])addedSources.add(route.regionKo+':'+source);
  const id=route.mergeIntoRouteId||route.id;
  if(!route.mergeIntoRouteId)newIds.add(id);
  added.set(id,route.verifiedJourneys.length);
  for(const j of route.verifiedJourneys){
   const s=j.stations,ref=route.operationalEvidenceByJourney?.[j.id]||route.operationalEvidence;
   rows.push([route.regionKo,route.municipalityKo,route.mergeIntoRouteId?'방향 보완':'신규',id,[ref,...(ref.additionalPatterns||[])].map(x=>x.routeId).join(' / '),route.aliases?.[0]||route.routeNumber,route.operator.ko,route.categoryKo,route.lineColor||route.color,j.id,j.patternName.ko,s[0].ko,s.at(-1).ko,s.length,j.geometry.length,ref.checkedAt,[ref,...(ref.additionalPatterns||[])].map(x=>x.url).join(" / ")]);
  }
}
table('changes',[['지역','시군','구분','카드 ID','원본 ID','노선번호','운영사','유형','색상','계통 ID','계통명','첫 정류장','끝 정류장','정류장 수','선형 점','조회일','출처'],...rows]);
const sources=[],pre=new Map,post=new Map;
for(const r of all){
 for(const source of r.sourceRouteIds?.length?r.sourceRouteIds:[r.id.split('-').at(-1)]){
  const key=r.regionKo+':'+source;
  post.set(key,r.id);
  if(!newIds.has(r.id)&&!addedSources.has(key))pre.set(key,r.id);
 }
}
const add=(region,city,id,no,day,reason='',url='')=>{
 const key=region+':'+id;
 const status=pre.has(key)?'기존':post.has(key)?'신규':'미연결';
 sources.push({region,city,id,no,day,status,reason:status==='미연결'?reason||'확인 필요':'',url});
};
for(const area of ['gyeonggi','seoul','busan','tsbis']){
 const {date,results}=json(dir+area+'.json');
 const map={강원도:'강원특별자치도',전라북도:'전북특별자치도'};
 for(const r of results){
  const region=area==='tsbis'?map[r.province]||r.province:all.find(q=>q.regionId===area).regionKo;
  const id=r.id.split('-').at(-1);
  add(region,r.city?.replace(/^경기도\s*/,'')||region,id,r.number||r.name,date,r.reason||r.status,
    ({seoul:'https://topis.seoul.go.kr/map/busMap/selectBusList.do',busan:'https://bus.busan.go.kr/busanBIMS/bus_map/frm_busRoute.asp',gyeonggi:'https://www.gbis.go.kr/gbis2014/schBusAPI.action',tsbis:'https://tsbis.kr/api/routes'})[area]);
 }
}
for(const area of ['daegu','daejeon','gwangju','incheon','jeju','sejong','ulsan']){
 const report=json(base+area+'-report.json'),region=all.find(r=>r.regionId===area).regionKo;
 const list=json(base+area+'-source/inventory.json'),byId=new Map(list.map(r=>[String(r.routeId??r.routeid??r.routeCd??r.brtid??r.route_id??r.LINE_ID),r]));
 for(const o of report.outcomes){
  const r=byId.get(String(o.id));assert(r,area+' '+o.id);
  add(region,region,o.id,r.routeNm||r.routeNo||r.routeno||r.brtno||r.route_name||r.LINE_NAME,report.checkedAt.slice(0,10),
    o.status==='PUBLISHED'?'공식 ID 연결 재검토':o.reason?.includes('ENOENT')?'상세 파일 미확보':o.reason||o.status,area+'-source/inventory.json');
 }
}
// Gwangju line IDs are aliases, not local South Jeolla route IDs.
const cross=json(dir+'jeonnam-bis.json');
const external=new Map(cross.matched.map(x=>[x.id,x]));
const routesById=new Map(all.map(r=>[r.id,r]));
const village=new Map(json(dir+'sejong-villages.json').results.map(x=>[String(x.id),x]));
for(const row of sources){
 if(row.region==='세종특별자치시'){
  const info=village.get(String(row.id));
  if(info){
   row.day=info.date;row.url=info.url;
   if(row.status==='미연결')row.reason=info.reason||row.reason;
  }
 }
 if(row.region!=='광주광역시')continue;
 const match=external.get(String(row.id));if(!match)continue;
 row.day=cross.date;row.url=match.source;
 if(match.card){
  assert(routesById.get(match.card)?.sourceRouteIds.includes(match.local),match.local);
  row.status='신규';row.reason='';
 }else row.reason=match.reason;
}
const key=(region,id)=>region+':'+id;
const survey=new Map(sources.map(x=>[key(x.region,x.id),x]));
const baseline=json(dir+'baseline-1331.json');
assert.equal(baseline.length,1331);
const follow=baseline.map(([region,city,id,no])=>{
 const row=survey.get(key(region,id));assert(row,key(region,id));
 const match=region==='광주광역시'?external.get(id):null;
 const card=match?.card||post.get(key(region,id));
 if(card)assert(routesById.get(card)?.sourceRouteIds.includes(match?.local||id),id);
 const excluded=/DRT|똑버스|수요응답/.test(no);
 assert(!excluded||!card);
 const status=card?'반영':excluded?'DRT 제외':'보류';
 const reason=card?'':excluded?'수요응답 노선':row.reason;
 return [region,city,id,no,status,card,match?.local,reason,row.day,row.url];
});
assert.equal(new Set(follow.map(([r,,id])=>key(r,id))).size,1331);
table('followup-1331',[['지역','시군','기준 ID','노선명','상태','카드 ID','원 지자체 ID','사유','자료일','출처'],...follow]);
table('comparison',[['지역','시군','공식 ID','노선명','자료일','원본 ID 반영','미연결 사유','조회 출처'],...sources.map(x=>Object.values(x))]);
const rowsByArea=[['지역','시군','운영사','유형','카드 ID','한글명','모드','계통수','분류']];
for(const r of [...all,...global.TRT_CHUNCHEON_GAME])rowsByArea.push([r.regionKo,r.municipalityKo||(r.id.includes('chuncheon')?'춘천시':''),r.operator.ko,r.categoryKo,r.id,r.line.ko,r.mode,r.serviceCount,r.releaseStatus]);
table('registered',rowsByArea);
const provinces={
 '경기도':'수원시 용인시 고양시 화성시 성남시 부천시 남양주시 안산시 평택시 안양시 시흥시 파주시 김포시 의정부시 광주시 하남시 광명시 군포시 양주시 오산시 이천시 안성시 구리시 의왕시 포천시 여주시 동두천시 과천시 가평군 양평군 연천군',
 '강원특별자치도':'춘천시 원주시 강릉시 동해시 태백시 속초시 삼척시 홍천군 횡성군 영월군 평창군 정선군 철원군 화천군 양구군 인제군 고성군 양양군',
 '충청북도':'청주시 충주시 제천시 보은군 옥천군 영동군 증평군 진천군 괴산군 음성군 단양군',
 '충청남도':'천안시 공주시 보령시 아산시 서산시 논산시 계룡시 당진시 금산군 부여군 서천군 청양군 홍성군 예산군 태안군',
 '전북특별자치도':'전주시 군산시 익산시 정읍시 남원시 김제시 완주군 진안군 무주군 장수군 임실군 순창군 고창군 부안군',
 '전라남도':'목포시 여수시 순천시 나주시 광양시 담양군 곡성군 구례군 고흥군 보성군 화순군 장흥군 강진군 해남군 영암군 무안군 함평군 영광군 장성군 완도군 진도군 신안군',
 '경상북도':'포항시 경주시 김천시 안동시 구미시 영주시 영천시 상주시 문경시 경산시 의성군 청송군 영양군 영덕군 청도군 고령군 성주군 칠곡군 예천군 봉화군 울진군 울릉군',
 '경상남도':'창원시 진주시 통영시 사천시 김해시 밀양시 거제시 양산시 의령군 함안군 창녕군 고성군 남해군 하동군 산청군 함양군 거창군 합천군',
 '제주특별자치도':'제주시 서귀포시'
};
const municipalities=[['지역','시군','대조 ID 수','공개 카드','상태']];
for(const [p,names] of Object.entries(provinces))for(const city of names.split(' ')){
 const count=sources.filter(x=>x.region===p&&x.city===city).length+cross.sources.filter(x=>x.town===city).length;
 municipalities.push([p,city,count||'',all.filter(r=>r.regionKo===p&&r.municipalityKo===city).length,count?'목록 대조':city==='춘천시'?'별도 게임 데이터':p==='제주특별자치도'?'도 통합 자료':'독립 목록 미확보']);
}
table('municipalities',municipalities);
let md='# 전국 고정 노선 버스 대조 (2026-12-31)\n\n기준 022b6793. 강·하천 교통은 제외했다. 춘천의 별도 게임용 '+global.TRT_CHUNCHEON_GAME.length+'개 초안은 검증 공개 카드 수에서 제외했다. 공식 ID는 노선 및 운행계통을 포함하고 한 카드에 여러 ID가 연결될 수 있다. 비율은 확보한 표본의 ID 연결률이며 전국 실운행 노선 보급률은 아니다. 미연결에는 운행 여부 미검증, DRT 등 제외 대상도 들어 있다.\n\n|지역|자료일|공식 ID|기존 카드|기존 미연결 ID|신규 카드|추가 계통|최종 카드|잔여 미연결 ID|연결률|\n|---|---|---:|---:|---:|---:|---:|---:|---:|---:|\n';
for(const p of regions){
 const list=sources.filter(r=>r.region===p),n=all.filter(r=>r.regionKo===p),fresh=n.filter(x=>newIds.has(x.id)).length,left=list.filter(r=>r.status==='미연결').length;
 assert(list.length);
 md+='|'+[p,list[0].day,list.length,n.length-fresh,list.filter(r=>r.status!=='기존').length,fresh,rows.filter(x=>x[0]===p).length,n.length,left,((list.length-left)/list.length*100).toFixed(1)+'%'].join('|')+'|\n';
}
md+='\n[1,331개 ID 재검토](followup-1331.csv)에서 '+follow.filter(x=>x[4]==='반영').length+'개를 연결했다. [전남 원 지자체 대조표](jeonnam-bis.json)의 원 ID는 광주 표본과 별도로 보관한다. 동일 카드에 복수 ID가 연결될 수 있다. 자료일이 다른 광주 행은 CSV에서 개별 확인할 수 있다.\n';
md+='\n공개 도로 버스 '+(all.length-newIds.size)+' → '+all.length+'개. 신규 카드 '+newIds.size+'개와 기존 '+(added.size-newIds.size)+'개 카드의 추가 방향을 합쳐 '+rows.length+'개 계통을 추가했다. 시·군 표에서 지자체별 직접 대조는 '+municipalities.slice(1).filter(r=>r[2]).length+'곳이다. 공란은 자료 미확보 또는 광역 통합 집계이며 운행 노선 0개를 뜻하지 않는다.\n\n[후속 조사 범위](followup.md) · [전체 등록](registered.csv) · [추가 계통 및 출처](changes.csv) · [공식 ID 대조 및 미연결 사유](comparison.csv) · [시군별 확인 범위](municipalities.csv)\n';
fs.writeFileSync(dir+'README.md',md);
console.log(rows.length,all.length,sources.length);
