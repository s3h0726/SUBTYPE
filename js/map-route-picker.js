/* Selected-route preview. The app owns selection and game navigation. */
(function(root){
  'use strict';
  const COUNTRY_VIEWS={jp:[[24,122],[46,146]],kr:[[33,124],[39,132]],hk:[[22.17,113.82],[22.56,114.43]],mo:[[22.09,113.51],[22.23,113.61]],tw:[[21.9,119.8],[25.4,122.1]],th:[[5.6,97],[20.6,106]],uk:[[49.8,-8.6],[59.5,2]],fr:[[41,-5.5],[51.4,9.8]]};
  const coord=p=>Array.isArray(p)&&p.length>=2&&typeof p[0]==='number'&&typeof p[1]==='number'&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
  const color=r=>/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(r?.lineColor||'')?r.lineColor:'#537ba8';
  const name=r=>[r?.line?.ko||r?.line?.ja||r?.id,r?.line?.ja||r?.line?.en].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' · ');
  const clean=points=>Array.isArray(points)&&points.length>1&&points.every(coord)?points.map(p=>[p[0],p[1]]):[];
  function geometry(route){
    if(!route||route.geometryReady===false||route.missingSegments?.length)return [];
    const segments=Array.isArray(route.directedSegments)?route.directedSegments:[];
    if(segments.length){
      if(segments.some(s=>s.geometryStatus&&s.geometryStatus!=='ready'||clean(s.geometry).length<2))return [];
      return segments.map(s=>clean(s.geometry));
    }
    if(route.geometryReady!==true)return [];
    const points=clean(route.geometry);
    if(points.length&&route.loop&&clean(route.loopClosingGeometry).length)return [points,clean(route.loopClosingGeometry)];
    return points.length?[points]:[];
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={geometry};return;}
  const doc=root.document;if(!doc)return;
  const $=id=>doc.getElementById(id);
  let state=null,map=null,L=null,layer=null,stationLayer=null,initPromise=null;
  let activeCountry=null,generation=0,timer=null,displayed=null,renderedRoute=null;
  const status=message=>{if($('route-map-status'))$('route-map-status').textContent=message;};
  const selected=()=>state?.selected||null;
  function clearRoute(){
    layer?.clearLayers();stationLayer?.clearLayers();
    displayed=null;renderedRoute=null;
  }
  function leaflet(){
    if(root.L)return Promise.resolve(root.L);
    return new Promise((resolve,reject)=>{
      const tag=doc.createElement('script');tag.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';tag.crossOrigin='anonymous';
      const timeout=setTimeout(()=>reject(Error('지도 로딩 시간 초과')),9000);
      tag.onload=()=>{clearTimeout(timeout);root.L?resolve(root.L):reject(Error('지도 라이브러리 없음'));};
      tag.onerror=()=>{clearTimeout(timeout);reject(Error('지도 로딩 실패'));};
      doc.head.append(tag);
    });
  }
  async function init(){
    if(map)return true;
    if(!initPromise)initPromise=(async()=>{
      L=await leaflet();map=L.map($('route-picker-map'),{zoomControl:true,minZoom:3,maxZoom:19,preferCanvas:true,worldCopyJump:false});
      map.fitBounds(COUNTRY_VIEWS[state?.countryId]||COUNTRY_VIEWS.jp);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
      layer=L.layerGroup().addTo(map);stationLayer=L.layerGroup().addTo(map);
      map.on('moveend',renderSelectedStations);
      return true;
    })().catch(()=>{initPromise=null;status('지도를 불러오지 못했습니다. 목록은 계속 사용할 수 있습니다.');return false;});
    return initPromise;
  }
  function fitCountry(){
    if(map&&state)map.fitBounds(COUNTRY_VIEWS[state.countryId]||COUNTRY_VIEWS.jp,{padding:[15,15]});
  }
  function fitRoute(){
    if(!map||!displayed?.segments.length)return;
    const bounds=L.latLngBounds(displayed.segments.flat());
    if(bounds.isValid())map.fitBounds(bounds,{padding:[28,28],maxZoom:14});
  }
  function renderSelectedStations(){
    if(!stationLayer||!map)return;
    stationLayer.clearLayers();
    const route=renderedRoute,zoom=map.getZoom();
    if(!route||zoom<9)return;
    const bounds=map.getBounds().pad(.08);
    for(const station of route.stations||[]){
      const point=[station.latitude,station.longitude].map(Number);
      if(station.latitude==null||station.longitude==null||!coord(point)||!bounds.contains(point))continue;
      const marker=L.circleMarker(point,{radius:zoom>=13?5:3,weight:2,color:color(route),fillColor:'#fff',fillOpacity:1}).addTo(stationLayer);
      const label=doc.createElement('span');
      label.textContent=[station.ko,station.ja||station.zh||station.en].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ');
      marker.bindTooltip(label,{direction:'top',permanent:zoom>=15});
    }
  }
  function isVisible(){return $('screen-select')?.classList.contains('active')&&$('screen-select').dataset.routeView!=='list';}
  async function render(){
    if(!state||!isVisible())return;
    const g=generation,context=state,route=context.selected||null;
    if(!await init()||g!==generation||!isVisible())return;
    map.invalidateSize({pan:false});
    if(activeCountry!==context.countryId){activeCountry=context.countryId;clearRoute();fitCountry();}
    if(!route){clearRoute();status('목록에서 노선을 선택하면 지도에 표시됩니다.');return;}
    if(displayed?.source===route){renderSelectedStations();return;}
    clearRoute();status(name(route)+' · 선형 불러오는 중');
    let resolved=route,segments=geometry(route);
    if(!segments.length&&route.lazy){
      try{resolved=await context.hydrate(route);segments=geometry(resolved);}catch{segments=[];}
    }
    if(g!==generation||!isVisible())return;
    displayed={source:route,segments};
    if(!segments.length){status(name(route)+' · 표시할 검증 선형 없음');return;}
    renderedRoute=resolved;
    L.polyline(segments,{color:color(route),weight:4.8,opacity:1,smoothFactor:1.1,interactive:false}).addTo(layer);
    // Preserve the verified track coordinates exactly; no offsets from other routes.
    fitRoute();renderSelectedStations();
    status('1개 노선 선로 표시 · '+name(route));
  }
  function schedule(){
    clearTimeout(timer);generation++;
    if(!isVisible())return;
    timer=setTimeout(()=>{render().catch(()=>{clearRoute();status('지도 표시 중 오류가 발생했습니다. 노선 목록은 계속 사용할 수 있습니다.');});},60);
  }
  function setView(view){
    const screen=$('screen-select');if(!screen)return;
    screen.dataset.routeView=view;
    for(const button of screen.querySelectorAll('[data-route-view]'))if(button.tagName==='BUTTON')button.setAttribute('aria-pressed',String(button.dataset.routeView===view));
    if(view==='list'){clearRoute();status('목록 모드');}
    schedule();
  }
  root.TRTMapPicker={update(next){
    if(!next)return;
    const changed=state?.countryId!==next.countryId||selected()!==(next.selected||null);
    state=next;
    if(changed){clearRoute();status(selected()?'선택한 노선의 선형 불러오는 중':'목록에서 노선을 선택하세요.');}
    schedule();
  }};
  // chooseRoute clears the detail panel before asynchronous hydration. Mirror
  // that state immediately so no previous route remains while a new one loads.
  const preview=$('selected-line-preview');
  if(preview&&root.MutationObserver)new root.MutationObserver(()=>{
    if(state?.selected&&!preview.querySelector('[data-selected-play]')){
      root.TRTMapPicker.update({...state,selected:null});
    }
  }).observe(preview,{childList:true,subtree:true});
  doc.addEventListener('click',event=>{
    const toggle=event.target.closest('button[data-route-view]');if(toggle){setView(toggle.dataset.routeView);return;}
    if(event.target.closest('#route-map-reset')){if(displayed?.segments.length)fitRoute();else fitCountry();}
  });
  root.addEventListener('trt:screenchange',e=>{if(e.detail?.name==='rail-map')schedule();else{clearTimeout(timer);generation++;}});
  root.addEventListener('resize',()=>{if(map&&isVisible())map.invalidateSize({pan:false});});
})(typeof window!=='undefined'?window:globalThis);
