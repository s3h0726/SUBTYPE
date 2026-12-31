import{thailandPresentation,renderThailandGameDisplay}from'./thailand-network.js';
import{renderTaiwanGameDisplay,taiwanNameMarkup,taiwanDirectionNames}from'./taiwan-display.js';
import{taiwanKoreanPresentation}from'./taiwan-network.js';
import{hongKongRouteBlockReason}from'./hong-kong-policy.js';
import{koreanRouteBlockReason}from'./korean-access-policy.js';
import{FEATURE_FLAGS}from'./feature-flags.js';
import{$,escapeHtml,formatTime,toast,koreanStationDisplayName,koreanRouteDisplayText,customStationNames}from'./utils.js';
import{TypingController}from'./typing.js';
import{TypingStatistics}from'./statistics-engine.js';
import{renderGameMap,setTrainTypingProgress}from'./route-renderer.js';
import{lineBadgeMarkup,lineBadgeMeta}from'./line-badge.js';
import{resolveTransportStopTemplate}from'./transport-stop-templates.js';
import{resolvePlayableRoute}from'./route-integrity.js';
import{restoreKrBusLatinStation,restoreKrBusLatinRoute}from'./data-loader.js';
import{buildTypingModel}from'./typing-model.js';
import{operatorLogoMarkup}from'./asset-renderer.js';
// These dedicated service badges show the selected service without altering the
// physical line stripe, symbol, or station nameplate brand.
function selectedJpServiceColor(route,service){
 if(route?.countryId!=='jp'&&!/^#[0-9a-f]{6}$/i.test(service?.color2||route?.serviceColor2||''))return '';
 return [service?.color,route.serviceColor].find(value=>/^#[0-9a-f]{6}$/i.test(value||''))?.toUpperCase()||'';
}
export function setJpGameServicePaint(route,service){
 const color=selectedJpServiceColor(route,service);
 const raw2=service?.color2??route?.serviceColor2,secondary=/^#[0-9a-f]{6}$/i.test(raw2||'')?raw2.toUpperCase():'';
 for(const id of ['#game-service-name','#station-service-footer','#departure-service']){
   const el=$(id);if(!el)continue;
   el.style.borderInlineStart='';
   if(color&&secondary){el.dataset.serviceColor2=secondary;el.style.setProperty('--service-color2',secondary)}else{if(el.dataset)delete el.dataset.serviceColor2;el.style.removeProperty?.('--service-color2')}
   if(!color){if(el.dataset)delete el.dataset.jpServiceColor;el.style.removeProperty?.('--jp-service-color');el.style.removeProperty?.('--jp-service-ink');continue}
   const parts=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255),linear=parts.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4),luminance=.2126*linear[0]+.7152*linear[1]+.0722*linear[2];
   el.dataset.jpServiceColor=color;el.style.setProperty('--jp-service-color',color);el.style.setProperty('--jp-service-ink',luminance>.179?'#111111':'#FFFFFF');
 }
 return color;
}
const transportStopNoun=route=>route?.mode==='river_bus'?'선착장':['bus','village_bus','express_bus','brt'].includes(route?.mode)?'정류장':'역';
export const operatorVariantIndex=value=>{let hash=2166136261;for(const ch of String(value||'')){hash^=ch.codePointAt(0);hash=Math.imul(hash,16777619)}return Math.abs(hash>>>0)%6};
class Game{
  constructor({onFinish,onQuit,onFreeDriveMove}){
    this.onFinish=onFinish;this.onQuit=onQuit;this.onFreeDriveMove=onFreeDriveMove;this.timer=null;this.moveTimer=null;this.phase='IDLE';this.stats=new TypingStatistics();
    this.typing=new TypingController($('#typing-input'),{onChange:value=>this.onInput(value),onSubmit:answer=>this.correct(answer)});
    $('#pause-button').addEventListener('click',()=>this.togglePause());$('#resume-game').addEventListener('click',()=>this.togglePause(false));$('#quit-game').addEventListener('click',()=>this.stop(true));$('#next-station-button').addEventListener('click',()=>this.advance());
    $('#screen-game').addEventListener('pointerdown',event=>{if(this.phase==='TYPING'&&!event.target.closest('button,a,select,input,textarea'))this.focusInput()});
    document.addEventListener('keydown',event=>{if(!$('#screen-game').classList.contains('active'))return;if(event.key==='Escape'){event.preventDefault();this.togglePause()}if(event.code==='Space'&&this.phase==='CORRECT_WAITING'&&!this.typing.isComposing()){event.preventDefault();this.advance()}})
  }
  start(route,options={}){if(route?.countryId==='th')route=thailandPresentation(route);
    if(route?.countryId==='tw')route=taiwanKoreanPresentation(route);
    this.stop(false);if(route?.countryId==='kr'&&FEATURE_FLAGS.koreaRoutesReset){toast('한국 노선 점검 중입니다.');return false}if(hongKongRouteBlockReason(route)){toast(hongKongRouteBlockReason(route));return false}if(route?.countryId==='kr'&&(route.previewContract==='kr-research-v1'||route.playStatus==='RESEARCH_PLAYABLE'||route.releaseStatus==='research')){toast('정식 공개되지 않은 한국 철도 경로입니다.');return false}if(koreanRouteBlockReason(route)){toast('공개 여객 운행으로 검증되지 않은 자료입니다.');return false}
    route=restoreKrBusLatinRoute(railDataRepository.resolveRoute(route));if(koreanRouteBlockReason(route)){toast('공개 여객 운행으로 검증되지 않은 자료입니다.');return false}
    if(!route||!Array.isArray(route.stations)||route.stations.length<2){console.error('Cannot start invalid line:',route?.id||route);toast('플레이하려면 역이 2개 이상인 노선이 필요합니다.');return false}
    this.route=route;this.options={mode:'complete',difficulty:'normal',display:'ja',input:'ko',direction:'forward',stationAdvance:'auto',mapMode:'geographic',stationLabel:'ja',mapLabels:'normal',motion:true,...options};this.service=route.services?.find(service=>service.id===this.options.service)||route.services?.find(service=>service.id==='local')||route.services?.[0]||{id:'local',nameJa:'各駅停車',nameKo:'각역정차',nameEn:'Local',stops:route.stations.map(station=>station.id)};this.servicePattern=this.options.servicePattern||null;this.serviceJourney=this.options.serviceJourney||route.serviceJourney||null;this.trainType=this.options.trainType||null;this.trainTypeContexts=this.options.trainTypeContexts||route.trainTypeContexts||[];this.destinationStationId=this.options.destinationStationId||this.service.destinationStationId||null;
    if(route.countryId==='jp'){
      const selectedColor=selectedJpServiceColor(route,this.service);
      if(selectedColor){this.service={...this.service,color:selectedColor};route={...route,serviceColor:selectedColor};this.route=route}
    }

    try{this.resolvedRoute=resolvePlayableRoute(route,{direction:this.options.direction,service:this.service,boardingStationId:this.options.boardingStationId??null});if(route.dataKind==='trainService'&&this.resolvedRoute.fallbackGeometry)throw new Error('특급열차에는 실제 철도 선형이 필요합니다.')}catch(error){console.error('Route integrity blocked game start:',error);toast(`노선 무결성 오류: ${error.message}`);return false}
    this.sessionId=(this.sessionId||0)+1;this.serviceStations=this.resolvedRoute.stations;this.serviceStops=new Set(this.serviceStations.map(station=>station.id));this.mapRoute={...route,stations:this.resolvedRoute.stations.map(s=>route.countryId==='hk'&&route.category!=='custom'&&this.options.inputMode==='memory'?{...s,ko:''}:s),geometry:this.resolvedRoute.geometry,directedSegments:this.resolvedRoute.segments,sequenceOnly:this.resolvedRoute.sequenceOnly===true,renderKey:`${this.resolvedRoute.renderKey}::session-${this.sessionId}`};this.sequence=this.makeSequence();this.index=0;this.boarding=true;this.typedStationIds=[];this.visitedStationIds=[];this.errors=0;this.combo=0;this.maxCombo=0;this.comboPrefixUnits=0;this.started=performance.now();this.stats.reset(this.started);this.pausedTotal=0;this.pausedAt=0;this.finished=false;this.paused=false;this.phase='TYPING';
    const sign=$('#station-sign'),template=resolveTransportStopTemplate(route);sign.dataset.signStyle=template.style;sign.dataset.templateFamily=template.family;sign.dataset.templateSource=template.referenceSource;const stopNoun=transportStopNoun(route),serviceLabel=this.serviceLabel();$('#typing-stop-label').textContent=`한국어 ${stopNoun} 이름 입력`;$('#typing-input').placeholder=`한국어 ${stopNoun} 이름을 입력하세요`;$('#previous-stop-label').textContent=`이전 ${stopNoun}`;$('#following-stop-label').textContent=`다음 ${stopNoun}`;$('#target-stop-label').textContent=`목표 ${stopNoun}`;this.applyActiveBrand(this.sequence[0]);$('#station-service-footer').textContent=`${serviceLabel} 운행`;setJpGameServicePaint(this.route,this.service);
    $('#game-service-name').textContent=`${serviceLabel}${this.service.nameJa&&this.route.countryId!=='fr'?` · ${koreanRouteDisplayText(this.service.nameJa,this.route)}`:''}`;const origin=this.sequence[0],destination=this.sequence.at(-1);$('#service-origin-ja').textContent=this.route.category==='custom'?this.stationNativeName(origin):['kr','fr'].includes(this.route.countryId)?this.stationKoDisplay(origin.ko):origin.ja;$('#service-origin-ko').textContent=this.stationKoreanName(origin);$('#service-destination-ja').textContent=this.route.category==='custom'?this.stationNativeName(destination):['kr','fr'].includes(this.route.countryId)?this.stationKoDisplay(destination.ko):destination.ja;$('#service-destination-ko').textContent=this.stationKoreanName(destination);$('#service-stop-count').textContent=`${this.sequence.filter(s=>!s.loopArrivalOnly).length}개 ${transportStopNoun(route)}`;$('#service-route-summary').textContent=`${koreanRouteDisplayText(route.line.ko,route)} · ${serviceLabel}`;$('#service-direction-summary').textContent=`${this.stationKoreanName(origin)} → ${this.stationKoreanName(destination)}`;this.showDeparture();this.renderStation();this.updateHud();this.timer=setInterval(()=>this.tick(),50);this.typing.focus();return true
  }
  startFreeDrive(state){
    if(state?.route?.countryId==='kr'&&['bus','village_bus','express_bus','brt'].includes(state.route.mode))state={...state,route:restoreKrBusLatinRoute(state.route),station:restoreKrBusLatinStation(state.station)};
    this.stop(false);if(!state?.route||!state?.station||hongKongRouteBlockReason(state.route)||koreanRouteBlockReason(state.route))return false;
    this.sessionId=(this.sessionId||0)+1;this.freeDriveMode=true;this.freeDriveAwaitingStart=true;this.freeDriveSelectedEdge=null;this.finished=false;this.paused=false;this.phase='TYPING';this.started=performance.now();this.pausedTotal=0;this.pausedAt=0;this.errors=0;this.combo=0;this.maxCombo=0;this.comboPrefixUnits=0;this.typedStationIds=[];this.visitedStationIds=[];this.stats.reset(this.started);
    document.body.dataset.freeDrive='true';$('#screen-game')?.classList.add('free-drive-active');
    const box=$('#typing-input').closest('.typing-box');box.hidden=false;$('#ko-progress').hidden=false;$('#next-station-button').hidden=true;$('#pause-button').hidden=true;
    this.renderFreeDriveState(state);this.timer=setInterval(()=>this.tick(),100);this.typing.focus();return true
  }
  setFreeDriveStartTarget(station){
    if(!this.freeDriveMode||!station)return;
    if(this.route?.countryId==='kr'&&['bus','village_bus','express_bus','brt'].includes(this.route.mode))station=restoreKrBusLatinStation(station);
    this.freeDriveTarget={kind:'start',station};renderTaiwanGameDisplay(this);this.phase='TYPING';this.comboPrefixUnits=0;
    const input=$('#typing-input');input.readOnly=false;input.disabled=this.paused;input.closest('.typing-box').hidden=false;input.closest('.typing-box').classList.remove('waiting');
    $('#station-context').textContent='출발역 입력 · 자유주행';$('#input-status').textContent=this.route?.countryId==='kr'?'입력':'TYPE';$('#input-status').style.color='';$('#next-station-button').hidden=true;
    if(this.route?.countryId==='th')renderThailandGameDisplay(this);if(this.route?.countryId==='tw')renderTaiwanGameDisplay(this);this.typing.setTarget(this.answerValues(station));this.renderKoreanProgress();if(!this.paused)this.typing.focus()
  }
  freeDriveFollowingStation(edge){
    const stops=edge?.route?.stations;
    if(!Array.isArray(stops)||!Number.isInteger(edge.index))return null;
    const direction=edge.direction===-1?-1:1;
    // The right-hand station is AFTER the typed destination, not the
    // destination currently shown in the centre of the sign.
    const next=stops[edge.index+direction];
    if(next)return next;
    if(direction>0&&stops.length>2&&stops[0]?.id===stops.at(-1)?.id)return stops[1];
    if(edge.route.loop&&stops.length>2)return stops[direction>0?0:stops.length-1]||null;
    // At a bidirectional terminus the train will turn back onto the same
    // verified line; do not suggest an unverified reverse one-way journey.
    const reverseAllowed=edge.route.countryId!=='hk'&&!edge.route.oneWay&&
      !(edge.route.countryId==='kr'&&edge.route.schemaVersion===2);
    return reverseAllowed?stops[edge.index-direction]||null:null;
  }
  setFreeDriveTypingTarget(edge,station){
    if(!this.freeDriveMode||!edge||!station)return;
    const serving=edge.route||this.route;
    if(serving?.countryId==='kr'&&['bus','village_bus','express_bus','brt'].includes(serving.mode))station=restoreKrBusLatinStation(station);
    const following=this.freeDriveFollowingStation(edge);
    this.freeDriveTarget={to:edge.to,routeId:edge.routeId,index:edge.index,station,following,fromKey:this.freeDriveState?.node?.key||null};
    // Every country must show the station the player is actually typing.
    // Previously only Hong Kong updated the sign; Japan/Korea/Taiwan showed the previous station.
    const ko=this.stationKoDisplay(station.ko)||station.ja||'';
    $('#prompt-main').textContent=this.route?.countryId==='kr'?ko:station.ja||ko;
    $('#prompt-ko').textContent=ko;
    $('#prompt-ko').classList.remove('memory-hidden');
    $('#prompt-kana').textContent=this.stationKoDisplay(station.kana)||'';
    $('#prompt-sub').textContent=this.stationKoDisplay(station.romaji)||'';
    $('#station-context').textContent='다음역 입력 · 자유주행';
    const badge=$('#station-badge');badge.textContent=station.hasOfficialStationCode?station.officialCode:'';badge.hidden=!badge.textContent;
    const destination=edge.direction<0?edge.route.stations[0]:edge.route.stations.at(-1);
    const nextKo=this.stationKoDisplay(following?.ko)||'';
    $('#next-station-name').textContent=nextKo||'종착역';$('#next-station-ko').textContent=nextKo;
    $('#next-station-romaji').textContent=following?(this.route?.countryId==='kr'?nextKo:[following.ja||'',following.romaji||''].filter(Boolean).join(' · ')):'';
    $('#next-station').textContent=ko||'';
    $('#service-destination-ja').textContent=['kr','fr'].includes(this.route.countryId)?this.stationKoDisplay(destination.ko):destination.ja||'';
    $('#service-destination-ko').textContent=this.stationKoDisplay(destination.ko)||'';
    $('#service-direction-summary').textContent=`${this.stationKoDisplay(this.currentStation()?.ko||'')} → ${this.stationKoDisplay(destination.ko||'')}`;
    this.applyActiveBrand(station);
    this.applyKorailNameplateNames(station,this.currentStation(),following);this.applyEnodenNameplate(station,this.currentStation(),following);this.applyTokyoMetroNameplate(station,this.currentStation(),following,{freeDrive:true});this.applyFourOperatorPhotoSign(station,this.currentStation(),following,{freeDrive:true});
    if(this.mapRoute)this.mapReady=renderGameMap(this.mapRoute,this.index,{motion:true,nextRouteIndex:edge.index});
    this.phase='TYPING';this.comboPrefixUnits=0;
    const input=$('#typing-input');input.readOnly=false;input.disabled=this.paused;input.closest('.typing-box').hidden=false;input.closest('.typing-box').classList.remove('waiting');
    $('#input-status').textContent=this.route?.countryId==='kr'?'입력':'TYPE';$('#input-status').style.color='';$('#next-station-button').hidden=true;
    if(this.route?.countryId==='tw')renderTaiwanGameDisplay(this);
    this.fitPrompt();this.typing.setTarget(this.answerValues(station));this.renderKoreanProgress();if(!this.paused)this.typing.focus()
  }
  chooseFreeDriveTarget(to,routeId){
    if(!this.freeDriveMode||this.paused||this.finished||this.phase!=='TYPING')return false;
    const edge=(this.freeDriveState?.edges||[]).find(item=>item.to===to&&item.routeId===routeId);
    if(!edge)return false;
    const station=edge.station||edge.route?.stations?.[edge.index];
    if(!station)return false;
    // Choosing a button only changes the typing target. Moving requires the correct answer.
    this.freeDriveSelectedEdge=edge;
    if(!this.freeDriveAwaitingStart)this.setFreeDriveTypingTarget(edge,station);
    return true;
  }
  renderFreeDriveState(state){
    if(!state?.route||!state?.station)return;
    this.freeDriveSelectedEdge=null;
    const route=railDataRepository.resolveRoute(state.route),station=state.station,index=Math.max(0,state.stationIndex||0);
    // A TAB interchange changes the boarding platform without driving to a
    // neighbor. Hong Kong must type that new line's current stop first.
    const previousState=this.freeDriveState;
    if(route.countryId==='hk'&&previousState?.node?.key&&previousState.node.key===state.node?.key&&previousState.routeId!==state.routeId)this.freeDriveAwaitingStart=true;
    this.route=route;this.freeDriveState=state;this.options={mode:'free-drive',mapMode:'geographic',mapLabels:'normal',motion:true,reducedMotion:false};this.service={id:'free-drive',nameJa:'自由走行',nameKo:'자유주행',nameEn:'Free Drive',stops:route.stations.map(item=>item.id)};
    try{this.resolvedRoute=resolvePlayableRoute(route,{direction:'forward',service:this.service})}catch{this.resolvedRoute={stations:route.stations,geometry:route.geometry||[],segments:route.directedSegments||[]}}
    this.serviceStations=this.resolvedRoute.stations||route.stations;this.serviceStops=new Set(this.serviceStations.map(item=>item.id));this.mapRoute={...route,stations:this.serviceStations,geometry:this.resolvedRoute.geometry||route.geometry||[],directedSegments:this.resolvedRoute.segments||route.directedSegments||[],serviceColor:undefined,serviceColor2:undefined,serviceColorShape:undefined,renderKey:`${route.id}::free-drive`};this.sequence=this.serviceStations;this.index=Math.max(0,Math.min(index,this.sequence.length-1));this.boarding=false;
    const sameRoute=(state.edges||[]).filter(edge=>edge.routeId===route.id),prevEdge=sameRoute.find(edge=>edge.direction<0),nextEdge=sameRoute.find(edge=>edge.direction>0),prev=prevEdge?this.sequence[prevEdge.index]:this.sequence[this.index-1],next=nextEdge?this.sequence[nextEdge.index]:this.sequence[this.index+1];
    this.applyActiveBrand(station);const sign=$('#station-sign');sign.classList.remove('sign-enter');void sign.offsetWidth;sign.classList.add('sign-enter');
    $('#prompt-main').textContent=route?.countryId==='kr'?(this.stationKoDisplay(station.ko)||station.ja||''):(station.ja||'');$('#prompt-ko').textContent=this.stationKoDisplay(station.ko)||'';$('#prompt-ko').classList.remove('memory-hidden');$('#prompt-kana').textContent=this.stationKoDisplay(station.kana)||'';$('#prompt-sub').textContent=this.stationKoDisplay(station.romaji)||'';$('#station-context').textContent='현재역 · 자유주행';
    const badge=$('#station-badge'),officialCode=station.hasOfficialStationCode?station.officialCode:'';badge.textContent=officialCode;badge.hidden=!officialCode;
    // The left sign says CURRENT station: show the graph's current station, not the previous neighbor.
    $('#previous-station-name').textContent=this.stationKoDisplay(station.ko)||'—';$('#previous-station-ko').textContent=this.stationKoDisplay(station.ko)||'';$('#previous-station-romaji').textContent=route.countryId==='kr'?this.stationKoDisplay(station.ko):`${station.ja||''} · ${station.romaji||''}`;
    $('#previous-stop-label').textContent='현재 역';$('#following-stop-label').textContent='다음 역';
    $('#next-station-name').textContent=this.stationKoDisplay(next?.ko)||'—';$('#next-station-ko').textContent=this.stationKoDisplay(next?.ko)||'';$('#next-station-romaji').textContent=next?`${route.countryId==='kr'?this.stationKoDisplay(next.ko):next.ja||''} · ${next.romaji||''}`:'';
    this.applyKorailNameplateNames(station,station,next);this.applyEnodenNameplate(station,station,next);this.applyTokyoMetroNameplate(station,station,next,{freeDrive:true});this.applyFourOperatorPhotoSign(station,prev,next,{freeDrive:true});
    $('#next-station').textContent='이동할 역 선택';$('#station-service-footer').textContent='자유주행';
    setJpGameServicePaint(null,null);$('#game-service-name').textContent=route.countryId==='fr'?'자유주행':'FREE DRIVE · 自由走行';$('#service-origin-ja').textContent=['kr','fr'].includes(route.countryId)?this.stationKoDisplay(station.ko):station.ja||'';$('#service-origin-ko').textContent=this.stationKoDisplay(station.ko)||'';$('#service-destination-ja').textContent=route.countryId==='fr'?'자유주행':'自由';$('#service-destination-ko').textContent='자유주행';$('#service-stop-count').textContent=`${state.historyLength||1}개 역 이동`;$('#service-route-summary').textContent=`${route.line?.ko||route.line?.ja||''} · 자유주행`;$('#service-direction-summary').textContent='앞·뒤 역을 선택해 자유롭게 이동';
    $('#hud-progress').textContent=`${state.historyLength||1} VISITED`;$('#hud-cpm').textContent='—';$('#hud-accuracy').textContent='—';$('#hud-combo').textContent=`환승 ${state.transferCount||0}`;
    this.updateJourneyProgress(null,`${state.historyLength||1}개 역 방문 · 자유주행`);
    const defaultEdge=sameRoute.find(edge=>edge.direction===(state.travelDirection===-1?-1:1))||sameRoute.find(edge=>edge.direction>0)||sameRoute.find(edge=>edge.direction<0);
    if(this.freeDriveAwaitingStart)this.setFreeDriveStartTarget(station);
    else if(defaultEdge){const targetStation=defaultEdge.route?.stations?.[defaultEdge.index]||null;if(targetStation)this.setFreeDriveTypingTarget(defaultEdge,targetStation)}else{this.freeDriveTarget=null;this.phase='AT_TERMINAL';$('#typing-input').readOnly=true;$('#station-context').textContent='종착역 도착 · 환승 노선을 선택하세요';$('#input-status').textContent='ARRIVED';}
    if(this.route?.countryId==='tw')renderTaiwanGameDisplay(this);if(route.countryId==='fr')this.fitPrompt();this.mapReady=renderGameMap(this.mapRoute,this.index,{mapMode:'geographic',stationLabel:this.route?.countryId==='fr'?'ko':'ja-ko',mapLabels:'normal',motion:true,serviceStops:[...this.serviceStops],previousRouteIndex:Math.max(0,this.index-1),nextRouteIndex:this.freeDriveTarget?.index??Math.min(this.mapRoute.stations.length-1,this.index+1)});
  }
  serviceLabel(){const train=this.trainType?.names?.ko,destination=this.stationKoDisplay(this.sequence?.find(station=>station.id===this.destinationStationId)?.ko||this.sequence?.at(-1)?.ko);return this.servicePattern?`${train||koreanRouteDisplayText(this.service.nameKo,this.route)}${destination?` · ${destination}행`:''}`:(koreanRouteDisplayText(this.service.nameKo,this.route)||'각역정차')}
  makeSequence(){const base=[...this.serviceStations];if(this.options.mode==='random')return Array.from({length:100},()=>base[Math.floor(Math.random()*base.length)]);if(this.options.mode==='endless')return Array.from({length:500},(_,i)=>base[i%base.length]);return base}
  focusInput(){if(!this.paused&&this.phase==='TYPING')this.typing.focus()}
  stationKoDisplay(value){return koreanStationDisplayName(value,this.route?.countryId,this.route)}
  // A CUSTOM journey can include stops in multiple countries.
  stationNames(station){
    if(this.route?.category==='custom'&&station)return customStationNames(station,station.countryId||this.route.countryId);
    return{local:station?.ja||station?.ko||'',korean:this.stationKoDisplay(station?.ko||''),countryId:this.route?.countryId};
  }
  stationNativeName(station){
    const names=this.stationNames(station);
    return this.route?.category==='custom'?names.local||names.korean||'':(station?.ja||names.korean||'');
  }
  stationKoreanName(station){
    const names=this.stationNames(station);
    return koreanStationDisplayName(names.korean,names.countryId,station?.segment||this.route);
  }
  answerValues(station){if(this.route?.countryId==='kr'&&['bus','village_bus','express_bus','brt'].includes(this.route.mode))station=restoreKrBusLatinStation(station);const original=station?.ko||'';if(this.route?.category==='custom')return [...new Set([this.stationKoreanName(station),...(station?.koAliases||[])])].filter(value=>value&&value!=='MISSING_KOREAN_NAME'&&value!=='역명 미등록').map(value=>buildTypingModel(value).inputText);if(this.route?.countryId==='tw')return[...new Set([original,...(station?.koAliases||[])])].filter(v=>/[가-힣]/.test(v)&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(v)).map(value=>buildTypingModel(value).inputText);if(this.route?.canonicalContract==='kr-canonical-v1')return[...new Set([original,...(this.route?.mode==='bus'||this.route?.mode==='village_bus'||this.route?.mode==='express_bus'||this.route?.mode==='brt'?station?.koAliases||[]:[])])].filter(Boolean).map(value=>buildTypingModel(value).inputText);return[...new Set([this.stationKoDisplay(original),original,...(station?.koAliases||[])])].map(value=>buildTypingModel(value).inputText)}
  routeIndex(station){const visit=this.mapRoute.stations.indexOf(station);if(visit>=0)return visit;const exact=this.mapRoute.stations.findIndex(item=>item.id===station?.id&&item.geometryIndex===station?.geometryIndex);return exact>=0?exact:Math.max(0,this.mapRoute.stations.findIndex(item=>item.id===station?.id))}
  currentStation(){return this.sequence?.[this.index]||null}
  targetStation(){if(this.freeDriveMode)return this.freeDriveTarget?.station||null;return this.boarding?this.sequence?.[0]||null:this.sequence?.[this.index+1]||null}
  activeSegment(){return this.boarding?null:this.resolvedRoute?.segments?.[this.index]||null}
  mapOptions(){const current=this.currentStation(),previous=this.sequence[this.index-1],target=this.targetStation();return{mapMode:this.options.mapMode,stationLabel:this.route?.countryId==='fr'?'ko':'ja-ko',mapLabels:this.options.mapLabels,motion:this.options.motion&&!this.options.reducedMotion,serviceStops:[...this.serviceStops],previousRouteIndex:this.routeIndex(previous||current),nextRouteIndex:this.routeIndex(target||current)}}
  syncDebug(){const current=this.currentStation(),target=this.targetStation(),segment=this.activeSegment(),active=this.activeRoute(target||current);globalThis.__TRT_GAME_DEBUG__={phase:this.phase,boarding:this.boarding,currentIndex:this.index,currentStationId:current?.id||null,currentStationKo:current?.ko||null,targetStationId:target?.id||null,targetStationKo:target?.ko||null,currentOperatorId:active?.operatorId||null,currentLineId:active?.id||null,currentPhysicalLineId:active?.id||null,currentServiceJourneyId:this.serviceJourney?.id||null,currentServicePatternId:this.servicePattern?.id||null,currentTrainTypeId:this.trainType?.id||null,destinationStationId:this.destinationStationId||null,currentThroughServiceId:this.servicePattern?.throughServiceId||this.route?.throughService?.id||null,activeSegmentFrom:segment?.fromStationId||null,activeSegmentTo:segment?.toStationId||null,activeSegmentParts:segment?.parts?.length||1,answer:this.typing.targets?.[0]||null,typedStationIds:[...this.typedStationIds],visitedStationIds:[...this.visitedStationIds]};document.body.dataset.gamePhase=this.phase;document.body.dataset.gameBoarding=String(this.boarding);document.body.dataset.currentStationId=current?.id||'';document.body.dataset.targetStationId=target?.id||'';document.body.dataset.currentOperatorId=active?.operatorId||'';document.body.dataset.currentLineId=active?.id||''}
  // Station labels are taken only from provided source fields. Do not invent
  // English/Hanja/Japanese spellings when the Korean catalog lacks them.
  applyKorailNameplateNames(station,previous,next,hard=false){
    const sign=$('#station-sign');
    const korail=sign?.dataset?.signStyle==='kr-korail';
    for(const [id,neighbor] of [['#korail-previous-badge',previous],['#korail-next-badge',next]]){
      const badge=$(id),code=korail&&neighbor?.hasOfficialStationCode?String(neighbor.officialCode||''):'';
      if(badge){badge.textContent=code;badge.hidden=!code;}
    }
    if(!korail)return;
    const english=item=>{
      if(!item)return'';
      const values=[item.names?.en,item.en,item.romaji];
      return String(values.find(v=>typeof v==='string'&&/[A-Za-z]/.test(v))||'').trim();
    };
    const secondary=item=>{
      const names=[item?.names?.zh,item?.names?.hanja,item?.hanja,item?.names?.ja,item?.ja];
      return[...new Set(names.filter(v=>typeof v==='string'&&/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(v)).map(v=>v.trim()))].join(' · ');
    };
    $('#prompt-kana').textContent=hard?'••••••':english(station);
    $('#prompt-sub').textContent=hard?'한국어 역명 입력':secondary(station);
    $('#previous-station-romaji').textContent=english(previous);
    $('#next-station-romaji').textContent=english(next);
  }

  // Tokyo Metro's nine route families share one photographic sign layout.
  // Read every script from the actual stop data (no machine transliteration).
  applyTokyoMetroNameplate(station,previous,next,{freeDrive=false}={}){
    const sign=$('#station-sign'),active=this.activeRoute(station);
    if(sign?.dataset?.signStyle!=='metro')return;
    const japanese=item=>String(item?.ja||item?.names?.ja||'').trim();
    const kana=item=>String(item?.kana||item?.names?.kana||'').trim();
    const english=item=>String(item?.names?.en||item?.en||item?.romaji||'').trim();
    const place=(side,item,empty)=>{
      const name=$(`#${side}-station-name`),reading=$(`#${side}-station-kana`),
            latin=$(`#${side}-station-romaji`),korean=$(`#${side}-station-ko`);
      if(name)name.textContent=japanese(item)||this.stationKoDisplay(item?.ko)||empty;
      if(reading)reading.textContent=kana(item);
      if(latin)latin.textContent=english(item);
      if(korean)korean.textContent=this.stationKoDisplay(item?.ko)||'';
    };
    place('previous',previous,freeDrive?'현재역':'출발역');
    place('next',next,'종착역');
    $('#previous-stop-label').textContent=freeDrive?'현재 역':'이전 역';
    $('#following-stop-label').textContent='다음 역';
    // Preserve Korean answer/memory visibility and the controller's input field.
    $('#prompt-main').textContent=japanese(station)||this.stationKoDisplay(station?.ko)||'';
    $('#prompt-kana').textContent=kana(station);
    $('#prompt-sub').textContent=english(station);
    const badge=$('#station-badge');
    const code=String(station?.officialCode||station?.stationCode||'').trim();
    const parsed=code.match(/^([A-Za-z]{1,2})-?(\d{1,2})$/);
    badge.textContent=parsed?code:'';
    badge.hidden=!parsed;
    badge.dataset.tokyoMetroLetter=parsed?parsed[1]:'';
    badge.dataset.tokyoMetroNumber=parsed?parsed[2].padStart(2,'0'):'';
    sign.dataset.tokyoMetroLine=String(active.code||this.route?.code||'').toUpperCase();
  }

  // Photo-based JR East, Tokyu, Chichibu Main Line and Odakyu nameboards.
  // Styling is scoped by operator/route; Kodomonokuni remains the original Tokyu board.
  applyFourOperatorPhotoSign(station,previous,next,{freeDrive=false,hard=false}={}){
    const sign=$('#station-sign'),active=this.activeRoute(station)||this.route||{};
    const operator=String(active.operatorId||this.route?.operatorId||'');
    const routeId=String(active.id||this.route?.id||'');
    const lineName=String(active.line?.ja||this.route?.line?.ja||'');
    const kind=operator==='tokyu'&&routeId!=='line-26008'&&!/こどもの国線/.test(lineName)?'tokyu'
      :operator==='chichibutetsudo'&&routeId==='line-99306'?'chichibu'
      :operator==='jr-east'?'jr-east'
      :operator==='odakyu'?'odakyu'
      :operator==='toei'&&(active.category==='subway'||/^line-9930[1-4]$/.test(routeId))?'toei'
      :operator==='keikyu'?'keikyu'
      :operator==='keio'?'keio':'';
    if(!kind){delete sign.dataset.photoSign;return}
    sign.dataset.photoSign=kind;
    const japanese=item=>String(item?.ja||item?.names?.ja||'').trim();
    const kana=item=>String(item?.kana||item?.names?.kana||'').trim();
    const english=item=>String(item?.names?.en||item?.en||item?.romaji||'').trim();
    const korean=item=>this.stationKoDisplay(item?.ko||item?.names?.ko)||'';
    const place=(side,item,empty)=>{
      $(
        side==='previous'?'#previous-station-name':'#next-station-name'
      ).textContent=japanese(item)||korean(item)||empty;
      $(
        side==='previous'?'#previous-station-kana':'#next-station-kana'
      ).textContent=kana(item);
      $(
        side==='previous'?'#previous-station-romaji':'#next-station-romaji'
      ).textContent=english(item);
      $(
        side==='previous'?'#previous-station-ko':'#next-station-ko'
      ).textContent=korean(item);
    };
    place('previous',previous,freeDrive?'현재 역':'출발지');
    place('next',next,'종착역');
    if(kind==='chichibu'){
      // The photographed Chichibu panel uses kana as the largest station name.
      // The kanji, romanized name and Korean remain separate fields.
      const label=(side,item)=>{
        $(side==='previous'?'#previous-station-name':'#next-station-name').textContent=kana(item)||japanese(item)||'';
        $(side==='previous'?'#previous-station-kana':'#next-station-kana').textContent=japanese(item)||'';
        $(side==='previous'?'#previous-station-romaji':'#next-station-romaji').textContent=english(item).toUpperCase();
      };
      label('previous',previous);label('next',next);
      sign.dataset.chichibuLong=Array.from(kana(station)||japanese(station)).length>7?'true':'false';
    }else delete sign.dataset.chichibuLong;

    $('#previous-stop-label').textContent=freeDrive?'현재 역':'이전 역';
    $('#following-stop-label').textContent='다음 역';
    $('#prompt-main').textContent=japanese(station)||korean(station)||'';
    $('#prompt-kana').textContent=hard?'••••••':kana(station);
    $('#prompt-sub').textContent=hard?'한국어 역명 입력':english(station);
    if(kind==='chichibu'){
      $('#prompt-main').textContent=kana(station)||japanese(station)||'';
      $('#prompt-kana').textContent=japanese(station)||'';
      $('#prompt-sub').textContent=english(station).toUpperCase();
    }
    // Oimachi OM01–OM16: Tokyu's own station numbering (Tokyu route guide).
    // Do not derive codes from route index: branch/direct services may be longer.
    const oimachiOfficialCodes={
      '大井町':'OM01','下神明':'OM02','戸越公園':'OM03','中延':'OM04',
      '荏原町':'OM05','旗の台':'OM06','北千束':'OM07','大岡山':'OM08',
      '緑が丘':'OM09','自由が丘':'OM10','九品仏':'OM11','尾山台':'OM12',
      '等々力':'OM13','上野毛':'OM14','二子玉川':'OM15','溝の口':'OM16'
    };
    const tokyuPrefixByRoute={
      'line-26001':'TY','line-26002':'MG','line-26003':'DT',
      'line-26004':'OM','line-26005':'IK','line-26006':'TM',
      'line-26007':'SG','line-26009':'SH'
    };
    const tokyuCode=item=>{
      if(!item||kind!=='tokyu')return'';
      const source=String(item.officialCode||item.stationCode||'').trim();
      if(item.hasOfficialStationCode!==false&&/^[A-Za-z]{1,3}[- ]?\\d{1,3}$/.test(source))return source;
      // Only the officially verified Oimachi sequence is supplied as a fallback.
      return routeId==='line-26004'?oimachiOfficialCodes[japanese(item)]||'':'';
    };
    // Never fabricate stop numbers: use confirmed values or an operator prefix only.
    // Chichibu Railway's official timetable lists CR01–CR37 in fixed order.
    // Lookup by canonical Japanese station name, not direction or service index.
    const chichibuOfficialOrder='羽生|西羽生|新郷|武州荒木|東行田|行田市|持田|ソシオ流通センター|熊谷|上熊谷|石原|ひろせ野鳥の森|大麻生|明戸|武川|永田|ふかや花園|小前田|桜沢|寄居|波久礼|樋口|野上|長瀞|上長瀞|親鼻|皆野|和銅黒谷|大野原|秩父|御花畑|影森|浦山口|武州中川|武州日野|白久|三峰口'.split('|');
    const chichibuCode=item=>{
      if(!item||kind!=='chichibu')return'';
      const n=chichibuOfficialOrder.indexOf(japanese(item));
      return n<0?'':`CR${String(n+1).padStart(2,'0')}`;
    };
    const raw=String(kind==='chichibu'?chichibuCode(station):kind==='tokyu'?tokyuCode(station):(station?.hasOfficialStationCode===false?'':station?.officialCode||station?.stationCode||'')).trim();
    const match=raw.match(/^([A-Za-z]{1,3})[- ]?(\d{1,3})$/);
    const fallback=kind==='chichibu'?'CR':kind==='tokyu'?(tokyuPrefixByRoute[routeId]||String(active.code||this.route?.code||'').replace(/[^A-Za-z]/g,'')):String(active.code||this.route?.code||'').replace(/[^A-Za-z]/g,'');
    const badge=$('#station-badge');
    badge.dataset.photoPrefix=match?.[1]?.toUpperCase()||fallback.toUpperCase();
    badge.dataset.photoNumber=match?match[2].padStart(2,'0'):'';
    badge.textContent=match?match[0]:(fallback||'');
    badge.hidden=!(match||fallback);
    if(kind==='chichibu'){
      // The photo shows the main CR number; side number badges remain absent.
      for(const id of ['#korail-previous-badge','#korail-next-badge']){
        const node=$(id);if(node){node.textContent='';node.hidden=true}
      }
    }
    if(kind==='tokyu'){
      const prevBadge=$('#korail-previous-badge'),nextBadge=$('#korail-next-badge');
      if(prevBadge){prevBadge.hidden=true;prevBadge.textContent='';}
      // The photo's small badge is the *next* station, not the current one.
      const nextCode=tokyuCode(next);
      if(nextBadge){nextBadge.textContent=nextCode;nextBadge.hidden=!nextCode;}
    }
    if(kind==='toei'||kind==='keikyu'||kind==='keio'){
      // Neighbor discs use verified station codes only. Missing codes stay hidden.
      const neighborCode=item=>{
        if(!item||item.hasOfficialStationCode===false)return'';
        const code=String(item.officialCode||item.stationCode||'').trim();
        return /^[A-Za-z]{1,3}[- ]?\d{1,3}$/.test(code)?code:'';
      };
      for(const [id,item] of [['#korail-previous-badge',previous],['#korail-next-badge',next]]){
        const node=$(id),code=neighborCode(item);
        if(node){node.textContent=code;node.hidden=!code;}
      }
      // The station sign is intentionally text-only for Keikyu: no operator logo.
      if(kind==='keikyu')$('#station-operator-mark').textContent='';
    }
  }
  // The Enoden EN01..EN15 numbers are tied to the 15-stop Fujisawa–Kamakura
  // physical route, not to the travel direction or the game's answer sequence.
  // The canonical station records have no officialCode yet, so derive the EN
  // code strictly from this Enoden route's source-ordered stop list.
  applyEnodenNameplate(station,previous,next){
    const sign=$('#station-sign');
    if(sign?.dataset?.signStyle!=='enoden')return;
    const route=this.activeRoute(station);
    const source=route?.id==='line-99320'&&Array.isArray(route.stations)?route.stations:this.route?.stations||[];
    const numberFor=item=>{
      if(!item||!Array.isArray(source)||source.length!==15)return'';
      const index=source.findIndex(stop=>stop.id===item.id);
      return index>=0?String(index+1).padStart(2,'0'):'';
    };
    const place=(selector,item)=>{
      const badge=$(selector);
      if(!badge)return;
      const number=numberFor(item);
      badge.textContent=number;
      badge.hidden=!number;
    };
    place('#station-badge',station);
    place('#korail-previous-badge',previous);
    place('#korail-next-badge',next);
    // The photographed Enoden sign foregrounds native Japanese text,
    // while game answers remain the existing Korean station names.
    // MLIT kanji auto-reading mislabels 長谷 as Nagatani; the supplied sign shows Hase.
    const romaji=item=>item?.ja==='長谷'?'Hase':item?.romaji||'';
    if(station?.ja==='長谷')$('#prompt-sub').textContent='Hase';
    if(previous){
      $('#previous-station-name').textContent=previous.ja||this.stationKoDisplay(previous.ko)||'';
      $('#previous-station-romaji').textContent=romaji(previous);
    }
    if(next){
      $('#next-station-name').textContent=next.ja||this.stationKoDisplay(next.ko)||'';
      $('#next-station-romaji').textContent=romaji(next);
    }
  }
  activeRoute(station){return station?.segment||this.route}
  applyActiveBrand(station){const active=this.activeRoute(station),operator=railDataRepository.getOperator(active.operatorId),line=railDataRepository.getLine(active.id),sign=$('#station-sign'),operatorNames=operator?.names||active.operator,lineNames=line?.names||active.line,operatorKo=operatorNames.ko||'MISSING_KOREAN_NAME',lineKo=koreanRouteDisplayText(lineNames.ko,active)||'MISSING_KOREAN_NAME',template=resolveTransportStopTemplate(active,station);
    const japanese=active.countryId==='jp'&&active.category!=='custom';
    $('#screen-game').classList.toggle('jp-live-map',japanese);
    const brand=japanese?JSON.stringify([this.sessionId,active.id,active.operatorId,active.lineColor,active.lineColor2,operatorKo,lineKo,lineNames.ja,template.style,template.family,template.referenceSource]):null;
    if(brand&&this.lastBrand===brand&&sign.dataset.routeId===active.id)return;
    this.lastBrand=brand;
    sign.dataset.signStyle=template.style;sign.dataset.templateFamily=template.family;sign.dataset.templateSource=template.referenceSource;sign.dataset.operatorId=active.operatorId||'';sign.dataset.routeId=active.id||'';sign.dataset.operatorVariant=String(operatorVariantIndex(active.operatorId));sign.style.setProperty('--route-color',active.lineColor);if(/^#[0-9a-f]{6}$/i.test(active.lineColor2||''))sign.style.setProperty('--route-color2',active.lineColor2);else sign.style.removeProperty('--route-color2');$('#station-operator-mark').innerHTML=operatorLogoMarkup(active,'station-operator-logo-wrap')||`<span>${escapeHtml(operatorKo)}</span>`;$('#station-line-label').innerHTML=`${lineBadgeMarkup(active,'station-line-symbol')}<b>${escapeHtml(lineKo)}</b>${lineNames.ja?`<small>${escapeHtml(koreanRouteDisplayText(lineNames.ja,active))}</small>`:''}`;$('#game-operator').textContent=operatorKo;const heading=$('#game-line-name');heading.style.setProperty('--route-color',active.lineColor);if(/^#[0-9a-f]{6}$/i.test(active.lineColor2||''))heading.style.setProperty('--route-color2',active.lineColor2);else heading.style.removeProperty('--route-color2');heading.innerHTML=`${lineBadgeMarkup(active,'game-line-symbol')}<span>${escapeHtml(lineKo)}</span>`;$('#station-badge').style.setProperty('--route-color',active.lineColor)}
  renderKoreanProgress(value='',state='empty'){const target=$('#ko-progress'),model=buildTypingModel(this.stationKoreanName(this.targetStation())),typed=Array.from(String(value).normalize('NFC')),letters=Array.from(model.inputText),mismatch=letters.findIndex((letter,index)=>typed[index]!==undefined&&typed[index]!==letter),done=mismatch<0?Math.min(typed.length,letters.length):mismatch;if(target.children.length!==model.cells.length){target.replaceChildren(...model.cells.map(item=>{const cell=document.createElement('span');cell.className=`input-cell ${item.type}`;cell.textContent=item.type==='fixed'?item.character:'';return cell}));this.fitProgressCells(model.cells.length)}let inputIndex=0;[...target.children].forEach((cell,index)=>{const item=model.cells[index];if(item.type==='fixed'){if(cell.textContent!==item.character)cell.textContent=item.character;cell.classList.add('done','fixed');cell.classList.remove('wrong');return}const text=typed[inputIndex]||'';if(cell.textContent!==text)cell.textContent=text;cell.classList.toggle('done',inputIndex<done);cell.classList.toggle('wrong',mismatch===inputIndex&&state==='wrong');inputIndex++})}
  fitProgressCells(count){const target=$('#ko-progress');cancelAnimationFrame(this.cellFitFrame);this.cellFitFrame=requestAnimationFrame(()=>{const width=Math.max(1,target.clientWidth),gap=count>=15?1:count>=10?3:count>=6?5:7,size=Math.max(11,Math.min(32,(width-gap*Math.max(0,count-1))/Math.max(1,count)));target.style.setProperty('--char-count',Math.max(1,count));target.style.setProperty('--cell-gap',`${gap}px`);target.style.setProperty('--cell-size',`${size}px`);target.dataset.lengthClass=count>=15?'compact':count>=10?'small':count>=6?'medium':'large'})}
  renderFranceGameSign(){
    const station=this.targetStation()||this.currentStation();
    if(!station)return;
    const memory=this.options.inputMode==='memory'&&!this.freeDriveMode;
    $('#prompt-main').textContent=memory?station.fr:station.ko;
    $('#prompt-sub').textContent=memory?'':station.fr||'';
    $('#prompt-kana').textContent='';
    for(const side of ['previous','next']){
      const field=$('#'+side+'-station-romaji');
      field.textContent=field.textContent.split(' · ')[0];
      if(field.textContent==='ORIGIN'||field.textContent==='TERMINAL')field.textContent='';
    }
  }
  fitPrompt(){if(this.route?.category!=='custom'){if(this.route?.countryId==='fr')this.renderFranceGameSign();if(this.route?.countryId==='th')renderThailandGameDisplay(this);if(this.route?.countryId==='tw')renderTaiwanGameDisplay(this);}
    if(this.route?.countryId==='jp'){
      const labels=[$('#prompt-main'),$('#prompt-ko')];
      for(const el of labels)el.style.fontSize='';
      const sizes=labels.map(el=>parseFloat(getComputedStyle(el).fontSize));
      // Read both widths before writing either style. Fall back to small
      // corrections when font rounding or fixed spacing still causes overflow.
      for(;;){
        const changes=labels.map((el,i)=>{
          const width=el.clientWidth,full=el.scrollWidth;
          return width&&full>width&&sizes[i]>14?Math.max(14,Math.min(sizes[i]-1,Math.floor(sizes[i]*width/full))):0;
        });
        if(!changes.some(Boolean))break;
        changes.forEach((v,i)=>{if(v){sizes[i]=v;labels[i].style.fontSize=v+'px'}});
      }
      return;
    }
    for(const el of [$('#prompt-main'),$('#prompt-ko')]){el.style.fontSize='';let size=parseFloat(getComputedStyle(el).fontSize);while(el.scrollWidth>el.clientWidth&&size>14){size-=2;el.style.fontSize=`${size}px`}}}
  recordHongKongAdvance(terminal=false){
    const sample=this.hkTimedAdvance;if(!sample)return;this.hkTimedAdvance=null;
    const ms=performance.now()-sample.started;document.body.dataset.autoAdvanceMs=ms.toFixed(2);document.body.dataset.autoTransition=JSON.stringify({measurementVersion:'hk-target-v2',routeId:this.route.id,fromStationId:sample.stationId,fromVisitIndex:sample.visitIndex,terminal,targetReadyMs:ms});
  }
  renderStation(){
    if(this.route?.countryId==='tw'&&this.targetStation()?.loopArrivalOnly){
      this.phase='ARRIVING';this.arrivalSettled=false;
      this.mapReady=renderGameMap(this.mapRoute,this.routeIndex(this.currentStation()),this.mapOptions());
      const session=this.sessionId;this.arrivalPromise=Promise.resolve(this.mapReady).then(()=>this.sessionId===session?this.trainArrival(1):false);
      this.arrivalPromise.then(reached=>{if(reached===false||this.sessionId!==session)return;this.arrivalSettled=true;if(!this.paused)this.advance()});return;
    }
    const current=this.currentStation(),station=this.targetStation();if(!station)return this.finish();this.phase='TYPING';const hard=this.options.difficulty==='hard'||this.options.mode==='order',following=this.boarding?this.sequence[1]:this.sequence[this.index+2],previous=this.boarding?null:current,sign=$('#station-sign');sign.classList.remove('sign-enter');void sign.offsetWidth;sign.classList.add('sign-enter');
    this.applyActiveBrand(station);$('#prompt-main').textContent=this.route?.category==='custom'?this.stationNativeName(station):this.route?.countryId==='kr'?(this.stationKoDisplay(station.ko)||station.ja||''):station.ja;const memory=this.options.inputMode==='memory';$('#prompt-ko').textContent=memory?'정답 비공개':this.stationKoreanName(station);$('#prompt-ko').classList.toggle('memory-hidden',memory);$('#prompt-kana').textContent=hard?'••••••':this.stationKoDisplay(station.kana);$('#prompt-sub').textContent=hard?`한국어 ${transportStopNoun(this.route)} 이름을 입력하세요`:this.stationKoDisplay(station.romaji);const badge=$('#station-badge'),officialCode=station.hasOfficialStationCode?station.officialCode:'';badge.textContent=officialCode;badge.hidden=!officialCode;$('#station-context').textContent=this.boarding?`출발 ${transportStopNoun(this.route)} 입력`:`다음 ${transportStopNoun(this.route)} 입력`;$('#previous-station-name').textContent=previous?this.stationKoreanName(previous):'출발지';$('#previous-station-ko').textContent=previous?this.stationKoreanName(previous):'';$('#previous-station-romaji').textContent=previous?`${this.route.countryId==='kr'?this.stationKoDisplay(previous.ko):previous.ja} · ${previous.romaji}`:(this.route.countryId==='kr'?'출발지':'ORIGIN');$('#next-station-name').textContent=following?this.stationKoreanName(following):'종착지';$('#next-station-ko').textContent=following?this.stationKoreanName(following):'';$('#next-station-romaji').textContent=following?`${this.route.countryId==='kr'?this.stationKoDisplay(following.ko):following.ja} · ${following.romaji}`:(this.route.countryId==='kr'?'종착지':'TERMINAL');this.applyKorailNameplateNames(station,previous,following,hard);this.applyEnodenNameplate(station,previous,following);this.applyTokyoMetroNameplate(station,previous,following);this.applyFourOperatorPhotoSign(station,previous,following,{hard});$('#next-station').textContent=this.stationKoDisplay(station.ko);$('#error-count').textContent=this.errors;this.fitPrompt();this.renderKoreanProgress();
    this.comboPrefixUnits=0;const input=$('#typing-input');input.readOnly=false;input.disabled=this.paused;input.closest('.typing-box').classList.remove('waiting');$('#next-station-button').hidden=true;$('#input-status').textContent=this.route?.countryId==='kr'?'입력':'TYPE';$('#input-status').style.color='';this.typing.setTarget(this.answerValues(station));this.mapReady=renderGameMap(this.mapRoute,this.routeIndex(current),this.mapOptions());this.syncDebug();if(!this.paused)this.typing.focus();this.recordHongKongAdvance()

  }
  trainArrival(progress){
    const session=this.sessionId,key=this.mapRoute?.renderKey,motion=this.options.motion&&!this.options.reducedMotion;
    const arrive=()=>{if(this.sessionId!==session||this.mapRoute?.renderKey!==key)return false;return setTrainTypingProgress(progress,motion,key)};
    return motion?Promise.resolve(this.mapReady).then(arrive):arrive();
  }
  onInput({state,value,isComposing=false}){value=String(value||'').normalize('NFC');if(this.route?.countryId==='kr'&&value===buildTypingModel(this.targetStation()?.ko||'').inputText)value=this.answerValues(this.targetStation())[0]||value;if(this.paused||this.phase!=='TYPING')return;const started=performance.now();this.renderKoreanProgress(value,state);const answer=this.answerValues(this.targetStation())[0]||'',target=Array.from(answer),typed=Array.from(value||'');let prefix=0;while(prefix<target.length&&typed[prefix]===target[prefix])prefix++;setTrainTypingProgress((this.freeDriveMode?this.freeDriveAwaitingStart:this.boarding)?0:target.length?prefix/target.length:0,this.options.motion&&!this.options.reducedMotion,this.mapRoute?.renderKey);const observed=this.stats.observe({value,state,isComposing});this.errors=this.stats.mistakeUnits;const targetJamo=Array.from(answer.normalize('NFD')),typedJamo=Array.from(String(value||'').normalize('NFD'));let jamoPrefix=0;while(jamoPrefix<targetJamo.length&&typedJamo[jamoPrefix]===targetJamo[jamoPrefix])jamoPrefix++;if(observed.mistakeAdded){this.combo=0;this.comboPrefixUnits=jamoPrefix;$('#error-count').textContent=this.errors}else if(state!=='wrong'&&jamoPrefix>this.comboPrefixUnits){this.combo+=jamoPrefix-this.comboPrefixUnits;this.comboPrefixUnits=jamoPrefix;this.maxCombo=Math.max(this.maxCombo,this.combo)}$('#input-status').textContent=this.route?.countryId==='kr'?(state==='wrong'?'확인':(state==='typing'||state==='composing')?`입력 ${Math.round(prefix/Math.max(1,target.length)*100)}%`:'입력'):(state==='wrong'?'CHECK':(state==='typing'||state==='composing')?`TYPING ${Math.round(prefix/Math.max(1,target.length)*100)}%`:'TYPE');$('#input-status').style.color=state==='wrong'?'#d93f3f':'';document.body.dataset.typingUpdateMs=(performance.now()-started).toFixed(2);this.updateHud()}
  correct(submittedAnswer=null){
    if(this.freeDriveMode){
      if(this.paused||this.finished||this.phase!=='TYPING'||!this.freeDriveTarget)return;
      // The IME may submit an earlier completed value after the target changes.
      // Never advance the NEW target using a submission from the previous station.
      if(submittedAnswer!==null&&!this.answerValues(this.freeDriveTarget.station).includes(String(submittedAnswer).normalize('NFC')))return;
      const target=this.freeDriveTarget;this.phase='ARRIVING';this.stats.complete();this.typedStationIds.push(target.station?.id||target.to);this.playTone();this.typing.clear?.();
      if(target.kind==='start'){
        this.freeDriveAwaitingStart=false;
        const state=this.freeDriveState,sameRoute=(state?.edges||[]).filter(edge=>edge.routeId===state.routeId),preferred=this.freeDriveSelectedEdge,edge=sameRoute.find(item=>item.to===preferred?.to&&item.routeId===preferred?.routeId)||sameRoute.find(edge=>edge.direction===(state?.travelDirection===-1?-1:1))||sameRoute.find(edge=>edge.direction>0)||sameRoute.find(edge=>edge.direction<0);this.freeDriveSelectedEdge=null;
        if(edge){const station=edge.route?.stations?.[edge.index]||null;if(station){$('#station-context').textContent='다음역 입력 · 자유주행';this.setFreeDriveTypingTarget(edge,station);return}}
        this.renderFreeDriveState(state);return
      }
      const session=this.sessionId,arrival=this.arrivalPromise=this.trainArrival(1);const move=()=>{if(this.paused)return;if(this.sessionId!==session||!this.freeDriveMode||this.freeDriveTarget!==target)return;const moved=this.onFreeDriveMove?.(target.to,target.routeId,target.fromKey);if(!moved){toast('다음 역으로 이동하지 못했습니다.');this.setFreeDriveTypingTarget(target,target.station)}};this.pendingFreeDriveMove=move;if(arrival?.then)arrival.then(reached=>{if(reached!==false)move()});else move();return
    }
    if(this.paused||this.finished||this.phase!=='TYPING')return;const station=this.targetStation();if(!station)return;if(this.route?.countryId==='hk'&&this.options.stationAdvance!=='space')this.hkTimedAdvance={started:performance.now(),stationId:station.id,visitIndex:this.typedStationIds.length};this.phase='ARRIVING';this.stats.complete();this.typedStationIds.push(station.id);const manual=this.options.stationAdvance==='space';this.arrivalSettled=false;this.manualAdvanceRequested=false;const arrival=this.arrivalPromise=this.trainArrival(this.boarding?0:1);$('#typing-input').readOnly=true;$('#typing-input').closest('.typing-box').classList.add('waiting');$('#input-status').textContent=this.route?.countryId==='kr'?(manual?'스페이스로 출발':this.boarding?'출발 중':'도착 중'):(manual?'SPACE NEXT':this.boarding?'DEPARTING':'ARRIVING');$('#next-station-button').hidden=!manual;this.phase=manual?'CORRECT_WAITING':'ARRIVING';this.playTone();this.updateHud();this.syncDebug();if(!manual){const session=this.sessionId;queueMicrotask(()=>{const advance=()=>{if(this.sessionId===session&&!this.finished&&this.options.stationAdvance!=='space')this.advance()};if(arrival?.then)arrival.then(reached=>{if(reached!==false){this.arrivalSettled=true;advance()}}).catch(error=>{console.error('Train arrival failed:',error);this.arrivalSettled=true;advance()});else{this.arrivalSettled=true;advance()}})}

  }
  advance(){
    if(this.phase==='ARRIVING'&&this.options?.stationAdvance!=='space'&&!this.arrivalSettled)return;
    if(!this.finished&&!this.paused&&this.phase==='CORRECT_WAITING'&&this.options.stationAdvance==='space'&&this.arrivalPromise?.then&&!this.arrivalSettled){if(!this.manualAdvanceRequested){this.manualAdvanceRequested=true;const arrival=this.arrivalPromise,session=this.sessionId;arrival.then(reached=>{if(this.sessionId!==session||this.arrivalPromise!==arrival)return;this.manualAdvanceRequested=false;if(reached===false)return;this.arrivalSettled=true;if(!this.paused)this.advance()})}return}
    if(this.finished||this.paused||!['CORRECT_WAITING','ARRIVING'].includes(this.phase))return;this.phase='MOVING';$('#next-station-button').hidden=true;const arrived=this.targetStation();if(!arrived)return this.finish();if(this.boarding){this.boarding=false;const current=this.currentStation();if(this.route?.countryId!=='jp')this.mapReady=renderGameMap(this.mapRoute,this.routeIndex(current),this.mapOptions());this.updateHud();this.syncDebug();this.renderStation();return}this.advanceToNextStation(arrived);if((this.options.mode==='random'&&this.elapsed()>=60000)||this.index>=this.sequence.length-1||!this.targetStation())return this.finish();const current=this.currentStation();this.updateHud();this.syncDebug();this.renderStation()
  }
  advanceToNextStation(arrived){if(this.phase!=='MOVING')throw new Error('Invalid station advance');const expected=this.targetStation();if(!expected||expected.id!==arrived?.id)throw new Error('Typed station and arrival station mismatch');this.index+=1;const current=this.currentStation();if(current?.id!==arrived.id)throw new Error('Station index advanced to an unexpected station');this.visitedStationIds.push(arrived.id)}
  toggleMapMode(){this.options.mapMode=this.options.mapMode==='geographic'?'schematic':'geographic';$('#map-view-toggle').textContent=this.options.mapMode==='geographic'?'SCHEMATIC':'GEOGRAPHIC';const station=this.sequence[this.index];if(station)this.mapReady=renderGameMap(this.mapRoute,this.routeIndex(station),this.mapOptions());return this.options.mapMode}
  refreshMap(){const station=this.sequence?.[this.index];if(station)renderGameMap(this.mapRoute,this.routeIndex(station),this.mapOptions())}
  hintName(station){return this.route?.countryId==='hk'&&this.options.inputMode==='memory'?(station?.romaji||station?.ja||''):(station?.ko||'')}
  showDeparture(){const overlay=$('#departure-overlay'),first=this.sequence[0],last=this.sequence.at(-1);overlay.style.setProperty('--route-color',this.route.lineColor);if(/^#[0-9a-f]{6}$/i.test(this.route.lineColor2||''))overlay.style.setProperty('--route-color2',this.route.lineColor2);else overlay.style.removeProperty('--route-color2');$('#departure-line').innerHTML=`<span>${escapeHtml(koreanRouteDisplayText(this.route.line.ko,this.route))} · ${escapeHtml(koreanRouteDisplayText(this.route.line.ja,this.route))}</span>`;$('#departure-service').textContent=this.route.countryId==='fr'?this.serviceLabel():`${this.serviceLabel()} · ${koreanRouteDisplayText(this.service.nameJa,this.route)}`;$('#departure-direction').textContent=`${this.stationKoDisplay(first.ko)} → ${this.stationKoDisplay(last.ko)} 방면`;if(this.route.countryId==='tw'){$('#departure-line').innerHTML=taiwanNameMarkup(this.route.line);$('#departure-service').innerHTML=taiwanNameMarkup(this.service);$('#departure-direction').innerHTML=taiwanNameMarkup(taiwanDirectionNames({originNames:first,destinationNames:last}));}overlay.hidden=false;clearTimeout(this.departureTimer);this.departureTimer=setTimeout(()=>{overlay.hidden=true;this.focusInput()},850)}
  playTone(){if(!this.options.sound)return;try{const context=new AudioContext(),osc=context.createOscillator(),gain=context.createGain();osc.frequency.value=720;gain.gain.setValueAtTime(.035,context.currentTime);gain.gain.exponentialRampToValueAtTime(.001,context.currentTime+.08);osc.connect(gain).connect(context.destination);osc.start();osc.stop(context.currentTime+.08)}catch{}}
  elapsed(){return performance.now()-this.started-this.pausedTotal-(this.paused?performance.now()-this.pausedAt:0)}
  tick(){if(!this.paused){if(this.freeDriveMode){$('#hud-time').textContent=formatTime(this.elapsed());$('#hud-cpm').textContent=this.stats.cpm||0;$('#hud-accuracy').textContent=`${(this.stats.accuracy||100).toFixed?.(1)||100}%`;return}if(this.options.mode==='random'&&this.elapsed()>=60000)return this.finish();this.updateHud()}}
  metrics(){const elapsed=Math.max(1,this.elapsed());return{elapsed,...this.stats.metrics(elapsed)}}
  updateJourneyProgress(value,caption){
    globalThis.TRTTransit?.journeyProgress(value,caption);
  }
  updateHud(){
    const metrics=this.metrics(),completed=this.typedStationIds.length,
      total=this.route?.countryId==='jp'&&this.route.category!=='custom'?this.sequence.length:this.sequence.filter(s=>!s.loopArrivalOnly).length;
    const text=(selector,value)=>{const el=$(selector);if(el.textContent!==value)el.textContent=value};
    text('#hud-time',formatTime(metrics.elapsed));
    text('#hud-progress',Math.min(completed,total)+' / '+(this.options.mode==='random'?'∞':total));
    text('#hud-cpm',String(Number.isFinite(metrics.cpm)?metrics.cpm:0));
    text('#hud-accuracy',metrics.accuracy.toFixed(1)+'%');
    text('#hud-combo','×'+this.combo);
    if(this.options.mode==='random')this.updateJourneyProgress(Math.min(1,metrics.elapsed/60000),`${Math.max(0,Math.ceil((60000-metrics.elapsed)/1000))}초 남음`);
    else if(this.options.mode==='endless')this.updateJourneyProgress(null,`${completed}개 역 완료 · 무한 운행`);
    else this.updateJourneyProgress(total?Math.min(1,completed/total):0,`${Math.max(0,total-completed)}개 정차역 남음`);
  }
  togglePause(force){if(this.finished)return;const next=force??!this.paused;if(next===this.paused)return;this.paused=next;$('#pause-overlay').hidden=!next;$('#typing-input').disabled=next;if(next)this.pausedAt=performance.now();else{this.pausedTotal+=performance.now()-this.pausedAt;if(this.phase==='ARRIVING'&&(this.options.stationAdvance!=='space'||this.targetStation?.()?.loopArrivalOnly)){const session=this.sessionId,resume=()=>{if(this.sessionId!==session||this.paused||this.phase!=='ARRIVING')return;if(this.freeDriveMode)this.pendingFreeDriveMove?.();else this.advance()};if(this.arrivalPromise?.then)this.arrivalPromise.then(reached=>{if(reached!==false){this.arrivalSettled=true;resume()}}).catch(error=>{console.error('Train arrival failed on resume:',error);this.arrivalSettled=true;resume()});else{this.arrivalSettled=true;resume()}}if(this.phase==='TYPING')this.typing.focus()}}
  finish(){if(this.finished)return;this.recordHongKongAdvance(true);this.finished=true;this.phase='FINISHED';clearInterval(this.timer);clearTimeout(this.moveTimer);this.timer=null;const expectedArrivals=this.options.mode==='complete'?this.sequence.slice(1).map(station=>station.id):[],expectedTyped=this.options.mode==='complete'?this.sequence.filter(station=>!station.loopArrivalOnly).map(station=>station.id):[],routeIntegrity=this.options.mode!=='complete'||JSON.stringify(expectedArrivals)===JSON.stringify(this.visitedStationIds)&&JSON.stringify(expectedTyped)===JSON.stringify(this.typedStationIds);if(!routeIntegrity)console.error('ROUTE INTEGRITY ERROR',{expectedArrivals,visited:this.visitedStationIds,expectedTyped,typed:this.typedStationIds});this.syncDebug();const metrics=this.metrics();this.onFinish({...metrics,errors:this.errors,maxCombo:this.maxCombo,completed:this.typedStationIds.length,routeId:this.route.id,routeName:this.route.line.ko,color:this.route.lineColor,route:this.route,mapRoute:this.mapRoute,options:this.options,serviceJourneyId:this.serviceJourney?.id||null,originStationId:this.serviceJourney?.originStationId||this.sequence[0]?.id||null,servicePatternId:this.servicePattern?.id||null,serviceId:this.service?.id||'local',serviceName:this.service?.nameKo||this.service?.nameJa||'',trainTypeId:this.trainType?.id||null,trainTypeName:this.trainType?.names?.ko||this.trainType?.nameKo||'',destinationStationId:this.destinationStationId||null,throughServiceId:this.servicePattern?.throughServiceId||this.route?.throughService?.id||null,directionId:this.serviceJourney?.directionId||this.options.direction,routeIntegrity,typedStationIds:[...this.typedStationIds],visitedStationIds:[...this.visitedStationIds]})}
  stop(notify=false){clearInterval(this.timer);clearTimeout(this.moveTimer);clearTimeout(this.departureTimer);this.timer=null;this.arrivalPromise=null;this.pendingFreeDriveMove=null;this.finished=true;this.phase='IDLE';this.paused=false;this.freeDriveMode=false;this.freeDriveAwaitingStart=false;this.freeDriveState=null;this.freeDriveTarget=null;this.freeDriveSelectedEdge=null;this.hkTimedAdvance=null;for(const selector of ['#game-free-drive-options','#game-free-drive-tabs']){const controls=$(selector);if(controls){controls.hidden=true;controls.innerHTML='';if(controls.dataset)controls.dataset.transferOpen='false';controls.classList?.remove?.('has-transfer')}}document.body.dataset.freeDrive='false';$('#screen-game')?.classList.remove('free-drive-active');$('#pause-overlay').hidden=true;$('#departure-overlay').hidden=true;$('#typing-input').disabled=false;$('#typing-input').readOnly=false;$('#typing-input').closest('.typing-box').hidden=false;$('#ko-progress').hidden=false;$('#pause-button').hidden=false;if(notify)this.onQuit?.()}

}
