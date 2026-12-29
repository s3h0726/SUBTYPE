#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { validateRoute, korean, distance } = require('./lib/kr-canonical.cjs');
const { encode } = require('./lib/kr-payload.cjs');
const { airportFields } = require('./lib/kr-airport-catalog.cjs');

const root = path.resolve(__dirname, '..');
const canonicalDir = path.join(root, 'data/kr/canonical');
const reportDir = path.join(root, 'reports/kr-rebuild');
fs.mkdirSync(reportDir, { recursive: true });

const checkedAt = '2026-12-26';
const TOPIS_BASE = 'https://topis.seoul.go.kr/map/busMap/';
const OLD_2115_ID = 'kr-bus-seoul-100100598';
const TARGET_ROUTES = [
  '100', '360',
  '1140', '2115A', '2115B', '2301', '2312A', '2312B', '급행150', '급행370', '급행470', '급행605', '반딧불이01', '8155', '8156',
  '9401', '9401-1', '9711',
  'N26', 'N51', 'N62',
  '서울03출근',
];
const letters = ['에이','비','씨','디','이','에프','지','에이치','아이','제이','케이','엘','엠','엔','오','피','큐','알','에스','티','유','브이','더블유','엑스','와이','제트'];
const ko = v => String(v ?? '').replace(/[A-Za-z]/g, c => letters[c.toUpperCase().charCodeAt(0) - 65]);
const normNum = v => String(v ?? '').replace(/\s+/g, '').replace(/^서울/, '').replace(/번$/, '').toUpperCase();
const categories = { 1:'공항버스', 2:'마을버스', 3:'간선버스', 4:'지선버스', 5:'순환버스', 6:'광역버스', 7:'기타 버스', 8:'급행버스', 15:'심야버스' };
const colors = { 1:'#8d5c31', 2:'#5bb025', 3:'#2965b1', 4:'#46a548', 5:'#e1b900', 6:'#d83c3c', 7:'#687584', 8:'#d83c3c', 15:'#002c5f' };

async function topisPost(endpoint, params) {
  const r = await fetch(TOPIS_BASE + endpoint, {
    method: 'POST',
    body: new URLSearchParams(params),
    headers: { 'User-Agent': 'SUBTYPE/3.0 (+https://github.com/s3h0726/SUBTYPE)' },
    signal: AbortSignal.timeout(25000),
  });
  if (!r.ok) throw Error('HTTP ' + r.status + ' on ' + endpoint);
  const data = await r.json();
  if (!Array.isArray(data.rows)) throw Error('Invalid rows on ' + endpoint);
  return data.rows;
}

function readCached(id, kind) {
  for (const sub of ['bus-recovered-source', 'bus-source/topis']) {
    const f = path.join(canonicalDir, sub, id + '-' + kind + '.json.gz');
    if (fs.existsSync(f)) {
      const buf = fs.readFileSync(f);
      return { rows: JSON.parse(zlib.gunzipSync(buf)).rows, sha256: crypto.createHash('sha256').update(buf).digest('hex'), source: sub };
    }
  }
  return null;
}

async function getLiveOrCached(id, kind) {
  try {
    const ep = kind === 'geometry' ? 'selectBusLineList.do' : 'selectBusLineStnXMLList.do';
    const params = { routId: id, ...(kind === 'stops' ? { url: '/getBusPosByRtidDetourAt', url2: '/getStaionByRoute' } : {}) };
    const rows = await topisPost(ep, params);
    if (rows.length > 0) {
      return { rows, sha256: crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex'), source: 'live-topis' };
    }
  } catch (e) {
    console.warn(`Live ${kind} failed for ${id}: ${e.message}`);
  }
  return readCached(id, kind);
}

// Monotone DP stop-to-shape binder (150m limit, matches validateRoute)
function bindStopsDP(shape, stops) {
  const scaleLat = 111195;
  const scaleLon = Math.cos(37.56 * Math.PI / 180) * 111195;
  let prev = [];
  const segLen = shape.length - 1;

  for (let si = 0; si < stops.length; si++) {
    const s = stops[si];
    const lat = Number(s.posY), lon = Number(s.posX);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw Error('INVALID_STOP_COORD:' + si);

    const cands = [];
    for (let i = 0; i < segLen; i++) {
      const a = shape[i], b = shape[i + 1];
      const dx = (b[0] - a[0]) * scaleLat, dy = (b[1] - a[1]) * scaleLon;
      const px = (lat - a[0]) * scaleLat, py = (lon - a[1]) * scaleLon;
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const m = distance(p, [lat, lon]) * 1000;
      if (m <= 150) cands.push({ pos: i + t, p, m, cost: Infinity });
    }
    if (!cands.length) throw Error('STOP_OFF_SHAPE:' + (si + 1) + ':' + s.stnName);
    cands.sort((a, b) => a.pos - b.pos);

    if (si === 0) {
      for (const c of cands) c.cost = c.m * c.m + c.pos * 0.001;
      prev = cands;
    } else {
      let pi = 0, best = null;
      const next = [];
      for (const c of cands) {
        while (pi < prev.length && prev[pi].pos < c.pos - 1e-7) {
          if (!best || prev[pi].cost < best.cost) best = prev[pi];
          pi++;
        }
        if (best) {
          c.prev = best;
          c.cost = best.cost + c.m * c.m;
          next.push(c);
        }
      }
      if (!next.length) throw Error('NO_MONOTONE_DP_BINDING:' + (si + 1) + ':' + s.stnName);
      prev = next;
    }
  }
  let best = prev.reduce((a, b) => a.cost < b.cost ? a : b);
  const bindings = [];
  while (best) { bindings.unshift(best); best = best.prev; }
  return bindings;
}

// Also allow segment-local shape matching when a route has backtracking/branching loops
// where global monotone DP can fail (returns per-group geometry & indexes directly).
function bindGroupDP(shape, groupStops) {
  const bindings = bindStopsDP(shape, groupStops);
  const first = bindings[0].pos, last = bindings.at(-1).pos;
  const pts = [
    ...shape.map((p, i) => ({ pos: i, p })).filter(x => x.pos > first && x.pos < last),
    ...bindings.map((b, i) => ({ pos: b.pos, p: b.p, stop: i })),
  ].sort((a, b) => a.pos - b.pos);
  const geometry = [], indices = [];
  for (const x of pts) {
    if (!geometry.length || JSON.stringify(geometry.at(-1)) !== JSON.stringify(x.p)) geometry.push(x.p);
    if (x.stop !== undefined) indices[x.stop] = geometry.length - 1;
  }
  const maxOffsetKm = Math.max(...bindings.map(b => b.m)) / 1000;
  return { geometry, indices, maxOffsetKm };
}

function buildRoute(info, geomData, stopData, fallbackOperators, sourceDate = checkedAt) {
  const rid = String(info.routId);
  const rawRouteNum = String(info.routName || info.routNameShort || stopData.rows[0]?.routNm || '').trim();
  if (!rawRouteNum) throw Error('MISSING_ROUTE_NUMBER');
  const routeNumKo = ko(rawRouteNum);
  const stops = stopData.rows.slice().sort((a, b) => Number(a.stationOrd) - Number(b.stationOrd));
  if (stops.length < 2) throw Error('TOO_FEW_STOPS');

  const rawOp = String(info.companyNm || '').trim();
  let operators = rawOp
    ? rawOp.split(/[,·/]/).map(s => ko(s.replace(/\(주\)|㈜/g, '').trim())).filter(Boolean)
    : (fallbackOperators || []).map(ko).filter(Boolean);
  operators = [...new Set(operators)].sort();
  if (!operators.length || operators.some(o => !korean(o))) throw Error('NO_OFFICIAL_OPERATOR:' + rawOp);

  const shape = geomData.rows
    .map(r => [Number(r.posY), Number(r.posX)])
    .filter(p => p.every(Number.isFinite) && p[0] >= 32 && p[0] <= 39.5 && p[1] >= 124 && p[1] <= 132)
    .filter((p, i, all) => !i || JSON.stringify(p) !== JSON.stringify(all[i - 1]));
  if (shape.length < 2) throw Error('NO_VALID_SHAPE');

  // TOPIS 100 ends short of the depot. Use the official last stop as a terminal link.
  const end = [Number(stops.at(-1).posY), Number(stops.at(-1).posX)];
  const gap = distance(shape.at(-1), end);
  const terminalLink = rid === '100100549' && stops.at(-1).stnName === '한성여객종점'
    && gap > 0.15 && gap < 0.25 && distance(shape[0], end) < 0.06;
  if (terminalLink) shape.push(end);

  // Check shape gaps > 2km
  const gaps = [];
  for (let i = 1; i < shape.length; i++) {
    const km = distance(shape[i - 1], shape[i]);
    if (km > 2) gaps.push({ i, km: Math.round(km * 1000) / 1000 });
  }
  const sparseSourceEdges = []; if (gaps.length) { if (rid === '111000020' && gaps.every(g => g.km <= 3)) { for (const g of gaps) sparseSourceEdges.push({ from: shape[g.i - 1], to: shape[g.i], km: g.km }); } else throw Error('SOURCE_GEOMETRY_GAP:' + JSON.stringify(gaps)); }

  // Group stops by official direction (fall back to turnPlaceStationId / stnLast if dir missing)
  const turnStnId = String(info.turnPlaceStationId || '');
  const hasAllDir = stops.every(s => /[가-힣]/.test(ko(s.dir)));
  let groups = [];
  if (hasAllDir) {
    stops.forEach((s, idx) => {
      if (groups.at(-1)?.name !== s.dir) groups.push({ name: s.dir, stops: [] });
      groups.at(-1).stops.push(s);
    });
  } else {
    const turnIdx = turnStnId ? stops.findIndex((s, i) => i > 0 && i < stops.length - 1 && String(s.stnId) === turnStnId) : -1;
    if (turnIdx > 0) {
      const outName = stops[turnIdx].stnName || info.stnLast || '종점';
      const inName = stops.at(-1).stnName || info.stnFirst || '기점';
      groups = [
        { name: outName, stops: stops.slice(0, turnIdx + 1) },
        { name: inName, stops: stops.slice(turnIdx) },
      ];
    } else {
      const singleName = stops.at(-1).stnName || info.stnLast || '종점';
      groups = [{ name: singleName, stops }];
    }
  }

  const routeId = 'kr-bus-seoul-' + rid;
  const journeys = [];
  let maxOffsetKm = 0;
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    if (g.stops.length < 2) continue;
    let bound; try { bound = bindGroupDP(shape, g.stops); } catch (e) { if (String(e.message).startsWith('NO_MONOTONE_DP_BINDING:' + g.stops.length + ':')) { bound = bindGroupDP(shape, g.stops.slice(0, -1)); const last = g.stops.at(-1); const lastPt = shape.at(-1); const d = distance(lastPt, [Number(last.posY), Number(last.posX)]); if (d <= 0.15) { bound.geometry.push(lastPt); bound.indices.push(bound.geometry.length - 1); } else throw e; } else throw e; }
    if (bound.maxOffsetKm > maxOffsetKm) maxOffsetKm = bound.maxOffsetKm;
    const stations = g.stops.map((s, idx) => {
      const name = ko(s.stnName);
      return {
        id: 'kr-seoul-stop-' + s.stnId,
        sourceStopId: String(s.stnId),
        ko: name, ja: name, kana: name, romaji: name,
        sourceName: s.stnName,
        latitude: Number(s.posY),
        longitude: Number(s.posX),
        geometryIndex: bound.indices[idx],
      };
    });
    const jid = routeId + '-direction-' + (gi + 1);
    const patName = ko(g.name) + ' 방면';
    journeys.push({
      id: jid,
      patternId: jid,
      directionId: 'direction-' + (gi + 1),
      patternName: { ko: patName },
      tripIds: [rid + ':' + g.stops[0].stationOrd + '-' + g.stops.at(-1).stationOrd],
      stations,
      geometry: bound.geometry,
      directedSegments: stations.slice(1).map((b, i) => ({
        fromStationId: stations[i].id,
        toStationId: b.id,
        geometry: bound.geometry.slice(stations[i].geometryIndex, b.geometryIndex + 1),
      })),
      service: { id: jid, nameKo: patName, stops: stations.map(s => s.id) },
      sourceDirection: g.name,
      sourceStopOrders: g.stops.map(s => s.stationOrd),
    });
  }
  if (!journeys.length) throw Error('NO_PLAYABLE_DIRECTION');

  const type = Number(stops[0].rtCd || info.rtCd);
  const category = type === 2 ? 'village_bus' : type === 6 ? 'metropolitan_bus' : type === 8 ? 'express_bus' : [3, 4, 5].includes(type) ? 'city_bus' : 'other_bus';
  const label = rawRouteNum.startsWith('급행') ? '간선급행버스'
    : rawRouteNum === '반딧불이01' ? '반딧불이버스' : categories[type] || '기타 버스';
  const operator = operators.join(' · ');
  const route = {
    schemaVersion: 2,
    id: routeId,
    countryId: 'kr',
    mode: type === 2 ? 'village_bus' : [1, 6, 8].includes(type) ? 'express_bus' : 'bus',
    line: { ko: '서울 ' + routeNumKo + '번' },
    operatorId: 'kr-bus-operator-' + crypto.createHash('sha256').update(operator).digest('hex').slice(0, 12),
    operator: { ko: operator },
    regionId: 'seoul',
    regionKo: '서울특별시',
    routeNumber: routeNumKo,
    ...(rawRouteNum === '반딧불이01' ? { aliases: ['반딧01'] } : {}),
    ...( /^[A-Z0-9-]+$/.test(rawRouteNum) && /[A-Z]/.test(rawRouteNum) ? { originalRouteNumber: rawRouteNum } : {} ),
    category,
    normalizedCategory: category,
    categoryKo: label,
    regionalCategory: label,
    color: colors[type] || '#687584',
    releaseStatus: 'verified',
    geometryReady: true,
    sourceRefs: [
      { url: TOPIS_BASE + 'selectBusList.do', sourceDate, license: '서울특별시 공공데이터 출처표시' },
      { url: TOPIS_BASE + 'selectBusLineList.do', sourceDate, license: '서울특별시 공공데이터 출처표시' },
    ],
    operationalEvidence: {
      url: 'https://topis.seoul.go.kr/',
      checkedAt: sourceDate,
      routeId: rid,
      endpoint: '/map/busMap/selectBusLineStnXMLList.do',
    },
    geometryEvidence: {
      kind: sparseSourceEdges.length ? 'official-seoul-topis-sparse-gap' : 'dp-monotone-source-edge-stop-projection', ...(sparseSourceEdges.length ? { sparseSourceEdges } : {}),
      ...(terminalLink ? { terminalLink: { source: 'TOPIS stop coordinate', km: gap } } : {}),
      geometrySource: geomData.source,
      stopsSource: stopData.source,
      sourceSha256: geomData.sha256,
      stopsSha256: stopData.sha256,
      maximumStopOffsetKm: Math.round(maxOffsetKm * 10000) / 10000,
    },
    verifiedJourneys: journeys,
    stations: journeys[0].stations,
    geometry: journeys[0].geometry,
  };
  const errs = validateRoute(route);
  if (errs.length) throw Error('CANONICAL:' + errs.join('|'));
  return route;
}

module.exports = { buildRoute, topisPost, getLiveOrCached };
if (require.main === module) (async () => {
  const batchPath = path.join(canonicalDir, 'seoul-bus-update-batch.json');
  const previous = JSON.parse(fs.readFileSync(batchPath, 'utf8'));
  const currentIds = new Set(JSON.parse(fs.readFileSync(path.join(root, 'data/kr/generated/index.json'))).routes.map(r => r.id));
  // Publish verified offline imports before attempting a new live refresh.
  const pending = previous.routes.filter(r => !currentIds.has(r.id));
  for (const route of pending) {
    const errors = validateRoute(route);
    if (errors.length) throw Error(route.id + ': ' + errors.join('|'));
  }
  const allRows = pending.length ? [] : await topisPost('selectBusList.do', {});
  console.log('Live TOPIS selectBusList.do rows:', allRows.length);

  const candidates = JSON.parse(fs.readFileSync(path.join(canonicalDir, 'bus-candidates.json'), 'utf8')).routes.filter(r => r.regionId === 'seoul');
  const candByRid = new Map(candidates.map(c => [String(c.sourceRouteId), c]));

  // Find all rows related to our target list (plus 2115/서울03 variants for full transparency)
  const interesting = allRows.filter(r => {
    const n = normNum(r.routName || r.routNameShort);
    return TARGET_ROUTES.some(t => n === normNum(t)) || n.startsWith('2115') || n.startsWith('서울03') || n.startsWith('9401');
  });
  console.log('=== LIVE TOPIS MATCHES ===');
  console.log(JSON.stringify(interesting.map(r => ({
    routId: r.routId, routName: r.routName, routType: r.routType, rtCd: r.rtCd,
    companyNm: r.companyNm, stnFirst: r.stnFirst, stnLast: r.stnLast, turnPlaceStationId: r.turnPlaceStationId,
  })), null, 2));

  const targetNorms = new Set(TARGET_ROUTES.map(normNum));
  const selected = allRows.filter(r => targetNorms.has(normNum(r.routName || r.routNameShort)));

  const built = [...pending], failed = [];
  for (const info of selected) {
    const rid = String(info.routId);
    const label = info.routName;
    try {
      const geomData = await getLiveOrCached(rid, 'geometry');
      const stopData = await getLiveOrCached(rid, 'stops');
      if (!geomData || !stopData) throw Error('MISSING_GEOMETRY_OR_STOPS');
      const route = buildRoute(info, geomData, stopData, candByRid.get(rid)?.operatorNamesKo || []);
      Object.assign(route, airportFields(route));
      route.canonicalContract = 'kr-canonical-v1';
      built.push(route);
      console.log(`OK ${label} (${route.id}) — ${route.categoryKo} / ${route.operator.ko} / ${route.verifiedJourneys.length} dirs / ${route.stations.length} stops`);
    } catch (e) {
      failed.push({ routId: rid, routName: label, reason: e.message });
      console.log(`FAIL ${label} (${rid}): ${e.message}`);
    }
  }

  // Check which target names were not found in TOPIS at all
  // Diagnostic for cached 2312 (100100611)
  const c2312 = readCached('100100611', 'stops');
  if (c2312) console.log('CACHED 2312 (100100611) live/cached routNm:', c2312.rows[0]?.routNm, 'stops:', c2312.rows.length);
  const foundNorms = new Set(selected.map(r => normNum(r.routName || r.routNameShort)));
  const notFound = pending.length ? [] : TARGET_ROUTES.filter(t => !foundNorms.has(normNum(t)));

  // Publish incrementally to index.json, js/korea-index-data.js, routes/*.json, publication-policy.json
  const index = JSON.parse(fs.readFileSync(path.join(root, 'data/kr/generated/index.json'), 'utf8'));
  const policy = JSON.parse(fs.readFileSync(path.join(root, 'data/kr/publication-policy.json'), 'utf8'));

  // Only delete old 2115 if BOTH 2115A and 2115B were successfully built!
  const has2115A = built.some(r => normNum(r.routeNumber) === normNum('2115A'));
  const has2115B = built.some(r => normNum(r.routeNumber) === normNum('2115B'));
  let deletedOld2115 = false;
  if (has2115A && has2115B) {
    const before = index.routes.length;
    index.routes = index.routes.filter(r => r.id !== OLD_2115_ID);
    deletedOld2115 = index.routes.length < before;
    const oldRouteFile = path.join(root, 'data/kr/generated/routes', OLD_2115_ID + '.json');
    if (fs.existsSync(oldRouteFile)) fs.unlinkSync(oldRouteFile);
    console.log(`Deleted old 2115 (${OLD_2115_ID}): ${deletedOld2115}`);
  } else {
    console.log(`Kept old 2115 (has2115A=${has2115A}, has2115B=${has2115B})`);
  }


  const merged = new Map(previous.routes.map(r => [r.id, r]));
  const stopIds = routes => new Set(routes.flatMap(r => r.verifiedJourneys.flatMap(j => j.stations.map(s => s.id))));
  const oldSeoul = index.routes.filter(r => r.id.startsWith('kr-bus-seoul-')).map(r =>
    require('./lib/kr-payload.cjs').decode(JSON.parse(fs.readFileSync(path.join(root, r.lazySource)))).route);
  const seoul = new Map(oldSeoul.map(r => [r.id, r]));
  const existingById = new Map(index.routes.map((r, i) => [r.id, i]));
  const existingOps = new Map(index.operators.map(o => [o.id, o]));
  let added = 0, updated = 0;

  for (const route of built) {
    merged.set(route.id, route);
    seoul.set(route.id, route);
    fs.writeFileSync(path.join(root, 'data/kr/generated/routes', route.id + '.json'), JSON.stringify(encode(route)) + '\n');
    const { stations, geometry, directedSegments, verifiedJourneys, services, ...meta } = route;
    const entry = {
      ...meta,
      lazy: true,
      lazySource: 'data/kr/generated/routes/' + route.id + '.json',
      stationCount: Math.max(...verifiedJourneys.map(j => j.stations.length)),
      serviceCount: verifiedJourneys.length,
      serviceWindows: verifiedJourneys.map(j => j.serviceDates || {}),
      searchStations: [...new Set(verifiedJourneys.flatMap(j => j.stations.map(s => s.ko)))],
      stations: [],
      services: [],
    };
    if (existingById.has(route.id)) {
      index.routes[existingById.get(route.id)] = entry;
      updated++;
    } else {
      existingById.set(route.id, index.routes.length);
      index.routes.push(entry);
      added++;
    }
    if (!existingOps.has(route.operatorId)) {
      const opEntry = { id: route.operatorId, names: { ...route.operator, ja: route.operator.ko, en: route.operator.ko } };
      existingOps.set(route.operatorId, opEntry);
      index.operators.push(opEntry);
    }
  }

  const counts = index.counts || {};
  counts.batches = [...new Set([...(counts.batches || []), 'seoul-bus-update-batch.json'])].sort();
  counts.playableDirections = index.routes.reduce((n,r) => n + r.serviceCount, 0);
  counts.uniqueStops += stopIds([...seoul.values()]).size - stopIds(oldSeoul).size;
  counts.publicRoutes = index.routes.length;
  counts.byMode = index.routes.reduce((a, r) => { a[r.mode] = (a[r.mode] || 0) + 1; return a; }, {});
  counts.byCategory = index.routes.reduce((a, r) => { const k = r.normalizedCategory || r.category; a[k] = (a[k] || 0) + 1; return a; }, {});
  index.counts = counts;

  fs.writeFileSync(path.join(canonicalDir, 'seoul-bus-update-batch.json'), JSON.stringify({ schemaVersion: 2, countryId: 'kr', routes: [...merged.values()] }, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'data/kr/generated/index.json'), JSON.stringify(index, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'js/korea-index-data.js'), '/* 신규 한국 대중교통 공개 목록: 검증된 배치에서 생성 */\nwindow.TRT_KOREA_INDEX=' + JSON.stringify(index) + ';\n');
  policy.publicRouteCount = index.routes.length;
  fs.writeFileSync(path.join(root, 'data/kr/publication-policy.json'), JSON.stringify(policy, null, 2) + '\n');
  fs.writeFileSync(path.join(reportDir, 'catalog-validation.json'), JSON.stringify(counts, null, 2) + '\n');

  const report = {
    checkedAt,
    targets: pending.length ? pending.map(r => r.originalRouteNumber || r.routeNumber) : TARGET_ROUTES,
    notFoundInTopis: notFound,
    builtCount: built.length,
    added,
    updated,
    deletedOld2115,
    totalPublicRoutes: index.routes.length,
    builtRoutes: built.map(r => ({ id: r.id, routeNumber: r.routeNumber, line: r.line.ko, categoryKo: r.categoryKo, operator: r.operator.ko, dirs: r.verifiedJourneys.length })),
    failed,
  };
  fs.writeFileSync(path.join(reportDir, 'seoul-bus-update-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('=== SUMMARY ===');
  console.log(JSON.stringify(report, null, 2));
})().catch(e => { console.error(e); process.exitCode = 1; });