/* Operating-service map. Only the setup screen renders a verified route. */
(function(root){
  'use strict';
  const COUNTRY_VIEWS={jp:[[24,122],[46,146]],kr:[[33,124],[39,132]],hk:[[22.17,113.82],[22.56,114.43]],mo:[[22.09,113.51],[22.23,113.61]],tw:[[21.9,119.8],[25.4,122.1]],th:[[5.6,97],[20.6,106]],uk:[[49.8,-8.6],[59.5,2]],fr:[[41,-5.5],[51.4,9.8]]};
  const coord=p=>Array.isArray(p)&&p.length>=2&&typeof p[0]==='number'&&typeof p[1]==='number'&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
  const color=(r,servicePreview=false)=>servicePreview&&(r?.countryId==='jp'||/^#[0-9a-f]{6}$/i.test(r?.serviceColor2||''))&&/^#[0-9a-f]{6}$/i.test(r.serviceColor||'')
    ?r.serviceColor.toUpperCase():/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(r?.lineColor||'')?r.lineColor:'#537ba8';
  const name=r=>[r?.line?.ko||r?.line?.ja||r?.id,r?.line?.ja||r?.line?.en].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' · ');
  const clean=points=>Array.isArray(points)&&points.length>1&&points.every(coord)?points.map(p=>[p[0],p[1]]):[];
  function geometry(route){
    if(!route||route.geometryReady===false||route.missingSegments?.length)return [];
    const display=route.mapDisplaySegments;
    const matches=Array.isArray(display)&&display.length>0&&display.length===route.stations?.length-1&&
      display.every((s,i)=>s.fromStationId===route.stations[i].id&&s.toStationId===route.stations[i+1].id);
    const segments=matches?display:Array.isArray(route.directedSegments)?route.directedSegments:[];
    if(segments.length){
      if(segments.some(s=>s.geometryStatus&&s.geometryStatus!=='ready'||clean(s.geometry).length<2))return [];
      return segments.map(s=>clean(s.geometry));
    }
    if(route.geometryReady!==true)return [];
    const points=clean(route.geometry);
    if(points.length&&route.loop&&clean(route.loopClosingGeometry).length)return [points,clean(route.loopClosingGeometry)];
    return points.length?[points]:[];
  }
  // Clip each source edge separately so an off-screen excursion never
  // becomes a straight line between two unrelated viewport crossings.
  function clipPathToBounds(points,{south,north,west,east}){
    const paths=[];
    let current=null;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(!coord(a)||!coord(b)){current=null;continue;}
      const dy=b[0]-a[0],dx=b[1]-a[1];
      let lo=0,hi=1;
      for(const [p,q] of [[-dy,a[0]-south],[dy,north-a[0]],[-dx,a[1]-west],[dx,east-a[1]]]){
        if(p<0)lo=Math.max(lo,q/p);
        else if(p>0)hi=Math.min(hi,q/p);
        else if(q<0){hi=-1;break;}
      }
      if(lo>=hi){current=null;continue;}
      const at=t=>[a[0]+dy*t,a[1]+dx*t];
      if(!current||lo>0){current=[at(lo)];paths.push(current);}
      current.push(at(hi));
      if(hi<1)current=null;
    }
    return paths;
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={geometry,clipPathToBounds};return;}
  const doc=root.document;if(!doc)return;
  const $=id=>doc.getElementById(id);
  let state=null,map=null,L=null,layer=null,stationLayer=null,initPromise=null;
  let activeCountry=null,generation=0,timer=null,displayed=null,renderedRoute=null,renderedColor=null;
  const status=message=>{if($('route-map-status'))$('route-map-status').textContent=message;};
  const selected=()=>state?.selected||null;
  function clearRoute(){
    layer?.clearLayers();stationLayer?.clearLayers();
    displayed=null;renderedRoute=null;renderedColor=null;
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
    })().catch(()=>{initPromise=null;status('지도를 불러오지 못했습니다. 운행계통 선택은 계속 사용할 수 있습니다.');return false;});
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
      const marker=L.circleMarker(point,{radius:zoom>=13?5:3,weight:2,color:renderedColor,fillColor:'#fff',fillOpacity:1}).addTo(stationLayer);
      const label=doc.createElement('span');
      label.textContent=[station.ko,station.ja||station.zh||station.en].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ');
      marker.bindTooltip(label,{direction:'top',permanent:zoom>=15});
    }
  }
  function isVisible(){return $('screen-setup')?.classList.contains('active');}
  async function render(){
    if(!state||!isVisible())return;
    const g=generation,context=state,route=context.selected||null;
    if(!await init()||g!==generation||!isVisible())return;
    map.invalidateSize({pan:false});
    if(activeCountry!==context.countryId){activeCountry=context.countryId;clearRoute();fitCountry();}
    if(!route){clearRoute();status('표시할 검증 운행 구간이 없습니다.');return;}
    if(displayed?.source===route&&displayed.servicePreview===context.servicePreview){renderSelectedStations();return;}
    clearRoute();status(name(route)+' · 선형 불러오는 중');
    let resolved=route,segments=geometry(route);
    if(!segments.length&&route.lazy){
      try{resolved=await context.hydrate(route);segments=geometry(resolved);}catch{segments=[];}
    }
    if(g!==generation||!isVisible())return;
    displayed={source:route,segments,servicePreview:context.servicePreview};
    if(!segments.length){status(name(route)+' · 표시할 검증 선형 없음');return;}
    renderedRoute=resolved;renderedColor=color(route,context.servicePreview===true);
    const pair=context.servicePreview&&(route.countryId==='jp'||/^#[0-9a-f]{6}$/i.test(route.serviceColor2||''))&&/^#[0-9a-f]{6}$/i.test(route.serviceColor||'')?route.serviceColor2:resolved.lineColor2;
    const center=/^#[0-9a-f]{6}$/i.test(pair||'')?pair:'';const selected=context.servicePreview&&(route.countryId==='jp'||route.serviceColor2)&&/^#[0-9a-f]{6}$/i.test(route.serviceColor||'');const shape=globalThis.TRTDualShapes?.widths(selected?route.serviceColorShape:resolved.lineColorShape,8.8,4.8)||{center:4.8,inner:0};
    if(center)L.polyline(segments,{color:renderedColor,weight:8.8,opacity:1,smoothFactor:1.1,interactive:false}).addTo(layer);
    L.polyline(segments,{color:center||renderedColor,weight:center?shape.center:4.8,dashArray:center?shape.dashArray:undefined,opacity:1,smoothFactor:1.1,interactive:false}).addTo(layer);
    if(center&&shape.inner)L.polyline(segments,{color:renderedColor,weight:shape.inner,opacity:1,smoothFactor:1.1,interactive:false}).addTo(layer);
    // Preserve the verified track coordinates exactly; no offsets from other routes.
    fitRoute();renderSelectedStations();
    status('1개 노선 선로 표시 · '+name(route));
  }
  function schedule(){
    clearTimeout(timer);generation++;
    if(!isVisible())return;
    timer=setTimeout(()=>{render().catch(()=>{clearRoute();status('지도 표시 중 오류가 발생했습니다. 노선 목록은 계속 사용할 수 있습니다.');});},60);
  }
  root.TRTMapPicker={update(next){
    if(!next)return;
    const changed=state?.countryId!==next.countryId||selected()!==(next.selected||null)||state?.servicePreview!==next.servicePreview;
    state=next;
    if(changed){clearRoute();status(selected()?'선택한 운행 구간의 선형 불러오는 중':'표시할 검증 운행 구간이 없습니다.');}
    schedule();
  },showService(route,applied){
    // Game resolver supplies ordered verified segments, not straight-line fallback.
    const ready=!!(route&&applied&&!applied.fallbackGeometry&&!applied.unverifiedRailGeometry&&!applied.sequenceOnly&&applied.segments?.length);
    const preview=ready?{...route,lazy:false,geometryReady:true,missingSegments:[],loop:false,geometry:applied.geometry,directedSegments:applied.segments,stations:applied.stations}:null;
    this.update({...state,countryId:route?.countryId||state?.countryId,selected:preview,servicePreview:true});
  }};
  doc.addEventListener('click',event=>{
    if(event.target.closest('#route-map-reset')){if(displayed?.segments.length)fitRoute();else fitCountry();}
  });
  root.addEventListener('trt:screenchange',e=>{if(e.detail?.name==='game-setup')schedule();else{clearTimeout(timer);generation++;clearRoute();}});
  root.addEventListener('resize',()=>{if(map&&isVisible())map.invalidateSize({pan:false});});
})(typeof window!=='undefined'?window:globalThis);
