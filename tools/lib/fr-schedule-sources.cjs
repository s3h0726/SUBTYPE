'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
function scheduleKey(resource,snapshot) {
  if (!Number.isSafeInteger(resource) || resource <= 0) throw Error('Invalid official schedule resource');
  if (!snapshot) return resource;
  if (!new RegExp('^'+resource+'-\\d{8}-[a-f0-9]{12}$').test(snapshot)) throw Error('Invalid schedule snapshot identity');
  return snapshot;
}
function loadSchedule(root,resource,snapshot) {
  const key = scheduleKey(resource,snapshot);
  const file = path.join(root,'data/fr/source/schedules',snapshot ? 'snapshots' : '',key+'.json');
  const bytes=fs.readFileSync(file);
  const source = JSON.parse(bytes);
  if (source.sourceId !== resource || snapshot && (source.snapshotId !== key ||
      !key.endsWith(source.snapshot.archiveSha256.slice(0,12)))) throw Error('Schedule source identity mismatch: '+key);
  if(snapshot) {
    const manifest=JSON.parse(fs.readFileSync(path.join(root,'data/fr/source/schedule-snapshots.json'),'utf8'));
    const entry=manifest.snapshots.find(row=>row.id===snapshot);
    if(!entry || entry.normalizedSha256!==createHash('sha256').update(bytes).digest('hex')) {
      throw Error('Pinned schedule snapshot checksum mismatch: '+snapshot);
    }
  }
  return source;
}
function loadSpecSchedules(root,specifications) {
  const sources = new Map();
  for (const spec of specifications) {
    for (const snapshot of [spec.scheduleSnapshot,...(spec.compositions || []).map(part => part.scheduleSnapshot || spec.scheduleSnapshot)]) {
      const key = scheduleKey(spec.sourceId,snapshot);
      if (!sources.has(key)) sources.set(key,loadSchedule(root,spec.sourceId,snapshot));
    }
  }
  return sources;
}
module.exports = {scheduleKey,loadSchedule,loadSpecSchedules};
