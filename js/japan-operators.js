// Passenger operators of consecutive sections in a single playable Japanese route.
// Keep the primary operatorId for signs and assets. Parallel services and trains
// running beyond the endpoints of the card do not change these assignments.
const japanRouteCompanies = new Map([
  // https://www.westjr.co.jp/company/info/issue/data/pdf/data2026_07.pdf
  ['shinkansen-hokuriku', ['jr-east','jr-west']], // 上越妙高
  ['line-11416', ['jr-central','jr-west']], // 猪谷
  ['line-11409', ['jr-east','jr-west']], // 南小谷
  ['line-11710', ['jr-west','jr-shikoku']], // 児島
  // https://www.hapi-line.co.jp/route/ and https://www.ishikawa-railway.jp/
  ['line-11415', ['jr-west','hapi-line-fukui','irishikawatetsudo']], // 敦賀, 大聖寺
  ['line-11421', ['jr-west','hapi-line-fukui']], // 福井〜越前花堂
  // https://www.shinanorailway.co.jp/corporate/docs/company2025.pdf
  ['line-11407', ['jr-east','shinanotetsudo']], // 長野〜豊野
  ['line-99403', ['shinanotetsudo','jr-east']], // 篠ノ井〜長野
  // https://www.shr-isaribi.jp/route/goryokaku/
  ['line-99108', ['michiminamiisaribitetsudo','jr-hokkaido']], // 五稜郭〜函館
  // https://www.rintetsu.co.jp/company
  ['line-99323', ['kashimarinkaitetsudo','jr-east']], // 鹿島サッカースタジアム〜鹿島神宮
  // https://www.tosakuro.com/schedules-and-stations
  ['line-11808', ['jr-shikoku','tosakuroshiotetsudo']], // 窪川〜若井
]);

// Hapi Line has no standalone route in the lightweight catalog.
const japanCompanyNames = new Map([
  ['hapi-line-fukui', {ko:'하피라인 후쿠이',ja:'ハピラインふくい',en:'Hapi-Line Fukui'}],
  ['jr-east', {ko:'JR 동일본',ja:'JR東日本',en:'JR East'}],
  ['jr-west', {ko:'JR 서일본',ja:'JR西日本',en:'JR West'}],
  ['jr-hokkaido', {ko:'JR 홋카이도',ja:'JR北海道',en:'JR Hokkaido'}],
  ['jr-shikoku', {ko:'JR 시코쿠',ja:'JR四国',en:'JR Shikoku'}],
  ['irishikawatetsudo', {ko:'IR 이시카와 철도',ja:'IRいしかわ鉄道',en:'IR Ishikawa Railway'}],
  ['shinanotetsudo', {ko:'시나노 철도',ja:'しなの鉄道',en:'Shinano Railway'}],
  ['tosakuroshiotetsudo', {ko:'토사 쿠로시오 철도',ja:'土佐くろしお鉄道',en:'Tosa Kuroshio Railway'}],
]);

export function withJapanOperators(route, edits={}){
  const ids=japanRouteCompanies.get(route.id);
  if(!ids || route.countryId!=='jp' || route.operatorId!==ids[0] || route.category==='custom')return route;
  const operators=ids.map(id=>{
    const names=japanCompanyNames.get(id)||route.operators?.find(op=>op.id===id)||route.operator;
    return {id,ko:edits[id]||names.ko,ja:names.ja,en:names.en};
  });
  const names=Object.fromEntries(['ko','ja','en'].map(lang=>[lang,operators.map(op=>op[lang]).join(' · ')]));
  return {...route,operatorIds:[...ids],operators,operator:{...route.operator,...names,names:{...route.operator.names,...names}}};
}

export function japanOperatorOptions(route){
  if(route.countryId!=='jp'||!japanRouteCompanies.has(route.id)||!route.operators?.length)return [route];
  return route.operators.map(operator=>({countryId:'jp',operatorId:operator.id,operator}));
}
