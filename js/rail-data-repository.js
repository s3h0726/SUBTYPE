const clean=value=>String(value??'').normalize('NFC').trim();

export function resolveProjectAsset(relativePath){
  if(!relativePath)return null;
  try{return new URL(clean(relativePath).replace(/^\/+/,''),document.baseURI).href}catch{return null}
}

class Repository{
  constructor(){this.reset()}
  reset(){this.operators=new Map;this.lines=new Map;this.stations=new Map;this.routes=new Map;this.assets={operators:{},lines:{}}}
  configure({operators=[],lines=[],stations=[],assets={}}={}){
    this.reset();this.assets={operators:assets.operators||{},lines:assets.lines||{}};
    for(const operator of operators){const names=operator.names||operator.operator||{};this.operators.set(operator.id,{...operator,id:operator.id,names:{...names,ja:clean(names.ja),ko:clean(names.ko),en:clean(names.en),...(operator.id.startsWith('tw-')?{zh:clean(names.zh)}:{})}})}
    for(const station of stations)this.registerStation(station);
    for(const route of lines)this.registerRoute(route);
    return this
  }
  registerStation(station){
    const id=clean(station?.stationMasterId||station?.sourceStationId||station?.internalId||station?.id);if(!id)return null;
    const existing=this.stations.get(id),names=station.canonicalStationNames||station.names||{ja:station.ja,kana:station.kana,ko:station.ko,en:station.romaji||station.en};
    const rawLat=station.latitude??station.coordinates?.lat,rawLng=station.longitude??station.coordinates?.lng,record=existing||{id,type:station.type||'rail_station',names:{...names,ja:clean(names.ja),kana:clean(names.kana),ko:clean(names.ko),en:clean(names.en),...(id.startsWith('tw-')?{zh:clean(station.zh||names.zh)}:{})},coordinates:{lat:rawLat===null||rawLat===undefined?null:Number(rawLat),lng:rawLng===null||rawLng===undefined?null:Number(rawLng)}};
    if(!existing)this.stations.set(id,record);return record
  }
  registerRoute(route){
    if(!route?.id)return route;const operatorNames={...(route.operator||{}),...(route.operator?.names||{})},lineNames={...(route.line||{}),...(route.line?.names||{})};
    if(!this.operators.has(route.operatorId))this.operators.set(route.operatorId,{id:route.operatorId,names:{ja:clean(operatorNames.ja),ko:clean(operatorNames.ko),en:clean(operatorNames.en),...(route.countryId==='th'?{th:operatorNames.th}:{}),...(route.countryId==='tw'?{zh:clean(operatorNames.zh)}:{})}});
    this.lines.set(route.id,{id:route.id,operatorId:route.operatorId,names:{ja:clean(lineNames.ja),kana:clean(lineNames.kana),ko:clean(lineNames.ko),en:clean(lineNames.en),...(Array.isArray(lineNames.aliases)?{aliases:[...new Set(lineNames.aliases.map(clean).filter(Boolean))]}:{}),...(route.countryId==='th'?{th:lineNames.th}:{}),...(route.countryId==='tw'?{zh:clean(lineNames.zh)}:{})},color:route.lineColor||route.color,code:route.code||'',workspace:route.workspace});
    for(const station of route.stations||[])this.registerStation(station);this.routes.set(route.id,route);return route
  }
  getOperator(id){return this.operators.get(id)||null}
  getLine(id){return this.lines.get(id)||null}
  getStation(id){return this.stations.get(id)||null}
  getRoute(id){return this.routes.get(id)||null}
  getLineStations(id){return this.routes.get(id)?.stations||[]}
  getOperatorLogoAsset(id){const entry=this.assets.operators?.[id];if(!entry?.asset)return null;const operator=this.getOperator(id),url=resolveProjectAsset(entry.asset);return{url,asset:url,exists:entry.exists!==false,verified:entry.verified===true,source:entry.source||'',officialExists:entry.officialExists===true,label:operator?.names?.en||operator?.names?.ja||id,canonicalFile:entry.file,version:entry.version}}
  getLineSymbolAsset(id){const entry=this.assets.lines?.[id];if(!entry?.asset)return null;const url=resolveProjectAsset(entry.asset);return{url,asset:url,exists:entry.exists!==false,verified:entry.verified===true,source:entry.source||'',officialExists:entry.officialExists===true,canonicalFile:entry.file,version:entry.version}}
  resolveRoute(route){
    if(!route)return route;route=globalThis.TRT_APPLY_JAPAN_ROUTE_STATION_NAMES?.(route)||route;this.registerRoute(route);const operator=this.getOperator(route.operatorId),line=this.getLine(route.id),operatorAsset=this.getOperatorLogoAsset(route.operatorId),symbolAsset=this.getLineSymbolAsset(route.id);
    const stations=(route.stations||[]).map(station=>{
      const canonical=this.registerStation(station);if(!canonical)return station;
      // Every route has its own station-sign and typing labels. A shared
      // stationMasterId identifies a transfer, NOT a globally named stop.
      // This applies to all countries and all station occurrences, including
      // lines without an explicit routeSpecificStationName flag.
      const ownJa=clean(station.ja||station.names?.ja),masterJa=clean(station.canonicalStationNames?.ja||canonical.names?.ja);
      const independentJapaneseName=route.countryId==='jp'&&ownJa&&masterJa&&ownJa!==masterJa;
      const local=(field,nested=field)=>{
        const own=clean(station[field]),structured=clean(station.names?.[nested]);
        const master=clean(canonical.names?.[nested]);
        if(independentJapaneseName){
          // A translation/reading of the transfer group's other station
          // is not a valid fallback for this route's independently named stop.
          const localStructured=clean(station.names?.ja)===ownJa?structured:'';
          if(field==='ko')return (own&&own!=='MISSING_KOREAN_NAME'?own:'')||
            (localStructured!=='MISSING_KOREAN_NAME'?localStructured:'')||'MISSING_KOREAN_NAME';
          return own||localStructured;
        }
        // Missing translations are not official local station names.
        if(field==='ko'&&own==='MISSING_KOREAN_NAME')
          return structured&&structured!=='MISSING_KOREAN_NAME'?structured:master||own;
        return own||structured||master;
      };
      const labels={ja:local('ja'),kana:local('kana'),ko:local('ko'),romaji:local('romaji','en')};
      return{...station,...labels,...(independentJapaneseName?{
        names:{...station.names,ja:labels.ja,kana:labels.kana,ko:labels.ko,en:labels.romaji},
        koAliases:(station.koAliases||[]).filter(alias=>clean(alias)!==clean(station.canonicalStationNames?.ko||canonical.names?.ko)),
        routeSpecificStationName:true,koMissing:labels.ko==='MISSING_KOREAN_NAME'
      }:{})};
    });
    const resolved={...route,operator:operator?.names||route.operator,line:line?.names||route.line,operatorAsset,symbolAsset,stations};this.routes.set(route.id,resolved);return resolved
  }
}

export const railDataRepository=new Repository();
