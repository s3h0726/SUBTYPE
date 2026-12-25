#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validateRoute, korean, distance } = require('./lib/kr-canonical.cjs');

const root = path.resolve(__dirname, '..');
const canonicalDir = path.join(root, 'data/kr/canonical');
const sourceDir = path.join(canonicalDir, 'regional-busan-source');
const reportDir = path.join(root, 'reports/kr-rebuild');
fs.mkdirSync(reportDir, { recursive: true });

const base = 'http://bus.busan.go.kr/busanBIMS/';
const checkedAt = '2026-12-25';
const PR157_IDS = new Set([
  'kr-bus-busan-2100061167', 'kr-bus-busan-2100061178', 'kr-bus-busan-2100061179',
  'kr-bus-busan-2100061188', 'kr-bus-busan-2100061210', 'kr-bus-busan-2100061224',
  'kr-bus-busan-2100061241', 'kr-bus-busan-2100061245', 'kr-bus-busan-2100061249',
  'kr-bus-busan-2100061253', 'kr-bus-busan-2100061258', 'kr-bus-busan-2100061274',
  'kr-bus-busan-2100061277', 'kr-bus-busan-2100061335', 'kr-bus-busan-2100061358',
  'kr-bus-busan-2100062332', 'kr-bus-busan-2100062337', 'kr-bus-busan-2100091288',
]);
const SPARSE_EXCEPTION_ROUTE_ID = '2100091343'; // 부산 2000번 (거가대교·가덕해저터널)

const letters = ['에이','비','씨','디','이','에프','지','에이치','아이','제이','케이','엘','엠','엔','오','피','큐','알','에스','티','유','브이','더블유','엑스','와이','제트'];
const hangul = v => String(v || '').replace(/[A-Za-z]/g, c => letters[c.toUpperCase().charCodeAt(0) - 65]);
const norm = v => hangul(v).replace(/\([^)]*\)/g, '').replace(/[\s·.\-_,/]/g, '').trim();
const parse = (t, tag) => [...String(t || '').matchAll(new RegExp('<' + tag + '\\s+([^>]+)/>', 'g'))]
  .map(m => Object.fromEntries([...m[1].matchAll(/(\w+)=["']([^"']*)["']/g)].map(a => [a[1], a[2].replaceAll('&amp;', '&').replaceAll('&quot;', '"')])));

function bind(stops, geometry) {
  const scale = [111195, Math.cos(35.2 * Math.PI / 180) * 111195];
  let previous = [];
  for (const [si, s] of stops.entries()) {
    const candidates = [];
    for (let i = 0; i < geometry.length - 1; i++) {
      const a = geometry[i], b = geometry[i + 1];
      const dx = (b[0] - a[0]) * scale[0], dy = (b[1] - a[1]) * scale[1];
      const px = (s.latitude - a[0]) * scale[0], py = (s.longitude - a[1]) * scale[1];
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const m = distance(p, [s.latitude, s.longitude]) * 1000;
      if (m <= 150) candidates.push({ pos: i + t, p, m, cost: Infinity });
    }
    candidates.sort((a, b) => a.pos - b.pos);
    if (!candidates.length) throw Error('정류소의 실제 도로 연결 미확인: ' + s.ko);
    let pi = 0, best;
    for (const c of candidates) {
      if (!si) { c.cost = c.m * c.m + c.pos * 0.001; continue; }
      while (pi < previous.length && previous[pi].pos < c.pos - 1e-7) {
        if (!best || previous[pi].cost < best.cost) best = previous[pi];
        pi++;
      }
      if (best) { c.prev = best; c.cost = best.cost + c.m * c.m; }
    }
    previous = candidates.filter(c => Number.isFinite(c.cost));
    if (!previous.length) throw Error('공식 정차 순서와 도로 순서 불일치: ' + s.ko);
  }
  let best = previous.reduce((a, b) => a.cost < b.cost ? a : b);
  const bindings = [];
  while (best) { bindings.unshift(best); best = best.prev; }
  return bindings;
}

function buildJourney(routeId, stops, bindings, full, di) {
  const first = bindings[0].pos, last = bindings.at(-1).pos;
  const points = [
    ...full.map((p, i) => ({ pos: i, p })).filter(x => x.pos > first && x.pos < last),
    ...bindings.map((b, i) => ({ pos: b.pos, p: b.p, stop: i })),
  ].sort((a, b) => a.pos - b.pos);
  const geometry = [], indices = [];
  for (const x of points) {
    if (!geometry.length || JSON.stringify(geometry.at(-1)) !== JSON.stringify(x.p)) geometry.push(x.p);
    if (x.stop !== undefined) indices[x.stop] = geometry.length - 1;
  }
  const stations = stops.map((s, i) => ({
    ...s,
    ja: s.ko, kana: s.ko, romaji: s.ko,
    geometryIndex: indices[i],
    sourceRef: { url: base + 'Ajax/busLineList.asp?optBusNum=' + routeId, sourceStopId: s.sourceStopId },
    stopOffsetMeters: Math.round(bindings[i].m * 100) / 100,
  }));
  const id = 'kr-bus-busan-' + routeId + '-' + di;
  const nameKo = stations.at(-1).ko + ' 방면';
  return {
    id,
    patternId: 'kr-bus-busan-' + routeId,
    patternName: { ko: nameKo },
    directionId: di,
    tripIds: [routeId + ':' + di],
    stations,
    geometry,
    directedSegments: stations.slice(1).map((s, i) => ({
      fromStationId: stations[i].id,
      toStationId: s.id,
      geometry: geometry.slice(stations[i].geometryIndex, s.geometryIndex + 1),
    })),
    service: { id, nameKo, stops: stations.map(s => s.id) },
  };
}

function symmetryScore(stops, turnIdx) {
  const outNames = stops.slice(0, turnIdx + 1).map(s => norm(s.ko));
  const inNames = stops.slice(turnIdx).map(s => norm(s.ko));
  const outSet = new Set(outNames);
  const inSet = new Set(inNames);
  let shared = 0;
  for (const n of outSet) if (n && inSet.has(n)) shared++;
  const denom = Math.max(1, Math.min(outSet.size, inSet.size));
  return shared / denom;
}

function findTurnaround(stops, destRaw) {
  const dest = hangul(destRaw);
  const destNorm = norm(destRaw);
  const exact = stops.map((s, i) => ({ s, i })).filter(({ s, i }) => i > 0 && i < stops.length - 1 && s.ko === dest);
  if (exact.length === 1) {
    return { turn: exact[0].i, returnStart: exact[0].i, kind: 'official-ordered-roundtrip-and-exact-destination-stop', score: 1 };
  }
  if (exact.length === 2 && exact[1].i === exact[0].i + 1 && exact[0].s.sourceStopId !== exact[1].s.sourceStopId) {
    return { turn: exact[0].i, returnStart: exact[1].i, kind: 'official-ordered-roundtrip-and-separate-terminal-platforms', score: 1 };
  }

  const origin = stops[0];
  const dists = stops.map(s => distance([origin.latitude, origin.longitude], [s.latitude, s.longitude]));
  const maxDist = Math.max(...dists, 0.001);
  const lo = Math.max(1, Math.floor(stops.length * 0.25));
  const hi = Math.min(stops.length - 2, Math.ceil(stops.length * 0.75));

  // Prefer normalized/substring destination matches in middle band when available
  let best = null;
  for (let i = lo; i <= hi; i++) {
    const sn = norm(stops[i].ko);
    const sym = symmetryScore(stops, i);
    const distRatio = dists[i] / maxDist;
    const balance = 1 - Math.abs(i / (stops.length - 1) - 0.5) * 2;
    let nameBonus = 0;
    if (destNorm && sn === destNorm) nameBonus = 0.6;
    else if (destNorm && (sn.includes(destNorm) || destNorm.includes(sn)) && sn.length >= 2 && destNorm.length >= 2) nameBonus = 0.35;
    const score = nameBonus + distRatio * 0.45 + sym * 0.45 + balance * 0.1;
    if (!best || score > best.score) {
      best = { i, sym, distKm: Math.round(dists[i] * 1000) / 1000, distRatio, nameBonus, score };
    }
  }
  if (!best) throw Error('회차 정류소 후보 없음: ' + dest);
  let returnStart = best.i;
  if (best.i + 1 < stops.length - 1 && norm(stops[best.i].ko) === norm(stops[best.i + 1].ko) && stops[best.i].sourceStopId !== stops[best.i + 1].sourceStopId) {
    returnStart = best.i + 1;
  }
  return {
    turn: best.i,
    returnStart,
    kind: best.nameBonus >= 0.35
      ? 'official-roundtrip-normalized-destination-and-symmetry'
      : 'official-roundtrip-symmetry-and-farthest-stop',
    score: Math.round(best.score * 1000) / 1000,
    symmetryScore: Math.round(best.sym * 1000) / 1000,
    maxDistanceKm: best.distKm,
  };
}

async function fetchText(rel) {
  const url = base + rel;
  const r = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'SUBTYPE/1.0 (+https://github.com/s3h0726/SUBTYPE)' },
  });
  const buf = Buffer.from(await r.arrayBuffer());
  const text = new TextDecoder('euc-kr').decode(buf);
  return { ok: r.ok, status: r.status, bytes: buf.length, url, text };
}

async function tryRefetchEmpty(emptyCandidates, manifest) {
  const report = { checkedAt, base, inventoryChecks: {}, attempts: [], recoveredKeys: [] };
  for (const btype of ['G', 'S', 'M', 'A', 'E', 'D', 'F']) {
    try {
      const res = await fetchText('bus_map/BLineTypeList.asp?btype=' + btype);
      const rows = parse(res.text, 'lineno');
      report.inventoryChecks[btype] = {
        ok: res.ok, status: res.status, bytes: res.bytes, count: rows.length,
        matches: rows.filter(r => /A0[123]|심야|아침|시티|30|508|88/.test(r.val2 || r.val1 || '')).slice(0, 40),
      };
    } catch (e) {
      report.inventoryChecks[btype] = { ok: false, error: e.message };
    }
  }
  for (const c of emptyCandidates) {
    const key = c.routeKey;
    const entry = { routeKey: key, routeNumber: c.routeNumber };
    try {
      const shape = await fetchText('Ajax/busLineCoordList.asp?busLineid=' + encodeURIComponent(key));
      const coords = parse(shape.text, 'coord');
      entry.shape = { status: shape.status, bytes: shape.bytes, coords: coords.length };
      const id = coords[0]?.value1;
      if (/^\d+$/.test(id || '') && coords.length >= 3) {
        const detail = await fetchText('Ajax/busLineList.asp?optBusNum=' + id);
        const stops = parse(detail.text, 'line');
        const op = await fetchText('Ajax/busCoInfo2.asp?optCoID=' + id);
        entry.detail = { status: detail.status, bytes: detail.bytes, lines: stops.length };
        entry.operator = { status: op.status, bytes: op.bytes };
        if (stops.length >= 4 && stops[0].text1) {
          for (const [name, res] of [
            ['shape-' + key + '.xml', shape],
            ['detail-' + key + '.xml', detail],
            ['operator-' + key + '.xml', op],
          ]) {
            fs.writeFileSync(path.join(sourceDir, name), res.text);
            manifest[name] = {
              url: res.url,
              sourceDate: checkedAt,
              retrievedAt: new Date().toISOString(),
              license: '부산광역시 공공데이터 이용 조건 확인 필요',
              sha256: crypto.createHash('sha256').update(res.text).digest('hex'),
            };
          }
          report.recoveredKeys.push(key);
          entry.status = 'recovered';
        } else {
          entry.status = 'detail_empty';
        }
      } else {
        entry.status = 'shape_empty';
        entry.shapePreview = shape.text.slice(0, 180);
      }
    } catch (e) {
      entry.status = 'fetch_error';
      entry.error = e.message;
    }
    report.attempts.push(entry);
  }
  fs.writeFileSync(path.join(sourceDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(reportDir, 'busan-bims-refetch-report.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}

(async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(sourceDir, 'manifest.json'), 'utf8'));
  const queueDoc = JSON.parse(fs.readFileSync(path.join(canonicalDir, 'regional-busan-terminal-recovery-queue.json'), 'utf8'));
  const indexIds = new Set(JSON.parse(fs.readFileSync(path.join(root, 'data/kr/generated/index.json'), 'utf8')).routes.map(r => r.id));

  const emptyCandidates = queueDoc.candidates.filter(c => (c.blockers || [])[0] === '실제 도로 경로 누락');
  const refetchReport = await tryRefetchEmpty(emptyCandidates, manifest);
  console.log('BIMS refetch recovered:', refetchReport.recoveredKeys.length, '/', emptyCandidates.length);

  const routes = [], skippedPr157 = [], failed = [];
  for (const cand of queueDoc.candidates) {
    const key = cand.routeKey;
    try {
      const shapeFile = 'shape-' + key + '.xml';
      const detailFile = 'detail-' + key + '.xml';
      const opFile = 'operator-' + key + '.xml';
      if (!fs.existsSync(path.join(sourceDir, shapeFile)) || !fs.existsSync(path.join(sourceDir, detailFile))) {
        throw Error('원본 XML 파일 없음');
      }
      const coords = parse(fs.readFileSync(path.join(sourceDir, shapeFile), 'utf8'), 'coord');
      const rid = coords[0]?.value1;
      if (!/^\d+$/.test(rid || '')) throw Error('실제 도로 경로 누락');
      const routeId = 'kr-bus-busan-' + rid;
      if (indexIds.has(routeId)) continue;
      if (PR157_IDS.has(routeId)) { skippedPr157.push({ key, routeNumber: cand.routeNumber, routeId }); continue; }

      const geometry = coords.slice(1).map(c => [Number(c.value3), Number(c.value2)]);
      if (geometry.length < 2 || geometry.some(p => !p.every(Number.isFinite) || p[0] < 32 || p[0] > 39.5 || p[1] < 124 || p[1] > 132)) {
        throw Error('실제 도로 경로 누락');
      }

      const isSparseException = rid === SPARSE_EXCEPTION_ROUTE_ID;
      const sparseSourceEdges = [];
      for (let i = 1; i < geometry.length; i++) {
        const km = distance(geometry[i - 1], geometry[i]);
        if (km > 2) {
          if (!isSparseException || km > 10) {
            throw Error('도로 경로의 원본 간격 초과 (' + km.toFixed(2) + 'km)');
          }
          sparseSourceEdges.push({ from: geometry[i - 1], to: geometry[i], km: Math.round(km * 1000) / 1000 });
        }
      }

      const details = parse(fs.readFileSync(path.join(sourceDir, detailFile), 'utf8'), 'line');
      const header = details[0];
      if (!header?.text1) throw Error('노선 헤더 미확인');
      const stops = details.slice(2).map(s => ({
        id: 'kr-busan-stop-' + s.value1,
        sourceStopId: s.value1,
        arsId: s.text4,
        sourceName: s.text1,
        ko: hangul(s.text1),
        nameRendering: '공식 이름의 영문 글자를 한국어 글자명으로 표기',
        latitude: Number(s.text3),
        longitude: Number(s.text2),
      }));
      if (stops.length < 2 || stops.some(s => !s.sourceStopId || !korean(s.ko))) throw Error('한국어 정류소 이름 미확인');

      const opPath = path.join(sourceDir, opFile);
      let ops = fs.existsSync(opPath)
        ? parse(fs.readFileSync(opPath, 'utf8'), 'bus').map(b => b.text3)
        : [];
      if (!ops.length) ops = String(header.text6 || '').split(/[,·]/);
      ops = ops.map(o => String(o || '').replaceAll('㈜', '').replaceAll('(주)', '').trim()).filter(Boolean);
      if (!ops.length || ops.some(o => !korean(o))) throw Error('공식 한국어 운영사명 미확인');

      const bindings = bind(stops, geometry);
      const turnInfo = findTurnaround(stops, header.text4);
      const journeys = [
        buildJourney(rid, stops.slice(0, turnInfo.turn + 1), bindings.slice(0, turnInfo.turn + 1), geometry, 'outbound'),
        buildJourney(rid, stops.slice(turnInfo.returnStart), bindings.slice(turnInfo.returnStart), geometry, 'inbound'),
      ];

      const op = [...new Set(ops)].join('·');
      const lineKo = '부산 ' + hangul(header.text1) + '번';
      const sourceRefs = [shapeFile, detailFile, ...(fs.existsSync(opPath) ? [opFile] : [])]
        .filter(f => manifest[f])
        .map(f => ({
          url: manifest[f].url,
          sourceDate: manifest[f].sourceDate || '2026-11-01',
          license: '부산광역시 공개 버스정보; 사실정보 추출',
          attribution: '부산광역시 버스정보관리시스템',
        }));
      const categoryKo = header.text2;
      const mode = /마을/.test(categoryKo) ? 'village_bus' : /급행|좌석|직행|고속/.test(categoryKo) ? 'express_bus' : 'bus';
      const route = {
        schemaVersion: 2,
        id: routeId,
        countryId: 'kr',
        regionId: 'busan',
        regionKo: '부산광역시',
        mode,
        category: mode === 'village_bus' ? 'village_bus' : mode === 'express_bus' ? 'express_bus' : 'city_bus',
        categoryKo,
        line: { ko: lineKo },
        operator: { ko: op },
        operatorId: 'kr-busan-operator-' + crypto.createHash('sha256').update(op).digest('hex').slice(0, 12),
        operatorNamesKo: [...new Set(ops)],
        routeNumber: header.text1,
        ...( /^[A-Z0-9-]+$/.test(header.text1) && /[A-Z]/.test(header.text1) ? { originalRouteNumber: header.text1 } : {} ),
        color: mode === 'village_bus' ? '#4aa544' : mode === 'express_bus' ? '#ef333b' : '#3169b2',
        releaseStatus: 'verified',
        geometryReady: true,
        sourceRefs,
        operationalEvidence: {
          url: base + 'bus_map/map_main.asp?menuNum=2&mapGubun=daum',
          checkedAt,
          routeId: rid,
        },
        directionEvidence: {
          kind: turnInfo.kind,
          destinationKo: hangul(header.text4),
          matchedStopKo: stops[turnInfo.turn].ko,
          turnStopId: stops[turnInfo.turn].id,
          turnSequence: turnInfo.turn + 1,
          ...(turnInfo.returnStart !== turnInfo.turn ? { returnSequence: turnInfo.returnStart + 1, returnStopId: stops[turnInfo.returnStart].id } : {}),
          ...(turnInfo.symmetryScore !== undefined ? { symmetryScore: turnInfo.symmetryScore, maxDistanceKm: turnInfo.maxDistanceKm } : {}),
        },
        ...(sparseSourceEdges.length ? {
          geometryEvidence: {
            kind: 'official-busan-bims-sparse-gap',
            reason: '거가대교·가덕해저터널 공식 BIMS 원본 좌표 간격 예외',
            sparseSourceEdges,
          },
        } : {}),
        verifiedJourneys: journeys,
        stations: journeys[0].stations,
        geometry: journeys[0].geometry,
        directedSegments: journeys[0].directedSegments,
        services: journeys.map(j => j.service),
      };
      const errors = validateRoute(route);
      if (errors.length) throw Error(errors.join('; '));
      routes.push(route);
    } catch (error) {
      failed.push({ routeKey: key, routeNumber: cand.routeNumber, reason: error.message });
    }
  }

  fs.writeFileSync(
    path.join(canonicalDir, 'regional-busan-queue-recovery-batch.json'),
    JSON.stringify({ schemaVersion: 2, countryId: 'kr', routes }, null, 2) + '\n'
  );
  const report = {
    schemaVersion: 2,
    checkedAt,
    totalCandidates: queueDoc.candidates.length,
    recovered: routes.length,
    playableDirections: routes.reduce((n, r) => n + r.verifiedJourneys.length, 0),
    skippedPr157: skippedPr157.length,
    skippedPr157Routes: skippedPr157,
    failedCount: failed.length,
    failed,
    bimsRefetchRecovered: refetchReport.recoveredKeys,
    sparseExceptions: routes.filter(r => r.geometryEvidence?.kind === 'official-busan-bims-sparse-gap').map(r => ({
      id: r.id, routeNumber: r.routeNumber, edges: r.geometryEvidence.sparseSourceEdges,
    })),
    byDirectionKind: routes.reduce((acc, r) => {
      const k = r.directionEvidence.kind; acc[k] = (acc[k] || 0) + 1; return acc;
    }, {}),
  };
  fs.writeFileSync(path.join(reportDir, 'busan-queue-recovery-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ recovered: report.recovered, skippedPr157: report.skippedPr157, failedCount: report.failedCount, byDirectionKind: report.byDirectionKind }, null, 2));
})().catch(e => { console.error(e); process.exitCode = 1; });