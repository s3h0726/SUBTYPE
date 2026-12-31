import{withJapanOperators,japanOperatorOptions}from'./japan-operators.js';
import{FRANCE_CATEGORIES,franceRegionTabs,franceRegionMatches,franceRegionLabel,franceOperatingChoices,resolveFranceChoice,franceFreeDriveRoutes,francePatternRoute}from'./france-network.js';
import{UK_CATEGORIES,ukRegionTabs,ukRegionMatches,ukRegionLabel,ukCategory,ukPresentation,ukOperatingChoices,resolveUKChoice,ukFreeDriveRoutes,ukPatternRoute}from'./uk-network.js';
import{THAILAND_CATEGORIES,thailandPresentation,thailandNames,thailandNameText,thailandNameMarkup,thailandOperatingChoices,resolveThailandChoice}from'./thailand-network.js';
import{getTaiwanDisplayNames,taiwanNameText,taiwanNameMarkup,taiwanDirectionNames,renderTaiwanSetupHeader,taiwanRecordMarkup}from'./taiwan-display.js';
import{applyKoreanMenuCopy}from'./korean-menu.js';
import{TAIWAN_CATEGORIES,taiwanOperatingChoices,resolveTaiwanChoice,taiwanFreeDriveTracks}from'./taiwan-network.js';
import{hongKongTramChoices,resolveHongKongTramChoice,hongKongLineChoices,resolveHongKongLineChoice}from'./hong-kong-tram.js';
import{hongKongRouteBlockReason,HONG_KONG_CATEGORIES}from'./hong-kong-policy.js';
import{koreanRouteBlockReason}from'./korean-access-policy.js';
const KR_APP_TRANSFER_PAIRS=[{"region":"capital","name":"시청","routeIds":["kr-metro-1-main","kr-metro-1-section-2","kr-metro-2"],"source":"https://ms.smc.seoul.kr/attach/record/SEOUL/appendix/a11/A0066691.pdf?time=20260525101106"},{"region":"busan","name":"서면","routeIds":["kr-regional-busan-1","kr-regional-busan-2"],"source":"https://work.humetro.busan.kr/homepage/history/page/subLocation.do?menu_no=1002020202"},{"region":"daegu","name":"반월당","routeIds":["kr-regional-daegu-7","kr-regional-daegu-8"],"source":"https://daegu.grandculture.net/daegu/junggu/toc/GC40000506"}];
import{$,$$,escapeHtml,formatTime,normalize,toast,debounce,koreanStationDisplayName,koreanRouteDisplayText,customStationSelectionKey}from'./utils.js';
import{loadTransportData,normalizeLine,hydrateRailLine,loadEditorNameOverrides}from'./data-loader.js';
import{resolvePlayableRoute}from'./route-integrity.js';
import{chuncheonGameChoices,resolveChuncheonGame,koreanVerifiedChoices,resolveKoreanVerifiedChoice}from'./korean-service-resolver.js';
import{storage}from'./storage.js';
import{Game}from'./game.js';
import{FreeDrive,drawNetworkCanvas,japaneseNamedTransferNamesForRoute}from'./free-drive.js';
import{RouteEditor}from'./route-editor.js';
import{renderStats}from'./statistics.js';
import{lineBadgeMarkup}from'./line-badge.js';
import{operatorLogoMarkup}from'./asset-renderer.js';
import{initAuth}from'./auth.js';
import{railDataRepository}from'./rail-data-repository.js';
import{FEATURE_FLAGS,canonicalRouteId,isCountryEnabled,isRouteVisible}from'./feature-flags.js';
import{buildThroughServiceRoute,koreanFamilyServiceChoices,resolveKoreanFamilyService,resolveServiceJourney,resolveServiceSelection,serviceJourneysForRoute,servicePatternsForRoute,trainTypeFor}from'./service-route-resolver.js';
import{nexOperatingChoices,resolveNexOperatingChoice}from'./nex-route-resolver.js';
import{buildFamousLimitedExpressRoutes,famousLimitedExpressSourceIds,famousLimitedExpressChoices,resolveFamousLimitedExpressChoice}from'./famous-limited-express.js';

let famousExpressLoadPromise=null,famousExpressLoading=false;
let koreaPlayMode='released';
let routeSelectionRevision=0;
const savedCountryId=localStorage.getItem('trt-country')||'jp';
let builtin=[],routes=[],stations=[],selected=null,selectedGroup=null,lastOptions=null,lastRunRoute=null,freeDrive=null,freeDriveTabIndex=0,transportGroup='all',category='all',regionFilter='all',operatorFilter='all',featureIndex=0,featureTimer=null,dataLoading=true,pendingRouteId=null,routeRenderLimit=96,countryId=isCountryEnabled(savedCountryId)?savedCountryId:'jp';
const KR_REGIONS=[['all','전국'],['seoul','서울'],['busan','부산'],['daegu','대구'],['incheon','인천'],['gwangju','광주'],['daejeon','대전'],['ulsan','울산'],['sejong','세종'],['gyeonggi','경기'],['gangwon','강원'],['chungbuk','충북'],['chungnam','충남'],['jeonbuk','전북'],['jeonnam','전남'],['gyeongbuk','경북'],['gyeongnam','경남'],['jeju','제주']];
const KR_GROUPS=[['all','전체'],['rail','철도'],['bus','버스'],['water','한강버스'],['custom','커스텀']];
const KR_CATEGORIES={rail:[['all','전체 철도'],['subway','지하철·도시철도'],['commuter_rail','광역철도'],['rail','일반철도'],['high_speed_rail','고속철도'],['light_rail','경전철'],['monorail','모노레일'],['automated-guideway','신교통'],['tram','노면전차'],['airport_rail','공항철도'],['other_rail','기타 철도']],water:[['all','전체 수상교통'],['river_bus','한강버스'],['ferry','여객선']],other:[['all','전체 기타 교통']]};
const JP_CATEGORIES=[['all','전체'],['jr','JR'],['subway','지하철'],['private','사철'],['third-sector','제3섹터'],['monorail','모노레일'],['automated-guideway','신교통'],['tram','노면전차'],['other','기타'],['shinkansen','신칸센'],['limited-express','특급'],['custom','커스텀']];
const COUNTRY_UI={hk:{mark:'HONG KONG RAIL',status:'香港 · HONG KONG',subtitle:'홍콩 철도 타이핑',title:'홍콩 철도를<br><span>타이핑하다.</span>',intro:'홍콩 철도의 실제 정차 순서와 선로를 따라가는 타이핑 게임.<br>한국어 역명을 입력하며 번체중문·영문 역명을 함께 익히세요.',network:'HONG KONG RAILWAY NETWORK / 香港'},jp:{mark:'JAPAN RAIL',status:'日本全国 · ALL JAPAN',subtitle:'일본 전국 철도 타이핑',title:'일본 철도를<br><span>타이핑하다.</span>',intro:'일본 전국의 실제 역 순서와 선형을 따라 달리는 철도 타이핑 게임.<br>현재역에서 다음역으로, 한국어 역명을 정확히 입력하세요.',network:'JAPAN RAILWAY NETWORK / 日本全国'},kr:{mark:'대한민국 대중교통',status:'대한민국',subtitle:'대한민국 대중교통 타이핑',title:'대한민국 교통을<br><span>타이핑하다.</span>',intro:'대한민국의 실제 운행 경로를 따라가는 대중교통 타이핑 게임.<br>역·정류장·선착장 이름을 한국어로 정확히 입력하세요.',network:'대한민국 대중교통 노선 선택'}};
COUNTRY_UI.tw={mark:'TAIWAN RAIL',status:'대만 · TAIWAN',subtitle:'대만 철도 타이핑',title:'대만 철도를<br><span>타이핑하다.</span>',intro:'대만의 실제 철도 선형과 정차역을 따라 달립니다.<br>출발역부터 종착역까지 한국어 역명을 입력하세요.',network:'대만 철도 네트워크'};
COUNTRY_UI.uk={mark:'UNITED KINGDOM RAIL',status:'영국 · UNITED KINGDOM',subtitle:'영국 철도 타이핑',title:'영국 철도를<br><span>타이핑하다.</span>',intro:'실제 영국 철도 선로와 정차 순서를 따라 달립니다.<br>공식 영문 역명과 함께 한국어 역명을 입력하세요.',network:'영국 철도 네트워크'};
COUNTRY_UI.fr={mark:'프랑스 철도',status:'프랑스',subtitle:'프랑스 철도 타이핑',title:'프랑스 철도를<br><span>타이핑하다.</span>',intro:'프랑스 철도의 실제 선로를 따라 달리며 한국어 역명을 입력하세요.',network:'프랑스 철도 네트워크'};
COUNTRY_UI.th={mark:'태국 철도',status:'ประเทศไทย · THAILAND',subtitle:'태국 철도 타이핑',title:'태국 철도를<br><span>타이핑하다.</span>',intro:'국철과 방콕 도시철도의 실제 선로를 따라 달립니다.<br>태국어·영문 역명을 함께 보며 한국어로 입력하세요.',network:'태국 철도 네트워크'};
COUNTRY_UI.mo={mark:'MACAU LRT',status:'澳門 · MACAU',subtitle:'마카오 경전철 타이핑',title:'마카오 경전철을<br><span>타이핑하다.</span>',intro:'영업 중인 마카오 경전철 3개 노선을 따라 달립니다.<br>한국어 역명과 번체중문·영문 역명을 함께 익히세요.',network:'MACAU LIGHT RAPID TRANSIT / 澳門輕軌'};
const renderTabs=(target,items,dataKey,current)=>{target.innerHTML=items.map(([id,label])=>`<button class="${id===current?'active':''}" data-${dataKey}="${id}">${label}</button>`).join('')};
const KR_BUS_CATEGORIES=[['city_bus','시내버스'],['village_bus','마을버스'],['rural_bus','농어촌버스'],['metropolitan_bus','광역버스'],['express_bus','급행버스'],['intercity_bus','시외버스'],['airport_bus','공항버스'],['brt','BRT'],['other_bus','기타 버스']];
const krBusNames=new Map(KR_BUS_CATEGORIES);
function krSeoulNight(r){
  return r.category==='other_bus' && r.categoryKo==='기타 버스' && r.regionId==='seoul' && /^(?:엔|N|심야에이|심야A)\d+$/i.test(r.routeNumber);
}
function krBusType(r){
  if(krSeoulNight(r))return 'city_bus';
  const label=[r.regionalCategory,r.categoryKo].join(' ');
  if(isDedicatedKoreanAirportBus(r)|| (r.airportServiceKind!=='airport_connection'&&/공항\s*(버스|리무진)/.test(label)))return 'airport_bus';
  if(/시외버스/.test(label))return 'intercity_bus';
  if(/비알티|BRT/i.test(label)||r.mode==='brt')return 'brt';
  if(/마을버스/.test(label)||r.mode==='village_bus')return 'village_bus';
  if(/농어촌/.test(label))return 'rural_bus';
  const key=[r.normalizedCategory,r.routeType,r.category].find(k=>krBusNames.has(k));
  return key||'other_bus';
}
const krBusDetails=[['trunk','간선버스',/간선/],['branch','지선버스',/지선/],['seat','좌석버스',/좌석/],['night','심야버스',/심야/],['loop','순환버스',/순환/],['general','일반 시내버스',/.*/]];
function krBusDetail(r){
  if(krSeoulNight(r))return 'night';
  return krBusDetails.find(([,label,re])=>re.test(r.categoryKo||r.regionalCategory||''))[0];
}
// Codes are local to each BIS. Never apply an Incheon code to another city.
const incheonBusTypes=new Map(Object.entries({1:'지선버스',2:'간선버스',3:'좌석버스',4:'광역버스',6:'마을버스',8:'급행버스',9:'지선버스',10:'좌석버스'}));
const regionalBusCache=new WeakMap();
function regionalBusLabels(r){
  if(regionalBusCache.has(r))return regionalBusCache.get(r);
  const localCode=r.regionId==='incheon'&&incheonBusTypes.get(String(r.officialCategoryCode));
  const local=localCode||r.regionalCategory||r.categoryKo||krBusNames.get(krBusType(r));
  const main=krSeoulNight(r)?'심야버스':local==='비알티'?'BRT':local;
  const labels=new Set([main]);
  const number=String(r.routeNumber||'');
  const service=number+' '+(r.line?.ko||'');
  if(/심야/.test(service)||(['seoul','gyeonggi'].includes(r.regionId)&&/^(N|엔)\d/i.test(number)))labels.add('심야버스');
  if(/새벽/.test(service))labels.add(r.regionId==='seoul'?'새벽동행버스':'새벽버스');
  if(/맞춤/.test(service))labels.add('맞춤버스');
  if(/통학/.test(service))labels.add('통학버스');
  if(/순환/.test(number))labels.add('순환버스');
  if(krBusType(r)==='airport_bus')labels.add('공항버스');
  for(const tag of Array.isArray(r.serviceTags)?r.serviceTags:[])if(typeof tag==='string'&&tag.trim())labels.add(tag.trim());
  const result=[...labels];
  regionalBusCache.set(r,result);
  return result;
}
const regionalBusKey=label=>'local-'+encodeURIComponent(label);
function regionalBusTabs(){
  const counts=new Map(),colors=new Map();
  let total=0;
  for(const r of routes){
    if(r.regionId!==regionFilter||routeTransportGroup(r)!=='bus')continue;
    total++;
    const labels=regionalBusLabels(r);
    for(const label of labels)counts.set(label,(counts.get(label)||0)+1);
    // Show a type color only if its primary routes agree on the source color.
    const color=String(r.lineColor||r.color||'').toLowerCase();
    const primary=labels[0];
    if(!colors.has(primary))colors.set(primary,new Set());
    colors.get(primary).add(color);
  }
  const order=['간선버스','지선버스','순환버스','마을버스','광역버스','일반시내버스','좌석버스','직행좌석버스','광역급행버스','공항버스','심야버스'];
  const rank=s=>order.includes(s)?order.indexOf(s):order.length;
  const entries=[...counts].sort(([a],[b])=>rank(a)-rank(b)||a.localeCompare(b,'ko'));
  return [['all','전체 버스 '+total],...entries.map(([label,n])=>{
    const palette=colors.get(label);
    const color=palette?.size===1?[...palette][0]:'';

    return [regionalBusKey(label),escapeHtml(label)+' '+n,color];
  })];
}
let busGroupSource,groupMembership=new Map();
function customBusGroups(){
 const source=globalThis.TRT_EDITOR_OVERRIDES?.busGroups;
 if(source!==busGroupSource){
   busGroupSource=source;
   groupMembership=new Map((source||[]).map(g=>[g.id,{name:g.name,color:g.color,ids:new Set(g.routes)}]));
 }
 return groupMembership;
}
function customBusTabs(){
 const groups=customBusGroups();
 if(!groups.size)return [];
 const scope=new Set(routes.filter(r=>routeTransportGroup(r)==='bus'&&(regionFilter==='all'||r.regionId===regionFilter)).map(r=>r.id));
 const tabs=[];
 for(const [id,g] of groups){
   let n=0;
   for(const key of g.ids)if(scope.has(key))n++;
   if(n)tabs.push(['user-'+id,'★ '+escapeHtml(g.name)+' '+n,g.color]);
 }
 return tabs;
}
function busStyle(id,region=regionFilter){
 return globalThis.TRT_EDITOR_OVERRIDES?.busTypeStyles?.get('builtin:'+region+':'+id);
}
function styledBusTabs(){
 const items=[];
 for(const [id,label,original] of [...busCategories(),...customBusTabs()]){
  const style=busStyle(id);
  if(id!=='all'&&style?.deleted)continue;
  const color=style?.color||original;
  const marker=/^#[a-f0-9]{6}$/i.test(color)?'<i aria-hidden="true" style="background-color:'+color+'"></i>':'';
  items.push([id,marker+label]);
 }
 return items;
}
function krBusLabel(r){
  return [...regionalBusLabels(r).filter(label=>!busStyle(regionalBusKey(label),r.regionId)?.deleted),...[...customBusGroups().values()].filter(g=>g.ids.has(r.id)).map(g=>g.name)].join(' · ');
}
function busCategories(){
  if(regionFilter!=='all')return regionalBusTabs();
  const counts=new Map();
  function add(key){counts.set(key,(counts.get(key)||0)+1)}
  for(const r of routes){
    if(routeTransportGroup(r)!=='bus'||(regionFilter!=='all'&&r.regionId!==regionFilter))continue;
    const type=krBusType(r);
    add('all');add(type);
    if(type==='city_bus')add('city_bus-'+krBusDetail(r));
  }
  const items=[['all','전체 버스'],...KR_BUS_CATEGORIES];
  if(category==='city_bus'||category.startsWith('city_bus-')||busStyle('city_bus')?.deleted){
    const details=krBusDetails.map(([id,name])=>['city_bus-'+id,name]).filter(([id])=>counts.has(id));
    if(details.length>1)items.splice(2,0,...details);
  }
  return items.filter(([id])=>id==='all'||counts.has(id)).map(([id,name])=>[id,name+' '+(counts.get(id)||0)]);
}
function renderTransportFilters(){
  $('#category-tabs').removeAttribute('title');
  $('#region-tabs').removeAttribute('title');
  $('#region-tabs').setAttribute('aria-label','버스 지역');
  $('#category-tabs').setAttribute('aria-label','노선 세부 분류');
  if(countryId==='mo'){const g=$('#transport-mode-tabs'),r=$('#region-tabs'),c=$('#category-tabs');g.hidden=true;r.hidden=true;c.hidden=false;renderTabs(c,[['all','전체'],['light_rail','경전철']],'category',category);return}if(countryId==='fr'||countryId==='uk'){
    $('#transport-mode-tabs').hidden=true;
    const regionTabs=$('#region-tabs'),categoryTabs=$('#category-tabs');
    regionTabs.hidden=false;categoryTabs.hidden=false;
    regionTabs.setAttribute('aria-label','철도 지역 분류');
    regionTabs.title='정차역 기준 지역 분류 · 복수 지역에 걸친 노선은 각 지역에서 선택할 수 있습니다.';
    categoryTabs.setAttribute('aria-label','철도 종류 분류');
    const regionalRoutes=routes.filter(route=>route.countryId===countryId&&route.category!=='custom');
    const regionItems=(countryId==='fr'?franceRegionTabs(regionalRoutes):ukRegionTabs(regionalRoutes));
    const matches=countryId==='fr'?franceRegionMatches:ukRegionMatches;
    if(!regionItems.some(([id])=>id===regionFilter))regionFilter='all';
    renderTabs(regionTabs,regionItems.map(([id,label])=>[id,label+' '+regionalRoutes.filter(route=>matches(route,id)).length]),'region',regionFilter);
    renderTabs(categoryTabs,countryId==='fr'?FRANCE_CATEGORIES:UK_CATEGORIES,'category',category);
    return;
  }if(countryId==='th'){$('#transport-mode-tabs').hidden=true;$('#region-tabs').hidden=true;$('#category-tabs').hidden=false;renderTabs($('#category-tabs'),THAILAND_CATEGORIES,'category',category);return}const groupTabs=$('#transport-mode-tabs'),regionTabs=$('#region-tabs'),categoryTabs=$('#category-tabs');if(countryId==='tw'){groupTabs.hidden=true;regionTabs.hidden=true;categoryTabs.hidden=false;renderTabs(categoryTabs,TAIWAN_CATEGORIES,'category',category);return}if(countryId==='hk'){groupTabs.hidden=true;regionTabs.hidden=true;categoryTabs.hidden=false;renderTabs(categoryTabs,HONG_KONG_CATEGORIES,'category',category);return}if(countryId==='jp'){groupTabs.hidden=true;regionTabs.hidden=true;categoryTabs.hidden=false;renderTabs(categoryTabs,JP_CATEGORIES.filter(([id])=>id==='all'||id==='custom'||id==='limited-express'||routes.some(route=>routeGroup(route)===id)),'category',category);return}groupTabs.hidden=false;renderTabs(groupTabs,KR_GROUPS,'transport-group',transportGroup);regionTabs.hidden=transportGroup==='custom';if(!regionTabs.hidden)renderTabs(regionTabs,KR_REGIONS,'region',regionFilter);const items=transportGroup==='bus'?styledBusTabs():KR_CATEGORIES[transportGroup]||[];categoryTabs.hidden=!items.length;if(items.length)renderTabs(categoryTabs,items,'category',category);
  if(transportGroup==='bus'&&regionFilter!=='all'){
    categoryTabs.setAttribute('aria-label','지역 버스 유형 및 운행 특성 (중복 포함)');
    categoryTabs.title='한 노선이 여러 유형에 포함될 수 있습니다.';
  }}
function applyCountryUi(){const ui=COUNTRY_UI[countryId];$('#route-search').placeholder=countryId==='fr'?'노선 검색 · 한국어 / 프랑스어':countryId==='uk'?'노선 검색 · 한국어 / English':countryId==='th'?'노선 검색 · 한국어 / ไทย / English':['tw','hk','mo'].includes(countryId)?'노선 검색 · 한국어 / 번체중문 / English':'노선 검색 · 한국어 / 일본어 / English';document.documentElement.dataset.country=countryId;document.documentElement.dataset.featureKorea=String(FEATURE_FLAGS.korea);$('#brand-subtitle').textContent=ui.subtitle;$('#home-country-mark').textContent=ui.mark;$('#home-country-subtitle').textContent=ui.subtitle;$('#home-country-status').textContent=ui.status;$('#hero-title').innerHTML=ui.title;$('#home-intro').innerHTML=ui.intro;document.querySelector('.line-select-heading p').textContent=ui.network;renderTransportFilters();applyKoreanMenuCopy(countryId);const memoryHint=document.querySelector('.input-mode-choice input[value="memory"]')?.closest('label')?.querySelector('small');if(memoryHint)memoryHint.textContent=countryId==='fr'?'프랑스어 역명을 보고 한국어로 입력':countryId==='uk'?'영문 역명을 보고 한국어로 입력':countryId==='th'?'태국어·영문 역명을 보고 한국어로 입력':countryId==='tw'?'번체중문·영문 역명을 보고 한국어로 입력':countryId==='mo'?'번체중문·영문 역명을 보고 한국어로 입력':countryId==='hk'?'번체중문·영문 역명을 보고 입력':countryId==='kr'?'정답을 기억해서 입력':'일본어·로마자만 보고 입력';const languageHint=document.querySelector('.korean-only-notice span');if(languageHint)languageHint.textContent=countryId==='fr'?'한국어 역명을 입력합니다. 프랑스어 원명은 보조 안내입니다.':countryId==='uk'?'공식 영문 역명과 한국어 역명을 함께 보고 한국어로 입력합니다.':countryId==='th'?'한국어 역명을 입력합니다. 태국어·영문 원명은 함께 표시합니다.':countryId==='tw'?'번체중문 역명과 한국어 역명을 함께 보며 한국어로 입력합니다.':countryId==='mo'?'마카오의 번체중문과 영어 역명에 대응하는 한국어 역명을 입력합니다.':countryId==='hk'?'번체중문과 한국어 역명을 함께 보고, 표시된 한국어 역명을 입력합니다.':countryId==='kr'?'표시된 한국어 정차지 이름을 정확히 입력합니다.':'일본어와 한국어 역명을 함께 보고, 표시된 한국어 역명을 입력합니다.';$$('[data-country]').forEach(button=>{const enabled=isCountryEnabled(button.dataset.country);button.hidden=!enabled;button.disabled=!enabled;button.setAttribute('aria-hidden',String(!enabled));button.classList.toggle('active',enabled&&button.dataset.country===countryId)})}
function refreshCountryCopy(){if(countryId==='mo'){document.title='SUBTYPE — 마카오 경전철 타이핑';const play=document.querySelector('.launch-menu [data-nav="rail-map"] small'),footer=document.querySelector('.home-footer span:nth-child(2)');if(play)play.textContent='마카오 경전철 노선 선택';if(footer)footer.textContent='마카오 경전철 한국어 타이핑';return}if(countryId==='uk'||countryId==='fr'){const country=countryId==='fr'?'프랑스':'영국';document.title='SUBTYPE — '+country+' 철도 타이핑';const play=document.querySelector('.launch-menu [data-nav="rail-map"] small'),footer=document.querySelector('.home-footer span:nth-child(2)');if(play)play.textContent=country+' 철도에서 노선 선택';if(footer)footer.textContent=country+' 철도 한국어 타이핑';return}if(countryId==='th'){document.title='SUBTYPE — 태국 철도 타이핑';const play=document.querySelector('.launch-menu [data-nav="rail-map"] small'),footer=document.querySelector('.home-footer span:nth-child(2)');if(play)play.textContent='태국 철도에서 노선 선택';if(footer)footer.textContent='태국 철도 한국어 타이핑';return}if(countryId==='hk'){if(currentScreen==='home')document.title='SUBTYPE — 홍콩 철도 타이핑';const play=document.querySelector('.launch-menu [data-nav="rail-map"] small'),footer=document.querySelector('.home-footer span:nth-child(2)'),custom=document.querySelector('[data-feature-index="2"] h2');if(play)play.textContent='홍콩 철도에서 노선 선택';if(footer)footer.textContent='홍콩 철도 타이핑';if(custom)custom.textContent='나만의 노선';return}if(countryId==='tw'){const play=document.querySelector('.launch-menu [data-nav="rail-map"] small'),footer=document.querySelector('.home-footer span:nth-child(2)');if(play)play.textContent='대만 철도에서 노선 선택';if(footer)footer.textContent='대만 철도 한국어 타이핑';return}const korea=countryId==='kr',play=document.querySelector('.launch-menu [data-nav="rail-map"] small'),footer=document.querySelector('.home-footer span:nth-child(2)'),featureButtons=$$('#feature-viewport [data-feature-route]');if(play)play.textContent=korea?'대한민국 교통에서 노선 선택':'일본 전국 철도에서 노선 선택';if(footer)footer.textContent=korea?'대한민국 대중교통 타이핑':'일본 전국 철도 타이핑';if(!korea){if(featureButtons[0])featureButtons[0].dataset.featureRoute='line-11302';if(featureButtons[1])featureButtons[1].dataset.featureRoute='line-28001'}const custom=document.querySelector('[data-feature-index="2"] h2');if(custom)custom.textContent=korea?'나만의 노선':'新路線';document.querySelectorAll('#feature-viewport .feature-meta span:nth-child(2)').forEach(span=>{span.hidden=korea})}

function syncHomeFeatured(){
 const seen=new Set(),available=routes.filter(route=>{if(route.countryId!==countryId||route.geometryReady!==true||route.playable===false)return false;const id=route.countryId==='hk'?(route.canonicalLineId||route.id):(route.passengerLineId||route.id);if(seen.has(id))return false;seen.add(id);return true});
 document.querySelectorAll('#feature-viewport [data-feature-route]').forEach((button,index)=>{
  if(countryId!=='jp')button.dataset.featureRoute=available[index]?.id||'';
  const route=routes.find(r=>r.id===button.dataset.featureRoute),card=button.closest('article');button.disabled=!route;
  button.innerHTML=route?'바로 플레이 <span>↗</span>':'노선 준비 중';
  if(!route&&card){card.querySelector('[data-feature-line-ko]').textContent='노선 준비 중';for(const selector of ['.feature-number','[data-feature-operator]','[data-feature-line-secondary]','[data-feature-stations]']){const node=card.querySelector(selector);if(node)node.textContent=''}}
  if(route&&card)card.style.setProperty('--card-line',route.lineColor);
 });
}
function configureExplicitDirections(){if(!selected?.directions?.length)return;const select=$('#service-direction'),name=stop=>stop?.ko||stop?.names?.ko||'';select.innerHTML=selected.directions.map(direction=>`<option value="${escapeHtml(direction.id)}">${escapeHtml(direction.names?.ko||direction.id)} · ${escapeHtml(name(direction.stops?.[0]))} → ${escapeHtml(name(direction.stops?.at(-1)))}</option>`).join('')}
function applyExplicitDirection(){const select=$('#service-direction'),direction=selected?.directions?.find(item=>item.id===select.value);if(!direction)return;selected=railDataRepository.resolveRoute(normalizeLine({...selected,lazy:false,selectedDirectionId:direction.id,selectedDirectionName:direction.names?.ko||direction.id,stations:direction.stops,directions:selected.directions,geometry:direction.geometry||[],directedSegments:direction.directedSegments||[],geometryReady:direction.geometryStatus==='ready',services:[]},{category:selected.category}));select.innerHTML=`<option value="forward">${escapeHtml(direction.names?.ko||direction.id)}</option>`}
function go(name){applyKoreanMenuCopy(countryId);const result=window.TRTNavigation?.showScreen(name);requestAnimationFrame(()=>window.scrollTo({top:0,left:0,behavior:'instant'}));return result}
function applyTheme(theme){const resolved=theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):theme;document.documentElement.dataset.theme=resolved;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',resolved==='dark'?'#07110e':'#f5f4ef')}
const JAPANESE_KOREAN_EXACT_FIXES={"智頭急行":"치즈 급행","富士急行":"후지 급행","福岡市交通局":"후쿠오카시 교통국","福島交通":"후쿠시마 교통","函館市交通局":"하코다테시 교통국","東葉高速鉄道":"도요 고속철도","広島高速交通":"히로시마 고속교통","北条鉄道":"호조 철도","北越急行":"호쿠에쓰 급행","伊豆急行":"이즈 급행","鹿児島市交通局":"가고시마시 교통국","関東鉄道":"간토 철도","北九州高速鉄道":"기타큐슈 고속철도","北大阪急行電鉄":"기타오사카 급행전철","神戸電鉄":"고베 전철","神戸高速鉄道":"고베 고속철도","神戸市交通局":"고베시 교통국","神戸新交通":"고베 신교통","熊本市交通局":"구마모토시 교통국","黒部峡谷鉄道":"구로베 협곡철도","京都市交通局":"교토시 교통국","京都丹後鉄道":"교토 단고 철도","名古屋臨海高速鉄道":"나고야 임해고속철도","名古屋市交通局":"나고야시 교통국","大井川鐵道":"오이가와 철도","大阪府都市開発":"오사카부 도시개발","大阪モノレール株式会社":"오사카 모노레일","嵯峨野観光鉄道":"사가노 관광철도","埼玉新都市交通":"사이타마 신도시교통","札幌市交通局":"삿포로시 교통국","仙台空港鉄道":"센다이 공항철도","仙台市交通局":"센다이시 교통국","湘南モノレール":"쇼난 모노레일","東海交通事業":"도카이 교통사업","上田交通":"우에다 교통","由利高原鉄道":"유리 고원철도","東海道新幹線":"도카이도 신칸센","山陽新幹線":"산요 신칸센","東北新幹線":"도호쿠 신칸센","北海道新幹線":"홋카이도 신칸센","上越新幹線":"조에쓰 신칸센","北陸新幹線":"호쿠리쿠 신칸센","九州新幹線":"큐슈 신칸센","西九州新幹線":"니시큐슈 신칸센","山形新幹線":"야마가타 신칸센","秋田新幹線":"아키타 신칸센","函館市電２系統":"하코다테시덴 2계통","函館市電５系統":"하코다테시덴 5계통","鹿児島市電１系統":"가고시마시덴 1계통","鹿児島市電２系統":"가고시마시덴 2계통","熊本市電Ａ系統":"구마모토시덴 A계통","熊本市電Ｂ系統":"구마모토시덴 B계통","長崎電軌１系統":"나가사키 전기궤도 1호계통","長崎電軌３系統":"나가사키 전기궤도 3호계통","長崎電軌４系統":"나가사키 전기궤도 4호계통","長崎電軌５系統":"나가사키 전기궤도 5호계통","富山地鉄市内線【１・２系統】":"도야마 지방철도 시내선 1·2계통","富山地鉄富山都心線【３系統(環状線)】":"도야마 지방철도 도야마 도심선 3계통(순환선)","大阪難波":"오사카난바","三河安城":"미카와안조","新大阪":"신오사카","大船":"오후나","大井町":"오이마치","大原":"오하라","京都":"교토"};
const JAPANESE_KOREAN_ID_FIXES={"tokyo-metro":"도쿄 메트로","yurikamome":"유리카모메","line-28001":"긴자선","line-28002":"마루노우치선","line-28003":"히비야선","line-28004":"도자이선","line-28005":"치요다선","line-28006":"유라쿠초선","line-28008":"한조몬선","line-28009":"난보쿠선","line-28010":"후쿠토신선","line-99618":"미도스지선","line-99311":"유리카모메","station-1130102":"신바시","station-003887":"시오도메","station-003958":"다케시바","station-003979":"히노데","station-004030":"시바우라 후토","station-004091":"오다이바 카이힌코엔","station-004112":"다이바","station-004128":"도쿄 국제 크루즈 터미널","station-004144":"텔레콤센터","station-004119":"아오미","station-004087":"도쿄빅사이트","station-004064":"아리아케","station-004037":"아리아케 테니스노모리","station-004001":"시조마에","station-003981":"신토요스","station-003951":"토요스","station-003729":"한조몬","station-003782":"나가타쵸","station-003839":"토요쵸","station-003542":"코라쿠엔","station-003962":"시바코엔","station-003654":"료고쿠","station-003646":"료고쿠","station-003604":"오쿠보","station-003954":"아카바네바시","station-003639":"킨시쵸","station-003900":"카미야쵸","station-003753":"스이텐구마에","station-004108":"도쿄 텔레포트","station-003545":"우에노히로코지","station-004036":"세이죠가쿠엔마에","station-004331":"케이큐카마타","station-004264":"오모리"};
const NAMUWIKI_STATION_FIXES_BY_ID={"station-1130102":"신바시","station-003887":"시오도메","station-003958":"다케시바","station-003979":"히노데","station-004030":"시바우라 후토","station-004091":"오다이바 카이힌코엔","station-004112":"다이바","station-004128":"도쿄 국제 크루즈 터미널","station-004144":"텔레콤센터","station-004119":"아오미","station-004087":"도쿄빅사이트","station-004064":"아리아케","station-004037":"아리아케 테니스노모리","station-004001":"시조마에","station-003981":"신토요스","station-003951":"토요스","station-003729":"한조몬","station-003782":"나가타쵸","station-003839":"토요쵸","station-003542":"코라쿠엔","station-003962":"시바코엔","station-003654":"료고쿠","station-003646":"료고쿠","station-003604":"오쿠보","station-003954":"아카바네바시","station-003639":"킨시쵸","station-003900":"카미야쵸","station-003753":"스이텐구마에","station-004108":"도쿄 텔레포트","station-003545":"우에노히로코지","station-004036":"세이죠가쿠엔마에","station-004331":"케이큐카마타","station-004264":"오모리","station-1130101":"도쿄","station-1130101":"도쿄","station-003884":"롯폰기잇초메","station-003892":"롯폰기","station-1130101":"도쿄","station-1111102":"유후츠","station-1120311":"오미나토","station-1150518":"오오카","station-9964809":"고베 공항","station-1141608":"미노오타","station-1161408":"호즈쿄","station-1192902":"휴가쇼나이","station-9932008":"가마쿠라코코마에","station-004361":"하네다 공항 제2터미널","station-3100533":"무로구치오노","station-9931303":"코엔","station-9960115":"교세라마에","station-1131420":"나루토","station-3001807":"코마키구치","station-004614":"사가미오츠카","station-9931412":"다이유잔"};
const NAMUWIKI_STATION_FIXES_BY_JA={"大阪難波":"오사카난바","三河安城":"미카와안조","新大阪":"신오사카","大船":"오후나","大井町":"오이마치","大原":"오하라","新倉敷":"신쿠라시키","鹿児島":"가고시마","鹿児島中央":"가고시마추오","南鹿児島":"미나미가고시마","鹿児島駅前":"가고시마에키마에","南鹿児島駅前":"미나미가고시마에키마에","鹿児島中央駅前":"가고시마추오에키마에"};
function stationKoreanNameFromPolicy(station){
  // Source/editor names are also the typing answers. Never shorten vowels or
  // overwrite a route-specific identity with a Japanese-name-only lookup.
  const name=String(station?.ko||station?.names?.ko||'').normalize('NFC').trim();
  return{name,source:station?.koSource||'canonical-station-source',status:station?.koVerified===true?'VERIFIED':'REVIEW_REQUIRED'}
}
function cleanJapaneseKoreanName(value,ja=''){
  const exact=JAPANESE_KOREAN_EXACT_FIXES[ja];if(exact)return exact;
  let text=String(value||'');
  const phrases=[['토우쿄우','도쿄'],['쿄우토','교토'],['코우베','고베'],['오오사카','오사카'],['토우호쿠','도호쿠'],['토우카이도우','도카이도'],['조우에츠','조에쓰'],['큐우슈우','큐슈'],['키타큐우슈우','기타큐슈'],['료우모우','료모'],['조우반','조반']];
  for(const[from,to]of phrases)text=text.replaceAll(from,to);
  const rules=[['오오','오'],['큐우','큐'],['쿄우','쿄'],['료우','료'],['쇼우','쇼'],['쵸우','쵸'],['토우','토'],['코우','코'],['조우','조'],['유우','유'],['우우','우'],['도우','도'],['닜','닛'],['샀','삿']];
  for(const[from,to]of rules)text=text.replaceAll(from,to);
  if(ja.includes('空港'))text=text.replaceAll('쿠우코우','공항').replaceAll('쿠코','공항');
  if(ja.includes('ターミナル'))text=text.replaceAll('타미나루','터미널');
  if(ja.includes('センター'))text=text.replaceAll('센타','센터');
  if(ja.includes('モノレール'))text=text.replaceAll('모노레루','모노레일');
  const terms=[['테츠도우',' 철도'],['덴테츠',' 전철'],['코츠쿄쿠',' 교통국'],['코우츠쿄쿠',' 교통국'],['코츠우쿄쿠',' 교통국'],['코우츠우쿄쿠',' 교통국'],['코소쿠',' 고속'],['큐코',' 급행'],['치카테츠',' 지하철'],['시에이',' 시영'],['혼선',' 본선'],['칸조선',' 순환선']];
  for(const[from,to]of terms)text=text.replaceAll(from,to);
  const phraseFixes=[['한큐고베','한큐 고베'],['한큐교토','한큐 교토'],['한큐다카라즈카','한큐 다카라즈카'],['게이오','케이오'],['키타오사카','기타오사카'],['후쿠오카시 교통국','후쿠오카시 교통국'],['고베시 교통국','고베시 교통국'],['가고시마시 교통국','가고시마시 교통국'],['구마모토시 교통국','구마모토시 교통국']];
  for(const[from,to]of phraseFixes)text=text.replaceAll(from,to);
  text=text.replace(/\s+/g,' ').replace(/\s+(선|본선|지선|전철|철도|급행|교통국|지하철|순환선)$/,' $1').trim();
  return text
}
const YURIKAMOME_LOOP_SEGMENT=[[35.64249,139.75786],[35.64169,139.75788],[35.63918,139.75793],[35.63856,139.7579],[35.63833,139.75787],[35.63795,139.75786],[35.637362,139.757861],[35.637151,139.757839],[35.636947,139.757771],[35.636755,139.757661],[35.636582,139.757512],[35.636433,139.757328],[35.636311,139.757115],[35.636222,139.75688],[35.636167,139.756628],[35.636149,139.756369],[35.636167,139.75611],[35.636222,139.755859],[35.636311,139.755623],[35.636433,139.75541],[35.636582,139.755226],[35.636755,139.755077],[35.636947,139.754967],[35.637151,139.7549],[35.637362,139.754877],[35.637572,139.7549],[35.637777,139.754967],[35.637968,139.755077],[35.638141,139.755226],[35.638291,139.75541],[35.638412,139.755623],[35.638501,139.755859],[35.638556,139.75611],[35.638574,139.756369],[35.638556,139.756628],[35.638501,139.75688],[35.638412,139.757115],[35.638291,139.757328],[35.638141,139.757512],[35.637968,139.757661],[35.637777,139.757771],[35.637572,139.757839],[35.637362,139.757861],[35.63755,139.75815],[35.63794,139.75922],[35.63676,139.76275],[35.63588,139.76551],[35.63522,139.76757],[35.63493,139.76861],[35.63486,139.76913],[35.63491,139.77006],[35.6352,139.77124],[35.63561,139.77237],[35.63594,139.77334],[35.63628,139.77481],[35.63617,139.77562],[35.63601,139.77613],[35.63581,139.77661],[35.63554,139.77698],[35.6353,139.77721],[35.63187,139.77994],[35.63104,139.78003],[35.63079,139.77989],[35.63023,139.7793],[35.63,139.77888]];
function applyYurikamomeLoopGeometry(route){
  if(route?.id!=='line-99311'||!Array.isArray(route.directedSegments)||!route.directedSegments.length)return route;
  const target='station-004030::station-004091';
  const directedSegments=route.directedSegments.map(segment=>segment.fromStationId+'::'+segment.toStationId===target?{...segment,geometry:YURIKAMOME_LOOP_SEGMENT,source:'Yurikamome official Shibaura loop refinement',verified:true}:segment);
  const geometry=[],stationGeometryIndex=new Map;
  for(const segment of directedSegments){let points=(segment.geometry||[]).map(point=>[Number(point[0]),Number(point[1])]);if(!points.length)continue;stationGeometryIndex.set(segment.fromStationId,Math.max(0,geometry.length-1));if(geometry.length&&geometry.at(-1)[0]===points[0][0]&&geometry.at(-1)[1]===points[0][1])points=points.slice(1);geometry.push(...points);stationGeometryIndex.set(segment.toStationId,Math.max(0,geometry.length-1))}
  const stations=(route.stations||[]).map(station=>({...station,geometryIndex:stationGeometryIndex.get(station.id)??station.geometryIndex}));
  return{...route,directedSegments,geometry,stations}
}
function fixRouteKoreanNames(route){
  if(!route)return route;
  // Korean station labels are canonical Hangul, not Japanese transliteration targets.
  if(route.countryId==='uk')return ukPresentation(route);if(route.countryId==='th')return thailandPresentation(route);if(route.countryId==='kr'||route.countryId==='hk'||route.countryId==='tw'||route.countryId==='fr'||route.countryId==='mo')return route;
  // Canonical operator identities. Preserve route IDs and station ordering.
  const canonicalOperatorId={'san-yodenkitetsudo':'sanyodenkitetsudo','osakafutoshikaihatsu':'nankaidentetsu'}[route.operatorId]||route.operatorId;
  if(canonicalOperatorId!==route.operatorId)route={...route,operatorId:canonicalOperatorId};
  if(route.id==='line-99616')route={...route,operator:{...(route.operator||{}),ja:'南海電鉄',ko:'난카이 전기철도',en:'Nankai Electric Railway'},line:{...(route.line||{}),ja:'泉北線',ko:'센보쿠선',en:'Semboku Line'}};
    if(route.operatorId==='sanyodenkitetsudo')route={...route,operator:{...(route.operator||{}),ja:'山陽電気鉄道',ko:'산요 전기철도',en:'Sanyo Electric Railway'}};
if(route.operatorId==='uekedenkitetsudo')route={...route,operator:{...(route.operator||{}),ko:'조모 전기철도',ja:'上毛電気鉄道'}};

  const operatorJa=route.operator?.ja||route.operator?.names?.ja||'',lineJa=route.line?.ja||route.line?.names?.ja||'';
  const operatorKo=JAPANESE_KOREAN_ID_FIXES[route.operatorId]||cleanJapaneseKoreanName(route.operator?.ko||route.operator?.names?.ko||'',operatorJa),lineKo=JAPANESE_KOREAN_ID_FIXES[route.id]||cleanJapaneseKoreanName(route.line?.ko||route.line?.names?.ko||'',lineJa);
  const operator={...(route.operator||{}),ko:operatorKo,names:{...(route.operator?.names||{}),ko:operatorKo}};
  const line={...(route.line||{}),ko:lineKo,names:{...(route.line?.names||{}),ko:lineKo}};
  const stations=(route.stations||[]).map(station=>{const resolved=station.routeSpecificStationName===true&&station.ko?{name:station.ko,source:station.stationNameSource||'operator-official-route',status:station.stationNameSource==='nationwide-route-source'&&station.koVerified!==true?'REVIEW_REQUIRED':'VERIFIED'}:stationKoreanNameFromPolicy(station),ko=resolved.name;return{...station,ko,names:{...(station?.names||{}),ko},koNameSource:resolved.source,koNameStatus:resolved.status}});
  const directions=(route.directions||[]).map(direction=>({...direction,stops:(direction.stops||[]).map(station=>{const resolved=station.routeSpecificStationName===true&&station.ko?{name:station.ko,source:station.stationNameSource||'operator-official-route',status:station.stationNameSource==='nationwide-route-source'&&station.koVerified!==true?'REVIEW_REQUIRED':'VERIFIED'}:stationKoreanNameFromPolicy(station),ko=resolved.name;return{...station,ko,names:{...(station?.names||{}),ko},koNameSource:resolved.source,koNameStatus:resolved.status}})}));
  const override=globalThis.TRT_EDITOR_OVERRIDES||{},lineEdit=override.lines?.[route.id]||{},operatorEdit=override.operators?.[route.operatorId];
  const fixStation=st=>{const value=override.stations?.[route.id]?.[st.id]||override.stations?.[route.id]?.[st.stationMasterId];return value&&!(st.routeSpecificStationName&&st.canonicalStationNames?.ja!==st.ja&&value===st.canonicalStationNames?.ko&&value!==st.ko)?{...st,ko:value,names:{...(st.names||{}),ko:value}}:st};
  const finalOperator=operatorEdit?{...operator,ko:operatorEdit,names:{...operator.names,ko:operatorEdit}}:operator;
  const finalLine=lineEdit.ko?{...line,ko:lineEdit.ko,names:{...line.names,ko:lineEdit.ko}}:line;
  const finalColor=/^#[0-9a-f]{6}$/i.test(lineEdit.color||'')?lineEdit.color:route.lineColor;
  const displayRoute=withJapanOperators({...route,operator:finalOperator},override.operators);
  return applyYurikamomeLoopGeometry({...displayRoute,line:finalLine,lineColor:finalColor,lineColor2:lineEdit.color2??route.lineColor2??'',lineColorShape:lineEdit.colorShape??route.lineColorShape,stations:stations.map(fixStation),directions:directions.map(dir=>({...dir,stops:(dir.stops||[]).map(fixStation)}))})
}
const JAPAN_STREETCAR_LINE_IDS=new Set(['line-99706','line-99707','line-99305','line-99521','line-99809','line-99810','line-99811','line-99812','line-99628','line-99629']);
const JAPAN_CLOSED_LINE_IDS=new Set(['line-11113','line-99708']);
function currentJapanServiceRoute(route){
 if(!route||route.countryId==='uk'||route.countryId==='th'||route.countryId==='kr'||route.countryId==='hk'||route.countryId==='tw'||route.countryId==='fr'||route.countryId==='mo')return route;
 if(JAPAN_CLOSED_LINE_IDS.has(route.id))return{...route,visibility:'internal',playable:false,historical:true};
 const override=globalThis.TRT_JAPAN_CATEGORY_OVERRIDES?.[route.id];
 if(override)return{...route,category:override};
 if(JAPAN_STREETCAR_LINE_IDS.has(route.id))return{...route,category:'tram'};
 if(route.id==='line-11111'){
   const current=(route.stations||[]).filter(station=>['苫小牧','勇払','浜厚真','鵡川'].includes(station.ja));
   if(current.length===4)return{...route,stations:current,stationCount:4,
     stationSequence:current.map(station=>station.id),coverage:'operational-Tomakomai-to-Mukawa-only',
     ...(route.stations.length!==4?{geometry:[],geometryReady:false,directedSegments:[],missingSegments:[]}: {})};
 }
 return route;
}
// Remove legacy road-bus duplicates labeled "한강버스" from 기타 버스.
// Keep canonical river_bus routes and their playable journeys in 한강버스.
function isLegacyHangangOtherBus(route){
 if(route?.countryId!=='kr'||!['bus','village_bus','express_bus','brt'].includes(route.mode))return false;
 const category=route.normalizedCategory||route.routeType||route.category;
 if(category!=='other_bus')return false;
 return /한강\s*버스/u.test([route.nameKo,route.name?.ko,route.line?.ko,route.operator?.ko,route.operatorNameKo].filter(Boolean).join(' '));
}
function allRoutes(){return[...builtin,...storage.routes().filter(route=>(route.countryId||'jp')===countryId).map(r=>railDataRepository.resolveRoute(normalizeLine(r,{category:'custom'})))].map(fixRouteKoreanNames).map(currentJapanServiceRoute).filter(isRouteVisible).filter(r=>!isLegacyHangangOtherBus(r)).filter(r=>r.lazy||(Array.isArray(r.stations)&&(r.stations.length>=2||(r.countryId==='tw'&&r.taiwanRoundTrip&&r.stations.length===1&&r.loopClosingGeometry?.length>2))))}
const operatorLogo=operatorLogoMarkup;
// Company marks belong on every route card, including Tokyo Metro.
const lineSurfaceOperatorLogo=(route,className)=>operatorLogoMarkup(route,className);
function operatorKey(route){return route?.operatorId||route?.operator?.en}
function europeanRegionMatches(route){return route.countryId==='uk'?ukRegionMatches(route,regionFilter):route.countryId==='fr'?franceRegionMatches(route,regionFilter):true;}
function operatorScopeRoutes(){return routes.filter(route=>(countryId==='jp'||transportGroup==='all'||routeTransportGroup(route)===transportGroup)&&(countryId!=='kr'||transportGroup!=='bus'||regionFilter==='all'||route.regionId===regionFilter)&&europeanRegionMatches(route)&&routeCategoryMatches(route))}
function renderOperatorFilters(){const context=operatorScopeRoutes(),unique=[...new Map(context.flatMap(japanOperatorOptions).map(route=>[operatorKey(route),route])).values()].sort((a,b)=>(a.operator.ko||'').localeCompare(b.operator.ko||'','ko')),target=$('#operator-filters');if(operatorFilter!=='all'&&!unique.some(route=>operatorKey(route)===operatorFilter))operatorFilter='all';target.innerHTML=unique.length?`<button class="${operatorFilter==='all'?'active':''}" data-operator="all">전체 운영사</button>`+unique.map(route=>`<button class="${operatorFilter===operatorKey(route)?'active':''}" data-operator="${escapeHtml(operatorKey(route))}">${operatorLogo(route,'filter-logo')}<span>${route.countryId==='tw'?escapeHtml(getTaiwanDisplayNames(route.operator).ko):escapeHtml(route.operator.ko||'MISSING_KOREAN_NAME')}</span></button>`).join(''):'<p class="operator-filter-empty" role="status">해당 카테고리의 운영사가 없습니다.</p>'}
// Each branch is an independent track in free drive and custom routing.
function jpNetworkPaths(route){
  const paths=globalThis.TRT_JP_TRACKS;
  if(!paths||route.countryId!=='jp'||route.category==='custom')return [route];
  if(route.id==='line-11327'){
    const make=(key,suffix,ko,ja,skip=0)=>{
      const path=paths[key],start=path.stations[skip].geometryIndex;
      const stations=path.stations.slice(skip).map((s,i)=>({...route.stations.find(t=>t.id===s.id),...s,order:i+1,geometryIndex:s.geometryIndex-start}));
      return {...route,...path,id:route.id+suffix,geometry:path.geometry.slice(start),stations,
        line:{...path.line,ko,ja},directedSegments:undefined,missingSegments:[],lazy:false,
        services:[{id:'local',nameKo:'각역정차',nameJa:'普通',nameEn:'Local',stops:stations.map(s=>s.id)}]};
    };
    return [make('narita-main','','나리타선','成田線'),
      make('narita-airport','-airport','나리타선 공항지선','成田線 空港支線',2),
      make('narita-abiko','-abiko','나리타선 아비코지선','成田線 我孫子支線')];
  }
  return [route];
}
function freeDriveNetworkRoutes(){if(countryId==='fr')return [...franceFreeDriveRoutes(routes),...routes.filter(route=>route.category==='custom')];if(countryId==='uk')return ukFreeDriveRoutes(routes);
  if(countryId==='tw')return[...routes,...taiwanFreeDriveTracks()];
  return routes.filter(route=>!route.famousExpress&&!koreanRouteUnavailableReason(route)).map(route=>{
    if(!route?.lazy)return route;
    const key=String(route.lazySource||'').replace(/^\.\//,''),embedded=globalThis.TRT_EMBEDDED_NATIONWIDE?.routes?.[key];
    if(!embedded)return route;
    try{return railDataRepository.resolveRoute(normalizeLine(embedded.route||embedded,{category:route.category}))}catch{return route}
  }).filter(route=>Array.isArray(route.stations)&&route.stations.length>=2).flatMap(jpNetworkPaths)
}
// The Japanese catalog is lazy-loaded; the named express trains need seven
// verified physical-line chunks before they can be composed into playable routes.
function ensureFamousExpressRoutes(){
  if(countryId!=='jp'||dataLoading)return Promise.resolve();
  if(famousExpressLoadPromise)return famousExpressLoadPromise;
  const catalog=builtin;
  const sourceIds=famousLimitedExpressSourceIds();
  const pending=sourceIds.map(id=>catalog.find(route=>route.id===id)).filter(route=>route?.lazy);
  if(!pending.length&&catalog.some(route=>route.famousExpress))return Promise.resolve();
  famousExpressLoading=true;
  renderRoutes();
  famousExpressLoadPromise=(async()=>{
    const results=await Promise.allSettled(pending.map(route=>hydrateRailLine(route)));
    if(countryId!=='jp'||builtin!==catalog)return;
    results.forEach((result,index)=>{
      const original=pending[index],at=catalog.findIndex(route=>route.id===original.id);
      if(result.status==='fulfilled'&&at>=0){
        catalog[at]=railDataRepository.resolveRoute(result.value);
      }else if(result.status==='rejected'){
        console.warn('Limited express source line unavailable:',original.id,result.reason);
      }
    });
    const generated=buildFamousLimitedExpressRoutes(catalog);
    for(const route of generated){
      if(!catalog.some(existing=>existing.id===route.id))catalog.push(railDataRepository.resolveRoute(route));
    }
    if(!generated.length)toast('특급열차 선로 데이터를 불러오지 못했습니다. 다시 시도해 주세요.');
    refreshRoutes();
  })().catch(error=>{console.error('Limited express catalog load failed:',error);toast('특급열차 목록을 불러오지 못했습니다.');})
    .finally(()=>{
      famousExpressLoading=false;
      famousExpressLoadPromise=null;
      if(countryId==='jp'&&builtin===catalog){renderOperatorFilters();renderRoutes();}
    });
  return famousExpressLoadPromise;
}
function refreshRoutes(){
  routes=allRoutes();
  const network=freeDriveNetworkRoutes();
  try{editor?.setRailNetwork?.(network,{countryId})}catch(error){console.error('Custom route network initialization failed:',error)}
  try{freeDrive?.setNetwork?.(network)}catch(error){console.error('Free drive network initialization failed:',error)}
  renderTransportFilters();renderOperatorFilters();renderRoutes();refreshFeatureCounts();
  globalThis.TRTTransit?.updateDirectory({countryId,routes,favorites:storage.favoriteCountries(),recent:storage.recent().map(record=>record.countryId),toggleFavorite:id=>storage.toggleCountryFavorite(id)});
  try{renderHomeNetwork()}catch(error){console.error('Home network rendering failed:',error)}
}
function refreshFeatureCounts(){document.querySelectorAll('#feature-viewport [data-feature-route]').forEach(button=>{const route=routes.find(item=>item.id===button.dataset.featureRoute),target=button.closest('article')?.querySelector('[data-feature-stations]');if(route&&target)target.textContent=`${route.stationCount||route.stations.length}개 ${stopWord(route)}`})}
function searchable(r){if(r.countryId==='th')return normalize([thailandNameText(r.operator,'operators'),thailandNameText(r.line,'lines'),...(r.searchStations||[]),...(r.stations||[]).map(s=>thailandNameText(s))].join(' '));if(r.countryId==='tw')return normalize([taiwanNameText(r.operator,{english:true}),taiwanNameText(r.line,{english:true}),...(r.line.aliases||[]),...(r.searchStations||[]),...(r.stations||[]).flatMap(s=>[taiwanNameText(s,{english:true}),...(s.koAliases||[])])].join(' '));return normalize([r.operator.ja,r.operator.en,r.operator.ko,r.line.ja,r.line.en,r.line.ko,...(r.airportNamesKo||[]),...(r.line.aliases||[]),...(r.searchStations||[]),...(r.stations||[]).flatMap(s=>[s.ja,s.kana,s.romaji,s.ko,...(s.koAliases||[])])].join(' '))}
function searchVariants(value){const base=normalize(value),variants=new Set([base]);for(const [from,to]of [['구마가와','쿠마가와'],['쿠마가와 철도','쿠마가와테츠도우']])if(base.includes(from))variants.add(base.replaceAll(from,to));return[...variants]}
function routeGroup(route){if(route.category==='custom')return'custom';if(route.countryId==='uk')return ukCategory(route);if(countryId==='jp'&&(route.id==='line-11328'||route.dataKind==='trainService'||route.famousExpress))return'limited-express';if(route.category==='shinkansen')return'shinkansen';if(countryId==='jp'&&(route.mode==='monorail'||/モノレール/.test(route.line?.ja||'')))return'monorail';return route.category}
function routeTransportGroup(route){if(route.category==='custom')return'custom';if(['bus','village_bus','express_bus','brt'].includes(route.mode))return'bus';if(['river_bus','ferry'].includes(route.mode))return'water';if(['rail','subway','commuter_rail','high_speed_rail','light_rail','monorail','tram','airport_rail'].includes(route.mode))return'rail';return'other'}
// A route serving an airport is not necessarily an airport bus.
// The Korean airport catalogue explicitly differentiates airport_bus /
// airport_limousine from ordinary airport_connection services.
function isDedicatedKoreanAirportBus(route){
  if(route?.countryId!=='kr'||routeTransportGroup(route)!=='bus')return false;
  if(route.airportServiceKind==='airport_connection')return false;
  if(['airport_bus','airport_limousine'].includes(route.airportServiceKind))return true;
  // Support legacy entries with a dedicated category but no service-kind field.
  return [route.normalizedCategory,route.routeType,route.category,route.categoryKo,route.regionalCategory]
    .some(value=>/^(?:airport[_ -]?(?:bus|limousine)|공항\s*(?:버스|리무진))$/iu.test(String(value||'').trim()));
}
function routeCategoryMatches(route){if(category==='all')return true;if(route.countryId==='uk')return ukCategory(route)===category;if(route.countryId==='fr'&&category==='international')return route.international===true||route.category==='international';if(countryId==='kr'&&transportGroup==='bus'){
  if(routeTransportGroup(route)!=='bus')return false;
  if(category.startsWith('user-'))return customBusGroups().get(category.slice(5))?.ids.has(route.id)===true;
  if(category.startsWith('local-'))return regionalBusLabels(route).some(label=>regionalBusKey(label)===category);
  const type=krBusType(route);
  return category===type||(type==='city_bus'&&category==='city_bus-'+krBusDetail(route));
}return routeGroup(route)===category||route.mode===category}
const NETWORK_GROUPS={keio:{routeIds:[],label:'케이오 본선 계통',kind:'branches'}};
// Public service-patterns and physical tracks are separate concepts.
// Group city-tram operators only in the selector; preserve every selectable route and its geometry.
const JP_TRAM_NETWORKS={
 okayamadenkikido:{label:'오카야마 전기궤도',kind:'physical',source:'https://okayama-kido.co.jp/tram/route-map/'},
 hiroshimadentetsu:{label:'히로시마 전철',kind:'services',source:'https://www.hiroden.co.jp/train/route-guide/route-all.html'},
 hakodateshikotsukyoku:{label:'하코다테 시영 전차',kind:'services'},
 nagasakidenkikido:{label:'나가사키 전기궤도',kind:'services'},
 kagoshimashikotsukyoku:{label:'가고시마 시영 전차',kind:'services'},
 kumamotoshikotsukyoku:{label:'구마모토 시영 전차',kind:'services'}
};
function refreshTramNetworkGroups(eligible){
 // Group by an actual operator ID, never by a similar-looking Korean display name.
 // Grouping affects only the selector: underlying routes, station order and geometry stay unchanged.
 for(const key of Object.keys(NETWORK_GROUPS))if(key.startsWith('operator-')||key.startsWith('tram-'))delete NETWORK_GROUPS[key];
 for(const [id,info] of Object.entries(JP_TRAM_NETWORKS)){
  const members=eligible.filter(r=>r.operatorId===id);
  if(members.length>1)NETWORK_GROUPS['tram-'+id]={...info,routeIds:members.map(r=>r.id)};
 }
 const byOperator=new Map();
 for(const route of eligible){
  const id=route.operatorId;
  if(!id||JP_TRAM_NETWORKS[id]||/^jr(?:-|$)/i.test(id)||id==='keio'||route.category==='shinkansen'||route.dataKind==='trainService')continue;
  if(!byOperator.has(id))byOperator.set(id,[]);
  byOperator.get(id).push(route);
 }
 for(const [id,members] of byOperator){
  // Large metropolitan networks must retain their distinct line cards.
  // Smaller operators with multiple lines receive a single operator selector.
  if(members.length<2||members.length>12)continue;
  const operator=members[0].operator?.ko||id;
  const modes=new Set(members.map(r=>r.category));
  const kind=modes.size===1&&modes.has('tram')?'physical':'branches';
  NETWORK_GROUPS['operator-'+id]={label:operator,kind,routeIds:members.map(r=>r.id)};
 }
}

// Japanese selector only: group identical operators and line RGBs without touching route data.
function japaneseRouteRgb(route){
 const match=/^#([0-9a-f]{6})$/i.exec(String(route?.lineColor||route?.lineTheme?.color||'').trim());
 return match?[0,2,4].map(i=>parseInt(match[1].slice(i,i+2),16)):null;
}
function japaneseMainline(route){
 return /본선|本線/u.test([route?.line?.ko,route?.line?.ja].filter(Boolean).join(' '));
}
// Natural number ordering is a presentation rule, not a catalog rewrite.
// Retain non-numbered cards and their intentional geographic/operator positions;
// only numbered cards exchange their slots, before pagination and family rendering.
const routeNumberCollator=new Intl.Collator('ko',{numeric:true,sensitivity:'base'});
function numericRouteLabel(route){
 const line=route?.line||{},names=line.names||{};
 const values=[route?.routeNumber,route?.passengerLineName,line.ko,names.ko,line.en,names.en,line.ja,names.ja,line.fr,names.fr,line.th,names.th,line['zh-Hant'],names['zh-Hant'],line.zh,names.zh];
 for(const value of values){
  if(typeof value!=='string'&&typeof value!=='number')continue;
  const label=String(value).normalize('NFKC').trim();
  if(/\p{Nd}/u.test(label))return label;
 }
 return '';
}
function sortNumberedRouteSlots(items,groupKey=()=> ''){
 const groups=new Map(),result=items.slice();
 items.forEach((route,position)=>{
  const label=numericRouteLabel(route);if(!label)return;
  const key=groupKey(route);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({route,position,label});
 });
 for(const members of groups.values()){
  const ordered=members.slice().sort((a,b)=>routeNumberCollator.compare(a.label,b.label)||a.position-b.position);
  members.forEach((member,i)=>{result[member.position]=ordered[i].route});
 }
 return result;
}
function numberedRouteGroup(route){
 return [route?.countryId||'',routeTransportGroup(route),route?.operatorId||route?.operator?.ko||route?.operator?.en||''].join('\u0000');
}
function sortJapaneseRouteCards(items){
 const operators=new Map();
 for(const route of items){
  const operator=String(route?.operatorId||route?.operator?.ko||route?.operator?.ja||'');
  if(!operators.has(operator))operators.set(operator,[]);
  operators.get(operator).push(route);
 }
 const result=[];
 for(const members of operators.values()){
  const colors=new Map();
  for(const route of members){
   const rgb=japaneseRouteRgb(route);
   // No approximate RGB ordering. Unknown colors retain their individual input positions.
   const key=rgb?rgb.map(v=>v.toString(16).padStart(2,'0')).join(''):'unknown:'+route.id;
   if(!colors.has(key))colors.set(key,{lines:[],hasMainline:false});
   const group=colors.get(key);
   group.lines.push(route);
   if(japaneseMainline(route))group.hasMainline=true;
  }
  // Mainline color groups first; all remaining groups keep their first-seen order.
  // Within any exact-color group, a 本線 / 본선 route precedes its branch lines.
  const groups=[...colors.values()];
  for(const group of [...groups.filter(g=>g.hasMainline),...groups.filter(g=>!g.hasMainline)]){
   result.push(...group.lines.filter(japaneseMainline),...group.lines.filter(route=>!japaneseMainline(route)));
  }
 }
 return sortNumberedRouteSlots(result,numberedRouteGroup);
}
const KR_BUS_CATEGORY_ORDER=['간선버스','지선버스','순환버스','광역버스','직행좌석버스','좌석버스','급행버스','일반버스','일반형시내버스','시내버스','농어촌버스','마을버스','공항버스','심야버스','BRT'];
function isKrBusRoute(r){return Boolean(r&&r.countryId==='kr'&&(['bus','village_bus','express_bus','brt'].includes(r.mode)||['bus','city_bus','village_bus','express_bus','brt','airport_bus'].includes(r.category)));}
function krBusCategoryRank(r){const raw=String(r?.regionalCategory||r?.categoryKo||'').trim();const i=KR_BUS_CATEGORY_ORDER.indexOf(raw);return i>=0?i:KR_BUS_CATEGORY_ORDER.length;}
function parseBusRouteNumber(r){
  const label=String(r?.line?.ko||'').trim();
  const stripped=label.replace(/^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|춘천|속초|원주|강릉|동해|태백|삼척|수원|성남|고양|용인|청주|천안|전주|포항|창원|진주|김해|양산|거제|통영|사천|밀양|여수|순천|목포|광양|나주|군산|익산|정읍|남원|김제|아산|서산|논산|계룡|당진|공주|보령|충주|제천|경주|김천|안동|구미|영주|영천|상주|문경|경산|서귀포)\s+/,'').replace(/번$/,'').trim();
  const rawNum=String(r?.routeNumber||stripped).replace(/\([^)]*\)/g,'').trim();
  const hasParen=/\([^)]*\)/.test(label)||/\([^)]*\)/.test(String(r?.routeNumber||''));
  const m=rawNum.match(/^([^\d]*)(\d+)(?:-(\d+))?(?:[- ]?([A-Za-z가-힣]+))?/);
  if(!m)return{hasNum:1,prefix:rawNum,major:Infinity,minor:-1,branch:'',hasParen:hasParen?1:0,label};
  return{hasNum:0,prefix:m[1].trim(),major:Number(m[2]),minor:m[3]!==undefined?Number(m[3]):-1,branch:(m[4]||'').trim(),hasParen:hasParen?1:0,label};
}
function compareKrBusRoutes(a,b){
  const regionA=String(a?.regionKo||a?.regionId||''),regionB=String(b?.regionKo||b?.regionId||'');
  const regionDiff=regionA.localeCompare(regionB,'ko');if(regionDiff)return regionDiff;
  const catDiff=krBusCategoryRank(a)-krBusCategoryRank(b);if(catDiff)return catDiff;
  const catNameDiff=String(a?.regionalCategory||a?.categoryKo||'').localeCompare(String(b?.regionalCategory||b?.categoryKo||''),'ko');if(catNameDiff)return catNameDiff;
  const pa=parseBusRouteNumber(a),pb=parseBusRouteNumber(b);
  if(pa.hasNum!==pb.hasNum)return pa.hasNum-pb.hasNum;
  if((pa.prefix==='')!==(pb.prefix===''))return pa.prefix===''?-1:1;
  const prefixDiff=pa.prefix.localeCompare(pb.prefix,'ko',{numeric:true});if(prefixDiff)return prefixDiff;
  if(pa.major!==pb.major)return pa.major-pb.major;
  if(pa.minor!==pb.minor)return pa.minor-pb.minor;
  if((pa.branch==='')!==(pb.branch===''))return pa.branch===''?-1:1;
  const branchDiff=pa.branch.localeCompare(pb.branch,'ko',{numeric:true});if(branchDiff)return branchDiff;
  if(pa.hasParen!==pb.hasParen)return pa.hasParen-pb.hasParen;
  const labelDiff=pa.label.localeCompare(pb.label,'ko',{numeric:true});if(labelDiff)return labelDiff;
  return String(a?.id||'').localeCompare(String(b?.id||''));
}
function sortKoreanBusRoutes(items){
  const nonBus=[],bus=[];
  for(const r of items){(isKrBusRoute(r)?bus:nonBus).push(r);}
  if(bus.length<2)return sortNumberedRouteSlots(items,r=>isKrBusRoute(r)?'kr-bus':numberedRouteGroup(r));
  bus.sort(compareKrBusRoutes);
  return sortNumberedRouteSlots(nonBus,numberedRouteGroup).concat(bus);
}
function filteredRoutes(){const queries=searchVariants($('#route-search').value);const filtered=routes.filter(r=>(countryId==='jp'||transportGroup==='all'||routeTransportGroup(r)===transportGroup)&&(countryId!=='kr'||regionFilter==='all'||r.regionId===regionFilter)&&europeanRegionMatches(r)&&routeCategoryMatches(r)&&(operatorFilter==='all'||operatorKey(r)===operatorFilter||(r.countryId==='jp'&&r.operatorIds?.includes(operatorFilter)))&&(!queries[0]||queries.some(query=>searchable(r).includes(query))));return countryId==='jp'?sortJapaneseRouteCards(filtered):countryId==='kr'?sortKoreanBusRoutes(filtered):sortNumberedRouteSlots(filtered,numberedRouteGroup);}
function stopWord(route){return['bus','village_bus','express_bus','brt'].includes(route.mode)?'정류장':['river_bus','ferry'].includes(route.mode)?'선착장':'역'}
function krLineFamily(r){if(/^kr-service-\d+$/.test(r?.id||''))return r.passengerLineId||r.id;return r.countryId==='kr'?(r.passengerLineId||r.id):null}
function krRouteLabel(r){return r?.integratedLine1===true?'수도권 전철 1호선':koreanRouteDisplayText(String(r.passengerLineName||r.line?.ko||r.id).trim(),r)}
// Unreleased research and structurally incomplete Korean routes are not playable.
function koreanRouteUnavailableReason(route){
  if(route?.countryId==='hk')return hongKongRouteBlockReason(route);
  if(route?.countryId!=='kr')return '';
  const blocked=koreanRouteBlockReason(route);
  if(blocked)return blocked;

  if(route.playable===false||route.visibility==='internal')return '공개 운행 검증 대기';
  if(route.geometryReady!==true||route.geometryStatus==='missing')return '실제 선로 선형 검증 대기';
  if(!route.lazy){
    if(!Array.isArray(route.stations)||route.stations.length<2)return '정차역 데이터 부족';
    if(!Array.isArray(route.geometry)||route.geometry.length<2)return '실제 선로 좌표 부족';
    if((route.missingSegments||[]).length)return '연결되지 않은 선로 구간 존재';
    if((route.directedSegments||[]).some(part=>!Array.isArray(part.geometry)||part.geometry.length<2))return '역간 실제 선로 좌표 부족';
  }
  return '';
}
function secondRouteCss(r){const c=r?.lineColor2??r?.lineTheme?.color2;return /^#[0-9a-f]{6}$/i.test(c||'')?';--route-color2:'+c.toUpperCase():''}
function krRouteCards(filtered){const groups=new Map();for(const r of filtered){const key=krLineFamily(r)||r.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}return [...groups.values()].map(members=>{const r=members[0];if(members.length<2||members.every(m=>koreanRouteUnavailableReason(m)))return routeCard(r);const services=koreanFamilyServiceChoices(krLineFamily(r)),count=services.length?services.length/2:members.length,label=services.length?'운행계통':'운행구간';return '<button type="button" class="line-card" style="--route-color:'+escapeHtml(r.lineColor||'#888')+secondRouteCss(r)+'" data-kr-family="'+escapeHtml(krLineFamily(r))+'"><div class="line-card-identity">${r.countryId==="tw"?operatorLogoMarkup(r,"line-card-operator-logo"):""}<span class="operator">'+escapeHtml(r.operator?.ko||'')+'</span><h3 class="line-card-line-name">'+escapeHtml(krRouteLabel(r))+'</h3></div><p>'+'노선을 선택한 뒤 플레이 버튼에서 행선지를 설정하세요'+'</p><footer><span>'+count+'개 '+label+'</span><span>노선 선택 →</span></footer></button>'}).join('')}
function hongKongCard(route,attribute,count,detail){
 const nativeName=nativeLineName(route);
 const nativeCaption=nativeName?`<p class="route-card-native-name" lang="zh-Hant">${escapeHtml(nativeName)}</p>`:'';
 return `<button type="button" class="line-card hk-line-card ${selected?.canonicalLineId===route.canonicalLineId?'selected':''}" style="--route-color:${escapeHtml(route.lineColor||'#777')}${secondRouteCss(route)}" ${attribute}><div class="line-card-identity">${operatorLogoMarkup(route,'line-card-operator-logo')}<span class="operator">${escapeHtml(route.operator?.ko||'')}</span><h3 class="line-card-line-name" lang="ko">${escapeHtml(route.line?.ko||nativeName)}</h3></div>${nativeCaption}<footer><span>${count}</span><span>${detail} →</span></footer></button>`;
}
function hongKongRouteCards(filtered){
 const seen=new Set(),cards=[];
 for(const route of filtered){
  const key=route.canonicalLineId;
  if(!key){cards.push(routeCard(route));continue}
  if(seen.has(key))continue;
  seen.add(key);
  const members=filtered.filter(item=>item.canonicalLineId===key);
  if(key==='hk-tramway'){
   cards.push(hongKongCard(route,'data-hk-tram-family',new Set(members.map(item=>item.tramServiceGroup)).size+'개 운행 구간 · '+members.length+'방향','운행계통 선택'));
  }else{
   cards.push(hongKongCard(route,'data-hk-line-family="'+escapeHtml(key)+'"',members.length+'개 운행 방향','운행계통 선택'));
  }
 }
 return cards.join('');
}
function nativeLineName(route){
 // Field names differ by country and by legacy/normalized catalog.
 // Empty flat fields must NOT shadow populated names/displayNames fields.
 const line=route?.line||{},names=line.names||{},display=line.displayNames||{};
 const localeKeys=({jp:['ja','en'],fr:['fr','en','ja'],uk:['en','ja'],th:['th','en'],tw:['zh-Hant','zh','en'],hk:['zh-Hant','zh','ja','en'],mo:['zh-Hant','zh','ja','en'],kr:[]})[route?.countryId]||['native','original','en','ja','fr','zh'];
 const korean=String(line.ko||names.ko||'').normalize('NFC').trim();
 const candidates=[];
 for(const key of localeKeys)for(const source of [line,names,display,route?.displayNames||{}]){
  const value=source?.[key];if(typeof value==='string')candidates.push(value);
 }
 for(const value of [line.native,line.original,line.nativeName,line.originalName,route?.nativeName,route?.originalName]){
  if(typeof value==='string')candidates.push(value);
 }
 for(const value of candidates){
  const name=value.normalize('NFC').trim();
  if(name&&name!==korean&&!['New Route','新路線','MISSING_KOREAN_NAME'].includes(name))return name;
 }
 return '';
}
function nativeLineLanguage(route){return({jp:'ja',fr:'fr',uk:'en',th:'th',tw:'zh-Hant',hk:'zh-Hant',mo:'zh-Hant'})[route?.countryId]||'en'}
function routeCard(r){
 if(r.countryId==='th'){
  const operator=thailandNames({...r.operator,id:r.operatorId},'operators');
  const line=thailandNames({...r.line,id:r.id},'lines');
  const count=r.stationCount||(r.stations||[]).length;
  const directions=r.serviceCount||(r.patterns||[]).length;
  const active=selected?.id===r.id;
  const native=line.th||line.en||nativeLineName(r),nativeLang=line.th?'th':'en';
  const nativeCaption=native?'<p class="route-card-native-name" lang="'+nativeLang+'">'+escapeHtml(native)+'</p>':'';
  return '<button type="button" class="line-card th-line-card'+(active?' selected':'')+'" style="--route-color:'+escapeHtml(r.lineColor||'#777')+secondRouteCss(r)+'" data-route="'+escapeHtml(r.id)+'" aria-pressed="'+String(active)+'"><div class="line-card-identity"><span class="operator" lang="ko">'+escapeHtml(operator.ko)+'</span><h3 class="line-card-line-name" lang="ko">'+escapeHtml(line.ko||native)+'</h3></div>'+nativeCaption+'<footer><span>'+count+'개 역 · '+directions+'개 운행 방향</span><span>선택 →</span></footer></button>';
 }
 if(r.countryId==='tw')return `<button type="button" class="line-card tw-line-card ${r.category==='shinkansen'?'shinkansen-card':''} ${selected?.id===r.id?'selected':''}" style="--route-color:${escapeHtml(r.lineColor||'#777')}${secondRouteCss(r)}" data-route="${escapeHtml(r.id)}"><div class="line-card-identity">${operatorLogoMarkup(r,'line-card-operator-logo')}<span class="operator">${escapeHtml(getTaiwanDisplayNames(r.operator).ko||'')}</span><h3 class="line-card-line-name" lang="ko">${escapeHtml(getTaiwanDisplayNames(r.line).ko)}</h3></div><p class="tw-route-native-subtitle" lang="zh-Hant">${escapeHtml(getTaiwanDisplayNames(r.line).zh||getTaiwanDisplayNames(r.line).en)}</p><footer><span>${r.stationCount||r.stations.length}개 역</span><span>선택 →</span></footer></button>`;const reason=koreanRouteUnavailableReason(r),ready=r.geometryReady===true,word=stopWord(r),action=reason?'검증 대기':r.lazy?'상세 불러오기':ready?'선택':'순서 플레이';
const nativeName=r.countryId==='kr'?'':nativeLineName(r);
const cardTitle=r.countryId==='kr'?krRouteLabel(r):(r.line?.ko||nativeName);
const nativeCaption=nativeName?`<p class="route-card-native-name" lang="${nativeLineLanguage(r)}">${escapeHtml(nativeName)}</p>`:'';
const regionLabel=r.countryId==='uk'?ukRegionLabel(r):r.countryId==='fr'?franceRegionLabel(r):'';
const regionCaption=regionLabel?'<p class="route-card-region" title="'+escapeHtml(regionLabel)+'">지역 · '+escapeHtml(regionLabel)+'</p>':'';
const secondLine=r.countryId==='kr'?`<p class="route-card-secondary">${escapeHtml(reason||(routeTransportGroup(r)==='bus'?krBusLabel(r):krRouteLabel(r)))}</p>`:(reason?`<p class="route-card-secondary">${escapeHtml(reason)}</p>`:'');
return`<button ${reason?'disabled aria-disabled="true" title="'+escapeHtml(reason)+'"':''} class="line-card ${reason?'unplayable':''} ${selected?.id===r.id?'selected':''} ${r.category==='shinkansen'?'shinkansen-card':''}" style="--route-color:${r.lineColor}${secondRouteCss(r)}" data-route="${r.id}"><div class="line-card-identity"><span class="operator">${escapeHtml(r.operator.ko)}</span><h3 class="line-card-line-name" lang="ko">${escapeHtml(cardTitle)}</h3></div>${nativeCaption}${regionCaption}${secondLine}<footer><span>${r.id==='kr-rail-national-gtx-a'?('북부 '+(r.stationCount||r.stations.length)+'역 · 남부 4역'):((r.stationCount||r.stations.length)+'개 '+word)}</span><span>${action} ${reason?'':'→'}</span></footer></button>`}
function renderRoutes(){const filtered=filteredRoutes(),query=$('#route-search').value;const allVisible=filtered,visible=countryId==='hk'?allVisible:allVisible.slice(0,routeRenderLimit);$('#route-count').textContent=`${filtered.length}개 노선 · ${visible.length}개 표시`;const random=category==='all'&&transportGroup==='all'&&operatorFilter==='all'&&!query&&(countryId!=='kr'||filtered.some(r=>!koreanRouteUnavailableReason(r)))?`<button class="line-card random" style="--route-color:#45c985" data-random-route><span class="operator">${countryId==='fr'?'프랑스 철도':countryId==='uk'?'영국 철도':countryId==='th'?'태국 철도':countryId==='tw'?'대만 철도':countryId==='kr'?'대한민국 대중교통':countryId==='hk'?'홍콩 철도':'JAPAN RAIL NETWORK'}</span><h3>${['kr','fr'].includes(countryId)?'무작위 노선':'RANDOM'}</h3><p>${countryId==='fr'?'프랑스':countryId==='uk'?'영국':countryId==='th'?'태국':countryId==='tw'?'대만':countryId==='kr'?'대한민국':countryId==='hk'?'홍콩':'일본 전국'} 랜덤 노선</p><footer><span>${['kr','fr'].includes(countryId)?'플레이 가능한 노선':'PLAYABLE ROUTES'}</span><span>${['kr','fr'].includes(countryId)?'선택 →':'SELECT →'}</span></footer></button>`:'';const more=allVisible.length>visible.length?`<button class="line-card route-more" data-route-more><span class="operator">노선 더 보기</span><h3>＋ ${Math.min(96,allVisible.length-visible.length)}개 더 보기</h3><p>${allVisible.length-visible.length}개 노선 남음</p></button>`:'';$('#route-grid').innerHTML=random+(visible.length?(countryId==='kr'?krRouteCards(visible):countryId==='hk'?hongKongRouteCards(visible):visible.map(routeCard).join(''))+more:(countryId==='jp'&&category==='limited-express'&&famousExpressLoading?'<p class="muted" role="status">특급열차의 실제 선로와 정차역을 불러오는 중...</p>':'<p class="muted">검색 결과가 없습니다.</p>'));if(countryId==='hk')$('#route-count').textContent=`${filtered.length}개 운행방향 · ${document.querySelectorAll('#route-grid [data-hk-line-family],#route-grid [data-hk-tram-family]').length}개 노선 카드`}
function renderSelected(){const panel=$('#selected-line-preview');
 globalThis.TRTTransit?.selectedRoute(selected);
 if(selected?.countryId==='fr'&&!selectedGroup){
  const route=selected;
  panel.closest('.selected-line-panel')?.style.setProperty('--route-color',route.lineColor);
  panel.innerHTML=`<div class="selected-line-card" style="--route-color:${escapeHtml(route.lineColor)}${secondRouteCss(route)}"><div class="selected-line-operator">${escapeHtml(route.operator.ko)}</div><h3 id="selected-line-heading" lang="ko">${escapeHtml(route.line.ko||nativeLineName(route))}</h3>${nativeLineName(route)?`<p class="selected-line-native-name" lang="fr">${escapeHtml(nativeLineName(route))}</p>`:''}<div class="selected-line-meta"><span>${route.stationCount||route.stationCatalog?.length||route.stations.length}개 역</span><span>${route.serviceCount||0}개 운행 방향</span></div><div class="selected-line-actions"><button class="selected-play" type="button" data-selected-play="${escapeHtml(route.id)}">운행계통·방향 선택 →</button><button class="selected-free-drive" type="button" data-selected-free-drive>자유주행 ↗</button></div></div>`;
  return;
 }
 if(selected?.countryId==='th'&&!selectedGroup){
  thailandPresentation(selected);
  const operator=thailandNames({...selected.operator,id:selected.operatorId},'operators');
  const line=thailandNames({...selected.line,id:selected.id},'lines');
  const count=selected.stationCount||(selected.stations||[]).length;
  const directions=selected.patterns?.length||selected.serviceCount||0;
  panel.closest('.selected-line-panel')?.style.setProperty('--route-color',selected.lineColor||'#777');
  panel.innerHTML='<div class="selected-line-card" style="--route-color:'+escapeHtml(selected.lineColor||'#777')+secondRouteCss(selected)+'"><div class="selected-line-operator"><span lang="ko">'+escapeHtml(operator.ko)+'</span></div><h3 id="selected-line-heading" lang="ko">'+escapeHtml(line.ko||line.th||line.en||'')+'</h3>'+(line.th||line.en?'<p class="selected-line-native-name" lang="'+(line.th?'th':'en')+'">'+escapeHtml(line.th||line.en)+'</p>':'')+'<div class="selected-line-meta"><span>'+count+' STATIONS</span><span>'+directions+'개 운행 방향</span></div><div class="selected-line-actions"><button class="selected-play" type="button" data-selected-play="'+escapeHtml(selected.id)+'">운행계통·방향 선택 →</button><button class="selected-free-drive" type="button" data-selected-free-drive>자유주행 ↗</button><button class="selected-ranking" type="button" data-selected-ranking="true">이 노선 랭킹 →</button></div></div>';
  return;
 }
 if(selected?.countryId==='tw'&&!selectedGroup){const names=getTaiwanDisplayNames(selected.line),operator=getTaiwanDisplayNames(selected.operator),direction=taiwanDirectionNames({originNames:selected.stations[0],destinationNames:selected.stations.at(-1)});panel.innerHTML=`<div class="selected-line-card" style="--route-color:${escapeHtml(selected.lineColor||'#777')}${secondRouteCss(selected)}"><div class="selected-line-operator">${operatorLogoMarkup(selected,'selected-operator-logo')}<span>${escapeHtml(operator.ko)}</span></div><h3 id="selected-line-heading" lang="zh-Hant">${escapeHtml(names.zh||names.en)}</h3><p class="selected-line-korean-name" lang="ko">${escapeHtml(names.ko)}</p><p class="selected-section">${escapeHtml(direction.ko)}</p><div class="selected-line-meta"><span>${selected.stationCount||selected.stations.length} STATIONS</span><span>${selected.loop?'LOOP LINE':'FULL ROUTE'}</span></div><div class="selected-line-actions"><button class="selected-play" type="button" data-selected-play="${escapeHtml(selected.id)}">운행계통·방향 선택 →</button><button class="selected-free-drive" type="button" data-selected-free-drive ${selected.countryId==='tw'&&selected.taiwanRoundTrip?'disabled title="단일 정거장 왕복은 운행계통에서 시작하세요"':''}>자유주행 ↗</button><button class="selected-ranking" type="button" data-selected-ranking="true">이 노선 랭킹 →</button></div></div>`;return}if(selectedGroup){const spec=NETWORK_GROUPS[selectedGroup],members=spec.routeIds.map(id=>routes.find(route=>route.id===id)).filter(Boolean),main=members[0];panel.innerHTML=`<div class="selected-line-card network-detail"><p class="eyebrow">${spec.kind==='services'?'운행계통':spec.kind==='physical'?'실제 노선':'분기·계통'} 선택</p><h3 id="selected-line-heading">${escapeHtml(spec.label||main?.operator.ko||'노선 그룹')}<span>${spec.kind==='services'?'운행하는 계통을 선택하세요':'노선을 선택하세요'}</span></h3><div class="network-branches">${members.map(route=>`<button data-route="${route.id}"><span><b>${escapeHtml(route.line.ja)}</b><small>${escapeHtml(route.line.ko)} · ${route.stations.length} STATIONS</small></span></button>`).join('')}</div></div>`;return}if(!selected){panel.innerHTML='<div class="selected-line-empty"><h3 id="selected-line-heading">노선을 선택하세요.</h3><p>오른쪽 목록에서 플레이할 노선을 선택합니다.</p></div>';return}panel.closest('.selected-line-panel').style.setProperty('--route-color',selected.lineColor);if(countryId==='kr'){panel.innerHTML=`<div class="selected-line-card" style="--route-color:${selected.lineColor}${secondRouteCss(selected)}"><div class="selected-line-operator"><span>${escapeHtml(selected.operator.ko)}</span></div><h3 id="selected-line-heading">${escapeHtml(selected.line.ko)}</h3><p>${selected.id==='kr-rail-national-gtx-a'?actualOperatingChoices(selected).length:(selected.verifiedJourneys?.length||chuncheonGameChoices(selected).length||1)}개 운행 방향 · ${selected.id==='kr-rail-national-gtx-a'?'운정중앙–서울역 / 수서–동탄':selected.stations.length+'개 '+stopWord(selected)}</p><div class="selected-line-actions"><button class="selected-play" type="button" data-selected-play="${selected.id}">운행계통·방향 선택 →</button><button class="selected-free-drive" type="button" data-selected-free-drive>자유주행 ↗</button><button class="selected-ranking" type="button" data-selected-ranking="true">이 노선 랭킹 →</button></div></div>`;return;}if(selected?.countryId==='jp'&&!selectedGroup){
 const native=String(selected.line?.ja||selected.line?.names?.ja||selected.line?.en||'').trim();
 const stations=Number(selected.stationCount)||selected.stations?.length||0;
 const directions=Number(selected.serviceCount)||selected.services?.length||selected.directions?.length||1;
 panel.closest('.selected-line-panel')?.style.setProperty('--route-color',selected.lineColor||'#777');
 panel.innerHTML=`<div class="selected-line-card" style="--route-color:${escapeHtml(selected.lineColor||'#777')}${secondRouteCss(selected)}"><div class="selected-line-operator"><span lang="ko">${escapeHtml(selected.operator?.ko||'')}</span></div><h3 id="selected-line-heading" lang="ja">${escapeHtml(native)}</h3><p class="selected-line-korean-name" lang="ko">${escapeHtml(selected.line?.ko||'')}</p><div class="selected-line-meta"><span>${stations}개 역</span><span>${selected.loop?'순환 노선':'일반 노선'} · ${directions}개 운행 방향</span></div><div class="selected-line-actions"><button class="selected-play" type="button" data-selected-play="${escapeHtml(selected.id)}">운행계통·방향 선택 →</button><button class="selected-free-drive" type="button" data-selected-free-drive>자유주행 ↗</button><button class="selected-ranking" type="button" data-selected-ranking="true">이 노선 랭킹 →</button></div></div>`;
 return;
}
if(countryId==='hk'){const native=nativeLineName(selected)||selected.line?.ko||'';panel.innerHTML=`<div class="selected-line-card" style="--route-color:${escapeHtml(selected.lineColor||'#777')}${secondRouteCss(selected)}"><div class="selected-line-operator">${operatorLogoMarkup(selected,'selected-operator-logo')}<span>${escapeHtml(selected.operator.ko)}</span></div><h3 id="selected-line-heading" lang="ko">${escapeHtml(selected.line.ko||native)}</h3>${native?`<p class="selected-line-native-name" lang="zh-Hant">${escapeHtml(native)}</p>`:''}<div class="selected-line-meta"><span>${selected.stationCount||selected.stations.length} STATIONS</span><span>운행계통·행선지 선택</span></div><div class="selected-line-actions"><button class="selected-play" type="button" data-selected-play="${escapeHtml(selected.id)}">운행계통·방향 선택 →</button><button class="selected-free-drive" type="button" data-selected-free-drive>자유주행 ↗</button><button class="selected-ranking" type="button" data-selected-ranking="true">이 노선 랭킹 →</button></div></div>`;return}panel.innerHTML=`<div class="selected-line-card" style="--route-color:${selected.lineColor}${secondRouteCss(selected)}"><div class="selected-line-operator"><span>${escapeHtml(selected.operator.ko)}</span></div><h3 id="selected-line-heading" lang="ko">${escapeHtml(koreanRouteDisplayText(selected.line.ko,selected)||nativeLineName(selected))}</h3>${nativeLineName(selected)?`<p class="selected-line-native-name" lang="${nativeLineLanguage(selected)}">${escapeHtml(nativeLineName(selected))}</p>`:''}${selected.section?`<p class="selected-section">${escapeHtml(koreanRouteDisplayText(selected.section.ja,selected))} · ${escapeHtml(koreanRouteDisplayText(selected.section.ko,selected))}</p>`:''}<div class="selected-line-meta"><span>${selected.stationCount||selected.stations.length} STATIONS</span><span>${selected.dataKind==='trainService'?'LIMITED EXPRESS':selected.loop?'LOOP LINE':'FULL ROUTE'}</span></div><div class="selected-line-actions"><button class="selected-play" type="button" data-selected-play="${selected.id}">PLAY THIS LINE <span>→</span></button><button class="selected-free-drive" type="button" data-selected-free-drive>FREE DRIVE <span>↗</span></button><button class="selected-ranking" type="button" data-selected-ranking="true">🏆 이 노선 랭킹 <span>→</span></button></div></div>`}
function throughRouteIds(spec){return spec.routeSegments?.map(segment=>segment.routeId)||spec.routeIds||[]}
function throughSpec(route){return(globalThis.TRT_RAIL_SYSTEM?.throughServices||[]).find(item=>throughRouteIds(item).includes(route.id))}
function buildThroughRoute(spec,directionId='forward'){
  try{return buildThroughServiceRoute(spec,id=>builtin.find(route=>route.id===id),directionId)}catch(error){console.error(error);return null}
}
const hasHangul=value=>/[가-힣]/.test(String(value||''));
function stationKoreanByJapaneseName(ja){
  if(!ja)return'';
  for(const route of builtin||[])for(const station of route?.stations||[]){
    const stationJa=station?.ja||station?.names?.ja||'',stationKo=station?.ko||station?.names?.ko||'';
    if(stationJa===ja&&hasHangul(stationKo))return stationKo
  }
  return''
}
const journeyLabel=value=>{
  if(typeof value==='string')return value;
  const ko=value?.ko||value?.names?.ko||'',ja=value?.ja||value?.names?.ja||'',en=value?.en||value?.names?.en||'';
  if(hasHangul(ko))return ko;
  const recovered=stationKoreanByJapaneseName(ja||ko);if(recovered)return recovered;
  return ko||ja||en||''
};
const journeyStationDisplayName=value=>koreanStationDisplayName(journeyLabel(value),selected?.countryId,selected);
const journeyStationKey=(names,id='')=>selected?.countryId==='tw'?String(names?.station_id||names?.id||id):normalize(names?.ja||names?.names?.ja||journeyLabel(names)||id);
function nationwideCatalogLine(route){
  const feed=globalThis.TRT_NATIONWIDE_SERVICE_CATALOG;
  const binding=feed?.cards?.[route?.id];
  if(binding){
    const line=feed.lines[binding.code];
    return {code:binding.code,data:{...line,patterns:line.patterns.filter(p=>binding.ids.includes(p.id))}};
  }
  const catalog=globalThis.TRT_NATIONWIDE_SERVICE_CATALOG?.lines||{},ids=[route?.id,route?.legacyId].filter(Boolean);
  for(const id of ids){const match=String(id).match(/^line-(\d+)$/);if(match&&catalog[match[1]])return{code:match[1],data:catalog[match[1]]}}
  const ja=route?.line?.ja||route?.line?.names?.ja||'';for(const [code,data] of Object.entries(catalog))if(data.ja===ja)return{code,data};
  return null
}

const jpCatalogNameCache=new WeakMap();
function japaneseCatalogStationKey(name){
  return String(name||'').normalize('NFKC').replace(/[〈《「『【〔]/g,'(')
    .replace(/[〉》」』】〕]/g,')').replace(/[\s\u3000]/g,'')
    .replace(/ヶ/g,'ケ').replace(/ヵ/g,'カ');
}
function catalogRequiredStationNames(segment){
  const stops=segment?.stations||[];
  // TrainLCD may name a closed non-stopping halt. Never require an inactive
  // passing station, but ALWAYS verify advertised stops and both endpoints.
  return stops.filter((stop,i)=>i===0||i===stops.length-1||Number(stop[1])!==1).map(stop=>String(stop[0]));
}
function catalogRouteStationKeys(route){
  if(!route)return[];
  let names=jpCatalogNameCache.get(route);
  if(!names){
    const source=route.stations?.length?route.stations.map(s=>s.ja||s.names?.ja||''):route.searchStations||[];
    names=source.map(japaneseCatalogStationKey).filter(Boolean);
    jpCatalogNameCache.set(route,names);
  }
  return names;
}
// A verified common station ID may have distinct Japanese signs on different
// lines. Include only the explicit canonical alias of that same station; do
// not join unrelated same-named stations or rewrite the user's visible sign.
const jpStationAliasCache=new WeakMap();
function catalogStationNameAliases(station){
  const local=station?.ja||station?.names?.ja,master=station?.canonicalStationNames?.ja;
  const cached=jpStationAliasCache.get(station);
  if(cached&&cached.local===local&&cached.master===master)return cached.keys;
  const keys=[...new Set([local,master].map(japaneseCatalogStationKey).filter(Boolean))];
  if(station)jpStationAliasCache.set(station,{local,master,keys});
  return keys;
}
function catalogRouteContainsStationName(route,name){
  const key=japaneseCatalogStationKey(name);
  return !!key&&(route?.stations?.length
    ?route.stations.some(station=>catalogStationNameAliases(station).includes(key))
    :catalogRouteStationKeys(route).includes(key));
}
function catalogRouteHasStations(route,stops){
  const physical=route?.stations?.length
    ?route.stations.map(catalogStationNameAliases)
    :catalogRouteStationKeys(route).map(name=>[name]);
  const expected=stops.map(v=>japaneseCatalogStationKey(Array.isArray(v)?v[0]:v));
  if(expected.length<2||physical.length<2||expected.some(v=>!v))return false;
  const ordered=names=>{
    let pos=0;
    for(const aliases of names)if(aliases.includes(expected[pos])&&++pos===expected.length)return true;
    return false;
  };
  return ordered(physical)||ordered(physical.slice().reverse());
}
function catalogStationIndex(route,name){
  const target=japaneseCatalogStationKey(name);
  return(route?.stations||[]).findIndex(station=>catalogStationNameAliases(station).includes(target));
}
function routeForCatalogLine(code,requiredStations=[]){
  const auxiliary=globalThis.TRT_JP_TRACKS?.[code];
  if(auxiliary?.geometryReady)return auxiliary;
  const catalog=globalThis.TRT_NATIONWIDE_SERVICE_CATALOG?.lines||{},meta=catalog[String(code)],
    required=requiredStations.map(v=>Array.isArray(v)?String(v[0]):String(v));
  const matches=builtin.filter(route=>route.id===`line-${code}`||route.legacyId===`line-${code}`||
    (meta?.ja&&(route.line?.ja||route.line?.names?.ja||'')===meta.ja)||
    (String(code)==='11503'&&route.id==='line-jr-central-minoakasaka'));
  if(!required.length)return matches[0]||null;
  // A retired or non-playable physical card may be entirely covered by a
  // verified, already registered track. Never choose the blocked copy first.
  const complete=matches.find(route=>route.geometryReady===true&&route.playable!==false
    &&catalogRouteHasStations(route,required));
  if(complete)return complete;
  // Some old catalog segments now belong to an existing different route
  // (Chuo local, Hokuso, Hankyu Kobe Kosoku). Do not invent geometry.
  if(required.length>=3){
    const alternative=builtin.find(route=>route.countryId==='jp'&&route.geometryReady===true&&route.playable!==false
      &&catalogRouteHasStations(route,required));
    if(alternative)return alternative;
  }
  // Two-stop catalog sections were previously never searched on another
  // line. E.g. JR Central's blocked 11503 Gifu–Maibara track is already
  // present on the playable 11502. Reuse only an unambiguous candidate from
  // the SAME operator and railway category, never an arbitrary parallel line.
  if(required.length===2){
    const source=matches.find(route=>route.id===`line-${code}`)||matches[0];
    if(source?.operatorId&&source?.category){
      const alternatives=builtin.filter(route=>route.countryId==='jp'&&route.id!==source.id
        &&route.operatorId===source.operatorId&&route.category===source.category
        &&route.geometryReady===true&&route.playable!==false
        &&catalogRouteHasStations(route,required));
      if(alternatives.length===1)return alternatives[0];
    }
  }
  return matches.find(route=>catalogRouteHasStations(route,required))||matches.find(route=>route.lazy)||matches[0]||null;
}
// Reuse already registered physical tracks for every Japanese operator's
// local, express and curated service choices, not only TrainLCD catalog entries.
// A matching Japanese name on another company's railway is not proof of a
// shared track: require the same operator/category, ordered original station
// IDs, and one unique fully verified replacement.
// A shared transfer station can display different official names on each
// Japanese line; only verified, ordered station IDs prove that tracks match.
function japaneseSharedStationIndices(source,candidate){
  const wanted=source?.stations||[],available=candidate?.stations||[];
  if(wanted.length<2||available.length<2)return null;
  const positions=wanted.map(stop=>{
    const indexes=available.map((station,i)=>String(station.id)===String(stop.id)?i:-1).filter(i=>i>=0);
    return indexes.length===1?indexes[0]:-1;
  });
  if(positions.some(i=>i<0)||positions[0]===positions[1])return null;
  const forward=positions[1]>positions[0];
  return positions.every((value,i)=>i===0||(forward?value>positions[i-1]:value<positions[i-1]))?positions:null;
}
function japaneseExistingPhysicalCandidates(source){
  if(source?.countryId!=='jp'||(source.playable!==false&&source.geometryReady!==false))return[];
  const required=(source.stations||[]).map(station=>station.ja||station.names?.ja||'');
  if(required.length<2||!source.operatorId||!source.category)return[];
  return builtin.filter(candidate=>candidate.countryId==='jp'&&candidate.id!==source.id
    &&candidate.operatorId===source.operatorId&&candidate.category===source.category
    &&candidate.geometryReady===true&&candidate.playable!==false
    &&!(candidate.missingSegments?.length)
    // Lazy catalogs have no station IDs until hydrated. Only use their names
    // as discovery hints; a loaded replacement must match IDs, not spelling.
    &&(candidate.lazy
      ?required.every(name=>japaneseCatalogStationKey(name))&&catalogRouteHasStations(candidate,required)
      :!!japaneseSharedStationIndices(source,candidate)));
}
function japaneseReusablePhysicalRoute(source){
  const local=globalThis.TRT_JP_TRACKS?.[{'line-11327':'narita-main','line-11106':'takikawa-furano','line-hanshin-kobe-kosoku':'hanshin-kosoku'}[source?.id]];
  if(local&&source.countryId==='jp'){
    const service={id:'local',nameJa:'普通',nameKo:'각역정차',nameEn:'Local',stops:local.stations.map(s=>s.id)};
    return {...local,id:source.id,services:[service],missingSegments:[]};
  }
  const matches=japaneseExistingPhysicalCandidates(source);
  if(matches.length!==1)return null;
  const physical=matches[0],original=source.stations||[];
  if(physical.lazy||physical.stations?.length<2||physical.geometry?.length<2)return null;
  const indices=japaneseSharedStationIndices(source,physical);
  if(!indices)return null;
  const forward=indices[1]>indices[0];
  try{
    const clipped=prepareThroughPart(physical,{
      direction:forward?'forward':'reverse',
      startStationId:String(original[0].id),
      endStationId:String(original.at(-1).id)
    });
    if(clipped.geometry.length<2||clipped.stations.length<2)return null;
    const ids=new Set(clipped.stations.map(station=>String(station.id)));
    if(original.some(station=>!ids.has(String(station.id))))return null;
    const displayById=new Map(original.map(station=>[String(station.id),station]));
    const stations=clipped.stations.map(station=>{
      const local=displayById.get(String(station.id));
      if(!local)return station;
      // Retain source line signs and edited Korean names, while keeping
      // geometryIndex and surveyed track coordinates from the physical route.
      const names={ja:local.ja||station.ja,kana:local.kana||station.kana,
        ko:local.ko||station.ko,romaji:local.romaji||station.romaji};
      return{...station,...names,
        routeSpecificStationName:local.routeSpecificStationName===true||
          japaneseCatalogStationKey(names.ja)!==japaneseCatalogStationKey(station.ja)||
          names.ko!==station.ko,
        ...(local.canonicalStationNames?{canonicalStationNames:local.canonicalStationNames}:{})};
    });
    const services=source.services?.length?source.services:[{
      id:'local',nameKo:'각역정차',nameJa:'普通',nameEn:'Local',
      stops:original.map(station=>String(station.id))
    }];
    return{...source,stations,geometry:clipped.geometry,services,
      geometryReady:true,playable:true,missingSegments:[],
      physicalTrackRouteId:physical.id};
  }catch{return null}
}
function japaneseChoiceCanReuseTrack(choice){
  return !!choice&&['legacy','fallback','pattern','journey'].includes(choice.kind)
    &&!choice.throughServiceId&&!choice.throughSpecId;
}
// TrainLCD line IDs predate JR Central's physical-route split.
// Split only at real common stations; preserve every surveyed stop and vertex.
// A passenger line code can span several physical workspaces. Split only
// at a recorded call, keeping the feed's pass flag on both sides.
const catalogCorridors=[
  ['31020','布施','31005','31020',['大阪上本町','鶴橋','今里']],
  ['31001','大阪上本町','31001','31005',['大阪難波','近鉄日本橋']],
  ['11311','高尾','11312','11311',['東京','新宿','八王子']],
  ['11903','荒尾','11903','kagoshima-arao-yatsushiro',['博多','久留米','大牟田']]
];
// Reviewed inactive calls. Preserve the source feed and reject unexpected
// missing stops in the resolver. The list is scoped to a physical railway.
const jpInactiveCalls={
  11101:'東山 姫川 桂川 鷲ノ巣 北豊津 池田園 流山温泉 銚子口 石谷 本石倉 中ノ沢',
  11102:'蕨岱',11103:'伊納',11106:'島ノ下 東滝川',
  11107:'羽帯 稲士別 上厚内 直別 尺別 古瀬',11108:'初田牛 花咲 糸魚沢 東根室',
  11109:'美々',11110:'東追分 十三里 滝ノ上',11111:'浜田浦',
  11115:'南比布 北比布 東六線 北剣淵 下士別 北星 南美深 紋穂内 豊清水 安牛 上幌延 徳満 初野 恩根内 歌内 雄信内 南幌延 抜海',
  11116:'北日ノ出 将軍山 東雲 上白滝 旧白滝 下白滝 生野 金華 愛山',
  11117:'南斜里 南弟子屈 五十石',11206:'プレイピア白浜',11213:'大志田 浅岸 平津戸',
  11216:'赤岩',11217:'西仙台ハイランド 八ツ森',11227:'田子倉 柿ノ木',
  11409:'ヤナバスキー場前',11616:'きりはまビーチ',99632:'菊水山 新有馬',
  99416:'中鶴来 加賀一の宮'
};
function jpReviewedCalls(s){
  const removed=jpInactiveCalls[s.lineCode]?.split(' ');
  if(!removed)return s;
  const calls=s.stations.filter(([name])=>!removed.includes(name));
  if(calls.length<2||calls.length===s.stations.length)return s;
  if((calls[0]!==s.stations[0]||calls.at(-1)!==s.stations.at(-1))&&
     !(String(s.lineCode)==='99416'&&calls.at(-1)[0]==='鶴来'))return s;
  return {...s,stations:calls};
}
function resolvedJrCatalogSegments(pattern){
  // Rakuraku Harima uses the Kyoto–Osaka–Kobe main tracks. The legacy
  // TrainLCD 11641 Shin-Osaka–Osaka insert duplicates this section via a
  // different physical route and produces a false backtrack at Osaka.
  const raw=pattern?.segments||[],mainLinePresent=raw.some(segment=>
    String(segment.lineCode)==='11602'&&segment.stations?.[0]?.[0]==='京都'&&segment.stations?.at(-1)?.[0]==='大阪');
  const segments=String(pattern?.id)==='995'&&mainLinePresent
    ?raw.filter(segment=>String(segment.lineCode)!=='11641'):raw;
  // Explicit railway paths, independent of the passenger-facing line ID.
  // A call at the junction belongs to both clips. Never change its pass flag.
  const paths=globalThis.TRT_JP_TRACKS;
  const clip=(s,code,stations)=>({...s,lineCode:code,stations});
  // Only bypass a platform when both legs mark it as a pass and the
  // surrounding calls match the endpoints of a surveyed through track.
  const bypass=i=>{
    const a=segments[i],b=segments[i+1];
    if(!a||!b)return null;
    const x=a.stations.at(-1),y=b.stations[0];
    if(x?.[1]!==1||y?.[1]!==1||x[0]!==y[0])return null;
    const key=({'34001/西宮北口/34004':'imazu-connection','31005/伊勢中川/31027':'nakagawa',
      '11710/宇多津/11806':'utazu'})[
      [a.lineCode,x[0],b.lineCode].join('/')];
    const stops=paths?.[key]?.stations;
    return stops&&a.stations.at(-2)?.[0]===stops[0].ja&&b.stations[1]?.[0]===stops.at(-1).ja?key:null;
  };
  const chunks=segments.flatMap((s,i)=>{
    if(!paths)return [s];
    s=jpReviewedCalls(s);
    const calls=s.stations||[],names=calls.map(x=>x[0]),code=String(s.lineCode);
    const use=key=>[clip(s,key,calls)];
    const cut=(a,b,via)=>{
      const p=names.indexOf(via);
      return p>0&&p<calls.length-1?[clip(s,a,calls.slice(0,p+1)),clip(s,b,calls.slice(p))]:[s];
    };
    const nextCalls=segments[i+1]?.stations;
    const link=bypass(i);
    if(link)return [clip(s,code,calls.slice(0,-1)),clip(s,link,[calls.at(-2),nextCalls[1]])];
    if(bypass(i-1))return [clip(s,code,calls.slice(1))];
    if(code==='31002'&&String(segments[i+1]?.lineCode)==='31005'&&names.at(-2)==='新ノ口'&&
      names.at(-1)==='大和八木'&&nextCalls[0][0]==='大和八木'&&nextCalls[1]?.[0]==='耳成')
      return [clip(s,code,calls.slice(0,-1)),clip(s,'ninokuchi',calls.slice(-2))];
    if(code==='11333'&&String(segments[i+1]?.lineCode)==='11308'&&names.at(-1)==='大崎'&&nextCalls[0][0]==='品川')
      return [s,clip(s,'megurogawa',[calls.at(-1),nextCalls[0]])];
    if(code==='22002'&&String(segments[i+1]?.lineCode)==='99306'){
      const connector=names.at(-1)==='横瀬'&&nextCalls[0][0]==='御花畑'?'yokoze':
        names.at(-1)==='西武秩父'&&nextCalls[0][0]==='影森'?'kagemori':null;
      if(connector)return [s,clip(s,connector,[calls.at(-1),nextCalls[0]])];
    }
    if(code==='25001'&&names.at(-1)==='新松田'&&calls.at(-1)[1]===1&&names.at(-2)==='渋沢'&&nextCalls?.[0]?.[0]==='松田')
      return [clip(s,code,calls.slice(0,-1)),clip(s,'matsuda',[calls.at(-2),nextCalls[0]])];
    if(code==='11305'&&names.at(-1)==='府中本町'&&nextCalls?.[0]?.[0]==='横浜'&&paths['musashino-south'])
      return [s,clip(s,'musashino-south',[calls.at(-1),nextCalls[0]])];
    if(code==='99413'&&names[0]==='南富山駅前'&&names.at(-1)==='富山大学前')return cut('toyama-south','toyama-city-2','富山駅');
    if(code==='99413'&&names[0]==='南富山駅前'&&names.at(-1)==='富山駅')return use('toyama-south');
    if(code==='99422'&&names[0]==='富山駅'&&names.at(-1)==='富山駅')return cut('toyama-west','toyama-ring','丸の内');
    if(code==='11113'&&names.at(-1)==='石狩沼田')return use('rumoi-short');
    if(code==='11102'&&names.includes('二股'))return cut('futamata',code,'黒松内');
    if(code==='11101'&&names.includes('森')&&names.includes('大沼')&&names[0]==='函館'){
      const a=names.indexOf('大沼'),b=names.indexOf('森');
      if(a>0&&b>a&&b<calls.length-1)return [clip(s,code,calls.slice(0,a+1)),
        clip(s,names.includes('鹿部')?'onuma-sawara':'onuma-main',calls.slice(a,b+1)),clip(s,code,calls.slice(b))];
    }
    if(code==='11115'&&names.includes('名寄高校')&&names.includes('風連')){
      const a=names.indexOf('風連'),b=names.indexOf('名寄');
      if(a>0&&b>a)return [clip(s,code,calls.slice(0,a+1)),clip(s,'nayoro',calls.slice(a,b+1)),
        ...(b<calls.length-1?[clip(s,code,calls.slice(b))]:[])];
    }
    if(code==='1006'&&names.at(-1)==='ガーラ湯沢')return use('gala');
    if(code==='11311'&&names[0]==='辰野'&&names.includes('みどり湖'))return use('tatsuno');
    if(code==='99648'&&names.some(n=>n.startsWith('計算科学センター（')))
      return [clip(s,code,calls.map(([n,f])=>[n.startsWith('計算科学センター（')?'計算科学センター':n,f]))];
    if(code==='99648'&&names.includes('北埠頭')&&names.at(-1)==='三宮'){
      const a=names.indexOf('市民広場'),b=names.lastIndexOf('中公園');
      if(a>0&&b>a)return [clip(s,code,calls.slice(0,a+1)),clip(s,'port-loop',calls.slice(a,b+1)),clip(s,code,calls.slice(b))];
    }
    if(code==='99421'&&names.filter(n=>n==='福井城址大名町').length===2){
      const a=names.indexOf('福井城址大名町'),b=names.lastIndexOf('福井城址大名町');
      return [clip(s,code,calls.slice(0,a+1)),clip(s,'fukui-spur',calls.slice(a,a+2)),
        clip(s,'fukui-spur',calls.slice(a+1,b+1)),clip(s,'fukui-north',calls.slice(b))];
    }
    if(code==='99428'){
      if(names[0]==='牛ノ谷'&&names.at(-1)==='南今庄')
        return [clip(s,'hapi',[['大聖寺',1],...calls,['敦賀',0]])];
      return use('hapi');
    }
    if(code==='99426'&&names.includes('大聖寺')){
      if(names[0]==='大聖寺')return use('ir-west');
      const a=names.indexOf('金沢'),b=names.lastIndexOf('金沢');
      if(a>0)return [clip(s,code,calls.slice(0,a+1)),clip(s,'ir-west',calls.slice(b))];
    }
    if(code==='11327'){
      if(names.includes('我孫子'))return use('narita-abiko');
      if(names.some(n=>n.startsWith('成田空港')||n.startsWith('空港第')))return use('narita-airport');
      return use('narita-main');
    }
    if(code==='11106'&&names.at(-1)==='富良野')return use('takikawa-furano');
    if(code==='11302'&&names.includes('有楽町')&&names.includes('東京')&&names[0]==='大崎')return use('yamanote-west');
    if(code==='11623'&&names.includes('寺田町')&&names.includes('天王寺')&&names.at(-1)!=='寺田町'){
      const loop=use('osaka-loop');
      if(names.at(-1)==='新今宮'&&segments[i+1]?.stations?.[0]?.[0]==='天王寺')
        loop.push(clip(s,'11607',[calls.at(-1),segments[i+1].stations[0]]));
      return loop;
    }
    if(code==='11641'&&names[0]==='大阪')return cut('osaka-underground','11641','新大阪');
    if(code==='11641'&&names[0]==='新大阪'&&names.at(-1)==='大阪'&&segments[i+1]?.stations?.[1]?.[0]==='福島')
      return [clip(s,'osaka-underground',[...calls,segments[i+1].stations[1]])];
    if(code==='11623'&&names[0]==='大阪'&&names[1]==='福島'&&String(segments[i-1]?.lineCode)==='11641')return [clip(s,code,calls.slice(1))];
    if(code==='21012'&&names.includes('東小泉')&&names.includes('竜舞'))return use('koizumi');
    if(code==='99630'&&names[0]==='元町')return use('hanshin-kosoku');
    if(code==='99630'&&names[0]==='神戸三宮')return cut('hankyu-kobe-kosoku','hanshin-kosoku','新開地');
    if(code==='11612'&&names[0]==='下関'&&names.at(-1)==='門司')return use('kanmon');
    if(code==='28002'&&names.includes('方南町'))return cut(code,'honancho','中野坂上');
    if(code==='99621'&&names[0]==='夢洲')return cut('yumes',code,'コスモスクエア');
    if(code==='99614'&&names[0]==='箕面萱野')return cut('minoh',code,'千里中央');

    if(code==='11231'&&names.at(-1)==='塩釜'&&segments[i+1]?.stations?.[0]?.[0]==='高城町')
      return [s,clip(s,'senseki-link',[calls.at(-1),segments[i+1].stations[0]])];
    if(code==='29003'&&names[0]==='海老名'&&names.at(-1)==='新宿'){
      const pivots=['西谷','羽沢横浜国大','大崎'].map(n=>names.indexOf(n));
      if(pivots.every((p,j)=>p>0&&(!j||p>pivots[j-1])))return ['29001','29003','sotetsu-jr','11321'].map((id,j)=>
        clip(s,id,calls.slice(j?pivots[j-1]:0,j<3?pivots[j]+1:undefined)));
    }
    if(code==='99646')return [clip(s,'99645',calls)];
    if(calls.length===1&&segments[i+1]?.stations?.length>1){
      const next=segments[i+1];
      if(calls[0][0]===next.stations[0][0]&&calls[0][1]===next.stations[0][1])return [];
      if(code==='21002'&&names[0]==='館林'&&String(next.lineCode)==='21010')return [];
    }
    if(code==='21010'&&names[0]==='渡瀬'&&segments[i-1]?.stations?.[0]?.[0]==='館林')
      return [clip(s,code,[segments[i-1].stations[0],...calls])];
    return [s];
  });
  return chunks.flatMap(segment=>{
    // Adjacent duplicate calls in the import mark a service boundary.
    // Keep non-adjacent visits (loops) and any differing pass/stop flags.
    const rawStops=segment.stations||[];
    const stops=rawStops.filter((stop,i)=>!i||stop[0]!==rawStops[i-1][0]||stop[1]!==rawStops[i-1][1]);
    if(stops.length>=2&&stops.length!==rawStops.length)segment={...segment,stations:stops};
    const at=name=>stops.findIndex(stop=>stop[0]===name);
    for(const [code,junction,left,right,approach] of catalogCorridors){
      if(String(segment.lineCode)!==code)continue;
      const pivot=at(junction);
      if(pivot<=0||pivot>=stops.length-1||!approach.some(name=>at(name)>=0&&at(name)<pivot))continue;
      return [{...segment,lineCode:left,stations:stops.slice(0,pivot+1)},
        {...segment,lineCode:right,stations:stops.slice(pivot)}];
    }
    if(String(segment.lineCode)==='11502'){
      const pivot=at('豊橋');
      if(pivot===stops.length-1&&pivot>0)return [{...segment,lineCode:'11501'}];
      if(pivot>0&&pivot<stops.length-1)
        return [{...segment,lineCode:'11501',stations:stops.slice(0,pivot+1)},
          {...segment,lineCode:'11502',stations:stops.slice(pivot)}];
    }
    if(String(segment.lineCode)==='11503'&&at('美濃赤坂')>=0){
      const pivot=at('大垣');
      if(pivot>0&&pivot<stops.length-1)
        return [{...segment,lineCode:'11503',stations:stops.slice(0,pivot+1)},
          {...segment,lineCode:'11503',stations:stops.slice(pivot)}];
    }
    return [segment];
  });
}

function catalogPatternChoice(route,pattern,reverse=false,catalogLineCode=''){
  const allSegments=resolvedJrCatalogSegments(pattern),base=allSegments.filter(s=>s.stations?.length>=2),
    segments=reverse?base.slice().reverse().map(s=>({...s,stations:s.stations.slice().reverse()})):base;
  const first=segments[0]?.stations?.[0]?.[0]||route.stations?.[0]?.ja||'',
    last=segments.at(-1)?.stations?.at(-1)?.[0]||route.stations?.at(-1)?.ja||'';
  const firstRoute=routeForCatalogLine(segments[0]?.lineCode,catalogRequiredStationNames(segments[0])),
    lastRoute=routeForCatalogLine(segments.at(-1)?.lineCode,catalogRequiredStationNames(segments.at(-1)));
  const origin=firstRoute?.stations?.[catalogStationIndex(firstRoute,first)]||{ja:first,ko:first},
    destination=lastRoute?.stations?.[catalogStationIndex(lastRoute,last)]||{ja:last,ko:last};
  const missingTrack=base.map(segment=>{
    const required=catalogRequiredStationNames(segment),physical=routeForCatalogLine(segment.lineCode,required);
    if(!physical)return null;
    const missing=required.filter(name=>!catalogRouteContainsStationName(physical,name));
    return missing.length?{segment,missing}:catalogRouteHasStations(physical,required)?null:{segment,missing:['정차역 순서 불일치']};
  }).find(Boolean);
  const unmatchedReason=missingTrack?.segment.lineCode==='11612'&&missingTrack.missing.includes('門司')
    ?'시모노세키~모지(JR 큐슈) 실제 선로가 미등록되어 이 직통계통을 플레이할 수 없습니다.'
    :missingTrack?'실제 노선에 없는 정차역: '+missingTrack.missing.slice(0,4).join(', '):null;
  const catalogCode=String(catalogLineCode||pattern.segments?.[0]?.lineCode||base[0]?.lineCode||'');
  const catalogServiceKey=`catalog:${catalogCode}:${pattern.id}`;
  const rawServiceEdit=globalThis.TRT_EDITOR_OVERRIDES?.services?.[catalogServiceKey];
  const serviceEdit=typeof rawServiceEdit==='string'?{ko:rawServiceEdit}:rawServiceEdit&&typeof rawServiceEdit==='object'?rawServiceEdit:{};
  const serviceNameKo=typeof serviceEdit.ko==='string'&&serviceEdit.ko.trim()?serviceEdit.ko.trim():(pattern.type?.ko||'');
  const serviceColor=[serviceEdit.color,pattern.color,pattern.type?.lineColors?.[catalogCode]].find(x=>/^#[0-9a-f]{6}$/i.test(x||''))?.toUpperCase()||'';
  const type={id:`catalog-type-${catalogCode}-${pattern.id}`,names:{ja:pattern.type?.ja||'',ko:serviceNameKo,en:pattern.type?.en||''},priority:Number(pattern.type?.priority||0),kind:Number(pattern.type?.kind||0),...(serviceColor?{color:serviceColor}:{})};
  return{kind:'catalog',id:`catalog:${catalogCode}:${pattern.id}:${reverse?'reverse':'forward'}`,catalogServiceKey,catalogServiceColor:serviceColor,originId:`catalog:${catalogCode}:${pattern.id}:${reverse?'reverse':'forward'}:origin`,destinationId:`catalog:${catalogCode}:${pattern.id}:${reverse?'reverse':'forward'}:destination`,originNames:origin,destinationNames:destination,trainType:type,patternName:type.names,throughServiceId:segments.length>1?`catalog-${catalogCode}-${pattern.id}`:null,direction:reverse?'reverse':'forward',catalogPattern:pattern,catalogReverse:reverse,catalogUnavailableReason:!base.length?'원본 정차 구간 데이터가 없습니다.':base.length!==allSegments.length?'일부 구간의 정차역 자료가 누락되었습니다.':base.some(s=>!routeForCatalogLine(s.lineCode,catalogRequiredStationNames(s)))?'일부 연결 노선이 등록되어 있지 않습니다.':unmatchedReason};
}
// A limited express may skip the interchange at which the underlying rail
// infrastructure changes (e.g. Hayabusa skips Shin-Aomori in one catalog
// segment). Keep the skipped stop out of the service's stops, but extend the
// physical segment to the shared junction before assembling the track.

function catalogConnectedSegments(segments){
  const parts=segments.map(segment=>{
    const required=catalogRequiredStationNames(segment),route=routeForCatalogLine(segment.lineCode,required);
    if(!route?.stations?.length)throw new Error('연결 노선 데이터를 불러오지 못했습니다: '+segment.lineCode);
    if(route.geometryReady!==true||route.playable===false)throw new Error('실제 선로의 검증이 완료되지 않았습니다: '+route.id);
    if(!catalogRouteHasStations(route,required))throw new Error('정차역 순서가 실제 선로와 일치하지 않습니다: '+route.id);
    const first=segment.stations[0][0],last=segment.stations.at(-1)[0],
      a=catalogStationIndex(route,first),b=catalogStationIndex(route,last);
    if(a<0||b<0)throw new Error((route.line?.ja||segment.lineCode)+': '+first+' → '+last+' 구간 매칭 실패');
    return{route,a,b,step:b>=a?1:-1};
  });
  for(let i=1;i<parts.length;i++){
    const previous=parts[i-1],next=parts[i],
      same=(a,b)=>a&&b&&(String(a.id)===String(b.id)||japaneseCatalogStationKey(a.ja)===japaneseCatalogStationKey(b.ja));
    if(same(previous.route.stations[previous.b],next.route.stations[next.a]))continue;
    let best=null;
    // Find a REAL shared junction up to 12 stations beyond a skipped stop.
    for(let p=0;p<=Math.min(12,previous.route.stations.length-1);p++)for(let q=0;q<=Math.min(12,next.route.stations.length-1);q++){
      const pIdx=previous.b+p*previous.step,nIdx=next.a-q*next.step,
        left=previous.route.stations[pIdx],right=next.route.stations[nIdx];
      if(!same(left,right))continue;
      if(!best||p+q<best.score)best={pIdx,nIdx,score:p+q};
    }
    if(best){previous.b=best.pIdx;next.a=best.nIdx;}
  }
  return parts.map(({route,a,b})=>({routeId:route.id,direction:b>=a?'forward':'reverse',
    startStationJa:route.stations[a].ja,endStationJa:route.stations[b].ja}));
}

function buildCatalogResolved(choice){
  const pattern=choice?.catalogPattern,base=resolvedJrCatalogSegments(pattern).filter(s=>s.stations?.length>=2),
    segments=choice?.catalogReverse?base.slice().reverse().map(s=>({...s,stations:s.stations.slice().reverse()})):base;
  if(!segments.length)throw new Error('전국 운행계통 데이터가 비어 있습니다.');
  const wanted=[];
  for(const segment of segments)for(const [name,pass] of segment.stations)
    if(Number(pass)!==1&&!wanted.some(v=>japaneseCatalogStationKey(v)===japaneseCatalogStationKey(name)))wanted.push(name);
  // Shared Toei/Keio platform. Scope the equivalence to a through crossing
  // so that other Shinjuku platforms keep their own identities and signs.
  const shinjuku=base.some((part,i)=>i&&String(base[i-1].lineCode)==='99304'&&
    String(part.lineCode)==='24007'&&base[i-1].stations.at(-1)[0]==='新宿'&&part.stations[0][0]==='新線新宿');
  const allowed=new Set(wanted.map(japaneseCatalogStationKey));
  const platformNames=['新宿','新線新宿'];
  if(shinjuku&&platformNames.some(name=>wanted.includes(name)))
    platformNames.forEach(name=>allowed.add(japaneseCatalogStationKey(name)));
  const catalogCode=choice.catalogServiceKey?.split(':')[1];
  const serviceEditValue=globalThis.TRT_EDITOR_OVERRIDES?.services?.[choice.catalogServiceKey];
  const serviceEdit=typeof serviceEditValue==='string'?{ko:serviceEditValue}:serviceEditValue&&typeof serviceEditValue==='object'?serviceEditValue:{};
  const serviceNameKo=typeof serviceEdit.ko==='string'&&serviceEdit.ko.trim()?serviceEdit.ko.trim():(pattern.type?.ko||'운행계통');
  const serviceColor=[serviceEdit.color,pattern.color,pattern.type?.lineColors?.[catalogCode]].find(x=>/^#[0-9a-f]{6}$/i.test(x||''))?.toUpperCase()||'';
  const applyService=route=>{
    const missing=wanted.filter(name=>!catalogRouteContainsStationName(route,name)&&
        !(shinjuku&&platformNames.includes(name)&&platformNames.some(alias=>catalogRouteContainsStationName(route,alias)))),
      stops=route.stations.filter(s=>catalogStationNameAliases(s).some(key=>allowed.has(key))).map(s=>s.id);
    if(missing.length||stops.length<2)throw new Error('실제 선로에 연결되지 않은 정차역: '+missing.slice(0,4).join(', '));
    const service={id:`catalog-${pattern.id}`,nameJa:pattern.type?.ja||'運行系統',
      nameKo:serviceNameKo,nameEn:pattern.type?.en||'Service',stops,...(serviceColor?{color:serviceColor}:{})};
    const themed=serviceColor?{...route,serviceColor}:route;
    return{route:{...themed,services:[service]},service,direction:'forward',pattern:null,
      trainType:choice.trainType,destinationStationId:route.stations.at(-1)?.id||null,trainTypeContexts:[]};
  };
  if(segments.length===1){
    const segment=segments[0],route=routeForCatalogLine(segment.lineCode,catalogRequiredStationNames(segment));
    if(!route?.stations?.length)throw new Error(`노선 데이터를 찾지 못했습니다: ${segment.lineCode}`);
    if(route.geometryReady!==true||route.playable===false)throw new Error('실제 선로의 검증이 완료되지 않았습니다: '+route.id);
    if(!catalogRouteHasStations(route,catalogRequiredStationNames(segment)))throw new Error('정차역 순서가 실제 선로와 일치하지 않습니다: '+route.id);
    const first=segment.stations[0][0],last=segment.stations.at(-1)[0],
      a=catalogStationIndex(route,first),b=catalogStationIndex(route,last);
    if(a<0||b<0)throw new Error(`${first} → ${last} 구간을 현재 노선 데이터와 연결하지 못했습니다.`);
    const clipped=prepareThroughPart(route,{direction:b>=a?'forward':'reverse',
      startStationId:stationKey(route.stations[a]),endStationId:stationKey(route.stations[b])});
    return applyService(clipped);
  }
  const routeSegments=catalogConnectedSegments(segments),
    spec={id:`catalog-${pattern.id}`,nameJa:pattern.type?.ja||'直通',
      nameKo:serviceNameKo||'직통',nameEn:pattern.type?.en||'Through Service',routeSegments,boundarySnapToleranceKm:1.2,
      boundaryStationAliases:shinjuku?[['station-003700','station-1130208']]:[]},
    through=buildThroughServiceRoute(spec,id=>globalThis.TRT_JP_TRACKS?.[id.slice(5)]||builtin.find(route=>route.id===id));
  return applyService(through);
}
function resolveOperatingChoice(choice,route,options){
  const result=resolveOperatingChoiceBase(choice,route,options);
  return applyJapanServicePaint(result,route,choice);
}
// Apply presentation color to the exact selected service, not to the physical
// track catalog. A game re-selects its service by ID from route.services.
function applyJapanServicePaint(result,route,choice){
  if(!result?.route||!result.service)return result;
  const paint=route?.countryId==='jp'?jpChoicePaint(route,choice,result.service):nonJapanDualServicePaint(route,choice,result.service);
  if(!paint.color)return result;
  const service={...result.service,color:paint.color,...(paint.color2?{color2:paint.color2,colorShape:paint.colorShape}:{color2:''})};
  const existing=Array.isArray(result.route.services)?result.route.services:[];
  const services=existing.some(s=>s.id===service.id)
    ?existing.map(s=>s.id===service.id?service:s):[...existing,service];
  return {...result,service,route:{...result.route,serviceColor:paint.color,serviceColor2:paint.color2||'',serviceColorShape:paint.colorShape,services}};
}
function resolveOperatingChoiceBase(choice,route,{preview=false}={}){
  if(!choice||!route)throw new Error('운행계통 선택 정보가 없습니다.');
  // All Japanese railway categories share this conservative physical fallback.
  if(route.countryId==='jp'&&japaneseChoiceCanReuseTrack(choice))
    route=japaneseReusablePhysicalRoute(route)||route;
  if(choice.kind==='chuncheonGame')return resolveChuncheonGame(choice,route);
  if(choice.kind==='gtxSouth')return globalThis.TRT_GTX_A_SOUTH.resolve(choice,route);if(choice.kind==='france')return resolveFranceChoice(choice,route);if(choice.kind==='uk')return resolveUKChoice(choice,route);if(choice.kind==='thailand')return resolveThailandChoice(choice,route);if(choice.kind==='taiwan')return resolveTaiwanChoice(choice,route);
  if(choice.kind==='hongKongLine')return resolveHongKongLineChoice(choice,route);
  if(choice.kind==='hongKongTram')return resolveHongKongTramChoice(choice,route);
  if(choice.kind==='hongKong'){const reason=hongKongRouteBlockReason(route);if(reason)throw new Error(reason);return{route,service:route.services[0],direction:'forward',pattern:null,trainType:null,destinationStationId:route.stations.at(-1)?.id,trainTypeContexts:[]}}
  if(choice.kind==='koreanGameService'){const actual=choice.sourceRouteId?(builtin.find(r=>r.id===choice.sourceRouteId)||route):route;if(!actual||actual.lazy||actual.stations?.length<2||actual.geometryReady!==true||actual.services?.length<1)throw Error('선택한 한국 운행 경로의 선로·역 목록을 아직 불러오지 못했습니다.');if(actual.stations[0].id!==choice.originId||actual.stations.at(-1).id!==choice.destinationId)throw Error('출발·종착역 불일치');return{route:actual,service:actual.services[0],direction:'forward',pattern:null,trainType:null,destinationStationId:actual.stations.at(-1).id,trainTypeContexts:[]}}
  if(choice.kind==='nex')return resolveNexOperatingChoice(route,choice);
  if(choice.kind==='famousExpress')return resolveFamousLimitedExpressChoice(route,choice);
  if(route.countryId==='kr'&&route.schemaVersion===2)return resolveKoreanVerifiedChoice(choice,route);
  if(choice.kind==='koreanFamilyService')return resolveKoreanFamilyService(choice,id=>builtin.find(item=>item.id===id));
  if(choice.kind==='catalog')return buildCatalogResolved(choice);
  if(choice.kind==='trainService'){
    const stopNames=new Set((choice.branchStops||[]).map(String));
    const branchStations=(route.stations||[]).filter(station=>stopNames.has(String(station.ja))||stopNames.has(String(station.ko)));
    const stops=branchStations.length>=2?branchStations.map(station=>station.id):(route.stations||[]).map(station=>station.id);
    if(stops.length<2)throw new Error('운행 가능한 정차역이 부족합니다.');
    const service={id:choice.trainServiceBranchId||choice.trainServiceId||'train-service',nameJa:choice.patternName?.ja||'',nameKo:choice.patternName?.ko||'열차 서비스',nameEn:choice.patternName?.en||'',stops,...(/^#[0-9a-f]{6}$/i.test(choice.serviceColor||'')?{color:choice.serviceColor.toUpperCase()}:{})};
    const color=choice.serviceColor||service.color||'';
    // withServiceColor is private to service-route-resolver.js. This branch
    // must not call an undefined helper when a color is supplied.
    const themed=/^#[0-9a-f]{6}$/i.test(color)?{...route,serviceColor:color.toUpperCase()}:route;
    const resolvedRoute={...themed,services:[service]};
    return{route:resolvedRoute,service,direction:'forward',pattern:null,trainType:null,destinationStationId:choice.destinationId,trainTypeContexts:[]};
  }
  if(choice.kind==='through'){
    const spec=(globalThis.TRT_RAIL_SYSTEM?.throughServices||[]).find(item=>item.id===choice.throughSpecId);
    if(!spec)throw new Error('직통운행 정의를 찾을 수 없습니다.');
    const throughRoute=buildThroughRoute(spec,choice.direction);
    if(!throughRoute||!Array.isArray(throughRoute.stations)||throughRoute.stations.length<2)throw new Error('직통운행 경로를 만들 수 없습니다.');
    const service={id:'local',nameJa:spec?.nameJa||'直通',nameKo:spec?.nameKo||'직통',nameEn:spec?.nameEn||'Through',stops:throughRoute.stations.map(station=>station.id)};
    return{route:{...throughRoute,services:[service]},service,direction:'forward',pattern:null,trainType:choice.trainType,destinationStationId:throughRoute.stations.at(-1)?.id||null,trainTypeContexts:[]};
  }
  if(choice.journeyId)return resolveServiceJourney({baseRoute:route,journeyId:choice.journeyId,getRoute:id=>builtin.find(item=>item.id===id)});
  if(choice.patternId)return resolveServiceSelection({baseRoute:route,servicePatternId:choice.patternId,directionId:choice.direction||'forward',getRoute:id=>builtin.find(item=>item.id===id)});
  return resolveServiceSelection({baseRoute:route,legacyServiceId:choice.legacyServiceId||'local',directionId:choice.direction||'forward',getRoute:id=>builtin.find(item=>item.id===id)});
}
function operatingChoiceStatus(choice,route){
  // Display and availability are independent. Never silently remove a listed
  // Japanese operating pattern merely because assembling its tracks failed.
  if(choice.catalogUnavailableReason)return{playable:false,reason:choice.catalogUnavailableReason};
  // A displayable JR physical card is not a playable train when its track is discontinuous.
  if((choice.kind!=='catalog'&&route?.geometryReady===false&&!(route?.countryId==='jp'&&route.id==='line-hanshin-kobe-kosoku'&&Array.isArray(route.missingSegments)&&route.missingSegments.length>0))||(choice.kind!=='catalog'&&route?.playable===false)){
    if(!japaneseChoiceCanReuseTrack(choice)||!japaneseReusablePhysicalRoute(route))
      return{playable:false,reason:'실제 선로가 연결되지 않았거나 선형 검증이 완료되지 않았습니다.'};
  }
  try{
    const resolved=resolveOperatingChoice(choice,route,{preview:true}),resolvedRoute=resolved?.route;
    if(!resolvedRoute||!Array.isArray(resolvedRoute.stations)||resolvedRoute.stations.length<2)
      return{playable:false,reason:'운행 경로의 역 정보가 부족합니다.'};
    const service=resolved?.service;
    if(service?.stops?.length){
      const ids=new Set(resolvedRoute.stations.map(station=>String(station.id)));
      if(service.stops.some(id=>!ids.has(String(id))))
        return{playable:false,reason:'정차역과 실제 선로의 연결이 일치하지 않습니다.'};
    }
    return{playable:true,reason:''};
  }catch(error){
    return{playable:false,reason:String(error?.message||'노선 선형 검증 실패')};
  }
}
function operatingChoicePlayable(choice,route){return operatingChoiceStatus(choice,route).playable}
function koreanGameRouteChoice(route){if(!route||route.countryId!=='kr'||!/^kr-service-\d+$/.test(route.id)||route.lazy||route.stations?.length<2)return[];const a=route.stations[0],b=route.stations.at(-1);return[{kind:'koreanGameService',id:route.id,sourceRouteId:route.id,originId:a.id,destinationId:b.id,originNames:a,destinationNames:b,patternName:{ko:route.passengerLineName||route.line?.ko||'한국 철도'},patternId:route.passengerLineId||route.id,direction:'forward',legacyServiceId:route.services?.[0]?.id||route.sourceServiceId}]}
function actualOperatingChoices(route){if(route?.countryId==='fr'&&route.category!=='custom')return franceOperatingChoices(route);if(route?.countryId==='uk'&&route.category!=='custom')return ukOperatingChoices(route);if(route?.countryId==='th'&&route.category!=='custom')return thailandOperatingChoices(route);
  if(route?.countryId==='tw'&&route.category!=='custom')return taiwanOperatingChoices(route);
  if(route?.countryId==='kr'&&/^kr-service-\d+$/.test(route.id))return koreanGameRouteChoice(route);
  if(route?.countryId==='hk'){if(hongKongRouteBlockReason(route)||!route.stations?.length)return[];const first=route.stations[0],last=route.stations.at(-1);return[{kind:'hongKong',id:route.id,originId:first.id,destinationId:last.id,originNames:first,destinationNames:last,patternName:route.line,direction:'forward',legacyServiceId:route.services[0]?.id}]}
  // N'EX requires separate Ofuna/Shinjuku paths: never offer legacy chained local/fallback choices.
  if(route?.id==='line-11328')return nexOperatingChoices(route);
  if(route?.famousExpress)return famousLimitedExpressChoices(route);
  if(route?.countryId==='kr'&&route.schemaVersion===2)return [...chuncheonGameChoices(route),...koreanVerifiedChoices(route),...(globalThis.TRT_GTX_A_SOUTH?.choices(route)||[])];
  const journeys=serviceJourneysForRoute(route?.id),patterns=servicePatternsForRoute(route?.id),stationMap=new Map((route?.stations||[]).map(station=>[String(station.id),station])),choices=[],seen=new Set;
  const add=choice=>{const key=[choice.kind==='catalog'?choice.id:(choice.kind||''),choice.patternId||'',choice.journeyId||'',choice.throughSpecId||'',choice.legacyServiceId||'',choice.originId,choice.destinationId,choice.trainType?.id||'',choice.direction||''].join('::');if(!seen.has(key)){seen.add(key);choices.push(choice)}};
  for(const item of journeys)add({kind:'journey',id:`journey:${item.id}`,originId:String(item.originStationId),destinationId:String(item.destinationStationId),originNames:stationMap.get(String(item.originStationId))||item.originNames,destinationNames:stationMap.get(String(item.destinationStationId))||item.destinationNames,trainType:trainTypeFor(item.trainTypeId),journeyId:item.id,patternId:item.servicePatternId||null,patternName:item.names||null,throughServiceId:item.throughServiceId||null,direction:item.directionId||'forward'});
  for(const item of patterns){
    if(!item.originStationId||!item.destinationStationId)continue;
    const duplicate=choices.some(choice=>choice.patternId===item.id&&choice.originId===String(item.originStationId)&&choice.destinationId===String(item.destinationStationId)&&choice.trainType?.id===item.trainTypeId);
    if(duplicate)continue;
    const type=trainTypeFor(item.trainTypeId),origin=stationMap.get(String(item.originStationId))||{ko:item.originStationId},destination=stationMap.get(String(item.destinationStationId))||{ko:(item.names?.ko||'').match(/([^\s]+)행$/)?.[1]||item.destinationStationId};
    add({kind:'pattern',id:`pattern:${item.id}`,originId:String(item.originStationId),destinationId:String(item.destinationStationId),originNames:origin,destinationNames:destination,trainType:type,journeyId:null,patternId:item.id,patternName:item.names||null,throughServiceId:item.throughServiceId||null,direction:item.directionId||'forward'})
  }
  // Do not merge the TrainLCD nationwide physical-track catalog into a
  // curated Shonan-Shinjuku selector. N'EX is a different limited express.
  if(route?.countryId==='jp'&&route.id==='line-11333')
    return [...choices.filter(choice=>choice.kind==='legacy'&&choice.legacyServiceId==='local'),...choices.filter(choice=>choice.kind==='journey'&&
      choice.patternId?.startsWith('jr-shonan-')&&choice.throughServiceId?.startsWith('jr-shonan-'))]
      .sort((a,b)=>(b.trainType?.priority||0)-(a.trainType?.priority||0)||
        journeyLabel(a.destinationNames).localeCompare(journeyLabel(b.destinationNames),'ko'));
  // Curated Ueno–Tokyo journeys must never inherit the unrelated nationwide
  // TrainLCD catalog (including Hitachi, Tokiwa and Narita Express).
  if(route?.countryId==='jp'&&route.id==='line-11343')
    return [...choices.filter(choice=>choice.kind==='legacy'&&choice.legacyServiceId==='local'),...choices.filter(choice=>choice.kind==='journey'&&
      choice.patternId?.startsWith('jr-ueno-')&&choice.throughServiceId?.startsWith('jr-ueno-'))]
      .sort((a,b)=>(b.trainType?.priority||0)-(a.trainType?.priority||0)||
        journeyLabel(a.destinationNames).localeCompare(journeyLabel(b.destinationNames),'ko'));
  const physicalLocal=route?.countryId==='jp'&&['line-11327','line-11106','line-hanshin-kobe-kosoku'].includes(route.id)?japaneseReusablePhysicalRoute(route):null;
  for(const service of physicalLocal?.services||route?.services||[]){
    // Famous trains have dedicated cards: do not duplicate Skyliner inside the ordinary airport line.
    if(route?.id==='line-23006'&&service?.id==='skyliner')continue;
    if(!service?.id)continue;
    const binding=globalThis.TRT_NATIONWIDE_SERVICE_CATALOG?.cards?.[route.id];
    if(binding?.replaceService===service.id&&binding.ids.every(id=>globalThis.TRT_NATIONWIDE_SERVICE_CATALOG.lines[binding.code]?.patterns.some(p=>p.id===id)))continue;
    const stopIds=(service.stops||service.stopStationIds||[]).map(String),serviceStations=stopIds.map(id=>stationMap.get(id)).filter(Boolean);
    const first=serviceStations[0]||route.stations?.[0],last=serviceStations.at(-1)||route.stations?.at(-1);if(!first||!last||String(first.id)===String(last.id))continue;
    const serviceName={ko:service.nameKo||service.names?.ko||'각역정차',ja:service.nameJa||service.names?.ja||'',en:service.nameEn||service.names?.en||''};
    add({kind:'legacy',id:`service:${service.id}:forward`,originId:String(first.id),destinationId:String(last.id),originNames:first,destinationNames:last,trainType:null,journeyId:null,patternId:null,patternName:serviceName,throughServiceId:service.throughServiceId||null,legacyServiceId:service.id,serviceColor:service.color,serviceColor2:service.color2,serviceColorShape:service.colorShape,direction:'forward'});
    if(route.countryId!=='kr'||route.directions?.some(d=>d.id==='reverse'))if(!route.oneWay)add({kind:'legacy',id:`service:${service.id}:reverse`,originId:String(last.id),destinationId:String(first.id),originNames:last,destinationNames:first,trainType:null,journeyId:null,patternId:null,patternName:serviceName,throughServiceId:service.throughServiceId||null,legacyServiceId:service.id,serviceColor:service.color,serviceColor2:service.color2,serviceColorShape:service.colorShape,direction:'reverse'})
  }
  const throughSpecs=(globalThis.TRT_RAIL_SYSTEM?.throughServices||[]).filter(spec=>(spec.participatingLineIds||throughRouteIds(spec)).includes(route?.id));
  for(const spec of throughSpecs)for(const direction of ['forward','reverse']){
    if(spec.id?.startsWith('jr-ueno-')&&route?.id!=='line-11343')continue;
    // Verified Shonan-Shinjuku service journeys supersede untyped generic through-service choices.
    if(route?.id==='line-11333'&&patterns.some(item=>item.throughServiceId===spec.id))continue;
    const configs=spec.directionVariants?.[direction];if(!configs?.length)continue;
    const first=configs[0],last=configs.at(-1),originName=first.startStationJa||first.startStationId||'',destinationName=last.endStationJa||last.endStationId||'';
    add({kind:'through',id:`through:${spec.id}:${direction}`,originId:`through:${spec.id}:${direction}:origin`,destinationId:`through:${spec.id}:${direction}:destination`,originNames:{ja:originName,ko:originName},destinationNames:{ja:destinationName,ko:destinationName},trainType:trainTypeFor('through-regular'),journeyId:null,patternId:null,patternName:{ja:spec.nameJa,ko:spec.nameKo,en:spec.nameEn},throughServiceId:spec.id,throughSpecId:spec.id,direction})
  }
  for(const service of globalThis.TRT_RAIL_SYSTEM?.trainServices||[]){
    if(service.routeId!==route?.id)continue;
    for(const branch of service.branches||[]){
      const firstName=branch.stops?.[0]||route.stations?.[0]?.ja||'',lastName=branch.destinationJa||branch.stops?.at(-1)||route.stations?.at(-1)?.ja||'';
      const branchNames=branch.names||{};
      add({kind:'trainService',id:`train-service:${service.id}:${branch.id}`,originId:`train-service:${service.id}:${branch.id}:origin`,destinationId:`train-service:${service.id}:${branch.id}:destination`,originNames:{ja:firstName,ko:firstName},destinationNames:{ja:lastName,ko:branch.destinationKo||lastName},trainType:null,journeyId:null,patternId:null,patternName:{ja:branchNames.ja||branch.nameJa||service.nameJa,ko:branchNames.ko||branch.nameKo||service.nameKo,en:branchNames.en||branch.nameEn||service.nameEn},serviceColor:branch.color||service.color||'',throughServiceId:null,trainServiceId:service.id,trainServiceBranchId:branch.id,branchStops:branch.stops||[],direction:'forward'})
    }
  }
  const catalogLine=nationwideCatalogLine(route);if(catalogLine)for(const pattern of catalogLine.data.patterns||[]){if(pattern.lastService)continue; // Retain historical records outside the active timetable.
    const variants=pattern.directions?pattern.directions.map(d=>d==='reverse'):Number(pattern.type?.direction||0)===0?[false,true]:[false];for(const reverse of variants){const choice=catalogPatternChoice(route,pattern,reverse,catalogLine.code);if(!choice)continue;add(choice)}}
  if(route.countryId==='kr')choices.splice(0,choices.length,...choices.filter(choice=>(route.category==='custom'||route.directions?.some(d=>d.id===choice.direction))&&operatingChoicePlayable(choice,route)));
  if(choices.length)return choices.sort((a,b)=>(b.trainType?.priority||0)-(a.trainType?.priority||0)||journeyLabel(a.destinationNames).localeCompare(journeyLabel(b.destinationNames),'ko'));
  const stations=route?.stations||[];if(stations.length<2)return[];
  const first=stations[0],last=stations.at(-1);
  return[
    {kind:'fallback',id:'fallback:forward',originId:String(first.id),destinationId:String(last.id),originNames:first,destinationNames:last,trainType:null,journeyId:null,patternId:null,patternName:{ko:'각역정차'},throughServiceId:null,direction:'forward'},
    {kind:'fallback',id:'fallback:reverse',originId:String(last.id),destinationId:String(first.id),originNames:last,destinationNames:first,trainType:null,journeyId:null,patternId:null,patternName:{ko:'각역정차'},throughServiceId:null,direction:'reverse'}
  ].filter(choice=>route.countryId!=='kr'||route.category==='custom'||route.directions?.some(d=>d.id===choice.direction))
}
function operatingPatternKey(choice){if(choice.kind==='uk'||choice.kind==='france')return choice.patternId;if(choice.kind==='thailand')return choice.thailandFamily;
  if(choice.kind==='hongKongLine')return choice.lineGroup;
  if(choice.kind==='hongKongTram')return choice.tramGroup;
  if(choice.kind==='koreanGameService')return 'kr-line:'+String(choice.patternId||choice.sourceRouteId);
  if(choice.kind==='journey'&&choice.patternId?.startsWith('jr-ueno-'))
    return 'ueno:'+choice.throughServiceId;

  // Evidence-backed Japanese express patterns share one type card for both directions.
  if(selected?.countryId==='jp'&&/^jp-extra-\d+-.+-(?:forward|reverse)$/.test(String(choice.patternId||'')))
    return String(choice.patternId).replace(/-(?:forward|reverse)$/,'');

  // Display opposite directions as one service family.
  if(choice.kind==='journey'&&choice.patternId?.startsWith('jr-shonan-'))
    return 'shonan:'+choice.throughServiceId+':'+(choice.trainType?.id||'');
return String(choice.line1PatternKey||choice.sourceRouteId||choice.patternId||choice.legacyServiceId||journeyLabel(choice.patternName)||'default')}
function operatingPatternLabel(choice){if(choice.kind==='uk'||choice.kind==='france')return choice.patternName.ko;if(choice.kind==='thailand')return thailandNameText(choice.patternName,'services');if(choice.kind==='taiwan')return getTaiwanDisplayNames(choice.patternName).ko;
  if(choice.kind==='hongKongLine')return choice.lineGroupLabel;
  if(choice.kind==='hongKongTram')return choice.tramGroupLabel;
  if(choice.kind==='journey'&&choice.patternId?.startsWith('jr-ueno-')){
    const uenoNames={
      'jr-ueno-utsunomiya-odawara':'우츠노미야선 ↔ 도카이도선 · 우츠노미야~오다와라',
      'jr-ueno-koganei-atami':'우츠노미야선 ↔ 도카이도선 · 코가네이~아타미',
      'jr-ueno-takasaki-atami':'타카사키선 ↔ 도카이도선 · 타카사키~아타미',
      'jr-ueno-kagohara-odawara':'타카사키선 ↔ 도카이도선 · 카고하라~오다와라',
      'jr-ueno-joban-tsuchiura-local':'조반선 ↔ 시나가와 · 츠치우라~시나가와 보통',
      'jr-ueno-joban-toride-rapid':'조반선 ↔ 시나가와 · 도리데~시나가와 쾌속',
      'jr-ueno-joban-tsuchiura-special-rapid':'조반선 ↔ 시나가와 · 시나가와→츠치우라 특별쾌속',
      'jr-ueno-joban-mito-local':'조반선 ↔ 시나가와 · 미토~시나가와 보통',
      'jr-ueno-joban-katsuta-local':'조반선 ↔ 시나가와 · 카츠타~시나가와 보통',
      'jr-ueno-joban-takahagi-local':'조반선 ↔ 시나가와 · 타카하기~시나가와 보통'
    };
    return uenoNames[choice.throughServiceId]||'우에노도쿄라인 · 보통';
  }

  if(choice.kind==='journey'&&choice.patternId?.startsWith('jr-shonan-')){
    const shonanNames={
      'jr-shonan-utsunomiya-yokosuka':'우츠노미야선 ↔ 요코스카선',
      'jr-shonan-takasaki-tokaido':'타카사키선 ↔ 도카이도선',
      'jr-shonan-koganei-zushi':'코가네이 ↔ 즈시',
      'jr-shonan-kagohara-hiratsuka':'카고하라 ↔ 히라쓰카'
    };
    return (shonanNames[choice.throughServiceId]||'쇼난신주쿠라인')+' · '+journeyLabel(choice.trainType);
  }

  if(choice.kind==='koreanFamilyService')return koreanRouteDisplayText(journeyLabel(choice.patternName),selected);
  const route=choice.sourceRouteId?(builtin.find(item=>item.id===choice.sourceRouteId)||routes.find(item=>item.id===choice.sourceRouteId)):selected;
  const seoulLine2={"kr-metro-2":'본선 순환',"kr-metro-2-section-2":'성수지선',"kr-metro-2-section-3":'신정지선'};
  if(route?.passengerLineId==='kr-passenger-metro-2'&&seoulLine2[route.id])return seoulLine2[route.id];
  if(route?.integratedLine1===true)return route.line1Service?.patternName||'1호선 일반';
  const section=String(route?.line?.ko||'').match(/\(([^)]+)\)/)?.[1];
  // A Japanese physical section is not an operating service name. In
  // particular, San'in's Yonago–Masuda section includes both Local and
  // named limited expresses; give each its own real title.
  if(route?.countryId==='jp'&&section)
    return koreanRouteDisplayText(journeyLabel(choice.patternName)||journeyLabel(choice.trainType)||'기본 운행계통',route);
  if(route?.operatingPatternName)return koreanRouteDisplayText(journeyLabel(route.operatingPatternName),route);
  return koreanRouteDisplayText(section?`${section.replace('~',' ↔ ')} 운행`:journeyLabel(choice.patternName)||journeyLabel(choice.trainType)||'기본 운행계통',route)
}
function operatingDirectionLabel(choice){if(choice.kind==='uk'&&choice.directionLabel)return choice.directionLabel;if(choice.kind==='thailand')return thailandNameText(choice.originNames)+' → '+thailandNameText(choice.destinationNames)+(choice.trainNumbers?.length?' · '+choice.trainNumbers.join(', ')+'호':'');if(choice.kind==='taiwan')return taiwanDirectionNames(choice).ko+(choice.patternName?.zh?.includes('時針')?' · '+getTaiwanDisplayNames(choice.patternName).ko:'');
  if(choice.line1UiDirection)return choice.line1UiDirection==='up'?'상행':'하행';
  if(choice.sourceRouteId==='kr-metro-2')return choice.direction==='reverse'?'내선순환':'외선순환';
  const origin=journeyStationDisplayName(choice.originNames),destination=journeyStationDisplayName(choice.destinationNames);
  if(choice.line1PatternKey&&origin&&destination&&origin!==destination){const source=choice.sourceRouteId?(builtin.find(r=>r.id===choice.sourceRouteId)||routes.find(r=>r.id===choice.sourceRouteId)):selected;return `${origin} → ${destination}${source?.line1Service?.evidenceStatus==='operator-service-confirmed'?' · 운행 확인':' · 시간표 확인 필요'}`}
  if(origin&&destination&&origin!==destination)return`${origin} → ${destination}${choice.simulatedReverse?' · 게임용 역방향(시간표 미검증)':''}`;
  return choice.direction==='reverse'?'역방향':'정방향'
}
function configureJourneyPicker(){
  const preserveChoiceId=arguments[0]||'';
  // Source of truth remains the real operating choice objects and the original
  // select IDs, so the game receives exactly the same journey/direction/route.
  const display=value=>{if(selected?.countryId==='tw')return getTaiwanDisplayNames(value).ko;const name=journeyLabel(value);return typeof koreanStationDisplayName==='function'&&selected?.countryId==='kr'?koreanStationDisplayName(name,'kr',selected):name};
  const picker=$('#journey-picker'),pattern=$('#journey-pattern'),directionPicker=$('#journey-direction'),origin=$('#journey-origin'),destination=$('#journey-destination'),summary=$('#journey-summary'),direction=$('#service-direction'),submit=$('#setup-form button[type="submit"]'),choices=koreaFamilyChoices||actualOperatingChoices(selected);
  const patternCards=$('#operating-pattern-cards'),directionCards=$('#operating-direction-cards'),journeyGrid=$('#operating-journey-grid'),search=$('#operating-service-search'),more=$('#operating-more'),count=$('#operating-available-count'),journeyCount=$('#operating-journey-count'),selectedCard=$('#operating-selected');
  if(!picker||!pattern||!directionPicker||!origin||!destination)return;
  const japan=selected?.countryId==='jp';
  const koreanSurface=selected?.countryId==='kr'&&['bus','village_bus','express_bus','brt','river_bus'].includes(selected.mode);
  const serviceSwatches=new Map();
  function serviceSwatchPaint(choice){
    if(!choice)return {};
    if(!serviceSwatches.has(choice)){
      const source=choice.sourceRouteId?(builtin.find(r=>r.id===choice.sourceRouteId)||routes.find(r=>r.id===choice.sourceRouteId)||selected):selected;
      serviceSwatches.set(choice,japan?jpChoicePaint(source,choice):nonJapanDualServicePaint(source,choice));
    }
    return serviceSwatches.get(choice);
  }
  function serviceSwatchColor(choice){return serviceSwatchPaint(choice).color||''}
  function serviceSwatch(choice){
    const {color,color2}=serviceSwatchPaint(choice);
    return color?' data-jp-service-color="'+color+'"'+(color2?' data-service-color2="'+color2+'"':'')+' style="--jp-service-color:'+color+(color2?';--service-color2:'+color2:'')+'"':'';
  }
  function updateSelectedServiceSwatch(choice){
    if(!selectedCard)return;
    const {color,color2}=serviceSwatchPaint(choice);
    if(color){
      selectedCard.setAttribute('data-jp-service-color',color);
      selectedCard.style.setProperty('--jp-service-color',color);
    }else{
      selectedCard.removeAttribute('data-jp-service-color');
      selectedCard.style.removeProperty('--jp-service-color');
    }
    if(color2){selectedCard.setAttribute('data-service-color2',color2);selectedCard.style.setProperty('--service-color2',color2)}
    else{selectedCard.removeAttribute('data-service-color2');selectedCard.style.removeProperty('--service-color2')}
  }
  const statusById=new Map(japan?choices.map(choice=>[choice.id,operatingChoiceStatus(choice,selected)]):[]);
  const statusOf=choice=>statusById.get(choice?.id)||{playable:true,reason:''};
  const directionKey=choice=>String(choice.line1UiDirection||choice.direction||'forward');
  const isLocalChoice=choice=>{
    if(!choice||choice.throughServiceId||choice.throughSpecId||['through','koreanFamilyService'].includes(choice.kind))return false;
    if(choice.kind==='fallback'||choice.kind==='legacy'&&choice.legacyServiceId==='local')return true;
    const title=[journeyLabel(choice.patternName),journeyLabel(choice.trainType),choice.trainType?.names?.en||''].filter(Boolean).join(' ');
    return /각역정차|각역 정차|(^|[\s·(])보통(?:열차)?($|[\s·)])|各駅停車|普通|(^|[\s·(])local($|[\s·)])/i.test(title);
  };
  const preferred=items=>items.find(choice=>isLocalChoice(choice)&&statusOf(choice).playable)||items.find(choice=>statusOf(choice).playable)||items[0];
  const patternGroups=[...new Map(choices.map(choice=>[operatingPatternKey(choice),choice])).entries()];
  const patternChoices=()=>choices.filter(choice=>operatingPatternKey(choice)===pattern.value);
  const japaneseSection=japan?(String(selected?.line?.ko||'').match(/\(([^)]+)\)/)?.[1]||''):'';
  const titleCounts=new Map();
  if(japan)for(const [,choice] of patternGroups){
    const title=operatingPatternLabel(choice);
    titleCounts.set(title,(titleCounts.get(title)||0)+1);
  }
  // Keep the existing service-group IDs, and retain all their directional
  // choices. Describe actual origin/destination pairs, not the physical
  // section boundary: through trains can have endpoints outside that section.
  const endpointPairs=items=>{
    const pairs=new Map();
    for(const choice of [...items.filter(item=>directionKey(item)==='forward'),...items.filter(item=>directionKey(item)!=='forward')]){
      const from=display(choice.originNames),to=display(choice.destinationNames);
      if(!from||!to||from===to)continue;
      const key=JSON.stringify([from,to].sort());
      if(!pairs.has(key))pairs.set(key,{from,to,both:false});
      else{
        const pair=pairs.get(key);
        if(pair.from===to&&pair.to===from)pair.both=true;
      }
    }
    return [...pairs.values()].map(pair=>pair.from+(pair.both?' ↔ ':' → ')+pair.to);
  };
  const needsEndpointCaption=choice=>japan&&(japaneseSection||(titleCounts.get(operatingPatternLabel(choice))||0)>1);
  const patternEndpointCaption=(choice,list)=>{
    if(!needsEndpointCaption(choice))return {short:'',full:''};
    const pairs=endpointPairs(list),full=pairs.join(' / ');
    // Distinct groups with the same heading show their complete endpoints.
    // Avoid enormous cards for a single group with many short turns; all
    // ranges remain selectable, searchable and available in the tooltip.
    const duplicate=(titleCounts.get(operatingPatternLabel(choice))||0)>1;
    const short=duplicate||pairs.length<=2?full:pairs.slice(0,2).join(' / ')+' 외 '+(pairs.length-2)+'개 경로';
    return {short,full};
  };
  let visibleLimit=24,activeSearch='';
  picker.hidden=false;
  if(!choices.length){
    if(summary)summary.textContent='등록된 운행계통이 없습니다. 해당 노선 데이터를 확인해 주세요.';
    if(patternCards)patternCards.innerHTML='<p class="operating-empty">선택 가능한 운행계통 데이터가 없습니다.</p>';
    if(directionCards)directionCards.replaceChildren();
    if(journeyGrid)journeyGrid.replaceChildren();
    destination.replaceChildren();if(submit)submit.disabled=true;
    updateSelectedServiceSwatch(null);
    return;
  }
  if(count){const ready=choices.filter(choice=>statusOf(choice).playable).length;count.textContent='등록 '+choices.length+'개 · 운행 가능 '+ready+'개';}
  pattern.innerHTML=patternGroups.map(([key,choice])=>{
    const title=operatingPatternLabel(choice),duplicate=japan&&(titleCounts.get(title)||0)>1;
    const caption=duplicate?patternEndpointCaption(choice,choices.filter(item=>operatingPatternKey(item)===key)).full:'';
    return '<option value="'+escapeHtml(key)+'">'+escapeHtml([title,caption].filter(Boolean).join(' · '))+'</option>';
  }).join('');
  const trainNumbers=choice=>japan?(choice.catalogPattern?.trains?.[choice.direction]||[]).map(ref=>ref.includes(':')?ref.split(':')[1]:ref.match(/\d+$/)?.[0]+'호').filter(Boolean).join(' · '):'';
  const searchText=choice=>[operatingPatternLabel(choice),trainNumbers(choice),choice.catalogPattern?.type?.en,operatingDirectionLabel(choice),display(choice.originNames),display(choice.destinationNames),journeyLabel(choice.trainType),selected?.countryId==='tw'?taiwanNameText(choice.originNames,{english:true}):'',selected?.countryId==='tw'?taiwanNameText(choice.destinationNames,{english:true}):''].join(' ').toLowerCase();
  const matchesSearch=choice=>!activeSearch||searchText(choice).includes(activeSearch);
  const renderPatterns=()=>{
    if(!patternCards)return;
    const matched=patternGroups.filter(([key])=>!activeSearch||choices.some(choice=>operatingPatternKey(choice)===key&&matchesSearch(choice)));
    patternCards.innerHTML=matched.map(([key,choice],i)=>{
      const list=choices.filter(item=>operatingPatternKey(item)===key);
      const available=list.filter(item=>statusOf(item).playable).length;
      const active=pattern.value===key;
      const type=journeyLabel(choice.trainType)||'',caption=patternEndpointCaption(choice,list);
      const meta=[type,caption.short,list.length+'개 운행 구간'].filter(Boolean).join(' · ');
      const {color:swatchColor,color2:swatchColor2}=serviceSwatchPaint(active?(list.find(item=>item.id===destination.value)||choice):choice),swatchAttr=swatchColor?' data-jp-service-color="'+swatchColor+'"'+(swatchColor2?' data-service-color2="'+swatchColor2+'"':''):'';
      return '<button type="button" class="operating-pattern-card'+(active?' is-active':'')+'" data-operating-pattern="'+escapeHtml(key)+'" aria-pressed="'+active+'"'+swatchAttr+' style="--pattern-index:'+i+(swatchColor?';--jp-service-color:'+swatchColor:'')+(swatchColor2?';--service-color2:'+swatchColor2:'')+'"><span class="operating-pattern-card-top"><span class="operating-pattern-index">'+String(i+1).padStart(2,'0')+'</span><span class="operating-pattern-state '+(available?'is-ready':'is-unavailable')+'">'+(available?'운행 가능':'선로 미검증')+'</span></span><strong>'+escapeHtml(operatingPatternLabel(choice))+'</strong><span class="operating-pattern-meta"'+(caption.full?' title="'+escapeHtml(caption.full)+'"':'')+'>'+escapeHtml(meta)+'</span></button>';
    }).join('')||'<p class="operating-empty">해당 검색어에 맞는 운행계통이 없습니다.</p>';
  };
  const renderDirectionButtons=()=>{
    if(!directionCards)return;
    const groups=[...new Map(patternChoices().map(choice=>[directionKey(choice),choice])).entries()];
    directionCards.innerHTML=groups.map(([key,choice])=>{
      const active=directionPicker.value===key;
      return '<button type="button" class="operating-direction-card'+(active?' is-active':'')+'" data-operating-direction="'+escapeHtml(key)+'" aria-pressed="'+active+'"><span class="direction-track-icon" aria-hidden="true">⇄</span><span>'+escapeHtml(operatingDirectionLabel(choice))+'</span><span class="direction-check" aria-hidden="true">'+(active?'✓':'')+'</span></button>';
    }).join('');
  };
  const renderJourneys=()=>{
    if(!journeyGrid)return;
    const all=patternChoices().filter(choice=>directionKey(choice)===directionPicker.value);
    const matched=all.filter(matchesSearch);
    const shown=matched.slice(0,visibleLimit);
    journeyGrid.innerHTML=shown.map((choice,i)=>{
      const ready=statusOf(choice).playable,active=destination.value===choice.id;
      const originName=display(choice.originNames),destName=display(choice.destinationNames);
      const type=[journeyLabel(choice.trainType)||(japan?operatingPatternLabel(choice):''),trainNumbers(choice)].filter(Boolean).join(' · '),
        through=Boolean(choice.throughServiceId);
      return '<button type="button" class="operating-journey-card'+(active?' is-active':'')+(ready?'':' is-unavailable')+'" data-operating-journey="'+escapeHtml(choice.id)+'" aria-pressed="'+active+'"'+(!ready?' title="'+escapeHtml(statusOf(choice).reason||'운행 불가')+'"':'')+serviceSwatch(choice)+(japan?' aria-label="'+escapeHtml((type||'각역정차')+' | '+originName+' → '+destName)+'"':'')+'><span class="journey-card-top"><span class="journey-card-number">'+String(i+1).padStart(2,'0')+'</span><span class="journey-card-status '+(ready?'ready':'blocked')+'">'+(ready?'● 운행 가능':'● 미검증')+'</span></span><span class="journey-card-stations"><strong>'+escapeHtml(originName)+'</strong><span aria-hidden="true" class="journey-arrow">→</span><strong>'+escapeHtml(destName)+'</strong></span><span class="journey-card-meta">'+escapeHtml(type||(choice.kind==='taiwan'?operatingPatternLabel(choice):koreanSurface?'모든 정차지':'각역정차'))+(through?' · 직통 운행':'')+'</span>'+(active?'<span class="journey-selected-mark">선택됨 ✓</span>':'')+'</button>';
    }).join('')||'<p class="operating-empty">해당 계통에서 조건에 맞는 운행 구간이 없습니다. 검색어를 지우거나 다른 계통을 선택하세요.</p>';
    if(journeyCount)journeyCount.textContent=matched.length+'개 구간';
    if(more){more.hidden=matched.length<=visibleLimit;more.textContent='다른 운행 구간 '+(matched.length-visibleLimit)+'개 더 보기 ↓';}
  };
  const renderJapanServiceStops=choice=>{
    if(!japan)return;
    const list=$('#setup-route .setup-stations'),description=$('#setup-route > p');
    if(!list)return;
    try{
      const actualChoice=choice.sourceChoice||choice;
      const source=choice.sourceRouteId?(builtin.find(route=>route.id===choice.sourceRouteId)||routes.find(route=>route.id===choice.sourceRouteId)||selected):selected;
      const resolved=resolveOperatingChoice(actualChoice,source,{preview:true});
      const applied=resolvePlayableRoute(resolved.route,{direction:resolved.direction||choice.direction||'forward',service:resolved.service||null,boardingStationId:resolved.boardingStationId??null});
      const stops=applied.stations.filter(station=>!station.loopArrivalOnly);
      globalThis.TRTTransit?.servicePattern(source,stops,resolved.route.serviceColor,resolved.route.serviceColor2,resolved.route.serviceColorShape);
      window.TRTMapPicker?.showService(resolved.route,applied);
      if(stops.length<2)throw new Error('계통 정차역이 부족합니다.');
      list.innerHTML=stops.map(station=>'<li><b>'+escapeHtml(station.ja||station.ko||'')+'</b><span>'+escapeHtml([station.romaji||station.en||'',station.ko||''].filter(Boolean).join(' · '))+'</span></li>').join('');
      if(description)description.textContent=(selected.operator?.en||selected.operator?.ko||'')+' · '+(selected.line?.ko||'')+' · '+operatingPatternLabel(choice)+' · '+stops.length+'개 정차역';
    }catch(error){
      globalThis.TRTTransit?.servicePattern(null,[]);
      list.innerHTML='<li class="operating-empty">'+escapeHtml('선택한 운행계통의 정차역을 확인할 수 없습니다: '+(error?.message||'경로 검증 필요'))+'</li>';
      if(description)description.textContent='운행계통 정차역 검증 필요';
    }
  };
  const selectChoice=choice=>{
    window.TRTMapPicker?.showService(null,null);
    globalThis.TRTTransit?.servicePattern(null,[]);
    updateSelectedServiceSwatch(choice);
    if(!choice){if(submit)submit.disabled=true;if(selectedCard)selectedCard.innerHTML='<p>운행 구간을 선택하세요.</p>';renderJourneys();return;}
    destination.value=choice.id;destination.dataset.stationId=choice.destinationId||'';
    direction.value=choice.direction||'forward';
    const state=statusOf(choice),total=choices.length,ready=statusById.size?[...statusById.values()].filter(item=>item.playable).length:total;
    const from=display(choice.originNames),to=display(choice.destinationNames),type=journeyLabel(choice.trainType);
    const trackNote=choice.patternId?.startsWith('jr-ueno-joban-')?' · 닛포리~우에노 잠정 선형':'';
    summary.textContent=operatingPatternLabel(choice)+' · '+operatingDirectionLabel(choice)+' · '+from+' → '+to+(type?' · '+type:'')+(choice.throughServiceId?' · 직통운행':'')+trackNote+(japan?(state.playable?' · 플레이 가능':' · 실행 불가: '+(state.reason||'선로 검증 필요'))+' (등록 '+total+'개 / 실행 가능 '+ready+'개)':'');
    if(selected?.id==='line-hanshin-kobe-kosoku'&&state.playable)summary.textContent+=' · 선로 미검증 구간은 지도에 표시하지 않습니다.';
    if(submit){submit.disabled=japan&&!state.playable;submit.textContent=japan&&!state.playable?'선로 미검증 · 실행 불가':'운행 시작 →';}
    if(selectedCard)selectedCard.innerHTML='<span class="operating-selected-label">'+(koreanSurface?'선택한 운행':'선택한 열차')+' · '+(state.playable?'운행 준비 완료':'선로 검증 필요')+'</span><div class="operating-selected-route"><strong>'+escapeHtml(from)+'</strong><span aria-hidden="true">→</span><strong>'+escapeHtml(to)+'</strong></div><p>'+escapeHtml(operatingPatternLabel(choice))+(type?' · '+escapeHtml(type):'')+(choice.throughServiceId?' · 직통':'')+'</p>'+(state.playable?'':'<small>'+escapeHtml(state.reason||'선로가 검증되지 않아 시작할 수 없습니다.')+'</small>');
    const endpoints=$('#setup-route .route-endpoints');
    if(endpoints)endpoints.innerHTML='<span>'+escapeHtml(from)+'<small> 출발</small></span><span>'+escapeHtml(to)+'<small> 행선지</small></span>';
    if(selected?.countryId==='hk'){const serviceRoute=builtin.find(r=>r.id===(choice.sourceRouteId||choice.id));if(serviceRoute)renderHongKongSetupRoute(serviceRoute,choice);}
    if(choice.kind==='france'){const resolved=resolveFranceChoice(choice,selected),list=$('#setup-route .setup-stations');if(list)list.innerHTML=resolved.route.stations.map(s=>'<li><b>'+escapeHtml(s.ko)+'</b><span lang="fr">'+escapeHtml(s.fr)+'</span></li>').join('');}
    if(choice.kind==='uk'){const resolved=resolveUKChoice(choice,selected),list=$('#setup-route .setup-stations');if(list)list.innerHTML=resolved.route.stations.map(s=>'<li><b>'+escapeHtml(s.en||s.ja)+'</b><span>'+escapeHtml(s.ko)+'</span></li>').join('');}
    if(choice.kind==='gtxSouth'){
      const result=globalThis.TRT_GTX_A_SOUTH.resolve(choice,selected),stops=result.route.stations,list=$('#setup-route .setup-stations');
      if(list)list.innerHTML=stops.map(s=>'<li><b>'+escapeHtml(s.ko)+'</b><span>'+escapeHtml(s.stationCode)+'</span></li>').join('');
      const description=$('#setup-route > p');if(description)description.textContent='GTX-A · 수서–동탄 · 4개 역 · 지하 선로 미검증';
    }
    if(choice.kind==='koreanVerified'||choice.kind==='chuncheonGame'){
      const resolved=resolveOperatingChoice(choice,selected),stops=resolved.route.stations,list=$('#setup-route .setup-stations');
      if(list)list.innerHTML=stops.map(s=>'<li><b>'+escapeHtml(s.ko)+'</b></li>').join('');
      const description=$('#setup-route > p');
      if(description)description.textContent=selected.operator.ko+' · '+krRouteLabel(selected)+' · '+stops.length+'개 '+stopWord(selected);
    }
    if(choice.kind==='taiwan'){
      // Keep shared service/selected cards Korean-only, and use the Japan-style station rows.
      const resolved=resolveTaiwanChoice(choice,selected),ids=new Set(resolved.service.stops),stops=resolved.route.stations.filter(s=>ids.has(s.id)&&!s.loopArrivalOnly),list=$('#setup-route .setup-stations');
      renderTaiwanSetupHeader(selected,stops.length);
      if(list)list.innerHTML=taiwanSetupStationRows(stops);
    }

    if(japan)renderJapanServiceStops(choice);
    else if(state.playable){
      try{
        const source=choice.sourceRouteId?(builtin.find(route=>route.id===choice.sourceRouteId)||selected):selected;
        const resolved=resolveOperatingChoice(choice.sourceChoice||choice,source,{preview:true});
        const applied=resolvePlayableRoute(resolved.route,{direction:resolved.direction||choice.direction||'forward',service:resolved.service||null,boardingStationId:resolved.boardingStationId??null});
        globalThis.TRTTransit?.servicePattern(source,applied.stations);
        window.TRTMapPicker?.showService(resolved.route,applied);
      }catch{globalThis.TRTTransit?.servicePattern(null,[])}
    }
    renderJourneys();
    if(japan)renderPatterns();
  };
  const renderDestinations=()=>{
    const available=patternChoices().filter(choice=>directionKey(choice)===directionPicker.value&&journeyStationKey(choice.originNames,choice.originId)===origin.value);
    const labels=available.map(choice=>[journeyStationKey(choice.destinationNames,choice.destinationId),normalize(journeyLabel(choice.trainType)),choice.throughServiceId?'through':''].join('::'));
    const frequencies=new Map(labels.map(label=>[label,labels.filter(value=>value===label).length]));
    destination.innerHTML=available.map((choice,i)=>{
      const typeLabel=journeyLabel(choice.trainType),through=choice.throughServiceId?' · 직통':'';
      const duplicate=frequencies.get(labels[i])>1?' · 계통 '+(selected.countryId==='kr'?i+1:(choice.catalogPattern?.id||choice.patternId||choice.id)):'';
      const unavailable=japan&&!statusOf(choice).playable?' · 실행 불가':'';
      return '<option value="'+escapeHtml(choice.id)+'" data-destination-id="'+escapeHtml(choice.destinationId||'')+'">'+escapeHtml(display(choice.destinationNames))+(typeLabel?' · '+escapeHtml(typeLabel):'')+through+escapeHtml(duplicate)+unavailable+'</option>';
    }).join('');
    selectChoice(preferred(available));
  };
  const renderOrigins=()=>{
    const available=patternChoices().filter(choice=>directionKey(choice)===directionPicker.value);
    const originGroups=[...new Map(available.map(choice=>[journeyStationKey(choice.originNames,choice.originId),choice])).entries()];
    origin.innerHTML=originGroups.map(([key,choice])=>'<option value="'+escapeHtml(key)+'">'+escapeHtml(display(choice.originNames))+'</option>').join('');
    const suggested=preferred(available);
    origin.value=suggested?journeyStationKey(suggested.originNames,suggested.originId):(originGroups[0]?.[0]||'');
    renderDestinations();
  };
  const renderDirections=()=>{
    const groups=[...new Map(patternChoices().map(choice=>[directionKey(choice),choice])).entries()].sort(([a],[b])=>(a==='forward'?-1:a==='reverse'?1:0)-(b==='forward'?-1:b==='reverse'?1:0));
    directionPicker.innerHTML=groups.map(([key,choice])=>'<option value="'+escapeHtml(key)+'">'+escapeHtml(operatingDirectionLabel(choice))+'</option>').join('');
    directionPicker.value=directionKey(preferred(patternChoices())||groups[0]?.[1]||{});
    visibleLimit=24;
    renderOrigins();renderDirectionButtons();
  };
  const chooseJourney=choice=>{
    pattern.value=operatingPatternKey(choice);
    directionPicker.value=directionKey(choice);
    const key=journeyStationKey(choice.originNames,choice.originId);
    const options=[...origin.options];
    if(!options.some(item=>item.value===key)){
      renderOrigins();
    }
    origin.value=key;
    renderDestinations();
    destination.value=choice.id;
    selectChoice(choice);
    renderPatterns();renderDirectionButtons();
  };
  pattern.onchange=()=>{renderDirections();renderPatterns()};
  directionPicker.onchange=()=>{renderOrigins();renderDirectionButtons()};
  origin.onchange=renderDestinations;
  destination.onchange=()=>selectChoice(choices.find(item=>item.id===destination.value));
  if(patternCards)patternCards.onclick=event=>{
    const button=event.target.closest('[data-operating-pattern]');
    if(!button)return;pattern.value=button.dataset.operatingPattern;renderDirections();renderPatterns();
  };
  if(directionCards)directionCards.onclick=event=>{
    const button=event.target.closest('[data-operating-direction]');
    if(!button)return;directionPicker.value=button.dataset.operatingDirection;renderOrigins();renderDirectionButtons();
  };
  if(journeyGrid)journeyGrid.onclick=event=>{
    const button=event.target.closest('[data-operating-journey]');
    if(!button)return;const choice=choices.find(item=>item.id===button.dataset.operatingJourney);
    if(choice)chooseJourney(choice);
  };
  if(more)more.onclick=()=>{visibleLimit+=48;renderJourneys()};
  if(search){search.value='';search.oninput=()=>{activeSearch=search.value.trim().toLowerCase();visibleLimit=24;renderPatterns();renderJourneys();}};
  const preserved=preserveChoiceId&&choices.find(choice=>choice.id===preserveChoiceId);
  const initial=preserved||preferred(choices);
  pattern.value=initial?operatingPatternKey(initial):(patternGroups[0]?.[0]||'');
  renderDirections();if(preserved){directionPicker.value=directionKey(preserved);renderOrigins();chooseJourney(preserved)}renderPatterns();
}
function taiwanSetupStationRows(stations){
 return stations.filter(station=>!station.loopArrivalOnly).map(station=>{
   const name=getTaiwanDisplayNames(station);
   const native=name.zh||name.ko,subtitle=[name.en,name.ko].filter(Boolean).join(' · ');
   return '<li class="tw-setup-station"><b'+(name.zh?' lang="zh-Hant"':'')+'>'+escapeHtml(native)+'</b><span class="tw-setup-translation">'+escapeHtml(subtitle)+'</span></li>';
 }).join('');
}
function renderHongKongSetupRoute(route,choice){
 const calls=route.stations.slice(choice?.boardingIndex||0),first=calls[0],last=calls.at(-1);
 $('#setup-route').innerHTML='<h3>'+escapeHtml(route.line.ko)+'</h3><p>'+escapeHtml(route.operator.ko)+' · '+escapeHtml(route.line.en)+'<br>'+calls.length+' STATIONS</p><p class="hk-operating-note" role="note">'+escapeHtml(route.validWhen?.noteKo||'검증된 정차 순서로 운행합니다.')+'</p><ol class="setup-stations">'+calls.map(stop=>'<li><b>'+escapeHtml(stop.ko)+'</b><span>'+escapeHtml(stop.ja)+' · '+escapeHtml(stop.romaji)+'</span></li>').join('')+'</ol><div class="route-endpoints"><span>'+escapeHtml(first.ko)+'<small> 출발</small></span><span>'+escapeHtml(last.ko)+'<small> 행선지</small></span></div>';
}
// Color provenance is local to the selected route and service. A fallback
// never writes a passenger-line color into a train-type definition.
function jpChoicePaint(route,choice,service){
  route=route||{};
  choice=choice?.sourceChoice||choice||{};
  const catalog=globalThis.TRT_TOKYO_SERVICE_PATTERNS||{};
  const railSystem=globalThis.TRT_RAIL_SYSTEM||{};
  const pattern=choice.patternId?(catalog.servicePatterns||[]).find(item=>item.id===choice.patternId):null;
  const branchId=choice.branchId||pattern?.branchId;
  const branch=branchId?(catalog.branches||[]).find(item=>item.id===branchId):null;
  const throughId=choice.throughSpecId||choice.throughServiceId||pattern?.throughServiceId;
  const through=throughId?(railSystem.throughServices||[]).find(item=>item.id===throughId):null;
  const trainTypeId=choice.trainType?.id||pattern?.trainTypeId;
  const trainType=choice.trainType||(trainTypeId?(catalog.trainTypes||[]).find(item=>item.id===trainTypeId):null);
  const catalogKey=choice.catalogServiceKey||(choice.kind==='catalog'?String(choice.id||'').replace(/:(forward|reverse)$/,''):'');
  // Keys mirror the unified editor's exact row IDs. A specific journey or
  // train branch wins over its parent pattern, service, or generic train type.
  const keys=[];
  if(catalogKey)keys.push(catalogKey);
  if(choice.kind==='nex'&&(choice.nexExampleId||choice.id))keys.push('nex:'+(choice.nexExampleId||choice.id));
  if(choice.kind==='famousExpress'&&choice.legacyServiceId)keys.push('famous:'+String(route.id||'').replace(/^famous-express-/,'')+':'+choice.legacyServiceId);
  if(choice.trainServiceId){
    if(choice.trainServiceBranchId)keys.push('trainService:'+choice.trainServiceId+':'+choice.trainServiceBranchId);
    keys.push('trainService:'+choice.trainServiceId);
  }
  if(choice.journeyId)keys.push('journey:'+choice.journeyId);
  if(choice.patternId)keys.push('servicePatterns:'+choice.patternId);
  if(branchId)keys.push('branches:'+branchId);
  if(choice.legacyServiceId&&choice.kind!=='famousExpress'){
    if(route.id)keys.push('legacy:'+route.id+':'+choice.legacyServiceId);
    // Some editor rows (e.g. the Ohmi nickname services) use raw service IDs.
    keys.push(choice.legacyServiceId);
  }
  if(throughId)keys.push('through:'+throughId);
  if(trainTypeId)keys.push('trainTypes:'+trainTypeId);
  const edits=globalThis.TRT_EDITOR_OVERRIDES?.services||{};
  const sources=[
    ...keys.map(key=>{
      const edit=edits[key],fallback=/^#[a-f0-9]{6}$/i.test(edit?.routeFallbackColor||'')&&
        String(edit.color||'').toUpperCase()===edit.routeFallbackColor.toUpperCase()&&!/^#[a-f0-9]{6}$/i.test(edit?.color2||'');
      const routeColor=[route.lineColor,route.lineTheme?.color].find(value=>/^#[a-f0-9]{6}$/i.test(value||''));
      // Shared through/type rows have a representative editor hex, but when
      // undocumented their actual selected physical route defines the color.
      // A manual RGB edit changes the hex and disables this mode.
      return fallback&&routeColor?['route-fallback',routeColor,route.lineColor2,route.lineColorShape]:['editor',edit?.color,edit?.color2,edit?.colorShape];
    }),
    ['service',choice.catalogPattern?.color,choice.catalogPattern?.color2,choice.catalogPattern?.colorShape],
    ['service',choice.serviceColor,choice.serviceColor2,choice.serviceColorShape],
    ['service',pattern?.color,pattern?.color2,pattern?.colorShape],
    ['service',branch?.color,branch?.color2,branch?.colorShape],
    ['service',through?.color,through?.color2,through?.colorShape],
    ['line-type',choice.catalogPattern?.type?.lineColors?.[catalogKey.split(':')[1]]],
    ['resolved',service?.color,service?.color2,service?.colorShape],
    ['resolved',route.services?.find(s=>s.id===choice.legacyServiceId)?.color,route.services?.find(s=>s.id===choice.legacyServiceId)?.color2,route.services?.find(s=>s.id===choice.legacyServiceId)?.colorShape],
    ['resolved',trainType?.color,trainType?.color2,trainType?.colorShape],
    ['passenger-line',route.lineColor,route.lineColor2,route.lineColorShape]
  ];
  const [source,color,secondary,colorShape]=sources.find(([,v])=>/^#[a-f0-9]{6}$/i.test(v||''))||['missing',''];
  return {source,color:color.toUpperCase(),...(/^#[a-f0-9]{6}$/i.test(secondary||'')?{color2:secondary.toUpperCase(),...(colorShape?{colorShape}:{})}: {})};
}
// Other countries retain their legacy single-color display unless explicitly given two RGB values.
function nonJapanDualServicePaint(route,choice,service){
  choice=choice?.sourceChoice||choice||{};
  const edits=globalThis.TRT_EDITOR_OVERRIDES?.services||{};
  const legacy=route?.services?.find(s=>s.id===choice.legacyServiceId);
  const journey=route?.verifiedJourneys?.find(j=>j.id===choice.id||j.id===choice.journeyId);
  const ids=[choice.journeyId,choice.legacyServiceId,journey?.service?.id,service?.id,choice.id,choice.patternId].filter(Boolean);
  const candidates=[...ids.map(id=>edits[id]),service,legacy];
  const paint=candidates.find(v=>v&&/^#[a-f0-9]{6}$/i.test(v.color||'')&&Object.prototype.hasOwnProperty.call(v,'color2'));
  if(!paint||!/^#[a-f0-9]{6}$/i.test(paint.color2||''))return {};
  return {color:paint.color.toUpperCase(),color2:paint.color2.toUpperCase(),colorShape:paint.colorShape};
}
function openSetup(route){
  const blocked=koreanRouteUnavailableReason(route);if(blocked){toast('플레이 불가: '+blocked);return}
  selected=route;if(!selected||!Array.isArray(selected.stations)||(selected.stations.length<2&&!(selected.countryId==='tw'&&selected.taiwanRoundTrip))){toast('플레이 가능한 역이 부족한 노선입니다.');return}
  window.TRTMapPicker?.update({countryId:selected.countryId||countryId,selected,hydrate:hydrateRailLine});
  const settings=storage.settings();$('#game-map-mode').value=settings.mapMode;document.querySelector(`#setup-form [name="stationAdvance"][value="${settings.stationAdvance}"]`).checked=true;
  $('#setup-route').style.setProperty('--ticket-color',selected.lineColor);$('#screen-setup').style.setProperty('--svc-accent',selected.lineColor);$('#setup-route').innerHTML=`<h3>${escapeHtml(selected.countryId==='kr'?krRouteLabel(selected):selected.line.ja)}</h3><p>${escapeHtml(selected.operator.en)} · ${escapeHtml(selected.line.en)}<br>${escapeHtml(selected.countryId==='kr'?krRouteLabel(selected):selected.line.ko)} · ${selected.stations.length} STATIONS</p>${selected.section?`<p class="setup-section">${escapeHtml(selected.section.ja)} · ${escapeHtml(selected.section.ko)}</p>`:''}<ol class="setup-stations">${selected.stations.map(station=>`<li><b>${escapeHtml(selected.countryId==='kr'?koreanStationDisplayName(station.ko,'kr',selected):station.ja)}</b><span>${escapeHtml(koreanStationDisplayName(station.romaji,selected.countryId,selected))} · ${escapeHtml(koreanStationDisplayName(station.ko,selected.countryId,selected))}</span></li>`).join('')}</ol><div class="route-endpoints"><span>${escapeHtml(selected.countryId==='kr'?journeyStationDisplayName(selected.stations[0]):selected.stations[0].ja)}<small> 출발</small></span><span>${escapeHtml(selected.countryId==='kr'?journeyStationDisplayName(selected.stations.at(-1)):selected.stations.at(-1).ja)}<small> 도착</small></span></div>`;

  if(selected.countryId==='hk')renderHongKongSetupRoute(selected);
  if(selected.countryId==='fr'){
    $('#setup-route h3').textContent=selected.line.ko;
    $('#setup-route > p').textContent=selected.operator.ko;
  }
  if(selected.countryId==='tw'){const list=$('#setup-route .setup-stations');if(list)list.innerHTML=taiwanSetupStationRows(selected.stations);}
  if(selected.countryId==='tw')renderTaiwanSetupHeader(selected);
  const memoryLabel=document.querySelector('#setup-form [name="inputMode"][value="memory"]')?.closest('label')?.querySelector('span');if(memoryLabel)memoryLabel.textContent=selected.countryId==='fr'?'암기 프랑스어 역명을 보고 입력':selected.countryId==='uk'?'암기 영문 역명을 보고 입력':selected.countryId==='hk'||selected.countryId==='tw'?'암기 번체중문·영문만 보고 입력':'암기 일본어·로마자만 보고 입력';
  const languageNote=document.querySelector('.korean-only-notice span');if(languageNote)languageNote.textContent=selected.countryId==='fr'?'한국어 역명을 입력합니다. 프랑스어 원명은 보조 안내입니다.':selected.countryId==='uk'?'공식 영문 역명을 보며 한국어 역명을 입력합니다.':selected.countryId==='hk'||selected.countryId==='tw'?'한국어 역명을 입력합니다. 번체중문과 영어는 보조 안내입니다.':'일본어와 한국어 역명을 함께 보고, 표시된 한국어 역명을 입력합니다.';
  koreaFamilyChoices=null;
  const family=krLineFamily(route),tramPending=route.countryId==='hk'&&!!route.canonicalLineId,familyPending=tramPending||route.countryId==='kr'&&routes.filter(item=>krLineFamily(item)===family).length>1;
  const submit=$('#setup-form button[type="submit"]');
  if(submit){submit.disabled=familyPending;submit.textContent=familyPending?'운행계통 확인 중…':'운행 시작 →'}
  $('#journey-picker').hidden=familyPending;
  $('#journey-summary').textContent=familyPending?(tramPending?'운행계통과 행선지를 불러오는 중입니다.':'1호선의 실제 운행계통과 분기 선형을 검증하고 있습니다.'):'';
  if(!familyPending)configureJourneyPicker();
  if(countryId==='jp'&&routeGroup(route)==='limited-express'&&!actualOperatingChoices(route).length){if(submit){submit.disabled=true;submit.textContent='운행계통을 불러올 수 없음'}}
  go('game-setup');
  if(tramPending)void prepareHongKongTramChoices(route);else if(familyPending)void prepareKoreanFamilyChoices(route);
}
let koreaFamilyChoices=null;
async function prepareHongKongTramChoices(route){
 const members=builtin.filter(r=>r.countryId==='hk'&&r.canonicalLineId===route.canonicalLineId&&!hongKongRouteBlockReason(r));
 for(const member of members){if(!member.lazy)continue;try{const detail=railDataRepository.resolveRoute(await hydrateRailLine(member));if(selected?.id!==route.id||countryId!=='hk')return;const at=builtin.findIndex(r=>r.id===member.id);if(at>=0)builtin[at]=detail}catch(error){console.warn('Tram service unavailable:',member.id,error)}}
 if(selected?.id!==route.id||countryId!=='hk')return;
 koreaFamilyChoices=route.canonicalLineId==='hk-tramway'?hongKongTramChoices(builtin):hongKongLineChoices(builtin,route.canonicalLineId);
 const submit=$('#setup-form button[type="submit"]');if(submit){submit.disabled=!koreaFamilyChoices.length;submit.textContent=koreaFamilyChoices.length?'운행 시작 →':'검증된 운행계통 없음'}
 configureJourneyPicker();
}
async function prepareKoreanFamilyChoices(route){
 const family=krLineFamily(route);if(!family||route.countryId!=='kr')return;
 const members=routes.filter(r=>krLineFamily(r)===family);
 if(members.length<2)return;
 const prepared=[];
 for(let offset=0;offset<members.length;offset+=5){
   prepared.push(...await Promise.all(members.slice(offset,offset+5).map(async r=>{
   if(!r.lazy)return r;
   try{
     const detail=railDataRepository.resolveRoute(await hydrateRailLine(r)),i=builtin.findIndex(item=>item.id===r.id);
     if(i>=0)builtin[i]=detail;
     return detail;
   }catch(error){console.warn('Korean family section unavailable:',r.id,error);return null}
   })));
   if(selected?.id!==route.id||currentScreen!=='game-setup')return;
 }
 if(selected?.id!==route.id||currentScreen!=='game-setup')return;
 const familyServices=members.some(x=>/^kr-service-\d+$/.test(x.id))?[]:koreanFamilyServiceChoices(family),combined=[];
 if(familyServices.length){
   for(const choice of familyServices)if(operatingChoicePlayable(choice,route))combined.push(choice);
 }else for(const member of prepared.filter(Boolean)){
   for(const choice of actualOperatingChoices(member))combined.push({...choice,id:member.id+'::'+choice.id,sourceRouteId:member.id,sourceChoice:choice});
 }
 koreaFamilyChoices=combined;
 const submit=$('#setup-form button[type="submit"]');
 if(submit){submit.disabled=!combined.length;submit.textContent=combined.length?'운행 시작 →':'선택 가능한 운행계통 없음'}
 if(combined.length)configureJourneyPicker();
 else {$('#journey-picker').hidden=false;$('#journey-summary').textContent='현재 검증된 운행계통을 연결할 수 없습니다. 잠시 후 노선을 다시 선택해 주세요.'}

}
// Railway operating patterns can cross physical lines (e.g. Nozomi runs on
// Tokaido and Sanyo Shinkansen). The Japan catalog is lazy-loaded by physical
// line, so all referenced segments must be hydrated BEFORE filtering candidates
// with operatingChoicePlayable. Otherwise correct patterns silently disappear.
async function hydrateJapaneseOperatingConnections(route){
  if(route?.countryId!=='jp')return;
  const catalog=['line-11333','line-11343'].includes(route?.id)?null:nationwideCatalogLine(route);
  const segments=(catalog?.data?.patterns||[]).flatMap(resolvedJrCatalogSegments);
  const codes=new Set(segments.map(part=>String(part.lineCode||'')).filter(Boolean));
  const pending=new Map();
  const queue=physical=>{
    if(physical?.lazy&&physical.id!==route.id)pending.set(physical.id,physical);
  };
  // Cover Japanese operator lines even when they have no TrainLCD patterns.
  const physicalReplacements=japaneseExistingPhysicalCandidates(route);
  if(physicalReplacements.length===1)queue(physicalReplacements[0]);
  // Hydrate actual matching tracks, not merely old line codes.
  for(const segment of segments)queue(routeForCatalogLine(segment.lineCode,catalogRequiredStationNames(segment)));
  for(const code of codes){
    queue(routeForCatalogLine(code));
    // Branch candidates must also be hydrated before resolving service endpoints.
    if(code==='11503')queue(builtin.find(item=>item.id==='line-jr-central-minoakasaka'));
  }
  // Passenger-facing Marunouchi line shares one card with its Honancho branch.
  // Keep branch tracks internal, but hydrate them before evaluating the parent's journeys.
  for(const branch of globalThis.TRT_TOKYO_SERVICE_PATTERNS?.branches||[]){
    if(branch.parentLineId!==route.id)continue;
    queue(builtin.find(item=>item.id===(branch.legacyRouteId||branch.routeId)));
  }
  // The curated Tokyo Metro/Toei through-journey catalog is separate from
  // the nationwide TrainLCD catalog. Hydrate its participating lines too.
  const journeySpecs=new Set(servicePatternsForRoute(route.id).map(p=>p.throughServiceId).filter(Boolean));
  for(const spec of globalThis.TRT_RAIL_SYSTEM?.throughServices||[]){
    const ids=spec.participatingLineIds||throughRouteIds(spec);
    if(!journeySpecs.has(spec.id)&&!ids.includes(route.id))continue;
    const pieces=[...(spec.routeSegments||[]),...Object.values(spec.directionVariants||{}).flat()];
    for(const part of pieces){
      const physical=builtin.find(item=>item.id===part.routeId);
      queue(physical);
    }
  }
  if(!pending.size)return;
  const results=await Promise.allSettled([...pending.values()].map(async physical=>{
    const hydrated=railDataRepository.resolveRoute(await hydrateRailLine(physical));
    const index=builtin.findIndex(item=>item.id===physical.id);
    if(index>=0)builtin[index]=hydrated;
    return physical.id;
  }));
  for(let index=0;index<results.length;index++)
    if(results[index].status==='rejected')
      console.warn('Japanese operating-service segment unavailable:',
        [...pending.keys()][index],results[index].reason);
}
async function chooseRoute(id){const revision=++routeSelectionRevision,selectionCountry=countryId,selectionMode=koreaPlayMode,selectionCurrent=()=>revision===routeSelectionRevision&&selectionCountry===countryId&&selectionMode===koreaPlayMode;let route=routes.find(r=>r.id===id);if(route&&koreanRouteUnavailableReason(route)){toast('플레이 불가: '+koreanRouteUnavailableReason(route));return false}if(!route&&dataLoading){pendingRouteId=id;toast('철도 데이터를 불러오는 중입니다. 잠시만 기다려 주세요.');return false}if(!route){console.warn('Line not found:',id);toast('선택한 노선을 찾을 수 없습니다. 데이터를 다시 불러와 주세요.');return false}selected=null;renderSelected();if(route.lazy){toast(`${route.line.ko} 노선 상세 데이터를 불러오는 중입니다.`);try{const payload=await hydrateRailLine(route);if(!selectionCurrent())return false;const hydrated=railDataRepository.resolveRoute(payload),index=builtin.findIndex(item=>item.id===id);if(index>=0)builtin[index]=hydrated;if(countryId==='jp'&&id==='line-11328'){category='limited-express';operatorFilter='all'}refreshRoutes();route=routes.find(item=>item.id===id);if(koreanRouteUnavailableReason(route)){toast('플레이 불가: '+koreanRouteUnavailableReason(route));return false}}catch(error){if(!selectionCurrent())return false;console.error('Nationwide line load failed:',error);toast('이 노선의 상세 데이터를 불러오지 못했습니다.');return false}}if(route?.countryId==='jp'){
  await hydrateJapaneseOperatingConnections(route);
  refreshRoutes();route=routes.find(item=>item.id===id)||route;
}
if(!selectionCurrent())return false;selected=route;if(currentScreen!=='rail-map')go('rail-map');renderSelected();renderRoutes();return true}
function renderHomeNetwork(){const canvas=$('#home-network-canvas'),network=freeDriveNetworkRoutes();if(!canvas||!network.length)return;const tokyoBounds={minLat:35.50,maxLat:35.86,minLon:139.45,maxLon:139.96};drawNetworkCanvas(canvas,network,{bounds:tokyoBounds,alpha:.24,transferNodes:freeDrive?.graph||null})}
function freeDriveRouteTabs(state){
  const linked=[...(state.availableRouteIds||state.node?.routeIds||[])].filter(Boolean),ids=[...linked,state.routeId];
  return [...new Set(ids)].map(id=>({id,route:(state.edges||[]).find(edge=>edge.routeId===id)?.route||freeDrive?.routes?.find(route=>route.id===id)||state.route}))
}
function renderGameFreeDriveOptions(state){
  const target=$('#game-free-drive-options'),tabs=$('#game-free-drive-tabs');if(!target||!tabs||!state)return;
  freeDrive?.renderGameGuidance?.(state);
  const routeTabs=freeDriveRouteTabs(state);if(!routeTabs.length)return;
  freeDriveTabIndex=Math.max(0,routeTabs.findIndex(item=>item.id===state.routeId));
  const active=routeTabs[freeDriveTabIndex],activeId=active.id;
  tabs.hidden=routeTabs.length<2;tabs.classList.toggle('has-transfer',routeTabs.length>1);
  tabs.innerHTML=routeTabs.map((item,index)=>`<button type="button" class="${index===freeDriveTabIndex?'active':''}" data-free-drive-tab="${escapeHtml(item.id)}" style="--route-color:${item.route?.lineColor||'#777'}"><small>${item.id===state.routeId?'CURRENT':state.node?.walks?.has(item.id)?'도보 환승':'TRANSFER'}</small><b>${escapeHtml(koreanRouteDisplayText(item.route?.line?.ko||item.route?.line?.ja||item.id,item.route))}</b><span>${escapeHtml(item.route?.countryId==='tw'?getTaiwanDisplayNames(item.route?.line).zh:item.route?.countryId==='jp'?(state.node?.walks?.get(item.id)?.station||state.node?.stationsByRoute?.get(item.id)?.station)?.ja||item.route?.line?.ja||'':item.route?.line?.ja||'')}</span></button>`).join('');
  const edges=(state.edges||[]).filter(edge=>edge.routeId===activeId);
  // Displaying buttons must never change the active typing target or move a station.
  target.hidden=false;target.dataset.transferOpen=String(activeId!==state.routeId);
  target.innerHTML=edges.length?`<div class="free-drive-station-buttons" style="--route-color:${active.route?.lineColor||'#777'}">${edges.map(edge=>{const station=edge.station||freeDrive?.stationForRoute(edge.to,edge.routeId);const highlighted=edge.to===(game?.freeDriveSelectedEdge?.to||game?.freeDriveTarget?.to)&&edge.routeId===(game?.freeDriveSelectedEdge?.routeId||game?.freeDriveTarget?.routeId);return `<button type="button" class="${highlighted?'selected':''}" aria-pressed="${highlighted}" data-free-to="${escapeHtml(edge.to)}" data-free-route="${escapeHtml(edge.routeId)}"><b>${escapeHtml(koreanStationDisplayName(station?.ko||station?.ja||'다음 역',active.route?.countryId,active.route))}</b><span>${escapeHtml(active.route?.countryId==='tw'?getTaiwanDisplayNames(station).zh:active.route?.countryId==='kr'?koreanStationDisplayName(station?.ko,'kr',active.route):station?.ja||'')}</span><i>→</i></button>`}).join('')}</div>`:'<p class="free-drive-empty">이 노선에서 이동 가능한 인접역이 없습니다.</p>';
}
// Keep the rail system lazy, but hydrate the stations of an officially
// connected differently named interchange before building the free-drive graph.
async function hydrateJapaneseNamedTransferConnections(route){
  if(route?.countryId!=='jp')return;
  // The generated nationwide graph covers shared master IDs, spatially
  // aligned independently named IDs and the verified alias groups. The
  // previous name-only catalog remains a fallback for pre-build browsers.
  const nationalNeighbors=globalThis.TRT_JAPAN_LITE_INDEX?.transferNeighbors;
  const neighborIds=new Set(nationalNeighbors?.[route.id]||[]);
  const names=new Set(japaneseNamedTransferNamesForRoute(route));
  // The nationwide graph is a fast index, but it may be incomplete for an
  // individual route or stop. Always supplement it with the displayed and
  // canonical Japanese names of EVERY stop. These names discover lazy route
  // candidates only; setNetwork still requires shared IDs or verified
  // interchange evidence before it exposes a transfer.
  for(const stop of route.stations||[]){
    if(stop.ja)names.add(stop.ja);
    const canonicalJa=stop.canonicalStationNames?.ja||stop.names?.ja;
    if(canonicalJa)names.add(canonicalJa);
  }
  if(!neighborIds.size&&!names.size)return;
  const candidates=builtin.filter(line=>
    line.countryId==='jp'&&line.id!==route.id&&line.lazy
    &&isRouteVisible(line)
    &&(neighborIds.has(line.id)||(line.searchStations||[]).some(name=>names.has(name))));
  for(let offset=0;offset<candidates.length;offset+=6){
    const batch=candidates.slice(offset,offset+6);
    const hydrated=await Promise.allSettled(batch.map(line=>hydrateRailLine(line)));
    hydrated.forEach((entry,index)=>{
      const line=batch[index];
      if(entry.status==='rejected'){
        console.warn('Named interchange counterpart unavailable:',line.id,entry.reason);
        return;
      }
      const resolved=railDataRepository.resolveRoute(entry.value);
      const found=builtin.findIndex(item=>item.id===line.id);
      if(found>=0)builtin[found]=resolved;
    });
  }
  if(candidates.length)refreshRoutes();
}
function launchFreeDriveGame(state){
  if(!state||!game.startFreeDrive(state))return toast('자유주행 화면을 준비하지 못했습니다.');
  freeDriveTabIndex=0;renderGameFreeDriveOptions(state);go('game');globalThis.TRTAirportSystem?.update(state);
}
async function startFreeDrive(route){
  const startIndex=0;
  return prepareFreeDrive(route,startIndex,false);
}
async function prepareFreeDrive(route,startIndex,planner){
  if(!route)return toast('자유주행을 시작할 노선을 선택해 주세요.');
  if(koreanRouteUnavailableReason(route))return toast('자유주행 불가: '+koreanRouteUnavailableReason(route));
  let target=route;
  if(target.lazy){const ok=await chooseRoute(target.id);if(!ok)return;target=selected}
  if(koreanRouteUnavailableReason(target))return toast('자유주행 불가: '+koreanRouteUnavailableReason(target));
  if(!target?.stations?.length)return toast('자유주행에 사용할 역 데이터가 없는 노선입니다.');
  if(target.countryId==='fr'){
    const stationIds=new Set((target.stationCatalog||target.stations).map(station=>station.physicalStationId));
    const pending=builtin.filter(line=>line.countryId==='fr'&&line.lazy&&
      (line.transferStationIds||line.stationSequence).some(id=>stationIds.has(id)));
    const results=await Promise.allSettled(pending.map(hydrateRailLine));
    results.forEach((result,index)=>{
      if(result.status==='fulfilled'){
        const position=builtin.findIndex(line=>line.id===pending[index].id);
        if(position>=0)builtin[position]=railDataRepository.resolveRoute(result.value);
      }else console.warn('프랑스 환승 노선 로딩 실패',pending[index].id,result.reason);
    });
    refreshRoutes();
  }
  if(target.countryId==='uk'){
    const pending=builtin.filter(r=>r.countryId==='uk'&&r.lazy),result=await Promise.allSettled(pending.map(hydrateRailLine));
    result.forEach((value,i)=>{if(value.status==='fulfilled'){const pos=builtin.findIndex(r=>r.id===pending[i].id);if(pos>=0)builtin[pos]=railDataRepository.resolveRoute(value.value)}else console.warn('UK transfer route unavailable',pending[i].id,value.reason)});refreshRoutes();
  }
  if(target.countryId==='jp')await hydrateJapaneseNamedTransferConnections(target);
  if(target.countryId==='th'){
    const counterpartIds=new Set(target.stations.flatMap(stop=>stop.transfers||[]));
    const pending=builtin.filter(line=>line.countryId==='th'&&line.lazy&&counterpartIds.has(line.id));
    const results=await Promise.allSettled(pending.map(line=>hydrateRailLine(line)));
    results.forEach((result,index)=>{if(result.status==='fulfilled'){const pos=builtin.findIndex(line=>line.id===pending[index].id);if(pos>=0)builtin[pos]=railDataRepository.resolveRoute(result.value)}else console.warn('태국 환승 노선 로딩 실패:',pending[index].id,result.reason)});
    refreshRoutes();
  }
  if(target.countryId==='hk'){
    const linked=new Set(target.stations.map(stop=>stop.physicalStationId||stop.stationMasterId||stop.id));
    for(const pair of globalThis.TRT_HONG_KONG_INDEX?.transfers||[])if(pair.enabled===true&&pair.status==='verified'&&(linked.has(pair.from)||linked.has(pair.to))){linked.add(pair.from);linked.add(pair.to)}
    for(const other of builtin.filter(r=>r.countryId==='hk'&&r.lazy&&!hongKongRouteBlockReason(r)&&r.stationSequence?.some(id=>linked.has(id)))){
      try{const detail=railDataRepository.resolveRoute(await hydrateRailLine(other)),pos=builtin.findIndex(r=>r.id===other.id);if(pos>=0)builtin[pos]=detail}catch(error){console.warn('Hong Kong transfer counterpart unavailable:',other.id,error)}
    }
    refreshRoutes();
  }
  if(target.countryId==='kr'){
    const counterpartIds=KR_APP_TRANSFER_PAIRS.flatMap(t=>t.routeIds.includes(target.id)?t.routeIds:[]).filter(id=>id!==target.id);
    for(const id of new Set(counterpartIds)){
      const other=builtin.find(line=>line.id===id);
      if(!other?.lazy)continue;
      try{const hydrated=railDataRepository.resolveRoute(await hydrateRailLine(other)),pos=builtin.findIndex(line=>line.id===id);if(pos>=0)builtin[pos]=hydrated;}catch(error){console.warn('Korean transfer counterpart unavailable:',id,error)}
    }
    refreshRoutes();
  }
  freeDrive?.setNetwork(freeDriveNetworkRoutes());
  // allRoutes() clones Japan station objects for localized names. The transfer
  // graph attaches its route-specific transfer keys to its own station copies;
  // starting from an older selected copy would miss those keys entirely.
  const networkStart=freeDrive?.routes?.find(line=>line.id===target.id)||target;
  // A hidden start-station select may retain the index from a different route.
  // Starting a NEW free drive always begins at its actual first station.
  freeDrive.destinationKey=null;freeDrive.previewJourney=null;
  if(!freeDrive?.start(networkStart,startIndex))return toast('자유주행을 시작하지 못했습니다.');
  if(planner){go('free-drive');freeDrive.openPlanner();return;}
  launchFreeDriveGame(freeDrive.snapshot());
}
function renderHome(){syncHomeFeatured();const recordRouteId=record=>canonicalRouteId(record.lineId||record.routeId);const recent=storage.recent().filter(record=>routes.some(route=>route.id===recordRouteId(record)));document.querySelectorAll('#feature-viewport [data-feature-route]').forEach((button,index)=>{const route=routes.find(item=>item.id===button.dataset.featureRoute),card=button.closest('article'),slot=card?.querySelector('.feature-number');if(!route||!card)return;if(slot){slot.innerHTML=lineBadgeMarkup(route);slot.hidden=!slot.innerHTML}const operator=card.querySelector('[data-feature-operator]'),lineKo=card.querySelector('[data-feature-line-ko]'),lineSecondary=card.querySelector('[data-feature-line-secondary]'),stations=card.querySelector('[data-feature-stations]');if(operator)operator.innerHTML=`${lineSurfaceOperatorLogo(route,'feature-operator-logo')}<span>${route.countryId==='tw'?escapeHtml(getTaiwanDisplayNames(route.operator).ko):escapeHtml(route.operator.ko)} · ${route.loop?'순환 운행':'도심 운행'}</span>`;if(lineKo)lineKo.textContent=route.line.ko;if(lineSecondary)lineSecondary.textContent=countryId==='tw'?`${getTaiwanDisplayNames(route.line).zh} · ${route.line.en}`:countryId==='kr'?route.line.en:`${route.line.ja} · ${route.line.en}`;if(stations)stations.textContent=`${route.stationCount||route.stations.length}개 역`;const dot=$$('[data-slide-to]')[index];if(dot)dot.setAttribute('aria-label',route.line.ko)});$('#recent-list').innerHTML=recent.length?recent.slice(0,3).map(record=>{const routeId=recordRouteId(record),route=routes.find(item=>item.id===routeId),name=route?.line.ko||record.routeName||routeId;return`<button class="recent-chip" data-feature-route="${escapeHtml(routeId)}" style="--route-color:${record.color}"><span><b>${route?.countryId==='tw'?taiwanNameMarkup(route.line):escapeHtml(name)}</b><small>${formatTime(record.elapsed)} · ${record.accuracy.toFixed(1)}%</small></span></button>`}).join(''):'<p class="muted">아직 운행 기록이 없습니다.</p>'}
/* Airport connections are separate from rail graph edges: never allow a flight
 * to bypass the adjacent-station typing rules or fabricate a railway segment. */
async function flyFreeDriveToAirport(airport,portalId){
  const controller=globalThis.TRTAirportSystem;
  if(!controller||!airport||!isCountryEnabled(airport.countryId))throw new Error('목적지 국가가 지원되지 않습니다.');
  const previousCountry=countryId,previousState=freeDrive?.snapshot(),previousHistory=[...(freeDrive?.history||[])];
  if(!previousState?.station)throw new Error('현재 자유주행 위치를 찾을 수 없습니다.');
  const switched=previousCountry!==airport.countryId;
  try{
    if(switched){
      countryId=airport.countryId;localStorage.setItem('trt-country',countryId);
      transportGroup='all';category='all';regionFilter='all';operatorFilter='all';
      routeSelectionRevision++;selected=null;selectedGroup=null;
      applyCountryUi();refreshCountryCopy();
      await reloadRailData();
      renderTransportFilters();renderOperatorFilters();renderRoutes();renderSelected();
    }
    const options=routes.filter(route=>controller.candidate(route,airport,portalId))
      .sort((a,b)=>{
        const score=route=>(route.lazy?2:0)+(/airport|공항|空港|機場/i.test([route.line?.ko,route.line?.en,route.line?.ja].join(' '))?0:1);
        return score(a)-score(b);
      });
    let destination=null;
    for(const route of options.slice(0,64)){
      let detail=route;
      if(route.lazy){
        try{detail=railDataRepository.resolveRoute(await hydrateRailLine(route))}
        catch(error){console.warn('Airport arrival rail route unavailable:',route.id,error);continue}
      }
      const index=controller.findStation(detail,airport,portalId);
      if(index<0)continue;
      destination={route:detail,index};
      if(route.lazy){
        const found=builtin.findIndex(item=>item.id===route.id);
        if(found>=0)builtin[found]=detail;
        refreshRoutes();
      }
      break;
    }
    if(!destination)throw new Error(airport.name+'의 선택한 터미널에 연결된 등록 철도역을 찾지 못했습니다. 다른 터미널역을 선택해 주세요.');
    freeDrive.setNetwork(freeDriveNetworkRoutes());
    const live=freeDrive.routes.find(route=>route.id===destination.route.id);
    const arrivalIndex=live?controller.findStation(live,airport,portalId):-1;
    if(!live||arrivalIndex<0)throw new Error('도착역을 자유주행 선로망에 연결할 수 없습니다.');
    if(!freeDrive.start(live,arrivalIndex))throw new Error('공항역에서 자유주행을 시작하지 못했습니다.');
    const state=freeDrive.snapshot();
    if(!state||!game.startFreeDrive(state))throw new Error('공항 도착 주행 화면을 열지 못했습니다.');
    freeDriveTabIndex=0;renderGameFreeDriveOptions(state);go('game');controller.update(state);
    return{station:koreanStationDisplayName(state.station?.ko||state.station?.ja||'',countryId,state.route),route:state.route?.line?.ko||state.route?.id};
  }catch(error){
    try{
      if(switched){
        countryId=previousCountry;localStorage.setItem('trt-country',countryId);
        applyCountryUi();refreshCountryCopy();await reloadRailData();
        renderTransportFilters();renderOperatorFilters();renderRoutes();renderSelected();
      }
      freeDrive.setNetwork(freeDriveNetworkRoutes());
      const former=freeDrive.routes.find(route=>route.id===previousState.routeId);
      if(former){
        const index=Math.max(0,Math.min(previousState.stationIndex||0,former.stations.length-1));
        freeDrive.start(former,index);
        // Failed air travel must not erase earlier railway visits.
        freeDrive.history=previousHistory.length?previousHistory:[previousState.node.key];
        const restored=freeDrive.snapshot();
        if(restored&&game.startFreeDrive(restored)){
          renderGameFreeDriveOptions(restored);go('game');controller.update(restored);
        }
      }
    }catch(restoreError){console.error('Airport rollback failed:',restoreError)}
    throw error;
  }
}
function renderCustomLibrary(){const list=storage.routes().filter(route=>(route.countryId||'jp')===countryId),target=$('#custom-route-library');target.innerHTML=list.length?list.map(r=>`<article class="library-card" style="--route-color:${r.lineColor}${secondRouteCss(r)}" data-library-route="${r.id}"><span class="library-code">${escapeHtml(r.code||'CT')} · ${r.stations.length} STATIONS</span><h3>${r.countryId==='tw'?taiwanNameMarkup(r.line):escapeHtml(r.line.ko)}</h3><p>${escapeHtml(r.line.ja)} · ${escapeHtml(r.line.en)}</p><footer><button class="btn primary" data-library-play>PLAY</button><button class="btn ghost" data-library-free-drive>FREE DRIVE</button><button class="btn ghost" data-library-edit>EDIT</button><button class="btn text" data-library-delete aria-label="${escapeHtml(r.line.ko)} 삭제">×</button></footer></article>`).join(''):`<div class="library-empty"><b>아직 만든 노선이 없습니다.</b><p>첫 노선을 만들고 원하는 역 순서로 달려보세요.</p><button class="btn primary" data-action="custom-new">＋ CREATE NEW ROUTE</button></div>`}
function showResult(result){
 let isRecord=false;
 try{isRecord=storage.saveResult(result)}catch(error){console.error('Unable to save result',error)}
 // Account records are saved even when the game result is not leaderboard eligible.
 void globalThis.TRTAuth?.syncState?.();
 // Logo elements were intentionally removed from the result screen.
 // Never require optional decorations for the completion transition.
 const setText=(id,value)=>{const el=$(id);if(el)el.textContent=String(value??'')};
 if(result.route?.countryId==='tw')$('#result-route').innerHTML=taiwanNameMarkup(result.route.line)+taiwanNameMarkup(result.route.operator)+taiwanRecordMarkup({...result,routeId:result.route.id},{service:true});else if(result.route?.countryId==='fr')setText('#result-route',result.route.line.ko+' · '+result.route.operator.ko);else setText('#result-route',`${koreanRouteDisplayText(result.route?.line?.ja,result.route)} · ${koreanRouteDisplayText(result.route?.line?.ko,result.route)} · ${result.route?.operator?.ko||''}`);
 setText('#result-time',formatTime(result.elapsed));
 setText('#result-accuracy',`${(Number(result.accuracy)||0).toFixed(1)}%`);
 setText('#result-cpm',`${result.cpm||0} 타/min`);
 setText('#result-errors',result.errors);
 setText('#result-combo',result.maxCombo);
 setText('#result-wpm',result.wpm);
 const notice=$('#record-notice');if(notice)notice.hidden=!isRecord;
 const resultRanking=$('#result-open-ranking');if(resultRanking){const route=result.route;resultRanking.hidden=!route?.id||route?.isCustom||route?.countryId==='custom';resultRanking.onclick=()=>{if(route?.id)globalThis.TRTLeaderboard?.openRoute(route)}}
 go('result');
 // The distance listener is independent of the result transition; map loads on button click only.
 try{document.dispatchEvent(new CustomEvent('trt:journey-finished',{detail:result}))}catch(error){console.warn('Journey summary unavailable',error)}
}
const game=new Game({onFinish:showResult,onQuit:()=>go('select'),onFreeDriveMove:(to,routeId,fromKey)=>freeDrive?.moveTo(to,routeId,fromKey)});
// Only hydrate destination rail routes on demand; never switch the global country
// just to create a flight in a custom itinerary.
const customForeignRailCache=new Map();
// A country's route catalog can also contain thousands of bus/ferry services.
// Never fetch those records when building the custom railway station graph.
const customNonRailModes=new Set(['bus','village_bus','express_bus','airport_bus','city_bus','metropolitan_bus','rural_bus','intercity_bus','brt','river_bus','ferry']);
function customRailEligible(route){return route?.category!=='custom'&&
 !customNonRailModes.has(String(route?.mode||''))&&
 !customNonRailModes.has(String(route?.category||''));}
async function customForeignRailIndex(targetCountry){
 if(!isCountryEnabled(targetCountry))throw new Error('지원하지 않는 목적지 국가입니다.');
 if(!customForeignRailCache.has(targetCountry)){
  const pending=(targetCountry===countryId&&builtin.length?Promise.resolve({lines:builtin}):loadTransportData(targetCountry,koreaPlayMode)).then(loaded=>{
   const available=(loaded.lines||[]).filter(route=>route.countryId===targetCountry&&
    customRailEligible(route)&&route.playable!==false&&route.visibility!=='internal');
   return{catalog:available,ready:new Map(available.filter(route=>!route.lazy&&route.stations?.length>=2).map(route=>[route.id,route])),pending:new Map(),failures:new Map()};
  }).catch(error=>{customForeignRailCache.delete(targetCountry);throw error});
  customForeignRailCache.set(targetCountry,pending);
 }
 return customForeignRailCache.get(targetCountry);
}
// The index lists every station, while UK/FR lazy payloads return only the
// first service pattern. Keep all verified pattern variants for search and rail traversal.
function customSearchValue(value){return String(value??'').normalize('NFKC').toLocaleLowerCase().replace(/[\s._\-·・'’()（）\[\]]/g,'')}
function customSearchTerms(value){
 if(typeof value==='string')return[value];
 if(!value||typeof value!=='object')return[];
 const n=value.names||{},d=value.displayNames||{};
 return[value.ko,value.ja,value.en,value.fr,value.th,value.zh,value.kana,value.romaji,value.name,value.nameKo,value.nameJa,value.nameEn,
  n.ko,n.ja,n.en,n.zh,n.fr,n.th,d.ko,d.en,d.zh,...(value.koAliases||[])].filter(item=>typeof item==='string'&&item.trim());
}
function customRailSearchRank(route,term){
 const stops=[...(route.searchStations||[]),...(route.stationSequence||[]),...(route.stationCatalog||[]),...(route.stations||[])];
 let score=Infinity;
 for(const entry of stops)for(const name of customSearchTerms(entry)){
  const normalized=customSearchValue(name);if(!normalized)continue;
  if(normalized===term)return 0;
  if(normalized.startsWith(term))score=Math.min(score,1);
  else if(normalized.includes(term))score=Math.min(score,2);
 }
 if(Number.isFinite(score))return score;
 for(const name of [...customSearchTerms(route.line),...customSearchTerms(route.operator),route.code,route.id]){
  if(customSearchValue(name).includes(term))return 4;
 }
 return Infinity;
}
function customExpandRailPatterns(detail){
 if(!['uk','fr'].includes(detail?.countryId)||!Array.isArray(detail.patterns)||detail.patterns.length<2)return[detail];
 const variants=[detail],seen=new Set([String(detail.selectedServiceId)]);
 for(const pattern of detail.patterns){
  if(seen.has(String(pattern.id)))continue;
  seen.add(String(pattern.id));
  try{
   const route=detail.countryId==='uk'?ukPatternRoute(detail,pattern):francePatternRoute(detail,pattern);
   if(route.stations?.length>=2)variants.push({...route,id:detail.id+'--'+pattern.id,physicalLineId:detail.id,sourceCatalogLineId:detail.id,oneWay:true,patterns:[]});
  }catch(error){console.warn('Custom editor skipped unverified railway direction:',detail.id,pattern.id,error)}
 }
 return variants;
}
async function customHydrateForeignRoutes(targetCountry,candidates,limit=24){
 const cache=await customForeignRailIndex(targetCountry);
 const pending=candidates.filter(route=>route&&!cache.ready.has(route.id)).slice(0,limit);
 const request=route=>{
  if(!cache.pending.has(route.id)){
   const promise=hydrateRailLine(route).then(detail=>{
    if(detail.countryId!==targetCountry||detail.playable===false||!Array.isArray(detail.stations)||detail.stations.length<2||
      hongKongRouteBlockReason(detail)||koreanRouteBlockReason(detail))throw Error('철도 노선 검증 실패: '+route.id);
    for(const verified of customExpandRailPatterns(detail))cache.ready.set(verified.id,verified);
    cache.failures.delete(route.id);
   }).catch(error=>{cache.failures.set(route.id,error.message||String(error))}).finally(()=>cache.pending.delete(route.id));
   cache.pending.set(route.id,promise);
  }
  return cache.pending.get(route.id);
 };
 for(let offset=0;offset<pending.length;offset+=4)await Promise.all(pending.slice(offset,offset+4).map(request));
 return cache;
}
function customForeignRailResult(cache,country){
 const routes=[...cache.ready.values()].filter(route=>route.countryId===country&&
  route.stations?.length>=2&&!hongKongRouteBlockReason(route)&&!koreanRouteBlockReason(route));
 const stations=[...new Map(routes.flatMap(route=>(route.stations||[]).map(station=>{
  const key=customStationSelectionKey(station,country);
  return[key,{...station,id:station.stationMasterId||station.sourceStationId||station.id,countryId:country,...(country==='jp'?{sourceRouteId:route.id}:{})}];
 }))).values()];
 return{routes,stations};
}
async function loadCustomAirportNetwork({countryId:targetCountry,toCode,portalId}){
 const system=globalThis.TRTAirportSystem,airport=system?.byCode.get(toCode);
 if(!airport||airport.countryId!==targetCountry||!airport.portals.some(portal=>portal.id===portalId))throw Error('공항 국가 또는 도착 터미널이 일치하지 않습니다.');
 const cache=await customForeignRailIndex(targetCountry);
 const candidate=cache.catalog.filter(route=>system.candidate(route,airport,portalId))
  .sort((a,b)=>(a.lazy?1:0)-(b.lazy?1:0)||
   Number(!/airport|공항|空港|機場|heathrow|gatwick|narita|haneda/i.test([a.line?.ko,a.line?.en,a.line?.ja].join(' ')))-
   Number(!/airport|공항|空港|機場|heathrow|gatwick|narita|haneda/i.test([b.line?.ko,b.line?.en,b.line?.ja].join(' '))));
 if(!candidate.length)throw Error(airport.name+'의 철도 접근 노선이 등록되지 않았습니다.');
 // Scan the real route payloads until at least one exact terminal station exists.
 const checked=[];
 for(let offset=0;offset<Math.min(64,candidate.length);offset+=8){
  await customHydrateForeignRoutes(targetCountry,candidate.slice(offset,offset+8),8);
  checked.push(...candidate.slice(offset,offset+8));
  if(checked.some(route=>{
   const detail=cache.ready.get(route.id);
   return detail&&system.findStation(detail,airport,portalId)>=0;
  }))break;
 }
 if(!checked.some(route=>cache.ready.has(route.id)&&system.findStation(cache.ready.get(route.id),airport,portalId)>=0))
  throw Error(airport.name+'의 '+portalId+' 터미널에서 실제 등록 철도역을 찾지 못했습니다.');
 return customForeignRailResult(cache,targetCountry);
}
async function searchCustomForeignRail({countryId:targetCountry,query}){
 const term=customSearchValue(query);if(!term||term.length<2&&!/[一-龯ぁ-んァ-ン가-힣]/u.test(term))return null;
 const cache=await customForeignRailIndex(targetCountry);
 const ranked=cache.catalog.map(route=>({route,score:customRailSearchRank(route,term)}))
  .filter(item=>Number.isFinite(item.score)).sort((a,b)=>a.score-b.score||a.route.id.localeCompare(b.route.id));
 // Do not silently truncate to the first 8 matching route cards.
 // Exact station-name matches come before line-name matches.
 const candidates=ranked.filter(item=>!cache.ready.has(item.route.id)).map(item=>item.route).slice(0,32);
 if(candidates.length)await customHydrateForeignRoutes(targetCountry,candidates,32);
 const result=customForeignRailResult(cache,targetCountry);
 return{...result,matchedRoutes:ranked.length,failedRoutes:ranked.filter(item=>cache.failures.has(item.route.id)).length};
}
const editor=new RouteEditor({onRoutesChanged:()=>{refreshRoutes();renderCustomLibrary()},onPlay:openSetup,onSaved:()=>go('custom-list'),onLoadAirportNetwork:loadCustomAirportNetwork,onSearchForeignRail:searchCustomForeignRail});
freeDrive=new FreeDrive({onExit:()=>go('rail-map'),onLaunch:launchFreeDriveGame,onChange:state=>{if(game?.freeDriveMode){freeDriveTabIndex=0;game.renderFreeDriveState(state);renderGameFreeDriveOptions(state);globalThis.TRTAirportSystem?.update(state)}}});
globalThis.TRTAirportSystem?.configure({flyTo:flyFreeDriveToAirport});
 $('#free-drive-custom')?.addEventListener('click',()=>{const route=editor.route;if(!route?.stations||route.stations.length<2)return toast('자유주행에는 역이 2개 이상 필요합니다.');startFreeDrive(route)});
let currentScreen=document.body.dataset.currentScreen||'home';
let koreaEditorLoading=false;
let hongKongEditorLoading=false;
async function loadHongKongEditorNetwork(){
 if(hongKongEditorLoading)return;hongKongEditorLoading=true;
 try{
  const pending=builtin.filter(r=>r.countryId==='hk'&&r.lazy&&!hongKongRouteBlockReason(r));
  let failed=0;
  for(let offset=0;offset<pending.length;offset+=6){
   await Promise.all(pending.slice(offset,offset+6).map(async route=>{
    try{
     const detail=railDataRepository.resolveRoute(await hydrateRailLine(route));
     if(countryId!=='hk')return;
     const index=builtin.findIndex(r=>r.id===route.id);
     if(index>=0)builtin[index]=detail;
    }catch(error){failed++;console.warn('Hong Kong editor route load failed:',route.id,error)}
   }));
   if(countryId!=='hk')return;
   // Offer first results early; complete the remaining rail network in batches.
   if(offset>0&&offset+6<pending.length)continue;
   const hk=builtin.filter(r=>r.countryId==='hk'&&!r.lazy&&r.stations?.length>=2&&!hongKongRouteBlockReason(r));
   const previous=editor.countryNetworks.get('hk')||{};
   const merged=[...new Map([...(previous.routes||[]),...hk].map(r=>[r.id,r])).values()];
   editor.setRailNetwork(merged,{countryId:'hk'});
   editor.setStationMaster([...new Map([...(previous.stations||[]),...merged.flatMap(r=>r.stations||[])]
    .filter(station=>station?.id).map(station=>[station.stationMasterId||station.sourceStationId||station.id,{...station,countryId:'hk'}])).values()],{countryId:'hk'});
  }
  if(failed)console.warn('Hong Kong custom station partial loading:',failed,'unavailable routes');
 }finally{hongKongEditorLoading=false}
}
async function loadKoreanEditorNetwork(){
 if(koreaEditorLoading)return;koreaEditorLoading=true;
 const pending=builtin.filter(r=>r.countryId==='kr'&&r.lazy&&r.playable!==false&&r.visibility!=='internal'&&customRailEligible(r));
 try{
   for(let offset=0;offset<pending.length;offset+=6){
     const batch=pending.slice(offset,offset+6);
     await Promise.all(batch.map(async route=>{
       try{const detail=railDataRepository.resolveRoute(await hydrateRailLine(route));const index=builtin.findIndex(r=>r.id===route.id);if(index>=0)builtin[index]=detail}
       catch(error){console.warn('Korean editor route load failed:',route.id,error)}
     }));
   }
   if(countryId==='kr'){refreshRoutes();const korean=builtin.filter(r=>r.countryId==='kr'&&Array.isArray(r.stations)&&r.stations.length>=2&&r.playable!==false&&r.visibility!=='internal'&&customRailEligible(r));editor.setRailNetwork(korean,{countryId:'kr'});editor.setStationMaster(korean.flatMap(r=>r.stations),{countryId:'kr'})}
 }finally{koreaEditorLoading=false}
}
window.addEventListener('trt:screenchange',e=>{const name=e.detail.name;if(currentScreen==='game'&&name!=='game'){game?.stop(false);const controls=$('#game-free-drive-options'),tabs=$('#game-free-drive-tabs');if(controls)controls.hidden=true;if(tabs)tabs.hidden=true}currentScreen=name;if(name==='rail-map')renderRoutes();if(name==='records')renderStats();if(name==='home'){if(countryId==='hk')document.title='SUBTYPE — 홍콩 철도 타이핑';renderHome();renderHomeNetwork()}if(name==='free-drive')freeDrive?.render?.();if(name==='custom-list')renderCustomLibrary();if(name==='custom-editor'){void editor.activate();if(countryId==='kr')void loadKoreanEditorNetwork();if(countryId==='hk')void loadHongKongEditorNetwork()}});
document.querySelector('.country-switch').addEventListener('click',async event=>{const button=event.target.closest('[data-country]');if(!button||!isCountryEnabled(button.dataset.country)||button.dataset.country===countryId)return;countryId=button.dataset.country;localStorage.setItem('trt-country',countryId);$('#route-search').value='';transportGroup='all';category='all';regionFilter='all';operatorFilter='all';routeSelectionRevision++;selected=null;selectedGroup=null;applyCountryUi();refreshCountryCopy();await reloadRailData();renderTransportFilters();renderOperatorFilters();renderRoutes();refreshFeatureCounts();renderSelected();toast(countryId==='fr'?'프랑스 철도 데이터로 전환했습니다.':countryId==='uk'?'영국 철도 데이터로 전환했습니다.':countryId==='th'?'태국 철도 데이터로 전환했습니다.':countryId==='hk'?'홍콩 철도 데이터로 전환했습니다.':countryId==='kr'?'대한민국 교통 데이터로 전환했습니다.':'일본 철도 데이터로 전환했습니다.')});
$('#transport-mode-tabs').addEventListener('click',event=>{const button=event.target.closest('[data-transport-group]');if(!button)return;transportGroup=button.dataset.transportGroup;category='all';regionFilter='all';operatorFilter='all';routeSelectionRevision++;selected=null;selectedGroup=null;routeRenderLimit=96;renderTransportFilters();renderOperatorFilters();renderRoutes();renderSelected()});
$('#region-tabs').addEventListener('click',event=>{const button=event.target.closest('[data-region]');if(!button)return;regionFilter=button.dataset.region;if(countryId!=='uk'&&countryId!=='fr'){category='all';operatorFilter='all';}routeSelectionRevision++;selected=null;selectedGroup=null;routeRenderLimit=96;renderTransportFilters();renderOperatorFilters();renderRoutes();renderSelected()});
$('#category-tabs').addEventListener('click',e=>{const button=e.target.closest('[data-category]');if(!button)return;category=button.dataset.category;if(countryId!=='uk'&&countryId!=='fr')operatorFilter='all';routeSelectionRevision++;selected=null;selectedGroup=null;routeRenderLimit=96;renderTransportFilters();renderOperatorFilters();renderRoutes();renderSelected();if(countryId==='jp'&&category==='limited-express')void ensureFamousExpressRoutes()});
$('#operator-filters').addEventListener('click',e=>{const button=e.target.closest('[data-operator]');if(!button)return;operatorFilter=button.dataset.operator;routeSelectionRevision++;selected=null;selectedGroup=null;routeRenderLimit=96;renderOperatorFilters();renderRoutes();renderSelected()});
$('#route-search').addEventListener('input',debounce(()=>{routeRenderLimit=96;renderRoutes()},140));
$('#route-grid').addEventListener('click',e=>{const hkLine=e.target.closest('[data-hk-line-family]');if(hkLine){const r=filteredRoutes().find(r=>r.countryId==='hk'&&r.canonicalLineId===hkLine.dataset.hkLineFamily&&!koreanRouteUnavailableReason(r));if(r){selectedGroup=null;void chooseRoute(r.id)}else toast('선택 가능한 홍콩 운행계통이 없습니다.');return}const hkTram=e.target.closest('[data-hk-tram-family]');if(hkTram){const r=filteredRoutes().find(r=>r.countryId==='hk'&&r.canonicalLineId==='hk-tramway'&&!koreanRouteUnavailableReason(r));if(r){selectedGroup=null;void chooseRoute(r.id)}else toast('선택 가능한 홍콩 트램 계통이 없습니다.');return}const krFamily=e.target.closest('[data-kr-family]');if(krFamily){const r=filteredRoutes().find(r=>krLineFamily(r)===krFamily.dataset.krFamily);if(r){selectedGroup=null;void chooseRoute(r.id)}return}if(e.target.closest('[data-route-more]')){routeRenderLimit+=96;renderRoutes();return}const group=e.target.closest('[data-route-group]');if(group){routeSelectionRevision++;selected=null;selectedGroup=group.dataset.routeGroup;renderSelected();renderRoutes();return}const random=e.target.closest('[data-random-route]');if(random){const playable=filteredRoutes().filter(r=>!koreanRouteUnavailableReason(r));if(playable.length)chooseRoute(playable[Math.floor(Math.random()*playable.length)].id);return}const card=e.target.closest('[data-route]');if(card){selectedGroup=null;chooseRoute(card.dataset.route)}});
$('#selected-line-preview').addEventListener('click',e=>{const branch=e.target.closest('[data-route]');if(branch){selectedGroup=null;chooseRoute(branch.dataset.route);return}if(e.target.closest('[data-selected-ranking]')&&selected){globalThis.TRTLeaderboard?.openRoute(selected);return}if(e.target.closest('[data-selected-play]')&&selected){openSetup(selected);return}if(e.target.closest('[data-selected-free-drive]')&&selected){startFreeDrive(selected);return}});
$('#clear-route-selection').addEventListener('click',()=>{routeSelectionRevision++;selected=null;selectedGroup=null;renderSelected();renderRoutes()});
$('#selected-route-plan').addEventListener('click',()=>{if(selected)void prepareFreeDrive(selected,0,true)});
$('#game-free-drive-tabs')?.addEventListener('click',event=>{
  const button=event.target.closest('[data-free-drive-tab]');if(!button||!game?.freeDriveMode||game.phase==='ARRIVING')return;
  const state=freeDrive?.snapshot();if(!state)return;
  const tabs=freeDriveRouteTabs(state),index=tabs.findIndex(item=>item.id===button.dataset.freeDriveTab);if(index<0)return;
  if(!freeDrive?.selectRoute(tabs[index].id))toast('환승 노선의 역 좌표를 확인할 수 없습니다.');
});
document.addEventListener('keydown',event=>{
  if(event.key!=='Tab'||event.isComposing||game?.typing?.isComposing?.()||currentScreen!=='game'||!game?.freeDriveMode||game.phase==='ARRIVING')return;
  const state=freeDrive?.snapshot();if(!state)return;
  const tabs=freeDriveRouteTabs(state);if(tabs.length<2)return;
  event.preventDefault();
  const active=tabs[(freeDriveTabIndex+(event.shiftKey?-1:1)+tabs.length)%tabs.length];
  if(freeDrive?.selectRoute(active.id))toast(`TAB · ${active.route?.line?.ko||active.route?.line?.ja||active.id}`);
  else toast('환승 노선의 역 좌표를 확인할 수 없습니다.');
});
document.addEventListener('click',e=>{
  const freeMove=e.target.closest('[data-free-to][data-free-route]');
  if(freeMove&&game?.freeDriveMode){
    e.preventDefault();
    if(game.phase==='ARRIVING')return;
    // Choosing a station changes the typing target; movement requires typing it.
    const chosen=game.chooseFreeDriveTarget(freeMove.dataset.freeTo,freeMove.dataset.freeRoute);
    if(!chosen)toast('다음 역을 선택하지 못했습니다.');
    else renderGameFreeDriveOptions(freeDrive?.snapshot());
    return;
  }
  const create=e.target.closest('[data-action="custom-new"]');if(create){editor.createNew();go('custom-editor');return}const featured=e.target.closest('[data-feature-route]');if(featured){chooseRoute(featured.dataset.featureRoute);return}const card=e.target.closest('[data-library-route]');if(!card)return;const route=storage.routes().find(r=>r.id===card.dataset.libraryRoute);if(!route)return;if(e.target.closest('[data-library-play]'))openSetup(route);else if(e.target.closest('[data-library-free-drive]'))startFreeDrive(route);else if(e.target.closest('[data-library-edit]')){editor.loadRoute(route);go('custom-editor')}else if(e.target.closest('[data-library-delete]')&&confirm('이 노선을 삭제할까요?')){storage.deleteRoute(route.id);refreshRoutes();renderCustomLibrary();toast('노선을 삭제했습니다.')}});
$('#setup-form').addEventListener('submit',e=>{e.preventDefault();if(e.target.querySelector('button[type="submit"]')?.disabled)return;const data=new FormData(e.target),settings=storage.settings(),stationLabel=['ja','ja-romaji'].includes(settings.stationLabel)?settings.stationLabel:'ja',choiceId=String(data.get('journeyDestination')||''),choice=(koreaFamilyChoices||actualOperatingChoices(selected)).find(item=>item.id===choiceId);if(!choice)return toast('실제 운행계통을 선택해 주세요.');if(selected?.countryId==='jp'){const state=operatingChoiceStatus(choice.sourceChoice||choice,choice.sourceRouteId?(builtin.find(r=>r.id===choice.sourceRouteId)||routes.find(r=>r.id===choice.sourceRouteId)):selected);if(!state.playable)return toast('운행 불가: '+state.reason)}let resolved=null,lastService=null;try{resolved=resolveOperatingChoice(choice.sourceChoice||choice,choice.sourceRouteId?(builtin.find(r=>r.id===choice.sourceRouteId)||routes.find(r=>r.id===choice.sourceRouteId)):selected);lastService=resolved.service||null}catch(error){console.error('Service journey resolution failed:',error);return toast(`운행계통 오류: ${error.message}`)}lastRunRoute=resolved.route;if(!lastRunRoute)return toast('운행계통 데이터를 준비하지 못했습니다.');lastOptions={boardingStationId:resolved.boardingStationId??null,mode:data.get('mode'),inputMode:data.get('inputMode')||'shadowing',difficulty:'normal',researchPreview:resolved.researchPreview===true,service:resolved.service?.id||choice.legacyServiceId||'local',direction:resolved.direction||choice.direction||'forward',display:'ja',input:'ko',stationAdvance:data.get('stationAdvance')||settings.stationAdvance,mapMode:$('#game-map-mode').value,stationLabel,mapLabels:settings.mapLabels,motion:settings.motion,reducedMotion:settings.reducedMotion,sound:settings.sound,serviceJourney:resolved.journey||null,serviceJourneyId:resolved.journeyId||choice.journeyId||null,servicePattern:resolved.pattern||null,trainType:resolved.trainType||choice.trainType||null,destinationStationId:resolved.destinationStationId||choice.destinationId,throughServiceId:choice.throughServiceId||resolved.pattern?.throughServiceId||lastRunRoute.throughService?.id||null,trainTypeContexts:resolved.trainTypeContexts||[]};$('#map-view-toggle').textContent=lastOptions.mapMode==='geographic'?'SCHEMATIC':'GEOGRAPHIC';try{if(lastRunRoute.dataKind==='trainService'&&!(lastRunRoute.geometryReady===true&&Array.isArray(lastRunRoute.geometry)&&lastRunRoute.geometry.length>2))return toast('특급열차 실제 선형이 준비되지 않았습니다.');if(game.start(lastRunRoute,lastOptions)){go('game');game.focusInput()}else toast('특급열차 운행 시작에 실패했습니다. 노선 정보를 다시 확인해 주세요.')}catch(error){console.error('Game launch failed:',error);toast('운행 시작 오류: '+(error?.message||'알 수 없는 오류'))}});
$('#retry-game').addEventListener('click',()=>{if(game.start(lastRunRoute||selected,lastOptions)){go('game');game.focusInput()}});
$('#map-view-toggle').addEventListener('click',()=>game.toggleMapMode());
$('#settings-form').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target),settings={...storage.settings(),theme:f.get('theme'),stationAdvance:f.get('stationAdvance'),display:'ja',input:'ko',mapMode:f.get('mapMode'),stationLabel:f.get('stationLabel'),mapLabels:f.get('mapLabels'),sound:f.get('sound')==='on',motion:f.get('motion')==='on',reducedMotion:f.get('reducedMotion')==='on'};storage.saveSettings(settings);applyTheme(settings.theme);document.body.classList.toggle('reduce-motion',settings.reducedMotion);toast('설정을 저장했습니다.')});
const settings=storage.settings(),sf=$('#settings-form').elements;sf.theme.value=settings.theme;sf.stationAdvance.value=settings.stationAdvance;sf.mapMode.value=settings.mapMode;sf.stationLabel.value=['ja','ja-romaji'].includes(settings.stationLabel)?settings.stationLabel:'ja';sf.mapLabels.value=settings.mapLabels;sf.sound.checked=settings.sound;sf.motion.checked=settings.motion;sf.reducedMotion.checked=settings.reducedMotion;applyTheme(settings.theme);document.body.classList.toggle('reduce-motion',settings.reducedMotion);matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{if(storage.settings().theme==='system')applyTheme('system')});
$('#game-theme-toggle').addEventListener('click',()=>{const current=document.documentElement.dataset.theme,next=current==='dark'?'light':'dark',updated={...storage.settings(),theme:next};storage.saveSettings(updated);sf.theme.value=next;applyTheme(next);game.refreshMap()});
const updateClock=()=>$('#clock').textContent=new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date());updateClock();setInterval(updateClock,1000);
function setFeature(next){featureIndex=(next+3)%3;$$('[data-feature-index]').forEach((card,i)=>card.classList.toggle('active',i===featureIndex));$$('[data-slide-to]').forEach((dot,i)=>dot.classList.toggle('active',i===featureIndex));$('#feature-counter').textContent=`0${featureIndex+1} / 03`}
function restartFeatureTimer(){clearInterval(featureTimer);if(matchMedia('(prefers-reduced-motion: reduce)').matches||document.body.classList.contains('reduce-motion'))return;featureTimer=setInterval(()=>setFeature(featureIndex+1),7000)}
document.querySelector('.feature-controls').addEventListener('click',e=>{const direction=e.target.closest('[data-slide]')?.dataset.slide,to=e.target.closest('[data-slide-to]')?.dataset.slideTo;if(direction)setFeature(featureIndex+(direction==='next'?1:-1));if(to!==undefined)setFeature(+to);restartFeatureTimer()});
$('#feature-viewport').addEventListener('mouseenter',()=>clearInterval(featureTimer));$('#feature-viewport').addEventListener('mouseleave',restartFeatureTimer);restartFeatureTimer();
$('#library-import').addEventListener('change',async e=>{await editor.import(e.target.files[0]);e.target.value='';renderCustomLibrary();go('custom-editor')});
document.addEventListener('trt:cloud-restored',()=>{if(currentScreen==='records')renderStats()});
initAuth(storage);applyCountryUi();refreshCountryCopy();renderHome();renderCustomLibrary();refreshRoutes();freeDrive?.setNetwork(freeDriveNetworkRoutes());renderHomeNetwork();if(currentScreen==='records')renderStats();if(['game','game-setup','result'].includes(currentScreen)){window.TRTNavigation?.showScreen('rail-map',{history:'replace'});toast('노선을 먼저 선택해 주세요.')}
async function reloadRailData(){const summary=$('#data-summary');dataLoading=true;summary.classList.remove('error','has-count-chips');summary.textContent=`${countryId==='tw'?'대만 철도':countryId==='hk'?'홍콩 철도':countryId==='kr'?'대한민국 대중교통':'일본 전국 철도'} 카탈로그를 불러오는 중...`;try{const edits=await loadEditorNameOverrides();
    // The published file and the user's local unified-editor drafts now share one name source.
    // Apply editable Korean service names to source catalogs before routes are normalized.
    const serviceNames=edits.services||{},legacy=globalThis.TRT_SERVICE_CATALOG||{},patterns=globalThis.TRT_TOKYO_SERVICE_PATTERNS||{};
    const serviceEdit=value=>typeof value==='string'?{ko:value}:value&&typeof value==='object'?value:{};
    const applyServiceEdit=(target,value)=>{
      const edit=serviceEdit(value),name=typeof edit.ko==='string'?edit.ko.trim():'';
      if(name){target.nameKo=name;target.names={...(target.names||{}),ko:name};}
      if(/^#[0-9a-f]{6}$/i.test(edit.color||''))target.color=edit.color.toUpperCase();
    };
    for(const [lineId,items] of Object.entries(legacy))for(const service of items||[])
      applyServiceEdit(service,serviceNames['legacy:'+lineId+':'+service.id]??serviceNames[service.id]);
    for(const kind of ['trainTypes','servicePatterns','branches'])for(const item of patterns[kind]||[])
      applyServiceEdit(item,serviceNames[kind+':'+item.id]);
    // Korean labels and RGB colors for nationwide through services use stable spec IDs.
    for(const spec of globalThis.TRT_RAIL_SYSTEM?.throughServices||[])
      applyServiceEdit(spec,serviceNames['through:'+spec.id]);
    // Train-level service branches are independent choices and keep their own IDs.
    for(const service of globalThis.TRT_RAIL_SYSTEM?.trainServices||[]){
      applyServiceEdit(service,serviceNames['trainService:'+service.id]);
      for(const branch of service.branches||[])
        applyServiceEdit(branch,serviceNames['trainService:'+service.id+':'+branch.id]);
    }
    const loaded=await loadTransportData(countryId,koreaPlayMode);railDataRepository.configure({operators:loaded.operators,lines:loaded.lines,stations:loaded.stations,assets:loaded.assets});builtin=loaded.lines.map(route=>railDataRepository.resolveRoute(route)).filter(route=>route.id!=='line-11301--tokaidohonsen-tokyo-atami'); // Canonical JR East Tokyo–Atami is line-11301; exclude stale bundled duplicate.
    if(countryId==='jp')builtin.push(...buildFamousLimitedExpressRoutes(builtin));stations=[...railDataRepository.stations.values()].map(station=>({id:station.id,stationMasterId:station.id,sourceStationId:station.id,ja:station.names.ja,kana:station.names.kana,ko:station.names.ko,romaji:station.names.en,latitude:station.coordinates.lat,longitude:station.coordinates.lng}));stations=stations.filter(station=>FEATURE_FLAGS.visibleJapanRegion!=='tokyo-area'||!globalThis.TRT_TOKYO_AREA||countryId==='kr'||globalThis.TRT_TOKYO_AREA.stationIds.includes(station.id));if(countryId==='th')stations=builtin.flatMap(r=>r.stations.map(s=>({...s,countryId:'th'})));if(countryId==='tw')stations=builtin.flatMap(r=>r.stations.map(s=>({...s,countryId:'tw'})));
    // Non-lazy countries (Taiwan/Macau and preloaded Japan) must provide a
    // traversable railway graph as well as a searchable station list.
    // Lazy countries continue to hydrate indexed route payloads on search.
    const eagerRail=builtin.filter(route=>route.countryId===countryId&&route.category!=='custom'&&
      route.playable!==false&&route.visibility!=='internal'&&!route.lazy&&
      Array.isArray(route.stations)&&route.stations.length>=2&&customRailEligible(route));
    editor.syncCountry(countryId);
    editor.setRailNetwork(eagerRail,{countryId});
    const stationKey=station=>customStationSelectionKey(station,countryId);
    const editorStations=[...new Map([...stations,...eagerRail.flatMap(route=>route.stations)]
      .filter(station=>stationKey(station)).map(station=>[stationKey(station),{...station,countryId}])).values()];
    editor.setStationMaster(editorStations,{countryId});refreshRoutes();renderHome();if(countryId==='kr'){
  summary.textContent=`대한민국 대중교통 · ${builtin.length}개 노선·운행방향 · 실제 선형 기반 노선 선택 및 주행`;
}else if(countryId==='hk'){summary.textContent=`홍콩 철도 · ${builtin.filter(r=>r.playable===true&&r.releaseStatus==='ready').length}개 플레이 가능 방향 · 고속철도 제외 · 실제 선형 검증`;

}else if(countryId==='mo'){
  summary.textContent=`마카오 경전철 · ${builtin.length}개 영업 노선 · 양방향 플레이 · 실제 선로 기반`;
}else{
  const countChips=countryId==='tw'?[['전체',routes.length],...TAIWAN_CATEGORIES.filter(([id])=>!['all','custom'].includes(id)).map(([id,label])=>[label,routes.filter(r=>r.category===id).length])]:[['전체',routes.length],['JR',routes.filter(r=>r.category==='jr').length],['지하철',routes.filter(r=>r.category==='subway').length],['사철',routes.filter(r=>r.category==='private').length],['제3섹터',routes.filter(r=>r.category==='third-sector').length],['트램',routes.filter(r=>r.category==='tram').length],['신칸센',routes.filter(r=>r.category==='shinkansen').length]];
  summary.innerHTML=`<span class="data-summary-title">${countryId==='tw'?'대만 철도':'일본 전국 철도'}</span>${countChips.map(([label,count])=>`<span class="data-summary-chip"><span class="data-summary-chip-label">${label}</span><strong class="data-summary-chip-value">${count}</strong></span>`).join('')}`;
  summary.classList.add('has-count-chips');
}
if(loaded.fallbackUsed){
  const notice=document.createElement('span');notice.className='data-summary-notice';notice.textContent='⚠ 임시 복구 데이터 사용';summary.prepend(notice);
}
 if(countryId==='fr'){summary.textContent='프랑스 철도 · '+builtin.length+'개 노선';const note=document.createElement('p');note.textContent=loaded.sourceNotice;summary.append(note);}
 if(countryId==='uk'){summary.textContent='영국 철도 · '+builtin.length+'개 노선 · '+builtin.reduce((n,r)=>n+(r.serviceCount||0),0)+'개 검증 운행방향';const note=document.createElement('p');note.textContent=loaded.sourceNotice;summary.append(note);}
 else if(countryId==='th'){summary.textContent='태국 철도 · '+builtin.length+'개 노선 · '+builtin.reduce((n,r)=>n+(r.serviceCount||0),0)+'개 운행 방향';const note=document.createElement('p');note.className='th-source-notice';note.textContent=loaded.sourceNotice;summary.append(note);}
 dataLoading=false;if(countryId==='jp'&&category==='limited-express')void ensureFamousExpressRoutes();if(pendingRouteId){const id=pendingRouteId;pendingRouteId=null;chooseRoute(id)}return loaded}catch(error){console.error('App transport data initialization failed:',error);builtin=[];editor.setStationMaster([],{countryId});refreshRoutes();renderHome();dataLoading=false;summary.classList.add('error');summary.textContent='교통 데이터를 불러오지 못했습니다: '+(error?.message||'알 수 없는 오류')+' ';const retryButton=document.createElement('button');retryButton.dataset.retryData='';retryButton.textContent='다시 시도';summary.append(retryButton);return null}}
document.addEventListener('click',e=>{if(e.target.closest('[data-retry-data]'))reloadRailData()});
function runSanityChecks(){console.assert(routes.length>0,'Transport data must contain routes');if(countryId==='jp'){console.assert(routes.some(line=>line.id==='line-11302'),'Yamanote line is required');console.assert(routes.some(line=>line.id==='line-28001'),'Ginza line is required')}else console.assert(routes.length>0,'Korean catalog must contain routes');console.assert(routes.every(line=>line.lazy||(Array.isArray(line.stations)&&(line.stations.length>=2||(line.countryId==='tw'&&line.taiwanRoundTrip)))),'Every visible route must be playable or lazy-loadable')}
await reloadRailData();refreshFeatureCounts();if(['localhost','127.0.0.1'].includes(location.hostname))runSanityChecks();

// The editor and game share an origin. Re-read RGB-only edits without resetting a
// chosen service/direction or interrupting a journey already in progress.
const editorRgbFields=['color','color2','colorShape','routeFallbackColor'];
const editorRgbView=(edit,section)=>Object.entries(edit?.[section]||{}).map(([id,row])=>[id,...editorRgbFields.map(k=>row?.[k]??null)]).filter(row=>row.slice(1).some(v=>v!==null));
const editorRgbSignature=edit=>JSON.stringify([editorRgbView(edit,'lines'),editorRgbView(edit,'services')]);
const editorRgbRouteBase=new WeakMap();
function refreshPhysicalRouteRgb(route,oldOverrides,newOverrides){
  if(!route?.id)return;
  if(!editorRgbRouteBase.has(route))editorRgbRouteBase.set(route,route.lineColor);
  const ids=[route.id,route.canonicalLineId,route.physicalLineId].filter(Boolean);
  const find=(edits,key)=>ids.map(id=>edits?.lines?.[id]?.[key]).find(v=>v!==undefined);
  const oldColor=find(oldOverrides,'color'),newColor=find(newOverrides,'color');
  const oldSecondary=find(oldOverrides,'color2'),secondary=find(newOverrides,'color2');
  const oldShape=find(oldOverrides,'colorShape'),shape=find(newOverrides,'colorShape');
  if(/^#[0-9a-f]{6}$/i.test(newColor||'')){route.lineColor=newColor;route.lineTheme={...(route.lineTheme||{}),color:newColor};}
  else if(oldColor!==undefined){const base=globalThis.TRT_LINE_THEMES?.[route.id]?.color||editorRgbRouteBase.get(route);if(base){route.lineColor=base;route.lineTheme={...(route.lineTheme||{}),color:base}}}
  // A blank or removed optional field explicitly returns to the single/default appearance.
  if(oldSecondary!==undefined||secondary!==undefined)route.lineColor2=/^#[0-9a-f]{6}$/i.test(secondary||'')?secondary:'';
  if(oldShape!==undefined||shape!==undefined)route.lineColorShape=shape||'default';
}
let editorRgbRefreshPending=false,editorRgbRefreshBusy=false,editorRgbRefreshTimer=0,editorRgbDeferredBefore=null;
function scheduleEditorRgbRefresh(){
  editorRgbRefreshPending=true;
  if(editorRgbRefreshBusy||document.hidden||currentScreen==='game'||currentScreen==='free-drive')return;
  clearTimeout(editorRgbRefreshTimer);
  editorRgbRefreshTimer=setTimeout(()=>void refreshEditorRgbFromStorage(),180);
}
async function refreshEditorRgbFromStorage(){
  if(editorRgbRefreshBusy||document.hidden||currentScreen==='game'||currentScreen==='free-drive')return;
  if(dataLoading){scheduleEditorRgbRefresh();return;}
  editorRgbRefreshBusy=true;editorRgbRefreshPending=false;
  const before=editorRgbDeferredBefore||globalThis.TRT_EDITOR_OVERRIDES||{},signature=editorRgbSignature(before);
  try{
    const after=await loadEditorNameOverrides();
    if(currentScreen==='game'||currentScreen==='free-drive'||document.hidden){editorRgbDeferredBefore=before;editorRgbRefreshPending=true;return}
    editorRgbDeferredBefore=null;
    if(signature===editorRgbSignature(after))return;
    for(const route of new Set([...builtin,...routes,selected].filter(Boolean)))refreshPhysicalRouteRgb(route,before,after);
    if(currentScreen==='rail-map'){renderRoutes();renderSelected();}
    else if(currentScreen==='game-setup'&&selected){
      const choiceId=$('#journey-destination')?.value||'';
      $('#setup-route')?.style.setProperty('--ticket-color',selected.lineColor);
      $('#screen-setup')?.style.setProperty('--svc-accent',selected.lineColor);
      if(choiceId)configureJourneyPicker(choiceId);
      else window.TRTMapPicker?.update({countryId:selected.countryId||countryId,selected,hydrate:hydrateRailLine});
    }
  }catch(error){console.warn('Editor RGB refresh failed:',error);}
  finally{editorRgbRefreshBusy=false;if(editorRgbRefreshPending)scheduleEditorRgbRefresh()}
}
window.addEventListener('storage',event=>{
  const key=event.key||'';
  if(key==='subtype-editor-published-pending-v1'||(key.startsWith('metrot-korean-edit-')&&/-(?:lines|services)(?:-|$)/.test(key)))scheduleEditorRgbRefresh();
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleEditorRgbRefresh()});
window.addEventListener('focus',scheduleEditorRgbRefresh);
window.addEventListener('trt:screenchange',()=>{if(editorRgbRefreshPending&&currentScreen!=='game'&&currentScreen!=='free-drive')scheduleEditorRgbRefresh()});
window.addEventListener('storage',event=>{if(event.key==='subtype-thai-names-v1'&&countryId==='th'){builtin.forEach(thailandPresentation);refreshRoutes();renderRoutes();renderSelected();renderHome();if(game?.route?.countryId==='th'&&!game.finished){thailandPresentation(game.route);for(const station of game.sequence||[])Object.assign(station,thailandNames(station));game.fitPrompt();if(game.phase==='TYPING'){game.typing.setTarget(game.answerValues(game.targetStation()));game.renderKoreanProgress();game.syncDebug()}}}});
