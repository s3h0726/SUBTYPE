#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.resolve(__dirname, '..');
const canonicalDir = path.join(root, 'data/kr/canonical');
const index = JSON.parse(fs.readFileSync(path.join(root, 'data/kr/generated/index.json'), 'utf8'));
const candidates = JSON.parse(fs.readFileSync(path.join(canonicalDir, 'bus-candidates.json'), 'utf8')).routes.filter(r => r.regionId === 'seoul');
const queue = JSON.parse(fs.readFileSync(path.join(canonicalDir, 'bus-recovered-queue.json'), 'utf8')).candidates;
const queueById = new Map(queue.map(q => [q.routeId, q]));

const TARGET_NUMS = ['100', '360', '1140', '2115', '2115A', '2115B', '2301', '2312', '8155', '8156', '9401', '9401-1', '9711', 'N26', 'N51', 'N62', '서울03', '서울03출근'];
const letters = ['에이','비','씨','디','이','에프','지','에이치','아이','제이','케이','엘','엠','엔','오','피','큐','알','에스','티','유','브이','더블유','엑스','와이','제트'];
const ko = v => String(v ?? '').replace(/[A-Za-z]/g, c => letters[c.toUpperCase().charCodeAt(0) - 65]);
const normNum = v => String(v ?? '').replace(/\s+/g, '').replace(/^서울/, '').replace(/번$/, '').toUpperCase();

const seoulIndex = index.routes.filter(r => r.regionId === 'seoul');
console.log('Total Seoul routes in index.json:', seoulIndex.length);

const targetNorms = new Set(TARGET_NUMS.map(t => t.replace(/\s+/g, '').toUpperCase()));
const matchesInIndex = seoulIndex.filter(r => {
  const rn = String(r.routeNumber || '').replace(/\s+/g, '').toUpperCase();
  const ln = String(r.line?.ko || '').replace(/\s+/g, '').toUpperCase();
  return TARGET_NUMS.some(t => {
    const tk = ko(t).replace(/\s+/g, '').toUpperCase();
    const tu = t.replace(/\s+/g, '').toUpperCase();
    return rn === tu || rn === tk || ln === '서울' + tk + '번' || ln === '서울' + tu + '번' || (t.includes('03') && ln.includes('03'));
  });
}).map(r => ({ id: r.id, routeNumber: r.routeNumber, line: r.line?.ko, categoryKo: r.categoryKo, operator: r.operator?.ko, serviceCount: r.serviceCount }));

const matchesInCandidates = candidates.filter(r => {
  const rn = String(r.routeNumber || '').replace(/\s+/g, '').toUpperCase();
  return TARGET_NUMS.some(t => {
    const tu = t.replace(/\s+/g, '').toUpperCase();
    return rn === tu || rn.startsWith('2115') || rn.startsWith('9401') || (t === '서울03' && rn.includes('03'));
  });
}).map(r => ({
  id: r.id,
  sourceRouteId: r.sourceRouteId,
  routeNumber: r.routeNumber,
  operators: r.operatorNamesKo,
  inQueue: queueById.get(r.id) || null,
  hasTopisGeom: fs.existsSync(path.join(canonicalDir, 'bus-source/topis', r.sourceRouteId + '-geometry.json.gz')),
  hasFreshGeom: fs.existsSync(path.join(canonicalDir, 'bus-recovered-source', r.sourceRouteId + '-geometry.json.gz')),
  hasTopisStops: fs.existsSync(path.join(canonicalDir, 'bus-source/topis', r.sourceRouteId + '-stops.json.gz')),
  hasFreshStops: fs.existsSync(path.join(canonicalDir, 'bus-recovered-source', r.sourceRouteId + '-stops.json.gz')),
}));

console.log('=== MATCHES IN INDEX.JSON ===');
console.log(JSON.stringify(matchesInIndex, null, 2));
console.log('=== MATCHES IN BUS-CANDIDATES.JSON ===');
console.log(JSON.stringify(matchesInCandidates, null, 2));

async function probeTopis(keyword) {
  for (const ep of ['selectBusList.do', 'selectBusSearchList.do', 'selectBusRouteList.do']) {
    try {
      const r = await fetch('https://topis.seoul.go.kr/map/busMap/' + ep, {
        method: 'POST',
        body: new URLSearchParams({ searchWord: keyword, strSrch: keyword, routNm: keyword }),
        headers: { 'User-Agent': 'SUBTYPE/3.0 (+https://github.com/s3h0726/SUBTYPE)' },
        signal: AbortSignal.timeout(10000),
      });
      const text = await r.text();
      if (r.ok && text.length > 20 && text.trim().startsWith('{')) {
        const j = JSON.parse(text);
        return { ep, status: r.status, count: (j.rows || []).length, sample: (j.rows || []).slice(0, 5) };
      }
      return { ep, status: r.status, len: text.length, preview: text.slice(0, 120) };
    } catch (e) {
      return { ep, error: e.message };
    }
  }
}

(async () => {
  console.log('=== TOPIS SEARCH PROBE (2115) ===');
  console.log(JSON.stringify(await probeTopis('2115'), null, 2));
  console.log('=== TOPIS SEARCH PROBE (서울03) ===');
  console.log(JSON.stringify(await probeTopis('서울03'), null, 2));
})();